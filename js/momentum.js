/* Outrun Light: momentum. Drifts, walls, kicks, the air dash, clean landings, hills, the slide and the coiled start.
   The rules come first: pure, without a page, so they also load in Node. After them the part that plays them.
   me.yaw is where you travel. me.slip is how far the body faces away from that. wish() is where you want to go. */
(function (root) {
  'use strict';
  var OL = root.OL = root.OL || {}, PI = Math.PI;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function angle(a) { return a - 2 * PI * Math.round(a / (2 * PI)); }

  // ------------------------------------------------------------------------------------------------ the rules
  var N = {
    DRIFT_IN: 60, DRIFT_OUT: 40, DRIFT_TOP: 1e7, WALL_IN: 45, WALL_OUT: 30, GHOST: 3200, CLIMB: 0.72, GRACE: 0.12, SAME: 0.45, WINDOW: 0.12, STORE_FROM: 150, STORE_MAX: 400, VAULT: 130, SLIDE_IN: 25,
    GRIP: { city: 0, town: 0, meadow: 0.02, forest: 0.02, mountain: 0.035, desert: 0.04, mars: 0.04, moon: 0.04, sea: 0.06 }
  };
  /** The share of speed a clean quarter turn keeps: 80 to 95%. */
  N.keep90 = function (v, place, focus) { return clamp(0.945 - 0.06 * smooth(150, 3200, v) - (N.GRIP[place] || 0) + 0.03 * (focus || 0), 0.8, 0.95); };
  /** The same, for any angle. It depends on the angle alone, so the frame rate changes nothing. */
  N.keep = function (k90, turned) { return Math.pow(k90, Math.abs(turned) / (PI / 2)); };
  N.driftRate = function (v, focus) { return lerp(3.3, 2.1, smooth(60, 900, v)) * (1 + 1.2 * (focus || 0)); };
  /** Meeting a wall. into: how squarely you run at it, 0 along to 1 head on. */
  N.meet = function (into) { return into >= N.CLIMB ? 'climb' : 'wall'; };
  N.along = function (dx, dz, nx, nz) { var k = dx * nx + dz * nz, x = dx - k * nx, z = dz - k * nz, l = Math.hypot(x, z); return l < 1e-6 ? { x: -nz, z: nx, k: 0 } : { x: x / l, z: z / l, k: l }; };
  /** Where a kick sends you. n: out of the wall, w: where you want to go or null, t: the way you ran along it or null. Always at least 27 degrees clear of the wall. */
  N.kick = function (nx, nz, w, t) {
    var x, z, out, s, l, aimed = false;
    if (w) { out = w.x * nx + w.z * nz; s = N.along(w.x, w.z, nx, nz); aimed = s.k > 0.5 || out > 0.35; }
    if (!aimed) { x = nx * (t ? 0.8 : 1) + (t ? t.x * 0.6 : 0); z = nz * (t ? 0.8 : 1) + (t ? t.z * 0.6 : 0); }
    else {
      x = w.x; z = w.z; if (t && w.x * t.x + w.z * t.z > 0) { x += 0.35 * t.x; z += 0.35 * t.z; l = Math.hypot(x, z); x /= l; z /= l; }
      out = clamp(x * nx + z * nz, 0.45, 1); s = N.along(x, z, nx, nz); l = s.k < 1e-3 ? 0 : Math.sqrt(1 - out * out); x = nx * out + s.x * l; z = nz * out + s.z * l;
    }
    l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l, aimed: aimed };
  };
  /** Seconds until feet at height h, rising at vy, meet the ground. */
  N.contact = function (h, vy, g) { return h <= 0 ? 0 : g < 1e-6 ? (vy < 0 ? -h / vy : Infinity) : (vy + Math.sqrt(vy * vy + 2 * g * h)) / g; };
  /** Rolling down gives back what climbing took: speed squared changes by twice gravity times height. In km/h. */
  N.slope = function (v, drop, g) { var m = v / 3.6, q = m * m + 2 * g * drop; return Math.sqrt(Math.max(0, q)) * 3.6; };
  /** What a hard stop from v km/h leaves in your legs. Always far less than you gave up. */
  N.store = function (v) { return v < N.STORE_FROM ? 0 : Math.min(N.STORE_MAX, 0.35 * v); };
  N.spill = function (s, age, dt) { s = age < 0.6 ? s : s * Math.exp(-dt / 1.6); return s < 60 ? 0 : s; };
  /** First moment, 0 to 1, at which the step (dx, dz) from an offset (ox, oz) comes within r of the origin, or -1. */
  N.sweep = function (ox, oz, dx, dz, r) {
    var a = dx * dx + dz * dz, b = ox * dx + oz * dz, c = ox * ox + oz * oz - r * r; if (c <= 0) return 0; if (a < 1e-12 || b >= 0) return -1;
    var q = b * b - a * c; if (q < 0) return -1; var t = (-b - Math.sqrt(q)) / a; return t <= 1 ? t : -1;
  };
  /** All the points passed in one step, in the order they were met. list: offsets from the start of the step. */
  N.crossed = function (list, dx, dz, r) { return list.map(function (p, i) { return { i: i, t: N.sweep(-p[0], -p[1], dx, dz, r) }; }).filter(function (q) { return q.t >= 0; }).sort(function (a, b) { return a.t - b.t || a.i - b.i; }); };
  /** The inside of the vault: walk u metres to the side and the floor becomes wall, then ceiling. */
  N.FLAT = 3; N.ARC = 4.5; N.ROUND = N.FLAT * 2 + PI * N.ARC;
  N.vault = function (u) { var s = u < 0 ? -1 : 1, a = Math.abs(u), F = N.FLAT, A = N.ARC, q; if (a <= F) return { x: u, y: 0, roll: 0 }; if (a <= F + PI * A) { q = (a - F) / A; return { x: s * (F + A * Math.sin(q)), y: A * (1 - Math.cos(q)), roll: s * q }; } return { x: s * (F - (a - F - PI * A)), y: 2 * A, roll: s * PI }; };

  // The keys. Everything else keeps its place: W A S D and arrows, P and Esc, M, Tab.
  var KEYS = { go: 'ShiftLeft', jump: 'Space', act: 'KeyR', slam: 'KeyC', focus: 'KeyQ', door: 'KeyF', again: 'KeyT' }, PADS = { jump: 0, slam: 1, door: 2, again: 3, focus: 4, act: 5 }, FIXED = /^(Key[WASDPM]|Arrow\w+|Escape|Tab|F\d+|(Control|Alt|Meta|OS)\w*|ContextMenu)$/;
  N.KEYS = KEYS; N.PADS = PADS; N.ACTIONS = [['go', 'Accelerate'], ['jump', 'Jump'], ['act', 'Air dash, slide, clean landing'], ['slam', 'Slam, gather your power'], ['focus', 'Slow time'], ['door', 'Set down a time door'], ['again', 'Practice route: start again']];
  function own(o) { return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; }
  /** Read saved keys. Anything odd, missing or doubled falls back to the usual ones. */
  N.readKeys = function (saved) { var s = own(saved), out = {}, seen = {}, a, bad = false; for (a in KEYS) { out[a] = typeof s[a] === 'string' && /^[A-Za-z][A-Za-z0-9]{1,20}$/.test(s[a]) && !FIXED.test(s[a]) ? s[a] : KEYS[a]; if (seen[out[a]]) bad = true; seen[out[a]] = 1; } if (bad) for (a in KEYS) out[a] = KEYS[a]; return out; };
  N.readPads = function (saved) { var s = own(saved), out = {}, seen = {}, a, bad = false; for (a in PADS) { out[a] = Number.isInteger(s[a]) && s[a] >= 0 && s[a] < 17 && s[a] !== 6 && s[a] !== 7 && s[a] !== 9 ? s[a] : PADS[a]; if (seen[out[a]]) bad = true; seen[out[a]] = 1; } if (bad) for (a in PADS) out[a] = PADS[a]; return out; };
  /** Give an action a new key. If another action had it, the two swap. */
  N.bind = function (map, act, key) { if (typeof key === 'string' ? FIXED.test(key) : key === 6 || key === 7 || key === 9) return false; for (var a in map) if (a !== act && map[a] === key) map[a] = map[act]; map[act] = key; return true; };
  N.keyMap = function (keys) { var m = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' }, a; if (keys.go === 'ShiftLeft') m.ShiftRight = m.KeyE = 'go'; for (a in keys) m[keys[a]] = a; return m; };
  N.keyName = function (c) { return { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', Enter: 'Enter', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: '\'', Comma: ',', Period: '.', Slash: '/', Backslash: '\\' }[c] || c.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num '); };
  N.padName = function (n) { return ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L stick', 'R stick', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Home'][n]; };
  OL.motion = N; if (typeof module !== 'undefined' && module.exports) module.exports = N;

  // --------------------------------------------------------------------------------------------- playing them
  // e: the few parts of the engine this needs: launch, touchdown, gravity, pace, wake, SIZE.
  OL.Momentum = function (api, e) {
    var me = api.me, land = api.land, inp = api.inp, cam = api.cam, fx = api.fx, runner = api.runner, say = api.say, puff = api.puff, S = { mode: '', k: 0, side: 0, push: 0, store: 0, storeT: 0, pulse: 0, dashed: false, roll: 0, wall: null, on: null }, o = {}, p = {}, q = {}, HOT = [[1, 0.78, 0.1], [1, 0.45, 0.08], [1, 1, 0.9]], last = null, grace = null, brakeT = 0, brakeV = 0, wasBrake = false, arm = 0, mash = 0, flew = 0, since = 9, skidT = 0;
    me.slip = 0; me.wall = null; S.done = {};
    function mod(a, n) { return ((a % n) + n) % n; }
    function dir() { return { x: -Math.sin(me.yaw), z: -Math.cos(me.yaw) }; }
    function yawOf(d) { return Math.atan2(-d.x, -d.z); }
    function did(k) { S.done[k] = (S.done[k] || 0) + 1; if (S.onMove) S.onMove(k); }
    function wish() { var m = Math.hypot(inp.x, inp.z); if (m < 0.2) return null; var th = cam.yaw - Math.atan2(inp.x, inp.z); return { x: -Math.sin(th), z: -Math.cos(th), yaw: th, m: Math.min(1, m) }; }
    function surface() { return me.water ? 'sea' : me.place ? me.place.id : 'meadow'; }
    function sparks(n, x, y, z, spread, up, big) { var f = me.w * 0.85, d = dir(); for (var i = 0; i < n; i++) puff(x, y, z, d.x * f + (Math.random() - 0.5) * spread, Math.random() * up, d.z * f + (Math.random() - 0.5) * spread, 0.25 + Math.random() * 0.4, 0.04 + Math.random() * (big || 0.06), HOT[i % 3], 0.7, 12, 1, 0.8); }
    function ring(y, r, c, flat) { fx.ring(mod(me.x, e.SIZE), y, mod(me.z, e.SIZE), 0.3, r, 0.42, 0.35, c, 0.9, flat ? 0 : 1, 0, 0); }
    S.wish = wish;
    S.reset = function () { S.mode = ''; S.k = S.side = S.push = S.store = S.storeT = S.pulse = S.roll = 0; S.dashed = false; S.on = null; me.wall = null; me.slip = 0; last = grace = null; brakeT = brakeV = arm = mash = flew = 0; since = 9; wasBrake = false; S.rec = 0; S.turn = 0; S.kickT = 0; if (api.power) api.power.reset(); };
    /** One word for what you are doing. */
    S.state = function () { return me.trip ? 'travel' : me.climb ? 'climb' : me.wall ? 'wall' : me.slam ? 'slam' : me.air ? 'air' : S.on ? 'vault' : S.mode ? S.mode : S.rec > 0 ? 'recovery' : 'run'; };

    // ----------------------------------------------------------------------------- on the ground: drift, coil, slide
    /** Called while the speed is worked out. Returns how far a drift turns this frame, or null when nothing drifts. */
    S.steer = function (dt, braking) {
      var on = S.mode === 'drift', x = Math.abs(inp.x), ok = braking && !me.air && !me.climb && !me.wall && !S.on && !me.lb && !me.beyond && me.v < N.DRIFT_TOP && x > (on ? 0.12 : 0.3) && me.v > (on ? N.DRIFT_OUT : N.DRIFT_IN) && S.mode !== 'slide';
      // a hard stop that was meant: held all the way down from real speed, with no turning in it
      if (braking && !me.air && !me.lb) { if (!wasBrake) { brakeV = me.v; brakeT = 0; } brakeT += dt; if (ok) brakeV = Math.min(brakeV, me.v); if (me.v < 30 && brakeV && brakeT > 0.25) { var s = N.store(brakeV); if (api.power) api.power.halt(brakeV); brakeV = 0; if (s > S.store) { S.store = s; S.storeT = 0; say('coil', { k: s / N.STORE_MAX }); } } wasBrake = true; } else { wasBrake = false; brakeV = 0; }
      if (!ok) { if (on) S.mode = ''; return null; }
      var th = cam.yaw - Math.atan2(inp.x, Math.max(inp.z, 0)), off = angle(th - me.yaw); if (Math.abs(off) < 0.05) { if (on) S.mode = ''; return null; }
      if (!on) { S.mode = 'drift'; S.k = 0; say('drift', { k: smooth(60, 900, me.v) }); if (!reduced()) fx.fovV += 26; did('drift'); }
      S.side = off > 0 ? 1 : -1; S.k += (1 - S.k) * (1 - Math.exp(-dt * 12)); var rate = N.driftRate(me.v, me.focus) * Math.min(1, x / 0.7);
      return S.side * Math.min(rate * dt, Math.abs(off));
    };
    S.bleed = function (da) { return me.v * N.keep(N.keep90(me.v, surface(), me.focus), da); };
    /** The first push after a hard stop. Used up at once, and never added to another start: the stronger one counts. */
    S.spring = function () { if (!S.store || me.air) return 0; var s = S.store; S.store = 0; if (s <= me.v) return 0; did('spring'); say('launch'); sparks(26, me.x, me.y + 0.2, me.z, 12, 6, 0.1); ring(me.y + 0.12, 5, HOT[0], true); if (!reduced()) fx.fovV += 90; fx.shake(0.22); return s; };
    function reduced() { return api.reduced(); }
    /** Hills. Below the speed of sound they take and give, and never stop a runner who accelerates. */
    S.hills = function (v, gain, dt) {
      if (me.air || me.climb || me.wall || S.on || me.water || me.trip || me.inside || v < 30 || v > 1080 || land.id === 'well' || (land.id === 'globe' && land.globe.S > 1.05)) { S.lastY = null; return v; }
      var d = dir(), a = (land.ground(me.x + d.x * 2, me.z + d.z * 2) - land.ground(me.x - d.x * 2, me.z - d.z * 2)) / 4; if (land.extra) { var r = land.extra.slope(me.x, me.z, d.x, d.z, me.y); if (r !== null) a = r; } a = clamp(a, -1.2, 1.2); S.grade = a;
      var to = N.slope(v, -a * me.w * dt * (1 - smooth(600, 1080, v)), 9.8 * land.def.g); if (to < v) return Math.max(to, Math.min(v, 30), me.accel ? v - 0.45 * gain : 0); return Math.max(v, Math.min(to, 700));
    };
    S.sliding = function () { return S.mode === 'slide'; };
    /** Room to stand up? Bars are the only thing you can slide under. */
    function low() { return land.extra ? land.extra.low(me.x, me.z, me.y) : false; }
    function slide() { if (S.mode === 'slide' || me.v < N.SLIDE_IN || me.water || S.on || me.lb || me.beyond || me.inside || me.v > 1e7) return; S.mode = 'slide'; S.slideT = 0; runner.slide(100); say('slide'); did('slide'); }
    S.duck = slide;

    // ------------------------------------------------------------------------------------------------------- walls
    /** Out of the wall at (x, z), found from just inside it. null where there is no wall to touch. */
    function face(x, z, y) { land.probe(x, z, o, false); if (o.kind !== 1 || o.g <= y + 0.3) return null; land.slip(x, z, o.cell, 1e3, p); var l = Math.hypot(p.x, p.z); return l < 1e-5 ? null : { x: p.x / l, z: p.z / l, px: x + p.x, pz: z + p.z, top: o.g, cell: o.cell }; }
    /** A solid wall between a clear point and a blocked one. Says what the runner does: 'climb', 'wall' or 'solid'. */
    S.meet = function (x, z, nx, nz) {
      var a = 0, b = 1, m, i, f; for (i = 0; i < 9; i++) { m = (a + b) / 2; land.probe(x + (nx - x) * m, z + (nz - z) * m, o, false); if (o.kind === 1 && o.g > me.y + 0.7) b = m; else a = m; }
      f = face(x + (nx - x) * b, z + (nz - z) * b, me.y); if (!f) return 'climb'; var d = dir(), into = -(d.x * f.x + d.z * f.z); if (into <= 0.02) return 'solid';
      if (last && last.t > 0 && last.cell === f.cell && last.x * f.x + last.z * f.z > 0.7) return 'solid';
      var how = N.meet(into), one = !(land.id === 'globe' && land.globe.S > 1.05); S.n = f; if (how === 'climb' || !one) { me.climbN = f; S.mode = ''; return 'climb'; }
      var t = N.along(d.x, d.z, f.x, f.z), fresh = !me.wall; me.wall = { x: f.x, z: f.z, tx: t.x, tz: t.z, cell: f.cell, side: t.x * f.z - t.z * f.x > 0 ? 1 : -1, t: 0, off: 0, lost: 0, vy: clamp(me.air ? me.vy * 0.5 : 0, -4, 8) + 5 + Math.min(me.w, 300) * 0.03 };
      me.v *= t.k; me.w = e.pace(me.v); me.air = true; me.slam = false; me.vy = 0; me.x = f.px; me.z = f.pz; S.mode = ''; runner.turned(angle(yawOf(t) - me.yaw)); me.yaw = yawOf(t); grace = null; if (fresh) { say('wall', { side: -me.wall.side }); fx.shake(0.14); did('wall'); } sparks(12, me.x, me.y + 0.6, me.z, 8, 6); return 'wall';
    };
    function leave(push) { var W = me.wall; if (!W) return; last = { cell: W.cell, x: W.x, z: W.z, t: N.SAME }; me.wall = null; me.air = true; me.slam = false; me.airT = 0.12; me.airDur = 0.7; me.fellFrom = me.y; me.vy = clamp(W.vy, -6, 12); if (push) { var d = dir(), y = yawOf({ x: d.x + W.x * push, z: d.z + W.z * push }); me.yaw = y; } }
    function kick(W, climbing) {
      var w = wish(), d = N.kick(W.x, W.z, w, climbing ? null : { x: W.tx, z: W.tz }), to, was = me.yaw; if (climbing && !d.aimed) to = Math.cos(angle(me.yaw + PI - yawOf(W))) > 0.45 ? me.yaw + PI : yawOf(W); else to = yawOf(d);
      last = { cell: W.cell, x: W.x, z: W.z, t: N.SAME }; grace = null; me.wall = null; me.climb = false; me.slip = 0; me.yaw = angle(to); runner.turned(angle(me.yaw - was)); if (climbing) me.v = Math.max(me.v, 90); me.w = e.pace(me.v);
      me.x += W.x * 0.3; me.z += W.z * 0.3; e.launch(climbing ? 16 + me.w * 0.06 : 11 + Math.min(me.w, 400) * 0.05, true); runner.act('kick', 0.3); say('kick', { aimed: d.aimed }); fx.shake(0.16); if (!reduced()) fx.fovV += 40; S.kicks = (S.kicks || 0) + 1; S.kickT = 1; did('kick'); S.aimed = d.aimed;
      for (var i = 0; i < 16; i++) puff(me.x - W.x * 0.4, me.y + 0.5, me.z - W.z * 0.4, W.x * (4 + Math.random() * 9) + (Math.random() - 0.5) * 9, Math.random() * 7 - 1, W.z * (4 + Math.random() * 9) + (Math.random() - 0.5) * 9, 0.5, 0.1 + Math.random() * 0.25, [0.95, 0.92, 0.85], 0, 6, 0);
    }
    /** On the way straight up. True when a kick ended it. */
    S.climbing = function (dt) { var W = me.climbN || null; if (!W) return false; var f = angle(yawOf({ x: -W.x, z: -W.z }) - me.yaw); me.slip += (f - me.slip) * (1 - Math.exp(-dt * 16)); if (inp.act > 0) inp.act = 0; if (inp.jump > 0) { inp.jump = 0; if (!(me.hop && e.star())) kick(W, true); return true; } return false; };
    function wallRun(dt) {
      var W = me.wall, w = wish(), away = w ? w.x * W.x + w.z * W.z : 0, holds = (inp.go || w) && away < 0.6; W.t += dt; W.off = holds ? 0 : W.off + dt; me.airT = 0.12; me.fellFrom = me.y; me.climbN = null; inp.act = 0;
      if (inp.jump > 0) { inp.jump = 0; if (me.hop && e.star()) { me.wall = null; return; } kick(W, false); return; }
      if (inp.slam > 0) { leave(0.3); return; }
      if (me.v < N.WALL_OUT || me.v > N.GHOST || W.off > N.GRACE || me.beyond || me.lb) { leave(me.v > N.GHOST ? 0 : 0.25); return; }
      var dist = me.w * dt, n = clamp(Math.ceil(dist / 1.2), 1, 60), h = dt / n, d = dist / n, i, f, nx, nz, sink = me.accel ? 0.4 : -3.2;
      for (i = 0; i < n; i++) {
        W.vy = sink + (W.vy - sink) * Math.exp(-2.2 * h); me.y += W.vy * h; nx = me.x + W.tx * d; nz = me.z + W.tz * d; land.probe(nx, nz, o, false);
        if (o.kind === 1 && o.g > me.y + 0.7) { last = null; var r = S.meet(me.x, me.z, nx, nz); if (r === 'climb') { me.wall = null; me.air = false; me.climb = true; me.top = o.g; land.probe(nx, nz, o, false); me.top = o.g; say('climb'); } else if (r === 'solid') leave(0.4); return; }
        me.x = nx; me.z = nz; if (me.y <= o.g) { me.y = o.g; W.vy = 0; leave(0.15); me.vy = 0; me.water = o.g < 0; if (me.water) me.y = 0; e.touchdown(); return; }
        f = face(nx - W.x * 0.9, nz - W.z * 0.9, me.y); if (f && f.x * W.x + f.z * W.z > 0.75) { W.lost = 0; if (f.x * W.x + f.z * W.z < 0.9999) { var t = N.along(W.tx, W.tz, f.x, f.z); W.tx = t.x; W.tz = t.z; me.yaw = yawOf(t); } W.x = f.x; W.z = f.z; W.cell = f.cell; me.x = f.px; me.z = f.pz; }
        else if ((W.lost += h) > 0.05) { grace = { x: W.x, z: W.z, tx: W.tx, tz: W.tz, cell: W.cell, t: N.GRACE }; leave(0); last = null; return; }
      }
      skidT += dt; if (skidT > 0.03) { skidT = 0; sparks(2, me.x - W.x * 0.45, me.y + 0.1, me.z - W.z * 0.45, 5, 4); }
    }

    // -------------------------------------------------------------------------------------- the vault, floor to ceiling
    function vaultRun(dt) {
      var V = land.extra && land.extra.vault, d, a, b, ax, s; if (!V || me.v > N.GHOST || me.air || me.climb || me.wall) { S.on = null; return false; }
      a = land.wrap(me.x - V.x) * V.dx + land.wrap(me.z - V.z) * V.dz; b = land.wrap(me.x - V.x) * -V.dz + land.wrap(me.z - V.z) * V.dx; d = dir(); ax = d.x * V.dx + d.z * V.dz;
      if (!S.on) { if (a < 0 || a > V.len || Math.abs(b) > N.FLAT || Math.abs(ax) < 0.86 || me.v < N.WALL_IN || S.mode) return false; S.on = { u: b * (ax > 0 ? 1 : -1), f: ax > 0 ? 1 : -1 }; }
      s = S.on; if (Math.abs(N.vault(s.u).roll) < 0.6 && (me.v < N.WALL_IN || inp.brake)) { S.on = null; return false; } if (inp.jump > 0 && Math.abs(N.vault(s.u).roll) > 0.6) { inp.jump = 0; drop(s); return true; } if (inp.jump > 0 || inp.act > 0) { if (Math.abs(N.vault(s.u).roll) < 0.6) { s = S.on = null; return false; } inp.act = 0; }
      var th = wish(), side = th ? (th.x * -V.dz + th.z * V.dx) * s.f : 0; s.u += side * (9 + Math.min(me.w, 120) * 0.32) * dt; var c = N.vault(s.u);
      if (Math.abs(c.roll) > 0.6 && me.v < N.VAULT) { drop(s); return true; } if (Math.abs(c.roll) > 0.02 && Math.abs(side) < 0.2 && me.v < N.VAULT * 1.3) s.u -= Math.sign(s.u) * 6 * dt; if (Math.abs(s.u) > N.ROUND) s.u -= Math.sign(s.u) * 2 * N.ROUND;
      a += s.f * me.w * dt; c = N.vault(s.u); me.yaw = Math.atan2(-V.dx * s.f, -V.dz * s.f); b = c.x * s.f; me.x = V.x + V.dx * a - V.dz * b; me.z = V.z + V.dz * a + V.dx * b; me.y = land.ground(V.x + V.dx * a, V.z + V.dz * a) + c.y; s.c = c; s.top = me.y - c.y + 2 * N.ARC; me.water = false; if (Math.abs(c.roll) > 2.6 && !s.did) { s.did = true; did('ceiling'); }
      if (a < 0 || a > V.len) { if (c.y > 0.7) drop(s); else S.on = null; } me.x = mod(me.x, e.SIZE); me.z = mod(me.z, e.SIZE); return true;
    }
    function drop(s) { var c = N.vault(s.u); S.on = null; me.y = Math.max(me.y - (1 - Math.cos(c.roll)) * 0.95, 0); e.launch(0.5, false); me.airDur = 0.7; }

    // -------------------------------------------------------------------------------------------------- in the air
    function under(x, z) { land.probe(x, z, o, me.v > N.GHOST); return Math.max(o.g, me.v > 48 ? 0 : -0.95); }
    /** Seconds until your feet touch down, looking at the ground where that will be. */
    S.landing = function () { var g = e.gravity(), t = N.contact(me.y - under(me.x, me.z), me.vy, g), d = dir(); if (t < 1) t = N.contact(me.y - under(me.x + d.x * me.w * t, me.z + d.z * me.w * t), me.vy, g); return t; };
    function dash() {
      var w = wish(), was = me.yaw, d; S.dashed = true; if (w) me.yaw = angle(me.yaw + clamp(angle(w.yaw - me.yaw), -2, 2)); me.v *= N.keep(0.95, me.yaw - was); me.w = e.pace(me.v); S.push = 34; me.vy = Math.max(me.vy * 0.3, 2.5); me.airT = Math.min(me.airT, me.airDur * 0.5); runner.turned(angle(me.yaw - was)); runner.act('dash', 0.32); d = dir(); say('dash'); did('dash'); if (api.power) api.power.dash(); fx.shake(0.12); if (!reduced()) fx.fovV += 80; fx.ring(mod(me.x, e.SIZE), me.y + 1, mod(me.z, e.SIZE), 0.4, 2.6, 0.16, 0.25, [1, 1, 1], 0.8, 1, 0, 0);
      for (var i = 0; i < 22; i++) puff(me.x + (Math.random() - 0.5) * 0.8, me.y + 0.4 + Math.random() * 1.2, me.z + (Math.random() - 0.5) * 0.8, d.x * me.w * 0.6 + (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 5, d.z * me.w * 0.6 + (Math.random() - 0.5) * 6, 0.45, 0.06 + Math.random() * 0.12, i % 3 ? [0.75, 0.92, 1] : [1, 1, 1], 0.5, 0, 0, 0.5);
    }
    function perfect() { arm = 0; since = 9; S.rec = 0; S.pulse = 0.5; S.push = Math.max(S.push, 8 + Math.min(me.w, 300) * 0.05); S.clean = (S.clean || 0) + 1; runner.act('land', 0.34); say('perfect'); did('land'); ring(me.y + 0.1, 7, HOT[0], true); ring(me.y + 0.14, 4, [1, 1, 1], true); sparks(24, me.x, me.y + 0.15, me.z, 16, 7, 0.09); if (!reduced()) fx.fovV += 46; }
    /** The dash button means what the moment needs: a clean landing just above the ground, a dash in the air, a slide on the ground. */
    function act() {
      inp.act = 0; if (me.lb || me.beyond || me.trip || me.star || S.on) return;
      if (me.air) { if (S.landing() <= N.WINDOW && flew > 0.3 && mash <= 0) { arm = N.WINDOW + 0.05; return; } mash = 0.25; if (!me.slam && !S.dashed && flew > 0.06) dash(); else if (S.dashed) say('deny'); return; }
      if (since < 0.06 && flew > 0.3 && mash <= 0) { perfect(); return; } slide();
    }
    /** Feet down, for real. k: how hard. */
    S.landed = function (k) { S.dashed = false; grace = last = null; since = 0; S.rec = k > 0.55 ? 0.3 : 0.12; if (arm > 0) perfect(); };

    /** Everything that takes a whole frame for itself. True: the frame is done. */
    S.before = function (dt) {
      if (last && (last.t -= dt) <= 0) last = null; if (grace && (grace.t -= dt) <= 0) grace = null; arm = Math.max(0, arm - dt); mash = Math.max(0, mash - dt); since += dt; S.rec = Math.max(0, (S.rec || 0) - dt);
      if (inp.act > 0) { inp.act -= dt; if (!me.wall && !me.climb && !S.on) act(); }
      if (me.air) flew += dt; else if (since > 0.1) flew = 0;
      if (S.kickT > 0) S.kickT -= dt; S.push *= Math.exp(-dt * 7); if (S.push < 0.3) S.push = 0; if (S.store) { S.storeT += dt; S.store = N.spill(S.store, S.storeT, dt); if (Math.random() < dt * 40) sparks(1, me.x, me.y + 0.1, me.z, 4, 3); }
      if (S.mode === 'slide') { S.slideT += dt; S.tight = low(); if (me.air || me.climb || me.v > 1e7) S.mode = ''; else if (S.tight) { if (me.v < 14) { me.v = 14; me.w = e.pace(14); } } else if (!(inp.actHeld || S.slideT < 0.3) || me.v < 12) S.mode = ''; }
      if (grace && me.air && inp.jump > 0) { inp.jump = 0; var g = grace; if (me.hop && e.star()) { grace = null; return false; } kick(g, false); return false; }
      if (me.wall) { wallRun(dt); me.x = mod(me.x, e.SIZE); me.z = mod(me.z, e.SIZE); return true; }
      return vaultRun(dt);
    };
    /** Bars across the way: you fit under them only when you slide. */
    S.bar = function (nx, nz) { return !!land.extra && S.mode !== 'slide' && me.v <= N.GHOST && land.extra.bar(nx, nz, me.y); };
    S.tuck = function () { if (me.v < N.WALL_IN) return false; me.v *= 0.7; me.w = e.pace(me.v); fx.shake(0.3); say('smash', { side: 0, kind: 'low' }); S.mode = 'slide'; S.slideT = 0; runner.slide(100); return true; };
    /** For the eyes only: facing, roll, camera, marks. */
    S.frame = function (dt, sdt, run) {
      var d = S.mode === 'drift', to = d ? S.side * 0.62 * S.k : 0, W = me.wall, r = S.on && S.on.c ? S.on.c.roll : W ? -W.side * 0.95 : 0; if (!me.climb) me.slip += (to - me.slip) * (1 - Math.exp(-sdt * (d ? 10 : 8))); if (!d) S.k *= Math.exp(-sdt * 8);
      S.roll += angle(r - S.roll) * (1 - Math.exp(-sdt * 14)); S.roll = angle(S.roll); S.out = (S.out || 0) + ((W ? 1 : 0) - (S.out || 0)) * (1 - Math.exp(-sdt * 18)); if (W) { S.ox = -W.x * 0.4; S.oz = -W.z * 0.4; }
      var t = d ? S.side * 0.24 * S.k : 0; if (!d && run && !me.air) t = clamp(me.lean, -0.62, 0.62) * 0.14; S.turn = (S.turn || 0) + (t * (reduced() ? 0.4 : 1) - (S.turn || 0)) * (1 - Math.exp(-dt * 5));
    };
    S.arrow = function () { return S.mode === 'drift' ? S.side : 0; };
    return S;
  };
})(typeof window !== 'undefined' ? window : globalThis);
