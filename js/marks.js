/* Outrun Light: the marks you leave.
   Water parts in front of you and stands up in two walls. At the highest speeds on the real Earth your path stays as a ribbon
   of light in the sky, lap over lap, until it is a ring. At night, lights ripple outwards from where you pass. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var K = OL.kit, clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, R0 = 6371000;
  function mod(a, n) { return ((a % n) + n) % n; }
  var NOISE = 'float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }\n';

  OL.Marks = function (api) {
    var me = api.me, land = api.land, fx = api.fx, scene = api.scene, globe = land.globe, SIZE = land.size, self = {};

    // ------------------------------------------------------------------------------------------- walls of water
    // The part in front is worked out from where you are heading. The part behind follows the path you took, kept in a small texture.
    var AHEAD = 20, PAST = 108, ROWS = 7, sea = (function () {
      var n = AHEAD + PAST, P = [], I = [], s, i, j, at = 0; for (s = -1; s <= 1; s += 2) for (i = 0; i < n; i++) for (j = 0; j <= ROWS; j++) P.push(i, j / ROWS, s);
      for (s = 0; s < 2; s++) { for (i = 0; i < n - 1; i++) for (j = 0; j < ROWS; j++) { var a = at + i * (ROWS + 1) + j; I.push(a, a + 1, a + ROWS + 1, a + 1, a + ROWS + 2, a + ROWS + 1); } at += n * (ROWS + 1); }
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I);
      var data = new Float32Array(PAST * 2 * 4), tex = new T.DataTexture(data, PAST, 2, T.RGBAFormat, T.FloatType); tex.needsUpdate = true;
      var U = { uD: { value: tex }, uHead: { value: 0 }, uNow: { value: 0 }, uO: fx.uO, uDir: { value: new T.Vector2(0, -1) }, uA: { value: 1 }, uH: { value: 0 }, uB: { value: 10 }, uS: { value: 0 }, uAmb: land.U.uAmb, uSunC: land.U.uSunC, uFogC: land.U.uFogC, uFogR: land.U.uFogR, uRel: K.rel, uT: fx.uT };
      var m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide,
        // position: place along the wall, height 0 to 1, side. A sample holds x, z, birth, strength, then direction x, z, height, metres run
        vertexShader: 'precision highp sampler2D; uniform sampler2D uD; uniform int uHead; uniform float uNow,uA,uH,uB,uS; uniform vec2 uO,uDir; varying vec3 vU; varying float vD,vK; ' + K.REL + NOISE +
          'void main(){ int i=int(position.x+.5); float v=position.y, sd=position.z, t=0., H=uH, run=uS, k=1., back; vec2 c, d; if(i<' + AHEAD + '){ float q=1.-float(i)/' + (AHEAD - 1).toFixed(1) + '; back=-uB*q; c=uDir*uB*q; d=uDir; run=uS+uB*q; k=uA; } else { ivec2 e=ivec2((uHead-(i-' + AHEAD + ')+' + PAST * 2 + ')%' + PAST + ',0); vec4 a=texelFetch(uD,e,0), b=texelFetch(uD,ivec2(e.x,1),0); c=mod(a.xy-uO+4096.,8192.)-4096.; t=uNow-a.z; k=a.w; d=b.xy; H=b.z; run=b.w; back=max(0.,uS-run); if(length(c)>3900.) k=0.; }\n' +
          ' float up=smoothstep(-uB,uB*.55+4.,back), hang=1.-smoothstep(.75,2.5,t); float h=H*up*(hang*(1.+.25*t)); vec2 n=vec2(-d.y,d.x)*sd; float lump=vn(vec2(run*.09,sd*7.+3.))*.6+vn(vec2(run*.31,sd*3.))*.4; h*=.62+.75*lump; float open=mix(.5,2.7+H*.13,smoothstep(-uB,1.5,back))+(2.+H*.32)*(1.-exp(-t*1.1)); vec2 p=c+n*(open+v*v*h*(.34+.25*smoothstep(0.,1.4,t))); float y=v*h-.05-v*v*v*h*.22*smoothstep(.2,1.6,t); vec3 w=vec3(p.x,y,p.y); vU=vec3(run,v*h,v); vK=k*step(.02,h); vD=length(w); gl_Position=projectionMatrix*viewMatrix*vec4(olSeen(w,cameraPosition),1.); vK*=1.-smoothstep(1.5,2.5,t); }',
        fragmentShader: 'precision highp float; varying vec3 vU; varying float vD,vK; uniform vec3 uAmb,uSunC,uFogC; uniform vec2 uFogR; uniform float uT; ' + NOISE +
          'void main(){ if(vK<.01) discard; float v=vU.z; vec2 q=vec2(vU.x*.55,vU.y*.42-uT*5.); float n=vn(q)*.55+vn(q*2.7+4.)*.45, st=vn(vec2(vU.x*1.6,vU.y*.10-uT*1.2)); float edge=smoothstep(1.02,.55,v+.62*(n-.40)); float foam=smoothstep(.42,.80,v*.62+n*.55+st*.18); vec3 c=mix(mix(vec3(.02,.22,.34),vec3(.09,.58,.62),v*.8+.3*st),vec3(.93,.99,1.),foam); c*=uAmb*.75+uSunC*.75; c=mix(c,uFogC,smoothstep(uFogR.x,uFogR.y,vD)); float a=edge*vK*mix(.80,.96,foam); if(a<.01) discard; gl_FragColor=vec4(c,a); }' }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 2; scene.add(m); return { m: m, u: U, d: data, tex: tex, head: 0, run: 0, wait: 0, k: 0, alive: -9, H: 0 };
    })();
    function water(sdt, mx, mz, on) {
      var step = Math.hypot(mx, mz), wet = on && me.water && !me.air && !me.trip && me.v > 90 && !(land.id === 'globe' && globe.S > 60), w = me.w; sea.run += step; sea.k += ((wet ? 1 : 0) - sea.k) * (1 - Math.exp(-sdt * (wet ? 7 : 9)));
      var H = (1.4 + 11 * smooth(25, 320, w) + 21 * smooth(320, 2200, w) + 22 * smooth(2200, 5200, w)) * (land.id === 'globe' ? 1 - 0.55 * smooth(4, 40, globe.S) : 1); sea.H += (H - sea.H) * (1 - Math.exp(-sdt * 4)); sea.wait += sdt;
      if (sea.k > 0.02) sea.alive = fx.t; sea.m.visible = fx.t - sea.alive < 2.6 && sea.alive > 0; if (!sea.m.visible) return;
      if (sea.wait > 2.4 / PAST) { sea.wait = 0; sea.head = (sea.head + 1) % PAST; var o = sea.head * 4, d = sea.d; d[o] = mod(me.x, SIZE); d[o + 1] = mod(me.z, SIZE); d[o + 2] = fx.t; d[o + 3] = sea.k; o += PAST * 4; d[o] = -Math.sin(me.yaw); d[o + 1] = -Math.cos(me.yaw); d[o + 2] = sea.H; d[o + 3] = sea.run; sea.tex.needsUpdate = true; }
      var u = sea.u; u.uHead.value = sea.head; u.uNow.value = fx.t; u.uDir.value.set(-Math.sin(me.yaw), -Math.cos(me.yaw)); u.uA.value = sea.k; u.uH.value = sea.H; u.uB.value = 5 + 26 * smooth(60, 900, w) + 50 * smooth(900, 5000, w); u.uS.value = sea.run;
    }

    // -------------------------------------------------------------------------------- a ribbon round the planet
    var N = 1500, ring = null, KEEP = 240;
    function make() {
      var g = new T.BufferGeometry(), I = new Uint32Array(N * 6), i, names = { position: 3, aN: 3, aT: 3 }, k; for (k in names) g.setAttribute(k, new T.BufferAttribute(new Float32Array(N * 2 * names[k]), names[k]).setUsage(T.DynamicDrawUsage)); for (i = 0; i < N; i++) { var a = i * 2, b = (i + 1) % N * 2; I.set([a, a + 1, b, a + 1, b + 1, b], i * 6); } g.setIndex(new T.BufferAttribute(I, 1));
      var U = { uNow: { value: 0 }, uS: { value: 1 }, uC1: { value: new T.Color('#5B8CFF') }, uC2: { value: new T.Color('#FFFFFF') }, uRel: K.rel, uDim: { value: 1 } };
      var m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
        vertexShader: K.REL + 'attribute vec3 aN,aT; uniform float uNow,uS; varying vec2 vQ; varying float vA; void main(){ float age=uNow-aT.y; vA=aT.z*(1.-smoothstep(' + (KEEP * 0.6).toFixed(1) + ',' + KEEP.toFixed(1) + ',age)); vQ=vec2(aT.x,age); vec3 c=(modelMatrix*vec4(position,1.)).xyz; float far=length(c-cameraPosition); float w=max(9000./uS,mix(.0125,.036,smoothstep(500.,40000.,uS))*far); vec3 p=c+mat3(modelMatrix)*aN*uS*aT.x*w; p=cameraPosition+(p-cameraPosition)*min(1.,52000./max(far,1.)); gl_Position=projectionMatrix*viewMatrix*vec4(olSeen(p,cameraPosition),1.); }',
        fragmentShader: 'precision highp float; varying vec2 vQ; varying float vA; uniform vec3 uC1,uC2; uniform float uDim; void main(){ float x=abs(vQ.x); float core=smoothstep(.34,.0,x), a=pow(max(0.,1.-x),2.2)*.45+core*.8; vec3 c=mix(uC1,uC2,core); gl_FragColor=vec4(c*a*vA*uDim*(.70+.8*exp(-vQ.y*1.3)),1.); }' }));
      m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.renderOrder = 4; globe.group.add(m); ring = { m: m, u: U, g: g, head: 0, from: 0, dirty: 0, last: null, on: 0, n: 0, laps: 0 };
    }
    var _a = [0, 0, 0], _n = [0, 0, 0];
    function put(d, n, k) { // one more point of the ribbon, and an open end after it
      var i = ring.head = (ring.head + 1) % N, P = ring.g.attributes.position.array, Q = ring.g.attributes.aN.array, Z = ring.g.attributes.aT.array, h = R0 * (1.0045 + 0.0016 * Math.sin(ring.laps * 2.399)), next = (i + 1) % N, s, j; for (s = 0; s < 2; s++) { j = (i * 2 + s) * 3; P[j] = d[0] * h; P[j + 1] = d[1] * h; P[j + 2] = d[2] * h; Q[j] = n[0]; Q[j + 1] = n[1]; Q[j + 2] = n[2]; Z[j] = s ? 1 : -1; Z[j + 1] = fx.t; Z[j + 2] = k; Z[(next * 2 + s) * 3 + 2] = 0; } if (!ring.dirty) ring.from = i; ring.dirty++; ring.n++;
    }
    function flush() {
      if (!ring.dirty) return; for (var k in ring.g.attributes) { var a = ring.g.attributes[k], z = a.itemSize * 2, n = Math.min(N, ring.dirty + 1), end = ring.from + n; a.clearUpdateRanges(); if (end <= N) a.addUpdateRange(ring.from * z, n * z); else { a.addUpdateRange(ring.from * z, (N - ring.from) * z); a.addUpdateRange(0, (end - N) * z); } a.needsUpdate = true; } ring.dirty = 0;
    }
    function ribbon(on) {
      if (!ring) { if (globe.group) make(); return; } var g = land.id === 'globe', k = g && on && !me.trip ? smooth(1.2e7, 6e7, me.v) * (me.beyond ? 1.2 : 1) : 0, p = globe.p, i;
      if (k > 0.02) {
        var l = ring.last; if (!l) { ring.last = [p[0], p[1], p[2]]; ring.open = true; } else {
          var x = l[1] * p[2] - l[2] * p[1], y = l[2] * p[0] - l[0] * p[2], z = l[0] * p[1] - l[1] * p[0], s = Math.sqrt(x * x + y * y + z * z), ang = Math.atan2(s, l[0] * p[0] + l[1] * p[1] + l[2] * p[2]);
          if (ang > 0.02) { _n[0] = x / s; _n[1] = y / s; _n[2] = z / s; if (ring.open) { put(l, _n, 0); ring.open = false; } var n = Math.min(24, Math.ceil(ang / 0.03)); for (i = 1; i <= n; i++) { var a = Math.sin(ang * (1 - i / n)) / s, b = Math.sin(ang * i / n) / s; _a[0] = l[0] * a + p[0] * b; _a[1] = l[1] * a + p[1] * b; _a[2] = l[2] * a + p[2] * b; put(_a, _n, k); } l[0] = p[0]; l[1] = p[1]; l[2] = p[2]; ring.laps += ang / (2 * PI); ring.when = fx.t; }
        }
      } else ring.last = null;
      flush(); ring.m.visible = g && ring.when !== undefined && fx.t - ring.when < KEEP; if (!ring.m.visible) return; globe._place(ring.m, [0, 0, 0]); var u = ring.u, t = api.play() ? api.play().trail : null; u.uNow.value = fx.t; u.uS.value = globe.S; u.uDim.value = lerp(0.85, 0.5, land.U.uNight.value < 0.3 && globe.S < 50 ? 1 : 0); if (t) { u.uC1.value.copy(t[0]).lerp(_blue, 0.35); u.uC2.value.copy(t[1]); }
    }
    var _blue = new T.Color('#5B8CFF');
    self.laps = function () { return ring ? ring.laps : 0; }; self.clear = function () { if (!ring) return; ring.when = undefined; ring.last = null; var z = ring.g.attributes.aT; for (var i = 2; i < z.array.length; i += 3) z.array[i] = 0; z.needsUpdate = true; };

    // -------------------------------------------------------------------------------- lights that answer at night
    var ph = 0, amt = 0;
    function ripples(sdt, on) {
      var g = land.id === 'globe', S = g ? globe.S : 1, to = on && !me.trip ? smooth(150, 900, me.v) * (g ? 1 - 0.35 * land.globe.age.cold : 1) : 0, small = g ? smooth(30, 20000, S) : 0; amt += (to - amt) * (1 - Math.exp(-sdt * 2)); ph = (ph + sdt * lerp(5.2, 7, small)) % (2 * PI);
      // phase, strength, waves per metre, how far they reach
      land.U.uRip.value.set(ph, amt * (api.reduced() ? 0.5 : 1), lerp(0.045, 0.30, small), lerp(380, 60, small));
    }
    self.frame = function (sdt, mx, mz, on) { water(sdt, mx, mz, on); ribbon(on); ripples(sdt, on); };
    self.meshes = [sea.m]; self.sea = sea; self.ring = function () { return ring; }; return self;
  };
})();
