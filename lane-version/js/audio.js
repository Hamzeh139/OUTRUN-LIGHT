/*
 * Outrun Light: sound and music.
 *
 * Everything is synthesised with WebAudio. The file has five parts:
 *   1. Music data      chords, hook, and what each stage plays (plain data, easy to retune)
 *   2. Sample builder  drums, impacts, glass and so on, rendered once into short buffers
 *   3. Engine          buses, mixer, riser, ambience, sequencer, effects. Takes any BaseAudioContext,
 *                      so the same graph can be rendered offline for tests
 *   4. Public API      OL.audio, which owns the real AudioContext and never throws
 *
 * Signal path:
 *   music layers -> muffle filter -> duck --+
 *   effects, ambience, riser, reverb -------+-> worldGate -> pauseGate --+-> limiter -> clipper -> master -> out
 *   heartbeat ----------------------------------------------^            |
 *   interface sounds ----------------------------------------------------^
 */
(function () {
  'use strict';

  var root = typeof window !== 'undefined' ? window : globalThis;
  var OL = root.OL = root.OL || {};

  // ---------------------------------------------------------------------------------------------
  // 1. Music data. Key: A minor / C major throughout. Notes are MIDI numbers, A4 = 69.
  // ---------------------------------------------------------------------------------------------

  // root: bass note. tones: the triad as pitch classes. scale: the pentatonic that suits the chord
  // (used for spark streaks). pad: a close voicing with small moves between chords. color: added note.
  var CHORDS = {
    Am: { root: 33, tones: [9, 0, 4], scale: [9, 0, 2, 4, 7], pad: [57, 60, 64, 69], color: 71 },
    F: { root: 29, tones: [5, 9, 0], scale: [5, 7, 9, 0, 2], pad: [57, 60, 65, 69], color: 67 },
    C: { root: 36, tones: [0, 4, 7], scale: [0, 2, 4, 7, 9], pad: [55, 60, 64, 67], color: 71 },
    G: { root: 31, tones: [7, 11, 2], scale: [7, 9, 11, 2, 4], pad: [55, 59, 62, 67], color: 64 },
    Dm: { root: 38, tones: [2, 5, 9], scale: [2, 5, 7, 9, 0], pad: [57, 62, 65, 69], color: 64 },
    Em: { root: 28, tones: [4, 7, 11], scale: [4, 7, 9, 11, 2], pad: [55, 59, 64, 67], color: 62 }
  };

  // The hook. One entry per chord: [sixteenth, length, note]. The rhythm (3 3 6 2 2) never changes, and that
  // is what makes it stick. Long notes are always chord tones.
  var HOOK = [
    [[0, 3, 69], [3, 3, 72], [6, 6, 76], [12, 2, 74], [14, 2, 72]],
    [[0, 3, 72], [3, 3, 69], [6, 6, 72], [12, 2, 74], [14, 2, 76]],
    [[0, 3, 79], [3, 3, 76], [6, 6, 79], [12, 2, 76], [14, 2, 74]],
    [[0, 3, 74], [3, 3, 71], [6, 10, 74]],
    [[0, 3, 69], [3, 3, 72], [6, 6, 76], [12, 2, 74], [14, 2, 72]],
    [[0, 3, 72], [3, 3, 69], [6, 6, 72], [12, 2, 74], [14, 2, 76]],
    [[0, 3, 77], [3, 3, 74], [6, 6, 81], [12, 2, 79], [14, 2, 77]],
    [[0, 3, 79], [3, 3, 74], [6, 10, 71]]
  ];
  var HOOK_CHORDS = ['Am', 'F', 'C', 'G', 'Am', 'F', 'Dm', 'G'];

  // The same rhythm turned into a climbing sequence, for the run-up to light speed.
  var CLIMB = [
    [[0, 3, 69], [3, 3, 72], [6, 6, 77], [12, 2, 76], [14, 2, 74]],
    [[0, 3, 71], [3, 3, 74], [6, 6, 79], [12, 2, 77], [14, 2, 76]],
    [[0, 3, 72], [3, 3, 76], [6, 6, 81], [12, 2, 79], [14, 2, 76]],
    [[0, 3, 79], [3, 3, 76], [6, 10, 79]],
    [[0, 3, 69], [3, 3, 72], [6, 6, 77], [12, 2, 76], [14, 2, 74]],
    [[0, 3, 71], [3, 3, 74], [6, 6, 79], [12, 2, 77], [14, 2, 76]],
    [[0, 3, 72], [3, 3, 76], [6, 6, 81], [12, 2, 79], [14, 2, 81]],
    [[0, 3, 83], [3, 3, 79], [6, 10, 74]]
  ];
  var CLIMB_CHORDS = ['F', 'G', 'Am', 'C', 'F', 'G', 'Am', 'G'];

  // Bass patterns: [sixteenth, length, semitones above the root, velocity]
  var BASS = {
    calm: [[0, 7, 0, 0.8], [8, 3, 7, 0.55], [12, 3, 12, 0.5]],
    funk: [[0, 2, 0, 1], [2, 1, 12, 0.7], [3, 1, 0, 0.55], [6, 2, 12, 0.85], [8, 1, 0, 0.9], [10, 2, 7, 0.75],
      [13, 1, 12, 0.7], [14, 2, 0, 0.85]],
    drive: [[0, 3, 0, 1], [3, 3, 0, 0.85], [6, 2, 12, 0.8], [8, 3, 0, 1], [11, 3, 0, 0.85], [14, 2, 7, 0.8]],
    drone: [[0, 15, 0, 0.8]],
    heavy: [[0, 7, 0, 1], [7, 1, 0, 0.6], [10, 3, 0, 0.85], [14, 2, 7, 0.75]],
    pulse: [[2, 2, 0, 0.95], [6, 2, 0, 0.9], [10, 2, 0, 0.95], [14, 2, 12, 0.85]],
    gallop: [[2, 1, 0, 0.9], [3, 1, 0, 0.75], [6, 1, 0, 0.9], [7, 1, 12, 0.8], [10, 1, 0, 0.9], [11, 1, 0, 0.75],
      [14, 1, 7, 0.9], [15, 1, 12, 0.8]]
  };

  // Drum grids, one character per sixteenth: X loud, x medium, s soft, . rest.
  // hold is the number of bars each chord lasts. The hook is stretched to match, so it always agrees with the chords.
  var STAGES = [
    { name: 'menu', chords: HOOK_CHORDS, hold: 1, swing: 0, hook: HOOK, on: 'glass', oct: 12, rest: true,
      kick: '................', snare: '................', bass: 'calm', drive: 0, cut: 380, bright: 0.3 },
    { name: 'park', chords: HOOK_CHORDS, hold: 1, swing: 0.1, hook: HOOK, on: 'pluck', oct: 0,
      kick: 'x.......x.s.....', kit: 'kickSoft', snare: '................', bass: 'calm', drive: 0, cut: 420, bright: 0.4 },
    { name: 'city', chords: HOOK_CHORDS, hold: 1, swing: 0.16, hook: HOOK, on: 'lead', oct: 0, stab: true,
      kick: 'X...X...X...X.s.', kit: 'kick', snare: '....X.......X..s', snap: 'clap', bass: 'funk', drive: 0.15,
      cut: 900, bright: 0.45 },
    { name: 'desert', chords: HOOK_CHORDS, hold: 1, swing: 0, hook: HOOK, on: 'lead', oct: 0, stab: true, fill: true,
      kick: 'X..x..x.X..x..x.', kit: 'kickBig', snare: '....X.......X...', snap: 'snareBig', bass: 'drive', drive: 0.75,
      cut: 1100, bright: 0.7 },
    { name: 'orbit', chords: HOOK_CHORDS, hold: 2, swing: 0, hook: HOOK, on: 'glass', oct: 12, arpGlass: true,
      kick: 'x...............', kit: 'kickSoft', snare: '................', bass: 'drone', drive: 0, cut: 260, bright: 0.35 },
    { name: 'planets', chords: HOOK_CHORDS, hold: 2, swing: 0, hook: HOOK, on: 'brass', oct: -12, fill: true,
      kick: 'X.....x...s.....', kit: 'kickBig', snare: '........X.......', snap: 'snareBig', bass: 'heavy', drive: 0.55,
      cut: 520, bright: 0.45 },
    { name: 'starbow', chords: CLIMB_CHORDS, hold: 1, swing: 0, hook: CLIMB, on: 'lead', oct: 0, arp: 'up', build: true,
      kick: 'X...X...X...X...', kit: 'kick', snare: '....x.......x...', snap: 'clap', bass: 'pulse', drive: 0.3,
      cut: 700, bright: 0.5 },
    { name: 'beyond', chords: HOOK_CHORDS, hold: 1, swing: 0, hook: HOOK, on: 'lead', oct: 12, arp: 'up', stab: true, fill: true,
      kick: 'X...X...X...X...', kit: 'kickBig', snare: '....X.......X...', snap: 'snareBig', bass: 'gallop', drive: 0.6,
      cut: 1300, bright: 0.85 }
  ];

  // Beyond light, every doubling of speed moves to the next of these. Anything not named comes from the stage above.
  var VARIATIONS = [
    {},
    { harmony: true, arp: 'wave', bass: 'drive' },
    { hook: CLIMB, chords: CLIMB_CHORDS, oct: 12, arp: 'up', kick: 'X.........X.....', bass: 'heavy' },
    { harmony: true, arp: 'fall', kick: 'X..x..x.X..x..x.', bass: 'pulse' },
    { arp: 'wave', kick: 'X.....x...X.....', snare: '....X..s.s..X...', oct: 0, bass: 'gallop', echo: true },
    { hook: CLIMB, chords: CLIMB_CHORDS, harmony: true, oct: 0, arp: 'fall', bass: 'drive', echo: true }
  ];

  // Level of every layer in each stage: menu, 1 to 7.
  var LEVELS = {
    kick: [0, 0.55, 0.8, 0.9, 0.45, 0.95, 0.8, 0.95],
    snare: [0, 0, 0.5, 0.75, 0, 0.8, 0.45, 0.75],
    perc: [0, 1, 1.1, 1, 0.8, 0.95, 1, 1],
    bass: [0.25, 0.4, 0.7, 0.62, 0.5, 0.72, 0.65, 0.7],
    pluck: [0.55, 1.6, 0.6, 0, 0, 0, 0.6, 0],
    stab: [0, 0, 0.5, 0.35, 0, 0, 0, 0.35],
    lead: [0, 0, 1.25, 1.5, 0, 0, 1.35, 1.35],
    pad: [0.6, 0.35, 0.3, 0.35, 0.75, 0.4, 0.4, 0.45],
    glass: [1.1, 0, 0, 0, 1.6, 0.5, 0.5, 0.5],
    arp: [0, 0, 0, 0, 0, 0, 0.6, 0.5],
    brass: [0, 0, 0, 0, 0, 1.2, 0, 0.35],
    choir: [0, 0, 0, 0, 0.25, 0.25, 0.75, 0.5]
  };
  var LAYERS = Object.keys(LEVELS);

  // The order in which the light barrier strips the music away.
  var STRIP = ['perc', 'snare', 'stab', 'arp', 'bass', 'kick', 'lead', 'brass', 'pluck', 'glass', 'choir', 'pad'];

  var ARPS = {
    up: [0, 1, 2, 3, 4, 5, 6, 7, 5, 4, 3, 2, 1, 2, 3, 4],
    wave: [0, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 7, 6, 4, 3, 1],
    fall: [7, 6, 5, 4, 6, 5, 4, 3, 5, 4, 3, 2, 4, 3, 2, 1],
    glass: [0, 2, 4, 1, 3, 5, 2, 4]
  };

  var LIGHT_KMH = 1079252849;
  var P_LIGHT = 150;            // charge at which light speed is reached
  var P_WHEEL = 44;             // charge at which legs become a wheel
  var BPM_MIN = 96, BPM_MAX = 180;
  var LOOKAHEAD = 0.25;         // seconds of music scheduled ahead
  var MAX_VOICES = 32;

  // ---------------------------------------------------------------------------------------------
  // Small helpers
  // ---------------------------------------------------------------------------------------------

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function num(x, d) { return typeof x === 'number' && isFinite(x) ? x : d; }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function smooth(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }

  function makeRandom(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function bpmFor(p) { return BPM_MIN + (BPM_MAX - BPM_MIN) * clamp(p / P_LIGHT, 0, 1); }

  /** The nth note (from 0) of a set of pitch classes, counting up from a lowest note. */
  function ladder(classes, low, n) {
    var m = low;
    for (;;) {
      if (classes.indexOf(m % 12) >= 0) { if (n <= 0) return m; n--; }
      m++;
    }
  }

  // ---------------------------------------------------------------------------------------------
  // 2. Sample builder. Each sample is rendered in plain JavaScript once, on first use or while idle.
  // ---------------------------------------------------------------------------------------------

  /** Renders to plain arrays at 48 kHz without needing an audio context, so work can start on the title screen. */
  function SampleBank() {
    var sr = 48000;
    var rnd = makeRandom(20481);
    var TAU = Math.PI * 2;
    var cache = {};

    function white() { return rnd() * 2 - 1; }
    function arr(sec) { return new Float32Array(Math.max(1, Math.floor(sec * sr))); }

    /** State variable filter. Frequency can move at any time without clicks. */
    function Filter(q) { this.a = 0; this.b = 0; this.k = 1 / q; this.lp = this.bp = this.hp = 0; this.set(1000); }
    Filter.prototype.set = function (f) {
      var g = Math.tan(Math.PI * clamp(f, 10, sr * 0.45) / sr);
      this.g = g; this.d = 1 / (1 + g * (g + this.k));
    };
    Filter.prototype.run = function (x) {
      var hp = (x - this.a * (this.g + this.k) - this.b) * this.d;
      var bp = hp * this.g + this.a; this.a = hp * this.g + bp;
      var lp = bp * this.g + this.b; this.b = bp * this.g + lp;
      this.hp = hp; this.bp = bp * this.k; this.lp = lp;
      return lp;
    };

    /** Sine with a moving pitch. f and amp are functions of seconds. */
    function tone(out, f, amp, start) {
      var ph = 0, s0 = Math.floor((start || 0) * sr);
      for (var i = s0; i < out.length; i++) {
        var t = (i - s0) / sr;
        ph += TAU * f(t) / sr;
        out[i] += Math.sin(ph) * amp(t);
      }
    }

    /** Filtered noise with a moving cutoff. kind is lp, bp or hp. */
    function noise(out, kind, q, f, amp, start) {
      var s0 = Math.floor((start || 0) * sr), flt = new Filter(q);
      for (var i = s0; i < out.length; i++) {
        var t = (i - s0) / sr;
        if ((i & 15) === 0) flt.set(f(t));
        flt.run(white());
        out[i] += flt[kind] * amp(t);
      }
    }

    /** One decaying sine, cheap enough to use hundreds of. */
    function ping(out, start, f, amp, decay) {
      if (f > sr * 0.45) return;
      var s0 = Math.floor(start * sr), n = Math.min(out.length - s0, Math.floor(decay * 7 * sr));
      var r = Math.exp(-1 / (decay * sr)), c = 2 * r * Math.cos(TAU * f / sr), r2 = r * r;
      var y1 = 0, y2 = -Math.sin(TAU * f / sr) * amp / r;
      for (var i = 0; i < n; i++) {
        var y = c * y1 - r2 * y2; y2 = y1; y1 = y;
        out[s0 + i] += y;
      }
    }

    /** Rubble: many tiny filtered noise grains, thinning out over time. */
    function debris(out, start, len, count, lo, hi, amp) {
      for (var g = 0; g < count; g++) {
        var at = start + len * Math.pow(rnd(), 2.2);
        var f = lo * Math.pow(hi / lo, rnd()), d = 0.003 + rnd() * 0.014;
        var a = amp * (0.3 + 0.7 * rnd()) * (1 - 0.75 * (at - start) / len);
        var s0 = Math.floor(at * sr), n = Math.min(out.length - s0, Math.floor(d * 6 * sr));
        var flt = new Filter(2.5); flt.set(f);
        for (var i = 0; i < n; i++) {
          flt.run(white());
          out[s0 + i] += flt.bp * a * Math.exp(-i / (d * sr)) * Math.min(1, i / 12);
        }
      }
    }

    function saturate(out, drive) {
      var k = 1 / Math.tanh(drive);
      for (var i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * drive) * k;
    }

    function decay(d) { return function (t) { return Math.exp(-t / d); }; }
    function hump(a, d) { return function (t) { return t < a ? smooth(t / a) : Math.exp(-(t - a) / d); }; }
    function fixed(f) { return function () { return f; }; }

    /** Harmonic tone built from a list of partial levels, for engines and horns. */
    function rich(out, f, partials, amp) {
      var size = 2048, wave = new Float32Array(size + 1), ph = 0, i, h;
      for (h = 1; h <= partials.length; h++) for (i = 0; i <= size; i++) wave[i] += Math.sin(TAU * h * i / size) * partials[h - 1];
      for (i = 0; i < out.length; i++) {
        var t = i / sr, at = ph * size, a = at | 0;
        out[i] += (wave[a] + (wave[a + 1] - wave[a]) * (at - a)) * amp(t);
        ph += f(t) / sr; if (ph >= 1) ph -= 1;
      }
    }
    function sawLevels(n, tilt) {
      var l = []; for (var h = 1; h <= n; h++) l.push(1 / Math.pow(h, tilt || 1)); return l;
    }

    /** Remove offset, set the peak, soften both ends, and return the finished channels. */
    function finish(chans, peak, keepEnds) {
      var max = 1e-9, c, i, n = chans[0].length, fade = Math.min(Math.floor(0.012 * sr), n >> 2);
      for (c = 0; c < chans.length; c++) {
        var d = chans[c], x1 = 0, y1 = 0, R = 1 - TAU * 18 / sr;
        if (!keepEnds) {
          for (i = 0; i < n; i++) { var y = d[i] - x1 + R * y1; x1 = d[i]; y1 = y; d[i] = y; }
          for (i = 0; i < fade; i++) d[n - 1 - i] *= i / fade;
          for (i = 0; i < 24 && i < n; i++) d[i] *= i / 24;
        }
        for (i = 0; i < n; i++) max = Math.max(max, Math.abs(d[i]));
      }
      var g = (peak || 1) / max;
      for (c = 0; c < chans.length; c++) for (i = 0; i < n; i++) chans[c][i] *= g;
      return chans;
    }

    /** Seamless noise loop. color: 0 white, 1 pink, 2 brown. */
    function loopNoise(sec, color, channels) {
      var chans = [];
      for (var c = 0; c < channels; c++) {
        var n = Math.floor(sec * sr), x = Math.floor(0.25 * sr), raw = new Float32Array(n + x), out = new Float32Array(n);
        var b0 = 0, b1 = 0, b2 = 0, br = 0, i, w;
        for (i = 0; i < n + x; i++) {
          w = white();
          if (color === 1) {
            b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913;
            raw[i] = b0 + b1 + b2 + w * 0.1848;
          } else if (color === 2) { br = 0.996 * br + w * 0.06; raw[i] = br; } else raw[i] = w;
        }
        for (i = 0; i < n; i++) out[i] = raw[i];
        for (i = 0; i < x; i++) { // equal power crossfade of the tail into the head
          var m = i / x;
          out[i] = raw[i] * Math.sqrt(m) + raw[n + i] * Math.sqrt(1 - m);
        }
        var mean = 0; for (i = 0; i < n; i++) mean += out[i]; mean /= n;
        for (i = 0; i < n; i++) out[i] -= mean;
        chans.push(out);
      }
      return finish(chans, 0.9, true);
    }

    var B = {};

    // --- space -------------------------------------------------------------------------------
    B.reverb = function () {
      var len = 2.1, L = arr(len), R = arr(len), pair = [L, R];
      for (var c = 0; c < 2; c++) {
        var o = pair[c], y = 0, start = Math.floor(0.014 * sr);
        for (var i = start; i < o.length; i++) {
          var t = (i - start) / sr, a = clamp(0.75 * Math.exp(-t * 2.2) + 0.06, 0, 1); // highs die first
          y += a * (white() - y);
          o[i] = y * Math.exp(-t / 0.36) * Math.min(1, t / 0.02) / Math.sqrt(a);
        }
        for (var e = 0; e < 9; e++) { // early reflections
          var at = Math.floor((0.007 + 0.052 * rnd()) * sr);
          o[at] += (rnd() < 0.5 ? -1 : 1) * (1.6 - e * 0.12);
        }
      }
      var energy = 0;
      for (var j = 0; j < L.length; j++) energy += L[j] * L[j] + R[j] * R[j];
      return finish(pair, 1 / Math.sqrt(energy / 2) * Math.max.apply(null, [maxOf(L), maxOf(R)]));
    };
    function maxOf(a) { var m = 0; for (var i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i])); return m; }

    B.pink = function () { return loopNoise(5, 1, 2); };
    B.brown = function () { return loopNoise(4, 2, 2); };
    B.grit = function () { // scraping texture: noise whose level is itself rough
      var n = Math.floor(2 * sr), o = new Float32Array(n), lvl = 0, target = 0;
      for (var i = 0; i < n; i++) {
        if (i % 90 === 0) target = rnd() < 0.35 ? 1 : 0.25 * rnd();
        lvl += (target - lvl) * 0.03;
        o[i] = white() * lvl * Math.min(1, i / 400, (n - 1 - i) / 400);
      }
      return finish([o], 0.9, true);
    };

    // --- drums -------------------------------------------------------------------------------
    B.kickSoft = function () {
      var o = arr(0.34);
      tone(o, function (t) { return 52 + 70 * Math.exp(-t / 0.022); }, decay(0.085));
      noise(o, 'lp', 0.7, fixed(1800), function (t) { return 0.25 * Math.exp(-t / 0.004); });
      return finish([o], 0.9);
    };
    B.kick = function () {
      var o = arr(0.4);
      tone(o, function (t) { return 49 + 130 * Math.exp(-t / 0.018) + 260 * Math.exp(-t / 0.004); }, decay(0.11));
      noise(o, 'bp', 1, fixed(3500), function (t) { return 0.5 * Math.exp(-t / 0.004); });
      saturate(o, 1.6);
      return finish([o], 0.95);
    };
    B.kickBig = function () {
      var o = arr(0.55);
      tone(o, function (t) { return 46 + 150 * Math.exp(-t / 0.024) + 400 * Math.exp(-t / 0.004); }, decay(0.15));
      tone(o, fixed(185), function (t) { return 0.35 * Math.exp(-t / 0.03); });
      noise(o, 'bp', 0.8, fixed(2800), function (t) { return 0.9 * Math.exp(-t / 0.007); });
      saturate(o, 2.3);
      return finish([o], 0.95);
    };
    B.snareBig = function () { // wide, with a gated room baked in
      var L = arr(0.42), R = arr(0.42), both = [L, R], room = function (t) { return t < 0.2 ? 0.34 * Math.exp(-t / 0.25) : 0.15 * Math.exp(-(t - 0.2) / 0.018); };
      var body = arr(0.42);
      tone(body, function (t) { return 178 + 90 * Math.exp(-t / 0.012); }, decay(0.07));
      tone(body, function (t) { return 331 + 60 * Math.exp(-t / 0.01); }, function (t) { return 0.5 * Math.exp(-t / 0.045); });
      noise(body, 'hp', 0.7, fixed(1900), function (t) { return 0.75 * Math.exp(-t / 0.06); });
      for (var c = 0; c < 2; c++) {
        noise(both[c], 'bp', 0.5, fixed(2300), room);
        for (var i = 0; i < body.length; i++) both[c][i] += body[i];
        saturate(both[c], 1.7);
      }
      return finish(both, 0.95);
    };
    B.clap = function () {
      var L = arr(0.32), R = arr(0.32), both = [L, R];
      for (var c = 0; c < 2; c++) {
        for (var k = 0; k < 4; k++) {
          var last = k === 3;
          noise(both[c], 'bp', 1.3, fixed(1250 + c * 90), decay(last ? 0.055 : 0.0045), k * 0.0105 + c * 0.0011);
        }
        noise(both[c], 'hp', 0.7, fixed(4200), function (t) { return 0.12 * Math.exp(-t / 0.05); }, 0.03);
      }
      return finish(both, 0.9);
    };
    function metal(out, amp, base) {
      var ratios = [2, 3, 4.16, 5.43, 6.79, 8.21];
      for (var i = 0; i < out.length; i++) {
        var t = i / sr, y = 0;
        for (var r = 0; r < 6; r++) y += (t * base * ratios[r]) % 1 < 0.5 ? 1 : -1;
        out[i] += y * amp(t) / 6;
      }
    }
    function hiss(len, d, bite) {
      var o = arr(len);
      metal(o, function (t) { return 0.5 * Math.exp(-t / d); }, 420);
      var hp = new Filter(0.8); hp.set(7600);
      for (var i = 0; i < o.length; i++) { hp.run(o[i] + white() * 0.8 * Math.exp(-(i / sr) / d)); o[i] = hp.hp * (1 + bite * Math.exp(-i / (0.002 * sr))); }
      return finish([o], 0.8);
    }
    B.hat = function () { return hiss(0.075, 0.016, 1); };
    B.hatOpen = function () { return hiss(0.32, 0.085, 0.5); };
    B.shaker = function () {
      var o = arr(0.11);
      noise(o, 'bp', 1.1, fixed(6200), hump(0.022, 0.02));
      return finish([o], 0.8);
    };
    B.rim = function () {
      var o = arr(0.09);
      ping(o, 0, 820, 0.8, 0.012); ping(o, 0, 1730, 0.7, 0.008);
      noise(o, 'bp', 1, fixed(3200), function (t) { return 0.5 * Math.exp(-t / 0.004); });
      return finish([o], 0.8);
    };
    B.tick = function () { // the accelerating rhythm: woody, short, and good at any playback rate
      var o = arr(0.06);
      ping(o, 0, 640, 0.8, 0.014); ping(o, 0, 1490, 0.5, 0.009);
      noise(o, 'bp', 0.9, fixed(4600), function (t) { return 0.55 * Math.exp(-t / 0.007); });
      return finish([o], 0.8);
    };
    B.tom = function () {
      var o = arr(0.5);
      tone(o, function (t) { return 92 + 70 * Math.exp(-t / 0.03); }, decay(0.14));
      noise(o, 'bp', 0.8, fixed(900), function (t) { return 0.35 * Math.exp(-t / 0.02); });
      saturate(o, 1.6);
      return finish([o], 0.95);
    };
    B.crash = function () {
      var L = arr(2.4), R = arr(2.4), both = [L, R];
      for (var c = 0; c < 2; c++) {
        metal(both[c], function (t) { return 0.35 * Math.exp(-t / 0.5); }, 331 + c * 17);
        var f = new Filter(0.7); f.set(3800);
        for (var i = 0; i < L.length; i++) {
          var t = i / sr;
          f.run(both[c][i] + white() * (0.9 * Math.exp(-t / 0.05) + 0.5 * Math.exp(-t / 0.55)));
          both[c][i] = f.hp;
        }
      }
      return finish(both, 0.9);
    };

    // --- running -----------------------------------------------------------------------------
    function step(kind, variant) {
      return function () {
        var o = arr(0.24), v = 1 + (variant - 1) * 0.07;
        var weight = kind === 'salt' ? 0.55 : kind === 'glass' ? 0.35 : 0.75;
        tone(o, function (t) { return (58 + 60 * Math.exp(-t / 0.012)) * v; }, function (t) { return weight * Math.exp(-t / 0.032); });
        if (kind === 'gravel') {
          debris(o, 0.002, 0.13, 34, 1400, 6500, 1.5);
          noise(o, 'bp', 0.8, fixed(1500 * v), function (t) { return 0.35 * hump(0.012, 0.022)(t); });
        } else if (kind === 'tarmac') {
          noise(o, 'bp', 1, fixed(1050 * v), function (t) { return 0.95 * Math.exp(-t / 0.011); });
          noise(o, 'bp', 1.2, fixed(3100), function (t) { return 0.25 * hump(0.03, 0.018)(t); }, 0.015);
        } else if (kind === 'salt') {
          debris(o, 0, 0.09, 48, 2600, 9500, 1.8);
          debris(o, 0.05, 0.1, 18, 3500, 9500, 0.9);
        } else {
          ping(o, 0, 1760 * v, 0.30, 0.05); ping(o, 0, 2637 * v, 0.2, 0.035); ping(o, 0, 5274 * v, 0.12, 0.018);
          noise(o, 'bp', 1, fixed(2600), function (t) { return 0.35 * Math.exp(-t / 0.005); });
        }
        return finish([o], 0.9);
      };
    }
    ['gravel', 'tarmac', 'salt', 'glass'].forEach(function (k) {
      for (var i = 0; i < 3; i++) B['step_' + k + i] = step(k, i);
    });

    B.whoosh = function () { // short, soft body movement
      var o = arr(0.34);
      noise(o, 'bp', 1.4, function (t) { return 500 + 2600 * Math.exp(-Math.pow((t - 0.09) / 0.06, 2)); }, hump(0.075, 0.05));
      return finish([o], 0.9);
    };
    B.lift = function () { // jump: air pushed down, body going up
      var o = arr(0.4);
      noise(o, 'bp', 1.6, function (t) { return 380 + 3800 * smooth(t / 0.25); }, hump(0.05, 0.085));
      tone(o, function (t) { return 120 + 190 * smooth(t / 0.13); }, function (t) { return 0.5 * hump(0.012, 0.045)(t); });
      return finish([o], 0.9);
    };
    B.thud = function () {
      var o = arr(0.45);
      tone(o, function (t) { return 47 + 95 * Math.exp(-t / 0.02); }, decay(0.085));
      noise(o, 'lp', 0.8, fixed(700), function (t) { return 0.9 * Math.exp(-t / 0.022); });
      debris(o, 0.012, 0.2, 26, 900, 4500, 0.5);
      saturate(o, 1.5);
      return finish([o], 0.95);
    };
    B.slam = function () {
      var L = arr(1.1), R = arr(1.1), both = [L, R];
      for (var c = 0; c < 2; c++) {
        tone(both[c], function (t) { return 36 + 130 * Math.exp(-t / 0.03); }, decay(0.2));
        noise(both[c], 'lp', 0.7, function (t) { return 300 + 5000 * Math.exp(-t / 0.03); }, decay(0.07));
        debris(both[c], 0.02, 0.6, 70, 700, 6500, 0.7);
        saturate(both[c], 2.2);
      }
      return finish(both, 0.95);
    };

    // --- the near miss -------------------------------------------------------------------------
    B.whip = function () {
      // Air rushing at the ear, a hard edge exactly as it passes, then air torn away behind.
      var o = arr(0.62), at = 0.085;
      noise(o, 'bp', 2.2, function (t) { return t < at ? 700 + 6800 * Math.pow(t / at, 2.2) : 520 + 7000 * Math.exp(-(t - at) / 0.05); },
        function (t) { return t < at ? 1.6 * Math.pow(t / at, 2.6) : 1.6 * Math.exp(-(t - at) / 0.075); });
      noise(o, 'hp', 0.8, fixed(3800), function (t) { return 1.1 * Math.exp(-t / 0.0042); }, at);
      // pitched rush with a doppler drop, which is what makes it read as an object and not just wind
      rich(o, function (t) { return t < at ? 520 : 170 + 350 * Math.exp(-(t - at) / 0.028); }, sawLevels(12, 0.9),
        function (t) { return t < at ? 0.30 * Math.pow(t / at, 3) : 0.30 * Math.exp(-(t - at) / 0.06); });
      tone(o, function (t) { return 58 + 90 * Math.exp(-t / 0.02); }, function (t) { return 0.7 * hump(0.004, 0.06)(t); }, at);
      saturate(o, 1.5);
      return finish([o], 0.95);
    };

    // --- damage --------------------------------------------------------------------------------
    B.hit = function () {
      var L = arr(1.3), R = arr(1.3), both = [L, R], ring = [311, 467, 743, 1129, 1693];
      for (var c = 0; c < 2; c++) {
        var o = both[c];
        tone(o, function (t) { return 40 + 150 * Math.exp(-t / 0.028); }, decay(0.16));
        noise(o, 'lp', 0.8, function (t) { return 500 + 6000 * Math.exp(-t / 0.025); }, decay(0.05));
        debris(o, 0.01, 0.4, 60, 500, 5200, 0.9);
        // a sour falling tritone, so being hurt never sounds like smashing something
        [330, 466].forEach(function (f) { rich(o, function (t) { return f * (0.3 + 0.7 * Math.exp(-t / 0.13)) * (1 + c * 0.008); }, sawLevels(9), function (t) { return 0.5 * hump(0.012, 0.17)(t); }); });
        saturate(o, 2.4);
        for (var r = 0; r < ring.length; r++) ping(o, 0.004, ring[r] * (1 + c * 0.006), 0.24 / (1 + r * 0.35), 0.26 - r * 0.03);
      }
      return finish(both, 0.95);
    };
    function smash(build) {
      return function () {
        var L = arr(1.2), R = arr(1.2);
        build(L, 0); build(R, 1);
        saturate(L, 1.8); saturate(R, 1.8);
        return finish([L, R], 0.95);
      };
    }
    B.smash_low = smash(function (o, c) { // timber splitting
      [196, 287, 421, 655, 930].forEach(function (f, i) { ping(o, 0.001 * i, f * (1 + c * 0.01), 0.7 / (1 + i * 0.2), 0.035); });
      for (var k = 0; k < 6; k++) { var at = 0.012 + 0.03 * k + 0.02 * rnd(); ping(o, at, 380 + 900 * rnd(), 0.55, 0.02); noise(o, 'bp', 1.5, fixed(1800), decay(0.006), at); }
      debris(o, 0.03, 0.5, 60, 500, 3200, 0.8);
    });
    B.smash_high = smash(function (o, c) { // hollow steel bar
      [523, 1187, 1531, 2417, 3391, 4702].forEach(function (f, i) { ping(o, 0, f * (1 + c * 0.004), 0.5 / (1 + i * 0.25), 0.26 - i * 0.03); });
      noise(o, 'hp', 0.8, fixed(2500), decay(0.012));
      tone(o, function (t) { return 90 + 120 * Math.exp(-t / 0.02); }, function (t) { return 0.6 * Math.exp(-t / 0.05); });
      for (var k = 0; k < 4; k++) ping(o, 0.12 + 0.11 * k + 0.05 * rnd(), 1500 + 2600 * rnd(), 0.22, 0.09);
    });
    B.smash_block = smash(function (o) { // concrete and a lot of it
      tone(o, function (t) { return 38 + 120 * Math.exp(-t / 0.03); }, decay(0.18));
      noise(o, 'lp', 0.7, function (t) { return 350 + 4000 * Math.exp(-t / 0.05); }, decay(0.09));
      debris(o, 0.01, 0.95, 170, 300, 3600, 1.2);
    });
    B.smash_sweeper = smash(function (o, c) { // a machine arm snapping: spring, sparks, whine down
      rich(o, function (t) { return 90 + 620 * Math.exp(-t / 0.16) * (1 + 0.12 * Math.sin(TAU * 31 * t)); }, sawLevels(14, 0.8), function (t) { return 0.32 * Math.exp(-t / 0.2); });
      noise(o, 'bp', 1, fixed(5200), function (t) { return Math.exp(-t / 0.09) * (rnd() < 0.05 ? 2.4 : 0.25); });
      ping(o, 0, 760 + c * 6, 0.5, 0.12); ping(o, 0, 2090, 0.35, 0.09);
      tone(o, function (t) { return 60 + 120 * Math.exp(-t / 0.02); }, function (t) { return 0.7 * Math.exp(-t / 0.06); });
    });

    // --- set pieces ----------------------------------------------------------------------------
    B.boom = function () { // deep, with enough grit to be heard on a phone, rolling away left and right
      var L = arr(3.6), R = arr(3.6), both = [L, R];
      for (var c = 0; c < 2; c++) {
        var o = both[c], roll = new Filter(0.6), lvl = 0, target = 1;
        tone(o, function (t) { return 27 + 75 * Math.exp(-t / 0.09); }, function (t) { return 1.2 * hump(0.004, 0.55)(t); });
        for (var i = 0; i < o.length; i++) {
          var t = i / sr;
          if (i % 3000 === 0) target = 0.25 + 0.9 * rnd();
          lvl += (target - lvl) * 0.0006;
          if ((i & 15) === 0) roll.set(70 + 900 * Math.exp(-t / 0.22));
          roll.run(white());
          o[i] += roll.lp * 5 * lvl * Math.exp(-t / 0.85) * Math.min(1, t / 0.006);
        }
        saturate(o, 1.6);
      }
      return finish(both, 0.95);
    };
    B.crack = function () { // pressure wave: almost a pure edge
      var L = arr(0.5), R = arr(0.5), both = [L, R];
      for (var c = 0; c < 2; c++) {
        noise(both[c], 'hp', 0.7, fixed(900), decay(0.006));
        noise(both[c], 'bp', 0.7, function (t) { return 350 + 3500 * Math.exp(-t / 0.012); }, function (t) { return 1.3 * Math.exp(-t / 0.035); });
        noise(both[c], 'bp', 0.6, fixed(1400), function (t) { return 0.16 * Math.exp(-t / 0.12); }, 0.012);
        tone(both[c], function (t) { return 80 + 240 * Math.exp(-t / 0.006); }, function (t) { return 1.1 * Math.exp(-t / 0.03); });
        saturate(both[c], 2.8);
      }
      return finish(both, 0.95);
    };
    B.glass = function () { // a wall of glass: first the break, then a wide rain of pieces
      var L = arr(3.4), R = arr(3.4), both = [L, R], i, c;
      for (c = 0; c < 2; c++) {
        noise(both[c], 'hp', 0.7, fixed(3000), function (t) { return 0.9 * Math.exp(-t / 0.028); });
        noise(both[c], 'bp', 0.7, fixed(6500), function (t) { return 0.22 * Math.exp(-t / 0.35); });
      }
      for (i = 0; i < 260; i++) {
        var at = i < 60 ? 0.03 * rnd() : 2.6 * Math.pow(rnd(), 1.7);
        var f = 1500 * Math.pow(7.5, rnd()), a = (i < 60 ? 0.16 : 0.13) * (0.4 + 0.6 * rnd()) * Math.exp(-at / 1.4);
        var d = (0.02 + 0.13 * rnd()) * Math.sqrt(2500 / f), pan = rnd();
        ping(L, at, f, a * Math.sqrt(1 - pan), d); ping(R, at, f, a * Math.sqrt(pan), d);
        ping(L, at, f * 2.32, a * 0.45 * Math.sqrt(1 - pan), d * 0.6); ping(R, at, f * 2.32, a * 0.45 * Math.sqrt(pan), d * 0.6);
      }
      return finish(both, 0.95);
    };
    B.drop = function () { // the floor falling away
      var o = arr(3);
      tone(o, function (t) { return 25 + 135 * Math.exp(-t / 0.42); }, hump(0.006, 0.85));
      saturate(o, 2.2);
      return finish([o], 0.95);
    };
    B.rise = function () { // reversed air, used before drops and stage changes
      var len = 1.2, L = arr(len), R = arr(len), both = [L, R];
      for (var c = 0; c < 2; c++) {
        noise(both[c], 'bp', 1.1, function (t) { return 500 + 7000 * Math.pow(t / len, 2); }, function (t) { return Math.pow(t / len, 2.4); });
      }
      return finish(both, 0.9);
    };
    B.suck = function () { // 150 ms pull inward
      var o = arr(0.17);
      noise(o, 'bp', 1.3, function (t) { return 400 + 6500 * Math.pow(t / 0.16, 2); }, function (t) { return Math.pow(t / 0.16, 2); });
      tone(o, function (t) { return 90 + 700 * Math.pow(t / 0.16, 2); }, function (t) { return 0.5 * Math.pow(t / 0.16, 1.5); });
      return finish([o], 0.9);
    };
    B.heart = function () { // lub, dub. The overtones let small speakers carry it
      var o = arr(0.8);
      function beat(at, f, a) {
        tone(o, function (t) { return f + 26 * Math.exp(-t / 0.02); }, function (t) { return a * hump(0.014, 0.055)(t); }, at);
        tone(o, function (t) { return 2 * f + 30 * Math.exp(-t / 0.02); }, function (t) { return 0.35 * a * hump(0.01, 0.035)(t); }, at);
      }
      beat(0.01, 52, 1); beat(0.27, 61, 0.72);
      return finish([o], 0.9);
    };
    B.tumble = function () { // death: three bounces and a last flop of cloth
      var L = arr(1.7), R = arr(1.7), both = [L, R], hits = [[0, 1], [0.34, 0.75], [0.6, 0.5], [0.78, 0.3]];
      for (var c = 0; c < 2; c++) {
        hits.forEach(function (h, i) {
          tone(both[c], function (t) { return 55 + 12 * i + 90 * Math.exp(-t / 0.018); }, function (t) { return h[1] * Math.exp(-t / 0.075); }, h[0]);
          noise(both[c], 'lp', 0.8, fixed(1100), function (t) { return h[1] * 0.8 * Math.exp(-t / 0.025); }, h[0]);
          debris(both[c], h[0] + 0.01, 0.22, 30, 900, 5000, 0.55 * h[1]);
        });
        noise(both[c], 'bp', 1, fixed(900), function (t) { return 0.3 * hump(0.09, 0.1)(t); }, 1.0);
      }
      return finish(both, 0.95);
    };

    // --- things you overtake. Each is recorded "standing still"; the doppler is added on playback -----------
    B.pass_cyclist = function () {
      var o = arr(1.9);
      for (var t = 0; t < 1.85; t += 0.043) { ping(o, t, 2900, 0.4, 0.004); ping(o, t, 5100, 0.3, 0.003); }
      [0.16, 0.30].forEach(function (at) { [2093, 3520, 5274, 7040].forEach(function (f, i) { ping(o, at, f, 0.5 / (1 + i), 0.22 / (1 + i * 0.6)); }); });
      noise(o, 'bp', 1, fixed(1500), fixed(0.05));
      return finish([o], 0.9);
    };
    B.pass_sprinter = function () {
      var o = arr(1.6);
      for (var i = 0; i < 7; i++) {
        var at = 0.04 + i * 0.215;
        tone(o, function (t) { return 60 + 60 * Math.exp(-t / 0.012); }, function (t) { return 0.9 * Math.exp(-t / 0.035); }, at);
        noise(o, 'bp', 1, fixed(1300), function (t) { return 0.8 * Math.exp(-t / 0.012); }, at);
      }
      for (i = 0; i < 4; i++) { // breath: two formants, in and out
        var out = i % 2 === 0;
        noise(o, 'bp', 4, fixed(out ? 820 : 1350), function (t) { return t > 0.3 ? 0 : 1.3 * hump(0.07, 0.06)(t); }, 0.06 + i * 0.37);
        noise(o, 'bp', 4, fixed(out ? 2300 : 2900), function (t) { return t > 0.3 ? 0 : 0.7 * hump(0.07, 0.05)(t); }, 0.06 + i * 0.37);
      }
      return finish([o], 0.9);
    };
    B.pass_cheetah = function () {
      var o = arr(1.6), i;
      for (i = 0; i < 5; i++) [0, 0.05, 0.13, 0.18].forEach(function (d) { // gallop: paws land in pairs
        var at = 0.02 + i * 0.3 + d;
        tone(o, function (t) { return 75 + 50 * Math.exp(-t / 0.012); }, function (t) { return 0.7 * Math.exp(-t / 0.028); }, at);
        noise(o, 'lp', 0.8, fixed(900), function (t) { return 0.35 * Math.exp(-t / 0.018); }, at);
      });
      var throat = new Filter(1.6), ph = 0; // rasping breath with a growl underneath
      for (i = 0; i < o.length; i++) {
        var t = i / sr, breath = Math.pow(Math.max(0, Math.sin(TAU * t * 1.65 + 0.4)), 0.7);
        ph += TAU * (46 + 9 * breath) / sr;
        if ((i & 15) === 0) throat.set(480 + 500 * breath);
        throat.run(white() * (0.35 + 0.65 * Math.max(0, Math.sin(ph))));
        o[i] += throat.bp * 2.1 * breath;
      }
      return finish([o], 0.9);
    };
    B.pass_train = function () { // two-tone horn in the key of the music, over wheels
      var o = arr(2), amp = function (t) { return t < 0.62 ? hump(0.03, 9)(t) : t < 1.7 ? hump(0.03, 9)(t - 0.62) : Math.exp(-(t - 1.7) / 0.06); };
      [220, 261.6, 329.6, 392].forEach(function (f) {
        rich(o, function (t) { return f * (t < 0.62 ? 1.125 : 1) * (1 + 0.0015 * Math.sin(TAU * 5 * t)); }, [0.8, 1, 0.8, 0.55, 0.35, 0.25, 0.15, 0.1], function (t) { return 0.2 * amp(t); });
      });
      for (var k = 0; k < 16; k++) noise(o, 'bp', 1, fixed(420 + 260 * (k % 2)), decay(0.02), k * 0.125 + (k % 2) * -0.06 + 0.06);
      noise(o, 'lp', 0.7, fixed(350), fixed(0.5));
      return finish([o], 0.9);
    };
    B.pass_f1 = function () { // high V-engine scream with one downshift
      var o = arr(1.6), rev = function (t) { return (t < 0.7 ? 640 + 90 * t / 0.7 : 560 + 110 * (t - 0.7)); };
      rich(o, function (t) { return rev(t) / 2; }, [0.5, 1, 0.45, 0.8, 0.35, 0.6, 0.25, 0.4, 0.2, 0.3, 0.15, 0.2, 0.1, 0.15], fixed(0.3));
      rich(o, function (t) { return rev(t) * 0.503; }, [0.3, 0.8, 0.3, 0.6, 0.2, 0.4, 0.2, 0.3], fixed(0.2));
      noise(o, 'bp', 0.8, fixed(3200), fixed(0.3));
      saturate(o, 2);
      return finish([o], 0.9);
    };
    B.pass_airliner = function () { // big fans: a whine sitting on a broad roar
      var o = arr(2.2);
      noise(o, 'lp', 0.6, fixed(700), fixed(1.2)); noise(o, 'bp', 0.7, fixed(2100), fixed(0.35));
      rich(o, fixed(1318), [0.3, 0.12, 0.06], fixed(1.3)); rich(o, fixed(988), [0.25, 0.1], fixed(1.1));
      return finish([o], 0.9);
    };
    B.pass_sr71 = function () { // afterburners tear the air: roar with a hard crackle
      var o = arr(2.4), lvl = 0;
      noise(o, 'lp', 0.7, fixed(520), fixed(2.2)); noise(o, 'bp', 0.6, fixed(1700), fixed(0.5));
      for (var i = 0; i < o.length; i++) { lvl = lvl * 0.985 + (rnd() < 0.004 ? 1 : 0); o[i] *= 0.65 + 0.7 * Math.min(1.6, lvl); }
      rich(o, fixed(2640), [0.09], fixed(1));
      saturate(o, 2);
      return finish([o], 0.9);
    };
    B.pass_station = function () { // clipped voice-like chatter between two call tones, through a small speaker
      var o = arr(1.7), raw = arr(1.7);
      tone(raw, fixed(2525), function (t) { return t < 0.14 ? 0.5 : 0; });
      tone(raw, fixed(2475), function (t) { return t > 1.28 && t < 1.42 ? 0.5 : 0; });
      var vowels = [[700, 1200], [400, 2100], [520, 950], [330, 1900], [640, 1500], [450, 1100]];
      for (var s = 0; s < 6; s++) {
        var at = 0.2 + s * 0.165 + 0.03 * rnd(), len = 0.09 + 0.05 * rnd(), pitch = 105 + 45 * rnd();
        var f1 = new Filter(7), f2 = new Filter(9), ph = 0; f1.set(vowels[s][0]); f2.set(vowels[s][1]);
        for (var i = 0, n = Math.floor(len * sr); i < n; i++) {
          ph = (ph + pitch * (1 - 0.2 * i / n) / sr) % 1;
          var x = (ph * 2 - 1) + 0.2 * white(); f1.run(x); f2.run(x);
          raw[Math.floor(at * sr) + i] += (f1.bp * 1.6 + f2.bp * 1.3) * Math.sin(Math.PI * i / n);
        }
      }
      var band = new Filter(0.9); band.set(1500);
      for (i = 0; i < o.length; i++) { band.run(raw[i] + white() * 0.05); o[i] = Math.tanh(band.bp * 3.5); }
      return finish([o], 0.8);
    };
    B.pass_escape = function () { // engines pull, cut out, and leave you weightless
      var o = arr(2.4);
      noise(o, 'lp', 0.7, fixed(420), function (t) { return t < 0.55 ? 2.4 : 2.4 * Math.exp(-(t - 0.55) / 0.05); });
      rich(o, function (t) { return 55 + 40 * Math.min(1, t / 0.55); }, sawLevels(10), function (t) { return t < 0.55 ? 0.5 : 0.5 * Math.exp(-(t - 0.55) / 0.04); });
      [440, 659.3, 880, 1318.5, 1760].forEach(function (f, i) { rich(o, fixed(f), [0.3, 0.05], function (t) { return t < 0.5 + i * 0.07 ? 0 : hump(0.09, 0.5)(t - 0.5 - i * 0.07); }); });
      return finish([o], 0.9);
    };
    B.pass_probe = function () { // telemetry pings while the heat shield creaks
      var o = arr(2);
      [0.03, 0.28, 0.41, 0.78, 1.03, 1.16].forEach(function (at, i) { ping(o, at, i % 3 === 0 ? 1760 : 2637, 0.6, 0.05); });
      rich(o, function (t) { return 180 + 50 * Math.sin(t * 9) + 28 * Math.sin(t * 41); }, sawLevels(14, 0.7), function (t) { return 0.13 * Math.pow(Math.abs(Math.sin(t * 5.2)), 6); });
      noise(o, 'hp', 0.7, fixed(6000), function (t) { return rnd() < 0.02 ? 1.4 : 0.12; });
      noise(o, 'lp', 0.7, fixed(260), fixed(1.1));
      return finish([o], 0.9);
    };
    B.pass_solarwind = function () { // charged particles, and "whistlers": the falling tones real plasma makes on radio
      var o = arr(2.4);
      [0, 0.34, 0.72, 1.2].forEach(function (at, i) {
        tone(o, function (t) { return 900 + (5200 - i * 500) / (1 + t * 7); }, function (t) { return 0.36 * hump(0.03, 0.26)(t); }, at);
      });
      noise(o, 'bp', 1.2, function (t) { return 3400 + 2200 * Math.sin(t * 7); }, function (t) { return 0.55 * (0.5 + 0.5 * Math.sin(t * 23) * Math.sin(t * 9)); });
      debris(o, 0, 2.2, 110, 4000, 11000, 0.8);
      return finish([o], 0.9);
    };
    B.pass_lightning = function () {
      var o = arr(2.6), burst = 0;
      noise(o, 'hp', 0.7, fixed(1200), function (t) { return 1.7 * Math.exp(-t / 0.018); }, 0.12);
      for (var i = 0; i < o.length; i++) { // tearing crackle
        var t = i / sr; burst = burst * 0.996 + (rnd() < 0.0035 ? 1 : 0);
        o[i] += white() * Math.min(1.2, burst) * 0.75 * Math.exp(-t / 0.3);
      }
      noise(o, 'lp', 0.7, function (t) { return 120 + 1500 * Math.exp(-t / 0.25); }, function (t) { return 3 * hump(0.02, 0.6)(t) * (0.7 + 0.3 * Math.sin(t * 19)); }, 0.14);
      saturate(o, 2);
      return finish([o], 0.95);
    };
    B.pass_light = function () { // a bright open fifth streaming past
      var o = arr(2.2);
      [880, 1318.5, 1760, 2637, 3520, 5274].forEach(function (f, i) {
        rich(o, function (t) { return f * (1 + 0.002 * Math.sin(t * (13 + i * 3))); }, [0.25], function (t) { return hump(0.12, 0.7)(t) * (0.7 + 0.3 * Math.sin(t * (21 + i * 7))); });
      });
      noise(o, 'hp', 0.7, fixed(7000), function (t) { return 0.12 * hump(0.15, 0.5)(t); });
      return finish([o], 0.85);
    };
    B.pass_sound = function () { // a ripple of pressure. Quiet, because the sound barrier itself is happening
      var o = arr(1.2);
      noise(o, 'bp', 1.4, function (t) { return 260 + 900 * Math.exp(-t / 0.2); }, function (t) { return hump(0.1, 0.22)(t) * (0.6 + 0.4 * Math.sin(TAU * 17 * t)); });
      return finish([o], 0.85);
    };

    this.build = function (name) {
      if (!cache[name]) cache[name] = { chans: B[name](), buffer: null };
      return cache[name];
    };
    /** The sample as an AudioBuffer, built now if it has not been already. */
    this.get = function (name, ctx) {
      var s = this.build(name);
      if (!s.buffer) {
        s.buffer = ctx.createBuffer(s.chans.length, s.chans[0].length, sr);
        for (var c = 0; c < s.chans.length; c++) s.buffer.getChannelData(c).set(s.chans[c]);
        s.chans = null;
      }
      return s.buffer;
    };
    /** Build one more missing sample. Returns false when there is nothing left to do. */
    this.buildNext = function () {
      for (var i = 0; i < this.names.length; i++) if (!cache[this.names[i]]) { this.build(this.names[i]); return true; }
      return false;
    };
    this.has = function (name) { return !!B[name]; };
    this.names = Object.keys(B);
  }

  // ---------------------------------------------------------------------------------------------
  // 3. Engine
  // ---------------------------------------------------------------------------------------------

  /**
   * Builds the whole sound graph on a context. No page access in here, so it runs offline too.
   * Returns { update, event, beat, setPaused, setOutput, prebuild, stats, info }.
   */
  var bank = new SampleBank();

  function createEngine(ctx) {
    var rnd = makeRandom(7741);
    var nyq = ctx.sampleRate / 2;

    // Which effects play at what level. All balancing of effects happens in this one table.
    var MIX = {
      step: 0.42, lane: 0.42, jump: 0.5, land: 0.55, slide: 0.45, scrape: 0.3, slam: 0.65, spark: 0.52, whip: 0.8, tail: 0.24,
      hit: 0.8, smash: 0.75, ready: 0.3, odStart: 0.75, odEnd: 0.4, pass: 0.6, stage: 0.5, crack: 0.9, boom: 0.95,
      choke: 0.4, glass: 1.25, drop: 0.65, breakChord: 0.13, heart: 0.42, tumble: 0.8, best: 0.24, ui: 0.3, start: 0.5
    };

    // --- graph helpers -----------------------------------------------------------------------
    function gain(v, dest) { var g = ctx.createGain(); g.gain.value = v; if (dest) g.connect(dest); return g; }
    function filter(type, f, q, dest) {
      var b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = Math.min(f, nyq * 0.98); b.Q.value = q;
      steady(b.frequency); steady(b.detune); steady(b.Q);
      if (dest) b.connect(dest); return b;
    }
    /** Recalculate this parameter 375 times a second and not 48,000. Inaudible here, and it halves the CPU cost. */
    function steady(param) { if (param && 'automationRate' in param) param.automationRate = 'k-rate'; }
    function panner(v, dest) {
      var p;
      if (ctx.createStereoPanner) { p = ctx.createStereoPanner(); p.pan.value = clamp(v, -1, 1); } else { p = ctx.createGain(); }
      if (dest) p.connect(dest); return p;
    }
    function loop(name, dest, rate) {
      var s = ctx.createBufferSource(); s.buffer = bank.get(name, ctx); s.loop = true; s.playbackRate.value = rate || 1;
      s.connect(dest); s.start(); return s;
    }
    function osc(type, f, dest) {
      var o = ctx.createOscillator(); o.type = type; o.frequency.value = f; steady(o.detune); if (dest) o.connect(dest); o.start(); return o;
    }
    function shaper(drive, dest) {
      var n = 1025, c = new Float32Array(n), k = Math.tanh(drive);
      for (var i = 0; i < n; i++) c[i] = Math.tanh((i / (n - 1) * 2 - 1) * drive) / k;
      var w = ctx.createWaveShaper(); w.curve = c; w.oversample = '2x'; if (dest) w.connect(dest); return w;
    }

    /** A parameter that is only ever moved with smooth ramps, and only when it needs to move. */
    function Slew(param, tc) { this.param = param; this.tc = tc; this.last = param.value; }
    Slew.prototype.to = function (v, now, tc) {
      if (Math.abs(v - this.last) <= 0.002 * Math.max(Math.abs(v), Math.abs(this.last), 0.001)) return;
      this.last = v;
      this.param.setTargetAtTime(v, now, tc || this.tc);
    };

    /**
     * An always-running part that can be unplugged. While its level is zero it is disconnected, and the browser does
     * no work for anything that leads only into it. The level itself still moves by smooth ramps.
     */
    function Bed(out, dests, tc) { this.slew = new Slew(out.gain, tc); this.out = out; this.dests = dests; this.on = false; this.quiet = 0; }
    Bed.prototype.to = function (v, now, tc) {
      var i;
      if (v > 0) {
        if (!this.on) { this.on = true; for (i = 0; i < this.dests.length; i++) this.out.connect(this.dests[i]); }
        this.quiet = 0;
      } else if (this.on) {
        if (!this.quiet) this.quiet = now + 12 * (tc || this.slew.tc);
        else if (now > this.quiet) { this.on = false; this.out.disconnect(); }
      }
      this.slew.to(v, now, tc);
    };

    // --- master ------------------------------------------------------------------------------
    var master = gain(1, ctx.destination);
    var clipper = ctx.createWaveShaper();
    (function () { // Straight line to 0.6, then bends to a ceiling of 0.88 (-1.1 dBFS). Nothing can pass it.
      var n = 8193, range = 4, c = new Float32Array(n), knee = 0.6, top = 0.88;
      for (var i = 0; i < n; i++) {
        var x = (i / (n - 1) * 2 - 1) * range, a = Math.abs(x);
        c[i] = (x < 0 ? -1 : 1) * (a < knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee)));
      }
      clipper.curve = c;
    })();
    clipper.connect(master);
    var makeup = gain(0.25 * 0.72, clipper);   // 0.25 matches the clipper range, the rest undoes the limiter's own make-up gain
    var limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -7; limiter.knee.value = 5; limiter.ratio.value = 14;
    limiter.attack.value = 0.002; limiter.release.value = 0.16;
    limiter.connect(makeup);
    var rumbleCut = filter('highpass', 24, 0.7, limiter);
    var uiBus = gain(1, rumbleCut);
    var pauseGate = gain(1, rumbleCut);
    var heartBus = gain(1, pauseGate);
    var worldGate = gain(1, pauseGate);

    // --- shared space ------------------------------------------------------------------------
    var reverb = ctx.createConvolver(); reverb.normalize = false; reverb.buffer = bank.get('reverb', ctx);
    reverb.connect(gain(0.5, worldGate));
    var reverbIn = filter('highpass', 180, 0.7, reverb);
    var delayIn = gain(1);
    var delayL = ctx.createDelay(2), delayR = ctx.createDelay(2), delayTone = filter('lowpass', 3200, 0.5), delayBack = gain(0.42);
    var delayOut = gain(0.55, worldGate);
    delayIn.connect(delayTone); delayTone.connect(delayL);
    delayL.connect(panner(-0.6, delayOut)); delayL.connect(delayR);
    delayR.connect(panner(0.6, delayOut)); delayR.connect(delayBack); delayBack.connect(delayTone);
    delayL.delayTime.value = delayR.delayTime.value = 60 / BPM_MIN * 0.75;
    delayOut.connect(gain(0.2, reverbIn));

    // --- music bus ---------------------------------------------------------------------------
    var MUSIC = 0.145;                           // overall level of the music against everything else
    var musicDuck = gain(1, worldGate);
    var musicMuffle = filter('lowpass', 19000, 0.5, musicDuck);
    var musicShine = filter('highshelf', 5200, 0.7, musicMuffle); musicShine.gain.value = 5;
    var musicTrim = gain(MUSIC, musicShine);
    var musicPump = gain(1, musicTrim);          // everything that should breathe with the kick
    var sendMuffle = filter('lowpass', 19000, 0.5);
    var sendDuck = gain(MUSIC); sendMuffle.connect(sendDuck); sendDuck.connect(reverbIn);
    var sendDelay = filter('lowpass', 19000, 0.5, gain(MUSIC * 1.9, delayIn));

    // One offset, in cents, added to every music oscillator. Slow motion and the tape stop move this.
    var pitch = ctx.createConstantSource(); pitch.offset.value = 0; pitch.start();

    // Chorus for wide sounds: two slowly wandering short delays, hard left and right
    var chorusIn = gain(1);
    [[-0.8, 0.017, 0.31], [0.8, 0.023, 0.23]].forEach(function (c) {
      var d = ctx.createDelay(0.1); d.delayTime.value = c[1];
      osc('sine', c[2], gain(0.0028, d.delayTime));
      chorusIn.connect(d); d.connect(gain(0.6, panner(c[0], musicPump)));
    });

    // Layer buses
    var layer = {};
    function addLayer(name, dest, reverbAmount, delayAmount, chorusAmount, before) {
      var g = gain(0, dest), L = { name: name, out: g, input: before ? before(g) : g, cur: 0, stage: 0, slew: null, trim: 1 };
      if (reverbAmount) g.connect(gain(reverbAmount, sendMuffle));
      if (delayAmount) g.connect(gain(delayAmount, sendDelay));
      if (chorusAmount) g.connect(gain(chorusAmount, chorusIn));
      L.slew = new Slew(g.gain, 0.05);
      layer[name] = L;
      return L;
    }
    var bassClean, bassDrive, arpFilter, brassFilter;
    addLayer('kick', musicTrim, 0.03);
    addLayer('snare', musicTrim, 0.22);
    addLayer('perc', musicTrim, 0.1);
    addLayer('bass', musicPump, 0, 0, 0, function (g) {
      var input = gain(1), dirt = shaper(5, filter('lowpass', 2600, 0.6, bassDrive = gain(0, g)));
      input.connect(bassClean = gain(1, g)); input.connect(dirt);
      return input;
    });
    addLayer('pluck', musicPump, 0.3, 0.34, 0.25);
    addLayer('stab', musicPump, 0.2, 0.15, 0.6);
    addLayer('lead', musicTrim, 0.24, 0.24, 0.55);
    addLayer('pad', musicPump, 0.3, 0, 0.8);
    addLayer('glass', musicPump, 0.55, 0.45, 0.2);
    addLayer('arp', musicPump, 0.16, 0.25, 0.4, function (g) { return arpFilter = filter('lowpass', 1200, 2.5, g); });
    addLayer('brass', musicPump, 0.35, 0, 0.35, function (g) { return shaper(1.6, brassFilter = filter('lowpass', 1500, 0.8, g)); });
    addLayer('choir', musicPump, 0.5, 0, 0.7, function (g) { // three vowel formants: "ah"
      var input = gain(1);
      [[660, 5, 1], [1120, 7, 0.65], [2750, 9, 0.35]].forEach(function (f) { var b = filter('bandpass', f[0], f[1], gain(f[2] * 2.2, g)); input.connect(b); });
      input.connect(filter('lowpass', 330, 0.5, gain(0.45, g)));
      return input;
    });
    addLayer('od', musicTrim, 0.1, 0.12, 0.4);
    addLayer('riss', musicTrim, 0.12);

    // --- effects and ambience buses ------------------------------------------------------------
    var fxDry = gain(1, worldGate);
    var fxRoom = gain(1, worldGate); fxRoom.connect(gain(0.28, reverbIn));
    var fxHall = gain(1, worldGate); fxHall.connect(gain(0.75, reverbIn));
    var fxEcho = gain(1, worldGate); fxEcho.connect(gain(0.4, reverbIn)); fxEcho.connect(gain(0.4, delayIn));
    var ambMuffle = filter('lowpass', 19000, 0.5, worldGate);
    var ambBus = gain(1, ambMuffle);

    // --- the endless riser --------------------------------------------------------------------
    // Nine partials an octave apart all slide up together under a bell-shaped loudness curve. When one reaches the top it is
    // silent, and that is when it goes back to the bottom, so nothing is ever heard to restart. The slides are ramps laid
    // seconds ahead on the audio clock, so a slow frame cannot disturb them.
    var PARTIALS = 9;
    var riserOut = gain(0, null), riserTone = filter('lowpass', 900, 0.5, riserOut);
    var riserSend = gain(0.25, reverbIn), riserSides = [panner(-0.35, riserTone), panner(0.35, riserTone)];
    var riser = { osc: [], level: [], pos: 0, rate: 0, laid: -1, wraps: 0 };
    (function () {
      var wave = ctx.createPeriodicWave(new Float32Array(5), new Float32Array([0, 1, 0.32, 0.12, 0.08]));
      for (var i = 0; i < PARTIALS; i++) {
        var g = gain(0, riserSides[i % 2]), o = ctx.createOscillator();
        o.setPeriodicWave(wave); o.frequency.value = 27.5; steady(o.detune); o.connect(g); o.start();
        riser.osc.push(o); riser.level.push(new Slew(g.gain, 0.08));
      }
    })();
    /** Loudness of a partial at x = 0 (27 Hz) to 1 (14 kHz). Exactly zero at both ends. */
    function riserBell(x) {
      var edge = Math.sin(Math.PI * x);
      return x < 0.004 || x > 0.996 ? 0 : Math.exp(-0.5 * Math.pow((x - 0.43) / 0.165, 2)) * Math.min(1, edge * edge * 6);
    }
    /** Move the riser on by dt seconds, then keep it climbing at rate octaves per second. */
    function climb(now, dt, rate) {
      var i, x, wraps, param;
      riser.pos += riser.rate * dt;
      wraps = Math.floor(riser.pos);
      var lay = Math.abs(rate - riser.rate) > 0.02 * riser.rate || now > riser.laid - 1.5 || wraps !== riser.wraps;
      if (lay) { riser.rate = rate; riser.laid = now + 5; riser.wraps = wraps; }
      for (i = 0; i < PARTIALS; i++) {
        x = (i + riser.pos) % PARTIALS;
        riser.level[i].to(riserBell(x / PARTIALS), now);
        if (!lay) continue;
        param = riser.osc[i].detune;
        param.cancelScheduledValues(now); param.setValueAtTime(x * 1200, now); param.linearRampToValueAtTime((x + rate * 5) * 1200, now + 5);
      }
    }

    // --- wind, space hum, leg wheel, slide scrape, barrier rumble (always running, faded by gain) -------------
    var wander = (function () { // smooth random movement for gusts, as a slow control signal
      var rate = 8000, n = rate * 9, b = ctx.createBuffer(2, n, rate), pts = 23;
      for (var c = 0; c < 2; c++) {
        var d = b.getChannelData(c), v = []; for (var i = 0; i < pts; i++) v.push(rnd() * 2 - 1);
        for (i = 0; i < n; i++) { var x = i / n * pts, a = Math.floor(x), m = smooth(x - a); d[i] = v[a % pts] * (1 - m) + v[(a + 1) % pts] * m; }
      }
      var s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.start();
      var split = ctx.createChannelSplitter(2); s.connect(split);
      return split;
    })();

    var windOut = gain(0), windGust = gain(0.75, windOut), windBand = filter('bandpass', 500, 0.55, windGust), windSrc = loop('pink', windBand);
    wander.connect(gain(0.35, windGust.gain), 0); wander.connect(gain(900, windBand.detune), 1);
    var whistleOut = gain(0), whistle = filter('bandpass', 760, 22, whistleOut);
    windSrc.connect(whistle); wander.connect(gain(700, whistle.detune), 0);

    var humOut = gain(0), humTone = filter('lowpass', 170, 1.2, humOut);
    osc('sawtooth', 55, gain(0.4, humTone)); osc('sawtooth', 55.35, gain(0.4, humTone)); osc('sine', 82.5, gain(0.3, humTone));
    osc('sine', 0.11, gain(500, humTone.detune));
    var airOut = gain(0), airBand = filter('bandpass', 5200, 1.6, airOut); windSrc.connect(airBand); wander.connect(gain(1200, airBand.detune), 0);

    // Leg wheel: noise chopped into footfalls by a pulse that speeds up until it becomes a note
    var wheelOut = gain(0);
    var wheelOsc = osc('sawtooth', 9), chop = gain(0, wheelOut);
    (function () {
      var c = new Float32Array(513); for (var i = 0; i < 513; i++) c[i] = Math.pow(1 - i / 512, 5); // lands hard, dies away
      var w = ctx.createWaveShaper(); w.curve = c; wheelOsc.connect(w); w.connect(filter('lowpass', 700, 0.5, chop.gain));
    })();
    var wheelTone = filter('bandpass', 700, 0.8, chop); loop('pink', wheelTone);
    var wheelHum = gain(0.12, wheelOut); wheelOsc.connect(filter('lowpass', 260, 0.8, wheelHum));

    var scrapeOut = gain(0), scrapePan = panner(0, scrapeOut), scrapeBand = filter('bandpass', 2600, 0.9, scrapePan);
    loop('grit', scrapeBand);

    var chokeOut = gain(0), chokeTremble = gain(0.7, chokeOut), chokeTone = filter('lowpass', 110, 2, chokeTremble);
    loop('brown', chokeTone);
    var chokeLfo = osc('triangle', 9, gain(0.3, chokeTremble.gain));

    // Parameters moved by the control loop
    var S = {
      musicMuffle: new Slew(musicMuffle.detune, 0.03), sendMuffle: new Slew(sendMuffle.detune, 0.03), sendDelay: new Slew(sendDelay.detune, 0.03),
      ambMuffle: new Slew(ambMuffle.detune, 0.04), pitch: new Slew(pitch.offset, 0.03),
      delayL: new Slew(delayL.delayTime, 0.5), delayR: new Slew(delayR.delayTime, 0.5),
      bassDrive: new Slew(bassDrive.gain, 0.3), bassClean: new Slew(bassClean.gain, 0.3), arpFilter: new Slew(arpFilter.frequency, 0.12),
      brass: new Slew(brassFilter.frequency, 0.2),
      riser: new Bed(riserOut, [ambMuffle, riserSend], 0.15), riserTone: new Slew(riserTone.frequency, 0.15),
      wind: new Bed(windOut, [ambBus], 0.12), windFreq: new Slew(windBand.frequency, 0.12), whistle: new Bed(whistleOut, [ambBus], 0.3),
      hum: new Bed(humOut, [ambBus], 0.3), humTone: new Slew(humTone.frequency, 0.3), air: new Bed(airOut, [ambBus], 0.3),
      wheel: new Bed(wheelOut, [ambBus], 0.06), wheelFreq: new Slew(wheelOsc.frequency, 0.12), wheelTone: new Slew(wheelTone.frequency, 0.12),
      scrape: new Bed(scrapeOut, [fxRoom], 0.025), scrapeFreq: new Slew(scrapeBand.frequency, 0.05),
      choke: new Bed(chokeOut, [worldGate], 0.12), chokeTone: new Slew(chokeTone.frequency, 0.25), chokeLfo: new Slew(chokeLfo.frequency, 0.2)
    };
    if (scrapePan.pan) S.scrapePan = new Slew(scrapePan.pan, 0.03);

    // --- voices --------------------------------------------------------------------------------
    // A voice is one played sound. Finished voices are swept up in update(), so no callbacks are needed.
    var voices = [], created = 0, removed = 0, stolen = 0, peakVoices = 0;

    function Voice(t, prio, level, dest, pan, music) {
      this.start = t; this.end = t; this.prio = prio; this.level = level; this.music = !!music; this.dying = false;
      this.nodes = []; this.sources = []; this.bent = [];
      this.out = gain(level, null); this.nodes.push(this.out);
      if (pan) { this.panner = panner(pan, dest); this.nodes.push(this.panner); this.out.connect(this.panner); } else this.out.connect(dest);
      makeRoom(t, prio);
      voices.push(this); created++;
    }
    Voice.prototype.keep = function (node) { this.nodes.push(node); return node; };
    Voice.prototype.src = function (node, stop) {
      this.sources.push(node); this.nodes.push(node);
      if (this.music && node.detune) { pitch.connect(node.detune); this.bent.push(node.detune); }
      node.start(this.start); node.stop(stop); this.end = Math.max(this.end, stop);
      return node;
    };
    Voice.prototype.osc = function (type, f, dest, stop, cents) {
      var o = ctx.createOscillator(); o.type = type; o.frequency.value = Math.min(f, nyq * 0.95); steady(o.detune); if (cents) o.detune.value = cents;
      o.connect(dest); return this.src(o, stop);
    };
    /** attack, decay to sustain, hold until dur, release. */
    Voice.prototype.env = function (dest, t, peak, a, d, sus, dur, r) {
      var g = ctx.createGain(), p = g.gain; dur = Math.max(dur, a + 0.004);
      p.value = 0; p.setValueAtTime(0, t); p.linearRampToValueAtTime(peak, t + a);
      p.setTargetAtTime(peak * sus, t + a, d); p.setTargetAtTime(0, t + dur, r);
      g.connect(dest); this.nodes.push(g); return g;
    };
    Voice.prototype.kill = function (now, tc) {
      if (this.dying) return; this.dying = true;
      this.out.gain.setTargetAtTime(0, now, tc || 0.006);
      this.end = Math.min(this.end, now + (tc || 0.006) * 9);
    };
    Voice.prototype.free = function () {
      var i;
      for (i = 0; i < this.bent.length; i++) { try { pitch.disconnect(this.bent[i]); } catch (e) { /* already gone */ } }
      for (i = 0; i < this.sources.length; i++) { try { this.sources[i].stop(); } catch (e) { /* already stopped */ } }
      for (i = 0; i < this.nodes.length; i++) this.nodes[i].disconnect();
      removed++;
    };
    function sweep(now) {
      for (var i = voices.length - 1; i >= 0; i--) {
        if (voices[i].end < now - 0.05) { voices[i].free(); voices[i] = voices[voices.length - 1]; voices.pop(); }
      }
    }
    /** Keep at most MAX_VOICES sounding at time t: the least important, then quietest, then oldest gives way. */
    function makeRoom(t, prio) {
      var count = 0, worst = null, i, v, score, low = Infinity;
      for (i = 0; i < voices.length; i++) {
        v = voices[i];
        if (v.dying || v.start > t + 0.001 || v.end <= t) continue;
        count++;
        score = v.prio * 10 + v.level * 4 - (t - v.start) * 0.5;
        if (score < low) { low = score; worst = v; }
      }
      peakVoices = Math.max(peakVoices, count + 1);
      if (count >= MAX_VOICES && worst) { worst.kill(Math.max(t, ctx.currentTime)); stolen++; peakVoices = Math.min(peakVoices, MAX_VOICES); }
    }
    function killMusic(now, tc) {
      for (var i = 0; i < voices.length; i++) if (voices[i].music) voices[i].kill(now, tc);
      musicPump.gain.cancelScheduledValues(now); musicPump.gain.setTargetAtTime(1, now, 0.02);
    }

    /** Play a sample. opt: rate, pan, prio, music, bend [from, to, seconds] */
    function play(name, t, level, dest, opt) {
      opt = opt || NONE;
      var b = bank.get(name, ctx), rate = opt.rate || 1;
      var v = new Voice(t, opt.prio === undefined ? 2 : opt.prio, level, dest, opt.pan || 0, opt.music);
      var s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.connect(v.out);
      v.src(s, t + b.duration / rate * (deathAt > 0 ? 2 : 1) + 0.02);
      return v;
    }
    var NONE = {};
    var drumOpt = { rate: 1, pan: 0, prio: 1, music: true }; // reused, so drums make no garbage of their own
    function drum(name, t, level, L, rate, pan, prio) {
      drumOpt.rate = rate || 1; drumOpt.pan = pan || 0; drumOpt.prio = prio === undefined ? 1 : prio;
      return play(name, t, level, L.input, drumOpt);
    }
    function movePan(v, from, to, t, time) {
      if (v.panner && v.panner.pan) { v.panner.pan.setValueAtTime(clamp(from, -1, 1), t); v.panner.pan.linearRampToValueAtTime(clamp(to, -1, 1), t + time); }
    }

    // --- instruments ---------------------------------------------------------------------------
    function pluck(t, m, dur, vel, dest, pan) {
      var f = mtof(m), v = new Voice(t, 1, vel, dest, pan, true), end = t + 1.1;
      var g = v.env(v.out, t, 0.5, 0.003, 0.16, 0.12, Math.min(dur, 0.5), 0.12);
      var lp = v.keep(filter('lowpass', 900, 1.5, g));
      lp.frequency.setValueAtTime(Math.min(f * 7, 9000), t); lp.frequency.setTargetAtTime(f * 1.6, t + 0.004, 0.07);
      v.osc('sawtooth', f, lp, end, -5); v.osc('triangle', f, lp, end, 5);
      var ding = v.env(v.out, t, 0.16, 0.002, 0.05, 0, 0.3, 0.05); v.osc('sine', f * 3, ding, t + 0.6);
    }
    function bell(t, m, vel, dest, pan, len, opt) { // frequency modulation: bright strike, pure ring
      var f = mtof(m), music = !(opt && opt.fx), v = new Voice(t, opt ? opt.prio : 1, vel, dest, pan, music), end = t + len * 5 + 0.05;
      var g = v.env(v.out, t, 0.5, 0.002, len, 0, 0.01, len);
      var car = v.osc('sine', f, g, end);
      var idx = v.keep(ctx.createGain()), ratio = opt && opt.ratio || 3.5;
      idx.gain.setValueAtTime(f * (opt && opt.index || 1.6), t); idx.gain.setTargetAtTime(0, t, len * 0.22);
      idx.connect(car.frequency); v.osc('sine', f * ratio, idx, end);
      if (len > 0.25) v.osc('sine', f * 2.003, v.env(v.out, t, 0.12, 0.004, len * 0.5, 0, 0.01, len * 0.5), end);
      return v;
    }
    var lastLead = 0;
    function lead(t, m, dur, vel, dest, bright, opts) {
      var f = mtof(m), v = new Voice(t, 1.5, vel, dest, 0, true), end = t + dur + 0.55;
      var g = v.env(v.out, t, 0.34, 0.008, 0.25, 0.7, dur * 0.94, 0.09);
      var lp = v.keep(filter('lowpass', 1500, 1.4, g)), top = Math.min(16000, 1400 + f * 2 + 9000 * bright);
      lp.frequency.setValueAtTime(top * 0.45, t); lp.frequency.linearRampToValueAtTime(top, t + 0.03); lp.frequency.setTargetAtTime(top * 0.5, t + 0.04, 0.25);
      var from = lastLead && !opts ? lastLead : f; // short slide from the previous note
      var a = v.osc('sawtooth', f, lp, end, -9), b = v.osc('sawtooth', f, lp, end, 8), low = v.keep(gain(m > 81 ? 0.75 : 0.45, lp)), c = v.osc('square', f / 2, low, end);
      [a, b].forEach(function (o) { o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.035); });
      c.frequency.setValueAtTime(from / 2, t); c.frequency.exponentialRampToValueAtTime(f / 2, t + 0.035);
      if (dur > 0.4) { // vibrato arrives late, as a player would do it
        var depth = v.keep(gain(0, null)); depth.gain.setValueAtTime(0, t + 0.18); depth.gain.linearRampToValueAtTime(16, t + 0.45);
        depth.connect(a.detune); depth.connect(b.detune); v.osc('sine', 5.6, depth, end);
      }
      if (!opts) lastLead = f;
    }
    function bassNote(t, m, dur, vel, cut) {
      var f = mtof(m), v = new Voice(t, 1.6, vel, layer.bass.input, 0, true), end = t + dur + 0.3;
      var g = v.env(v.out, t, 0.62, 0.005, 0.18, 0.72, dur * 0.9, 0.035);
      var lp = v.keep(filter('lowpass', cut, 3.5, g));
      lp.frequency.setValueAtTime(Math.min(cut * (1 + 2.4 * vel), 7000), t); lp.frequency.setTargetAtTime(cut * 0.55, t + 0.005, 0.09);
      v.osc('sawtooth', f, lp, end, 3); v.osc('square', f, v.keep(gain(0.4, lp)), end, -4);
      v.osc('sine', f < 40 ? f * 2 : f, v.keep(gain(0.4, g)), end);
    }
    function chordVoice(t, notes, dur, vel, dest, type, a, r, cutA, cutB, prio) {
      var v = new Voice(t, prio || 1.4, vel, dest, 0, true), end = t + dur + r * 7;
      var g = v.env(v.out, t, 0.2, a, 0.6, 0.85, dur, r);
      var lp = v.keep(filter('lowpass', cutA, 0.8, g));
      lp.frequency.setValueAtTime(cutA, t); lp.frequency.linearRampToValueAtTime(cutB, t + Math.max(0.05, dur * 0.7));
      for (var i = 0; i < notes.length; i++) v.osc(type, mtof(notes[i]), lp, end, i % 2 ? 6 : -6);
      return v;
    }
    function brass(t, m, dur, vel) {
      var v = new Voice(t, 1.5, vel, layer.brass.input, 0, true), end = t + dur + 0.9, f = mtof(m);
      var g = v.env(v.out, t, 0.34, 0.07, 0.4, 0.85, dur * 0.93, 0.1);
      var lp = v.keep(filter('lowpass', f * 1.5, 1, g));
      lp.frequency.setValueAtTime(f * 1.4, t); lp.frequency.linearRampToValueAtTime(f * 7, t + Math.min(0.32, dur * 0.6)); lp.frequency.setTargetAtTime(f * 3.2, t + Math.min(0.34, dur * 0.65), 0.3);
      v.osc('sawtooth', f, lp, end, -7); v.osc('sawtooth', f, lp, end, 7); v.osc('sawtooth', f / 2, v.keep(gain(0.7, lp)), end);
    }
    function odNote(t, m, dur, vel) {
      var v = new Voice(t, 1, vel, layer.od.input, 0, true), end = t + dur + 0.25, f = mtof(m);
      var g = v.env(v.out, t, 0.3, 0.003, 0.05, 0.4, dur * 0.7, 0.03);
      var lp = v.keep(filter('lowpass', 5000, 5, g)); lp.frequency.setValueAtTime(5200, t); lp.frequency.setTargetAtTime(900, t, 0.05);
      v.osc('sawtooth', f, lp, end, -10); v.osc('sawtooth', f, lp, end, 10);
    }

    // --- game state as the sound sees it -----------------------------------------------------------
    var G = { mode: 'menu', p: 0, k: 0, v: 10, stage: 1, x: 0, airborne: false, sliding: false, overdrive: false, timeScale: 1, meter: 0 };
    var lastControl = -1, lastTime = 0, paused = false;
    var hitAt = -99, hitDepth = 0, deathAt = -99, slideAt = -99, lastStep = -99, nextBird = 1, odOn = false, stepIndex = 0, stageSince = -1, chirpSide = 1;
    var barrier = null, barrierAt = 0, barrierP = 0, lastBreak = -99, menuAfterDeath = false;
    var duckUntil = 0, duckDepth = 1;
    var recent = {}, sparkStreak = 0, sparkNote = 72;

    // --- sequencer ---------------------------------------------------------------------------------
    var T = { on: true, step: 0, abs: 0, next: 0.06, bpm: BPM_MIN, stage: 0, want: 0, intro: 0, variation: 0 };
    var plan = STAGES[0];                    // what is being played now (stage 7 swaps in variations)
    var RING = 64, ringTime = new Float64Array(RING), ringDur = new Float64Array(RING), ringStep = new Int32Array(RING), ringChord = [], ringHead = 0;
    for (var ri = 0; ri < RING; ri++) { ringTime[ri] = -1; ringChord.push('Am'); }

    function restart(at, stage, introBars) {
      T.on = true; T.step = 0; T.abs = 0; T.next = at; T.intro = introBars || 0;
      setStage(stage); T.want = stage; lastLead = 0;
      for (var i = 0; i < RING; i++) if (ringTime[i] >= at) ringTime[i] = -1;
    }
    function setStage(n) {
      T.stage = n; T.step = 0; T.variation = 0; plan = STAGES[n];
      for (var i = 0; i < LAYERS.length; i++) if (LEVELS[LAYERS[i]][n] > 0) layer[LAYERS[i]].stage = n;
    }
    function variationFor(v) { return v < LIGHT_KMH ? 0 : Math.floor(Math.log(v / LIGHT_KMH) / Math.LN2 + 1e-9); }
    function applyVariation(n) {
      T.variation = n;
      var base = STAGES[7], over = VARIATIONS[n % VARIATIONS.length], key; plan = {};
      for (key in base) plan[key] = base[key];
      for (key in over) plan[key] = over[key];
      T.step = 0;
    }
    /** Layers that are fading out keep playing the pattern of the stage they came from. */
    function planOf(name) { var s = layer[name].stage; return s === T.stage ? plan : STAGES[s]; }
    function live(name) { return layer[name].cur > 0.012 || (LEVELS[name] && LEVELS[name][T.stage] > 0 && !barrier); }
    function hits(grid, s) { var c = grid.charAt(s); return c === 'X' ? 1 : c === 'x' ? 0.75 : c === 's' ? 0.4 : 0; }
    function percWeight(z) { return Math.max(0, Math.cos(clamp(z, -1, 1) * Math.PI / 2)); }

    function schedule(now) {
      if (!T.on) return;
      if (now - T.next > 2) T.next = now + 0.03;
      while (T.next < now + LOOKAHEAD) {
        var speed = tapeSpeed(T.next);
        if (speed < 0.12) { T.on = false; return; }
        T.bpm = bpmFor(G.p);
        var d = 15 / T.bpm / speed;
        if (T.step % 16 === 0) barLine();
        if (T.next >= now - 0.015) playStep(Math.max(T.next, now), d); // late steps are dropped, the beat itself never slips
        T.next += d; T.step++; T.abs++;
      }
    }
    function barLine() {
      if (T.intro > 0) { if (T.step < T.intro * 16) return;
        T.intro = 0; T.step = 0; // the drop
        play('slam', T.next, 0.6, fxHall, { prio: 2.8, rate: 0.9 }); play('drop', T.next, 0.4, fxDry, { prio: 2.8, rate: 1.5 }); play('crash', T.next, 0.6, fxHall, { prio: 2.8 });
        return;
      }
      if (T.want !== T.stage) setStage(T.want);
      if (T.stage === 7) { var n = variationFor(G.v); if (n !== T.variation) { applyVariation(n); crashNext = true; } }
    }
    var crashNext = false;

    function playStep(t, d) {
      var s = T.step % 16, bar = Math.floor(T.step / 16), ci, name, i, n, hits1, w;
      var intro = T.intro > 0;
      if (intro) name = bar % 2 ? 'G' : 'F'; else { ci = Math.floor(bar / plan.hold) % plan.chords.length; name = plan.chords[ci]; }
      var chord = CHORDS[name], swing = (s % 2) ? d * plan.swing : 0;
      ringHead = (ringHead + 1) % RING; ringTime[ringHead] = t; ringDur[ringHead] = d; ringStep[ringHead] = s; ringChord[ringHead] = name;

      if (intro) { playIntro(t, d, s, bar); accelerating(t, d); return; }
      var ts = t + swing, held = plan.hold * 16, inChord = T.step % held, chordDur = held * d;
      var lastBar = bar % 4 === 3, build = plan.build ? clamp((G.p - 133.6) / 16.4, 0, 1) : 0;

      if (crashNext && s === 0) { crashNext = false; drum('crash', t, 0.4, layer.snare); }

      // Drums
      if (live('kick')) {
        var kp = planOf('kick'); w = hits(kp.kick, s);
        if (w) {
          drum(kp.kit || 'kickSoft', ts, w, layer.kick, 1, 0, 1.8);
          var dip = 1 - 0.55 * w * Math.min(1, layer.kick.cur * 1.2);
          musicPump.gain.setTargetAtTime(dip, ts, 0.005); musicPump.gain.setTargetAtTime(1, ts + 0.045, Math.min(0.1, d * 0.9));
        }
      }
      if (live('snare')) {
        var sp = planOf('snare'); w = hits(sp.snare, s);
        if (w && !(sp.fill && lastBar && s >= 12)) drum(sp.snap || 'clap', ts, w, layer.snare, 1, 0, 1.7);
        if (sp.fill && lastBar && s >= 10 && T.stage !== 0) drum('tom', t, 0.6 + 0.05 * (s - 10), layer.snare, 1.5 - (s - 10) * 0.12, 0.6 - (s - 10) * 0.24, 1.6);
        if (plan.build && build > 0.45 && (build > 0.75 || s % 2 === 0)) drum('snareBig', t, 0.14 + 0.4 * (build - 0.45), layer.snare, 1 + build * 0.35, 0, 1.2);
      }

      // Percussion at one, two and four times the tempo. Weight moves to the faster ones as speed climbs.
      if (live('perc')) {
        var x = clamp(G.p / P_LIGHT, 0, 1) * 2, w1 = percWeight(x - 0.15), w2 = percWeight((x - 1) / 1.1), w4 = percWeight((x - 2) / 1.25);
        if (s % 4 === 0 && w1 > 0.03) drum(s % 8 === 4 ? 'rim' : 'shaker', ts, 0.6 * w1, layer.perc, 1, s % 8 ? 0.35 : -0.35, 0.6);
        if (s % 4 === 2 && w2 > 0.03) drum(x > 0.45 ? 'hatOpen' : 'shaker', ts, 0.5 * w2, layer.perc, 1, 0.2, 0.7);
        if (s % 4 === 0 && w2 > 0.03) drum('hat', ts, 0.35 * w2, layer.perc, 1, 0.2, 0.6);
        if (w4 > 0.03) drum(s % 2 ? 'shaker' : 'hat', ts, (s % 4 === 0 ? 0.42 : s % 2 ? 0.3 : 0.36) * w4, layer.perc, 1.12, s % 2 ? -0.4 : 0.4, 0.5);
      }
      accelerating(t, d);

      // Bass
      if (live('bass')) {
        var bp = planOf('bass'), pat = BASS[bp.bass], cut = bp.cut * (1 + 0.5 * G.k);
        for (i = 0; i < pat.length; i++) if (pat[i][0] === s) bassNote(ts, chord.root + pat[i][2], pat[i][1] * d, pat[i][3], cut);
      }

      // Hook, on whichever instrument owns it in this stage
      var phrase = plan.hook[ci], stretch = plan.hold;
      var silent = (plan.rest && ci >= 4) || !live(plan.on); // the menu lets the second half breathe
      for (i = 0; i < phrase.length; i++) {
        if (phrase[i][0] * stretch !== inChord || silent) continue;
        n = phrase[i][2] + plan.oct; var len = phrase[i][1] * stretch * d;
        if (plan.on === 'pluck') pluck(ts, n, len, 0.95, layer.pluck.input, 0);
        else if (plan.on === 'glass') bell(ts, n, 0.62, layer.glass.input, 0.1, Math.min(0.9, len));
        else if (plan.on === 'brass') brass(ts, n, len, 0.9);
        else {
          lead(ts, n, len, plan.build ? 0.7 + 0.3 * build : 0.9, layer.lead.input, plan.bright + 0.4 * build);
          if (plan.harmony) { // next chord tone below the tune
            var h = n - 3; while (chord.tones.indexOf(h % 12) < 0) h--;
            lead(ts, h, len, 0.42, layer.lead.input, plan.bright * 0.6, NONE);
          }
          if (plan.echo && phrase[i][1] >= 6) bell(ts + 3 * d, n + 12, 0.5, layer.glass.input, i % 2 ? 0.5 : -0.5, 0.5);
        }
      }
      // Stage 2 keeps the plucks as an answer to the tune, stage 6 as a sparkle on top
      if (live('pluck') && plan.on !== 'pluck' && (s === 4 || s === 7 || s === 10 || s === 15)) pluck(ts, ladder(chord.tones, 72, (s * 5 + bar) % 4), d * 1.5, 0.5, layer.pluck.input, s % 2 ? 0.45 : -0.45);
      // In the park, plucked chord tones fill the gaps between phrases
      if (plan.on === 'pluck' && (s === 8 || s === 10 || s === 15)) pluck(ts, ladder(chord.tones, 57, s === 8 ? 0 : s === 10 ? 1 : 2), d * 2, 0.45, layer.pluck.input, s === 10 ? 0.4 : -0.4);

      // Chord stabs off the beat
      if (plan.stab && live('stab') && (s === 3 || s === 6 || s === 11 || (s === 14 && bar % 2))) chordVoice(ts, chord.pad, d * 0.8, 0.75, layer.stab.input, 'sawtooth', 0.004, 0.05, 3800, 1200, 1);

      // Long chords
      if (inChord === 0) {
        var bright = plan.bright;
        if (live('pad')) {
          var notes = T.stage === 0 || T.stage === 4 ? chord.pad.concat(chord.color) : chord.pad;
          chordVoice(t, notes, chordDur * 0.97, 1, layer.pad.input, 'sawtooth', Math.min(0.5, chordDur * 0.15), 0.13, 350 + 700 * bright, 700 + 2600 * bright);
        }
        if (live('choir')) chordVoice(t, [chord.pad[0] + 12, chord.pad[1] + 12, chord.pad[2] + 12], chordDur * 0.97, 1, layer.choir.input, 'sawtooth', Math.min(0.4, chordDur * 0.2), 0.13, 4000, 6000);
        if (live('brass')) brassSwell(t, chord, chordDur);
      }

      // Arpeggios
      if (plan.arpGlass && s % 2 === 0) bell(ts, ladder(chord.tones, 69, ARPS.glass[(T.step / 2) % 8]), 0.26 + 0.08 * (s % 4 === 0), layer.glass.input, (s % 4 ? 0.55 : -0.55), 0.22);
      if (plan.arp && live('arp')) {
        n = ladder(chord.tones, 57, ARPS[plan.arp][s]);
        var av = new Voice(ts, 0.9, s % 4 === 0 ? 0.8 : 0.6, layer.arp.input, s % 2 ? 0.5 : -0.5, true);
        av.osc('sawtooth', mtof(n + 12), av.env(av.out, ts, 0.3, 0.003, 0.06, 0.25, d * 0.6, 0.03), ts + d + 0.25);
      }

      // Overdrive: a hard sixteenth line with its own drums
      if (layer.od.cur > 0.02 || odOn) {
        n = chord.root + 24 + [0, 0, 12, 0, 7, 0, 12, 0][s % 8];
        odNote(t, n, d, s % 4 === 0 ? 1 : 0.75);
        if (s % 4 === 2) drum('hatOpen', t, 0.4, layer.od, 1.1, 0, 0.8);
        if (s % 8 === 4) drum('snareBig', t, 0.35, layer.od, 1.25, 0, 0.9);
      }
    }
    function brassSwell(t, chord, dur) {
      chordVoice(t, [chord.root + 12, chord.root + 19, chord.root + 24], dur * 0.9, 0.9, layer.brass.input, 'sawtooth', Math.min(0.7, dur * 0.35), 0.13, 160, 1100);
    }
    function playIntro(t, d, s, bar) { // two bars between the light barrier and the drop
      if (bar === 0 && s === 0) breakChord(t, CHORDS.F, 16 * d, 0.85, 300, 2600);
      if (bar === 1) {
        if (s === 0) { breakChord(t, CHORDS.G, 16 * d, 1, 900, 9000); play('rise', Math.max(t, t + 16 * d - 1.2), 0.5, fxRoom, { prio: 2 }); }
        if (s >= 8 || s % 2 === 0) drum('snareBig', t, 0.25 + 0.045 * s, layer.snare, 1 + s * 0.02, 0, 1.7);
        if (s % 4 === 0) drum('kickBig', t, 0.8, layer.kick, 1, 0, 1.8);
      }
    }
    function breakChord(t, chord, dur, level, cutA, cutB) {
      var v = new Voice(t, 3, MIX.breakChord * level * 4, fxHall, 0, true), end = t + dur + 1.2;
      var g = v.env(v.out, t, 0.2, 0.02, 0.5, 0.9, dur * 0.98, 0.12), notes = [chord.root + 12, chord.root + 24, chord.pad[0], chord.pad[1], chord.pad[2], chord.pad[3], chord.pad[1] + 12, chord.pad[2] + 12];
      var sides = [v.keep(panner(-0.75, g)), v.keep(panner(0.75, g))];
      sides.forEach(function (side, c) {
        var lp = v.keep(filter('lowpass', cutA, 1.2, side));
        lp.frequency.setValueAtTime(cutA, t); lp.frequency.exponentialRampToValueAtTime(cutB, t + dur * 0.95);
        notes.forEach(function (m, i) { if (i < 2 || i % 2 === c || i > 5) v.osc('sawtooth', mtof(m), lp, end, (c ? 9 : -9) + (i - 3) * 1.5); });
      });
    }

    /**
     * The endlessly accelerating rhythm. Four layers of ticks, each twice as fast as the one below, all speed up by
     * exactly double over four bars. Slow layers fade in as fast ones fade out, and each ends exactly where the next began.
     * There are a whole number of ticks per cycle, so it lands on the downbeat every four bars.
     */
    var CYCLE = 64, TICKS = 24;
    function accelerating(t, d) {
      if (G.mode !== 'run' || layer.riss.cur < 0.01) return;
      var a = (T.abs % CYCLE) / CYCLE, b = a + 1 / CYCLE;
      for (var j = -1; j < 3; j++) {
        var per = TICKS * Math.pow(2, j);
        var first = Math.ceil(per * (Math.pow(2, a) - 1) - 1e-6), last = per * (Math.pow(2, b) - 1) - 1e-6;
        for (var n = first; n < last; n++) {
          var tau = Math.log(1 + n / per) / Math.LN2, pos = (j + 1 + tau) / 4, w = Math.sin(Math.PI * pos); w *= w;
          if (w < 0.03) continue;
          drum('tick', t + (tau - a) * CYCLE * d, 1.5 * w, layer.riss, 0.55 + 1.35 * pos, (n % 2 ? 1 : -1) * (0.25 + 0.5 * pos), 0.2);
        }
      }
    }

    // --- things that depend on time ------------------------------------------------------------------
    function tapeSpeed(t) { return deathAt < 0 ? 1 : clamp(1 - Math.pow(Math.max(0, t - deathAt) / 1.5, 1.4), 0, 1); }

    function duck(now, depth, hold, release) {
      if (now < duckUntil && depth > duckDepth) return; // a deeper duck is already running
      duckDepth = depth; duckUntil = now + hold;
      [[musicDuck.gain, 1], [sendDuck.gain, MUSIC]].forEach(function (d) {
        d[0].cancelScheduledValues(now);
        d[0].setTargetAtTime(depth * d[1], now, 0.012);
        d[0].setTargetAtTime(d[1], now + hold, release);
      });
    }

    /** Runs about 40 times a second and moves every slow parameter towards where the game says it should be. */
    function control(now) {
      var gone = now - lastTime, dt = clamp(gone, 0, 0.25), i, name, L, target; lastTime = now;
      var run = G.mode === 'run', st = T.stage, dead = G.mode === 'dead' || deathAt > 0;
      var ts = clamp(G.timeScale, 0.02, 1), k = G.k, p = G.p;
      var drain = barrier === 'drain' ? now - barrierAt : -1, choke = barrier === 'choke';

      // Safety: a barrier whose next phase never comes lets go by itself
      if (barrier && now - barrierAt > (barrier === 'hold' ? 4 : 7)) {
        releaseBarrier(now, 0.3);
        if (!T.on && run) restart(now + 0.1, G.stage, 0);
      }

      // A hit during the run-up can push the charge back down, and then the barrier does not happen after all
      if ((choke || drain >= 0) && run && p < barrierP - 2) { releaseBarrier(now, 0.3); choke = false; drain = -1; }

      // After the tape stop, the end screen gets the calm version
      if (dead && deathAt > 0 && !menuAfterDeath && now - deathAt > 2.6) { menuAfterDeath = true; deathAt = -99; killMusic(now); hardLevels(0); restart(now + 0.1, 0, 0); }
      if (deathAt > 0) dead = true;

      // Layers
      for (i = 0; i < LAYERS.length; i++) {
        name = LAYERS[i]; L = layer[name];
        target = LEVELS[name][st];
        if (T.intro) target = name === 'kick' || name === 'snare' ? target : 0;
        if (menuAfterDeath) target *= 0.8;
        if (drain >= 0 && drain > STRIP.indexOf(name) * 0.13) { target = 0; L.cur += (0 - L.cur) * (1 - Math.exp(-dt / 0.06)); } else L.cur += (target - L.cur) * (1 - Math.exp(-dt / 0.55));
        L.slew.to(L.cur, now);
      }
      L = layer.od; L.cur += ((odOn && !barrier ? 0.7 : 0) - L.cur) * (1 - Math.exp(-dt / 0.08)); L.slew.to(L.cur, now);
      L = layer.riss; L.cur += ((run && !barrier && !T.intro ? 0.3 + 0.8 * k : 0) - L.cur) * (1 - Math.exp(-dt / 0.4)); L.slew.to(L.cur, now);

      // How muffled everything is, in cents below fully open
      var muffle = 0, since = now - hitAt;
      if (since < 2.2) muffle = Math.min(muffle, -6600 * hitDepth * (since < 0.6 ? 1 : 1 - smooth((since - 0.6) / 1.5)));
      if (ts < 0.98) muffle = Math.min(muffle, -4600 * Math.pow(1 - ts, 0.8));
      if (choke) muffle = Math.min(muffle, -8200 * smooth((now - barrierAt) / 0.3));
      if (deathAt > 0) muffle = Math.min(muffle, -6500 * clamp((now - deathAt) / 1.4, 0, 1));
      if (paused) muffle = Math.min(muffle, -5000);
      var ftc = muffle < S.musicMuffle.last ? 0.02 : 0.05;
      S.musicMuffle.to(muffle, now, ftc); S.sendMuffle.to(muffle, now, ftc); S.sendDelay.to(muffle, now, ftc);
      S.ambMuffle.to(choke ? -4200 : ts < 0.98 || since < 2.2 ? muffle * 0.75 : 0, now);

      // Pitch of the music: slow motion and the tape stop
      var cents = ts < 0.98 ? 700 * Math.log(Math.max(ts, 0.12)) / Math.LN2 : 0;
      if (deathAt > 0) cents = Math.min(cents, Math.max(-5000, 1200 * Math.log(Math.max(0.05, tapeSpeed(now))) / Math.LN2));
      S.pitch.to(cents, now);

      // Tone of the instruments that follow the run
      S.bassDrive.to(plan.drive * 0.34, now); S.bassClean.to(1 - 0.45 * plan.drive, now);
      var q = clamp((p - 133.6) / 16.4, 0, 1);
      S.arpFilter.to(st === 6 ? 500 * Math.pow(18, q) : 4200, now);
      S.brass.to(st === 7 ? 2600 : 1500, now);
      var dotted = 45 / T.bpm;
      S.delayL.to(dotted, now); S.delayR.to(dotted, now);

      // Riser: octaves per second, divided by the nine octaves of one cycle
      var octaves = 0.07 + 0.17 * k, riserLevel = run ? 0.011 + 0.017 * k : 0, tone = 500 + 4200 * k * k;
      if (choke) { octaves *= 1.8; riserLevel *= 0.5; }
      if (drain >= 0) { var m = clamp(drain / 1.8, 0, 1); octaves += 1.5 * m * m; riserLevel *= 1 + 2.4 * m; tone += 5000 * m; }
      S.riser.to(riserLevel, now); S.riserTone.to(tone, now);
      climb(now, gone, octaves * (0.4 + 0.6 * ts));

      // Air
      var stripped = drain >= 0 ? 1 - smooth(drain / 1.5) : 1, world = G.stage;
      var space = clamp(world - 3, 0, 1), blow = clamp(p / 75, 0, 1);
      if (!run) blow = G.mode === 'dead' ? 0.05 : 0.03;
      S.wind.to((0.035 + 0.24 * Math.pow(blow, 1.1)) * (1 - space) * (G.airborne ? 1.2 : 1) * stripped, now, world > 3 ? 0.7 : 0.12);
      S.windFreq.to(320 * Math.pow(9, blow), now);
      S.whistle.to(run && world === 3 ? 0.35 * stripped : 0, now, 0.6);
      S.hum.to(run && space ? (0.075 + 0.045 * k) * stripped : 0, now, 0.7); S.humTone.to(130 + 170 * k, now);
      S.air.to(run && world >= 6 ? 0.08 * stripped : 0, now, 0.8);

      var sliding = run && !G.airborne && (G.sliding || now - slideAt < 0.12);

      // Leg wheel takes over once footsteps stop arriving
      var wheel = run && !sliding && p > P_WHEEL * 0.75 && now - lastStep > (p < P_WHEEL + 2 ? 0.8 : 0.3), spin = clamp((p - P_WHEEL) / (P_LIGHT - P_WHEEL), 0, 1);
      S.wheel.to(wheel ? (G.airborne ? 0.12 : 1) * (0.22 - 0.10 * spin) * (0.3 + 0.7 * ts) * stripped : 0, now, wheel ? 0.06 : 0.03);
      S.wheelFreq.to(9 * Math.pow(110 / 9, spin) * (0.4 + 0.6 * ts), now); S.wheelTone.to(520 + 1500 * spin, now);

      // Slide lasts exactly as long as the runner is down
      S.scrape.to(sliding ? MIX.scrape * (world >= 4 ? 0.8 : 1) : 0, now);
      S.scrapeFreq.to([2400, 2400, 1700, 3900, 5200, 4600, 5600, 6200][world] || 3000, now);
      if (S.scrapePan) S.scrapePan.to(clamp(G.x, -1, 1) * 0.4, now);

      // Rumble under the choke, tightening as it goes on
      var tight = choke ? smooth((now - barrierAt) / 1.2) : 0;
      S.choke.to(choke ? MIX.choke * (0.45 + 0.55 * tight) : 0, now, choke ? 0.1 : 0.02);
      S.chokeTone.to(90 + 130 * tight, now); S.chokeLfo.to(9 + 14 * tight, now);

      // Birds in the park
      if ((run || G.mode === 'menu') && world === 1 && now > nextBird && !barrier && !paused) { nextBird = now + 0.8 + 2.6 * rnd(); bird(now + 0.02); }

      // Stage from update(), in case a stage event is missed. Waits a moment so a brief wobble changes nothing.
      if (run && T.stage !== 0 && world !== T.want && !barrier && now - lastBreak > 1) {
        if (stageSince < 0) stageSince = now; else if (now - stageSince > 0.5) { T.want = world; stageSince = -1; }
      } else stageSince = -1;
    }

    function bird(t) { // two or three quick sliding notes
      var base = 2600 + 1700 * rnd(), n = 2 + Math.floor(rnd() * 3), side = (chirpSide = -chirpSide) * (0.3 + 0.6 * rnd());
      var v = new Voice(t, 0.1, 0.05, fxHall, side, false), g = v.keep(ctx.createGain()); g.gain.value = 0; g.connect(v.out);
      var o = v.osc('sine', base, g, t + n * 0.13 + 0.15);
      for (var i = 0, a = t; i < n; i++, a += 0.09 + 0.035 * rnd()) {
        var f = base * (1 + 0.12 * (rnd() - 0.5));
        o.frequency.setValueAtTime(f * 0.86, a); o.frequency.linearRampToValueAtTime(f * 1.12, a + 0.025); o.frequency.linearRampToValueAtTime(f * 0.92, a + 0.07);
        g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(1, a + 0.012); g.gain.linearRampToValueAtTime(0, a + 0.075);
      }
    }

    // --- barriers ------------------------------------------------------------------------------------
    function hardLevels(stage) { // jump layer levels straight to a stage. Only used while the music is silent
      for (var i = 0; i < LAYERS.length; i++) layer[LAYERS[i]].cur = LEVELS[LAYERS[i]][stage];
    }
    function releaseBarrier(now, tc) {
      if (barrier === 'choke') { duckUntil = 0; duck(now, 1, 0.01, 0.05); }
      barrier = null;
      worldGate.gain.cancelScheduledValues(now); worldGate.gain.setTargetAtTime(1, now, tc || 0.002);
    }

    // --- effects ---------------------------------------------------------------------------------------
    function chordNow(now) {
      var best = -1, name = 'Am';
      for (var i = 0; i < RING; i++) if (ringTime[i] >= 0 && ringTime[i] <= now + 0.02 && ringTime[i] > best) { best = ringTime[i]; name = ringChord[i]; }
      return CHORDS[name];
    }
    function vary(amount) { return 1 + (rnd() * 2 - 1) * amount; }
    function sideOf(d, fallback) { return clamp(num(d && d.side, fallback), -1, 1); }

    /** Something is overtaken: rushes up, passes the ear, drops in pitch, falls away behind. */
    var PASS = { // size of doppler shift, how quickly it goes by, level, seconds
      cyclist: [0.10, 5, 0.75, 1.5], sprinter: [0.07, 4.5, 1.25, 1.4], cheetah: [0.10, 5, 1.15, 1.4], train: [0.16, 4, 1.25, 1.9], f1: [0.24, 7, 0.75, 1.5],
      airliner: [0.18, 4.2, 0.85, 2], sound: [0.10, 5, 0.5, 1.1], sr71: [0.24, 5, 0.95, 2.1], station: [0.10, 3.4, 0.5, 1.6], escape: [0.06, 2.4, 1.05, 2.2],
      probe: [0.14, 3.6, 1.25, 1.8], solarwind: [0.12, 3.2, 0.7, 2.2], lightning: [0.08, 5, 1, 2.3], light: [0.16, 4, 0.6, 2]
    };
    function flyby(id, side, t) {
      var spec = PASS[id], n = 96, len = spec[3], near = 0.2, rate = new Float32Array(n), amp = new Float32Array(n), pan = new Float32Array(n);
      for (var i = 0; i < n; i++) {
        var s = i / (n - 1) * len, along = spec[1] * (s - near), r = Math.sqrt(1 + along * along), toward = -along / r;
        rate[i] = 1 / (1 - spec[0] * toward);
        amp[i] = Math.pow(r, -0.75) * smooth(s / 0.03) * smooth((len - s) / (len * 0.35));
        pan[i] = side * (along < 0 ? 0.35 + 0.55 / r : 0.45 + 0.45 / r);
      }
      var v = play('pass_' + id, t, MIX.pass * spec[2], fxRoom, { pan: side * 0.4 || 0.01, prio: 2.2 });
      var g = v.keep(ctx.createGain()), src = v.sources[0]; src.disconnect(); src.connect(g); g.connect(v.out); g.gain.value = 0;
      g.gain.setValueCurveAtTime(amp, t, len); src.playbackRate.setValueCurveAtTime(rate, t, len);
      if (v.panner && v.panner.pan) v.panner.pan.setValueCurveAtTime(pan, t, len);
      v.end = t + len + 0.05; src.stop(v.end);
      duck(t, 0.72, 0.35, 0.3);
    }

    var SMASH_LEVEL = { low: 1, high: 0.72, block: 0.95, sweeper: 0.68 }; // evens out how loud they seem

    // Shortest time between two of the same event, in seconds
    var LIMIT = { step: 0.04, lane: 0.05, jump: 0.08, slide: 0.1, slam: 0.1, land: 0.06, spark: 0.03, nearmiss: 0.07, hit: 0.2, smash: 0.05,
      overdriveReady: 0.5, overdriveStart: 0.3, overdriveEnd: 0.3, pass: 0.05, stage: 0.3, newBest: 1, ui: 0.03, death: 0.5, start: 0.15 };

    var E = {
      start: function (t) {
        G.mode = 'run'; G.stage = 1; G.p = 0; G.k = 0; deathAt = -99; hitAt = -99; menuAfterDeath = false; odOn = false; lastStep = t;
        if (barrier || T.stage !== 0) releaseBarrier(t, 0.02);
        killMusic(t, 0.03); hardLevels(1); layer.pad.cur = 0.2;
        S.pitch.to(0, t, 0.01);
        restart(t + 0.16, 1, 0);
        play('lift', t, MIX.start * 0.8, fxRoom, { rate: 0.8 });
        [69, 76, 81].forEach(function (m, i) { bell(t + i * 0.055, m, MIX.start * 0.55, fxEcho, (i - 1) * 0.4, 0.3, FX_BELL); });
        play('thud', t + 0.16, MIX.start, fxRoom, NONE);
      },
      step: function (t, d) {
        lastStep = t;
        var foot = num(d.foot, stepIndex & 1) ? 1 : 0, kind = ['gravel', 'gravel', 'tarmac', 'salt', 'glass', 'glass', 'glass', 'glass'][G.stage] || 'gravel';
        stepIndex++;
        play('step_' + kind + (stepIndex * 2 + (rnd() < 0.3 ? 1 : 0)) % 3, t, MIX.step * (0.45 + 0.55 * clamp(num(d.strength, 0.6), 0, 1)) * vary(0.12), fxRoom,
          { rate: (foot ? 1.05 : 0.96) * vary(0.05), pan: (foot ? 0.14 : -0.14) + G.x * 0.25, prio: 0.8 });
      },
      lane: function (t, d) {
        var dir = num(d.dir, 1) < 0 ? -1 : 1;
        var v = play('whoosh', t, MIX.lane * (1 + 0.3 * G.k), fxRoom, { rate: 1.05 + 0.5 * G.k + 0.06 * rnd(), pan: dir * 0.1 });
        movePan(v, -dir * 0.25, dir * 0.9, t, 0.12);
      },
      jump: function (t) { play('lift', t, MIX.jump, fxRoom, { rate: (1 + 0.25 * G.k) * vary(0.04), pan: G.x * 0.25 }); },
      land: function (t, d) {
        var s = clamp(num(d.strength, 0.6), 0, 1);
        play('thud', t, MIX.land * (0.4 + 0.6 * s), fxRoom, { rate: 1.15 - 0.2 * s, pan: G.x * 0.25 });
      },
      slide: function (t) { slideAt = t; play('whoosh', t, MIX.slide, fxRoom, { rate: 0.72, pan: G.x * 0.25 }); },
      slam: function (t) { play('slam', t, MIX.slam, fxRoom, { pan: G.x * 0.2 }); duck(t, 0.7, 0.06, 0.15); },
      spark: function (t, d) {
        var streak = Math.max(1, Math.floor(num(d.streak, 1))), scale = chordNow(t).scale, m;
        if (streak === 1) m = ladder(scale, 72, 0);
        else if (streak === sparkStreak + 1) { m = ladder(scale, sparkNote + 1, 0); if (m > 101) m = ladder(scale, 88, 0); } // always up, even if the chord changed
        else m = ladder(scale, 72, streak - 1 > 12 ? 8 + (streak - 9) % 5 : streak - 1);
        sparkStreak = streak; sparkNote = m;
        bell(t, m, MIX.spark * (1 + 0.35 * G.k), fxEcho, clamp(G.x * 0.5 + 0.12 * (streak % 2 ? 1 : -1), -1, 1), 0.13, SPARK_BELL);
      },
      nearmiss: function (t, d) {
        var side = sideOf(d, 1), streak = Math.max(1, Math.floor(num(d.streak, 1))), heat = Math.min(streak - 1, 8) / 8;
        side = Math.abs(side) < 0.05 ? (G.x > 0 ? -0.6 : 0.6) : side;
        var v = play('whip', t, MIX.whip * (0.88 + 0.12 * heat), fxRoom, { rate: 1 + 0.18 * heat, pan: side * 0.3, prio: 2.5 });
        movePan(v, side * 0.35, side, t, 0.085);
        var tones = chordNow(t).tones, base = Math.min(streak - 1, 7);
        for (var i = 0; i < 3; i++) bell(t + 0.095 + i * 0.05, ladder(tones, 76, base + i), MIX.tail * (1 - i * 0.2), fxEcho, side * (0.9 - i * 0.25), 0.2 + 0.1 * heat, FX_BELL);
        duck(t, 0.55, 0.13, 0.16);
      },
      hit: function (t, d) {
        var last = num(d.hearts, 2) <= 0;
        hitAt = t; hitDepth = 1;
        play('hit', t, MIX.hit, fxRoom, { rate: vary(0.04) * (last ? 0.86 : 1), prio: 3, pan: G.x * 0.15 });
        duck(t, 0.4, 0.22, 0.4); lastControl = -1;
      },
      smash: function (t, d) {
        var kind = bank.has('smash_' + d.kind) ? d.kind : 'block';
        play('smash_' + kind, t, MIX.smash * SMASH_LEVEL[kind], fxRoom, { rate: vary(0.06), pan: sideOf(d, 0) * 0.8, prio: 2.3 });
        duck(t, 0.6, 0.1, 0.2);
      },
      overdriveReady: function (t) {
        var scale = chordNow(t).tones;
        for (var i = 0; i < 7; i++) bell(t + i * 0.05, ladder(scale, 72, i), MIX.ready * (0.6 + 0.07 * i), fxEcho, i % 2 ? 0.6 : -0.6, i === 6 ? 0.45 : 0.16, FX_BELL);
        play('rise', t, 0.2, fxRoom, { rate: 2.8, prio: 1.8 });
        duck(t, 0.6, 0.35, 0.3);
      },
      overdriveStart: function (t) {
        odOn = true;
        play('suck', t, MIX.odStart * 0.9, fxRoom, { prio: 2.8 });
        duck(t, 0.22, 0.15, 0.09);
        var at = t + 0.15, ch = chordNow(t), v;
        play('slam', at, MIX.odStart, fxHall, { rate: 0.8, prio: 3 });
        play('drop', at, MIX.odStart * 0.55, fxDry, { rate: 1.7, prio: 2.6 });
        v = new Voice(at, 2.6, 0.62, fxHall, 0, false); // power chord that tears open
        var g = v.env(v.out, at, 0.26, 0.004, 0.25, 0.35, 0.5, 0.18), lp = v.keep(filter('lowpass', 6000, 2, g));
        lp.frequency.setValueAtTime(700, at); lp.frequency.exponentialRampToValueAtTime(9000, at + 0.12); lp.frequency.setTargetAtTime(700, at + 0.14, 0.3);
        [0, 7, 12, 19].forEach(function (i) { v.osc('sawtooth', mtof(ch.root + 12 + i), lp, at + 1.8, -8); v.osc('sawtooth', mtof(ch.root + 12 + i), lp, at + 1.8, 8); });
      },
      overdriveEnd: function (t) {
        odOn = false;
        var v = new Voice(t, 2, MIX.odEnd, fxRoom, 0, false), g = v.env(v.out, t, 0.5, 0.01, 0.4, 0.6, 0.38, 0.09), lp = v.keep(filter('lowpass', 4000, 3, g));
        lp.frequency.setValueAtTime(4000, t); lp.frequency.exponentialRampToValueAtTime(160, t + 0.55);
        [220, 221.5, 110].forEach(function (f) { var o = v.osc('sawtooth', f * 2, lp, t + 1.05); o.frequency.setValueAtTime(f * 2, t); o.frequency.exponentialRampToValueAtTime(f * 0.22, t + 0.6); });
        play('thud', t + 0.4, MIX.odEnd * 0.8, fxRoom, { rate: 0.75 });
        duck(t, 0.75, 0.3, 0.3);
      },
      pass: function (t, d) {
        if (!PASS.hasOwnProperty(d.id)) return;
        flyby(d.id, num(d.side, 1) < 0 ? -1 : 1, t);
      },
      stage: function (t, d) {
        var n = Math.floor(num(d.n, G.stage)); if (n < 1 || n > 7) return;
        G.stage = n;
        if (barrier || t - lastBreak < 1.5) { T.want = n; return; } // the barrier is the entrance
        T.want = n;
        var level = MIX.stage;
        if (n === 4) { // engines tear, then calm
          play('boom', t, level * 1.1, fxHall, { rate: 1.2, prio: 2.6 }); play('rise', t, level * 0.8, fxHall, { prio: 2.4 });
          [69, 76, 83, 88].forEach(function (m, i) { bell(t + 1 + i * 0.14, m, 0.3, fxEcho, (i - 1.5) * 0.5, 0.8, FX_BELL); });
        } else if (n === 5) { // slung round a giant: a heavy sweep from one side to the other
          var v = play('boom', t, level * 1.3, fxHall, { rate: 0.9, prio: 2.6, pan: -0.8 }); movePan(v, -0.9, 0.9, t, 1.6);
          var w = play('rise', t, level * 0.8, fxHall, { rate: 0.75, prio: 2.4, pan: -0.8 }); movePan(w, -1, 1, t, 1.6);
        } else if (n === 6) { // stars run together: scattered notes gathering upward
          for (var i = 0; i < 12; i++) bell(t + 1.1 * Math.sqrt(i / 12), ladder([9, 0, 2, 4, 7], 69, i), 0.13 + 0.008 * i, fxEcho, (i % 2 ? 1 : -1) * (1 - i / 12), 0.35, FX_BELL);
          play('rise', t, level, fxHall, { prio: 2.4 });
        } else {
          play('rise', t, level * 0.9, fxHall, { rate: 1.6, prio: 2.4 }); play('crash', t + 0.72, level * 0.9, fxHall, { prio: 2.4 }); play('slam', t + 0.72, level * 0.9, fxHall, { prio: 2.4 });
        }
        duck(t, 0.7, 0.5, 0.5);
      },
      soundBarrier: function (t, d) {
        if (d.phase === 'choke') {
          barrier = 'choke'; barrierAt = t; barrierP = G.p;
          musicDuck.gain.cancelScheduledValues(t); musicDuck.gain.setTargetAtTime(0.35, t, 0.15); sendDuck.gain.cancelScheduledValues(t); sendDuck.gain.setTargetAtTime(MUSIC * 0.35, t, 0.15); duckUntil = 0;
          play('suck', t, 0.45, fxRoom, { rate: 0.6, prio: 2.6 });
        } else if (d.phase === 'break') {
          releaseBarrier(t); lastBreak = t; barrier = null; G.stage = Math.max(G.stage, 3);
          killMusic(t, 0.008); layer.riss.cur = 0;
          play('crack', t, MIX.crack, fxHall, { prio: 3, pan: -0.25 });
          play('crack', t + 0.125, MIX.crack, fxHall, { prio: 3, pan: 0.25, rate: 0.86 });
          play('boom', t + 0.125, MIX.boom * 0.85, fxHall, { prio: 3 });
          play('drop', t + 0.125, 0.45, fxDry, { prio: 3, rate: 1.25 });
          // One beat of nothing but thunder, then the whole band on the downbeat
          var down = t + 0.125 + 60 / bpmFor(G.p);
          hardLevels(3); restart(down, 3, 0);
          duckUntil = 0; duck(t, 0.05, down - t - 0.06, 0.025);
          play('crash', down, 0.6, fxHall, { prio: 2.8 }); play('slam', down, 0.55, fxHall, { prio: 2.8 });
        }
      },
      lightBarrier: function (t, d) {
        if (d.phase === 'drain') { barrier = 'drain'; barrierAt = t; barrierP = G.p; odOn = false; } else if (d.phase === 'hold') {
          barrier = 'hold'; barrierAt = t; T.on = false; odOn = false;
          worldGate.gain.cancelScheduledValues(t); worldGate.gain.setTargetAtTime(0, t, 0.009);
          for (var i = 0; i < voices.length; i++) voices[i].kill(t, 0.009);
          musicPump.gain.cancelScheduledValues(t); musicPump.gain.setTargetAtTime(1, t, 0.02);
          for (i = 0; i < LAYERS.length; i++) layer[LAYERS[i]].cur = 0;
          layer.riss.cur = 0; layer.od.cur = 0;
          play('heart', t + 0.32, MIX.heart, heartBus, { prio: 3 });
        } else if (d.phase === 'break') {
          releaseBarrier(t); lastBreak = t; barrier = null; G.stage = 7;
          killMusic(t, 0.008);
          var kill = voices.length; while (kill--) if (voices[kill].out && voices[kill].prio === 3 && voices[kill].start < t) voices[kill].kill(t, 0.02);
          play('crack', t, MIX.crack, fxHall, { prio: 3 });
          play('glass', t, MIX.glass, fxHall, { prio: 3 });
          play('boom', t, MIX.boom * 0.75, fxHall, { prio: 3, rate: 0.9 });
          play('drop', t + 0.01, MIX.drop, fxDry, { prio: 3 });
          play('crash', t, 0.6, fxHall, { prio: 3, rate: 0.8 });
          hardLevels(7); duckUntil = 0; duck(t, 1, 0.01, 0.01);
          restart(t + 0.005, 7, 2); crashNext = true;
        }
        lastControl = -1;
      },
      death: function (t) {
        releaseBarrier(t, 0.02); G.mode = 'dead'; deathAt = Math.max(t, 0.001); menuAfterDeath = false; odOn = false;
        play('tumble', t, MIX.tumble, fxRoom, { prio: 3 }); duck(t, 0.75, 0.3, 0.4); lastControl = -1;
      },
      newBest: function (t) {
        var at = Math.max(t, deathAt > 0 ? deathAt + 1.45 : t);
        // the first bar of the hook, up in C, with a chord under the last note
        [[0, 72], [0.13, 76], [0.26, 79], [0.52, 84], [0.52, 76], [0.52, 88]].forEach(function (n, i) { bell(at + n[0], n[1], MIX.best * (i > 2 ? 1 : 0.85), fxEcho, (i % 3 - 1) * 0.4, i > 2 ? 0.7 : 0.25, FX_BELL); });
        play('crash', at + 0.52, 0.2, fxHall, { rate: 1.2 });
      },
      ui: function (t, d) {
        var k = d.kind, notes = k === 'select' ? [76, 81] : k === 'pause' ? [76, 69] : k === 'resume' ? [69, 76] : [76];
        for (var i = 0; i < notes.length; i++) bell(t + i * 0.07, notes[i], MIX.ui * (k === 'move' || !k ? 0.9 : 1), uiBus, 0, k === 'move' || !k ? 0.03 : 0.09, UI_BELL);
      }
    };
    var FX_BELL = { fx: true, prio: 2.1, ratio: 3, index: 1.2 }, SPARK_BELL = { fx: true, prio: 1.9, ratio: 2, index: 1.8 }, UI_BELL = { fx: true, prio: 3, ratio: 2, index: 0.7 };

    // --- engine interface --------------------------------------------------------------------------------
    function readState(s) {
      if (!s || typeof s !== 'object') return;
      var before = G.mode;
      if (s.mode === 'menu' || s.mode === 'run' || s.mode === 'dead') G.mode = s.mode;
      G.k = clamp(num(s.k, typeof s.p === 'number' ? s.p / P_LIGHT : G.k), 0, 1);
      G.p = Math.max(0, num(s.p, num(s.k, G.k) * P_LIGHT));
      G.v = Math.max(0, num(s.v, G.v)); G.stage = clamp(Math.round(num(s.stage, G.stage)), 1, 7); G.x = clamp(num(s.x, 0), -1, 1);
      G.airborne = !!s.airborne; G.sliding = !!s.sliding; G.timeScale = num(s.timeScale, 1); G.meter = num(s.meter, 0);
      if (typeof s.overdrive === 'boolean' && !s.overdrive && odOn && ctx.currentTime - (recent.overdriveStart || -9) > 0.4) odOn = false;
      if (s.overdrive === true && G.mode === 'run') odOn = true;
      var now = ctx.currentTime;
      if (G.mode === 'run' && T.stage === 0) { // started without a start event
        deathAt = -99; menuAfterDeath = false; killMusic(now, 0.03); hardLevels(G.stage); restart(now + 0.05, G.stage, 0);
      } else if (G.mode === 'menu' && T.stage !== 0) {
        if (barrier) releaseBarrier(now, 0.1);
        deathAt = -99; hitAt = -99; odOn = false; killMusic(now, 0.15); hardLevels(0); restart(now + 0.3, 0, 0);
      } else if (G.mode === 'dead' && before === 'run' && deathAt < 0) { if (barrier) releaseBarrier(now, 0.02); deathAt = Math.max(now, 0.001); odOn = false; menuAfterDeath = false; }
      // a new run without a start event straight after a death
      if (G.mode === 'run' && deathAt > 0 && before === 'dead' && now - deathAt > 0.1) E.start(now);
    }

    var beatOut = { phase: 0, bar: 0, bpm: BPM_MIN };
    return {
      update: function (dt, s) {
        var now = ctx.currentTime;
        readState(s);
        if (now - lastControl >= 0.024 || lastControl < 0 || now < lastControl) { lastControl = now; control(now); sweep(now); }
        if (!paused) schedule(now);
      },
      event: function (name, data) {
        if (typeof name !== 'string' || !E.hasOwnProperty(name)) return;
        if (paused && !/^(ui|start|death|soundBarrier|lightBarrier)$/.test(name)) return; // these change what plays next
        var now = ctx.currentTime, gap = LIMIT[name], d = data && typeof data === 'object' ? data : NONE;
        // Each kind of overtaking has its own limit, so two different things can pass together
        var key = name === 'pass' ? 'pass_' + d.id : name;
        if (gap && recent[key] !== undefined && now - recent[key] < (name === 'pass' ? 0.4 : gap)) return;
        if (barrier === 'hold' && name !== 'lightBarrier' && name !== 'death' && name !== 'start' && name !== 'ui' && name !== 'stage') return; // silence means silence
        recent[key] = now;
        E[name](now + 0.003, d);
        if (lastControl < 0) { lastControl = now; control(now); }
      },
      /** Position in the beat and bar at a moment on the audio clock. The returned object is reused. */
      beat: function (late) {
        var now = ctx.currentTime - (late || 0), best = -1, i;
        for (i = 0; i < RING; i++) if (ringTime[i] >= 0 && ringTime[i] <= now && (best < 0 || ringTime[i] > ringTime[best])) best = i;
        beatOut.bpm = T.bpm;
        if (best < 0) { beatOut.phase = 0; beatOut.bar = 0; return beatOut; }
        var f = ringStep[best] + clamp((now - ringTime[best]) / ringDur[best], 0, 0.9999);
        beatOut.phase = f % 4 / 4; beatOut.bar = f / 16;
        return beatOut;
      },
      setPaused: function (on) {
        on = !!on; if (on === paused) return; paused = on;
        var now = ctx.currentTime;
        pauseGate.gain.cancelScheduledValues(now); pauseGate.gain.setTargetAtTime(on ? 0 : 1, now, on ? 0.035 : 0.07);
        if (!on && T.next < now + 0.05) T.next = now + 0.05;
      },
      setOutput: function (level, tc) {
        var now = ctx.currentTime; master.gain.cancelScheduledValues(now); master.gain.setTargetAtTime(level, now, tc || 0.02);
      },
      stats: function () { return { voices: voices.length, created: created, removed: removed, stolen: stolen, peakVoices: peakVoices, bpm: T.bpm, stage: T.stage, step: T.step, variation: T.variation, barrier: barrier, on: T.on }; },
      /** For tests: hear one layer or part at a time. */
      parts: { layer: layer, riserOut: riserOut, ambBus: ambBus, musicTrim: musicTrim, worldGate: worldGate, slews: S, mix: MIX }
    };
  }

  // ---------------------------------------------------------------------------------------------
  // 4. Public API. Owns the real context. Every method is safe at any time.
  // ---------------------------------------------------------------------------------------------

  var ctx = null, engine = null, failed = false;
  var muted = false, paused = false, hidden = false, listening = false;
  var suspendTimer = 0, startedAt = 0, building = false;
  var STORE = 'outrunlight.muted';
  var idleBeat = { phase: 0, bar: 0, bpm: BPM_MIN };

  try { muted = root.localStorage.getItem(STORE) === '1'; } catch (e) { /* storage blocked: start with sound on */ }

  function clock() { return root.performance && performance.now ? performance.now() : Date.now(); }

  /** Wrap a method so that no error can reach the game. */
  function safe(fn, fallback) {
    return function (a, b) {
      try { return fn(a, b); } catch (e) {
        if (!failed && root.console && console.warn) console.warn('OL.audio:', e);
        failed = true; // report once
        return fallback ? fallback() : undefined;
      }
    };
  }

  function wantRunning() { return !hidden && !paused; }

  function wake() {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      var r = ctx.resume(); if (r && r.catch) r.catch(function () { /* needs a gesture: the listeners below try again */ });
    }
  }
  function sleepSoon(ms) {
    clearTimeout(suspendTimer);
    suspendTimer = setTimeout(function () {
      if (!wantRunning() && ctx && ctx.state === 'running') { var r = ctx.suspend(); if (r && r.catch) r.catch(function () {}); }
    }, ms);
  }
  function applyOutput(tc) { if (engine) engine.setOutput(muted || hidden ? 0 : 1, tc); }

  function onVisibility() {
    hidden = !!document.hidden;
    if (!engine) return;
    if (hidden) { applyOutput(0.03); sleepSoon(200); } else {
      clearTimeout(suspendTimer);
      if (wantRunning()) wake();
      applyOutput(0.08);
    }
  }
  /** Phones interrupt audio for calls and alarms. The next touch or key brings it back. */
  function onGesture() { if (engine && wantRunning()) wake(); }

  function listen() {
    if (listening || typeof document === 'undefined') return; listening = true;
    hidden = !!document.hidden;
    document.addEventListener('visibilitychange', safe(onVisibility));
    ['pointerdown', 'touchend', 'keydown'].forEach(function (n) { document.addEventListener(n, safe(onGesture), { passive: true, capture: true }); });
  }

  /** Render samples one at a time in idle moments, starting on the title screen, so that nothing stutters later. */
  function buildRest() {
    if (building || !bank.buildNext()) return;
    building = true;
    var later = function () { building = false; buildRest(); };
    if (root.requestIdleCallback) root.requestIdleCallback(later, { timeout: 60 }); else root.setTimeout(later, 16);
  }

  OL.audio = {
    init: safe(function () {
      if (engine) { if (wantRunning()) wake(); return; }
      var Ctx = root.AudioContext || root.webkitAudioContext; if (!Ctx) return;
      if (!ctx) ctx = new Ctx({ latencyHint: 'interactive' });
      engine = createEngine(ctx);
      listen(); wake(); applyOutput(0.005);
      if (paused) { engine.setPaused(true); sleepSoon(400); }
    }),
    setMuted: safe(function (on) {
      muted = !!on;
      try { root.localStorage.setItem(STORE, muted ? '1' : '0'); } catch (e) { /* not remembered, still works */ }
      applyOutput(0.02);
    }),
    isMuted: function () { return muted; },
    setPaused: safe(function (on) {
      paused = !!on; if (!engine) return;
      engine.setPaused(paused);
      if (paused) sleepSoon(450); else { clearTimeout(suspendTimer); if (!hidden) wake(); }
    }),
    update: safe(function (dt, s) { if (engine) engine.update(dt, s); }),
    event: safe(function (name, data) {
      if (!engine) return;
      if (paused && name === 'ui') { wake(); sleepSoon(700); } // menus still click while the world is frozen
      if (paused && name === 'start') OL.audio.setPaused(false);
      engine.event(name, data);
    }),
    beat: safe(function () {
      if (engine) return engine.beat(clamp(num(ctx.outputLatency, 0), 0, 0.3));
      return idle();
    }, idle),

    // For tests and tuning only. The game does not use these.
    _createEngine: createEngine,
    _bank: bank,
    _data: { CHORDS: CHORDS, STAGES: STAGES, VARIATIONS: VARIATIONS, BASS: BASS, ARPS: ARPS, LEVELS: LEVELS, ladder: ladder },
    _debug: function () { return { context: ctx, engine: engine, stats: engine ? engine.stats() : null, paused: paused, hidden: hidden }; }
  };

  if (typeof document !== 'undefined') setTimeout(safe(buildRest), 150);

  /** Before there is sound, beats still tick so that effects can pulse. */
  function idle() {
    if (!startedAt) startedAt = clock();
    var beats = (clock() - startedAt) / 1000 * BPM_MIN / 60;
    idleBeat.phase = beats % 1; idleBeat.bar = beats / 4 % 1; idleBeat.bpm = BPM_MIN;
    return idleBeat;
  }
})();
