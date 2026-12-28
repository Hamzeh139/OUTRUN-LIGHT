/* Outrun Light: time doors. Two ends of one tunnel, after Morris, Thorne and Yurtsever (1988). Theory.

   Both ends share one clock on the inside. Leave the first one standing and carry the second near light speed: the world ages, the
   carried door hardly does. gap is how far apart the two now are, in seconds of the world's clock.
     second door -> first door   the world's clock jumps back by the gap
     first door -> second door   it jumps forward by the gap
   It can never reach a time before the first door stood, and that needs no rule here: the second door was carried away from the first,
   so its own clock always started there. A door is only in the world, and at the dates, where you built it.
   It is a time machine only if the gap is longer than light needs to cross from one door to the other. Otherwise it is a shortcut. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var K = OL.kit, part = K.part, R = OL.time, clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, R0 = 6371000, LIGHT = 299792.458, COL = ['#8F6BFF', '#3BE0C8'], TALL = 3.7, WIDE = 3.25;
  function $(id) { return document.getElementById(id); }

  OL.Doors = function (api, epic) {
    var me = api.me, land = api.land, globe = land.globe, fx = api.fx, self = { list: [], gate: null, gap: 0, passed: 0 }, meshes = [], was = [], cool = 0;
    function world() { return epic.ages.world; }
    function now() { return me.own + me.ahead; }                        // the world's clock, in seconds since you started
    function build(i) {
      var P_ = [part(new T.TorusGeometry(WIDE + 0.32, 0.36, 8, 44), '#1B1830'), part(K.box(4.6, 0.55, 2.4), '#2A2540', [0, -TALL + 0.2, 0]), part(K.box(3.2, 0.4, 3.4), '#3A3458', [0, -TALL + 0.1, 0])], n, a; for (n = 0; n < 12; n++) { a = n / 12 * 2 * PI + 0.13; P_.push(part(K.box(0.5, 0.9, 1.0), '#3A3458', [Math.cos(a) * (WIDE + 0.42), Math.sin(a) * (WIDE + 0.42), 0], null, [0, 0, a - PI / 2])); }
      var g = new T.Group(), glow = new T.Mesh(K.merge([part(new T.TorusGeometry(WIDE + 0.02, 0.1, 6, 48), COL[i])]), K.mat({}, true)), U = { uT: fx.uT, uA: { value: new T.Color() }, uB: { value: new T.Color() }, uC: { value: new T.Color(COL[i]) }, uOn: { value: 0 }, uRel: K.rel };
      var disc = new T.Mesh(new T.CircleGeometry(WIDE, 48), new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, depthWrite: false, uniforms: U, vertexShader: K.REL + 'varying vec2 vQ; void main(){ vQ=position.xy/' + WIDE.toFixed(2) + '; vec4 w=modelMatrix*vec4(position,1.); gl_Position=projectionMatrix*viewMatrix*vec4(olSeen(w.xyz,cameraPosition),1.); }',
        fragmentShader: 'precision highp float; varying vec2 vQ; uniform float uT,uOn; uniform vec3 uA,uB,uC; void main(){ float r=length(vQ), a=atan(vQ.y,vQ.x); float s=sin(a*3.+uT*1.5-log(r+.05)*5.), s2=sin(a*5.-uT*2.3-log(r+.05)*9.); vec3 there=mix(uB,uA,smoothstep(-.35,.7,vQ.y+s*.07)); there=mix(there,uB*.42,smoothstep(-.12,-.2,vQ.y+s2*.03)); vec3 c=mix(uC*.35,there,uOn); float edge=smoothstep(.62,1.,r); c=mix(c,uC*1.25,edge*(.55+.25*s)); c+=uC*pow(max(0.,s2),6.)*.22*(1.-r); c+=vec3(1.)*exp(-r*r*30.)*.25*(1.-uOn); gl_FragColor=vec4(c,mix(.72,.97,uOn)); }' })); disc.renderOrder = 3;
      g.add(new T.Mesh(K.merge(P_), K.mat({ side: T.DoubleSide }, false, 0, true)), glow, disc); g.children.forEach(function (m) { m.frustumCulled = false; }); g.matrixAutoUpdate = false; g.visible = false; api.scene.add(g); return { g: g, U: U };
    }
    /** Is this door standing in the world you are in, at this date? */
    self.stands = function (i) { var d = self.list[i]; return !!d && d.world === world() && now() >= d.w - 1; };
    self.carrying = function () { return self.list.length === 1; };
    /** How far the clocks of the two doors have drifted, seconds. While you carry the second one it is still growing. */
    self.drift = function () { var a = self.list[0]; return !a ? 0 : self.list[1] ? self.gap : me.ahead - a.ahead; };
    self.km = function () { var a = self.list[0], b = self.list[1]; return !a ? 0 : (b ? globe.debug.angleTo(a.d, b.d) * R0 / 1000 : globe.wayTo(a).km); };
    self.need = function () { return self.km() / LIGHT; };              // seconds light takes from one to the other
    self.works = function () { return Math.abs(self.drift()) > self.need(); };
    self.why = function () { return land.id !== 'globe' ? 'Doors stand on the real Earth' : me.trip || me.lb || me.beyond ? 'Not now' : me.air || me.climb ? 'Stand on the ground first' : me.v > 500 || globe.S > 1.3 ? 'Slow down below 500 km/h' : globe.city && globe.city.of.home ? 'Not on Kinetic Island' : ''; };
    self.place = function () {
      if (self.list.length > 1) { api.toast('Time doors', 'Both are standing', 'Take them down in the menu, under Travel'); return false; } var no = self.why(); if (no) { api.toast('Time doors', no, ''); return false; }
      if (self.list.length && self.list[0].world !== world()) { api.toast('Time doors', 'The first door is in another world', 'You start again with a new one'); self.clear(); }
      if (epic.pits.some(function (p) { return p.on; })) { epic.clearPits(); api.settle(); }      // a door needs firm ground, not the crater you landed in
      var f = me.v < 60 ? 11 : 26, x = me.x - Math.sin(me.yaw) * f, z = me.z - Math.cos(me.yaw) * f, d = globe._at(x, z).slice(), la = globe.debug.latOf(d), lo = globe.debug.lonOf(d), i = self.list.length, a = la * PI / 180, b = lo * PI / 180;
      self.list.push({ name: i ? 'Second time door' : 'First time door', lat: la, lon: lo, d: d, e: [-Math.sin(b), 0, -Math.cos(b)], s: [Math.sin(a) * Math.cos(b), -Math.cos(a), -Math.sin(a) * Math.sin(b)], yaw: me.yaw, ahead: me.ahead, w: now(), world: world(), r: 40, pop: 0, t: 0 }); if (!meshes[i]) meshes[i] = build(i); was[i] = null; cool = 0.4;
      api.say('door', { phase: 'place', n: i }); fx.shake(0.4); epic.front({ v: 90, w: 10, amp: 0.5, push: 0.5, k: 0.5, life: 2.4, col: i ? [0.3, 1, 0.9] : [0.6, 0.45, 1] });
      if (i) { self.gap = me.ahead - self.list[0].ahead; var p = api.play(); if (p) p.note('doors'); api.toast('Second door', self.works() ? R.span(Math.abs(self.gap)) + ' apart' : 'Only a shortcut', self.works() ? 'A working time machine' : self.need() < 1e-9 ? 'Carry it near light speed first' : 'Its clock must fall behind by ' + R.span(self.need())); } else api.toast('First door', 'Now carry the second one', 'Run near light, then set it down');
      return true;
    };
    self.clear = function () { if (self.list.indexOf(globe.dest) >= 0) globe.dest = null; self.list.length = 0; self.gate = null; self.gap = 0; meshes.forEach(function (m) { m.g.visible = false; }); };
    /** What year is on the other side? Seconds the world would be ahead of you there. */
    self.beyond = function (i) { return me.ahead + (i ? -self.gap : self.gap); };

    var _x = new T.Vector3(), _y = new T.Vector3(), _z = new T.Vector3(), _r = new T.Matrix4(), _v = new T.Vector3(); function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function draw(i) { // life size close by, a landmark on the map when the world has shrunk
      var D = self.list[i], M = meshes[i], on = land.id === 'globe' && !me.trip && self.stands(i), S = globe.S, p = globe.p, e = globe.e, s = globe.s, lg = Math.log(S) / Math.LN10, m = M.g.matrix; if (on && S >= 3) on = dot(D.d, p) > Math.cos(Math.min(1.5, Math.acos(R0 / (R0 + 40 * S)) + 0.1)); M.g.visible = on; if (!on) return;
      D.t = Math.min(1, D.t + 0.03); var h = Math.max(0, globe.debug.height(D.lat, D.lon, S < 3 ? globe.localTops : null) - globe.age.sea), up = R0 + h * globe.E, k = 1 / S, blend = smooth(3, 12, S); k += (Math.max(k, lerp(20, 4, smooth(2, 4.9, lg)) / 8) - k) * blend; k *= 0.3 + 0.7 * (1 - Math.pow(1 - D.t, 3)); var x = 0, y = 0, z = 0; for (var n = 0; n < 3; n++) { var v = D.d[n] * up - p[n] * R0; x += v * e[n]; y += v * p[n]; z += v * s[n]; }
      _x.set(dot(D.e, e), dot(D.e, p), dot(D.e, s)); _y.set(dot(D.d, e), dot(D.d, p), dot(D.d, s)); _z.set(dot(D.s, e), dot(D.s, p), dot(D.s, s)); m.makeBasis(_x, _y, _z).multiply(_r.makeRotationY(D.yaw)); m.scale(_v.set(k, k, k)); m.elements[12] = x / S + _y.x * TALL * k; m.elements[13] = y / S + _y.y * TALL * k; m.elements[14] = z / S + _y.z * TALL * k; M.g.matrixWorldNeedsUpdate = true;
      var two = self.list.length > 1, c = epic.ages.sky(two ? self.beyond(i) / R.YEAR : 0); M.U.uA.value.copy(c[0]); M.U.uB.value.copy(c[1]); M.U.uOn.value += ((two ? 1 : 0) - M.U.uOn.value) * 0.08;
    }
    function cross(i, dt) { // did the runner go through the ring in this frame?
      var D = self.list[i]; if (land.id !== 'globe' || globe.S > 3 || !self.stands(i)) { was[i] = null; return false; } var q = globe._flat(D.d), rx = -q.x, rz = -q.z, fx_ = -Math.sin(D.yaw), fz = -Math.cos(D.yaw), a = rx * fx_ + rz * fz, b = rx * -fz + rz * fx_, old = was[i]; was[i] = { a: a, b: b }; if (!old || cool > 0) return false;
      if (Math.abs(a - old.a) > 90 || (a > 0) === (old.a > 0)) return false; var t = old.a / (old.a - a), at = old.b + (b - old.b) * t, high = me.y * globe.S - Math.max(0, (globe.here || 0) * globe.S); return Math.abs(at) < WIDE + 0.4 && high < 6.6;
    }
    function go(i) {
      if (self.list.length < 2) { api.toast('Time door', 'It leads nowhere yet', 'Set down the second one'); cool = 1.5; return; } self.gate = { t: 0, from: i, done: false }; cool = 9; api.say('door', { phase: 'pass', back: i === 1 && self.gap > 0 }); var g = $('gate'), c = epic.ages.sky(self.beyond(i) / R.YEAR); g.style.background = 'radial-gradient(circle at 50% 46%, #fff 0, #' + c[1].getHexString() + ' 18%, #' + c[0].getHexString() + ' 55%, ' + COL[1 - i] + ' 100%)'; g.classList.remove('through'); void g.offsetWidth; g.classList.add('through');
    }
    function arrive() { // the other side: another place, and another date
      var i = self.gate.from, A = self.list[i], B = self.list[1 - i], turn = me.yaw - A.yaw, step = 1; self.gate.done = true; var before = me.ahead, shift = i ? -self.gap : self.gap, works = self.works(); me.ahead += shift; epic.ages.jump(); globe.ax = me.x; globe.az = me.z; epic.clearPits(); epic.stopAll(); epic.beasts.clear();
      var ahead_ = Math.abs(Math.cos(turn)) > 0.1 && Math.cos(turn) < 0 ? -1 : 1, off = 3.2 * ahead_ * step, sun = globe.sunLon, d = [0, 0, 0], ox = -Math.sin(B.yaw) * off, oz = -Math.cos(B.yaw) * off, n; for (n = 0; n < 3; n++) d[n] = B.d[n] + (B.e[n] * ox + B.s[n] * oz) / R0; globe.setAt(globe.debug.latOf(d), globe.debug.lonOf(d)); globe.sunLon = sun; me.yaw = B.yaw + turn; me.yaw -= 2 * PI * Math.round(me.yaw / (2 * PI)); api.cam.yaw = me.yaw; api.settle(); was = []; cool = 1.2; self.passed++;
      var p = api.play(), big = R.date(Date.now(), me.ahead); api.title(works ? big : 'A shortcut', 1, works ? R.span(Math.abs(shift)) + (shift < 0 ? ' earlier than you walked in. Theory' : ' later. Theory') : L.formatDistance(self.km()) + ' in one step', true); if (p) { p.relocate(); if (shift < 0 && works) { p.earn('door'); p.note('never'); p.note('novikov'); } } return before;
    }
    globe.pins = function () { return self.list.map(function (d, i) { return { lat: d.lat, lon: d.lon, col: COL[i], on: self.stands(i) }; }).filter(function (o) { return o.on; }); };
    self.time = function () { return self.gate && self.gate.t < 0.8 ? 0.05 : 1; };
    self.frame = function (dt) {
      if (cool > 0) cool -= dt; if (self.gate && !self.gate.done && me.trip) { self.gate = null; cool = 1.2; } if (self.gate) { self.gate.t += dt; if (!self.gate.done && self.gate.t > 0.4) arrive(); if (self.gate.t > 1.4) self.gate = null; } if (!self.list.length) return;
      for (var i = 0; i < self.list.length; i++) { draw(i); if (!self.gate && api.running() && !me.trip && !me.lb && cross(i, dt)) go(i); }
      if (globe.age.back > 0 && self.list[0].world !== world() && !self.told) { self.told = true; if (api.play()) api.play().note('forbid'); }
    };
    return self;
  };
})();
