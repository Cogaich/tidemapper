// TIDEMAPPER input: keyboard and mouse, answered the same frame they are
// pressed. A one-step buffer holds the next turn while a tween finishes,
// so a fast player never loses a corner to animation, and a held key
// repeats at exactly the tween cadence instead of the operating system's.
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var T = root.Tidemapper || (root.Tidemapper = {});

  var DIRECTION_KEYS = {
    ArrowUp: { x: 0, y: -1 }, KeyW: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 }, KeyS: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 }, KeyA: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 }, KeyD: { x: 1, y: 0 }
  };

  function createInputBuffer() {
    var queued = null;
    var held = [];
    return {
      queueBufferedStep: function (dir) { queued = dir; },
      takeBufferedStep: function () {
        var dir = queued;
        queued = null;
        return dir;
      },
      pressDirection: function (code, dir) {
        if (!held.some(function (h) { return h.code === code; })) {
          held.push({ code: code, dir: dir });
        }
        queued = dir;
      },
      releaseDirection: function (code) {
        held = held.filter(function (h) { return h.code !== code; });
      },
      heldDirection: function () {
        return held.length ? held[held.length - 1].dir : null;
      },
      clear: function () { queued = null; held = []; }
    };
  }

  // Legal targets for the selected tool: highlighted in the viewport and
  // clickable. A sluice targets the gate wheel under the mapmaker's feet.
  function toolTargetsFor(run, tool) {
    if (!tool || run.toolsLeft[tool] <= 0) return [];
    var maze = run.maze;
    var around = T.neighboursOf(maze, run.pos);
    if (tool === 'pick') {
      return around.filter(function (tile) {
        return maze.crackedIndexOf.has(tile) && !run.broken.has(tile);
      });
    }
    if (tool === 'plank') {
      return around.filter(function (tile) {
        return T.isFloorTile(maze, tile) && !run.planks.has(tile) &&
          T.stageHere(run, tile) === T.STAGE_DEEP;
      });
    }
    if (tool === 'sluice') {
      for (var g = 0; g < maze.gates.length; g++) {
        if (maze.gates[g].index === run.pos && !run.gatesSpent.has(g)) return [run.pos];
      }
    }
    return [];
  }

  function selectToolTarget(run, tool, tile) {
    return toolTargetsFor(run, tool).indexOf(tile) >= 0 ? tile : -1;
  }

  function bindKeyboardAndMouse(canvas, handlers) {
    root.addEventListener('keydown', function (event) {
      var dir = DIRECTION_KEYS[event.code];
      if (dir) {
        event.preventDefault();
        if (!event.repeat) handlers.onDirectionPress(event.code, dir);
        return;
      }
      if (event.code === 'Digit1') handlers.onToolSelect('pick');
      else if (event.code === 'Digit2') handlers.onToolSelect('sluice');
      else if (event.code === 'Digit3') handlers.onToolSelect('plank');
      else if (event.code === 'KeyP' || event.code === 'Escape') handlers.onAction('pause');
      else if (event.code === 'KeyM') handlers.onAction('mute');
      else if (event.code === 'KeyR') handlers.onAction('retry');
      else if (event.code === 'KeyN') handlers.onAction('new-run');
      else if (event.code === 'Enter' || event.code === 'Space') {
        event.preventDefault();
        handlers.onAction('confirm');
      }
    });
    root.addEventListener('keyup', function (event) {
      if (DIRECTION_KEYS[event.code]) handlers.onDirectionRelease(event.code);
    });
    canvas.addEventListener('pointerdown', function (event) {
      var rect = canvas.getBoundingClientRect();
      handlers.onCanvasClick(
        (event.clientX - rect.left) * canvas.width / rect.width,
        (event.clientY - rect.top) * canvas.height / rect.height);
    });
  }

  // Public surface: buffer, tool targets, and the event binding.
  T.createInputBuffer = createInputBuffer;
  T.toolTargetsFor = toolTargetsFor;
  T.selectToolTarget = selectToolTarget;
  T.bindKeyboardAndMouse = bindKeyboardAndMouse;
})();
