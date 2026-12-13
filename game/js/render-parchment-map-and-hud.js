// TIDEMAPPER parchment panel, rewritten during the sluice repair.
//
// Warm paper beside the cold maze: the map inks in as you explore,
// flooded branches hatch blue, the amber beacon is starred from the
// first second, and the counters stay poster-big. One glance should
// prove the whole game — ink, water, beacon, tide gauge, tool belt,
// live score — even shrunk to a thumbnail.
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var T = root.Tidemapper || (root.Tidemapper = {});

  function formatTime(seconds) {
    var whole = Math.max(0, Math.floor(seconds));
    var mins = Math.floor(whole / 60);
    var secs = whole % 60;
    return mins + ':' + (secs < 10 ? '0' : '') + secs;
  }

  function parchmentBase(ctx, x, y, w, h) {
    var grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, '#efe0bc');
    grad.addColorStop(0.55, '#e6d2a4');
    grad.addColorStop(1, '#d9bf8a');
    ctx.fillStyle = grad;
    T.roundedRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,78,36,0.75)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(140,104,52,0.16)';
    for (var i = 0; i < 90; i++) {
      ctx.fillRect(x + T.tileHash(i, 31, 7) * w, y + T.tileHash(i, 47, 13) * h, 2.2, 2.2);
    }
  }

  // The ink map. Only explored ground is drawn; the rest stays honest
  // blank parchment. Flooded tiles hatch blue so the tide's advance
  // reads straight off the chart, and the walked route is a dark trail.
  // revealAll is for the results screens, where the whole maze and the
  // solver's route may finally be shown.
  function drawParchmentInkMap(ctx, run, rect, revealAll) {
    var maze = run.maze;
    ctx.save();
    ctx.fillStyle = '#f2e4c2';
    T.roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,78,36,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.clip();
    var cell = Math.min(rect.w / maze.w, rect.h / maze.h);
    var ox = rect.x + (rect.w - cell * maze.w) / 2;
    var oy = rect.y + (rect.h - cell * maze.h) / 2;
    function mx(tileX) { return ox + tileX * cell; }
    function my(tileY) { return oy + tileY * cell; }
    ctx.strokeStyle = 'rgba(140,110,60,0.14)';
    ctx.lineWidth = 1;
    for (var gx = 0; gx <= maze.w; gx += 2) {
      ctx.beginPath(); ctx.moveTo(mx(gx), oy); ctx.lineTo(mx(gx), oy + maze.h * cell); ctx.stroke();
    }
    for (var gy = 0; gy <= maze.h; gy += 2) {
      ctx.beginPath(); ctx.moveTo(ox, my(gy)); ctx.lineTo(ox + maze.w * cell, my(gy)); ctx.stroke();
    }
    for (var y = 0; y < maze.h; y++) {
      for (var x = 0; x < maze.w; x++) {
        var index = y * maze.w + x;
        if (!revealAll && !run.explored.has(index)) continue;
        if (!maze.tiles[index] && !run.broken.has(index)) {
          ctx.fillStyle = maze.crackedIndexOf.has(index) ? '#8a6a44' : '#4a3a26';
          ctx.fillRect(mx(x) + 0.5, my(y) + 0.5, cell - 1, cell - 1);
          if (maze.crackedIndexOf.has(index)) {
            ctx.strokeStyle = '#f7ecd2';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(mx(x) + cell * 0.5, my(y) + 1);
            ctx.lineTo(mx(x) + cell * 0.35, my(y) + cell * 0.5);
            ctx.lineTo(mx(x) + cell * 0.6, my(y) + cell - 1);
            ctx.stroke();
          }
          continue;
        }
        var stage = T.stageHere(run, index);
        ctx.fillStyle = stage === T.STAGE_DEEP ? '#0a94c4'
          : stage === T.STAGE_SHALLOW ? '#3fd2e8'
          : stage === T.STAGE_WARNING ? '#a8dcc0' : '#fbf3da';
        ctx.fillRect(mx(x) + 0.5, my(y) + 0.5, cell - 1, cell - 1);
        if (stage >= T.STAGE_SHALLOW) {
          ctx.strokeStyle = 'rgba(230,250,248,0.75)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(mx(x) + 1, my(y) + cell - 1);
          ctx.lineTo(mx(x) + cell - 1, my(y) + 1);
          ctx.stroke();
        }
        if (run.planks.has(index)) {
          ctx.fillStyle = '#8a5a33';
          ctx.fillRect(mx(x) + 1, my(y) + cell * 0.38, cell - 2, cell * 0.24);
        }
      }
    }
    for (var g = 0; g < maze.gates.length; g++) {
      var gate = maze.gates[g];
      if (!revealAll && !run.explored.has(gate.index)) continue;
      ctx.fillStyle = run.gatesSpent.has(g) ? '#7d8a90' : '#2e7f8f';
      ctx.strokeStyle = '#17323a';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(mx(T.tileX(maze, gate.index)) + cell / 2, my(T.tileY(maze, gate.index)) + cell / 2,
        Math.max(3, cell * 0.34), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (revealAll) drawOptimalRouteLine(ctx, run, mx, my, cell);
    // The player's own ink: thick, dark red-brown, drawn over the
    // optimal line so every detour and wrong turn shows against it.
    ctx.strokeStyle = 'rgba(255,250,232,0.9)';
    ctx.lineWidth = Math.max(4.2, cell * 0.42);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (var r = 0; r < run.route.length; r++) {
      var rx = mx(T.tileX(maze, run.route[r])) + cell / 2;
      var ry = my(T.tileY(maze, run.route[r])) + cell / 2;
      if (r === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.stroke();
    ctx.strokeStyle = revealAll ? '#8e2f22' : 'rgba(66,36,12,0.95)';
    ctx.lineWidth = Math.max(2.8, cell * 0.3);
    ctx.beginPath();
    for (var r2 = 0; r2 < run.route.length; r2++) {
      var qx = mx(T.tileX(maze, run.route[r2])) + cell / 2;
      var qy = my(T.tileY(maze, run.route[r2])) + cell / 2;
      if (r2 === 0) ctx.moveTo(qx, qy);
      else ctx.lineTo(qx, qy);
    }
    ctx.stroke();
    if (revealAll) {
      // Red studs where the ink left the optimal route: the wrong
      // turns, marked on the chart they cost.
      var optimal = new Set(maze.solution.route);
      ctx.fillStyle = '#c0392b';
      ctx.strokeStyle = '#fff6e0';
      ctx.lineWidth = 1.6;
      for (var w = 0; w < run.route.length; w++) {
        if (optimal.has(run.route[w])) continue;
        if (w > 0 && !optimal.has(run.route[w - 1])) continue;
        ctx.beginPath();
        ctx.arc(mx(T.tileX(maze, run.route[w])) + cell / 2,
          my(T.tileY(maze, run.route[w])) + cell / 2,
          Math.max(4, cell * 0.34), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    drawMapStar(ctx, mx(T.tileX(maze, maze.exit)) + cell / 2,
      my(T.tileY(maze, maze.exit)) + cell / 2, Math.max(6, cell * 0.55));
    ctx.fillStyle = '#7a3b2e';
    ctx.strokeStyle = '#fff6e0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(mx(T.tileX(maze, run.pos)) + cell / 2, my(T.tileY(maze, run.pos)) + cell / 2,
      Math.max(4, cell * 0.36), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(90,62,28,0.85)';
    ctx.font = 'bold 10px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('NW', rect.x + 7, rect.y + 15);
    ctx.textAlign = 'right';
    ctx.fillText('NE', rect.x + rect.w - 7, rect.y + 15);
    ctx.textAlign = 'left';
    ctx.fillText('SW', rect.x + 7, rect.y + rect.h - 7);
    ctx.textAlign = 'right';
    ctx.fillText('SE', rect.x + rect.w - 7, rect.y + rect.h - 7);
    ctx.restore();
  }

  // The solver's optimal route, teal and dashed, revealed only once the
  // depth is done and the comparison can teach instead of spoil. It runs
  // offset from the tile centres so that even a par-perfect ink route —
  // the same path tile for tile — still reads as two lines, not one.
  // Teal, never amber: amber stays the beacon's alone.
  function drawOptimalRouteLine(ctx, run, mx, my, cell) {
    var route = run.maze.solution.route;
    var off = Math.max(2.5, cell * 0.2);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,250,232,0.85)';
    ctx.lineWidth = Math.max(3.4, cell * 0.34);
    ctx.setLineDash([7, 5]);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (var i = 0; i < route.length; i++) {
      var px = mx(T.tileX(run.maze, route[i])) + cell / 2 + off;
      var py = my(T.tileY(run.maze, route[i])) + cell / 2 + off;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.strokeStyle = '#0e7d8c';
    ctx.lineWidth = Math.max(2.4, cell * 0.24);
    ctx.beginPath();
    for (var j = 0; j < route.length; j++) {
      var qx = mx(T.tileX(run.maze, route[j])) + cell / 2 + off;
      var qy = my(T.tileY(run.maze, route[j])) + cell / 2 + off;
      if (j === 0) ctx.moveTo(qx, qy);
      else ctx.lineTo(qx, qy);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawMapStar(ctx, cx, cy, radius) {
    ctx.save();
    ctx.fillStyle = '#ffb52e';
    ctx.strokeStyle = '#7a4d08';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var angle = -Math.PI / 2 + i * Math.PI / 5;
      var rr = i % 2 === 0 ? radius : radius * 0.45;
      var px = cx + Math.cos(angle) * rr;
      var py = cy + Math.sin(angle) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function counterBox(ctx, x, y, w, label, value, accent) {
    ctx.fillStyle = 'rgba(255,250,232,0.72)';
    T.roundedRect(ctx, x, y, w, 52, 9);
    ctx.fill();
    ctx.strokeStyle = 'rgba(110,78,36,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#6d4f22';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + 17);
    ctx.fillStyle = accent || '#33240f';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText(value, x + w / 2, y + 44);
  }

  function toolBeltRects() {
    var L = T.LAYOUT;
    var y = L.panelY + 512;
    var w = (L.panelW - 36 - 16) / 3;
    return [
      { tool: 'pick', x: L.panelX + 18, y: y, w: w, h: 64 },
      { tool: 'sluice', x: L.panelX + 18 + w + 8, y: y, w: w, h: 64 },
      { tool: 'plank', x: L.panelX + 18 + (w + 8) * 2, y: y, w: w, h: 64 }
    ];
  }

  var TOOL_LABELS = {
    pick: { name: 'PICK', key: '1', hint: 'break cracked' },
    sluice: { name: 'SLUICE', key: '2', hint: 'preview trade' },
    plank: { name: 'PLANK', key: '3', hint: 'bridge deep' }
  };

  function drawToolBelt(ctx, run, selectedTool) {
    var rects = toolBeltRects();
    for (var i = 0; i < rects.length; i++) {
      var rect = rects[i];
      var left = run.toolsLeft[rect.tool];
      var selected = selectedTool === rect.tool;
      ctx.fillStyle = selected ? '#fff3cf' : 'rgba(255,250,232,0.72)';
      T.roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
      ctx.fill();
      ctx.strokeStyle = selected ? '#b57e10' : 'rgba(110,78,36,0.55)';
      ctx.lineWidth = selected ? 3.5 : 1.5;
      ctx.stroke();
      ctx.globalAlpha = left > 0 ? 1 : 0.42;
      drawToolIcon(ctx, rect.tool, rect.x + rect.w / 2, rect.y + 22);
      ctx.fillStyle = '#33240f';
      ctx.font = 'bold 14px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(TOOL_LABELS[rect.tool].name + ' ×' + left, rect.x + rect.w / 2, rect.y + 47);
      ctx.fillStyle = '#6d4f22';
      ctx.font = '11px Georgia, serif';
      ctx.fillText('[' + TOOL_LABELS[rect.tool].key + '] ' + TOOL_LABELS[rect.tool].hint,
        rect.x + rect.w / 2, rect.y + 60);
      ctx.globalAlpha = 1;
    }
  }

  function drawToolIcon(ctx, tool, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineCap = 'round';
    if (tool === 'pick') {
      ctx.strokeStyle = '#5a4632';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-4, 10); ctx.lineTo(6, -8); ctx.stroke();
      ctx.strokeStyle = '#33506e';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-13, -4);
      ctx.quadraticCurveTo(0, -14, 14, -5);
      ctx.stroke();
    } else if (tool === 'sluice') {
      ctx.strokeStyle = '#2e7f8f';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 10, 0, Math.PI * 2); ctx.stroke();
      for (var s = 0; s < 4; s++) {
        var a = s * Math.PI / 2 + 0.4;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 3, Math.sin(a) * 3);
        ctx.lineTo(Math.cos(a) * 10, Math.sin(a) * 10);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#8a5a33';
      T.roundedRect(ctx, -15, -6, 30, 12, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(60,36,16,0.8)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(-15, 0); ctx.lineTo(15, 0); ctx.stroke();
    }
    ctx.restore();
  }

  function drawTideGaugeAndCounters(ctx, run) {
    var L = T.LAYOUT;
    var x = L.panelX + 18;
    var w = L.panelW - 36;
    var y = L.panelY + 396;
    var next = T.stepsUntilNextFlood(run.maze, run.steps, run.sectorOffsets);
    ctx.fillStyle = '#5d421c';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('TIDE RISES IN ' + next + (next === 1 ? ' STEP' : ' STEPS'), x, y + 4);
    ctx.textAlign = 'right';
    ctx.fillText('PAR ' + run.maze.solution.parSteps, x + w, y + 4);
    ctx.fillStyle = 'rgba(90,62,28,0.25)';
    T.roundedRect(ctx, x, y + 12, w, 16, 8);
    ctx.fill();
    var frac = Math.min(1, run.steps / Math.max(1, run.maze.floodSpan));
    var grad = ctx.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, '#2e8fa3');
    grad.addColorStop(1, '#0d4a5e');
    ctx.fillStyle = grad;
    if (frac > 0.01) {
      T.roundedRect(ctx, x, y + 12, Math.max(16, w * frac), 16, 8);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(23,50,58,0.7)';
    ctx.lineWidth = 1.5;
    T.roundedRect(ctx, x, y + 12, w, 16, 8);
    ctx.stroke();
    var boxW = (w - 24) / 4;
    var by = y + 42;
    counterBox(ctx, x, by, boxW, 'SCORE', String(T.scoreForRun(run)), '#7a4d08');
    counterBox(ctx, x + boxW + 8, by, boxW, 'TIME', formatTime(run.elapsedSeconds));
    counterBox(ctx, x + (boxW + 8) * 2, by, boxW, 'STEPS', String(run.steps));
    counterBox(ctx, x + (boxW + 8) * 3, by, boxW, 'WRONG', String(run.wrongTurns),
      run.wrongTurns ? '#9c3324' : '#33240f');
  }

  // A legend big enough to actually read, in two rows, with the same
  // icons the maze wears. No footer: seed and ink percentage live on
  // the results screen, where they belong.
  function drawHookAndLegend(ctx, run, view) {
    var L = T.LAYOUT;
    var x = L.panelX + 18;
    var y = L.panelY + 612;
    ctx.textAlign = 'left';
    var rows = [
      [['#a8dcc0', 'warning'], ['#3fd2e8', 'shallow ×2'], ['#0a94c4', 'deep']],
      [['#8a6a44', 'cracked'], ['#2e7f8f', 'sluice'], ['#ffb52e', 'beacon']]
    ];
    ctx.font = 'bold 15.5px Georgia, serif';
    for (var r = 0; r < rows.length; r++) {
      var cx = x;
      for (var i = 0; i < rows[r].length; i++) {
        ctx.fillStyle = rows[r][i][0];
        T.roundedRect(ctx, cx, y + r * 27 - 14, 18, 18, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(70,48,20,0.75)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = '#4a3410';
        ctx.fillText(rows[r][i][1], cx + 23, y + r * 27);
        cx += 23 + ctx.measureText(rows[r][i][1]).width + 16;
      }
    }
    ctx.fillStyle = '#5d421c';
    ctx.font = '13px Georgia, serif';
    var prompt = view.tutorialText ||
      'WASD move · 1/2/3 tools · P pause · M mute';
    ctx.fillText(prompt, x, y + 54);
  }

  function drawParchmentPanel(ctx, run, view) {
    var L = T.LAYOUT;
    parchmentBase(ctx, L.panelX, L.panelY, L.panelW, L.panelH);
    ctx.fillStyle = '#33240f';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('TIDEMAPPER', L.panelX + 18, L.panelY + 42);
    ctx.fillStyle = '#8a2f1d';
    ctx.font = 'bold 19px Georgia, serif';
    ctx.fillText('DEAD ENDS FLOOD FIRST', L.panelX + 18, L.panelY + 68);
    ctx.fillStyle = '#5d421c';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillText('DEPTH ' + (run.depthIndex + 1) + '/5 · ' + run.maze.config.name.toUpperCase(),
      L.panelX + 18, L.panelY + 92);
    drawParchmentInkMap(ctx, run,
      { x: L.panelX + 18, y: L.panelY + 104, w: L.panelW - 36, h: 278 }, false);
    drawTideGaugeAndCounters(ctx, run);
    drawToolBelt(ctx, run, view.selectedTool);
    drawHookAndLegend(ctx, run, view);
  }

  // Public surface: panel, ink map, gauge, belt, legend, belt geometry.
  T.formatTime = formatTime;
  T.drawParchmentPanel = drawParchmentPanel;
  T.drawParchmentInkMap = drawParchmentInkMap;
  T.drawTideGaugeAndCounters = drawTideGaugeAndCounters;
  T.drawToolBelt = drawToolBelt;
  T.drawHookAndLegend = drawHookAndLegend;
  T.toolBeltRects = toolBeltRects;
})();
