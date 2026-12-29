// The Long Run: one story from the first step to the last star. Someone made of light runs ahead of you.
// It never stops you, never waits on you, and any chapter can be done in any order, or not at all.
(function () {
  'use strict';
  var T = window.THREE, OL = window.OL, L = OL.logic || OL, clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, C = L.LIGHT;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function angle(a) { return a - 2 * PI * Math.round(a / (2 * PI)); }

  // what it is called once done, and what the corner of the screen says until then
  var CH = [
    { id: 'run', name: 'Something ahead', goal: 'Follow the light' },
    { id: 'sound', name: 'Louder than thunder', goal: 'Break the sound barrier' },
    { id: 'star', name: 'Star breaker', goal: 'Smash a falling star' },
    { id: 'world', name: 'The whole world', goal: 'Reach orbit speed on the island' },
    { id: 'moon', name: 'Off the edge', goal: 'Leap to the Moon' },
    { id: 'mars', name: 'The red road', goal: 'Leap from the Moon to Mars' },
    { id: 'well', name: 'The dark ahead', goal: 'Leap from Mars to the Well' },
    { id: 'fallin', name: 'Nothing gets out', goal: 'Fall into the Well' },
    { id: 'light', name: 'Faster than light', goal: 'Break light: 99.99%, hold jump' },
    { id: 'end', name: 'The last star', goal: 'On Earth, run until the last star dies' },
    { id: 'dawn', name: 'Let there be light', goal: 'At the end of time, break light' },
    { id: 'home', name: 'Home', goal: 'Walk on Kinetic Island again' }
  ];
  OL.SAGA = CH;
  var OWN = { run: 1, world: 1, end: 1, home: 1 };     // the rest are already kept as feats and worlds seen

  OL.Saga = function (api) {
    var me = api.me, land = api.land, fx = api.fx, self = {}, wrap = land.wrap, U = { uA: { value: 0 }, uT: { value: 0 }, uK: { value: 0 } };
    var runner = api.runner, body = [], holder = new T.Group(), M = new T.Matrix4(), I = new T.Matrix4(), Q = new T.Quaternion(), EU = new T.Euler(0, 0, 0, 'YXZ'), V = new T.Vector3(), ONE = new T.Vector3(1, 1, 1);
    holder.visible = false; api.scene.add(holder);

    // The body is your own, joint for joint, drawn as light. That is the secret, and it is there to be seen from the first second.
    var mat = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: true,
      vertexShader: 'varying vec3 vN,vV; varying float vY; void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vec4 mv=viewMatrix*w; vY=w.y; vN=mat3(modelViewMatrix)*mat3(instanceMatrix)*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'precision highp float; varying vec3 vN,vV; varying float vY; uniform float uA,uT,uK; void main(){ float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.5); float s=.5+.5*sin(vY*9.-uT*7.); vec3 c=mix(vec3(1.,.62,.20),vec3(1.,.90,.68),f); gl_FragColor=vec4(c*(.95+1.5*f+.22*s+uK),uA*(.82+.18*f)); }' });
    runner.joints.forEach(function (j) { var m = new T.InstancedMesh(j.userData.geo, mat, 1); m.frustumCulled = false; m.renderOrder = 5; m.layers.enable(1); holder.add(m); body.push(m); });
    holder.matrixAutoUpdate = false;

    // a halo that always faces you, and a long scarf of light
    var gm = new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 q; void main(){ q=position.xy; vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.); mv.xy+=position.xy*3.2; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'precision highp float; varying vec2 q; uniform float uA,uT,uK; void main(){ float r=length(q); float g=exp(-r*5.5)-.0041; float ray=pow(max(0.,1.-abs(q.y)*14.),2.)*exp(-abs(q.x)*4.)*.25; float e=smoothstep(1.,.75,r); gl_FragColor=vec4(vec3(1.5,1.02,.46)*(1.+uK),uA*e*min(.9,max(0.,g*(.62+.08*sin(uT*3.)+uK*.5)+ray))); }' });
    var halo = new T.Mesh(new T.PlaneGeometry(2, 2), gm); halo.frustumCulled = false; halo.renderOrder = 4.8; halo.layers.enable(1); halo.visible = false; api.scene.add(halo);
    var N = 46, rp = new Float32Array(N * 6), ra = new Float32Array(N * 2), rg = new T.BufferGeometry(), idx = [], hx = new Float32Array(N), hy = new Float32Array(N), hz = new Float32Array(N), i;
    for (i = 0; i < N; i++) { ra[i * 2] = ra[i * 2 + 1] = 1 - i / (N - 1); if (i < N - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    rg.setAttribute('position', new T.BufferAttribute(rp, 3).setUsage(T.DynamicDrawUsage)); rg.setAttribute('aK', new T.BufferAttribute(ra, 1)); rg.setIndex(idx);
    var ribbon = new T.Mesh(rg, new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      vertexShader: 'attribute float aK; varying float k; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); k=aK*smoothstep(5.,14.,-mv.z); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'precision highp float; varying float k; uniform float uA,uT; void main(){ gl_FragColor=vec4(mix(vec3(1.,.36,.10),vec3(1.,.86,.50),k)*k*k*(.8+.2*sin(k*26.+uT*14.)),uA*.8); }' }));
    ribbon.frustumCulled = false; ribbon.renderOrder = 4.7; ribbon.layers.enable(1); ribbon.visible = false; api.scene.add(ribbon);
    self.cold = [body[0], halo, ribbon];

    // ------------------------------------------------------------------------------------------ the story
    var save, now = null, wasRun = false, bored = 0, called = 0, end = -1;
    self.glow = 0; self.shown = 0; self.x = 0; self.y = 0; self.z = -9;
    function bind() { save = api.play().save; if (!save.saga) save.saga = {}; self.sync(); }
    function done(c) {
      if (OWN[c.id]) return !!save.saga[c.id];
      if (c.id === 'sound') return !!save.feats.boom;
      if (c.id === 'moon' || c.id === 'mars' || c.id === 'well') return !!save.seen[c.id];
      return !!save.feats[c.id];
    }
    self.done = function (c) { return !!save && done(c); };
    self.count = function () { return CH.filter(done).length; };
    self.over = function () { return !!save && !!save.saga.home; };
    /** The next chapter: the first one still open after the furthest you have come, and only then the ones you ran past. */
    function next() { var far = -1; CH.forEach(function (c, i) { if (done(c)) far = i; }); for (var i = far + 1; i < CH.length - 1; i++) if (!done(CH[i])) return CH[i]; for (i = 0; i < CH.length; i++) if (!done(CH[i])) return CH[i]; return null; }
    self.sync = function () { self.had = {}; CH.forEach(function (c) { self.had[c.id] = done(c); }); now = next(); };
    self.now = function () { return now; };
    /** The line in the corner. Empty when the player has put the story away, or finished it. */
    self.line = function () { return save && now && save.opt.guide !== false && !self.over() ? now.goal : ''; };
    self.mark = function (id) { if (!save) bind(); if (save.saga[id]) return; save.saga[id] = 1; api.play().keep(); };
    function look() {
      if (me.v > 100 && !me.trip) self.mark('run'); if (api.epic.ages.ready() || save.feats.dawn) self.mark('end');
      if (done(CH[10]) && !save.saga.home && end < 0 && land.id === 'earth' && me.v < 60 && !me.air && !me.trip && me.t > 5) end = 0;
      CH.forEach(function (c) { if (self.had[c.id] || !done(c)) return; self.had[c.id] = true; now = next(); fx_(c); });
    }
    function fx_(c) {
      if (c.id === 'home' || save.opt.guide === false) return; self.pulse = 1; var E = api.epic, n = CH.indexOf(c) + 1; api.later(function () { api.say('saga', { kind: 'chapter', n: n }); }, E.busy > 0 || E.hush || me.lb || me.trip ? 5000 : 800);
      api.toast('The Long Run, ' + self.count() + ' of ' + CH.length, c.name, now ? 'Next: ' + now.goal.charAt(0).toLowerCase() + now.goal.slice(1) : '');
    }
    // It turns round, walks to you, and there is only one of you.
    function finale(rdt) {
      self.ending = end < 8.9;
      var was = end; end += rdt; if (was === 0) api.say('saga', { kind: 'home' });
      if (was < 2.6 && end >= 2.6) { self.mark('home'); self.had.home = true; now = next(); self.glow = 1; if (!api.reduced()) fx.flash = Math.max(fx.flash, 0.35); api.epic.boom(me.x, me.y + 1, me.z, 0.5, 60, 1.6, '#FFD27A'); fx.shake(0.3); fx.fovV += 90;
        for (var i = 0; i < 90 * fx.lite; i++) api.ride(rnd(-1, 1), rnd(0.2, 2.2), rnd(-1, 1), rnd(-12, 12), rnd(2, 18), rnd(-12, 12), rnd(0.8, 2.4), rnd(0.05, 0.16), [2.2, 1.5, 0.6], 0.9, 3, 1, 0.6); }
      if (was < 3.4 && end >= 3.4) api.title('Home', 1, 'The light you followed was yours');
      if (end > 9) end = -1;
    }

    // --------------------------------------------------------------------------------------------- moving
    var out = {}, px = 0, py = 0, pz = -9, yaw = 0, was = false;
    self.frame = function (dt, sdt, mx, mz, run) {
      if (!save) { if (!api.play()) return; bind(); }
      if (run) look(); if (end >= 0 && run) finale(dt); self.glow = Math.max(0, self.glow - dt * 0.05); U.uT.value = (U.uT.value + dt) % 1000; self.pulse = Math.max(0, (self.pulse || 0) - dt * 0.8); U.uK.value = self.pulse * 1.3;
      var trip = me.trip, space = trip && trip.space && !trip.there, on = run && save.opt.guide !== false && !save.saga.home && !me.lb && !me.star && !api.epic.well.fall && !(trip && !space) && !api.play().race() && (!space || trip.long) && !(land.id === 'globe' && land.globe.S > 1200) && end < 2.6;
      self.shown += ((on ? 1 : 0) - self.shown) * (1 - Math.exp(-dt * (on ? 2.4 : 7))); if (!on && self.shown < 0.01) self.shown = 0; U.uA.value = self.shown; holder.visible = halo.visible = ribbon.visible = self.shown > 0; if (!holder.visible) { was = false; return; }
      var fw = me.yaw, sx = -Math.sin(fw), sz = -Math.cos(fw), v = me.v, idle = v < 6, lead, side, tx, ty, tz, k;
      if (space) { api.trek.lead(30 + 5 * Math.sin(U.uT.value * 0.7), out); lead = 30 + 5 * Math.sin(U.uT.value * 0.7); side = out.x; tx = sx * lead - sz * side; tz = sz * lead + sx * side; ty = me.y - api.trek.h + out.y; k = 14; if (!was || !self.sp) { px = tx; pz = tz; py = ty; } }
      else {
        // it leads by less the slower you go, keeps to one side, weaves when you are quick, and beyond light runs level with you
        lead = end >= 0 ? lerp(7, 0.1, smooth(0.6, 2.5, end)) : me.beyond ? 1.2 : idle ? 7.5 : lerp(8, 17, smooth(10, 200, v)) + 9 * smooth(1e3, 1e5, v); side = end >= 0 ? 0 : me.beyond ? 2.6 : idle ? 2.4 : 2.2 + 1.7 * Math.sin(U.uT.value * 0.62); 
        tx = sx * lead - sz * side; tz = sz * lead + sx * side; k = idle && end < 0 ? 1.7 : 5.5;
        if (!was || self.sp) { px = tx * 2.2; pz = tz * 2.2; py = me.y; }
        if (idle) { px -= mx; pz -= mz; }                                                   // standing in the world, not on your screen
        var g = Math.max(land.ground(me.x + px, me.z + pz), land.id === 'moon' || land.id === 'mars' || land.id === 'well' ? -99 : 0); ty = me.climb ? me.y + 7 : me.air ? Math.max(g, me.y) : g; if (!me.air && !me.climb && ty > me.y + 9) ty = me.y + 9;
      }
      self.sp = space; var ox = px, oz = pz; px += (tx - px) * (1 - Math.exp(-dt * k)); pz += (tz - pz) * (1 - Math.exp(-dt * k)); py += (ty - py) * (1 - Math.exp(-dt * (me.air ? 7 : 16)));
      if (land.id === 'globe' && land.globe.turn) { var c = Math.cos(land.globe.turn), s = Math.sin(land.globe.turn), qx = px * c + pz * s; pz = pz * c - px * s; px = qx; }
      // facing: the way you both run, or back at you while it waits
      var toMe = Math.atan2(px, pz), face = end >= 0 || (idle && !space && Math.hypot(px - ox, pz - oz) < dt * 2.5) ? toMe : fw; yaw = was ? angle(yaw + angle(face - yaw) * (1 - Math.exp(-dt * 7))) : face; self.x = px; self.y = py; self.z = pz;
      // your pose, right now, moved over there
      I.copy(api.rig.matrixWorld).invert(); EU.set(me.climb ? PI / 2 : me.trip ? 0 : me.tilt || 0, yaw, me.lean * 0.6); Q.setFromEuler(EU); V.set(px, py, pz); M.compose(V, Q, ONE).multiply(I); holder.matrix.copy(M); holder.matrixWorldNeedsUpdate = true;
      for (i = 0; i < body.length; i++) { runner.joints[i].matrixWorld.toArray(body[i].instanceMatrix.array, 0); body[i].instanceMatrix.needsUpdate = true; }
      halo.position.set(px, py + 1.05, pz);
      // the scarf: where it has just been, streaming back past you
      var back = space ? 90 : Math.min(me.w, 240), sdx = sx * back * dt, sdz = sz * back * dt; if (!was) for (i = 0; i < N; i++) { hx[i] = px; hy[i] = py + 1.3; hz[i] = pz; }
      for (i = N - 1; i > 0; i--) { hx[i] = lerp(hx[i], hx[i - 1], 0.5) - sdx * 0.5; hy[i] = lerp(hy[i], hy[i - 1], 0.5); hz[i] = lerp(hz[i], hz[i - 1], 0.5) - sdz * 0.5; } hx[0] = px; hy[0] = py + 1.32; hz[0] = pz;
      for (i = 0; i < N; i++) { var w = 0.05 + 0.13 * Math.sin(Math.min(1, i / 8) * PI / 2) * (1 - i / N), f = Math.sin(U.uT.value * 9 - i * 0.45) * 0.10 * Math.min(1, i / 9) * (idle ? 0.4 : 1), j = i * 6; rp[j] = hx[i] - sz * f; rp[j + 1] = hy[i] + w + f; rp[j + 2] = hz[i] + sx * f; rp[j + 3] = hx[i] + sz * f; rp[j + 4] = hy[i] - w + f; rp[j + 5] = hz[i] - sx * f; } rg.attributes.position.needsUpdate = true;
      if (!space && Math.random() < dt * 26 * fx.lite) api.puff(me.x + px + rnd(-0.4, 0.4), py + rnd(0.2, 1.9), me.z + pz + rnd(-0.4, 0.4), rnd(-0.6, 0.6) + sx * me.w * 0.7, rnd(0.3, 1.6), rnd(-0.6, 0.6) + sz * me.w * 0.7, rnd(0.6, 1.5), rnd(0.03, 0.08), [2, 1.35, 0.5], 0.9, 0, 1, 0);
      // a soft call now and then while you stand about
      bored = idle && !me.air ? bored + dt : 0; if (bored > 5 && called <= 0) { called = 17; api.say('saga', { kind: 'call', x: clamp(-(px * sz - pz * sx) / 12, -1, 1) }); self.pulse = 0.5; } called -= dt; was = true;
    };
    self.restart = function () { if (!save) return; save.saga = {}; end = -1; self.glow = 0; self.sync(); };
    return self;
  };
})();
