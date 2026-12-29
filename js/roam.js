/* Outrun Light: free running. Input, movement, camera, effects, HUD and the loop.
   Walk anywhere. Hold accelerate and you keep getting faster for as long as you hold it. */
(function () {
  'use strict';
  var OL = window.OL = window.OL || {}, L = OL.logic, T = window.THREE;
  function $(id) { return document.getElementById(id); }
  function problem(t) { $('start').classList.add('in'); $('problem').hidden = false; $('problemText').textContent = t; $('goText').hidden = true; }
  if (!T || !OL.Land || !OL.Runner || !OL.FX) { problem('The 3D library could not load. Check your connection, then reload the page.'); return; }
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, C = L.LIGHT, MACH = L.MACH;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function angle(a) { return a - 2 * PI * Math.floor((a + PI) / (2 * PI)); }
  function mod(a, n) { return ((a % n) + n) % n; }

  function audio(m, a, b) { try { var o = OL.audio; if (o && typeof o[m] === 'function') return o[m](a, b); } catch (e) { /* the game never depends on sound */ } }
  function say(name, data) { audio('event', name, data); }
  OL.say = say;
  var store = {
    get: function (k, d) { try { var v = window.localStorage.getItem('outrunlight.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { window.localStorage.setItem('outrunlight.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };

  // ------------------------------------------------------------------------------------- renderer
  var game = $('game'), canvas = $('view'), renderer;
  try { renderer = new T.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' }); if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2'); }
  catch (e) { problem('This game needs WebGL, which is not available in this browser. Try another browser, or turn on hardware acceleration.'); return; }
  renderer.info.autoReset = false;
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); problem('The graphics were interrupted. Reload the page to carry on.'); });
  var scene = new T.Scene(), camera = new T.PerspectiveCamera(58, 1, 0.2, 9000), land = new OL.Land(scene), SIZE = land.size;
  var rig = new T.Group(); rig.rotation.order = 'YXZ'; scene.add(rig);
  var runner = new OL.Runner(rig);

  // -------------------------------------------------------------------------------------- effects
  // The particle, vapour, glass and screen shaders come from fx.js. Here they are placed in an open world:
  // dust and rings stay where they were made, air and heat travel with the runner.
  var fx = Object.create(OL.FX.prototype);
  (function () {
    fx.r = renderer; fx.cam = camera; fx.runner = runner; fx.world = { stage: 0 }; fx.t = fx.real = 0; fx.lite = 1; fx.uT = { value: 0 }; fx.uS = { value: 0 }; fx.tsHold = [];
    fx.trauma = fx.flash = fx.fovKick = fx.fovV = fx.suck = 0; fx.lastFlash = -9; fx.shockT = 9; fx.shockK = 0; fx.shockAt = new T.Vector2(0.5, 0.5); fx.shardT = -1; fx.drain = 0; fx.beyond = 0;
    var uO = fx.uO = { value: new T.Vector2() }, W = function (v) { return v + '.xz=mod(' + v + '.xz-uO+4096.,8192.)-4096.;'; };
    fx.scene = scene; fx._particles(); fx._rings(); fx._debris(); fx.scene = rig; fx._streaks(); fx._ribbons(); fx._shells(); fx.scene = scene; fx._post(); fx._shards();
    function patch(mesh, pairs) { var m = mesh.material, s = m.vertexShader; pairs.forEach(function (p) { if (s.indexOf(p[0]) < 0) throw new Error('effect patch: ' + p[0]); s = s.split(p[0]).join(p[1]); }); m.vertexShader = 'uniform vec2 uO;\n' + s; m.uniforms.uO = uO; }
    patch(fx.pMesh, [['p.z+=(uS-aX.x)*aX.y;', W('p')], ['p2.z+=(uS-aX.x)*aX.y+aX.y*aS.w*.6;', W('p2')]]);
    patch(fx.rMesh, [['p.z+=(uS-aO.y)*aO.z;', W('p')], ['vec3(position.xy*r,0.)', 'vec3(position.x*r*cos(aO.y),position.y*r,-position.x*r*sin(aO.y))']]);
    patch(fx.dMesh, [['q.y-=11.*t*t; if(q.y<.15) q.y=.15+abs(sin(t*9.))*.5*exp(-t);', 'q.y-=11.*t*t;' + W('q')]]);
    [fx.sMesh, fx.wMesh, fx.bow.m, fx.flame.m].forEach(function (m) { patch(m, [['viewMatrix', 'modelViewMatrix']]); });
    var P = fx.quad.material; fx.pU.uBey = { value: 0 }; fx.pU.uBeyC = { value: new T.Color('#FBF3E0') };
    P.fragmentShader = P.fragmentShader.replace('uniform vec4 uShock,uTint;', 'uniform vec4 uShock,uTint; uniform float uBey; uniform vec3 uBeyC;')
      .replace(' c=mix(c,vec3(1.),uFlash);', ' if(uBey>.001+vU.x*1e-9){ float bl=dot(c,vec3(.2126,.7152,.0722)); vec3 pal=mix(uBeyC,vec3(.045,.03,.10),smoothstep(.30,.02,bl)*.0+smoothstep(.10,.62,bl)); pal=mix(pal,uBeyC*.72,smoothstep(.02,.10,bl)*(1.-smoothstep(.10,.30,bl))); float hot=smoothstep(.16,.4,c.r-max(c.g,c.b)*1.15); c=mix(c,mix(pal,c*1.1,hot),uBey); }\n c=mix(c,vec3(1.),uFlash);');
  })();
  var DUST = { city: ['#E6DAC8', '#BFB2A6', '#FFFFFF'], town: ['#E6DAC8', '#BFB2A6', '#FFFFFF'], desert: ['#F3D49A', '#E0A458', '#FFF0CF'], mountain: ['#FFFFFF', '#D9E6F5', '#A89AA0'], forest: ['#5FA05A', '#C9A06A', '#E8D3A4'], meadow: ['#7CC654', '#E8D3A4', '#F0E2B4'], sea: ['#FFFFFF', '#BFF6FF', '#7FE0F0'], hot: ['#FFD21E', '#FF7A1A', '#FFF0CF'], bits: ['#8A5A34', '#3E9A3A', '#57B545'], moon: ['#D9DCE8', '#A9ACBC', '#FFFFFF'], mars: ['#E8935A', '#C4562E', '#F6C79A'], stone: ['#8E7F86', '#C9BBC0', '#6E6268'], wall: ['#C96A44', '#FFE9C8', '#14121C'], glass: ['#FFFFFF', '#BFE4F8', '#2A3348'] };
  Object.keys(DUST).forEach(function (k) { DUST[k] = DUST[k].map(function (h) { var c = new T.Color(h); return [c.r, c.g, c.b]; }); });
  var lost = null, trek = null, saga = null, this_ = null, mo = null, drill = null, MO = OL.motion;                                       // trek: the way between the worlds, see voyage.js
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  // a glowing path along the way you came, and the dark one a drift leaves
  function ribbon(n) {
    var g = new T.BufferGeometry(), P = new Float32Array(n * 6), A = new Float32Array(n * 4), ix = [], pts = [], i; for (i = 0; i < n; i++) { pts.push({ x: 0, y: 0, z: 0, nx: 1, nz: 0, on: 0, t: -9 }); A[i * 4] = -1; A[i * 4 + 2] = 1; if (i < n - 1) { var b = i * 2; ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } }
    var pa = new T.BufferAttribute(P, 3).setUsage(T.DynamicDrawUsage), aa = new T.BufferAttribute(A, 2).setUsage(T.DynamicDrawUsage); g.setAttribute('position', pa); g.setAttribute('aS', aa); g.setIndex(ix);
    var U = { uC: { value: new T.Color('#FF5A1F') }, uC2: { value: new T.Color('#FFE9A0') }, uA: { value: 0 } };
    var m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: 'attribute vec2 aS; varying vec2 v; void main(){ v=aS; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 v; uniform vec3 uC,uC2; uniform float uA; void main(){ float x=abs(v.x); float a=v.y*uA*smoothstep(1.,.55,x); float core=smoothstep(.45,.0,x); gl_FragColor=vec4(mix(uC,uC2,core)*a,a*.45); }' })); m.frustumCulled = false; m.renderOrder = 1; scene.add(m);
    var head = 0, last = 0;
    return {
      add: function (x, y, z, yaw, k, now) { head = (head + 1) % n; var p = pts[head]; p.x = x; p.y = y; p.z = z; p.nx = Math.cos(yaw); p.nz = -Math.sin(yaw); p.on = k; p.t = now; last = now; },
      draw: function (px, pz, now, wide, amount, c1, c2, life) {
        m.visible = amount > 0.01 || now - last < life; if (!m.visible) return; U.uC.value.lerp(c1, 0.1); U.uC2.value.lerp(c2, 0.1); U.uA.value = 1;
        for (var i = 0; i < n; i++) { var p = pts[(head - i + n) % n], age = (now - p.t) / life, k = p.on * clamp(1 - age, 0, 1), w = wide * (0.5 + 0.7 * k), dx = land.wrap(p.x - px), dz = land.wrap(p.z - pz); if (i && Math.abs(dx) + Math.abs(dz) > 3900) k = 0; var o = i * 6; P[o] = dx - p.nx * w; P[o + 1] = p.y; P[o + 2] = dz - p.nz * w; P[o + 3] = dx + p.nx * w; P[o + 4] = p.y; P[o + 5] = dz + p.nz * w; A[i * 4 + 1] = A[i * 4 + 3] = k; }
        pa.needsUpdate = aa.needsUpdate = true;
      }
    };
  }
  var trail = ribbon(110), skid = [ribbon(70), ribbon(70)];

  // --------------------------------------------------------------------------------------- the player
  var me = { v: 0, w: 0, x: 30, z: 62, y: 0, vy: 0, up: 0, yaw: 0, lean: 0, tilt: 0, air: false, airT: 0, airDur: 1, climb: false, top: 0, brake: 0, water: false, ground: 0, accel: false, km: 0, t: 0, place: null, passed: 0, stage: 1, boomed: false, choked: false, lb: 0, lbT: 0, beyond: false, peak: 0, combo: 0, dj: 0, slam: false, focus: 0, trip: null, turnAcc: 0, holdJ: 0, eta: 0, factor: 1, own: 0, ahead: 0, vSet: 0 }, play = null, epic = null, R = OL.time;
  me.y = land.ground(me.x, me.z);
  var body = { free: true, u: 0, v: 0, jumpT: -1, jumpDur: 1, slideT: 0, over: 0, slam: false, x: 0, y: 0, wind: 1.5, invuln: 0 };
  var cam = { yaw: 0.0, pitch: 0.16, dist: 5.4, y: me.y, look: 0, fov: 58, lag: 0 };
  var inp = { x: 0, z: 0, go: false, jump: 0, jumpHeld: false, focus: false, slam: 0, brake: false, act: 0, actHeld: false };
  var hit = {}, tch = {}, mode = 'menu', reduce = store.get('reduce', null), best = store.get('freebest', 0);
  if (!Number.isFinite(best) || best < 0) best = 0;
  if (typeof reduce !== 'boolean') reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /** Metres per second over the ground. True to life up to 1,080 km/h, then it grows more slowly so the land can still be seen. */
  function pace(v) { var m = v / 3.6; if (land.id === 'globe') return Math.min(m / land.globe.S, 340); return m < 300 ? m : 300 * (1 + 1.1 * Math.log(m / 300)); }
  /** May this kind of effect be used? Shake, Flash, Bend, Blur, Roll or Manga. Reduce effects goes before all of them, except where a calm version is asked for. */
  function fxOn(n, calm) { return (calm || !reduce) && !(play && play.save.opt['fx' + n] === false); }
  function burst(x, y, z, cols, n, size, up) { fx.world.stage = 0; for (var i = 0; i < n; i++) { var j = fx.D.next(), a = fx.D.at, p = a.aP.array, v = a.aV.array, k = a.aC.array, s = a.aS.array, c = pick(cols), dx = -Math.sin(me.yaw), dz = -Math.cos(me.yaw), f = Math.min(me.w, 1500) * rnd(0.55, 0.93);
    p[j] = mod(x, SIZE) + rnd(-size, size); p[j + 1] = y + rnd(0, up); p[j + 2] = mod(z, SIZE) + rnd(-size, size); p[j + 3] = fx.t; v[j] = dx * f + rnd(-7, 7); v[j + 1] = rnd(4, 14); v[j + 2] = dz * f + rnd(-7, 7); v[j + 3] = rnd(0.8, 1.6); k[j] = c[0]; k[j + 1] = c[1]; k[j + 2] = c[2]; k[j + 3] = rnd(0.12, 0.42); s[j] = Math.random(); s[j + 1] = Math.random(); s[j + 2] = Math.random(); s[j + 3] = rnd(4, 14); fx.D.life[j / 4] = fx.t + v[j + 3]; } }
  // Spray and dust ride along for a moment before falling behind: otherwise they are gone before they can be seen.
  function wake_(x, y, z, side, out, up, life, size, c, add, grav, shape, stretch) { var dx = -Math.sin(me.yaw), dz = -Math.cos(me.yaw), f = Math.max(0, me.w - rnd(5, 12 + Math.min(me.w, 900) * 0.045)); fx.emit(mod(x, SIZE), y, mod(z, SIZE), dx * f - dz * side * out, up, dz * f + dx * side * out, life, size, c, add, grav, 0.32, 0, 0, shape, stretch || 0); }
  function puff(x, y, z, vx, vy, vz, life, size, c, add, grav, shape, stretch) { fx.emit(mod(x, SIZE), y, mod(z, SIZE), vx, vy, vz, life, size, c, add, grav, 1.6, 0, 0, shape, stretch || 0); }
  var smashT = 0;
  function smashSound(kind) { if (play) { if (kind === 'car') { play.count('crash'); kind = 'block'; } else play.count('lumber'); } if (fx.real - smashT > (me.v < 1000 ? 0.07 : me.v < 1e5 ? 0.35 : 1.4)) { smashT = fx.real; say('smash', { side: rnd(-0.6, 0.6), kind: kind }); } }
  function dustOf() { return me.water ? DUST.sea : DUST[me.place ? me.place.id : 'meadow'] || DUST.meadow; }

  function launch(vy, fromJump) { if (fromJump) me.hop = true; /* you have jumped, and have not stood on anything since */
    if (!me.air) me.fellFrom = me.y; me.air = true; me.airT = 0; me.vy = vy; me.climb = false; var G = gravity(); me.airDur = clamp(2 * vy / G, 0.5, 1.5); me.dj = 0; runner.jump(me.v > 30 ? me.v : 10);
    if (fromJump) { say('jump'); var d = dustOf(); fx.ring(mod(me.x, SIZE), me.y + 0.08, mod(me.z, SIZE), 0.3, 1.6 + me.w * 0.02, 0.4, 0.22, d[2], 0.8, 0, 0, 0); }
  }
  function gravity() { return (21 + Math.min(me.w, 1200) * 0.05) * (me.lb ? 6 : 1) * land.def.g; }
  /** The ground answers a slam: a ring races out and flattens what it meets. */
  function shockwave(k) {
    var R = 14 + 34 * k, i, a, s, d = dustOf(), n = 0, X = mod(me.x, SIZE), Z = mod(me.z, SIZE); say('slam'); fx.shake(0.5 + 0.4 * k); fx.fovV -= 90; fx.slow(0.07, 0.2); fx.shock(0.7 * k, 0.5, 0.35);
    fx.ring(X, me.y + 0.1, Z, 0.5, R, 0.6, 2.4, d[2], 0.95, 0, 0, 0); fx.ring(X, me.y + 0.12, Z, 0.4, 5 + 4 * k, 1.1, 1, [1, 1, 1], 0.9, 0, 0, 1);
    for (i = 0; i < 40 + 60 * k; i++) { a = Math.random() * 2 * PI; s = rnd(8, 16 + 30 * k); puff(me.x, me.y + 0.2, me.z, Math.cos(a) * s, rnd(1, 7), Math.sin(a) * s, rnd(0.6, 1.2), rnd(0.2, 0.8), pick(d), 0, 5, 0); }
    for (var b = -3; b <= 3; b++) for (a = -3; a <= 3; a++) if (land.touch(me.x + a * 16, me.z + b * 16, 9, tch) && Math.hypot(land.wrap(tch.x - me.x), land.wrap(tch.z - me.z)) < R) { land.breakAt(tch.k); if (play) play.count('lumber'); if (n++ < 9) burst(tch.x, me.y + 0.3, tch.z, DUST.bits, 9, 0.6, 3); }
    land.cars.forEach(function (c) { if (c.near && c.gone <= 0 && Math.hypot(land.wrap(c.x - me.x), land.wrap(c.z - me.z)) < R) { c.gone = 25; if (play) play.count('crash'); burst(c.x, c.y + 0.4, c.z, DUST.hot, 20, 1.2, 1.2); } });
  }
  function splash(k) {
    say('splash', { strength: k }); fx.ring(mod(me.x, SIZE), 0.1, mod(me.z, SIZE), 0.4, 3 + 12 * k, 0.9, 0.5 + k, [1, 1, 1], 0.9, 0, 0, 0);
    for (var i = 0; i < 26 + 60 * k; i++) { var a = Math.random() * 2 * PI, s = rnd(1, 4 + 8 * k), f = me.w * rnd(0.6, 0.95); fx.emit(mod(me.x, SIZE), 0.1, mod(me.z, SIZE), Math.cos(a) * s - Math.sin(me.yaw) * f, rnd(3, 7 + 12 * k), Math.sin(a) * s - Math.cos(me.yaw) * f, rnd(0.6, 1.3), i % 3 ? rnd(0.06, 0.16) : rnd(0.3, 0.7), pick(DUST.sea), 0.1, 17, 0.3, 0, 0, i % 3 ? 1 : 0, 0.3); }
  }
  function touchdown() {
    var k = clamp(-me.vy / 60, 0, 1), d = dustOf(); me.vy0 = me.vy; me.air = false; me.vy = 0; if (mo) mo.landed(k); var fell = Math.max(0, (me.fellFrom || me.y) - me.y), hard = clamp((fell - 26) / 190, 0, 1.1) + (me.slam ? 0.28 + clamp((-0.0 - me.vy0 - 70) / 260, 0, 0.45) : 0) + (me.slam || fell > 40 ? 0.35 * smooth(400, 6000, me.v) : 0); me.fellFrom = undefined;
    if (me.slam) { me.slam = false; shockwave(clamp(k + 0.35, 0.4, 1.4)); } if (epic && hard > 0.27 && !me.lb) epic.impact(Math.min(hard, 1.6)); runner.land(k); say('land', { strength: clamp(0.25 + k, 0, 1) }); fx.shake(0.08 + 0.5 * k); cam.lag -= 0.25 + k;
    fx.ring(mod(me.x, SIZE), me.y + 0.08, mod(me.z, SIZE), 0.4, 2 + 14 * k, 0.45 + 0.3 * k, 0.3 + k, d[2], 0.9, 0, 0, 0);
    for (var i = 0; i < 8 + 50 * k; i++) { var a = Math.random() * 2 * PI, s = rnd(2, 6 + 22 * k); puff(me.x, me.y + 0.15, me.z, Math.cos(a) * s, rnd(1, 4 + 8 * k), Math.sin(a) * s, rnd(0.5, 1.1), rnd(0.12, 0.3 + 0.5 * k), pick(d), 0, 5, 0); }
  }

  function surge() { // the kick when you press accelerate
    if (fx.real - (me.surged || -9) < 0.6 || mode !== 'run') return; me.surged = fx.real; var k = smooth(5, 300, me.v), d = dustOf(), i; fx.fovV += 50 + 90 * k; fx.shake(0.1 + 0.2 * k); runner.sqV -= 3;
    fx.ring(mod(me.x, SIZE), me.y + (me.air ? 1 : 0.1), mod(me.z, SIZE), 0.3, 2.4 + 6 * k, 0.4, 0.35 + 0.4 * k, me.v > 300 ? DUST.hot[0] : d[2], 0.9, me.air ? 1 : 0, 0, 0);
    if (!me.air) for (i = 0; i < 14 + 26 * k; i++) wake_(me.x, Math.max(me.y, 0) + 0.12, me.z, i % 2 ? -1 : 1, rnd(0.5, 5 + 4 * k), rnd(0.8, 3 + 3 * k), rnd(0.5, 1), rnd(0.12, 0.4 + 0.4 * k), pick(d), 0, 3, 0, 0);
  }

  // ------------------------------------------------------------------------------------------------- rivals
  // Whatever you are about to outrun shows up beside you. How far ahead it is comes straight from your two speeds:
  // match it and you run level, hold back and it stays in front, push on and it falls away.
  var rivals = (function () {
    var m = OL.kit.mat({}), models = OL.buildThings(m, OL.kit.mat({}, true)), list = L.THINGS.map(function (t) { var g = models[t.key]; if (!g) return null; g.visible = false; g.userData.side = t.side; scene.add(g); return { t: t, g: g, done: false, k: 9, show: 0 }; }), time = 0;
    return function (dt, on) {
      time += dt; var v = me.v, dx = -Math.sin(me.yaw), dz = -Math.cos(me.yaw), sm = 1 - Math.exp(-dt * 7);
      for (var i = 0; i < list.length; i++) {
        var r = list[i]; if (!r) continue; var T0 = r.t.kmh, q = Math.log(T0 / Math.max(v, 0.1)), u = r.g.userData, flies = !!u.y || i > 5, ahead = q > 0 ? 85 * q / 0.6 : 46 * q / 0.22;
        if (v < T0 * 0.5) { r.done = false; r.k = 9; } if (ahead < 0 && r.k > 8 && !r.done) r.k = 0; if (r.k < 9) r.k += dt; if (ahead < -30) r.done = true;
        var vis = on && !r.done && !(epic.busy > 0) && epic.ages.log < 1.5 && !(land.id === 'globe' && land.globe.age.back > 100) && i >= me.passed - 1 && i <= me.passed && ahead < 95 && me.lb < 2 && !me.climb && !me.beyond && !me.trip && (i > 6 || land.id === 'earth' || (land.id === 'globe' && land.globe.S < 1.4)), lat = r.t.side * (u.x || 3.6), px = dx * ahead - dz * lat, pz = dz * ahead + dx * lat, y = me.y;
        if (vis && !flies) { land.probe(me.x + px, me.z + pz, tch, false); if (tch.kind === 1 || tch.g < -0.2) vis = false; y = Math.max(tch.g, 0); } else if (vis) y = Math.max(me.y, land.ground(me.x + px, me.z + pz), 0) + (u.y || 2.5);
        r.show += ((vis ? 1 : 0) - r.show) * sm; r.g.visible = r.show > 0.03; if (!r.g.visible) { r.y = undefined; continue; }
        r.y = r.y === undefined ? y : r.y + (y - r.y) * (1 - Math.exp(-dt * 12)); r.g.rotation.set(0, 0, 0); r.g.scale.setScalar(1); r.g.position.set(0, 0, 0); if (u.anim) u.anim.call(r.g, time * (flies ? 1 : 0.8 + 0.4 * Math.min(1, v / T0))); if (u.react && r.k < 1.3) u.react.call(r.g, r.k, 1 - r.k / 1.3);
        var ox = r.g.position.x, oy = r.g.position.y, oz = r.g.position.z; r.g.rotation.y += me.yaw; r.g.rotation.order = 'YXZ'; r.g.scale.multiplyScalar(r.show); r.g.position.set(px - dz * ox - dx * oz, r.y + oy, pz + dx * ox - dz * oz);
      }
    };
  })();

  // --------------------------------------------------------------------------- lightning round the runner
  var sparks = (function () {
    var B = 7, S = 7, n = B * S, P = new Float32Array(n * 12), I = [], i, g = new T.BufferGeometry(), next = 0; for (i = 0; i < n; i++) { var b = i * 4; I.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    var pa = new T.BufferAttribute(P, 3).setUsage(T.DynamicDrawUsage); g.setAttribute('position', pa); g.setIndex(I); var mat = new T.MeshBasicMaterial({ color: '#FFE9A0', transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }), m = new T.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 9; rig.add(m);
    return function (dt, k, tone) {
      m.visible = k > 0.02; if (!m.visible) return; mat.color.copy(tone); mat.opacity = Math.min(1, 0.55 + 0.45 * k); if ((next -= dt) > 0) return; next = 0.045;
      for (var b = 0; b < B; b++) { var on = Math.random() < 0.35 + 0.6 * k, a = Math.random() * 2 * PI, x = Math.cos(a) * 0.35, y = rnd(0.3, 1.7), z = rnd(-0.3, 0.3), vx = Math.cos(a), vy = rnd(-0.6, 0.7), len = rnd(0.12, 0.24) * (1 + 1.4 * k);
        for (var s = 0; s < S; s++) { var o = (b * S + s) * 12, nx = x + vx * len * rnd(0.1, 1) + rnd(-0.16, 0.16), ny = Math.max(0.05, y + vy * len + rnd(-0.2, 0.2)), nz = z + len * rnd(0.8, 2.6), w = on ? 0.02 * (1 - s / S) + 0.004 : 0; P[o] = x - w; P[o + 1] = y + w; P[o + 2] = z; P[o + 3] = x + w; P[o + 4] = y - w; P[o + 5] = z; P[o + 6] = nx + w; P[o + 7] = ny - w; P[o + 8] = nz; P[o + 9] = nx - w; P[o + 10] = ny + w; P[o + 11] = nz; x = nx; y = ny; z = nz; } }
      pa.needsUpdate = true;
    };
  })();

  // ------------------------------------------------------------------------------------------- whirlwinds
  var whirl = (function () {
    var pts = [], i; for (i = 0; i <= 16; i++) { var q = i / 16; pts.push(new T.Vector2(5 + 8 * q + 22 * q * q * q, q * 95)); }
    var U = { uT: fx.uT, uA: { value: 0 }, uC: { value: new T.Color('#FFFFFF') } }, m = new T.Mesh(new T.LatheGeometry(pts, 40), new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: 'varying vec2 vU; varying vec3 vN,vV; uniform float uT; void main(){ vU=uv; vec3 p=position; float b=p.y/95.; p.x+=sin(uT*2.1+b*5.)*7.*b; p.z+=cos(uT*1.7+b*4.)*7.*b; vec4 mv=modelViewMatrix*vec4(p,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }', fragmentShader: 'precision highp float; varying vec2 vU; varying vec3 vN,vV; uniform float uT,uA; uniform vec3 uC; void main(){ float s=sin(vU.x*37.7-uT*11.+vU.y*34.)*.5+.5; float s2=sin(vU.x*18.85-uT*17.+vU.y*61.)*.5+.5; float e=1.-abs(dot(vN,vV)); float a=(.34+.5*smoothstep(.45,.9,s)+.4*smoothstep(.6,1.,s2))*(.5+.5*e)*smoothstep(0.,.06,vU.y)*(1.-smoothstep(.72,1.,vU.y))*uA; gl_FragColor=vec4(uC*(.55+.6*s),min(a,.92)); }' })); m.visible = false; m.frustumCulled = false; m.renderOrder = 4; scene.add(m);
    return { on: 0, x: 0, z: 0, t: 0, m: m, U: U };
  })();
  function circles(da, dt) { // two full turns the same way, at speed, and the air starts to climb
    if (!land.def.air) return;
    if (me.v < 110 || me.air || me.climb || me.trip || (da > 0) !== (me.turnAcc > 0)) { me.turnAcc = Math.abs(da) > 1e-5 && me.v >= 110 && !me.air ? da : me.turnAcc * Math.exp(-dt * 3); me.turnT = 0; return; }
    me.turnT = (me.turnT || 0) + dt; if (Math.abs(da) / Math.max(dt, 1e-4) < 0.55) me.turnAcc *= Math.exp(-dt * 2); me.turnAcc += da; if (Math.abs(me.turnAcc) < 4 * PI || whirl.on > 0) return;
    var w = da / dt, R = me.w / Math.abs(w), s = w > 0 ? 1 : -1; whirl.x = mod(me.x - Math.cos(me.yaw) * R * s, SIZE); whirl.z = mod(me.z + Math.sin(me.yaw) * R * s, SIZE); whirl.on = 14; whirl.t = 0; me.turnAcc = 0; say('whirl'); if (play) play.earn('whirl'); hud.big('Whirlwind');
  }
  function storm(dt) {
    if (whirl.on <= 0) { whirl.m.visible = false; return; } whirl.on -= dt; whirl.t += dt; var x = land.wrap(whirl.x - me.x), z = land.wrap(whirl.z - me.z), g = Math.max(0, land.ground(whirl.x, whirl.z)), k = smooth(0, 1.4, whirl.t) * smooth(0, 1.5, whirl.on), d = Math.hypot(x, z), c = pick(dustOf()), a, i;
    whirl.m.visible = true; whirl.m.position.set(x, g, z); whirl.m.scale.set(k, k, k); whirl.U.uA.value = k; var dc = dustOf()[1]; whirl.U.uC.value.setRGB(dc[0] * 0.7 + 0.3, dc[1] * 0.7 + 0.3, dc[2] * 0.7 + 0.3);
    for (i = 0; i < 5; i++) { a = Math.random() * 2 * PI; var r = rnd(3, 13); puff(whirl.x + Math.cos(a) * r, g + rnd(0, 6), whirl.z + Math.sin(a) * r, -Math.sin(a) * 24, rnd(12, 34), Math.cos(a) * 24, rnd(0.6, 1.3), rnd(0.15, 0.6), c, 0, 0, Math.random() < 0.5 ? 2 : 0); }
    if (whirl.t > 0.8 && Math.random() < dt * 8 && land.touch(whirl.x + rnd(-24, 24), whirl.z + rnd(-24, 24), 9, tch)) { land.breakAt(tch.k); burst(tch.x, g + 1, tch.z, DUST.bits, 10, 1, 4); if (play) play.count('lumber'); }
    if (whirl.t > 0.8 && d < 15 && me.y < g + 40 && !(me.vy > 40) && !me.trip) { me.climb = false; launch(88, false); me.airDur = 2.4; fx.shake(0.4); fx.fovV += 120; say('launch'); }
  }

  // -------------------------------------------------------------------------------- from world to world
  /** The planet turns and shrinks under the runner. Headings and heights change with it. */
  function follow(dt) {
    var g = land.globe, rev = epic.ages.rev; g.move(me.x, me.z, me.v, dt, me.trip ? 1 : rev > 0.05 ? -14400 * rev : me.factor, reduce);
    if (g.turn) { me.yaw = angle(me.yaw + g.turn); cam.yaw = angle(cam.yaw + g.turn); }
    if (g.lift) { me.y += g.lift; cam.y += g.lift; cam.py += g.lift; me.top += g.lift; }
    // Kinetic Island floats at 0 north, 0 east. Slow down on it and you are home, with everything that lives there.
    if (g.city && g.city.of.home && g.S < 1.02 && me.v < 900 && !me.trip && !me.lb) {
      var o = g._fromCity(g.p), x = o.x, z = o.z, y = me.y, phase = land.phase; if (Math.max(Math.abs(x), Math.abs(z)) > 2300) return;
      if (epic) epic.clearPits(); land.travel('earth'); land.phase = phase; me.x = mod(x, SIZE); me.z = mod(z, SIZE); me.y = Math.max(me.air ? y : -99, Math.max(land.probe(me.x, me.z, hit, false).g, 0)); cam.y += me.y - y; cam.py = me.y; me.climb = false; me.place = null; g.dest = null; hud.world(); play.arrived('earth'); hud.big('Kinetic Island');
    }
  }
  /** The barrier at orbit speed: the island turns out to be one small place on a whole Earth, and you are already running round it. */
  function widen() {
    var g = land.globe, q = epic.star.phase; if (!me.open) return; if (me.v < land.def.escape / Math.SQRT2 * 0.6 || land.id !== 'earth') { me.open = false; return; }
    if (!g.ready || me.lb || me.trip || me.beyond || me.climb || me.star || me.holdJ > 0 || epic.hush || play.race() || (q && q !== 'shower')) return;
    var p = mod(land.phase, 1), y = Math.max(0, land.probe(me.x, me.z, hit, true).g), x = land.wrap(me.x) / 111194.93, z = -land.wrap(me.z) / 111194.93, noon = Math.acos(clamp(Math.cos(2 * PI * p) / 2.4, -1, 1)) * 180 / PI; if (noon < 88) noon = Math.min(noon, 34); me.open = false;     // by day the Sun stands high enough to light all you are about to see

    epic.clearPits(); land.travel('globe'); g.ax = me.x; g.az = me.z; g.setAt(z, x); g.sunLon = x + (p > 0.5 ? noon : -noon);       // the same place, at the same time of day
    var n = Math.max(land.probe(me.x, me.z, hit, true).g, 0) - y; me.y += n; cam.y += n; cam.py += n; me.place = null; g.dest = null; whirl.on = 0; hud.world(); play.arrived('globe'); saga.mark('world'); say('widen');
    g.wide = 1; hud.title('The whole Earth', 1, 'Orbit speed, ' + L.plainSpeed(Math.round(land.def.escape / Math.SQRT2)));
    epic.shot({ dist: 34, pitch: 0.78, yaw: 0, fov: 92, in: 0.7, hold: 2.3, out: 2.2 }); fx.fovV += 120;
  }
  /** From the title. Every game begins in the Lost Valley, 66 million years ago. */
  function enter() { if (lost.staged) { me.yaw = 0; me.slip = 0; } begin(); lost.enter(); }
  function depart(to, at, long) { if (lost && (to === 'lost' || land.id === 'lost') && !me.trip && !me.lb) { if (me.star) return; lost.jump(to, at); return; } // up through the sky, along the road of light, and down onto somewhere else
    if (me.trip || me.lb || me.star || !OL.WORLDS[to]) return; if (play && !at && land.def.escape) play.note('escape', land.def.escape); me.trip = { t: 0, to: to, at: at || null, y: me.y, there: false, long: !!long }; trek.start(land.id, to, !!long); me.canL = me.canE = 0; me.air = true; me.airT = 0; me.airDur = 1.5; me.climb = me.slam = false; me.water = false; if (mo) mo.reset(); if (epic) { epic.well.fall = null; if (me.beyond) epic.ages.landed(); } me.beyond = false; me.holdJ = me.focus = me.brake = me.up = 0;
    me.accel = me.wasGo = me.wasPhased = false; whirl.on = 0; if (play) play.stopRace(); if (epic) epic.stopAll(); say('depart', { long: !!long }); fx.fovV += 160; fx.shake(0.8); inp.jump = 0;
    for (var i = 0; i < 4; i++) fx.ring(mod(me.x, SIZE), me.y + 0.1 + i * 0.4, mod(me.z, SIZE), 1, 20 + 14 * i, 0.7 + 0.15 * i, 2, [1, 1, 1], 0.9, 0, 0, 0);
  }
  /** Never land on a roof: step out into the nearest street. */
  function street() {
    me.y = 1e6; var x = me.x, z = me.z; for (var r = 0; r < 90; r += 7) for (var a = 0; a < 12; a++) { me.x = mod(x + Math.sin(a * PI / 6) * r, SIZE); me.z = mod(z + Math.cos(a * PI / 6) * r, SIZE); var p = land.probe(me.x, me.z, hit, false); if (p.kind !== 1 || p.cell < 0) return; }
    me.x = x; me.z = z;
  }
  /** The direction with the most room to run: no walls and no water for as far as possible. */
  function clearest() {
    var best = 0, most = -1; for (var a = 0; a < 16; a++) { var y = a * PI / 8, r = 3; while (r < 160) { var p = land.probe(me.x - Math.sin(y) * r, me.z - Math.cos(y) * r, hit, false); if (p.kind === 1 || p.g < 0) break; r += 5; } if (r > most) { most = r; best = y; } } return best;
  }
  // The way: up until the world below is a ball, along the road of light, and down through the fire. The menu takes the same way, quickly.
  var PACE = { long: [1.7, 7.4, 1.95], quick: [1.0, 0.85, 1.4] }, TOP = 2600;
  function voyage(dt) {
    var t = me.trip, P = t.long ? PACE.long : PACE.quick, k, i; t.t += dt; me.vy = 0; me.turnAcc = 0;
    if (!t.there) {
      if (!t.space) {
        inp.jump = inp.slam = 0; me.air = true; k = Math.min(1, t.t / P[0]); me.y = t.y + TOP * k * k * k; me.v = Math.max(me.v, 900); if (trek.on) trek.rise(dt, k);
        for (i = 0; i < 6; i++) puff(me.x + rnd(-0.6, 0.6), me.y - 1, me.z + rnd(-0.6, 0.6), rnd(-6, 6), -rnd(20, 90), rnd(-6, 6), 0.5, rnd(0.1, 0.5), pick(DUST.hot), 0.7, 0, 0);
        if (k < 1) return; if (trek.on) { t.space = true; t.t = 0; return; }
      } else { me.air = trek.h > 0; me.airT += dt; var over = trek.run(dt, inp, P[1]); me.y = t.y + TOP + trek.h; me.lean += (-trek.vx * 0.022 - me.lean) * (1 - Math.exp(-dt * 9)); t.tag = trek.tag(); if (!over) return; }
      arrive(t);
    } else {
      inp.jump = inp.slam = 0; me.air = true; k = Math.min(1, t.t / P[2]); var g = Math.max(land.probe(me.x, me.z, hit, false).g, -0.95), wet = g < 0; me.y = g + t.high * Math.pow(1 - k, 2.2); if (trek.on) trek.fall(dt, k); t.heat = smooth(0.12, 0.4, k) * (1 - smooth(0.86, 1, k)) * land.def.air; if (t.heat > 0.05) { fx.shake(0.05 * t.heat); for (i = 0; i < 5 * t.heat; i++) puff(me.x + rnd(-1.4, 1.4), me.y + rnd(0, 3), me.z + rnd(-1.4, 1.4), rnd(-9, 9), rnd(20, 90), rnd(-9, 9), rnd(0.3, 0.7), rnd(0.08, 0.4), pick(DUST.hot), 0.85, 0, 1, 0.8); }
      if (k >= 1) { trek.stop(); me.trip = null; me.y = g; me.vy = -70; me.v = 5; me.passed = 0; me.slam = true; me.fellFrom = g + 170; me.water = wet; me.soft = !!(t.at && t.at.at); if (wet) splash(1); touchdown(); me.soft = false; cam.settle = 1.8;
        if (t.long && (inp.go || Math.hypot(inp.x, inp.z) > 0.12)) { me.v = me.vSet = 620; me.eta = R.push(620); } }       // you came down running, and you still are
    }
  }
  /** The next world is all there is to see: swap it in underneath, and fall. */
  function arrive(t) {
    var D = OL.WORLDS[t.to], at = t.at || { x: D.start[0], z: D.start[1], yaw: 0 }; t.there = true; t.t = 0; t.tag = ''; if (!trek.on) fx.flash = reduce ? 0 : 1; if (epic) epic.clearPits(); land.travel(t.to); me.x = mod(at.x, SIZE); me.z = mod(at.z, SIZE);
    if (land.id === 'globe') { land.globe.ax = me.x; land.globe.az = me.z; land.globe.setAt(at.lat, at.lon); if (at.at) at.yaw = at.at.face !== undefined ? at.at.face : land.globe.wayTo(at.at).yaw; street(); if (at.free) at.yaw = clearest(); }
    me.yaw = cam.yaw = at.yaw || 0; me.v = 60; me.lean = 0; me.place = null; t.high = trek.on ? 2100 : 1500; me.y = land.probe(me.x, me.z, hit, false).g + t.high; cam.y = me.y; cam.py = me.y; cam.clip = 0; if (play) play.arrived(t.to); if (life) life.came = !!at.at; if (!(life && at.at)) hud.big(at.name || D.name); hud.world(); say('arrive', { world: t.to, long: !!t.long });
  }

  // -------------------------------------------------------------------- one step of time in the open world
  function speedUp(dt) {
    var mag = Math.min(1, Math.hypot(inp.x, inp.z)), want = 0; me.accel = inp.go && !inp.brake && me.lb < 2; me.brake = Math.max(0, me.brake - dt * 5); if (me.glide > 0) me.glide -= dt;
    if (me.accel && !me.wasGo) { surge(); me.v = Math.max(me.v, mo.spring()); } me.wasGo = me.accel;
    var th = mag > 0.12 ? cam.yaw - Math.atan2(inp.x, inp.z) : me.yaw, off = angle(th - me.yaw), back = inp.brake || (mag > 0.12 && Math.abs(off) > 2.1 && me.v > 25 && !me.accel); me.focus += ((inp.focus && !me.lb && !me.trip ? 1 : 0) - me.focus) * (1 - Math.exp(-dt * 40));
    if (back) { if (me.brake < 0.2 && me.v > 60 && !me.air) say('skid'); me.brake = 1; th = me.yaw; off = 0; } var dr = mo.steer(dt, back && inp.brake), v0 = me.v;
    // turning: on the spot at a walk, wide sweeps at speed
    var calm = 1 + 2.6 * me.focus, rate = lerp(11, 1.35, smooth(8, 900, me.v)) * calm, da = clamp(off * lerp(9, 3.2, smooth(8, 400, me.v)) * calm, -rate, rate) * dt; if (dr !== null) da = dr; if (me.lb > 1 || me.wall || mo.on) da = 0; if (me.climb && me.climbN && Math.cos(me.yaw + da - Math.atan2(me.climbN.x, me.climbN.z)) < 0.7) da = 0;
    me.yaw = angle(me.yaw + da); runner.turned(da); var leanTo = clamp(da / Math.max(dt, 1e-4) * me.w * 0.02, -0.62, 0.62) * smooth(4, 40, me.v); me.lean += (leanTo - me.lean) * (1 - Math.exp(-dt * 9)); circles(da, dt);
    var lg = Math.log(Math.max(me.v, 1)) / Math.LN10;
    if (me.v !== me.vSet) me.eta = me.v < C && !me.beyond ? R.push(me.v) : 0;                                   // something else set the speed
    if (!me.beyond && me.v >= C * 0.5 && me.v < C) { // near light the button pushes just as hard, but the speed only creeps closer
      if (me.lb) { /* holding its breath */ } else if (back) me.eta -= (3 + 3 * me.eta) * dt; else if (me.accel) me.eta = Math.min(250, me.eta + R.rate(me.eta) * dt); else if (mag <= 0.12 && !(me.holdJ > 0)) me.eta -= (1 + 1.2 * me.eta) * dt;
      me.v = R.speed(Math.max(0, me.eta));
    }
    else if (dr !== null) me.v = mo.bleed(da);
    else if (mo.sliding() && !back) me.v = me.v > 30 ? Math.pow(10, lg - 0.12 * dt) : Math.max(0, me.v - 14 * dt);
    else if (back) me.v = me.v > 40 ? Math.pow(10, lg - (1.15 + 0.12 * lg) * dt) : Math.max(0, me.v - 70 * dt);
    else if (me.accel) { me.v = me.v < 24 ? me.v + 15 * dt : Math.pow(10, lg + (0.165 - 0.045 * smooth(2.4, 4.5, lg) + (mo.pulse > 0 ? 0.1 : 0)) * dt); }
    else if (mag > 0.12) { want = 5.6 * mag; if (me.v < want) me.v = Math.min(want, me.v + 16 * dt); else if (me.v < 8) me.v += (want - me.v) * (1 - Math.exp(-6 * dt)); }     // let go of accelerate and you hold your speed
    else if (me.holdJ > 0 || (me.beyond && (inp.jumpHeld || me.glide > 0)) || (me.air && !land.def.air)) { /* filling the ring, just past light or running back in time, or flying where nothing slows you: the speed stays */ }
    else me.v = me.v > 30 ? Math.pow(10, lg - (0.55 + 0.05 * lg) * dt) : Math.max(0, me.v - (me.v < 7 ? 26 : 34) * dt);
    if (mo.pulse > 0) mo.pulse -= dt; me.v = mo.hills(me.v, Math.max(0, me.v - v0), dt);
    me.v = Math.min(me.v, 1e300); if (me.beyond || me.v >= C) me.eta = 0; else if (me.v < C * 0.5) me.eta = R.push(me.v); if (epic) epic.ages.hold(); me.vSet = me.v; me.w = pace(me.v);              // no limit you can reach, only what a computer can count
  }
  function move(dt) {
    if (mo.before(dt)) return;
    var dist = (me.w + mo.push) * dt, n = clamp(Math.ceil(dist / 4), 1, 26), h = dt / n, d = dist / n, dx = -Math.sin(me.yaw), dz = -Math.cos(me.yaw), ghost = me.v > 3200, small = land.id === 'globe' && land.globe.S > 1.4, i; me.phased = false;      // small: the world has shrunk, so stay on the ground
    // If the speed runs out halfway through a building, stay a ghost and slip out of the nearest wall.
    land.probe(me.x, me.z, hit, false);
    me.inside = !me.climb && hit.kind === 1 && me.y < hit.g - 0.7;
    if (me.inside) {
      ghost = true;
      if (me.w < 30) { land.slip(me.x, me.z, hit.cell, 26 * dt, tch); me.x += tch.x; me.z += tch.z; }
    }
    if (me.climb) { // straight up the wall
      var up = Math.max(16, me.w * 0.9) * dt; if (mo.climbing(dt)) return; if (inp.jump > 0) { inp.jump = 0; me.climb = false; me.yaw = angle(me.yaw + PI); runner.turned(PI); me.v = Math.max(me.v, 90); launch(16 + me.w * 0.06, true); return; }    // kick off the wall
      me.y += up; if (me.y >= me.top) { me.y = me.top + 0.2; me.climb = false; me.x += dx * 1.2; me.z += dz * 1.2; say('roof'); launch(clamp(me.w * 0.32, 6, 46), false); } return;
    }
    for (i = 0; i < n; i++) {
      var nx = me.x + dx * d, nz = me.z + dz * d; land.probe(nx, nz, hit, ghost); var g = hit.g;
      if (hit.kind === 1 && g > me.y + 0.7) {
        var meet = me.v < 45 || lost.riding ? 'solid' : mo.meet(me.x, me.z, nx, nz); if (meet === 'wall') break;
        if (meet === 'solid') { // a wall is a wall when you walk: slide along it
          land.probe(nx, me.z, hit, false); var okx = !(hit.kind === 1 && hit.g > me.y + 0.7); land.probe(me.x, nz, hit, false); var okz = !(hit.kind === 1 && hit.g > me.y + 0.7);
          if (okx && Math.abs(dx) > 0.05) nz = me.z; else if (okz && Math.abs(dz) > 0.05) nx = me.x; else { nx = me.x; nz = me.z; me.v *= Math.exp(-h * 9); }
          land.probe(nx, nz, hit, false); g = hit.g;
        } else { me.climb = true; me.air = false; me.top = g; fx.shake(0.25); cam.lag -= 0.6; say('climb'); burst(nx, me.y, nz, DUST.wall, 8, 0.8, 1.5); break; }
      }
      if (land.extra && mo.bar(nx, nz) && !mo.tuck()) { me.v *= Math.exp(-h * 9); break; }
      if (ghost && !me.phased && !me.air) { land.probe(nx, nz, tch, false); if (tch.kind === 1 && tch.g > me.y) me.phased = true; }
      var wet = g < 0; if (wet) { if (me.v > 48) g = 0; else g = Math.max(g, -0.95); }
      me.x = nx; me.z = nz;
      if (me.air) { me.vy -= gravity() * h; me.y += me.vy * h; if (me.y <= g) { me.y = g; me.water = wet; if (wet) splash(clamp(0.35 - me.vy / 60, 0, 1)); touchdown(); } }
      else {
        var rise = (g - me.y) / h, fall = me.y - g;
        // leave the ground over a crest or off an edge, if you are fast enough
        if (me.w < 900 && !me.lb && !small && !mo.mode && fall > 0.6 && me.up > 3 + me.w * 0.075) { launch(Math.min(me.up * 1.15, 14 + me.w * 0.3), false); if (me.onRamp) say('launch'); } else if (me.w < 900 && !me.lb && !small && fall > 1.6 + d * 0.9) { launch(Math.max(0, Math.min(me.up, 20)), false); me.airDur = 0.6; } else { me.y = g; me.up = lerp(me.up || 0, clamp(rise, -400, 400), 1 - Math.exp(-h * 30)); }
        if (wet && !me.water) splash(0.3 + 0.5 * smooth(20, 600, me.v)); me.water = wet; me.onRamp = hit.kind === 2;
      }
      // landmarks: slide round them, unless you are too fast to touch anything
      if (!ghost && land.bump(me.x, me.z, me.y, tch)) {
        me.x += tch.x; me.z += tch.z;
        if (me.v > 60 && fx.real - (me.bumped || -9) > 0.4) { me.bumped = fx.real; fx.shake(0.35); smashSound('sweeper'); }
      }
      // trees, rocks, lamps, cars
      if (me.y - land.ground(nx, nz) < 4) {
        var t = land.touch(nx, nz, me.v < 40 ? 0.35 : 1.3 + Math.min(3, me.w * 0.012), tch);
        if (t) { if (me.v < 40) { me.x += tch.dx * tch.push; me.z += tch.dz * tch.push; } else { land.breakAt(tch.k); burst(tch.x, me.y + 0.3, tch.z, t === 3 ? DUST.stone : t === 6 ? DUST.wall : DUST.bits, 14, 0.5 * tch.size, 4 * tch.size); fx.shake(0.12); smashSound(t === 3 ? 'block' : t === 6 ? 'high' : 'low'); } }
      }
    }
    if (!ghost || me.w < 1200) for (i = 0; i < land.cars.length; i++) { var c = land.cars[i]; if (!c.near || c.gone > 0) continue; var ex = land.wrap(me.x - c.x), ez = land.wrap(me.z - c.z), al = clamp(ex * dx + ez * dz, 0, Math.min(dist, 60)); ex -= dx * al; ez -= dz * al; var rr = ex * ex + ez * ez; if (rr < (me.v < 40 ? 6.5 : Math.pow(2.7 + Math.min(1.8, me.w * 0.008), 2)) && me.y - c.y < 1.7) { if (me.v < 40) { var q = Math.sqrt(rr) || 1; me.x += ex / q * (2.55 - q); me.z += ez / q * (2.55 - q); } else { c.gone = 25; burst(c.x, c.y + 0.4, c.z, [DUST.hot[0], DUST.hot[1], DUST.glass[2], DUST.glass[0]], 34, 1.2, 1.2); fx.shake(0.4); fx.slow(0.05, 0.25); smashSound('car'); } } }
    if (me.phased && !me.wasPhased) { fx.shake(0.18); if (play) play.count('ghost'); if (fx.real - (me.phaseAt || -9) > 0.4) { me.phaseAt = fx.real; say('phase'); } fx.fovV += 30; for (i = 0; i < 16; i++) puff(me.x, me.y + rnd(0.2, 2), me.z, rnd(-14, 14), rnd(2, 12), rnd(-14, 14), 0.5, 0.06, pick(DUST.glass), 0.4, 9, 1, 0.8); } me.wasPhased = me.phased;
    me.x = mod(me.x, SIZE); me.z = mod(me.z, SIZE); land.flat = lerp(1, 0.12, smooth(5.0, 7.2, Math.log(Math.max(me.v, 1)) / Math.LN10));
    if (!me.air && !me.climb && !me.wall) me.hop = false;
    if (inp.jump > 0 && !me.climb && !me.wall) {
      inp.jump -= dt;
      if (me.air && (me.hop || me.airT > 0.08) && epic.star.grab()) { inp.jump = 0; return; }
      if (!me.air) { inp.jump = 0; launch(8.2 + Math.min(me.w, 900) * 0.055, true); }
      else if (!me.dj && me.airT > 0.1 && !me.slam) { inp.jump = 0; me.dj = 1; me.vy = Math.max(me.vy * 0.35, 0) + 10.5 + Math.min(me.w, 900) * 0.04; me.airT = 0; me.airDur = clamp(2 * me.vy / gravity(), 0.5, 1.5); runner.jump(Math.max(me.v, 60)); say('jump'); fx.ring(mod(me.x, SIZE), me.y + 0.2, mod(me.z, SIZE), 0.4, 3, 0.4, 0.4, [1, 1, 1], 0.9, 0, 0, 0); for (i = 0; i < 12; i++) puff(me.x, me.y, me.z, rnd(-5, 5) + dx * me.w * 0.8, rnd(-6, -1), rnd(-5, 5) + dz * me.w * 0.8, 0.4, 0.14, [1, 1, 1], 0.2, 0, 0); }
      else if (me.dj && touch && !me.slam && me.airT > 0.18) { inp.jump = 0; inp.slam = 0.1; }
    }
    if (inp.slam > 0) { inp.slam -= dt; if (me.air && !me.slam && me.y - Math.max(0, land.ground(me.x, me.z)) > 3) { inp.slam = 0; me.slam = true; me.vy = Math.min(me.vy, 0) - 58 - Math.min(me.w, 900) * 0.05; fx.fovV += 60; say('launch'); } }
    if (me.air) { me.airT += dt; me.fellFrom = Math.max(me.fellFrom === undefined ? me.y : me.fellFrom, me.y); if (!inp.jumpHeld && me.vy > 5 && me.airT < 0.25 && me.v < 60) me.vy -= 30 * dt; }
  }

  // Keep holding jump at escape speed and the planet lets go of you. A ring fills up meanwhile: let go and you stay.
  var LEAVE = 1.5;
  function leaving(rdt) {
    // What you could do a moment ago you can still do, unless you brake. Otherwise "hold jump to break light" would lose to letting go of the accelerator first.
    var esc = land.def.escape, soft = !me.beyond && me.brake < 1; me.canL = soft && me.eta >= R.NEAR ? 1.5 : soft ? Math.max(0, (me.canL || 0) - rdt) : 0; me.canE = soft && me.v >= esc ? 1.5 : soft ? Math.max(0, (me.canE || 0) - rdt) : 0;
    var near = !me.beyond && me.canL > 0, ready = inp.jumpHeld && (me.v >= esc || me.canE > 0) && !me.lb && !epic.ages.able(); if (me.eta > 2.6 && me.accel && !near && !me.beyond && !(me.holdJ > 0)) ready = false; /* this close to light, a new hold waits for it */ me.near = near; if (!inp.jumpHeld) me.spent = false; if (me.spent) ready = false;      // one hold does one thing
    me.holdJ = ready ? me.holdJ + rdt : 0;
    if (ready && !me.beyond) { if (near) me.canL = Math.max(me.canL, 0.5); me.canE = Math.max(me.canE, 0.5); if (me.holdJ > 0.35) { if (near && me.eta < R.NEAR) { me.eta = R.NEAR; me.v = me.vSet = R.speed(R.NEAR); } else if (me.v < esc) me.v = esc; } }
    if (me.holdJ > 0.35) fx.shake(0.02);
    if (!me.beyond) me.told = false; else if (land.id === 'globe' && me.holdJ > 0.05 && !me.told) { me.told = true; hud.toast('Running back in time', 'Needs ' + epic.ages.need + ' light shards', 'You have ' + epic.ages.power()); }
    if (me.holdJ >= LEAVE && near) { me.lb = 1; me.lbT = me.holdJ = 0; me.spent = true; me.foot = false; epic.light('drain'); }
    else if (me.holdJ >= LEAVE) depart(land.def.next, null, true);
  }

  // ------------------------------------------------------------------------------- the two great barriers
  function barriers(rdt) {
    var v = me.v, i;
    var sound = land.def.sound;                                  // 0 where there is no air to carry it
    epic.barriers(rdt); widen(); if (v < (sound || MACH) * 0.62) me.boomed = me.choked = false;
    // light: the world drains, holds its breath, and breaks
    if (me.lb) {
      me.lbT += rdt;
      if (me.lb === 1) { fx.drain = smooth(0, 1.3, me.lbT); if (me.lbT > 1.5 && !me.air && !me.climb) { me.lb = 2; me.lbT = 0; say('lightBarrier', { phase: 'hold' }); } }
      else if (me.lb === 2) { runner.hold = 1; runner.foot = 1 - smooth(0.92, 1.08, me.lbT); if (me.lbT > 1 && !me.foot) { me.foot = true; epic.light('foot'); } if (me.lbT > 2.3) { me.lb = 3; me.lbT = 0; fx.reduce = reduce; epic.light('break'); crack(); fx.shake(0.6); } }      // the foot comes down, and the whole world cracks before it goes
      else if (me.lbT > 0.3 && epic.ages.ready()) { me.lb = 0; runner.hold = 0; fx.drain = 0; me.v = me.vSet = 1.7e7; if (play) play.earn('light'); epic.light('again'); epic.ages.begin(); }       // at the end of time there is nothing beyond: it all begins again
      else if (me.lbT > 0.3) { me.lb = 0; me.beyond = true; me.glide = 3; me.v = C * 1.03; runner.hold = 0; fx.drain = 0; fx.fovV += 220; fx.shake(1); fx.shock(1.5, 0.5, 0.45); say('stage', { n: 7 }); epic.light('beyond'); }
    } else if (fx.drain > 0) { fx.drain = Math.max(0, fx.drain - rdt * 2); runner.hold = 0; }
    if (me.beyond && v < C * 0.7) { me.beyond = false; me.eta = R.push(me.v); me.vSet = me.v; epic.ages.landed(); }
    if (!me.beyond && epic.ages.rev > 0.01) epic.ages.back(rdt);
    // music follows speed
    var st = 1; for (i = 1; i < L.STAGES.length; i++) if (v >= L.STAGES[i].kmh) st = i + 1; if (st === 7 && !me.beyond) st = 6;
    if (st > me.stage && st !== 3 && st !== 4 && st !== 6 && st !== 7) say('stage', { n: st }); me.stage = st;
    // everything you are now faster than
    while (me.passed < L.THINGS.length && v > L.THINGS[me.passed].kmh) { var th = L.THINGS[me.passed++]; if (fx.real - (th.at || -99) > 25) { th.at = fx.real; hud.card(th); if (th.key && th.key !== 'light' && th.key !== 'sound') say('pass', { id: th.id || th.key, side: th.side }); } }
    while (me.passed > 0 && v < L.THINGS[me.passed - 1].kmh * 0.6) me.passed--;
  }
  var _v = new T.Vector3();
  function crack() { // photograph the last frame on this side of light, then break it
    var t = fx.rt; fx.rt = fx.rtB; fx.rtB = t; fx.shardT = 0; fx.glass.visible = true; fx.gU.tD.value = fx.rtB.texture; fx.gU.uCalm.value = reduce ? 1 : 0; _v.set(0, me.y + 0.05, 0).project(camera); fx.gU.uC.value.set(clamp(_v.x, -0.8, 0.8), clamp(_v.y, -0.9, 0.5));
  }

  // ----------------------------------------------------------------------------------- effects, every frame
  var H = {}; function hue(h) { return H[h] || (H[h] = new T.Color(h)); }
  var TRAIL_K = [1, 1, 1, 1, 1, 0.9, 0.5, 0.2, 0.8], TRAIL_C = { 5: ['#8E0A12', '#FF2A1A'], 6: ['#2F62FF', '#BFD6FF'], 7: ['#FFD08A', '#FFF6E0'], 8: ['#5B8CFF', '#FFFFFF'] };      // from the fifth stage on, the path takes the colour of the stage
  var acc = { dust: 0, ember: 0, bolt: 0, tr: 0 }, BEY = ['#FBF3E0', '#A9CBFF', '#FFD75E', '#FFB3A0', '#B8F0DC', '#E2C8FF'];
  function effects(sdt, rdt, f, ox, oz) {
    var v = me.v, w = me.w, i, dx = -Math.sin(me.yaw), dz = -Math.cos(me.yaw), rx = -dz, rz = dx, on = mode === 'run', d = dustOf(), bey = me.beyond ? 1 - 0.94 * epic.ages.rev : 0;
    fx.t += sdt; fx.real += rdt; fx.uT.value = fx.t; fx.uS.value = me.yaw; fx.uO.value.set(mod(me.x, SIZE), mod(me.z, SIZE)); fx.beyond += (bey - fx.beyond) * (1 - Math.exp(-rdt * 8));
    // what the feet kick up, laid along the whole stretch run this frame
    if (!me.air && on && sdt > 0) {
      acc.dust += sdt * (land.id === 'globe' && land.globe.S > 2 ? 0.12 : 1) * (me.climb ? 60 : v < 14 ? 0 : me.water ? 60 + 150 * f : 10 + 170 * smooth(0, 0.5, f)) * fx.lite; var run = Math.min(w * sdt, 90);
      while (acc.dust >= 1) {
        acc.dust -= 1; var b = Math.random() * run, sd = Math.random() < 0.5 ? -1 : 1, sp = me.water ? rnd(2, 6 + Math.min(16, w * 0.06)) : rnd(0.5, 3 + 8 * f), x = me.x - dx * b, z = me.z - dz * b, y = (me.climb ? me.y + 0.2 : me.water ? 0.05 : land.ground(x, z) + 0.12);
        if (me.climb) puff(me.x + rnd(-0.4, 0.4), me.y + rnd(-0.5, 0.4), me.z, -dx * 5 + rnd(-3, 3), rnd(-9, 2), -dz * 5 + rnd(-3, 3), 0.6, rnd(0.05, 0.2), pick(DUST.wall), 0, 12, 2);
        else if (me.water) wake_(x + rx * sd * 0.35, 0.05, z + rz * sd * 0.35, sd, rnd(1.5, 4 + Math.min(9, w * 0.035)), rnd(2.5, 5 + Math.min(9, w * 0.035)), rnd(0.45, 0.95), Math.random() < 0.7 ? rnd(0.04, 0.11) : rnd(0.12, 0.28), Math.random() < 0.75 ? DUST.sea[0] : DUST.sea[1], 0.1, 17, Math.random() < 0.65 ? 1 : 0, 0.35);
        else if (Math.random() < 0.72) wake_(x + rx * sd * 0.3, y, z + rz * sd * 0.3, sd, rnd(0.4, 2 + 5 * f), rnd(0.6, 2.2 + 3 * f), rnd(0.5, 1.1), rnd(0.12, 0.34 + 0.7 * f), pick(d), 0, 2.2, 0, 0); else wake_(x + rx * sd * 0.2, y, z + rz * sd * 0.2, sd, rnd(0.5, 4), rnd(2, 5.5), rnd(0.4, 0.8), rnd(0.03, 0.08), pick(d), 0, 13, 2, 0);
      }
      if (me.brake > 0.5 && v > 40) for (i = 0; i < 7; i++) { wake_(me.x + rnd(-0.3, 0.3), me.y + 0.1, me.z, Math.random() < 0.5 ? -1 : 1, rnd(0.5, 5), rnd(1, 6), rnd(0.3, 0.6), rnd(0.04, 0.08), pick(DUST.hot), 0.7, 14, 1, 0.8); if (i < 3) wake_(me.x + rnd(-0.4, 0.4), me.y + 0.15, me.z, i % 2 ? -1 : 1, rnd(0.5, 3), rnd(0.8, 3), rnd(0.6, 1.2), rnd(0.3, 0.8), pick(d), 0, 1.5, 0, 0); }
    }
    // the glowing path
    var k = smooth(140, 600, v) * (on ? 1 : 0); acc.tr += sdt; var stay = land.id === 'globe' ? lerp(1.5, 0.2, smooth(300, 30000, land.globe.S)) : 1.5 + 2.7 * smooth(3e4, 1e6, v); if (k > 0 && acc.tr > stay / 112 && (acc.tr > 0.016 || w * acc.tr > 6)) { acc.tr = 0; trail.add(me.x, me.air || me.climb ? me.y + 0.5 : Math.max(me.y, 0) + 0.14, me.z, me.yaw, k, fx.t); }
    trail.draw(me.x, me.z, fx.t, 0.35 + 1.5 * f, epic.ages.still() ? 0 : k * TRAIL_K[power.stage], power.stage > 4 && !me.beyond ? hue(TRAIL_C[power.stage][0]) : v > C * 0.1 ? hue('#5B8CFF') : play ? play.trail[0] : hue('#FF5A1F'), power.stage > 4 && !me.beyond ? hue(TRAIL_C[power.stage][1]) : v > C * 0.1 ? hue('#FFFFFF') : play ? play.trail[1] : hue('#FFE9A0'), stay); storm(sdt);
    acc.sk = (acc.sk || 0) + sdt; var dg = mo.mode === 'drift' && on && !me.water; if (dg && acc.sk > 0.022) { acc.sk = 0; for (i = 0; i < 2; i++) { var so = i ? 0.42 : -0.42; skid[i].add(me.x + rx * so - dx * 0.2, Math.max(me.y, 0) + 0.05, me.z + rz * so - dz * 0.2, me.yaw, mo.k, fx.t); } for (i = 0; i < 4; i++) wake_(me.x - rx * mo.side * -0.5, me.y + 0.12, me.z - rz * mo.side * -0.5, mo.side, rnd(2, 10), rnd(1, 4), rnd(0.5, 1), rnd(0.25, 0.7), pick(d), 0, 1.5, 0, 0); } else if (!dg && mo.wasDrift) for (i = 0; i < 2; i++) skid[i].add(me.x, me.y + 0.05, me.z, me.yaw, 0, fx.t); mo.wasDrift = dg; for (i = 0; i < 2; i++) skid[i].draw(me.x, me.z, fx.t, 0.13, dg ? 1 : 0, hue('#0B0910'), hue('#0B0910'), 2.6);
    // air, vapour, heat: these ride along with the runner
    var thin = land.def.air, air = smooth(230, 420, v) * thin * (on ? 1 : 0) * (1 - fx.drain) * 0.8; fx.wU.uA.value = air; fx.wMesh.visible = air > 0.01; fx.wU.uCone.value = smooth(800, 1100, v); var tight = epic.bar === 1 ? epic.b * epic.b : 0; fx.wU.uTight.value = tight;
    var fire = me.trip ? me.trip.heat || 0 : 0, heat = fire * 1.5 + (me.trip ? 0 : 1) * smooth(4200, 12000, v) * thin * (1 - fx.drain) * (1 - 0.35 * smooth(1e6, 1e8, v)) * (power.stage > 5 ? 0.22 : power.stage === 5 ? 0.6 : 1), vap = (smooth(800, 1150, v) * (1 - smooth(1500, 4200, v)) + tight * 0.8) * thin, bA = on && !epic.ages.still() ? Math.min(1.2, Math.max(heat * 0.85, vap * 0.75)) : 0, bw = fx.bow, B = bw.u; bw.m.visible = bA > 0.02;
    if (bw.m.visible) { var q = lerp(1.25, 0.86, tight); B.uA.value = bA; B.uPos.value.set(0, 1.05, -1.75 + 0.2 * tight); B.uSc.value.set(q, q * 1.08, 2.7 + heat); B.uTr.value = tight * 1.5 + heat * 0.3; if (heat > vap) { B.uC1.value.copy(hue('#FFE9B0')); B.uC2.value.copy(hue(v > C * 0.1 && !me.beyond ? '#6FA0FF' : power.stage === 5 ? '#FF1E10' : power.stage === 6 ? '#6FA0FF' : '#FF6A14')); B.uAdd.value = 0.5; } else { B.uC1.value.copy(hue('#FFFFFF')); B.uC2.value.copy(hue('#FFFFFF')); B.uAdd.value = 0; } }
    epic.press(bw, on);
    acc.ember += sdt * heat * 46 * (on ? 1 : 0); while (acc.ember >= 1) { acc.ember -= 1; i = Math.random() * 2 * PI; puff(me.x + rx * Math.cos(i) * 0.7 - dx * rnd(0, 5), me.y + 1 + Math.sin(i) * 0.9, me.z + rz * Math.cos(i) * 0.7 - dz * rnd(0, 5), rx * Math.cos(i) * 4 + dx * w * 0.1, Math.sin(i) * 3 + 1, rz * Math.cos(i) * 4 + dz * w * 0.1, rnd(0.3, 0.8), rnd(0.03, 0.09), pick(DUST.hot), 0.8, 0, 1, 0.8); }
    var boost = me.accel && me.v > 30 && !epic.ages.still() ? 1 : 0; me.flame = (me.flame || 0) + (boost * smooth(2e5, 4e6, v) * 0.5 - (me.flame || 0)) * (1 - Math.exp(-rdt * 6)); var fl = fx.flame; fl.m.visible = me.flame > 0.02; if (fl.m.visible) { var F = fl.u; F.uA.value = me.flame; F.uPos.value.set(0, 1.02, 0.35); F.uSc.value.set(1, 1.35, 2.2); F.uTr.value = 0.8; F.uFl.value = 1; F.uC1.value.copy(hue(power.stage === 7 ? '#FFA83A' : v > C * 0.1 || power.stage === 6 ? '#4F7BFF' : power.stage === 5 ? '#D0101A' : '#FF5A14')); F.uC2.value.copy(hue('#FFF6D8')); F.uAdd.value = 0.35; }
    runner.rimC.value.copy(hue(epic.ages.log > 13 ? '#FFFFFF' : v > C * 0.1 || me.volt > 0.03 ? '#8FB4FF' : power.stage === 4 || power.stage === 5 ? '#FF2A14' : power.stage === 6 ? '#8FB4FF' : '#FF7A1A')); runner.rimU.value = on ? Math.max(saga.glow, smooth(0, 0.4, me.volt || 0) * 0.9, epic.ages.log > 0 ? land.globe.age.end * 1.2 : 0, smooth(C * 0.05, C * 0.12, v) * 0.85 * (1 - fx.drain), heat * 0.5) : 0;
    var volt = me.volt || 0; sparks(sdt, reduce || !on || epic.ages.still() ? 0 : Math.max(power.look.spark, volt * 0.95) * (1 - fx.drain), volt > 0.03 ? hue('#9CC4FF') : power.hue); rivals(sdt, on);
    // speed lines
    var s = fx.sU; s.uPh.value = (s.uPh.value + Math.min(w, 900) * sdt * 1.1) % 18000; s.uAmt.value = clamp((f - 0.1) * 1.05, 0, 1) * (on && !epic.ages.still() ? 1 : 0) * (1 - 0.9 * fx.drain) * (reduce ? 0.3 : 1) * fx.lite; s.uAmt.value = Math.max(s.uAmt.value, on ? power.rush * (reduce ? 0.25 : 1) : 0); s.uLen.value = 1.2 + Math.min(w, 1500) * 0.03; s.uLen.value += 5 * power.dashK; s.uPh.value += 90 * power.dashK * sdt; s.uA.value = Math.max(lerp(0.25, 0.8, f), 0.75 * power.dashK); s.uSpace.value = 1; s.uC1.value.copy(hue(v > C * 0.1 ? '#8FC0FF' : '#FFFFFF')); s.uC2.value.copy(hue(v > C * 0.1 ? '#FF5A4A' : '#FFFFFF')); s.uAdd.value = v > C * 0.1 ? 0.7 : 0.1; fx.sMesh.visible = s.uAmt.value > 0.01;
    // light thrown on the ground around you
    var U = land.U; U.uGlow.value.set(0, me.y + 1, 0, (smooth(4000, 40000, v) * 1.1 + smooth(C * 0.05, C * 0.2, v) * 1.2) * (1 - fx.drain) * (1 - fx.beyond)); if (land.id === 'globe') land.globe.names(camera, $('names'), game.clientWidth, game.clientHeight, on && !me.trip); else if (!$('names').hidden) $('names').hidden = true; U.uGlowC.value.copy(hue(epic.ages.log > 13 ? '#DCE8FF' : v > C * 0.1 ? '#6F9BFF' : power.stage === 4 || power.stage === 5 ? '#FF3418' : '#FF8A3A')); if (epic.ages.born >= 0) U.uGlow.value.w *= 0.3; else if (land.globe.age.end > 0 && land.id === 'globe') U.uGlow.value.w = lerp(U.uGlow.value.w, 0.95, land.globe.age.end);
    fx.P.flush(); fx.D.flush(); fx.R.flush();
  }
  function screen(rdt, sdt, f) {
    var U = fx.pU, v = _v, red = reduce, on = mode === 'run', bend = fxOn('Bend'); if (!fxOn('Shake')) fx.trauma = 0;
    v.set(-Math.sin(me.yaw) * 160, me.y + 6, -Math.cos(me.yaw) * 160).project(camera); var ahead = v.z < 1; if (land.id === 'globe') f *= 1 - 0.55 * land.globe.space; U.uVP.value.set(ahead ? clamp(v.x * 0.5 + 0.5, 0.05, 0.95) : 0.5, ahead ? clamp(v.y * 0.5 + 0.5, 0.2, 0.8) : 0.5);
    v.set(0, me.y + 1, 0).project(camera); U.uRun.value.set(clamp(v.x * 0.5 + 0.5, 0, 1), clamp(v.y * 0.5 + 0.5, 0, 1));
    fx.flash = Math.max(0, fx.flash - rdt * 3.4); fx.shockT += Math.max(sdt, rdt * 0.4); fx.trauma = Math.max(0, fx.trauma - rdt * 1.5);
    var side = 1 - smooth(0.5, 1.4, Math.abs(angle(cam.yaw - me.yaw))); U.uBlur.value = !fxOn('Blur') || !on ? 0 : (1 - 0.85 * epic.w) * (Math.max(Math.pow(f, 1.1) * 0.72, 0.34 * power.dashK) + (me.accel ? 0.05 : 0)) * side * (1 - fx.drain); U.uFr.value = !bend || !on ? 0 : (0.1 * f + 0.7 * f * f + fx.trauma * 0.7) * (1 - fx.drain);
    U.uVig.value = lerp(0.1, 0.36, f) * (1 - 0.6 * fx.beyond) + fx.drain * 0.3 + me.focus * 0.22 + epic.hush * 0.55; U.uDrain.value = clamp(fx.drain + me.focus * 0.32 + epic.hush * 0.8, 0, 1); U.uCrush.value = Math.max(fx.drain, epic.hush * 0.5); U.uFlash.value = fxOn('Flash') ? fx.flash : 0; epic.suck += ((epic.hush && !red ? 1 : 0) - epic.suck) * (1 - Math.exp(-rdt * (epic.hush ? 9 : 30))); U.uSuck.value = bend ? Math.max(epic.suck, on ? power.look.squeeze : 0) : 0; U.uShock.value.set(fx.shockAt.x, fx.shockAt.y, fx.shockT * 2.1, fx.shockT < 0.9 && bend ? fx.shockK * (1 - fx.shockT / 0.9) : 0); U.uTint.value.set(0, 0, 0, 0);
    // the glow of bright things, shafts from the Sun, the lens and a little film grain
    var sd = land.skU.uSunD.value, low = fx.lite < 0.6, sun = land.id === 'well' ? 0 : 1; fx.glowing = !low; v.copy(sd).multiplyScalar(1000).add(camera.position).project(camera); sun *= v.z < 1 && sd.y > -0.12 ? 1 - smooth(1, 1.5, Math.max(Math.abs(v.x), Math.abs(v.y))) : 0; U.uSunP.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, sun * (1 - fx.beyond) * (1 - fx.drain)); U.uSunK.value.copy(land.U.uSunC.value);
    U.uBl.value.set(low ? 0 : lerp(0.55, 0.85, f) * (red ? 0.5 : 1) * (1 - 0.7 * fx.beyond), low || red ? 0 : 0.55, low || red ? 0 : 1, red ? 0 : 0.013); U.uGrade.value.set(0.05, 0.2); U.uLens.value += ((red || low || !on ? 0 : land.storm.rain * (me.trip ? 0 : 1)) - U.uLens.value) * (1 - Math.exp(-rdt * 0.8)); U.uTm.value = fx.real;
    U.uBey.value = fx.beyond; if (me.beyond) U.uBeyC.value.lerp(hue(BEY[Math.floor(Math.max(0, Math.log(me.v / C) / Math.LN10)) % BEY.length]), 1 - Math.exp(-rdt * 3));
    if (fx.shardT >= 0) { fx.shardT += rdt; fx.gU.uTm.value = fx.shardT; if (fx.shardT > 1.9) { fx.shardT = -1; fx.glass.visible = false; } }
  }

  // ---------------------------------------------------------------------------------------------- camera
  function wob(t, s) { return Math.sin(t * 13.1 + s) * 0.5 + Math.sin(t * 21.7 + s * 2.3) * 0.3 + Math.sin(t * 34.9 + s * 4.1) * 0.2; }
  /** How far to turn the view, at most, to have this much room behind you. 0 where there is enough already. */
  function roomy(yaw, pitch, need) {
    var best = 0, most = -1, side = (cam.side || 0) < 0 ? -1 : 1, up = Math.sin(pitch), a, i, r; for (var n = 0; n < 9; n++) {
      a = (n + 1 >> 1) * 0.36 * (n % 2 ? side : -side); for (i = 1; i <= 5; i++) { r = need * i / 5; land.probe(me.x + Math.sin(yaw + a) * r, me.z + Math.cos(yaw + a) * r, tch, false); if (tch.kind === 1 && tch.g > me.y + 1.5 + up * r) break; } if (i > 5) return a; if (i > most) { most = i; best = a; }
    } return best;
  }
  function view(rdt, sdt, f) {
    cam.look = Math.max(0, cam.look - rdt); var menu = mode === 'menu', off = angle(me.yaw - cam.yaw), h = Math.min(rdt, 0.05);
    if (menu) { var far = 1 - intro.e; cam.yaw = me.yaw + PI + 0.55 + Math.sin(fx.real * 0.25) * 0.14 + 1.15 * far; cam.pitch = 0.04 + 0.17 * smooth(0, 0.8, far); }
    else {
      if (cam.look <= 0 && me.v > 1 && (Math.abs(off) < 2.2 || me.climb || me.wall || mo.kickT > 0)) cam.yaw = angle(cam.yaw + off * (1 - Math.exp(-h * lerp(0.9, 4.2, smooth(6, 200, me.v)) * (mo.mode === 'drift' ? 0.72 : 1)))); // swing in behind the runner
      if (cam.settle > 0) { cam.settle -= rdt; if (cam.look <= 0) cam.pitch += (0.15 - cam.pitch) * (1 - Math.exp(-h * 3.2)); }
      if (cam.look <= 0 && me.v > 12) cam.pitch += ((me.trip ? (me.trip.space && !me.trip.there ? lerp(0.13, 0.95, smooth(0.74, 0.97, trek.s)) : 0.95) : me.climb ? -0.35 : me.air ? 0.3 : lerp(0.17, 0.11, f) + (land.id === 'globe' ? 0.36 * smooth(1, 4, Math.log(land.globe.S) / Math.LN10) : 0)) - cam.pitch) * (1 - Math.exp(-h * (me.trip ? 3.6 : 1.8)));
    }
    fx.fovV += (-fx.fovKick * 120 - fx.fovV * 14) * h; fx.fovKick += fx.fovV * h; cam.lagV = (cam.lagV || 0) + (-cam.lag * 90 - (cam.lagV || 0) * 13) * h; cam.lag += cam.lagV * h;
    var tall = fx.asp < 1, fov = menu ? (tall ? 50 : 40) : lerp(58, reduce ? 72 : 104, Math.pow(f, 0.85)) * (tall ? 1.12 : 1) + (reduce ? 0 : clamp(fx.fovKick, -12, 26)) + (me.accel && !reduce ? 3 : 0); 
    var want = menu ? (tall ? 6.4 : 4.6) : lerp(5.4, 7.6, f) + (me.accel ? 0.5 : 0) + (me.climb ? 2.5 : 0) + (me.air ? 1.2 : 0) + (me.trip ? me.trip.space && !me.trip.there ? 1 : 5 : 0); fov -= 9 * me.focus; var high = land.id === 'globe' ? smooth(1, 4.4, Math.log(land.globe.S) / Math.LN10) : 0; want += 23 * high; if (me.lb) { want = 3.6; fov = tall ? 66 : 54; } if (epic && epic.b > 0 && epic.cine()) { want -= 2.1 * epic.b * (1 - high); fov -= 17 * epic.b; } if (menu) cam.dist = want = want * Math.exp(5.55 * (1 - intro.e)); else if (lost.lift > 0.1) want += lost.lift * 1.15; cam.dist += (want - cam.dist) * (1 - Math.exp(-h * (me.lb ? 3 : 4)));
    cam.fov += (clamp(fov, 30, 118) - cam.fov) * (menu ? 1 : 1 - Math.exp(-h * (me.lb ? 3 : 9))); camera.fov = cam.fov;
    cam.y += clamp(me.y - (cam.py === undefined ? me.y : cam.py), -40, 40) * (me.air || me.climb ? 0.86 : 0.6 * (1 - smooth(300, 900, me.w))); cam.py = me.y; var gap = me.y - cam.y; cam.y += gap * (1 - Math.exp(-h * (12 + Math.abs(gap) * 0.6 + me.w * 0.02))); if (me.trip) cam.y = me.y; if (Math.abs(me.y - cam.y) > 60) cam.y = me.y - 60 * Math.sign(me.y - cam.y);
    // the short camera moves of the big moments are laid over the normal view, and always give it back
    cam.pit = (cam.pit || 0) + ((epic && !menu ? epic.sunk() : 0) - (cam.pit || 0)) * (1 - Math.exp(-h * 1.8)); /* look out over the rim of a crater */
    var q = !menu && epic ? epic.view(rdt) : null, pitch = cam.pitch + 0.2 * cam.pit, yaw = cam.yaw + (menu || cam.look > 0 ? 0 : mo.turn || 0), dist = cam.dist + 9 * cam.pit; if (q) { pitch = lerp(pitch, q.pitch + (tall ? 0.06 : 0), q.w); yaw += (q.yaw || 0) * q.w; dist = lerp(dist, q.dist * (tall ? 1.15 : 1) + (q.dist > 8 ? 23 * high : 0), q.w); camera.fov = lerp(cam.fov, Math.min(118, q.fov * (tall ? 1.18 : 1)), q.w); }
    if (!menu) { var steep = 0; if (me.w < 120 && !me.air && !me.climb && !me.trip && !me.water && !me.inside && !me.lb && !(land.id === 'globe' && land.globe.S > 1.4)) { var ux = Math.sin(yaw) * 4, uz = Math.cos(yaw) * 4, up_ = Math.atan((land.ground(me.x + ux, me.z + uz) - land.ground(me.x - ux, me.z - uz)) / 8); steep = Math.sign(up_) * Math.max(0, Math.abs(up_) - 0.2) * 0.62 * (1 - smooth(30, 120, me.w)) * (1 - (cam.pit || 0)); } cam.slope = (cam.slope || 0) + (steep - (cam.slope || 0)) * (1 - Math.exp(-h * 2.6)); pitch = clamp(pitch + cam.slope * (q ? 1 - q.w : 1), -1.2, 1.3); }
    // straight after a kick the wall is still behind you: swing to the side with more room, instead of being squeezed against your back
    var kicked = !menu && mo.kickT > 0 && !me.wall && !me.climb; if (!menu) { var sw = kicked ? roomy(yaw, pitch, Math.min(dist, 6)) : 0; cam.side = (cam.side || 0) + (sw - (cam.side || 0)) * (1 - Math.exp(-h * (kicked ? 11 : 3.2))); if (Math.abs(cam.side) < 0.002) cam.side = 0; yaw += cam.side; }
    var cp = Math.cos(pitch), sp = Math.sin(pitch), bx = Math.sin(yaw) * cp, bz = Math.cos(yaw) * cp, ty = cam.y + (menu ? 0 : lost.lift) + (q && q.eye ? lerp(1.55, q.eye, q.w) : 1.55) + cam.lag * 0.35, D = dist, i;
    // never put the camera inside a wall or under a hill
    if (mo.on && mo.on.top && !menu) { ty = Math.min(ty, mo.on.top - 0.9); if (mo.on.c.y > 5) { pitch = clamp(pitch, -0.05, 0.05); cp = Math.cos(pitch); sp = Math.sin(pitch); bx = Math.sin(yaw) * cp; bz = Math.cos(yaw) * cp; ty = mo.on.top - 1.9; } }
    if (!menu) { for (i = 1; i <= 6; i++) { var r = D * i / 6; land.probe(me.x + bx * r, me.z + bz * r, tch, me.v > 3200 || me.inside); if (tch.kind === 1 && tch.g > ty + sp * r) { var lo_ = r - D / 6, hi_ = r; for (var b_ = 0; b_ < 4; b_++) { r = (lo_ + hi_) / 2; land.probe(me.x + bx * r, me.z + bz * r, tch, false); if (tch.kind === 1 && tch.g > ty + sp * r) hi_ = r; else lo_ = r; } D = Math.max(0.3, lo_ - 0.35); break; } } cam.clip = Math.min(D, (cam.clip || D) + h * (q ? 14 + 400 * q.w : kicked ? 55 : 14)); D = cam.clip; cam.tight = (cam.tight || 0) + ((kicked || me.climb ? smooth(4.4, 2.0, D) : 0) - (cam.tight || 0)) * (1 - Math.exp(-h * 14)); if (cam.tight > 0.002) camera.fov = Math.min(112, camera.fov + 30 * cam.tight); }
    var x = bx * D, z = bz * D, y = ty + sp * D, tight = menu ? 0 : 1.15 * smooth(2.6, 0.5, D), plan = y, gy = Math.max(land.ground(me.x + x, me.z + z), land.id === 'earth' || land.id === 'globe' ? 0 : -99) + 0.45; if (y < gy) y = gy; /* nor under the sea */
    // see over a crest between the camera and the runner
    if (!menu && D > 4) { var see = 0; for (i = 1; i < 3; i++) { r = i / 3; gy = land.ground(me.x + x * r, me.z + z * r) + 0.5; if (gy > ty + (y - ty) * r) see = Math.max(see, Math.min(60, ty + (gy - ty) / r - y)); } cam.see = (cam.see || 0) + (see - (cam.see || 0)) * (1 - Math.exp(-h * (see > (cam.see || 0) ? 26 : 3))); if (cam.see > 0.01) y += cam.see; }
    var down = menu ? 0 : (y - plan) * 5 / Math.max(D, 2.5); y += tight; /* raised by the ground behind: look down by as much, or the runner drops out of the picture */
    var sh = menu ? 1.75 * Math.pow(D / (tall ? 6.4 : 4.6), 0.93) : 0, sx = Math.cos(cam.yaw) * sh, sz = -Math.sin(cam.yaw) * sh; if (tall) sx = sz = 0;
    camera.position.set(x - sx * 0, y, z); camera.up.set(0, 1, 0); _v.set(-bx * 6 + (menu ? sx * -1 * 0 : 0), ty - sp * 6 - down + (menu ? (tall ? -1.15 : -0.42) : 0), -bz * 6); if (menu) { _v.set(-sx, ty - (tall ? 1.35 : 0.5) * Math.pow(D / (tall ? 6.4 : 4.6), 0.9), -sz); }
    camera.lookAt(_v); var shk = fxOn('Shake'), tr = shk ? fx.trauma * fx.trauma : 0, n = fx.real, buzz = shk ? f * f * 0.012 : 0, rl = play && play.save.opt.fxRoll === false ? 0 : 1; camera.rotateX(wob(n, 9) * (tr * 0.05 + buzz)); camera.rotateY(wob(n, 3) * (tr * 0.05 + buzz)); camera.rotateZ(wob(n, 7) * tr * 0.06 + rl * (me.lean * (reduce ? 0.08 : 0.24) + clamp(mo.roll * 0.22, -0.3, 0.3) * (reduce ? 0.3 : 1)));
    camera.far = me.trip || land.id === 'globe' || (!me.beyond && me.v > C * 0.05) ? 60000 : 9000; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }

  // ------------------------------------------------------------------------------------------------ HUD
  function again(el, c) { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); }
  var hud = (function () {
    var O = {}, cells = [], digits = $('digits'), unitEl = $('unit'), slab = document.querySelector('.slab'), txt = {}, shape = '', unit = 'km/h', lean = -1, tick = 0, live = false;
    function put(id, s) { if (txt[id] !== s) { txt[id] = s; $(id).textContent = s; } }
    function build(num) { digits.textContent = ''; cells = []; (num.match(/\d|[.,]|[^\d.,]+/g) || []).forEach(function (c) { var s = document.createElement('span'); if (/\d/.test(c)) { s.className = 'd'; var r = document.createElement('i'); for (var n = 0; n < 10; n++) { var b = document.createElement('b'); b.textContent = n; r.appendChild(b); } s.appendChild(r); cells.push({ el: r, box: s, v: -1, ch: 0 }); } else { s.className = /[.,]/.test(c) ? 'c' : 'w'; s.textContent = c; } digits.appendChild(s); }); }
    function speed(v) {
      var f = !me.beyond && me.eta > 2.6 ? { num: R.nines(me.eta, touch && game.clientWidth < 700 && game.clientHeight > game.clientWidth ? 4 : 6), unit: '% of light' } : L.formatSpeed(v, land.def.sound), sh = f.num.replace(/\d/g, '0'); if (sh !== shape) { shape = sh; build(f.num); } var ds = f.num.replace(/\D/g, '');
      for (var i = 0; i < cells.length; i++) { var c = cells[i], d = +ds[i]; if (c.v === d) { c.ch *= 0.9; continue; } c.ch = c.ch * 0.85 + 1; var fast = c.ch > 2.2 || (c.v === 9 && d === 0) || (c.v === 0 && d === 9); if (c.fast !== fast) { c.fast = fast; c.box.classList.toggle('fast', fast); } c.v = d; c.el.style.transform = 'translateY(' + -d * 10 + '%)'; }
      var long = f.num.length + f.unit.length > 11; if (O.long !== long) { O.long = long; $('speedo').classList.toggle('long', long); }
      if (f.unit !== unit) { if (live) { var old = unitEl.cloneNode(true); old.removeAttribute('id'); old.className = 'out'; $('units').appendChild(old); setTimeout(function () { old.remove(); }, 720); again($('speedo'), 'jolt'); again(unitEl, 'in'); } unitEl.textContent = f.unit; unit = f.unit; } live = true;
    }
    var toasts = [], toastT = 0;
    O.toast = function (a, b, c) { toasts.push([a, b, c || '']); };
    function showToasts(dt) { if ((toastT -= dt) > 0 || !toasts.length || epic.busy > 0) return; var t = toasts.shift(); $('toastA').textContent = t[0]; $('toastB').textContent = t[1]; $('toastC').textContent = t[2]; again($('toast'), 'go'); toastT = toasts.length ? 1.7 : 2.7; }
    O.label = function (s) { put('gateTag', s); if (O.lab !== !!s) { O.lab = !!s; $('gateTag').classList.toggle('on', !!s); } };
    O.world = function () { if (land.id === 'globe' || land.id === 'well') return; pat = maps[land.id] || (maps[land.id] = paint()); };
    function clockText(t) { return Math.floor(t) + ':' + ('0' + Math.floor(t % 1 * 60)).slice(-2); }
    // where you are heading on the real Earth: how far, how long, and when to let go
    function target() {
      var g = land.globe, d = land.id === 'globe' && !me.trip ? g.dest : null; if (O.aim !== !!d) { O.aim = !!d; $('dest').classList.toggle('on', !!d); if (!d) $('arrow').style.opacity = 0; } if (!d) return;
      var w = g.wayTo(d), r = d.r || 4000; put('destName', d.name); put('destFar', L.formatDistance(w.km) + (me.v > 5 ? ', ' + play.eta(w.km) : ''));
      var need = me.v > 60 ? g.stopping(me.v, false) : 0, hard = me.v > 60 ? g.stopping(me.v, true) : 0; var on_ = Math.abs(angle(w.yaw - me.yaw)) < 1.2; put('destCue', w.km * 1000 < r ? 'You are here' : !on_ ? '' : w.km < hard * 1.25 ? 'Brake!' : w.km < need * 1.15 ? 'Let go now' : '');
      if (w.km * 1000 < r && me.v < 60) { g.dest = null; O.toast('You reached', d.name, ''); play.reached(d); say('medal', { m: 1 }); return; }
      var a = angle(w.yaw - cam.yaw); $('arrow').style.opacity = Math.abs(a) > 0.12 ? 1 : 0.35; $('arrow').style.transform = 'translate(-50%,0) rotate(' + (-a * 180 / PI).toFixed(0) + 'deg)';
    }
    // the falling star: one line of help, and which way to look
    function star() {
      var S = epic.star, s = S.advice(); if (s !== O.star_) { O.star_ = s; if (s) { put('starDo', s); $('star').classList.toggle('now', /^(Now|Jump)/.test(s)); } $('star').classList.toggle('on', !!s); } if (!s || play.race() || land.id !== 'earth') { if (O.starArrow) { O.starArrow = false; $('arrow').style.opacity = 0; } return; }
      var a = angle(Math.atan2(-S.x, -S.z) - cam.yaw); O.starArrow = true; $('starBar').style.transform = 'scaleX(' + clamp(me.v / S.need, 0, 1).toFixed(3) + ')'; $('arrow').style.opacity = Math.abs(a) > 0.5 ? 1 : 0; $('arrow').style.transform = 'translate(-50%,0) rotate(' + (-a * 180 / PI).toFixed(0) + 'deg)';
    }
    // the two clocks: they appear once they disagree enough to notice, and stay a while after you slow down
    var clkT = 0, clkOn = false, told = 0;
    function clocks(dt) {
      var old = me.ahead < -R.YEAR, A_ = epic.ages; if ((me.factor > 1.02 || A_.rev > 0.1 || (old && land.id === 'globe')) && !me.trip) clkT = 7; else clkT -= dt; var on = clkT > 0 && !me.trip; if (on !== clkOn) { clkOn = on; $('clocks').classList.toggle('on', on); $('hud').classList.toggle('two', on); } if (!on) return;
      put('clkF', A_.rev > 0.1 ? (A_.rate > 0 ? L.big(Math.max(1, A_.rate)) + ' years a second' : 'As far as it goes') : me.beyond ? 'No clock' : old && me.factor < 1.05 ? 'In the past' : '\u00d7 ' + R.factorText(me.factor)); put('clkT', A_.rev > 0.1 ? 'Running back' : old && me.factor < 1.05 ? 'World ' + A_.world : 'Time factor'); put('clkYou', L.formatTime(me.own)); put('clkWorld', me.beyond && A_.rev < 0.1 && !old ? 'Stopped' : R.date(Date.now(), me.ahead)); var dr = epic.doors; put('clkDoor', dr.carrying() ? 'Door: ' + R.span(Math.abs(dr.drift())) : ''); put('clkLag', me.ahead > 1e-3 ? R.span(me.ahead) + ' younger' : old ? R.span(-me.ahead) + ' back' : '');
      if (me.factor < 1.05 && me.ahead - told > 60) { told = me.ahead; O.toast('Two clocks', R.span(me.ahead), 'younger than you should be'); }
    }
    O.big = function (s) { $('stageName').textContent = s; again($('stageName'), 'go'); };
    /** The name of a great moment, across the sky. Small ones, soon after a big one, only get the red label. */
    O.title = function (s, k, sub, up) { if (k < 1) { O.big(s); return; } var e = $('grand'), b = document.createElement('small'); e.textContent = s; b.textContent = sub || ''; e.appendChild(b); e.style.fontSize = 'min(' + Math.min(15, 150 / s.length).toFixed(1) + 'vw,13vh)'; e.classList.toggle('up', !!up); again(e, 'act'); };
    O.card = function (t) { var c = $('card'); $('cardName').textContent = t.name; $('cardSpeed').textContent = t.kmh > C ? '' : L.plainSpeed(t.kmh); c.className = 'l'; again(c, 'go'); };
    // the map: the land's own colours, always with you in the middle
    var mapC = $('map'), mx = mapC.getContext('2d'), pat, maps = {};
    function paint() { var E = land.id === 'earth', c = document.createElement('canvas'), n = 512, x, im, i; c.width = c.height = n; x = c.getContext('2d'); im = x.createImageData(n, n); for (i = 0; i < n * n; i++) { var deep = land.H[i] < 0; im.data[i * 4] = deep ? 44 : land.C[i * 4]; im.data[i * 4 + 1] = deep ? 132 : land.C[i * 4 + 1]; im.data[i * 4 + 2] = deep ? 168 : land.C[i * 4 + 2]; im.data[i * 4 + 3] = 255; } x.putImageData(im, 0, 0); if (!E) return mx.createPattern(c, 'repeat'); x.fillStyle = '#6a5570'; for (i = 0; i < 128 * 128; i++) if (land.bh[i]) x.fillRect(i % 128 * 4 + 1, Math.floor(i / 128) * 4 + 1, 2.4, 2.4); x.fillStyle = '#14121c'; x.fillRect(0, 7, n, 2); x.fillRect(0, 0, 1, n); x.fillRect(511, 0, 1, n); return mx.createPattern(c, 'repeat'); }
    pat = maps.earth = paint();
    function map(f) { if (land.id === 'well') { epic.well.map(mx, mapC.width); pointer(mapC.width); return; } if (land.id === 'globe') { land.globe.corner(mx, mapC.width, me.yaw, me.v); pointer(mapC.width); return; } var s = mapC.width, z = s / 150 * lerp(1.25, 0.36, smooth(0.05, 0.6, f)); mx.save(); mx.beginPath(); mx.arc(s / 2, s / 2, s / 2, 0, 7); mx.clip(); mx.translate(s / 2, s / 2); mx.scale(z, z); mx.translate(-me.x / 16, -me.z / 16); mx.fillStyle = pat; mx.fillRect(me.x / 16 - s / z, me.z / 16 - s / z, 2 * s / z, 2 * s / z); if (play) { var l = play.shardsOf(land.id), i; mx.fillStyle = '#ffd21e'; mx.strokeStyle = '#14121c'; mx.lineWidth = 1.2 / z; for (i = 0; i < l.length; i++) { if (play.save.shards.indexOf(l[i].id) >= 0) continue; var sx = me.x / 16 + land.wrap(l[i].x - me.x) / 16, sy = me.z / 16 + land.wrap(l[i].z - me.z) / 16, sr = 5.5 / z; mx.beginPath(); mx.moveTo(sx, sy - sr * 1.3); mx.lineTo(sx + sr, sy); mx.lineTo(sx, sy + sr * 1.3); mx.lineTo(sx - sr, sy); mx.closePath(); mx.fill(); mx.stroke(); } } mx.restore(); pointer(s); }
    function pointer(s) { mx.save(); mx.translate(s / 2, s / 2); mx.rotate(-me.yaw); mx.fillStyle = '#e5202b'; mx.strokeStyle = '#fff4dc'; mx.lineWidth = s / 45; mx.beginPath(); mx.moveTo(0, -s * 0.1); mx.lineTo(s * 0.068, s * 0.075); mx.lineTo(0, s * 0.04); mx.lineTo(-s * 0.068, s * 0.075); mx.closePath(); mx.fill(); mx.stroke(); mx.restore(); }
    // hints appear when they are useful and go once you have done the thing
    var did = { go: 0, jump: 0, stop: 0, focus: 0, leap: 0, light: 0, back: 0, hold: 0 }, hintOn = '', hintT = 0, held_ = 0;
    O.did = did; O.renew = function () { hintOn = ''; };
    O.update = function (f, dt) {
      speed(me.v); var l = Math.round(f * 100); if (l !== lean) { lean = l; slab.style.transform = 'skewX(' + (-5 - 13 * f).toFixed(1) + 'deg) scaleX(' + (1 + 0.07 * f).toFixed(3) + ')'; }
      var hold = me.holdJ > 0.35 ? Math.min(1, me.holdJ / LEAVE) : 0;
      if (hold !== held_) { held_ = hold; $('leave').classList.toggle('on', hold > 0); put('leaveText', me.near ? 'Breaking light' : 'Let go to stay'); $('leaveRing').style.strokeDashoffset = 264 * (1 - hold); }
      var db = touch && epic.doors.carrying() && !epic.doors.why(); if (db !== O.db) { O.db = db; $('doorBtn').hidden = !db; } if (touch) { var ab = me.air && !me.wall ? 'Dash' : 'Slide'; if (O.ab !== ab) { O.ab = ab; $('actBtn').textContent = ab; $('pads').classList.toggle('air', ab === 'Dash'); } } drawInputs(dt);
      var film = epic.busy > 0; if (film !== O.film) { O.film = film; game.classList.toggle('film', film); } showToasts(dt); clocks(dt); if (tick++ % 3) return; map(f); if (play) put('chip', land.id === 'lost' ? lost.n + ' / 6' : play.chip); var bare = land.id === 'globe' || land.id === 'well'; if (bare !== O.bare) { O.bare = bare; $('gems').classList.toggle('bare', bare); }
      put('dist', L.formatDistance(me.km)); put('best', land.id === 'well' ? epic.well.far() : land.id === 'globe' ? clockText(land.globe.localTime()) + ' local time' : best > 10 ? 'Best ' + L.speedText(best) : ''); target(); star(); var pl = land.place(me.x, me.z); if (pl !== me.place) { me.place = pl; put('placeName', pl.name); }
      var n = L.THINGS[me.passed]; put('nextName', n ? n.name : 'Nothing left'); put('nextSpeed', n && n.kmh <= C ? L.speedText(n.kmh) : ''); var sl = saga.line(); put('sagaDo', sl); if (O.saga_ !== !!sl) { O.saga_ = !!sl; $('saga').hidden = !sl; }
      var h = ''; if (mode === 'run' && !me.lb && !me.trip) { if (did.go < 1.2 && me.t > 1.5) h = 'go'; else if (did.go >= 1.2 && !did.jump && me.v > 45) h = 'jump'; else if (did.jump && !did.stop && me.v > 400 && !me.accel) h = 'stop'; else if (did.stop && !did.focus && me.v > 900 && !me.beyond) h = 'focus'; if (me.v >= land.def.escape && !me.beyond && !me.trip && did.leap < 2) h = 'leap'; if (me.near && !me.beyond && did.light < 3) h = 'light'; else if (h === 'leap' && me.eta > 1) h = ''; if (epic.ages.able() && !inp.jumpHeld && did.back < 3) h = 'back'; if (land.id === 'well' && epic.well.r < 2.6 && !epic.well.held && did.hold < 2 && me.v < 3e7) h = 'hold'; if (epic.well.fall) h = ''; }
      if (!h && mode === 'run' && !me.lb && !me.trip && !me.beyond && !drill.on && did.stop) { var M_ = mo.done; if ((me.climb || me.wall) && !(M_.kick > 1)) h = 'kick'; else if (me.air && !me.wall && !mo.dashed && me.airT > 0.3 && !(M_.dash > 1)) h = 'dash'; else if (did.focus && !me.air && me.v > 150 && me.v < 3000 && Math.abs(me.lean) > 0.3 && !M_.drift) h = 'drift'; }
      if (O.star_ || drill.on) h = '';
      if (h && h === hintOn) { if ((hintT += 1) > 160) { hintT = 0; if (h === 'jump') did.jump = 1; if (h === 'stop') did.stop = 1; if (h === 'focus') did.focus = 1; if (h === 'leap') did.leap++; if (h === 'light') did.light++; if (h === 'back') did.back++; if (h === 'hold') did.hold++; } } else hintT = 0;
      if (h !== hintOn) { hintOn = h; if (h) { var PAD_ = padOn ? { go: 'RT', jump: 'A', stop: 'LT', focus: 'LB', leap: 'A', light: 'A', back: 'A', hold: 'LT' }[h] : ''; $('hintKey').textContent = touch ? (h === 'stop' ? 'Let go' : 'Hold') : h === 'go' ? 'Shift' : h === 'jump' ? 'Space' : 'S'; if (touch && h === 'jump') $('hintKey').textContent = 'Tap'; if (h === 'focus') $('hintKey').textContent = touch ? 'Hold' : 'Q'; if (h === 'leap' || h === 'light' || h === 'back') $('hintKey').textContent = touch ? 'Hold' : 'Space'; $('hintText').textContent = h === 'hold' ? (touch ? 'the stick down to stop the fall' : 'Hold to stop the fall') : h === 'back' ? (touch ? 'jump to run back in time' : 'Hold to run back in time') : h === 'light' ? (touch ? 'jump to break light' : 'Hold to break light') : h === 'focus' ? (touch ? 'Focus to slow time' : 'Hold to slow time') : h === 'leap' ? (touch ? 'jump to leave ' : 'Hold to leave ') + land.def.the : h === 'go' ? (touch ? 'the red button to accelerate' : 'Hold to accelerate') : h === 'jump' ? 'Jump' : touch ? 'the stick to slow down' : 'Hold to brake'; if (PAD_) $('hintKey').textContent = PAD_; var X_ = { kick: ['jump', 'to kick off the wall'], dash: ['act', 'to dash, once in the air'], drift: ['brake', 'and steer to drift'] }[h]; if (X_) { $('hintKey').textContent = keyFor(X_[0]); $('hintText').textContent = X_[1]; } else if (!touch && !padOn && !PAD_) { var K_ = { go: 'go', jump: 'jump', focus: 'focus', leap: 'jump', light: 'jump', back: 'jump' }[h]; if (K_) $('hintKey').textContent = keyFor(K_); } } $('hint').classList.toggle('show', !!h); }
    };
    return O;
  })();

  // ---------------------------------------------------------------------------------------------- input
  var keys = {}, touch = false, KEY = MO.keyMap(MO.KEYS), PADK = MO.PADS, stick = { id: null, x: 0, y: 0, dx: 0, dy: 0 }, drag = { id: null, x: 0, y: 0 }, goHeld = false, focusHeld = false, bot = null;
  var braking = false, jumpTouch = false, actTouch = false, padWas = [], holds = [];
  function act() { if (mode === 'run' && lost.act()) return; inp.act = 0.12; }
  /** The name of the control for something, on whatever you are playing with. */
  function keyFor(a) { if (touch) return { go: 'Accelerate', jump: 'Jump', act: 'Dash / Slide', slam: 'Slam', focus: 'Focus', brake: 'Pull the stick down', again: 'Again', door: 'Place door' }[a]; if (a === 'brake') return padOn ? 'LT' : 'S'; if (padOn) return a === 'go' ? 'RT' : MO.padName(PADK[a]); return MO.keyName(play.save.opt.keys[a]); }
  /** New keys from the menu take effect at once. */
  function rekey() { clear(); KEY = MO.keyMap(play.save.opt.keys); PADK = play.save.opt.pad; hud.renew(); }
  var grab = null;
  function capture(kind, fn) { grab = fn ? { kind: kind, fn: fn } : null; padWas.wait = true; }
  function jump() { inp.jump = 0.14; hud.did.jump = 1; }
  function edge() { return land.id === 'well' && !me.trip && epic.well.r < 2.6 && me.v < 60; }      // being drawn in: back means hold on, not walk backwards
  function readInput(dt) {
    if (bot) { if (mode !== 'paused') bot(inp); return; }
    inp.x = (keys.r ? 1 : 0) - (keys.l ? 1 : 0) + stick.dx;
    inp.z = (keys.f ? 1 : 0) - (keys.b ? 1 : 0) - stick.dy;
    var m = Math.hypot(inp.x, inp.z);
    if (m > 1) { inp.x /= m; inp.z /= m; }
    inp.go = !!(keys.go || goHeld); inp.focus = !!(keys.focus || focusHeld);
    if (stick.id !== null && stick.dy > 0.45 && Math.abs(stick.dx) < stick.dy) { if (!stick.back) stick.back = me.v >= 20 || edge() ? 1 : 2; else if (stick.back === 2 && edge()) stick.back = 1; } else if (!(stick.id !== null && stick.back === 1 && stick.dy > 0.2)) stick.back = 0;
    if (keys.b && !braking && edge()) braking = true;
    inp.brake = braking || stick.back === 1; inp.jumpHeld = !!(keys.jump || jumpTouch); inp.actHeld = !!(keys.act || actTouch);
    pad(dt);
    if (inp.focus) hud.did.focus = 1;
  }
  // Poll Start even when the world is paused. Track edges across mode changes.
  function pad(dt) {
    var g = null;
    try {
      var l = navigator.getGamepads ? navigator.getGamepads() : [];
      for (var i = 0; i < l.length; i++) if (l[i] && l[i].connected && l[i].buttons.length > 9) { g = l[i]; break; }
    } catch (e) { /* Gamepads may be disabled in a frame. */ }
    if (!g) { padWas.length = 0; return; }
    function b(n) { var x = g.buttons[n]; return !!x && (x.pressed || x.value > 0.35); }
    function dz(v) { return Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82; }
    for (i = 0; i < g.buttons.length && !padOn; i++) if (b(i)) setPad(true); if (!padOn && (dz(g.axes[0] || 0) || dz(g.axes[1] || 0))) setPad(true);
    if (grab && grab.kind === 'pad') { var any = -1; for (i = 0; i < 17; i++) if (b(i)) any = i; if (any < 0) padWas.wait = false; else if (!padWas.wait) { var G_ = grab; grab = null; G_.fn(any); } for (i = 0; i < 17; i++) padWas[i] = b(i); nav.was = { a: true, b: true, l: true, r: true }; return; }
    function hit_(n) { return b(n) && !padWas[n]; }
    var start = hit_(9), a = hit_(0), did_ = { jump: hit_(PADK.jump), slam: hit_(PADK.slam), act: hit_(PADK.act), door: hit_(PADK.door), again: hit_(PADK.again) };
    for (i = 0; i < 17; i++) padWas[i] = b(i);
    if (mode === 'menu' && (start || a)) { wake(); enter(); return; }
    if (start) { pause(mode === 'run'); return; }
    if (mode === 'paused') { padMenu(b, dz(g.axes[0] || 0), dz(g.axes[1] || 0), dz(g.axes[3] || 0), dt); return; } nav.on = false;
    if (mode === 'run' && did_.door) epic.doors.place(); if (mode === 'run' && did_.again) drill.again();
    if (mode !== 'run') return;
    var x = dz(g.axes[0] || 0), y = dz(g.axes[1] || 0), m = Math.hypot(x, y);
    if (m > 0) { inp.x = x / Math.max(1, m); inp.z = -y / Math.max(1, m); }
    var rx = dz(g.axes[2] || 0), ry = dz(g.axes[3] || 0);
    if (rx || ry) look(rx * 9, ry * 6, 0.0045 * dt * 60);
    if (b(7)) inp.go = true;
    if (b(6)) inp.brake = true;
    if (b(PADK.focus)) inp.focus = true;
    if (b(PADK.jump)) inp.jumpHeld = true;
    if (b(PADK.act)) inp.actHeld = true;
    if (did_.jump) jump();
    if (did_.act) act();
    if (did_.slam) { inp.slam = 0.15; aura.call(); }
  }
  // The menu with a gamepad: D-pad or left stick moves, A presses, B goes back to the game, LB and RB change tab, the right stick scrolls.
  var nav = { on: false, was: {}, t: 0 }, padOn = false;
  function setPad(on) { if (padOn !== on) { padOn = on; hud.renew(); } }
  function padMenu(b, x, y, ry, dt) {
    var now = { a: b(0), b: b(1), l: b(4), r: b(5) }, was = nav.on ? nav.was : { a: true, b: true, l: true, r: true }, box = $('paused'), panel = $('panel'), cur = document.activeElement; if (!nav.on) nav.t = 0.5; nav.on = true; nav.was = now;
    if (ry) panel.scrollTop += ry * 900 * dt;
    if (now.b && !was.b) { pause(false); return; }
    if ((now.l && !was.l) || (now.r && !was.r)) { var tabs = [].slice.call($('tabs').children), i = tabs.findIndex(function (e) { return e.className === 'on'; }); tabs[mod(i + (now.r ? 1 : -1), tabs.length)].click(); return; }
    if (!box.contains(cur) || cur === box) { cur = $('tabs').querySelector('.on') || $('resumeBtn'); cur.focus({ preventScroll: true }); }
    if (now.a && !was.a) { cur.click(); return; }
    var dx = (b(15) ? 1 : 0) - (b(14) ? 1 : 0), dy = (b(13) ? 1 : 0) - (b(12) ? 1 : 0); if (!dx && !dy) { if (Math.abs(x) > Math.abs(y)) dx = Math.abs(x) > 0.4 ? Math.sign(x) : 0; else dy = Math.abs(y) > 0.4 ? Math.sign(y) : 0; }
    if (!dx && !dy) { nav.t = 0; return; } if (nav.t > 0 && (nav.t -= dt) > 0) return; nav.t = nav.t < 0 ? 0.13 : 0.34;
    if (dx && cur.type === 'range') { cur.value = +cur.value + dx * cur.step; cur.dispatchEvent(new Event('input', { bubbles: true })); return; }
    var o = cur.getBoundingClientRect(), best = null, low = 1e9; [].forEach.call(box.querySelectorAll('button, input'), function (e) {
      if (e === cur || e.disabled) return; var q = e.getBoundingClientRect(); if (!q.width) return;
      var ahead = dx ? (dx > 0 ? q.left - o.right : o.left - q.right) : dy > 0 ? q.top - o.bottom : o.top - q.bottom, side = dx ? Math.max(0, q.top - o.bottom, o.top - q.bottom) + Math.abs(q.top + q.bottom - o.top - o.bottom) * 0.1 : Math.max(0, q.left - o.right, o.left - q.right) + Math.abs(q.left + q.right - o.left - o.right) * 0.02;
      if (ahead < -4 || (dx && side > 60)) return; var k = Math.max(0, ahead) + side * 2; if (k < low) { low = k; best = e; } });
    if (dy && !(best && panel.contains(best)) && (panel.contains(cur) || !panel.querySelector('button:not(:disabled), input')) && (dy > 0 ? panel.scrollTop + panel.clientHeight < panel.scrollHeight - 4 : panel.scrollTop > 4)) { panel.scrollTop += dy * 160; return; }
    if (best) { best.focus({ preventScroll: true }); if (panel.contains(best)) best.scrollIntoView({ block: 'nearest' }); } else if (dy) panel.scrollTop += dy * 160;
  }
  var caps = null;
  /** The keys you hold, on screen: for practice, or whenever the option is on. */
  function showInputs() { var on = play.save.opt.show; $('inputs').hidden = !on; if (!on) { caps = null; return; } var b = $('inputs'); b.textContent = ''; caps = {}; [['l', '\u25c4'], ['f', '\u25b2'], ['b', '\u25bc'], ['r', '\u25ba'], ['go', 'Accelerate'], ['brake', 'Brake'], ['jump', 'Jump'], ['act', 'Dash'], ['slam', 'Slam'], ['focus', 'Focus']].forEach(function (c) { var e = document.createElement('i'); e.textContent = c[1]; b.appendChild(e); caps[c[0]] = { e: e, on: false, t: 0 }; }); }
  function drawInputs(dt) { if (!caps) return; var now = { l: inp.x < -0.3, r: inp.x > 0.3, f: inp.z > 0.3, b: inp.z < -0.3, go: inp.go, brake: inp.brake, jump: inp.jumpHeld, act: inp.actHeld || inp.act > 0, slam: inp.slam > 0, focus: inp.focus }, k; for (k in caps) { var c = caps[k]; c.t = now[k] ? 0.12 : c.t - dt; var o = c.t > 0; if (o !== c.on) { c.on = o; c.e.className = o ? 'on' : ''; } } }
  function wake() { audio('init'); try { window.focus(); } catch (e) { /* framed */ } canvas.focus({ preventScroll: true }); }
  // The opening: down out of the dawn sky to where the runner stands. The title lands, and the whole island feels it.
  // One key starts the game at any moment, and the camera then swings round behind the runner from wherever it is.
  var intro = { t: -0.3, e: 0, hit: false, gust: 9 };
  function opening(dt) {
    intro.t += dt; if (!held && !lost.staged && intro.t > -0.26) lost.title(); land.phase = 0.805; var still = reduce || (play && play.save.opt.cine === false); intro.e = still ? 1 : 1 - Math.pow(1 - clamp(intro.t / 7, 0, 1), 2.3);
    if (intro.t > 0 && !intro.up) { intro.up = true; $('start').classList.add('in'); }
    if (intro.t > 0.62 && !intro.hit) { intro.hit = true; if (!still) { fx.shock(1.1, 0.27, 0.6); fx.shake(0.5); epic.front({ v: 620, w: 60, amp: 16, push: 1.2, k: 0.9, life: 5, r: 40, col: [1, 0.9, 0.7] }); epic.openSky(4.8, 60); } }
    if ((intro.gust -= dt) < 0) { intro.gust = 7; epic.front({ x: rnd(-300, 300), z: -420, v: 130, w: 34, amp: 0.5, push: 0.32, k: 0.22, life: 8, col: [0.5, 0.5, 0.4] }); }
  }
  function setMode(m) {
    mode = m;
    $('buttons').inert = $('pads').inert = canvas.inert = m === 'paused';
    game.className = game.className.replace(/\b(menu|run|over)\b/g, '').trim() + ' ' + (m === 'menu' ? 'menu' : 'run');
  }
  function begin() {
    $('start').classList.add('in', 'gone'); var from = { dist: cam.dist, pitch: cam.pitch, yaw: angle(cam.yaw - me.yaw), fov: cam.fov }; cam.yaw = me.yaw; cam.pitch = 0.17; cam.look = 0; cam.clip = 0; cam.dist = 7; cam.fov = 58; setMode('run'); fx.trauma = 0;
    epic.shot({ dist: from.dist, pitch: from.pitch, yaw: from.yaw, fov: from.fov, in: 0.001, hold: 0, out: clamp(1.1 + 0.32 * Math.log(from.dist / 4), 1.1, 2.4) }); epic.front({ v: 300, w: 30, amp: 2.2, push: 0.8, k: 0.5, life: 4, col: [0.9, 0.85, 0.7] });
    audio('setPaused', false); say('start'); }
  function clear() {
    keys = {}; pressed = {}; braking = false;
    holds.forEach(function (release) { release(); });
    inp.jump = inp.slam = inp.act = me.holdJ = 0; inp.actHeld = actTouch = false;
    inp.jumpHeld = inp.go = inp.focus = inp.brake = false;
    stick.id = drag.id = null; stick.dx = stick.dy = 0;
    $('stick').classList.remove('on');
  }
  function pause(on) {
    if (on && mode === 'run') { var still = pressed; clear(); pressed = still; setMode('paused'); $('paused').hidden = false; flushBest(); if (play) { play.flush(); play.draw(); } say('ui', { kind: 'pause' }); audio('setPaused', true); if (document.exitPointerLock && document.pointerLockElement) document.exitPointerLock(); $('resumeBtn').focus({ preventScroll: true }); }
    else if (!on && mode === 'paused') { setMode('run'); carryOn(); $('paused').hidden = true; audio('setPaused', false); say('ui', { kind: 'resume' }); canvas.focus({ preventScroll: true }); prev = 0; }
  }
  // Movement keys that are still down when play resumes keep working. Jump and slam need a fresh press.
  function carryOn() {
    Object.keys(pressed).forEach(function (code) {
      var k = KEY[code];
      if (k !== 'jump' && k !== 'slam' && k !== 'act' && k !== 'door' && k !== 'again') keys[k] = true;
      if (k === 'b') braking = me.v >= 8;
    });
  }
  // Esc hands the mouse back without always telling the page, so pause whenever the mouse is freed.
  var hadMouse = false, freedAt = -1e9;
  document.addEventListener('pointerlockchange', function () {
    var has = document.pointerLockElement === canvas;
    if (hadMouse && !has && mode === 'run') { freedAt = performance.now(); pause(true); }
    hadMouse = has;
  });
  function mute() { audio('setMuted', !audio('isMuted')); showMute(); }
  function showMute() { var m = !!audio('isMuted'); $('muteBtn').setAttribute('aria-pressed', String(m)); $('muteBtn').setAttribute('aria-label', m ? 'Turn sound on' : 'Mute sound'); }
  showMute();
  function setTouch(on) { if (touch === on) return; touch = on; game.classList.toggle('touch', on); $('goText').textContent = on ? 'Tap to start' : 'Press any key to start'; }
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) setTouch(true);
  var pressed = {};
  window.addEventListener('keydown', function (e) {
    var c = e.code, k = KEY[c];
    if (c === 'Tab' && land.id === 'globe' && mode === 'run' && !e.altKey && !e.ctrlKey && !me.trip) { e.preventDefault(); play.openMap(); pause(true); return; }
    if (grab && grab.kind === 'key' && mode === 'paused') { e.preventDefault(); if (e.repeat) return; var G_ = grab; grab = null; G_.fn(c); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || c === 'Tab' || /^F\d/.test(c)) return;
    if (!e.repeat && c === 'KeyM') {
      if (mode !== 'paused') wake();
      mute();
      var sound = $('panel').querySelector('[role="switch"][aria-label="Sound"]');
      if (sound) sound.setAttribute('aria-checked', String(!audio('isMuted')));
      return;
    }
    if (mode !== 'menu' && (c === 'KeyP' || c === 'Escape')) {
      // Some browsers also send the Esc that freed the mouse. It has already paused the game.
      if (!e.repeat && !(c === 'Escape' && performance.now() - freedAt < 300)) pause(mode === 'run');
      return;
    }
    // Preserve native range, scroll and button keys in the menu.
    if (mode === 'paused' || (e.target.tagName === 'BUTTON' && (c === 'Space' || c === 'Enter'))) return;
    if (/^Arrow|^Space$|^Page|^Home$|^End$/.test(c)) e.preventDefault();
    if (e.repeat) return;
    if (k === 'door' && mode === 'run') { epic.doors.place(); return; }
    if (k === 'again' && mode === 'run') { drill.again(); return; }
    if (mode === 'menu') { wake(); enter(); }
    if (!k) return;
    setTouch(false); setPad(false);
    if (k === 'jump') jump(); if (k === 'act') act();
    if (k === 'slam') { inp.slam = 0.15; aura.call(); }
    // At walking speed S moves backwards. When running, hold it to brake all the way to zero.
    if (k === 'b' && !keys.b) braking = me.v >= 8;
    pressed[c] = true; keys[k] = true;
  });
  window.addEventListener('keyup', function (e) {
    var k = KEY[e.code]; if (!k) return;
    delete pressed[e.code];
    keys[k] = Object.keys(pressed).some(function (code) { return KEY[code] === k; });
    if (!keys.b) braking = false;
  });
  window.addEventListener('blur', clear);
  function look(dx, dy, k) { if (play) { k *= play.save.opt.look; if (play.save.opt.invert) dy = -dy; } cam.yaw = angle(cam.yaw - dx * k); cam.pitch = clamp(cam.pitch + dy * k, -0.75, 1.25); cam.look = 1.4; }
  canvas.addEventListener('pointerdown', function (e) {
    var t = e.pointerType !== 'mouse'; if (t) setTouch(true); setPad(false); wake(); if (mode === 'menu') { enter(); return; } if (mode !== 'run') return;
    if (t && e.clientX < game.clientWidth * 0.45 && stick.id === null) { stick.id = e.pointerId; stick.x = e.clientX; stick.y = e.clientY; stick.dx = stick.dy = 0; var s = $('stick'); s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.classList.add('on'); $('knob').style.transform = ''; return; }
    if (drag.id === null) { drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; }
    if (!t && canvas.requestPointerLock) { try { var p = canvas.requestPointerLock(); if (p && p.catch) p.catch(function () { /* dragging still turns the camera */ }); } catch (er) { /* same */ } }
  });
  window.addEventListener('pointermove', function (e) {
    if (mode !== 'run') return; if (document.pointerLockElement === canvas) { look(e.movementX, e.movementY, 0.0026); return; }
    if (e.pointerId === stick.id) { var dx = (e.clientX - stick.x) / 52, dy = (e.clientY - stick.y) / 52, m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; } stick.dx = dx; stick.dy = dy; $('knob').style.transform = 'translate(' + dx * 40 + 'px,' + dy * 40 + 'px)'; }
    else if (e.pointerId === drag.id) { look(e.clientX - drag.x, e.clientY - drag.y, touch ? 0.0062 : 0.0045); drag.x = e.clientX; drag.y = e.clientY; }
  });
  function lift(e) { if (e.pointerId === stick.id) { stick.id = null; stick.dx = stick.dy = 0; $('stick').classList.remove('on'); } if (e.pointerId === drag.id) drag.id = null; }
  window.addEventListener('pointerup', lift); window.addEventListener('pointercancel', lift); document.addEventListener('contextmenu', function (e) { if (game.contains(e.target)) e.preventDefault(); });
  function hold(id, down, up) {
    var b = $(id), pid = null;
    b.addEventListener('pointerdown', function (e) {
      e.preventDefault(); if (mode !== 'run' || pid !== null) return;
      pid = e.pointerId; b.classList.add('down'); down();
    });
    function off(e) {
      if (pid === null || (e && e.pointerId !== pid)) return;
      pid = null; b.classList.remove('down'); up();
    }
    holds.push(off);
    window.addEventListener('pointerup', off); window.addEventListener('pointercancel', off);
    b.addEventListener('lostpointercapture', off);
  }
  hold('focusBtn', function () { focusHeld = true; }, function () { focusHeld = false; });
  hold('goBtn', function () { goHeld = true; }, function () { goHeld = false; });
  hold('jumpBtn', function () { jump(); jumpTouch = true; }, function () { jumpTouch = false; });
  hold('actBtn', function () { act(); actTouch = true; }, function () { actTouch = false; });
  hold('slamBtn', function () { inp.slam = 0.15; if (!me.air) aura.call(); }, function () { /* one press, one slam */ });
  // Browsers only make a click out of the first finger down. With a thumb on the stick, a tap on a button has to be read directly.
  function tapped(id, fn) { var b = $(id); b.addEventListener('click', fn); b.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch' && !e.isPrimary) { e.preventDefault(); fn(e); } }); }
  tapped('againBtn', function () { if (mode === 'run') drill.again(); });
  tapped('doorBtn', function () { if (mode === 'run') epic.doors.place(); });
  function button(id, fn) { tapped(id, function (e) { wake(); fn(); e.currentTarget.blur(); if (mode !== 'paused') canvas.focus({ preventScroll: true }); }); }
  function later(fn, ms) { setTimeout(fn, ms); }
  function setReduce(on) { reduce = fx.reduce = on; game.classList.toggle('calm', on); }
  setReduce(reduce); button('pauseBtn', function () { pause(mode === 'run'); }); button('muteBtn', mute); button('resumeBtn', function () { pause(false); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && !held) { if (mode === 'paused') play.flush(); else pause(true); } });
  runner.onStep = function (foot, wheel) { if (mode === 'run' && wheel < 0.6) { say('step', { foot: foot, strength: clamp(0.22 + me.v / 90, 0, 1) }); if (me.water) for (var i = 0; i < 5; i++) puff(me.x, Math.max(0, me.y) + 0.05, me.z, rnd(-3, 3), rnd(1, 4), rnd(-3, 3), 0.5, 0.1, pick(DUST.sea), 0, 12, 0); } };

  // ----------------------------------------------------------------------------------------------- loop
  var meter = { on: false, k: 0 }, aud = { mode: 'menu', p: 0, k: 0, v: 10, stage: 1, x: 0, airborne: false, sliding: false, overdrive: false, timeScale: 1, hearts: 3, meter: 0 }, opt = { menu: false, end: false }, lo = { dt: 0, v: 0, space: 0, bow: 0, dir: new T.Vector3(), lite: 1, mx: 0, mz: 0 }, held = false, prev = 0, saveT = 0;
  function flushBest() {
    if (saveT > 0) { store.set('freebest', best); saveT = 0; }
  }
  window.addEventListener('pagehide', flushBest);
  function frame(dt, draw) {
    readInput(dt);
    if (mode === 'paused') { if (draw) fx.render(); return; } if (mode === 'menu') opening(dt);
    var ts = 1, q = fx.tsHold; if (q.length) { ts = q[1]; q[0] -= dt; if (q[0] <= 0) q.splice(0, 2); } if (me.lb === 1) ts = Math.min(ts, lerp(1, 0.22, smooth(0.5, 1.5, me.lbT))); if (me.lb > 1) ts = 0.004; if (me.lb < 1) ts *= lerp(1, 0.24, me.focus) * epic.time();
    var sdt = dt * ts, ox = me.x, oz = me.z;
    if (mode === 'run') {
      me.t += dt; if (me.trip || me.star || epic.well.fall) mo.reset();
      // The voyage owns speed and position, including the departure and landing frames.
      if (me.trip) {
        voyage(sdt); me.w = pace(me.v);
      } else if (me.star) { // on the way up to the falling star
        epic.star.fly(sdt, dt); me.w = pace(me.v); me.own += sdt; me.km += me.v / 3600 * sdt;
      } else if (epic.well.fall) { // over the edge of the black hole
        epic.well.sink(sdt); me.own += sdt;
      } else {
        speedUp(sdt); move(sdt); if (land.id === 'well' && !me.trip) epic.well.pull(sdt);
        if (!me.trip) leaving(dt);
        if (!me.trip) barriers(dt);
        if (me.accel) hud.did.go += dt;
        if (me.brake) hud.did.stop = 1;
        // Your clock and the world's. Distance is what the world measures, so it grows with the time factor.
        var deep = land.id === 'well' ? epic.well.slow : 1, own_ = R.factor(me.eta); me.factor = me.beyond ? 1 : own_ * deep; me.own += sdt; if (!me.beyond) me.ahead += (R.gain(me.eta) + (deep - 1) * own_) * sdt; else { var gone = epic.ages.back(sdt); me.ahead = gone === me.ahead ? 0 : me.ahead - gone; }
        me.km += me.v / 3600 * sdt * me.factor;
        if (me.v > best) { best = me.v; saveT += dt; }
        if (saveT && (saveT >= 2 || !me.accel || me.v < best || me.trip)) flushBest();
      }
    }
    if (land.id === 'globe' && mode === 'run') follow(sdt);
    var v = me.v, p = v > 10 ? L.chargeFor(v) : 0, f = v > 10 ? L.intensity(p) : 0, dx = -Math.sin(me.yaw), dz = -Math.cos(me.yaw);
    // the runner is posed standing at zero, then set down in the world
    body.u = Math.max(me.w, 0.02); body.v = v; mo.frame(dt, sdt, mode === 'run'); body.drift = mo.mode === 'drift' || mo.k > 0.1 ? mo.side * mo.k : 0; body.wall = me.wall ? me.wall.side : 0; body.gl = body.gr = 0; if (v < 1 && !me.air && !me.climb && !me.water && mode === 'run' && !me.trip) { var fx_ = Math.cos(me.yaw) * 0.12, fz_ = -Math.sin(me.yaw) * 0.12; body.gl = land.probe(me.x - fx_, me.z - fz_, hit, false).g - me.y; body.gr = land.probe(me.x + fx_, me.z + fz_, hit, false).g - me.y; } body.jumpT = me.air && !me.wall ? me.airT : -1; body.jumpDur = me.airDur; body.slam = me.slam; body.slideT = mo.sliding() || (me.brake > 0.3 && v > 45 && !me.air && mo.mode !== 'drift') ? 0.3 : 0; if (body.slideT && !me.sliding) runner.slide(mo.sliding() ? 100 : 500); me.sliding = !!body.slideT; body.wind = mode === 'menu' ? 11 : v < 12 ? 1 + v * 0.5 : 9 + 6 * smooth(12, 60, v) + 75 * f;
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); rig.updateMatrixWorld(true); opt.menu = false; if (lost.riding) { body.u = 0.02; body.v = 0; } runner.update(sdt, dt, body, f, opt);
    var tilt = me.climb ? PI / 2 : me.trip ? (me.trip.there ? (trek.on && me.trip.t < (me.trip.long ? 1.62 : 1.12) ? -1.2 : -0.1) : me.trip.space ? 0 : 1.15) : 0; if (!me.climb && !me.air && !me.trip && v < 3200) { var g1 = land.ground(me.x + dx * 1.2, me.z + dz * 1.2) - land.ground(me.x, me.z); tilt = clamp(Math.atan(g1 / 1.2) * 0.35, -0.3, 0.3); } me.tilt += (tilt - me.tilt) * (1 - Math.exp(-dt * 16));
    rig.position.set((mo.ox || 0) * (mo.out || 0), me.y + lost.lift, (mo.oz || 0) * (mo.out || 0)); rig.rotation.set(me.tilt, me.yaw + me.slip, me.lean * (mo.mode === 'drift' ? 0.7 : 0.8) + mo.roll); rig.updateMatrixWorld(true);
    var hgt = me.y - Math.max(land.probe(me.x, me.z, hit, me.climb || me.inside).g, me.water ? 0 : -9); runner.shadow.visible = !me.climb && !me.wall && !mo.on && hgt < 40 && !me.water; runner.shadow.position.y = 0.04 - Math.max(0, hgt); var sc = 1 + hgt * 0.05; runner.shadow.scale.set(sc, sc, 1); runner.shadow.material.opacity = 0.36 * clamp(1 - hgt / 40, 0, 1) * (1 - 0.72 * shade.dark);
    epic.frame(dt, sdt, land.wrap(me.x - ox), land.wrap(me.z - oz)); if (weather) { weather.frame(dt, sdt, land.wrap(me.x - ox), land.wrap(me.z - oz), mode === 'run', !held); react.frame(dt, sdt, land.wrap(me.x - ox), land.wrap(me.z - oz), mode === 'run'); power.frame(dt, sdt, mode === 'run'); lost.frame(dt, sdt, mode === 'run'); aura.frame(dt, sdt, mode === 'run', !held); life.frame(dt, sdt, land.wrap(me.x - ox), land.wrap(me.z - oz), mode === 'run'); } effects(sdt, dt, f, ox, oz); view(dt, sdt, f);
    var sp = Math.max(smooth(C * 0.02, C * 0.14, v) * (1 - fx.beyond), me.trip ? (me.trip.there ? 1 - smooth(0.1, 0.9, me.trip.t / (me.trip.long ? 1.95 : 1.4)) : me.trip.space ? 1 : smooth(0.2, 0.9, me.trip.t / (me.trip.long ? 1.7 : 1))) : 0, land.id === 'globe' ? land.globe.space : 0); lo.dt = sdt; lo.v = v; lo.space = Math.max(sp, fx.beyond * 0.0); lo.bow = smooth(C * 0.08, C * 0.45, v) * (me.beyond ? 0 : 1) * (1 - 0.0 * fx.drain); lo.beta = me.beyond || me.trip ? 0 : Math.min(v / C, 0.97); lo.dir.set(dx, 0.1, dz).normalize(); lo.mx = land.wrap(me.x - ox) * Math.min(1, 900 / Math.max(me.w, 1)); lo.mz = land.wrap(me.z - oz) * Math.min(1, 900 / Math.max(me.w, 1)); lo.lite = fx.lite < 0.6 ? 0.5 : fx.lite < 1 ? 0.68 : 1; land.update(me.x, me.z, lo); lush.frame(sdt, fx.lite); shade.frame(dt, land.wrap(me.x - shade.x), land.wrap(me.z - shade.z), fx.lite, draw); saga.frame(dt, sdt, land.wrap(me.x - ox), land.wrap(me.z - oz), mode === 'run'); if (play) play.frame(dt, sdt, mode === 'run', lo.lite);
    var ch = play && play.save.opt.charge && mode === 'run', cq = ch ? power.charge() : 0; if (ch !== meter.on) { meter.on = ch; $('charge').hidden = !ch; } if (ch && Math.abs(cq - meter.k) > 0.004) { meter.k = cq; $('chargeBar').style.transform = 'scaleX(' + cq.toFixed(3) + ')'; $('charge').classList.toggle('full', cq > 0.72); }
    drill.frame(dt, mode === 'run'); screen(dt, sdt, f); if (mode === 'run') hud.update(f, dt);
    aud.mode = mode === 'menu' ? 'menu' : 'run'; aud.p = p; aud.k = f; aud.v = v; aud.stage = me.stage; aud.x = clamp(me.lean, -1, 1); aud.airborne = me.air && !me.wall; aud.sliding = me.sliding; aud.build = epic.b; aud.bar = epic.bar; aud.charge = epic.charge; aud.star = land.id === 'earth' ? epic.star.heat : 0; aud.dark = Math.max(epic.ages.dark, land.id === 'well' ? (epic.well.fall ? 0.9 : 0.75 * epic.well.near) : 0); aud.timeScale = ts; aud.accel = me.accel; aud.air = land.def.air; aud.brake = me.brake; aud.water = me.water && !me.air; aud.climb = me.climb || !!me.wall; aud.place = me.place ? (me.place.id === 'mars' ? 'desert' : me.place.id) : 'meadow'; if (me.focus > 0.5 !== !!me.focusOn) { me.focusOn = me.focus > 0.5; say('focus', { on: me.focusOn }); } aud.height = me.air ? Math.max(0, hgt) : 0; aud.night = land.id === 'moon' ? 0 : land.U.uNight.value * (1 - land.storm.on); aud.menace = aura ? aura.k : 0; aud.dark = Math.max(aud.dark, 0.86 * smooth(0.1, 0.8, aud.menace)); aud.menace = Math.max(aud.menace, power.deep); aud.hum = power.look.hum; aud.rain = land.storm.rain; aud.gale = land.storm.gale;
    if (me.trip && mode === 'run') { var far = me.trip.space && !me.trip.there; aud.accel = !!far; aud.air = far ? 0 : land.def.air; aud.airborne = !far; if (far && me.trip.long) { aud.stage = 5; aud.p = 62; aud.k = 0.7 + 0.2 * Math.min(1, trek.boost); aud.height = 0; } aud.star = Math.max(aud.star, 0.95 * (me.trip.heat || 0)); }       // no wind between worlds, and a roar on the way in
    audio('update', dt, aud);
    if (draw) fx.render();
  }
  // Lower the resolution when frames run slow, judged by the median of 60 frames so a single hitch never counts.
  // A steady 30 fps can also be the device's own limit (battery saver), where fewer pixels change nothing: then go back to sharp.
  var small = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches); if (small) { fx.lite = 0.75; fx.rt.samples = fx.rtB.samples = 2; }
  var maxPR = Math.min(small ? 1.5 : 2, window.devicePixelRatio || 1), pr = maxPR, times = new Float32Array(60), timeN = 0, firstMed = 0, lowMed = 0, good = 0, raised = 0, settled = false;
  function resize() { var w = Math.max(1, game.clientWidth), h = Math.max(1, game.clientHeight); renderer.setPixelRatio(pr); renderer.setSize(w, h, false); fx.resize(w, h, pr); }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(game); window.addEventListener('resize', resize); resize();
  function setRes(v) { pr = v; good = 0; resize(); }
  function tuneRes(ms) {
    if (settled) return; times[timeN++] = ms; if (timeN < 60) return; timeN = 0; times.sort(); var med = times[30];
    if (lowMed) { settled = true; if (med > lowMed * 1.12) { setRes(0.6); fx.lite = 0.5; } }
    else if (med > 21) { if (!firstMed) firstMed = med; if (pr > 0.6) { setRes(Math.max(0.6, pr * 0.82)); if (raised > 1) settled = true; } else if (med > firstMed * 0.92) { lowMed = med; setRes(maxPR); } else { fx.lite = 0.5; settled = true; } }
    else if (pr < maxPR && med < 17.6 && ++good > 9) { raised++; setRes(Math.min(maxPR, pr * 1.12)); }
  }
  var asked = false, retry = 0;
  /** Build the Earth's own shaders in the background, while the island is still under your feet: made on first use they would stop everything at the best moment. */
  function warmEarth() {
    var g = land.globe, box = new T.Group(), tri = new T.PlaneGeometry(1, 1), seen = []; [g.mat].concat(g.air && g.air.material, g.lights && g.lights.material).forEach(function (m) { if (m && seen.indexOf(m) < 0) { seen.push(m); box.add(new T.Mesh(tri, m)); } });
    try { renderer.setRenderTarget(fx.rt); if (renderer.compileAsync) renderer.compileAsync(box, camera, scene).catch(function () { /* built on first use instead */ }); } catch (e) { /* same */ } renderer.setRenderTarget(null);
  }
  function loop(now) { requestAnimationFrame(loop); if (held) return; var raw = prev ? (now - prev) / 1000 : 1 / 60; prev = now; if (!asked && mode === 'run' && me.t > retry && (me.v > 600 || me.t > 3.5)) { asked = true; land.globe.load().then(warmEarth).catch(function () { asked = false; retry = me.t + 60; }); }       // the whole Earth, fetched while you are still slow: unpacking it takes a moment, and that must not fall on the sound barrier
    frame(Math.min(raw, 0.05), true); if (raw < 0.25) tuneRes(raw * 1000); }
  // build every shader now, on the title screen, so nothing hitches the first time an effect appears
  function warm() { try { renderer.setRenderTarget(fx.rt); renderer.compile(scene, camera); renderer.setRenderTarget(null); renderer.compile(fx.pScene, fx.pCam); } catch (e) { /* they are built on first use instead */ } }
  var wanted = null; this_ = {
    me: me, land: land, scene: scene, fx: fx, cam: cam, runner: runner, store: store, say: say, toast: hud.toast, card: hud.card, camera: camera, big: hud.big, title: hud.title, label: hud.label, later: later, play: function () { return play; }, dust: dustOf, puff: puff, beat: function () { return audio('beat'); },
    /** Particles that keep pace with the runner. x to the right, z behind, and speeds in the same directions. */
    ride: function (x, y, z, vx, vy, vz, life, size, c, add, grav, shape, stretch) { var s = -Math.sin(me.yaw), k = -Math.cos(me.yaw), g = Math.max(land.ground(me.x, me.z), me.y - 2); fx.emit(mod(me.x - k * x - s * z, SIZE), g + y, mod(me.z + s * x - k * z, SIZE), s * (me.w - vz) - k * vx, vy, k * (me.w - vz) + s * vx, life, size, c, add, grav, 0.12, 0, 0, shape, stretch || 0); },
    /** Solid pieces thrown up and along. */
    chunks: function (x, y, z, cols, n, size, up) { var D = fx.D, dx = -Math.sin(me.yaw), dz = -Math.cos(me.yaw), f = me.w * 0.9; for (var i = 0; i < n; i++) { var j = D.next(), a = D.at, p = a.aP.array, v = a.aV.array, k = a.aC.array, s = a.aS.array, c = cols[i % cols.length], t = Math.random() * 2 * PI, o = rnd(2, 6 + up * 0.5), b = rnd(0.25, 1); p[j] = mod(x, SIZE) + Math.cos(t) * rnd(0.5, 3 * size); p[j + 1] = y; p[j + 2] = mod(z, SIZE) + Math.sin(t) * rnd(0.5, 3 * size); p[j + 3] = fx.t; v[j] = dx * f + Math.cos(t) * o; v[j + 1] = up * b + 6; v[j + 2] = dz * f + Math.sin(t) * o; v[j + 3] = clamp((up * b + 6) / 11 * 1.05, 0.7, 3.4); k[j] = c[0]; k[j + 1] = c[1]; k[j + 2] = c[2]; k[j + 3] = rnd(0.15, 0.5) * size; s[j] = Math.random(); s[j + 1] = Math.random(); s[j + 2] = Math.random(); s[j + 3] = rnd(2, 10); D.life[j / 4] = fx.t + v[j + 3]; } },
    /** Somewhere else at once, without the journey. */
    warp: function (id, x, z, yaw, v) { epic.stopAll(); epic.clearPits(); epic.beasts.clear(); if (play) play.stopRace(); land.travel(id); me.x = mod(x, SIZE); me.z = mod(z, SIZE); me.yaw = cam.yaw = yaw || 0; me.beyond = false; me.v = me.vSet = v || 0; me.w = pace(me.v); me.eta = R.push(me.v); me.factor = 1; me.boomed = me.choked = false; me.lb = me.canL = me.canE = me.holdJ = me.lean = 0; me.place = null; this_.settle(); if (id === 'lost') play.relocate(); else play.arrived(id); hud.world(); },
    inp: inp, settle: function () { mo.reset(); me.air = me.climb = me.slam = false; me.vy = me.up = 0; me.fellFrom = undefined; street(); me.y = Math.max(-0.95, land.probe(me.x, me.z, hit, false).g); cam.y = cam.py = me.y; cam.clip = 0; }, running: function () { return mode === 'run'; }, reduced: function () { return reduce; }, fxOn: fxOn, muted: function () { return !!audio('isMuted'); }, toggleMute: mute, resume: function () { pause(false); }, toggleReduce: function () { setReduce(!reduce); store.set('reduce', reduce); },
    sparkle: function (x, y, z) { var X = mod(me.x + x, SIZE), Z = mod(me.z + z, SIZE), f = me.w * 0.92, dx = -Math.sin(me.yaw) * f, dz = -Math.cos(me.yaw) * f; fx.ring(X, y, Z, 0.4, 5, 0.5, 0.5, DUST.hot[0], 1, 1, 0, 0); for (var i = 0; i < 30; i++) { var a = Math.random() * 2 * PI, s = rnd(3, 12); fx.emit(X, y, Z, Math.cos(a) * s + dx, rnd(-3, 9), Math.sin(a) * s + dz, rnd(0.4, 0.9), rnd(0.05, 0.12), i % 3 ? DUST.hot[0] : [1, 1, 1], 0.6, 8, 1, 0, 0, 1, 0.6); } },
    visit: function (at) { // from the menu: the same journey between worlds, a quick hop on this one
      if (me.trip || me.lb) return; wanted = at;
      if (me.star) { epic.star.letGo(); if (me.star) epic.star.stop(); }
      if (at.world === 'globe') {
        var g = land.globe;
        if (g.ready && !at.then && me.ahead < -OL.past.DRIFT * R.YEAR) { me.ahead = 0; epic.ages.today(); hud.toast('Not there yet', at.name || 'That place', 'You arrive today'); }
        if (!g.ready) { pause(false); hud.toast('Planet Earth', 'Loading the map', 'A few seconds'); g.load().then(function go() { if (wanted !== at) return; if (mode === 'run') this_.visit(at); else later(go, 250); }, function (e) { hud.toast('Planet Earth', 'Could not load', e.message); }); return; }
        var spot = at.lat === undefined ? g.find(at.name) : at; if (!spot) return; var to = g.viewOf(spot);
        pause(false); depart('globe', { x: 0, z: 0, yaw: at.yaw || 0, lat: to.lat, lon: to.lon, at: to.at, name: at.name || spot.name }); return;
      }
      pause(false);
      if (at.world !== land.id) { depart(at.world, at); return; }
      me.x = mod(at.x, SIZE); me.z = mod(at.z, SIZE); me.yaw = cam.yaw = at.yaw;
      mo.reset(); me.v = me.w = me.vy = me.up = me.holdJ = me.brake = me.focus = me.turnAcc = me.canL = me.canE = 0;
      me.air = me.climb = me.beyond = me.slam = me.water = me.wasPhased = me.wasGo = false;
      land.flat = 1;
      me.y = Math.max(land.id === 'earth' ? 0 : -99, land.probe(me.x, me.z, hit, false).g);
      cam.y = cam.py = me.y; cam.clip = 0; me.passed = 0; whirl.on = 0; me.fellFrom = undefined; epic.stopAll(); epic.sync();
      play.relocate();
    }
  };
  this_.rig = rig; this_.hit = function (id) { if (id === 'orbit' && land.id === 'earth') me.open = true; if (weather) weather.hit(id); if (react) react.hit(id); }; this_.X = function () { return mod(me.x, SIZE); }; this_.Z = function () { return mod(me.z, SIZE); }; this_.tint = pick; this_.trek = trek = OL.Voyage(this_); this_.saga = saga = OL.Saga(this_);
  var shade = new OL.Shade({ renderer: renderer, scene: scene, me: me, land: land, fx: fx, small: small });
  var lush = OL.Lush({ me: me, land: land, scene: scene }); this_.cold = lush.cold.concat(saga.cold); trek.warm(true); later(function () { trek.warm(false); }, 250);
  land.globe.runner = me; epic = this_.epic = OL.Epic(this_);
  var weather = this_.storm = OL.Storm(this_), react = this_.react = OL.React(this_), aura = this_.aura = OL.Aura(this_), power = this_.power = OL.Power(this_), life = this_.life = OL.Life(this_); lost = this_.lost = OL.Lost(this_); this_.cold = this_.cold.concat(weather.cold, aura.cold, power.cold, life.cold, lost.cold);
  mo = this_.mo = OL.Momentum(this_, { star: function () { return epic.star.grab(); }, launch: launch, touchdown: touchdown, gravity: gravity, pace: pace, SIZE: SIZE }); this_.keyFor = keyFor; this_.rekey = rekey; this_.capture = capture; this_.showInputs = showInputs;
  play = OL.Play(this_); drill = this_.drill = OL.Practice(this_); rekey(); showInputs();
  warm();
  [2500, 4500].forEach(function (ms, i) { later(function () { land.prepare(i ? 'mars' : 'moon'); if (i) land.prepare('well'); }, ms); });
  requestAnimationFrame(loop);

  OL.debug = {
    play: play, epic: epic, lost: lost, shade: shade, camera: camera, mo: mo, drill: drill, keyFor: keyFor, showInputs: showInputs, life: life, aura: aura, power: power, fxOn: fxOn, storm: weather, react: react, trek: trek, saga: saga, intro: intro, depart: depart, whirl: whirl, me: me, cam: cam, land: land, fx: fx, runner: runner, inp: inp,
    hold: function (on) { held = !!on; prev = 0; if (held) { pr = maxPR; resize(); } }, start: function (all) { if (mode !== 'menu') return; if (all) { enter(); return; } if (land.id === 'lost') { lost.staged = false; land.travel('earth'); epic.beasts.clear(); me.x = OL.WORLDS.earth.start[0]; me.z = OL.WORLDS.earth.start[1]; me.yaw = 0; me.place = null; this_.settle(); play.relocate(); hud.world(); } begin(); }, bot: function (fn) { bot = fn; },
    sim: function (sec, each, dt) { dt = dt || 1 / 60; for (var n = Math.round(sec / dt); n > 0; n--) { if (each && each() === false) return false; frame(dt, false); } return true; },
    step: function (sec, dt) { dt = dt || 1 / 60; for (var n = Math.max(1, Math.round(sec / dt)); n > 0; n--) frame(dt, n * dt < 1.5); }, // the last stretch is drawn in full: particles only reach the graphics card on drawn frames
    put: function (x, z, yaw, v) { this.start(); mo.reset(); me.x = mod(x, SIZE); me.z = mod(z, SIZE); me.air = me.climb = false; me.vy = 0; me.up = 0; me.y = Math.max(0, land.probe(x, z, hit, v > 3200).g); me.yaw = cam.yaw = yaw; cam.y = me.y; cam.clip = 0; me.v = v || 0; me.w = pace(me.v); me.beyond = v > C; me.eta = v < C ? R.push(v || 0) : 0; me.vSet = me.v; me.factor = me.beyond ? 1 : R.factor(me.eta); me.boomed = me.choked = !!land.def.sound && v > land.def.sound; me.lb = me.canL = me.canE = 0; me.foot = false; fx.beyond = me.beyond ? 1 : 0; me.fellFrom = undefined; if (me.star) epic.star.letGo(); epic.sync(); },
    state: function () { return { mode: mode, v: me.v, speed: L.speedText(me.v), w: +me.w.toFixed(1), x: +land.wrap(me.x).toFixed(1), y: +me.y.toFixed(2), z: +land.wrap(me.z).toFixed(1), yaw: +me.yaw.toFixed(2), air: me.air, climb: me.climb, move: mo.state(), water: me.water, lb: me.lb, beyond: me.beyond, stage: me.stage, place: me.place && me.place.name, world: land.id, trip: !!me.trip, focus: +me.focus.toFixed(2), passed: me.passed, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geo: renderer.info.memory.geometries, pr: pr, phase: +land.phase.toFixed(3), touch: touch }; }
  };
})();
