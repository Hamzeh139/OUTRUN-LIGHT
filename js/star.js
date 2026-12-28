/* Outrun Light: the falling star. Now and then a mountain on fire comes down over Kinetic Island.

   far     a new star, bright enough for daylight, that grows
   near    a burning rock, sinking slowly over one place. Run at it, jump, and jump again in the air: the game does the aiming
   fly     up through the sky, the last stretch in slow motion. Braking or slamming lets go
   freeze  stillness, then light racing through the rock
   burst   pieces streak to the horizon, and northern lights stay behind
   shower  nobody came: it breaks up high above, and falls as shooting stars

   Nothing depends on it. It never touches the ground, and it never asks twice. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var K = OL.kit, clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, R = 260;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function mod(a, n) { return ((a % n) + n) % n; }
  var NOISE = 'float h3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); } float n3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }\n';
  var LIT = { transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor };
  function shader(o) { for (var k in LIT) if (o[k] === undefined) o[k] = LIT[k]; return new T.ShaderMaterial(o); }

  OL.Star = function (api, epic) {
    var me = api.me, land = api.land, fx = api.fx, scene = api.scene, say = api.say, SIZE = land.size, NEED = 600, FAR = 42, NEAR = 58;
    var self = { phase: '', t: 0, heat: 0, need: NEED, next: 260, seen: 0, x: 0, y: 0, z: 0, D: 1e9, flat: 1e9 }, s = { fx: 0, fz: 0, az: 0, far: FAR, hit: new T.Vector3(), ck: 0, boom: -1, kind: 0 };

    // ------------------------------------------------------------------------------------------- the rock
    var rock = (function () {
      var g = new T.IcosahedronGeometry(1, 15), p = g.attributes.position, v = new T.Vector3(), i; function h(x, y, z) { var a = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return a - Math.floor(a); }
      function n(x, y, z) { var i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c); return lerp(lerp(lerp(h(i, j, k), h(i + 1, j, k), a), lerp(h(i, j + 1, k), h(i + 1, j + 1, k), a), b), lerp(lerp(h(i, j, k + 1), h(i + 1, j, k + 1), a), lerp(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), a), b), c); }
      for (i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); var x = v.x, y = v.y, z = v.z, r = 0.72 + 0.42 * n(x * 1.3 + 5, y * 1.3 + 2, z * 1.3 + 9) + 0.22 * Math.abs(n(x * 3.1 + 1, y * 3.1 + 7, z * 3.1 + 3) * 2 - 1) + 0.09 * n(x * 7.7, y * 7.7 + 4, z * 7.7); p.setXYZ(i, x * r, y * r * 0.92, z * r); }
      var U = { uT: fx.uT, uCk: { value: 0 }, uHit: { value: new T.Vector3(0, -1, 0) }, uFall: { value: new T.Vector3(0, -1, 0) }, uSun: land.U.uSun, uFogC: land.U.uFogC, uHaze: { value: 0 } };
      var m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec3 vL,vW; void main(){ vL=position; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: 'precision highp float; varying vec3 vL,vW; uniform float uT,uCk,uHaze; uniform vec3 uHit,uFall,uFogC; ' + NOISE +
          'void main(){ vec3 n=normalize(cross(dFdx(vW),dFdy(vW))); vec3 V=normalize(cameraPosition-vW); if(dot(n,V)<0.) n=-n; vec3 d=normalize(vL); float a=n3(vL*3.2),b=n3(vL*8.5+4.),c=n3(vL*21.); float vein=pow(1.-abs(2.*mix(a,b,.42)-1.),9.)*(.6+.6*c); float front=smoothstep(-.35,.95,dot(d,uFall)); float pulse=.75+.25*sin(uT*2.3+a*9.);\n' +
          ' vec3 col=mix(vec3(.030,.020,.026),vec3(.12,.070,.062),b)*(.35+1.1*max(0.,dot(n,normalize(vec3(.3,.8,.4))))); col+=mix(vec3(1.,.20,.03),vec3(1.,.72,.25),vein)*vein*1.9*pulse; float melt=pow(front,2.6)*(.62+.6*n3(vL*2.6-uFall*uT*.5)); col+=mix(vec3(1.,.17,.02),vec3(1.,.84,.45),smoothstep(.35,1.05,melt))*melt*1.35; float rim=pow(1.-max(0.,dot(n,V)),3.); col+=vec3(1.,.36,.10)*rim*.9;\n' +
          ' float r=acos(clamp(dot(d,normalize(uHit)),-1.,1.))/3.1416, go=uCk*1.15; if(go>r*.0001+.002){ float e=min(abs(n3(vL*4.1+9.)-.5),abs(n3(vL*7.3+2.)-.5)*1.4); float w=.004+.034*uCk; float l=smoothstep(w,w*.25,e)*smoothstep(go,go-.05,r), head=exp(-max(0.,go-r)*16.)*step(r,go); col+=vec3(.80,.93,1.)*(l*(2.2+3.*head)+head*.8+smoothstep(.55,1.,uCk)*smoothstep(.10,.0,e)*1.6*step(r,go)); col=mix(col,vec3(1.3),smoothstep(.86,1.,uCk)*.85); }\n' +
          ' gl_FragColor=vec4(mix(col,uFogC,uHaze),1.); }' }));
      m.frustumCulled = false; m.visible = false; scene.add(m); return { m: m, u: U };
    })();
    // the fire it drags behind it, and its glare: one star-shaped light that works at any distance
    var tail = (function () {
      var pts = [], i; for (i = 0; i <= 22; i++) { var q = i / 22; pts.push(new T.Vector2(i === 0 ? 0.55 : (1.04 - 0.22 * q) * Math.pow(1 - q, 0.62) * (1 + 0.5 * Math.sin(q * 3.1)), q * 7)); }
      var U = { uT: fx.uT, uA: { value: 0 } }, m = new T.Mesh(new T.LatheGeometry(pts, 40), shader({ uniforms: U, vertexShader: 'varying vec2 vU; varying vec3 vN,vV; uniform float uT; void main(){ vU=uv; vec3 p=position; float k=p.y/7.; p.x+=sin(uT*3.1+k*9.)*.16*k; p.z+=cos(uT*2.6+k*8.)*.16*k; vec4 w=modelMatrix*vec4(p,1.); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'precision highp float; varying vec2 vU; varying vec3 vN,vV; uniform float uT,uA; ' + NOISE + 'void main(){ float f=abs(dot(normalize(vN),normalize(vV))); float an=vU.x*6.2832; vec3 q=vec3(cos(an)*2.4,sin(an)*2.4,vU.y*7.-uT*2.6); float n=n3(q)*.6+n3(q*2.4+vec3(0.,0.,-uT*2.))*.4; float a=smoothstep(.22,.85,n+f*.55-vU.y*.80)*smoothstep(0.,.03,vU.y)*uA; vec3 c=mix(vec3(1.,.22,.05),vec3(1.,.86,.45),smoothstep(.45,1.15,n+f*.6-vU.y)); gl_FragColor=vec4(c*a,a*.25); }' }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 5; scene.add(m); return { m: m, u: U };
    })();
    var glare = (function () {
      var U = { uA: { value: 0 }, uC: { value: new T.Color('#FFF1D8') }, uS: { value: 60 }, uK: { value: 1 } }, g = new T.PlaneGeometry(2, 2), m = new T.Mesh(g, shader({ uniforms: U, vertexShader: 'varying vec2 vQ; uniform float uS; void main(){ vQ=position.xy; vec4 c=viewMatrix*vec4(modelMatrix[3].xyz,1.); c.xy+=position.xy*uS; gl_Position=projectionMatrix*c; }', fragmentShader: 'precision highp float; varying vec2 vQ; uniform vec3 uC; uniform float uA,uK; void main(){ float r=length(vQ); float a=exp(-r*r*9.)*.9+exp(-r*3.2)*.34; vec2 q=abs(vQ); a+=uK*(exp(-q.x*34.)*exp(-q.y*2.6)+exp(-q.y*34.)*exp(-q.x*2.6))*.8; vec2 e=abs(vec2(vQ.x+vQ.y,vQ.x-vQ.y))*.7071; a+=uK*(exp(-e.x*46.)*exp(-e.y*5.)+exp(-e.y*46.)*exp(-e.x*5.))*.35; a*=smoothstep(1.,.62,r)*uA; float core=uK*exp(-r*r*160.); gl_FragColor=vec4((mix(uC,vec3(1.),clamp(a*.6,0.,1.))*a+core*uA*1.6),a*.18); }' }));
      m.frustumCulled = false; m.visible = false; m.renderOrder = 6; scene.add(m); return { m: m, u: U };
    })();

    // ------------------------------------------------------------ its pieces: thrown out, or gently falling
    var N = 150, bits = (function () {
      var a = new Float32Array(N * 4), b = new Float32Array(N * 4), i; for (i = 0; i < N * 4; i++) { a[i] = Math.random(); b[i] = Math.random(); }
      // uKind 0: a burst, out to the horizon. 1: a quiet shower, one after another
      var U = { uTm: { value: 0 }, uKind: { value: 0 }, uC: { value: new T.Vector3() }, uDir: { value: new T.Vector3(0, 0, -1) } };
      var AT = 'attribute vec4 aA,aB; uniform float uTm,uKind; uniform vec3 uC,uDir; float born(){ return uKind*aB.w*aB.w*17.; }\n' +
        'vec3 at(float t){ float an=aA.x*6.2832; vec3 o; if(uKind<.5+aA.x*1e-9){ float v=mix(150.,760.,aA.y*aA.y); vec3 d=normalize(vec3(cos(an),mix(-.10,.80,aA.z),sin(an))); o=d*v*(1.-exp(-t*.30))/.30; o.y-=13.*t*t*.5*(1.-.5*aA.y); } else { vec3 sd=vec3(-uDir.z,0.,uDir.x); o=vec3((aA.x-.5)*5200.,mix(-300.,620.,aA.z),(aA.y-.5)*4400.); o+=(uDir*(300.+420.*aB.y)+sd*(aB.x-.5)*160.+vec3(0.,-95.-70.*aB.z,0.))*t; } return uC+o; }\n';
      var g1 = new T.InstancedBufferGeometry(), src = new T.IcosahedronGeometry(1, 1), sp = src.attributes.position; for (i = 0; i < sp.count; i++) { var k = 0.7 + 0.5 * Math.abs(Math.sin(sp.getX(i) * 12.9 + sp.getY(i) * 7.1 + sp.getZ(i) * 3.7)); sp.setXYZ(i, sp.getX(i) * k, sp.getY(i) * k, sp.getZ(i) * k); } g1.setAttribute('position', sp); g1.setAttribute('aA', new T.InstancedBufferAttribute(a, 4)); g1.setAttribute('aB', new T.InstancedBufferAttribute(b, 4)); g1.instanceCount = N;
      var m1 = new T.Mesh(g1, new T.ShaderMaterial({ uniforms: U, vertexShader: AT + 'varying vec3 vW; varying float vH; void main(){ float t=uTm-born(); vec3 c=at(max(t,0.)); float s=mix(mix(4.,38.,aB.x*aB.x*aB.x),.0,uKind)*smoothstep(0.,.12,t); float r=t*(.6+2.*aB.y)+aA.w*6.; float cs=cos(r),sn=sin(r); vec3 p=position; p.xy=mat2(cs,sn,-sn,cs)*p.xy; p.yz=mat2(cs,-sn,sn,cs)*p.yz; p*=s*step(-20.,c.y); vW=p+c; vH=exp(-t*.13); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }', fragmentShader: 'precision highp float; varying vec3 vW; varying float vH; ' + NOISE + 'void main(){ vec3 n=normalize(cross(dFdx(vW),dFdy(vW))); float l=max(0.,abs(n.y))*.6+.3; float g=pow(1.-abs(2.*n3(vW*.10)-1.),5.); vec3 c=vec3(.10,.062,.062)*l; c+=mix(vec3(1.,.22,.03),vec3(1.,.8,.4),g)*(g*1.5+.16)*vH; gl_FragColor=vec4(c,1.); }' }));
      var g2 = new T.InstancedBufferGeometry(), P = [], I = [], seg = 8; for (i = 0; i <= seg; i++) P.push(-1, i / seg, 0, 1, i / seg, 0); for (i = 0; i < seg; i++) { k = i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } g2.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g2.setIndex(I); g2.setAttribute('aA', g1.attributes.aA); g2.setAttribute('aB', g1.attributes.aB); g2.instanceCount = N;
      var m2 = new T.Mesh(g2, shader({ uniforms: U, vertexShader: AT + 'varying vec2 vQ; varying float vA,vH; void main(){ float t=uTm-born(), y=position.y, len=mix(3.4,1.5,uKind)*(.6+aA.w*.8); float q=max(0.,t-y*min(t,len)); vec3 a=at(q), b=at(q+.05); vec4 A=viewMatrix*vec4(a,1.), B=viewMatrix*vec4(b,1.); vec2 d=normalize(B.xy*A.z-A.xy*B.z+vec2(1e-4,0.)); float s=mix(mix(8.,44.,aB.x*aB.x),mix(5.,13.,aB.x),uKind)*(1.-y*.88)+mix(.0024,.0020,uKind)*-A.z; A.xy+=vec2(-d.y,d.x)*position.x*s; vQ=vec2(position.x,y); vH=exp(-t*mix(.10,.5,uKind)); float life=mix(1.,smoothstep(0.,.5,t)*smoothstep(4.2,2.8,t),uKind); vA=step(0.,t)*life*step(-10.,a.y)*smoothstep(0.,.2,t); if(A.z>-1.) vA=0.; gl_Position=projectionMatrix*A; }', fragmentShader: 'precision highp float; varying vec2 vQ; varying float vA,vH; uniform float uKind; void main(){ float x=abs(vQ.x), y=vQ.y; float a=smoothstep(1.,.15,x)*pow(1.-y,1.5)*vA; vec3 hot=mix(vec3(1.,.93,.72),vec3(.92,1.,.96),uKind), cool=mix(vec3(1.,.30,.08),vec3(.35,.85,.70),uKind); vec3 c=mix(hot,cool,clamp(y*1.6+x*.45+(1.-vH)*.4,0.,1.)); gl_FragColor=vec4(c*a*1.5,a*.22); }' }));
      [m1, m2].forEach(function (m) { m.frustumCulled = false; m.visible = false; scene.add(m); }); m2.renderOrder = 6; return { a: m1, b: m2, u: U, t: -1, x: 0, y: 0, z: 0, dur: 1 };
    })();
    function scatter(kind, dir) { bits.t = 0; bits.x = self.x; bits.y = self.y; bits.z = self.z; bits.dur = kind ? 21 : 15; bits.u.uKind.value = kind; if (dir) bits.u.uDir.value.copy(dir); }

    // --------------------------------------------------------------------------------------------- the story
    var _v = new T.Vector3(), _u = new T.Vector3(), _q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), fall = new T.Vector3();
    function calm() { return api.reduced(); }
    /** Bring one down now. quick: a shorter wait, for the menu. */
    self.call = function (quick) {
      if (self.phase || land.id !== 'earth') return false; self.phase = 'far'; self.t = 0; s.far = quick ? 13 : FAR; s.az = me.yaw + rnd(-0.35, 0.35); var d = 2300; s.fx = mod(me.x - Math.sin(me.yaw) * d, SIZE); s.fz = mod(me.z - Math.cos(me.yaw) * d, SIZE); s.ck = 0; self.told = 0; rock.u.uCk.value = 0; place(0); say('star', { phase: 'appear' }); return true;
    };
    function place(dt) { // where it is now, relative to the runner
      var k, y, out; if (self.phase === 'far') { k = clamp(self.t / s.far, 0, 1); out = 62000 * Math.pow(1200 / 62000, Math.pow(k, 0.72)); y = 1050 + (out - 1200) * 0.27; } else { k = clamp(self.t / NEAR, 0, 1); y = lerp(1050, 660, k); out = 1200 * (1 - k); }
      if (self.phase === 'fly' || self.phase === 'freeze') { y = s.y; out = s.out; } else { s.y = y; s.out = out; }
      self.x = land.wrap(s.fx - me.x) - Math.sin(s.az) * out; self.z = land.wrap(s.fz - me.z) - Math.cos(s.az) * out; self.y = y; self.flat = Math.hypot(self.x, self.z); self.D = Math.hypot(self.flat, y - me.y);
    }
    /** What the runner should do next, or nothing to say. It is only said near the star, or when it has just come close. */
    self.advice = function () {
      if (self.phase !== 'near' || me.star || epic.busy > 0 || !(self.t < 9 || (self.flat < 4200 && me.v > 120))) return ''; var far = self.flat > self.reach();
      return me.v < NEED ? 'Reach ' + NEED + ' km/h' : far ? 'Get closer, or higher: ' + L.formatDistance(self.flat / 1000) + ' away' : me.air ? 'Jump again!' : 'Now jump, then jump again in the air';
    };
    /** Jump pressed in the air. True if the star has you. */
    self.grab = function () {
      if (self.phase !== 'near' || me.v < NEED || me.v > L.LIGHT * 0.05 || me.slam || me.lb || me.trip || self.flat > self.reach()) return false;
      self.phase = 'fly'; self.f = { t: 0, dur: clamp(1.9 + self.D / 2600, 2.1, 3.4), x: self.x, y: me.y, z: self.z, k: 0 }; me.star = true; me.climb = false; me.air = true; me.dj = 1; say('star', { phase: 'lock' }); fx.fovV += 190; fx.shake(0.5); fx.ring(mod(me.x, SIZE), me.y + 0.5, mod(me.z, SIZE), 0.6, 26, 0.6, 1.6, [1, 0.86, 0.5], 0.95, 0, 0, 0); api.runner.jump(400); epic.shot({ dist: 13, pitch: -0.2, yaw: 0.42, fov: 92, in: 0.4, hold: 9, out: 0.8 }); return true;
    };
    /** How far away you can be, over the ground, and still make it. Height helps a lot. */
    self.reach = function () { return Math.min(5200, 2500 + 30 * Math.max(0, me.y)); };
    self.letGo = function () { if (self.phase !== 'fly') return; self.phase = 'near'; self.t = Math.max(self.t, 4); me.star = false; me.vy = Math.min(me.vy, 10); me.dj = 0; epic.cut(0.5); };
    /** The flight owns the runner's place, as a journey between worlds does. */
    self.fly = function (sdt, rdt) {
      if (self.phase !== 'fly') return; var f = self.f, k0 = f.k; f.t += sdt; var q = clamp(f.t / f.dur, 0, 1); f.k = q * q * (0.35 + 0.65 * q) * (1.35 - 0.35 * q); if (api.inp.brake || api.inp.slam > 0 || api.inp.z < -0.6) { api.inp.slam = 0; self.letGo(); return; }
      var step = Math.min(1, (f.k - k0) / Math.max(1e-4, 1 - k0)), gx = self.x * step, gz = self.z * step, gy = (self.y - me.y) * step;
      me.x = mod(me.x + gx, SIZE); me.z = mod(me.z + gz, SIZE); me.y += gy; me.vy = gy / Math.max(sdt, 1e-3); me.air = true; me.airT = 0.4; me.airDur = 1.2; var yaw = Math.atan2(-self.x, -self.z), off = yaw - me.yaw; off -= 2 * PI * Math.round(off / (2 * PI)); if (self.flat > 60) me.yaw += off * (1 - Math.exp(-rdt * 6)); me.v = Math.max(me.v, 900); epic.busy = Math.max(epic.busy, 0.3); place(0);
      if (self.D < R * 1.02 || q >= 1) strike();
    };
    function strike() {
      self.phase = 'freeze'; self.t = 0; s.hit.set(-self.x, me.y - self.y, -self.z).normalize(); rock.u.uHit.value.copy(s.hit).applyQuaternion(_q.copy(rock.m.quaternion).invert()); say('star', { phase: 'freeze' }); epic.busy = 6; fx.shock(1.2, 0.5, 0.45); fx.shake(0.6); epic.shot({ dist: 380, pitch: 0.10, yaw: 1.05, fov: 72, in: 0.5, hold: 9, out: 1.2 });
    }
    function burst() {
      var W = [1, 1, 1], i, a; self.phase = 'burst'; self.t = 0; s.boom = 0; scatter(0); say('star', { phase: 'burst' }); fx.doFlash(0.85); fx.shake(1); fx.fovV += 200; epic.busy = 4.2; me.star = false; me.air = true; me.vy = 34; me.v = 420; me.fellFrom = me.y; api.title('Star breaker', 1, ''); epic.openSky(5.2, 160); epic.feel('#040826', '#3A2A66', '#D89468', '#464A84', 1, 0.95, 7); epic.aurora(calm() ? 0.7 : 1); self.sky = 150;
      epic.front({ x: self.x, z: self.z, v: 900, w: 80, amp: 12, push: 1.2, k: 0.9, life: 5, col: [1, 0.72, 0.4] }); epic.boom(self.x, self.y - 40, self.z, R, 2600, 2.6, '#FFD9A0'); epic.shot({ dist: 170, pitch: -0.07, yaw: 0.16, fov: 100, in: 0.12, hold: 4.2, out: 2.2 });
      for (i = 0; i < 60; i++) { a = Math.random() * 2 * PI; api.puff(me.x, me.y, me.z, Math.cos(a) * rnd(20, 90), rnd(-30, 60), Math.sin(a) * rnd(20, 90), rnd(0.8, 1.8), rnd(0.6, 2.2), i % 3 ? [1, 0.55, 0.2] : W, 0.8, 4, 0); }
      var p = api.play(); if (p) { p.earn('star'); p.note('breaker'); } self.next = rnd(620, 900);
    }
    function shower() { // nobody came, and that is fine
      self.phase = 'shower'; self.t = 0; _v.set(-Math.sin(s.az + PI), 0, -Math.cos(s.az + PI)); scatter(1, _v); say('star', { phase: 'shower' }); epic.boom(self.x, self.y, self.z, R * 0.9, 1500, 3.4, '#BFF6E0'); epic.feel('#050C2C', '#2E4684', '#7F9CD8', '#3E4C88', 1, 0.94, 0.9); epic.aurora(0.7); epic.openSky(5, 70); self.sky = 55; if (api.play()) api.play().note('chelyabinsk'); self.next = rnd(520, 800);
    }
    /** End it without any fuss, for leaving the island. */
    self.stop = function () { if (self.phase === 'fly' || self.phase === 'freeze') me.star = false; if (self.phase && self.phase !== 'burst' && self.phase !== 'shower') self.next = Math.max(self.next, 300); self.phase = ''; self.cracked = false; self.heat = 0; s.boom = -1; bits.t = -1; self.sky = 0; epic.aurora(0, true); land.mood.turn = 0; hide(); };
    function hide() { rock.m.visible = tail.m.visible = glare.m.visible = bits.a.visible = bits.b.visible = false; }

    // how fast time runs: the last stretch is slow, the impact stands still
    self.time = function () { if (self.phase === 'fly') { var q = self.f.t / self.f.dur; return lerp(1, 0.26, smooth(0.62, 0.8, q)); } return self.phase === 'freeze' ? 0.012 : 1; };

    self.frame = function (dt, sdt, mx, mz) {
      var p = self.phase, on = land.id === 'earth';
      if (!p) {
        if (on && !me.trip && !me.lb && !me.beyond && me.v < 2e6) { self.next -= dt; if (self.next <= 0 && me.t > 60 && !(api.play() && api.play().race())) self.call(false); }
        self.heat = Math.max(0, self.heat - dt * 0.5); if (self.sky > 0 && (self.sky -= dt) <= 0) { epic.aurora(0); epic.feel(0, 0, 0, 0, 0, 0, 0.25); }
      } else {
        if (!on) { self.stop(); return; }
        self.t += p === 'freeze' ? dt : p === 'fly' ? 0 : sdt; if (p !== 'burst' && p !== 'shower') place(dt);
        if (p === 'far') { self.heat = 0.22 * smooth(0.15, 1, self.t / s.far); if (self.t >= s.far) { self.phase = 'near'; self.t = 0; say('star', { phase: 'near' }); fx.shake(0.4); } }
        else if (p === 'near') { self.heat = lerp(self.heat, 0.35 + 0.65 * smooth(0, 0.75, self.t / NEAR), 1 - Math.exp(-dt * 1.5)); if (self.t >= NEAR) shower(); }
        else if (p === 'freeze') { s.ck = smooth(0.42, 1.55, self.t); rock.u.uCk.value = s.ck; if (self.t > 0.42 && !self.cracked) { self.cracked = true; say('star', { phase: 'crack' }); } if (self.t > 1.72) { self.cracked = false; burst(); } }
        else if (p !== 'fly') { self.heat = Math.max(0, self.heat - dt * 0.6); if (self.t > bits.dur) { self.phase = ''; self.t = 0; } }
      }
      p = self.phase; var show = p === 'far' || p === 'near' || p === 'fly' || p === 'freeze', dist = Math.max(1, Math.hypot(self.flat, self.y - 2)), far = 7200, k = dist > far ? far / dist : 1;
      rock.m.visible = tail.m.visible = glare.m.visible = show;
      if (show) {
        var up = me.y; _v.set(self.x * k, up + (self.y - up) * k, self.z * k); fall.set(Math.sin(s.az + 1.2), -0.72, Math.cos(s.az + 1.2)).normalize(); rock.m.position.copy(_v); rock.m.scale.setScalar(R * k); if (p !== 'freeze') { rock.m.rotation.x += sdt * 0.09; rock.m.rotation.y += sdt * 0.13; } rock.m.updateMatrixWorld(); rock.u.uFall.value.copy(fall).applyQuaternion(_q.copy(rock.m.quaternion).invert()); rock.u.uHaze.value = 0.25 * smooth(2500, 9000, dist) * (1 - smooth(0.4, 0.9, self.heat));
        tail.m.position.copy(_v).addScaledVector(fall, R * k * 0.55); tail.m.quaternion.setFromUnitVectors(UP, _u.copy(fall).negate()); tail.m.scale.set(R * k * 1.16, R * k * 1.5, R * k * 1.16); tail.u.uA.value = 0.95 * smooth(30000, 6000, dist); var near = smooth(26000, 4000, dist); glare.m.position.copy(_v); glare.u.uS.value = Math.max(430 + 260 * Math.sin(fx.real * 5) * 0.08, R * k * 3.1); glare.u.uK.value = 1 - near; glare.u.uA.value = lerp(0.95 * smooth(0, 3, self.t + (p === 'far' ? 0 : 9)), 0.5, near); glare.u.uC.value.setRGB(1, lerp(0.95, 0.55, near), lerp(0.85, 0.22, near));
      }
      if (bits.t >= 0) { bits.t += sdt; bits.x -= mx; bits.z -= mz; bits.u.uTm.value = bits.t; bits.u.uC.value.set(bits.x, bits.y, bits.z); bits.a.visible = bits.u.uKind.value < 0.5; bits.b.visible = true; if (bits.t > bits.dur) bits.t = -1; } if (bits.t < 0) bits.a.visible = bits.b.visible = false;
      // the light of the whole island turns towards it
      var M = land.mood, h = self.heat; if (show && h > 0.01) { epic.feel('#2C0F33', '#E8703A', '#FFB26A', '#8C5A66', 0.55, 0.88 * smooth(0.05, 1, h), 2); M.dir.set(self.x, Math.max(500, self.y - me.y), self.z).normalize(); M.turn = smooth(0.1, 0.7, h); } else M.turn = Math.max(0, M.turn - dt * 0.7);
      if (p === 'near' && !calm()) fx.trauma = Math.max(fx.trauma, 0.24 * h * h);
    };
    self.stage = s; self.meshes = [rock.m, tail.m, glare.m, bits.a, bits.b]; return self;
  };
})();
