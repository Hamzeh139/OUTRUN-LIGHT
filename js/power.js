/* Outrun Light: power. Nine stages, from a human at rest to something beyond light, and what is left in the air after a hard stop.
   The rules come first: pure, without a page, so they also load in Node. After them the one power state that the runner, the sound, the particles,
   the camera and the streets all read. It never changes how you move: with every effect turned off you run exactly the same. */
(function (root) {
  'use strict';
  var OL = root.OL = root.OL || {}, PI = Math.PI;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }

  // ------------------------------------------------------------------------------------------------ the rules
  var N = { NAMES: ['Human', 'Awakening', 'Charged', 'Supersonic', 'Inferno', 'Sovereign', 'Celestial', 'Divine', 'Transcendent'], DOWN: 0.8, GATHER: 0.1, AGAIN: 14, MACH: 1235, C: 1079252849, STOP_FROM: 500, BRAKE_FROM: 300 };
  /** Where a stage begins, in km/h. sound: the speed of sound here, or 0 where there is no air: then the looks of Earth's count. */
  N.at = function (n, sound) { var m = sound || N.MACH; return [0, 100, 500, m, 5 * m, 25 * m, N.C * 0.01, N.C * 0.5, Infinity][n]; };
  N.raw = function (v, beyond, sound) { if (beyond) return 8; for (var n = 7; n > 0; n--) if (v >= N.at(n, sound)) return n; return 0; };
  /** Up at once, down only when you are a fifth slower: hovering round a border changes nothing. */
  N.settle = function (now, v, beyond, sound) { var r = N.raw(v, beyond, sound); while (now > r && !(now < 8 && v >= N.at(now, sound) * N.DOWN)) now--; return Math.max(now, r); };
  N.fresh = function (stage) { return { stage: stage || 0, pend: 0, wait: 0, t: 0, shown: [] }; };
  /** One step of time. Returns the stage to reveal, or 0. Stages passed within a tenth of a second become one reveal, that of the highest. */
  N.track = function (S, v, beyond, sound, dt) {
    var to = N.settle(S.stage, v, beyond, sound), p, new_, i; S.t += dt; if (to > S.stage) { if (!S.pend) S.wait = N.GATHER; S.pend = Math.max(S.pend, to); } S.stage = to; for (i = 1; i <= to; i++) if (S.shown[i] !== undefined && i < (S.pend || 9)) S.shown[i] = S.t;      // counted from when you last had it
    if (!S.pend) return 0; if (to < S.pend) { S.pend = 0; return 0; } S.wait -= dt; if (S.wait > 0) return 0;
    p = S.pend; S.pend = 0; new_ = S.shown[p] === undefined || S.t - S.shown[p] > N.AGAIN; for (i = 1; i <= p; i++) S.shown[i] = S.t; return new_ ? p : 0;
  };
  /** How fast you have been lately: forgotten slowly, a quarter of a power of ten a second. */
  N.peak = function (p, v, dt) { return Math.max(v, p * Math.pow(10, -0.25 * dt)); };
  /** What a hard stop leaves behind, 0 to 1. from: the speed at which you began to brake. */
  N.residual = function (peak, from) { return !(from >= N.BRAKE_FROM && peak >= N.STOP_FROM) ? 0 : clamp(0.3 + 0.7 * Math.log(peak / N.STOP_FROM) / Math.log(N.C * 0.01 / N.STOP_FROM), 0.3, 1); };
  N.lasts = function (k) { return 5 + 7 * clamp((k - 0.3) / 0.7, 0, 1); };
  N.fade = function (t, dur, k) { return t >= dur ? 0 : k * Math.pow(1 - t / dur, 0.7); };
  OL.powerRules = N; if (typeof module !== 'undefined' && module.exports) module.exports = N;

  // ------------------------------------------------------------------------------------------------- the looks
  // A few things for each stage, and a different outline for each. What is not named is 0.
  // spark: lightning on the skin. eye. cone, coneR, coneL: the shell of air. strm, len, jag, wid: what streams off hands, feet and shoulders. core, dk: its inside, and whether that covers what is behind.
  // men: the dark figure. ink: the world loses its colour. div: the bright figure. echo: copies out of other moments. bend, squeeze: space gives way. hum, deep: the sound of it. awe: how much the street minds.
  var LOOK = [
    {},
    { spark: 0.34, eye: 0.5, hum: 0.02, awe: 0.15, c1: [0.25, 0.65, 2.0], core: [1.0, 1.6, 2.4] },
    { spark: 0.8, eye: 0.7, strm: 0.85, len: 1.7, jag: 1, wid: 1, hum: 0.055, awe: 0.4, c1: [0.15, 0.95, 2.2], core: [1.5, 2.4, 2.8] },
    { spark: 0.5, eye: 0.7, strm: 0.5, len: 2.4, jag: 0.7, wid: 0.9, cone: 0.8, coneR: 1.9, coneL: 3.3, hum: 0.04, awe: 0.6, c1: [0.9, 1.15, 1.5], core: [2.4, 2.5, 2.7] },
    { spark: 0.7, eye: 0.9, strm: 1, len: 3.4, jag: 0.12, wid: 2.6, cone: 0.85, coneR: 1.0, coneL: 4.2, ember: 1, hum: 0.05, deep: 0.12, awe: 0.8, c1: [2.4, 0.14, 0.05], core: [2.8, 1.2, 0.35] },
    { gloom: 0.4, eye: 1, strm: 1, len: 3.0, jag: 1.15, wid: 3.4, arcs: 1, cone: 0.8, coneR: 1.25, coneL: 3.4, stones: 0.8, men: 0.72, ink: 0.55, deep: 0.5, hum: 0.02, awe: 1, dk: 1, c1: [2.2, 0.10, 0.07], core: [0, 0, 0] },
    { eye: 0.9, strm: 0.95, len: 5.2, jag: 0.04, wid: 0.75, star: 1, bend: 0.32, cone: 0.35, coneR: 2.3, coneL: 4.0, hum: 0.05, awe: 1, c1: [0.35, 0.75, 2.6], core: [1.9, 2.3, 3.0] },
    { eye: 1, strm: 0.7, len: 4.4, jag: 0.02, wid: 2.0, div: 1, cone: 0.7, coneR: 1.5, coneL: 3.4, bend: 0.4, squeeze: 0.2, hover: 0.8, hum: 0.06, deep: 0.1, awe: 1, c1: [2.4, 1.6, 0.55], core: [3.0, 2.7, 2.0] },
    { eye: 1, strm: 0.9, len: 3.4, jag: 1, wid: 2.2, arcs: 0.35, echo: 1, frac: 1, hover: 1, bend: 0.45, squeeze: 0.1, deep: 0.18, awe: 1, dk: 1, c1: [2.6, 0.12, 0.10], core: [0, 0, 0] }
  ], KEYS = ['spark', 'eye', 'strm', 'len', 'jag', 'wid', 'cone', 'coneR', 'coneL', 'ember', 'arcs', 'stones', 'men', 'ink', 'gloom', 'dk', 'star', 'bend', 'squeeze', 'div', 'hover', 'echo', 'frac', 'hum', 'deep', 'awe'];
  N.LOOK = LOOK; N.KEYS = KEYS;

  // ------------------------------------------------------------------------------------------------ playing it
  OL.Power = function (api) {
    var T = root.THREE, me = api.me, land = api.land, fx = api.fx, runner = api.runner, say = api.say, rig = api.rig, i, S = N.fresh(0), synced = false, place = '';
    var self = { stage: 0, look: {}, c1: [0, 0, 0], core: [0, 0, 0], hue: new T.Color('#9CC4FF'), peak: 0, rest: 0, restK: 0, t: 0, dur: 0, phase: '', burst: 0, dashK: 0, reveals: 0, waves: 0, awe: 0, deep: 0, words: 0, S: S }, W = LOOK.map(function (q, n) { return n ? 0 : 1; }), Q = self.look, dashT = 0, shot = null, clock = 0, seed = 0, fracT = 0, fracNext = 2, starT = 0, still = false;
    KEYS.forEach(function (k) { Q[k] = 0; });
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function on(n) { return api.fxOn(n); }

    // ------------------------------------------------------------------- what streams off the body, and the cracks in space
    var ARMS = 7, ST = 12, FR = 7, FS = 8, STRIPS = ARMS * ST, uS = { uCo: { value: new T.Vector3() }, uRi: { value: new T.Vector3() }, uDk: { value: 0 } }, L_ = OL.inkLines(STRIPS + FR * FS, uS), A = L_.a.array, B = L_.b.array, streams = L_.mesh, R = new Float32Array(ARMS * ST * 3 + 90), P0 = [], v = new T.Vector3(); streams.renderOrder = 4.4; rig.add(streams); for (i = 0; i < ARMS; i++) P0.push([0, 0, 0]);
    function noise() { for (var n = 0; n < R.length; n++) R[n] = Math.random() * 2 - 1; }
    noise();
    function hang(n, o, x, y, z) { o.getWorldPosition(v); rig.worldToLocal(v); P0[n][0] = v.x + x; P0[n][1] = v.y + y; P0[n][2] = v.z + z; }
    function body() { hang(0, runner.fore[0], 0, -0.2, 0.05); hang(1, runner.fore[1], 0, -0.2, 0.05); hang(2, runner.ank[0], 0, 0, 0.08); hang(3, runner.ank[1], 0, 0, 0.08); hang(4, runner.arm[0], 0, 0.02, 0.1); hang(5, runner.arm[1], 0, 0.02, 0.1); hang(6, runner.neck, 0, 0.28, 0.12); }
    /** Ribbons and lightning. Where they start follows the body every frame; their shape changes only twelve times a second, like a drawing. */
    function stream(k, len, jag, wid, time) {
      for (var n = 0; n < ARMS; n++) {
        var p = P0[n], x = p[0], y = p[1], z = p[2], out = n === 6 ? 0 : p[0] < 0 ? -1 : 1, l = len * (0.7 + 0.3 * Math.abs(R[n * 7 + 3])) * (n === 2 || n === 3 ? 0.75 : 1), seen = jag > 0.5 && R[n * 5 + 1] > 0.55 ? 0 : 1;
        for (var s = 1; s <= ST; s++) {
          var f = s / ST, o = (n * ST + s - 1) * 4, r = (n * ST + s - 1) * 3, j = jag * (0.10 + 0.22 * f) * (s < ST ? 1 : 0.4), w = (1 - jag * 0.8) * 0.16 * f, X = p[0] + out * f * 0.42 + R[r] * j + Math.sin(time * 7 + n * 2 - s * 0.6) * w, Y = Math.max(0.05, p[1] + (n < 4 ? 0.10 : 0.32) * f + R[r + 1] * j + Math.cos(time * 6 + n - s * 0.5) * w), Z = p[2] + l * Math.pow(f, 1.15) + R[r + 2] * j * 0.6;
          A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = k * seen * wid * Math.pow(1 - f * 0.94, 0.8); B[o] = X; B[o + 1] = Y; B[o + 2] = Z; B[o + 3] = k * seen * wid * Math.pow(1 - Math.min(1, (s + 1) / ST) * 0.94, 0.8); x = X; y = Y; z = Z;
        }
      }
    }
    function dark(from, to) { for (var n = from; n < to; n++) A[n * 4 + 3] = B[n * 4 + 3] = 0; }
    /** Space cracks, beside the way and never on it, for a quarter of a second. */
    function fracture() {
      var side = Math.random() < 0.5 ? -1 : 1, cx = side * rnd(6, 11), cy = rnd(4, 9), cz = -rnd(12, 22), a0 = rnd(0, 6.28), n, s; fracT = 0.26;
      for (n = 0; n < FR; n++) { var a = a0 + n / FR * 2 * PI + rnd(-0.3, 0.3), x = cx, y = cy, z = cz, l = rnd(0.5, 1.15); for (s = 0; s < FS; s++) { a += rnd(-0.55, 0.55); var o = (STRIPS + n * FS + s) * 4, X = x + Math.cos(a) * l, Y = Math.max(0.4, y + Math.sin(a) * l), Z = z + rnd(-0.6, 0.6), w = 5.5 * (1 - s / FS); A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = w; B[o] = X; B[o + 1] = Y; B[o + 2] = Z; B[o + 3] = 5.5 * (1 - (s + 1) / FS); x = X; y = Y; z = Z; } }
      say('power', { level: 8, small: true, air: false });
    }

    // --------------------------------------------------------------------------------------------- the shell of air
    // One open cone, the tip ahead of the chest. White and wide for the pressure of sound, narrow and crimson for plasma, gold for the last one.
    var pts = []; for (i = 0; i <= 14; i++) { var q0 = i / 14; pts.push(new T.Vector2(0.02 + Math.pow(q0, 0.72), -q0)); } var cg = new T.LatheGeometry(pts, 44); cg.rotateX(PI / 2); cg.scale(1, 1, -1);
    var cU = { uA: { value: 0 }, uT: { value: 0 }, uR: { value: 1 }, uL: { value: 3 }, uHot: { value: 0 }, uDark: { value: 0 }, uC: { value: new T.Vector3() }, uC2: { value: new T.Vector3() } };
    var cone = new T.Mesh(cg, OL.inkMaterial({ uniforms: cU,
      vertexShader: 'uniform float uR,uL; varying vec3 vP; varying float vF; void main(){ vP=position; vec3 p=vec3(position.xy*uR,position.z*uL)+vec3(0.,1.02,-1.35); vec4 m=modelViewMatrix*vec4(p,1.); vec3 n=normalize(normalMatrix*normalize(vec3(position.xy/max(uR,.01),-.42/uL))); vF=1.-abs(dot(n,normalize(-m.xyz))); gl_Position=projectionMatrix*m; }',
      // inked edges and torn streaks, a new drawing twelve times a second. It is thin in the middle, so that the runner and the way stay clear
      fragmentShader: 'precision highp float; varying vec3 vP; varying float vF; uniform float uA,uT,uHot,uDark; uniform vec3 uC,uC2; ' + OL.inkNoise + 'void main(){ float t=floor(uT*12.)*.37, an=atan(vP.y,vP.x); vec2 s=vec2(an*4.6,vP.z*1.7-t*2.3); float n=an_(s)*.6+an_(s*vec2(2.7,1.3)+5.)*.4; float len=.52+.48*an_(vec2(an*3.2+9.,t)); float a=smoothstep(.47-.12*uHot,.62,n+.30*vF-.10)*smoothstep(len,len*.55,vP.z)*smoothstep(.0,.10,vP.z); a*=mix(.30,1.,smoothstep(.25,.85,vF)); a=clamp(a*uA,0.,1.); float in_=smoothstep(.60,.78,n+.25*vF); vec3 c=mix(uC,uC2,in_*(1.-.5*vP.z)); gl_FragColor=vec4(c*a,a*mix(mix(.30,.12,uHot),.96,uDark)); }' }));
    cone.frustumCulled = false; cone.visible = false; cone.renderOrder = 4.3; rig.add(cone);

    // --------------------------------------------------------------------------------------------- the moments
    var RING = [null, [0.3, 0.75, 2], [0.2, 1.1, 2.2], [1.4, 1.5, 1.7], [2.2, 0.25, 0.08], [1.4, 0.05, 0.05], [0.6, 1, 2.6], [2.4, 1.8, 0.9], [2.6, 0.15, 0.12]];
    /** A new stage. Only one at a time, and quietly while a barrier is speaking: that moment is bigger. */
    function reveal(n) {
      var big = api.epic.busy > 0 || api.epic.b > 0.3 || api.epic.hush || me.lb || (n === 3 && land.def.sound), air = land.def.air > 0, c = RING[n], y = Math.max(0, me.y) + 1, d; self.burst = 1; self.reveals++; self.last = n; runner.smear = Math.max(runner.smear, 0.7); if (big) return;
      say('power', { level: n, air: air }); fx.shake(0.10 + 0.05 * n); if (!api.reduced()) fx.fovV += 30 + 22 * n;
      fx.ring(api.X(), y, api.Z(), 0.5, 2.4 + 0.45 * n, 0.4, 0.14 + 0.03 * n, c, 0.75, 1, 0, 0); if (n > 3) { fx.ring(api.X(), Math.max(0, me.y) + 0.12, api.Z(), 0.5, 6 + 3 * n, 0.8, 0.6 + 0.2 * n, n === 5 ? [0.03, 0, 0.02] : c, 0.9, 0, 0, 0); fx.shock(0.2 + 0.1 * n, 0.5, 0.45); }
      for (d = 0; d < (12 + 5 * n) * fx.lite; d++) { var a = Math.random() * 2 * PI, s = rnd(4, 10 + 2 * n); api.ride(Math.cos(a) * 0.5, 1 + Math.sin(a) * 0.7, rnd(-1, 0.6), Math.cos(a) * s, Math.sin(a) * s, rnd(4, 22), rnd(0.3, 0.7), rnd(0.03, 0.10), n === 5 && d % 2 ? [0.03, 0, 0.015] : c, n === 5 && d % 2 ? 0 : 0.85, 0, 1, 1); }
      if (n === 5) { api.epic.front({ v: 420, w: 46, amp: 3.2, push: 0.8, k: 0.6, life: 2.6, col: [0.5, 0.05, 0.05] }); if (api.aura.strike) api.aura.strike(); }
    }
    /** The air dash: a clean white burst that reads at any speed, also a slow one. */
    self.dash = function () {
      var n; dashT = 0.46; runner.smear = 1; var ax = land.wrap(me.x - Math.sin(me.yaw) * 3.5), az = land.wrap(me.z - Math.cos(me.yaw) * 3.5), size = land.size; ax = (ax % size + size) % size; az = (az % size + size) % size; /* the rings hang a little way ahead: you burst through them */ fx.ring(ax, me.y + 1, az, 0.5, 4.2, 0.20, 0.20, [0.35, 0.75, 1.1], 0.8, 1, 0, 0); fx.ring(ax, me.y + 1, az, 0.2, 2.2, 0.16, 0.16, [1.0, 1.1, 1.2], 0.9, 1, 0, 0);
      for (n = 0; n < 30 * fx.lite; n++) { var a = Math.random() * 2 * PI, r = rnd(0.35, 1.5); api.ride(Math.cos(a) * r, 1.05 + Math.sin(a) * r, rnd(-2.5, 0.5), Math.cos(a) * 1.4, Math.sin(a) * 1.4, rnd(16, 46), rnd(0.22, 0.42), rnd(0.03, 0.075), n % 3 ? [0.7, 1.3, 2.2] : [2.2, 2.4, 2.6], 0.7, 0, 1, 1.6); }
    };

    // --------------------------------------------------------------------------------------- a hard stop, and what is left of it
    /** Called once, when a stop that was meant has come down from real speed. from: where the braking began. */
    self.halt = function (from) {
      var k = N.residual(Math.max(self.peak, from), from); if (!k || me.trip || me.beyond || me.lb || me.air || api.aura.on) return; self.restK = k; self.t = 0; self.dur = N.lasts(k); self.phase = 'plant'; self.from = Math.max(self.peak, from); self.tone = N.settle(0, self.from, false, land.def.sound); self.peak = 0;
      say('stop', { phase: 'plant', k: k, air: land.def.air > 0 }); runner.sqV -= 5; fx.shake(0.18 + 0.2 * k); var d = api.dust(), fxd = -Math.sin(me.yaw), fzd = -Math.cos(me.yaw), n;
      for (n = 0; n < (10 + 20 * k) * fx.lite; n++) { var a = rnd(-0.9, 0.9), s = rnd(5, 12 + 14 * k), x = fxd * Math.cos(a) - fzd * Math.sin(a), z = fzd * Math.cos(a) + fxd * Math.sin(a); api.puff(me.x + x * 0.6, Math.max(0, me.y) + 0.15, me.z + z * 0.6, x * s, rnd(0.4, 1.5 + 2 * k), z * s, rnd(0.35, 0.8), rnd(0.10, 0.24 + 0.14 * k), d[n % 3], 0, 3, 0, 0); }
    };
    /** What was behind you arrives. The pressure passes, half a second late, and goes on down the street. */
    function wave() {
      var k = self.restK, air = land.def.air > 0, y = Math.max(0, me.y), d = api.dust(), n; self.phase = 'rest'; self.waves++; say('stop', { phase: 'wave', k: k, air: air }); fx.shake(0.35 + 0.55 * k); fx.shock(0.7 + 0.9 * k, 0.5, 0.42); if (!api.reduced()) fx.fovV += 60 + 120 * k; runner.sqV -= 3;
      api.epic.front({ v: 150 + 380 * k, w: 16 + 30 * k, amp: me.water ? 0 : 0.8 + 4.5 * k, push: 0.5 + 0.7 * k, k: 0.4 + 0.45 * k, life: 1.8 + 2 * k, col: k > 0.6 ? [0.55, 0.10, 0.10] : [0.55, 0.7, 0.9] });
      fx.ring(api.X(), y + 0.14, api.Z(), 0.6, 10 + 24 * k, 0.8, 0.5 + 0.9 * k, RING[self.tone] || RING[2], 0.95, 0, 0, 0); fx.ring(api.X(), y + 0.12, api.Z(), 0.4, 6 + 12 * k, 1.5, 1.1, [0.04, 0.02, 0.04], 0.85, 0, 0, 0); if (k > 0.5) api.epic.boom(0, y + 1, 0, 0.5, 12 + 20 * k, 0.7, k > 0.6 ? '#FF2A18' : '#BFE4FF');
      for (n = 0; n < (26 + 60 * k) * fx.lite; n++) { var a = Math.random() * 2 * PI, s = rnd(7, 14 + 22 * k); api.puff(me.x + Math.cos(a), y + 0.2, me.z + Math.sin(a), Math.cos(a) * s, rnd(0.3, 1 + 3 * k), Math.sin(a) * s, rnd(0.4, 1.0), rnd(0.12, 0.3 + 0.22 * k), d[n % 3], 0, 2.5, 0, 0); }
      if (!me.water) api.chunks(me.x, y + 0.2, me.z, [d[1], [0.12, 0.10, 0.11]], (6 + 18 * k) * fx.lite, 0.3 + 0.35 * k, 5 + 10 * k); api.aura.split(k); if (k > 0.55) api.aura.strike();
      if (Math.hypot(api.inp.x, api.inp.z) < 0.12 && !api.inp.go && api.cam.look <= 0) { shot = { dist: 4.7, pitch: 0.0, yaw: 0.55, fov: 52, eye: 1.0, in: 0.9, hold: 1.5, out: 1.5 }; api.epic.shot(shot); }
    }
    function let_go() { if (shot) { if (shot.t < shot.in + shot.hold) api.epic.cut(0.45); shot = null; } }
    /** The aura takes it from here: it starts from what is still in the air. True when the wave has been already: then there is no second one. */
    self.merge = function () { if (self.phase === 'plant') { self.phase = ''; self.restK = self.rest = 0; return false; } let_go(); return self.phase === 'rest'; };
    self.clear = function () { self.phase = ''; self.rest = self.restK = self.t = self.words = 0; self.peak = 0; dashT = self.dashK = 0; fracT = 0; runner.plant = runner.bow = runner.susp = 0; self.burst = 0; shot = null; };
    /** Put down somewhere else, or on the way: nothing comes along, and the speed you arrive with is not an entrance. */
    self.reset = function () { self.clear(); synced = false; };

    /** Every frame, before the aura. live: false in tests that hold the game still. */
    self.frame = function (dt, sdt, run) {
      var red = api.reduced(), away = !run || !!me.trip || !!me.star || !!(api.epic.well && api.epic.well.fall), snd = land.def.sound, n, k, h; if (away || place !== land.id) { place = land.id; if (synced) self.reset(); }
      if (!synced && !away) { S = self.S = N.fresh(N.raw(me.v, me.beyond, snd)); for (n = 1; n <= S.stage; n++) S.shown[n] = 0; synced = true; }
      if (!away) { var up = N.track(S, me.v, me.beyond, snd, dt); if (up) reveal(up); self.peak = N.peak(self.peak, me.beyond ? 0 : me.v, dt); } self.stage = away ? 0 : S.stage;
      // the looks melt into each other, and never quite add up to more than one
      var calmed = me.lb || api.epic.ages.still() ? 0 : 1, rate = 1 - Math.exp(-dt * 5), sum = 0; for (n = 0; n < 9; n++) { W[n] += ((n === self.stage ? 1 : 0) - W[n]) * rate; if (n && W[n] < 0.004) W[n] = 0; sum += W[n]; }
      for (h = 0; h < KEYS.length; h++) { var key = KEYS[h], val = 0; for (n = 1; n < 9; n++) if (W[n]) val += W[n] * (LOOK[n][key] || 0); Q[key] = val / (sum || 1); } for (h = 0; h < 3; h++) { var a = 0, b = 0, w = 0; for (n = 1; n < 9; n++) if (W[n]) { a += W[n] * LOOK[n].c1[h]; b += W[n] * LOOK[n].core[h]; w += W[n]; } self.c1[h] = w ? a / w : 0; self.core[h] = w ? b / w : 0; }
      if (away || !calmed) for (h = 0; h < KEYS.length; h++) Q[KEYS[h]] *= 0;
      self.burst = Math.max(0, self.burst - dt * 1.5); dashT = Math.max(0, dashT - dt); self.dashK = smooth(0, 0.40, dashT);
      // after the stop
      if (self.phase) {
        self.t += dt; var go = api.inp.go && !api.inp.brake, stick = Math.hypot(api.inp.x, api.inp.z) > 0.12, moving = me.v > (stick && self.t > 0.45 ? 2.5 : 40) || me.air || !!me.climb; if (shot && (go || stick || api.cam.look > 0)) let_go();
        if (moving || go) { if (self.phase === 'plant' || self.phase === 'rest') { self.phase = 'gone'; let_go(); } }
        if (self.phase === 'plant' && self.t > 0.55) wave();
        if (self.phase === 'gone') { self.restK *= Math.exp(-dt * 3); if (self.restK < 0.02) self.phase = ''; }
        if (self.t >= self.dur) self.phase = ''; self.rest = self.phase ? N.fade(self.t, self.dur, self.restK) * smooth(0.1, 0.7, self.t) : 0; if (!self.phase) { self.restK = 0; shot = null; }
      }
      var stay = self.phase === 'plant' || self.phase === 'rest', down = stay ? 1 - smooth(1.2 + 0.7 * self.restK, 2.5 + 1.0 * self.restK, self.t) : 0; runner.plant = stay ? (runner.plant || 0) + (down - (runner.plant || 0)) * (1 - Math.exp(-dt * 26)) : (runner.plant || 0) * Math.exp(-dt * 16); if (runner.plant < 0.004) runner.plant = 0;
      runner.bow = stay ? 1 - smooth(0.38 * self.dur, 0.74 * self.dur, self.t) : (runner.bow || 0) * Math.exp(-dt * 12); if (runner.bow < 0.004) runner.bow = 0; runner.susp = stay && self.t > 0.55 ? smooth(0, 0.25, self.rest) : (runner.susp || 0) * Math.exp(-dt * 8); if (runner.susp < 0.004) runner.susp = 0;
      self.words = stay && self.t > 0.7 && self.restK > 0.5 ? 0.36 * smooth(0, 0.3, self.rest) : 0;
      // the runner
      k = self.dashK; runner.divU.value = Q.div * 0.96; runner.hover = Q.hover; runner.lofty = W[5] * calmed; runner.claw = W[4] * calmed; runner.echo = Math.max(Q.echo * 0.95, k); runner.ghostGap = k > 0.02 ? lerp(0.34, 0.80, k) : lerp(0.34, 0.95, Q.echo); runner.ghostX = Q.echo * 0.62; var gu = runner.ghostU; if (k > 0.02) { gu.uC.value.setRGB(0.42, 0.72, 1.15); gu.uC2.value.setRGB(0.08, 0.30, 1.1); } else if (Q.echo > 0.02) { gu.uC.value.setRGB(2.0, 0.10, 0.10); gu.uC2.value.setRGB(1.1, 0.05, 0.08); } else { gu.uC.value.set('#7FA4FF'); gu.uC2.value.set('#FF4D6A'); }
      self.hue.setRGB(Math.min(1, self.c1[0] * 0.5 + 0.35), Math.min(1, self.c1[1] * 0.45 + 0.3), Math.min(1, self.c1[2] * 0.45 + 0.25));
      // streams, twelve new drawings a second
      clock += sdt; if (clock > 1000) clock -= 1000; var tick = Math.floor(clock * 12); if (tick !== seed) { seed = tick; noise(); } var sk = Math.max(Q.strm * (0.85 + 0.6 * self.burst), k * 1.2); if (me.climb) sk *= 0.5; fracT -= dt;
      if (sk > 0.01 || fracT > -0.05) {
        streams.visible = true; body(); if (k > Q.strm) stream(k, 4.4, 0.02, 1.7, clock); else if (sk > 0.01) stream(sk, Q.len * (red ? 0.7 : 1) * (1 + 0.35 * self.burst), Q.jag, Q.wid, clock); else dark(0, STRIPS); if (fracT <= 0) dark(STRIPS, STRIPS + FR * FS);
        if (k > Q.strm) { uS.uCo.value.set(1.0, 1.35, 1.7); uS.uRi.value.set(0.12, 0.5, 1.3); uS.uDk.value = 0.25; } else { uS.uCo.value.fromArray(self.core); uS.uRi.value.fromArray(self.c1); uS.uDk.value = lerp(0.25, 1, Q.dk); } L_.a.needsUpdate = L_.b.needsUpdate = true;
      } else streams.visible = false;
      if (Q.frac > 0.6 && !red && on('Bend')) { fracNext -= dt; if (fracNext <= 0) { fracNext = rnd(2.6, 5.5); fracture(); } }
      // the cone
      var ck = Math.max(Q.cone * (1 + 0.5 * self.burst) * (me.climb ? 0 : 1), k * 0.6); cone.visible = ck > 0.01; if (cone.visible) { cU.uT.value = clock; cU.uA.value = Math.min(1.1, ck); var dashy = k * 0.6 > Q.cone; cU.uR.value = dashy ? 1.05 : Q.coneR / Math.max(0.01, W[3] + W[4] + W[5] + W[6] + W[7] || 1); cU.uL.value = dashy ? 4.0 : Math.max(1, Q.coneL / Math.max(0.01, W[3] + W[4] + W[5] + W[6] + W[7] || 1)); cU.uHot.value = dashy ? 0.5 : W[4]; if (dashy) { cU.uC.value.set(0.12, 0.42, 1.0); cU.uC2.value.set(0.8, 1.0, 1.2); } else { cU.uC.value.fromArray(self.c1).multiplyScalar(0.8); cU.uC2.value.fromArray(self.core); } cU.uDark.value = dashy ? 0 : W[5]; }
      // embers and stars. They keep pace, and stay out of the middle
      starT += sdt * fx.lite * (Q.ember * 34 + Q.star * 60) * (red ? 0.5 : 1); while (starT > 1) { starT -= 1; var th = Math.random() * 2 * PI; if (Q.star > Q.ember) { var r = rnd(1.6, 7); api.ride(Math.cos(th) * r, 1.4 + Math.abs(Math.sin(th)) * r, rnd(-16, 0), 0, 0, rnd(6, 26), rnd(0.5, 1.1), rnd(0.03, 0.10), Math.random() < 0.3 ? [2.6, 2.2, 1.5] : [1.2, 1.8, 3], 0.9, 0, 1, Math.random() < 0.4 ? 0.8 : 0); } else api.ride(Math.cos(th) * 0.5, rnd(0.1, 1.9), rnd(0, 1), Math.cos(th) * rnd(1, 4), rnd(0, 4), rnd(8, 30), rnd(0.3, 0.7), rnd(0.03, 0.09), Math.random() < 0.5 ? [2.6, 0.5, 0.1] : [2, 0.1, 0.06], 0.85, 0, 1, 1); }
      // what the streets, the lamps and the speakers hear of it
      self.awe = Math.max(Q.awe, self.rest, api.aura.k || 0); self.deep = Math.max(Q.deep, 0.42 * self.rest); self.rush = Math.max(k * 0.6, self.burst * 0.25); self.drawn = STRIPS;
    };
    /** How much is stored for the next start, 0 to 1, for the little bar. */
    self.charge = function () { return Math.max(api.aura.on || api.aura.k > 0.3 ? api.aura.k : 0, api.mo ? api.mo.store / OL.motion.STORE_MAX : 0); };
    self.cold = [streams, cone]; self.streams = streams; self.cone = cone;
    return self;
  };
})(typeof window !== 'undefined' ? window : globalThis);
