// TIDEMAPPER tide: the one rule this maze bends. Water never rises evenly;
// it hunts the dead ends first, so a wrong turn is not merely wasted steps,
// it is standing where the sea arrives earliest. The flood order is derived
// from maze topology alone, which keeps it fair, learnable, and provable.
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var T = root.Tidemapper || (root.Tidemapper = {});

  var STAGE_DRY = 0;
  var STAGE_WARNING = 1;
  var STAGE_SHALLOW = 2;
  var STAGE_DEEP = 3;
  var STAGE_NAMES = ['dry', 'warning', 'shallow', 'deep'];
  var SECTOR_NAMES = ['north-west', 'north-east', 'south-west', 'south-east'];

  function tileIndex(maze, x, y) {
    return y * maze.w + x;
  }
  function tileX(maze, index) {
    return index % maze.w;
  }
  function tileY(maze, index) {
    return Math.floor(index / maze.w);
  }
  function neighboursOf(maze, index) {
    var x = tileX(maze, index);
    var y = tileY(maze, index);
    var out = [];
    if (x > 0) out.push(index - 1);
    if (x < maze.w - 1) out.push(index + 1);
    if (y > 0) out.push(index - maze.w);
    if (y < maze.h - 1) out.push(index + maze.w);
    return out;
  }
  function isFloorTile(maze, index) {
    return maze.tiles[index] === 1;
  }
  function floorNeighbours(maze, index) {
    return neighboursOf(maze, index).filter(function (j) { return isFloorTile(maze, j); });
  }

  // Leaf pruning: strip corridor tiles with at most one surviving neighbour,
  // round after round. The round that strips a tile is its branch rank.
  // Dead-end tips rank 0, the corridor behind them ranks 1, and the skeleton
  // of through-routes is never stripped, so it ranks above everything.
  function computeBranchRank(maze) {
    var total = maze.w * maze.h;
    var rank = new Int32Array(total).fill(-1);
    var degree = new Int32Array(total);
    var alive = new Uint8Array(total);
    var i;
    for (i = 0; i < total; i++) {
      if (!isFloorTile(maze, i)) continue;
      alive[i] = 1;
      degree[i] = floorNeighbours(maze, i).length;
    }
    var frontier = [];
    for (i = 0; i < total; i++) {
      if (alive[i] && degree[i] <= 1 && i !== maze.start && i !== maze.exit) frontier.push(i);
    }
    var round = 0;
    while (frontier.length) {
      var next = [];
      for (var f = 0; f < frontier.length; f++) {
        var tile = frontier[f];
        if (!alive[tile]) continue;
        alive[tile] = 0;
        rank[tile] = round;
        var around = neighboursOf(maze, tile);
        for (var n = 0; n < around.length; n++) {
          var other = around[n];
          if (!alive[other]) continue;
          degree[other]--;
          if (degree[other] <= 1 && other !== maze.start && other !== maze.exit) next.push(other);
        }
      }
      frontier = next;
      round++;
    }
    var skeletonRank = round + 2;
    for (i = 0; i < total; i++) {
      if (isFloorTile(maze, i) && rank[i] < 0) rank[i] = skeletonRank;
    }
    return { rank: rank, skeletonRank: skeletonRank };
  }

  // Breadth-first distances over floor tiles. Par, wrong-turn bookkeeping,
  // and feature placement all read the maze through this one lens.
  function distanceField(maze, fromIndex, passable) {
    var dist = new Int32Array(maze.w * maze.h).fill(-1);
    var queue = [fromIndex];
    dist[fromIndex] = 0;
    for (var head = 0; head < queue.length; head++) {
      var around = neighboursOf(maze, queue[head]);
      for (var n = 0; n < around.length; n++) {
        var other = around[n];
        if (dist[other] >= 0) continue;
        if (passable ? !passable(other) : !isFloorTile(maze, other)) continue;
        dist[other] = dist[queue[head]] + 1;
        queue.push(other);
      }
    }
    return dist;
  }

  // Branch rank becomes the step at which a tile first gets wet. Dead ends
  // flood near the start of the span; the skeleton holds out to its end. A
  // small distance-to-exit term makes far ground marginally wetter, so
  // dawdling near the beacon is never free either.
  function computeFloodOrderDeadEndsFirst(maze, spanSteps) {
    var branch = computeBranchRank(maze);
    var distExit = distanceField(maze, maze.exit);
    var floodStart = new Int32Array(maze.w * maze.h);
    var maxDist = 1;
    var i;
    for (i = 0; i < distExit.length; i++) if (distExit[i] > maxDist) maxDist = distExit[i];
    for (i = 0; i < maze.tiles.length; i++) {
      if (!isFloorTile(maze, i)) continue;
      var rankFrac = branch.rank[i] / (branch.skeletonRank + 1);
      var farFrac = distExit[i] >= 0 ? distExit[i] / maxDist : 1;
      var frac = Math.pow(rankFrac, 1.12) * 0.86 + farFrac * 0.14;
      floodStart[i] = Math.round(frac * spanSteps);
    }
    // Chart room and beacon stair are the last dry ground in the building.
    floodStart[maze.start] = spanSteps + maze.tideInterval * 3;
    floodStart[maze.exit] = spanSteps + maze.tideInterval * 3;
    maze.branchRank = branch.rank;
    maze.skeletonRank = branch.skeletonRank;
    maze.distToExit = distExit;
    maze.floodStart = floodStart;
    maze.floodSpan = spanSteps;
    return floodStart;
  }

  // The four quadrants a sluice gate trades water between.
  function sectorOfTile(maze, index) {
    var east = tileX(maze, index) >= maze.w / 2 ? 1 : 0;
    var south = tileY(maze, index) >= maze.h / 2 ? 2 : 0;
    return east + south;
  }

  // Stage of one tile after `steps` player steps. Sluice offsets shift a
  // whole sector's flood later (drained) or earlier (flooded). Carved deep
  // channels sit below the waterline: always deep until a plank bridges them.
  function floodStageAtStep(maze, index, steps, sectorOffsets, planks) {
    if (!isFloorTile(maze, index)) return STAGE_DRY;
    if (maze.channelSet && maze.channelSet.has(index)) {
      return planks && planks.has(index) ? STAGE_DRY : STAGE_DEEP;
    }
    var start = maze.floodStart[index] + (sectorOffsets ? sectorOffsets[sectorOfTile(maze, index)] : 0);
    if (steps < start) return STAGE_DRY;
    if (steps < start + maze.tideInterval) return STAGE_WARNING;
    if (steps < start + maze.tideInterval * 2) return STAGE_SHALLOW;
    return STAGE_DEEP;
  }

  // Fairness contract: the first warning chevron at a dead-end tip buys a
  // full warning interval plus a full shallow interval before deep water,
  // and every tile on the way out floods later than the tip. Nobody drowns
  // without two visible warnings and a dry road home.
  function escapeBudgetForDeadEnd(maze) {
    return maze.tideInterval * 2;
  }

  // Dead-end tips, for drip audio, map hatching, and staging checks.
  function deadEndTips(maze) {
    var tips = [];
    for (var i = 0; i < maze.tiles.length; i++) {
      if (!isFloorTile(maze, i) || i === maze.start || i === maze.exit) continue;
      if (floorNeighbours(maze, i).length <= 1) tips.push(i);
    }
    return tips;
  }

  // Steps until the next tile anywhere changes stage; drives the tide gauge
  // countdown so the player always knows when the water moves next.
  function stepsUntilNextFlood(maze, steps, sectorOffsets) {
    var best = Infinity;
    for (var i = 0; i < maze.tiles.length; i++) {
      if (!isFloorTile(maze, i)) continue;
      var start = maze.floodStart[i] + (sectorOffsets ? sectorOffsets[sectorOfTile(maze, i)] : 0);
      for (var m = 0; m < 3; m++) {
        var mark = start + maze.tideInterval * m;
        if (mark > steps && mark - steps < best) best = mark - steps;
      }
    }
    return best === Infinity ? 0 : best;
  }

  // Public surface: stage constants first, then the flood-order machinery.
  T.STAGE_DRY = STAGE_DRY;
  T.STAGE_WARNING = STAGE_WARNING;
  T.STAGE_SHALLOW = STAGE_SHALLOW;
  T.STAGE_DEEP = STAGE_DEEP;
  T.STAGE_NAMES = STAGE_NAMES;
  T.SECTOR_NAMES = SECTOR_NAMES;
  T.tileIndex = tileIndex;
  T.tileX = tileX;
  T.tileY = tileY;
  T.neighboursOf = neighboursOf;
  T.floorNeighbours = floorNeighbours;
  T.isFloorTile = isFloorTile;
  T.computeBranchRank = computeBranchRank;
  T.distanceField = distanceField;
  T.computeFloodOrderDeadEndsFirst = computeFloodOrderDeadEndsFirst;
  T.sectorOfTile = sectorOfTile;
  T.floodStageAtStep = floodStageAtStep;
  T.escapeBudgetForDeadEnd = escapeBudgetForDeadEnd;
  T.deadEndTips = deadEndTips;
  T.stepsUntilNextFlood = stepsUntilNextFlood;
})();
