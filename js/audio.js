/*
 * Outrun Light: sound and music for the open world.
 *
 * Everything is synthesised. The file has five parts:
 *   1. Music data      chords, tunes, and what each stage plays (plain data, easy to retune)
 *   2. Sample bank     drums, notes, impacts, footsteps, ambience. Plain arithmetic, done a few milliseconds at a time
 *   3. Band            the sequencer and music mixer. Adds finished notes together in plain JavaScript, a block at a time
 *   4. Engine          the WebAudio graph: mixer output, wind, water, weather, ambience, effects, limiter. Takes any BaseAudioContext,
 *                      so the same sound can be rendered offline for tests
 *   5. Public API      OL.audio, which owns the real AudioContext and never throws
 *
 * Why the music is mixed in JavaScript: every WebAudio node costs the audio thread about the same however little it does,
 * and live oscillators, filters and gains for thirty notes at once are hundreds of nodes. Adding ready-made notes together
 * costs almost nothing, so the audio thread only has to play one finished stream.
 *
 * The big moments: while a barrier builds (build in update(): 0 to 1) the band strips down to drums that double in speed, strings and
 * a riser. 'barrier' events then bring a hush, which is true silence, and a hit with its own voice for each barrier. For eight bars
 * after a hit the band plays at full size: big drums, low brass, strings and choir (hero in the band).
 *
 * Signal path:
 *   Band -> music stream -> muffle -> duck --+
 *   effects, ambience, wind, bed, reverb ----+-> worldGate -> pauseGate --+-> limiter -> clipper -> master -> out
 *   heartbeat ----------------------------------------------^             |
 *   interface sounds -----------------------------------------------------^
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

  // A quieter second melody with long notes, so that a long walk or a long cruise is not the hook over and over.
  var BRIDGE = [
    [[0, 8, 69], [8, 8, 72]],
    [[0, 12, 71], [12, 4, 74]],
    [[0, 8, 72], [8, 8, 76]],
    [[0, 16, 67]],
    [[0, 8, 69], [8, 8, 77]],
    [[0, 12, 74], [12, 4, 71]],
    [[0, 8, 72], [8, 8, 69]],
    [[0, 16, 71]]
  ];

  // Under the falling star: a slow, heavy tune for low brass, over chords that never settle.
  var DOOM = [
    [[0, 6, 57], [6, 2, 60], [8, 8, 59]], [[0, 12, 57], [12, 4, 52]], [[0, 6, 53], [6, 2, 57], [8, 8, 60]], [[0, 16, 59]],
    [[0, 6, 62], [6, 2, 60], [8, 8, 57]], [[0, 12, 60], [12, 4, 59]], [[0, 6, 53], [6, 2, 52], [8, 8, 50]], [[0, 16, 52]]
  ];
  var DOOM_CHORDS = ['Am', 'Am', 'F', 'Em', 'Dm', 'F', 'Dm', 'Em'], DOOM_DRUM = 'X.....x.X...x.xx';

  // Each stage plays eight chords, then moves on through one of these lists and round again.
  var SECTIONS = { walk: ['hook', 'rest', 'bridge', 'rest'], run: ['hook', 'hook', 'bridge', 'rest'], slow: ['hook', 'bridge', 'rest'] };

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
    choir: [0, 0, 0, 0.12, 0.4, 0.45, 0.95, 0.8],
    taiko: [0, 0, 0.3, 0.7, 0.4, 0.95, 0.75, 0.9],
    low: [0, 0, 0, 0.5, 0.3, 0.85, 0.55, 0.8],
    str: [0, 0, 0.3, 0.7, 0.55, 0.8, 0.95, 0.9]
  };
  // Big drums, one grid per stage. The last bar of four ends in a roll
  var TAIKO = ['', '', 'x.....s.x.......', 'X..x..X...x.X.x.', 'X.........x.....', 'X..X..X.X...x.x.', 'X...x.x.X...x.xx', 'X..X..X.X..X..xx'];
  // What a barrier takes away while it builds, 1 all of it. Below 0: what it adds
  var BUILD = { kick: 1, snare: 1, perc: 1, bass: 0.85, stab: 1, lead: 1, pluck: 1, arp: 0.2, glass: 0.4, pad: 0.2, brass: 0.7, low: 1, taiko: -0.9, str: -1.1, choir: -1.3 };
  var LAYERS = Object.keys(LEVELS);

  // The order in which the light barrier strips the music away.
  var STRIP = ['perc', 'snare', 'stab', 'arp', 'low', 'bass', 'taiko', 'kick', 'lead', 'brass', 'pluck', 'glass', 'str', 'choir', 'pad'];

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

  /** Renders to plain arrays at 48 kHz (24 kHz for dark sounds) without needing an audio context, so work can start on the title screen. */
  function SampleBank() {
    var sr = 48000;              // rate of the sample being made. Set before any of its jobs runs
    var rnd = makeRandom(20481);
    var TAU = Math.PI * 2;
    var cache = {};
    var B = {}, N = {};          // fixed samples by name, and makers of notes such as "lead:76:0.7"

    // Nothing below does its work straight away. It queues jobs, and the bank runs them a small slice at a time,
    // so even one long sample can stop halfway and carry on in a later frame.
    var jobs = [];
    /** body(i) for i = 0 to n - 1, in order. weight: how many plain samples one step is worth. */
    function job(n, body, weight) { if (n > 0) jobs.push({ i: 0, n: n, body: body, slice: Math.max(1, Math.floor(1024 / (weight || 1))) }); }
    /** The same for the busiest loops: body(from, to) runs its own loop. */
    function span(n, body, weight) { if (n > 0) jobs.push({ i: 0, n: n, range: body, slice: Math.max(1, Math.floor(2048 / (weight || 1))) }); }
    /** Replace every sample x with fn(x, seconds, index). */
    function each(o, fn) { job(o.length, function (i) { o[i] = fn(o[i], i / sr, i); }); }
    function add(o, from) { job(o.length, function (i) { o[i] += from[i]; }); }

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
      span(out.length - s0, function (i, end) {
        for (var t, a; i < end; i++) { t = i / sr; ph += TAU * f(t) / sr; a = amp(t); if (a) out[s0 + i] += Math.sin(ph) * a; }
      });
    }

    /** Filtered noise with a moving cutoff. kind is lp, bp or hp. */
    function noise(out, kind, q, f, amp, start) {
      var s0 = Math.floor((start || 0) * sr), flt = new Filter(q);
      span(out.length - s0, function (i, end) {
        for (var t; i < end; i++) {
          t = i / sr;
          if ((i & 15) === 0) flt.set(f(t));
          flt.run(white());
          out[s0 + i] += (kind === 'lp' ? flt.lp : kind === 'bp' ? flt.bp : flt.hp) * amp(t);
        }
      });
    }

    /** One decaying sine, cheap enough to use hundreds of. */
    function ping(out, start, f, amp, decay) {
      if (f > sr * 0.45) return;
      job(1, function () {
        var s0 = Math.floor(start * sr), n = Math.min(out.length - s0, Math.floor(decay * 7 * sr));
        var r = Math.exp(-1 / (decay * sr)), c = 2 * r * Math.cos(TAU * f / sr), r2 = r * r;
        var y1 = 0, y2 = -Math.sin(TAU * f / sr) * amp / r;
        for (var i = 0; i < n; i++) {
          var y = c * y1 - r2 * y2; y2 = y1; y1 = y;
          out[s0 + i] += y;
        }
      }, 1024);
    }

    /** Rubble: many tiny filtered noise grains, thinning out over time. */
    function debris(out, start, len, count, lo, hi, amp) {
      job(count, function () {
        var at = start + len * Math.pow(rnd(), 2.2);
        var f = lo * Math.pow(hi / lo, rnd()), d = 0.003 + rnd() * 0.014;
        var a = amp * (0.3 + 0.7 * rnd()) * (1 - 0.75 * (at - start) / len);
        var s0 = Math.floor(at * sr), n = Math.min(out.length - s0, Math.floor(d * 6 * sr));
        var flt = new Filter(2.5); flt.set(f);
        for (var i = 0; i < n; i++) {
          flt.run(white());
          out[s0 + i] += flt.bp * a * Math.exp(-i / (d * sr)) * Math.min(1, i / 12);
        }
      }, 1024);
    }

    function saturate(out, drive) {
      var k = 1 / Math.tanh(drive);
      each(out, function (x) { return Math.tanh(x * drive) * k; });
    }

    function decay(d) { return function (t) { return Math.exp(-t / d); }; }
    function hump(a, d) { return function (t) { return t < a ? smooth(t / a) : Math.exp(-(t - a) / d); }; }
    function fixed(f) { return function () { return f; }; }

    /** Harmonic tone built from a list of partial levels, for engines and horns. */
    function rich(out, f, partials, amp) {
      var size = 2048, wave = new Float32Array(size + 1), ph = 0;
      job(partials.length, function (h) { for (var i = 0; i <= size; i++) wave[i] += Math.sin(TAU * (h + 1) * i / size) * partials[h]; }, 1024);
      each(out, function (x, t) {
        var at = ph * size, a = at | 0;
        ph += f(t) / sr; if (ph >= 1) ph -= 1;
        return x + (wave[a] + (wave[a + 1] - wave[a]) * (at - a)) * amp(t);
      });
    }
    function sawLevels(n, tilt) {
      var l = []; for (var h = 1; h <= n; h++) l.push(1 / Math.pow(h, tilt || 1)); return l;
    }

    /** Remove offset, set the peak, and soften both ends. Returns the channels, which are ready once the jobs have run. */
    function finish(chans, peak, keepEnds) {
      var max = 1e-9, n = chans[0].length, fade = Math.min(Math.floor(0.012 * sr), n >> 2);
      chans.forEach(function (d) {
        var x1 = 0, y1 = 0, R = 1 - TAU * 18 / sr;
        job(n, function (i) {
          if (!keepEnds) { var x = d[i]; y1 = x - x1 + R * y1; x1 = x; d[i] = y1 * Math.min(1, i / 24, (n - 1 - i) / fade); }
          var a = Math.abs(d[i]); if (a > max) max = a;
        });
      });
      chans.forEach(function (d) { job(n, function (i) { d[i] *= (peak || 1) / max; }); });
      return chans;
    }

    /** Join the last samples of raw to its start so that it loops without a seam. */
    function seam(raw, out) {
      var n = out.length, x = raw.length - n;
      job(n, function (i) {
        var m = i / x;
        out[i] = i < x ? raw[i] * Math.sqrt(m) + raw[n + i] * Math.sqrt(1 - m) : raw[i];
      });
    }

    /** Seamless noise loop. color: 1 pink, 2 brown. */
    function loopNoise(sec, color, channels) {
      var chans = [], c;
      function one() {
        var out = arr(sec), raw = new Float32Array(out.length + Math.floor(0.25 * sr)), b0 = 0, b1 = 0, b2 = 0, br = 0;
        job(raw.length, function (i) {
          var w = white();
          if (color === 1) {
            b0 = 0.99765 * b0 + w * 0.0990460; b1 = 0.96300 * b1 + w * 0.2965164; b2 = 0.57000 * b2 + w * 1.0526913;
            raw[i] = b0 + b1 + b2 + w * 0.1848;
          } else { br = 0.996 * br + w * 0.06; raw[i] = br; }
        });
        seam(raw, out);
        return out;
      }
      for (c = 0; c < channels; c++) chans.push(one());
      return finish(chans, 0.9, true);
    }


    // --- space -------------------------------------------------------------------------------
    B.reverb = function () {
      var len = 1.35, pair = [arr(len), arr(len)], energy = 0;
      pair.forEach(function (o) {
        var y = 0, start = Math.floor(0.014 * sr);
        job(o.length - start, function (i) {
          var t = i / sr, a = clamp(0.75 * Math.exp(-t * 2.2) + 0.06, 0, 1); // highs die first
          y += a * (white() - y);
          o[start + i] = y * Math.exp(-t / 0.36) * Math.min(1, t / 0.02) / Math.sqrt(a);
        });
        job(9, function (e) { o[Math.floor((0.007 + 0.052 * rnd()) * sr)] += (rnd() < 0.5 ? -1 : 1) * (1.6 - e * 0.12); }); // early reflections
      });
      pair.forEach(function (o) { job(o.length, function (i) { energy += o[i] * o[i]; }); });
      pair.forEach(function (o) { each(o, function (x, t) { return x / Math.sqrt(energy / 2) * Math.min(1, (len - t) / 0.3); }); });
      return pair;
    };

    B.pink = function () { return loopNoise(3, 1, 2); };
    B.brown = function () { return loopNoise(3, 2, 1); };
    B.grit = function () { // scraping texture: noise whose level is itself rough
      var o = arr(1.6), n = o.length, lvl = 0, target = 0;
      each(o, function (x, t, i) {
        if (i % 90 === 0) target = rnd() < 0.35 ? 1 : 0.25 * rnd();
        lvl += (target - lvl) * 0.03;
        return white() * lvl * Math.min(1, i / 400, (n - 1 - i) / 400);
      });
      return finish([o], 0.9, true);
    };

    // --- places. Stereo loops of eight seconds, heard only at a walk --------------------------------
    /** build(out, side) fills a little more than eight seconds. Movement uses whole cycles per loop. */
    function place(build, peak) {
      return function () {
        return finish([0, 1].map(function (c) { var out = arr(8), raw = arr(8.5); build(raw, c); seam(raw, out); return out; }), peak || 0.8, true);
      };
    }
    function turn(t, times, phase) { return 0.5 + 0.5 * Math.sin(TAU * (t * times / 8 + (phase || 0))); }
    B.at_meadow = place(function (o, c) { // breeze through grass
      noise(o, 'bp', 0.6, function (t) { return 420 + 260 * turn(t, 2, c * 0.2); }, function (t) { return 0.35 + 0.65 * turn(t, 1, c * 0.12) * turn(t, 3, 0.3); });
      noise(o, 'bp', 0.8, fixed(3600), function (t) { return 0.10 + 0.22 * turn(t, 3, 0.4 + c * 0.1) * turn(t, 2, 0.1); });
    });
    B.at_city = place(function (o, c) { // far traffic: a low bed, tyres passing, a hum on the A of the music
      noise(o, 'lp', 0.7, fixed(210), fixed(1.6));
      noise(o, 'bp', 0.9, function (t) { return 700 + 300 * turn(t, 2, c * 0.4); }, function (t) { return 0.12 + 0.5 * Math.pow(turn(t, 2, c * 0.35), 4) + 0.3 * Math.pow(turn(t, 3, 0.2 + c * 0.3), 6); });
      tone(o, fixed(110), fixed(0.035)); tone(o, fixed(165 + c * 0.25), fixed(0.02));
    });
    B.at_sea = place(function (o, c) { // two waves: swell, break, and the long hiss back down the beach
      function wave(t, at) { t = (t - at + 16) % 8; return t < 1.3 ? Math.pow(t / 1.3, 2.2) : Math.exp(-(t - 1.3) / 1.15); }
      noise(o, 'lp', 0.6, function (t) { return 260 + 900 * (wave(t, c * 0.15) + 0.8 * wave(t, 4.3 - c * 0.2)); }, function (t) { return 0.25 + 1.1 * wave(t, c * 0.15) + 0.85 * wave(t, 4.3 - c * 0.2); });
      noise(o, 'bp', 0.6, fixed(4200), function (t) { return 0.05 + 0.4 * wave(t, 0.45 + c * 0.15) + 0.32 * wave(t, 4.75 - c * 0.2); });
    });
    B.at_desert = place(function (o, c) { // dry wind that nearly whistles, with sand in it
      noise(o, 'bp', 4, function (t) { return 520 + 330 * turn(t, 1, c * 0.1) + 120 * turn(t, 3, 0.2); }, function (t) { return 0.3 + 1.1 * turn(t, 1, 0.1 + c * 0.1) * turn(t, 2, 0.6); });
      noise(o, 'hp', 0.7, fixed(5200), function (t) { return 0.03 + 0.10 * turn(t, 2, 0.5 + c * 0.2) * turn(t, 3); });
    });
    B.at_mountain = place(function (o, c) { // heavy gusts, cold and hollow
      noise(o, 'bp', 1.6, function (t) { return 230 + 420 * turn(t, 1, c * 0.08) * turn(t, 2, 0.2); }, function (t) { return 0.35 + 1.5 * turn(t, 1, c * 0.08) * turn(t, 2, 0.25); });
      noise(o, 'bp', 7, function (t) { return 760 + 260 * turn(t, 2, 0.3 + c * 0.1); }, function (t) { return 0.5 * Math.pow(turn(t, 1, 0.05), 3); });
    });
    B.at_forest = place(function (o, c) { // needles: finer and steadier than leaves
      noise(o, 'bp', 0.7, fixed(2900), function (t) { return 0.28 + 0.6 * turn(t, 2, c * 0.2) * turn(t, 1, 0.2) + 0.2 * turn(t, 5, c * 0.3); });
      noise(o, 'bp', 0.6, fixed(520), function (t) { return 0.35 + 0.4 * turn(t, 1, 0.3 + c * 0.1); });
    });
    B.at_night = place(function (o, c) { // crickets near and far, each with its own pitch and pulse
      [[4180, 23, 6, 0.5, 0.0], [4460, 26, 5, 0.32, 0.4], [3890, 19, 8, 0.22, 0.7]].forEach(function (k, i) {
        var a = k[3] * (i === 0 ? 1 : (i === 1) === (c === 1) ? 1 : 0.25);
        tone(o, fixed(k[0]), function (t) {
          var chirp = (t * k[2] / 8 + k[4]) % 1; // so many chirps a loop, each a burst of pulses
          if (chirp > 0.42) return 0;
          return a * Math.pow(Math.max(0, Math.sin(TAU * k[1] * t)), 2) * Math.sin(Math.PI * chirp / 0.42);
        });
      });
    }, 0.6);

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
        add(both[c], body);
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
      each(out, function (x, t) {
        var y = 0;
        for (var r = 0; r < 6; r++) y += (t * base * ratios[r]) % 1 < 0.5 ? 1 : -1;
        return x + y * amp(t) / 6;
      });
    }
    function hiss(len, d, bite) {
      var o = arr(len);
      metal(o, function (t) { return 0.5 * Math.exp(-t / d); }, 420);
      var hp = new Filter(0.8); hp.set(7600);
      each(o, function (x, t) { hp.run(x + white() * 0.8 * Math.exp(-t / d)); return hp.hp * (1 + bite * Math.exp(-t / 0.002)); });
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
      var both = [arr(2.4), arr(2.4)];
      both.forEach(function (o, c) {
        metal(o, function (t) { return 0.35 * Math.exp(-t / 0.5); }, 331 + c * 17);
        var f = new Filter(0.7); f.set(3800);
        each(o, function (x, t) { f.run(x + white() * (0.9 * Math.exp(-t / 0.05) + 0.5 * Math.exp(-t / 0.55))); return f.hp; });
      });
      return finish(both, 0.9);
    };

    // --- running -----------------------------------------------------------------------------
    /** One footfall: a body and a surface. Three variants of each so that no two in a row are the same. */
    var SURFACES = {
      grass: function (o, v) { thump(o, v, 0.6); noise(o, 'bp', 0.8, fixed(2100 * v), hump(0.016, 0.026)); debris(o, 0.004, 0.09, 14, 2200, 6000, 0.7); },
      tarmac: function (o, v) {
        thump(o, v, 0.75);
        noise(o, 'bp', 1, fixed(1050 * v), function (t) { return 0.95 * Math.exp(-t / 0.011); });
        noise(o, 'bp', 1.2, fixed(3100), function (t) { return 0.25 * hump(0.03, 0.018)(t); }, 0.015);
      },
      sand: function (o, v) { thump(o, v, 0.5); noise(o, 'bp', 0.7, fixed(1250 * v), function (t) { return 1.1 * hump(0.028, 0.034)(t); }); noise(o, 'hp', 0.7, fixed(5200), function (t) { return 0.16 * hump(0.045, 0.035)(t); }); },
      snow: function (o, v) { thump(o, v, 0.5); debris(o, 0, 0.09, 52, 1500, 5200, 1.9); debris(o, 0.055, 0.09, 24, 2400, 7000, 1.1); }, // creak and crunch
      needles: function (o, v) { thump(o, v, 0.85); noise(o, 'lp', 0.7, fixed(900 * v), function (t) { return 0.5 * hump(0.012, 0.03)(t); }); debris(o, 0.005, 0.14, 16, 3000, 8500, 1.2); },
      wade: function (o, v) { // shallow water: slap, then drops
        noise(o, 'bp', 0.8, function (t) { return 700 * v + 1500 * Math.exp(-t / 0.03); }, hump(0.01, 0.045));
        for (var i = 0; i < 6; i++) blip(o, 0.03 + 0.12 * rnd(), 700 + 1500 * rnd(), 0.3);
      },
      wall: function (o, v) { ping(o, 0, 1320 * v, 0.6, 0.022); ping(o, 0, 2780 * v, 0.4, 0.014); ping(o, 0, 5130 * v, 0.2, 0.008); noise(o, 'bp', 1, fixed(3400), function (t) { return 0.5 * Math.exp(-t / 0.004); }); }
    };
    function thump(o, v, weight) { tone(o, function (t) { return (58 + 60 * Math.exp(-t / 0.012)) * v; }, function (t) { return weight * Math.exp(-t / 0.032); }); }
    /** A drop of water: a tiny note that slides upward. */
    function blip(o, at, f, a) { tone(o, function (t) { return f * (1 + 9 * Math.min(t, 0.12)); }, function (t) { return t > 0.12 ? 0 : a * Math.min(1, t / 0.002) * Math.exp(-t / 0.016); }, at); }
    Object.keys(SURFACES).forEach(function (k) {
      [0, 1, 2].forEach(function (i) { B['step_' + k + i] = function () { var o = arr(0.24); SURFACES[k](o, 1 + (i - 1) * 0.08); return finish([o], 0.9); }; });
    });
    [0, 1, 2, 3, 4, 5].forEach(function (k) { // birds: two to four quick sliding notes
      B['bird' + k] = function () {
        var o = arr(0.6), base = [2700, 3900, 3200, 4300, 2950, 3500][k], n = 2 + k % 3;
        for (var i = 0, a = 0.005; i < n; i++, a += 0.095 + 0.03 * rnd()) chirp(o, a, base * (1 + 0.12 * (rnd() - 0.5)), k % 2);
        return finish([o], 0.8);
      };
    });
    function chirp(o, at, f, down) { tone(o, function (t) { var x = Math.min(1, t / 0.07); return f * (down ? 1.12 - 0.25 * x : 0.88 + 0.24 * Math.sin(Math.PI * 0.8 * x)); }, function (t) { return t < 0.075 ? Math.pow(Math.sin(Math.PI * t / 0.075), 0.8) : 0; }, at); }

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

    // --- weather, and what the world says when you pass ---------------------------------------------
    B.at_rain = place(function (o, c) { // a wide hiss, water running somewhere, and thousands of separate drops
      noise(o, 'bp', 0.5, fixed(2600), function (t) { return 0.50 + 0.16 * turn(t, 2, c * 0.3) * turn(t, 3, 0.2); });
      noise(o, 'bp', 0.6, function (t) { return 620 + 160 * turn(t, 1, c * 0.2); }, function (t) { return 0.62 + 0.26 * turn(t, 3, c * 0.15); });
      noise(o, 'hp', 0.6, fixed(4200), fixed(0.10));
      for (var i = 0; i < 420; i++) ping(o, 8.4 * rnd(), 900 * Math.pow(7, rnd()), 0.10 + 0.34 * Math.pow(rnd(), 3), 0.004 + 0.012 * rnd());
    }, 0.85);
    B.zap = function () { // lightning close by: the air tears, then the sky falls in
      var both = [arr(2.4), arr(2.4)];
      both.forEach(function (o, c) {
        var hp = new Filter(0.7), lvl = 0, to = 0; hp.set(2100);
        each(o, function (x, t, i) { if (i % 140 === 0) to = t < 0.16 ? (rnd() < 0.55 ? 1.5 * rnd() : 0) : rnd() < 0.10 ? 0.55 * Math.exp(-(t - 0.16) / 0.5) : 0; lvl += (to - lvl) * 0.09; hp.run(white()); return x + hp.hp * lvl; });
        noise(o, 'hp', 0.7, fixed(1500), decay(0.013), 0.11 + 0.012 * c); noise(o, 'bp', 0.6, function (t) { return 420 + 6200 * Math.exp(-t / 0.045); }, function (t) { return 1.7 * Math.exp(-t / 0.10); }, 0.11);
        tone(o, function (t) { return 41 + 190 * Math.exp(-t / 0.035); }, function (t) { return 1.6 * hump(0.003, 0.34)(t); }, 0.11);
        noise(o, 'lp', 0.7, function (t) { return 180 + 1600 * Math.exp(-t / 0.2); }, function (t) { return 1.5 * hump(0.01, 0.55)(t) * (0.6 + 0.4 * Math.sin(t * 19 + c)); }, 0.13); debris(o, 0.14, 0.9, 60, 900, 7000, 0.7); saturate(o, 2.5);
      });
      return finish(both, 0.95);
    };
    // thunder that has come a long way: only the low part is left, and it arrives in pieces from here and there
    [0, 1].forEach(function (k) {
      B['roll' + k] = function () {
        var len = k ? 7 : 5.5, both = [arr(len), arr(len)], C = [], i, n = k ? 9 : 7; for (i = 0; i < n; i++) C.push([i ? 0.15 + (len - 2.4) * Math.pow(rnd(), 1.25) : 0.02, i ? 0.35 + 0.65 * rnd() : k ? 0.55 : 1, 0.30 + 0.75 * rnd(), rnd()]);
        both.forEach(function (o, c) {
          var lp = new Filter(0.7), wob = 0, wt = 0; each(o, function (x, t, i) {
            if (i % 1700 === 0) wt = 0.35 + 0.65 * rnd(); wob += (wt - wob) * 0.0011; var a = 0; for (var j = 0; j < n; j++) { var q = C[j], u = t - q[0] - (c ? 0.021 : 0) * (q[3] - 0.5) * 2; if (u > 0) a += q[1] * Math.min(1, u / (k ? 0.10 : 0.03)) * Math.exp(-u / q[2]) * (c ? 0.45 + 0.55 * q[3] : 1 - 0.55 * q[3]); }
            if ((i & 15) === 0) lp.set((k ? 62 : 85) + (k ? 150 : 420) * Math.min(1.4, a)); lp.run(white()); return x + lp.lp * a * wob * 5.5;
          });
          tone(o, function (t) { return (k ? 31 : 36) + 9 * Math.sin(t * 2.1); }, function (t) { return 0.35 * hump(0.08, k ? 1.7 : 1.1)(t); }); saturate(o, 1.7); each(o, function (x, t) { return x * Math.min(1, (len - t) / 1.2); });
        });
        return finish(both, 0.95);
      };
    });
    B.alarm = function () { // a car that did not like that
      var o = arr(2.7); [[1, 0.5], [3, 0.17], [5, 0.07]].forEach(function (q) { tone(o, function (t) { return (Math.floor(t / 0.17) % 2 ? 1210 : 930) * q[0]; }, function (t) { var u = t % 0.17; return q[1] * Math.min(1, u / 0.006) * Math.min(1, (0.17 - u) / 0.01) * Math.min(1, (2.7 - t) / 0.5); }); });
      return finish([o], 0.7);
    };
    B.whoosh = function () { // a post, a tree: there and gone
      var o = arr(0.4); noise(o, 'bp', 0.9, function (t) { return 420 + 2700 * Math.pow(Math.sin(Math.PI * Math.min(1, t / 0.4)), 1.5); }, function (t) { return Math.pow(Math.sin(Math.PI * Math.min(1, t / 0.4)), 2.4); }); return finish([o], 0.9);
    };
    B.whooshbig = function () { // the end of a wall: the air you were pushing has somewhere to go
      var o = arr(0.72); noise(o, 'bp', 0.6, function (t) { return 150 + 760 * Math.pow(Math.sin(Math.PI * Math.min(1, t / 0.6)), 1.3); }, function (t) { return Math.pow(Math.sin(Math.PI * Math.min(1, t / 0.72)), 1.8); }); tone(o, function (t) { return 48 + 60 * Math.exp(-t / 0.09); }, function (t) { return 0.8 * hump(0.05, 0.11)(t); }); saturate(o, 1.4); return finish([o], 0.9);
    };
    B.ignite = function () { // the first step of a sprint: the ground gives, the air is dragged along
      var both = [arr(1.3), arr(1.3)];
      both.forEach(function (o) { tone(o, function (t) { return 37 + 135 * Math.exp(-t / 0.04); }, function (t) { return 1.3 * hump(0.003, 0.24)(t); }); noise(o, 'lp', 0.7, function (t) { return 260 + 5200 * Math.exp(-t / 0.05); }, decay(0.085)); noise(o, 'bp', 1.1, function (t) { return 380 + 4300 * smooth(t / 0.5); }, function (t) { return 0.75 * hump(0.24, 0.17)(t); }); debris(o, 0.015, 0.7, 55, 500, 5200, 0.6); saturate(o, 1.9); });
      return finish(both, 0.95);
    };

    // --- the menacing aura ---------------------------------------------------------------------------
    B.at_menace = place(function (o, c) { // two very low notes that rub against each other, a growl, and far away something that should not be singing
      tone(o, fixed(36.75), function (t) { return 0.95 + 0.25 * turn(t, 1, c * 0.1); }); tone(o, fixed(38.25), fixed(0.72)); tone(o, fixed(55.125), function (t) { return 0.40 * turn(t, 2, 0.3); }); tone(o, fixed(73.5), function (t) { return 0.26 + 0.20 * turn(t, 3, c * 0.2); }); tone(o, fixed(110.25), function (t) { return 0.10 * turn(t, 2, 0.6 + c * 0.2); });
      noise(o, 'lp', 1.6, function (t) { return 78 + 70 * turn(t, 3, c * 0.15); }, function (t) { return 1.5 + 1.6 * turn(t, 5, c * 0.2) * turn(t, 2, 0.1); });
      tone(o, fixed(233 + c * 0.5), function (t) { return 0.022 * Math.pow(turn(t, 1, 0.2), 2); }); tone(o, fixed(246.75), function (t) { return 0.020 * Math.pow(turn(t, 1, 0.45 + c * 0.1), 2); }); noise(o, 'bp', 3, fixed(420), function (t) { return 0.10 * Math.pow(turn(t, 2, 0.4 + c * 0.3), 3); });
      each(o, function (x) { return Math.tanh(x * 0.9) + 0.30 * Math.sin(Math.tanh(x * 0.6) * 5); });        // overtones, so that small speakers can carry it
    }, 0.85);
    [0, 1, 2].forEach(function (k) { B['crackle' + k] = function () { // a spark that crawls: a handful of hard little edges
      var o = arr(0.34), hp = new Filter(0.8), lvl = 0, to = 0; hp.set(1700 + 700 * k); each(o, function (x, t, i) { if (i % 90 === 0) to = rnd() < 0.34 * Math.exp(-t / 0.14) ? 0.5 + rnd() : 0; lvl += (to - lvl) * 0.16; hp.run(white()); return hp.hp * lvl; }); tone(o, fixed(97 + 20 * k), function (t) { return 0.20 * Math.exp(-t / 0.05) * (Math.sin(t * 700) > 0 ? 1 : 0.2); }); return finish([o], 0.9); }; });

    // --- fireworks, and a horn -----------------------------------------------------------------------
    B.firework = function () { // the thump first, then a long crackling fall
      var both = [arr(2.6), arr(2.6)]; both.forEach(function (o, c) { tone(o, function (t) { return 48 + 130 * Math.exp(-t / 0.03); }, function (t) { return 1.3 * hump(0.003, 0.16)(t); }); noise(o, 'lp', 0.7, function (t) { return 320 + 3600 * Math.exp(-t / 0.06); }, decay(0.13)); for (var i = 0; i < 150; i++) { var at = 0.28 + 1.9 * Math.pow(rnd(), 1.4), f = 2200 + 5200 * rnd(); noise(o, 'bp', 2, fixed(f), decay(0.004), at); } saturate(o, 1.6); each(o, function (x, t) { return x * Math.min(1, (2.6 - t) / 0.6); }); }); return finish(both, 0.95);
    };
    B.honk = function () { var o = arr(0.42); [[1, 0.5], [2, 0.28], [3, 0.22], [4, 0.12], [5, 0.09]].forEach(function (q) { tone(o, fixed(349 * q[0]), function (t) { return q[1] * Math.min(1, t / 0.012) * Math.min(1, (0.42 - t) / 0.05); }); tone(o, fixed(440 * q[0]), function (t) { return q[1] * 0.8 * Math.min(1, t / 0.012) * Math.min(1, (0.42 - t) / 0.05); }); }); return finish([o], 0.8); };

    // --- things that break -----------------------------------------------------------------------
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
      var both = [arr(3.6), arr(3.6)];
      both.forEach(function (o) {
        var roll = new Filter(0.6), lvl = 0, target = 1;
        tone(o, function (t) { return 27 + 75 * Math.exp(-t / 0.09); }, function (t) { return 1.2 * hump(0.004, 0.55)(t); });
        each(o, function (x, t, i) {
          if (i % 3000 === 0) target = 0.25 + 0.9 * rnd();
          lvl += (target - lvl) * 0.0006;
          if ((i & 15) === 0) roll.set(70 + 900 * Math.exp(-t / 0.22));
          roll.run(white());
          return x + roll.lp * 5 * lvl * Math.exp(-t / 0.85) * Math.min(1, t / 0.006);
        });
        saturate(o, 1.6);
      });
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
    // ----- the great moments
    B.taiko = function () { // a drum as big as a room: skin, body, and the room answering
      var both = [arr(1.5), arr(1.5)], body = arr(1.5);
      tone(body, function (t) { return 54 + 58 * Math.exp(-t / 0.028); }, function (t) { return 1.1 * Math.exp(-t / 0.26); });
      tone(body, function (t) { return 118 + 40 * Math.exp(-t / 0.02); }, function (t) { return 0.5 * Math.exp(-t / 0.085); });
      noise(body, 'bp', 0.8, fixed(1100), function (t) { return 0.8 * Math.exp(-t / 0.012); });
      both.forEach(function (o) { noise(o, 'lp', 0.7, function (t) { return 260 + 900 * Math.exp(-t / 0.08); }, function (t) { return 0.55 * hump(0.012, 0.3)(t); }); add(o, body); saturate(o, 2); });
      return finish(both, 0.95);
    };
    B.quake = function () { // thunder that rolls away for six seconds
      var both = [arr(6), arr(6)];
      both.forEach(function (o) {
        var roll = new Filter(0.7), mid = new Filter(0.8), lvl = 0, to = 1;
        tone(o, function (t) { return 23 + 34 * Math.exp(-t / 0.5); }, function (t) { return 0.9 * hump(0.02, 1.1)(t); });
        each(o, function (x, t, i) {
          if (i % 2600 === 0) to = Math.pow(rnd(), 1.6) * 1.25 + 0.12;
          lvl += (to - lvl) * 0.0011; var w = white();
          if ((i & 15) === 0) { roll.set(62 + 340 * Math.exp(-t / 0.6)); mid.set(240 + 700 * Math.exp(-t / 0.35)); }
          roll.run(w); mid.run(w);
          return x + (roll.lp * 6 + mid.bp * 0.9) * lvl * Math.exp(-t / 1.9) * Math.min(1, t / 0.02);
        });
        saturate(o, 1.7);
      });
      return finish(both, 0.95);
    };
    B.whoomp = function () { // no edge at all: the floor breathes out, then nothing weighs anything
      var both = [arr(3.4), arr(3.4)];
      both.forEach(function (o, c) {
        tone(o, function (t) { return 38 + 22 * Math.exp(-t / 0.16); }, hump(0.05, 0.62));
        tone(o, function (t) { return 76 + 30 * Math.exp(-t / 0.2); }, function (t) { return 0.35 * hump(0.05, 0.4)(t); });
        noise(o, 'bp', 0.7, function (t) { return 260 + 1500 * smooth(t / 1.6); }, function (t) { return 0.35 * smooth(t / 0.3) * Math.exp(-t / 0.8) * (1 + 0.5 * Math.sin(t * 7 + c * 2)); });
        saturate(o, 1.4);
      });
      return finish(both, 0.95);
    };
    B.braam = function () { // low brass the size of a building, with a growl that opens and closes
      var both = [arr(3.6), arr(3.6)], R = sr;
      both.forEach(function (o, c) {
        [[33, 1], [40, 0.7], [45, 0.9], [45, 0.6], [52, 0.35], [57, 0.25]].forEach(function (n, i) { osc(o, R, 'saw', mtof(n[0]), n[1], (i % 2 ? 1 : -1) * (5 + 3 * i) * (c ? 1 : -1)); });
        each(o, function (x, t) { return x * 0.3 * (1 + 0.18 * Math.sin(t * 2 * Math.PI * (21 - 3 * t))); });
        biquad(o, R, 'lp', function (t) { return 140 + 2100 * smooth(t / 0.16) * Math.exp(-t / 1.15); }, 2.5);
        each(o, function (x, t) { return x * Math.min(1, t / 0.012) * (0.35 + 0.65 * Math.exp(-t / 1.4)) * Math.min(1, (3.6 - t) / 0.8); });
        saturate(o, 2.6);
      });
      return finish(both, 0.95);
    };
    B.snap = function () { // a cable that was holding a planet lets go
      var both = [arr(2.2), arr(2.2)];
      both.forEach(function (o, c) {
        noise(o, 'hp', 0.7, fixed(1400), function (t) { return 1.2 * Math.exp(-t / 0.007); });
        [1, 2.76, 5.4, 8.93].forEach(function (h, i) { tone(o, function (t) { return (92 + c * 1.5) * h * (0.62 + 0.75 * Math.exp(-t / 0.10)) * (1 + 0.012 * Math.sin(t * 38)); }, function (t) { return 0.7 / (1 + i) * Math.exp(-t / (0.62 / (1 + i * 0.7))); }); });
        noise(o, 'bp', 3, function (t) { return 300 + 5200 * Math.exp(-t / 0.16); }, function (t) { return 0.7 * Math.exp(-t / 0.2); });
        saturate(o, 2.2);
      });
      return finish(both, 0.95);
    };
    B.gliss = function () { // three octaves of glass, swept upward from left to right, and left ringing
      var L = arr(3.6), R = arr(3.6), S_ = [0, 2, 4, 7, 9], i, k;
      for (i = 0; i < 26; i++) { var m = 72 + 12 * Math.floor(i / 5) + S_[i % 5], f = mtof(m > 108 ? m - 12 : m), at = 0.95 * Math.pow(i / 26, 0.8), p = 0.12 + 0.76 * i / 26, a = 0.24 * (0.6 + 0.4 * i / 26); for (k = 0; k < 2; k++) { ping(L, at, f * (k ? 2.76 : 1), a * (k ? 0.22 : 1) * Math.sqrt(1 - p), k ? 0.12 : 0.55); ping(R, at, f * (k ? 2.76 : 1), a * (k ? 0.22 : 1) * Math.sqrt(p), k ? 0.12 : 0.55); } }
      [L, R].forEach(function (o) { noise(o, 'bp', 2, function (t) { return 2500 + 7000 * smooth(t); }, function (t) { return 0.16 * smooth(t / 0.7) * Math.exp(-Math.max(0, t - 0.7) / 0.7); }); });
      return finish([L, R], 0.9);
    };
    B.crackrun = function () { // the foot comes down: one small tick, then ice giving way in every direction
      var len = 1.08, L = arr(len), R = arr(len), i;
      [L, R].forEach(function (o, c) {
        ping(o, 0, 2900, 0.5, 0.012); ping(o, 0.001, 1240, 0.35, 0.02);
        for (i = 0; i < 90; i++) { var q = Math.pow((i + rnd()) / 90, 0.62), at = 0.08 + 0.94 * q; ping(o, at, 900 + 5200 * rnd() * (0.4 + q), (0.05 + 0.30 * q * q) * (0.4 + 0.6 * rnd()), 0.004 + 0.012 * rnd()); }
        debris(o, 0.12, 0.8, 26, 900, 6000, 0.35);
        tone(o, function (t) { return 46 + 34 * t * t; }, function (t) { return 0.55 * Math.pow(t / len, 2.2) * (1 + 0.3 * Math.sin(t * 90 + c)); });
        noise(o, 'bp', 1.2, function (t) { return 180 + 900 * Math.pow(t / len, 2); }, function (t) { return 0.5 * Math.pow(t / len, 2.6); });
      });
      return finish([L, R], 0.9);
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
    // --- animals of the past, and doors --------------------------------------------------------------
    B.roar = function () { // a chest the size of a car: two rough voices a little apart, breath over them, and the ground under them
      return finish([0, 1].map(function (c) {
        var o = arr(2.3), env = function (t) { return smooth(t / 0.09) * (t < 0.8 ? 1 : Math.exp(-(t - 0.8) / 0.42)); }, f = function (t) { return (58 + 46 * hump(0.22, 0.6)(t)) * (1 + 0.05 * Math.sin(TAU * 27 * t + c)) * (1 + c * 0.013); };
        rich(o, f, sawLevels(18, 0.75), function (t) { return 0.62 * env(t) * (0.72 + 0.28 * Math.sin(TAU * (31 + 9 * t) * t)); }); rich(o, function (t) { return f(t) * 1.49; }, sawLevels(12, 0.9), function (t) { return 0.26 * env(t); });
        noise(o, 'bp', 0.8, function (t) { return 420 + 900 * hump(0.25, 0.5)(t); }, function (t) { return 0.7 * env(t) * (0.6 + 0.4 * Math.sin(TAU * 24 * t + c * 2)); }); tone(o, function (t) { return 41 + 8 * Math.exp(-t); }, function (t) { return 0.5 * env(t); }); saturate(o, 2.4); return o;
      }), 0.95);
    };
    B.trumpet = function () { // up, held, and falling apart at the end
      return finish([0, 1].map(function (c) {
        var o = arr(1.6), env = function (t) { return smooth(t / 0.05) * (t < 0.75 ? 1 : Math.exp(-(t - 0.75) / 0.2)); };
        rich(o, function (t) { return (250 + 210 * smooth(t / 0.22) - 90 * smooth((t - 0.7) / 0.5)) * (1 + 0.012 * Math.sin(TAU * 38 * t)) * (1 + c * 0.006); }, sawLevels(14, 0.7), function (t) { return 0.5 * env(t); });
        noise(o, 'bp', 1.4, function (t) { return 900 + 1300 * smooth(t / 0.3); }, function (t) { return 0.35 * env(t); }); saturate(o, 1.7); return o;
      }), 0.85);
    };
    // --- the open world -----------------------------------------------------------------------------
    B.surge = function () { // accelerate pressed: a shove from below, then air being swallowed
      return finish([0, 1].map(function (c) {
        var o = arr(1.15);
        tone(o, function (t) { return 44 + 70 * Math.exp(-t / 0.03) + 34 * smooth(t / 0.7); }, function (t) { return 1.1 * hump(0.008, 0.26)(t); });
        rich(o, function (t) { return (55 + 55 * smooth(t / 0.8)) * (1 + c * 0.007); }, sawLevels(16, 1.15), function (t) { return 0.36 * hump(0.16, 0.24)(t); });
        noise(o, 'bp', 1, function (t) { return 260 + 3300 * smooth(t / 0.75); }, function (t) { return 0.95 * hump(0.3, 0.22)(t); });
        saturate(o, 1.5); return o;
      }), 0.95);
    };
    B.ease = function () { // released: pressure let out, settling down
      return finish([0, 1].map(function (c) {
        var o = arr(1.1);
        noise(o, 'bp', 0.9, function (t) { return 350 + 2300 * Math.exp(-t / 0.2); }, hump(0.03, 0.24));
        rich(o, function (t) { return (55 + 60 * Math.exp(-t / 0.22)) * (1 + c * 0.006); }, sawLevels(8, 1.4), function (t) { return 0.35 * hump(0.02, 0.2)(t); });
        return o;
      }), 0.9);
    };
    B.splash = function () { // body into water: slap, plunge, a crown of spray, and drops falling back
      return finish([0, 1].map(function () {
        var o = arr(1.7), i;
        noise(o, 'bp', 0.6, function (t) { return 900 + 4200 * Math.exp(-t / 0.09); }, function (t) { return 1.2 * hump(0.006, 0.17)(t); });
        noise(o, 'hp', 0.7, fixed(3800), function (t) { return 0.3 * hump(0.09, 0.3)(t); });
        tone(o, function (t) { return 62 + 190 * Math.exp(-t / 0.05); }, function (t) { return 0.8 * hump(0.01, 0.1)(t); });
        for (i = 0; i < 16; i++) blip(o, 0.18 + 1.2 * Math.pow(rnd(), 1.5), 500 + 1700 * rnd(), 0.05 + 0.2 * rnd());
        saturate(o, 1.4); return o;
      }), 0.95);
    };
    B.clamber = function () { // feet hit the wall: two hard knocks and a zip upward
      return finish([0, 1].map(function (c) {
        var o = arr(0.6);
        [0, 0.075].forEach(function (at, k) {
          ping(o, at, 940 * (1 + c * 0.01) * (1 + k * 0.33), 0.8, 0.03); ping(o, at, 2310 * (1 + k * 0.33), 0.5, 0.04); ping(o, at, 4180, 0.25, 0.03);
          tone(o, function (t) { return 95 + 120 * Math.exp(-t / 0.01); }, function (t) { return 0.9 * Math.exp(-t / 0.03); }, at);
        });
        noise(o, 'bp', 3, function (t) { return 700 + 5200 * Math.pow(Math.min(1, t / 0.4), 1.5); }, function (t) { return 1.1 * hump(0.2, 0.06)(t); }, 0.09);
        return o;
      }), 0.95);
    };
    B.crest = function () { // over the top edge: the wall lets go and the sky opens
      return finish([0, 1].map(function (c) {
        var o = arr(1.5);
        tone(o, function (t) { return 180 + 520 * smooth(t / 0.09); }, function (t) { return 0.8 * hump(0.012, 0.05)(t); });
        noise(o, 'bp', 0.7, function (t) { return 1100 + 2600 * smooth(t / 0.5); }, function (t) { return 0.45 * hump(0.16, 0.34)(t); });
        [659.3, 987.8, 1318.5].forEach(function (f, i) { ping(o, 0.05 + 0.045 * i, f * (1 + c * 0.002), 0.3, 0.2); });
        return o;
      }), 0.9);
    };
    B.phase = function () { // through a building: solid for an instant, then glass and air pulled inside out
      return finish([0, 1].map(function (c) {
        var o = arr(0.8), at = 0.12;
        rich(o, function (t) { return t < at ? 900 - 5200 * t : 276 + 900 * smooth((t - at) / 0.4); }, sawLevels(10, 0.7), function (t) { return 0.3 * (t < at ? Math.pow(t / at, 2) : Math.exp(-(t - at) / 0.12)) * (0.55 + 0.45 * Math.sin(TAU * (c ? 47 : 41) * t)); });
        noise(o, 'bp', 5, function (t) { return t < at ? 6500 - 40000 * t : 1700 + 3200 * smooth((t - at) / 0.35); }, function (t) { return 1.8 * (t < at ? t / at : Math.exp(-(t - at) / 0.13)); });
        tone(o, function (t) { return 48 + 60 * Math.exp(-t / 0.03); }, function (t) { return 0.9 * hump(0.006, 0.08)(t); }, at);
        for (var i = 0; i < 14; i++) ping(o, at + 0.3 * rnd(), 2400 + 5200 * rnd(), 0.12, 0.05);
        return o;
      }), 0.95);
    };
    B.skid = function () { // hard braking: heels dig in and bite
      return finish([0, 1].map(function (c) {
        var o = arr(0.75), lvl = 0;
        noise(o, 'bp', 0.9, function (t) { return 2100 * Math.exp(-t / 0.5) + 500; }, hump(0.012, 0.22));
        rich(o, function (t) { return (610 - 190 * t + 26 * Math.sin(TAU * 27 * t)) * (1 + c * 0.01); }, [0.5, 0.9, 0.5, 0.6, 0.25, 0.2], function (t) { return 0.24 * hump(0.03, 0.14)(t); });
        each(o, function (x) { lvl = lvl * 0.99 + (rnd() < 0.012 ? 1 : 0); return x * (0.35 + 0.65 * Math.min(1.5, lvl)); });
        tone(o, function (t) { return 60 + 90 * Math.exp(-t / 0.015); }, function (t) { return 0.8 * Math.exp(-t / 0.06); });
        debris(o, 0.02, 0.6, 40, 900, 5000, 0.8);
        return o;
      }), 0.95);
    };
    B.launch = function () { // off a ramp: a springing leap of an octave and a long breath of open air
      return finish([0, 1].map(function (c) {
        var o = arr(1.3);
        rich(o, function (t) { return (110 + 110 * smooth(t / 0.28)) * (1 + c * 0.006) * (1 + 0.03 * Math.exp(-t / 0.2) * Math.sin(TAU * 13 * t)); }, sawLevels(7, 1.5), function (t) { return 0.6 * hump(0.02, 0.17)(t); });
        noise(o, 'bp', 0.9, function (t) { return 420 + 4600 * smooth(t / 0.4); }, function (t) { return 0.9 * hump(0.22, 0.28)(t); });
        tone(o, function (t) { return 52 + 80 * Math.exp(-t / 0.02); }, function (t) { return 0.7 * Math.exp(-t / 0.06); });
        return o;
      }), 0.95);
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
      each(o, function (x, t, i) {
        var breath = Math.pow(Math.max(0, Math.sin(TAU * t * 1.65 + 0.4)), 0.7);
        ph += TAU * (46 + 9 * breath) / sr;
        if ((i & 15) === 0) throat.set(480 + 500 * breath);
        throat.run(white() * (0.35 + 0.65 * Math.max(0, Math.sin(ph))));
        return x + throat.bp * 2.1 * breath;
      });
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
      each(o, function (x) { lvl = lvl * 0.985 + (rnd() < 0.004 ? 1 : 0); return x * (0.65 + 0.7 * Math.min(1.6, lvl)); });
      rich(o, fixed(2640), [0.09], fixed(1));
      saturate(o, 2);
      return finish([o], 0.9);
    };
    B.pass_station = function () { // clipped voice-like chatter between two call tones, through a small speaker
      var o = arr(1.7), raw = arr(1.7);
      tone(raw, fixed(2525), function (t) { return t < 0.14 ? 0.5 : 0; });
      tone(raw, fixed(2475), function (t) { return t > 1.28 && t < 1.42 ? 0.5 : 0; });
      var vowels = [[700, 1200], [400, 2100], [520, 950], [330, 1900], [640, 1500], [450, 1100]];
      vowels.forEach(function (vowel, s) {
        var at = 0.2 + s * 0.165 + 0.03 * rnd(), len = 0.09 + 0.05 * rnd(), pitch = 105 + 45 * rnd();
        var f1 = new Filter(7), f2 = new Filter(9), ph = 0, n = Math.floor(len * sr), from = Math.floor(at * sr); f1.set(vowel[0]); f2.set(vowel[1]);
        job(n, function (i) {
          ph = (ph + pitch * (1 - 0.2 * i / n) / sr) % 1;
          var x = (ph * 2 - 1) + 0.2 * white(); f1.run(x); f2.run(x);
          raw[from + i] += (f1.bp * 1.6 + f2.bp * 1.3) * Math.sin(Math.PI * i / n);
        });
      });
      var band = new Filter(0.9); band.set(1500);
      each(o, function (x, t, i) { band.run(raw[i] + white() * 0.05); return Math.tanh(band.bp * 3.5); });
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
      each(o, function (x, t) { // tearing crackle
        burst = burst * 0.996 + (rnd() < 0.0035 ? 1 : 0);
        return x + white() * Math.min(1.2, burst) * 0.75 * Math.exp(-t / 0.3);
      });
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

    // --- notes ----------------------------------------------------------------------------------------
    // Every note of the music is played once here, with its filter and envelope, and kept. The band only has to let go of it
    // at the right time. Dark sounds are kept at half the sample rate, which saves memory and loses nothing.
    var FULL = 48000, HALF = 24000;
    var sines = new Float32Array(2048); for (var q = 0; q < 2048; q++) sines[q] = Math.sin(TAU * q / 2048);
    var waves = {};
    /** One cycle of a waveform with no harmonics above 20 kHz at pitch f, scaled like a WebAudio oscillator. */
    function waveFor(type, f) {
      var top = clamp(Math.floor(Math.pow(2, Math.floor(Math.log(20000 / f) / Math.LN2 * 2) / 2)), 1, 500), key = type + top, w = waves[key];
      if (w) return w;
      w = waves[key] = new Float32Array(2049);
      job(top, function (k) {
        var n = k + 1, a = 0, i;
        if (type === 'saw') a = 0.848 * 2 / (n * Math.PI) * (n % 2 ? 1 : -1);
        else if (type === 'square') a = n % 2 ? 0.848 * 4 / (n * Math.PI) : 0;
        else if (type === 'tri') a = n % 2 ? 8 / (n * n * Math.PI * Math.PI) * (n % 4 === 1 ? 1 : -1) : 0;
        else a = n === 1 ? 1 : 0;
        if (a) for (i = 0; i <= 2048; i++) w[i] += a * sines[(n * i) & 2047];
      }, 256);
      return w;
    }
    /** Add an oscillator. cents: detune. bend(t): optional pitch factor. */
    function osc(out, R, type, f, level, cents, bend) {
      f *= Math.pow(2, (cents || 0) / 1200);
      var w = waveFor(type, f), ph = 0, inc = f / R;
      span(out.length, function (i, end) {
        for (var at, a; i < end; i++) {
          at = ph * 2048; a = at | 0;
          out[i] += (w[a] + (w[a + 1] - w[a]) * (at - a)) * level;
          ph += bend ? inc * bend(i / R) : inc; if (ph >= 1) ph -= 1;
        }
      });
    }
    /** The same filters as a WebAudio BiquadFilterNode, with Q in decibels for the low-pass. */
    function biquad(out, R, type, f, q) {
      var x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
      span(out.length, function (i, end) {
        for (var x, y; i < end; i++) {
          if ((i & 63) === 0) {
            var w = TAU * Math.min(typeof f === 'function' ? f(i / R) : f, R * 0.49) / R, c = Math.cos(w), s = Math.sin(w), al, a0;
            if (type === 'lp') { al = s / (2 * Math.pow(10, q / 20)); a0 = 1 + al; b1 = (1 - c) / a0; b0 = b2 = b1 / 2; } else { al = s / (2 * q); a0 = 1 + al; b0 = al / a0; b1 = 0; b2 = -b0; }
            a1 = -2 * c / a0; a2 = (1 - al) / a0;
          }
          x = out[i]; y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
          x2 = x1; x1 = x; y2 = y1; y1 = y; out[i] = y;
        }
      }, 1.5);
    }
    /** Attack, then decay towards sus. The release belongs to the band. The last moments always fade. */
    function shape(out, R, peak, a, d, sus) {
      var n = out.length, fade = 0.03 * R;
      span(n, function (i, end) { for (var t; i < end; i++) { t = i / R; out[i] *= peak * (t < a ? t / a : sus + (1 - sus) * Math.exp(-(t - a) / d)) * Math.min(1, (n - 1 - i) / fade); } });
    }
    /** Exponential approach from a to b, as setTargetAtTime does it. */
    function glide(a, b, tc) { return function (t) { return b + (a - b) * Math.exp(-t / tc); }; }
    function buf(sec, R) { return new Float32Array(Math.floor(sec * R)); }

    N.pluck = function (m) {
      var f = mtof(m), o = buf(1.05, FULL), d = buf(0.35, FULL);
      osc(o, FULL, 'saw', f, 1, -5); osc(o, FULL, 'tri', f, 1, 5);
      biquad(o, FULL, 'lp', glide(Math.min(f * 7, 9000), f * 1.6, 0.07), 1.5); shape(o, FULL, 0.5, 0.003, 0.16, 0.12);
      osc(d, FULL, 'sine', f * 3, 1); shape(d, FULL, 0.16, 0.002, 0.05, 0); job(d.length, function (i) { o[i] += d[i]; });
      return [o];
    };
    /** Frequency modulation: bright strike, pure ring. */
    N.bell = function (m, len, ratio, index) {
      var f = mtof(m), o = buf(len * 4.2 + 0.05, FULL), p1 = 0, p2 = 0, p3 = 0, two = len > 0.25 ? 0.12 : 0, n = o.length;
      ratio = ratio || 3.5; index = index || 1.6;
      var i1 = f / FULL, i2 = f * ratio / FULL, i3 = f * 2.003 / FULL, main = 0.5, depth = index, soft = two, k1 = Math.exp(-1 / (len * FULL)), k2 = Math.exp(-1 / (len * 0.22 * FULL)), k3 = Math.exp(-2 / (len * FULL));
      function sine(p) { p = (p - Math.floor(p)) * 2048; var a = p | 0; return sines[a] + (sines[(a + 1) & 2047] - sines[a]) * (p - a); }
      span(n, function (i, end) {
        for (var y; i < end; i++) {
          y = sine(p1) * main * Math.min(1, i / 96); if (two) { y += sine(p3) * soft * Math.min(1, i / 192); p3 += i3; soft *= k3; }
          p1 += i1 * (1 + depth * sine(p2)); p2 += i2; main *= k1; depth *= k2;
          o[i] = y * Math.min(1, (n - 1 - i) / 1400);
        }
      }, 2);
      return [o];
    };
    N.lead = function (m, bright, sec) {
      var f = mtof(m), o = buf(sec, FULL), top = Math.min(16000, 1400 + f * 2 + 9000 * bright), low = m > 81 ? 0.75 : 0.45;
      var vib = function (t) { return t < 0.25 ? 1 : 1 + 0.0093 * Math.min(1, (t - 0.25) / 0.25) * Math.sin(TAU * 5.6 * (t - 0.25)); }; // arrives late, as a player would do it
      osc(o, FULL, 'saw', f, 1, -9, vib); osc(o, FULL, 'saw', f, 1, 8, vib); osc(o, FULL, 'square', f / 2, low, 0);
      biquad(o, FULL, 'lp', function (t) { return t < 0.03 ? top * (0.45 + 0.55 * t / 0.03) : top * (0.5 + 0.5 * Math.exp(-Math.max(0, t - 0.04) / 0.25)); }, 1.4);
      shape(o, FULL, 0.34, 0.008, 0.25, 0.7);
      return [o];
    };
    /** drive: how much of the overdriven copy is mixed in. */
    N.bass = function (m, sec, vel, cut, drive) {
      var f = mtof(m), o = buf(sec, HALF), sub = buf(sec, HALF), dirt = drive ? buf(sec, HALF) : null, n = o.length;
      osc(o, HALF, 'saw', f, 1, 3); osc(o, HALF, 'square', f, 0.4, -4);
      biquad(o, HALF, 'lp', glide(Math.min(cut * (1 + 2.4 * vel), 7000), cut * 0.55, 0.09), 3.5);
      osc(sub, HALF, 'sine', f < 40 ? f * 2 : f, 0.4, 0); job(n, function (i) { o[i] += sub[i]; });
      shape(o, HALF, 0.62, 0.005, 0.18, 0.72);
      if (drive) {
        var k = 1 / Math.tanh(5), clean = 1 - 0.45 * drive;
        job(n, function (i) { dirt[i] = Math.tanh(clamp(o[i] * vel, -1, 1) * 5) * k; });
        biquad(dirt, HALF, 'lp', 2600, 0.6);
        job(n, function (i) { o[i] = o[i] * clean + dirt[i] * drive * 0.34 / vel * Math.min(1, (n - 1 - i) / 700); });
      }
      return [o];
    };
    /** Held saw chord with a slowly opening filter. notes: MIDI numbers joined with a comma. */
    N.chord = function (notes, sec, a, cutA, cutB, ramp) {
      var o = buf(sec, HALF);
      String(notes).split(',').forEach(function (m, i) { osc(o, HALF, 'saw', mtof(+m), 1, i % 2 ? 6 : -6); });
      biquad(o, HALF, 'lp', function (t) { return cutA + (cutB - cutA) * Math.min(1, t / ramp); }, 0.8); shape(o, HALF, 0.2, a, 0.6, 0.85);
      return [o];
    };
    N.choir = function (notes, sec, a, ramp) { // the same chord through three vowel formants: "ah"
      var src = N.chord(notes, sec, a, 4000, 6000, ramp)[0], out = new Float32Array(src.length);
      [[660, 5, 2.2], [1120, 7, 1.43], [2750, 9, 0.77], [330, 0, 0.45]].forEach(function (v) {
        var c = new Float32Array(src.length); job(c.length, function (i) { c[i] = src[i]; });
        if (v[1]) biquad(c, HALF, 'bp', v[0], v[1]); else biquad(c, HALF, 'lp', v[0], 0.5);
        job(c.length, function (i) { out[i] += c[i] * v[2]; });
      });
      return [out];
    };
    function brassTone(o, cut) { var k = 1 / Math.tanh(1.6); job(o.length, function (i) { o[i] = Math.tanh(clamp(o[i], -1, 1) * 1.6) * k; }); biquad(o, HALF, 'lp', cut, 0.8); }
    N.swell = function (notes, sec, a, cut, ramp) { var c = N.chord(notes, sec, a, 160, 1100, ramp); brassTone(c[0], cut); return c; };
    N.brass = function (m, sec, cut) {
      var f = mtof(m), o = buf(sec, HALF);
      osc(o, HALF, 'saw', f, 1, -7); osc(o, HALF, 'saw', f, 1, 7); osc(o, HALF, 'saw', f / 2, 0.7, 0);
      biquad(o, HALF, 'lp', function (t) { return t < 0.32 ? f * (1.4 + 5.6 * t / 0.32) : f * (3.2 + 3.8 * Math.exp(-Math.max(0, t - 0.34) / 0.3)); }, 1);
      shape(o, HALF, 0.34, 0.07, 0.4, 0.85); brassTone(o, cut);
      return [o];
    };
    /** The chord that rings over a hit: choir, brass and strings together, wide. air: 0 all weight, 1 all breath. */
    N.hymn = function (notes, sec, air, cut) {
      var list = notes.split(',').map(Number), n = Math.floor(sec * HALF), sides = [new Float32Array(n), new Float32Array(n)];
      sides.forEach(function (o, c) {
        var raw = new Float32Array(n), voice = new Float32Array(n); list.forEach(function (m, i) { osc(raw, HALF, 'saw', mtof(m), i ? 1 : 1.3, (c ? 8 : -8) * (i % 2 ? 1 : -0.7) + i); osc(raw, HALF, 'saw', mtof(m), 0.7, (c ? -13 : 13) + i * 2); });
        [[640, 5, 2.4], [1130, 7, 1.7], [2700, 8, 1]].forEach(function (v) { var f = new Float32Array(n); job(n, function (i) { f[i] = raw[i]; }); biquad(f, HALF, 'bp', v[0] * (c ? 1.03 : 0.98), v[1]); job(n, function (i) { voice[i] += f[i] * v[2]; }); });
        biquad(raw, HALF, 'lp', function (t) { return 200 + cut * smooth(t / (0.05 + 0.5 * air)) * (0.35 + 0.65 * Math.exp(-t / (sec * 0.4))); }, 1);
        job(n, function (i) { var t = i / HALF, e = smooth(t / (0.015 + 0.35 * air)) * (0.3 + 0.7 * Math.exp(-t / (sec * 0.42))) * smooth((sec - t) / (sec * 0.35)); o[i] = (raw[i] * (1 - 0.7 * air) + voice[i] * (0.8 + 0.8 * air)) * e; });
      });
      return finish(sides, 0.9);
    };
    /** Strings. A short bow stroke, or a held note that trembles. */
    N.spic = function (m) { var o = buf(0.42, HALF), f = mtof(m); osc(o, HALF, 'saw', f, 1, -8); osc(o, HALF, 'saw', f, 1, 7); osc(o, HALF, 'saw', f, 0.8, 1); biquad(o, HALF, 'lp', glide(Math.min(9000, f * 9), f * 2.6, 0.06), 1); shape(o, HALF, 0.3, 0.012, 0.09, 0.12); return [o]; };
    N.trem = function (m, sec) { var o = buf(sec, HALF), f = mtof(m); osc(o, HALF, 'saw', f, 1, -9); osc(o, HALF, 'saw', f, 1, 9); osc(o, HALF, 'saw', f, 0.8, 2); biquad(o, HALF, 'lp', Math.min(10000, f * 6), 1); job(o.length, function (i) { var t = i / HALF; o[i] *= 0.72 + 0.28 * Math.sin(t * 2 * Math.PI * 13); }); shape(o, HALF, 0.22, 0.06, 0.5, 0.9); return [o]; };
    N.arp = function (m) { var o = buf(0.3, FULL); osc(o, FULL, 'saw', mtof(m), 1); shape(o, FULL, 0.3, 0.003, 0.06, 0.25); return [o]; };
    N.drive = function (m) {
      var f = mtof(m), o = buf(0.4, FULL);
      osc(o, FULL, 'saw', f, 1, -10); osc(o, FULL, 'saw', f, 1, 10); biquad(o, FULL, 'lp', glide(5200, 900, 0.05), 5); shape(o, FULL, 0.3, 0.003, 0.05, 0.4);
      return [o];
    };
    /** The chord that opens after the light barrier. Wide: different notes left and right. */
    N.wide = function (notes, sec, cutA, cutB) {
      var list = notes.split(',').map(Number), sides = [buf(sec + 0.6, FULL), buf(sec + 0.6, FULL)];
      sides.forEach(function (o, c) {
        list.forEach(function (m, i) { if (i < 2 || i % 2 === c || i > 5) osc(o, FULL, 'saw', mtof(m), 1, (c ? 9 : -9) + (i - 3) * 1.5); });
        biquad(o, FULL, 'lp', function (t) { return cutA * Math.pow(cutB / cutA, Math.min(1, t / (sec * 0.95))); }, 1.2); shape(o, FULL, 0.2, 0.02, 0.5, 0.9);
      });
      return sides;
    };

    // --- the shelf --------------------------------------------------------------------------------------
    var DARK = /^(at_|roll\d$|boom$|drop$|heart$|quake$|whoomp$|braam$|hymn:)/;  // whole samples made at half rate
    var DRUMS = /^(kick|snare|clap|hat|shaker|rim|tick|tom|crash|taiko)/;
    var HALVES = { bass: 1, chord: 1, choir: 1, swell: 1, brass: 1, spic: 1, trem: 1 };
    var queue = [], busy = null;
    /** Tests set this. In the game nothing is ever built at the moment it is needed. */
    this.instant = false;
    this.onNeed = null;          // called when something is missing, in case preparation had already finished
    function entry(name) {
      var e = cache[name], args = name.split(':');
      if (e) return e;
      if (!B.hasOwnProperty(name) && !N.hasOwnProperty(args[0])) return null;
      e = cache[name] = { chans: null, step: HALVES[args[0]] || DARK.test(name) ? 0.5 : 1, dark: DARK.test(name), buffer: null, jobs: null, at: 0 };
      jobs = []; sr = 48000 * (e.dark ? 0.5 : 1);
      e.chans = B.hasOwnProperty(name) ? B[name]() : N[args[0]].apply(null, args.slice(1).map(function (a) { return a.indexOf(',') >= 0 ? a : +a; }));
      e.jobs = jobs; jobs = [];
      return e;
    }
    /** Run slices of an entry until it is finished or the time is up. True when finished. */
    function work(e, until) {
      while (e.jobs) {
        var j = e.jobs[e.at], end;
        if (!j) { e.jobs = null; break; }
        end = Math.min(j.n, j.i + j.slice); sr = 48000 * (e.dark ? 0.5 : 1);
        if (j.range) { j.range(j.i, end); j.i = end; } else for (; j.i < end; j.i++) j.body(j.i);
        if (j.i >= j.n) { e.jobs[e.at] = null; e.at++; }
        if (clock() > until) break;
      }
      return !e.jobs;
    }
    this.has = function (name) { return B.hasOwnProperty(name); };
    /** A finished sample, or null if it is not ready yet, in which case it moves to the front of the queue. */
    this.data = function (name) {
      var e = cache[name];
      if (e && !e.jobs) return e;
      if (this.instant) { while (busy || queue.length) this.buildFor(1e9); e = entry(name); if (e) work(e, Infinity); return e; }
      if ((!e || e !== busy) && queue[0] !== name) { queue = queue.filter(function (n) { return n !== name; }); queue.unshift(name); }
      if (this.onNeed) this.onNeed();
      return null;
    };
    /** The same as an AudioBuffer, for the engine. ctx may be left out where the browser can make one without it. */
    this.buffer = function (name, ctx) {
      var e = this.data(name), c; if (!e) return null;
      if (!e.buffer) {
        e.buffer = ctx ? ctx.createBuffer(e.chans.length, e.chans[0].length, 48000 * e.step) : new AudioBuffer({ numberOfChannels: e.chans.length, length: e.chans[0].length, sampleRate: 48000 * e.step });
        for (c = 0; c < e.chans.length; c++) e.buffer.copyToChannel(e.chans[c], c);
        if (!DRUMS.test(name)) e.chans = null; // only the band needs the plain arrays
      }
      return e.buffer;
    };
    /** Ask for samples, most urgent first. first: ahead of everything already asked for. */
    this.want = function (names, first) {
      var fresh = names.filter(function (n) { return !cache[n] || cache[n].jobs; });
      queue = first ? fresh.concat(queue) : queue.concat(fresh);
    };
    /** Work for up to ms milliseconds. False when nothing is left to do. A sample that has been started is finished first. */
    this.buildFor = function (ms) {
      var until = clock() + ms, e;
      for (;;) {
        if (!busy) {
          while (queue.length && !busy) { e = entry(queue.shift()); if (e && e.jobs) busy = e; }
          if (!busy) return false;
        }
        if (!work(busy, until)) return true;
        busy = null;
        if (clock() > until) return true;
      }
    };
    this.names = Object.keys(B);
    this.missing = function () { return queue.slice(0, 40); };
    this.pending = function () { return queue.length + (busy ? 1 : 0); };
    this.megabytes = function () { var n = 0, k; for (k in cache) { if (cache[k].chans) cache[k].chans.forEach(function (c) { n += c.length * 4; }); if (cache[k].buffer) n += cache[k].buffer.length * cache[k].buffer.numberOfChannels * 4; } return n / 1048576; };
  }

  var bank = new SampleBank();

  // ---------------------------------------------------------------------------------------------
  // 3. Band. The sequencer and mixer. No WebAudio in here: it fills plain arrays.
  // ---------------------------------------------------------------------------------------------

  var MUSIC = 0.152;            // overall level of the music against everything else
  var BLOCK = 2048;             // samples mixed at a time
  // Charge in the middle of each stage. Notes whose length or tone follows the tempo are prepared for this point.
  var MID = [0, 11, 33, 57, 83, 115, 142, 165];
  // Where each layer goes: does it breathe with the kick, and how much reverb, echo and chorus it gets.
  var SENDS = {
    kick: [0, 0.03, 0, 0], snare: [0, 0.22, 0, 0], perc: [0, 0.1, 0, 0], bass: [1, 0, 0, 0], pluck: [1, 0.3, 0.68, 0.5], stab: [1, 0.2, 0.2, 0.8],
    lead: [0, 0.24, 0.24, 0.72], pad: [1, 0.3, 0, 1.05], glass: [1, 0.55, 0.9, 0.4], arp: [1, 0.16, 0.5, 0.8], brass: [1, 0.35, 0, 0.35],
    choir: [1, 0.5, 0, 0.9], taiko: [0, 0.34, 0, 0], low: [0, 0.3, 0, 0.3], str: [1, 0.34, 0.12, 0.7], od: [0, 0.1, 0.12, 0.4], riss: [0, 0.12, 0, 0], wide: [0, 0.75, 0, 0]
  };
  var ALL_LAYERS = LAYERS.concat(['od', 'riss', 'wide']);

  function midStep(stage) { return 15 / bpmFor(MID[stage]); }
  function roomy(x) { return x < 0.52 ? 0.52 : x < 0.8 ? 0.8 : x < 1.4 ? 1.4 : 2.2; } // few lengths, so that more notes are shared
  function short(x) { return String(Math.round(x * 100) / 100); }

  /** Biquad for the mixer. set() is called once a block, which is often enough for the slow moves made here. */
  function Tone(rate) { this.rate = rate; this.x1 = this.x2 = this.y1 = this.y2 = 0; this.b0 = 1; this.b1 = this.b2 = this.a1 = this.a2 = 0; }
  Tone.prototype.set = function (type, f, q, db) {
    var w = 2 * Math.PI * Math.min(f, this.rate * 0.49) / this.rate, c = Math.cos(w), s = Math.sin(w), al, a0;
    if (type === 'shelf') { // high shelf, slope 1
      var A = Math.pow(10, db / 40), r = 2 * Math.sqrt(A) * s * Math.SQRT1_2; a0 = (A + 1) - (A - 1) * c + r;
      this.b0 = A * ((A + 1) + (A - 1) * c + r) / a0; this.b1 = -2 * A * ((A - 1) + (A + 1) * c) / a0; this.b2 = A * ((A + 1) + (A - 1) * c - r) / a0;
      this.a1 = 2 * ((A - 1) - (A + 1) * c) / a0; this.a2 = ((A + 1) - (A - 1) * c - r) / a0; return;
    }
    al = type === 'bp' ? s / (2 * q) : s / (2 * Math.pow(10, q / 20)); a0 = 1 + al;
    if (type === 'bp') { this.b0 = al / a0; this.b1 = 0; this.b2 = -al / a0; } else { this.b1 = (1 - c) / a0; this.b0 = this.b2 = this.b1 / 2; }
    this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0;
  };
  Tone.prototype.run = function (d, n) {
    var b0 = this.b0, b1 = this.b1, b2 = this.b2, a1 = this.a1, a2 = this.a2, x1 = this.x1, x2 = this.x2, y1 = this.y1, y2 = this.y2, x, y, i;
    for (i = 0; i < n; i++) { x = d[i]; y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; }
    this.x1 = x1; this.x2 = x2; this.y1 = Math.abs(y1) < 1e-15 ? 0 : y1; this.y2 = Math.abs(y2) < 1e-15 ? 0 : y2;
  };

  /** G: the game as the sound sees it, shared with the engine. */
  function Band(rate, G) {
    var self = this, STEP = 48000 / rate, listing = null;
    this.barrier = null; this.barrierAge = 0; this.lite = 0; this.bend = 1; this.hero = 0;          // hero: bars left at full size after a hit
    this.stolen = 0; this.played = 0; this.skipped = 0;

    // --- layers ---
    var layer = this.layer = {};
    ALL_LAYERS.forEach(function (name) {
      var s = SENDS[name];
      layer[name] = { name: name, cur: 0, now: 0, stage: 0, mute: false, used: false, l: null, r: null, pump: s[0], rev: s[1], dly: s[2], cho: s[3] };
    });
    layer.wide.cur = layer.wide.now = 1;

    // --- voices. A fixed set of records, used again and again ---
    var CAP = 52, voices = [];
    for (var vi = 0; vi < 72; vi++) voices.push({ on: false, l: null, r: null, len: 0, pos: 0, step: 1, wait: 0, gl: 0, gr: 0, hold: 0, env: 1, rel: 0, slide: 1, slideLeft: 0, layer: null, prio: 0, dying: false });

    /**
     * Play a prepared sample. at: samples from the start of this block. hold: seconds until it is let go, 0 for never.
     * from: start this many times higher or lower and slide to pitch in 35 ms.
     */
    function note(name, at, level, pan, L, prio, hold, release, pitch, from) {
      if (listing) { listing[name] = true; return; }
      var e = bank.data(name), v = null, i, count = 0, worst = null, low = 1e9, x, score;
      if (!e) { self.skipped++; return; } // not ready yet: leave the note out
      for (i = 0; i < voices.length; i++) {
        x = voices[i];
        if (!x.on) { if (!v) v = x; continue; }
        if (x.dying) continue;
        count++; score = x.prio * 10 + x.gl + x.gr + (x.hold > 0 ? 2 : 0) + x.env;
        if (score < low) { low = score; worst = x; }
      }
      if (count >= (self.lite ? 14 : CAP) && worst) { if (worst.prio > prio) { self.stolen++; return; } worst.dying = true; worst.hold = 0; worst.rel = Math.exp(-1 / (0.006 * rate)); self.stolen++; }
      if (!v) return;
      self.played++;
      v.on = true; v.dying = false; v.l = e.chans[0]; v.r = e.chans[1] || null; v.len = v.l.length - 1; v.pos = 0; v.step = e.step * STEP * (pitch || 1); v.wait = Math.max(0, Math.round(at));
      if (pan) { x = (clamp(pan, -1, 1) + 1) * Math.PI / 4; v.gl = level * Math.cos(x); v.gr = level * Math.sin(x); } else { v.gl = v.gr = level; }
      v.hold = hold ? Math.round(hold * rate) : 1e12; v.env = 1; v.rel = release ? Math.exp(-1 / (release * rate)) : 1; v.layer = L; v.prio = prio;
      v.slideLeft = from && from !== 1 ? Math.round(0.035 * rate) : 0; v.slide = v.slideLeft ? Math.pow(1 / from, 1 / v.slideLeft) : 1; if (v.slideLeft) v.step *= from;
    }
    function drum(name, at, level, L, pitch, pan, prio) { note(name, at, level, pan || 0, L, prio === undefined ? 1 : prio, 0, 0, pitch || 1, 1); }

    function sing(v, n) { // add one voice to its layer
      var L = v.layer, i = v.wait, l, r, d, e, gl = v.gl, gr = v.gr, pos = v.pos, len = v.len, env = v.env, hold = v.hold, rel = v.rel, step, a, f, x, y, stop;
      if (i >= n) { v.wait -= n; return; }
      v.wait = 0;
      if (!L.used) { L.used = true; if (!L.l) { L.l = new Float32Array(BLOCK); L.r = new Float32Array(BLOCK); } else { L.l.fill(0); L.r.fill(0); } }
      l = L.l; r = L.r; d = v.l; e = v.r || d; step = v.step * self.bend;
      if (step === 1 && !v.slideLeft && pos === (pos | 0)) { // most notes: no resampling needed
        stop = Math.min(n, i + Math.min(hold, len - pos)); hold -= stop - i;
        for (; i < stop; i++, pos++) { l[i] += d[pos] * gl; r[i] += e[pos] * gr; }
        if (hold <= 0) { gl *= env; gr *= env; for (; i < n && pos < len; i++, pos++) { gl *= rel; gr *= rel; env *= rel; l[i] += d[pos] * gl; r[i] += e[pos] * gr; } }
      } else {
        for (; i < n && pos < len; i++) {
          a = pos | 0; f = pos - a; x = d[a] + (d[a + 1] - d[a]) * f; y = e === d ? x : e[a] + (e[a + 1] - e[a]) * f;
          if (--hold <= 0) env *= rel;
          l[i] += x * gl * env; r[i] += y * gr * env; pos += step;
          if (v.slideLeft > 0) { v.slideLeft--; v.step *= v.slide; step = v.step * self.bend; }
        }
      }
      v.pos = pos; v.env = env; v.hold = hold;
      if (pos >= len || env < 0.001) v.on = false; // finished, or too quiet to hear
    }

    // --- sequencer ---
    var T = this.transport = { on: true, step: 0, abs: 0, wait: 0.05 * rate, bpm: BPM_MIN, stage: 0, want: 0, intro: 0, variation: 0, section: 'hook', turn: 0 };
    var plan = STAGES[0], lastLead = 0, crashNext = false, energy = 0;
    var RING = 32, ringTime = new Float64Array(RING), ringDur = new Float64Array(RING), ringStep = new Int32Array(RING), ringHead = 0;
    this.clearBeats = function (after) { for (var i = 0; i < RING; i++) if (ringTime[i] >= after) ringTime[i] = -1; };
    this.clearBeats(-1);

    /** Start again on a downbeat, wait seconds after the next block begins. */
    this.restart = function (wait, stage, intro) {
      T.on = true; T.step = 0; T.abs = 0; T.wait = Math.max(0, wait * rate); T.intro = intro || 0; T.bpm = bpmFor(G.p);
      setStage(stage); T.want = stage; lastLead = 0;
    };
    /** Silence every note and forget the echoes. The engine fades what is already on its way out. */
    this.clear = function () {
      for (var i = 0; i < voices.length; i++) voices[i].on = false;
      echoL.fill(0); echoR.fill(0); chorus.fill(0); pump = pumpTo = 1; kicks.length = 0;
    };
    this.crash = function () { crashNext = true; };
    function setStage(n) {
      T.stage = n; T.step = 0; T.variation = 0; T.turn = 0; plan = STAGES[n];
      for (var i = 0; i < LAYERS.length; i++) if (LEVELS[LAYERS[i]][n] > 0) layer[LAYERS[i]].stage = n;
    }
    function variationFor(v) { return v < LIGHT_KMH ? 0 : Math.floor(Math.log(v / LIGHT_KMH) / Math.LN2 + 1e-9); }
    function applyVariation(n) {
      T.variation = n; T.step = 0; T.turn = 0;
      var base = STAGES[7], over = VARIATIONS[n % VARIATIONS.length], key; plan = {};
      for (key in base) plan[key] = base[key];
      for (key in over) plan[key] = over[key];
    }
    /** Layers that are fading out keep playing the pattern of the stage they came from. */
    function planOf(name) { var s = layer[name].stage; return s === T.stage ? plan : STAGES[s]; }
    function live(name) { return layer[name].cur > 0.012 || (LEVELS[name][T.stage] > 0 && !self.barrier); }
    function hits(grid, s) { var c = grid.charAt(s); return c === 'X' ? 1 : c === 'x' ? 0.75 : c === 's' ? 0.4 : 0; }
    function percWeight(z) { return Math.max(0, Math.cos(clamp(z, -1, 1) * Math.PI / 2)); }

    function barLine(at) {
      if (T.intro > 0) {
        if (T.step < T.intro * 16) return;
        T.intro = 0; T.step = 0; self.onDrop(at); // two bars after the light barrier, everything lands
        return;
      }
      if (T.want !== T.stage) setStage(T.want);
      if (T.step % 16 === 0 && self.hero > 0) self.hero--;
      if (T.stage === 7) { var n = Math.max(0, variationFor(G.v)); if (n !== T.variation) { applyVariation(n); if (G.accel > 0.3) crashNext = true; } }
      if (T.step % (plan.hold * 128) === 0) {
        if (T.step > 0) T.turn++;
        var list = T.stage === 1 && energy < 0.5 ? SECTIONS.walk : plan.hold > 1 ? SECTIONS.slow : SECTIONS.run;
        T.section = T.stage === 0 ? 'hook' : list[T.turn % list.length];
        if (T.section === 'rest' && G.accel > 0.6) T.section = 'hook'; // no resting while the button is down
      }
      if (T.stage > 0 && T.stage < 5 && T.step % 16 === 0) { var under = G.star > 0.2; if (under && T.section !== 'star') { T.section = 'star'; T.step = 0; } else if (!under && T.section === 'star') { T.section = 'hook'; T.step = 0; } }
    }
    this.onDrop = function () {};

    function playStep(at, d) {
      var s = T.step % 16, bar = Math.floor(T.step / 16), ci, name, i, n, w, st = T.stage, tune, chords;
      if (T.intro > 0) { playIntro(at, d, s, bar); return; }
      var doom = T.section === 'star'; tune = doom ? DOOM : T.section === 'bridge' ? BRIDGE : plan.hook; chords = doom ? DOOM_CHORDS : T.section === 'bridge' ? CLIMB_CHORDS : plan.chords;
      ci = Math.floor(bar / plan.hold) % 8; name = chords[ci];
      var chord = CHORDS[name], held = plan.hold * 16, inChord = T.step % held, chordDur = held * d, midDur = held * midStep(st);
      var sr = rate, ts = at + (s % 2 ? d * plan.swing * sr : 0), lastBar = bar % 4 === 3, build = plan.build ? clamp((G.p - 133.6) / 16.4, 0, 1) : 0;
      function later(steps) { return ts + steps * d * sr; }

      if (crashNext && s === 0) { crashNext = false; drum('crash', at, 0.4, layer.snare, 1, 0, 1.5); }

      // Drums
      if (live('kick')) {
        var kp = planOf('kick'); w = hits(kp.kick, s);
        if (w) { drum(kp.kit || 'kickSoft', ts, w, layer.kick, 1, 0, 1.8); if (!listing) kicks.push(ts, 1 - 0.55 * w * Math.min(1, layer.kick.cur * 1.2), Math.min(0.1, d * 0.9)); }
      }
      if (live('snare')) {
        var sp = planOf('snare'); w = hits(sp.snare, s);
        if (w && !(sp.fill && lastBar && s >= 12)) drum(sp.snap || 'clap', ts, w, layer.snare, 1, 0, 1.7);
        if (sp.fill && lastBar && s >= 10 && st !== 0) drum('tom', at, 0.6 + 0.05 * (s - 10), layer.snare, 1.5 - (s - 10) * 0.12, 0.6 - (s - 10) * 0.24, 1.6);
        if (plan.build && G.accel > 0.3 && build > 0.45 && (build > 0.75 || s % 2 === 0)) drum('snareBig', at, 0.14 + 0.4 * (build - 0.45), layer.snare, 1 + build * 0.35, 0, 1.2);
      }

      // Percussion at one, two and four times the tempo. Weight moves to the faster ones as speed climbs, and back as it falls.
      if (live('perc')) {
        var x = clamp(G.p / P_LIGHT, 0, 1) * 2, w1 = percWeight(x - 0.15), w2 = percWeight((x - 1) / 1.1), w4 = percWeight((x - 2) / 1.25);
        if (s % 4 === 0 && w1 > 0.03) drum(s % 8 === 4 ? 'rim' : 'shaker', ts, 0.6 * w1, layer.perc, 1, s % 8 ? 0.35 : -0.35, 0.6);
        if (s % 4 === 2 && w2 > 0.03) drum(x > 0.45 ? 'hatOpen' : 'shaker', ts, 0.5 * w2, layer.perc, 1, 0.2, 0.7);
        if (s % 4 === 0 && w2 > 0.03) drum('hat', ts, 0.35 * w2, layer.perc, 1, 0.2, 0.6);
        if (w4 > 0.03) drum(s % 2 ? 'shaker' : 'hat', ts, (s % 4 === 0 ? 0.42 : s % 2 ? 0.3 : 0.36) * w4, layer.perc, 1.12, s % 2 ? -0.4 : 0.4, 0.5);
      }
      accelerating(at, d);

      // Big drums, strings and low brass. Near a barrier the drums double and double again, and the strings climb with them.
      var near = G.build || 0, big = self.hero > 0;
      if (live('taiko') || listing) {
        if (near > 0.12) { var every = near < 0.4 ? 8 : near < 0.66 ? 4 : near < 0.86 ? 2 : 1; if (s % every === 0) drum('taiko', at, 0.5 + 0.5 * near, layer.taiko, (s % 8 ? 1.25 : 1) + 0.25 * near, s % 4 ? 0.3 : -0.15, 1.75); }
        else { w = hits(doom ? DOOM_DRUM : TAIKO[st] || '', s); if (big && !w && s % 2 === 0) w = 0.45; if (w) drum('taiko', ts, w * (big ? 1.15 : 0.85), layer.taiko, s % 8 === 0 ? 1 : s % 4 ? 1.42 : 1.18, s % 8 === 0 ? 0 : s % 4 ? 0.35 : -0.35, 1.75); if (lastBar && s >= 12 && st > 1) drum('taiko', at, 0.45 + 0.13 * (s - 12), layer.taiko, 1.5 - 0.1 * (s - 12), 0, 1.6); }
      }
      if (live('str') || listing) {
        if (near > 0.12 || listing) { n = 57 + Math.round(12 * near); if (s % 2 === 0) for (i = 0; i < 2; i++) note('spic:' + ladder([9, 0, 2, 4, 7], 57 + 12 * i, Math.floor(near * 9)), at, 0.7 + 0.4 * near, i ? 0.4 : -0.4, layer.str, 1.55, d * 1.6, 0.05); if (listing && T.step === 0) for (i = 0; i < 10; i++) { note('spic:' + ladder([9, 0, 2, 4, 7], 57, i), 0, 1, 0, layer.str, 1); note('spic:' + ladder([9, 0, 2, 4, 7], 69, i), 0, 1, 0, layer.str, 1); } }
        if (near <= 0.12) {
          if (big ? true : s % 2 === 0) note('spic:' + ladder(chord.tones, 57, [0, 2, 1, 3, 2, 4, 1, 3][(big ? s : s / 2) % 8]), ts, s % 4 === 0 ? 0.8 : 0.55, s % 4 < 2 ? -0.45 : 0.45, layer.str, 1.1, d * 1.5, 0.05);
          if (inChord === 0 && st > 2) note('trem:' + ladder(chord.tones, 81, 0) + ':' + roomy(midDur * 0.95), at, big ? 0.75 : 0.5, 0.25, layer.str, 1.35, chordDur * 0.95, 0.16);
        }
      }
      if ((live('low') && near <= 0.12) || listing) {
        if (inChord === 0 || (s === 6 && inChord < 16) || (big && s === 12)) { note('brass:' + (chord.root + 12) + ':1.4:900', ts, s ? 0.75 : 1, 0, layer.low, 1.62, d * (s ? 3.4 : 5), 0.09); if (big || listing) note('brass:' + (chord.root + 19) + ':1.4:900', ts, 0.6, 0, layer.low, 1.3, d * (s ? 3.4 : 5), 0.09); }
      }

      // Bass
      if (live('bass')) {
        var bp = planOf('bass'), bs = layer.bass.stage, pat = BASS[bp.bass], cut = Math.round(bp.cut * (1 + 0.43 * MID[bs] / P_LIGHT) / 10) * 10;
        for (i = 0; i < pat.length; i++) if (pat[i][0] === s) {
          note('bass:' + (chord.root + pat[i][2]) + ':' + roomy(pat[i][1] * midStep(bs) * 1.2 + 0.25) + ':' + (pat[i][3] < 0.8 ? 0.7 : 1) + ':' + cut + ':' + bp.drive,
            ts, pat[i][3], 0, layer.bass, 1.65, pat[i][1] * d * 0.9, 0.035);
        }
      }

      // The tune, on whichever instrument owns it in this stage
      var phrase = tune[ci], silent = (plan.rest && ci >= 4) || T.section === 'rest' || doom || !live(plan.on);
      if (doom) for (i = 0; i < phrase.length; i++) if (phrase[i][0] * plan.hold === inChord) { n = phrase[i][2]; w = phrase[i][1] * plan.hold * d; note('brass:' + n + ':2.2:1500', ts, 0.95, -0.15, layer.low, 1.7, w * 0.95, 0.12); note('brass:' + (n - 12) + ':2.2:900', ts, 0.9, 0.15, layer.low, 1.65, w * 0.95, 0.12); }
      for (i = 0; i < phrase.length; i++) {
        if (phrase[i][0] * plan.hold !== inChord || silent) continue;
        n = phrase[i][2] + plan.oct; var len = phrase[i][1] * plan.hold * d, bright;
        if (plan.on === 'pluck') note('pluck:' + n, ts, 0.95, 0, layer.pluck, 1.5, Math.min(len, 0.5), 0.12);
        else if (plan.on === 'glass') glass(n, ts, 0.62, 0.1, len);
        else if (plan.on === 'brass') note('brass:' + n + ':' + short(Math.min(3, phrase[i][1] * plan.hold * midStep(st) * 1.25 + 0.5)) + ':1500', ts, 0.9, 0, layer.brass, 1.6, len * 0.93, 0.1);
        else {
          bright = plan.build ? build < 0.5 ? 0.5 : 0.85 : plan.bright;
          sung(n, ts, plan.build ? 0.7 + 0.3 * build : 0.9, bright, len, true);
          if (plan.harmony && !self.lite) { var h = n - 3; while (chord.tones.indexOf(h % 12) < 0) h--; sung(h, ts, 0.42, 0.5, len, false); } // next chord tone below
          if (plan.echo && phrase[i][1] >= 6) glass(n + 12, later(3), 0.5, i % 2 ? 0.5 : -0.5, 0.45);
        }
      }
      // Stage 2 keeps the plucks as an answer to the tune, stage 6 as a sparkle on top
      if (live('pluck') && plan.on !== 'pluck' && (s === 4 || s === 7 || s === 10 || s === 15)) note('pluck:' + ladder(chord.tones, 72, (s * 5 + bar) % 4), ts, 0.5, s % 2 ? 0.45 : -0.45, layer.pluck, 1, d * 1.5, 0.12);
      // In the meadow, plucked chord tones fill the gaps between phrases. When the tune rests they wander a little further
      if (plan.on === 'pluck') {
        if (T.section === 'rest') { if (s % 4 === 0 || s === 6 || s === 14) note('pluck:' + ladder(chord.tones, 57, [0, 2, 1, 3, 2, 4, 3, 1][(s / 2 + bar * 3) % 8]), ts, s ? 0.42 : 0.55, s % 8 ? 0.35 : -0.35, layer.pluck, 1, d * 3, 0.12); }
        else if (s === 8 || s === 10 || s === 15) note('pluck:' + ladder(chord.tones, 57, s === 8 ? 0 : s === 10 ? 1 : 2), ts, 0.45, s === 10 ? 0.4 : -0.4, layer.pluck, 1, d * 2, 0.12);
      }
      if (st === 1 && T.section !== 'hook' && s === 0 && bar % 2 === 0) glass(ladder(chord.tones, 76, 0), ts, 0.4, 0.3, 0.65);

      // Chord stabs off the beat
      if (plan.stab && live('stab') && (s === 3 || s === 6 || s === 11 || (s === 14 && bar % 2))) note('chord:' + chord.pad.join() + ':0.5:0.004:3800:1200:0.08', ts, 0.75, 0, layer.stab, 1, d * 0.8, 0.05);

      // Long chords
      if (inChord === 0) {
        var sec = short(midDur * 1.3 + 0.7), ramp = short(midDur * 0.68), b = plan.bright;
        if (live('pad')) note('chord:' + (st === 0 || st === 1 || st === 4 ? chord.pad.concat(chord.color) : chord.pad).join() + ':' + sec + ':' + short(Math.min(0.5, midDur * 0.15)) + ':' + Math.round(350 + 700 * b) + ':' + Math.round(700 + 2600 * b) + ':' + ramp,
          at, 1, 0, layer.pad, 1.7, chordDur * 0.97, 0.13);
        if (live('choir')) note('choir:' + [chord.pad[0] + 12, chord.pad[1] + 12, chord.pad[2] + 12].join() + ':' + sec + ':' + short(Math.min(0.4, midDur * 0.2)) + ':' + ramp, at, 1, 0, layer.choir, 1.5, chordDur * 0.97, 0.13);
        if (live('brass')) note('swell:' + [chord.root + 12, chord.root + 19, chord.root + 24].join() + ':' + sec + ':' + short(Math.min(0.7, midDur * 0.33)) + ':' + (st === 7 ? 2600 : 1500) + ':' + ramp, at, 0.9, 0, layer.brass, 1.5, chordDur * 0.87, 0.13);
      }

      // Arpeggios
      if (plan.arpGlass && s % 2 === 0) glass(ladder(chord.tones, 69, ARPS.glass[(T.step / 2) % 8]), ts, 0.26 + 0.08 * (s % 4 === 0), s % 4 ? 0.55 : -0.55, 0.22);
      if (plan.arp && live('arp')) note('arp:' + (ladder(chord.tones, 57, ARPS[plan.arp][s]) + 12), ts, s % 4 === 0 ? 0.8 : 0.6, s % 2 ? 0.5 : -0.5, layer.arp, 0.9, d * 0.6, 0.03);

      // While the button is down: a hard sixteenth line with its own drums
      if (layer.od.cur > 0.02 || listing) {
        note('drive:' + (chord.root + 24 + [0, 0, 12, 0, 7, 0, 12, 0][s % 8]), at, s % 4 === 0 ? 1 : 0.75, 0, layer.od, 1, d * 0.7, 0.03);
        if (s % 4 === 2) drum('hatOpen', at, 0.4, layer.od, 1.1, 0, 0.8);
        if (s % 8 === 4) drum('snareBig', at, 0.35, layer.od, 1.25, 0, 0.9);
      }
    }
    function sung(n, at, level, bright, len, slides) {
      var f = mtof(n);
      note('lead:' + n + ':' + bright + ':' + (T.stage > 5 ? 1.4 : 1.9), at, level, 0, layer.lead, slides ? 1.6 : 1.2, len * 0.94, 0.09, 1, slides && lastLead && !listing ? lastLead / f : 1);
      if (slides) lastLead = f;
    }
    var RINGS = [0.22, 0.3, 0.45, 0.65, 0.9];
    function glass(n, at, level, pan, len) {
      var best = RINGS[0], i; for (i = 1; i < RINGS.length; i++) if (Math.abs(RINGS[i] - len) < Math.abs(best - len)) best = RINGS[i];
      note('bell:' + n + ':' + best, at, level, pan, layer.glass, 1.1, 0, 0);
    }
    function playIntro(at, d, s, bar) { // two bars between the light barrier and the drop: IV, V, and then home
      if (s === 0 && bar < 2) note(WIDE[bar], at, 3.6 * (bar ? 1 : 0.85), 0, layer.wide, 3, 16 * d * 0.98, 0.12);
      if (bar === 1) {
        if (s >= 8 || s % 2 === 0) drum('snareBig', at, 0.25 + 0.045 * s, layer.snare, 1 + s * 0.02, 0, 1.7);
        if (s % 4 === 0) drum('kickBig', at, 0.8, layer.kick, 1, 0, 1.8);
      }
    }
    var WIDE = [['F', 300, 2600], ['G', 900, 9000]].map(function (w) {
      var c = CHORDS[w[0]], p = c.pad; return 'wide:' + [c.root + 12, c.root + 24, p[0], p[1], p[2], p[3], p[1] + 12, p[2] + 12].join() + ':1.34:' + w[1] + ':' + w[2];
    });

    /**
     * The endlessly accelerating rhythm, heard while the player accelerates. Four layers of ticks, each twice as fast as the
     * one below, all speed up by exactly double over four bars. Slow layers fade in as fast ones fade out, and each ends exactly
     * where the next began. There are a whole number of ticks per cycle, so it lands on the downbeat every four bars.
     */
    var CYCLE = 64, TICKS = 24;
    function accelerating(at, d) {
      if (listing) { listing.tick = true; return; }
      if (layer.riss.cur < 0.015) return;
      var a = (T.abs % CYCLE) / CYCLE, b = a + 1 / CYCLE;
      for (var j = -1; j < 3; j++) {
        var per = TICKS * Math.pow(2, j), first = Math.ceil(per * (Math.pow(2, a) - 1) - 1e-6), last = per * (Math.pow(2, b) - 1) - 1e-6;
        for (var n = first; n < last; n++) {
          var tau = Math.log(1 + n / per) / Math.LN2, pos = (j + 1 + tau) / 4, w = Math.sin(Math.PI * pos); w *= w;
          if (w > 0.03) drum('tick', at + (tau - a) * CYCLE * d * rate, 1.5 * w, layer.riss, 0.55 + 1.35 * pos, (n % 2 ? 1 : -1) * (0.25 + 0.5 * pos), 0.2);
        }
      }
    }

    /** Names of every sample a stage can ask for, in the order they are first needed. */
    this.repertoire = function (stage) {
      var names = listing = {}, keep = [G.p, G.k, G.v, G.accel], sections = stage > 0 && stage < 5 ? ['hook', 'rest', 'bridge', 'star'] : stage ? ['hook', 'rest', 'bridge'] : ['hook'], versions = stage === 7 ? VARIATIONS.length : 1, points = stage === 6 ? [135, 150] : [MID[stage]], v, i;
      ALL_LAYERS.forEach(function (l) { layer[l].cur = LEVELS[l] ? LEVELS[l][stage] : 1; });
      for (v = 0; v < versions; v++) {
        setStage(stage); if (v) applyVariation(v);
        points.forEach(function (p) { sections.forEach(function (section) { G.p = p; G.accel = 1; T.section = section; for (i = 0; i < 128 * plan.hold; i++) { T.step = i; playStep(0, midStep(stage)); } }); });
      }
      if (stage === 7) { names[WIDE[0]] = names[WIDE[1]] = true; }
      listing = null; G.p = keep[0]; G.k = keep[1]; G.v = keep[2]; G.accel = keep[3];
      return Object.keys(names);
    };

    // --- levels, about forty times a second ---
    this.levels = function (stage) { for (var i = 0; i < LAYERS.length; i++) layer[LAYERS[i]].cur = layer[LAYERS[i]].now = target(LAYERS[i], stage); };
    function target(name, st) {
      var x = LEVELS[name][st];
      if (st === 1) { // a stroll is mostly plucks and air. The rest arrives with the first burst of speed
        if (name === 'kick') x *= energy; else if (name === 'perc') x *= 0.15 + 0.85 * energy; else if (name === 'bass') x *= 0.55 + 0.45 * energy;
        else if (name === 'pluck') x *= 0.72 + 0.28 * energy; else if (name === 'pad') x *= 1.5 - 0.5 * energy;
      } else if (name === 'perc') x *= 0.82 + 0.18 * G.accel;
      return x;
    }
    this.control = function (dt) {
      var i, name, L, x, run = G.mode === 'run', drain = self.barrier === 'drain' ? self.barrierAge : -1;
      energy += (smooth(G.p / 14) - energy) * (1 - Math.exp(-dt / 0.8));
      for (i = 0; i < LAYERS.length; i++) {
        name = LAYERS[i]; L = layer[name]; x = target(name, T.stage);
        if (T.intro && name !== 'kick' && name !== 'snare') x = 0;
        if (self.hero > 0 && T.stage > 1) { if (name === 'taiko' || name === 'low' || name === 'str' || name === 'choir') x = Math.max(x, 0.55) * 1.35; else if (name === 'brass') x = Math.max(x, 0.5); }
        if (G.star > 0.05 && T.stage && T.stage < 5) { if (name === 'low' || name === 'taiko' || name === 'str' || name === 'choir') x = Math.max(x, (name === 'low' ? 1.25 : 0.95) * smooth(G.star / 0.8)); else if (name === 'lead' || name === 'pluck' || name === 'stab' || name === 'glass' || name === 'arp') x *= 1 - 0.95 * smooth(G.star / 0.35); }
        if (G.dark > 0.01) x *= Math.pow(1 - G.dark, name === 'pad' || name === 'choir' || name === 'glass' ? 0.6 : 2.2);          // the last stars go out, and so does the band
        if (G.build > 0.02 && G.dark < 0.9) { var cut_ = BUILD[name]; if (cut_ < 0) x = Math.max(x, 0.5) * (1 - cut_ * G.build); else x *= 1 - cut_ * smooth((G.build - 0.08) / 0.5); }
        if (drain > STRIP.indexOf(name) * 0.13) L.cur += (0 - L.cur) * (1 - Math.exp(-dt / 0.06)); else L.cur += (x - L.cur) * (1 - Math.exp(-dt / 0.55));
      }
      L = layer.od; L.cur += ((run && !self.barrier && !T.intro ? (1 - G.dark) * (1 - smooth(G.build / 0.4)) * 0.36 * G.accel * smooth((G.p - 12) / 25) : 0) - L.cur) * (1 - Math.exp(-dt / 0.15));
      L = layer.riss; L.cur += ((run && !self.barrier && !T.intro ? (1 - G.dark) * (0.4 + 0.8 * G.k) * G.accel : 0) - L.cur) * (1 - Math.exp(-dt / 0.3));
    };

    // --- mixing ---
    var pump = 1, pumpTo = 1, pumpK = 0, kicks = [], recoverAt = 1e12, recoverK = 0, P = new Float32Array(BLOCK), C = new Float32Array(BLOCK), D = new Float32Array(BLOCK);
    var ECHO = 32768, echoL = new Float32Array(ECHO), echoR = new Float32Array(ECHO), echoAt = 0, echoLp = 0, echoLen = 45 / BPM_MIN * rate;
    var CH = 4096, chorus = new Float32Array(CH), chorusAt = 0, lfoA = 0, lfoB = 0;
    var arpL = new Tone(rate), arpR = new Tone(rate), arpCut = 4200, shelfL = new Tone(rate), shelfR = new Tone(rate); shelfL.set('shelf', 5200, 1, 5); shelfR.set('shelf', 5200, 1, 5);

    function breathe(n) { // the dip after each kick
      var i, q, down = 1 - Math.exp(-1 / (0.005 * rate));
      for (i = 0; i < n; i++) {
        for (q = 0; q < kicks.length; q += 3) if ((kicks[q] | 0) === i) { pumpTo = kicks[q + 1]; pumpK = down; recoverAt = i + 0.045 * rate; recoverK = 1 - Math.exp(-1 / (kicks[q + 2] * rate)); }
        if (i >= recoverAt) { pumpTo = 1; pumpK = recoverK; recoverAt = 1e12; }
        pump += (pumpTo - pump) * pumpK; P[i] = pump;
      }
      recoverAt -= n;
      for (q = kicks.length - 3; q >= 0; q -= 3) { kicks[q] -= n; if (kicks[q] < 0) kicks.splice(q, 3); }
    }

    /** Fill L, R and S (what goes to the reverb) with n samples that will be heard at time. */
    this.render = function (L, R, S, n, time) {
      var i, k, v, d, busy = false, lay, l, r, g, dg, a, b, m, rev, dly, cho;
      L.fill(0); R.fill(0); S.fill(0); C.fill(0); D.fill(0);
      while (T.on && T.wait < n) {
        if (T.step % 16 === 0 || (Math.abs(T.want - T.stage) > 1 && T.step % 4 === 0 && !T.intro)) barLine(T.wait / rate);
        T.bpm += (bpmFor(G.p) - T.bpm) * (1 - Math.exp(-15 / T.bpm / 0.9)); // winds up and down like something with weight
        d = 15 / T.bpm;
        ringHead = (ringHead + 1) % RING; ringTime[ringHead] = time + T.wait / rate; ringDur[ringHead] = d; ringStep[ringHead] = T.step % 16;
        playStep(T.wait, d);
        T.wait += d * rate; T.step++; T.abs++;
      }
      if (T.on) T.wait -= n;
      breathe(n);
      for (k = 0; k < voices.length; k++) if (voices[k].on) sing(voices[k], n);
      if (layer.arp.used) { a = T.stage === 6 ? 500 * Math.pow(18, clamp((G.p - 133.6) / 16.4, 0, 1)) : 4200; arpCut += (a - arpCut) * 0.3; arpL.set('lp', arpCut, 2.5); arpR.set('lp', arpCut, 2.5); arpL.run(layer.arp.l, n); arpR.run(layer.arp.r, n); }
      for (k = 0; k < ALL_LAYERS.length; k++) {
        lay = layer[ALL_LAYERS[k]]; g = lay.now; dg = (lay.cur - g) / n; lay.now = lay.cur;
        if (!lay.used) continue;
        lay.used = false; if (lay.mute || (g < 1e-4 && dg <= 0)) continue;
        busy = true; l = lay.l; r = lay.r; rev = lay.rev / 2; dly = lay.dly / 2; cho = lay.cho / 2;
        for (i = 0; i < n; i++) {
          a = l[i] * g; b = r[i] * g; g += dg; m = a + b; S[i] += m * rev; D[i] += m * dly; C[i] += m * cho;
          if (lay.pump) { a *= P[i]; b *= P[i]; }
          L[i] += a; R[i] += b;
        }
      }
      if (!self.lite) { widen(L, R, n); echoes(L, R, n); }
      shelfL.run(L, n); shelfR.run(R, n);
      for (i = 0; i < n; i++) { L[i] *= MUSIC; R[i] *= MUSIC; S[i] *= MUSIC; }
      return busy;
    };
    function widen(L, R, n) { // chorus: two slowly wandering short delays, one to each side
      var i, da, db, pa, pb, a, b, ia = 2 * Math.PI * 0.31 / rate, ib = 2 * Math.PI * 0.23 / rate;
      for (i = 0; i < n; i++) {
        chorus[chorusAt] = C[i];
        lfoA += ia; lfoB += ib;
        if ((i & 15) === 0) { da = (0.017 + 0.0028 * Math.sin(lfoA)) * rate; db = (0.023 + 0.0028 * Math.sin(lfoB)) * rate; }
        pa = chorusAt - da + CH; pb = chorusAt - db + CH;
        a = pa | 0; b = pb | 0; pa -= a; pb -= b;
        a = chorus[a & (CH - 1)] * (1 - pa) + chorus[(a + 1) & (CH - 1)] * pa; b = chorus[b & (CH - 1)] * (1 - pb) + chorus[(b + 1) & (CH - 1)] * pb;
        L[i] += (a * 0.988 + b * 0.156) * 0.6 * P[i]; R[i] += (b * 0.988 + a * 0.156) * 0.6 * P[i];
        chorusAt = (chorusAt + 1) & (CH - 1);
      }
    }
    function echoes(L, R, n) { // dotted eighths, left then right
      var i, x, a, b, want = 45 / T.bpm * rate, k = 1 - Math.exp(-2 * Math.PI * 3200 / rate), from, f, slow = 1 / (0.5 * rate);
      for (i = 0; i < n; i++) {
        echoLen += (want - echoLen) * slow; from = echoAt - echoLen + ECHO; f = from | 0; from -= f;
        a = echoL[f & (ECHO - 1)] * (1 - from) + echoL[(f + 1) & (ECHO - 1)] * from; b = echoR[f & (ECHO - 1)] * (1 - from) + echoR[(f + 1) & (ECHO - 1)] * from;
        x = D[i] * 1.9 + b * 0.42; echoLp += (x - echoLp) * k; if (echoLp < 1e-15 && echoLp > -1e-15) echoLp = 0;
        echoL[echoAt] = echoLp; echoR[echoAt] = a; echoAt = (echoAt + 1) & (ECHO - 1);
        L[i] += (a * 0.951 + b * 0.309) * 0.55; R[i] += (b * 0.951 + a * 0.309) * 0.55;
      }
    }

    var beatOut = { phase: 0, bar: 0, bpm: BPM_MIN };
    /** Position in the beat and bar at a time on the audio clock. The returned object is reused. */
    this.beat = function (now) {
      var best = -1, i;
      for (i = 0; i < RING; i++) if (ringTime[i] >= 0 && ringTime[i] <= now && (best < 0 || ringTime[i] > ringTime[best])) best = i;
      beatOut.bpm = T.bpm;
      if (best < 0) { beatOut.phase = 0; beatOut.bar = 0; return beatOut; }
      var f = ringStep[best] + clamp((now - ringTime[best]) / ringDur[best], 0, 0.9999);
      beatOut.phase = f % 4 / 4; beatOut.bar = f / 16;
      return beatOut;
    };
    this.voices = function () { var c = 0; for (var i = 0; i < voices.length; i++) if (voices[i].on) c++; return c; };
  }

  /**
   * The bed under fast running, also mixed in plain JavaScript: the endless riser, the hum of space, and the leg wheel.
   *
   * The riser is a Shepard-Risset glissando: nine partials an octave apart slide together under a bell-shaped loudness curve. When
   * one reaches the end it is silent, and that is when it goes back to the start, so nothing is ever heard to restart. It climbs
   * while the player accelerates, falls while they slow down, and fades away at a steady speed.
   */
  function Bed(rate) {
    var PARTIALS = 9, i, pos = 0, phases = new Float64Array(PARTIALS), levels = new Float64Array(PARTIALS), wave = new Float32Array(2049);
    for (i = 0; i <= 2048; i++) { var x = 2 * Math.PI * i / 2048; wave[i] = (Math.sin(x) + 0.32 * Math.sin(2 * x) + 0.12 * Math.sin(3 * x) + 0.08 * Math.sin(4 * x)) / 1.2; }
    var A = new Float32Array(BLOCK), B = new Float32Array(BLOCK), toneA = new Tone(rate), toneB = new Tone(rate), humTone = new Tone(rate), wheelTone = new Tone(rate), thumpTone = new Tone(rate);
    var h1 = 0, h2 = 0, h3 = 0, lfo = 0, turn = 0, gate = 0, seed = 1;
    // What the engine wants (to) and where each value is now. All of them glide.
    this.to = { riser: 0, climb: 0, tone: 900, hum: 0, humTone: 170, wheel: 0, spin: 9, wheelTone: 520 };
    var at = { riser: 0, climb: 0, tone: 900, hum: 0, humTone: 170, wheel: 0, spin: 9, wheelTone: 520 };
    var speed = { riser: 0.12, climb: 0.12, tone: 0.15, hum: 0.5, humTone: 0.3, wheel: 0.06, spin: 0.12, wheelTone: 0.12 };
    this.position = function () { return pos; };

    function bell(x) { var edge = Math.sin(Math.PI * x); return x < 0.004 || x > 0.996 ? 0 : Math.exp(-0.5 * Math.pow((x - 0.43) / 0.165, 2)) * Math.min(1, edge * edge * 6); }

    this.active = function () { return this.to.riser + this.to.hum + this.to.wheel > 0 || at.riser + at.hum + at.wheel > 2e-4; };
    this.render = function (L, R, n) {
      var key, k = n / rate, g0 = at.riser, h0 = at.hum, w0 = at.wheel, p, x, f, inc0, inc1, g, dg, ph, out, a, i;
      for (key in at) at[key] += (this.to[key] - at[key]) * (1 - Math.exp(-k / speed[key]));
      L.fill(0); R.fill(0);
      var from = pos; pos += at.climb * k;
      if (g0 > 1e-5 || at.riser > 1e-5) {
        A.fill(0); B.fill(0);
        for (p = 0; p < PARTIALS; p++) {
          x = (((p + from) % PARTIALS) + PARTIALS) % PARTIALS; f = 27.5 * Math.pow(2, x);
          inc0 = f / rate; inc1 = (f * Math.pow(2, pos - from) / rate - inc0) / n;
          var end = x + pos - from; g = levels[p]; levels[p] = end <= 0 || end >= PARTIALS ? 0 : bell(end / PARTIALS); dg = (levels[p] - g) / n; ph = phases[p]; out = p % 2 ? B : A;
          if (g > 1e-5 || dg > 0) for (i = 0; i < n; i++) { f = ph * 2048; a = f | 0; out[i] += (wave[a] + (wave[a + 1] - wave[a]) * (f - a)) * g; g += dg; ph += inc0; inc0 += inc1; if (ph >= 1) ph -= 1; }
          phases[p] = ph;
        }
        toneA.set('lp', at.tone, 0.5); toneB.set('lp', at.tone, 0.5); toneA.run(A, n); toneB.run(B, n);
        g = g0; dg = (at.riser - g0) / n;
        for (i = 0; i < n; i++, g += dg) { L[i] += (A[i] * 0.87 + B[i] * 0.49) * g; R[i] += (B[i] * 0.87 + A[i] * 0.49) * g; }
      } else for (p = 0; p < PARTIALS; p++) levels[p] = 0;
      if (h0 > 1e-5 || at.hum > 1e-5) { // two low saws a hair apart, and a fifth
        for (i = 0; i < n; i++) { A[i] = (h1 + h2 - 1) * 0.68 + Math.sin(h3 * 2 * Math.PI) * 0.3; h1 += 55 / rate; h2 += 55.35 / rate; h3 += 82.5 / rate; if (h1 >= 1) h1 -= 1; if (h2 >= 1) h2 -= 1; if (h3 >= 1) h3 -= 1; }
        lfo += k * 0.11; humTone.set('lp', at.humTone * Math.pow(2, 0.42 * Math.sin(2 * Math.PI * lfo)), 1.2); humTone.run(A, n);
        g = h0; dg = (at.hum - h0) / n; for (i = 0; i < n; i++, g += dg) { a = A[i] * g; L[i] += a; R[i] += a; }
      }
      if (w0 > 1e-5 || at.wheel > 1e-5) { // noise chopped into footfalls by a pulse that speeds up until it becomes a note
        f = 1 - Math.exp(-2 * Math.PI * 700 / rate);
        for (i = 0; i < n; i++) { seed = (seed * 16807) % 2147483647; A[i] = seed / 1073741824 - 1; }
        wheelTone.set('bp', at.wheelTone, 0.8); wheelTone.run(A, n);
        g = w0; dg = (at.wheel - w0) / n;
        for (i = 0; i < n; i++, g += dg) { x = 1 - turn; x = x * x; gate += (x * x * (1 - turn) - gate) * f; A[i] *= gate * 1.1 * g; B[i] = (2 * turn - 1) * 0.1 * g; turn += at.spin / rate; if (turn >= 1) turn -= 1; }
        thumpTone.set('lp', 260, 0.8); thumpTone.run(B, n);
        for (i = 0; i < n; i++) { a = A[i] + B[i]; L[i] += a; R[i] += a; }
      }
    };
  }

  // ---------------------------------------------------------------------------------------------
  // 4. Engine
  // ---------------------------------------------------------------------------------------------

  // The chord that rings over each hit
  var HYMN = { sound: 'hymn:33,45,52,57,64:3.4:0:2600', orbit: 'hymn:41,53,60,64,67,72:5.5:1:3000', escape: 'hymn:38,50,57,62,65,74:4.2:0.1:3400', tenth: 'hymn:36,48,60,67,72,76,79,84:5.5:0.55:7000', light: 'hymn:33,45,57,64,69,73,76,81:7:0.12:9000', star: 'hymn:36,43,55,60,64,67,72,76:6:0.2:7000', dawn: 'hymn:36,48,55,60,64,67,72,76,79,84:9:0.3:9000', open: 'hymn:33,45,52,57,64,69,76:5:0.55:3600',
    world: 'hymn:29,41,53,60,65,69,72,77,81:8:0.5:6500', road: 'hymn:33,45,57,64,69,71,76,83:6.5:0.5:5600', page: 'hymn:48,60,64,67,72,74,79:3.4:0.6:5200' };
  // What to prepare first: everything a calm walk and a first burst of speed can ask for.
  var FIRST = ['step_grass0', 'step_grass1', 'step_grass2', 'kickSoft', 'shaker', 'rim', 'lift', 'thud', 'surge', 'ease'];
  var SOON = ['ignite', 'whoosh', 'whooshbig', 'taiko', HYMN.open, 'pink', 'reverb', 'at_meadow', 'bird0', 'bird1', 'bird2', 'bird3', 'bird4', 'bird5', 'grit', 'step_wade0', 'step_wade1', 'step_wade2', 'splash', 'skid', 'launch',
    'step_tarmac0', 'step_tarmac1', 'step_tarmac2', 'clamber', 'crest', 'step_wall0', 'step_wall1', 'step_wall2', 'smash_low', 'smash_high', 'smash_block',
    'suck', 'crack', 'boom', 'drop', 'crash', 'slam', 'rise', 'brown', 'taiko', 'quake', HYMN.sound, 'whoomp', HYMN.orbit, 'braam', 'snap', HYMN.escape, 'gliss', HYMN.tenth, 'crackrun', HYMN.light, HYMN.star, HYMN.dawn, HYMN.world, HYMN.road, HYMN.page, 'pass_cyclist', 'pass_sprinter', 'pass_cheetah'];
  var START_BELLS = ['bell:69:0.3:3:1.2', 'bell:76:0.3:3:1.2', 'bell:81:0.3:3:1.2'];

  var UI_BELLS = ['bell:76:0.09:2:0.7', 'bell:69:0.09:2:0.7', 'bell:81:0.09:2:0.7', 'bell:76:0.03:2:0.7'];

  /** Everything, in the order it is likely to be needed, in nine parts. */
  // The chimes for shards, gates, feats and medals
  var PLAY_BELLS = [69, 72, 74, 76, 79, 81, 84, 86, 88, 91, 93].map(function (m) { return 'bell:' + m + ':0.35:3:1.2'; }).concat([69, 72, 76, 79, 81, 83, 84, 88, 91].map(function (m) { return 'bell:' + m + ':0.8:3:1.2'; }));
  function shoppingList(part) {
    if (part === 8) return UI_BELLS.concat(['heart', 'glass', 'phase'], bank.names, notesOf(0));
    return part === 0 ? notesOf(1).concat(SOON) : part === 1 ? ['heart', 'glass', 'phase', 'honk', 'firework', 'at_menace', 'crackle0', 'crackle1', 'crackle2', 'at_rain', 'roll1', 'roll0', 'zap', 'alarm', 'roar', 'trumpet'].concat(PLAY_BELLS) : notesOf(part);
  }
  var noteLists = {};
  /** Names of all the notes a stage can play. */
  function notesOf(stage) { return noteLists[stage] || (noteLists[stage] = new Band(48000, { mode: 'run', p: 0, k: 0, v: 10, accel: 0 }).repertoire(stage)); }

  /**
   * Builds the whole sound graph on a context. No page access in here, so it runs offline too.
   * Returns { update, event, beat, setPaused, setOutput, lighten, stats, parts }.
   */
  function createEngine(ctx) {
    var rnd = makeRandom(7741), rate = ctx.sampleRate, nyq = rate / 2;

    // Which effects play at what level. All balancing of effects happens in this one table.
    var MIX = {
      step: 0.42, tap: 0.3, jump: 0.5, land: 0.55, scrape: 0.3, slam: 0.65, smash: 0.75, pass: 0.6, stage: 0.5, crack: 0.9, boom: 0.95,
      choke: 0.4, glass: 1.25, drop: 0.65, heart: 0.42, ui: 0.3, start: 0.5,
      quake: 0.8, braam: 0.62, hymn: 0.5, snap: 0.7, whoomp: 1, gliss: 0.62, crackrun: 0.7, fire: 0.42, strain: 0.35,
      surge: 0.42, ease: 0.34, splash: 0.52, climb: 0.5, roof: 0.42, phase: 0.75, skid: 0.5, launch: 0.5, spray: 0.3, bird: 0.05,
      rain: 0.21, gale: 0.13, zap: 0.95, roll: 0.95, alarm: 0.085, whoosh: 0.40, ignite: 0.62,
      menace: 0.62, crackle: 0.15, beat: 0.62, firework: 0.6, honk: 0.10
    };
    // The quiet sound of each place
    var PLACES = { meadow: 0.05, city: 0.075, town: 0.045, sea: 0.12, desert: 0.06, mountain: 0.1, forest: 0.07, moon: 0 };
    var GROUND = { meadow: 'grass', city: 'tarmac', town: 'tarmac', sea: 'sand', desert: 'sand', mountain: 'snow', forest: 'needles', moon: 'sand' };

    // --- graph helpers -----------------------------------------------------------------------
    function gain(v, dest) { var g = ctx.createGain(); g.gain.value = v; if (dest) g.connect(dest); return g; }
    /** Recalculate this parameter 375 times a second and not 48,000. Inaudible here, and much lighter. */
    function steady(param) { try { param.automationRate = 'k-rate'; } catch (e) { /* fixed or not supported: fine as it is */ } }
    function filter(type, f, q, dest) {
      var b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = Math.min(f, nyq * 0.98); b.Q.value = q;
      steady(b.frequency); steady(b.detune); steady(b.Q);
      if (dest) b.connect(dest); return b;
    }
    function panner(v, dest) {
      var p;
      if (ctx.createStereoPanner) { p = ctx.createStereoPanner(); p.pan.value = clamp(v, -1, 1); steady(p.pan); } else { p = ctx.createGain(); }
      if (dest) p.connect(dest); return p;
    }

    /** A parameter that is only ever moved with smooth ramps, and only when it needs to move. */
    function Slew(param, tc) { this.param = param; this.tc = tc; this.last = param.value; }
    Slew.prototype.to = function (v, now, tc) {
      if (Math.abs(v - this.last) <= 0.004 * Math.max(Math.abs(v), Math.abs(this.last), 0.001)) return;
      this.last = v;
      this.param.setTargetAtTime(v, now, tc || this.tc);
    };

    /**
     * A continuous sound with a level. Its loop starts when it is first needed and its sample is ready, and is thrown away again
     * once it has been silent for a while, so a sound that is off costs nothing.
     */
    function Loop(name, input, out, dest, tc) { this.name = name; this.input = input; this.out = out; this.dest = dest; this.slew = new Slew(out.gain, tc); this.src = null; this.quiet = 0; }
    Loop.prototype.to = function (v, now, tc) {
      if (v > 0) {
        this.quiet = 0;
        if (!this.src) {
          var b = bank.buffer(this.name, ctx); if (!b) return;
          this.src = ctx.createBufferSource(); this.src.buffer = b; this.src.loop = true; this.src.connect(this.input); this.src.start(now, rnd() * b.duration * 0.9);
          this.out.connect(this.dest);
        }
      } else if (this.src) {
        if (!this.quiet) this.quiet = now + 10 * (tc || this.slew.tc);
        else if (now > this.quiet) { this.src.stop(); this.src.disconnect(); this.src = null; this.out.disconnect(); return; }
      } else return;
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
    var pauseGate = gain(1, rumbleCut), worldGate = gain(1, pauseGate);

    // --- reverb, music and bed ------------------------------------------------------------------
    var reverbIn = filter('highpass', 180, 0.7), reverb = null, sides = null, lateIn = null; reverbIn.channelCount = 1; reverbIn.channelCountMode = 'explicit';
    /**
     * The impulse is prepared like any other sample, so the room appears a moment after the music. Loading it takes a browser a
     * good part of a frame, so it goes in as four pieces, one a frame: left and right, each in an early and a late half.
     */
    function openReverb() {
      var b = bank.buffer('reverb', ctx), half, n, late, one; if (!b) return;
      if (!reverb) { reverb = []; sides = ctx.createChannelMerger(2); sides.connect(gain(0.5, worldGate)); }
      n = reverb.length; late = n > 1; half = Math.floor(b.length / 2);
      one = ctx.createBuffer(1, half, rate); one.copyToChannel(b.getChannelData(n % 2).subarray(late ? half : 0, late ? half * 2 : half), 0);
      reverb[n] = ctx.createConvolver(); reverb[n].normalize = false; reverb[n].buffer = one;
      if (n === 2) { lateIn = ctx.createDelay(1); lateIn.delayTime.value = half / rate; reverbIn.connect(lateIn); }
      (late ? lateIn : reverbIn).connect(reverb[n]); reverb[n].connect(sides, 0, n % 2);
    }
    var musicDuck = gain(1, worldGate), musicMuffle = filter('lowpass', 19000, 0.5, musicDuck), sendMuffle = filter('lowpass', 19000, 0.5, reverbIn);
    var ambMuffle = filter('lowpass', 19000, 0.5, worldGate);

    // --- streams: arrays made in JavaScript, played end to end ------------------------------------
    var TAIL = 240;
    /** outs: [{ channels, dest }]. fill(arrays, n, time) makes the next block. */
    function Stream(outs, fill) {
      this.fill = fill; this.frame = -1; this.live = []; this.spare = []; this.side = 0; this.last = null; this.gaps = 0; this.arrays = [];
      this.outs = outs.map(function (o) { return { channels: o.channels, stems: [gain(1, o.dest), gain(0, o.dest)] }; });
      for (var i = 0; i < outs.length; i++) for (var c = 0; c < outs[i].channels; c++) this.arrays.push(new Float32Array(BLOCK + TAIL));
      this.views = this.arrays.map(function (a) { return a.subarray(0, BLOCK); });
    }
    /** Keep ahead seconds ready. most: blocks to make in one call, so that catching up never costs a frame. */
    Stream.prototype.run = function (now, ahead, most) {
      var first = Math.ceil((now + 0.005) * rate), n = 0;
      if (this.frame < first) { if (this.frame >= 0) this.gaps++; this.frame = first; this.fresh = true; this.last = null; }
      while (this.frame < (now + ahead) * rate && n++ < (this.fresh ? most + 1 : most)) this.block();
      for (n = this.live.length - 1; n >= 0; n--) if (this.live[n].end < now - 0.06) { this.live[n].srcs.forEach(function (s) { s.disconnect(); }); this.spare.push(this.live[n]); this.live.splice(n, 1); }
    };
    Stream.prototype.block = function () {
      var t = this.frame / rate, b = this.spare.pop(), self = this, a, i, c, at = 0, x;
      if (!b) b = { bufs: this.outs.map(function (o) { return ctx.createBuffer(o.channels, BLOCK + TAIL, rate); }), srcs: [], end: 0 };
      this.fill(this.views, BLOCK, t);
      for (i = 0; i < this.arrays.length; i++) { // a short tail, only heard if the next block is late: it turns a click into a fade
        a = this.arrays[i]; x = a[BLOCK - 1]; for (c = 0; c < TAIL; c++) a[BLOCK + c] = x * (1 - (c + 1) / TAIL);
        if (this.fresh) for (c = 0; c < 128; c++) a[c] *= c / 128;
      }
      this.fresh = false;
      b.srcs = this.outs.map(function (o, k) {
        for (c = 0; c < o.channels; c++) b.bufs[k].copyToChannel(self.arrays[at++], c);
        var s = ctx.createBufferSource(); s.buffer = b.bufs[k]; s.connect(o.stems[self.side]); s.start(t); return s;
      });
      if (this.last) this.last.srcs.forEach(function (s) { s.stop(t); });
      b.end = t + (BLOCK + TAIL) / rate; this.last = b; this.live.push(b); this.frame += BLOCK;
    };
    /** Fade out what is already on its way and start again from now. Returns the time of the first new sample. */
    Stream.prototype.cut = function (now, tc) {
      var old = this.side, i;
      this.side = 1 - old;
      this.outs.forEach(function (o) {
        o.stems[old].gain.cancelScheduledValues(now); o.stems[old].gain.setTargetAtTime(0, now, tc);
        o.stems[1 - old].gain.cancelScheduledValues(now); o.stems[1 - old].gain.setValueAtTime(1, now);
      });
      for (i = 0; i < this.live.length; i++) { this.live[i].end = Math.min(this.live[i].end, now + tc * 9); for (var k = 0; k < this.live[i].srcs.length; k++) this.live[i].srcs[k].stop(now + tc * 9); }
      this.frame = Math.ceil((now + 0.005) * rate); this.fresh = true; this.last = null;
      return this.frame / rate;
    };

    // The game as the sound sees it
    var G = { mode: 'menu', p: 0, k: 0, v: 10, stage: 1, x: 0, airborne: false, sliding: false, timeScale: 1, accel: 0, slow: 0, brake: 0, water: false, climb: false, place: 'meadow', height: 0, night: 0, build: 0, bar: 0, star: 0, dark: 0, rain: 0, gale: 0, menace: 0, hum: 0 };
    var band = new Band(rate, G), bed = new Bed(rate), lite = 0;
    var music = new Stream([{ channels: 2, dest: musicMuffle }, { channels: 1, dest: sendMuffle }], function (a, n, time) { band.render(a[0], a[1], a[2], n, time); });
    var under = new Stream([{ channels: 2, dest: ambMuffle }], function (a, n) { bed.render(a[0], a[1], n); });
    band.onDrop = function (wait) { // the music comes home after the light barrier
      var t = music.frame / rate + wait;
      play('slam', t, 0.6, room.hall, { prio: 2.8, rate: 0.9 }); play('drop', t, 0.4, room.dry, { prio: 2.8, rate: 1.5 }); play('crash', t, 0.6, room.hall, { prio: 2.8 }); play(HYMN.light, t, MIX.hymn, room.hall, { prio: 2.9 }); play('quake', t, MIX.quake * 0.6, room.hall, { prio: 2.7 }); band.hero = 16;
    };

    // --- effects: one source and one gain each, through shared panners --------------------------------
    function Room(send) { this.input = gain(1, worldGate); if (send) this.input.connect(gain(send, reverbIn)); this.pans = {}; }
    Room.prototype.at = function (pan) { // nearest of eleven shared positions
      var k = Math.round(clamp(pan, -1, 1) * 5); if (!k) return this.input;
      return this.pans[k] || (this.pans[k] = panner(k / 5, this.input));
    };
    var room = { dry: new Room(0), near: new Room(0.28), hall: new Room(0.75) };
    var ui = { at: function () { return rumbleCut; } }, heart = { at: function () { return pauseGate; } };

    var voices = [], created = 0, removed = 0, stolen = 0, NONE = {};
    /** opt: rate, pan, prio, sweep: true for its own panner that can move. Returns null if the sample is not ready. */
    function play(name, t, level, where, opt) {
      var b = bank.buffer(name, ctx), i, count = 0, worst = null, low = 1e9, v, score; if (!b) return null;
      opt = opt || NONE; v = { start: t, prio: opt.prio === undefined ? 2 : opt.prio, level: level, dying: false, pan: null };
      for (i = 0; i < voices.length; i++) if (!voices[i].dying && voices[i].end > t && voices[i].start <= t) { count++; score = voices[i].prio * 10 + voices[i].level * 4 - (t - voices[i].start); if (score < low) { low = score; worst = voices[i]; } }
      if (count >= (lite ? 8 : 20)) { stop(worst, t); stolen++; }
      v.out = gain(level); v.src = ctx.createBufferSource(); v.src.buffer = b; if (opt.rate) v.src.playbackRate.value = opt.rate;
      v.src.connect(v.out);
      if (opt.sweep) { v.pan = panner(opt.pan || 0, where.input); v.out.connect(v.pan); } else v.out.connect(where.at(opt.pan || 0));
      v.end = t + b.duration / (opt.rate || 1) + 0.01; v.src.start(t); voices.push(v); created++;
      return v;
    }
    function stop(v, now, tc) { if (v.dying) return; v.dying = true; tc = tc || 0.006; v.out.gain.setTargetAtTime(0, now, tc); v.end = Math.min(v.end, now + tc * 9); v.src.stop(v.end); }
    function sweepUp(now) {
      for (var i = voices.length - 1; i >= 0; i--) if (voices[i].end < now - 0.03) {
        var v = voices[i]; v.src.disconnect(); v.out.disconnect(); if (v.pan) v.pan.disconnect(); if (v.extra) v.extra.disconnect(); removed++;
        voices[i] = voices[voices.length - 1]; voices.pop();
      }
    }
    function movePan(v, from, to, t, time) { if (v && v.pan && v.pan.pan) { v.pan.pan.setValueAtTime(clamp(from, -1, 1), t); v.pan.pan.linearRampToValueAtTime(clamp(to, -1, 1), t + time); } }
    function bell(t, m, level, where, pan, len) { return play('bell:' + m + ':' + len + ':3:1.2', t, level, where, { pan: pan, prio: 2.1 }); }

    // --- wind, water, places --------------------------------------------------------------------------
    var windOut = gain(0), windBand = filter('bandpass', 500, 0.55, windOut), whistleOut = gain(0), whistleBand = filter('bandpass', 760, 22, whistleOut), airOut = gain(0), airBand = filter('bandpass', 5200, 1.6, airOut);
    var sprayOut = gain(0), sprayBand = filter('bandpass', 1400, 0.5, sprayOut), scrapeOut = gain(0), scrapeBand = filter('bandpass', 2600, 0.9, scrapeOut);
    var chokeOut = gain(0), chokeTremble = gain(0.7, chokeOut), chokeBand = filter('lowpass', 110, 2, chokeTremble), chokeLfo = null, chokeDepth = gain(0.3, chokeTremble.gain), menaceOut = gain(0), rainOut = gain(0), rainBand = filter('lowpass', 7000, 0.5, rainOut);
    var fireOut = gain(0), fireBand = filter('bandpass', 420, 0.5, fireOut), strainOut = gain(0), strainBand = filter('bandpass', 420, 16, strainOut), roarOut = gain(0), roarBand = filter('lowpass', 150, 0.7, roarOut), burnOut = gain(0), burnBand = filter('bandpass', 620, 0.4, burnOut);
    var S = {
      roar: new Loop('brown', roarBand, roarOut, worldGate, 0.3), burn: new Loop('grit', burnBand, burnOut, worldGate, 0.3),
      fire: new Loop('grit', fireBand, fireOut, worldGate, 0.12), fireFreq: new Slew(fireBand.frequency, 0.2), strain: new Loop('grit', strainBand, strainOut, worldGate, 0.12), strainFreq: new Slew(strainBand.frequency, 0.1),
      musicMuffle: new Slew(musicMuffle.detune, 0.03), sendMuffle: new Slew(sendMuffle.detune, 0.03), ambMuffle: new Slew(ambMuffle.detune, 0.04),
      wind: new Loop('pink', windBand, windOut, ambMuffle, 0.14), windFreq: new Slew(windBand.frequency, 0.12),
      whistle: new Loop('pink', whistleBand, whistleOut, ambMuffle, 0.3), whistleFreq: new Slew(whistleBand.frequency, 0.2),
      menace: new Loop('at_menace', menaceOut, menaceOut, worldGate, 0.45),
      rain: new Loop('at_rain', rainBand, rainOut, ambMuffle, 0.5), rainFreq: new Slew(rainBand.frequency, 0.2),
      air: new Loop('pink', airBand, airOut, ambMuffle, 0.4), spray: new Loop('pink', sprayBand, sprayOut, ambMuffle, 0.09), sprayFreq: new Slew(sprayBand.frequency, 0.1),
      scrape: new Loop('grit', scrapeBand, scrapeOut, room.near.input, 0.03), scrapeFreq: new Slew(scrapeBand.frequency, 0.05),
      choke: new Loop('brown', chokeBand, chokeOut, worldGate, 0.1), chokeFreq: new Slew(chokeBand.frequency, 0.25)
    };
    var places = {};
    ['meadow', 'city', 'sea', 'desert', 'mountain', 'forest', 'night'].forEach(function (k) { var g = gain(0); places[k] = new Loop('at_' + k, g, g, ambMuffle, 0.5); });

    // --- control ------------------------------------------------------------------------------------------
    var lastControl = -1, lastTime = 0, paused = false, ahead = 0.18, lastUpdate = -1;
    var lastStep = -99, nextBird = 1.5, stepIndex = 0, stageSince = -1, side = 1, rising = 0, lastP = 0, knowsAccel = false, held = false, pressed = -99, let_go = -99, cruise = 0;
    var airFrom = -99, airTop = 0, climbFrom = -99, nextTap = 0, barrier = null, barrierAt = 0, barrierP = 0, lastBreak = -99, duckUntil = 0, duckDepth = 1, recent = {}, preferred = 0;

    function duck(now, depth, hold, release) {
      if (now < duckUntil && depth > duckDepth) return; // a deeper duck is already running
      duckDepth = depth; duckUntil = now + hold;
      musicDuck.gain.cancelScheduledValues(now); musicDuck.gain.setTargetAtTime(depth, now, 0.012); musicDuck.gain.setTargetAtTime(1, now + hold, release);
    }
    function setBarrier(b, now) { barrier = band.barrier = b; barrierAt = now; barrierP = G.p; band.barrierAge = 0; }
    function releaseBarrier(now, tc) {
      setBarrier(null, now);
      worldGate.gain.cancelScheduledValues(now); worldGate.gain.setTargetAtTime(1, now, tc || 0.002);
    }
    /** Throw away the music that is on its way and begin again on a downbeat at a given time. */
    function startMusic(now, tc, at, stage, intro) {
      var first = music.cut(now, tc); band.clear(); band.clearBeats(now); band.levels(stage); band.restart(at - first, stage, intro); music.run(now, 0.09, at - first > 0.08 ? 0 : 2);
    }

    /** Everything stops, and stays stopped until the hit. */
    function hushNow(t) {
      setBarrier('hold', t); band.transport.on = false; worldGate.gain.cancelScheduledValues(t); worldGate.gain.setTargetAtTime(0, t, 0.009);
      for (var i = 0; i < voices.length; i++) stop(voices[i], t, 0.009); music.cut(t, 0.009); band.clear(); under.cut(t, 0.009);
    }
    /** After a hit: thunder on its own for a moment, then the band comes down on the beat at full size for some bars. */
    function landOn(t, wait, stage, bars) {
      startMusic(t, 0.008, t + wait, stage, 0); band.hero = bars; band.layer.riss.cur = 0; duckUntil = 0; duck(t, 0.05, wait - 0.06, 0.03);
      if (bars) { play('crash', t + wait, 0.55, room.hall, { prio: 2.7 }); play('slam', t + wait, 0.55, room.hall, { prio: 2.7 }); play('taiko', t + wait, 0.6, room.hall, { prio: 2.6, rate: 0.8 }); }
    }
    /** One long glassy note that travels from in front, past one ear, behind, past the other, and home. */
    function orbiting(t) {
      var v = play('bell:93:0.8:3:1.2', t, 0.3, room.hall, { sweep: true, rate: 0.5, prio: 2.8 }), i, n = 40, c = new Float32Array(n), len = 2; if (!v || !v.pan.pan) return;
      for (i = 0; i < n; i++) c[i] = 0.95 * Math.sin(i / (n - 1) * 2 * Math.PI); v.pan.pan.setValueCurveAtTime(c, t, Math.min(len, Math.max(0.2, v.end - t - 0.05)));
    }
    /** The big ones do not simply end. They roll away over the land, left and right, lower and later each time. */
    function thunder(t, k, rate) {
      if (lite) return; [[0.46, -0.65, 0.74, 0.40], [1.02, 0.7, 0.62, 0.27], [1.85, -0.4, 0.52, 0.18], [2.9, 0.3, 0.45, 0.11]].forEach(function (x) { play('boom', t + x[0], MIX.boom * x[3] * k, room.hall, { rate: x[2] * (rate || 1), pan: x[1], prio: 1.9 }); });
    }
    /** The one who runs ahead: always these four notes, near or far. */
    var CALL = [76, 81, 79, 84];
    function call(t, level, pan, gap) { CALL.forEach(function (m, i) { bell(t + i * (gap || 0.17), m, level * (i === 3 ? 1.15 : 1), room.hall, clamp(pan + (i - 1.5) * 0.12, -1, 1), 0.8); }); }
    function lerp_(a, b, x) { return a + (b - a) * x; }

    /** Runs about 40 times a second and moves everything towards where the game says it should be. */
    function control(now) {
      var dt = clamp(now - lastTime, 0.001, 0.25), run = G.mode === 'run', ts = clamp(G.timeScale, 0.02, 1), k = G.k, p = G.p, v = G.v, age = now - barrierAt; lastTime = now;

      // How fast the charge is rising or falling. Teleports do not count.
      var dp = clamp((p - lastP) / dt, -60, 60); if (Math.abs(p - lastP) > 12) dp = 0; lastP = p;
      rising += (dp - rising) * (1 - Math.exp(-dt / 0.3));
      if (!knowsAccel) press(run && rising > 0.5, now);
      G.accel += ((run && held ? 1 : 0) - G.accel) * (1 - Math.exp(-dt / (held ? 0.22 : 0.7)));
      G.slow += ((run && !held ? clamp(-rising / 5, 0, 1) : 0) - G.slow) * (1 - Math.exp(-dt / 0.3));
      cruise += ((run && !held ? 1 : 0) - cruise) * (1 - Math.exp(-dt / (held ? 0.3 : 2.5)));

      // A barrier that is not finished lets go by itself: the next phase never came, or the player eased off
      band.barrierAge = age;
      if (barrier && (age > (barrier === 'hold' ? 4 : 7) || (barrier !== 'hold' && age > 0.12 && ((knowsAccel && !held) || p < barrierP - 2)))) {
        var stuck = barrier === 'hold'; releaseBarrier(now, 0.3);
        if (stuck && run) startMusic(now, 0.02, now + 0.1, G.stage, 0);
      }
      var near = run && !barrier ? G.build : 0, choke = near > 0.05 && G.bar === 1, drain = barrier === 'drain' ? age : -1;
      band.control(dt);

      // How muffled everything is, in cents below fully open. A steady cruise is a little softer than a charge.
      var muffle = -700 * cruise * smooth(p / 20) - 1500 * G.slow;
      if (ts < 0.98 && barrier !== 'hold') muffle = Math.min(muffle, -4600 * Math.pow(1 - ts, 0.8));
      if (choke) muffle = Math.min(muffle, -3600 * smooth(near));
      var tc = muffle < S.musicMuffle.last - 400 ? 0.02 : 0.08;
      S.musicMuffle.to(muffle, now, tc); S.sendMuffle.to(muffle, now, tc);
      S.ambMuffle.to(ts < 0.98 ? muffle * 0.75 : 0, now);
      if (now > duckUntil + 0.5) { if (!S.level) S.level = new Slew(musicDuck.gain, 0.4); S.level.to(1 - 0.12 * cruise, now); } else S.level = null;
      band.bend = ts < 0.98 ? Math.pow(Math.max(ts, 0.12), 0.58) : 1;

      // Riser: climbs while the button is down, falls while slowing, fades at a steady speed
      var up = G.accel, down = G.slow, to = bed.to;
      to.climb = (up * (0.07 + 0.17 * k) - down * (0.10 + 0.22 * k)) * (choke ? 1.8 : 1) * (0.4 + 0.6 * ts);
      to.riser = run ? up * (0.015 + 0.021 * k) + down * 0.5 * (0.011 + 0.015 * k) : 0; to.tone = 500 + 4200 * k * k + 700 * up;
      if (near > 0) { to.climb += 0.2 * near + 1.1 * near * near; to.riser = Math.max(to.riser, 0.02) * (1 + 1.7 * near); to.tone += 4200 * near * near; }
      var star = barrier || !run ? 0 : G.star; S.roar.to(star > 0.1 ? 0.55 * star * star : 0, now); S.burn.to(star > 0.3 ? 0.14 * star * star : 0, now);
      S.fire.to(G.bar === 2 && near > 0.03 ? MIX.fire * near : 0, now); S.fireFreq.to(260 + 900 * near, now); S.strain.to(G.bar >= 3 && near > 0.03 ? MIX.strain * near * (G.bar === 3 ? 1 : 0.6) : 0, now); S.strainFreq.to((G.bar === 3 ? 260 : 1400) * Math.pow(4.5, near), now);
      if (drain >= 0) { var m = clamp(drain / 1.6, 0, 1); to.climb += 1.5 * m * m; to.riser = Math.max(to.riser, 0.02) * (1 + 1.9 * m); to.tone += 5000 * m; }
      if (barrier === 'hold') to.riser = 0;
      if (G.dark > 0 && !near) to.riser *= 1 - 0.97 * G.dark;

      // Air. Gusts are two slow sine waves. A fall from high up roars.
      var stripped = (drain >= 0 ? 1 - smooth(drain / 1.5) : barrier === 'hold' ? 0 : 1) * (1 - 0.94 * G.dark), world = G.stage, space = clamp(world - 3, 0, 1), blow = clamp(p / 75, 0, 1);
      var gust = 0.5 + 0.28 * Math.sin(now * 0.9) + 0.22 * Math.sin(now * 2.3 + 1), fall = 0;
      if (G.airborne && run) { if (airFrom < 0) { airFrom = now; airTop = 0; } airTop = Math.max(airTop, G.height); fall = clamp(0.55 * smooth(airTop / 70) * smooth((now - airFrom) / 0.7) + 0.6 * smooth((now - airFrom - 0.35) / 2.2), 0, 1); }
      if (!run) blow = 0.03;
      var wind = (0.018 + 0.24 * Math.pow(blow, 1.1)) * (1 - space) * (0.75 + 0.5 * gust) + 0.035 * up * (1 - space) + 0.26 * fall * (1 - 0.5 * space);
      S.menace.to(run && G.menace > 0.02 ? MIX.menace * Math.pow(G.menace, 1.3) : 0, now);
      wind += MIX.gale * G.gale * (0.6 + 0.8 * gust); S.rain.to(run && G.rain > 0.02 ? MIX.rain * G.rain * (1 - space) * (1 + 0.5 * smooth(v / 400)) * stripped : 0, now); S.rainFreq.to(4600 + 6400 * smooth(v / 300), now);
      S.wind.to(wind * stripped * num(G.air, 1), now, world > 3 && !fall ? 0.6 : 0.14); S.windFreq.to(320 * Math.pow(9, blow) * (0.85 + 0.35 * gust) * (1 + 0.9 * fall + 0.25 * up), now);
      S.whistle.to(!lite && run && world === 3 && G.place === 'desert' ? 0.35 * stripped * (0.6 + 0.8 * gust) : 0, now); S.whistleFreq.to(680 + 260 * gust, now);
      S.air.to(!lite && run && world >= 6 ? 0.08 * stripped : 0, now);
      to.hum = run && space ? (0.075 + 0.045 * k) * stripped : 0; to.humTone = 130 + 170 * k; if (run && G.hum > to.hum) { to.hum = G.hum * stripped; to.humTone = 70 + 190 * k; }       // the hum of a charged body, higher the faster you are

      // Leg wheel takes over once footsteps stop arriving
      var spin = clamp((p - P_WHEEL) / (P_LIGHT - P_WHEEL), 0, 1), wheel = run && p > P_WHEEL * 0.75 && !G.climb && now - lastStep > (p < P_WHEEL + 2 ? 0.8 : 0.3);
      to.wheel = wheel ? (G.airborne ? 0.12 : 1) * (0.22 - 0.10 * spin) * (0.3 + 0.7 * ts) * stripped * (0.75 + 0.25 * up) : 0; to.spin = 9 * Math.pow(110 / 9, spin); to.wheelTone = 520 + 1500 * spin;

      // Water under the feet, heels dug in
      var wet = run && G.water && !G.airborne, rush = smooth(Math.log(Math.max(v, 10) / 12) / 5.5);
      S.spray.to(wet && v > 14 ? MIX.spray * (0.12 + 0.88 * rush) * (world > 4 ? 0.6 : 1) * stripped : 0, now); S.sprayFreq.to(900 + 3300 * rush, now);
      var grip = run && !G.airborne ? Math.max(G.brake, G.sliding ? 0.7 : 0) : 0;
      S.scrape.to(grip > 0.04 && v > 6 ? MIX.scrape * grip * (0.45 + 0.55 * smooth(v / 200)) * (wet ? 0.4 : 1) : 0, now);
      S.scrapeFreq.to(({ tarmac: 1900, sand: 2900, snow: 3500, needles: 1500 }[GROUND[G.place]] || 2300) * (0.8 + 0.4 * smooth(v / 400)), now);

      // Up a wall: light quick taps, higher and faster the longer it goes on
      if (G.climb && run) { if (climbFrom < 0) { climbFrom = now; nextTap = now + 0.09; } if (now >= nextTap) { var c = now - climbFrom; nextTap = now + Math.max(0.052, 0.1 - 0.03 * c); tap(now + 0.003, Math.min(2.1, 0.9 + 0.55 * c)); } } else climbFrom = -99;

      // Rumble under the choke, tightening as it goes on
      var tight = choke ? near : 0;
      if (choke && !chokeLfo) { chokeLfo = ctx.createOscillator(); chokeLfo.type = 'triangle'; chokeLfo.frequency.value = 9; chokeLfo.frequency.setTargetAtTime(23, now, 0.6); chokeLfo.connect(chokeDepth); chokeLfo.start(); }
      if (!choke && chokeLfo) { chokeLfo.stop(now + 0.3); chokeLfo = null; }
      S.choke.to(choke ? MIX.choke * 1.3 * tight : 0, now, choke ? 0.1 : 0.02); S.chokeFreq.to(90 + 130 * tight, now);

      // The place itself, for anyone walking slowly enough to hear it
      var calm = (1 - smooth((v - 14) / 90)) * (barrier ? 0 : 1) * (1 - 0.6 * smooth(G.height / 120)), here = G.place === 'town' ? 'city' : G.place, day = 1 - G.night;
      for (var name in places) {
        var level = name === 'night' ? (here === 'sea' || here === 'desert' || here === 'mountain' ? 0.02 : here === 'city' ? 0.012 : 0.045) * smooth((G.night - 0.35) / 0.4) : name === here ? (PLACES[G.place] || 0) * (name === 'forest' || name === 'meadow' ? 0.75 + 0.25 * day : 1) : 0;
        places[name].to(level * calm < 0.0008 ? 0 : level * calm, now, 0.7);
      }
      if (now > nextBird) { nextBird = now + 0.8 + 3.2 * rnd(); if (calm > 0.15 && day > 0.55 && G.rain < 0.05 && G.gale < 0.2 && (here === 'meadow' || here === 'forest' || (G.place === 'town' && rnd() < 0.5)) && !paused) { side = -side; play('bird' + Math.floor(rnd() * 6), now + 0.02, MIX.bird * calm * (0.5 + 0.7 * rnd()), room.hall, { pan: side * (0.3 + 0.6 * rnd()), rate: vary(0.08), prio: 0.1 }); } }

      // Stage from update(): the way down has no events. Waits a moment so a brief wobble changes nothing.
      var T = band.transport;
      if (run && T.stage !== 0 && world !== T.want && !barrier && now - lastBreak > 1) { if (stageSince < 0) stageSince = now; else if (now - stageSince > 0.3) { T.want = world; stageSince = -1; } } else stageSince = -1;
      if (run && preferred !== world && bank.pending()) { preferred = world; bank.want(notesOf(world).concat(notesOf(Math.min(7, world + 1))), true); }
      if (!lite && (!reverb || reverb.length < 4)) openReverb();
    }
    /** The accelerate button. A press shoves, a release breathes out. Quick tapping gets gentler. */
    function press(on, now) {
      if (on === held) return; held = on;
      if (on) {
        if (!barrier && now - pressed > 0.25) { play('surge', now + 0.003, MIX.surge * (0.55 + 0.45 * smooth((now - let_go) / 1.2)) * (0.75 + 0.6 * G.k), room.near, { rate: 0.94 + 0.3 * G.k, prio: 2.4 }); duck(now, 0.72, 0.12, 0.25); }
        pressed = now;
      } else { if (!barrier && now - pressed > 0.5) play('ease', now + 0.003, MIX.ease * (0.6 + 0.4 * smooth((now - pressed) / 3)) * (1 + 0.3 * G.k), room.near, { rate: 0.9 + 0.35 * G.k, prio: 2.2 }); let_go = now; }
    }

    // --- effects ---------------------------------------------------------------------------------------------
    function vary(amount) { return 1 + (rnd() * 2 - 1) * amount; }
    function strong(d, fallback) { return clamp(num(d.strength, fallback), 0, 1); }
    function tap(t, pitch) { stepIndex++; play('step_wall' + stepIndex % 3, t, MIX.tap * vary(0.12), room.near, { rate: pitch * vary(0.03), pan: stepIndex % 2 ? 0.2 : -0.2, prio: 0.8 }); }

    // Things you overtake: size of doppler shift, how quickly it goes by, level, seconds
    var PASS = {
      cyclist: [0.10, 5, 0.75, 1.5], sprinter: [0.07, 4.5, 1.25, 1.4], cheetah: [0.10, 5, 1.15, 1.4], train: [0.16, 4, 1.25, 1.9], f1: [0.24, 7, 0.75, 1.5],
      airliner: [0.18, 4.2, 0.85, 2], sound: [0.10, 5, 0.5, 1.1], sr71: [0.24, 5, 0.95, 2.1], station: [0.10, 3.4, 0.5, 1.6], escape: [0.06, 2.4, 1.05, 2.2],
      probe: [0.14, 3.6, 1.25, 1.8], solarwind: [0.12, 3.2, 0.7, 2.2], lightning: [0.08, 5, 1, 2.3], light: [0.16, 4, 0.6, 2]
    };
    /** Rushes up, passes the ear, drops in pitch, falls away behind. */
    function flyby(id, side, t) {
      var spec = PASS[id], n = 64, len = spec[3], near = 0.2, rates = new Float32Array(n), amp = new Float32Array(n), pan = new Float32Array(n);
      for (var i = 0; i < n; i++) {
        var s = i / (n - 1) * len, along = spec[1] * (s - near), r = Math.sqrt(1 + along * along);
        rates[i] = 1 / (1 + spec[0] * along / r);
        amp[i] = MIX.pass * spec[2] * Math.pow(r, -0.75) * smooth(s / 0.03) * smooth((len - s) / (len * 0.35));
        pan[i] = side * (along < 0 ? 0.35 + 0.55 / r : 0.45 + 0.45 / r);
      }
      var v = play('pass_' + id, t, 1, room.near, { pan: side * 0.4, prio: 2.2, sweep: true }), g; if (!v) return;
      g = v.extra = gain(0); v.src.disconnect(); v.src.connect(g); g.connect(v.out); // its own gain, so that the voice can still be faded at any time
      v.end = t + len + 0.02; v.src.stop(v.end);
      g.gain.setValueCurveAtTime(amp, t, len); v.src.playbackRate.setValueCurveAtTime(rates, t, len); if (v.pan.pan) v.pan.pan.setValueCurveAtTime(pan, t, len);
      duck(t, 0.72, 0.35, 0.3);
    }
    var SMASH_LEVEL = { low: 1, high: 0.72, block: 0.95, sweeper: 0.68 }; // evens out how loud they seem

    // Shortest time between two of the same event, in seconds
    var LIMIT = { bellow: 0.8, chirp: 0.3, step: 0.04, jump: 0.08, slam: 0.1, land: 0.06, smash: 0.05, pass: 0.05, stage: 0.3, ui: 0.03, start: 0.15, splash: 0.12, zap: 0.25, thunder: 0.12, shatter: 0.4, alarm: 0.25, whoosh: 0.055, ignite: 0.8, charged: 1, storm: 2, menace: 0.05, power: 0.4, stop: 0.2, heartbeat: 0.3, landmark: 2, firework: 0.07, honk: 0.5, crackle: 0.06, climb: 0.15, drift: 0.3, wall: 0.12, kick: 0.08, dash: 0.1, perfect: 0.1, slide: 0.2, coil: 0.3, deny: 0.15, roof: 0.15, phase: 0.12, skid: 0.35, launch: 0.15, shard: 0.08, gate: 0.05, feat: 0.4, medal: 0.4, race: 0.3, whirl: 0.6, focus: 0.12, depart: 1, arrive: 1, voyage: 1, widen: 1, mote: 0.05, saga: 0.5, impact: 0.3, roar: 0.5, trumpet: 0.35, rewind: 0.09, door: 0.2, well: 1 };

    var E = {
      start: function (t) {
        G.mode = 'run'; G.p = G.k = 0; G.stage = 1; if (barrier) releaseBarrier(t, 0.02); lastStep = t;
        // The opening: a wide chord, four great drums, and then the band walks in on the beat
        var b = 60 / BPM_MIN, d = t + 0.1; startMusic(t, 0.03, d + 4 * b, 1, 0); band.hero = 0; band.clearBeats(-1);
        play('lift', t, MIX.start * 0.8, room.near, { rate: 0.8 });
        [69, 76, 81].forEach(function (m, i) { bell(t + i * 0.055, m, MIX.start * 0.55, room.hall, (i - 1) * 0.4, 0.3); });
        play('thud', d, MIX.start, room.near); play(HYMN.open, d, MIX.hymn * 0.85, room.hall, { prio: 2.6 }); play('boom', d, MIX.boom * 0.45, room.hall, { rate: 0.9, prio: 2.5 });
        [[0, 0.7, 0.85], [2, 0.5, 1], [3, 0.55, 1.1], [3.5, 0.45, 1.25], [4, 0.75, 0.85]].forEach(function (x) { play('taiko', d + x[0] * b, x[1], room.hall, { rate: x[2], prio: 2.5 }); }); play('rise', d + 4 * b - 1.18, 0.28, room.hall, { prio: 2.3 }); play('crash', d + 4 * b, 0.26, room.hall, { prio: 2.3 });
      },
      step: function (t, d) {
        lastStep = t; if (G.climb) return; // the wall has its own
        var foot = num(d.foot, stepIndex & 1) ? 1 : 0, kind = G.water ? 'wade' : GROUND[G.place] || 'grass'; stepIndex++;
        play('step_' + kind + (stepIndex * 2 + (rnd() < 0.3 ? 1 : 0)) % 3, t, MIX.step * (0.4 + 0.6 * strong(d, 0.5)) * vary(0.12), room.near, { rate: (foot ? 1.05 : 0.96) * vary(0.05), pan: (foot ? 0.2 : -0.2) + G.x * 0.2, prio: 0.8 });
      },
      jump: function (t) { play('lift', t, MIX.jump, room.near, { rate: (1 + 0.25 * G.k) * vary(0.04), pan: G.x * 0.25 }); },
      land: function (t, d) {
        var fell = airFrom > 0 ? clamp(airTop / 60, 0, 1) * smooth((t - airFrom) / 1.2) : 0, s = Math.max(strong(d, 0.6), fell); airFrom = -99;
        play('thud', t, MIX.land * (0.4 + 0.6 * s) * (G.water ? 0.5 : 1), room.near, { rate: 1.18 - 0.28 * s, pan: G.x * 0.25 });
        if (s > 0.4 && !G.water) play('step_' + (GROUND[G.place] || 'grass') + '0', t + 0.01, MIX.step * (0.5 + s), room.near, { rate: 0.8 });
        if (s > 0.6) { play('slam', t, MIX.slam * smooth((s - 0.5) / 0.5), room.near, { rate: 1.1 - 0.25 * s, prio: 2.4 }); duck(t, 0.7, 0.08, 0.2); }
      },
      slam: function (t) { play('slam', t, MIX.slam, room.near, { pan: G.x * 0.2 }); duck(t, 0.7, 0.06, 0.15); },
      splash: function (t, d) { var s = strong(d, 0.6); play('splash', t, MIX.splash * (0.35 + 0.65 * s), room.near, { rate: (1.25 - 0.35 * s) * vary(0.05), prio: 2.3 }); if (s > 0.5) duck(t, 0.7, 0.12, 0.25); },
      climb: function (t) { play('clamber', t, MIX.climb, room.near, { rate: vary(0.04), prio: 2.3 }); duck(t, 0.75, 0.1, 0.2); },
      /** Momentum: tyres of a drift, feet on a wall, the shove off it, the dash, the clean landing. */
      drift: function (t, d) { play('skid', t, MIX.skid * (0.7 + 0.3 * num(d.k, 0)), room.near, { rate: 1.32 * vary(0.05), pan: G.x * 0.3, prio: 2.3 }); play('whoosh', t + 0.04, MIX.whoosh * 0.6, room.near, { rate: 0.8 }); },
      wall: function (t, d) { play('clamber', t, MIX.climb * 0.8, room.near, { rate: 1.22 * vary(0.05), pan: clamp(num(d.side, 0), -1, 1) * 0.5, prio: 2.3 }); },
      kick: function (t) { play('thud', t, MIX.land * 0.9, room.near, { rate: 1.35, prio: 2.3 }); play('lift', t + 0.01, MIX.jump * 1.1, room.near, { rate: 1.2 * vary(0.04), prio: 2.2 }); play('whoosh', t + 0.05, MIX.whoosh * 0.7, room.near, { rate: 1.2 }); },
      dash: function (t) { play('whooshbig', t, MIX.whoosh * 0.95, room.near, { rate: 1.35 * vary(0.05), prio: 2.4 }); play('lift', t, MIX.jump * 0.7, room.near, { rate: 1.6, prio: 2 }); duck(t, 0.75, 0.05, 0.15); },
      perfect: function (t) { play('thud', t, MIX.land, room.near, { rate: 0.95, prio: 2.4 }); [76, 83, 88].forEach(function (m, i) { bell(t + i * 0.045, m, 0.3 - 0.04 * i, room.hall, (i - 1) * 0.3, 0.25); }); play('whoosh', t + 0.05, MIX.whoosh * 0.6, room.near, { rate: 1.3 }); },
      slide: function (t) { play('skid', t, MIX.skid * 0.6, room.near, { rate: 0.8 * vary(0.05), prio: 2 }); },
      coil: function (t, d) { play('surge', t, MIX.surge * (0.5 + 0.5 * num(d.k, 0)), room.near, { rate: 0.8, prio: 2 }); },
      deny: function (t) { play('step_tarmac0', t, MIX.step * 0.5, room.near, { rate: 0.7, prio: 0.8 }); },
      roof: function (t) { play('crest', t, MIX.roof, room.hall, { rate: 1, prio: 2.3 }); },
      phase: function (t) { play('phase', t, MIX.phase, room.near, { rate: vary(0.06), prio: 2.3 }); duck(t, 0.55, 0.14, 0.18); },
      /** A famous place. */
      landmark: function (t, d) { play(HYMN.page, t + 0.05, MIX.hymn * (d.first ? 1 : 0.7), room.hall, { prio: 2.7 }); play('taiko', t, 0.5, room.hall, { rate: 0.85, prio: 2.4 }); [69, 76, 81, 84, 88].forEach(function (m, i) { if (d.first || i < 3) bell(t + 0.25 + i * 0.13, m, 0.30, room.hall, (i - 2) * 0.35, 0.8); }); duck(t, 0.5, 0.8, 1); },
      firework: function (t, d) { var far = num(d.far, 200), k = 1 - 0.6 * smooth(far / 500); play('firework', t, MIX.firework * k * (d.big ? 1.2 : 0.9), room.hall, { rate: vary(0.12) * (d.big ? 0.8 : 1), pan: clamp(num(d.pan, 0), -1, 1) * 0.8, prio: 1.8 }); },
      honk: function (t, d) { play('honk', t, MIX.honk, room.near, { rate: 0.86 + 0.3 * rnd(), pan: clamp(num(d.pan, 0), -1, 1) * 0.8, prio: 1.2 }); },
      // --- the menacing aura: it gathers, everything stops, and then it breaks loose
      menace: function (t, d) {
        if (d.phase === 'gather') play('roll1', t, MIX.roll * 0.34, room.hall, { rate: 0.52, prio: 2.4 });
        else if (d.phase === 'silence') hushNow(t);        // nothing at all
        else if (d.phase === 'reveal') {
          releaseBarrier(t); lastBreak = t; play('taiko', t, 0.95, room.hall, { rate: 0.62, prio: 3 }); play('boom', t, MIX.boom * 0.9, room.hall, { rate: 0.72, prio: 3 }); play('drop', t + 0.02, 0.6, room.dry, { rate: 0.85, prio: 2.9 }); play('braam', t + 0.05, MIX.braam * 1.1, room.hall, { rate: 0.667, prio: 3 });
          play('zap', t, MIX.zap * 0.5, room.hall, { rate: 0.74, prio: 2.7 }); play(HYMN.escape, t + 0.12, MIX.hymn * 0.8, room.hall, { rate: 0.5, prio: 2.6 }); play('ignite', t, MIX.ignite, room.near, { rate: 0.8, prio: 2.7 }); thunder(t, 0.7, 0.8); if (!band.transport.on) startMusic(t, 0.02, t + 2.4, G.stage, 0);
        }
      },
      /** A new stage of power. Each has its own two or three sounds; where there is no air you only feel it: a pulse and a bell, no blast. */
      power: function (t, d) {
        var n = clamp(Math.floor(num(d.level, 1)), 1, 8), near_ = room.near, hall = room.hall; if (d.small) { play('snap', t, MIX.snap * 0.28, hall, { rate: 0.7 * vary(0.1), prio: 1.4 }); return; }
        if (n > 1) play('surge', t, MIX.surge * (0.4 + 0.06 * n), near_, { rate: 0.7 + 0.09 * n, prio: 2.2 }); if (n < 6) play('crackle' + n % 3, t, MIX.crackle * (1 + 0.25 * n), near_, { rate: 1.3 - 0.12 * n, prio: 1.8 });
        if (d.air === false) { play('heart', t, MIX.beat, hall, { rate: 0.8, prio: 2.4 }); if (n > 3) bell(t + 0.05, 57 + n, 0.28, hall, 0, 0.9); return; }
        if (n === 4) { play('ignite', t, MIX.ignite * 0.8, near_, { rate: 0.95, prio: 2.5 }); play('whooshbig', t, MIX.whoosh, near_, { rate: 0.8, prio: 2.3 }); duck(t, 0.65, 0.12, 0.4); }
        else if (n === 5) { play('taiko', t, 0.8, hall, { rate: 0.6, prio: 2.8 }); play('drop', t, 0.42, room.dry, { rate: 0.8, prio: 2.7 }); play('braam', t + 0.03, MIX.braam * 0.7, hall, { rate: 0.6, prio: 2.7 }); duck(t, 0.45, 0.35, 0.8); }
        else if (n === 6) [69, 76, 83].forEach(function (m, i) { bell(t + i * 0.07, m, 0.26, hall, (i - 1) * 0.5, 1); }); else if (n > 6) { play('lift', t, MIX.jump, hall, { rate: 0.6, prio: 2.4 }); [64, 71, 76, 83].forEach(function (m, i) { bell(t + i * 0.05, m, 0.3, hall, (i - 1.5) * 0.4, 1.2); }); duck(t, 0.6, 0.2, 0.7); }
      },
      /** A hard stop: heels in, then nothing, and half a second later what was behind you arrives. */
      stop: function (t, d) {
        var k = clamp(num(d.k, 0.5), 0, 1); if (d.phase === 'plant') { play('thud', t, MIX.land * (0.8 + 0.4 * k), room.near, { rate: 0.8, prio: 2.6 }); play('skid', t, MIX.skid * 0.8, room.near, { rate: 0.75, prio: 2.4 }); duck(t, 0.6 - 0.44 * k, 0.55, 0.9); return; }
        if (d.air === false) { play('heart', t, MIX.beat * 1.1, room.hall, { rate: 0.7, prio: 2.6 }); play('heart', t + 0.5, MIX.beat * 0.5, room.hall, { rate: 0.66, prio: 2 }); return; }
        play('whooshbig', t, MIX.whoosh * (0.8 + 0.5 * k), room.near, { rate: 0.9 - 0.3 * k, prio: 2.6 }); play('drop', t + 0.02, 0.25 + 0.35 * k, room.dry, { rate: 0.95 - 0.2 * k, prio: 2.7 }); if (k > 0.45) { play('boom', t, MIX.boom * (0.3 + 0.5 * k), room.hall, { rate: 0.78, prio: 2.9 }); play('taiko', t, 0.5 + 0.4 * k, room.hall, { rate: 0.66, prio: 2.7 }); }
      },
      heartbeat: function (t, d) { var k = clamp(num(d.k, 0.5), 0, 1), a = MIX.beat * (0.35 + 0.65 * k); play('heart', t, a, room.hall, { rate: 0.84, prio: 2.5 }); play('heart', t + 0.46, a * 0.30, room.hall, { rate: 0.80, prio: 1.4, pan: -0.5 }); play('heart', t + 0.92, a * 0.13, room.hall, { rate: 0.78, prio: 1.2, pan: 0.5 }); },
      crackle: function (t, d) { play('crackle' + Math.floor(rnd() * 3), t, MIX.crackle * (0.4 + 0.6 * num(d.k, 1)) * vary(0.4), room.near, { rate: 0.7 + 0.7 * rnd(), pan: clamp(num(d.pan, 0), -1, 1), prio: 1 }); },
      // --- weather, and the world answering
      storm: function (t) { play('roll1', t, MIX.roll * 0.55, room.hall, { rate: 0.8, prio: 2.2, pan: -0.4 }); play('rise', t + 0.4, 0.14, room.hall, { rate: 0.45, prio: 2 }); },
      /** The stroke itself. Only the crackle in the air: what it sounds like comes later, with the thunder. */
      zap: function (t, d) { var k = clamp(num(d.k, 0.5), 0, 1); if (k > 0.35) play('snap', t, 0.20 * k, room.near, { rate: 2.3 * vary(0.1), pan: num(d.pan, 0) * 0.8, prio: 2.2 }); },
      /** far: metres to where it struck. Close by it is all edge; from far away only the low part is left. */
      thunder: function (t, d) {
        var far = Math.max(0, num(d.far, 500)), pan = clamp(num(d.pan, 0), -1, 1), near = 1 - smooth((far - 30) / 150), mid = 1 - smooth((far - 160) / 420);
        if (near > 0.05) { play('zap', t, MIX.zap * near, room.hall, { pan: pan * 0.5, rate: vary(0.05), prio: 2.9 }); play('boom', t + 0.02, MIX.boom * 0.6 * near, room.hall, { rate: 1.05, prio: 2.6 }); duck(t, lerp_(0.75, 0.3, near), 0.35, 0.8); }
        if (mid > 0.05 && near < 0.8) play('crack', t, MIX.crack * 0.38 * mid * (1 - near * 0.6), room.hall, { rate: 0.62 * vary(0.08), pan: pan * 0.8, prio: 2.4 });
        play(far < 420 ? 'roll0' : 'roll1', t + (near > 0.3 ? 0.12 : 0), MIX.roll * lerp_(0.95, 0.34, smooth(far / 1150)), room.hall, { rate: lerp_(1.02, 0.78, smooth(far / 1100)) * vary(0.05), pan: pan * 0.65, prio: 2.5 });
      },
      charged: function (t) { play('zap', t, MIX.zap, room.near, { rate: 1.12, prio: 3 }); play('launch', t + 0.16, MIX.launch * 1.2, room.near, { rate: 1.1, prio: 2.7 }); play('gliss', t + 0.14, MIX.gliss * 0.5, room.hall, { rate: 1.25, prio: 2.6 }); duck(t, 0.25, 0.3, 0.6); },
      /** A street of windows, near ones first. */
      shatter: function (t, d) { var k = clamp(num(d.k, 1), 0, 1); [[0.10, -0.45, 1, 1], [0.24, 0.6, 0.86, 0.75], [0.47, -0.8, 1.16, 0.5], [0.80, 0.35, 0.78, 0.36]].forEach(function (x, i) { if (i < 2 || k > 0.7) play('glass', t + x[0], MIX.glass * 0.62 * k * x[3], room.hall, { pan: x[1], rate: x[2] * vary(0.05), prio: 2.4 - i * 0.1 }); }); },
      alarm: function (t, d) { var p = clamp(num(d.pan, 0), -1, 1), r = 0.9 + 0.25 * rnd(), a = MIX.alarm * (0.5 + 0.5 * num(d.k, 1)); play('alarm', t, a, room.hall, { pan: p, rate: r, prio: 1.1 }); play('alarm', t + 2.55 / r, a * 0.7, room.hall, { pan: p, rate: r, prio: 1 }); },
      whoosh: function (t, d) { var k = clamp(num(d.k, 0.5), 0, 1), big = !!d.big, p = num(d.pan, 0) < 0 ? -1 : 1; movePan(play(big ? 'whooshbig' : 'whoosh', t, MIX.whoosh * (0.22 + 0.78 * k) * (big ? 1.15 : 0.85) * vary(0.2), room.near, { sweep: true, pan: p * 0.4, rate: (0.75 + 0.75 * k) * vary(0.12), prio: 1.3 }), p * 0.35, p * 0.95, t, 0.3); },
      ignite: function (t, d) { play('ignite', t, MIX.ignite, room.near, { rate: vary(0.04), prio: 2.5 }); if (d.water) play('splash', t, MIX.splash * 0.7, room.near, { rate: 0.9 }); duck(t, 0.6, 0.08, 0.25); },
      skid: function (t) { play('skid', t, MIX.skid * (0.5 + 0.5 * smooth(G.v / 200)), room.near, { rate: vary(0.05) * (G.place === 'desert' || G.place === 'mountain' ? 0.85 : 1), pan: G.x * 0.25, prio: 2.2 }); },
      launch: function (t) { play('launch', t, MIX.launch, room.near, { rate: 0.95 + 0.2 * G.k, prio: 2.3 }); },
      smash: function (t, d) {
        var kind = SMASH_LEVEL.hasOwnProperty(d.kind) ? d.kind : 'block';
        play('smash_' + kind, t, MIX.smash * SMASH_LEVEL[kind], room.near, { rate: vary(0.06), pan: clamp(num(d.side, 0), -1, 1) * 0.8, prio: 2.3 });
        duck(t, 0.6, 0.1, 0.2);
      },
      pass: function (t, d) { if (PASS.hasOwnProperty(d.id)) flyby(d.id, num(d.side, 1) < 0 ? -1 : 1, t); },
      stage: function (t, d) {
        var n = Math.floor(num(d.n, G.stage)), level = MIX.stage, i; if (n < 1 || n > 7) return;
        G.stage = n; band.transport.want = n;
        if (barrier || t - lastBreak < 1.5 || t - (recent['entry' + n] || -99) < 6) return; // the barrier is the entrance, and no entrance is repeated at once
        recent['entry' + n] = t;
        if (n === 4) { // engines tear, then calm
          play('boom', t, level * 1.1, room.hall, { rate: 1.2, prio: 2.6 }); play('rise', t, level * 0.8, room.hall, { prio: 2.4 });
          [69, 76, 83, 88].forEach(function (m, i) { bell(t + 1 + i * 0.14, m, 0.3, room.hall, (i - 1.5) * 0.5, 0.8); });
        } else if (n === 5) { // slung round a giant: a heavy sweep from one side to the other
          movePan(play('boom', t, level * 1.3, room.hall, { rate: 0.9, prio: 2.6, pan: -0.8, sweep: true }), -0.9, 0.9, t, 1.6);
          movePan(play('rise', t, level * 0.8, room.hall, { rate: 0.75, prio: 2.4, pan: -0.8, sweep: true }), -1, 1, t, 1.6);
        } else if (n === 6) { // stars run together: scattered notes gathering upward
          for (i = 0; i < 12; i++) bell(t + 1.1 * Math.sqrt(i / 12), ladder([9, 0, 2, 4, 7], 69, i), 0.13 + 0.008 * i, room.hall, (i % 2 ? 1 : -1) * (1 - i / 12), 0.35);
          play('rise', t, level, room.hall, { prio: 2.4 });
        } else {
          play('rise', t, level * 0.9, room.hall, { rate: 1.6, prio: 2.4 }); play('crash', t + 0.72, level * 0.9, room.hall, { prio: 2.4 }); play('slam', t + 0.72, level * 0.9, room.hall, { prio: 2.4 });
        }
        duck(t, 0.7, 0.5, 0.5);
      },
      soundBarrier: function (t, d) { E.barrier(t, { id: 'sound', phase: d.phase, k: d.k }); },
      // A barrier. hush: the world is gone. hit: each has its own voice. k below 1: a small one, soon after a big one.
      barrier: function (t, d) {
        var id = d.id, k = clamp(num(d.k, 1), 0.2, 1), i, full = k > 0.9;
        if (d.phase === 'hush') { if (!full) { duckUntil = 0; duck(t, 0.15, 0.08, 0.1); play('suck', t, 0.4, room.near, { prio: 2.6 }); return; } hushNow(t); return; }
        releaseBarrier(t); lastBreak = t; recent.entry4 = recent.entry6 = t;
        if (!full) { play('crack', t, MIX.crack * 0.5, room.hall, { prio: 2.8 }); play('boom', t, MIX.boom * 0.6, room.hall, { prio: 2.8 }); if (HYMN[id]) play(HYMN[id], t, MIX.hymn * 0.5, room.hall, { prio: 2.6 }); if (!band.transport.on) startMusic(t, 0.02, t + 0.1, G.stage, 0); return; }
        if (id === 'sound') { // two edges, a wall of air, and the whole band on the next beat
          play('crack', t, MIX.crack, room.hall, { prio: 3, pan: -0.2 }); play('crack', t + 0.125, MIX.crack, room.hall, { prio: 3, pan: 0.2, rate: 0.86 }); play('boom', t + 0.02, MIX.boom, room.hall, { prio: 3 }); play('drop', t + 0.02, 0.6, room.dry, { prio: 3, rate: 1.1 });
          play('quake', t + 0.1, MIX.quake, room.hall, { prio: 2.9 }); play(HYMN.sound, t + 0.125, MIX.hymn * 0.8, room.hall, { prio: 2.8 }); thunder(t, 1); G.stage = Math.max(G.stage, 3); landOn(t, 60 / bpmFor(G.p) * 1.5, 3, 8);
        } else if (id === 'orbit') { // no crack at all: a soft floor, open air, and one bell that goes all the way round you
          play('whoomp', t, MIX.whoomp, room.hall, { prio: 3 }); play(HYMN.orbit, t + 0.05, MIX.hymn, room.hall, { prio: 2.9 });
          for (i = 0; i < 4; i++) movePan(bell(t + 0.25 + i * 0.55, [88, 84, 81, 88][i], 0.42 - 0.05 * i, room.hall, 0, 0.8), 0, 0, t, 0.1); orbiting(t + 0.25); G.stage = 4; landOn(t, 1.9, 4, 0);
        } else if (id === 'escape') { // the rope snaps, brass the size of a building, and everything goes up
          thunder(t, 1, 0.9); play('snap', t, MIX.snap, room.hall, { prio: 3 }); play('braam', t + 0.03, MIX.braam, room.hall, { prio: 3 }); play('boom', t + 0.03, MIX.boom, room.hall, { prio: 3, rate: 0.8 }); play('quake', t + 0.1, MIX.quake * 0.9, room.hall, { prio: 2.8, rate: 0.85 }); play('launch', t + 0.12, MIX.launch, room.hall, { rate: 0.5, prio: 2.7 }); play(HYMN.escape, t + 0.6, MIX.hymn * 0.7, room.hall, { prio: 2.7 }); G.stage = Math.max(4, G.stage); landOn(t, 1.3, G.stage, 10);
        } else { // glass swept upward, every voice at once
          thunder(t, 0.8, 1.15); play('gliss', t, MIX.gliss, room.hall, { prio: 3 }); play(HYMN.tenth, t + 0.04, MIX.hymn * 1.1, room.hall, { prio: 3 }); play('drop', t, 0.62, room.dry, { prio: 3, rate: 0.95 }); play('boom', t, MIX.boom * 0.8, room.hall, { prio: 2.9, rate: 1.1 }); play('crash', t, 0.5, room.hall, { prio: 2.7 }); play('quake', t + 0.1, MIX.quake * 0.5, room.hall, { prio: 2.6 }); G.stage = 6; landOn(t, 1.45, 6, 12);
        }
        lastControl = -1;
      },
      // The ages of the Earth: one short sign for each
      age: function (t, d) {
        var i, n = d.n; duck(t, 0.55, 1.2, 1); if (n === 7 || n === 9) bank.want(['roar', 'trumpet'], true); // the animals are close
        if (n === 1) { play('rise', t, 0.4, room.hall, { rate: 1.1, prio: 2.5 }); for (i = 0; i < 7; i++) bell(t + 0.12 * i, ladder([9, 0, 2, 4, 7], 76, i), 0.2, room.hall, (i % 2 ? 1 : -1) * 0.6, 0.35); play('taiko', t + 0.85, 0.5, room.hall, { prio: 2.5 }); }
        else if (n === 2) { play('smash_block', t, 0.4, room.hall, { rate: 0.6, prio: 2.5 }); play('quake', t, MIX.quake * 0.45, room.hall, { rate: 1.3, prio: 2.5 }); for (i = 0; i < 5; i++) play('bird' + i, t + 0.9 + i * 0.32, 0.09, room.hall, { pan: (i % 2 ? 1 : -1) * 0.6, prio: 1 }); }
        else if (n === 3) { play('whoomp', t, 0.9, room.hall, { rate: 0.85, prio: 2.8 }); play('splash', t, 0.5, room.hall, { rate: 0.4, prio: 2.6 }); play('quake', t + 0.2, MIX.quake * 0.7, room.hall, { rate: 0.9, prio: 2.7 }); }
        else if (n === 4) { play('braam', t, MIX.braam, room.hall, { rate: 0.8, prio: 2.9 }); play('quake', t, MIX.quake * 0.9, room.hall, { rate: 0.7, prio: 2.8 }); play(HYMN.escape, t + 0.3, MIX.hymn * 0.7, room.hall, { rate: 0.75, prio: 2.7 }); }
        else if (n === 6) { for (i = 0; i < 6; i++) bell(t + 0.13 * i, ladder([9, 0, 2, 4, 7], 76, 6 - i), 0.17, room.hall, (i % 2 ? 1 : -1) * 0.5, 0.35); }
        else if (n === 7) { play('taiko', t, 0.6, room.hall, { rate: 0.85, prio: 2.5 }); play('taiko', t + 0.34, 0.45, room.hall, { rate: 0.95, prio: 2.5 }); play('rise', t, 0.3, room.hall, { rate: 0.7, prio: 2.4 }); }
        else if (n === 8) { play('whoomp', t, 0.8, room.hall, { rate: 0.7, prio: 2.8 }); play('gliss', t + 0.1, MIX.gliss * 0.55, room.hall, { rate: 0.55, prio: 2.7 }); for (i = 0; i < 5; i++) bell(t + 0.3 + 0.22 * i, [93, 88, 86, 81, 76][i], 0.15, room.hall, rnd() * 1.4 - 0.7, 0.8); }
        else if (n === 9) { play('quake', t, MIX.quake * 0.9, room.hall, { rate: 0.75, prio: 2.8 }); play('smash_block', t + 0.1, 0.35, room.hall, { rate: 0.45, prio: 2.5 }); }
        else if (n === 10) { play('taiko', t, 0.8, room.hall, { rate: 0.75, prio: 2.8 }); play('taiko', t + 0.42, 0.8, room.hall, { rate: 0.7, prio: 2.8 }); play('roar', t + 0.8, 0.55, room.hall, { rate: 0.8, prio: 2.8 }); play('quake', t, MIX.quake * 0.5, room.hall, { rate: 0.8, prio: 2.7 }); }
        else { bell(t, 81, 0.3, room.hall, 0, 0.8); bell(t + 0.5, 76, 0.2, room.hall, 0.2, 0.8); bell(t + 1.2, 69, 0.14, room.hall, -0.2, 0.8); }
      },
      starOut: function (t, d) { bell(t, ladder([9, 0, 4], 72, Math.floor(rnd() * 9)), 0.10 * (1 - 0.6 * num(d.k, 0)), room.hall, rnd() * 1.8 - 0.9, 0.35); },
      // Running back: a clock wound the wrong way, one note lower each time
      rewind: function (t, d) { var i = Math.floor(num(d.l, 0) * 3.2); bell(t, ladder([9, 0, 2, 4, 7], 67, 9 - i % 10), 0.13 * num(d.k, 1), room.hall, i % 2 ? 0.5 : -0.5, 0.3); play('suck', t + 0.16, 0.13, room.near, { rate: 0.7, prio: 1.5 }); },
      roar: function (t, d) { var k = clamp(num(d.k, 0.6), 0.12, 1); play('roar', t, 0.4 + 0.75 * k, room.hall, { rate: 0.94 + rnd() * 0.12, prio: 2.7 }); if (k > 0.8) play('quake', t + 0.05, MIX.quake * 0.35, room.hall, { rate: 1.1, prio: 2.4 }); duck(t, 0.55, 0.9, 0.7); },
      trumpet: function (t, d) { play('trumpet', t, 0.34 + 0.5 * clamp(num(d.k, 0.6), 0, 1), room.hall, { rate: 0.92 + rnd() * 0.16, prio: 2.4 }); },
      bellow: function (t, d) { play('trumpet', t, 0.3 + 0.35 * clamp(num(d.k, 0.6), 0, 1), room.hall, { rate: 0.36 + rnd() * 0.07, prio: 2.2 }); },
      chirp: function (t, d) { play('trumpet', t, 0.07 + 0.08 * clamp(num(d.k, 0.6), 0, 1), room.near, { rate: 3.0 + rnd() * 0.9, prio: 1.2 }); play('trumpet', t + 0.13, 0.07, room.near, { rate: 3.7 + rnd() * 0.8, prio: 1.1 }); },
      impact65: function (t) { play('boom', t, MIX.boom, room.hall, { rate: 0.6, prio: 3 }); play('drop', t, 0.6, room.dry, { rate: 0.7, prio: 3 }); play('quake', t + 0.1, MIX.quake, room.hall, { rate: 0.6, prio: 3 }); play('braam', t + 0.5, MIX.braam * 0.9, room.hall, { rate: 0.7, prio: 2.9 }); duck(t, 0.25, 3, 2); },
      well: function (t, d) { // over the edge: the sound goes first
        if (d.phase === 'in') { play('suck', t, 0.6, room.near, { rate: 0.32, prio: 3 }); play('braam', t + 0.25, MIX.braam, room.hall, { rate: 0.5, prio: 3 }); play('quake', t + 0.2, MIX.quake * 0.8, room.hall, { rate: 0.5, prio: 2.9 }); play('gliss', t + 1.6, MIX.gliss * 0.5, room.hall, { rate: 0.35, prio: 2.7 }); duck(t, 0.08, 4.4, 0.6); return; }
        play('boom', t, MIX.boom, room.hall, { rate: 0.8, prio: 3 }); play('whoomp', t, 0.9, room.hall, { rate: 1.1, prio: 2.9 }); play('gliss', t + 0.05, MIX.gliss, room.hall, { rate: 1.2, prio: 2.8 });
      },
      door: function (t, d) {
        var i; if (d.phase === 'place') { play('taiko', t, 0.6, room.hall, { rate: 0.8, prio: 2.6 }); for (i = 0; i < 4; i++) bell(t + 0.12 + i * 0.09, (d.n ? [76, 81, 83, 88] : [69, 72, 76, 81])[i], 0.2, room.hall, i % 2 ? 0.5 : -0.5, 0.7); return; }
        play('suck', t, 0.55, room.near, { rate: 0.5, prio: 2.9 }); play('whoomp', t + 0.32, 0.9, room.hall, { rate: d.back ? 0.8 : 1.15, prio: 2.9 }); play('gliss', t + 0.3, MIX.gliss * 0.7, room.hall, { rate: d.back ? 0.6 : 1.1, prio: 2.7 }); duck(t, 0.25, 0.7, 0.5);
      },
      pulse: function (t) { play('heart', t, MIX.heart * 0.7, room.near, { prio: 2.2 }); },
      // Breaking light at the end of time: nothing at all, and then everything
      genesis: function (t, d) {
        if (d.phase === 'void') { hushNow(t); return; }
        releaseBarrier(t); lastBreak = t; G.dark = 0; play('boom', t, MIX.boom, room.hall, { rate: 0.7, prio: 3 }); play('drop', t, 0.68, room.dry, { rate: 0.85, prio: 3 }); play('quake', t, MIX.quake, room.hall, { rate: 0.75, prio: 3 }); play('crash', t, 0.6, room.hall, { rate: 0.8, prio: 3 }); play(HYMN.dawn, t + 0.02, MIX.hymn * 1.35, room.hall, { prio: 3 }); play('gliss', t + 0.1, MIX.gliss, room.hall, { rate: 0.75, prio: 3 }); play('gliss', t + 1.3, MIX.gliss * 0.7, room.hall, { prio: 2.8 }); play('quake', t + 2.4, MIX.quake * 0.5, room.hall, { rate: 1.1, prio: 2.5 });
        G.stage = 5; landOn(t, 3.4, 6, 16); lastControl = -1;
      },
      // The falling star: a far bell, a warning, the leap, the silence, and a mountain coming apart
      star: function (t, d) {
        var i, p = d.phase; if (barrier && p !== 'crack' && p !== 'burst') return;
        if (p === 'appear') { bell(t, 88, 0.3, room.hall, 0.2, 0.8); bell(t + 0.4, 93, 0.24, room.hall, -0.3, 0.8); play('whoomp', t + 0.2, 0.35, room.hall, { rate: 0.8, prio: 2.4 }); }
        else if (p === 'near') { play('braam', t, MIX.braam * 0.8, room.hall, { rate: 0.9, prio: 2.9 }); play('quake', t + 0.1, MIX.quake * 0.7, room.hall, { prio: 2.7 }); duck(t, 0.4, 1.2, 0.8); }
        else if (p === 'lock') { play('suck', t, 0.4, room.near, { prio: 2.8 }); play('boom', t + 0.08, MIX.boom * 0.8, room.hall, { rate: 1.15, prio: 2.9 }); play('launch', t + 0.08, MIX.launch * 1.2, room.hall, { rate: 0.7, prio: 2.8 }); play('rise', t + 0.5, 0.6, room.hall, { rate: 0.45, prio: 2.8 }); duck(t, 0.55, 1.6, 0.6); }
        else if (p === 'freeze') { hushNow(t); play('slam', t, MIX.slam * 0.6, heart, { rate: 0.7, prio: 3 }); }
        else if (p === 'crack') { barrierAt = t; play('crackrun', t, MIX.crackrun, heart, { rate: 0.95, prio: 3 }); }
        else if (p === 'burst') {
          releaseBarrier(t); lastBreak = t; play('crack', t, MIX.crack, room.hall, { prio: 3 }); play('boom', t, MIX.boom, room.hall, { rate: 0.75, prio: 3 }); play('drop', t, 0.62, room.dry, { prio: 3, rate: 0.9 }); play('quake', t + 0.05, MIX.quake, room.hall, { rate: 0.8, prio: 3 }); play('smash_block', t + 0.03, MIX.smash, room.hall, { rate: 0.55, prio: 2.9 }); play(HYMN.star, t + 0.5, MIX.hymn * 1.1, room.hall, { prio: 3 }); play('gliss', t + 1.1, MIX.gliss * 0.6, room.hall, { rate: 0.8, prio: 2.7 }); play('quake', t + 2.6, MIX.quake * 0.5, room.hall, { rate: 1.2, prio: 2.4 });
          G.stage = Math.max(3, G.stage); landOn(t, 2.4, 3, 12);
        } else if (p === 'shower') { play('whoomp', t, 0.8, room.hall, { rate: 0.9, prio: 2.8 }); play('gliss', t + 0.3, MIX.gliss * 0.8, room.hall, { rate: 0.7, prio: 2.8 }); play('quake', t + 0.3, MIX.quake * 0.35, room.hall, { rate: 1.1, prio: 2.5 }); for (i = 0; i < 9; i++) bell(t + 1.6 + i * 0.75 + rnd() * 0.4, ladder([9, 0, 2, 4, 7], 76, Math.floor(rnd() * 9)), 0.16, room.hall, rnd() * 1.6 - 0.8, 0.8); duck(t, 0.4, 2, 1.5); }
        if (p === 'freeze' || p === 'burst') lastControl = -1;
      },
      impact: function (t, d) {
        var k = clamp(num(d.k, 0.5), 0, 1.6), q = Math.min(1, k); if (barrier) return;
        play('slam', t, MIX.slam * (0.6 + 0.5 * q), room.near, { rate: 1.05 - 0.3 * q, prio: 2.7 }); play('boom', t, MIX.boom * (0.35 + 0.65 * q), room.hall, { rate: 1.25 - 0.4 * q, prio: 2.8 }); if (d.water) play('splash', t, MIX.splash * 1.4, room.hall, { rate: 0.7, prio: 2.7 }); else play('smash_block', t + 0.02, MIX.smash * (0.4 + 0.5 * q), room.near, { rate: 0.8, prio: 2.5 });
        if (k > 0.55) { play('quake', t + 0.05, MIX.quake * 0.8 * q, room.hall, { rate: 1.15 - 0.2 * q, prio: 2.7 }); play('taiko', t, 0.7, room.hall, { rate: 0.75, prio: 2.6 }); thunder(t, 0.6 * q); } duck(t, lerp_(0.6, 0.25, q), 0.2 + 0.5 * q, 0.5);
      },
      lightBarrier: function (t, d) {
        var i;
        if (d.phase === 'drain') setBarrier('drain', t);
        else if (d.phase === 'hold') { hushNow(t); play('heart', t + 0.32, MIX.heart, heart, { prio: 3 }); }
        else if (d.phase === 'foot') { barrierAt = t; play('crackrun', t, MIX.crackrun, heart, { prio: 3 }); }
        else if (d.phase === 'break') {
          releaseBarrier(t); lastBreak = t; G.stage = 7;
          for (i = 0; i < voices.length; i++) stop(voices[i], t, 0.02);
          play('crack', t, MIX.crack, room.hall, { prio: 3 });
          play('glass', t, MIX.glass, room.hall, { prio: 3 });
          play('boom', t, MIX.boom, room.hall, { prio: 3, rate: 0.8 }); play('quake', t + 0.05, MIX.quake, room.hall, { prio: 3, rate: 0.8 }); play('braam', t, MIX.braam * 0.7, room.hall, { prio: 3, rate: 0.84 }); play('glass', t + 0.4, MIX.glass * 0.5, room.hall, { prio: 2.6, rate: 0.62 });
          play('drop', t + 0.01, MIX.drop, room.dry, { prio: 3 });
          play('crash', t, 0.6, room.hall, { prio: 3, rate: 0.8 });
          thunder(t, 1, 0.8); duckUntil = 0; duck(t, 1, 0.01, 0.01);
          startMusic(t, 0.008, t + 0.008, 7, 2); band.crash();
        }
        lastControl = -1;
      },
      // Things to do. All tuned to the music: A minor and C major.
      shard: function (t, d) { var up = Math.floor(num(d.n, 0)) % 3; [[76, 79, 84, 88], [79, 84, 88, 91], [81, 84, 88, 93]][up].forEach(function (m, i) { bell(t + i * 0.06, m, 0.34 - 0.03 * i, room.hall, (i - 1.5) * 0.35, 0.35); }); play('crest', t, 0.22, room.hall, { rate: 1.5, prio: 2.2 }); duck(t, 0.8, 0.12, 0.3); },
      gate: function (t, d) { var m = ladder([9, 0, 2, 4, 7], 69, clamp(Math.floor(num(d.n, 1)), 0, 9)); bell(t, m, 0.36, room.hall, 0, 0.35); bell(t + 0.05, m + 12 > 96 ? m : m + 12, 0.16, room.hall, 0, 0.35); play('lift', t, 0.3, room.near, { rate: 1.3, prio: 2.1 }); },
      race: function (t) { [69, 76, 81].forEach(function (m, i) { bell(t + i * 0.08, m, 0.34, room.hall, 0, 0.35); }); play('slam', t + 0.16, MIX.slam * 0.6, room.near, { rate: 1.3, prio: 2.4 }); },
      feat: function (t) { [69, 72, 76, 81, 84].forEach(function (m, i) { bell(t + i * 0.085, m, 0.34, room.hall, (i - 2) * 0.3, 0.8); }); play('crash', t + 0.34, 0.32, room.hall, { prio: 2.4 }); duck(t, 0.65, 0.5, 0.5); },
      medal: function (t, d) { var m = Math.floor(num(d.m, 3)), n = m === 0 ? [72, 76, 79, 84, 88, 91] : m === 1 ? [72, 76, 79, 84] : m === 2 ? [69, 72, 76] : [69, 72]; n.forEach(function (x, i) { bell(t + i * 0.09, x, 0.36, room.hall, (i - n.length / 2) * 0.25, 0.8); }); if (m < 3) play('crash', t + n.length * 0.09, 0.3 + 0.1 * (2 - m), room.hall, { prio: 2.5 }); play('slam', t + (m < 3 ? n.length * 0.09 : 0), MIX.slam * 0.7, room.near, { prio: 2.4 }); duck(t, 0.55, 0.7, 0.6); },
      whirl: function (t) { play('rise', t, 0.5, room.hall, { rate: 0.7, prio: 2.5 }); play('launch', t + 0.3, MIX.launch, room.hall, { rate: 0.6, prio: 2.4 }); play('boom', t + 0.5, 0.4, room.hall, { rate: 1.3, prio: 2.4 }); duck(t, 0.65, 0.7, 0.6); },
      focus: function (t, d) { if (d.on) play('suck', t, 0.3, room.near, { rate: 1.5, prio: 2.3 }); else play('lift', t, 0.35, room.near, { rate: 0.7, prio: 2.2 }); },
      // The island opens onto the whole Earth: the floor drops an octave, and every voice there is comes in over it
      widen: function (t) {
        play('braam', t + 0.05, MIX.braam * 0.75, room.hall, { rate: 0.8, prio: 2.9 }); play('drop', t, 0.55, room.dry, { rate: 0.8, prio: 2.9 }); play(HYMN.world, t + 0.35, MIX.hymn * 1.25, room.hall, { prio: 3 }); play('gliss', t + 0.5, MIX.gliss * 0.5, room.hall, { rate: 0.8, prio: 2.6 });
        [0.35, 0.95, 1.45, 1.7].forEach(function (x, i) { play('taiko', t + x, 0.5 + 0.08 * i, room.hall, { rate: 0.7 + 0.06 * i, pan: i % 2 ? 0.4 : -0.4, prio: 2.7 }); }); call(t + 1.1, 0.24, 0, 0.2); G.stage = 4; landOn(t, 1.9, 4, 8);
      },
      // The road between worlds. No air out there, so no wind: only music, and what your own feet strike out of the light
      voyage: function (t, d) {
        if (d.phase !== 'space') return; play('whoomp', t, MIX.whoomp, room.hall, { rate: 0.8, prio: 3 }); play(HYMN.road, t, MIX.hymn * 1.2, room.hall, { prio: 3 }); play('drop', t, 0.5, room.dry, { rate: 0.9, prio: 2.8 }); orbiting(t + 0.2);
        for (var i = 0; i < 10; i++) bell(t + 0.15 + i * 0.075, ladder([9, 0, 2, 4, 7], 69, i), 0.10 + 0.012 * i, room.hall, (i % 2 ? 1 : -1) * (0.9 - i * 0.08), 0.35); G.stage = 5; landOn(t, 60 / bpmFor(G.p) * 2, 5, 12);
      },
      mote: function (t, d) { // one more step up the scale for every one you catch in a row
        var n = clamp(Math.floor(num(d.n, 1)) - 1, 0, 40), m = ladder([9, 0, 2, 4, 7], 69, n < 10 ? n : 5 + (n - 5) % 5); bell(t, m, 0.3, room.hall, G.x * 0.4, 0.35); if (n % 5 === 4) { bell(t + 0.07, 91, 0.16, room.hall, -0.4, 0.8); play('lift', t, 0.3, room.near, { rate: 1.2 + 0.02 * Math.min(n, 20), prio: 2 }); }
      },
      // The story: a call when you stand still, a page turned, and the end of it
      saga: function (t, d) {
        if (d.kind === 'call') { call(t, 0.13, num(d.x, 0) * 0.8, 0.21); return; }
        if (d.kind === 'home') { call(t + 0.35, 0.3, 0, 0.42); play('rise', t + 1.5, 0.4, room.hall, { prio: 2.6 }); play(HYMN.dawn, t + 2.6, MIX.hymn * 1.3, room.hall, { prio: 3 }); play('boom', t + 2.6, MIX.boom * 0.8, room.hall, { rate: 0.8, prio: 3 }); play('gliss', t + 2.65, MIX.gliss * 0.7, room.hall, { prio: 2.8 }); call(t + 3.2, 0.34, 0, 0.3); landOn(t, 5.2, 2, 16); return; }
        play(HYMN.page, t, MIX.hymn * 0.85, room.hall, { prio: 2.7 }); play('taiko', t, 0.6, room.hall, { rate: 0.8, prio: 2.6 }); play('taiko', t + 0.34, 0.5, room.hall, { rate: 0.95, prio: 2.5 }); call(t + 0.12, 0.3, 0, 0.14); play('crash', t + 0.34, 0.26, room.hall, { prio: 2.4 }); duck(t, 0.5, 0.9, 0.7);
      },
      depart: function (t, d) { if (d.long) { play('braam', t + 0.16, MIX.braam * 0.7, room.hall, { rate: 0.8, prio: 2.9 }); play('quake', t + 0.1, MIX.quake * 0.9, room.hall, { rate: 0.9, prio: 2.8 }); thunder(t + 0.16, 0.8); } play('suck', t, 0.45, room.near, { rate: 0.8, prio: 2.8 }); play('boom', t + 0.16, MIX.boom * 0.8, room.hall, { rate: 1.05, prio: 3 }); play('rise', t + 0.1, 0.5, room.hall, { rate: 0.6, prio: 2.7 }); play('launch', t + 0.16, MIX.launch, room.hall, { rate: 0.55, prio: 2.7 }); duck(t, 0.4, 1.3, 0.8); },
      arrive: function (t, d) { if (d.long) { play(HYMN.open, t + 0.1, MIX.hymn, room.hall, { rate: { moon: 0.75, mars: 0.667, well: 0.5 }[d.world] || 1, prio: 2.9 }); play('quake', t + 0.2, MIX.quake * 0.5, room.hall, { rate: 1.2, prio: 2.5 }); } play('crest', t, 0.4, room.hall, { rate: 0.6, prio: 2.7 }); [57 + 12, 64 + 12, 71 + 12, 76 + 12].forEach(function (m, i) { bell(t + 0.15 + i * 0.3, m, 0.26, room.hall, (i - 1.5) * 0.5, 0.8); }); play('boom', t + 1.7, 0.5, room.hall, { rate: 0.85, prio: 2.7 }); duck(t, 0.5, 1.6, 0.9); },
      ui: function (t, d) {
        var k = d.kind, notes = k === 'select' ? [76, 81] : k === 'pause' ? [76, 69] : k === 'resume' ? [69, 76] : [76], small = k === 'move' || !k;
        for (var i = 0; i < notes.length; i++) play('bell:' + notes[i] + (small ? ':0.03' : ':0.09') + ':2:0.7', t + i * 0.07, MIX.ui * (small ? 0.9 : 1), ui, { prio: 3 });
      }
    };

    // --- engine interface --------------------------------------------------------------------------------
    function readState(s, now) {
      if (!s || typeof s !== 'object') return;
      if (s.mode === 'menu' || s.mode === 'run') G.mode = s.mode;
      G.k = clamp(num(s.k, typeof s.p === 'number' ? s.p / P_LIGHT : G.k), 0, 1);
      G.p = clamp(num(s.p, num(s.k, G.k) * P_LIGHT), 0, 5000);
      G.v = Math.max(0, num(s.v, G.v)); G.stage = clamp(Math.round(num(s.stage, G.stage)), 1, 7); G.x = clamp(num(s.x, 0), -1, 1);
      G.airborne = !!s.airborne; G.sliding = !!s.sliding; G.timeScale = num(s.timeScale, 1);
      G.brake = clamp(num(s.brake, 0), 0, 1); G.water = !!s.water; G.climb = !!s.climb; G.height = Math.max(0, num(s.height, 0)); G.air = clamp(num(s.air, 1), 0, 1); G.night = clamp(num(s.night, 0), 0, 1);
      G.build = clamp(Math.max(num(s.build, 0), num(s.charge, 0)), 0, 1); G.star = clamp(num(s.star, 0), 0, 1); G.dark = clamp(num(s.dark, 0), 0, 1); G.rain = clamp(num(s.rain, 0), 0, 1); G.gale = clamp(num(s.gale, 0), 0, 1); G.menace = clamp(num(s.menace, 0), 0, 1); G.hum = clamp(num(s.hum, 0), 0, 0.2); G.bar = num(s.charge, 0) > num(s.build, 0) ? 5 : num(s.bar, 0);
      G.place = typeof s.place === 'string' && PLACES.hasOwnProperty(s.place) ? s.place : 'meadow';
      if (typeof s.accel === 'boolean') { knowsAccel = true; if (barrier !== 'hold') press(s.accel && G.mode === 'run', now); }
      if (!G.airborne && now - airFrom > 0.3) airFrom = -99;
      var T = band.transport;
      if (G.mode === 'run' && T.stage === 0) startMusic(now, 0.03, now + 0.05, G.stage, 0); // started without a start event
      else if (G.mode === 'menu' && T.stage !== 0) { if (barrier) releaseBarrier(now, 0.1); startMusic(now, 0.15, now + 0.3, 0, 0); }
    }

    return {
      update: function (dt, s) {
        var now = ctx.currentTime, gap = lastUpdate < 0 ? 0 : now - lastUpdate; lastUpdate = now;
        readState(s, now);
        if (now - lastControl >= 0.024 || lastControl < 0 || now < lastControl) { lastControl = now; control(now); sweepUp(now); }
        if (paused) return;
        // Work further ahead when frames are slow, and come back slowly when they are not
        ahead = gap > 0 && gap < 1 ? clamp(Math.max(ahead * 0.999, gap * 2.2 + 0.06), 0.18, 0.4) : ahead;
        if (barrier !== 'hold') music.run(now, ahead, 2);
        if (bed.active() && barrier !== 'hold') under.run(now, ahead, 2); else under.frame = -1;
      },
      event: function (name, data) {
        if (typeof name !== 'string' || !E.hasOwnProperty(name)) return;
        if (paused && !/^(ui|start|soundBarrier|lightBarrier|barrier|star|genesis)$/.test(name)) return; // these change what plays next
        var now = ctx.currentTime, gap = LIMIT[name], d = data && typeof data === 'object' ? data : NONE;
        // Each kind of overtaking has its own limit, so two different things can pass together
        var key = name === 'pass' ? 'pass_' + d.id : name;
        if (gap && recent[key] !== undefined && now - recent[key] < (name === 'pass' ? 0.4 : gap)) return;
        if (barrier === 'hold' && !/^(lightBarrier|barrier|star|genesis|start|ui|stage|menace)$/.test(name)) return; // silence means silence
        recent[key] = now;
        E[name](now + 0.003, d);
        if (lastControl < 0) { lastControl = now; control(now); }
      },
      beat: function (late) { return band.beat(ctx.currentTime - (late || 0)); },
      setPaused: function (on) {
        on = !!on; if (on === paused) return; paused = on;
        var now = ctx.currentTime;
        pauseGate.gain.cancelScheduledValues(now); pauseGate.gain.setTargetAtTime(on ? 0 : 1, now, on ? 0.035 : 0.07); lastUpdate = -1;
      },
      setOutput: function (level, tc) { var now = ctx.currentTime; master.gain.cancelScheduledValues(now); master.gain.setTargetAtTime(level, now, tc || 0.02); },
      /** For devices that cannot keep up. 1: no reverb, chorus or echo, and fewer notes. 2: also no second loops. There is no way back. */
      lighten: function (level) {
        if (level <= lite) return; lite = band.lite = level;
        if (reverb) { reverbIn.disconnect(); sides.disconnect(); reverb = null; }
        if (level > 1) { S.scrape.to(0, ctx.currentTime); for (var k in PLACES) PLACES[k] = 0; }
      },
      stats: function () {
        var T = band.transport;
        return { effects: voices.length, notes: band.voices(), created: created, removed: removed, stolen: stolen + band.stolen, skipped: band.skipped, played: band.played, bpm: T.bpm, stage: T.stage, section: T.section, step: T.step,
          variation: T.variation, barrier: barrier, on: T.on, accel: G.accel, slow: G.slow, riser: bed.position(), gaps: music.gaps, lite: lite, pending: bank.pending() };
      },
      /** For tests: hear one layer or part at a time. */
      parts: { band: band, layer: band.layer, bed: bed, musicDuck: musicDuck, ambMuffle: ambMuffle, worldGate: worldGate, slews: S, places: places, mix: MIX }
    };
  }

  // ---------------------------------------------------------------------------------------------
  // 5. Public API. Owns the real context. Every method is safe at any time.
  // ---------------------------------------------------------------------------------------------

  var ctx = null, engine = null, failed = false;
  var muted = false, paused = false, hidden = false, listening = false;
  var suspendTimer = 0, startedAt = 0, listed = false, opening = false, begun = false;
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

  /**
   * Prepare samples in idle moments, from the title screen onwards: about 4 ms at a time at most, and less when the browser says
   * that less is free. Any sample can stop halfway, so slow devices take longer but never stutter.
   */
  var SLICE = 4;
  function prepare(deadline) {
    if (!listed) { listed = true; bank.want(FIRST.concat(START_BELLS)); }
    else if (listed === true) { listed = 'all'; later(); return; }
    else if (listed === 'all') { if (!shop(deadline)) { later(); return; } listed = 'done'; }
    var free = deadline && !deadline.didTimeout && deadline.timeRemaining ? deadline.timeRemaining() - 1 : 2;
    if (rehearsal < 8 && listed === 'done' && !engine && bank.data(FIRST[FIRST.length - 1])) { rehearse(); later(); return; }
    if (bank.buildFor(clamp(free, 1, SLICE)) || listed !== 'done') later();
  }
  var working = false, step = safe(function (deadline) { working = false; prepare(deadline); });
  bank.onNeed = later;
  function later() { if (working) return; working = true; if (root.requestIdleCallback) root.requestIdleCallback(step, { timeout: 100 }); else root.setTimeout(step, 16); }

  /** Run the band into thin air for a few blocks and wrap the first effects, so the first real frame of music is not the slowest. */
  var rehearsal = 0, dummy = null, spare = null;
  function rehearse() {
    if (!dummy) { dummy = new Band(48000, { mode: 'run', p: 20, k: 0.1, v: 60, accel: 1 }); dummy.levels(1); dummy.restart(0, 1, 0); spare = [new Float32Array(BLOCK), new Float32Array(BLOCK), new Float32Array(BLOCK)]; }
    dummy.render(spare[0], spare[1], spare[2], BLOCK, 0); dummy.control(0.04);
    if (root.AudioBuffer) FIRST.concat(START_BELLS).slice(rehearsal * 2, rehearsal * 2 + 2).forEach(function (n) { try { bank.buffer(n, null); } catch (e) { /* made later instead */ } });
    if (++rehearsal === 8) dummy = spare = null;
  }

  /** Write the full list, one stage a call. True when it is complete. */
  var shopAt = 0;
  function shop() { bank.want(shoppingList(shopAt)); return ++shopAt > 8; }

  /**
   * Safety net. If the audio clock falls behind real time, the device cannot keep up, so give it less to do, for good.
   * Only counts while sound is really running and frames are arriving: a pause, a hidden tab or a long frame starts the count again.
   */
  var watch = { wall: 0, audio: 0, last: 0, bad: 0, level: 0 };
  function keepUp() {
    var t = clock() / 1000, a = ctx.currentTime, w = watch;
    if (ctx.state !== 'running' || hidden || paused || !w.last || t - w.last > 0.3 || a < w.audio) { w.wall = t; w.audio = a; w.bad = 0; w.last = ctx.state === 'running' && !hidden && !paused ? t : 0; return; }
    w.last = t;
    if (t - w.wall < 3) return;
    w.bad = (t - w.wall) - (a - w.audio) > 0.24 ? w.bad + 1 : 0; // 8% behind over three seconds
    w.wall = t; w.audio = a;
    if (w.bad >= 2 && w.level < 2) { w.bad = 0; engine.lighten(++w.level); }
  }

  /** The rest of init, a moment later. If the run has already begun, begin the music now. */
  function open() {
    if (engine) return;
    engine = createEngine(ctx); applyOutput(0.005);
    if (paused) { engine.setPaused(true); sleepSoon(400); }
    if (begun) root.setTimeout(safe(function () { engine.event('start'); }), 25);
  }

  OL.audio = {
    init: safe(function () {
      if (engine) { if (wantRunning()) wake(); return; }
      var Ctx = root.AudioContext || root.webkitAudioContext; if (!Ctx) return;
      if (!ctx) { try { ctx = new Ctx({ latencyHint: 'interactive', sampleRate: 48000 }); } catch (e) { ctx = new Ctx(); } } // samples are made at 48 kHz
      listen(); wake();
      // Opening the device and building the graph are each most of a frame on a slow phone, so they take turns
      if (!opening) { opening = true; root.setTimeout(safe(open), 25); }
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
    update: safe(function (dt, s) { if (engine) { engine.update(dt, s); keepUp(); } }),
    event: safe(function (name, data) {
      if (!engine) { if (opening && name === 'start') begun = true; return; }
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
    _hymn: HYMN,
    _everything: function () { var i, l = []; for (i = 0; i <= 8; i++) l = l.concat(shoppingList(i)); return l; },
    _data: { CHORDS: CHORDS, STAGES: STAGES, HOOK: HOOK, BRIDGE: BRIDGE, CLIMB_CHORDS: CLIMB_CHORDS, VARIATIONS: VARIATIONS, BASS: BASS, ARPS: ARPS, LEVELS: LEVELS, ladder: ladder },
    _debug: function () { return { context: ctx, engine: engine, stats: engine ? engine.stats() : null, paused: paused, hidden: hidden }; }
  };

  if (typeof document !== 'undefined') setTimeout(later, 100);

  /** Before there is sound, beats still tick so that effects can pulse. */
  function idle() {
    if (!startedAt) startedAt = clock();
    var beats = (clock() - startedAt) / 1000 * BPM_MIN / 60;
    idleBeat.phase = beats % 1; idleBeat.bar = beats / 4 % 1; idleBeat.bpm = BPM_MIN;
    return idleBeat;
  }
})();
