// TIDEMAPPER main loop and screens, rewritten for the sluice repair.
//
// Movement answers the same frame it is pressed, tweens stay short, and
// the finish lands properly: beacon lit, both routes inked, score counted
// up against the solver's par. The sluice is a two-step decision here —
// first press arms a preview that prices the trade and tints both
// quadrants, second press (or Enter) opens the gate, moving walks away
// from the decision. Screenshot staging replays legal solver routes and
// arms that same preview on a real gate, never a faked state.
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var T = root.Tidemapper || (root.Tidemapper = {});

  var TUTORIAL = [
    'Move with WASD or the arrow keys. The amber arrow points to the beacon.',
    'Dead ends flood first: chevrons warn, shallow slows, deep drowns.',
    'Your parchment inks where you walk. Wrong turns feed the tide.',
    'On a sluice wheel, press 2 to preview the trade before you open it.'
  ];

  function startGame(canvas) {
    var ctx = canvas.getContext('2d');
    var audio = T.createTideAudio();
    var buffer = T.createInputBuffer();
    var params = readHashParams();
    var seedText = params.seed || T.inventSeedText();
    var depthIndex = Math.max(0, Math.min(4, (parseInt(params.depth, 10) || 1) - 1));
    var run = T.createRunState(seedText, depthIndex, 0);
    var selectedTool = null;
    var sluicePreview = null;
    var paused = false;
    var tween = null;
    var particles = [];
    var shake = 0;
    var lastFrame = performance.now();
    var lastDrip = 0;
    var finishAt = 0;
    var buttons = [];
    announceDepth();

    function announceDepth() {
      T.showBanner(run, 'DEPTH ' + (depthIndex + 1) + ' · ' +
        run.maze.config.name.toUpperCase() + ' — ' + run.maze.config.lesson, 'intro');
    }

    function playerTileFloat(now) {
      if (!tween) return { x: T.tileX(run.maze, run.pos), y: T.tileY(run.maze, run.pos) };
      var frac = Math.min(1, (now - tween.startedAt) / tween.duration);
      var eased = 1 - Math.pow(1 - frac, 2);
      return {
        x: tween.fromX + (tween.toX - tween.fromX) * eased,
        y: tween.fromY + (tween.toY - tween.fromY) * eased
      };
    }

    function spawnParticles(tile, color, count, speed) {
      var cx = T.tileX(run.maze, tile) + 0.5;
      var cy = T.tileY(run.maze, tile) + 0.5;
      for (var i = 0; i < count && particles.length < 220; i++) {
        var angle = Math.random() * Math.PI * 2;
        var velocity = (0.4 + Math.random()) * speed;
        particles.push({
          x: cx, y: cy,
          vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity - 0.6,
          age: 0, life: 0.45 + Math.random() * 0.5,
          radius: 2 + Math.random() * 3.5, color: color
        });
      }
    }

    function reactToEvent(event, targetTile) {
      if (event === 'step') audio.playStep();
      else if (event === 'wade') { audio.playWade(); spawnParticles(run.pos, '#bfeef2', 8, 1.2); }
      else if (event === 'bump') { audio.playBump(); shake = 5; }
      else if (event === 'pick') { audio.playToolSound('pick'); spawnParticles(targetTile, '#d8c9a3', 24, 2.4); }
      else if (event === 'plank') { audio.playToolSound('plank'); spawnParticles(targetTile, '#bfeef2', 12, 1.4); }
      else if (event === 'sluice') { audio.playToolSound('sluice'); spawnParticles(run.pos, '#9fe3ea', 26, 2.2); }
      else if (event === 'beacon') {
        audio.playBeaconChime();
        spawnParticles(run.maze.exit, '#ffd97a', 46, 2.6);
        finishAt = performance.now();
        saveBestScore(run);
      } else if (event === 'drowned') {
        audio.playDrownMuffle();
        spawnParticles(run.pos, '#7fc6d4', 30, 1.6);
        finishAt = performance.now();
      }
    }

    function tryStep(dir) {
      if (paused || run.status !== 'playing' || tween) return false;
      // Walking away is a decision too: it cancels an armed preview.
      sluicePreview = null;
      var fromX = T.tileX(run.maze, run.pos);
      var fromY = T.tileY(run.maze, run.pos);
      var before = run.pos;
      var event = T.applyPlayerStep(run, dir.x, dir.y);
      if (event === 'bump') { reactToEvent('bump'); return true; }
      if (run.pos !== before) {
        var wading = T.stageHere(run, run.pos) === T.STAGE_SHALLOW;
        tween = {
          fromX: fromX, fromY: fromY,
          toX: T.tileX(run.maze, run.pos), toY: T.tileY(run.maze, run.pos),
          startedAt: performance.now(), duration: wading ? 165 : 92
        };
      }
      reactToEvent(event);
      return true;
    }

    function useTool(tool, target) {
      var event = T.applyToolUse(run, tool, target);
      if (event === 'denied') { audio.playBump(); return; }
      reactToEvent(event, target);
      if (!T.toolTargetsFor(run, tool).length) selectedTool = null;
    }

    function restart(nextDepth, nextSeed, carried) {
      depthIndex = nextDepth;
      seedText = nextSeed;
      run = T.createRunState(seedText, depthIndex, carried || 0);
      selectedTool = null;
      sluicePreview = null;
      paused = false;
      tween = null;
      particles = [];
      buffer.clear();
      finishAt = 0;
      announceDepth();
    }

    function confirmAction() {
      if (run.status === 'finished') {
        if (depthIndex < 4) restart(depthIndex + 1, seedText, T.scoreForRun(run));
        else restart(0, T.inventSeedText(), 0);
      } else if (run.status === 'drowned') {
        restart(depthIndex, seedText, run.carriedScore);
      }
    }

    // Tool selection, with the sluice as a deliberate two-step: standing
    // on a gate, the first press only arms the preview — quadrants tint,
    // the card prices the trade — and the second press opens the gate.
    // Nobody floods a quadrant by accident any more.
    function selectOrFireTool(tool) {
      if (run.toolsLeft[tool] <= 0) { audio.playBump(); return; }
      if (tool === 'sluice') {
        var preview = T.sluicePreviewFor(run);
        if (preview) {
          if (sluicePreview && sluicePreview.gateAt === preview.gateAt) {
            sluicePreview = null;
            useTool('sluice', run.pos);
            selectedTool = null;
          } else {
            sluicePreview = preview;
            selectedTool = 'sluice';
          }
          return;
        }
        sluicePreview = null;
      } else {
        sluicePreview = null;
      }
      selectedTool = selectedTool === tool ? null : tool;
    }

    T.bindKeyboardAndMouse(canvas, {
      onDirectionPress: function (code, dir) {
        audio.ensureContext();
        buffer.pressDirection(code, dir);
        tryStep(dir);
      },
      onDirectionRelease: function (code) { buffer.releaseDirection(code); },
      onToolSelect: function (tool) {
        audio.ensureContext();
        selectOrFireTool(tool);
      },
      onAction: function (action) {
        audio.ensureContext();
        if (action === 'pause' && run.status === 'playing') {
          // First press steps back from an armed preview; the next pauses.
          if (sluicePreview && !paused) sluicePreview = null;
          else paused = !paused;
        } else if (action === 'mute') {
          T.showBanner(run, audio.setMuted(!audio.isMuted()) ? 'SOUND OFF' : 'SOUND ON', 'info');
        } else if (action === 'retry') restart(depthIndex, seedText, run.carriedScore);
        else if (action === 'new-run') restart(0, T.inventSeedText(), 0);
        else if (action === 'confirm') {
          if (sluicePreview && run.status === 'playing' && !paused) selectOrFireTool('sluice');
          else confirmAction();
        }
      },
      onCanvasClick: function (px, py) {
        audio.ensureContext();
        for (var b = 0; b < buttons.length; b++) {
          var btn = buttons[b];
          if (px >= btn.x && px <= btn.x + btn.w && py >= btn.y && py <= btn.y + btn.h) {
            btn.act();
            return;
          }
        }
        if (paused || run.status !== 'playing') return;
        var rects = T.toolBeltRects();
        for (var i = 0; i < rects.length; i++) {
          var rect = rects[i];
          if (px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h) {
            selectOrFireTool(rect.tool);
            return;
          }
        }
        if (selectedTool) {
          var tile = tileAtScreenPoint(run, px, py, playerTileFloat(performance.now()));
          var target = tile >= 0 ? T.selectToolTarget(run, selectedTool, tile) : -1;
          if (target >= 0 && selectedTool === 'sluice') selectOrFireTool('sluice');
          else if (target >= 0) useTool(selectedTool, target);
        }
      }
    });

    if (params.stage) stageScreenshotRun(params.stage);

    // Staging replays the solver's own route through the real step and
    // tool functions, so every screenshot is a state honest play can
    // reach on that seed. The cover stops on a gate the route actually
    // crosses and arms the sluice preview there; the deep shot clears
    // its banner so it does not repeat the shortcut shot's headline.
    function stageScreenshotRun(stage) {
      var solution = run.maze.solution;
      function replay(fraction) {
        var count = Math.floor(solution.actions.length * fraction);
        for (var i = 0; i < count && run.status === 'playing'; i++) replayAction(solution, i);
      }
      if (stage === 'cover') {
        if (!stageCoverPreview(solution)) {
          replay(0.7);
          detourIntoDeadEnd(5);
        }
      } else if (stage === 'pick') {
        var pickAt = solution.actions.indexOf('pick');
        if (pickAt >= 0) {
          for (var i = 0; i <= pickAt && run.status === 'playing'; i++) replayAction(solution, i);
          spawnParticles(run.pos, '#d8c9a3', 14, 1.8);
        } else replay(0.5);
      } else if (stage === 'deep') {
        replay(0.8);
        run.banner = null;
      } else if (stage === 'finish') {
        replay(1);
        finishAt = performance.now() - 1700;
      }
      run.elapsedSeconds = run.steps * 0.19;
      tween = null;
    }

    // Find a gate on the solver route, late enough that the parchment
    // is well inked, preferring one that drains the beacon quadrant.
    // Replay up to it and arm the preview exactly as a player would.
    function stageCoverPreview(solution) {
      var bestAt = -1;
      var bestScore = -1;
      for (var i = 0; i < solution.route.length; i++) {
        var gate = null;
        for (var g = 0; g < run.maze.gates.length; g++) {
          if (run.maze.gates[g].index === solution.route[i]) gate = run.maze.gates[g];
        }
        if (!gate) continue;
        var frac = i / solution.route.length;
        if (frac < 0.4 || frac > 0.9) continue;
        var score = frac + (gate.drain === T.sectorOfTile(run.maze, run.maze.exit) ? 1 : 0);
        if (score > bestScore) { bestScore = score; bestAt = i; }
      }
      if (bestAt < 0) return false;
      for (var k = 0; k < bestAt && run.status === 'playing'; k++) replayAction(solution, k);
      var preview = T.sluicePreviewFor(run);
      if (!preview) return false;
      sluicePreview = preview;
      selectedTool = 'sluice';
      run.banner = null;
      return true;
    }

    function replayAction(solution, at) {
      var action = solution.actions[at];
      var from = solution.route[at];
      var to = solution.route[at + 1];
      if (action === 'step') {
        T.applyPlayerStep(run,
          T.tileX(run.maze, to) - T.tileX(run.maze, from),
          T.tileY(run.maze, to) - T.tileY(run.maze, from));
      } else if (action === 'pick' || action === 'plank') {
        var targets = T.toolTargetsFor(run, action);
        var chosen = targets[0];
        for (var i = 0; i < targets.length; i++) {
          if (solution.route.indexOf(targets[i]) > at) { chosen = targets[i]; break; }
        }
        if (chosen !== undefined) T.applyToolUse(run, action, chosen);
      } else if (action === 'sluice') {
        T.applyToolUse(run, 'sluice', run.pos);
      }
    }

    function detourIntoDeadEnd(maxSteps) {
      var maze = run.maze;
      var dist = T.distanceField(maze, run.pos, function (tile) { return T.canStandOn(run, tile); });
      var tips = T.deadEndTips(maze).filter(function (tip) {
        return dist[tip] > 1 && dist[tip] <= 11 && !run.onRoute.has(tip);
      });
      if (!tips.length) return;
      tips.sort(function (a, b) { return dist[a] - dist[b]; });
      var goal = tips[0];
      for (var s = 0; s < maxSteps && run.status === 'playing' && run.pos !== goal; s++) {
        var field = T.distanceField(maze, goal, function (tile) { return T.canStandOn(run, tile); });
        var around = T.neighboursOf(maze, run.pos);
        var moved = false;
        for (var n = 0; n < around.length; n++) {
          if (field[around[n]] === field[run.pos] - 1) {
            T.applyPlayerStep(run,
              T.tileX(maze, around[n]) - T.tileX(maze, run.pos),
              T.tileY(maze, around[n]) - T.tileY(maze, run.pos));
            moved = true;
            break;
          }
        }
        if (!moved) break;
      }
    }

    function frame(now) {
      var dt = Math.min(0.05, (now - lastFrame) / 1000);
      lastFrame = now;
      if (!paused && run.status === 'playing') run.elapsedSeconds += dt;
      if (tween && now - tween.startedAt >= tween.duration) {
        tween = null;
        var next = buffer.takeBufferedStep() || buffer.heldDirection();
        if (next) tryStep(next);
      }
      particles = particles.filter(function (p) {
        p.age += dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 2.2 * dt;
        return p.age < p.life;
      });
      shake = Math.max(0, shake - dt * 26);
      var proximity = T.deadEndProximity(run);
      if (run.status === 'playing' && !paused && now - lastDrip > 1500 - proximity * 950) {
        lastDrip = now;
        if (proximity > 0.05 || T.stageHere(run, run.pos) >= T.STAGE_WARNING) {
          audio.playDripAtPitch(proximity);
        }
      }
      draw(now);
      root.requestAnimationFrame(frame);
    }

    function draw(now) {
      var L = T.LAYOUT;
      var bg = ctx.createLinearGradient(0, 0, 0, L.height);
      bg.addColorStop(0, '#0d2236');
      bg.addColorStop(1, '#050f1a');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, L.width, L.height);
      var playerFloat = playerTileFloat(now);
      buttons = [];
      T.drawMazeViewport(ctx, run, {
        playerTileX: playerFloat.x,
        playerTileY: playerFloat.y,
        time: now,
        particles: particles,
        selectedTool: selectedTool,
        shake: shake
      });
      T.drawParchmentPanel(ctx, run, {
        selectedTool: selectedTool,
        tutorialText: showTutorialPrompt()
      });
      if (sluicePreview && run.status === 'playing' && !paused) {
        drawSluicePreview(playerFloat);
      }
      if (run.banner && now < run.bannerUntil && run.status === 'playing') drawBanner();
      if (paused) drawPauseOverlay();
      else if (run.status === 'finished') showFinishResults(now);
      else if (run.status === 'drowned') showDrownedRetry();
    }

    // Quadrant bounds in tile coordinates, matching sectorOfTile.
    function quadrantBounds(sector) {
      var maze = run.maze;
      var midX = Math.ceil(maze.w / 2);
      var midY = Math.ceil(maze.h / 2);
      return {
        x0: sector % 2 === 1 ? midX : 0,
        x1: sector % 2 === 1 ? maze.w : midX,
        y0: sector >= 2 ? midY : 0,
        y1: sector >= 2 ? maze.h : midY
      };
    }

    // The armed preview: both quadrants tinted where they will change —
    // pale held-back ground for the drain, blue for the flood — on the
    // parchment map and in the maze itself, plus a card that prices the
    // trade in steps and tiles before the player commits.
    function drawSluicePreview(playerFloat) {
      var L = T.LAYOUT;
      var maze = run.maze;
      var preview = sluicePreview;
      var drain = quadrantBounds(preview.drain);
      var flood = quadrantBounds(preview.flood);
      // Tints on the parchment ink map.
      var rect = { x: L.panelX + 18, y: L.panelY + 104, w: L.panelW - 36, h: 278 };
      var cell = Math.min(rect.w / maze.w, rect.h / maze.h);
      var ox = rect.x + (rect.w - cell * maze.w) / 2;
      var oy = rect.y + (rect.h - cell * maze.h) / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(120,190,110,0.34)';
      ctx.fillRect(ox + drain.x0 * cell, oy + drain.y0 * cell,
        (drain.x1 - drain.x0) * cell, (drain.y1 - drain.y0) * cell);
      ctx.fillStyle = 'rgba(30,110,160,0.42)';
      ctx.fillRect(ox + flood.x0 * cell, oy + flood.y0 * cell,
        (flood.x1 - flood.x0) * cell, (flood.y1 - flood.y0) * cell);
      ctx.font = 'bold 12px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#1d4d1d';
      ctx.fillText(preview.drainName + ' DRAINS',
        ox + (drain.x0 + drain.x1) / 2 * cell, oy + drain.y0 * cell + 16);
      ctx.fillStyle = '#eaf7ff';
      ctx.fillText(preview.floodName + ' FLOODS',
        ox + (flood.x0 + flood.x1) / 2 * cell, oy + flood.y0 * cell + 16);
      ctx.restore();
      // Matching wash over the maze viewport.
      var cam = T.cameraForPlayer(run, playerFloat.x, playerFloat.y);
      ctx.save();
      T.roundedRect(ctx, L.viewX, L.viewY, L.viewW, L.viewH, 16);
      ctx.clip();
      ctx.fillStyle = 'rgba(140,220,130,0.16)';
      ctx.fillRect(L.viewX + (drain.x0 - cam.x) * L.tile, L.viewY + (drain.y0 - cam.y) * L.tile,
        (drain.x1 - drain.x0) * L.tile, (drain.y1 - drain.y0) * L.tile);
      ctx.fillStyle = 'rgba(40,130,190,0.26)';
      ctx.fillRect(L.viewX + (flood.x0 - cam.x) * L.tile, L.viewY + (flood.y0 - cam.y) * L.tile,
        (flood.x1 - flood.x0) * L.tile, (flood.y1 - flood.y0) * L.tile);
      ctx.restore();
      // The price card, kept compact so the maze and the mapmaker stay
      // in frame behind the decision instead of under it.
      var cardW = 472;
      var cardH = 116;
      var cardX = L.viewX + 18;
      var cardY = L.viewY + L.viewH - cardH - 18;
      ctx.fillStyle = 'rgba(10,38,54,0.94)';
      T.roundedRect(ctx, cardX, cardY, cardW, cardH, 14);
      ctx.fill();
      ctx.strokeStyle = 'rgba(159,227,234,0.9)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.textAlign = 'left';
      ctx.fillStyle = '#dff6f2';
      ctx.font = 'bold 18px Georgia, serif';
      ctx.fillText('SLUICE PREVIEW — ' + preview.drainName + ' drains, ' +
        preview.floodName + ' floods', cardX + 16, cardY + 27);
      ctx.font = '14.5px Georgia, serif';
      ctx.fillStyle = '#bfe8c8';
      ctx.fillText(preview.drainName + ' held back ' + preview.drainSteps + ' steps · ' +
        preview.tilesDrying + ' tiles dry · quadrant charted',
        cardX + 16, cardY + 51);
      ctx.fillStyle = '#a8d4ee';
      ctx.fillText(preview.floodName + ' advanced ' + preview.floodSteps + ' steps · ' +
        preview.tilesWorsening + ' tiles worsen' +
        (preview.floodsBeaconQuadrant ? ' · beacon quadrant!' : ''),
        cardX + 16, cardY + 73);
      ctx.fillStyle = '#fff6e0';
      ctx.font = 'bold 13.5px Georgia, serif';
      ctx.fillText('Press 2 or Enter to open the gate · move or P to walk away',
        cardX + 16, cardY + 99);
    }

    function showTutorialPrompt() {
      if (run.depthIndex !== 0 || run.status !== 'playing') return null;
      if (run.steps < 3) return TUTORIAL[0];
      if (run.wrongTurns > 0 && run.steps < 16) return TUTORIAL[2];
      if (run.steps < 14) return TUTORIAL[1];
      if (run.steps < 24) return TUTORIAL[3];
      return null;
    }

    function drawBanner() {
      var L = T.LAYOUT;
      ctx.font = 'bold 19px Georgia, serif';
      var text = run.banner.text;
      var w = Math.min(L.viewW - 60, ctx.measureText(text).width + 44);
      var x = L.viewX + (L.viewW - w) / 2;
      var y = L.viewY + 18;
      ctx.fillStyle = run.banner.kind === 'good' ? 'rgba(38,84,44,0.92)'
        : run.banner.kind === 'sluice' ? 'rgba(16,74,92,0.94)' : 'rgba(16,34,52,0.92)';
      T.roundedRect(ctx, x, y, w, 42, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,233,168,0.8)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#fff6e0';
      ctx.textAlign = 'center';
      ctx.fillText(text, x + w / 2, y + 28, w - 24);
    }

    function overlayPanel(w, h) {
      var L = T.LAYOUT;
      ctx.fillStyle = 'rgba(4,12,22,0.72)';
      ctx.fillRect(0, 0, L.width, L.height);
      var x = (L.width - w) / 2;
      var y = (L.height - h) / 2;
      var grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, '#f2e4c2');
      grad.addColorStop(1, '#ddc48f');
      ctx.fillStyle = grad;
      T.roundedRect(ctx, x, y, w, h, 18);
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,78,36,0.85)';
      ctx.lineWidth = 3;
      ctx.stroke();
      return { x: x, y: y, w: w, h: h };
    }

    function addButton(x, y, w, label, act, primary) {
      ctx.fillStyle = primary ? '#8a5a10' : 'rgba(255,250,232,0.85)';
      T.roundedRect(ctx, x, y, w, 46, 11);
      ctx.fill();
      ctx.strokeStyle = primary ? '#5a3a06' : 'rgba(110,78,36,0.7)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = primary ? '#fff6e0' : '#33240f';
      ctx.font = 'bold 16px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, x + w / 2, y + 29);
      buttons.push({ x: x, y: y, w: w, h: 46, act: act });
    }

    function drawPauseOverlay() {
      var panel = overlayPanel(520, 330);
      ctx.fillStyle = '#33240f';
      ctx.font = 'bold 34px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', panel.x + panel.w / 2, panel.y + 62);
      ctx.font = '16px Georgia, serif';
      ctx.fillStyle = '#5d421c';
      ctx.fillText(run.maze.config.lesson, panel.x + panel.w / 2, panel.y + 96, panel.w - 50);
      ctx.fillText('Seed ' + run.seedText + ' · depth ' + (run.depthIndex + 1) + ' of 5',
        panel.x + panel.w / 2, panel.y + 124);
      addButton(panel.x + 60, panel.y + 156, 400, 'RESUME  [P]', function () { paused = false; }, true);
      addButton(panel.x + 60, panel.y + 214, 190, 'RETRY SEED  [R]', function () {
        restart(depthIndex, seedText, run.carriedScore);
      }, false);
      addButton(panel.x + 270, panel.y + 214, 190, 'NEW RUN  [N]', function () {
        restart(0, T.inventSeedText(), 0);
      }, false);
    }

    function showDrownedRetry() {
      var panel = overlayPanel(760, 520);
      ctx.fillStyle = '#17323a';
      ctx.font = 'bold 36px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('THE CHART DROWNS', panel.x + panel.w / 2, panel.y + 56);
      ctx.font = 'italic 17px Georgia, serif';
      ctx.fillStyle = '#5d421c';
      ctx.fillText(run.drownCause, panel.x + panel.w / 2, panel.y + 86);
      T.drawParchmentInkMap(ctx, run,
        { x: panel.x + 40, y: panel.y + 104, w: 430, h: 300 }, true);
      drawResultStats(panel.x + 500, panel.y + 130, false, 0);
      addButton(panel.x + 60, panel.y + 432, 300, 'RETRY SAME SEED  [Enter]', function () {
        restart(depthIndex, seedText, run.carriedScore);
      }, true);
      addButton(panel.x + 390, panel.y + 432, 300, 'NEW RUN  [N]', function () {
        restart(0, T.inventSeedText(), 0);
      }, false);
    }

    function showFinishResults(now) {
      var panel = overlayPanel(900, 580);
      var finalDepth = depthIndex === 4;
      ctx.fillStyle = '#5a3a06';
      ctx.font = 'bold 38px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(finalDepth ? 'THE BEACON IS LIT' : 'BEACON REACHED', panel.x + panel.w / 2, panel.y + 56);
      ctx.font = 'bold 19px Georgia, serif';
      ctx.fillStyle = '#8a2f1d';
      ctx.fillText(T.rankTitleForRun(run), panel.x + panel.w / 2, panel.y + 86);
      T.drawParchmentInkMap(ctx, run,
        { x: panel.x + 36, y: panel.y + 104, w: 500, h: 330 }, true);
      ctx.font = 'bold 13.5px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#42240c';
      ctx.fillText('— your ink route', panel.x + 40, panel.y + 458);
      ctx.fillStyle = '#0e7d8c';
      ctx.fillText('- - solver optimal route', panel.x + 190, panel.y + 458);
      drawResultStats(panel.x + 580, panel.y + 126, true, now);
      addButton(panel.x + 60, panel.y + 492, 360,
        finalDepth ? 'NEW RUN  [Enter]' : 'NEXT DEPTH  [Enter]', confirmAction, true);
      addButton(panel.x + 450, panel.y + 492, 180, 'RETRY  [R]', function () {
        restart(depthIndex, seedText, run.carriedScore);
      }, false);
      addButton(panel.x + 660, panel.y + 492, 180, 'NEW RUN  [N]', function () {
        restart(0, T.inventSeedText(), 0);
      }, false);
    }

    function drawResultStats(x, y, finished, now) {
      var par = run.maze.solution;
      var rows = [
        ['Time', T.formatTime(run.elapsedSeconds), 'par ' + T.formatTime(par.parSeconds)],
        ['Steps', String(run.steps), 'par ' + par.parSteps],
        ['Wrong turns', String(run.wrongTurns), 'par 0'],
        ['Tools used', String(run.toolsUsed.pick + run.toolsUsed.sluice + run.toolsUsed.plank),
          'par ' + (par.toolsUsed.pick + par.toolsUsed.sluice + par.toolsUsed.plank)],
        ['Map inked', Math.round(100 * run.explored.size / (run.maze.w * run.maze.h)) + '%', '']
      ];
      ctx.textAlign = 'left';
      for (var i = 0; i < rows.length; i++) {
        ctx.fillStyle = '#6d4f22';
        ctx.font = 'bold 14px Georgia, serif';
        ctx.fillText(rows[i][0].toUpperCase(), x, y + i * 44);
        ctx.fillStyle = '#33240f';
        ctx.font = 'bold 27px Georgia, serif';
        ctx.fillText(rows[i][1], x, y + i * 44 + 28);
        ctx.fillStyle = '#7a6a4a';
        ctx.font = '13px Georgia, serif';
        ctx.fillText(rows[i][2], x + 96, y + i * 44 + 28);
      }
      var score = T.scoreForRun(run);
      if (finished && now && finishAt) {
        var frac = Math.min(1, (now - finishAt) / 1400);
        score = Math.round(score * (1 - Math.pow(1 - frac, 3)));
      }
      ctx.fillStyle = '#6d4f22';
      ctx.font = 'bold 14px Georgia, serif';
      ctx.fillText('SCORE', x, y + 5 * 44 + 6);
      ctx.fillStyle = '#7a4d08';
      ctx.font = 'bold 40px Georgia, serif';
      ctx.fillText(String(score), x, y + 5 * 44 + 46);
      var best = readBestScore(run);
      ctx.fillStyle = '#7a6a4a';
      ctx.font = '13px Georgia, serif';
      ctx.fillText('Seed ' + run.seedText + (best ? ' · best on this seed ' + best : ''), x, y + 5 * 44 + 70);
    }

    // Read-only summary for screenshot staging checks and curious players.
    T.debugState = function () {
      return {
        seed: run.seedText, depth: run.depthIndex + 1, status: run.status,
        steps: run.steps, wrong: run.wrongTurns, score: T.scoreForRun(run),
        posXY: [T.tileX(run.maze, run.pos), T.tileY(run.maze, run.pos)],
        exitXY: [T.tileX(run.maze, run.maze.exit), T.tileY(run.maze, run.maze.exit)],
        mazeWH: [run.maze.w, run.maze.h],
        explored: run.explored.size,
        sluicePreview: sluicePreview ? {
          drain: sluicePreview.drainName, flood: sluicePreview.floodName,
          tilesDrying: sluicePreview.tilesDrying,
          tilesWorsening: sluicePreview.tilesWorsening
        } : null
      };
    };

    root.requestAnimationFrame(frame);
  }

  function tileAtScreenPoint(run, px, py, playerFloat) {
    var L = T.LAYOUT;
    if (px < L.viewX || px > L.viewX + L.viewW || py < L.viewY || py > L.viewY + L.viewH) return -1;
    var cam = T.cameraForPlayer(run, playerFloat.x, playerFloat.y);
    var tx = Math.floor(cam.x + (px - L.viewX) / L.tile);
    var ty = Math.floor(cam.y + (py - L.viewY) / L.tile);
    if (tx < 0 || ty < 0 || tx >= run.maze.w || ty >= run.maze.h) return -1;
    return ty * run.maze.w + tx;
  }

  function readHashParams() {
    var out = {};
    var hash = (root.location && root.location.hash || '').replace(/^#/, '');
    hash.split('&').forEach(function (pair) {
      var bits = pair.split('=');
      if (bits[0]) out[bits[0]] = decodeURIComponent(bits[1] || '');
    });
    return out;
  }

  function saveBestScore(run) {
    try {
      if (!root.localStorage) return;
      var key = 'tidemapper-best-' + run.seedText + '-' + run.depthIndex;
      var score = T.scoreForRun(run);
      var prior = parseInt(root.localStorage.getItem(key), 10) || 0;
      if (score > prior) root.localStorage.setItem(key, String(score));
    } catch (err) { /* records are a bonus, never a blocker */ }
  }

  function readBestScore(run) {
    try {
      if (!root.localStorage) return 0;
      return parseInt(root.localStorage.getItem(
        'tidemapper-best-' + run.seedText + '-' + run.depthIndex), 10) || 0;
    } catch (err) { return 0; }
  }

  // One entry point; everything else in this file is loop and screens.
  T.startGame = startGame;

  if (typeof document !== 'undefined') {
    var boot = function () {
      var canvas = document.getElementById('tidemapper-canvas');
      if (canvas) startGame(canvas);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
  }
})();
