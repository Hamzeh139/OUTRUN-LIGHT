/* Outrun Light: the ages pass. On the real Earth the planet grows old with the world's clock, all the way to the last star.

   Everything here follows one number, the years the world is ahead of you, on a scale of powers of ten (log):
     2.3   200 years          towns climb, traffic in the sky                               a wild guess
     4     10,000 years       towns fall, forest covers them                                a wild guess
     9     1 billion years    the seas are gone, the real sea floor is dry land             real science, uncertain date
     9.7 to 9.9               the Sun swells until it fills the sky, then shrinks to a spark real science, uncertain date
     14    100 trillion years the last stars go out                                         theory
   Slow down and it all stays as it is. Kinetic Island, the Moon and Mars stay in the present.
   Breaking light at the very end begins the world again (wild). The Travel menu always has a way back to today.

   The other way, beyond light and with 10 shards found, holding jump runs the clock backwards (theory):
     2.2   150 years          no electric light, then no towers. Famous places vanish before the year they were built      real
     4.3   20,000 years       the ice age: ice sheets, and a sea 125 m lower                                              real, roughly drawn
     6.4   2.5 million years  the land itself begins to move, one map for every 5 million years                           real
     7.8   66 million years   the last dinosaurs, and a new light in the sky. As far back as you can go                    real
   Run forward again from there and you see how it ended. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var R = OL.time, clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, R0 = 6371000, END = 14;
  function rnd(a, b) { return a + Math.random() * (b - a); }

  // Sky overhead, horizon, sunlight and shade, by age. k: how much of it replaces the ordinary day.
  var LOOKF = [
    [4.0, '#2F86D6', '#CFEFEF', '#FFF3D6', '#8FB4CC', 0], [8.3, '#5E9CC8', '#EFE2BC', '#FFF0C8', '#A6AC98', 0.45], [8.8, '#A98A64', '#F0D29C', '#FFE8B8', '#B09878', 0.85], [9.15, '#A8703E', '#F2BE80', '#FFDFA6', '#AC8260', 0.94],
    [9.6, '#7A3418', '#E8843E', '#FFBC80', '#9A5636', 0.97], [9.8, '#5C1008', '#F2561E', '#FF7A3C', '#A23A20', 1], [9.885, '#4A0A06', '#E83E12', '#FF5A26', '#A8301A', 1], [9.93, '#05050C', '#141422', '#B8CCFF', '#262C48', 1],
    [10.6, '#020208', '#080812', '#7E92C8', '#1A2036', 1], [12.6, '#010104', '#04040A', '#48558A', '#0E1222', 1], [13.6, '#000001', '#010103', '#141A30', '#05070E', 1], [14.05, '#000000', '#000000', '#000000', '#000000', 1]
  ].map(function (r) { return { at: r[0], c: [1, 2, 3, 4].map(function (i) { return new T.Color(r[i]); }), k: r[5] }; });
  // Half the width of the Sun in the sky, in radians. It is drawn large today too, or it would be hard to find.
  var SUN = [[9.55, 0.054], [9.68, 0.085], [9.76, 0.22], [9.82, 0.55], [9.87, 1.08], [9.888, 1.18], [9.915, 0.012], [14, 0.006]];
  function table(t, l) { if (l <= t[0][0]) return t[0][1]; for (var i = 1; i < t.length; i++) if (l < t[i][0]) { var q = (l - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return lerp(t[i - 1][1], t[i][1], q * q * (3 - 2 * q)); } return t[t.length - 1][1]; }

  // The moments worth a name. n: for the sound and the notebook.
  var MARKS = [
    { at: 2.2, n: 1, name: 'The towns climb', tag: 'Wild guess', note: 'age200' }, { at: 3.95, n: 2, name: 'The forest returns', tag: 'Wild guess', note: 'age10k' },
    { at: 9, n: 3, name: 'The seas are gone', tag: 'Real science, uncertain date', note: 'age1b' }, { at: 9.74, n: 4, name: 'The Sun swells', tag: 'Real science, uncertain date', note: 'age5b' }, { at: END, n: 5, name: 'The last star', tag: 'Theory', note: 'age100t' }
  ];
  // Where time itself runs slower for you, so that an age can be seen. Both clocks slow together, so no date is ever wrong.
  var SLOW = [[1.72, 2.32, 0.55], [3.35, 4.1, 0.6], [8.76, 9.14, 0.45], [9.64, 9.9, 0.17], [9.9, 9.99, 0.5], [13.3, 14.1, 0.6]];

  // The past, going back. at: power of ten of years ago.
  var BACK = [
    { at: 2.17, n: 6, name: 'Before electric light', tag: 'Real', note: 'built' }, { at: 3.6614, n: 7, name: 'Before the pyramids', tag: 'Real', note: 'built' }, { at: 4.18, n: 8, name: 'The ice age', tag: 'Real, roughly drawn', note: 'iceage' },
    { at: 6.45, n: 9, name: 'The land moves', tag: 'Real', note: 'drift' }, { at: 7.8155, n: 10, name: 'The last dinosaurs', tag: 'Real', note: 'dinos' }
  ];
  var LOOKB = [
    [2.0, '#2F86D6', '#CFEFEF', '#FFF3D6', '#8FB4CC', 0], [3.9, '#3C82C8', '#D6E6EC', '#FFF0D8', '#93AEC8', 0], [4.22, '#5B8FC0', '#DCE6EA', '#FFE9C8', '#9DB2C8', 0.62], [4.45, '#5B8FC0', '#DCE6EA', '#FFE9C8', '#9DB2C8', 0.62], [5.4, '#3C88C4', '#D8E8E8', '#FFF0D8', '#96B4C4', 0.2],
    [6.9, '#3A97BE', '#DEEBD2', '#FFF1CC', '#9CBCA8', 0.35], [7.75, '#2C8DB4', '#F2E3B4', '#FFEDBC', '#A4BC96', 0.62], [8, '#2C8DB4', '#F2E3B4', '#FFEDBC', '#A4BC96', 0.62]
  ].map(function (r) { return { at: r[0], c: [1, 2, 3, 4].map(function (i) { return new T.Color(r[i]); }), k: r[5] }; });
  var P = OL.past, NEED = 10, DEX = Math.LN10, TOP = Math.log(P.LAST) / DEX, IMPACT = 66.0e6;

  OL.Ages = function (api, epic) {
    var me = api.me, land = api.land, fx = api.fx, globe = land.globe, A = globe.age, G = land.age, sky = land.skU, self = { log: 0, born: -1, dark: 0, rev: 0, need: NEED, hit: -1, world: 1 }, last = 0, cloud = 1, lastB = 0, push = 0, shown = -1, homing = false;
    function calm() { return api.reduced(); }
    self.years = function () { return me.ahead / R.YEAR; };
    function logOf() { var y = self.years(); return y > 1 ? Math.log(y) / Math.LN10 : 0; }

    function shape(l) { // what the planet is like at this age
      A.back = A.fewer = A.ice = 0; A.year = new Date().getFullYear() + self.years();
      A.log = l; A.tall = 1 + 1.15 * smooth(1.5, 2.3, l) * (1 - smooth(3, 3.8, l)); A.ruin = smooth(3.1, 4, l) + 1.3 * smooth(4.4, 5.4, l); A.green = smooth(3.2, 4, l) * (1 - smooth(8.2, 8.7, l)); A.gone = smooth(4.7, 6, l);
      A.lamp = 1 - smooth(2.9, 3.5, l); A.grow = smooth(1.5, 2.25, l) * (1 - smooth(2.9, 3.5, l)); A.bake = smooth(8.45, 9, l) * (1 - smooth(9.89, 9.95, l)); A.hot = smooth(9.62, 9.84, l) * (1 - smooth(9.89, 9.97, l)); A.cold = smooth(9.89, 9.95, l); A.end = smooth(13.4, 14.1, l);
      var q = smooth(8.74, 9.14, l); globe.seaTo = q <= 0 ? 0 : -11100 * Math.pow(q, 1.25);
    }
    /** The same for the past, y years ago. */
    function past(y, dt) {
      var b = Math.log(Math.max(y, 1)) / DEX, ice = P.iceAt(y); shape(0); A.back = y; A.fewer = smooth(2.0, 4.05, b); A.tall = lerp(1, 0.32, smooth(1.85, 2.4, b)); A.lamp = 1 - smooth(1.9, 2.18, b); A.green = 0.55 * smooth(2.4, 3.6, b) * (1 - ice) * (1 - smooth(6.2, 6.6, b));
      A.ice += 0; self.iceNow = self.iceNow === undefined || globe.S < 2e4 || !dt ? ice : lerp(self.iceNow, ice, 1 - Math.exp(-dt * 3.5)); A.ice = self.iceNow; globe.seaTo = -P.SEA * A.ice; return b;
    }
    function light(l, set) {
      var i = 0, a, b, q, C = globe.U && globe.U.uAirC.value, LOOK = set || LOOKF; while (i < LOOK.length - 2 && LOOK[i + 1].at <= l) i++; a = LOOK[i]; b = LOOK[i + 1]; q = clamp((l - a.at) / (b.at - a.at), 0, 1); G.top.copy(a.c[0]).lerp(b.c[0], q); G.hor.copy(a.c[1]).lerp(b.c[1], q); G.sun.copy(a.c[2]).lerp(b.c[2], q); G.amb.copy(a.c[3]).lerp(b.c[3], q);
      G.k = lerp(a.k, b.k, q); if (set) { G.stars = G.dead = G.size = G.giant = G.gone = 0; cloud = 1; if (C) C.setRGB(0.34, 0.60, 1); return; } G.stars = smooth(9.88, 9.94, l); G.dead = smooth(12.1, 13.98, l) * 1.02; G.size = l < 9.5 ? 0 : table(SUN, l); G.giant = smooth(9.62, 9.78, l) * (1 - smooth(9.888, 9.908, l)); cloud = 1 - smooth(8.6, 9.1, l); G.gone = smooth(9.8, 9.88, l);
      if (C) C.setRGB(lerp(lerp(0.34, 0.95, A.bake), 1, A.hot), lerp(lerp(0.60, 0.62, A.bake), 0.25, A.hot), lerp(lerp(1, 0.34, A.bake), 0.08, A.hot));
    }

    // -------------------------------------------------------------------------------------- traffic in the sky
    // From far away: threads of light round the whole planet. In a town: lanes of lights between the towers.
    var lanes = null, streets = null;
    function make() {
      var n = 1500, k = 26, P = new Float32Array(n * 3), D = new Float32Array(n * 3), Z = new Float32Array(n * 3), i, r = L.rng(2226), U = [], j; for (j = 0; j < k; j++) { var a = r() * 2 * PI, z = r() * 1.7 - 0.85, s = Math.sqrt(1 - z * z), w = [s * Math.cos(a), z, s * Math.sin(a)], u = Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], v = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(v[0], v[1], v[2]); v = [v[0] / l, v[1] / l, v[2] / l]; U.push([v, [w[1] * v[2] - w[2] * v[1], w[2] * v[0] - w[0] * v[2], w[0] * v[1] - w[1] * v[0]], 1.012 + 0.05 * r(), (r() < 0.5 ? -1 : 1) * (0.03 + 0.05 * r())]); }
      for (i = 0; i < n; i++) { var q = U[i % k]; for (j = 0; j < 3; j++) { P[i * 3 + j] = q[0][j]; D[i * 3 + j] = q[1][j]; } Z[i * 3] = q[2]; Z[i * 3 + 1] = q[3]; Z[i * 3 + 2] = r() * 2 * PI; }
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('aD', new T.BufferAttribute(D, 3)); g.setAttribute('aZ', new T.BufferAttribute(Z, 3)); var blend = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
      lanes = new T.Points(g, new T.ShaderMaterial(Object.assign({ uniforms: { uT: fx.uT, uA: { value: 0 }, uRel: OL.kit.rel }, vertexShader: OL.kit.REL + 'attribute vec3 aD,aZ; uniform float uT,uA; varying float vA; void main(){ float t=aZ.z+uT*aZ.y; vec3 d=position*cos(t)+aD*sin(t); vec4 w=modelMatrix*vec4(d*' + R0.toFixed(1) + '*aZ.x,1.); vec3 up=normalize(mat3(modelMatrix)*d); vA=uA*smoothstep(-.35,.1,dot(up,normalize(cameraPosition-w.xyz))+.3); gl_PointSize=2.6; gl_Position=projectionMatrix*viewMatrix*vec4(olSeen(w.xyz,cameraPosition),1.); }', fragmentShader: 'precision highp float; varying float vA; void main(){ float r=length(gl_PointCoord-.5)*2.; if(r>1.) discard; gl_FragColor=vec4(vec3(.62,.94,1.)*vA*(1.-r*.6),1.); }' }, blend))); lanes.frustumCulled = false; lanes.matrixAutoUpdate = false; lanes.visible = false; lanes.renderOrder = 3; globe.group.add(lanes);
      var m = 420, q2 = new T.InstancedBufferGeometry(), c = new Float32Array(m * 4); for (i = 0; i < m * 4; i++) c[i] = r(); q2.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); q2.setIndex([0, 1, 2, 0, 2, 3]); q2.setAttribute('aI', new T.InstancedBufferAttribute(c, 4)); q2.instanceCount = m;
      streets = new T.Mesh(q2, new T.ShaderMaterial(Object.assign({ side: T.DoubleSide, uniforms: { uT: fx.uT, uA: { value: 0 }, uO: { value: new T.Vector4() }, uY: { value: 0 }, uRel: OL.kit.rel }, vertexShader: OL.kit.REL + 'attribute vec4 aI; uniform float uT,uA,uY; uniform vec4 uO; varying vec2 vQ; varying float vA,vK; void main(){ float ew=step(.5,aI.w), dir=aI.z>.5?1.:-1.; float lane=(floor(aI.x*24.)-12.)*64.+32.+(dir>0.?9.:-9.), run=mod(aI.y*1536.+dir*uT*(38.+50.*fract(aI.z*7.)),1536.)-768.; vec2 o=uO.xy; vec2 p=ew>.5?vec2(run,lane):vec2(lane,run); vec2 s=mod(p+o+768.,1536.)-768.; float y=uY+70.+floor(fract(aI.x*37.)*5.)*46.+sin(uT*.6+aI.y*30.)*3.; float r=length(s-o); vA=uA*(1.-smoothstep(uO.z*.8,uO.z*1.15,r))*(1.-smoothstep(500.,760.,length(s))); vK=dir; vec3 ax=ew>.5?vec3(1.,0.,0.):vec3(0.,0.,1.); vec3 w=vec3(s.x,y,s.y)+ax*position.x*7.; vec4 a=viewMatrix*vec4(olSeen(w,cameraPosition),1.); a.y+=position.y*(1.1+.0016*-a.z); vQ=position.xy; gl_Position=projectionMatrix*a; }', fragmentShader: 'precision highp float; varying vec2 vQ; varying float vA,vK; void main(){ float a=smoothstep(1.,.1,abs(vQ.y))*smoothstep(1.,.5,abs(vQ.x))*vA; vec3 c=vK>0.?vec3(.55,.92,1.):vec3(1.,.62,.36); gl_FragColor=vec4(c*a*1.5,1.); }' }, blend))); streets.frustumCulled = false; streets.visible = false; streets.renderOrder = 4; api.scene.add(streets);
    }
    function traffic(on) {
      if (!lanes) { if (globe.group) make(); else return; }
      var S = globe.S, a = on ? A.grow : 0; lanes.visible = a > 0.01 && S > 30; if (lanes.visible) { globe._place(lanes, [0, 0, 0]); lanes.material.uniforms.uA.value = a * smooth(30, 200, S); }
      var c = globe.city; streets.visible = !!(a > 0.01 && c && !c.of.home && S < 4); if (streets.visible) { var o = globe._fromCity(globe.p), u = streets.material.uniforms; u.uA.value = a * (1 - smooth(1.5, 4, S)); u.uO.value.set(-o.x, -o.z, c.r, 0); u.uY.value = Math.max(0, base(c)); }
    }
    var stood = {}; function base(c) { var k = c.of.name + c.of.lat; if (stood.k !== k) { stood.k = k; stood.h = globe.debug.height(c.of.lat, c.of.lon, null); } return stood.h - A.sea; }

    // -------------------------------------------------------------------------------------------- the beginning
    /** Is this the end of everything? Then breaking light does not go beyond light. It starts again. */
    self.ready = function () { return land.id === 'globe' && self.born < 0 && logOf() >= END; };
    self.begin = function () {
      self.born = 0; self.bang = self.said = false; me.beyond = false; me.v = 1.7e7; me.air = false; me.vy = 0; epic.stopAll(); epic.sync(); epic.busy = 7; epic.shot({ dist: 8, pitch: 0.05, yaw: 0.5, fov: 60, in: 0.05, hold: 9, out: 0.4 }); api.say('genesis', { phase: 'void' });
    };
    /** The first moments of a new world are not for racing off. Steering and braking work as always. */
    self.hold = function () { if (self.born >= 0 && self.born < 6 && me.v > 1.7e7) me.v = 1.7e7; };
    function genesis(dt) {
      var t = self.born += dt, U = globe.U, q = Math.max(0, t - 1.1);
      if (!self.bang) { shape(20); light(20); if (t < 1.1) return; self.bang = true; me.ahead = 0; last = 0; globe.seaTo = 0; api.say('genesis', { phase: 'bang' }); fx.doFlash(1); fx.shake(1); fx.fovV += 240; fx.shock(1.6, 0.5, 0.5); epic.burst(); epic.shot({ dist: 74, pitch: 0.4, yaw: 0.3, fov: 96, in: 0.2, hold: 3.4, out: 3 }); var p = api.play(); if (p) { p.earn('dawn'); p.note('dawn'); } }
      shape(0); light(0); G.k = 1 - smooth(1.6, 5.5, q); var w = smooth(0, 2.6, q); G.top.setRGB(lerp(0.30, 0.03, w), lerp(0.20, 0.05, w), lerp(0.24, 0.20, w)); G.hor.setRGB(1, lerp(0.86, 0.50, w), lerp(0.62, 0.30, w)); G.sun.setRGB(1, 0.93, 0.80); G.amb.setRGB(lerp(0.9, 0.45, w), lerp(0.78, 0.42, w), lerp(0.60, 0.52, w));
      G.stars = 1; G.dead = 1 - smooth(0, 2.4, q); G.size = 0; G.giant = 0; cloud = smooth(2, 6, q); G.gone = 1 - smooth(1, 4, q); A.end = 1 - smooth(0, 0.8, q);
      if (U) U.uBorn.value.set(2.5 * Math.pow(clamp(q / 3.9, 0, 1), 1.35), 1 - smooth(4, 5.2, q), 0, 0);
      if (!self.said && q > 1.5) { self.said = true; api.title('Let there be light', 1, 'The world begins again'); } if (q > 6.5) { self.born = -1; self.said = false; if (U) U.uBorn.value.set(0, 0, 0, 0); }
    }
    /** The plain way home: the world's clock agrees with yours again. */
    self.today = function () { epic.clearPits(); epic.beasts.clear(); me.ahead = 0; last = lastB = 0; self.born = self.hit = -1; self.rev = push = 0; self.world = 1; self.iceNow = 0; if (globe.U) globe.U.uHit.value.w = -1; shape(0); light(0); globe.seaTo = 0; if (land.id === 'globe' && globe._stale()) { globe.age.sea = 0; globe.remake(globe._epoch()); } globe.treeDirty = true; fx.doFlash(0.6); api.say('arrive', {}); api.big('Today'); };

    /** The empty moment before it: no flames, no speed lines. */
    self.still = function () { return self.born >= 0 && !self.bang; };
    // ------------------------------------------------------------------------------------------------ backwards
    /** Can the clock be turned back right now? Beyond light, on the real Earth, with enough shards for the energy. */
    self.power = function () { var p = api.play(); return p ? p.save.shards.length : 0; };
    self.able = function () { return land.id === 'globe' && me.beyond && !me.trip && !me.lb && self.born < 0 && self.power() >= NEED; };
    /** Seconds to take off the world's clock. The longer you hold, the faster the years go, and slower where there is most to see. */
    self.back = function (dt) {
      var on = self.able() && api.inp.jumpHeld && !me.spent; push = clamp(push + (on ? dt / 1.1 : -dt / 0.35), 0, 1); self.rev += ((on ? 1 : 0) - self.rev) * (1 - Math.exp(-dt * 5)); if (!on) { homing = false; return 0; } if (me.ahead > R.YEAR) homing = true;
      var y = self.years(), a = Math.abs(y), most = P.ready ? P.LAST : P.DRIFT, l = Math.log(Math.max(a, 1)) / DEX, k = 1, d;
      if (y < 0) { k = lerp(1, 0.4, smooth(4.12, 4.2, l) * (1 - smooth(4.4, 4.5, l))) * clamp((Math.log(most) / DEX - l) / 0.06, 0.04, 1); } else k = 2.1;
      d = (a * DEX * 0.43 * k + 1.6) * push * dt; if (homing && d >= y) { homing = false; me.spent = true; push = 0; api.big('Today'); return me.ahead; }     // today is a stop on the way: let go, and hold again to go on
      if (y - d < -most) { d = Math.max(0, y + most); } if (d > 0 || y > -most) self.rate = d / dt; else self.rate = 0; if (d > 0) self.went = true; return d * R.YEAR;
    };
    /** A new light in the sky of the last dinosaurs. It grows while you watch. */
    self.omen = 0; var omen = null, watched = 0;
    function comet() {
      omen = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uA: { value: 0 }, uT: fx.uT }, vertexShader: 'varying vec2 vQ; void main(){ vQ=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 vQ; uniform float uA,uT; void main(){ float r=length(vQ), a=atan(vQ.y,vQ.x); float core=smoothstep(.13,.07,r), halo=pow(max(0.,1.-r),3.)*.55, ray=pow(max(0.,1.-r),2.)*pow(abs(cos(a*2.+.6)),40.)*(.7+.12*sin(uT*3.)); vec3 c=vec3(1.,.97,.86)*core*1.6+vec3(1.,.74,.42)*halo+vec3(1.,.86,.6)*ray; gl_FragColor=vec4(c*uA,1.); }' })); omen.frustumCulled = false; omen.renderOrder = -1; api.scene.add(omen);
    }
    // How it ended. Only for someone who runs forward again: a ring of fire from what is now Mexico, a sky gone dark, and then life goes on.
    var SITE = null;
    function doom(dt) {
      var t = self.hit += dt, U = globe.U, H = U.uHit.value; if (!SITE) SITE = globe.debug.toDir(21, -74, []); H.set(SITE[0], SITE[1], SITE[2], Math.max(0.001, 3.6 * Math.pow(clamp(t / 6.5, 0, 1), 0.8)));
      var k = smooth(0.1, 1.4, t) * (1 - smooth(6.4, 9, t)); G.k = Math.max(G.k, k); if (k > 0) { G.top.lerp(ash[0], k); G.hor.lerp(ash[1], k); G.sun.lerp(ash[2], k); G.amb.lerp(ash[3], k); }
      if (t > 9) { self.hit = -1; H.w = -1; }
    }
    var ash = ['#1A0906', '#7A2A10', '#FF9A5A', '#5A3426'].map(function (h) { return new T.Color(h); });
    /** From the years of going back: what to call them, and what they mean. */
    self.ashore = 0; // seconds until we look where you ended up
    var branches = 1; self.branch = function () { self.world = ++branches; };
    self.landed = function () { // below light again, in the past
      if (!self.went) return; self.went = false; if (land.id !== 'globe' || self.years() > -1) return; self.branch(); api.toast('Back in time', R.span(-me.ahead), 'World ' + self.world + ': a new branch'); var p = api.play(); if (p) { p.earn('past'); p.note('ftl'); p.note('branch'); if (self.years() < -6e7) p.earn('dino'); } self.ashore = 1.5;
    };
    /** The clock has jumped, by a door: no names for the ages in between. */
    self.jump = function () { var y = self.years(); self.iceNow = undefined; last = logOf(); lastB = Math.max(0, -y); if (y < -1) past(-y, 0); else shape(last); globe.age.sea = globe.seaTo; self.rev = push = 0; };
    /** The colours of the sky, y years from now: overhead and at the horizon. For looking through a door. */
    var S1 = new T.Color(), S2 = new T.Color(), TODAY = [new T.Color('#2F86D6'), new T.Color('#CFEFEF')];
    self.sky = function (y) { var l = Math.log(Math.max(1, Math.abs(y))) / DEX, t = y < 0 ? LOOKB : LOOKF, i = 0; while (i < t.length - 2 && t[i + 1].at <= l) i++; var a = t[i], b = t[i + 1], q = clamp((l - a.at) / (b.at - a.at), 0, 1), k = lerp(a.k, b.k, q); S1.copy(a.c[0]).lerp(b.c[0], q); S2.copy(a.c[1]).lerp(b.c[1], q); return [TODAY[0].clone().lerp(S1, k), TODAY[1].clone().lerp(S2, k)]; };
    self.time = function () { // slower where there is most to see, and only while the ages are really racing by
      if (self.hit >= 0) return me.trip ? 1 : 0.3;
      if (land.id !== 'globe' || self.born >= 0 || me.beyond || me.lb || me.factor < 1e4) return 1; var l = logOf(), k = 1; for (var i = 0; i < SLOW.length; i++) { var s = SLOW[i], e = (s[1] - s[0]) * 0.12; k = Math.min(k, lerp(1, s[2], smooth(s[0] - e, s[0] + e, l) * (1 - smooth(s[1] - e, s[1] + e, l)))); } return k;
    };
    var nextOut = 0, beat = 0, tick = 0; function date(y) { return R.date(Date.now(), y * R.YEAR).replace(/^Year/, 'Year'); }
    self.frame = function (dt, sdt) {
      var on = land.id === 'globe'; if (!on && self.hit >= 0) { self.hit = -1; if (globe.U) globe.U.uHit.value.w = -1; } var l = on ? logOf() : 0, i, y0 = self.years(), b = 0; if (on && y0 < -1 && self.born < 0) { b = past(-y0, dt); light(b, LOOKB); if (globe.U) G.k *= lerp(globe.U.uDayP.value, 1, globe.space || 0); } else if (self.born >= 0) { if (!on) { self.born = -1; if (globe.U) globe.U.uBorn.value.set(0, 0, 0, 0); } else { genesis(dt); l = self.bang ? 0 : 20; } } else { shape(l); light(l); }
      self.log = l; G.k *= on ? 1 : 0; sky.uDead.value = on ? G.dead : 0; sky.uSunS.value.set(on ? G.size : 0, on ? G.giant : 0, 0, 0); sky.uCloud.value = land.def.cloud * (on ? cloud : 1); traffic(on); self.dark = on && self.born < 0 && !me.beyond ? smooth(12.4, 14.02, l) : 0;
      if (on && self.born < 0 && !me.trip) for (i = 0; i < MARKS.length; i++) { var m = MARKS[i]; if (l < m.at) break; if (last < m.at && last > 0 && l - last < 1.2) { api.title(m.name, 1, R.date(Date.now(), me.ahead) + '. ' + m.tag, true); api.say('age', { n: m.n }); if (m.n === 4) fx.shake(0.3); } if (api.play()) api.play().note(m.note); }
      last = l; if (on) { if (self.hit < 0 && lastB > 0 && !me.beyond && me.factor > 1e3 && lastB > IMPACT && -y0 < IMPACT && P.ready) { self.hit = 0; me.ahead = -(IMPACT - 40) * R.YEAR; api.say('impact65'); fx.doFlash(1); fx.shake(1); epic.busy = 7.5; epic.shot({ dist: 17, pitch: 0.62, yaw: 0.2, fov: 84, in: 0.6, hold: 6, out: 2 }); api.title('The day it ended', 1, '66 million years ago. Real'); if (api.play()) api.play().note('impact'); } if (self.hit >= 0) doom(dt); }
      if (b && self.born < 0 && !me.trip) for (i = 0; i < BACK.length; i++) { var w = BACK[i], wl = Math.log(Math.max(lastB, 1)) / DEX; if (b < w.at) break; if (me.beyond && self.rev > 0.1 && wl < w.at && shown !== i) { shown = i; api.title(w.name, 1, date(y0) + '. ' + w.tag, true); api.say('age', { n: w.n }); if (api.play()) api.play().note(w.note); } } if (b < 2) shown = -1; lastB = on ? Math.max(0, -y0) : 0;
      if (self.rev > 0.3 && (tick -= dt * lerp(1, 3, self.rev)) < 0) { tick = 0.42; api.say('rewind', { k: self.rev, l: b }); }
      if (self.ashore > 0 && on && b && me.v < 300 && (self.ashore -= dt) <= 0 && me.water && P.stops(-y0).length) api.toast('Open sea', 'Land is not far at your speed', 'Or pick a place in the menu, under Travel');
      if (self.omen > 0.9 && !self.spotted && me.v < 200 && !me.water && !me.trip) { self.spotted = true; api.toast('In the south-west', 'A new light in the sky', 'It was not there last year'); }
      self.omen = b > 7.8 && self.hit < 0 ? smooth(65.9e6, 66.0e6, -y0) : 0; if (self.omen > 0 && !omen) comet(); if (omen) { omen.visible = self.omen > 0.01 && globe.S < 400 && !me.beyond; if (omen.visible) { watched = Math.min(1, watched + dt / 150); omen.position.set(-2350, 1900, 1500).add(new T.Vector3(0, me.y, 0)); omen.quaternion.copy(api.camera.quaternion); omen.scale.setScalar(150 + 260 * watched); omen.material.uniforms.uA.value = self.omen * (0.55 + 0.45 * watched); } else if (!on) watched = 0; }
      if (self.dark > 0.02 && self.dark < 0.995 && (nextOut -= dt) < 0) { nextOut = rnd(0.12, 0.6); api.say('starOut', { k: self.dark }); }
      if (A.end > 0.9 && self.born < 0 && (beat -= dt) < 0) { beat = 2.6; api.say('pulse'); }
    };
    self.marks = MARKS; return self;
  };
})();
