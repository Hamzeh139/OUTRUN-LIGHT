/* Outrun Light: the menacing aura.

   Stand perfectly still and it gathers by itself; press the slam button on the ground to call it at once. The light goes, shadow flames climb
   round the runner, black lightning crawls, stones lift off a breaking ground and hang there. The face is lost in shadow, except for the eyes. The
   camera comes round to the front, low, and moves in slowly while the letters of menace, go go go go, rise on both sides.
   Then everything goes silent, and it breaks loose. Whoever holds it in until the first step starts that step with a bang.

   Drawn like an animated film: the flames and letters change twelve times a second, not sixty. With reduced effects there are no impact frames, no
   shaking and no bending of the picture. "Cinematic camera" off leaves the camera with the player. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, K = OL.kit;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  var NOISE = 'float ah(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float an(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(ah(i),ah(i+vec2(1,0)),f.x),mix(ah(i+vec2(0,1)),ah(i+vec2(1,1)),f.x),f.y); }\n';
  // colour already multiplied by its own cover: so that black can lie over the world, and light can be added to it, in one go
  function ink(o) { o.transparent = true; o.depthWrite = false; o.side = T.DoubleSide; o.blending = T.CustomBlending; o.blendSrc = T.OneFactor; o.blendDst = T.OneMinusSrcAlphaFactor; return new T.ShaderMaterial(o); }

  // shared with js/power.js: one kind of ink, one kind of lightning
  OL.inkMaterial = ink; OL.inkNoise = NOISE.replace(/\bah\(/g, 'ah_(').replace(/\ban\(/g, 'an_(');
  /** n strokes, each from a (xyz, width) to b (xyz, width at that end), always facing the camera. uCo: the inside, uRi: the edge, uDk: how much the inside covers. */
  OL.inkLines = function (n, u) {
    var g = new T.InstancedBufferGeometry(), a, b, m; g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    a = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); b = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute('aA', a); g.setAttribute('aB', b); g.instanceCount = n;
    m = new T.Mesh(g, ink({ uniforms: u,
      vertexShader: 'attribute vec4 aA,aB; varying float v,k; void main(){ vec4 a=modelViewMatrix*vec4(aA.xyz,1.), b=modelViewMatrix*vec4(aB.xyz,1.); vec2 s=b.xy/min(b.z,-.05)-a.xy/min(a.z,-.05); s=length(s)>1e-6?normalize(s):vec2(0.,1.); vec4 q=mix(a,b,position.y); float w=mix(aA.w,aB.w,position.y); q.xy+=vec2(-s.y,s.x)*position.x*(.013+max(0.,-q.z)*.0046)*w; v=position.x; k=max(aA.w,aB.w); gl_Position=k>.01?projectionMatrix*q:vec4(2.,2.,2.,1.); }',
      fragmentShader: 'precision highp float; varying float v,k; uniform vec3 uCo,uRi; uniform float uDk; void main(){ float d=abs(v), core=smoothstep(.56,.44,d), rim=smoothstep(1.,.5,d)*(1.-core), f=min(1.,k*2.); gl_FragColor=vec4((uCo*core+uRi*rim*.8)*f,(core*uDk+rim*.35)*f); }' }));
    m.frustumCulled = false; m.visible = false; return { mesh: m, a: a, b: b };
  };

  /** api: the same object the other modules get. */
  OL.Aura = function (api) {
    var me = api.me, land = api.land, fx = api.fx, scene = api.scene, runner = api.runner, say = api.say, self = { k: 0, t: 0, full: 0, phase: '', on: false, burst: 0, reveals: 0 }, i, j;
    var U = { uT: { value: 0 }, uK: { value: 0 }, uB: { value: 0 }, uY: { value: 0 } };

    // ------------------------------------------------------------------------------------------- shadow flames
    function flame(front) {
      var u = { uT: U.uT, uK: U.uK, uB: U.uB, uY: U.uY, uF: { value: front } }, m = new T.Mesh(new T.PlaneGeometry(2, 1).translate(0, 0.5, 0), ink({ uniforms: u,
        vertexShader: 'varying vec2 q; uniform float uY,uK,uB,uF; void main(){ q=vec2(position.x*3.1,position.y*7.2-.25)*(1.+.5*uB); vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])), f=normalize(vec3(-r.z,0.,r.x)); f*=sign(dot(f,cameraPosition)); gl_Position=projectionMatrix*viewMatrix*vec4(vec3(0.,uY,0.)+r*q.x+vec3(0.,q.y,0.)+f*mix(-.55,.42,uF),1.); }',
        fragmentShader: 'precision highp float; varying vec2 q; uniform float uT,uK,uB,uF;\n' + NOISE +
          'void main(){ float t=floor(uT*12.)/12.+uF*31.; vec2 p=q/(1.+.35*uB); float tall=2.5+2.5*uK, h=p.y/tall; float w=(.66+.66*exp(-max(0.,p.y)*1.0)+.22*smoothstep(2.6,1.2,p.y))*(1.-.42*h)*(.35+.65*uK);\n' +
          ' vec2 s=vec2(p.x*1.1+(an(vec2(p.y*.75-t*1.5,3.))-.5)*1.1,p.y*.66-t*2.1); float n=an(s*1.45)*.52+an(s*3.1+7.)*.31+an(s*6.7+3.)*.17; float v=w-abs(p.x)+(n-.53)*(1.25+max(0.,p.y)*.62)-smoothstep(.45,1.02,h)*1.5; v-=smoothstep(.12,-.2,p.y)*.8; float a=smoothstep(0.,.045,v); if(a<.01) discard;\n' +
          // hard bands, as if inked: a hot edge, crimson, dark blood, and black
          ' float b1=smoothstep(.055,.08,v), b2=smoothstep(.13,.155,v), b3=smoothstep(.25,.275,v); vec3 c=vec3(2.3,.24,.10); c=mix(c,vec3(.62,.018,.028),b1); c=mix(c,vec3(.13,.002,.012),b2); c=mix(c,vec3(.010,.0,.005),b3); c+=vec3(1.1,.05,.03)*smoothstep(.028,.0,abs(n-.50))*b2*(.55+uB);\n' +
          ' float cover=mix(.94,.62*smoothstep(1.5,.1,p.y)*smoothstep(.12,.5,abs(p.x)),uF)*smoothstep(0.,.15,uK); gl_FragColor=vec4(c*a*cover,a*cover); }' }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = front ? 4.6 : 3.4; scene.add(m); return m;
    }
    var back = flame(0), wisps = flame(1);

    // ------------------------------------------------------------------------------------------- black lightning
    var ARCS = 9, STEPS = 15, AN = ARCS * STEPS, RED = [2.1, 0.10, 0.07], aU = { uCo: { value: new T.Vector3() }, uRi: { value: new T.Vector3().fromArray(RED) }, uDk: { value: 1 } }, line = OL.inkLines(AN, aU), aA = line.a, aB = line.b, arcs = line.mesh; arcs.renderOrder = 4.7; scene.add(arcs);
    var life = []; for (i = 0; i < ARCS; i++) life.push(0);
    /** One arc: it leaves the body, jumps about, and grounds itself. */
    function arc(n, far, back) {
      var a = Math.random() * 2 * PI, y = rnd(0.3, 2.1), r = rnd(0.35, 0.6), p = [Math.cos(a) * r, y, Math.sin(a) * r], e = a + rnd(-1.2, 1.2), R = rnd(1.1, 2.6) * far, q = Math.random() < 0.55 ? [Math.cos(e) * R, 0.02, Math.sin(e) * R] : [Math.cos(e) * R * 0.6, y + rnd(0.4, 1.8) * far, Math.sin(e) * R * 0.6], bx = Math.sin(me.yaw) * back, bz = Math.cos(me.yaw) * back, A = aA.array, B = aB.array, was = p, w = rnd(0.7, 1.25); q[0] += bx; q[2] += bz;
      for (var s = 1; s <= STEPS; s++) { var f = s / STEPS, j_ = s < STEPS ? (s % 3 ? 0.13 : 0.27) * far : 0, to = [lerp(p[0], q[0], f) + rnd(-j_, j_), Math.max(0.02, lerp(p[1], q[1], f) + rnd(-j_, j_)), lerp(p[2], q[2], f) + rnd(-j_, j_)], o = (n * STEPS + s - 1) * 4; A[o] = was[0]; A[o + 1] = was[1]; A[o + 2] = was[2]; A[o + 3] = w * (1 - 0.5 * f); B[o] = to[0]; B[o + 1] = to[1]; B[o + 2] = to[2]; B[o + 3] = A[o + 3]; was = to; }
    }
    function dark(n) { for (var s = 0; s < STEPS; s++) aA.array[(n * STEPS + s) * 4 + 3] = aB.array[(n * STEPS + s) * 4 + 3] = 0; }

    // ------------------------------------------------------------------------------------------- stones that hang in the air
    var SN = 34, stones = new T.InstancedMesh(K.merge([K.part(K.ball(0.5, 0), '#5A4A50', [0, 0, 0], [1, 0.72, 0.86])]), K.mat({}, false, 0, true), SN), S = []; stones.userData.moves = 1; stones.frustumCulled = false; stones.visible = false; scene.add(stones);
    for (i = 0; i < SN; i++) { var ring = i < 12 ? rnd(0.9, 1.7) : rnd(1.7, 5.4); S.push({ a: rnd(0, 2 * PI), r: ring, h: rnd(0.35, 1) * (i < 12 ? 1.5 : 2.7), s: i < 12 ? rnd(0.06, 0.15) : rnd(0.10, 0.36), w: rnd(-0.8, 0.8), p: rnd(0, 6), at: rnd(0.05, 0.6), fly: 0 }); }
    var _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3(), _v = new T.Vector3();

    // ------------------------------------------------------------------------------------------- ゴ
    var card = document.createElement('canvas'); card.width = card.height = 256;
    (function () { // drawn stroke by stroke, so that it needs no Japanese font
      var x = card.getContext('2d'); function shape(grow) {
        x.beginPath(); [[[34, 62], [206, 44], [214, 92], [40, 104]], [[164, 74], [214, 70], [198, 222], [146, 226]], [[22, 184], [178, 176], [172, 226], [30, 232]], [[196, 8], [218, 2], [226, 34], [208, 42]], [[228, 0], [250, 0], [252, 26], [238, 34]]].forEach(function (q) { q.forEach(function (p, n) { x[n ? 'lineTo' : 'moveTo'](p[0], p[1]); }); x.closePath(); }); x.lineJoin = 'miter'; x.miterLimit = 3; if (grow) { x.lineWidth = grow; x.stroke(); } x.fill();
      }
      x.fillStyle = x.strokeStyle = '#ff0000'; shape(13); x.fillStyle = x.strokeStyle = '#00ff00'; shape(0); // red: the edge. green: the letter itself
    })();
    var tex = new T.CanvasTexture(card); tex.colorSpace = T.NoColorSpace || ''; tex.anisotropy = 4;
    var GN = 8, gg = new T.InstancedBufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); gg.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); gg.setIndex([0, 1, 2, 0, 2, 3]);
    // aG: how far to the side, how high, size, when it appears
    var G = [], gd = [[-1.55, 0.75, 0.50, 0.00], [1.75, 1.05, 0.62, 0.10], [-2.25, 1.95, 0.72, 0.22], [2.55, 2.25, 0.80, 0.32], [-1.95, 3.25, 0.62, 0.46], [2.0, 3.45, 0.58, 0.55], [-3.6, 3.1, 1.02, 0.66], [3.9, 3.6, 1.08, 0.76]]; gd.forEach(function (q) { G.push(q[0], q[1], q[2], q[3]); }); gg.setAttribute('aG', new T.InstancedBufferAttribute(new Float32Array(G), 4)); gg.instanceCount = GN;
    var words = new T.Mesh(gg, ink({ uniforms: { uT: U.uT, uY: U.uY, uB: U.uB, uW: { value: 0 }, tG: { value: tex } }, depthTest: true,
      vertexShader: 'attribute vec4 aG; uniform float uT,uY,uB,uW; varying vec2 vU; varying float vA; float ah(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } void main(){ vU=uv; float on=smoothstep(aG.w,aG.w+.14,uW), t=floor(uT*12.); vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])), f=vec3(-r.z,0.,r.x); f*=sign(dot(f,cameraPosition)); vec2 j=(vec2(ah(vec2(t,aG.x)),ah(vec2(t,aG.y+9.)))-.5)*.10; float zd=clamp(length(cameraPosition.xz)/6.6,.50,1.1); float s=aG.z*.92*mix(.42,1.,zd)*(1.6-.6*on)*(1.+.5*uB)*(1.+.05*sin(uT*2.+aG.x)), an=-.12*sign(aG.x)+j.x*.8; vec2 p=mat2(cos(an),-sin(an),sin(an),cos(an))*position.xy*s; vec3 w=vec3(0.,uY+mix(1.35,aG.y,mix(.40,1.,zd))+.12*sin(uT*.7+aG.x*3.),0.)+r*(aG.x*mix(.52,1.,zd)*(1.+.4*uB)+j.x+p.x)+vec3(0.,p.y+j.y,0.)-f*(.5+.35*abs(aG.x)); vA=on*smoothstep(0.,.1,uW); gl_Position=vA>.01?projectionMatrix*viewMatrix*vec4(w,1.):vec4(2.,2.,2.,1.); }',
      fragmentShader: 'precision highp float; varying vec2 vU; varying float vA; uniform sampler2D tG; uniform float uT;\n' + NOISE + 'void main(){ float t=floor(uT*12.); vec2 u=vU+(vec2(an(vU*9.+t*3.1),an(vU*9.+t*5.7+20.))-.5)*.030; vec4 g=texture2D(tG,u); float a=max(g.r,g.g); if(a<.05) discard; float in_=smoothstep(.4,.6,g.g), grain=an(vU*vec2(5.,16.)+t); vec3 c=mix(vec3(1.7,.10,.06),mix(vec3(.028,.0,.014),vec3(.20,.0,.03),smoothstep(.55,.9,vU.y+grain*.35-.2)),in_); float al=a*vA*mix(.80,.78,in_); gl_FragColor=vec4(c*al,al); }' })); words.frustumCulled = false; words.visible = false; words.renderOrder = 3.6; scene.add(words);

    // ------------------------------------------------------------------------------------------- the eyes
    var eyeU = { uG: { value: new T.Vector3(2.3, 0.10, 0.05) }, uK: { value: 0 }, uB: U.uB, uT: U.uT }, eyes = new T.Group(); [-1, 1].forEach(function (s) {
      var m = new T.Mesh(new T.PlaneGeometry(0.62, 0.34), new T.ShaderMaterial({ uniforms: eyeU, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, vertexShader: 'varying vec2 v; void main(){ v=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        // an almond cut off at the top by an angry brow, white hot inside, with a streak of light
        fragmentShader: 'precision highp float; varying vec2 v; uniform float uK,uB,uT; uniform vec3 uG; void main(){ vec2 p=v; float d=length(p*vec2(1.,2.1)), slit=smoothstep(.052,.040,d)*smoothstep(.013,.006,p.y+p.x*' + (s * 0.42).toFixed(2) + '); float gl=exp(-d*15.)*.8+exp(-abs(p.y)*95.)*exp(-abs(p.x)*9.)*(.75+uB); float e=smoothstep(.31,.16,abs(p.x))*smoothstep(.17,.08,abs(p.y)); float k=uK*(.9+.1*sin(uT*17.)); gl_FragColor=vec4((vec3(5.,3.1,2.5)*slit+uG*gl*(1.+1.4*uB)*e)*k,1.); }' }));
      m.position.set(s * 0.078, 0.208, -0.222); m.rotation.y = PI; m.frustumCulled = false; m.renderOrder = 4.9; eyes.add(m); });
    eyes.visible = false; runner.neck.add(eyes);

    // -------------------------------------------------------------------------------------------- how it goes
    var still = 0, called = false, beat = 0, next = 0, cam_ = null, NONE = { gloom: 0, stones: 0, arcs: 0, men: 0, bend: 0, ink: 0, eye: 0 }, warp = 0, crack = 0, wait = 0, hush = 0, imp = -1, impTo = 0, word = 0, held = 0;
    /** Is this a place and a moment for it? */
    self.can = function () { return !me.trip && !me.beyond && !me.lb && !me.star && !me.climb && land.id !== 'well' && !api.play().race() && api.play().save.opt.aura !== false && !(api.saga && api.saga.ending) && !(land.id === 'globe' && land.globe.S > 1.02) && !api.epic.hush; };
    /** Call it now, without waiting. */
    self.call = function () { if (me.v < 3 && !me.air && self.can() && !self.on) { called = true; still = 9; } };
    function start() { self.on = true; self.t = 0; self.full = 0; self.phase = 'gather'; beat = 1.2; next = 0.4; var P = api.power, left = P ? P.rest : 0; self.merged = !!P && P.merge(); if (!self.merged) { word = 0; crack = 0; say('menace', { phase: 'gather' }); } else { self.k = Math.max(self.k, left); self.from = left; } /* what a hard stop left in the air goes into it: no second beginning and no second bang by itself, it is held until the first step */ if (!called) cam_ = null; }
    function camera() { // round to the front, low, and slowly closer
      if (cam_ || self.t < 1.1) return; cam_ = { dist: 6.4, pitch: -0.05, yaw: PI + 0.42, fov: 46, eye: 1.25, in: 3.4, hold: 400, out: 0.7, mine: true }; api.epic.shot(cam_);
    }
    /** The silence, and then everything at once. */
    function reveal(step) {
      self.phase = 'loose'; self.reveals++; self.burst = 1; self.t2 = 0; crack = 1; word = 1; var red = api.reduced(); say('menace', { phase: 'reveal' }); if (api.play()) api.play().earn('menace');
      if (!red) { if (api.fxOn('Flash')) { imp = 0; impTo = 0.165; } fx.shake(0.95); fx.shock(1.9, 0.5, 0.5); fx.fovV += step ? 230 : 120; } api.epic.boom(0, me.y + 1.1, 0, 0.4, 34, 0.9, '#FF1A10'); fx.ring(api.X(), Math.max(0, me.y) + 0.15, api.Z(), 0.5, 30, 0.8, 2.6, [1, 0.10, 0.06], 0.95, 0, 0, 0); fx.ring(api.X(), Math.max(0, me.y) + 0.12, api.Z(), 0.5, 17, 1.4, 1.2, [0.04, 0, 0.02], 0.9, 0, 0, 0);
      var d = [[0.10, 0.01, 0.02], [0.5, 0.02, 0.03], [0.02, 0.0, 0.01]], n; for (n = 0; n < 110 * fx.lite; n++) { var a = Math.random() * 2 * PI, s = rnd(5, 34); api.puff(me.x, me.y + rnd(0.2, 2), me.z, Math.cos(a) * s, rnd(0, 13), Math.sin(a) * s, rnd(0.5, 1.5), rnd(0.10, 0.62), d[n % 3], n % 3 === 1 ? 0.5 : 0, 1.5, 0, 0); }
      api.chunks(me.x, Math.max(0, me.y) + 0.3, me.z, [[0.10, 0.07, 0.08], [0.20, 0.13, 0.14]], 30 * fx.lite, 0.5, 15); S.forEach(function (q) { q.fly = rnd(7, 24); });
    }
    /** One frame of blood on black: the wave after a hard stop, and the fifth stage. */
    self.strike = function () { if (api.fxOn('Flash') && imp < 0 && fx.real - (self.struck || -9) > 1) { self.struck = fx.real; imp = 0.056; impTo = 0.11; } };
    /** The ground gives way under a hard stop. */
    self.split = function (k) { crack = Math.max(crack, 0.15 + 0.6 * k); };
    function end() { self.on = false; self.merged = false; self.phase = ''; called = false; still = 0; hush = 0; if (cam_) { api.epic.cut(0.55); cam_ = null; } say('menace', { phase: 'end' }); }

    /** Every frame. run: is the game on, dt: real time, sdt: the world's time. auto: may it gather by itself */
    self.frame = function (dt, sdt, run, auto) {
      var inp = api.inp, quiet = run && me.v < 1.2 && !me.air && !inp.go && !inp.jumpHeld && Math.hypot(inp.x, inp.z) < 0.12 && self.can(), red = api.reduced();
      if (!self.on) { var admiring = api.cam.look > 0 || (api.lost && api.lost.on) || (api.life && api.life.show && api.life.show.t < 18) || api.epic.busy > 0; /* looking around, or at something worth looking at */ still = quiet && ((auto && me.km > 0.004 && !admiring) || called) ? still + dt : 0; if (still > 4.5) start(); }
      else if (!quiet) { // the first step
        var ready = self.k > 0.72, going = run && (inp.go || me.v > 1.2) && self.can(), was = self.phase; end(); if (ready && going && was !== 'loose' && was !== 'silence') reveal(true); if (ready && going && inp.go) { me.v = Math.max(me.v, 160); self.phase = ''; if (api.react) api.react.ignite(); }
      }
      if (self.on) {
        self.t += dt; if (!red || api.play().save.opt.cine) camera(); if (cam_) { cam_.dist = lerp(6.4, 3.3, smooth(1.1, 13, self.t)); cam_.pitch = -Math.asin(clamp(0.78 / cam_.dist, 0, 0.5)); cam_.yaw = PI + lerp(0.42, 0.14, smooth(1.1, 15, self.t)); if (api.epic.w > 0.3 && api.epic.w < 1.01) api.epic.busy = Math.max(api.epic.busy, 0.25); }
        if (self.phase === 'gather' && self.t > 12.5 && !self.merged) { self.phase = 'silence'; hush = 0.95; say('menace', { phase: 'silence' }); }
        if (self.phase === 'silence' && (hush -= dt) <= 0) reveal(false);
      }
      var want = self.on ? (self.phase === 'gather' ? Math.max(self.merged ? self.from : 0, smooth(0, 7.5, self.t) * 0.92 + 0.08 * smooth(7, 12, self.t)) : self.phase === 'silence' ? 1 : lerp(1, 0.8, smooth(4, 12, self.t2 || 0))) : 0; if (self.phase === 'loose') self.t2 = (self.t2 || 0) + dt;
      self.k += (want - self.k) * (1 - Math.exp(-dt * (want > self.k ? 3 : 2.6))); if (!self.on && self.k < 0.012) self.k = 0; self.burst = Math.max(0, self.burst - dt * 0.9); var k = self.k, y = me.water ? Math.max(0, me.y) : me.y;
      // what the rest of the game reads: the light, the wind in the trees, the runner
      var P = api.power, r = P ? P.rest : 0, q_ = P ? P.look : NONE, lift_ = Math.max(r, q_.stones), sparky = Math.max(k, r, q_.arcs), all = Math.max(k, lift_, sparky); land.menace = Math.max(k * (self.phase === 'silence' ? 1 : 0.86), r * 0.42, q_.gloom); land.storm.press = Math.max(k * 0.75, r * 0.5); runner.press = self.phase === 'silence' ? 0 : Math.max(k, r * 0.10); runner.menU.value = Math.max(k, q_.men, r * 0.62 * smooth(0.45, 0.75, P ? P.restK : 0)); self.calm = self.phase === 'silence' ? 1 : 0;
      // the picture bends round it
      var bent = api.fxOn('Bend'); warp += ((red || !bent ? 0 : Math.max(q_.bend, r * 0.5) + k * (self.phase === 'silence' ? 0.15 : 1) + self.burst) - warp) * (1 - Math.exp(-dt * 6)); if (warp > 0.004) { _v.set(0, y + 1.1, 0).project(api.camera); fx.pU.uAura.value.set(_v.x * 0.5 + 0.5, _v.y * 0.5 + 0.5, 1 / Math.max(1.5, api.camera.position.distanceTo(_p.set(0, y + 1, 0))), _v.z < 1 ? warp : 0); } else fx.pU.uAura.value.w = 0;
      fx.pU.uInk.value = Math.max(k, q_.ink, r * 0.55 * smooth(0.45, 0.75, P ? P.restK : 0));
      // two or three frames of pure ink, and only once
      if (imp >= 0) { imp += dt; fx.pU.uImp.value.set(!api.fxOn('Flash') ? 0 : imp < 0.055 ? 1 : imp < 0.11 ? 2 : imp < 0.165 ? 3 : 0, Math.floor(fx.real * 24)); if (imp > impTo) { imp = -1; fx.pU.uImp.value.x = 0; } } else fx.pU.uImp.value.x = 0;
      if (all <= 0 && q_.eye <= 0) { if (held) { held = 0; back.visible = wisps.visible = arcs.visible = stones.visible = words.visible = eyes.visible = false; land.U.uCrkC.value.set(0.92, 0.96, 1, 0); } return; } held = 1;
      if (!red && self.phase !== 'silence') fx.trauma = Math.max(fx.trauma, 0.20 * k);
      U.uT.value = (U.uT.value + (self.phase === 'silence' ? dt * 0.12 : dt)) % 1000; U.uK.value = k; U.uB.value = self.burst; U.uY.value = y; eyeU.uK.value = Math.max(smooth(0.30, 0.75, k) * (self.phase === 'silence' ? 1.5 : 1), q_.eye * 0.8, r > 0 ? 0.35 + 0.65 * r : 0); if (k > 0.05 || !P || (!q_.eye && P.restK > 0.5)) eyeU.uG.value.set(2.3, 0.10, 0.05); else if (q_.eye) eyeU.uG.value.fromArray(P.c1);
      back.visible = wisps.visible = k > 0; eyes.visible = eyeU.uK.value > 0.01; word += ((!api.fxOn('Manga', true) ? 0 : self.on ? Math.max(smooth(4.2, 11, self.t), self.merged && word > 0.3 ? 0.36 : 0) : P ? P.words : 0) - word) * (1 - Math.exp(-dt * (self.on ? 5 : 7))); words.material.uniforms.uW.value = word; words.visible = word > 0.01;
      // the ground gives way, from the feet outwards
      crack = self.on ? Math.max(crack, smooth(2, 12, self.t) * 0.42) : crack * Math.exp(-dt * (r > 0 && me.v < 3 ? 0.12 : 0.9)); var C = land.U.uCrk.value; if (C.y < 0.01 && !me.water && (k > 0 || r > 0)) { land.U.uCrkC.value.set(1.5, 0.07, 0.04, 1); C.set(0.3 + 13 * crack, Math.min(1, Math.max(k, r) * 1.2), self.dx || 0, self.dz || 0); }
      // lightning, on its own uneven rhythm. In the silence it stops
      var own = k >= Math.max(r, q_.arcs) || !P, tone = own || r <= q_.arcs || P.restK > 0.6 ? 1 : 0; aU.uDk.value = tone ? 1 : 0.25; aU.uCo.value.setScalar(tone ? 0 : 2.4); if (tone) aU.uRi.value.fromArray(!own && r <= q_.arcs ? P.c1 : RED); else aU.uRi.value.set(0.2, 0.9, 2.3); arcs.position.y = y; next -= dt; for (i = 0; i < ARCS; i++) { life[i] -= dt; if (life[i] <= 0) { if (self.phase !== 'silence' && next <= 0 && Math.random() < 0.5 + 0.5 * sparky) { arc(i, 0.6 + 0.7 * sparky + self.burst, own || r > 0 ? 0 : 1.5); life[i] = rnd(0.05, 0.13); next = rnd(0.02, 0.42) * (1.3 - 0.8 * sparky) * (1 - 0.8 * self.burst); if (Math.random() < (own || r > 0 ? 0.5 : 0.12)) say('crackle', { k: sparky, pan: rnd(-0.6, 0.6) }); } else dark(i); } } aA.needsUpdate = aB.needsUpdate = true; arcs.visible = sparky > 0;
      // stones: they lift, hang and turn. When it breaks loose they are thrown
      var up = self.phase === 'silence' ? 1 : Math.max(k, lift_); if (up > 0) for (i = 0; i < SN; i++) { var q = S[i], lift = smooth(q.at, q.at + 0.4, up), T_ = U.uT.value; if (q.fly > 0) { q.out = (q.out || 0) + q.fly * dt; q.fly = Math.max(0, q.fly - dt * 10); if (q.fly === 0) { q.out = 0; q.fly = 0; q.late = 1.2; } } if (q.late > 0) { q.late -= dt; lift *= 1 - smooth(0, 1.2, q.late); } var R = q.r + (q.out || 0), a = q.a + q.w * T_ * 0.10; _e.set(T_ * q.w + q.p, T_ * 0.4 * q.w, q.p); _m.compose(_p.set(Math.cos(a) * R, y - 0.25 + lift * q.h + 0.07 * Math.sin(T_ * 1.3 + q.p) * lift + (q.out || 0) * 0.35, Math.sin(a) * R), _q.setFromEuler(_e), _s.setScalar(Math.max(0.001, q.s * smooth(0, 0.25, lift) * smooth(1.2, 3.2, _p.distanceTo(api.camera.position)))) /* never one in front of the lens */); stones.setMatrixAt(i, _m); } stones.instanceMatrix.needsUpdate = true; stones.visible = up > 0;
      // dust and embers that rise and hang
      wait += dt * 34 * Math.max(k, r * 0.6) * fx.lite * (self.phase === 'silence' ? 0 : 1); while (wait > 1) { wait -= 1; var b = Math.random() * 2 * PI, r = rnd(0.6, 4.4), hot = Math.random() < 0.35; api.puff(me.x + Math.cos(b) * r, y + rnd(0, 0.6), me.z + Math.sin(b) * r, rnd(-0.2, 0.2), rnd(0.3, 1.5), rnd(-0.2, 0.2), rnd(1.2, 2.8), hot ? rnd(0.015, 0.035) : rnd(0.03, 0.09), hot ? [1.9, 0.16, 0.08] : [0.06, 0.03, 0.04], hot ? 0.9 : 0, -0.05, hot ? 1 : 0, 0); }
      // a heart, slower than yours
      if (self.on && self.phase === 'gather') { beat -= dt; if (beat <= 0) { beat = lerp(1.35, 0.82, smooth(3, 12, self.t)); say('heartbeat', { k: smooth(1, 9, self.t) }); if (!red) fx.fovV -= 9 * k; } }
    };
    self.cold = [back, wisps, arcs, stones, words]; self.eyes = eyes;
    return self;
  };
})();
