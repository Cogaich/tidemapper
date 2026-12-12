// TIDEMAPPER audio, synthesised live with WebAudio and no asset files.
// The telling sound is the drip: it quickens and sinks in pitch as a dead
// end closes around the mapmaker, teaching the flood order by ear.
(function () {
  'use strict';
  var root = typeof window !== 'undefined' ? window : globalThis;
  var T = root.Tidemapper || (root.Tidemapper = {});

  function createTideAudio() {
    var ctx = null;
    var master = null;
    var muted = false;
    try {
      muted = !!(root.localStorage && root.localStorage.getItem('tidemapper-muted') === '1');
    } catch (err) { muted = false; }

    // Browsers only allow audio after a gesture, so the context is born on
    // the first key or click and never blocks the first frame of play.
    function ensureContext() {
      if (ctx) {
        if (ctx.state === 'suspended') ctx.resume();
        return true;
      }
      var Factory = root.AudioContext || root.webkitAudioContext;
      if (!Factory) return false;
      ctx = new Factory();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);
      return true;
    }

    function tone(freqFrom, freqTo, seconds, type, volume, delay) {
      if (!ensureContext()) return;
      var start = ctx.currentTime + (delay || 0);
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freqFrom, start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), start + seconds);
      gain.gain.setValueAtTime(volume || 0.2, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(start + seconds + 0.02);
    }

    function noiseBurst(seconds, filterFreq, volume, delay) {
      if (!ensureContext()) return;
      var start = ctx.currentTime + (delay || 0);
      var length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
      var buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      var source = ctx.createBufferSource();
      source.buffer = buffer;
      var filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq;
      var gain = ctx.createGain();
      gain.gain.value = volume;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(start);
    }

    function playStep() { noiseBurst(0.07, 700, 0.10); }
    function playWade() { noiseBurst(0.22, 420, 0.22); tone(180, 90, 0.18, 'sine', 0.08); }
    function playBump() { tone(90, 55, 0.12, 'triangle', 0.25); }

    // proximity 0 is open corridor, 1 is the drowned tip of a branch.
    function playDripAtPitch(proximity) {
      var base = 1250 - proximity * 650;
      tone(base, base * 0.45, 0.14, 'sine', 0.10 + proximity * 0.10);
    }

    function playToolSound(tool) {
      if (tool === 'pick') {
        noiseBurst(0.16, 1800, 0.30);
        noiseBurst(0.30, 500, 0.22, 0.05);
        tone(140, 60, 0.25, 'triangle', 0.20, 0.03);
      } else if (tool === 'plank') {
        tone(160, 80, 0.16, 'triangle', 0.30);
        noiseBurst(0.18, 600, 0.16, 0.02);
      } else if (tool === 'sluice') {
        noiseBurst(0.9, 350, 0.30);
        noiseBurst(0.7, 900, 0.14, 0.15);
        tone(220, 110, 0.8, 'sine', 0.10);
      }
    }

    function playBeaconChime() {
      var notes = [523, 659, 784, 1046];
      for (var i = 0; i < notes.length; i++) tone(notes[i], notes[i], 0.7, 'sine', 0.16, i * 0.13);
      noiseBurst(1.2, 2400, 0.05, 0.1);
    }

    function playDrownMuffle() {
      tone(300, 45, 1.4, 'sine', 0.28);
      noiseBurst(1.2, 300, 0.24);
    }

    function setMuted(next) {
      muted = !!next;
      if (master) master.gain.value = muted ? 0 : 0.5;
      try {
        if (root.localStorage) root.localStorage.setItem('tidemapper-muted', muted ? '1' : '0');
      } catch (err) { /* storage may refuse on file pages; play on anyway */ }
      return muted;
    }

    return {
      ensureContext: ensureContext,
      playStep: playStep,
      playWade: playWade,
      playBump: playBump,
      playDripAtPitch: playDripAtPitch,
      playToolSound: playToolSound,
      playBeaconChime: playBeaconChime,
      playDrownMuffle: playDrownMuffle,
      setMuted: setMuted,
      isMuted: function () { return muted; }
    };
  }

  // One factory is the whole public surface; sounds hang off its return.
  T.createTideAudio = createTideAudio;
})();
