// TIDEMAPPER solver and par, rewritten for the sluice/wrong-turn repair.
//
// The search plays by the player's exact rules: where you stand, which
// cracked walls are broken, which channels are planked, which gates are
// spent, and the step counter the tide reads. A depth is only offered
// once this search has proved the beacon reachable alive, and the same
// search can restart from any mid-run state, so the wrong-turn bookkeeping
// can always ask "what would optimal play do from here?" instead of
// punishing the walk toward a pick target it had not priced in.
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var T = root.Tidemapper || (root.Tidemapper = {});

  // A sluice trade is deliberately lopsided. The drained quadrant is held
  // back three tide intervals — real bought time where you are heading —
  // while the flooded quadrant is advanced only one interval, so no tile
  // can ever jump warning straight to deep because a gate opened. Every
  // tile still shows its two warnings before it can drown anyone.
  var SLUICE_DRAIN_INTERVALS = 3;
  var SLUICE_FLOOD_INTERVALS = 1;

  function countBits(mask) {
    var n = 0;
    var m = mask;
    while (m) { m &= m - 1; n++; }
    return n;
  }

  // Sector offsets implied by a set of spent gates, in steps. Positive
  // holds the water back; negative brings it early.
  function sectorOffsetsForGateMask(maze, gateMask) {
    var offsets = [0, 0, 0, 0];
    maze.gates.forEach(function (gate, g) {
      if (!(gateMask & (1 << g))) return;
      offsets[gate.drain] += maze.tideInterval * SLUICE_DRAIN_INTERVALS;
      offsets[gate.flood] -= maze.tideInterval * SLUICE_FLOOD_INTERVALS;
    });
    return offsets;
  }

  function plankSetForMask(maze, plankMask) {
    var set = new Set();
    maze.channels.forEach(function (tile, i) {
      if (plankMask & (1 << i)) set.add(tile);
    });
    return set;
  }

  // Standable at a given step, given the tools spent so far? Broken
  // cracked walls count as floor; deep water never does. Live play and
  // the search share this answer, so par can never promise a tile the
  // player would drown on.
  function solverCanStand(maze, index, steps, brokenMask, plankMask, gateMask) {
    if (!T.isFloorTile(maze, index)) {
      var crackedAt = maze.crackedIndexOf.get(index);
      return crackedAt !== undefined && (brokenMask & (1 << crackedAt)) !== 0;
    }
    var stage = T.floodStageAtStep(maze, index, steps,
      sectorOffsetsForGateMask(maze, gateMask), plankSetForMask(maze, plankMask));
    return stage !== T.STAGE_DEEP;
  }

  // Binary heap keyed by f = g + heuristic. The fifth depth searches
  // hard enough that scanning a list for the next state would show.
  function makeHeap() {
    var items = [];
    function swap(a, b) { var held = items[a]; items[a] = items[b]; items[b] = held; }
    return {
      size: function () { return items.length; },
      push: function (state) {
        items.push(state);
        var i = items.length - 1;
        while (i > 0 && items[(i - 1) >> 1].f > items[i].f) {
          swap(i, (i - 1) >> 1);
          i = (i - 1) >> 1;
        }
      },
      pop: function () {
        var top = items[0];
        var last = items.pop();
        if (items.length) {
          items[0] = last;
          var i = 0;
          for (;;) {
            var left = i * 2 + 1;
            var right = left + 1;
            var smallest = i;
            if (left < items.length && items[left].f < items[smallest].f) smallest = left;
            if (right < items.length && items[right].f < items[smallest].f) smallest = right;
            if (smallest === i) break;
            swap(i, smallest);
            i = smallest;
          }
        }
        return top;
      }
    };
  }

  // A* over the whole run state. The cost being minimised is steps,
  // because steps are the tide's clock: wading shallow water costs two,
  // each tool use costs one, thinking costs nothing.
  //
  // toolCounts is how many *further* uses of each tool are allowed.
  // fromState, when given, is {pos, broken, planks, gates, steps} masks
  // and counters for a run already in progress; without it the search
  // starts fresh in the chart room. Either way the returned route is a
  // list of tiles from the start position to the beacon, with one action
  // word per move between them.
  function solveDepthWithTideAndTools(maze, toolCounts, fromState) {
    var start = fromState || { pos: maze.start, broken: 0, planks: 0, gates: 0, steps: 0 };
    var baseBroken = countBits(start.broken);
    var basePlanks = countBits(start.planks);
    var baseGates = countBits(start.gates);
    var best = new Map();
    var parent = new Map();
    var open = makeHeap();
    var exploredStates = 0;
    // Never prune a continuation just for starting late: the deadline
    // grows with the step the search starts from.
    var deadline = Math.max(maze.floodSpan + maze.tideInterval * 2,
      start.steps + maze.dryPar + maze.tideInterval * 2);
    // Manhattan distance, not corridor distance: a broken wall can make
    // the true remainder shorter than the dry route, and an overestimate
    // would let par walk straight past its own shortcut.
    function heuristic(pos) {
      return Math.abs(T.tileX(maze, pos) - T.tileX(maze, maze.exit)) +
             Math.abs(T.tileY(maze, pos) - T.tileY(maze, maze.exit));
    }
    function keyOf(state) {
      return state.pos + '|' + state.broken + '|' + state.planks + '|' + state.gates;
    }
    function offer(state, fromKey, action) {
      if (state.g > deadline) return;
      var key = keyOf(state);
      if (best.has(key) && best.get(key) <= state.g) return;
      best.set(key, state.g);
      parent.set(key, { from: fromKey, action: action, pos: state.pos });
      state.f = state.g + heuristic(state.pos);
      open.push(state);
    }
    var seedState = {
      pos: start.pos, broken: start.broken, planks: start.planks,
      gates: start.gates, g: start.steps
    };
    best.set(keyOf(seedState), start.steps);
    seedState.f = start.steps + heuristic(start.pos);
    open.push(seedState);

    while (open.size()) {
      var cur = open.pop();
      var curKey = keyOf(cur);
      if (best.get(curKey) < cur.g) continue;
      exploredStates++;
      if (cur.pos === maze.exit) {
        return rebuildSolution(maze, parent, curKey, cur, start, exploredStates);
      }
      var offsets = sectorOffsetsForGateMask(maze, cur.gates);
      var plankSet = plankSetForMask(maze, cur.planks);
      var around = T.neighboursOf(maze, cur.pos);
      // Walk. Shallow water is waded at double cost, and the tile must
      // still be standable when the wade finishes, not just when it starts.
      for (var n = 0; n < around.length; n++) {
        var next = around[n];
        if (!solverCanStand(maze, next, cur.g + 1, cur.broken, cur.planks, cur.gates)) continue;
        // Wading is priced by the water as the step begins, exactly as
        // live play prices it; pricing by the step's end would let par
        // and the player's counter disagree by a step on boundary tiles.
        var stage = T.floodStageAtStep(maze, next, cur.g, offsets, plankSet);
        var cost = stage === T.STAGE_SHALLOW ? 2 : 1;
        if (!solverCanStand(maze, next, cur.g + cost, cur.broken, cur.planks, cur.gates)) continue;
        offer({ pos: next, broken: cur.broken, planks: cur.planks, gates: cur.gates, g: cur.g + cost },
          curKey, 'step');
      }
      // Pick: an adjacent cracked wall becomes a permanent shortcut.
      if (countBits(cur.broken) - baseBroken < toolCounts.pick) {
        maze.cracked.forEach(function (tile, c) {
          if (cur.broken & (1 << c)) return;
          if (around.indexOf(tile) < 0) return;
          if (!solverCanStand(maze, cur.pos, cur.g + 1, cur.broken, cur.planks, cur.gates)) return;
          offer({ pos: cur.pos, broken: cur.broken | (1 << c), planks: cur.planks, gates: cur.gates, g: cur.g + 1 },
            curKey, 'pick');
        });
      }
      // Plank: bridge an adjacent carved deep channel.
      if (countBits(cur.planks) - basePlanks < toolCounts.plank) {
        maze.channels.forEach(function (tile, p) {
          if (cur.planks & (1 << p)) return;
          if (around.indexOf(tile) < 0) return;
          if (!solverCanStand(maze, cur.pos, cur.g + 1, cur.broken, cur.planks, cur.gates)) return;
          offer({ pos: cur.pos, broken: cur.broken, planks: cur.planks | (1 << p), gates: cur.gates, g: cur.g + 1 },
            curKey, 'plank');
        });
      }
      // Sluice: standing on a gate wheel, trade one quadrant's water
      // for another's at the lopsided rate above.
      if (countBits(cur.gates) - baseGates < toolCounts.sluice) {
        maze.gates.forEach(function (gate, g) {
          if (cur.gates & (1 << g)) return;
          if (gate.index !== cur.pos) return;
          var nextGates = cur.gates | (1 << g);
          if (!solverCanStand(maze, cur.pos, cur.g + 1, cur.broken, cur.planks, nextGates)) return;
          offer({ pos: cur.pos, broken: cur.broken, planks: cur.planks, gates: nextGates, g: cur.g + 1 },
            curKey, 'sluice');
        });
      }
    }
    return null;
  }

  function rebuildSolution(maze, parent, goalKey, goal, start, exploredStates) {
    var route = [];
    var actions = [];
    var key = goalKey;
    while (key) {
      var node = parent.get(key);
      if (!node) break;
      route.push(node.pos);
      actions.push(node.action);
      key = node.from;
    }
    route.push(start.pos);
    route.reverse();
    actions.reverse();
    return {
      steps: goal.g,
      route: route,
      actions: actions,
      toolsUsed: {
        pick: countBits(goal.broken),
        plank: countBits(goal.planks),
        sluice: countBits(goal.gates)
      },
      exploredStates: exploredStates
    };
  }

  // Par is the fresh-start optimal step count. Par time assumes a
  // decisive human cadence of about 0.30 seconds per step, matching
  // real runs, so the clock half of par is brisk but believable.
  function computeParForDepth(maze, toolCounts) {
    var solution = solveDepthWithTideAndTools(maze, toolCounts);
    if (!solution) return null;
    solution.parSteps = solution.steps;
    solution.parSeconds = Math.round(solution.steps * 0.30 * 10) / 10;
    return solution;
  }

  // Tiles on some shortest dry route from a position to the beacon.
  // This is only half of the wrong-turn definition: the run state unions
  // it with the solver's optimal route, because the walk to a pick
  // target leaves the dry shortest route on purpose and must not be
  // counted as a mistake.
  function optimalRouteTiles(maze, fromIndex, passable) {
    var distFrom = T.distanceField(maze, fromIndex, passable);
    var distExit = T.distanceField(maze, maze.exit, passable);
    var total = distFrom[maze.exit];
    var onRoute = new Set();
    if (total < 0) return onRoute;
    for (var i = 0; i < maze.tiles.length; i++) {
      if (distFrom[i] >= 0 && distExit[i] >= 0 && distFrom[i] + distExit[i] === total) {
        onRoute.add(i);
      }
    }
    return onRoute;
  }

  // Public surface: the trade rate first (the run state prices its
  // preview from the same numbers), then offsets, search, par, and the
  // dry-route tile set.
  T.SLUICE_DRAIN_INTERVALS = SLUICE_DRAIN_INTERVALS;
  T.SLUICE_FLOOD_INTERVALS = SLUICE_FLOOD_INTERVALS;
  T.sectorOffsetsForGateMask = sectorOffsetsForGateMask;
  T.solverCanStand = solverCanStand;
  T.solveDepthWithTideAndTools = solveDepthWithTideAndTools;
  T.computeParForDepth = computeParForDepth;
  T.optimalRouteTiles = optimalRouteTiles;
})();
