/* Outrun Light: the Lost Valley, where a new game begins. 66 million years ago, on the last day of the dinosaurs.
   Every game starts here, and you can stay as long as you like: walk between the herds, meet the animals, find a friend, ride what you can
   climb onto. Something with teeth comes by now and then. The star falls when you call it. Outrun the fire, and you are running today.
   Nothing here can hurt you or hold you, and Travel in the menu leads out and back in at any time. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var K = OL.kit, part = K.part, clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, FIRE = [-430, -1650, 900], LAKE = [-330, -250, 230];
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function angle(a) { return a - 2 * PI * Math.floor((a + PI) / (2 * PI)); }
  function river(z) { var a = z * 2 * PI / OL.landKit.SIZE; return -330 + 190 * Math.sin(a * 3) + 60 * Math.sin(a * 8 + 1); }
  function mixc(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

  // ------------------------------------------------------------------------------------------------ the land
  function make() {
    var k = OL.landKit, N = k.N, n = N * N, b = k.BN * k.BN, F = function (m) { return new Float32Array(m); }, o = { H: F(n), C: new Uint8Array(n * 4), B: new Uint8Array(n), bh: F(b), bw: F(b), bd: F(b), bc: new Uint8Array(b), bb: F(b), ramp: new Uint8Array(b), sk: new Uint8Array(n), sx: F(n), sz: F(n), ss: F(n), cityM: F(n) }, H = o.H;
    var n1 = k.noise(661, 10), n2 = k.noise(662, 34), n3 = k.noise(663, 120), n4 = k.noise(664, 22), r = L.rng(66), i, j, q, x, z, d, h, c;
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
      x = k.wrap(i * k.CELL); z = k.wrap(j * k.CELL); var open = 1 - smooth(260, 900, Math.hypot(x, z)); h = lerp(30 + 120 * Math.pow(n1(x, z), 2.2), 17, open) + 9 * (n2(x, z) - 0.5) + 1.6 * n3(x, z);
      d = Math.hypot(k.wrap(x - FIRE[0]), k.wrap(z - FIRE[1])) / FIRE[2]; if (d < 1) h += 470 * Math.pow(1 - d, 1.45) - 120 * (1 - smooth(0.07, 0.12, d));
      d = Math.hypot(k.wrap(x - LAKE[0]), k.wrap(z - LAKE[1])) / (LAKE[2] * (0.86 + 0.3 * n2(x, z))); h = lerp(-7, h, smooth(0.62, 1.18, d)); d = Math.abs(k.wrap(x - river(z))); h = lerp(-3.5, h, smooth(12, 46, d)); H[j * N + i] = h;
    }
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
      q = j * N + i; x = k.wrap(i * k.CELL); z = k.wrap(j * k.CELL); h = H[q]; var sl = Math.max(Math.abs(H[j * N + (i + 1) % N] - h), Math.abs(H[((j + 1) % N) * N + i] - h)) / k.CELL, wood = smooth(0.47, 0.6, n4(x, z)), fire = 1 - smooth(0.35, 0.8, Math.hypot(k.wrap(x - FIRE[0]), k.wrap(z - FIRE[1])) / FIRE[2]);
      c = mixc([112, 158, 62], [150, 172, 78], smooth(0.35, 0.7, n2(x + 500, z))); c = mixc(c, [62, 112, 50], wood * 0.75); c = mixc(c, [172, 142, 96], 1 - smooth(1.5, 5.5, h)); c = mixc(c, [122, 104, 78], smooth(0.5, 0.95, sl)); c = mixc(c, [66, 56, 58], fire); o.C[q * 4] = c[0]; o.C[q * 4 + 1] = c[1]; o.C[q * 4 + 2] = c[2];
      o.B[q] = fire > 0.05 ? 2 : h < 4 ? 1 : 0; var a = r(), e = r(), f = r(), g = r(), near = Math.hypot(x, z - 30); o.sx[q] = (e - 0.5) * 11; o.sz[q] = (f - 0.5) * 11; o.ss[q] = 0.85 + g * g * 1.1;
      o.sk[q] = h < 2.5 || near < 52 ? 0 : fire > 0.25 ? (a < 0.05 ? 3 : 0) : wood > 0.4 ? (a < 0.17 ? 1 : a < 0.44 ? 2 : a < 0.66 ? 5 : 0) : a < 0.028 ? 1 : a < 0.04 ? 2 : a < 0.13 ? 5 : a < 0.142 ? 3 : 0;
    }
    return o;
  }
  /** Plants of that time: tree ferns, tall conifers with bare trunks, cycads. No grass, and hardly a flower. */
  var grown = null;
  function plants() {
    if (grown) return grown; var P = [part(K.cyl(0.24, 0.42, 6.2, 8), '#6A4A30', [0, 3, 0])], i, a; for (i = 0; i < 13; i++) { a = i / 13 * 2 * PI; P.push(part(K.cone(0.5, 3.6, 5), i % 2 ? '#4FA23E' : '#3C8A38', [Math.cos(a) * 1.55, 6.35 - (i % 2) * 0.3, Math.sin(a) * 1.55], [1, 1, 0.22], [0, -a, -1.78 - (i % 2) * 0.22])); }
    var fern = OL.crown(P.concat([part(K.ball(0.5, 1), '#5FB04C', [0, 6.3, 0])])); P = [part(K.cyl(0.3, 0.62, 17, 8), '#6B4A34', [0, 8.3, 0])];
    [[2.9, 13, '#25693A'], [2.5, 14.8, '#2D7A42'], [2.0, 16.5, '#37894A'], [1.3, 18, '#459A52']].forEach(function (q, n) { P.push(part(K.ball(q[0], 1), q[2], [0.2 * (n % 2 ? 1 : -1), q[1], 0], [1, 0.36, 1])); }); var tall = OL.crown(P);
    P = [part(K.cyl(0.34, 0.44, 0.9, 8), '#6A4A30', [0, 0.35, 0])]; for (i = 0; i < 11; i++) { a = i / 11 * 2 * PI; P.push(part(K.cone(0.2, 1.9, 4), i % 2 ? '#5DAA3F' : '#3F8F3A', [Math.cos(a) * 0.72, 1.1, Math.sin(a) * 0.72], [1, 1, 0.3], [0, -a, -1.05])); }
    return grown = { 1: fern, 2: tall, 5: OL.crown(P) };
  }
  function day(rows) { return rows.map(function (r) { return r.map(function (c, i) { return i ? new T.Color(c) : c; }); }); }
  OL.WORLDS.lost = { id: 'lost', name: 'The Lost Valley', the: 'this age', escape: 40270, g: 1, sound: L.MACH, air: 1, next: 'earth', start: [0, 30], rock: '#C9BBA6', cloud: 0.9, stars: 0, phase: 0.93, ball: [-0.55, 0.5, -0.67, 0.05], ballKind: 1, make: make, sea: true, plants: plants,
    day: day([[0, '#3F88B4', '#F0DDA4', '#FFF0CC', '#8DA58A'], [0.12, '#3A6E9E', '#F6C584', '#FFD9A0', '#8C967C'], [0.2, '#3A2244', '#F0642E', '#FF8A4A', '#7A5260'], [0.36, '#0B0F26', '#2A2442', '#8FA0E0', '#3E4262'], [0.64, '#0B0F26', '#2A2442', '#8FA0E0', '#3E4262'], [0.76, '#39406E', '#F0A870', '#FFC08A', '#7A6C7C'], [0.86, '#3F7CAC', '#F4D298', '#FFE6B4', '#8AA086'], [1, '#3F88B4', '#F0DDA4', '#FFF0CC', '#8DA58A']]),
    places: [{ id: 'forest', name: 'The Lost Valley' }, { id: 'meadow', name: 'The Long Lake' }, { id: 'mountain', name: 'The Smoking Mountain' }] };

  // ---------------------------------------------------------------------------------------- things to find
  var NEST = [6.5, 20], before = OL.landmarks;
  OL.landmarks = function () {
    var out = before(), M = K.mat({}, false, 0, true), i, P = [], bone = '#E9DFC6'; function add(x, z, parts, yaw, solid) { var o = { world: 'lost', x: x, z: z, yaw: yaw || 0, g: new T.Mesh(K.merge(parts), M), lift: 0, solid: solid }; o.g.rotation.y = o.yaw; out.push(o); }
    for (i = 0; i < 14; i++) { var a = i / 14 * 2 * PI; P.push(part(K.cyl(0.13, 0.16, 1.7, 5), i % 2 ? '#8A6A42' : '#6E5232', [Math.cos(a) * 1.5, 0.2 + (i % 3) * 0.08, Math.sin(a) * 1.5], null, [0.2, -a, 1.5])); } [[0.4, 0.3], [-0.5, 0.2], [0, -0.5], [0.1, 0.75]].forEach(function (q, n) { P.push(part(K.ball(0.34, 2), n === 1 ? '#F4EAD2' : '#D9E2C8', [q[0], 0.36, q[1]], [0.8, 1.15, 0.8])); }); add(NEST[0], NEST[1], P);
    // the ribs of something very big: run through them
    P = []; for (i = 0; i < 9; i++) { var s = 1 - Math.abs(i - 3.4) * 0.11; [1, -1].forEach(function (q) { P.push(part(new T.TorusGeometry(5.2 * s, 0.3, 6, 12, 1.75), bone, [0, 0.2, i * 3.1], [q, 1.25, 1])); }); P.push(part(K.ball(0.62, 1), bone, [0, 6.5 * s + 0.3, i * 3.1], [0.9, 0.9, 1.6])); } P.push(part(K.ball(1.5, 1), bone, [0, 1.6, -5], [0.8, 0.75, 1.7])); add(-70, -95, P, 0.5);
    P = [part(K.cyl(2.2, 2.6, 34, 10), '#6B4A34', [0, 2.6, 0], null, [0, 0, 1.52]), part(K.ball(1.9, 1), '#4C9A3E', [4, 4.8, 0.6], [2.4, 0.5, 1]), part(K.ball(1.4, 1), '#5FB04C', [-8, 4.4, -0.5], [2, 0.5, 1])]; add(95, -150, P, 0.3); return out;
  };

  // --------------------------------------------------------------------------------------------- the story
  var FACTS = { trike: ['Triceratops', 'As heavy as an elephant, or more. Eats plants all day'], long: ['Long-necked giant', 'One of the largest animals ever to walk. You fit under it'], runner: ['Ostrich dinosaur', 'Perhaps the fastest here: about 60 km/h'], duck: ['Duck-billed dinosaur', 'Hundreds of teeth, and safety in numbers'], anky: ['Ankylosaurus', 'Armour all over, and a club for a tail'], rex: ['Tyrannosaurus rex', 'About 8 tonnes. Now would be a good time to run'] }, KINDS = 6, FROM = 1500;
  OL.Lost = function (api) {
    var me = api.me, land = api.land, fx = api.fx, say = api.say, epic = api.epic, wrap = land.wrap, SIZE = land.size, B = epic.beasts, self = { on: false, stage: '', t: 0, met: {}, n: 0, wall: 0, pip: 0 }, U = { uT: { value: 0 }, uA: { value: 0 } }, dir = [0, -1], tick = 0, hunt = 0, calm = 0, thump = 0, i;
    // ---- the falling sky, the wall of fire, and the smoke of the mountain
    var sky = new T.Group(), glow = function (c, a) { return new T.MeshBasicMaterial({ color: new T.Color().setRGB(c[0], c[1], c[2]), transparent: true, opacity: a, fog: false, depthWrite: false, blending: T.AdditiveBlending }); }, head = new T.Mesh(new T.SphereGeometry(1, 24, 16), glow([3.2, 2.3, 1.3], 1)), halo = new T.Mesh(new T.SphereGeometry(1.8, 24, 16), glow([1.4, 0.5, 0.15], 0.35)), tail = new T.Mesh(new T.ConeGeometry(1.25, 11, 24, 1, true).translate(0, 5.5, 0), glow([1.6, 0.65, 0.2], 0.42)), tail2 = new T.Mesh(new T.ConeGeometry(0.7, 17, 18, 1, true).translate(0, 8.5, 0), glow([2.2, 1.5, 0.8], 0.5)); sky.add(head, halo, tail, tail2); sky.visible = false; api.scene.add(sky);
    var W_ = new T.CylinderGeometry(FROM, FROM, 420, 90, 10, true, -0.95, 1.9).translate(0, 170, 0), wall = new T.Mesh(W_, new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide,
      vertexShader: 'uniform float uT; varying vec2 vU; varying float vY; void main(){ vU=uv; vY=position.y; vec3 p=position; float w=sin(uv.x*60.+uT*2.)*.5+sin(uv.x*23.-uT*1.3)*.5; p.y*=1.+w*.16*uv.y; p.xz*=1.-(.05+.02*w)*sin(uv.y*3.14); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }',
      fragmentShader: 'precision highp float; uniform float uT,uA; varying vec2 vU; varying float vY; float h(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y); }\nvoid main(){ float t=floor(uT*12.)/12.; vec2 p=vec2(vU.x*70.,vU.y*7.-t*1.5); float a=n(p)*.55+n(p*2.3+7.)*.3+n(p*5.1-t)*.15; float up=vU.y; float edge=smoothstep(0.,.16,(1.-up)*1.25-a*.62)*smoothstep(0.,.05,vU.x)*smoothstep(1.,.95,vU.x); float hot=clamp(1.25-up*2.1+(a-.5)*1.5,0.,1.); vec3 c=mix(vec3(.13,.07,.07),vec3(.62,.16,.05),smoothstep(.12,.42,hot)); c=mix(c,vec3(1.9,.62,.10),smoothstep(.42,.70,hot)); c=mix(c,vec3(3.,2.1,.9),smoothstep(.76,.95,hot)); gl_FragColor=vec4(c,edge*uA); }' })); wall.frustumCulled = false; wall.visible = false; wall.renderOrder = 3; api.scene.add(wall);
    var S_ = [], sm; for (i = 0; i < 11; i++) S_.push(part(K.ball(1, 1), i < 3 ? '#8A5A4A' : i % 2 ? '#8B8489' : '#A19A9C', [i * i * 3.2 + Math.sin(i * 2) * 14, 330 + i * 42, Math.cos(i * 3) * 22], [34 + i * 13, 28 + i * 8, 34 + i * 12])); sm = new T.Mesh(K.merge(S_.concat([part(new T.CylinderGeometry(76, 60, 6, 20), '#FF7A1E', [0, 318, 0])])), K.mat({}, false, 0, true)); sm.visible = false; api.scene.add(sm);

    // ---- a friend: a very young ostrich dinosaur
    var pip = new T.Group(), Kp = B.kinds.runner, pm = K.mat({ side: T.DoubleSide }, false, 0, true), pb = new T.Mesh(K.merge(Kp.make()), pm), legs = Kp.at.map(function (a) { var m = new T.Mesh(Kp.limb(), pm); m.position.set(a[0], a[1], a[2]); pip.add(m); return m; }), pp = { x: 0, z: 0, y: 0, v: 0, yaw: 0, ph: 0, hop: 0, next: 3, seen: false }; pip.add(pb); pip.scale.setScalar(0.42); pip.visible = false; api.scene.add(pip); self.friend = pp;
    function home() { return land.id === 'lost' || land.id === 'earth'; }
    function chirp(k) { say('chirp', { k: k }); pp.hop = 1; }
    function friend(dt, mx, mz) {
      var known = self.pip || (api.play() && api.play().save.seen.pip), on = home() && !me.trip && !me.beyond && (land.id === 'lost' || known); if (!on) { pip.visible = false; pp.seen = false; return; }
      if (!pp.seen) { pp.seen = true; if (land.id === 'lost' && !self.pip) { pp.x = NEST[0] - 2; pp.z = NEST[1] + 1.4; pp.yaw = 2.4; } else { pp.x = me.x + Math.cos(me.yaw) * 2.4; pp.z = me.z - Math.sin(me.yaw) * 2.4; pp.yaw = me.yaw; } }
      var dx = wrap(me.x - pp.x), dz = wrap(me.z - pp.z), d = Math.hypot(dx, dz), want = 0, to = Math.atan2(-dx, -dz);
      if (!self.pip && land.id === 'lost') { if (d < 13 && self.t > 5) { self.pip = 1; chirp(1); api.toast('A friend', 'Pip', 'Hatched today, and you are the first thing it saw'); } }
      else if (d > 70) { if (me.v < 90 && !me.air) { pp.x = me.x + Math.sin(me.yaw) * 26 + rnd(-6, 6); pp.z = me.z + Math.cos(me.yaw) * 26 + rnd(-6, 6); pp.v = 14; } }
      else if (d > 3.2) want = clamp((d - 2.6) * 1.7, 1.2, 19);
      pp.v += (want - pp.v) * (1 - Math.exp(-dt * 5)); if (want || !self.pip) pp.yaw = angle(pp.yaw + clamp(angle(to - pp.yaw) * 6, -7, 7) * dt); pp.x -= Math.sin(pp.yaw) * pp.v * dt; pp.z -= Math.cos(pp.yaw) * pp.v * dt; if (d < 1.1 && me.v < 60) { pp.x -= dx / Math.max(d, 0.1) * (1.1 - d); pp.z -= dz / Math.max(d, 0.1) * (1.1 - d); }
      if ((pp.next -= dt) < 0) { pp.next = rnd(5, 12); if (d < 20 && me.v < 60) chirp(0.5); } pp.hop = Math.max(0, pp.hop - dt * 2.4); pp.ph += dt * pp.v * 2.6; var g = Math.max(land.ground(pp.x, pp.z), -0.3), amp = clamp(pp.v / 7, 0, 0.85); pp.y = lerp(pp.y || g, g, 1 - Math.exp(-dt * 14)); if (Math.abs(pp.y - g) > 6) pp.y = g;
      pip.visible = d < 90; pip.position.set(wrap(pp.x - me.x), pp.y + Math.abs(Math.sin(pp.ph)) * 0.05 * amp + Math.sin(pp.hop * PI) * 0.5, wrap(pp.z - me.z)); pip.rotation.set(Math.sin(pp.ph * 2) * 0.04 * amp, pp.yaw, Math.sin(pp.hop * PI * 2) * 0.12); legs.forEach(function (m, n) { m.rotation.x = Math.sin(pp.ph + (n ? PI : 0)) * amp; });
    }

    // ---- in and out
    function herds() { B.add('long', -30, -48, -0.9, 3); B.add('trike', -30, -4, 0.7, 4); B.add('runner', 6, -88, 1.2, 8); B.add('duck', -82, -30, -0.4, 6); B.add('anky', 60, 6, 1.9, 2); }
    /** Behind the title: the same valley, at sunrise. */
    self.staged = false; self.title = function () { self.staged = true; api.warp('lost', 0, 30, PI); herds(); document.getElementById('start').classList.add('wild'); };
    self.enter = function () {
      var fresh = !self.staged; self.staged = false; if (fresh) { api.warp('lost', 0, 30, 0); land.phase = 0.93; herds(); } self.on = true; self.hunts = 0; self.told = false; self.stage = 'explore'; self.t = 0; self.met = {}; self.n = 0; self.wall = 0; self.pip = 0; pp.seen = false; tick = hunt = calm = 0; B.panic = null; wall.visible = sky.visible = false;
      if (fresh && !api.reduced()) fx.doFlash(0.9); say('arrive', { world: 'earth' }); say('bellow', { k: 0.8 }); if (fresh) epic.shot({ dist: 30, pitch: 0.34, yaw: 0.75, fov: 74, in: 0.001, hold: 1.6, out: 3.4 }); api.title('66 million years ago', 1, 'The Lost Valley', true);
      api.later(function () { if (self.on) api.toast('Explore', 'Meet the animals', 'Six kinds live here. You can ride them'); }, 6000); return true;
    };
    /** Out of the valley. ran: you beat the fire. */
    self.leave = function (at, ran) {
      var p = api.play(), first = p && !p.save.seen.lost, pal = self.pip; self.on = false; self.stage = ''; B.panic = null; wall.visible = sky.visible = false; if (p) { p.save.seen.lost = 1; if (pal) p.save.seen.pip = 1; }
      api.warp('earth', at ? at.x : OL.WORLDS.earth.start[0], at ? at.z : OL.WORLDS.earth.start[1], at ? at.yaw || 0 : 0, at ? 0 : 70); land.phase = 0.9; pp.seen = false; fx.doFlash(1); say('arrive', { world: 'earth' }); if (at) return;
      epic.shot({ dist: 16, pitch: 0.3, yaw: 0.5, fov: 80, in: 0.001, hold: 1.2, out: 2.6 }); api.title('Today', 1, '66 million years later', true); api.later(function () { if (land.id === 'earth') api.toast(ran ? 'You outran the end of the world' : 'Thrown through time', 'Kinetic Island', pal ? 'And Pip came along' : 'This is your time. Run anywhere'); }, 4200); if (first) say('saga', { kind: 'chapter', n: 1 });
    };
    /** The last day begins when you say so. */
    self.last = function () { if (!self.on || self.stage === 'star' || self.stage === 'run') return false; next('star'); dir = [-Math.sin(api.cam.yaw), -Math.cos(api.cam.yaw)]; api.toast('Look up', 'A new star', 'It was not there this morning'); say('star', { phase: 'near' }); return true; };

    // ---- riding: you move as always, and the animal is under you. So it has your speed, whatever that is
    var RIDE = { trike: 'Triceratops', long: 'giant', runner: 'ostrich dinosaur', duck: 'duck-bill', anky: 'Ankylosaurus', rex: 'T. rex', mammoth: 'mammoth' }, close = null, hop = 0, rode = 0; self.riding = null; self.lift = 0;
    function reach() { close = null; if (self.riding || me.v > 60 || me.air || me.trip || me.beyond || me.lb || me.star || me.water) return; var low = 1e9; B.herds.forEach(function (h) { if (!h.k.top || h.ridden) return; h.m.forEach(function (m, n) { if (m.wx === undefined || m.s < 0.75) return; var d = Math.hypot(wrap(m.wx - me.x), wrap(m.wz - me.z)) - h.k.shade * 0.7; if (d < 3.6 && d < low) { low = d; close = { h: h, m: m, n: n }; } }); }); }
    self.act = function () {
      if (self.riding) { off(); return true; } if (!close || B.herds.indexOf(close.h) < 0) return false; var h = close.h, m = close.m; h.m.splice(h.m.indexOf(m), 1); if (!h.m.length) B.herds.splice(B.herds.indexOf(h), 1);
      var r = { id: h.id, k: h.k, x: m.wx, z: m.wz, yaw: h.yaw, to: h.yaw, v: 0, m: [{ x: 0, z: 0, s: m.s, ph: m.ph, hop: 0, y: m.y }], show: 1, mood: 'graze', t: 9, age: h.age, close: 0, carded: true, ridden: true }; B.herds.push(r); B.ridden = self.riding = r; hop = 1; rode = 0; me.x = m.wx; me.z = m.wz; land.px = me.x; land.pz = me.z; close = null;
      say('jump'); say(r.id === 'rex' ? 'roar' : 'bellow', { k: 0.9 }); api.runner.act('kick', 0.35); fx.shake(0.2); api.toast('You ride', r.id === 'rex' ? 'The king' : RIDE[r.id].charAt(0).toUpperCase() + RIDE[r.id].slice(1), 'It has your speed now. There is no limit'); return true;
    };
    function drop() { if (B.ridden) { B.ridden.ridden = false; B.ridden.mood = 'graze'; B.ridden.t = 5; B.ridden.pet = true; } B.ridden = self.riding = null; self.lift = 0; }
    function off() { me.y += self.lift; drop(); me.air = true; me.airT = 0; me.airDur = 0.9; me.vy = 6; me.dj = 0; me.fellFrom = me.y; say('jump'); }
    function saddle(dt) {
      reach(); var r = self.riding; if (!r) { self.lift = 0; if (close) self.tag = api.keyFor('act') + ' to ride the ' + RIDE[close.h.id]; return; } if (me.trip || me.star || me.climb || me.wall) { drop(); return; }
      rode += dt; hop = Math.max(0, hop - dt * 2.6); var m = r.m[0], run = clamp(me.v / r.k.kmh, 0, 1), up = r.k.top * m.s - 0.06 + Math.abs(Math.sin(m.ph)) * run * 0.09 * r.k.len * m.s; self.lift = lerp(up, 0, hop * hop) + Math.sin(hop * PI) * 1.4; if (rode < 7 && !self.tag) self.tag = api.keyFor('act') + ' to jump off';
      if (me.v > 12 && !me.air && (thump -= dt) < 0) { thump = clamp(0.5 - me.v / 900, 0.16, 0.5); fx.shake(0.03 + 0.012 * r.k.shade); for (var i = 0; i < 3; i++) api.puff(me.x + rnd(-1, 1), Math.max(0, me.y) + 0.2, me.z + rnd(-1, 1), rnd(-4, 4), rnd(1, 4), rnd(-4, 4), rnd(0.4, 0.8), rnd(0.12, 0.3), api.dust()[i % 3], 0, 3, 0, 0); }
    }
    self.jump = function (to, at) { if (to === 'lost') self.enter(); else self.leave(at && at.world === 'earth' ? at : null, false); };

    // ---- what happens, and when
    function next(s) { self.stage = s; self.t = 0; }
    function meet(id) { if (self.met[id]) return; self.met[id] = 1; self.n++; var f = FACTS[id]; api.toast('Met ' + self.n + ' of ' + KINDS, f[0], f[1]); say(id === 'long' || id === 'duck' ? 'bellow' : 'pass', { k: 0.5 }); }
    function steps(dt) { // the ground knows how heavy they are
      var near = 1e9, big = 0; B.herds.forEach(function (h) { if (h.id === 'long' && h.close < 60) { near = Math.min(near, h.close); big = Math.max(big, 0.07); } if (h.id === 'rex' && !h.ridden && h.mood === 'chase' && h.close < 120) { near = Math.min(near, h.close); big = 0.2; } }); if (!big) return;
      if ((thump -= dt) < 0) { thump = big > 0.1 ? 0.42 : 1.15; fx.shake(big * clamp(1.3 - near / 100, 0.2, 1)); say('land', { v: 12, k: 0.4 }); }
    }
    function falling(k) { // k: 0 a new star, 1 on the ground
      sky.visible = true; var up = lerp(1500, -40, k * k), D = lerp(2900, 2300, k), s = lerp(26, 150, Math.pow(k, 1.6)); sky.position.set(dir[0] * D, Math.max(0, me.y) + up, dir[1] * D); sky.scale.setScalar(s); sky.rotation.set(0, 0, 0); sky.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(dir[0] * 0.55 + dir[1] * 0.5, 0.72, dir[1] * 0.55 - dir[0] * 0.5).normalize()); halo.scale.setScalar(1 + 0.08 * Math.sin(U.uT.value * 21));
    }
    function hit() {
      next('run'); sky.visible = false; self.wall = FROM; say('impact65'); fx.shake(1); if (!api.reduced()) fx.doFlash(1); B.panic = Math.atan2(dir[0], dir[1]); epic.front({ x: 0, z: 0, v: 900, w: 90, amp: 5, push: 1.4, k: 0.9, life: 5, col: [1, 0.6, 0.3] }); api.title('Run', 1, 'Turn around, and hold on to your speed', true);
    }
    self.frame = function (dt, sdt, run) {
      U.uT.value += sdt; if (land.id !== 'lost' && self.on) { self.on = false; self.stage = ''; B.panic = null; wall.visible = sky.visible = false; } friend(sdt); self.tag = ''; sm.visible = land.id === 'lost'; if (sm.visible) sm.position.set(wrap(FIRE[0] - me.x), 0, wrap(FIRE[1] - me.z)); if (run && !(self.on && !me.trip)) saddle(sdt); if (!self.on || !run || me.trip) return;
      self.t += sdt; var i, h, f; for (i = 0; i < B.herds.length; i++) { h = B.herds[i]; if (h.close < (h.id === 'long' ? 34 : h.id === 'rex' ? 60 : 22)) meet(h.id); } steps(sdt); if (land.phase > 0.7 && land.phase < 0.91 && self.stage !== 'star') land.phase += sdt * 0.013; if (self.n >= KINDS && !self.told && self.t > 4 && self.stage === 'explore') { self.told = true; api.toast('All six met', 'This is their last day', 'To call the star: menu, Travel'); }
      saddle(sdt);
      if (self.stage === 'explore') { // the hunter comes when you have looked around, or when you have been here a while
        if (!self.riding && (self.hunts ? self.t > 150 : self.t > 95 || (self.n >= 3 && self.t > 25) || (self.n >= 5 && self.t > 12))) { f = api.cam.yaw + PI + rnd(-0.4, 0.4); if (B.add('rex', me.x - Math.sin(f) * 52, me.z - Math.cos(f) * 52, f + PI, 1)) { next('hunted'); self.hunts++; say('roar', { k: 1, pan: 0 }); fx.shake(0.6); api.title('Behind you', 1, 'Tyrannosaurus rex. Hold to accelerate', true); epic.shot({ dist: 11, pitch: 0.1, yaw: PI - 0.5, fov: 72, in: 0.4, hold: 1.3, out: 1.1 }); } else self.t -= 5; } }
      else if (self.stage === 'hunted') { B.herds.forEach(function (q) { if (q.id === 'rex' && !q.ridden && q.close < 170 && !close) self.tag = 'T. rex, ' + Math.round(q.close) + ' m'; }); calm = B.herds.some(function (q) { return q.id === 'rex' && !q.ridden && q.close < 170; }) ? 0 : calm + sdt; if ((calm > 4 && self.t > 8) || self.t > 40 || self.riding) { calm = 0; next('explore'); } }
      else if (self.stage === 'star') { f = clamp(self.t / 13, 0, 1); falling(f); land.phase = (0.93 + 0.255 * smooth(0.1, 1, f)) % 1; if (f > 0.45 && B.panic === null) { B.panic = Math.atan2(dir[0], dir[1]); say('bellow', { k: 1 }); fx.shake(0.25); } if (f > 0.5 && (tick -= sdt) < 0) { tick = 0.5; fx.shake(0.1 + 0.25 * f); } if (f >= 1) hit(); }
      else if (self.stage === 'run') { // it keeps up with you, until you are faster than any wind
        var away = -(me.w * (-Math.sin(me.yaw) * dir[0] - Math.cos(me.yaw) * dir[1])), pace = self.t < 2 ? 60 : 118 + self.t * 3; self.wall -= (Math.max(pace, away * 0.8) - away) * sdt; self.wall = Math.min(self.wall, FROM); land.phase = 0.185; f = self.wall; self.tag = 'The fire is ' + Math.max(0, Math.round(f / 10) * 10) + ' m away. Reach 1,000 km/h'; if ((tick -= sdt) < 0) { tick = 0.25; fx.shake(0.08 + 0.3 * clamp(1 - f / 900, 0, 1)); }
        for (i = 0; i < 2; i++) api.puff(me.x + rnd(-14, 14), Math.max(0, me.y) + rnd(1, 9), me.z + rnd(-14, 14), -dir[0] * 30, rnd(-2, 2), -dir[1] * 30, rnd(0.4, 1), rnd(0.05, 0.12), Math.random() < 0.5 ? [2.2, 0.8, 0.2] : [0.2, 0.14, 0.12], 0.6, 0, 0, 0);
        if (me.v > 1000 && self.t > 3) { self.leave(null, true); return; } if (f < 25) { self.leave(null, false); return; }
        wall.visible = true; U.uA.value = smooth(0, 1.2, self.t); wall.position.set(dir[0] * (f + FROM), Math.max(0, land.ground(me.x, me.z)) - 20, dir[1] * (f + FROM)); wall.rotation.y = Math.atan2(-dir[0], -dir[1]); }
    };
    self.cold = [wall, sky, sm, pip]; self.force = function (s) { next(s); if (s === 'star') dir = [-Math.sin(api.cam.yaw), -Math.cos(api.cam.yaw)]; }; return self;
  };
})();
