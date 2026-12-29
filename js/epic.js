/* Outrun Light: the big moments. Five barriers, hard landings, and what they leave behind.

   Every barrier has three parts:
     build   0 to 1 as you close in on it. It gives way at once if you ease off.
     hush    a quarter of a second in which the world all but stops and the sound is gone
     hit     a front races out over the land, and something stays behind for a while

   The fronts themselves live in the shaders (K.wave in world.js), so ground, trees, cars, people and buildings answer together.
   Nothing here ever takes the controls away. Reduced effects: no flashes, shake or camera moves, gentler fronts.
   Cinematic camera (Options): the short camera moves. A touch of the mouse or stick ends one at once. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var K = OL.kit, W = K.wave, clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, C = L.LIGHT, R0 = 6371000;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function mod(a, n) { return ((a % n) + n) % n; }
  function ease(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  var NOISE = 'float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }\n';
  var MIXED = { transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor };
  function material(o) { for (var k in MIXED) if (o[k] === undefined) o[k] = MIXED[k]; return new T.ShaderMaterial(o); }

  // Real speeds: a circular orbit at ground level is the escape speed divided by the square root of two.
  OL.BARRIERS = [
    { id: 'sound', name: 'Sound barrier', from: 0.42, at: function (d) { return d.sound; } },
    { id: 'orbit', name: 'Orbit', from: 0.44, at: function (d) { return d.escape / Math.SQRT2; } },
    { id: 'escape', name: 'Escape speed', from: 0.74, at: function (d) { return d.escape; } },
    { id: 'tenth', name: '10% of light', from: 0.4, at: function () { return C * 0.1; } }
  ];

  OL.Epic = function (api) {
    var me = api.me, land = api.land, fx = api.fx, cam = api.cam, runner = api.runner, scene = api.scene, say = api.say, SIZE = land.size, self = { b: 0, bar: 0, charge: 0, hush: 0, busy: 0, suck: 0, title: null }, sky = land.skU;
    function calm() { return api.reduced(); }
    function cine() { return !calm() && (!api.play() || api.play().save.opt.cine !== false); }
    self.cine = cine; function col(h) { var c = new T.Color(h); return [c.r, c.g, c.b]; }
    var WHITE = [1, 1, 1], ICE = col('#BFE0FF'), GOLD = col('#FFD27A'), EMBER = col('#FF8A3A'), VIOLET = col('#B9A0FF'), BLUE = col('#6FA0FF');

    // ------------------------------------------------------------------------------------------ fronts
    var fronts = [0, 1, 2].map(function () { return { on: false, x: 0, z: 0, r: 0, v: 0, w: 1, amp: 0, push: 0, k: 0, life: 1, t: 0, carry: 0, S: 1 }; }), lift = 0, liftTo = 0, liftSeed = 0;
    /** o: v speed, w width, amp swell in metres, push how hard things lean, k strength, life seconds, carry 1 to travel with the runner, col colour, x z offset */
    function front(o) {
      var f = null, i; for (i = 0; i < 3; i++) if (!fronts[i].on) { f = fronts[i]; break; } if (!f) { f = fronts[0]; for (i = 1; i < 3; i++) if (fronts[i].t / fronts[i].life > f.t / f.life) f = fronts[i]; }
      f.on = true; f.x = o.x || 0; f.z = o.z || 0; f.r = o.r || 0; f.v = o.v; f.w = o.w; f.amp = o.amp * (calm() ? 0.4 : 1); f.push = o.push || 0; f.k = o.k * (calm() ? 0.6 : 1); f.life = o.life; f.t = 0; f.carry = o.carry ? 1 : 0; f.S = land.id === 'globe' ? land.globe.S : 1;
      var c = W.uWc.value[fronts.indexOf(f)], h = o.col || WHITE; c.setRGB(h[0], h[1], h[2]); return f;
    }
    function moveFronts(sdt, mx, mz) {
      var g = land.id === 'globe', S = g ? land.globe.S : 1, Rs = g ? R0 / S : 0, small = g && Rs < 5000, any = 0, i, t = g ? land.globe.turn : 0, ct = Math.cos(t), st = Math.sin(t), x;
      for (i = 0; i < 3; i++) {
        var f = fronts[i], v = W.uWv.value[i], k = W.uWk.value[i]; if (!f.on) { k.w = 0; continue; }
        f.t += sdt; if (f.S !== S) { x = f.S / S; f.x *= x; f.z *= x; f.r *= x; f.S = S; } if (f.carry || small) f.x = f.z = 0; else { f.x -= mx; f.z -= mz; if (t) { x = f.x * ct + f.z * st; f.z = f.z * ct - f.x * st; f.x = x; } }
        f.r += f.v * sdt * (small ? Math.min(1, Rs * 1.9 / f.v) : 1); var q = f.t / f.life; if (q >= 1) { f.on = false; k.w = 0; continue; }
        var near = small ? Rs / 700 : 1, fade = (1 - smooth(0.55, 1, q)) * Math.min(1, f.t * 30); v.set(f.x, f.z, f.r, f.amp * near * fade * (small ? 1 : 1 - 0.55 * q)); k.set(Math.max(f.w * (small ? near * 1.3 : 1) * (1 + 1.5 * q), 0.5), f.v, f.push * (1 - 0.6 * q), f.k * fade); W.uWd.value[i].set(0, 1, 0); any = 1;
      }
      lift += (liftTo - lift) * (1 - Math.exp(-sdt * (liftTo > lift ? 1.6 : 2.4))); if (lift < 0.002 && !liftTo) lift = 0;
      W.uWo.value.set(any || lift || pitsOn ? 1 : 0, small ? Rs : 0, lift, liftSeed);
    }
    self.fronts = fronts; self.front = front;
    /** Has a front just gone past this point (metres from the runner)? People and birds use this. */
    self.passed = function (x, z) { for (var i = 0; i < 3; i++) { var f = fronts[i]; if (!f.on || !f.push) continue; var d = f.r - Math.hypot(x - f.x, z - f.z); if (d > -f.w && d < f.v * 0.9) return f.k; } return 0; };

    // ------------------------------------------------------------------------- the wall of air and dust on a front
    var wall = (function () {
      var n = 200, rows = 5, P = [], I = [], i, j; for (j = 0; j <= rows; j++) for (i = 0; i <= n; i++) P.push(i / n, j / rows, 0); for (j = 0; j < rows; j++) for (i = 0; i < n; i++) { var a = j * (n + 1) + i; I.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I);
      var U = K.waveOn({ uF: { value: new T.Vector4() }, uG: { value: new T.Vector4(0, 0, 0, 0) }, uA: { value: 0 }, uC1: { value: new T.Color() }, uC2: { value: new T.Color() }, uH: { value: land.hTex }, uFlat: land.U.uFlat, uP: land.U.uP, uT: fx.uT, uRel: K.rel, uFogR: land.U.uFogR, uAdd: { value: 0 } });
      var m = new T.Mesh(g, material({ uniforms: U,
        vertexShader: 'precision highp sampler2D; uniform sampler2D uH; uniform vec4 uF,uG; uniform vec2 uP; uniform float uFlat,uT; varying vec2 vU; varying float vD,vW; ' + K.REL + NOISE +
          'float hh(ivec2 i){ float h=texelFetch(uH,ivec2(i.x&511,i.y&511),0).r; return h>8.?8.+(h-8.)*uFlat:h; }\n' +
          'void main(){ float a=position.x*6.2831853, v=position.y; vec2 d=vec2(cos(a),sin(a)); float s=position.x*max(6.,floor(uF.z*.10)); float lump=.55+.75*mix(vn(vec2(s*2.,uT*1.3)),vn(vec2(0.,uT*1.3)),smoothstep(.96,1.,position.x)); vec2 p=uF.xy+d*(uF.z-v*v*uF.w*.55*lump); float g=uG.x; vW=0.; if(uG.y>.5+v*1e-9){ vec2 q=(p+uP)/16.; ivec2 i=ivec2(floor(q)); vec2 f=fract(q); g=mix(mix(hh(i),hh(i+ivec2(1,0)),f.x),mix(hh(i+ivec2(0,1)),hh(i+ivec2(1,1)),f.x),f.y); vW=1.-step(.2,g); g=max(g,0.); } else if(uG.z>v*1e-9) g-=dot(p,p)/(2.*uG.z); vec3 q3=vec3(p.x,g-3.+v*uF.w*lump*(1.+.5*vW),p.y); vD=length(q3); vU=vec2(position.x,v); gl_Position=projectionMatrix*viewMatrix*vec4(olSeen(q3,cameraPosition),1.); }',
        fragmentShader: 'precision highp float; varying vec2 vU; varying float vD,vW; uniform vec4 uF; uniform vec2 uFogR; uniform vec3 uC1,uC2; uniform float uA,uT,uAdd; ' + NOISE +
          'void main(){ float arc=max(8.,floor(uF.z*.22)); vec2 q=vec2(vU.x*arc,vU.y*2.6-uT*1.1); float n=vn(q)*.6+vn(q*2.3+uT*.7)*.4; if(vU.x>.94){ vec2 q2=q-vec2(arc,0.); n=mix(n,vn(q2)*.6+vn(q2*2.3+uT*.7)*.4,smoothstep(.94,1.,vU.x)); } float a=smoothstep(1.02,.10,vU.y+.62*(n-.42))*smoothstep(0.,.10,vU.y); a=min(1.,a*1.35+.5*exp(-vU.y*7.))*uA*(1.-smoothstep(uFogR.y*.6,uFogR.y*1.1,vD))*smoothstep(6.,60.,vD); vec3 c=mix(uC1,uC2,clamp(n*1.3-.25+.5*vU.y,0.,1.)); c=mix(c,vec3(1.),vW*.6)*(.72+.5*vU.y); c+=uC2*exp(-vU.y*9.)*.8*uAdd; gl_FragColor=vec4(c*a,a*(1.-.85*uAdd)); }' }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 3; scene.add(m);
      return { m: m, u: U, f: null, h: 0, a: 0 };
    })();
    /** The shell of squeezed air above it: a dome that opens and thins out. */
    var dome = (function () {
      var U = { uA: { value: 0 }, uC: { value: new T.Color('#fff') }, uT: fx.uT };
      var m = new T.Mesh(new T.SphereGeometry(1, 64, 24, 0, 2 * PI, 0, PI * 0.53), material({ uniforms: U, vertexShader: 'varying vec3 vN,vV,vL; void main(){ vL=position; vec4 w=modelMatrix*vec4(position,1.); vN=normalize(position); vV=cameraPosition-w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'precision highp float; varying vec3 vN,vV,vL; uniform float uA,uT; uniform vec3 uC; ' + NOISE + 'void main(){ float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),2.2); vec2 rn=normalize(vL.xz+1e-4); float n=vn(rn*9.+vec2(vL.y*7.-uT*2.,0.))*.6+vn(rn*31.+vec2(0.,vL.y*3.))*.4; float a=(f*.95+.06)*(.45+.8*n)*smoothstep(-.06,.10,vL.y)*uA; gl_FragColor=vec4(uC*a,a*.55); }' }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 3; scene.add(m); return { m: m, u: U, f: null, a: 0 };
    })();
    function raise(f, h, a, c1, c2, add, da) { // put the wall and the dome on a front
      wall.f = f; wall.h = h; wall.a = a * (calm() ? 0.55 : 1); wall.u.uC1.value.setRGB(c1[0], c1[1], c1[2]); wall.u.uC2.value.setRGB(c2[0], c2[1], c2[2]); wall.u.uAdd.value = add || 0; dome.f = f; dome.a = (da === undefined ? 0.9 : da) * (calm() ? 0.4 : 1); dome.u.uC.value.setRGB(c2[0], c2[1], c2[2]);
    }
    function moveWall() {
      var f = wall.f, g = land.id === 'globe', small = W.uWo.value.y > 0, q; wall.m.visible = !!(f && f.on && f.r > 4 && !small); dome.m.visible = !!(dome.f && dome.f.on && dome.f.t < 2.6 && dome.a > 0 && !small);
      if (wall.m.visible) { q = f.t / f.life; wall.u.uF.value.set(f.x, f.z, f.r, wall.h * (0.35 + 0.65 * smooth(0, 0.18, q)) * (1 - 0.4 * q)); wall.u.uA.value = wall.a * (1 - smooth(0.5, 1, q)); wall.u.uG.value.set(g ? Math.max(0, land.globe.here || 0) - 6 : 0, g ? 0 : 1, g ? R0 / land.globe.S : 0, 0); wall.u.uH.value = land.hTex; }
      if (dome.m.visible) { f = dome.f; q = f.t / 2.6; dome.m.position.set(f.x, Math.max(0, land.id === 'globe' ? land.globe.here || 0 : me.y) - 2, f.z); dome.m.scale.set(f.r, f.r * 0.8, f.r); dome.u.uA.value = dome.a * Math.pow(1 - q, 1.6); }
    }

    // a ball of light that opens in the sky
    var orb = (function () {
      var U = { uA: { value: 0 }, uC: { value: new T.Color('#fff') } }, m = new T.Mesh(new T.SphereGeometry(1, 48, 32), material({ uniforms: U, vertexShader: 'varying vec3 vN,vV; void main(){ vec4 w=modelMatrix*vec4(position,1.); vN=normalize(position); vV=cameraPosition-w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'precision highp float; varying vec3 vN,vV; uniform float uA; uniform vec3 uC; void main(){ float f=1.-abs(dot(normalize(vN),normalize(vV))); float a=(pow(f,3.)*1.1+pow(f,14.)*1.6+.05)*uA; gl_FragColor=vec4(mix(uC,vec3(1.),pow(f,8.))*a,a*.3); }' }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 4; scene.add(m); return { m: m, u: U, t: 9, life: 1, x: 0, y: 0, z: 0, a: 1, b: 2 };
    })();
    self.boom = function (x, y, z, r0, r1, life, c) { orb.x = x; orb.y = y; orb.z = z; orb.a = r0; orb.b = r1; orb.life = life; orb.t = 0; orb.u.uC.value.set(c); };
    function moveOrb(sdt, mx, mz) { orb.t += sdt; var q = orb.t / orb.life; orb.m.visible = q < 1; if (q >= 1) return; orb.x -= mx; orb.z -= mz; orb.m.position.set(orb.x, orb.y, orb.z); orb.m.scale.setScalar(lerp(orb.a, orb.b, ease(q))); orb.u.uA.value = (calm() ? 0.45 : 1) * Math.pow(1 - q, 1.4); }

    // ----------------------------------------------------------- light running in to the runner, or bursting out
    var rays = (function () {
      var n = 420, g = new T.InstancedBufferGeometry(), a = new Float32Array(n * 4), i; g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; for (i = 0; i < n * 4; i++) a[i] = Math.random(); g.setAttribute('aI', new T.InstancedBufferAttribute(a, 4));
      var U = { uK: { value: 0 }, uPh: { value: 0 }, uOut: { value: 0 }, uR: { value: 60 }, uC1: { value: new T.Color('#9CC4FF') }, uC2: { value: new T.Color('#FFFFFF') }, uO: { value: new T.Vector3() }, uW: { value: 1 }, uLow: { value: -0.05 } };
      var m = new T.Mesh(g, material({ uniforms: U, vertexShader: 'attribute vec4 aI; uniform float uK,uPh,uOut,uR,uW,uLow; uniform vec3 uO; varying float vA,vQ,vY; void main(){ if(aI.w>uK){ gl_Position=vec4(2.,2.,2.,1.); return; } float an=aI.x*6.2832, el=asin(mix(uLow,1.,aI.y*aI.y)); vec3 d=vec3(cos(an)*cos(el),sin(el),sin(an)*cos(el)); float t=fract(uPh*(.6+.8*aI.z)+aI.x*17.); float s=mix(1.-t,t*t,uOut); float r=uR*(s*s*.98+.02), l=uR*.30*(s*.8+.03); vec3 a=uO+d*r, b=uO+d*(r+l); vec4 A=viewMatrix*vec4(a,1.), B=viewMatrix*vec4(b,1.); vec4 p=mix(A,B,position.y); vec2 q=normalize(B.xy*A.z-A.xy*B.z+vec2(1e-5,0.)); p.xy+=vec2(-q.y,q.x)*position.x*(.012+.0022*-p.z)*(.6+aI.z)*uW; if(p.z>-.4){ gl_Position=vec4(2.,2.,2.,1.); return; } vQ=position.x; vY=position.y; vA=smoothstep(0.,.12,t)*smoothstep(1.,.86,t)*min(1.,uK*1.5); gl_Position=projectionMatrix*p; }', fragmentShader: 'precision highp float; varying float vA,vQ,vY; uniform vec3 uC1,uC2; void main(){ float a=vA*smoothstep(1.,.1,abs(vQ))*mix(1.,.0,vY); gl_FragColor=vec4(mix(uC2,uC1,vY)*a,a*.15); }' }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 8; scene.add(m); return { m: m, u: U, k: 0, to: 0, sp: 1 };
    })();

    // ------------------------------------------------------------------------------- a pillar into the sky
    var pillar = (function () {
      var U = { uA: { value: 0 }, uLo: { value: 0 }, uT: fx.uT, uC1: { value: new T.Color('#B9A0FF') }, uC2: { value: new T.Color('#FFFFFF') }, uW: { value: 1 } };
      var m = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 28, 24, true).translate(0, 0.5, 0), material({ uniforms: U, vertexShader: 'uniform float uLo,uW,uT; varying vec2 vU; varying vec3 vN,vV; void main(){ float y=pow(position.y,2.)*3600.; vU=vec2(uv.x,y); float w=uW*(.45+.55*smoothstep(0.,22.,y)+y*.0035)*(1.+.12*sin(y*.09-uT*14.)); vec3 p=vec3(position.x*w,max(y,uLo),position.z*w); vec4 q=modelMatrix*vec4(p,1.); vN=vec3(position.x,0.,position.z); vV=cameraPosition-q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }', fragmentShader: 'precision highp float; varying vec2 vU; varying vec3 vN,vV; uniform float uA,uLo,uT; uniform vec3 uC1,uC2; ' + NOISE + 'void main(){ float f=abs(dot(normalize(vN),normalize(vec3(vV.x,0.,vV.z)))); float n=vn(vec2(vU.x*22.,vU.y*.05-uT*9.))*.6+vn(vec2(vU.x*50.,vU.y*.18-uT*22.))*.4; float a=pow(f,1.3)*(.10+1.25*smoothstep(.35,.85,n)+.5*pow(f,14.))*uA*(.22+.78*smoothstep(1.,16.,vU.y))*smoothstep(uLo,uLo+30.,vU.y+30.*step(uLo,.5))*(1.-smoothstep(2200.,3500.,vU.y)); gl_FragColor=vec4(mix(uC1,uC2,pow(f,3.)*.8)*a,a*.25); }' }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 6; scene.add(m); return { m: m, u: U, t: 9, dur: 1 };
    })();

    // ---------------------------------------------------------------------------------- pits and hard landings
    // Real holes: the ground shader leaves them open, a bowl is drawn inside, and the runner can stand in them.
    var pits = [], pitsOn = 0, PA = 40, PR = 11, _p = {};
    for (var pi = 0; pi < 3; pi++) (function () {
      var n = (PA + 1) * (PR + 1), g = new T.BufferGeometry(), I = [], a, b; g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3), 3));
      for (b = 0; b < PR; b++) for (a = 0; a < PA; a++) { var q = b * (PA + 1) + a; I.push(q, q + 1, q + PA + 1, q + 1, q + PA + 2, q + PA + 1); } g.setIndex(I);
      var m = new T.Mesh(g, K.mat({ side: T.DoubleSide }, false, 0, true)); m.frustumCulled = false; m.visible = false; scene.add(m); pits.push({ on: false, x: 0, z: 0, r: 0, t: 0, m: m, deep: 0, base: 0, heat: 0 });
    })();
    function bowl(q, deep, r) { return q < 1 ? -deep * (1 - q * q) + deep * 0.34 * smooth(0.6, 1, q) : deep * 0.34 * Math.pow(1 - smooth(1, 1.55, q), 1.5); }
    /** How much a pit lowers or raises the ground here. */
    function dent(x, z) { var h = 0; for (var i = 0; i < 3; i++) { var p = pits[i]; if (!p.on) continue; var dx = land.wrap(x - p.x), dz = land.wrap(z - p.z), d = Math.sqrt(dx * dx + dz * dz) / p.r; if (d < 1.55) h += bowl(d, p.deep, p.r); } return h; }
    var ground0 = land.ground, probe0 = land.globe.probe; land.ground = function (x, z) { var h = ground0.call(land, x, z); return pitsOn ? h + dent(x, z) : h; };
    land.globe.probe = function (x, z, out, ghost) { probe0.call(land.globe, x, z, out, ghost); if (pitsOn && out.kind === 0) { out.g += dent(x, z); out.base = out.g; } return out; };
    function dig(r, deep, heat, x, z) {
      var p = pits[0], i, a, b; for (i = 1; i < 3; i++) if (!pits[i].on || (p.on && pits[i].t > p.t)) p = pits[i]; p.on = false; x = x === undefined ? me.x : x; z = z === undefined ? me.z : z;
      if (land.id === 'earth' || land.id === 'globe') deep = Math.min(deep, Math.max(0.5, land.ground(x, z) - 0.5)); /* stay above the sea, or the hole fills with it */ p.x = mod(x, SIZE); p.z = mod(z, SIZE); p.r = r; p.deep = deep; p.t = 0; p.heat = heat; var P = p.m.geometry.attributes.position, N = p.m.geometry.attributes.normal, Q = p.m.geometry.attributes.color, base = land.ground(x, z), rim = new Float32Array(PA + 1), dust = api.dust(), d = dust[1], lo = 0; p.base = base;
      for (a = 0; a <= PA; a++) { var t = a / PA * 2 * PI; rim[a] = a === PA ? rim[0] : land.ground(x + Math.cos(t) * r, z + Math.sin(t) * r); }
      for (b = 0; b <= PR; b++) for (a = 0; a <= PA; a++, lo++) {
        t = a / PA * 2 * PI; var q = b / PR * 1.55, rough = a % PA ? 1 + 0.07 * Math.sin(a * 2.4 + b) * (q > 0.5 ? 1 : 0) : 1, rr = r * q * rough, gx = Math.cos(t) * rr, gz = Math.sin(t) * rr, slope = q <= 1 ? lerp(base, rim[a], q) : land.ground(x + gx, z + gz), y = slope + bowl(q, deep, r) + (q > 1.45 ? -0.25 : 0.03); P.setXYZ(lo, gx, y - base, gz);
        var sl = q < 1 ? 2 * deep * q / r : -0.4 * (q < 1.5 ? 1 : 0), l = 1 / Math.sqrt(1 + sl * sl); N.setXYZ(lo, -Math.cos(t) * sl * l, l, -Math.sin(t) * sl * l); var k = q < 0.3 ? 0.10 : lerp(0.16, 0.62, smooth(0.3, 1, q)) * ((a * 7 + b * 3) % 5 === 0 ? 0.7 : 1); Q.setXYZ(lo, d[0] * k + heat * 0.9 * smooth(0.55, 0, q), d[1] * k + heat * 0.28 * smooth(0.45, 0, q), d[2] * k);
      }
      P.needsUpdate = N.needsUpdate = Q.needsUpdate = true; p.on = true; p.at = me.ahead; pitsOn = 1;
    }
    function movePits(sdt) {
      var i, n = 0; for (i = 0; i < 3; i++) {
        var p = pits[i], u = W.uPit.value[i]; if (!p.on) { p.m.visible = false; u.set(0, 0, 0, 0); continue; } p.t += sdt; var x = land.wrap(p.x - me.x), z = land.wrap(p.z - me.z), far = x * x + z * z; if ((p.t > 80 && far > 4e4) || p.t > 240 || (land.id === 'globe' && (land.globe.S > 1.5 || far > 4e6 || Math.abs(me.ahead - p.at) > 30 * OL.time.YEAR))) { p.on = false; p.m.visible = false; u.set(0, 0, 0, 0); continue; }
        n++; p.m.visible = far < 9e6; p.m.position.set(x, p.base, z); u.set(x, z, p.r * 0.985, 0);
      } pitsOn = n ? 1 : 0;
    }
    self.pits = pits;
    /** 0 on open ground, 1 when standing deep in a crater. */
    self.sunk = function () { return pitsOn && !me.air ? clamp(-dent(me.x, me.z) / 3.5, 0, 1) : 0; };
    self.clearPits = function () { pits.forEach(function (p) { p.on = false; p.m.visible = false; }); movePits(0); };

    /** Coming down hard. k is 0.3 for a good slam and about 1.6 for falling out of the sky. */
    self.impact = function (k) {
      var X = mod(me.x, SIZE), Z = mod(me.z, SIZE), d = api.dust(), i, a, s, soft = calm(), solid = !me.water && !me.soft && land.id !== 'well' && land.probe(me.x, me.z, _p, false).kind === 0 && !(land.id === 'globe' && land.globe.S > 1.5);
      say('impact', { k: k, water: me.water }); fx.shake(0.45 + 0.45 * k); fx.fovV -= 90 + 60 * k; fx.slow(0.05 + 0.07 * k, 0.12); fx.shock(0.6 * k, 0.5, 0.35); runner.hero(0.35 + 0.35 * k);
      front({ v: 170 + 330 * k, w: 10 + 26 * k, amp: me.water ? 0 : 0.8 + 4.5 * k * k, push: 0.5 + 0.5 * k, k: 0.35 + 0.35 * Math.min(k, 1.2), life: 1.2 + 2.2 * k, col: me.water ? ICE : WHITE });
      if (k > 0.55) raise(fronts.filter(function (f) { return f.on && f.t === 0; })[0], (me.water ? 26 : 10) + 26 * k, 0.75, d[1], d[2], 0, 0.5 * k);
      fx.ring(X, me.y + 0.14, Z, 0.5, 12 + 26 * k, 0.7, 2 + 2 * k, d[2], 0.95, 0, 0, 0);
      if (solid) { dig(2.4 + 11 * k * k + 3 * k, 0.7 + 3.4 * k * k + 0.7 * k, k > 1 ? 0.5 : 0); me.y = Math.max(land.ground(me.x, me.z), land.id === 'globe' ? -99 : 0); } else if (!me.water) fx.ring(X, me.y + 0.14, Z, 1, 9 + 16 * k, 2.6, 1, [0.06, 0.05, 0.09], 0.85, 0, 0, 1);
      for (i = 0; i < (24 + 70 * k) * fx.lite; i++) { a = Math.random() * 2 * PI; s = rnd(4, 14 + 34 * k); api.puff(me.x, me.y + 0.4, me.z, Math.cos(a) * s, rnd(3, 10 + 26 * k), Math.sin(a) * s, rnd(0.9, 1.6 + k), rnd(0.3, 0.9 + 0.9 * k), d[i % 3], 0, me.water ? 17 : 9, 0); }
      if (!me.water) api.chunks(me.x, me.y + 0.4, me.z, [d[1], d[0], col('#5A4A44')], 12 + 34 * k, 0.55 + 0.9 * k, 10 + 26 * k);
      if (!soft && k > 0.9) shot({ dist: 17, pitch: 0.34, fov: 70, in: 0.25, hold: 0.7, out: 1.1 });
    };

    // --------------------------------------------------------------------------------------- camera moves
    var sh = null; self.w = 0;
    function shot(o) { if (!cine() || cam.look > 0) return; sh = o; o.t = 0; o.w0 = self.w; }
    self.shot = shot;
    /** Where the camera should be pulled towards, or null. w: how strongly. */
    self.view = function (rdt) {
      if (!sh) { self.w = 0; return null; } if (cam.look > 0 || !cine()) sh.cancel = true; sh.t += rdt; var o = sh, w = o.t < o.in ? smooth(0, o.in, o.t) : o.t < o.in + o.hold ? 1 : 1 - smooth(0, o.out, o.t - o.in - o.hold); if (o.cancel) w = Math.max(0, self.w - rdt * 4);
      if (o.t < o.in) w = Math.max(w, o.w0 * (1 - o.t / o.in)); self.w = w; if ((o.t > o.in + 0.05 || o.cancel) && w <= 0.001) { sh = null; self.w = 0; return null; } o.w = w; return o;
    };
    self.cut = function (sec) { if (sh) { sh.hold = 0; sh.in = Math.min(sh.in, sh.t - 1e-4); sh.t = sh.in; sh.out = sec; } };

    // -------------------------------------------------------------------------------- what stays in the sky
    var hole = { r: 0, to: 0, k: 0, t: 99, stay: 1 }, arc = { p: 0, a: 0, t: 99, x: 0, z: -1 }, spec = { a: 0, th: 0, to: 0, w: 0.7, t: 99 }, tone = { a: 0, to: 0, c: new T.Color(), rate: 2 }, aur = { a: 0, to: 0 };
    function openSky(r, stay) { sky.uHole.value.x = sky.uP.value.x; sky.uHole.value.y = sky.uP.value.y; hole.r = 0.05; hole.to = r; hole.k = 1; hole.t = 0; hole.stay = stay; }
    // The colours of the whole world for a while: sky, horizon, sun and shade.
    var mood = { to: 0, rate: 1 }; function feel(top, hor, sun, amb, stars, k, rate) { var M = land.mood; if (top) { M.top.set(top); M.hor.set(hor); M.sun.set(sun); M.amb.set(amb); M.stars = stars; } mood.to = k * (calm() ? 0.6 : 1); mood.rate = rate; }
    self.feel = feel;
    function glow(h, a, rate) { tone.c.set(h); tone.to = a; tone.rate = rate || 2; }
    self.glow = glow; self.openSky = openSky; self.aurora = function (a, now) { aur.to = a; if (now) aur.a = a; };
    function moveSky(sdt, rdt) {
      var M = land.mood; M.k += (mood.to - M.k) * (1 - Math.exp(-rdt * mood.rate)); if (M.k < 0.003 && !mood.to) M.k = 0;
      hole.t += rdt; if (hole.k > 0) { hole.r += (hole.to - hole.r) * (1 - Math.exp(-sdt * 1.5)); hole.k = 1 - smooth(hole.stay * 0.5, hole.stay, hole.t); } sky.uHole.value.z = hole.r; sky.uHole.value.w = hole.k;
      if (arc.a > 0) { arc.t += rdt; arc.p = Math.min(1.02, arc.t / 1.5); arc.a = 1 - smooth(14, 26, arc.t); if (land.id === 'globe' && land.globe.turn) { var c = Math.cos(land.globe.turn), s = Math.sin(land.globe.turn), x = arc.x * c + arc.z * s; arc.z = arc.z * c - arc.x * s; arc.x = x; } } sky.uArc.value.set(arc.x, arc.z, arc.p, arc.a * (me.beyond ? 0 : 1 - smooth(C * 0.004, C * 0.02, me.v)));
      if (spec.a > 0) { spec.t += rdt; spec.th += (spec.to - spec.th) * (1 - Math.exp(-sdt * 0.62)); spec.a = Math.max(0, spec.a - rdt * (spec.t > 2.2 ? 0.14 : 0.1)); } sky.uSpec.value.set(spec.th, spec.w, spec.a * (1 - fx.drain) * (me.beyond ? 0 : 1), 0);
      tone.a += (tone.to - tone.a) * (1 - Math.exp(-rdt * tone.rate)); if (tone.a < 0.004 && !tone.to) tone.a = 0; sky.uTone.value.set(tone.c.r, tone.c.g, tone.c.b, tone.a);
      aur.a += (aur.to - aur.a) * (1 - Math.exp(-rdt * 0.6)); if (aur.a < 0.004 && !aur.to) aur.a = 0; sky.uAur.value.set(aur.a, (fx.real * 0.012) % 50);
    }

    // ---------------------------------------------------------------------------------------- the barriers
    var bars = OL.BARRIERS.map(function (b, i) { return { id: b.id, name: b.name, from: b.from, at: b.at, n: i + 1, done: false, last: -99 }; }), pending = null, hushT = 0, HUSH = 0.27, last = 0;
    self.bars = bars;
    /** Speeds set from outside (menus, tests, journeys) do not count as crossing anything. */
    self.sync = function () { var v = me.v; me.open = false; bars.forEach(function (b) { var at = b.at(land.def); b.done = !!at && v >= at; }); last = v; self.b = self.hush = 0; pending = null; };
    self.stopAll = function () { pending = null; hushT = 0; self.hush = 0; sh = null; liftTo = lift = 0; self.b = 0; tone.to = 0; mood.to = 0; mood.rate = 3; fronts.forEach(function (f) { f.on = false; }); pillar.t = 9; rays.to = 0; };
    self.barriers = function (rdt) {
      var v = me.v, i, best = null, b = 0;
      for (i = 0; i < bars.length; i++) {
        var q = bars[i], at = q.at(land.def); if (!at) { q.done = true; continue; } if (v < at * 0.62) q.done = false; if (q.done || me.beyond) continue;
        if (v >= at) { q.done = true; if (last >= at * 0.3 && last < at && !me.lb) cross(q, v); continue; }
        if (v > at * q.from && !best) { best = q; b = Math.log(v / (at * q.from)) / Math.log(1 / q.from); }
      }
      last = v; if (!me.accel || me.lb || me.trip) b = 0; if (pending) b = 1; if (b > 0 && best) self.bar = best.n;
      self.b += (b - self.b) * (1 - Math.exp(-rdt * (b > self.b ? 9 : 7))); if (self.b < 0.004) self.b = 0;
      if (pending) { hushT -= rdt; if (hushT <= 0) { var p = pending; pending = null; self.hush = 0; strike(p.q, p.k); } }
    };
    function tell(q, phase, k) { say(q.id === 'sound' ? 'soundBarrier' : 'barrier', { id: q.id, phase: phase, k: k }); }
    function cross(q, v) {
      var showing = self.star.phase === 'burst' && self.star.t < 8, k = showing || fx.real - q.last < 45 ? 0.45 : 1; if (!showing) q.last = fx.real; pending = { q: q, k: k }; hushT = k < 1 ? 0.09 : HUSH; self.hush = k; if (q.id === 'sound') me.boomed = me.choked = true; tell(q, 'hush', k);
    }
    /** How fast the game's own time should run right now. */
    self.time = function () { return (self.hush ? (calm() ? 0.35 : 0.035) : 1) * self.star.time() * self.ages.time() * self.doors.time(); };

    var HIT = {
      // The wall of air. White, hard and dry: a ring of cloud and dust that flattens everything on its way to the horizon.
      sound: function (k) {
        var d = api.dust(), i, a, s, f = front({ v: 760, w: 58, amp: 13 * k, push: 1.35 * k, k: 0.55 + 0.45 * k, life: 5.6, col: [0.75, 0.75, 0.80] }); raise(f, 105 * k + 12, 1.1, [d[1][0] * 0.7 + 0.2, d[1][1] * 0.7 + 0.2, d[1][2] * 0.7 + 0.2], WHITE, 0, 1.1); openSky(4.8, 70); fx.doFlash(0.6 * k);
        fx.ring(mod(me.x, SIZE), me.y + 1.1, mod(me.z, SIZE), 0.6, 14, 0.5, 1.1, WHITE, 0.95, 1, 0, 0);
        for (i = 0; i < 130 * fx.lite; i++) { a = Math.random() * 2 * PI; s = rnd(20, 90); api.puff(me.x, me.y + 0.3, me.z, Math.cos(a) * s, rnd(2, 16), Math.sin(a) * s, rnd(0.8, 1.7), rnd(0.4, 1.7), d[i % 3], 0, 4, 0); }
        glow('#FFFFFF', 0.35, 30); later(0.12, function () { glow('#FFFFFF', 0, 1.6); }); shot({ dist: 46 * (0.5 + 0.5 * k), pitch: 0.25, fov: 74, in: 0.36, hold: 1.5, out: 1.5 });
      },
      // Falling round the world. Gold and silent: everything loose floats, and a line of light goes over the horizon and comes back from behind.
      orbit: function (k) {
        var i, f = front({ v: 1500, w: 90, amp: 9 * k, push: 0.25, k: 0.75 * k + 0.2, life: 4, carry: 1, col: [1.0, 0.62, 0.20] }); raise(f, 20, 0.5, EMBER, GOLD, 1, 0.55); liftTo = 5.5 * k; liftSeed = Math.random() * 40; later(2.6, function () { liftTo = 0; });
        arc.x = -Math.sin(me.yaw); arc.z = -Math.cos(me.yaw); arc.t = 0; arc.p = 0; arc.a = 1; openSky(3.4, 40); fx.doFlash(0.28 * k); glow('#FFB45A', 0.5, 14); later(0.5, function () { glow('#FFC98A', 0, 0.8); }); feel('#081A58', '#7FA6E0', '#FFDCA0', '#7C88C0', 0.6, 0.92, 6); later(11, function () { if (land.mood.stars === 0.6) feel(0, 0, 0, 0, 0, 0, 0.35); });
        for (i = 0; i < 110 * fx.lite; i++) api.ride(rnd(-26, 26), rnd(0.1, 6), rnd(-70, 6), rnd(-1.5, 1.5), rnd(1.5, 7), rnd(-3, 9), rnd(1.6, 3.2), rnd(0.05, 0.34), i % 3 ? GOLD : EMBER, 0.75, -0.6, i % 2 ? 0 : 2);
        if (k === 1) fx.slow(1.5, 0.5);
        shot({ dist: 13, pitch: -0.05, yaw: 0.5, fov: 88, in: 0.5, hold: 1.5, out: 1.4 });
      },
      // The rope snaps. Violet: a column of light from the runner straight up, the ground torn into the air, and stars by day.
      escape: function (k) {
        var i, f = front({ v: 2100, w: 80, amp: 13 * k, push: 1.1 * k, k: 0.95 * k, life: 3.4, carry: 1, col: [0.55, 0.38, 1.0] }); raise(f, 90 * k + 10, 0.8, VIOLET, WHITE, 1, 1.2); pillar.t = 0; pillar.dur = 3.1; later(0.02, function () { liftTo = 12 * k; }); later(1.2, function () { liftTo = 0; }); openSky(4.2, 45); fx.doFlash(0.5 * k);
        api.chunks(me.x, me.y, me.z, [col('#4A3E5A'), col('#8A7AA8'), col('#2A2440')], 90 * k * fx.lite + 14, 9, 60); for (i = 0; i < 90 * fx.lite; i++) api.ride(rnd(-9, 9), rnd(0, 2), rnd(-14, 3), rnd(-3, 3), rnd(30, 120), rnd(-4, 4), rnd(0.8, 1.9), rnd(0.10, 0.5), i % 3 ? VIOLET : WHITE, 0.8, 0, 1, 1);
        glow('#B9A0FF', 0.5, 16); later(0.4, function () { glow('#B9A0FF', 0, 1.4); }); feel('#07041C', '#6A48C8', '#E6DBFF', '#6A5CB0', 1, 0.94, 12); later(12, function () { if (land.mood.stars === 1) feel(0, 0, 0, 0, 0, 0, 0.35); }); shot({ dist: 11, pitch: -0.5, fov: 100, in: 0.28, hold: 1.5, out: 1.6 });
      },
      // The stars let go. Ice blue ahead and red behind, the way their light really shifts: every star is drawn out into a line at once.
      tenth: function (k) {
        var i, RED = col('#FF5A3A'), f = front({ v: 3400, w: 130, amp: 16 * k, push: 0.7, k: 0.9 * k, life: 3.2, carry: 1, col: [0.30, 0.62, 1.0] }); raise(f, 60, 0.6, BLUE, WHITE, 1, 0.9); later(0.2, function () { front({ v: 3000, w: 150, amp: 0, push: 0, k: 0.8 * k, life: 3.4, carry: 1, col: [1.0, 0.20, 0.12] }); });
        spec.a = 1.35 * (calm() ? 0.5 : 1); spec.th = 0.03; spec.to = 3.8; spec.w = 1.3; spec.t = 0; fx.doFlash(0.45 * k); fx.fovV += 160;
        for (i = 0; i < 150 * fx.lite; i++) { var a = Math.random() * 2 * PI, r = rnd(1, 7); api.ride(Math.cos(a) * r, 1.2 + Math.sin(a) * r, rnd(-60, -8), Math.cos(a) * rnd(6, 26), Math.sin(a) * rnd(6, 26), rnd(20, 90), rnd(0.7, 1.5), rnd(0.07, 0.2), i % 4 ? i % 2 ? ICE : WHITE : RED, 0.9, 0, 1, 1.3); }
        glow('#5B8CFF', 0.75, 18); later(0.5, function () { glow('#3A4FC8', 0.2, 0.9); }); later(8, function () { glow('#3A4FC8', 0, 0.4); }); shot({ dist: 24, pitch: 0.30, fov: 112, in: 0.3, hold: 1.4, out: 1.6 });
      }
    };
    function strike(q, k) {
      if (api.hit) api.hit(q.id); tell(q, 'hit', k); fx.shake(0.95 * k); fx.shock(1.5 * k, 0.5, 0.45); fx.fovV += 170 * k; fx.slow(0.2 * k, 0.45); runner.sqV -= 4; HIT[q.id](k); self.b = 0; self.busy = k === 1 ? 3.2 : 1.2; api.title(q.name, k, L.plainSpeed(Math.round(q.at(land.def))));
      if (api.play()) api.play().note(q.id === 'tenth' ? 'norainbow' : 'fronts');
    }
    self.strike = function (id, k) { bars.forEach(function (b) { if (b.id === id) { b.done = true; cross(b, me.v); if (k) pending.k = k; } }); };

    // things to do a moment later, on the game's own clock, so that pausing and slow motion keep them in step
    var todo = []; function later(sec, fn) { todo.push({ t: sec, fn: fn }); } self.later = later;
    function runTodo(dt) { for (var i = todo.length - 1; i >= 0; i--) if ((todo[i].t -= dt) <= 0) { var f = todo[i].fn; todo.splice(i, 1); f(); } }

    // ------------------------------------------------------------------------------------ breaking light
    // charge: jump is held at 99.99%. Then drain, hold, the foot comes down, the world cracks, and all of it falls away.
    var crk = { r: 0, k: 0, x: 0, z: 0, sky: 0, skyK: 0, out: 0, t: -1 }, light = { t: -1, beats: 0, next: 0 };
    self.light = function (phase) {
      if (phase === 'drain') { shot({ dist: 3.1, pitch: 0.03, yaw: 1.05, fov: 38, eye: 0.42, in: 1.6, hold: 9, out: 0.5 }); self.busy = 9; say('lightBarrier', { phase: 'drain' }); }
      else if (phase === 'foot') { // the touch that breaks the world
        crk.r = 1; crk.k = 1; crk.x = crk.z = 0; crk.sky = 0; crk.skyK = 1; crk.out = 0; crk.t = 0; say('lightBarrier', { phase: 'foot' }); fx.shake(0.35); shot({ dist: 58, pitch: 0.46, fov: 74, in: 0.75, hold: 9, out: 0.4 });
      } else if (phase === 'break') { say('lightBarrier', { phase: 'break' }); }
      else if (phase === 'again') { crk.t = -1; crk.k = crk.out = crk.sky = 0; light.t = -1; self.charge = 0; rays.to = rays.k = 0; }
      else if (phase === 'beyond') {
        light.t = 0; light.beats = 0; crk.t = 99; crk.sky = 1.2; crk.out = 1; crk.k = 1; self.cut(0.22); self.busy = 5; api.title('Faster than light', 1); front({ v: 3600, w: 150, amp: 46, push: 1.3, k: 1, life: 3.6, carry: 1, col: [1, 1, 1] }); raise(fronts.filter(function (f) { return f.on && f.t === 0; })[0], 120, 0.9, WHITE, WHITE, 1, 1.3); rays.u.uOut.value = 1; rays.u.uC1.value.set('#FFFFFF'); rays.u.uR.value = 420; rays.k = 1; rays.to = 0; rays.sp = 1.1; shardsUp();
      }
    };
    // pieces of the sky, turning slowly as you run between them
    var plates = (function () {
      var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([-1, -0.7, 0, 1.1, -0.35, 0, 0.1, 1.1, 0], 3)); g.setAttribute('normal', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); var n = 90, a = new Float32Array(n * 4), i; for (i = 0; i < n * 4; i++) a[i] = Math.random(); var q = new T.InstancedBufferGeometry(); q.attributes.position = g.attributes.position; q.setAttribute('aI', new T.InstancedBufferAttribute(a, 4)); q.instanceCount = n;
      var U = { uK: { value: 0 }, uTm: { value: 0 }, uPh: { value: new T.Vector2() } }, m = new T.Mesh(q, new T.ShaderMaterial({ uniforms: U, side: T.DoubleSide, vertexShader: 'attribute vec4 aI; uniform float uK,uTm; uniform vec2 uPh; varying float vL,vE; varying vec3 vB; void main(){ float s=mix(7.,110.,aI.w*aI.w*aI.w); vec3 c=vec3(mod(aI.x*1600.-uPh.x,1600.)-800.,18.+aI.y*330.+s-uTm*uTm*(1.+3.*aI.z)*.6,mod(aI.z*1600.-uPh.y,1600.)-800.); float an=uTm*(.25+aI.x*.7)+aI.y*6.3, b=uTm*(.2+aI.z*.5)+aI.x*6.3; vec3 p=position*s*uK*smoothstep(-20.,30.,c.y); p=vec3(p.x*cos(an)-p.y*sin(an),p.x*sin(an)+p.y*cos(an),0.); p=vec3(p.x*cos(b),p.y,p.x*sin(b)); vL=.35+.65*abs(cos(b+an)); vB=vec3(equal(ivec3(gl_VertexID),ivec3(0,1,2))); gl_Position=projectionMatrix*viewMatrix*vec4(p+c,1.); }', fragmentShader: 'precision highp float; varying float vL; varying vec3 vB; void main(){ vec3 w=fwidth(vB); float e=min(min(vB.x/w.x,vB.y/w.y),vB.z/w.z); gl_FragColor=vec4(mix(vec3(.02),vec3(vL),smoothstep(1.,2.4,e)),1.); }' }));
      m.frustumCulled = false; m.visible = false; scene.add(m); return { m: m, u: U, t: -1 };
    })();
    function shardsUp() { plates.t = 0; }
    function moveLight(sdt, rdt, mx, mz) {
      var near = me.holdJ > 0 && me.near && !me.lb, c = near ? clamp(me.holdJ / 1.5, 0, 1) : me.lb === 1 ? 1 : 0; self.charge += (c - self.charge) * (1 - Math.exp(-rdt * (c > self.charge ? 14 : 5))); if (self.charge < 0.004) self.charge = 0;
      if (self.charge > 0 && !me.beyond) { rays.u.uOut.value = 0; rays.to = calm() ? 0.3 * self.charge : 0.15 + 0.85 * self.charge; rays.sp = 0.7 + 1.5 * self.charge + (me.lb === 1 ? 1.2 : 0); rays.u.uR.value = 170; rays.u.uC1.value.set('#7FB0FF'); if (me.lb < 2) glow('#04060F', 0.75 * self.charge, 6); } else if (!me.beyond && rays.to && !me.lb) { rays.to = 0; glow('#04060F', 0, 3); }
      if (me.lb === 2) { rays.to = 0; rays.k = Math.max(0, rays.k - rdt * 6); }
      if (crk.t >= 0) {
        crk.t += rdt; if (crk.t < 90) { var t = crk.t; crk.r = 1.5 + 5200 * Math.pow(clamp(t / 0.85, 0, 1), 3.2); crk.sky = smooth(0.5, 1.05, t) * 1.15; crk.k = 1; }
        else { light.t += rdt; crk.x -= mx; crk.z -= mz; crk.k = Math.max(0, 1 - light.t / 1.4); crk.out = 1 - smooth(0.05, 2.1, light.t); if (light.t > 2.4 || !me.beyond) { crk.t = -1; crk.k = crk.out = crk.sky = 0; } }
      }
      land.U.uCrk.value.set(crk.r, crk.k * (calm() ? 0.7 : 1), crk.x, crk.z); sky.uSkyC.value.set(crk.sky, crk.sky > 0 ? Math.max(crk.k, crk.out > 0 ? 0.3 : 0) : 0, crk.out, 0);
      // past light the land beats with the music for the first bars
      if (light.t >= 0 && me.beyond) { var bt = api.beat(); if (light.t > 2.2 && light.beats < 16 && bt && bt.phase < 0.25 && fx.real > light.next) { light.next = fx.real + 0.22; if (light.beats++ % 2 === 0) front({ v: 2600, w: 70, amp: light.beats === 1 ? 34 : 13, push: 0.5, k: light.beats === 1 ? 0.8 : 0.35, life: 1.9, carry: 1, col: WHITE }); if (light.beats === 1) { shot({ dist: 30, pitch: 0.2, fov: 104, in: 0.16, hold: 0.9, out: 1.6 }); fx.shake(0.7); fx.fovV += 150; fx.shock(1.2, 0.5, 0.45); } } } else if (!me.beyond && crk.t < 0) light.t = -1;
      if (plates.t >= 0) { plates.t += sdt; plates.u.uTm.value = plates.t; plates.u.uPh.value.x += mx * 0.4; plates.u.uPh.value.y += mz * 0.4; plates.u.uK.value = smooth(0, 0.25, plates.t) * (1 - smooth(11, 15, plates.t)); if (plates.t > 15 || !me.beyond) plates.t = -1; } plates.m.visible = plates.t >= 0 && land.id !== 'globe';
    }

    // ------------------------------------------------------------------------------------------ every frame
    /** After the runner has moved, before the camera. mx, mz: metres moved over the ground on screen. */
    var cold = null;
    self.frame = function (dt, sdt, mx, mz) {
      runTodo(sdt); if (self.busy > 0) self.busy -= dt; self.star.frame(dt, sdt, mx, mz); self.ages.frame(dt, sdt); self.marks.frame(sdt, mx, mz, api.running()); self.beasts.frame(dt, sdt); self.doors.frame(dt); self.well.frame(dt, sdt); moveOrb(sdt, mx, mz); moveFronts(sdt, mx, mz); movePits(sdt); moveWall(); moveSky(sdt, dt); moveLight(sdt, dt, mx, mz);
      rays.k += (rays.to - rays.k) * (1 - Math.exp(-dt * (rays.to > rays.k ? 6 : 2.2))); rays.m.visible = rays.k > 0.01; if (rays.m.visible) { rays.u.uK.value = rays.k; rays.u.uPh.value = (rays.u.uPh.value + dt * rays.sp) % 1000; rays.u.uO.value.set(0, me.y + 1.1, 0); }
      if (pillar.t < pillar.dur) { pillar.t += sdt; var q = pillar.t / pillar.dur; pillar.m.visible = true; pillar.m.position.set(0, me.y - 1, 0); pillar.u.uA.value = (calm() ? 0.5 : 0.95) * smooth(0, 0.03, q) * (1 - smooth(0.7, 1, q)); pillar.u.uW.value = 1.5 + 5 * Math.pow(q, 0.5); pillar.u.uLo.value = 3400 * Math.pow(smooth(0.42, 1, q), 2); } else pillar.m.visible = false;
      // everything is drawn once, unseen, on the title screen, so that nothing has to be prepared at the big moment
      if (cold === null) cold = [wall.m, dome.m, rays.m, pillar.m, plates.m, orb.m, pits[0].m, pits[1].m, pits[2].m].concat(self.star.meshes, self.marks.meshes, api.cold || []); if (cold.length) { var first = cold.pop(); if (!first.visible) first.visible = true; }
      // the air itself: more and more of it, right in front
      if (self.b > 0.05 && !me.air && me.w > 20) { var b = self.b, i, n = b * b * 70 * sdt * fx.lite + Math.random(), d = api.dust(), hot = self.bar === 2 ? EMBER : self.bar === 3 ? VIOLET : self.bar === 4 ? BLUE : null; for (i = 1; i < n; i++) api.ride(rnd(-5, 5), 0.1, rnd(-16, 2), rnd(-3, 3), rnd(2, 6 + 9 * b), rnd(2, 14), rnd(0.35, 0.8), rnd(0.04, 0.16), hot && i % 2 ? hot : d[i % 3], hot ? 0.6 : 0, 14, 2); if (!calm()) fx.trauma = Math.max(fx.trauma, 0.42 * b * b); }
      if (self.b > 0 && self.bar === 2) glow('#FF7A2A', 0.5 * self.b, 8); else if (self.b > 0 && self.bar === 3) glow('#2A1A66', 0.5 * self.b, 8); else if (self.b > 0 && self.bar === 4) glow('#0A1450', 0.6 * self.b, 6); else if (self.b > 0 && self.bar === 1) glow('#FFFFFF', 0.16 * self.b, 6); else if (tone.to && !todo.length && !self.b && !me.lb && !self.charge && self.held !== true) tone.to = 0;
    };
    /** Squeeze the vapour bowl in front of the runner: bigger, brighter and in the colour of what is coming. */
    var PRESS = [null, ['#FFFFFF', '#FFFFFF', 0], ['#FFF0C0', '#FF7A1A', 0.55], ['#FFFFFF', '#9A7BFF', 0.6], ['#FFFFFF', '#4F8BFF', 0.7]].map(function (p) { return p && [new T.Color(p[0]), new T.Color(p[1]), p[2]]; });
    self.press = function (bow, on) {
      var b = on ? self.b : 0; if (b < 0.02) return; var u = bow.u, p = PRESS[self.bar], q = 1 + 1.5 * b * b; if (!p) return; bow.m.visible = true; u.uA.value = Math.max(u.uA.value, b * 1.15); u.uSc.value.set(1.2 * q, 1.25 * q, 2.6 + 1.6 * b); u.uPos.value.set(0, 1.1, -1.9 - 0.7 * b); u.uTr.value = Math.max(u.uTr.value, (calm() ? 0.3 : 1.6) * b); u.uC1.value.lerp(p[0], b); u.uC2.value.lerp(p[1], b); u.uAdd.value = lerp(u.uAdd.value, p[2], b);
    };
    self.star = OL.Star(api, self); self.ages = OL.Ages(api, self); self.marks = OL.Marks(api); self.beasts = OL.Beasts(api, self); self.doors = OL.Doors(api, self); self.well = OL.Well(api, self);
    /** Light bursting out of the runner in every direction. */
    self.burst = function () { rays.u.uOut.value = 1; rays.u.uC1.value.set('#FFE2A0'); rays.u.uR.value = 620; rays.k = 1; rays.to = 0; rays.sp = 0.9; spec.a = calm() ? 0.6 : 1.6; spec.th = 0.03; spec.to = 3.8; spec.w = 1.8; spec.t = 0; self.boom(0, me.y + 1, 0, 1, 900, 3.2, '#FFE9B8'); front({ v: 160, w: 60, amp: 0, push: 0, k: 1, life: 4, carry: 1, col: [1, 0.85, 0.55] }); };
    return self;
  };
})();
