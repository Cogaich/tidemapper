// TIDEMAPPER seeded randomness. A run seed is a promise: the same words
// always carve the same five depths, so a drowned mapmaker can retry the
// exact maze, share it, and have the solver vouch for it before play.
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var T = root.Tidemapper || (root.Tidemapper = {});

  // FNV-1a over the seed text, then an avalanche finish so that near-identical
  // seeds ("kelp-bell-41" versus "kelp-bell-42") build unrelated mazes.
  function hashSeedText(text) {
    var h = 2166136261 >>> 0;
    var s = String(text);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= h >>> 16;
    h = Math.imul(h, 2246822507) >>> 0;
    h ^= h >>> 13;
    return h >>> 0;
  }

  // mulberry32 stream wrapped in the small vocabulary the generator speaks:
  // floats, bounded ints, coin flips, picks, and shuffles. One stream per
  // depth keeps every choice reproducible from the seed alone.
  function createSeededRandom(seedText) {
    var state = hashSeedText(seedText) || 2654435769;
    function nextFloat() {
      state = (state + 1831565813) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    function nextInt(limit) {
      return Math.floor(nextFloat() * limit);
    }
    function rangeInt(low, high) {
      return low + nextInt(high - low + 1);
    }
    function chance(probability) {
      return nextFloat() < probability;
    }
    function pickFromList(list) {
      return list[nextInt(list.length)];
    }
    function shuffleInPlace(list) {
      for (var i = list.length - 1; i > 0; i--) {
        var j = nextInt(i + 1);
        var held = list[i];
        list[i] = list[j];
        list[j] = held;
      }
      return list;
    }
    return {
      nextFloat: nextFloat,
      nextInt: nextInt,
      rangeInt: rangeInt,
      chance: chance,
      pickFromList: pickFromList,
      shuffleInPlace: shuffleInPlace
    };
  }

  // Readable run seeds, built from original harbour words, so the results
  // screen can show a seed a player might actually remember and retype.
  var SEED_HEADS = ['kelp', 'brine', 'shoal', 'reef', 'gull', 'foam', 'tide', 'wreck', 'lamp', 'chart'];
  var SEED_TAILS = ['fall', 'mark', 'song', 'gate', 'stairs', 'bell', 'ink', 'rope', 'stone', 'light'];
  function inventSeedText(random) {
    var rng = random || createSeededRandom(String(Date.now()));
    return rng.pickFromList(SEED_HEADS) + '-' + rng.pickFromList(SEED_TAILS) + '-' + rng.rangeInt(10, 99);
  }

  // Stable per-tile speckle for stone and sand. Rendering detail must not
  // flicker frame to frame, and must not drink from the generator's stream,
  // so it hashes coordinates instead of rolling dice.
  function tileHash(x, y, salt) {
    var h = Math.imul(x + 101, 374761393) ^ Math.imul(y + 57, 668265263) ^ Math.imul(salt + 7, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  // Public surface of this file, in the order the outline should meet it.
  T.hashSeedText = hashSeedText;
  T.createSeededRandom = createSeededRandom;
  T.inventSeedText = inventSeedText;
  T.tileHash = tileHash;
})();
