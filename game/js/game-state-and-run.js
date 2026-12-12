// TIDEMAPPER run state, rewritten for the sluice/wrong-turn repair.
//
// One mapmaker, one depth, one rising tide. Steps and tool uses feed the
// same counter the solver planned against, so the par on the results
// screen is the par the player actually lived. Two definitions carry the
// repair: a wrong turn is judged against optimal play (not just the dry
// shortest route), and a sluice gate can be previewed — priced in tiles
// dried and tiles worsened — before anyone commits to opening it.
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var T = root.Tidemapper || (root.Tidemapper = {});

  var QUADRANT_SHORT = ['NW', 'NE', 'SW', 'SE'];

  function createRunState(seedText, depthIndex, carriedScore) {
    var maze = T.generateDepthMaze(seedText, depthIndex);
    var run = {
      seedText: seedText,
      depthIndex: depthIndex,
      maze: maze,
      pos: maze.start,
      facing: { x: 1, y: 0 },
      steps: 0,
      wrongTurns: 0,
      toolsLeft: {
        pick: maze.config.tools.pick,
        sluice: maze.config.tools.sluice,
        plank: maze.config.tools.plank
      },
      toolsUsed: { pick: 0, sluice: 0, plank: 0 },
      broken: new Set(),
      planks: new Set(),
      gatesSpent: new Set(),
      sectorOffsets: [0, 0, 0, 0],
      explored: new Set(),
      visited: new Set([maze.start]),
      route: [maze.start],
      elapsedSeconds: 0,
      status: 'playing',
      carriedScore: carriedScore || 0,
      banner: null,
      bannerUntil: 0,
      inBranch: false,
      tutorialStep: 0,
      drownCause: ''
    };
    // The opening route set already knows about the solver's plan, so
    // walking toward the cracked wall par intends to break is never
    // scored as a wrong turn.
    run.onRoute = routeSetFrom(run, maze.solution.route);
    revealAroundPlayer(run);
    return run;
  }

  // The parchment inks what the lantern has seen: a generous radius, so
  // the map fills satisfyingly without ever showing the whole maze.
  function revealAroundPlayer(run) {
    var maze = run.maze;
    var px = T.tileX(maze, run.pos);
    var py = T.tileY(maze, run.pos);
    for (var y = Math.max(0, py - 4); y <= Math.min(maze.h - 1, py + 4); y++) {
      for (var x = Math.max(0, px - 4); x <= Math.min(maze.w - 1, px + 4); x++) {
        var dx = x - px;
        var dy = y - py;
        if (dx * dx + dy * dy <= 18) run.explored.add(y * maze.w + x);
      }
    }
  }

  function stageHere(run, index) {
    return T.floodStageAtStep(run.maze, index, run.steps, run.sectorOffsets, run.planks);
  }

  function canStandOn(run, index) {
    if (run.broken.has(index)) return true;
    if (!T.isFloorTile(run.maze, index)) return false;
    return stageHere(run, index) !== T.STAGE_DEEP;
  }

  function showBanner(run, text, kind) {
    run.banner = { text: text, kind: kind || 'info' };
    run.bannerUntil = performance.now() + 2600;
  }

  // The tiles that count as "on route" from where the player stands:
  // every tile on some shortest dry route to the beacon, unioned with
  // every tile on the solver's optimal route from here. The union is
  // the whole fix — the dry route alone excludes the detour to a pick
  // or plank target, and optimal play was being charged wrong turns
  // for taking it. Par wrong-turns are zero by construction again.
  function routeSetFrom(run, solverRoute) {
    var maze = run.maze;
    var onRoute = T.optimalRouteTiles(maze, run.pos, function (tile) {
      return canStandOn(run, tile) || tile === maze.exit;
    });
    if (solverRoute) {
      solverRoute.forEach(function (tile) { onRoute.add(tile); });
    }
    onRoute.add(run.pos);
    onRoute.add(maze.exit);
    return onRoute;
  }

  // Masks describing the run so far, in the solver's own language, so a
  // continuation search can start from exactly this state.
  function runMasks(run) {
    var maze = run.maze;
    var broken = 0;
    var planks = 0;
    var gates = 0;
    run.broken.forEach(function (tile) {
      var at = maze.crackedIndexOf.get(tile);
      if (at !== undefined) broken |= 1 << at;
    });
    maze.channels.forEach(function (tile, i) {
      if (run.planks.has(tile)) planks |= 1 << i;
    });
    run.gatesSpent.forEach(function (g) { gates |= 1 << g; });
    return { broken: broken, planks: planks, gates: gates };
  }

  // After a tool changes the maze, ask the solver what optimal play
  // looks like from here and redraw the route set around that answer.
  // If the run is already doomed the dry route alone still applies.
  function refreshRouteSet(run) {
    var masks = runMasks(run);
    var continuation = T.solveDepthWithTideAndTools(run.maze, run.toolsLeft, {
      pos: run.pos,
      broken: masks.broken,
      planks: masks.planks,
      gates: masks.gates,
      steps: run.steps
    });
    // Union both plans: the fresh continuation and the original par
    // route. Either one is optimal play, and following the par route
    // after a tool use must never be reclassified as a wrong turn just
    // because the continuation search found an equal-cost alternative.
    var planned = (continuation ? continuation.route : []).concat(run.maze.solution.route);
    run.onRoute = routeSetFrom(run, planned);
    run.inBranch = false;
  }

  // One player step. The returned word becomes sound and particles in
  // the presentation layer: step, wade, bump, beacon, or drowned.
  function applyPlayerStep(run, dx, dy) {
    if (run.status !== 'playing') return 'idle';
    var maze = run.maze;
    run.facing = { x: dx, y: dy };
    var nx = T.tileX(maze, run.pos) + dx;
    var ny = T.tileY(maze, run.pos) + dy;
    if (nx < 0 || ny < 0 || nx >= maze.w || ny >= maze.h) return 'bump';
    var target = ny * maze.w + nx;
    if (!canStandOn(run, target)) return 'bump';
    var wasOnRoute = run.onRoute.has(run.pos);
    var stage = stageHere(run, target);
    run.steps += stage === T.STAGE_SHALLOW ? 2 : 1;
    run.pos = target;
    run.visited.add(target);
    run.route.push(target);
    revealAroundPlayer(run);
    // A wrong turn is leaving the route set for a branch, charged once
    // per branch entry; wandering inside the branch, or backtracking
    // out of it, never charges again.
    if (wasOnRoute && !run.onRoute.has(target) && !run.inBranch) {
      run.wrongTurns++;
      run.inBranch = true;
    }
    if (run.onRoute.has(target)) run.inBranch = false;
    if (target === maze.exit) {
      run.status = 'finished';
      return 'beacon';
    }
    if (checkDrowning(run)) return 'drowned';
    return stage === T.STAGE_SHALLOW ? 'wade' : 'step';
  }

  // Drowning is never a surprise: chevrons first, then ankle-deep
  // shallows, and only then deep water under whoever stayed.
  function checkDrowning(run) {
    if (run.status !== 'playing') return false;
    if (stageHere(run, run.pos) === T.STAGE_DEEP) {
      run.status = 'drowned';
      run.drownCause = run.inBranch
        ? 'The dead end flooded first, exactly as promised.'
        : 'The tide took the corridor, and the chart with it.';
      return true;
    }
    return false;
  }

  // The unspent gate under the player's feet, if any.
  function gateUnderPlayer(run) {
    for (var g = 0; g < run.maze.gates.length; g++) {
      if (run.maze.gates[g].index === run.pos && !run.gatesSpent.has(g)) {
        return { at: g, def: run.maze.gates[g] };
      }
    }
    return null;
  }

  // Price a sluice trade before it happens. The preview answers, in
  // numbers the player can act on: which quadrant drains and by how
  // many steps, how many of its tiles would dry out, which quadrant
  // floods and by how much, and how many of its tiles would worsen.
  // Counts compare stages at the step the gate would finish opening,
  // with and without the trade, so the preview never flatters itself.
  // Returns null when there is no gate to preview.
  function sluicePreviewFor(run) {
    if (run.status !== 'playing' || run.toolsLeft.sluice <= 0) return null;
    var gate = gateUnderPlayer(run);
    if (!gate) return null;
    var maze = run.maze;
    var drainSteps = maze.tideInterval * T.SLUICE_DRAIN_INTERVALS;
    var floodSteps = maze.tideInterval * T.SLUICE_FLOOD_INTERVALS;
    var after = run.sectorOffsets.slice();
    after[gate.def.drain] += drainSteps;
    after[gate.def.flood] -= floodSteps;
    var atStep = run.steps + 1;
    var tilesDrying = 0;
    var tilesWorsening = 0;
    for (var i = 0; i < maze.tiles.length; i++) {
      if (!T.isFloorTile(maze, i) || maze.channelSet.has(i)) continue;
      var sector = T.sectorOfTile(maze, i);
      if (sector !== gate.def.drain && sector !== gate.def.flood) continue;
      var beforeStage = T.floodStageAtStep(maze, i, atStep, run.sectorOffsets, run.planks);
      var afterStage = T.floodStageAtStep(maze, i, atStep, after, run.planks);
      if (sector === gate.def.drain && afterStage < beforeStage) tilesDrying++;
      if (sector === gate.def.flood && afterStage > beforeStage) tilesWorsening++;
    }
    return {
      gateAt: gate.at,
      drain: gate.def.drain,
      flood: gate.def.flood,
      drainName: QUADRANT_SHORT[gate.def.drain],
      floodName: QUADRANT_SHORT[gate.def.flood],
      drainSteps: drainSteps,
      floodSteps: floodSteps,
      tilesDrying: tilesDrying,
      tilesWorsening: tilesWorsening,
      drainsBeaconQuadrant: gate.def.drain === T.sectorOfTile(maze, maze.exit),
      floodsBeaconQuadrant: gate.def.flood === T.sectorOfTile(maze, maze.exit)
    };
  }

  // Drained ground can be charted: opening a gate inks the whole
  // drained quadrant onto the parchment. That makes the trade worth
  // considering even when the water has not started to bind yet — you
  // are buying a map of where you are going with water behind you.
  function chartDrainedQuadrant(run, sector) {
    var maze = run.maze;
    for (var i = 0; i < maze.tiles.length; i++) {
      if (T.sectorOfTile(maze, i) === sector) run.explored.add(i);
    }
  }

  // Every tool use costs one step; the tide does not pause for
  // carpentry, and par already includes the price. Note this function
  // always fires: arming and confirming a sluice preview is a
  // presentation-layer decision, so solver replays stay one call.
  function applyToolUse(run, tool, target) {
    if (run.status !== 'playing' || run.toolsLeft[tool] <= 0) return 'denied';
    var maze = run.maze;
    var adjacent = T.neighboursOf(maze, run.pos).indexOf(target) >= 0;
    if (tool === 'pick') {
      if (!adjacent || !maze.crackedIndexOf.has(target) || run.broken.has(target)) return 'denied';
      run.broken.add(target);
      run.explored.add(target);
      showBanner(run, 'SHORTCUT OPEN', 'good');
    } else if (tool === 'plank') {
      if (!adjacent || !T.isFloorTile(maze, target)) return 'denied';
      if (stageHere(run, target) !== T.STAGE_DEEP || run.planks.has(target)) return 'denied';
      run.planks.add(target);
      showBanner(run, 'PLANK LAID', 'good');
    } else if (tool === 'sluice') {
      var gate = gateUnderPlayer(run);
      if (!gate) return 'denied';
      run.gatesSpent.add(gate.at);
      run.sectorOffsets[gate.def.drain] += maze.tideInterval * T.SLUICE_DRAIN_INTERVALS;
      run.sectorOffsets[gate.def.flood] -= maze.tideInterval * T.SLUICE_FLOOD_INTERVALS;
      chartDrainedQuadrant(run, gate.def.drain);
      showBanner(run, QUADRANT_SHORT[gate.def.drain] + ' DRAINED AND CHARTED · ' +
        QUADRANT_SHORT[gate.def.flood] + ' TAKES THE WATER', 'sluice');
    } else {
      return 'denied';
    }
    run.toolsLeft[tool]--;
    run.toolsUsed[tool]++;
    run.steps += 1;
    refreshRouteSet(run);
    if (checkDrowning(run)) return 'drowned';
    return tool;
  }

  // Cumulative score, alive mid-run rather than saved for the results
  // screen: par is the purse, steps and wrong turns spend it, and inked
  // map earns a little back so exploring stays a real choice.
  function scoreForRun(run) {
    var par = run.maze.solution.parSteps;
    var depthScore = par * 12
      - run.steps * 3
      - run.wrongTurns * 30
      - (run.toolsUsed.pick + run.toolsUsed.sluice + run.toolsUsed.plank) * 12
      + Math.floor(run.explored.size / 6);
    if (run.status === 'finished') depthScore += 250 + Math.max(0, par - run.steps) * 8;
    return run.carriedScore + Math.max(0, depthScore);
  }

  function rankTitleForRun(run) {
    var par = run.maze.solution.parSteps;
    if (run.steps <= par && run.wrongTurns === 0) return 'S · Beacon Keeper';
    if (run.steps <= par * 1.25) return 'A · Tide Reader';
    if (run.steps <= par * 1.6) return 'B · Chart Runner';
    return 'C · Still Breathing';
  }

  // How near the tip of the current branch feels, for drips and
  // dimming. The corridor itself warns before the water arrives.
  function deadEndProximity(run) {
    if (run.onRoute.has(run.pos)) return 0;
    var rank = run.maze.branchRank[run.pos];
    if (rank === undefined || rank < 0) return 0;
    return 1 - Math.min(1, rank / 5);
  }

  // Public surface: create a run, step it, preview and spend tools,
  // read its score.
  T.QUADRANT_SHORT = QUADRANT_SHORT;
  T.createRunState = createRunState;
  T.revealAroundPlayer = revealAroundPlayer;
  T.stageHere = stageHere;
  T.canStandOn = canStandOn;
  T.showBanner = showBanner;
  T.applyPlayerStep = applyPlayerStep;
  T.applyToolUse = applyToolUse;
  T.gateUnderPlayer = gateUnderPlayer;
  T.sluicePreviewFor = sluicePreviewFor;
  T.checkDrowning = checkDrowning;
  T.scoreForRun = scoreForRun;
  T.rankTitleForRun = rankTitleForRun;
  T.deadEndProximity = deadEndProximity;
})();
