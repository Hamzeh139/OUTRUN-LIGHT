/* Outrun Light: rules of the game. Pure: no DOM, no Three.js. Also loads in Node. */
(function (root) {
  'use strict';
  var OL = root.OL = root.OL || {};

  // ---------------------------------------------------------------- constants
  var LIGHT = 1079252849;            // km/h
  var MACH = 1235;                   // km/h
  var LANE_W = 2.4;                  // world units between lane centres
  var JUMP_H = 1.95;                 // peak height of a jump
  var LOW_TOP = 0.95;                // top of a low obstacle
  var HIGH_BOTTOM = 1.2;             // underside of a high obstacle
  var STAND_H = 1.9, SLIDE_H = 0.9;
  var HIT_X = 1.05;                  // sideways overlap that counts as a hit (forgiving)
  var BUFFER = 0.12;
  var STEP = 1 / 120;
  var FIRST_ROW_T = 3;
  var VIEW_D = 60;
  var DEPTH = { low: 0.45, high: 0.45, block: 1.5, sweep: 0.9 }; // half depth, including the runner

  // `pre` and `post` are the obstacle-free seconds around each stage change (room for the set pieces).
  var STAGES = [
    { name: 'Park', kmh: 10, pre: 0, post: 0 },
    { name: 'City', kmh: 120, pre: 0, post: 1.2 },
    { name: 'Desert', kmh: 1235, pre: 1.5, post: 2.0 },
    { name: 'Orbit', kmh: 28000, pre: 0.4, post: 3.0 },
    { name: 'Planets', kmh: 700000, pre: 0.4, post: 3.0 },
    { name: 'Starbow', kmh: 107925285, pre: 0.4, post: 2.6 },
    { name: 'Beyond light', kmh: LIGHT, pre: 2.4, post: 2.4 }
  ];

  // Real speeds. `side` is which side of the track it appears on, `id` is its sound.
  var THINGS = [
    { key: 'cyclist', name: 'Cyclist', kmh: 25, side: 1 },
    { key: 'sprinter', name: 'Fastest human sprint', kmh: 44.7, side: -1 },
    { key: 'cheetah', name: 'Cheetah', kmh: 105, side: 1 },
    { key: 'train', name: 'Bullet train', kmh: 320, side: -1 },
    { key: 'f1', name: 'Formula 1 car', kmh: 372, side: 1 },
    { key: 'airliner', name: 'Airliner', kmh: 900, side: -1 },
    { key: 'sound', name: 'Sound', kmh: 1235, side: 1 },
    { key: 'sr71', name: 'Fastest jet, SR-71', kmh: 3530, side: 1 },
    { key: 'station', name: 'Space station', kmh: 27600, side: -1 },
    { key: 'escape', name: 'Escaping Earth’s gravity', kmh: 40270, side: 1 },
    { key: 'probe', name: 'Parker Solar Probe', kmh: 692000, side: -1 },
    { key: 'solarwind', name: 'Solar wind', kmh: 1600000, side: 1 },
    { key: 'star', id: 'solarwind', name: 'Runaway star S5-HVS1', kmh: 6300000, side: -1 },
    { key: 'supernova', id: 'solarwind', name: 'Supernova blast (about)', kmh: 36000000, side: 1 },
    { key: 'lightning', name: 'Lightning bolt (about)', kmh: 360000000, side: -1 },
    { key: 'light', name: 'Light', kmh: LIGHT, side: 1 },
    { key: null, name: '10 × light', kmh: LIGHT * 10, side: 1 },
    { key: null, name: '100 × light', kmh: LIGHT * 100, side: -1 },
    { key: null, name: '1,000 × light', kmh: LIGHT * 1e3, side: 1 },
    { key: null, name: '10,000 × light', kmh: LIGHT * 1e4, side: -1 },
    { key: null, name: '1 million × light', kmh: LIGHT * 1e6, side: 1 }
  ];

  // ----------------------------------------------------------------- formulas
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }

  function decades(p) { return 0.045 * p + 0.000057 * p * p; }
  function speed(p) { return 10 * Math.pow(10, decades(p)); }
  function world(p) { return Math.min(220, 10 + 20 * decades(p)); }
  function gap(p) { return Math.max(0.55, 1.35 - 0.0053 * p); }
  function chargeFor(kmh) { // inverse of speed()
    var L = Math.log(kmh / 10) / Math.LN10;
    return (-0.045 + Math.sqrt(0.045 * 0.045 + 4 * 0.000057 * L)) / (2 * 0.000057);
  }
  // The one 0..1 value that drives every speed effect. Keeps creeping up past light.
  function intensity(p) {
    return p < 150 ? 0.86 * p / 150 : 0.86 + 0.14 * (1 - Math.exp(-(p - 150) / 45));
  }
  function laneTime(p) { return lerp(0.16, 0.09, clamp(p / 150, 0, 1)); }
  function jumpTime(p) { return lerp(0.55, 0.42, clamp(p / 150, 0, 1)); }
  function slideTime(p) { return lerp(0.5, 0.38, clamp(p / 150, 0, 1)); }

  // Distances ahead are drawn log-compressed. Near the runner 1 unit is 1 unit; far away it
  // squeezes, so a row 1.8 s out at 220 u/s is still big enough on screen to read.
  function viewZ(d) { return d > 0 ? VIEW_D * Math.log(1 + d / VIEW_D) : d; }

  STAGES.forEach(function (s, i) { s.p = i ? chargeFor(s.kmh) : 0; });
  THINGS.forEach(function (t) { t.p = chargeFor(t.kmh); });

  function stageAt(p) {
    for (var i = STAGES.length - 1; i > 0; i--) if (p >= STAGES[i].p) return i;
    return 0;
  }

  // --------------------------------------------------------------- formatting
  function commas(n) { return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function floorTo(x, d) { var k = Math.pow(10, d); return (Math.floor(x * k + 1e-7) / k).toFixed(d); }
  function big(n) {
    if (n >= 1e15) return n.toExponential(1).replace('e+', 'e');
    if (n >= 1e12) return floorTo(n / 1e12, 1) + ' trillion';
    if (n >= 1e9) return floorTo(n / 1e9, 1) + ' billion';
    if (n >= 1e6) return floorTo(n / 1e6, 1) + ' million';
    return commas(n);
  }
  // sound: the local speed of sound in km/h. 0 where there is no air, so there is no Mach number either.
  function formatSpeed(v, sound) {
    var mach = sound === undefined ? MACH : sound;
    if (v < (mach || 28000)) return { num: v < 100 ? floorTo(v, 1) : commas(v), unit: 'km/h' };
    if (v < 28000) return { num: floorTo(v / mach, v < mach * 10 ? 2 : 1), unit: 'Mach' };
    if (v < LIGHT * 0.01) {
      var k = v / 3600;
      return { num: k < 100 ? floorTo(k, 1) : commas(k), unit: 'km/s' };
    }
    if (v < LIGHT) return { num: floorTo(v / LIGHT * 100, v < LIGHT * 0.1 ? 2 : 1), unit: '% of light' };
    var x = v / LIGHT;
    return { num: x < 10 ? floorTo(x, 2) : x < 100 ? floorTo(x, 1) : big(x), unit: '× light' };
  }
  function speedText(v) {
    var f = formatSpeed(v);
    return f.unit === 'Mach' ? 'Mach ' + f.num : f.unit === '% of light' ? f.num + '% of light' : f.num + ' ' + f.unit;
  }
  function plainSpeed(v) { return (v < 100 ? String(Math.round(v * 10) / 10) : big(v)) + ' km/h'; }
  function formatDistance(km) {
    if (km < 1) return commas(km * 1000) + ' m';
    if (km < 100) return floorTo(km, 1) + ' km';
    if (km >= 9.4607e11) { var ly = km / 9.4607e12; return (ly < 100 ? floorTo(ly, 1) : big(ly)) + ' light years'; }
    return big(km) + ' km';
  }
  function formatTime(s) {
    var m = Math.floor(s / 60), r = Math.floor(s % 60);
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  // ------------------------------------------------------------------- random
  function rng(seed) { // mulberry32
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // --------------------------------------------------------------- simulation
  function Sim(seed, opts) {
    this.opts = opts || {};
    this.events = [];
    this.reset(seed);
  }
  var SP = Sim.prototype;

  SP.reset = function (seed) {
    this.rand = rng(seed === undefined ? 1 : seed);
    this.cap = 0;                        // charge may not pass this while a set piece holds it (0: free)
    this.p = 0; this.t = 0; this.S = 0; this.km = 0;
    this.u = world(0); this.v = speed(0); this.topP = 0;
    this.hearts = 3; this.dead = false;
    this.invuln = 0; this.meter = 0; this.over = 0; this.overUsed = 0;
    this.lane = 1; this.x = 0; this.xFrom = 0; this.laneT = 1; this.laneDur = 0.16; this.fromLane = 1; this.sinceLane = 9;
    this.y = 0; this.jumpT = -1; this.jumpDur = 0.55; this.slam = false;
    this.slideT = 0; this.slideAge = 9;
    this.buf = null; this.bufT = 0;
    this.rows = []; this.sparks = [];
    this.rowId = 0; this.safeLane = 1; this.sparkRun = 0; this.sinceRest = 0;
    this.stage = 0; this.soon = 1; this.passed = 0; this.last = -1;
    this.hits = 0; this.nears = 0; this.gotSparks = 0; this.smashed = 0;
    this.events.length = 0;
    this.nextD = world((FIRST_ROW_T + 0.6) / 2) * (FIRST_ROW_T + 0.6);
    this.lastD = this.nextD - 14;
  };

  // Jump straight to a charge (debug and tests).
  SP.setCharge = function (p) {
    this.p = Math.max(0, p); this.u = world(this.p); this.v = speed(this.p);
    this.topP = Math.max(this.topP, this.p);
    this.stage = stageAt(this.p); this.soon = this.stage + 1;
    this.rows.length = 0; this.sparks.length = 0;
    this.passed = 0;
    while (this.passed < THINGS.length && THINGS[this.passed].p <= this.p) this.passed++;
    this.last = this.passed - 1;
    this.rowId = Math.max(this.rowId, 3);
    this.nextD = this._clearOfStages(this.S + this.u * 1.5); this.lastD = this.S + this.u * 0.6;
  };

  // Charge we expect to have when we reach distance D.
  SP._chargeAt = function (D) {
    var d = Math.max(0, D - this.S), tau = d / this.u;
    tau = d / world(this.p + tau * 0.5);
    tau = d / world(this.p + tau * 0.5);
    return this.p + tau;
  };
  // Push a row out of the quiet time around a stage change.
  SP._clearOfStages = function (D) {
    var pN = this._chargeAt(D);
    for (var i = 1; i < STAGES.length; i++) {
      var s = STAGES[i], end = s.p + s.post + 0.3;
      if (pN > s.p - s.pre - 0.1 && pN < end) return D + (end - pN) * world(pN);
    }
    return D;
  };

  SP._pickType = function () {
    var r = this.rand();
    return r < 0.42 ? 'block' : r < 0.74 ? 'low' : 'high';
  };
  SP._ob = function (lane, type) {
    return { lane: lane, type: type, x: (lane - 1) * LANE_W, cx: 0, phase: 0, rate: 0, gone: false, passed: false, v: this.rand() };
  };

  SP._makeRow = function (D) {
    var R = this.rand, pA = this._chargeAt(D), id = this.rowId++;
    var row = { id: id, d: D, safe: 1, action: 'run', obs: [], passed: false, cleared: false, near: false, spawn: this.t };
    var prev = this.safeLane, safe = prev, action = 'run', i, o;
    var teach = this.opts.teach !== false && id < 3;

    if (teach) {                                   // first three rows show one idea each
      if (id === 0) { action = 'low'; for (i = 0; i < 3; i++) row.obs.push(this._ob(i, 'low')); }
      else if (id === 1) { safe = R() < 0.5 ? 0 : 2; for (i = 0; i < 3; i++) if (i !== safe) row.obs.push(this._ob(i, 'block')); }
      else { action = 'high'; for (i = 0; i < 3; i++) row.obs.push(this._ob(i, 'high')); }
    } else {
      var k = clamp(pA / 130, 0, 1);
      if (pA > STAGES[3].p + 2 && R() < 0.17) {
        safe = prev === 1 ? (R() < 0.5 ? 0 : 2) : prev;
        o = this._ob(safe === 0 ? 2 : 0, 'sweep');
        o.cx = safe === 0 ? 0.5 * LANE_W : -0.5 * LANE_W;
        o.phase = R() * 6.283; o.rate = 6.283 * 0.62 / this.u;
        row.obs.push(o);
      } else {
        if (R() < 0.58) safe = prev === 1 ? (R() < 0.5 ? 0 : 2) : (R() < 0.8 ? 1 : prev);
        var moved = safe !== prev;
        var act = lerp(0.46, 0.62, k);
        if (moved) act *= gap(pA) < 0.75 ? 0.3 : 0.55;   // late in the run, mostly one decision per row
        if (R() < act) action = R() < 0.56 ? 'low' : 'high';
        if (action !== 'run') row.obs.push(this._ob(safe, action));
        var fill = lerp(0.3, 0.86, k);
        for (i = 0; i < 3; i++) {
          if (i === safe) continue;
          if (moved && i === prev) row.obs.push(this._ob(i, R() < 0.7 ? 'block' : this._pickType()));
          else if (R() < fill) row.obs.push(this._ob(i, this._pickType()));
        }
        if (!row.obs.length) row.obs.push(this._ob((safe + 1 + Math.floor(R() * 2)) % 3, this._pickType()));
      }
    }
    row.safe = safe; row.action = action;

    // sparks trace the safe path from the last row to this one
    if (this.sparkRun <= 0 && R() < 0.4) this.sparkRun = 1 + Math.floor(R() * 2);
    if (this.sparkRun > 0 && !teach) {
      this.sparkRun--;
      var span = Math.min(D - this.lastD, world(pA) * 1.6), from = D - span;
      for (i = 1; i <= 4; i++) {
        var f = i / 4, m = smooth(0.2, 0.62, f), y = 1;
        if (f === 1) y = action === 'low' ? 2.5 : action === 'high' ? 0.5 : 1;
        this.sparks.push({ d: from + span * f, x: lerp(prev - 1, safe - 1, m) * LANE_W, y: y, got: false });
      }
    }
    this.safeLane = safe; this.lastD = D;
    this.rows.push(row);

    // when does the next row come? always in seconds
    var g = gap(pA) * (1 + R() * 0.16);
    if (id < 4) g = 1.9;
    this.sinceRest++;
    if (this.sinceRest > 9 && R() < 0.25) { g *= 1.7; this.sinceRest = 0; }  // a breath
    // sized for a slightly faster runner than expected, so sparks cannot squeeze the gap
    this.nextD = this._clearOfStages(D + g * world(pA + g + 1.2));
  };

  function sweepX(o, row, S) { return o.cx + Math.sin((row.d - S) * o.rate + o.phase) * LANE_W * 0.5; }

  // ------------------------------------------------------------------- input
  SP.input = function (a) {
    if (this.dead) return;
    if (a === 'left' || a === 'right') {
      var dir = a === 'left' ? -1 : 1, to = this.lane + dir;
      if (to < 0 || to > 2) { this.events.push({ type: 'edge', dir: dir }); return; }
      this.fromLane = this.lane; this.lane = to;
      this.xFrom = this.x; this.laneT = 0; this.laneDur = laneTime(this.p); this.sinceLane = 0;
      this.events.push({ type: 'lane', dir: dir });
    } else if (a === 'jump') {
      if (this.jumpT < 0) this._jump(); else { this.buf = 'jump'; this.bufT = BUFFER; }
    } else if (a === 'slide') {
      if (this.jumpT >= 0) { if (!this.slam) { this.slam = true; this.events.push({ type: 'slam' }); } }
      else if (this.slideT > BUFFER) { this.buf = 'slide'; this.bufT = BUFFER; }
      else this._slide();
    } else if (a === 'over') {
      if (this.meter >= 1 && this.over <= 0) {
        this.meter = 0; this.over = 3; this.overUsed++;
        this.events.push({ type: 'over' });
      }
    }
  };
  SP._jump = function () {
    this.slideT = 0; this.jumpT = 0; this.jumpDur = jumpTime(this.p); this.slam = false; this.buf = null;
    this.events.push({ type: 'jump' });
  };
  SP._slide = function () {
    this.slideT = slideTime(this.p); this.slideAge = 0; this.buf = null;
    this.events.push({ type: 'slide' });
  };

  // -------------------------------------------------------------------- step
  SP.step = function (dt) {
    if (this.dead) return;
    var i, j, r, o, y0 = this.y, S0 = this.S;
    this.t += dt;

    // charge and speed
    this.p += (this.over > 0 ? 3 : 1) * dt;
    this.u = world(this.p); this.v = speed(this.p);
    this.S += this.u * dt; this.km += this.v / 3600 * dt;

    // body
    if (this.laneT < 1) {
      this.laneT = Math.min(1, this.laneT + dt / this.laneDur);
      var e = 1 - (1 - this.laneT) * (1 - this.laneT);
      this.x = lerp(this.xFrom, (this.lane - 1) * LANE_W, e);
    }
    this.sinceLane += dt; this.slideAge += dt;
    if (this.slideT > 0) {
      this.slideT -= dt;
      if (this.slideT <= 0) { this.slideT = 0; if (this.buf === 'slide' && this.bufT > 0) this._slide(); }
    }
    if (this.jumpT >= 0) {
      var land = false;
      if (this.slam) { this.y -= 34 * dt; land = this.y <= 0; }
      else {
        this.jumpT += dt;
        var s = this.jumpT / this.jumpDur;
        this.y = 4 * JUMP_H * s * (1 - s); land = s >= 1;
      }
      if (land) {
        this.y = 0; this.jumpT = -1;
        this.events.push({ type: 'land', slam: this.slam });
        if (this.slam) { this.slam = false; this._slide(); }
        else if (this.buf === 'jump' && this.bufT > 0) this._jump();
      }
    }
    if (this.bufT > 0) { this.bufT -= dt; if (this.bufT <= 0) this.buf = null; }
    if (this.invuln > 0) this.invuln -= dt;
    if (this.over > 0) {
      this.over -= dt;
      if (this.over <= 0) { this.over = 0; this.invuln = Math.max(this.invuln, 0.5); this.events.push({ type: 'overEnd' }); }
    }

    // obstacles: swept, so nothing can slip between two steps
    var yMin = Math.min(y0, this.y), S1 = this.S, h = this.slideT > 0 ? SLIDE_H : STAND_H;
    for (i = 0; i < this.rows.length; i++) {
      r = this.rows[i];
      if (r.d - 2 > S1) break;
      if (r.passed) continue;
      var all = true;
      for (j = 0; j < r.obs.length; j++) {
        o = r.obs[j];
        var hd = DEPTH[o.type];
        if (o.type === 'sweep') o.x = sweepX(o, r, S1);
        if (o.passed || o.gone || r.cleared) continue;
        if (r.d - hd <= S1 && r.d + hd >= S0) {
          var hit = Math.abs(this.x - o.x) < HIT_X;
          if (hit && o.type === 'low') {
            hit = yMin < LOW_TOP * 0.8;
            if (!hit && r.d <= S1 && r.d > S0 && this.y - LOW_TOP < 0.4) this._near(r, o);
          }
          if (hit && o.type === 'high') hit = this.y + h > HIGH_BOTTOM;
          if (hit) { this._hit(r, o); if (this.dead) return; }
        }
        if (r.d + hd < S1) {
          o.passed = true;
          if (!o.gone) this._checkNear(r, o);
        } else all = false;
      }
      if (all && r.d + 1.6 < S1) { r.passed = true; this.events.push({ type: 'row', row: r }); }
    }
    while (this.rows.length && this.rows[0].d < S1 - 16) this.rows.shift();

    // sparks
    var cy = this.y + (this.slideT > 0 ? 0.45 : 0.95);
    for (i = 0; i < this.sparks.length; i++) {
      o = this.sparks[i];
      if (o.d > S1 + 0.6) break;
      if (!o.got && !o.missed && o.d >= S0 - 0.6 && Math.abs(o.x - this.x) < 1.05 && Math.abs(o.y - cy) < 1.3) {
        o.got = true; this.gotSparks++; this.p += 0.25;
        this._fill(0.02);
        this.events.push({ type: 'spark', x: o.x, y: o.y });
      }
      if (!o.got && !o.missed && o.d < S0 - 0.6) { o.missed = true; this.events.push({ type: 'miss' }); }
    }
    while (this.sparks.length && this.sparks[0].d < S1 - 14) this.sparks.shift();

    if (this.cap && this.p > this.cap) this.p = this.cap;
    if (this.p > this.topP) this.topP = this.p;

    // stage: up at the threshold, back down only after a real loss of speed
    var st = stageAt(this.p);
    if (st > this.stage) {
      this.stage = st; this.soon = st + 1;
      this._clear(STAGES[st].post);
      this.events.push({ type: 'stage', stage: st, up: true });
    } else if (st < this.stage && this.p < STAGES[this.stage].p - 4) {
      this.stage = st; this.soon = st + 1;
      this._clear(1.2);
      this.events.push({ type: 'stage', stage: st, up: false });
    }
    if (this.soon < STAGES.length && this.p >= STAGES[this.soon].p - STAGES[this.soon].pre) {
      this._clear(STAGES[this.soon].pre + 0.6);
      this.events.push({ type: 'soon', stage: this.soon });
      this.soon++;
    }

    // overtakes
    while (this.passed < THINGS.length && this.p >= THINGS[this.passed].p) {
      this.last = this.passed;
      this.events.push({ type: 'pass', index: this.passed });
      this.passed++;
    }

    // keep the road ahead filled. Early on we see much further than 1.8 s.
    if (!this.opts.empty) {
      var ahead = S1 + Math.max(110, this.u * 2.5);
      while (this.nextD < ahead) this._makeRow(this.nextD);
    }
  };

  SP._clear = function (sec) {
    var lim = this.S + this.u * 1.1 * sec + 2;
    for (var i = 0; i < this.rows.length; i++) {
      if (!this.rows[i].passed && this.rows[i].d < lim) this.rows[i].cleared = true;
    }
    this.nextD = Math.max(this.nextD, lim + 1);
  };
  SP._fill = function (x) {
    if (this.over > 0) return;
    var was = this.meter;
    this.meter = Math.min(1, this.meter + x);
    if (this.meter > 0.999) this.meter = 1;
    if (was < 1 && this.meter >= 1) this.events.push({ type: 'full' });
  };
  SP._near = function (r, o) {
    if (r.near || this.invuln > 0 || this.over > 0) return;
    r.near = true; this.nears++; this.p += 0.5; this._fill(0.12);
    this.events.push({ type: 'near', x: o.x, kind: o.type });
  };
  SP._checkNear = function (r, o) {
    var inLane = Math.abs(this.x - o.x) < HIT_X;
    if (o.type === 'high' && inLane) { if (this.slideAge < 0.16) this._near(r, o); return; }
    if (inLane) return;
    // stepped out of its way at the last moment
    if (this.sinceLane < 0.27 && this.fromLane !== this.lane && Math.abs((this.fromLane - 1) * LANE_W - o.x) < HIT_X) this._near(r, o);
  };
  SP._hit = function (r, o) {
    if (this.over > 0) {
      o.gone = true; this.smashed++;
      this.events.push({ type: 'smash', x: o.x, d: r.d, kind: o.type });
      return;
    }
    if (this.invuln > 0) return;
    o.gone = true; this.hits++; this.hearts--;
    this.p = Math.max(0, this.p - 8);
    this.u = world(this.p); this.v = speed(this.p);
    this.soon = Math.min(this.soon, stageAt(this.p) + 1);
    this.invuln = 1.5;
    this.events.push({ type: 'hit', x: o.x, d: r.d, kind: o.type, left: this.hearts });
    if (this.hearts <= 0) { this.dead = true; this.events.push({ type: 'dead' }); }
  };

  // Next row that still matters.
  SP.nextRow = function () {
    for (var i = 0; i < this.rows.length; i++) {
      var r = this.rows[i];
      if (!r.passed && !r.cleared && r.d + 1.6 > this.S) return r;
    }
    return null;
  };

  // ---------------------------------------------------------------- the bot
  // Plays by reading the next row. Used by the tests and by the debug autopilot.
  function bot(sim, useOver) {
    if (sim.dead) return;
    if (useOver && sim.meter >= 1) sim.input('over');
    var r = sim.nextRow();
    if (!r) return;
    var S = sim.S, u = sim.u;
    if (sim.lane !== r.safe && sim.laneT >= 1) sim.input(r.safe < sim.lane ? 'left' : 'right');
    var tau = (r.d - S) / u;
    if (r.action === 'low' && sim.jumpT < 0 && r.d > S) {
      if (tau <= jumpTime(sim.p) * 0.42) sim.input('jump');
    } else if (r.action === 'high' && r.d > S) {
      if (sim.jumpT >= 0) { if (tau < 0.2 && !sim.slam) sim.input('slide'); }
      else if (tau - DEPTH.high / u < 0.17 && sim.slideT < 0.06 + DEPTH.high / u) sim.input('slide');
    }
  }

  OL.logic = {
    LIGHT: LIGHT, MACH: MACH, LANE_W: LANE_W, STEP: STEP, VIEW_D: VIEW_D, STAGES: STAGES, THINGS: THINGS, DEPTH: DEPTH,
    LOW_TOP: LOW_TOP, HIGH_BOTTOM: HIGH_BOTTOM,
    clamp: clamp, lerp: lerp, smooth: smooth, rng: rng,
    speed: speed, world: world, gap: gap, chargeFor: chargeFor, intensity: intensity, viewZ: viewZ, stageAt: stageAt, sweepX: sweepX,
    laneTime: laneTime, jumpTime: jumpTime, slideTime: slideTime,
    formatSpeed: formatSpeed, speedText: speedText, plainSpeed: plainSpeed, formatDistance: formatDistance, formatTime: formatTime, big: big,
    Sim: Sim, bot: bot
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = OL.logic;
})(typeof window !== 'undefined' ? window : globalThis);
