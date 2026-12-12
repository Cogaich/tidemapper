// TIDEMAPPER maze generation. Five depths, each adding exactly one idea:
// ink and water first, then cracked stone, sluice trades, deep channels,
// and finally everything at once under the tightest tide. No maze is
// offered until the solver has proved it survivable; bad seeds are
// rejected inside generation and never reach the player.
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var T = root.Tidemapper || (root.Tidemapper = {});

  var DEPTHS = [
    { name: 'First Ink', w: 15, h: 11, tideInterval: 16, spanFactor: 2.5, loops: 2,
      tools: { pick: 0, sluice: 0, plank: 0 }, cracked: 0, gates: 0, channels: 0,
      lesson: 'Dead ends flood first. Ink your way to the amber beacon.' },
    { name: 'Cracked Stone', w: 19, h: 13, tideInterval: 15, spanFactor: 1.9, loops: 5,
      tools: { pick: 2, sluice: 0, plank: 0 }, cracked: 4, gates: 0, channels: 0,
      lesson: 'A pick breaks one cracked wall. Shortcuts cost a step.' },
    { name: 'Sluice Trade', w: 23, h: 15, tideInterval: 14, spanFactor: 1.8, loops: 7,
      tools: { pick: 1, sluice: 2, plank: 0 }, cracked: 4, gates: 3, channels: 0,
      lesson: 'A sluice drains one quadrant and floods another. Choose.' },
    { name: 'Deep Water', w: 27, h: 19, tideInterval: 13, spanFactor: 1.65, loops: 9,
      tools: { pick: 1, sluice: 1, plank: 3 }, cracked: 5, gates: 3, channels: 3,
      lesson: 'Deep channels need a plank, or a long way round.' },
    { name: 'The Beacon Stair', w: 31, h: 21, tideInterval: 12, spanFactor: 1.5, loops: 12,
      tools: { pick: 2, sluice: 2, plank: 3 }, cracked: 6, gates: 4, channels: 4,
      lesson: 'Everything you have learned, with the tide at your heels.' }
  ];

  // Backtracker carve on the odd lattice: a perfect maze first, rich in the
  // dead ends the tide will hunt, then a handful of loops knocked through
  // so a route can be re-planned when water closes a corridor behind you.
  function carvePerfectMaze(rng, w, h) {
    var tiles = new Uint8Array(w * h);
    var stack = [{ x: 1, y: 1 }];
    tiles[w + 1] = 1;
    var dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
    while (stack.length) {
      var cell = stack[stack.length - 1];
      var options = [];
      for (var d = 0; d < dirs.length; d++) {
        var nx = cell.x + dirs[d][0];
        var ny = cell.y + dirs[d][1];
        if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && !tiles[ny * w + nx]) {
          options.push({ x: nx, y: ny });
        }
      }
      if (!options.length) { stack.pop(); continue; }
      var next = rng.pickFromList(options);
      tiles[((cell.y + next.y) / 2) * w + (cell.x + next.x) / 2] = 1;
      tiles[next.y * w + next.x] = 1;
      stack.push(next);
    }
    return tiles;
  }

  function knockLoops(rng, maze, count) {
    var candidates = [];
    for (var y = 1; y < maze.h - 1; y++) {
      for (var x = 1; x < maze.w - 1; x++) {
        var i = y * maze.w + x;
        if (maze.tiles[i]) continue;
        var horizontal = maze.tiles[i - 1] && maze.tiles[i + 1] && !maze.tiles[i - maze.w] && !maze.tiles[i + maze.w];
        var vertical = maze.tiles[i - maze.w] && maze.tiles[i + maze.w] && !maze.tiles[i - 1] && !maze.tiles[i + 1];
        if (horizontal || vertical) candidates.push(i);
      }
    }
    rng.shuffleInPlace(candidates);
    for (var c = 0; c < Math.min(count, candidates.length); c++) maze.tiles[candidates[c]] = 1;
  }

  // The chart room sits low and west; the beacon is the far, high corner.
  // Every run is a climb out of the drowning part of the building.
  function placeStartAndBeacon(maze) {
    maze.start = (maze.h - 2) * maze.w + 1;
    var dist = T.distanceField(maze, maze.start);
    var best = maze.start;
    var bestScore = -1;
    for (var i = 0; i < maze.tiles.length; i++) {
      if (!maze.tiles[i] || dist[i] < 0) continue;
      var score = dist[i] + (maze.h - T.tileY(maze, i)) * 1.5 + T.tileX(maze, i) * 0.6;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    maze.exit = best;
    maze.dryPar = dist[best];
  }

  // A cracked wall earns its place only where breaking it truly changes the
  // route, so every candidate is priced by the steps the shortcut saves.
  function placeCrackedWalls(rng, maze, count) {
    var distStart = T.distanceField(maze, maze.start);
    var distExit = T.distanceField(maze, maze.exit);
    var priced = [];
    for (var y = 1; y < maze.h - 1; y++) {
      for (var x = 1; x < maze.w - 1; x++) {
        var i = y * maze.w + x;
        if (maze.tiles[i]) continue;
        var pairs = [[i - 1, i + 1], [i - maze.w, i + maze.w]];
        for (var p = 0; p < pairs.length; p++) {
          var a = pairs[p][0];
          var b = pairs[p][1];
          if (!maze.tiles[a] || !maze.tiles[b]) continue;
          if (distStart[a] < 0 || distExit[b] < 0 || distStart[b] < 0 || distExit[a] < 0) continue;
          var via = Math.min(distStart[a] + 2 + distExit[b], distStart[b] + 2 + distExit[a]);
          var saving = maze.dryPar - via;
          // Worth a pick, never half the maze: a shortcut that erases the
          // depth is priced out, however tempting the wall looks.
          if (saving >= 5 && saving <= 15) priced.push({ index: i, saving: saving, jitter: rng.nextFloat() });
        }
      }
    }
    priced.sort(function (a, b) { return (b.saving + b.jitter * 3) - (a.saving + a.jitter * 3); });
    var chosen = [];
    for (var c = 0; c < priced.length && chosen.length < count; c++) {
      var spot = priced[c].index;
      var crowded = chosen.some(function (other) {
        return Math.abs(T.tileX(maze, other) - T.tileX(maze, spot)) +
               Math.abs(T.tileY(maze, other) - T.tileY(maze, spot)) < 4;
      });
      if (!crowded && chosen.indexOf(spot) < 0) chosen.push(spot);
    }
    maze.cracked = chosen;
    maze.crackedIndexOf = new Map(chosen.map(function (tile, at) { return [tile, at]; }));
    maze.bestCrackedSaving = priced.length ? priced[0].saving : 0;
  }

  // Gates stand near quadrant borders on plausible routes, and each trades
  // a different pair of quadrants, so no two sluice decisions feel alike.
  function placeSluiceGates(rng, maze, count) {
    var distStart = T.distanceField(maze, maze.start);
    var distExit = T.distanceField(maze, maze.exit);
    var candidates = [];
    for (var i = 0; i < maze.tiles.length; i++) {
      if (!maze.tiles[i] || i === maze.start || i === maze.exit) continue;
      var nearBorder = Math.abs(T.tileX(maze, i) - maze.w / 2) <= 2 ||
                       Math.abs(T.tileY(maze, i) - maze.h / 2) <= 2;
      var onPlausibleRoute = distStart[i] + distExit[i] <= maze.dryPar + 10;
      if (nearBorder && onPlausibleRoute) candidates.push(i);
    }
    rng.shuffleInPlace(candidates);
    var trades = [[3, 0], [1, 2], [2, 1], [0, 3], [3, 1], [1, 0]];
    var gates = [];
    for (var c = 0; c < candidates.length && gates.length < count; c++) {
      var spot = candidates[c];
      var crowded = gates.some(function (gate) {
        return Math.abs(T.tileX(maze, gate.index) - T.tileX(maze, spot)) +
               Math.abs(T.tileY(maze, gate.index) - T.tileY(maze, spot)) < 6;
      });
      if (crowded) continue;
      var trade = trades[gates.length % trades.length];
      gates.push({ index: spot, drain: trade[0], flood: trade[1] });
    }
    maze.gates = gates;
  }

  // Deep channels are cut across the dry optimal route itself: spend a
  // plank, or go and find the long way round that the loops make possible.
  function placeDeepChannels(rng, maze, count) {
    var route = dryRouteTiles(maze);
    var channels = [];
    if (route.length > 12) {
      for (var s = 0; s < count; s++) {
        var frac = count === 1 ? 0.55 : 0.3 + 0.5 * (s / (count - 1));
        var at = Math.floor(route.length * frac) + rng.rangeInt(-2, 2);
        var tile = route[Math.max(2, Math.min(route.length - 3, at))];
        if (tile !== maze.start && tile !== maze.exit && channels.indexOf(tile) < 0) channels.push(tile);
      }
    }
    maze.channels = channels;
    maze.channelSet = new Set(channels);
  }

  function dryRouteTiles(maze) {
    var distExit = T.distanceField(maze, maze.exit);
    var route = [maze.start];
    var at = maze.start;
    while (at !== maze.exit && distExit[at] > 0) {
      var around = T.floorNeighbours(maze, at);
      var moved = false;
      for (var n = 0; n < around.length; n++) {
        if (distExit[around[n]] === distExit[at] - 1) { at = around[n]; moved = true; break; }
      }
      if (!moved) break;
      route.push(at);
    }
    return route;
  }

  function buildCandidateMaze(seedText, depthIndex) {
    var config = DEPTHS[depthIndex];
    var rng = T.createSeededRandom(seedText + '::depth-' + (depthIndex + 1));
    var maze = {
      depthIndex: depthIndex,
      config: config,
      w: config.w,
      h: config.h,
      tideInterval: config.tideInterval,
      tiles: carvePerfectMaze(rng, config.w, config.h),
      cracked: [],
      crackedIndexOf: new Map(),
      gates: [],
      channels: [],
      channelSet: new Set()
    };
    knockLoops(rng, maze, config.loops);
    placeStartAndBeacon(maze);
    placeCrackedWalls(rng, maze, config.cracked);
    placeSluiceGates(rng, maze, config.gates);
    placeDeepChannels(rng, maze, config.channels);
    T.computeFloodOrderDeadEndsFirst(maze, Math.round(maze.dryPar * config.spanFactor));
    return maze;
  }

  // The gate every candidate must pass: provably solvable under tide and
  // tools, enough dead ends for the twist to bite, and a tool decision
  // worth making on each depth that introduces a tool.
  function rejectUnsolvableSeed(maze) {
    var solution = T.computeParForDepth(maze, maze.config.tools);
    if (!solution) return 'unsolvable under tide and tools';
    if (T.deadEndTips(maze).length < 5) return 'too few dead ends';
    if (maze.config.cracked > 0 && maze.bestCrackedSaving < 5) return 'no worthwhile shortcut';
    if (maze.config.channels > 0 && maze.channels.length < 2) return 'channels missing';
    if (solution.steps < maze.dryPar * 0.45) return 'shortcut trivialises the depth';
    maze.solution = solution;
    return null;
  }

  function generateDepthMaze(seedText, depthIndex) {
    for (var attempt = 0; attempt < 80; attempt++) {
      var derived = attempt === 0 ? seedText : seedText + '#' + attempt;
      var maze = buildCandidateMaze(derived, depthIndex);
      if (!rejectUnsolvableSeed(maze)) {
        maze.seedText = seedText;
        maze.attempt = attempt;
        return maze;
      }
    }
    throw new Error('No solvable maze found for seed ' + seedText + ' depth ' + (depthIndex + 1));
  }

  // Public surface: the five depth recipes, then the carving machinery.
  T.DEPTHS = DEPTHS;
  T.carvePerfectMaze = carvePerfectMaze;
  T.placeCrackedWalls = placeCrackedWalls;
  T.placeSluiceGates = placeSluiceGates;
  T.placeDeepChannels = placeDeepChannels;
  T.dryRouteTiles = dryRouteTiles;
  T.generateDepthMaze = generateDepthMaze;
  T.rejectUnsolvableSeed = rejectUnsolvableSeed;
})();
