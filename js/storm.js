/* Outrun Light: thunderstorms.

   A storm builds, rages and blows over. Rain in towns and fields, snow in the mountains, dust on Mars and in the desert.
   - The drops are real things in the world. Slow time and they hang in the air; run and they come at you sideways.
   - Lightning is seen at once. Its thunder travels at the speed of sound, as a ring that grows from the place it struck. It is heard when the ring
     reaches you, so anyone faster than sound can keep ahead of it for good.
   - Break the sound barrier under a storm and it is blown open.
   Everything others need to know is in land.storm: how strong it is, how wet the ground, and the light of the last bolt. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, K = OL.kit;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  // how each kind falls: metres a second down, how far the wind carries it, drop width, shortest streak, how solid, how round
  var KIND = { rain: { fall: 21, wind: 5, wide: 0.0065, min: 0.045, a: 0.5, c: '#D4E2F0' }, snow: { fall: 2.1, wind: 4, wide: 0.024, min: 0.024, a: 0.85, c: '#FFFFFF' }, dust: { fall: 0.6, wind: 27, wide: 0.012, min: 0.10, a: 0.36, c: '#F0B878' } };

  /** api: the same object the other modules get. */
  OL.Storm = function (api) {
    var me = api.me, land = api.land, scene = api.scene, fx = api.fx, say = api.say, S = land.storm, globe = land.globe, self = { phase: '', t: 0, next: rnd(130, 190), bolts: 0, outrun: 0 }, i;

    // -------------------------------------------------------------------------------------------- what falls
    var N = 8000, g = new T.InstancedBufferGeometry(), A = new Float32Array(N * 4); for (i = 0; i < N * 4; i++) A[i] = Math.random();
    g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aR', new T.InstancedBufferAttribute(A, 4)); g.instanceCount = N;
    // uOff: how far everything has moved past you. uVel: how it moves now, seen from you. uLook: width, shortest streak, solidity, share of drops shown. uGap: a hole blown in the rain
    var U = { uOff: { value: new T.Vector3() }, uVel: { value: new T.Vector3(0, -20, 0) }, uLook: { value: new T.Vector4(0.0065, 0.045, 0.42, 0) }, uC: { value: new T.Color('#C9D8E8') }, uGap: { value: new T.Vector3(0, 0, 0) }, uFogC: land.U.uFogC, uFl: { value: 0 } };
    var rain = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide,
      vertexShader: 'attribute vec4 aR; uniform vec3 uOff,uVel,uGap; uniform vec4 uLook; varying vec2 v; varying float vA; const vec3 B=vec3(46.,28.,46.);\n' +
        'void main(){ vec3 p=mod(aR.xyz*B+uOff-cameraPosition,B)-B*.5+cameraPosition; float d=distance(p,cameraPosition), sp=length(uVel); vec3 ax=uVel/max(sp,1e-3); float len=clamp(sp*.021,uLook.y,3.2)*(.7+.6*aR.w);\n' +
        ' vec4 a=viewMatrix*vec4(p-ax*len*.5,1.), b=viewMatrix*vec4(p+ax*len*.5,1.); vec2 s=b.xy/min(b.z,-.05)-a.xy/min(a.z,-.05); s=length(s)>1e-5?normalize(s):vec2(0.,1.); vec4 q=mix(a,b,position.y); float w=uLook.x*(.8+.6*aR.w)+max(0.,-q.z)*.00062; q.xy+=vec2(-s.y,s.x)*position.x*w;\n' +
        ' v=vec2(position.x,position.y); float in_=step(aR.w,uLook.w)*step(uGap.z,length(p.xz-uGap.xy)); vA=in_*smoothstep(.5,1.7,-q.z)*(1.-smoothstep(16.,22.5,d)); gl_Position=in_>.5?projectionMatrix*q:vec4(2.,2.,2.,1.); }',
      fragmentShader: 'precision highp float; varying vec2 v; varying float vA; uniform vec3 uC,uFogC; uniform vec4 uLook; uniform float uFl; void main(){ float e=(1.-v.x*v.x)*smoothstep(0.,.22,v.y)*smoothstep(1.,.78,v.y); gl_FragColor=vec4(mix(uFogC,uC,.45)*(1.05+uFl*2.2),e*vA*uLook.z*(1.+uFl)); }'
    })); rain.frustumCulled = false; rain.visible = false; rain.renderOrder = 6.5; scene.add(rain);

    // ---------------------------------------------------------------------------------------------- lightning
    var SEG = 34, BR = 7, BS = 9, QN = SEG + BR * BS;
    function boltMesh() {
      var bg = new T.InstancedBufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); bg.setIndex([0, 1, 2, 0, 2, 3]);
      var a = new T.InstancedBufferAttribute(new Float32Array(QN * 4), 4), b = new T.InstancedBufferAttribute(new Float32Array(QN * 4), 4); bg.setAttribute('aA', a); bg.setAttribute('aB', b); bg.instanceCount = QN;
      var u = { uO: { value: new T.Vector3() }, uA: { value: 0 }, uGrow: { value: 0 } };
      var m = new T.Mesh(bg, new T.ShaderMaterial({
        uniforms: u, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
        // aA: start and width there. aB: end and how far along the bolt it is, 0 at the cloud and 1 at the ground
        vertexShader: 'attribute vec4 aA,aB; uniform vec3 uO; uniform float uGrow; varying float v,vK; void main(){ vec4 a=viewMatrix*vec4(aA.xyz+uO,1.), b=viewMatrix*vec4(aB.xyz+uO,1.); vec2 s=b.xy/min(b.z,-.1)-a.xy/min(a.z,-.1); s=length(s)>1e-6?normalize(s):vec2(0.,1.); vec4 q=mix(a,b,position.y); float w=(aA.w*1.5+max(0.,-q.z)*.0034*(.25+aA.w)); q.xy+=vec2(-s.y,s.x)*position.x*w; v=position.x; vK=(.35+aA.w)*step(aB.w,uGrow); gl_Position=vK>.001?projectionMatrix*q:vec4(2.,2.,2.,1.); }',
        fragmentShader: 'precision highp float; varying float v,vK; uniform float uA; void main(){ float d=abs(v); float core=smoothstep(.17,.06,d), halo=pow(max(0.,1.-d),4.); gl_FragColor=vec4((vec3(.95,.97,1.)*core*2.6+vec3(.34,.48,1.)*halo*.42)*uA*min(1.,vK),1.); }'
      })); m.frustumCulled = false; m.visible = false; m.renderOrder = 7; scene.add(m); return { m: m, u: u, a: a, b: b, t: 9, x: 0, z: 0 };
    }
    var bolts = [boltMesh(), boltMesh()], turnB = 0, rings = [], _v = new T.Vector3();
    /** A crooked path from the cloud at (cx, cy, cz) down to (tx, ty, tz), with side arms that give up half way. */
    function draw(b, cx, cy, cz, tx, ty, tz) {
      var P = [], j, k, n = 0, A_ = b.a.array, B_ = b.b.array, wx = 0, wz = 0;
      for (j = 0; j <= SEG; j++) { var f = j / SEG, loose = (0.35 + 0.65 * Math.sin(PI * f)) * (cy - ty) * 0.060; wx = wx * 0.72 + rnd(-1, 1) * loose; wz = wz * 0.72 + rnd(-1, 1) * loose; P.push([lerp(cx, tx, f) + wx * (1 - Math.pow(f, 6)), lerp(cy, ty, f) + rnd(-1, 1) * loose * 0.2, lerp(cz, tz, f) + wz * (1 - Math.pow(f, 6))]); }
      function put(p, q, w, f) { var o = n++ * 4; A_[o] = p[0]; A_[o + 1] = p[1]; A_[o + 2] = p[2]; A_[o + 3] = w; B_[o] = q[0]; B_[o + 1] = q[1]; B_[o + 2] = q[2]; B_[o + 3] = f; }
      for (j = 0; j < SEG; j++) put(P[j], P[j + 1], 0.55 + 0.45 * j / SEG, j / SEG);
      for (k = 0; k < BR; k++) { var s = 3 + Math.floor(Math.random() * (SEG - 10)), at = P[s], a = Math.random() * 2 * PI, step = (cy - ty) / SEG * rnd(0.55, 1); for (j = 0; j < BS; j++) { a += rnd(-0.7, 0.7); var to = [at[0] + Math.cos(a) * step * rnd(0.4, 1), at[1] - step * rnd(0.25, 0.8), at[2] + Math.sin(a) * step * rnd(0.4, 1)]; put(at, to, 0.42 * (1 - j / BS), (s + j) / SEG); at = to; } }
      b.a.needsUpdate = b.b.needsUpdate = true;
    }
    var hit = {};
    /** Lightning. x, z: metres from the runner. home: it strikes the runner. */
    self.strike = function (x, z, home) {
      var b = bolts[turnB = 1 - turnB], p = home ? null : land.probe(me.x + x, me.z + z, hit, false), y = home ? me.y + 1.9 : Math.max(0, p.g), far = Math.hypot(x, z), top = Math.max(y + 260, 430), red = api.reduced();
      draw(b, x + rnd(-90, 90), top, z + rnd(-90, 90), x, y, z); b.t = 0; b.x = b.z = 0; b.home = !!home; b.dim = red ? 0.35 : 1; b.m.visible = true; self.bolts++;
      S.dir.set(x + 1e-3, Math.max(60, far * 0.55), z).normalize(); self.flash = { t: 0, k: (home ? 1 : lerp(1, 0.45, smooth(80, 1100, far))) * (red ? 0.22 : 1) };
      rings.push({ x: x, z: z, r: 0, t: 0, far: far, home: !!home });
      if (far < 420) { api.epic.boom(x, y + 1, z, 0.4, home ? 9 : 16, 0.5, '#BFD0FF'); for (var n = 0; n < 34 * fx.lite; n++) { var a = Math.random() * 2 * PI, s = rnd(4, 26); api.puff(me.x + x, y + 0.3, me.z + z, Math.cos(a) * s, rnd(3, 24), Math.sin(a) * s, rnd(0.4, 1.1), rnd(0.04, 0.13), n % 3 ? [2.2, 2.6, 4] : [4, 3, 1.4], 0.9, 16, 1, 0.8); } }
      if (far < 160) { fx.shake(0.55 * (1 - far / 200)); fx.fovV += 60; }
      say('zap', { far: far, pan: panOf(x, z), k: 1 - smooth(60, 900, far) }); if (api.play()) api.play().note('thunder');
    };
    function panOf(x, z) { var d = Math.hypot(x, z) || 1; return clamp((x * Math.cos(me.yaw) - z * Math.sin(me.yaw)) / d, -1, 1); }
    /** Struck. It stings, and then it helps. */
    function struck() {
      self.strike(0, 0, true); me.volt = 1; me.v *= 1.25; say('charged'); api.big('Charged'); runnerPop(); if (api.play()) api.play().earn('charged');
      for (var n = 0; n < 60 * fx.lite; n++) api.ride(rnd(-0.5, 0.5), rnd(0.3, 1.9), rnd(-0.4, 0.4), rnd(-14, 14), rnd(-2, 16), rnd(-8, 14), rnd(0.3, 0.9), rnd(0.03, 0.1), [2, 2.6, 4.4], 0.95, 6, 1, 1);
    }
    function runnerPop() { fx.shock(1.1, 0.5, 0.5); fx.shake(0.5); fx.fovV += 150; }

    // ------------------------------------------------------------------------------------------------ the weather
    /** Could it storm here and now? */
    self.can = function () { return (land.id === 'earth' || land.id === 'mars' || (land.id === 'globe' && globe.S < 6 && Math.abs(me.ahead) < 300 * OL.time.YEAR)) && !me.trip && !me.beyond && !me.lb; };
    function kindOf() {
      if (land.id === 'mars') return 'dust';
      if (land.id === 'globe') return Math.abs(globe.lat) > 60 || (globe.here || 0) * globe.S / (globe.E || 1) > 2600 ? 'snow' : 'rain';
      var p = me.place ? me.place.id : ''; return p === 'mountain' && me.y > 60 ? 'snow' : p === 'desert' ? 'dust' : 'rain';
    }
    /** Bring one now (true), or send it away. */
    self.call = function (on) { if (on === false) { if (self.phase) { self.phase = 'end'; self.t = 0; } return; } if (!self.can()) return; self.phase = 'build'; self.t = 0; self.len = rnd(80, 115); self.wait = 4; self.gap = 0; say('storm', { on: true }); api.toast('Weather', { dust: 'Dust storm', snow: 'Snowstorm', rain: 'Thunderstorm' }[kindOf()], 'Break the sound barrier to open the sky'); };
    /** A barrier broke. Under a storm, the sky opens. */
    self.hit = function (id) {
      if (S.k < 0.35 || !(id === 'sound' || id === 'orbit' || id === 'escape')) return;
      self.phase = 'open'; self.t = 0; self.gap = 1; api.epic.openSky(3.6, 30); if (api.play()) api.play().earn('storm');
      for (var n = 0; n < 90 * fx.lite; n++) { var a = Math.random() * 2 * PI, s = rnd(30, 90); api.puff(me.x + Math.cos(a) * 6, me.y + rnd(0.5, 14), me.z + Math.sin(a) * 6, Math.cos(a) * s, rnd(-2, 8), Math.sin(a) * s, rnd(0.6, 1.4), rnd(0.10, 0.34), [0.9, 0.96, 1.05], 0.15, 3, 0, 1); }
    };
    self.stop = function () { self.phase = ''; self.t = 0; S.to = 0; S.k = 0; S.flash = 0; self.flash = null; rings.length = 0; bolts.forEach(function (b) { b.t = 9; b.m.visible = false; }); self.gap = 0; rain.visible = false; };

    var q = KIND.rain, look = { fall: 21, wind: 5, wide: 0.0065, min: 0.045, a: 0.5 }, col = new T.Color('#C9D8E8'), _c = new T.Color(), off = U.uOff.value, was = land.id;
    /** Every frame. mx, mz: how far the runner went. auto: may a storm come by itself */
    self.frame = function (dt, sdt, mx, mz, run, auto) {
      var can = self.can(), w = me.w || 0, i; if (was !== land.id) { var same = (was === 'earth' || was === 'globe') && (land.id === 'earth' || land.id === 'globe') && !me.trip && !me.air; was = land.id; if (same) { /* the island opened onto the whole Earth: the same sky */ } else self.stop(); if (!same) S.wet = 0; self.next = Math.max(self.next, 45); }
      me.volt = Math.max(0, (me.volt || 0) - dt / 7);
      if (run && auto && !self.phase && can && !api.play().race() && !(api.epic.star && api.epic.star.phase) && api.play().save.opt.storms !== false && (self.next -= dt) <= 0) self.call(true);
      if (self.phase) {
        self.t += dt; if (!can && self.phase !== 'end' && self.phase !== 'open') { self.phase = 'end'; self.t = 0; }
        if (self.phase === 'build' && self.t > 11) { self.phase = 'rage'; self.t = 0; } if (self.phase === 'rage' && self.t > self.len) { self.phase = 'end'; self.t = 0; }
        if ((self.phase === 'end' && self.t > 16) || (self.phase === 'open' && self.t > 12)) { self.phase = ''; self.next = rnd(230, 400); }
      }
      S.to = self.phase === 'build' ? smooth(0, 11, self.t) : self.phase === 'rage' ? 1 : 0; S.k += (S.to - S.k) * (1 - Math.exp(-dt * (self.phase === 'open' ? 1.1 : self.phase === 'rage' ? 1 : 0.55 + (can ? 0 : 3)))); if (!self.phase && S.k < 0.004) S.k = 0;
      var here = land.id === 'globe' ? 1 - smooth(2, 5.5, globe.S) : 1; S.on = S.k * here;
      // kinds melt into each other when you run from one country into the next
      var kn = kindOf(), e = 1 - Math.exp(-dt * 0.9); q = KIND[kn]; self.kind = kn; for (i in look) look[i] += (q[i] - look[i]) * e; col.lerp(_c.set(q.c), e); S.dust += ((kn === 'dust' ? 1 : 0) - S.dust) * e;
      var falls = S.on * (kn === 'dust' ? 1 : smooth(0.35, 0.75, S.k)); S.rain = kn === 'dust' ? 0 : falls; S.gale = S.on * (0.55 + 0.45 * Math.sin(fx.real * 0.7) * Math.sin(fx.real * 0.31 + 1));
      S.wet = clamp(S.wet + (kn === 'rain' && S.rain > 0.2 ? dt / 9 * S.rain : -dt / (kn === 'rain' ? 60 : 20)), 0, 1);

      // the drops
      if (self.gap > 0) { self.gap += dt * 260; if (self.gap > 60) self.gap = Math.max(self.gap, 400); } U.uGap.value.set(0, 0, self.gap || 0);
      var show = falls * (1 - smooth(520, 760, w)) * (me.trip ? 0 : 1); rain.visible = show > 0.02;
      if (rain.visible) {
        var wx = look.wind * 0.8, wz = look.wind * 0.6, vs = sdt > 1e-5 ? 1 / sdt : 0, ts = dt > 0 ? sdt / dt : 1; off.x += wx * sdt - mx; off.y -= look.fall * sdt; off.z += wz * sdt - mz; if (Math.abs(off.x) > 4600) off.x %= 46; if (Math.abs(off.z) > 4600) off.z %= 46; if (off.y < -2800) off.y += 2800;
        // a streak is as long as the drop moves while the eye looks: in slow time they shrink to beads
        var slow = 0.08 + 0.92 * Math.pow(clamp(ts, 0, 1), 1.6); U.uVel.value.set((wx - mx * vs) * slow, -look.fall * slow, (wz - mz * vs) * slow); U.uLook.value.set(look.wide * (1 + 1.6 * (1 - slow)), look.min, look.a * (1 + 0.5 * (1 - slow)), show); U.uC.value.copy(col); U.uFl.value = S.flash; g.instanceCount = Math.round(N * clamp(fx.lite, 0.4, 1));
      }

      // the light of a bolt: a stroke, a gap, a second weaker one, and gone
      if (self.flash) { var f = self.flash; f.t += dt; S.flash = f.k * (api.reduced() ? Math.exp(-f.t * 5) : f.t < 0.07 ? 1 : f.t < 0.13 ? 0.22 : 0.72 * Math.exp(-(f.t - 0.13) * 6.5)); if (f.t > 1) { self.flash = null; S.flash = 0; } }
      bolts.forEach(function (b) { if (b.t > 0.6) { if (b.m.visible) b.m.visible = false; return; } b.t += dt; if (!b.home) { b.x -= mx; b.z -= mz; } b.u.uO.value.set(b.x, 0, b.z); b.u.uGrow.value = b.t / 0.045; b.u.uA.value = b.dim * (b.t < 0.09 ? 1 : b.t < 0.13 ? 0.3 : 0.8 * Math.exp(-(b.t - 0.13) * 8)); });

      // thunder: a ring growing at the speed of sound
      var mach = land.def.sound || L.MACH, m = mach / 3.6, speed = land.id === 'globe' ? Math.min(m / globe.S, 340) : m < 300 ? m : 300 * (1 + 1.1 * Math.log(m / 300)); self.outrun = 0;
      for (i = rings.length - 1; i >= 0; i--) {
        var o = rings[i]; o.t += sdt; o.x -= mx; o.z -= mz; o.r += speed * sdt; var d = Math.hypot(o.x, o.z);
        if (d <= o.r) { say('thunder', { far: Math.max(o.far, d), pan: panOf(o.x, o.z), late: o.t, home: o.home }); if (d < 260 && !o.home) fx.shake(0.22 * (1 - d / 260)); rings.splice(i, 1); }
        else if (me.v > mach) { self.outrun = Math.max(self.outrun, o.t); if (o.t > 8) { if (api.play()) api.play().earn('thunder'); rings.splice(i, 1); } } else if (o.t > 25) rings.splice(i, 1);
      }

      // when and where the next one falls. Never two within a second and a bit: a storm must not flicker
      if (run && S.on > 0.55 && self.phase === 'rage' || (run && self.phase === 'build' && self.t > 6)) {
        self.wait -= dt; if (self.wait <= 0) {
          var fast = smooth(300, 1100, me.v), a = me.yaw + PI + rnd(-1.15, 1.15), r = Math.pow(Math.random(), 1.6) * 1000 + 110; self.wait = rnd(2.2, 7.5) * lerp(1, 0.6, fast);
          if (fast > 0.8 && Math.random() < 0.20 && !me.volt && me.v < 2e4 && !api.epic.hush && !(api.epic.b > 0.1) && !me.star) struck();
          else if (fast > 0.5 && Math.random() < 0.45) { a = me.yaw + rnd(-0.5, 0.5); r = rnd(26, 60); self.strike(Math.sin(a) * r, Math.cos(a) * r); } // right on your heels
          else self.strike(Math.sin(a) * r, Math.cos(a) * r);
        }
      }
    };
    self.cold = [rain, bolts[0].m, bolts[1].m]; self.rings = rings; self.look = look; self.rain = rain;
    return self;
  };
})();
