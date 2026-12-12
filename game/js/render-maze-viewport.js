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
    tile: 44
  };

  // The camera pulls back as the depths grow, so depth 5 reads as the
  // biggest maze on screen, not merely the densest parchment. The
  // mapmaker sprite scales against the tile (below), so pulling back
  // never shrinks the one figure the player controls.
  var TILE_BY_DEPTH = [52, 48, 44, 40, 36];
  function tileSizeForRun(run) {
    return TILE_BY_DEPTH[Math.max(0, Math.min(4, run.depthIndex || 0))];
  }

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

  // Camera in tile coordinates, clamped hard to the maze edge: no empty
  // sea band above the top wall, the frame stays full of maze.
  function cameraForPlayer(run, playerTileX, playerTileY) {
    var maze = run.maze;
    var size = tileSizeForRun(run);
    var viewTilesW = LAYOUT.viewW / size;
    var viewTilesH = LAYOUT.viewH / size;
    var camX = playerTileX + 0.5 - viewTilesW / 2;
    var camY = playerTileY + 0.5 - viewTilesH / 2;
    camX = Math.max(0, Math.min(maze.w - viewTilesW, camX));
    camY = Math.max(0, Math.min(maze.h - viewTilesH, camY));
    if (maze.w < viewTilesW) camX = (maze.w - viewTilesW) / 2;
    if (maze.h < viewTilesH) camY = (maze.h - viewTilesH) / 2;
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
      // Wet sheen plus chevrons pointing the way the water spreads next:
      // toward the neighbouring floor tile that floods latest, which is
      // the direction the front will travel when this tile goes under.
      var sheen = ctx.createLinearGradient(sx, sy + size, sx, sy);
      sheen.addColorStop(0, 'rgba(24,96,110,0.72)');
      sheen.addColorStop(1, 'rgba(46,120,125,0.34)');
      ctx.fillStyle = sheen;
      ctx.fillRect(sx, sy, size, size);
      var dir = floodSpreadDirection(run, index);
      ctx.save();
      ctx.translate(sx + size / 2, sy + size / 2);
      ctx.rotate(Math.atan2(dir.y, dir.x));
      ctx.strokeStyle = 'rgba(205,248,242,0.98)';
      ctx.lineWidth = Math.max(2.6, size * 0.07);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var c = 0; c < 2; c++) {
        var cx = -size * 0.16 + c * size * 0.3;
        ctx.beginPath();
        ctx.moveTo(cx - size * 0.1, -size * 0.2);
        ctx.lineTo(cx + size * 0.1, 0);
        ctx.lineTo(cx - size * 0.1, size * 0.2);
        ctx.stroke();
      }
      ctx.restore();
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
      // Drowned ground: dark water, sinking chevrons, rising bubbles.
      // An icon, not a repeated word.
      ctx.strokeStyle = 'rgba(220,250,248,0.75)';
      ctx.lineWidth = Math.max(2.4, size * 0.06);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var c = 0; c < 2; c++) {
        var cy = sy + size * (0.3 + c * 0.28);
        ctx.beginPath();
        ctx.moveTo(sx + size * 0.3, cy);
        ctx.lineTo(sx + size * 0.5, cy + size * 0.14);
        ctx.lineTo(sx + size * 0.7, cy);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(235,255,252,0.8)';
      for (var b = 0; b < 3; b++) {
        var bx = sx + size * (0.2 + T.tileHash(x, y, b * 3 + 21) * 0.6);
        var by = sy + size * (0.14 + T.tileHash(x, y, b * 3 + 22) * 0.7);
        ctx.beginPath();
        ctx.arc(bx, by, 1.6 + b * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Which way the water travels from this tile: toward the floor
  // neighbour whose own flood starts latest. Dead-end tips therefore
  // point back up their branch — the escape direction and the water's
  // direction are the same arrow, which is the whole lesson.
  function floodSpreadDirection(run, index) {
    var maze = run.maze;
    var best = null;
    var bestStart = -Infinity;
    var around = T.neighboursOf(maze, index);
    for (var i = 0; i < around.length; i++) {
      var j = around[i];
      if (!maze.tiles[j] && !run.broken.has(j)) continue;
      var start = maze.floodStart[j] + run.sectorOffsets[T.sectorOfTile(maze, j)];
      if (start > bestStart) { bestStart = start; best = j; }
    }
    if (best === null) return { x: 0, y: -1 };
    return {
      x: T.tileX(maze, best) - T.tileX(maze, index),
      y: T.tileY(maze, best) - T.tileY(maze, index)
    };
  }

  // The flood front itself: a bright foam edge wherever wet ground
  // meets dry, so the tide reads as a moving line eating the branches,
  // not as tiles quietly changing colour one by one.
  function drawFloodFront(ctx, run, screenX, screenY, size, x0, y0, x1, y1, time) {
    var maze = run.maze;
    ctx.save();
    ctx.lineCap = 'round';
    for (var y = y0; y <= y1; y++) {
      for (var x = x0; x <= x1; x++) {
        var index = y * maze.w + x;
        if (!maze.tiles[index] && !run.broken.has(index)) continue;
        var stage = T.stageHere(run, index);
        if (stage === T.STAGE_DRY) continue;
        var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (var d = 0; d < 4; d++) {
          var nx = x + dirs[d][0];
          var ny = y + dirs[d][1];
          if (nx < 0 || ny < 0 || nx >= maze.w || ny >= maze.h) continue;
          var nIndex = ny * maze.w + nx;
          if (!maze.tiles[nIndex] && !run.broken.has(nIndex)) continue;
          if (T.stageHere(run, nIndex) !== T.STAGE_DRY) continue;
          var sx = screenX(x);
          var sy = screenY(y);
          var wob = Math.sin(time * 0.006 + (x + y) * 1.7) * 1.6;
          ctx.strokeStyle = stage === T.STAGE_DEEP
            ? 'rgba(190,245,240,0.95)' : 'rgba(215,250,244,0.8)';
          ctx.lineWidth = stage === T.STAGE_DEEP ? 4 : 3;
          ctx.beginPath();
          if (dirs[d][0] === 1) {
            ctx.moveTo(sx + size - 1 + wob, sy + 2);
            ctx.lineTo(sx + size - 1 - wob, sy + size / 2);
            ctx.lineTo(sx + size - 1 + wob, sy + size - 2);
          } else if (dirs[d][0] === -1) {
            ctx.moveTo(sx + 1 + wob, sy + 2);
            ctx.lineTo(sx + 1 - wob, sy + size / 2);
            ctx.lineTo(sx + 1 + wob, sy + size - 2);
          } else if (dirs[d][1] === 1) {
            ctx.moveTo(sx + 2, sy + size - 1 + wob);
            ctx.lineTo(sx + size / 2, sy + size - 1 - wob);
            ctx.lineTo(sx + size - 2, sy + size - 1 + wob);
          } else {
            ctx.moveTo(sx + 2, sy + 1 + wob);
            ctx.lineTo(sx + size / 2, sy + 1 - wob);
            ctx.lineTo(sx + size - 2, sy + 1 + wob);
          }
          ctx.stroke();
        }
      }
    }
    ctx.restore();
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
      // A small inked compass rose marks the chart room; no label needed.
      ctx.save();
      ctx.translate(sx + size / 2, sy + size / 2);
      ctx.strokeStyle = 'rgba(90,62,28,0.75)';
      ctx.lineWidth = 2;
      for (var r = 0; r < 4; r++) {
        var a = r * Math.PI / 2 + Math.PI / 4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * size * 0.3, Math.sin(a) * size * 0.3);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(90,62,28,0.9)';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    drawWaterStages(ctx, run, index, sx, sy, size, time);
    if (run.broken.has(index)) drawBrokenRubble(ctx, run, index, sx, sy, size);
    if (run.planks.has(index)) drawPlank(ctx, sx, sy, size);
  }

  // A wall the pick opened stays opened in the picture: a dark jagged
  // hole through the stone, rubble spilled on both sides, dust settled
  // into the corridor. Cause and effect in one tile.
  function drawBrokenRubble(ctx, run, index, sx, sy, size) {
    var x = T.tileX(run.maze, index);
    var y = T.tileY(run.maze, index);
    ctx.save();
    ctx.fillStyle = 'rgba(10,18,28,0.88)';
    ctx.beginPath();
    var pts = 9;
    for (var p = 0; p < pts; p++) {
      var a = p / pts * Math.PI * 2;
      var rr = size * (0.3 + T.tileHash(x, y, p + 31) * 0.16);
      var px = sx + size / 2 + Math.cos(a) * rr;
      var py = sy + size / 2 + Math.sin(a) * rr * 0.82;
      if (p === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,230,200,0.85)';
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    for (var s = 0; s < 7; s++) {
      var rx = sx + size * (0.08 + T.tileHash(x, y, s * 2 + 41) * 0.84);
      var ry = sy + size * (0.1 + T.tileHash(x, y, s * 2 + 42) * 0.8);
      var rs = size * (0.07 + T.tileHash(x, y, s + 51) * 0.09);
      ctx.fillStyle = s % 2 ? '#33506e' : '#24415f';
      ctx.strokeStyle = 'rgba(8,18,30,0.8)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(rx - rs, ry + rs * 0.7);
      ctx.lineTo(rx - rs * 0.2, ry - rs);
      ctx.lineTo(rx + rs, ry + rs * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(216,201,163,0.5)';
    for (var d = 0; d < 6; d++) {
      ctx.beginPath();
      ctx.arc(sx + size * T.tileHash(x, y, d + 61),
        sy + size * T.tileHash(x, y, d + 71), 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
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
    var above = y > 0 ? maze.tiles[index - maze.w] : 0;
    // Stone that varies tile to tile — tone, strata, wear — so a wall
    // run reads as one drowned building, not a row of identical pillars.
    var tone = T.tileHash(x, y, 3);
    var tops = ['#3d5f82', '#38597a', '#33506e', '#40648a'];
    var mids = ['#28476a', '#24415f', '#203a56', '#2a4c70'];
    var pick = Math.floor(tone * 4) % 4;
    ctx.fillStyle = '#16283f';
    ctx.fillRect(sx, sy, size, size);
    var grad = ctx.createLinearGradient(sx, sy, sx + size * 0.3, sy + size);
    grad.addColorStop(0, tops[pick]);
    grad.addColorStop(0.55, mids[pick]);
    grad.addColorStop(1, '#182d45');
    ctx.fillStyle = grad;
    ctx.fillRect(sx, sy, size, size);
    if (above) {
      // Lit top edge only where the wall actually faces a corridor.
      ctx.fillStyle = 'rgba(175,215,240,0.4)';
      ctx.fillRect(sx, sy, size, 4);
    }
    ctx.strokeStyle = 'rgba(8,18,30,0.5)';
    ctx.lineWidth = 1.4;
    var rows = 1 + Math.floor(T.tileHash(x, y, 9) * 2);
    for (var r = 0; r < rows; r++) {
      var rowY = size * (0.3 + r * 0.34 + T.tileHash(x, y, 13 + r) * 0.12);
      ctx.beginPath();
      ctx.moveTo(sx + 2, sy + rowY);
      ctx.lineTo(sx + size - 2, sy + rowY + (T.tileHash(x, y, 17 + r) - 0.5) * 3);
      ctx.stroke();
      var joint = 0.2 + T.tileHash(x, y, 11 + r * 7) * 0.6;
      ctx.beginPath();
      ctx.moveTo(sx + size * joint, sy + rowY - size * 0.24);
      ctx.lineTo(sx + size * joint, sy + rowY);
      ctx.stroke();
    }
    if (T.tileHash(x, y, 23) > 0.72) {
      // Salt stain / algae bloom on the odd block.
      ctx.fillStyle = 'rgba(90,160,140,0.22)';
      ctx.beginPath();
      ctx.ellipse(sx + size * (0.25 + tone * 0.5), sy + size * 0.68,
        size * 0.24, size * 0.13, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (below) {
      ctx.fillStyle = 'rgba(4,12,22,0.45)';
      ctx.fillRect(sx, sy + size - 4, size, 8);
      ctx.fillStyle = 'rgba(190,220,240,0.28)';
      ctx.fillRect(sx, sy + size - 5, size, 2);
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
      // A pick glyph in the corner says "breakable" without a word.
      ctx.save();
      ctx.translate(sx + size * 0.8, sy + size * 0.2);
      ctx.rotate(0.5);
      ctx.strokeStyle = '#f4ead0';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-size * 0.13, -size * 0.02);
      ctx.quadraticCurveTo(0, -size * 0.14, size * 0.13, -size * 0.02);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.08);
      ctx.lineTo(size * 0.05, size * 0.12);
      ctx.stroke();
      ctx.restore();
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
    if (spent) {
      ctx.strokeStyle = 'rgba(240,240,240,0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-size * 0.2, size * 0.2);
      ctx.lineTo(size * 0.2, -size * 0.2);
      ctx.stroke();
    }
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
  }

  // The mapmaker is drawn oversized against the tile, ringed at the feet
  // and outlined in near-black, so the one figure the player controls
  // survives shrinking to a thumbnail on pale sand or dark stone alike.
  function drawPlayerMapmaker(ctx, sx, sy, size, facing, time, wading) {
    var cx = sx + size / 2;
    var cy = sy + size / 2 + Math.sin(time * 0.008) * 1.6;
    // Fixed on-screen stature whatever the camera distance: the sprite
    // is sized in pixels first, tile fraction second.
    var u = Math.max(size * 1.38, 76);
    var ringR = Math.max(size * 0.4, 19);
    ctx.fillStyle = 'rgba(10,20,30,0.4)';
    ctx.beginPath();
    ctx.ellipse(cx, sy + size * 0.92, ringR * 0.9, ringR * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,224,0.95)';
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.ellipse(cx, sy + size * 0.9, ringR, ringR * 0.35, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(24,16,10,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, sy + size * 0.9, ringR * 1.15, ringR * 0.42, 0, 0, Math.PI * 2);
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
    var size = tileSizeForRun(run);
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
    drawFloodFront(ctx, run, screenX, screenY, size, x0, y0, x1, y1, view.time);
    // Ground the lantern has not reached sits in blue dusk — visible,
    // readable, but plainly uncharted. Explored ground stays warm.
    ctx.fillStyle = 'rgba(6,20,38,0.2)';
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        index = y * maze.w + x;
        if (!run.explored.has(index) && index !== maze.exit) {
          ctx.fillRect(screenX(x), screenY(y), size, size);
        }
      }
    }
    // The lantern's own pool of light around the mapmaker, warm against
    // the cold maze; the beacon is drawn after it and outshines it.
    var pcx = screenX(view.playerTileX) + size / 2;
    var pcy = screenY(view.playerTileY) + size / 2;
    var lamp = ctx.createRadialGradient(pcx, pcy, size * 0.6, pcx, pcy, size * 4.6);
    lamp.addColorStop(0, 'rgba(255,226,160,0.20)');
    lamp.addColorStop(0.55, 'rgba(255,214,140,0.07)');
    lamp.addColorStop(1, 'rgba(4,14,26,0.16)');
    ctx.fillStyle = lamp;
    ctx.fillRect(LAYOUT.viewX, LAYOUT.viewY, LAYOUT.viewW, LAYOUT.viewH);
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
    var viewTilesW = LAYOUT.viewW / tileSizeForRun(run);
    var viewTilesH = LAYOUT.viewH / tileSizeForRun(run);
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
  T.tileSizeForRun = tileSizeForRun;
  T.roundedRect = roundedRect;
  T.cameraForPlayer = cameraForPlayer;
  T.drawMazeViewport = drawMazeViewport;
  T.drawBeaconBeam = drawBeaconBeam;
  T.drawWaterStages = drawWaterStages;
  T.drawPlayerMapmaker = drawPlayerMapmaker;
})();
