// TIDEMAPPER maze viewport: dark blue stone, pale sand, teal water, and
// amber kept for the beacon alone so the way out is findable at a glance.
// Lit wall tops, soft shadows, and labelled hazards keep every corridor
// and flood stage readable even shrunk to a thumbnail.
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var T = root.Tidemapper || (root.Tidemapper = {});

  var LAYOUT = {
    width: 1280, height: 720,
    viewX: 22, viewY: 22, viewW: 814, viewH: 676,
    panelX: 852, panelY: 22, panelW: 406, panelH: 676,
    tile: 56
  };

  function roundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  // Camera in tile coordinates, clamped with one tile of sea margin so the
  // maze edge reads as drowned wall rather than a hard crop of the world.
  function cameraForPlayer(run, playerTileX, playerTileY) {
    var maze = run.maze;
    var viewTilesW = LAYOUT.viewW / LAYOUT.tile;
    var viewTilesH = LAYOUT.viewH / LAYOUT.tile;
    var camX = playerTileX + 0.5 - viewTilesW / 2;
    var camY = playerTileY + 0.5 - viewTilesH / 2;
    camX = Math.max(-1, Math.min(maze.w + 1 - viewTilesW, camX));
    camY = Math.max(-1, Math.min(maze.h + 1 - viewTilesH, camY));
    if (maze.w + 2 < viewTilesW) camX = (maze.w - viewTilesW) / 2;
    if (maze.h + 2 < viewTilesH) camY = (maze.h - viewTilesH) / 2;
    return { x: camX, y: camY };
  }

  // Flood stages never rely on colour alone: warning wears chevrons,
  // shallow wears ripples, deep wears a cross-hatch and its own name.
  function drawWaterStages(ctx, run, index, sx, sy, size, time) {
    var stage = T.stageHere(run, index);
    if (stage === T.STAGE_DRY) return;
    var x = T.tileX(run.maze, index);
    var y = T.tileY(run.maze, index);
    if (stage === T.STAGE_WARNING) {
      ctx.fillStyle = 'rgba(46,90,96,0.45)';
      ctx.fillRect(sx, sy, size, size);
      ctx.strokeStyle = 'rgba(190,240,235,0.95)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (var c = 0; c < 2; c++) {
        var cy = sy + size * (0.34 + c * 0.3);
        ctx.beginPath();
        ctx.moveTo(sx + size * 0.28, cy);
        ctx.lineTo(sx + size * 0.5, cy - size * 0.13);
        ctx.lineTo(sx + size * 0.72, cy);
        ctx.stroke();
      }
      return;
    }
    var deep = stage === T.STAGE_DEEP;
    var grad = ctx.createLinearGradient(sx, sy, sx, sy + size);
    grad.addColorStop(0, deep ? '#0d4a5e' : '#1d7d8c');
    grad.addColorStop(1, deep ? '#07303f' : '#14616f');
    ctx.fillStyle = grad;
    ctx.fillRect(sx, sy, size, size);
    ctx.strokeStyle = deep ? 'rgba(160,225,230,0.35)' : 'rgba(200,245,240,0.55)';
    ctx.lineWidth = 2;
    for (var r = 0; r < 3; r++) {
      var phase = time * 0.002 + (x * 3 + y * 5 + r * 2) * 0.7;
      var ry = sy + size * (0.25 + r * 0.25) + Math.sin(phase) * 2;
      ctx.beginPath();
      for (var px = 0; px <= size; px += 7) {
        var wy = ry + Math.sin(phase + px * 0.22) * 2.2;
        if (px === 0) ctx.moveTo(sx + px + 3, wy);
        else ctx.lineTo(sx + px - 3, wy);
      }
      ctx.stroke();
    }
    if (deep) {
      ctx.strokeStyle = 'rgba(220,250,248,0.5)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(sx + 6, sy + 6); ctx.lineTo(sx + size - 6, sy + size - 6);
      ctx.moveTo(sx + size - 6, sy + 6); ctx.lineTo(sx + 6, sy + size - 6);
      ctx.stroke();
      ctx.fillStyle = 'rgba(235,255,252,0.92)';
      ctx.font = 'bold 11px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('DEEP', sx + size / 2, sy + size - 6);
    }
  }

  function drawFloorTile(ctx, run, index, sx, sy, size, time) {
    var x = T.tileX(run.maze, index);
    var y = T.tileY(run.maze, index);
    ctx.fillStyle = (x + y) % 2 === 0 ? '#d9c49a' : '#cfb98d';
    ctx.fillRect(sx, sy, size, size);
    ctx.fillStyle = 'rgba(120,92,52,0.35)';
    for (var s = 0; s < 5; s++) {
      ctx.fillRect(sx + T.tileHash(x, y, s * 2 + 1) * (size - 4),
        sy + T.tileHash(x, y, s * 2 + 2) * (size - 4), 2.4, 2.4);
    }
    if (run.visited.has(index)) {
      ctx.fillStyle = 'rgba(90,64,32,0.13)';
      ctx.fillRect(sx, sy, size, size);
    }
    if (index === run.maze.start) {
      ctx.fillStyle = 'rgba(70,48,20,0.85)';
      ctx.font = 'bold 10px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('CHART ROOM', sx + size / 2, sy + size - 6);
    }
    drawWaterStages(ctx, run, index, sx, sy, size, time);
    if (run.planks.has(index)) drawPlank(ctx, sx, sy, size);
  }

  function drawPlank(ctx, sx, sy, size) {
    ctx.save();
    ctx.translate(sx + size / 2, sy + size / 2);
    ctx.rotate(-0.06);
    ctx.fillStyle = '#8a5a33';
    roundedRect(ctx, -size * 0.46, -size * 0.2, size * 0.92, size * 0.4, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,36,16,0.8)';
    ctx.lineWidth = 2;
    for (var p = -1; p <= 1; p++) {
      ctx.beginPath();
      ctx.moveTo(-size * 0.46, p * size * 0.13);
      ctx.lineTo(size * 0.46, p * size * 0.13);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawWallTile(ctx, run, index, sx, sy, size) {
    var maze = run.maze;
    var x = T.tileX(maze, index);
    var y = T.tileY(maze, index);
    var below = y + 1 < maze.h ? maze.tiles[index + maze.w] : 0;
    ctx.fillStyle = '#16283f';
    ctx.fillRect(sx, sy, size, size);
    var grad = ctx.createLinearGradient(sx, sy, sx, sy + size);
    grad.addColorStop(0, '#38597a');
    grad.addColorStop(0.55, '#24415f');
    grad.addColorStop(1, '#182d45');
    ctx.fillStyle = grad;
    ctx.fillRect(sx + 1, sy + 1, size - 2, size - 2);
    ctx.fillStyle = 'rgba(165,205,235,0.32)';
    ctx.fillRect(sx + 1, sy + 1, size - 2, 5);
    ctx.strokeStyle = 'rgba(8,18,30,0.55)';
    ctx.lineWidth = 1.5;
    var row = T.tileHash(x, y, 9) > 0.5 ? 0.38 : 0.62;
    ctx.beginPath();
    ctx.moveTo(sx + 3, sy + size * row);
    ctx.lineTo(sx + size - 3, sy + size * row);
    var joint = 0.3 + T.tileHash(x, y, 11) * 0.4;
    ctx.moveTo(sx + size * joint, sy + 4);
    ctx.lineTo(sx + size * joint, sy + size * row);
    ctx.stroke();
    if (below) {
      ctx.fillStyle = 'rgba(4,12,22,0.4)';
      ctx.fillRect(sx, sy + size - 3, size, 7);
    }
    if (maze.crackedIndexOf.has(index) && !run.broken.has(index)) {
      ctx.strokeStyle = 'rgba(240,230,200,0.95)';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx + size * 0.5, sy + 5);
      ctx.lineTo(sx + size * 0.38, sy + size * 0.34);
      ctx.lineTo(sx + size * 0.58, sy + size * 0.55);
      ctx.lineTo(sx + size * 0.42, sy + size - 6);
      ctx.moveTo(sx + size * 0.38, sy + size * 0.34);
      ctx.lineTo(sx + size * 0.16, sy + size * 0.48);
      ctx.moveTo(sx + size * 0.58, sy + size * 0.55);
      ctx.lineTo(sx + size * 0.82, sy + size * 0.68);
      ctx.stroke();
      ctx.fillStyle = '#f4ead0';
      ctx.font = 'bold 10px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('CRACKED', sx + size / 2, sy + size - 5);
    }
  }

  function drawSluiceGate(ctx, run, gate, sx, sy, size, spent) {
    ctx.save();
    ctx.translate(sx + size / 2, sy + size / 2);
    ctx.fillStyle = spent ? '#5c6a72' : '#2e7f8f';
    ctx.strokeStyle = '#dff6f2';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#eafffb';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    for (var s = 0; s < 4; s++) {
      var a = s * Math.PI / 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * size * 0.08, Math.sin(a) * size * 0.08);
      ctx.lineTo(Math.cos(a) * size * 0.27, Math.sin(a) * size * 0.27);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(spent ? 'SPENT' : 'SLUICE', 0, size * 0.47);
    ctx.restore();
  }

  // The beacon is the brightest thing in any frame it appears in, with a
  // slow rotating beam; amber means exit, here and everywhere else.
  function drawBeaconBeam(ctx, sx, sy, size, time, lit) {
    var cx = sx + size / 2;
    var cy = sy + size / 2;
    var pulse = 1 + Math.sin(time * 0.004) * 0.12;
    var glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 1.5 * pulse);
    glow.addColorStop(0, 'rgba(255,196,64,0.85)');
    glow.addColorStop(0.35, 'rgba(255,166,32,0.38)');
    glow.addColorStop(1, 'rgba(255,166,32,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - size * 1.6, cy - size * 1.6, size * 3.2, size * 3.2);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(time * 0.0006);
    ctx.fillStyle = 'rgba(255,190,70,0.20)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(size * 3.4, -size * 0.55);
    ctx.lineTo(size * 3.4, size * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#3a2c18';
    ctx.fillRect(cx - 7, cy - 4, 14, size * 0.42);
    ctx.fillStyle = lit ? '#ffe9a8' : '#ffb52e';
    ctx.strokeStyle = '#7a4d08';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy - size * 0.14, size * 0.21 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff7dd';
    ctx.beginPath();
    ctx.arc(cx - 3, cy - size * 0.2, size * 0.07, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5a3a06';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('BEACON', cx, sy + size - 4);
  }

  // The mapmaker is drawn oversized against the tile, ringed at the feet
  // and outlined in near-black, so the one figure the player controls
  // survives shrinking to a thumbnail on pale sand or dark stone alike.
  function drawPlayerMapmaker(ctx, sx, sy, size, facing, time, wading) {
    var cx = sx + size / 2;
    var cy = sy + size / 2 + Math.sin(time * 0.008) * 1.6;
    var u = size * 1.38;
    ctx.fillStyle = 'rgba(10,20,30,0.4)';
    ctx.beginPath();
    ctx.ellipse(cx, sy + size * 0.92, size * 0.36, size * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,224,0.95)';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.ellipse(cx, sy + size * 0.9, size * 0.4, size * 0.14, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(24,16,10,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, sy + size * 0.9, size * 0.46, size * 0.17, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#8e2f22';
    ctx.strokeStyle = '#2a140d';
    ctx.lineWidth = 3;
    roundedRect(ctx, cx - u * 0.19, cy - u * 0.04, u * 0.38, u * 0.46, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f2e6c8';
    ctx.fillRect(cx - u * 0.19, cy + u * 0.17, u * 0.38, 6);
    ctx.fillStyle = '#f0c8a0';
    ctx.strokeStyle = '#2a140d';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy - u * 0.18, u * 0.175, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1d3d55';
    ctx.strokeStyle = '#0d1c28';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(cx, cy - u * 0.3, u * 0.31, u * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    roundedRect(ctx, cx - u * 0.17, cy - u * 0.48, u * 0.34, u * 0.2, 5);
    ctx.fill();
    ctx.stroke();
    var lx = cx + facing.x * size * 0.34 + size * 0.26;
    var ly = cy + size * 0.14 + facing.y * size * 0.16;
    var lampGlow = ctx.createRadialGradient(lx, ly, 1, lx, ly, size * 0.85);
    lampGlow.addColorStop(0, 'rgba(255,244,200,0.5)');
    lampGlow.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = lampGlow;
    ctx.fillRect(lx - size, ly - size, size * 2, size * 2);
    ctx.fillStyle = '#fff2c4';
    ctx.strokeStyle = '#4a360f';
    ctx.lineWidth = 2.6;
    roundedRect(ctx, lx - 7, ly - 10, 14, 20, 4);
    ctx.fill();
    ctx.stroke();
    if (wading) {
      ctx.strokeStyle = 'rgba(220,250,248,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, sy + size * 0.82, size * 0.34, size * 0.11, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawMazeViewport(ctx, run, view) {
    var maze = run.maze;
    var size = LAYOUT.tile;
    ctx.save();
    roundedRect(ctx, LAYOUT.viewX, LAYOUT.viewY, LAYOUT.viewW, LAYOUT.viewH, 16);
    ctx.clip();
    var sea = ctx.createLinearGradient(0, LAYOUT.viewY, 0, LAYOUT.viewY + LAYOUT.viewH);
    sea.addColorStop(0, '#0a1e30');
    sea.addColorStop(1, '#061422');
    ctx.fillStyle = sea;
    ctx.fillRect(LAYOUT.viewX, LAYOUT.viewY, LAYOUT.viewW, LAYOUT.viewH);
    var cam = cameraForPlayer(run, view.playerTileX, view.playerTileY);
    var shakeX = view.shake ? (Math.random() - 0.5) * view.shake : 0;
    var shakeY = view.shake ? (Math.random() - 0.5) * view.shake : 0;
    function screenX(tileX) { return LAYOUT.viewX + (tileX - cam.x) * size + shakeX; }
    function screenY(tileY) { return LAYOUT.viewY + (tileY - cam.y) * size + shakeY; }
    var x0 = Math.max(0, Math.floor(cam.x));
    var y0 = Math.max(0, Math.floor(cam.y));
    var x1 = Math.min(maze.w - 1, Math.ceil(cam.x + LAYOUT.viewW / size));
    var y1 = Math.min(maze.h - 1, Math.ceil(cam.y + LAYOUT.viewH / size));
    var x, y, index;
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        index = y * maze.w + x;
        if (maze.tiles[index] || run.broken.has(index)) {
          drawFloorTile(ctx, run, index, screenX(x), screenY(y), size, view.time);
        }
      }
    }
    for (var g = 0; g < maze.gates.length; g++) {
      var gate = maze.gates[g];
      drawSluiceGate(ctx, run, gate, screenX(T.tileX(maze, gate.index)),
        screenY(T.tileY(maze, gate.index)), size, run.gatesSpent.has(g));
    }
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        index = y * maze.w + x;
        if (!maze.tiles[index] && !run.broken.has(index)) {
          drawWallTile(ctx, run, index, screenX(x), screenY(y), size);
        }
      }
    }
    if (view.selectedTool) drawToolTargets(ctx, run, view, screenX, screenY, size);
    drawBeaconBeam(ctx, screenX(T.tileX(maze, maze.exit)), screenY(T.tileY(maze, maze.exit)),
      size, view.time, run.status === 'finished');
    drawBeaconEdgeArrow(ctx, run, cam, view.time);
    drawPlayerMapmaker(ctx, screenX(view.playerTileX), screenY(view.playerTileY), size,
      run.facing, view.time, T.stageHere(run, run.pos) === T.STAGE_SHALLOW);
    drawParticles(ctx, view.particles, screenX, screenY);
    // A dead end you can feel coming: the frame itself darkens at the edges
    // as the branch narrows, before any water is visible at all.
    var proximity = T.deadEndProximity(run);
    if (proximity > 0.05 && run.status === 'playing') {
      var dim = ctx.createRadialGradient(
        LAYOUT.viewX + LAYOUT.viewW / 2, LAYOUT.viewY + LAYOUT.viewH / 2, LAYOUT.viewW * 0.22,
        LAYOUT.viewX + LAYOUT.viewW / 2, LAYOUT.viewY + LAYOUT.viewH / 2, LAYOUT.viewW * 0.62);
      dim.addColorStop(0, 'rgba(4,14,24,0)');
      dim.addColorStop(1, 'rgba(4,14,24,' + (0.42 * proximity).toFixed(3) + ')');
      ctx.fillStyle = dim;
      ctx.fillRect(LAYOUT.viewX, LAYOUT.viewY, LAYOUT.viewW, LAYOUT.viewH);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(190,215,230,0.5)';
    ctx.lineWidth = 2;
    roundedRect(ctx, LAYOUT.viewX, LAYOUT.viewY, LAYOUT.viewW, LAYOUT.viewH, 16);
    ctx.stroke();
  }

  function drawToolTargets(ctx, run, view, screenX, screenY, size) {
    var targets = T.toolTargetsFor(run, view.selectedTool);
    ctx.save();
    ctx.strokeStyle = '#ffe9a8';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([7, 5]);
    for (var i = 0; i < targets.length; i++) {
      roundedRect(ctx, screenX(T.tileX(run.maze, targets[i])) + 4,
        screenY(T.tileY(run.maze, targets[i])) + 4, size - 8, size - 8, 8);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Amber at the viewport edge always points home, even when the beacon is
  // three corridors away and the parchment is still mostly blank.
  function drawBeaconEdgeArrow(ctx, run, cam, time) {
    var maze = run.maze;
    var ex = T.tileX(maze, maze.exit) + 0.5;
    var ey = T.tileY(maze, maze.exit) + 0.5;
    var viewTilesW = LAYOUT.viewW / LAYOUT.tile;
    var viewTilesH = LAYOUT.viewH / LAYOUT.tile;
    if (ex > cam.x && ex < cam.x + viewTilesW && ey > cam.y && ey < cam.y + viewTilesH) return;
    var angle = Math.atan2(ey - (T.tileY(maze, run.pos) + 0.5), ex - (T.tileX(maze, run.pos) + 0.5));
    var cx = LAYOUT.viewX + LAYOUT.viewW / 2 + Math.cos(angle) * (LAYOUT.viewW / 2 - 44);
    var cy = LAYOUT.viewY + LAYOUT.viewH / 2 + Math.sin(angle) * (LAYOUT.viewH / 2 - 44);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    var pulse = 1 + Math.sin(time * 0.005) * 0.1;
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#ffb52e';
    ctx.strokeStyle = '#7a4d08';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-12, -13);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-12, 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#ffd97a';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('BEACON', cx, cy + 30);
  }

  function drawParticles(ctx, particles, screenX, screenY) {
    if (!particles) return;
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(screenX(p.x), screenY(p.y), p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Public surface: layout first, because the parchment panel shares it.
  T.LAYOUT = LAYOUT;
  T.roundedRect = roundedRect;
  T.cameraForPlayer = cameraForPlayer;
  T.drawMazeViewport = drawMazeViewport;
  T.drawBeaconBeam = drawBeaconBeam;
  T.drawWaterStages = drawWaterStages;
  T.drawPlayerMapmaker = drawPlayerMapmaker;
})();
