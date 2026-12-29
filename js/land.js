/* Outrun Light: the open world. One seamless 8 km square that wraps round on itself, so there is no edge to hit.
   The player always sits at the centre of the picture and the land is drawn relative to them.
   Map directions: +x is east, +z is south. Everything the player can touch is answered by land.probe(). */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var K = OL.kit, part = K.part, box = K.box, cyl = K.cyl, ball = K.ball, cone = K.cone;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth;

  var SIZE = 8192, HALF = SIZE / 2, N = 512, CELL = SIZE / N;      // terrain nodes, 16 m apart
  var BN = 128, BCELL = SIZE / BN;                                 // city blocks, 64 m apart
  var ROAD_Z = 128, ROAD_X = 0, ROAD_W = 11;                       // the two great roads: round the world both ways
  var SEA = 0;
  function wrap(d) { return d - SIZE * Math.floor((d + HALF) / SIZE); }     // shortest way round, -HALF..HALF
  function mod(a, n) { return ((a % n) + n) % n; }

  // ------------------------------------------------------------------- noise that repeats every SIZE metres
  function noise(seed, cells) {
    var r = L.rng(seed), g = new Float32Array(cells * cells); for (var i = 0; i < g.length; i++) g[i] = r();
    return function (x, z) {
      var u = mod(x / SIZE * cells, cells), v = mod(z / SIZE * cells, cells), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
      a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); var i1 = (i + 1) % cells, j1 = (j + 1) % cells; i %= cells; j %= cells;
      return lerp(lerp(g[j * cells + i], g[j * cells + i1], a), lerp(g[j1 * cells + i], g[j1 * cells + i1], a), b);
    };
  }
  // soft-edged oval region: 1 inside, 0 outside
  function region(x, z, cx, cz, rx, rz, wob) { var a = wrap(x - cx) / rx, b = wrap(z - cz) / rz; return 1 - smooth(0.72, 1.05, Math.sqrt(a * a + b * b) + wob); }

  var PLACES = [
    { id: 'city', name: 'Kinetic City', x: 0, z: -1050 }, { id: 'town', name: 'Port Velocity', x: -1500, z: 1500 }, { id: 'desert', name: 'The Dry Sea', x: 2500, z: -900 },
    { id: 'mountain', name: 'Mach Mountains', x: 300, z: 2750 }, { id: 'sea', name: 'Slipstream Sea', x: -2950, z: 200 }, { id: 'forest', name: 'Pinewhistle Forest', x: -300, z: -3300 }, { id: 'meadow', name: 'Starting Meadow', x: 0, z: 0 }
  ];

  var PYR = [[2720, -1584, 176, 0.86], [3072, -1200, 128, 0.86], [2400, -1920, 96, 0.86]];    // x, z, half width, steepness
  function Land(scene) {
    this.scene = scene; this.size = SIZE; this.px = 0; this.pz = 0;
    this.H = new Float32Array(N * N); this.C = new Uint8Array(N * N * 4); this.B = new Uint8Array(N * N);
    this.bh = new Float32Array(BN * BN); this.bw = new Float32Array(BN * BN); this.bd = new Float32Array(BN * BN); this.bc = new Uint8Array(BN * BN); this.bb = new Float32Array(BN * BN); this.ramp = new Uint8Array(BN * BN);
    this.sk = new Uint8Array(N * N); this.sx = new Float32Array(N * N); this.sz = new Float32Array(N * N); this.ss = new Float32Array(N * N);
    this.storm = { k: 0, on: 0, to: 0, rain: 0, gale: 0, dust: 0, wet: 0, flash: 0, dir: new T.Vector3(0, 1, 0) };        // the weather, moved by js/storm.js
    this.mood = mood(); this.age = mood(); this.age.dead = 0; this.age.size = 0; this.age.giant = 0; this.age.cloud = 1; this.U = { uFogC: { value: new T.Color('#CFEFEF') }, uFogR: { value: new T.Vector2(900, 3600) }, uSun: { value: new T.Vector3(0.4, 0.8, 0.3) }, uSunC: { value: new T.Color('#FFF3D6') }, uAmb: { value: new T.Color('#9FB8C8') }, uP: { value: new T.Vector2() }, uT: { value: 0 }, uNight: { value: 0 }, uFlat: { value: 1 }, uShade: { value: 1 }, uRoad: { value: 1 }, uGlow: { value: new T.Vector4(0, 0, 0, 0) }, uGlowC: { value: new T.Color('#FF7A1A') }, uRel: K.rel }; K.waveOn(this.U); if (K.sunOn) K.sunOn(this.U); this.U.uCrk = { value: new T.Vector4(0, 0, 0, 0) }; this.U.uCrkC = { value: new T.Vector4(0.92, 0.96, 1, 0) }; /* their light, and 1 when they are dark cracks in the ground, not in glass */ this.U.uRip = { value: new T.Vector4(0, 0, 0.05, 300) };                 // uCrk: how far the cracks have run, how bright, east and south of the runner. uRip: ripples of light at night, see marks.js
    this._shape(); this._blocks(); this._plants(); this.sets_ = { earth: pack(this) }; this.id = 'earth'; this.def = OL.WORLDS.earth;
    this.globe = new OL.Globe(this, scene);                   // the real Earth takes over while id is 'globe'
    this._ground(); this._water(); this._buildings(); this._ramps(); this._scatter(); this._traffic(); this._sky();
  }
  var PARTS = ['H', 'C', 'B', 'bh', 'bw', 'bd', 'bc', 'bb', 'ramp', 'sk', 'sx', 'sz', 'ss', 'cityM'];
  function pack(o) { var r = {}; PARTS.forEach(function (k) { r[k] = o[k]; }); return r; }
  var W = Land.prototype; W.roadX = ROAD_X; W.roadZ = ROAD_Z; W.roadW = ROAD_W;
  /** Work out another world's land ahead of time, so that arriving there never stutters. */
  W.prepare = function (id) { if (id === 'globe') return null; if (!this.sets_[id]) this.sets_[id] = OL.WORLDS[id].make(this.sets_.earth); return this.sets_[id]; };
  W.travel = function (id) {
    this._mend(); var p = this.prepare(id), self = this, e = id === 'earth', globe = id === 'globe'; if (p) PARTS.forEach(function (k) { self[k] = p[k]; }); this.id = id;
    this.paint(); this.globe.show(globe); this.sheets.forEach(function (s) { s.m.visible = !globe && id !== 'well'; }); this.dome.visible = id !== 'well'; if (this.well) this.well.show(id === 'well'); this.bMesh.visible = this.rampM.visible = !globe; this.def = OL.WORLDS[id]; this.flat = 1; if (!globe) { this.U.uFogR.value.set(900, 3600); this.scene.fog.near = 900; this.scene.fog.far = 3600; this.bU.uRuin.value = 0; this.bU.uLamp.value = 1; }
    this.hTex.image.data = this.H; this.hTex.needsUpdate = true; this.cTex.image.data = this.C; this.cTex.needsUpdate = true; this.bAt = null; this.sAt = null; this.sDirty = true;
    this.cars.forEach(function (car) { car.near = false; });
    this.water.visible = e || !!this.def.sea; this.carM.visible = e; var own = this.def.plants ? this.def.plants() : null; this.sets.forEach(function (s, k) { if (!s) return; if (!s.own) s.own = s.geometry; s.geometry = own && own[k] || s.own; }); this.U.uRoad.value = e ? 1 : 0; this.rockM.color.set(this.def.rock); this.skU.uCloud.value = this.def.cloud; this.U.uShade.value = this.def.cloud; this.skU.uAir.value = id === 'moon' ? 0 : 1; this.skU.uBall.value.fromArray(this.def.ball); this.skU.uBallK.value = this.def.ballKind; this.phase = this.def.phase;
  };
  W.wrap = wrap;
  /** Which 16 metre square a place is in. */
  W.cellAt = function (x, z) { return (Math.round(mod(z, SIZE) / CELL) % N) * N + Math.round(mod(x, SIZE) / CELL) % N; };
  OL.landKit = { noise: noise, region: region, wrap: wrap, mod: mod, SIZE: SIZE, N: N, CELL: CELL, BN: BN };

  // ---------------------------------------------------------------- the shape of the land
  W._shape = function () {
    var n1 = noise(11, 14), n2 = noise(12, 48), n3 = noise(13, 128), n4 = noise(14, 30), n5 = noise(15, 22), H = this.H, B = this.B, C = this.C, i, j, k, x, z, h;
    var cityM = this.cityM = new Float32Array(N * N), seaM = new Float32Array(N * N), mtnM = new Float32Array(N * N), desM = new Float32Array(N * N), forM = this.forM = new Float32Array(N * N);
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
      k = j * N + i; x = wrap(i * CELL); z = wrap(j * CELL); var w = (n5(x, z) - 0.5) * 0.5;
      var city = Math.max(region(x, z, 0, -1050, 760, 720, w * 0.4), region(x, z, -1500, 1500, 420, 420, w * 0.4)), sea = region(x, z, -2950, 200, 1250, 2300, w), mt = region(x, z, 300, 2750, 1900, 1050, w), de = region(x, z, 2500, -900, 1500, 1750, w), fo = Math.max(region(x, z, -300, -3300, 1700, 1000, w), region(x, z, 1500, 900, 520, 520, w));
      cityM[k] = city; seaM[k] = sea; mtnM[k] = mt; desM[k] = de; forM[k] = fo;
      h = 7 + 26 * (n1(x, z) - 0.35) + 7 * (n2(x, z) - 0.5) + 1.2 * n3(x, z); h = Math.max(h, 3.5);
      var dune = 9 + 9 * Math.abs(Math.sin((x * 3 + z + 300 * n4(x, z)) * Math.PI * 2 / SIZE * 9)) + 3 * n3(x, z), mesa = smooth(0.66, 0.7, n4(x, z)) * 58 + smooth(0.76, 0.8, n4(x, z)) * 44;
      h = lerp(h, dune + mesa, de);
      var rid = 1 - Math.abs(n4(x, z) * 2 - 1), rid2 = 1 - Math.abs(n2(x, z) * 2 - 1); h += mt * mt * (rid * rid * 380 + rid2 * 90 * rid + 20);
      h = lerp(h, 8, smooth(0.05, 0.5, city)); h = lerp(h, -26, sea * (1 - city));
      for (var q = 0; q < PYR.length; q++) { var y = PYR[q], o = Math.max(Math.abs(wrap(x - y[0])), Math.abs(wrap(z - y[1]))); if (o < y[2]) h = Math.max(h, 12 + (y[2] - o) * y[3]); }
      H[k] = h;
    }
    // the two roads: smooth the ground along each, then ease the land into it
    var self = this;
    function road(vertical) {
      var line = new Float32Array(N), out = new Float32Array(N), q, r, s, c = vertical ? mod(ROAD_X, SIZE) / CELL : ROAD_Z / CELL;
      for (q = 0; q < N; q++) line[q] = Math.max(6, H[vertical ? q * N + c : c * N + q]);
      for (r = 0; r < 3; r++) { for (q = 0; q < N; q++) { s = 0; for (var d = -9; d <= 9; d++) s += line[(q + d + N) % N]; out[q] = s / 19; } line.set(out); }
      for (q = 0; q < N; q++) for (var e = -9; e <= 9; e++) {
        var idx = vertical ? q * N + ((c + e + N) % N) : ((c + e + N) % N) * N + q, t = 1 - smooth(1.6, line[q] < 9 && H[idx] < 0 ? 3 : 8, Math.abs(e)); H[idx] = lerp(H[idx], line[q], t);
      }
      return line;
    }
    road(false); road(true);
    // colours, from height, steepness and region
    var pal = { g1: [121, 194, 84], g2: [93, 170, 64], g3: [150, 205, 92], sand: [240, 214, 150], dune: [236, 176, 104], red: [196, 92, 52], rock: [128, 112, 118], snow: [246, 250, 255], pave: [205, 196, 186], bed: [60, 150, 160], pine: [66, 134, 72] };
    function mixc(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
      k = j * N + i; x = i * CELL; z = j * CELL; h = H[k];
      var sl = Math.max(Math.abs(H[j * N + (i + 1) % N] - h), Math.abs(H[((j + 1) % N) * N + i] - h), Math.abs(H[j * N + (i + N - 1) % N] - h)) / CELL;
      var c = mixc(mixc(pal.g1, pal.g2, smooth(0.35, 0.65, n2(x, z))), pal.g3, smooth(0.6, 0.8, n3(x, z)) * 0.7); c = mixc(c, pal.pine, forM[k] * 0.75);
      c = mixc(c, mixc(pal.dune, pal.sand, n3(x, z)), desM[k]); c = mixc(c, desM[k] > 0.5 ? pal.red : pal.rock, smooth(0.38, 0.75, sl)); for (var y = 0; y < PYR.length; y++) if (Math.max(Math.abs(wrap(x - PYR[y][0])), Math.abs(wrap(z - PYR[y][1]))) < PYR[y][2]) c = (Math.round(h / 14) & 1) ? [244, 206, 128] : [232, 188, 108]; if (mtnM[k] > 0.2) { c = mixc(c, pal.rock, smooth(70, 150, h)); c = mixc(c, pal.snow, smooth(170, 215, h + 40 * n3(x, z)) * (1 - smooth(1.1, 1.6, sl))); }
      c = mixc(c, pal.sand, (1 - smooth(2.2, 5.5, h)) * (1 - cityM[k])); c = mixc(c, pal.bed, smooth(0, -8, h) || (h < -8 ? 1 : 0)); c = mixc(c, pal.pave, smooth(0.35, 0.6, cityM[k]));
      C[k * 4] = c[0]; C[k * 4 + 1] = c[1]; C[k * 4 + 2] = c[2]; C[k * 4 + 3] = Math.round(255 * cityM[k]);
      B[k] = cityM[k] > 0.45 ? (wrap(z) > 0 ? 1 : 0) : h < -0.5 ? 4 : desM[k] > 0.5 ? 2 : mtnM[k] > 0.35 ? 3 : forM[k] > 0.4 ? 5 : 6;
    }
    self.mtnM = mtnM; self.desM = desM;
  };
  /** Ground height without buildings, on exactly the triangles that are drawn. */
  // At absurd speeds the hills press flat, so the way ahead stays readable. flat: 1 as made, 0.12 nearly level. Sea and city never move.
  W.flat = 1;
  W.ground = function (x, z) {
    if (this.id === 'globe') return this.globe.ground(x, z);
    var u = mod(x, SIZE) / CELL, v = mod(z, SIZE) / CELL, i = Math.floor(u) % N, j = Math.floor(v) % N, a = u - Math.floor(u), b = v - Math.floor(v), H = this.H, i1 = (i + 1) % N, j1 = (j + 1) % N, F = this.flat, p10 = H[j * N + i1], p01 = H[j1 * N + i]; if (p10 > 8) p10 = 8 + (p10 - 8) * F; if (p01 > 8) p01 = 8 + (p01 - 8) * F;
    if (a + b < 1) { var p00 = H[j * N + i]; if (p00 > 8) p00 = 8 + (p00 - 8) * F; return p00 + a * (p10 - p00) + b * (p01 - p00); }
    var p11 = H[j1 * N + i1]; if (p11 > 8) p11 = 8 + (p11 - 8) * F; return p11 + (1 - a) * (p01 - p11) + (1 - b) * (p10 - p11);
  };
  /** From inside building k: a step of up to `step` metres towards its nearest wall, stopping just outside. */
  W.slip = function (x, z, k, step, out) {
    if (this.id === 'globe') return this.globe.slip(x, z, k, step, out); if (k >= 1e6 && this.extra) return this.extra.slip(x, z, k, step, out);
    var ox = wrap(x - (k % BN + 0.5) * BCELL), oz = wrap(z - (Math.floor(k / BN) + 0.5) * BCELL);
    var toX = this.bw[k] - Math.abs(ox) + 0.5, toZ = this.bd[k] - Math.abs(oz) + 0.5;
    out.x = out.z = 0;
    if (toX < toZ) out.x = Math.min(step, toX) * (ox < 0 ? -1 : 1);
    else out.z = Math.min(step, toZ) * (oz < 0 ? -1 : 1);
    return out;
  };
  /** Landmarks are solid. If this point is inside one, say how to get out of it. */
  W.solids = [];
  W.bump = function (x, z, y, out) {
    for (var i = 0; i < this.solids.length; i++) {
      var s = this.solids[i], o = s.of;
      if (o.world !== this.id) continue;
      var dx = wrap(x - o.cx - s.x), dz = wrap(z - o.cz - s.z), r = s.r + 0.4, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      var foot = o.boat ? 0 : this.ground(o.cx, o.cz);
      if (y > foot + s.h) continue;
      var d = Math.sqrt(d2) || 0.001;
      out.x = dx / d * (r - d); out.z = dz / d * (r - d);
      return true;
    }
    return false;
  };
  W.place = function (x, z) { if (this.id === 'globe') return this.globe.spot; if (this.id === 'well' && this.well) return this.well.spot; return this.def.places[this.B[(Math.round(mod(z, SIZE) / CELL) % N) * N + Math.round(mod(x, SIZE) / CELL) % N]]; };

  // ------------------------------------------------------------------ buildings and ramps
  W._blocks = function () {
    var r = L.rng(404), i, j, k, x, z;
    for (j = 0; j < BN; j++) for (i = 0; i < BN; i++) {
      k = j * BN + i; x = (i + 0.5) * BCELL; z = (j + 0.5) * BCELL; var m = this.cityM[(Math.floor(z / CELL) % N) * N + Math.floor(x / CELL) % N], q = r(), q2 = r(), q3 = r(), wz = wrap(z), town = wz > 0;
      this.bc[k] = Math.floor(q3 * 6);
      if (m > 0.62 && q > 0.1) {
        var core = Math.max(0, 1 - Math.sqrt(Math.pow(wrap(x), 2) + Math.pow(wrap(z + 1050), 2)) / 640);
        this.bh[k] = town ? 9 + 16 * q2 * q2 + 8 * q : 14 + 34 * q2 + 190 * core * core * (0.35 + 0.9 * q2 * q); this.bw[k] = 13 + 8 * q; this.bd[k] = 13 + 8 * q3;
      }
    }
    var t = (mod(-1050, SIZE) / BCELL | 0) * BN; this.bh[t] = 330; this.bw[t] = this.bd[t] = 20; this.bc[t] = 5;    // the tower you can see from anywhere
    for (k = 0; k < BN * BN; k++) if (this.bh[k]) { x = (k % BN + 0.5) * BCELL; z = (Math.floor(k / BN) + 0.5) * BCELL; this.bb[k] = this.ground(x, z) - 2; }
    // launch ramps along both roads. 1 east, 2 west, 3 south, 4 north
    for (i = 4; i < BN; i += 9) { j = ROAD_Z / BCELL; if (this.bh[j * BN + i] === 0) this.ramp[j * BN + i] = 1; if (this.bh[(j - 1) * BN + (i + 4) % BN] === 0) this.ramp[(j - 1) * BN + (i + 4) % BN] = 2; }
    for (j = 8; j < BN; j += 10) { if (this.ramp[j * BN] === 0 && this.bh[j * BN] === 0) this.ramp[j * BN] = 4; var o = ((j + 5) % BN) * BN + BN - 1; if (!this.ramp[o] && !this.bh[o]) this.ramp[o] = 3; }
  };
  var RL = 26, RW = 4.2, RH = 7.5;       // ramp length, half width, height
  /** Where a ramp stands: its low-end centre and direction, in world metres. */
  function rampAt(k, out) {
    var i = k % BN, j = Math.floor(k / BN), x0 = i * BCELL, z0 = j * BCELL; out.k = this.ramp[k];
    if (out.k === 1) { out.x = x0 + 18; out.z = z0 + 5; out.dx = 1; out.dz = 0; } else if (out.k === 2) { out.x = x0 + 46; out.z = z0 + BCELL - 5; out.dx = -1; out.dz = 0; }
    else if (out.k === 3) { out.x = x0 + BCELL - 5; out.z = z0 + 18; out.dx = 0; out.dz = 1; } else { out.x = x0 + 5; out.z = z0 + 46; out.dx = 0; out.dz = -1; }
    return out;
  }
  W.rampAt = rampAt; var _r = {};

  /** What is under (or in front of) this point. out: { g: height, kind: 0 land, 1 building, 2 ramp, base } */
  W.probe = function (x, z, out, ghost) {
    if (this.id === 'globe') return this.globe.probe(x, z, out, ghost);
    var g = this.ground(x, z), mx = mod(x, SIZE), mz = mod(z, SIZE), i = Math.floor(mx / BCELL) % BN, j = Math.floor(mz / BCELL) % BN, k = j * BN + i; out.kind = 0; out.base = g;
    if (this.bh[k] && !ghost) {
      if (Math.abs(mx - (i + 0.5) * BCELL) < this.bw[k] && Math.abs(mz - (j + 0.5) * BCELL) < this.bd[k]) { out.kind = 1; out.cell = k; g = this.bb[k] + this.bh[k]; }
    } else if (this.ramp[k]) {
      rampAt.call(this, k, _r); var a = (mx - _r.x) * _r.dx + (mz - _r.z) * _r.dz, b = Math.abs((mx - _r.x) * _r.dz + (mz - _r.z) * _r.dx);
      if (a > 0 && a < RL && b < RW) { out.kind = 2; out.along = a; g += RH * a / RL * (0.55 + 0.45 * a / RL); }
    }
    out.g = g; if (this.extra && !ghost && this.id === 'earth') this.extra.probe(x, z, out); return out;
  };

  // --------------------------------------------------------------------- plants, rocks, lamps
  W._plants = function () { // 1 tree, 2 pine, 3 rock, 4 cactus, 5 bush, 6 lamp, 7 mesa boulder
    var r = L.rng(808), i, j, k;
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
      k = j * N + i; var a = r(), b = r(), c = r(), d = r(), h = this.H[k], x = wrap(i * CELL), z = wrap(j * CELL), nearRoad = Math.min(Math.abs(x - ROAD_X), Math.abs(z - ROAD_Z)) < 34;
      this.sx[k] = (b - 0.5) * 11; this.sz[k] = (c - 0.5) * 11; this.ss[k] = 0.75 + d * 0.8; var kind = 0, city = this.cityM[k];
      if (h < 2.5) kind = 0; else if (city > 0.35) kind = 0;
      else if (this.desM[k] > 0.5) kind = a < 0.05 ? 4 : a < 0.075 ? 3 : 0;
      else if (this.mtnM[k] > 0.3) kind = h < 150 ? (a < 0.3 ? 2 : a < 0.34 ? 3 : 0) : a < 0.05 ? 3 : 0;
      else if (this.forM[k] > 0.35) kind = a < 0.72 ? 2 : a < 0.8 ? 1 : a < 0.86 ? 5 : 0;
      else kind = a < 0.085 ? 1 : a < 0.12 ? 5 : a < 0.128 ? 3 : 0;
      if (nearRoad) { kind = 0; if (city < 0.9 && h > 2.5) { if (z === ROAD_Z + CELL && i % 3 === 0 && Math.abs(x) > 24) { kind = 6; this.sx[k] = 0; this.sz[k] = -2.2; this.ss[k] = 1; } else if (x === ROAD_X + CELL && j % 3 === 0 && Math.abs(z - ROAD_Z) > 24) { kind = 6; this.sx[k] = -2.2; this.sz[k] = 0; this.ss[k] = 1; } } }
      if (Math.abs(x - 24) < 20 && Math.abs(z - 60) < 40) kind = 0;      // clear air around the start
      this.sk[k] = kind;
    }
  };

  // ------------------------------------------------------------------------------ drawing: ground
  var COMMON = K.SUN + K.HUE + K.WAVE_F + 'uniform vec3 uFogC,uSun,uSunC,uAmb; uniform vec2 uFogR,uP; uniform float uT,uNight; uniform vec4 uGlow; uniform vec3 uGlowC;\n' +
    'float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }\n' +
    'vec3 fogged(vec3 c,float d){ return mix(c,uFogC,smoothstep(uFogR.x,uFogR.y,d)); }\n' + (K.RIP = 'uniform vec4 uRip; float olRip(float d){ return uRip.y*pow(.5+.5*cos(d*uRip.z-uRip.x),10.)*exp(-d/uRip.w); }\n') + (K.CRACK = 'uniform vec4 uCrk,uCrkC;\n' +
    // the world as glass: distance to the nearest crack, running out from where the foot came down
    'vec2 ckH(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.xx+p.yx)*p.xy); }\n' +
    'vec2 ckI(vec2 i){ return vec2(i.x,mod(i.y,14.)); } float ckId; float ckEdge(vec2 q){ vec2 i=floor(q),f=q-i,mg=vec2(0.),mr=vec2(0.); float md=8.; for(int b=-1;b<=1;b++) for(int a=-1;a<=1;a++){ vec2 g=vec2(float(a),float(b)),r=g+ckH(ckI(i+g))-f; float d=dot(r,r); if(d<md){ md=d; mr=r; mg=g; } } ckId=ckH(ckI(i+mg)+3.7).x; md=8.; for(int b=-1;b<=1;b++) for(int a=-1;a<=1;a++){ vec2 g=mg+vec2(float(a),float(b)),r=g+ckH(ckI(i+g))-f; if(dot(mr-r,mr-r)>.0001) md=min(md,dot(.5*(mr+r),normalize(r-mr))); } return md; }\n' +
    'vec3 cracked(vec3 c,vec2 p){ if(uCrk.y+abs(p.x)*1e-9<.004) return c; vec2 q=p-uCrk.zw; float r=length(q)+.01; if(r>uCrk.x) return c; vec2 lg=vec2(log(r+3.)*3.4,atan(q.y,q.x)*2.2282); float px=fwidth(lg.x); vec2 pol=vec2(lg.x,lg.y); float e=ckEdge(pol*vec2(1.,1.)+vec2(7.3,17.)); float w=.020+px*.9; float l=smoothstep(w,w*.25,e); float w2=.018+px*2.2; l=max(l,.55*smoothstep(w2,w2*.3,ckEdge(vec2(pol.x*2.+5.1,pol.y*2.+3.)))); float head=exp(-(uCrk.x-r)/(8.+uCrk.x*.10)); float glow=exp(-e*9.)*.22; if(uCrkC.w>.5+abs(p.x)*1e-9){ float fd=smoothstep(uCrk.x,uCrk.x*.45,r)*uCrk.y; float deep=smoothstep(w*1.1,w*.25,e); return mix(c*(1.-.45*fd),vec3(.008,.0,.004),l*fd)+uCrkC.rgb*(deep*.75+glow*.55)*fd; } return c+uCrkC.rgb*(l*(1.1+2.2*head)+glow*(.35+head)+head*.25)*uCrk.y; }\n');
  /** The squares of a sheet in order of distance from its middle: near hills are painted first and hide what is behind them, which costs far less. */
  function outwards(I, P) { var q = [], out = new Uint32Array(I.length), i, k, t = 0; for (i = 0; i < I.length; i += 6) { var a = I[i] * 3, b = I[i + 5] * 3; q.push([Math.max(Math.abs(P[a] + P[b]), Math.abs(P[a + 2] + P[b + 2])), i]); } q.sort(function (a, b) { return a[0] - b[0]; }); for (i = 0; i < q.length; i++) for (k = 0; k < 6; k++) out[t++] = I[q[i][1] + k]; return out; }
  W._ground = function () {
    var tex = new T.DataTexture(this.H, N, N, T.RedFormat, T.FloatType); tex.needsUpdate = true; var col = new T.DataTexture(this.C, N, N, T.RGBAFormat, T.UnsignedByteType); col.needsUpdate = true; this.cTex = col;
    var self = this; this.sheets = []; this.hTex = tex;
    var vs = 'precision highp sampler2D; uniform sampler2D uH,uCol; uniform ivec2 uBase; uniform int uStep; uniform vec2 uOff; uniform float uDrop,uFlat; varying vec3 vP,vN; varying vec4 vC; varying vec2 vW; float olAt(ivec2 q){ return texelFetch(uH,ivec2(q.x&511,q.y&511),0).r; }\n' + K.REL + K.WAVE_V +
      'void main(){ ivec2 g=uBase+ivec2(position.xz)*uStep; ivec2 m=ivec2(g.x&511,g.y&511); float h=texelFetch(uH,m,0).r; vN=vec3((olAt(g-ivec2(uStep,0))-olAt(g+ivec2(uStep,0)))*(h>8.?uFlat:1.),32.*float(uStep),(olAt(g-ivec2(0,uStep))-olAt(g+ivec2(0,uStep)))*(h>8.?uFlat:1.)); if(h>8.) h=8.+(h-8.)*uFlat; vC=texelFetch(uCol,m,0); vec2 r=vec2(ivec2(position.xz)*uStep)*16.+uOff; vP=vec3(r.x,h-uDrop,r.y); vW=vec2(m)*16.; vW=r; vP=olWave(vP,vP,-1.); gl_Position=projectionMatrix*viewMatrix*vec4(olSeen(vP,cameraPosition),1.); }';
    var fs = 'precision highp float; varying vec3 vP,vN; varying vec4 vC; varying vec2 vW; uniform float uCut,uRoad,uShade;\n' + COMMON + K.SURF +
      'float vg(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }\n' +
      'float dash(float a,float l){ return step(fract(a/l),.45); }\n' +
      'void main(){ if(uCut>0.&&max(abs(vP.x),abs(vP.z))<uCut) discard; if(uWo.x>.5+abs(vP.x)*1e-9&&olPit(vP.xz)) discard; vec2 w=mod(vW+uP,8192.); w-=8192.*step(4096.,w); vec2 s=w; /* the seam where the world closes lies on its far side, not where you start */ vec3 n=normalize(cross(dFdx(vP),dFdy(vP))); if(n.y<0.) n=-n; n=normalize(mix(n,normalize(vN),.85*(1.-step(.5,uWo.x)))); float d=length(vP); /* rounded hills, with a little of the facets left */\n' +
      ' vec3 c=vC.rgb; c=c*c*(.25+.75*c); c*=1.-.20*smoothstep(.45,.75,min(c.r,c.b)); float de=length(vP-cameraPosition); float near=1.-smoothstep(60.,260.,de), mid=1.-smoothstep(500.,1500.,de);\n' +
      ' float wet=step(vP.y,.3); float ck=h21(floor(w/16.)); c*=1.+(ck-.5)*.10*mid*smoothstep(70.,260.,de); vec2 q=w/1.3; float e=h21(floor(q)); vec2 f=fract(q)-.5; float speck=(1.-uBare)*step(.90,e)*(1.-smoothstep(.05,.09,length(f+vec2(fract(e*77.)-.5,fract(e*191.)-.5)*.5))); float gr=step(c.r*1.12,c.g);\n' +
      // fields of slightly different green, wind running over the grass, grit close up, and strata on steep ground
      ' float open_=(1.-smoothstep(.0,.3,vC.a))*(1.-wet); float big=vg(w/128.*3.+3.)*.6+vg(w/128.*8.)*.4; c*=mix(vec3(1.),mix(vec3(.84,.92,.80),vec3(1.16,1.07,.92),big),open_*(.35+.65*gr)); float wind=vg(vec2(dot(w,vec2(.8,.6))/26.-uT*.8,dot(w,vec2(-.6,.8))/90.)); c*=1.+gr*open_*mid*.20*smoothstep(.5,.85,wind); c*=1.+(vg(w*2.1)-.5)*.16*near*open_; float slope=1.-n.y; c*=1.-smoothstep(.25,.6,slope)*.22*smoothstep(.35,.65,vg(vec2(vP.y*.55+vg(w/40.)*4.,1.)))*mid;\n' +
      // roads: the two great ones, and the city grid
      ' vec2 rd=abs(vec2(s.x-' + ROAD_X.toFixed(1) + ',s.y-' + ROAD_Z.toFixed(1) + ')); vec3 tar=vec3(.050,.048,.060)*(.86+.30*olN(w*.21))*(1.+(.5*olN(w*17.)+.5*olH(floor(w*31.))-.5)*.5*near*step(de,30.)); float aa=fwidth(vP.x)+fwidth(vP.z)+.02;\n' +
      ' float city=smoothstep(.55,.62,vC.a); vec2 g=abs(mod(w+32.,64.)-32.); float st=min(g.x,g.y); float street=(1.-smoothstep(7.5,7.5+aa,st))*city; float px=max(fwidth(vP.x),fwidth(vP.z)); vec3 V=(vP-cameraPosition)/max(length(vP-cameraPosition),1e-3);\n' +
      ' c=olLand(c,w,vP,n,vec3(0.,1.,0.),V,de,(1.-city)*(1.-wet)*(1.-uRoad*step(min(rd.x,rd.y),' + ROAD_W.toFixed(1) + '))); if(city>abs(vP.x)*1e-9) c=olStreet(c,w,city,de,px); c=mix(c,mix(c*1.35,mix(vec3(1.,.95,.7),vec3(.95,.3,.35),step(.5,fract(e*31.))),gr),speck*near*(1.-vC.a)*(1.-wet));\n' +
      ' float main_=min(rd.x,rd.y); float road=uRoad*(1.-smoothstep(' + ROAD_W.toFixed(1) + ',' + ROAD_W.toFixed(1) + '+aa,main_)); float kerb=road*smoothstep(' + (ROAD_W - 1).toFixed(1) + ',' + (ROAD_W - 1).toFixed(1) + '+aa,main_); float al=rd.x<rd.y?w.y:w.x; c=mix(c,tar*1.15,road); c=mix(c,mix(vec3(.9),vec3(.78,.07,.09),step(.5,fract(al/6.))),kerb*(1.-smoothstep(300.,900.,d)));\n' +
      ' float ln=(1.-smoothstep(.07,.07+aa,abs(main_-.28)))+(1.-smoothstep(.13,.13+aa,abs(main_-5.2)))*dash(al,12.); c=mix(c,vec3(1.,.93,.78),clamp(ln,0.,1.)*road*step(' + ROAD_W.toFixed(1) + ',max(rd.x,rd.y))*mid);\n' +
      ' float lit=max(0.,dot(n,uSun)); float shd=1.-uShade*(1.-uNight)*.42*smoothstep(.52,.66,vg(w/8192.*9.+uT*.006)*.6+vg(w/8192.*24.+uT*.010)*.4); shd*=olSun(vP,n); vec3 L=uAmb*(.62+.38*n.y)+uSunC*smoothstep(0.,1.,lit)*1.05*shd, alb=c; c*=L; c+=uGlowC*uGlow.w*exp(-dot(vP-uGlow.xyz,vP-uGlow.xyz)/110.)*(c*2.+.08);\n' +
      ' if(uWet>.004+abs(vP.x)*1e-9){ float hr=max(city,uRoad*(1.-smoothstep(' + ROAD_W.toFixed(1) + ',' + (ROAD_W + 1).toFixed(1) + ',main_))); c=olWetUp(c,w,n,vec3(0.,1.,0.),V,de,px,city,hr,w); }\n' +
      ' c+=olLamps(alb,w,uNight*city)+vec3(1.,.72,.35)*uNight*city*street*(.012+.9*olRip(d)); gl_FragColor=vec4(olHue(cracked(fogged(olFront(c,vP),d),vP.xz),vP-cameraPosition),1.); }';
    [[160, 1, 0, 0], [130, 4, 1.6, 1200]].forEach(function (q) {
      var n = q[0], P = new Float32Array((n + 1) * (n + 1) * 3), I = new Uint32Array(n * n * 6), a, b, t = 0;
      for (a = 0; a <= n; a++) for (b = 0; b <= n; b++) { P[t++] = b - n / 2; P[t++] = 0; P[t++] = a - n / 2; } t = 0;
      for (a = 0; a < n; a++) for (b = 0; b < n; b++) { var s = a * (n + 1) + b; I[t++] = s; I[t++] = s + n + 1; I[t++] = s + 1; I[t++] = s + 1; I[t++] = s + n + 1; I[t++] = s + n + 2; } I = outwards(I, P);
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setIndex(new T.BufferAttribute(I, 1));
      var U = { uH: { value: tex }, uCol: { value: col }, uBase: { value: new T.Vector2() }, uStep: { value: q[1] }, uOff: { value: new T.Vector2() }, uDrop: { value: q[2] }, uCut: { value: q[3] } }; for (var k in self.U) U[k] = self.U[k];
      var m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: U, vertexShader: vs, fragmentShader: fs, side: T.DoubleSide })); m.frustumCulled = false; self.scene.add(m); self.sheets.push({ m: m, u: U, s: q[1] });
    });
  };
  W._water = function () {
    var g = new T.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); var U = this.U;
    var WU = { uH: { value: this.hTex } }; for (var k in U) WU[k] = U[k];
    this.water = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: WU, transparent: true, depthWrite: false,
      vertexShader: 'varying vec3 vP; void main(){ vP=vec3(position.x*9000.,0.,position.z*9000.); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }',
      fragmentShader: 'precision highp float; uniform highp sampler2D uH; varying vec3 vP;\n' + COMMON + K.SURF + 'float hh(ivec2 i){ return texelFetch(uH,ivec2(i.x&511,i.y&511),0).r; } float dep(vec2 w){ vec2 q=w/16.; ivec2 i=ivec2(floor(q)); vec2 f=fract(q); return mix(mix(hh(i),hh(i+ivec2(1,0)),f.x),mix(hh(i+ivec2(0,1)),hh(i+ivec2(1,1)),f.x),f.y); }\nfloat vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }\n' +
        'void main(){ vec2 w=mod(vP.xz+uP,8192.); w-=8192.*step(4096.,w); float d=length(vP); vec3 v=normalize(cameraPosition-vP); float a=vn(w/9.+uT*.35),b=vn(w/3.7-uT*.5+a*2.); float rp=abs(a*.6+b*.4-.5); float foam=(1.-smoothstep(.006,.016+d*.0002,rp))*smoothstep(.35,.7,vn(w/40.+uT*.05))*(1.-smoothstep(120.,520.,d)); float hgt=dep(w); float surf=smoothstep(-1.6,-.2,hgt+.7*sin(uT*1.3+a*5.)); foam=max(foam*.8,surf*step(.38,b+surf*.45)*1.3); float fr=pow(1.-max(0.,v.y),3.); vec3 c=mix(vec3(.02,.20,.36),vec3(.03,.33,.46),a); c=mix(c,vec3(.10,.62,.60),smoothstep(-14.,-1.,hgt)*.85); float cr, shw=olSunStill(vP,vec3(0.,1.,0.)); vec3 wn=olWater(w,vec3(0.,1.,0.),uT,max(fwidth(vP.x),fwidth(vP.z)),cr); wn=normalize(mix(vec3(0.,1.,0.),wn,(1.-smoothstep(500.,2600.,d))*(.35+.65*smoothstep(0.,-6.,hgt)))); c+=vec3(.0,.09,.08)*cr; c*=uAmb*.8+uSunC*.7*shw; vec3 R=reflect(-v,wn); R.y=abs(R.y); c=mix(c,olSky(R)*mix(.92,1.,cr),.03+.97*pow(1.-max(0.,dot(v,wn)),5.)); c+=uSunC*(foam*.45+pow(max(0.,dot(R,uSun)),260.)*3.4+pow(max(0.,dot(R,uSun)),28.)*.22)*shw; float caps=olCaps(w,cr,uT)*smoothstep(-3.,-9.,hgt)*(1.-smoothstep(150.,700.,d)); c=mix(c,vec3(.86,.93,.95)*(uAmb*.6+uSunC*.5),caps*.75); float rw=olRip(d)*uNight; c+=vec3(.10,.75,.85)*rw*(.35+1.1*step(.45,b)*a); c+=uGlowC*uGlow.w*exp(-dot(vP-uGlow.xyz,vP-uGlow.xyz)/110.)*.5; gl_FragColor=vec4(olHue(cracked(fogged(olFront(c,vP),d),vP.xz),vP-cameraPosition),mix(.86,1.,fr)); }'
    })); this.water.frustumCulled = false; this.water.renderOrder = -3; this.scene.add(this.water);
  };

  // --------------------------------------------------------------------------- drawing: buildings
  var BMAX = 2600, BR = 34, HOME = [[0.80, 0.36, 0.24], [0.93, 0.80, 0.60], [0.20, 0.42, 0.47], [0.90, 0.88, 0.84], [0.36, 0.28, 0.45], [0.96, 0.56, 0.26]], WALLS = HOME.map(function (c) { return new T.Vector3().fromArray(c); });
  /** Wall colours for the city around you: six colours as #RRGGBB, or nothing for Kinetic City's own. */
  W.paint = function (list) { for (var i = 0; i < 6; i++) { if (list) { var n = parseInt(list[i].slice(1), 16); WALLS[i].set((n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); } else WALLS[i].fromArray(HOME[i]); } };
  W._buildings = function () {
    var g = new T.InstancedBufferGeometry(), b = box(1, 1, 1); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('normal', b.attributes.normal);
    this.iP = new T.InstancedBufferAttribute(new Float32Array(BMAX * 3), 3).setUsage(T.DynamicDrawUsage); this.iS = new T.InstancedBufferAttribute(new Float32Array(BMAX * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute('iP', this.iP); g.setAttribute('iS', this.iS); g.instanceCount = 0;
    // uRuin: 0 whole, 1 broken and overgrown
    var U = { uShift: { value: new T.Vector2() }, uWalls: { value: WALLS }, uRuin: { value: 0 }, uLamp: { value: 1 } }; for (var k in this.U) U[k] = this.U[k]; this.bU = U;
    var walls = 'invariant gl_Position;\n' + K.REL + K.WAVE_V + 'attribute vec3 iP; attribute vec4 iS; uniform vec2 uShift; varying vec3 vP,vN,vL,vS; varying float vK; void main(){ vK=iS.w; vS=iS.xyz; vL=position*iS.xyz; vN=normal; vP=vec3(iP.x+uShift.x,iP.y+iS.y*.5,iP.z+uShift.y)+vL; if(uWo.x>.5+abs(vP.x)*1e-9){ vec3 q=olWave(vP,vec3(iP.x+uShift.x,iP.y,iP.z+uShift.y),(position.y+.5)*iS.y); vP=mix(vP,q,vec3(.22,1.,.22)); } gl_Position=projectionMatrix*viewMatrix*vec4(olSeen(vP,cameraPosition),1.); }';
    this.bMesh = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: U,
      vertexShader: walls,
      fragmentShader: 'precision highp float; varying vec3 vP,vN,vL,vS; varying float vK; uniform vec3 uWalls[6]; uniform float uRuin,uLamp;\n' + COMMON + K.SURF + K.FACE
    })); this.bMesh.frustumCulled = false; this.scene.add(this.bMesh); this.bAt = null;
    // In a dense city there are ten walls behind every wall. First only their distance is drawn, which costs next to nothing; then each pixel is
    // painted once, for the wall that is really in front. Ruins have holes in them, so they are drawn the ordinary way.
    var self = this, front = this.bFront = new T.Mesh(g, new T.ShaderMaterial({ uniforms: U, vertexShader: walls, fragmentShader: 'void main(){}', colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 6 /* a hair further away, or the two drawings of one wall would fight */ })); front.frustumCulled = false; front.renderOrder = -2; this.bMesh.add(front);
    this.wallsFirst = function () { var whole = U.uRuin.value < 0.01; front.visible = whole; self.bMesh.material.depthWrite = !whole; };
  };
  W._fillBuildings = function () {
    var ci = Math.floor(mod(this.px, SIZE) / BCELL), cj = Math.floor(mod(this.pz, SIZE) / BCELL), key = cj * BN + ci; this.bAx = (ci + 0.5) * BCELL; this.bAz = (cj + 0.5) * BCELL;
    if (key !== this.bAt) {
      this.bAt = key; var n = 0, P = this.iP.array, S = this.iS.array;
      for (var b = -BR; b <= BR; b++) for (var a = -BR; a <= BR; a++) {
        var k = mod(cj + b, BN) * BN + mod(ci + a, BN), h = this.bh[k]; if (!h || n >= BMAX) continue;
        P[n * 3] = a * BCELL; P[n * 3 + 1] = this.bb[k]; P[n * 3 + 2] = b * BCELL; S[n * 4] = this.bw[k] * 2; S[n * 4 + 1] = h; S[n * 4 + 2] = this.bd[k] * 2; S[n * 4 + 3] = this.bc[k] + 0.05 + 0.9 * mod(k * 0.6180339, 1); n++;
      }
      this.bMesh.geometry.instanceCount = n; this.iP.needsUpdate = this.iS.needsUpdate = true;
    }
    this.bU.uShift.value.set(wrap(this.bAx - this.px), wrap(this.bAz - this.pz));
  };
  function lambert() { return K.mat({}, false, 0, true); }
  W._ramps = function () {
    var s = [], i, q; s.push(part(box(RW * 2, 0.3, 0.3), '#E5202B', [0, RH, -RL]));
    var P = []; function v(x, y, z) { P.push(x, y, z); } var seg = 6; function h(a) { return RH * a * (0.55 + 0.45 * a) + 0.03; }
    for (i = 0; i < seg; i++) { var a = i / seg, b = (i + 1) / seg, y0 = h(a), y1 = h(b), z0 = -a * RL, z1 = -b * RL; v(-RW, y0, z0); v(RW, y0, z0); v(RW, y1, z1); v(-RW, y0, z0); v(RW, y1, z1); v(-RW, y1, z1); for (q = -1; q <= 1; q += 2) { v(q * RW, -1, z0); v(q * RW, y0, z0); v(q * RW, y1, z1); v(q * RW, -1, z0); v(q * RW, y1, z1); v(q * RW, -1, z1); } }
    v(-RW, -1, -RL); v(RW, -1, -RL); v(RW, RH, -RL); v(-RW, -1, -RL); v(RW, RH, -RL); v(-RW, RH, -RL);
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.computeVertexNormals(); s.push(part(g, '#FFC814'));
    for (i = 0; i < 3; i++) for (q = -1; q <= 1; q += 2) { var t = (i + 0.7) / 3.4; s.push(part(box(0.7, 0.08, 4.2), '#14121C', [q * 1.35, h(t) + 0.1, -t * RL], null, [Math.atan(RH / RL * (0.55 + 0.9 * t)), q * 0.72, 0])); }
    var m = lambert(); m.side = T.DoubleSide; this.rampM = new T.InstancedMesh(K.merge(s), m, 24); this.rampM.frustumCulled = false; this.rampM.count = 0; this.scene.add(this.rampM);
  };

  // ------------------------------------------------------------------- drawing: plants and small things
  var SR = 44, SMAX = 3600;
  /** Leaves are painted, not modelled: patches of light and dark, holes at the edge of the crown, light through them, and a sway in the wind. */
  function leafy() {
    var m = lambert(), was = m.onBeforeCompile; if (!K.SURF) return m;
    m.onBeforeCompile = function (sh) {
      was(sh); K.sunOn(sh.uniforms); sh.uniforms.uSunL = LEAF.uSun; sh.uniforms.uSunLC = LEAF.uSunC;
      sh.vertexShader = 'uniform float uWind; uniform vec4 uRun,uStm; varying vec3 vLf;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 olI=vec3(0.);\n#ifdef USE_INSTANCING\nolI=instanceMatrix[3].xyz;\n#endif\nvLf=position+floor(olI*.37); { float sw=position.y*position.y*.0022; transformed.x+=sin(uWind*1.3+olI.x*.21+olI.z*.13)*sw+sin(uWind*3.7+position.x*2.+olI.x)*.012*position.y; transformed.z+=cos(uWind*1.1+olI.z*.19)*sw*.7; float olh=position.y*position.y*.019; vec2 olP=(modelMatrix*vec4(olI,1.)).xz, sd=vec2(-uRun.y,uRun.x); float al=dot(olP,uRun.xy), ac=dot(olP,sd); float k=uRun.z*exp(-ac*ac/480.)*smoothstep(24.,-8.,al)*exp(min(0.,al)/75.); vec2 b=(uRun.xy+sd*(ac>0.?.6:-.6))*k*olh*(1.+.35*sin(uWind*24.+olI.x)*smoothstep(0.,-60.,al))+vec2(.8,.6)*uStm.z*olh*(.30+.16*sin(uWind*4.1+olI.x*.2+olI.z*.13));\n#ifdef USE_INSTANCING\ntransformed.x+=dot(b,normalize(instanceMatrix[0].xz)); transformed.z+=dot(b,normalize(instanceMatrix[2].xz)); transformed.y-=dot(b,b)*.055;\n#endif\n }');
      sh.fragmentShader = 'varying vec3 vLf; uniform vec3 uSunL,uSunLC;\n' + LEAVES + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat olg=smoothstep(.0,.05,diffuseColor.g-max(diffuseColor.r,diffuseColor.b)); float olf=olL3(vLf*3.1)*.6+olL3(vLf*8.3)*.4; vec3 olv=normalize(vViewPosition); float oledge=abs(dot(normalize(vNormal),olv)); if(olg>.5&&olf+oledge*1.35<.50&&length(vViewPosition)<90.) discard; diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.46,.58,.44),vec3(1.42,1.30,.92),smoothstep(.24,.76,olf)),olg);')
        .replace('#include <opaque_fragment>', 'outgoingLight+=olg*diffuseColor.rgb*uSunLC*pow(max(0.,-dot(olv,normalize((viewMatrix*vec4(uSunL,0.)).xyz))),3.)*.55*(1.-oledge);\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = function () { return 'olleaf'; }; return m;
  }
  var LEAF = {}, LEAVES = 'float olLh(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); } float olL3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(olLh(i),olLh(i+vec3(1,0,0)),f.x),mix(olLh(i+vec3(0,1,0)),olLh(i+vec3(1,1,0)),f.x),f.y),mix(mix(olLh(i+vec3(0,0,1)),olLh(i+vec3(1,0,1)),f.x),mix(olLh(i+vec3(0,1,1)),olLh(i+vec3(1,1,1)),f.x),f.y),f.z); }\n';
  /** Crowns get smooth shading, darker underneath. */
  OL.crown = crown;
  function crown(parts) {
    var g = K.merge(parts, true), p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, i, top = 0; for (i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
    for (i = 0; i < p.count; i++) if (c.getY(i) > c.getX(i) && c.getY(i) > c.getZ(i)) { var k = lerp(0.50, 1.16, clamp(0.5 + 0.5 * n.getY(i), 0, 1) * 0.6 + 0.4 * p.getY(i) / top); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
    return g;
  }
  W._scatter = function () {
    LEAF.uSun = this.U.uSun; LEAF.uSunC = this.U.uSunC; var LM = this.leafM = leafy(); this.streetTree = crown([part(cyl(0.11, 0.18, 2.6, 6), '#6E4C30', [0, 1.3, 0]), part(ball(1.35, 1), '#4C9A3E', [0, 3.7, 0], [1, 1.05, 1]), part(ball(1.0, 1), '#5FB04C', [0.45, 4.6, 0.2]), part(ball(0.9, 1), '#3B8436', [-0.55, 3.5, -0.4])]);         // the small ones along streets, see js/life.js
    var M = lambert(), self = this, RM = this.rockM = lambert(), G = [null,
      crown([part(cyl(0.20, 0.36, 2.8, 7), '#7A5232', [0, 1.3, 0]), part(cyl(0.08, 0.14, 1.5, 5), '#7A5232', [0.55, 2.5, 0.1], null, [0, 0, -0.7]), part(ball(1.75, 2), '#3E9A3A', [0, 3.7, 0], [1, 0.86, 1]), part(ball(1.35, 2), '#57B545', [0.95, 4.55, 0.35], [1, 0.88, 1]), part(ball(1.2, 2), '#2F8436', [-1.15, 3.3, 0.45], [1, 0.85, 1]), part(ball(1.05, 1), '#469F3C', [-0.35, 4.75, -0.75]), part(ball(0.95, 1), '#38903A', [0.7, 3.15, -1.0])]),
      crown([part(cyl(0.16, 0.30, 2.0, 6), '#6B452C', [0, 0.9, 0])].concat([[1.85, 2.5, 2.35, '#216238'], [1.55, 2.3, 3.75, '#297641'], [1.20, 2.1, 5.1, '#2F8348'], [0.82, 1.9, 6.35, '#389050'], [0.44, 1.5, 7.5, '#46A05C']].map(function (q, n) { return part(cone(q[0], q[1], 11), q[3], [0, q[2], 0], null, [0.03 * (n % 2 ? 1 : -1), n * 1.1, 0]); }))),
      K.merge([part(ball(1.1, 0), '#8E7F86', [0, 0.5, 0], [1.3, 0.9, 1]), part(ball(0.6, 0), '#A5969B', [1.1, 0.3, 0.4])]),
      K.merge([part(cyl(0.34, 0.4, 3.6, 7), '#3F8F4E', [0, 1.8, 0]), part(ball(0.34), '#3F8F4E', [0, 3.6, 0]), part(cyl(0.2, 0.2, 1, 6), '#4AA35A', [0.62, 1.7, 0], null, [0, 0, 1.57]), part(cyl(0.2, 0.22, 1.3, 6), '#4AA35A', [1.05, 2.3, 0]), part(cyl(0.18, 0.18, 0.8, 6), '#4AA35A', [-0.55, 2.2, 0], null, [0, 0, 1.57]), part(cyl(0.18, 0.2, 0.9, 6), '#4AA35A', [-0.9, 2.6, 0]), part(ball(0.22), '#F0648C', [0.1, 3.95, 0])]),
      crown([part(ball(0.8, 2), '#3E9A3A', [0, 0.4, 0], [1.2, 0.8, 1]), part(ball(0.55), '#57B545', [0.6, 0.5, 0.3]), part(ball(0.16, 0), '#FFE05A', [0.2, 1.05, 0.3]), part(ball(0.16, 0), '#F0648C', [-0.4, 0.95, 0.3]), part(ball(0.16, 0), '#FFFFFF', [0.7, 1, 0.2])]),
      K.merge([part(cyl(0.09, 0.14, 6.4, 6), '#26433A', [0, 3.2, 0]), part(box(0.12, 0.12, 1.9), '#26433A', [0, 6.4, -0.8]), part(box(0.4, 0.16, 0.8), '#FFE9A8', [0, 6.3, -1.7])])];
    this.sets = G.map(function (g, gi) { if (!g) return null; var m = new T.InstancedMesh(g, gi === 3 ? RM : gi === 1 || gi === 2 || gi === 5 ? LM : M, SMAX); m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; m.count = 0; self.scene.add(m); return m; });
    this.sAt = null; this.sDirty = true;
  };
  W._fillScatter = function (lite) {
    var ci = Math.round(mod(this.px, SIZE) / CELL) % N, cj = Math.round(mod(this.pz, SIZE) / CELL) % N, key = cj * N + ci, s = this.sets, k, a, b, R = Math.round(SR * lite);
    if (key !== this.sAt || this.sDirty) {
      this.sAt = key; this.sDirty = false; for (k = 1; k < s.length; k++) s[k].count = 0;
      for (b = -R; b <= R; b++) for (a = -R; a <= R; a++) {
        k = mod(cj + b, N) * N + mod(ci + a, N); var t = this.sk[k]; if (!t || a * a + b * b > R * R) continue; var m = s[t]; if (m.count >= SMAX) continue;
        var e = m.instanceMatrix.array, o = m.count++ * 16, sc = this.ss[k], yaw = t === 6 ? (this.sx[k] < 0 ? Math.PI / 2 : 0) : k * 1.7, c = Math.cos(yaw) * sc, sn = Math.sin(yaw) * sc, x = a * CELL + this.sx[k], z = b * CELL + this.sz[k];
        e[o] = c; e[o + 1] = 0; e[o + 2] = -sn; e[o + 3] = 0; e[o + 4] = 0; e[o + 5] = sc; e[o + 6] = 0; e[o + 7] = 0; e[o + 8] = sn; e[o + 9] = 0; e[o + 10] = c; e[o + 11] = 0; e[o + 12] = x; e[o + 13] = this.ground(mod(ci + a, N) * CELL + this.sx[k], mod(cj + b, N) * CELL + this.sz[k]) - 0.1; e[o + 14] = z; e[o + 15] = 1;
      }
      for (k = 1; k < s.length; k++) { s[k].instanceMatrix.needsUpdate = true; s[k].visible = s[k].count > 0; }
      var n = 0, M = this.rampM.instanceMatrix.array, bi = Math.floor(mod(this.px, SIZE) / BCELL), bj = Math.floor(mod(this.pz, SIZE) / BCELL);
      for (b = -14; b <= 14; b++) for (a = -14; a <= 14; a++) { k = mod(bj + b, BN) * BN + mod(bi + a, BN); if (!this.ramp[k] || n >= 24) continue; rampAt.call(this, k, _r); o = n++ * 16; M.fill(0, o, o + 16); M[o] = -_r.dz; M[o + 2] = _r.dx; M[o + 5] = 1; M[o + 8] = -_r.dx; M[o + 10] = -_r.dz; M[o + 12] = wrap(_r.x - ci * CELL); M[o + 13] = this.ground(_r.x, _r.z); M[o + 14] = wrap(_r.z - cj * CELL); M[o + 15] = 1; }
      this.rampM.count = n; this.rampM.instanceMatrix.needsUpdate = true;
    }
    var dx = wrap(ci * CELL - this.px), dz = wrap(cj * CELL - this.pz); for (k = 1; k < s.length; k++) s[k].position.set(dx, 0, dz); this.rampM.position.set(dx, 0, dz);
  };
  /** The thing standing in this 16 m square, if it is within r metres of the point. */
  W.touch = function (x, z, r, out) {
    if (this.id === 'globe') return this.globe.touch(x, z, r, out);
    var i = Math.round(mod(x, SIZE) / CELL) % N, j = Math.round(mod(z, SIZE) / CELL) % N, k = j * N + i, t = this.sk[k]; if (!t || t === 5) return 0;
    var dx = wrap(x - i * CELL - this.sx[k]), dz = wrap(z - j * CELL - this.sz[k]), rr = r + (t === 3 ? 1.1 : 0.35) * this.ss[k], d = Math.sqrt(dx * dx + dz * dz); if (d > rr) return 0;
    out.k = k; out.dx = dx / (d || 1); out.dz = dz / (d || 1); out.push = rr - d; out.size = this.ss[k]; out.x = x - dx; out.z = z - dz; return t;
  };
  var broken = [];
  W.breakAt = function (k) { if (this.id === 'globe') { this.globe.breakAt(k); return; } broken.push({ k: k, t: this.sk[k], at: this.clock || 0 }); this.sk[k] = 0; this.sDirty = true; };
  W._mend = function () { for (var i = 0; i < broken.length; i++) this.sk[broken[i].k] = broken[i].t; broken.length = 0; this.sDirty = true; };
  W._regrow = function (dt) { // a minute later, and only out of sight, what was smashed stands again
    this.clock = (this.clock || 0) + dt; var b = broken[0]; if (!b || (this.clock - b.at < 60 && broken.length < 900)) return;
    var dx = wrap(b.k % N * CELL - this.px), dz = wrap(Math.floor(b.k / N) * CELL - this.pz); broken.shift(); if (dx * dx + dz * dz < 7e5 && broken.length < 900) { b.at = this.clock - 50; broken.push(b); } else this.sk[b.k] = b.t;
  };

  // ------------------------------------------------------------------------------- cars on the two roads
  var CARS = 150, CCOL = ['#E5202B', '#FFC814', '#1E6BFF', '#FFFFFF', '#2FB6BE', '#FF7A12', '#4B3A66'];
  W._traffic = function () {
    var g = K.merge([part(box(1.9, 0.65, 4.4), '#FFFFFF', [0, 0.72, 0]), part(box(1.6, 0.6, 2.2), '#2A3348', [0, 1.3, 0.2]), part(box(1.5, 0.08, 2), '#FFFFFF', [0, 1.62, 0.2]), part(box(1.95, 0.4, 0.8), '#14121C', [0, 0.38, -1.35]), part(box(1.95, 0.4, 0.8), '#14121C', [0, 0.38, 1.35]), part(box(1.5, 0.16, 0.06), '#FFF3C0', [0, 0.8, -2.2]), part(box(1.5, 0.16, 0.06), '#FF3B30', [0, 0.8, 2.2])]);
    var r = L.rng(99), m = this.carM = new T.InstancedMesh(g, lambert(), CARS), i, c = new T.Color(); m.userData.moves = 1; m.frustumCulled = false; this.cars = [];
    for (i = 0; i < CARS; i++) { this.cars.push({ s: r() * SIZE, v: 14 + r() * 16, ns: i % 5 < 2, dir: r() < 0.5 ? 1 : -1, lane: r() < 0.5 ? 2.8 : 7.8, gone: 0, x: 0, z: 0, y: 0 }); m.setColorAt(i, c.set(CCOL[i % CCOL.length])); }
    this.scene.add(m);
  };
  // A ramp fills its side of the road, so cars ease out to the edge, pass it and come back.
  var EDGE = 10.4, spans = null;
  function findRamps(ramp) { // the middle of each ramp, by road and direction of travel
    var s = { ew1: [], 'ew-1': [], ns1: [], 'ns-1': [] };
    for (var k = 0; k < BN * BN; k++) {
      var t = ramp[k], x0 = k % BN * BCELL, z0 = Math.floor(k / BN) * BCELL;
      if (t === 1) s.ew1.push(x0 + 18 + RL / 2); else if (t === 2) s['ew-1'].push(x0 + 46 - RL / 2);
      else if (t === 3) s.ns1.push(z0 + 18 + RL / 2); else if (t === 4) s['ns-1'].push(z0 + 46 - RL / 2);
    }
    return s;
  }
  function laneOf(c) {
    var list = spans[(c.ns ? 'ns' : 'ew') + c.dir], near = 1e9;
    for (var i = 0; i < list.length; i++) near = Math.min(near, Math.abs(wrap(list[i] - c.s)));
    return lerp(EDGE, c.lane, smooth(20, 62, near));
  }
  W._moveCars = function (dt) {
    var e = this.carM.instanceMatrix.array, i;
    if (!spans) spans = findRamps(this.sets_.earth.ramp);
    for (i = 0; i < CARS; i++) {
      var c = this.cars[i], o = i * 16; c.s = mod(c.s + c.v * c.dir * dt, SIZE); if (c.gone > 0) c.gone -= dt; var lane = laneOf(c); if (c.ns) { c.x = ROAD_X - lane * c.dir; c.z = c.s; } else { c.z = ROAD_Z + lane * c.dir; c.x = c.s; }
      var dx = wrap(c.x - this.px), dz = wrap(c.z - this.pz), on = c.gone <= 0 && dx * dx + dz * dz < 2.5e6, fx = c.ns ? 0 : c.dir, fz = c.ns ? c.dir : 0, k = on ? 1 : 0; c.near = on && dx * dx + dz * dz < 3600; if (on) { c.y = this.ground(c.x, c.z); }
      e.fill(0, o, o + 16); e[o] = -fz * k; e[o + 2] = fx * k; e[o + 5] = k; e[o + 8] = -fx * k; e[o + 10] = -fz * k; e[o + 12] = dx; e[o + 13] = c.y; e[o + 14] = dz; e[o + 15] = 1;
    }
    this.carM.instanceMatrix.needsUpdate = true;
  };

  // ---------------------------------------------------------------------------------- sky and light
  function C3(h) { return new T.Color(h); }
  var EARTH_DAY = [ // phase of the day, colours: top, horizon, sun, ambient
    [0.00, C3('#2F86D6'), C3('#CFEFEF'), C3('#FFF3D6'), C3('#8FB4CC')], [0.17, C3('#3E8FD8'), C3('#FBE3B4'), C3('#FFE2A8'), C3('#94A6BC')], [0.25, C3('#8A3F78'), C3('#FF9A62'), C3('#FF9A5E'), C3('#8A6A90')], [0.33, C3('#141338'), C3('#5A3A70'), C3('#4A4F90'), C3('#4C4F86')],
    [0.50, C3('#070B22'), C3('#1F2C5C'), C3('#5F74B8'), C3('#3C4A80')], [0.67, C3('#1B2456'), C3('#7A5A86'), C3('#8A7FB0'), C3('#565C94')], [0.76, C3('#5A8FD0'), C3('#FFC39A'), C3('#FFC890'), C3('#8E93B4')], [0.86, C3('#3A8CDA'), C3('#DDF0E4'), C3('#FFF0CC'), C3('#8FB0C8')], [1.00, C3('#2F86D6'), C3('#CFEFEF'), C3('#FFF3D6'), C3('#8FB4CC')]];
  W._sky = function () {
    this.scene.fog = new T.Fog('#CFEFEF', 900, 3600); this.hemi = new T.HemisphereLight('#CFE9FF', '#8FBF6A', 1.6); this.sun = new T.DirectionalLight('#FFF3D6', 2.4); this.scene.add(this.hemi, this.sun, this.sun.target);
    var U = this.skU = { uTop: { value: new T.Color() }, uHor: { value: new T.Color() }, uSunD: { value: new T.Vector3(0, 1, 0) }, uSunC: this.U.uSunC, uStars: { value: 0 }, uBow: { value: 0 }, uBeta: { value: 0 }, uDir: { value: new T.Vector3(0, 0, -1) }, uP: { value: new T.Vector2() }, uT: this.U.uT, uSpace: { value: 0 }, uCloud: { value: 1 }, uAir: { value: 1 }, uBall: { value: new T.Vector4(-0.55, 0.5, -0.67, 0.05) }, uBallK: { value: 1 }, uBallA: { value: 0 }, uBallS: { value: new T.Vector3(0, 1, 0) },
      // uHole: a round opening in the clouds. uArc: the line of an orbit. uSpec: stars rushing out from the point ahead: how far, how long, how bright. uSkyC: cracks climbing the sky, and how much of it has fallen out.
      // uAur: northern lights. uTone: a light over the whole sky, strongest low down ahead of the runner.
      uHole: { value: new T.Vector4(0, 0, 0, 0) }, uArc: { value: new T.Vector4(0, -1, 0, 0) }, uSpec: { value: new T.Vector4(0.5, 0.1, 0, 0) }, uSkyC: { value: new T.Vector4(0, 0, 0, 0) }, uAur: { value: new T.Vector2(0, 0) }, uTone: { value: new T.Vector4(1, 1, 1, 0) },
      // uDead: the share of stars that have gone out. uSunS: half the width of the Sun, 0 for today's, and how much of a red giant it is.
      uDead: { value: 0 }, uSunS: { value: new T.Vector4(0, 0, 0, 0) }, uStm: K.sunU.uStm, uBolt: K.sunU.uBolt };
    this.dome = new T.Mesh(new T.SphereGeometry(4800, 32, 24), new T.ShaderMaterial({
      uniforms: U, side: T.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position.z=gl_Position.w*.9999995; }',
      fragmentShader: 'precision highp float; varying vec3 vD; uniform vec3 uTop,uHor,uSunD,uSunC,uDir; uniform vec2 uP; uniform float uStars,uBow,uBeta,uT,uSpace,uCloud,uAir,uBallK,uBallA; uniform vec4 uBall,uHole,uArc,uSpec,uSkyC,uTone,uSunS; uniform float uDead; uniform vec2 uAur; uniform vec3 uBallS; uniform vec4 uStm,uBolt;\n' + K.CRACK +
        'float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); } float h21(vec2 p){ return h31(vec3(p,1.7)); } float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }\n' +
        'void main(){ vec3 d=normalize(vD); float y=max(0.,d.y); vec3 c=mix(uHor,uTop,pow(y,.55)); float s=dot(d,uSunD); float sr=uSunS.x>abs(d.x)*1e-9?uSunS.x:.0546; float disc=smoothstep(cos(sr),cos(sr*.82),s); c+=uSunC*(1.-.85*uSunS.y)*(disc*1.2+(pow(max(0.,s),180.)*.35+pow(max(0.,s),9.)*.16)*uAir*min(1.,sr*18.))*step(-.12-uSpace*3.,uSunD.y);\n' +
        ' if(d.y>.015){ float sto=uStm.y; vec2 q=d.xz/(d.y+.12)*1.6+uP*1.2+uT*vec2(.004,.004+.02*sto); q+=(vec2(vn(q*1.1+3.),vn(q*1.1+11.))-.5)*.42; float n=vn(q)*.55+vn(q*2.1+3.)*.3+vn(q*4.3)*.15, far=1.-smoothstep(.03,.22,d.y), fine=(vn(q*9.1)-.5)*.13+(vn(q*19.7)-.5)*.065; n+=fine*(1.-far*.8); float hd=9.; if(uHole.w>.004+abs(d.x)*1e-9){ hd=length(d.xz/(d.y+.12)*1.6+(uP-uHole.xy)*1.2)+(n-.5)*.5; n+=.34*uHole.w*exp(-pow((hd-uHole.z)/(.20+uHole.z*.13),2.)); n-=.9*uHole.w*(1.-smoothstep(uHole.z*.74,uHole.z*.96,hd)); }\n' +
        // how much cloud, and how thick it is here and a step nearer the Sun: that difference is its light and its shade
        '  float lo=mix(.545,.16,sto), m=smoothstep(lo,lo+mix(.085,.30,sto),n)*smoothstep(.015,mix(.15,.05,sto),d.y)*(1.-uSpace)*max(uCloud,sto); if(m>.002){ vec2 sd=uSunD.xz/(length(uSunD.xz)+.05)*.15; vec2 q2=q+sd; float n2=vn(q2)*.55+vn(q2*2.1+3.)*.3+vn(q2*4.3)*.15; float lit=clamp(.50+(n-fine-n2)*4.6+fine*3.4,0.,1.), thk=smoothstep(lo,lo+.34,n), up=smoothstep(-.1,.3,uSunD.y);\n' +
        '   vec3 hi=mix(uHor,vec3(1.),.62)*(.58+.50*up)+uSunC*.10*up, sh=mix(mix(uHor,uTop,.42),vec3(dot(uHor,vec3(.33))),.45)*(.62+.20*up); vec3 body=mix(sh,hi,lit*(1.-.38*thk)+.10*(1.-thk)); float to=pow(max(0.,s),5.); body+=uSunC*(to*(1.-thk)*.85+pow(max(0.,s),40.)*(1.-thk)*1.5)*step(-.12,uSunD.y)*(1.-sto);\n' +
        // a storm: a low, dark, torn ceiling that lightning lights from inside
        '   if(sto>.003+abs(d.x)*1e-9){ float un=vn(q*.7+uT*.012)*.6+vn(q*2.7-uT*.02)*.4; vec3 dk=mix(uHor*.30,uHor*.92,smoothstep(.25,.85,un*.75+lit*.25)*(.35+.65*far)); body=mix(body,dk,sto); float gl=exp(-(1.-dot(d,normalize(uBolt.xyz)))*7.)*uBolt.w; body+=vec3(.62,.72,1.)*gl*(.35+1.5*un*un)*1.5+vec3(.5,.6,.9)*uBolt.w*.10; }\n' +
        '   c=mix(c,body,m*mix(.95,.99,sto)); } }\n' +
        // stars. Near light speed they crowd forward (aberration), turn blue ahead and red behind (Doppler),
        // and grow brighter ahead and dimmer behind (beaming). D is the Doppler factor in this direction.
        ' if(uStars>.01+abs(d.x)*1e-9){ float ca=clamp(dot(d,uDir),-1.,1.), D=1.; vec3 e=d; if(uBeta>.01+abs(d.x)*1e-9){ float b=uBeta; D=sqrt(1.-b*b)/(1.-b*ca); float cr=(ca-b)/(1.-b*ca); vec3 ax=normalize(d-uDir*ca+1e-5); e=uDir*cr+ax*sqrt(max(0.,1.-cr*cr)); } vec3 g=e*70.; vec3 i=floor(g); float r=h31(i); vec3 f=fract(g)-.5; float live=fract(r*1733.3)*.98+.01-uDead; float st=step(.965,r)*smoothstep(.32,.0,length(f))*step(0.,live)*(1.+2.2*exp(-live*70.)*step(.0001,uDead)); vec3 tint=D>1.?mix(vec3(1.),vec3(.50,.68,1.),smoothstep(1.,2.6,D)):mix(vec3(1.),vec3(1.,.36,.24),1.-smoothstep(.45,1.,D)); tint=mix(vec3(1.,.42,.20),tint,smoothstep(0.,.35,live+step(uDead,.0001))); c+=tint*st*uStars*(.5+r)*clamp(D*D,.06,2.6)*smoothstep(-.05,.1,d.y+uSpace); \n' +
        // the Milky Way: a band of dust and far too many stars to count, with dark lanes through it
        '  float seen=uStars*max(0.,1.-uDead*1.3)*smoothstep(-.08,.25,d.y+uSpace); vec3 mw=normalize(vec3(.42,.52,-.74)); float ml=dot(e,mw); float bn=exp(-ml*ml*16.); if(bn*seen>.02+abs(d.x)*1e-9){ vec2 mq=vec2(atan(e.x,e.y+e.z*.7)*3.2,ml*5.); float m1=vn(mq*1.6+4.)*.55+vn(mq*4.3)*.30+vn(mq*11.)*.15; float lane=smoothstep(.30,.62,vn(mq*vec2(1.7,3.4)+9.)); vec3 mc=mix(vec3(.20,.24,.55),vec3(.85,.55,.62),smoothstep(.35,.75,m1)); c+=mc*bn*m1*m1*(.35+.65*lane)*seen*.55*clamp(D,.4,1.6); vec3 g2=e*170.; float r2=h31(floor(g2)); c+=vec3(.85,.9,1.)*step(.955,r2)*smoothstep(.42,.05,length(fract(g2)-.5))*bn*seen*.8; }\n' +
        '' +
        '  float ahead=max(0.,D-1.); c+=vec3(.42,.60,1.)*(1.-exp(-ahead*ahead*.1))*uBow*.9*max(0.,1.-uDead*1.05); }\n' +
        // another world hanging in the sky
        ' if(uBallA>.01+abs(d.x)*1e-9){ vec3 b=normalize(uBall.xyz); float q=acos(clamp(dot(d,b),-1.,1.))/uBall.w; if(q<1.12){ vec3 ux=normalize(cross(vec3(0.,1.,0.),b)), uy=cross(b,ux); vec2 e=vec2(dot(d,ux),dot(d,uy))/sin(uBall.w); float z=sqrt(max(0.,1.-dot(e,e))); vec3 n=ux*e.x+uy*e.y-b*z; float lit=smoothstep(-.15,.55,dot(n,uBallS)); vec3 s;\n' +
        '  if(uBallK<.5){ float l=vn(e*2.4+7.)*.65+vn(e*6.+2.)*.35, cl=vn(e*vec2(4.,7.)+uT*.01)*.6+vn(e*vec2(9.,15.))*.4; s=mix(vec3(.03,.20,.58),vec3(.20,.46,.17),smoothstep(.52,.55,l)); s=mix(s,vec3(1.),smoothstep(.53,.62,cl)); s+=vec3(.25,.55,1.)*pow(1.-z,2.5)*.9; c+=vec3(.25,.55,1.)*smoothstep(1.12,1.,q)*step(1.,q)*.5; }\n' +
        '  else s=mix(vec3(.80,.80,.84),vec3(.55,.55,.62),smoothstep(.45,.6,vn(e*2.6+3.)*.7+vn(e*7.)*.3)); c=mix(c,s*(.06+lit),smoothstep(1.,.975,q)*uBallA); } }\n' +
        // the Sun as a red giant: a boiling wall of fire with a dark rim
        ' if(uSunS.y>.003+abs(d.x)*1e-9){ float an=acos(clamp(s,-1.,1.)), q=an/uSunS.x; vec3 ux=normalize(cross(vec3(.13,1.,.07),uSunD)), uy=cross(uSunD,ux); vec2 e=vec2(dot(d,ux),dot(d,uy))/max(.25,s+.55); float g=vn(e*7.+uT*.05)*.5+vn(e*17.-uT*.08)*.3+vn(e*41.+uT*.11)*.2, cell=pow(1.-abs(2.*g-1.),3.); float limb=sqrt(max(0.,1.-min(q,1.)*min(q,1.))); vec3 f=mix(vec3(.62,.05,.01),vec3(1.,.36,.07),smoothstep(.0,.75,limb)); f=mix(f,vec3(1.,.70,.26),cell*(.25+.75*limb)*.75); f*=vec3(1.,.70,.46)*(.62+.80*limb+.35*(g-.5)); c=mix(c,f*1.15,smoothstep(1.,.975,q)*uSunS.y); c+=vec3(1.,.22,.05)*exp(-max(0.,q-1.)*(3.4*uSunS.x+1.4))*step(1.,q)*(.55+.5*vn(e*5.-uT*.1))*uSunS.y*.8; }\n' +
        // colour laid over the sky while a barrier builds, and after one breaks
        ' vec2 fw=normalize(uDir.xz+1e-5); float ah=dot(normalize(d.xz+1e-5),fw); if(uTone.w>.003+abs(d.x)*1e-9) c=mix(c,uTone.rgb,uTone.w*clamp(exp(-y*3.2)*(.55+.45*ah)+.18,0.,1.));\n' +
        // the line of an orbit: out over the horizon ahead, round the world, and back from behind
        ' if(uArc.w>.003+abs(d.x)*1e-9){ vec3 f=vec3(uArc.x,0.,uArc.y), sd=vec3(-uArc.y,0.,uArc.x), nn=normalize(vec3(0.,.66,0.)+sd*.75), up=cross(nn,f); up*=sign(up.y); float off=dot(d,nn), an=atan(dot(d,up),dot(d,f))/3.14159; if(an>-.3&&off>-.02&&off<.5){ float u=(off-.03)/.40, lit=smoothstep(uArc.z,uArc.z-.012,an), hd2=exp(-max(0.,uArc.z-an)*7.)*lit; float band=smoothstep(0.,.02,u)*smoothstep(1.,.96,u)*(.25+.75*vn(vec2(u*17.,2.)))*(.45+.55*smoothstep(.25,.6,vn(vec2(u*52.,5.))))*(1.-.9*smoothstep(.012,.0,abs(u-.62))); float edge=smoothstep(.014,.002,abs(u-.02))+.6*smoothstep(.010,.002,abs(u-.97)); c=mix(c,mix(vec3(1.,.50,.12),vec3(1.,.86,.52),band),clamp(band*.92+edge+hd2*.55*step(0.,u)*step(u,1.),0.,1.)*lit*uArc.w); c+=vec3(1.,.6,.25)*hd2*exp(-abs(u-.5)*3.)*.5*uArc.w; } }\n' +
        // stars drawn into lines by a sudden rush: they burst from the point ahead, blue in front and red behind, as their light really shifts
        ' if(uSpec.z>.003+abs(d.x)*1e-9){ vec3 ax=normalize(vec3(uDir.x,.0,uDir.z)), sx=vec3(-ax.z,0.,ax.x); float ca=dot(d,ax), th=acos(clamp(ca,-1.,1.)), ph=atan(d.y,dot(d,sx))*28.6479; float s1=0.; for(int i=0;i<2;i++){ float k=ph*(1.+float(i)*.62)+float(i)*7.3, id=floor(k), r=h21(vec2(id,3.+float(i))), w=abs(fract(k)-.5)*sin(min(th,1.57))*2.; float hd2=uSpec.x*(.45+.9*r), tl=uSpec.y*(.5+r); float on=smoothstep(hd2,hd2-.03,th)*smoothstep(hd2-tl,hd2,th)*step(.42,r); s1+=on*smoothstep(.34,.04,w/max(.02,min(1.,th*3.)))*(.5+r); } vec3 tint=mix(mix(vec3(.45,.68,1.),vec3(1.),smoothstep(.0,.5,th)*.55),vec3(1.,.34,.22),smoothstep(1.0,2.0,th)); c+=tint*s1*uSpec.z*1.5+vec3(.50,.72,1.)*uSpec.z*(exp(-th*7.)*1.4+exp(-th*2.2)*.28*step(0.,ca)); }\n' +
        ' if(uAur.x>.003+abs(d.x)*1e-9&&d.y>.02){ float a=0.; vec3 cc=vec3(0.); for(int i=0;i<7;i++){ float h=float(i)/7.; vec2 q=d.xz/(d.y+.10+.05*h)*1.15+uP*.6; float w=vn(q*.8+vec2(uT*.02,uAur.y)); float l=1.-abs(vn(q*vec2(1.6,1.1)+w*2.6+uT*.03)*2.-1.); l=pow(l,7.)*(.55+.45*vn(q*9.)); cc+=mix(vec3(.10,1.,.55),vec3(.62,.22,1.),h)*l*(1.-h*.75); } c+=cc*.30*uAur.x*smoothstep(.02,.22,d.y); }\n' +
        ' if(uSkyC.y>.004+abs(d.x)*1e-9){ vec2 q=vec2((d.y*1.0+.02)*7.,atan(d.z,d.x)*2.2282); float el=max(0.,d.y); if(el<uSkyC.x){ float e=ckEdge(q+vec2(3.3,17.)), id=ckId, px=fwidth(q.x)+.004, hd3=exp(-(uSkyC.x-el)*7.); float l=smoothstep(.026+px,.004,e); c+=vec3(.92,.96,1.)*(l*(1.2+2.5*hd3)+exp(-e*7.)*.25*(.4+hd3))*uSkyC.y; if(id<uSkyC.z) c=mix(vec3(1.,.985,.93),vec3(.80,.88,1.),el)*1.15; } }\n' +
        ' gl_FragColor=vec4(c,1.); }'
    })); this.dome.frustumCulled = false; this.dome.renderOrder = 20; this.scene.add(this.dome); this.phase = 0.9;
  };
  var DU = ['#0A1130', '#4A3468', '#6A6AA8', '#4A5088'].map(C3), MN = ['#07030A', '#4E1418', '#8A3A32', '#3A2430'].map(C3);
  var _a = new T.Color(), _b = new T.Color(), _s = new T.Color(), _m = new T.Color(), _st = new T.Color(), ST = ['#222B38', '#7D8B97', '#8E9CAB', '#76848F', '#8A4C26', '#D39A66', '#E6AE76', '#A87A5C'].map(C3);      // rain, then dust: top, horizon, sun, ambient
  W._light = function (space) {
    var p = mod(this.phase, 1), i = 0, DAY = this.def.day || EARTH_DAY; while (i < DAY.length - 2 && DAY[i + 1][0] <= p) i++; var A = DAY[i], B = DAY[i + 1], t = (p - A[0]) / (B[0] - A[0]), U = this.U, S = this.skU, ang = p * 2 * Math.PI, el = Math.cos(ang);
    _a.copy(A[1]).lerp(B[1], t); _b.copy(A[2]).lerp(B[2], t); _s.copy(A[3]).lerp(B[3], t); _m.copy(A[4]).lerp(B[4], t); var night = smooth(0.06, -0.22, 0) * 0 + (1 - smooth(-0.2, 0.1, el));
    // a storm takes the light away, and lightning gives it all back for a moment
    var St = this.storm, sk = (St.on || 0) * (1 - space); if (sk > 0.002) { var dy = clamp((_b.r + _b.g + _b.b) * 0.40, 0.07, 1); _st.copy(ST[0]).lerp(ST[4], St.dust).multiplyScalar(dy); _a.lerp(_st, sk * 0.94); _st.copy(ST[1]).lerp(ST[5], St.dust).multiplyScalar(dy); _b.lerp(_st, sk * 0.92); _st.copy(ST[2]).lerp(ST[6], St.dust).multiplyScalar(dy); _s.lerp(_st, sk * 0.88); _st.copy(ST[3]).lerp(ST[7], St.dust).multiplyScalar(0.25 + 0.75 * dy); _m.lerp(_st, sk * 0.82); }
    var fl = St.flash * (1 - space); if (fl > 0.002) { _s.r += 0.62 * fl; _s.g += 0.62 * fl; _s.b += 1.15 * fl; _m.r += 0.13 * fl; _m.g += 0.12 * fl; _m.b += 0.30 * fl; _b.r += 0.10 * fl; _b.g += 0.12 * fl; _b.b += 0.17 * fl; }
    // dusk falls for a while when there is something to celebrate, see js/life.js
    var du = (this.dusk || 0) * (1 - space); if (du > 0.004) { _a.lerp(DU[0], du * 0.94); _b.lerp(DU[1], du * 0.90); _s.lerp(DU[2], du * 0.85); _m.lerp(DU[3], du * 0.78); }
    // under the runner's own shadow everything turns to blood and ink
    var mn = (this.menace || 0) * (1 - space); if (mn > 0.004) { var md = clamp((_b.r + _b.g + _b.b) * 0.5, 0.25, 1); _a.lerp(MN[0], mn * 0.90); _st.copy(MN[1]).multiplyScalar(md); _b.lerp(_st, mn * 0.86); _s.lerp(MN[2], mn * 0.72); _m.lerp(MN[3], mn * 0.80); }
    // the mood of a great moment: k is how strongly its own four colours take over from the time of day
    var M = this.mood; if (M.k > 0.002) { _a.lerp(M.top, M.k); _b.lerp(M.hor, M.k); _s.lerp(M.sun, M.k); _m.lerp(M.amb, M.k); }
    if (space > 0) { _a.lerp(C_SPACE, space); _b.lerp(C_SPACE2, space); _m.lerp(C_AMB, space * 0.8); _s.lerp(C_SUN, space * 0.6); }
    var G = this.age; if (G.k > 0.002 && this.id === 'globe') { var gk = G.k * (1 - space * (1 - Math.max(0.62 * G.giant, G.stars))); _a.lerp(G.top, gk); _b.lerp(G.hor, gk); _s.lerp(G.sun, G.k); _m.lerp(G.amb, G.k); }
    S.uTop.value.copy(_a); S.uHor.value.copy(_b); U.uFogC.value.copy(_b); this.scene.fog.color.copy(_b); U.uSunC.value.copy(_s); U.uAmb.value.copy(_m); U.uNight.value = Math.max(night, space * 0.7, M.night * M.k, sk * 0.52, du * 0.92); S.uStars.value = Math.max(night, space, du * 0.8, this.def.stars, M.stars * M.k, G.stars * G.k); S.uBallA.value = this.id === 'earth' || this.id === 'globe' ? Math.max(0.3, night) * (1 - space) * (this.id === 'globe' ? 1 - (G.gone || 0) : 1) : 1; S.uBallS.value.set(-Math.sin(ang) * 0.92, el, -0.38).normalize(); if (this.id !== 'earth' && this.id !== 'globe') S.uBallS.value.set(0.6, 0.35, 0.75).normalize(); S.uSpace.value = space;
    S.uSunD.value.set(-Math.sin(ang) * 0.92, el, -0.38).normalize(); var up = U.uSun.value; up.set(-Math.sin(ang) * 0.8, Math.max(0.28, Math.abs(el)), -0.4 * (el < 0 ? -1 : 1)).normalize();
    if (this.id === 'well' && this.well) { var w = this.well, wl = Math.hypot(w.x, w.z) || 1; up.set(-w.x / wl, 0.62, -w.z / wl).normalize(); }      // the light comes from the disc
    if (fl > 0.12) up.lerp(St.dir, Math.min(1, fl * 1.6)).normalize(); if (M.turn > 0.002) up.lerp(M.dir, M.turn).normalize();      // something brighter than the Sun is in the sky
    this.sun.position.copy(up).multiplyScalar(50); this.sun.color.copy(_s); this.sun.intensity = 2.5; this.hemi.color.copy(_m).lerp(_b, 0.4); this.hemi.groundColor.copy(_m).multiplyScalar(0.7); this.hemi.intensity = 2.1;
  };
  function mood() { return { k: 0, night: 0, stars: 0, top: C3('#000000'), hor: C3('#000000'), sun: C3('#000000'), amb: C3('#000000'), turn: 0, dir: new T.Vector3(0, 1, 0) }; }
  var C_SPACE = C3('#030412'), C_SPACE2 = C3('#0B1030'), C_AMB = C3('#4A58A8'), C_SUN = C3('#A9B8FF');

  /** Move the land under the player. o: { dt, run (metres run this frame), v (km/h), space 0..1, bow 0..1, dir, lite } */
  W.update = function (px, pz, o) {
    this.px = px; this.pz = pz; var U = this.U, i, globe = this.id === 'globe'; if (U.uFlat.value !== this.flat) { U.uFlat.value = this.flat; this.sDirty = true; } U.uP.value.set(mod(px, SIZE), mod(pz, SIZE)); U.uT.value = (U.uT.value + o.dt) % 1000;
    if (globe) this.globe.update(o);
    else for (i = 0; i < 2; i++) { var s = this.sheets[i], st = CELL * s.s, bx = Math.floor(mod(px, SIZE) / st), bz = Math.floor(mod(pz, SIZE) / st); s.u.uBase.value.set(bx * s.s, bz * s.s); s.u.uOff.value.set(bx * st - mod(px, SIZE), bz * st - mod(pz, SIZE)); }
    var St = this.storm, fk = St.on || 0, F = U.uFogR.value; if (!globe && (fk > 0 || this.hazy)) { this.hazy = fk > 0; F.set(900 * (1 - 0.82 * fk), 3600 * (1 - 0.58 * fk)); this.scene.fog.near = F.x; this.scene.fog.far = F.y; } else if (globe && fk > 0) { F.x *= 1 - 0.8 * fk; F.y *= 1 - 0.5 * fk; this.scene.fog.near = F.x; this.scene.fog.far = F.y; }
    this.wallsFirst(); if (K.sunU) { K.sunU.uWet.value = St.wet; K.sunU.uStm.value.set(St.rain, fk, Math.max(St.gale, St.press || 0), St.dust); K.sunU.uBolt.value.set(St.dir.x, St.dir.y, St.dir.z, St.flash); }
    if (!globe) { this._regrow(o.dt); this._fillBuildings(); this._fillScatter(o.lite || 1); } if (this.id === 'earth') this._moveCars(o.dt);
    // run far enough round the world and you outrun the sun
    if (!globe) this.phase = mod(this.phase + o.dt / 900 + Math.min(0.28 * o.dt, o.v / 3600 * o.dt / 40075 * 3), 1);
    var S = this.skU; S.uP.value.x += o.mx / 9000; S.uP.value.y += o.mz / 9000; S.uBow.value = o.bow; S.uBeta.value = o.beta; S.uDir.value.copy(o.dir); K.rel.value.set(o.dir.x, 0, o.dir.z, Math.min(o.beta, globe ? 0.7 : 0.9)); var fl = Math.hypot(o.dir.x, o.dir.z) || 1; K.rel.value.x /= fl; K.rel.value.z /= fl; this._light(o.space); if (globe) this.globe.lightDone();
  };
  OL.Land = Land;
})();
