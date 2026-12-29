/* Outrun Light: camera, particles, one-shot effects, set pieces and the full-screen pass.
   Every particle is placed by the vertex shader from its spawn time; the CPU only writes spawns. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var K = OL.kit, BEND = K.BEND, clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI;
  var PCAP = 4000, DCAP = 420, RCAP = 28;
  var HC = {}; function H(h) { return HC[h] || (HC[h] = new T.Color(h)); }   // parsed once, never per frame
  function col(h) { var c = new T.Color(h); return [c.r, c.g, c.b]; }
  var C = { white: col('#FFFFFF'), ink: col('#14121C'), gold: col('#FFD21E'), hot: col('#FF7A1A'), ember: col('#FFB347'), red: col('#E5202B'), blue: col('#1E6BFF'), yellow: col('#FFC814'), orange: col('#FF7A12'), dust: col('#E8D3A4'), smoke: col('#C9B8C8'), salt: col('#FFFFFF'), ice: col('#BFF6FF'), rock: col('#C98246'), star: col('#AFC4FF') };
  // what the runner kicks up in each stage
  var WAKE = [
    [col('#5FBF45'), col('#F0B63C'), col('#EAD9AE'), col('#3E9A3A')], [col('#FFF1DA'), col('#FFB52E'), col('#C79AB8'), col('#FFFFFF')], [col('#FFFFFF'), col('#F0E6D4'), col('#D9B79A'), col('#FFFFFF')],
    [col('#BFF6FF'), col('#FFFFFF'), col('#36E0C8'), col('#8FD8FF')], [col('#E0A458'), col('#F3D7A4'), col('#B9482E'), col('#FFF0CF')], [col('#7FA4FF'), col('#FFFFFF'), col('#FF7A9A'), col('#BFD0FF')], [col('#2A2540'), col('#FF4D2E'), col('#6A6290'), col('#2A2540')]
  ];
  var KIND = { low: [C.yellow, C.ink, C.yellow, C.white], high: [C.blue, C.ink, C.blue, C.white], block: [C.red, C.white, null, C.ink], sweep: [C.orange, C.ink, C.orange, C.white] };
  var BODY = [col('#B9783C'), col('#FFF1DA'), col('#F2EFE6'), col('#FFFFFF'), col('#B06A3C'), col('#4B5FD8'), col('#2A2540')];

  function iattr(n, k) { return new T.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(T.DynamicDrawUsage); }
  function Ring(cap, geo, names) { // ring buffer of spawns
    this.cap = cap; this.i = 0; this.from = 0; this.dirty = 0; this.at = {}; this.names = names;
    for (var j = 0; j < names.length; j++) { var a = iattr(cap, 4); this.at[names[j]] = a; geo.setAttribute(names[j], a); }
    this.life = new Float32Array(cap);
  }
  Ring.prototype.next = function () { var i = this.i; this.i = (i + 1) % this.cap; if (!this.dirty) this.from = i; this.dirty = Math.min(this.cap, this.dirty + 1); return i * 4; };
  Ring.prototype.flush = function () {
    if (!this.dirty) return;
    for (var j = 0; j < this.names.length; j++) {
      var a = this.at[this.names[j]]; a.clearUpdateRanges();
      var end = this.from + this.dirty;
      if (end <= this.cap) a.addUpdateRange(this.from * 4, this.dirty * 4);
      else { a.addUpdateRange(this.from * 4, (this.cap - this.from) * 4); a.addUpdateRange(0, (end - this.cap) * 4); }
      a.needsUpdate = true;
    }
    this.dirty = 0;
  };
  Ring.prototype.alive = function (t) { var n = 0; for (var i = 0; i < this.cap; i++) if (this.life[i] > t) n++; return n; };

  var PREMULT = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor };
  function shader(o) { for (var k in PREMULT) if (o[k] === undefined) o[k] = PREMULT[k]; return new T.ShaderMaterial(o); }

  function FX(renderer, scene, camera, world, runner) {
    this.r = renderer; this.scene = scene; this.cam = camera; this.world = world; this.runner = runner;
    this.t = 0; this.real = 0; this.reduce = false; this.lite = 1;
    this.uT = { value: 0 }; this.uS = { value: 0 };
    this.trauma = 0; this.flash = 0; this.lastFlash = -9; this.fovKick = 0; this.fovV = 0; this.roll = 0; this.rollV = 0; this.camY = 0; this.camYV = 0;
    this.tsHold = []; this.drain = 0; this.piece = null; this.pieceT = 0; this.heatK = 0; this.calm = 0;
    this.shockT = 9; this.shockK = 0; this.shockAt = new T.Vector2(0.5, 0.5); this.suck = 0;
    this.camMix = 0; this.camX = 0; this.pull = 0; this.stepAcc = 0; this.wakeAcc = 0; this.embAcc = 0;
    this.holdT = -1; this.shardT = -1; this.lastTs = 1;
    this._particles(); this._debris(); this._rings(); this._streaks(); this._ribbons(); this._shells(); this._slash(); this._trail(); this._picks(); this._post(); this._shards();
  }
  var F = FX.prototype;

  // --------------------------------------------------------------- particles
  F._particles = function () {
    var g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = PCAP; this.P = new Ring(PCAP, g, ['aP', 'aV', 'aC', 'aS', 'aX']);
    var m = shader({
      uniforms: { uT: this.uT, uS: this.uS, uBend: K.bend }, side: T.DoubleSide,
      vertexShader: BEND + [
        'attribute vec4 aP,aV,aC,aS,aX; uniform float uT,uS; varying vec2 vQ; varying vec4 vC; varying float vK; varying float vA;',
        // aS: size, gravity, drag, stretch.  aX: scroll at spawn, attach to ground, bounce, shape
        'vec3 at(float t){ float k=max(aS.z,.001); vec3 p=aP.xyz+aV.xyz*(1.-exp(-k*t))/k; p.y-=.5*aS.y*t*t; if(aX.z>.5){ float g=p.y; float w=max(aV.y,1.5)*2./max(aS.y,.1); if(g<0.||t>w){ float q=mod(t,w*.55)/(w*.55); p.y=max(0.,(q*(1.-q))*aV.y*w*.35*exp(-t*1.4)); } } return p; }',
        'void main(){ float t=uT-aP.w; vQ=position.xy; vC=aC; vK=aX.w; float life=max(aV.w,.001); float q=t/life;',
        ' if(t<0.||q>=1.){ gl_Position=vec4(2.,2.,2.,1.); vA=0.; return; }',
        ' vec3 p=at(t); p.z+=(uS-aX.x)*aX.y; vec3 p2=at(t+.012); p2.z+=(uS-aX.x)*aX.y+aX.y*aS.w*.6;',
        ' vA=smoothstep(0.,.08,q)*(1.-q*q); vec4 a=olBend(viewMatrix*vec4(p,1.)); float s=aS.x*(aX.w<.5?(.6+q*1.5):1.-q*.5);',
        ' if(a.z>-1.2){ vA*=smoothstep(-.4,-1.2,a.z); }',
        ' vec2 d=vec2(0.,1.); float l=1.; if(aS.w>0.){ vec4 b=olBend(viewMatrix*vec4(p2,1.)); vec2 v=b.xy/max(.4,-b.z)-a.xy/max(.4,-a.z); float n=length(v); if(n>1e-5){ d=v/n; l=1.+min(14.,n*60.*aS.w); } }',
        ' else { float r=t*(3.+fract(aP.w*7.)*6.)*(fract(aP.w*13.)>.5?1.:-1.)+aP.w*9.; d=vec2(cos(r),sin(r)); if(aX.w>1.5) l=.35+.65*abs(cos(t*9.+aP.w*5.)); }',
        ' vec2 e=vec2(-d.y,d.x); a.xy+=(e*position.x+d*position.y*l)*s; gl_Position=projectionMatrix*a; }'].join('\n'),
      fragmentShader: 'precision highp float; varying vec2 vQ; varying vec4 vC; varying float vK,vA; void main(){ float a; if(vK<.5){ float r=dot(vQ,vQ); a=max(0.,1.-r); a*=a*.75; } else if(vK<1.5){ a=smoothstep(1.,.2,abs(vQ.x))*smoothstep(1.,.3,abs(vQ.y)); } else { a=1.; } a*=vA; if(a<.004) discard; gl_FragColor=vec4(vC.rgb*a,a*(1.-vC.a)); }'
    });
    this.pMesh = new T.Mesh(g, m); this.pMesh.frustumCulled = false; this.pMesh.renderOrder = 5; this.scene.add(this.pMesh);
  };
  // shape: 0 soft puff, 1 streak, 2 paper chip.  add: 1 is light, 0 is paint
  F.emit = function (x, y, z, vx, vy, vz, life, size, c, add, grav, drag, attach, bounce, shape, stretch) {
    var i = this.P.next(), a = this.P.at, p = a.aP.array, v = a.aV.array, k = a.aC.array, s = a.aS.array, e = a.aX.array;
    p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = this.t; v[i] = vx; v[i + 1] = vy; v[i + 2] = vz; v[i + 3] = life; k[i] = c[0]; k[i + 1] = c[1]; k[i + 2] = c[2]; k[i + 3] = add;
    s[i] = size; s[i + 1] = grav; s[i + 2] = drag; s[i + 3] = stretch; e[i] = this.uS.value; e[i + 1] = attach; e[i + 2] = bounce; e[i + 3] = shape; this.P.life[i / 4] = this.t + life;
  };
  function rnd(a, b) { return a + Math.random() * (b - a); }

  // ------------------------------------------------------ tumbling 3D chunks
  F._debris = function () {
    var g = new T.InstancedBufferGeometry(), b = new T.BoxGeometry(1, 1, 1); g.index = b.index; g.setAttribute('position', b.attributes.position); g.setAttribute('normal', b.attributes.normal); g.instanceCount = DCAP;
    this.D = new Ring(DCAP, g, ['aP', 'aV', 'aC', 'aS']);
    var m = new T.ShaderMaterial({
      uniforms: { uT: this.uT, uBend: K.bend },
      vertexShader: BEND + 'attribute vec4 aP,aV,aC,aS; uniform float uT; varying vec3 vC; mat3 rot(vec3 a,float t){ float c=cos(t),s=sin(t),o=1.-c; return mat3(o*a.x*a.x+c,o*a.x*a.y-a.z*s,o*a.z*a.x+a.y*s,o*a.x*a.y+a.z*s,o*a.y*a.y+c,o*a.y*a.z-a.x*s,o*a.z*a.x-a.y*s,o*a.y*a.z+a.x*s,o*a.z*a.z+c); } void main(){ float t=uT-aP.w; if(t<0.||t>aV.w){ gl_Position=vec4(2.,2.,2.,1.); return; } mat3 R=rot(normalize(aS.xyz-.5),t*aS.w); vec3 sh=vec3(aC.w,aC.w*(.4+aS.x*.8),aC.w*(.4+aS.y*.8)); vec3 p=R*(position*sh*(1.-smoothstep(.7,1.,t/aV.w))); vec3 n=R*normal; vec3 q=aP.xyz+aV.xyz*t; q.y-=11.*t*t; if(q.y<.15) q.y=.15+abs(sin(t*9.))*.5*exp(-t); vC=aC.rgb*(.62+.45*max(0.,dot(n,normalize(vec3(.3,.8,.5))))); gl_Position=projectionMatrix*olBend(viewMatrix*vec4(p+q,1.)); }',
      fragmentShader: 'varying vec3 vC; void main(){ gl_FragColor=vec4(vC,1.); }'
    });
    this.dMesh = new T.Mesh(g, m); this.dMesh.frustumCulled = false; this.scene.add(this.dMesh);
  };
  F.chunks = function (x, y, z, w, h, cols, n, u, side) {
    for (var j = 0; j < n; j++) {
      var i = this.D.next(), a = this.D.at, p = a.aP.array, v = a.aV.array, k = a.aC.array, s = a.aS.array, c = cols[j % cols.length] || BODY[this.world.stage];
      p[i] = x + rnd(-w, w); p[i + 1] = y + rnd(-h, h); p[i + 2] = z + rnd(-0.6, 0.4); p[i + 3] = this.t;
      var out = (p[i] - x) * 5 + (side || (Math.random() < 0.5 ? -1 : 1)) * rnd(1, 8);     // sideways, so the lane ahead stays clear
      v[i] = out; v[i + 1] = rnd(2, 10); v[i + 2] = rnd(-4, 8) + u * rnd(0.05, 0.3); v[i + 3] = rnd(0.7, 1.4); k[i] = c[0]; k[i + 1] = c[1]; k[i + 2] = c[2]; k[i + 3] = rnd(0.12, 0.42);
      s[i] = Math.random(); s[i + 1] = Math.random(); s[i + 2] = Math.random(); s[i + 3] = rnd(5, 18); this.D.life[i / 4] = this.t + v[i + 3];
    }
  };

  // ------------------------------------------------ rings, cracks, step pads
  F._rings = function () {
    var g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = RCAP;
    this.R = new Ring(RCAP, g, ['aP', 'aR', 'aC', 'aO']);
    var m = shader({
      uniforms: { uT: this.uT, uS: this.uS, uBend: K.bend }, side: T.DoubleSide,
      vertexShader: BEND + 'attribute vec4 aP,aR,aC,aO; uniform float uT,uS; varying vec2 vQ; varying vec4 vC; varying vec3 vI; void main(){ float t=uT-aP.w; float q=t/max(aR.z,.001); if(t<0.||q>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; } float r=mix(aR.x,aR.y,1.-(1.-q)*(1.-q)); vQ=position.xy; vC=aC; vI=vec3(q,aR.w/max(r,.01),aO.w); vec3 p=aO.x<.5?vec3(position.x*r,.05,-position.y*r):vec3(position.xy*r,0.); p+=aP.xyz; p.z+=(uS-aO.y)*aO.z; gl_Position=projectionMatrix*olBend(viewMatrix*vec4(p,1.)); }',
      fragmentShader: 'precision highp float; varying vec2 vQ; varying vec4 vC; varying vec3 vI; float h(float n){ return fract(sin(n*127.1)*43758.5); } void main(){ float r=length(vQ); float a; if(vI.z<.5){ a=smoothstep(1.,.97,r)*smoothstep(1.-vI.y*2.-.03,1.-vI.y,r); } else if(vI.z<1.5){ float an=atan(vQ.y,vQ.x)*1.9099; float id=floor(an); float f=abs(fract(an)-.5-(h(id)-.5)*.5-.12*sin(r*14.+id)); a=smoothstep(.075*(1.-r)+.012,0.,f*r)*step(r,.5+.5*h(id+3.)); a=max(a,.35*smoothstep(1.,.0,r)); } else { vec2 b=abs(vQ); a=smoothstep(1.,.9,max(b.x,b.y))*(.35+.65*smoothstep(.72,.8,max(b.x,b.y))); } a*=(1.-vI.x)*(1.-vI.x*.4)*vC.a; if(a<.004) discard; gl_FragColor=vec4(vC.rgb*a,a); }'
    });
    this.rMesh = new T.Mesh(g, m); this.rMesh.frustumCulled = false; this.rMesh.renderOrder = 1; this.scene.add(this.rMesh);
  };
  // kind 0 ring, 1 cracked ground, 2 lit pad.  up: standing ring instead of flat
  F.ring = function (x, y, z, r0, r1, life, thick, c, a, up, attach, kind) {
    var i = this.R.next(), q = this.R.at, p = q.aP.array, r = q.aR.array, k = q.aC.array, o = q.aO.array;
    p[i] = x; p[i + 1] = y; p[i + 2] = z; p[i + 3] = this.t; r[i] = r0; r[i + 1] = r1; r[i + 2] = life; r[i + 3] = thick; k[i] = c[0]; k[i + 1] = c[1]; k[i + 2] = c[2]; k[i + 3] = a; o[i] = up ? 1 : 0; o[i + 1] = this.uS.value; o[i + 2] = attach; o[i + 3] = kind || 0; this.R.life[i / 4] = this.t + life;
  };

  // ------------------------------------------------------------- speed lines
  F._streaks = function () {
    var n = 520, g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n;
    var a = new Float32Array(n * 4); for (var i = 0; i < n * 4; i++) a[i] = Math.random();
    g.setAttribute('aI', new T.InstancedBufferAttribute(a, 4));
    var U = this.sU = { uPh: { value: 0 }, uAmt: { value: 0 }, uLen: { value: 4 }, uA: { value: 0.5 }, uSpace: { value: 0 }, uC1: { value: new T.Color() }, uC2: { value: new T.Color() }, uAdd: { value: 0 }, uBend: K.bend };
    this.sMesh = new T.Mesh(g, shader({
      uniforms: U, side: T.DoubleSide,
      vertexShader: BEND + 'attribute vec4 aI; uniform float uPh,uAmt,uLen,uSpace; varying float vA,vM; varying vec2 vQ; void main(){ vQ=position.xy; if(aI.w>uAmt){ gl_Position=vec4(2.,2.,2.,1.); return; } float gnd=step(aI.w*37.-floor(aI.w*37.),.34*(1.-uSpace)); float z=mod(aI.z*180.+uPh*(.75+.5*fract(aI.x*9.)),180.)-168.; float an=mix(mix(-.15,3.29,aI.x),6.2832*aI.x,uSpace); float r=5.6+aI.y*aI.y*26.; vec3 c=vec3(cos(an)*r,sin(an)*r+1.4,z); vec3 w=vec3(-sin(an),cos(an),0.)*(.018+.03*aI.y)*(1.+r*.06); if(gnd>.5){ c=vec3((aI.x<.5?-1.:1.)*(4.05+aI.y*aI.y*9.),.07,z); w=vec3(.03+.05*aI.y,0.,0.); } float l=uLen*(.4+.9*fract(aI.y*7.)); vec3 p=c+w*position.x; p.z-=position.y*l; vM=smoothstep(-150.,-10.,z); vA=smoothstep(-168.,-120.,z)*smoothstep(10.,-3.,z); gl_Position=projectionMatrix*olBend(viewMatrix*vec4(p,1.)); }',
      fragmentShader: 'precision highp float; varying float vA,vM; varying vec2 vQ; uniform vec3 uC1,uC2; uniform float uA,uAdd; void main(){ float a=vA*uA*smoothstep(1.,.3,abs(vQ.x))*smoothstep(1.,.5,vQ.y)*smoothstep(0.,.1,vQ.y); gl_FragColor=vec4(mix(uC1,uC2,vM)*a,a*(1.-uAdd)); }'
    })); this.sMesh.frustumCulled = false; this.sMesh.renderOrder = 4; this.scene.add(this.sMesh);
  };

  // ------------------------------------------------- wind you can see, vapour
  F._ribbons = function () {
    var seg = 26, n = 10, g = new T.InstancedBufferGeometry(), p = [], ix = [], i;
    for (i = 0; i <= seg; i++) p.push(-1, i / seg, 0, 1, i / seg, 0);
    for (i = 0; i < seg; i++) { var b = i * 2; ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); g.instanceCount = n;
    var a = new Float32Array(n); for (i = 0; i < n; i++) a[i] = i / n; g.setAttribute('aI', new T.InstancedBufferAttribute(a, 1));
    this.wU = { uT: this.uT, uPos: { value: new T.Vector3() }, uA: { value: 0 }, uCone: { value: 0 }, uC: { value: new T.Color('#fff') }, uTight: { value: 0 }, uBend: K.bend };
    this.wMesh = new T.Mesh(g, shader({
      uniforms: this.wU, side: T.DoubleSide,
      vertexShader: BEND + 'attribute float aI; uniform float uT,uCone,uTight; uniform vec3 uPos; varying float vA; varying float vX; void main(){ float s=position.y; float rt=1.1+fract(aI*5.3)*.9; float lf=fract(uT*rt+aI*3.7); float cyc=floor(uT*rt+aI*3.7); float an=6.2832*fract(aI*7.1+cyc*.37)+s*1.5; float sp=clamp(lf*1.7-.35+s*.42,0.,1.); float r=mix(.62+.5*sp*sp+.12*sin(s*9.+uT*6.),mix(.12,1.25,sqrt(sp))*(1.-.35*uTight),uCone); vec3 p=vec3(cos(an)*r,sin(an)*r*1.05+.98,mix(-1.6,3.6,sp)-uCone*(.9*(1.-sp))); p.y=max(p.y,.06); vec3 t=normalize(vec3(-sin(an),cos(an),.3)); p+=t*position.x*.028*(1.-.3*s)*(1.+uCone*.6); vX=position.x; vA=sin(s*3.1416)*sin(lf*3.1416); gl_Position=projectionMatrix*olBend(viewMatrix*vec4(p+uPos,1.)); }',
      fragmentShader: 'precision highp float; varying float vA,vX; uniform float uA; uniform vec3 uC; void main(){ float a=vA*uA*smoothstep(1.,.2,abs(vX)); gl_FragColor=vec4(uC*a,a); }'
    })); this.wMesh.frustumCulled = false; this.wMesh.renderOrder = 8; this.scene.add(this.wMesh);
  };

  // --------------------------------- shells: vapour and heat ahead, flames in overdrive
  F._shells = function () {
    var vs = BEND + 'varying vec3 vN,vV,vL; uniform vec3 uPos,uSc; uniform float uT,uTr,uFl; void main(){ vL=position; vec3 p=position*uSc; p+=normal*uTr*(sin(position.y*9.+uT*70.)+sin(position.x*11.-uT*83.))*.05; p.y+=uTr*uFl*max(0.,position.y)*(.28+.3*sin(position.x*9.+uT*11.)*sin(position.z*7.-uT*17.)); vec4 mv=viewMatrix*vec4(p+uPos,1.); vN=normalize(mat3(viewMatrix)*(normal/uSc)); vV=-mv.xyz; gl_Position=projectionMatrix*olBend(mv); }';
    var noise = 'float h(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); } float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }';
    var self = this;
    function make(geo, fs) {
      var U = { uT: self.uT, uPos: { value: new T.Vector3() }, uSc: { value: new T.Vector3(1, 1, 1) }, uTr: { value: 0 }, uFl: { value: 0 }, uA: { value: 0 }, uC1: { value: new T.Color() }, uC2: { value: new T.Color() }, uAdd: { value: 0 }, uBend: K.bend };
      var m = new T.Mesh(geo, shader({ uniforms: U, side: T.DoubleSide, vertexShader: vs, fragmentShader: 'precision highp float; varying vec3 vN,vV,vL; uniform vec3 uC1,uC2; uniform float uT,uA,uAdd; ' + noise + fs })); m.frustumCulled = false; m.visible = false; m.renderOrder = 7; self.scene.add(m); return { m: m, u: U };
    }
    var pts = []; for (var i = 0; i <= 18; i++) { var q = i / 18; pts.push(new T.Vector2(Math.sqrt(q) * 1 + 0.001, -q)); }
    var bowl = new T.LatheGeometry(pts, 40); bowl.rotateX(PI / 2); bowl.scale(1, 1, -1); bowl.computeVertexNormals(); // apex at z=0, opens back towards +z
    this.bow = make(bowl, 'void main(){ float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.5); float an=atan(vL.y,vL.x); float n=vn(vec3(cos(an)*3.,sin(an)*3.,vL.z*2.5-uT*9.)); float back=smoothstep(1.,.35,vL.z); float a=(f*.95+.1)*(.35+.95*n)*back*uA; gl_FragColor=vec4(mix(uC1,uC2,clamp(vL.z*1.2+n*.4-.2,0.,1.))*a,a*(1.-uAdd)); }');
    this.flame = make(new T.SphereGeometry(1, 32, 24), 'void main(){ float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.25); float an=atan(vL.y,vL.x); float n=vn(vec3(vL.x*5.,vL.y*2.6-uT*7.,vL.z*3.)); float n2=vn(vec3(vL.x*11.,vL.y*5.-uT*13.,vL.z*6.)); float k=f*1.15+n*.95+n2*.55-1.02-smoothstep(.35,1.,vL.y)*.25*(1.-n); float a=smoothstep(.05,.34,k)*uA; vec3 c=mix(uC1,uC2,smoothstep(.35,.8,k)); a*=.78; gl_FragColor=vec4(c*a,a*(1.-uAdd)); }');
  };

  // -------------------------------------------------- near miss slash
  F._slash = function () {
    var g = new T.PlaneGeometry(1, 1); this.slU = { uK: { value: 1 }, uC: { value: new T.Color('#fff') }, uD: { value: 1 } };
    this.slash = new T.Mesh(g, shader({ uniforms: this.slU, side: T.DoubleSide, depthTest: false, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 vU; uniform float uK; uniform vec3 uC; void main(){ float x=vU.x; float y=(vU.y-.5)*2.+.35*(x-.5)*(x-.5)*4.-.12; float head=smoothstep(0.,.16,uK*1.7-x*.7)*smoothstep(-.1,.4,x+1.05-uK*1.35); float w=.55*sin(x*3.1416)*(1.-uK*.7); float a=smoothstep(w,w*.55,abs(y))*head; float core=smoothstep(w*.5,w*.2,abs(y)); gl_FragColor=vec4(mix(uC,vec3(1.),core)*a,a); }' }));
    this.slash.visible = false; this.slash.frustumCulled = false; this.slash.renderOrder = 9; this.scene.add(this.slash); this.slT = 9;
  };

  // ----------------------------------------------- ribbon for a 10+ spark streak
  var TN = 30;
  F._trail = function () {
    var g = new T.BufferGeometry(), ix = [], i; this.trP = new Float32Array(TN * 6); this.trH = new Float32Array(TN * 2); this.trA = 0; this.trAcc = 0;
    var s = new Float32Array(TN * 4); for (i = 0; i < TN; i++) { s[i * 4] = i / TN; s[i * 4 + 1] = -1; s[i * 4 + 2] = i / TN; s[i * 4 + 3] = 1; if (i < TN - 1) { var b = i * 2; ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } }
    g.setAttribute('position', new T.BufferAttribute(this.trP, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('aS', new T.BufferAttribute(s, 2)); g.setIndex(ix);
    this.trU = { uA: { value: 0 }, uC: { value: new T.Color('#FFD21E') }, uT: this.uT };
    this.trail = new T.Mesh(g, shader({ uniforms: this.trU, side: T.DoubleSide, vertexShader: 'attribute vec2 aS; varying vec2 v; void main(){ v=aS; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 v; uniform float uA,uT; uniform vec3 uC; void main(){ float a=(1.-v.x)*uA*smoothstep(1.,.5,abs(v.y)); float k=step(.72,fract(v.x*6.-uT*3.)); gl_FragColor=vec4(mix(uC,vec3(1.),k*.8)*a,a); }' }));
    this.trail.frustumCulled = false; this.trail.visible = false; this.trail.renderOrder = 1; this.scene.add(this.trail);
  };
  // ----------------------------------------- sparks spiralling into the runner
  F._picks = function () {
    this.picks = []; var g = new T.OctahedronGeometry(0.2), m = new T.MeshBasicMaterial({ color: '#FFE05A' });
    for (var i = 0; i < 8; i++) { var o = new T.Mesh(g, m); o.visible = false; o.userData.t = 9; this.scene.add(o); this.picks.push(o); } this.pi = 0;
  };

  // ------------------------------------------------------- the full-screen pass
  F._post = function () {
    var o = { type: T.HalfFloatType, samples: 4, depthBuffer: true }; this.rt = new T.WebGLRenderTarget(4, 4, o); this.rtB = new T.WebGLRenderTarget(4, 4, o);
    var U = this.pU = { tD: { value: null }, uAsp: { value: 1 }, uVP: { value: new T.Vector2(0.5, 0.5) }, uRun: { value: new T.Vector2(0.5, 0.3) }, uBlur: { value: 0 }, uFr: { value: 0 }, uVig: { value: 0.2 }, uDrain: { value: 0 }, uFlash: { value: 0 }, uShock: { value: new T.Vector4(0.5, 0.5, 0, 0) }, uSuck: { value: 0 }, uTint: { value: new T.Vector4(1, 0.5, 0.1, 0) }, uCrush: { value: 0 },
      // uBl: strength of the glow, the shafts of light, the lens and the film grain. uSunP: where the Sun is on the screen, and how directly you look at it.
      tB: { value: null }, tW: { value: null }, tR: { value: null }, uBl: { value: new T.Vector4(0, 0, 0, 0) }, uSunP: { value: new T.Vector3(0.5, 0.5, 0) }, uSunK: { value: new T.Color('#FFF0CC') }, uGrade: { value: new T.Vector2(0, 0) }, uTm: { value: 0 }, uLens: { value: 0 },
      // uAura: where the runner is on the screen, one over the distance, and how much the picture bends round them. uImp: a frame of pure ink: which of three, and a number to draw it by
      uAura: { value: new T.Vector4(0.5, 0.5, 0.2, 0) }, uImp: { value: new T.Vector2(0, 0) }, uInk: { value: 0 } };      // uInk: how much of the world's colour has drained away
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      uniforms: U, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: [
        'precision highp float; varying vec2 vU; uniform sampler2D tD; uniform float uAsp,uBlur,uFr,uVig,uDrain,uFlash,uSuck,uCrush; uniform vec2 uVP,uRun; uniform vec4 uShock,uTint;',
        'uniform sampler2D tB,tR,tW; uniform vec4 uBl; uniform vec3 uSunP,uSunK; uniform vec2 uGrade; uniform float uTm,uLens; uniform vec4 uAura; uniform vec2 uImp; uniform float uInk;',
        'float gh(vec2 p,vec2 c,float r,float s){ return smoothstep(r,r*s,length(p-c)); }',
        'float seg(vec2 p,vec2 a,vec2 b){ vec2 q=b-a; float t=clamp(dot(p-a,q)/max(dot(q,q),1e-5),0.,1.); return length(p-a-q*t); }',
        'float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }',
        'void main(){ vec2 A=vec2(uAsp,1.); vec2 u=vU;',
        ' if(uShock.w>.001+vU.x*1e-9){ vec2 d=(vU-uShock.xy)*A; float r=length(d); float b=(r-uShock.z); float w=.07+uShock.z*.12; float k=exp(-b*b/(w*w))*smoothstep(.12,.42,uShock.z); u-=normalize(d+1e-5)/A*k*uShock.w*.09; }',
        ' if(uSuck>.001+vU.x*1e-9){ vec2 d=vU-uRun; u=vU+d*uSuck*.22*smoothstep(0.,.6,length(d*A)); }',
        // rain on the lens: drops that bend the picture, hang a while, and are blown outwards from where you are heading
        ' float gl=0.; if(uLens>.01+vU.x*1e-9){ vec2 of=vec2(0.); for(int i=0;i<3;i++){ float s=i==0?11.:i==1?19.:33., fi=float(i); vec2 p=vU*A*s+fi*7.3; float sl=uTm*(.10+.05*fi); p.y+=i==2?0.:sl; vec2 id=floor(p), f=fract(p)-.5; float h=hs(id+fi*13.), a=fract(h*41.+uTm*(.05+.10*fract(h*7.))); if(h<.66+.30*(1.-uLens)) continue; vec2 o=(vec2(fract(h*17.),fract(h*29.))-.5)*.5; vec2 dd=f-o; dd.y*=i==2?1.:.72+.28*step(0.,-dd.y); float r=(i==2?.20:.26)*(.5+.5*fract(h*53.))*smoothstep(0.,.06,a)*smoothstep(1.,.75,a), l=length(dd); float dp=smoothstep(r,r*.15,l)*step(.01,r); of+=dd*dp*(2.1/s); gl+=dp*smoothstep(.0,.8,(dd.y+dd.x*.4)/max(r,.01))*.10; } u=clamp(u-of*uLens,.001,.999); }',
        // something heavy stands there: the picture sags towards it and shivers
        ' if(uAura.w>.003+vU.x*1e-9){ vec2 d=(u-uAura.xy)*A; float l=length(d), r=l/max(uAura.z*1.9,.01), f=exp(-r*r*.75), rip=sin(r*15.-uTm*4.2)*.5+sin(r*27.+atan(d.y,d.x)*5.-uTm*7.)*.28; u=clamp(u-d/max(l,1e-4)/A*(rip*.0060*smoothstep(.35,.8,r)-.034*r*exp(-r*1.5))*f*min(uAura.w,1.6),.001,.999); }',
        // the lane from the runner to the horizon always stays sharp
        ' float m=smoothstep(.13,.75,seg(vU*A,uRun*A,uVP*A)); vec2 dir=(uVP-u)*m*uBlur; float j=hs(gl_FragCoord.xy)-.5; vec3 c=vec3(0.); vec2 fr=(u-uVP)*uFr*m*.02;',
        ' if(uBlur+uFr>.002+vU.x*1e-9){ float n=0.; for(int i=0;i<10;i++){ float t=(float(i)+.5+j*.9)/10.; vec2 q=clamp(u+dir*t*.32,.001,.999); c+=vec3(texture2D(tD,clamp(q+fr,.001,.999)).r,texture2D(tD,q).g,texture2D(tD,clamp(q-fr,.001,.999)).b); n+=1.; } c/=n; } else c=texture2D(tD,clamp(u,.001,.999)).rgb;',
        ' if(uShock.w>.001+vU.x*1e-9){ float r=length((vU-uShock.xy)*A)-uShock.z; c+=vec3(1.)*exp(-r*r*900.)*uShock.w*.5*smoothstep(.1,.3,uShock.z); }',
        ' c+=vec3(.8,.9,1.)*gl*uLens;',
        // light spills out of everything brighter than white; then shafts from the Sun, and what the lens does with it
        ' if(uBl.x>.001+vU.x*1e-9){ vec3 b=texture2D(tB,clamp(u,.001,.999)).rgb; c+=b*uBl.x; vec3 st=vec3(0.); for(int i=1;i<11;i++){ float o=(float(i)+j)*.013/max(uAsp,.6)*1.6; float w=1.-float(i)/11.; st+=(max(texture2D(tW,vec2(u.x+o,u.y)).rgb-.30,0.)+max(texture2D(tW,vec2(u.x-o,u.y)).rgb-.30,0.))*w*w; } c+=st*vec3(.50,.72,1.)*uBl.z*.045; }',
        ' if(uBl.y*uSunP.z>.001+vU.x*1e-9){ vec3 ry=texture2D(tR,clamp(u,.001,.999)).rgb; c+=ry*uSunK*uBl.y*uSunP.z; float see=min(1.,dot(texture2D(tB,clamp(uSunP.xy,.01,.99)).rgb,vec3(.5)))*uSunP.z*uBl.z; vec2 P=(vU-.5)*A, S=(uSunP.xy-.5)*A; float g1=gh(P,-S*.45,.055,.72)*.5+gh(P,-S*.8,.13,.93)*.30+gh(P,-S*1.25,.035,.4)*.6+gh(P,S*.42,.022,.3)*.7; float hal=smoothstep(.045,.0,abs(length(P+S*.62)-.34)); c+=(vec3(1.,.72,.38)*g1+vec3(.42,.70,1.)*(gh(P,-S*.62,.08,.88)*.34+hal*.10))*see*.16; }',
        // a film's shoulder: colours stay as painted, only the very bright ones roll off instead of clipping
        ' { vec3 h=max(c-.78,0.); c=min(c,.78)+.22*(1.-exp(-h*2.6)); float lm=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(lm),c,1.+uGrade.x); c=mix(c,c*c*(3.-2.*c),uGrade.y); c*=mix(vec3(1.),mix(vec3(.93,.98,1.07),vec3(1.03,1.,.97),smoothstep(.03,.5,lm)),uGrade.y*2.); c=max(c,0.); }',
        ' float l=dot(c,vec3(.2126,.7152,.0722)); float bw=mix(l,smoothstep(.02,.62,l),uCrush); c=mix(c,vec3(bw),uDrain);',
        ' vec2 e=(vU-.5)*vec2(min(uAsp,1.25),1.); float v=smoothstep(.36,.95,length(e)); c*=1.-v*uVig; c=mix(c,uTint.rgb,smoothstep(.38,.85,length(e))*uTint.a);',
        // all colour drains out of the world except the red, and shadows fan out from where the runner stands
        ' if(uInk>.003+vU.x*1e-9){ float k=min(uInk,1.), red=max(smoothstep(.03,.22,c.r-max(c.g,c.b)),smoothstep(.90,.975,min(c.r,min(c.g,c.b)))), g=dot(c,vec3(.30,.50,.20)); vec3 dr=vec3(.52,.40,.50)*(g*g*.55+g*.12); c=mix(c,mix(dr,c,red),k*.93); vec2 d=(vU-uAura.xy)*A; float an=atan(d.y,d.x), fan=(.5+.5*sin(an*5.+uTm*.23+1.3*sin(an*3.-uTm*.11)))*(.5+.5*sin(an*11.-uTm*.31)); c*=1.-k*(.55*fan*smoothstep(.10,.6,length(d))+.50*smoothstep(.24,.80,length(e)))*(1.-.6*red); }',
        // impact frames: paper white, blood on black, and back
        ' if(uImp.x>.5+vU.x*1e-9){ vec2 d=(vU-uAura.xy)*A; float q=floor(atan(d.y,d.x)*30.), h=hs(vec2(q,uImp.y)), ln=step(.52,h)*smoothstep(.10+.22*hs(vec2(q,uImp.y+3.)),.62,length(d)); float k=dot(c,vec3(.45,.40,.15)), b=step(.10,k+.05*(hs(floor(vU*A*260.)+uImp.y)-.5)); vec3 pa=uImp.x<1.5?vec3(.93,.90,.86):uImp.x<2.5?vec3(.012,.0,.006):vec3(.62,.02,.025), nk=uImp.x<1.5?vec3(.01,.0,.005):uImp.x<2.5?vec3(.86,.04,.035):vec3(.01,.0,.005); c=mix(pa,nk,max(b*(1.-ln),ln*(uImp.x<2.5&&uImp.x>1.5?.55:1.))); }',
        ' c=mix(c,vec3(1.),uFlash); c+=(j)/255.+(hs(gl_FragCoord.xy+fract(uTm)*317.)-.5)*uBl.w*(.35+sqrt(max(0.,dot(c,vec3(.3333))))); gl_FragColor=vec4(max(c,0.),1.);',
        ' #include <colorspace_fragment>', '}'].join('\n')
    })); this.quad.frustumCulled = false;
    this.pScene = new T.Scene(); this.pScene.add(this.quad); this.pCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); this._glow();
  };
  /**
   * The glow. What is brighter than white is halved in size again and again, then added back together on the way up: a tight halo round every
   * spark and a wide one round every explosion, for the price of little more than one full screen pass. Shafts of light are drawn from the same picture.
   */
  F._glow = function () {
    var o = { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter }, i, V = 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }'; this.gl = []; for (i = 0; i < 6; i++) this.gl.push(new T.WebGLRenderTarget(4, 4, o)); this.ray = new T.WebGLRenderTarget(4, 4, o);
    function mat(u, f, add) { return new T.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, blending: add ? T.CustomBlending : T.NoBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, vertexShader: V, fragmentShader: 'precision highp float; varying vec2 vU; uniform sampler2D tS; uniform vec2 uPx;\n' + f }); }
    var P = function () { return { tS: { value: null }, uPx: { value: new T.Vector2() }, uK: { value: 1 } }; };
    this.gB = mat(P(), 'uniform float uK; vec3 q(vec2 o){ vec3 c=clamp(texture2D(tS,vU+o*uPx).rgb,0.,14.); float m=max(c.r,max(c.g,c.b)); float s=clamp(m-uK+.18,0.,.36); s=s*s/.72; return c*max(s,m-uK)/max(m,1e-4); } void main(){ gl_FragColor=vec4((q(vec2(-1.,-1.))+q(vec2(1.,-1.))+q(vec2(-1.,1.))+q(vec2(1.,1.)))*.25,1.); }');
    this.gD = mat(P(), 'vec3 q(float x,float y){ return texture2D(tS,vU+vec2(x,y)*uPx).rgb; } void main(){ vec3 c=q(0.,0.)*.125+(q(-1.,-1.)+q(1.,-1.)+q(-1.,1.)+q(1.,1.))*.125+(q(-2.,0.)+q(2.,0.)+q(0.,2.)+q(0.,-2.))*.0625+(q(-2.,-2.)+q(2.,-2.)+q(-2.,2.)+q(2.,2.))*.03125; gl_FragColor=vec4(c,1.); }');
    this.gA = mat(P(), 'uniform float uK; vec3 q(float x,float y){ return texture2D(tS,vU+vec2(x,y)*uPx).rgb; } void main(){ vec3 c=q(0.,0.)*.25+(q(-1.,0.)+q(1.,0.)+q(0.,1.)+q(0.,-1.))*.125+(q(-1.,-1.)+q(1.,-1.)+q(-1.,1.)+q(1.,1.))*.0625; gl_FragColor=vec4(c*uK,1.); }', true);
    this.gR = mat({ tS: { value: null }, uPx: { value: new T.Vector2() }, uSunP: this.pU.uSunP, uAsp: this.pU.uAsp }, 'uniform vec3 uSunP; uniform float uAsp; float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } void main(){ vec2 d=(uSunP.xy-vU)*.78/20.; vec2 u=vU+d*hs(gl_FragCoord.xy); vec3 c=vec3(0.); float w=1.; for(int i=0;i<20;i++){ vec2 e=(u-uSunP.xy)*vec2(uAsp,1.); c+=min(texture2D(tS,clamp(u,.002,.998)).rgb,vec3(1.6))*w*exp(-dot(e,e)*5.); w*=.945; u+=d; } gl_FragColor=vec4(c*.075,1.); }');
    this.gM = new T.Mesh(new T.PlaneGeometry(2, 2), this.gB); this.gM.frustumCulled = false; this.gS = new T.Scene(); this.gS.add(this.gM); this.pU.tB.value = this.gl[0].texture; this.pU.tW.value = this.gl[3].texture; this.pU.tR.value = this.ray.texture; this.glowing = true;
  };
  F._spill = function () {
    var r = this.r, g = this.gl, n = this.lite < 0.8 ? 5 : 6, self = this, i, B = this.pU.uBl.value; if (!this.glowing || B.x + B.y < 0.002) return;
    function pass(m, src, to, k) { m.uniforms.tS.value = src.texture; m.uniforms.uPx.value.set(1 / src.width, 1 / src.height); if (m.uniforms.uK) m.uniforms.uK.value = k; self.gM.material = m; r.setRenderTarget(to); r.render(self.gS, self.pCam); }
    pass(this.gB, this.rt, g[0], 0.94); for (i = 1; i < n; i++) pass(this.gD, g[i - 1], g[i]);
    if (this.pU.uSunP.value.z > 0.01 && B.y > 0) pass(this.gR, g[1], this.ray);
    var c = r.autoClear; r.autoClear = false; for (i = n - 1; i > 0; i--) pass(this.gA, g[i], g[i - 1], 0.92); r.autoClear = c;
  };

  // ------------------------------------------- the light barrier: the frame itself is glass
  F._shards = function () {
    var rad = [0, 0.09, 0.2, 0.36, 0.58, 0.88, 1.3, 1.95, 3.2, 5], sec = 18, P = [], Ce = [], Rn = [], Ba = [], pt = [], i, j, k, rr = L.rng(77);
    for (i = 0; i < rad.length; i++) { pt[i] = []; for (j = 0; j < sec; j++) { var a = (j + (i ? (rr() - 0.5) * 0.75 : 0) + (i % 2) * 0.5) / sec * 2 * PI, r = rad[i] * (1 + (rr() - 0.5) * 0.3); pt[i][j] = [Math.cos(a) * r, Math.sin(a) * r]; } }
    function tri(a, b, c) { var cx = (a[0] + b[0] + c[0]) / 3, cy = (a[1] + b[1] + c[1]) / 3, q = [rr(), rr(), rr()]; [a, b, c].forEach(function (p, n) { P.push(p[0], p[1], 0); Ce.push(cx, cy); Rn.push(q[0], q[1], q[2]); Ba.push(n === 0 ? 1 : 0, n === 1 ? 1 : 0, n === 2 ? 1 : 0); }); }
    for (i = 0; i < rad.length - 1; i++) for (j = 0; j < sec; j++) { k = (j + 1) % sec; if (i) { if (rr() < 0.5) { tri(pt[i][j], pt[i + 1][j], pt[i + 1][k]); tri(pt[i][j], pt[i + 1][k], pt[i][k]); } else { tri(pt[i][j], pt[i + 1][j], pt[i][k]); tri(pt[i][k], pt[i + 1][j], pt[i + 1][k]); } } else tri(pt[0][0], pt[1][j], pt[1][k]); }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('aCe', new T.Float32BufferAttribute(Ce, 2)); g.setAttribute('aRn', new T.Float32BufferAttribute(Rn, 3)); g.setAttribute('aBa', new T.Float32BufferAttribute(Ba, 3));
    this.gU = { tD: { value: null }, uC: { value: new T.Vector2() }, uAsp: { value: 1 }, uTm: { value: 0 }, uCrackT: { value: 0.3 }, uCalm: { value: 0 } };
    this.glass = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: this.gU, transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide,
      vertexShader: 'attribute vec2 aCe; attribute vec3 aRn,aBa; uniform vec2 uC; uniform float uAsp,uTm,uCrackT,uCalm; varying vec2 vU; varying vec3 vB; varying float vF,vR,vL; void main(){ vec2 A=vec2(1./uAsp,1.); vec2 rest=uC+position.xy*A; vU=rest*.5+.5; vB=aBa; vR=length(position.xy); float R=length(aCe); float t=max(0.,uTm-uCrackT-R*.10-aRn.x*.14)*(1.-uCalm); vec2 o=position.xy-aCe; float an=(aRn.y-.5)*9.*t; float fl=cos((aRn.z*7.+3.)*t); o=mat2(cos(an),-sin(an),sin(an),cos(an))*o; o.x*=mix(1.,fl,step(.001,t)); vL=.75+.45*fl; vec2 dir=normalize(aCe+1e-4); float z=1.+t*(1.2+3.4*aRn.x); vec2 p=(aCe+dir*t*(.7+2.2*aRn.z)+vec2(0.,-1.1*t*t))*mix(1.,z,.6)+o*z; float pre=smoothstep(R*.16,R*.16+.05,uTm)*.012*(aRn.x-.3)*(1.-uCalm); p*=1.+pre; vF=1.-smoothstep(.45,.95,t); if(uCalm>.5) vF=1.-smoothstep(uCrackT,uCrackT+.7,uTm); gl_Position=vec4(uC+p*A,0.,1.); }',
      fragmentShader: 'precision highp float; varying vec2 vU; varying vec3 vB; varying float vF,vR,vL; uniform sampler2D tD; uniform float uTm,uCrackT; void main(){ vec3 c=texture2D(tD,clamp(vU,.001,.999)).rgb; float l=dot(c,vec3(.2126,.7152,.0722)); l=smoothstep(.02,.62,l); c=vec3(l)*vL; vec3 w=fwidth(vB); float e=min(min(vB.x/w.x,vB.y/w.y),vB.z/w.z); float front=uTm*7.5; float on=smoothstep(front,front-.35,vR); float thick=1.6+3.*smoothstep(1.4,0.,vR); c=mix(c,vec3(1.),smoothstep(thick,thick-1.4,e)*on); c+=smoothstep(.22,0.,abs(vR-front))*.5; c+=smoothstep(uCrackT-.08,uCrackT,uTm)*.035*vF; gl_FragColor=vec4(c,vF);\n#include <colorspace_fragment>\n}'
    })); this.glass.frustumCulled = false; this.glass.visible = false; this.glass.renderOrder = 5; this.pScene.add(this.glass);
  };

  F.resize = function (w, h, pr) { this.rt.setSize(Math.max(2, Math.floor(w * pr)), Math.max(2, Math.floor(h * pr))); this.rtB.setSize(this.rt.width, this.rt.height); for (var i = 0, gw = this.rt.width, gh = this.rt.height; i < 6; i++) { gw = Math.max(2, gw >> 1); gh = Math.max(2, gh >> 1); this.gl[i].setSize(gw, gh); if (i === 1) this.ray.setSize(gw, gh); } this.asp = w / h; this.pU.uAsp.value = this.gU.uAsp.value = this.asp; this.cam.aspect = this.asp; };

  // ------------------------------------------------------------- small helpers
  F.shake = function (k) { this.trauma = Math.min(1, this.trauma + k); };
  F.doFlash = function (k) { if (this.reduce || this.real - this.lastFlash < 0.4) return; this.lastFlash = this.real; this.flash = Math.max(this.flash, k); };
  F.slow = function (sec, k) { this.tsHold.push(sec, k); if (this.tsHold.length > 8) this.tsHold.splice(0, 2); };
  F.shock = function (k, x, y) { this.shockT = 0; this.shockK = k; this.shockAt.set(x === undefined ? this.pU.uVP.value.x : x, y === undefined ? this.pU.uVP.value.y : y); };
  F._acc = function () { var a = this.world.pal.accent; this._ac = this._ac || [0, 0, 0]; this._ac[0] = a.r; this._ac[1] = a.g; this._ac[2] = a.b; return this._ac; };
  F.reset = function () {
    this.trauma = this.flash = this.drain = this.fovKick = this.fovV = this.roll = this.rollV = this.camY = this.camYV = this.suck = 0; this.tsHold.length = 0; this.piece = null; this.shockT = 9; this.holdT = this.shardT = -1; this.glass.visible = false; this.slT = 9; this.trA = 0; this.streak = 0; this.calm = 0; this.runner.hold = 0; this.lbSoon = false; this.hitDrain = 0;
  };

  // ------------------------------------------------------- one-shot reactions
  F.on = function (e, sim, k) {
    var x = sim.x, y = sim.y, u = sim.u, i, a, st = this.world.stage, W = WAKE[st], acc;
    switch (e) {
      case 'jump': this.ring(x, 0, 0, 0.3, 1.7 + k, 0.4, 0.22, W[2], 0.85, 0, 0.35, 0); this.camYV -= 1.7;
        for (i = 0; i < 12; i++) { a = i / 12 * 2 * PI; this.emit(x + Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3, Math.cos(a) * 4, rnd(0.6, 1.8), Math.sin(a) * 3 + u * 0.12, 0.5, 0.2, W[2], 0, 2, 4, 0.12, 0, 0, 0); } break;
      case 'land': case 'slam':
        var big = e === 'slam' ? 1 : 0, r = 1.6 + 2.6 * k + big * 2.2; this.ring(x, 0, 0, 0.3, r, 0.42, 0.2 + 0.2 * k, W[3], 0.9, 0, 0.3, 0); this.shake(0.12 + 0.2 * k + big * 0.28); this.camYV -= 2.2 + big * 2.4;
        if (big) this.ring(x, 0.01, 0, 1.6, 2.8 + k, 0.5, 1, C.white, 1, 0, 0.6, 1);
        for (i = 0; i < 12 + 22 * k + big * 14; i++) { a = Math.random() * 2 * PI; var s = rnd(3, 7 + 9 * k); this.emit(x + Math.cos(a) * 0.4, 0.1, Math.sin(a) * 0.4, Math.cos(a) * s, rnd(1.5, 4.5 + 3 * k), Math.sin(a) * s * 0.5 + u * 0.15, rnd(0.4, 0.8), rnd(0.05, 0.13), W[i % 4], 0, 14, 1.5, 0.15, 1, 2, 0); } break;
      case 'slide': this.shake(0.06); this.camYV -= 1.2; break;
      case 'lane': this.rollV -= k * (1.1 + 0.5 * L.intensity(sim.p)); for (i = 0; i < 7; i++) this.emit(x - k * 0.2, rnd(0.1, 0.3), rnd(-0.2, 0.3), -k * rnd(3, 8), rnd(0.5, 2), u * 0.12, 0.4, 0.16, W[2], 0, 2, 4, 0.12, 0, 0, 0); break;
      case 'spark': var o = this.picks[this.pi++ % 8]; o.visible = true; o.userData.t = 0; o.userData.x = k.x - x; o.userData.y = k.y; this.ring(k.x, k.y, 0, 0.15, 0.95, 0.28, 0.12, C.gold, 1, 1, 0, 0);
        for (i = 0; i < 6; i++) { a = Math.random() * 2 * PI; this.emit(k.x, k.y, 0, Math.cos(a) * 5, Math.sin(a) * 5, rnd(0, 6), 0.35, 0.05, C.gold, 0.6, 4, 2, 0, 0, 1, 0.7); } this.streak = (this.streak || 0) + 1; break;
      case 'near': this.slT = 0; this.slSide = k; this.slash.visible = true; this.slow(0.06, 0.22); this.fovV += 26;
        for (i = 0; i < 16; i++) this.emit(x + k * 0.55, y + rnd(0.3, 1.7), rnd(-0.6, 0.6), k * rnd(1, 6), rnd(-2, 5), u * 0.3 + rnd(4, 14), rnd(0.25, 0.5), 0.05, i % 3 ? C.white : C.gold, 0.5, 8, 1, 0, 0, 1, 0.9); break;
      case 'hit': this.slow(0.09, 0.001); this.slow(0.25, 0.3); this.shake(0.75); this.hitDrain = 1; this.doFlash(0.35); this.chunks(k.x, k.kind === 'high' ? 2 : 0.9, -0.4, 0.9, 0.7, KIND[k.kind], 26, u, 0); this.shock(0.6, this.pU.uRun.value.x, this.pU.uRun.value.y); this.burst(k.x, 1, C.white, 14); break;
      case 'smash': this.shake(0.3); this.chunks(k.x, k.kind === 'high' ? 2 : 1, -0.6, 0.9, 0.9, KIND[k.kind], k.kind === 'low' ? 22 : 36, u, 0); this.slow(0.04, 0.3); acc = this._acc(); this.ring(k.x, 1, -0.5, 0.4, 3.4, 0.35, 0.3, acc, 0.9, 1, 0, 0); this.burst(k.x, 1.1, acc, 22); break;
      case 'over': this.suck = 0.0001; this.overT = 0; break;
      case 'death': this.shake(0.5); break;
      case 'bounce': this.shake(0.3 / k); this.ring(x, 0, 0, 0.2, 1.8, 0.4, 0.2, W[2], 0.8, 0, 0.2, 0); for (i = 0; i < 14; i++) { a = Math.random() * 2 * PI; this.emit(x, 0.1, 0, Math.cos(a) * 3, rnd(1, 3), Math.sin(a) * 3, 0.6, 0.22, W[2], 0, 3, 3, 0.2, 0, 0, 0); } break;
      case 'overtake': this.fovV += 14; if (k.key === 'lightning') { this.doFlash(0.3); for (i = 0; i < 26; i++) this.emit(k.side * 6 + rnd(-1, 1), rnd(0.5, 6), rnd(-10, 2), rnd(-6, 6), rnd(-8, 8), rnd(0, 20), 0.4, 0.07, i % 2 ? C.star : C.white, 0.8, 0, 1, 0, 0, 1, 1); } break;
    }
  };
  F.burst = function (x, y, c, n) { for (var i = 0; i < n; i++) { var a = Math.random() * 2 * PI, s = rnd(4, 13); this.emit(x, y, -0.3, Math.cos(a) * s, Math.sin(a) * s, rnd(0, 16), rnd(0.25, 0.5), 0.07, i % 3 ? c : C.white, 0.4, 6, 1.2, 0, 0, 1, 0.8); } };
  F.dropStreak = function () { this.streak = 0; };

  F.step = function (foot, sim, f, wheel) { // a foot touches down
    var p = this.runner.footPos[foot], W = WAKE[this.world.stage], u = sim.u, i;
    if (sim.over > 0) { this.ring(p.x, 0.02, -0.1, 0.3, 0.55, 0.45, 0.2, this._acc(), 1, 0, 1, 2); }
    var n = 2 + Math.round(4 * f); for (i = 0; i < n; i++) this.emit(p.x + rnd(-0.1, 0.1), 0.08, 0.15, rnd(-1.2, 1.2), rnd(0.6, 2), u * 0.1 + rnd(0, 2), rnd(0.35, 0.6), rnd(0.10, 0.2), W[2], 0, 1, 3, 0.35, 0, 0, 0);
  };

  // -------------------------------------------------------------- set pieces
  F.start = function (name) { this.piece = name; this.pieceT = 0; this.fling = false; };
  // Called for sim events that open a set piece. Returns nothing; talks to audio through OL.say.
  F.soon = function (st) { if (st === 2) { OL.say('soundBarrier', { phase: 'choke' }); this.start('choke'); } if (st === 6) { OL.say('lightBarrier', { phase: 'drain' }); this.start('drain'); this.lbSoon = true; } };
  F.stage = function (st, up, sim) {
    var W = this.world, i;
    if (!up) { W.setStage(st, 0.8); this.piece = null; this.glass.visible = false; this.shardT = -1; return; }
    if (st === 1) { W.setStage(1, 2); this.fovV += 40; }
    if (st === 2) {
      OL.say('soundBarrier', { phase: 'break' }); W.setStage(2, 0.9); W.shock(); this.start('boom'); this.shock(1.15); this.shake(1); this.fovV += 150; this.doFlash(0.75); this.slow(0.25, 0.3);
      for (i = 0; i < 4; i++) this.ring(sim.x, 1.1, -0.5 - i * 1.6, 0.6 + i * 0.4, 9 + i * 6, 0.7 + i * 0.16, 0.7, C.white, 0.9, 1, 0, 0);
      this.ring(sim.x, 0, 0, 0.6, 15, 0.8, 1.6, C.white, 0.9, 0, 0, 0);
      for (i = 0; i < 260; i++) { var s = i % 2 ? 1 : -1; this.emit(s * rnd(4, 7), rnd(0.1, 0.8), -rnd(0, 90), s * rnd(8, 34), rnd(1, 9), rnd(0, 14), rnd(0.7, 1.7), rnd(0.25, 0.9), i % 3 ? C.salt : C.dust, 0, 4, 1.6, 0.5, 0, 0, 0); }
      for (i = 0; i < 90; i++) { s = i % 2 ? 1 : -1; this.emit(s * rnd(8, 16), rnd(2, 16), -rnd(10, 90), s * rnd(5, 26), rnd(-2, 14), rnd(4, 30), rnd(0.9, 1.8), rnd(0.15, 0.5), i % 3 ? BODY[1] : C.smoke, 0, 9, 0.6, 0.4, 0, 2, 0); }
    }
    if (st === 3) { W.setStage(3, 1.15); this.start('leaveEarth'); this.fovV += 60; }
    if (st === 4) { W.setStage(4, 1.1); this.start('slingshot'); }
    if (st === 5) { W.setStage(5, 1.0); this.start('starbow'); this.fovV += 50; }
    if (st === 6) { // the glass is already cracking when we get here
      W.setStage(6, 0.01); if (this.shardT < 0) this._crack(sim); this.start('beyond'); this.fovV += 230; this.shake(1); this.shock(1.8); this.runner.hold = 0; this.drain = 0; this.lbSoon = false; this.holdT = -1; this.doFlash(0.55);
      for (i = 0; i < 160; i++) { var a = Math.random() * 2 * PI, r = rnd(3, 9); this.emit(Math.cos(a) * r, Math.sin(a) * r + 1.4, -rnd(2, 60), Math.cos(a) * 9, Math.sin(a) * 9, rnd(40, 120), rnd(0.5, 1.1), rnd(0.05, 0.16), i % 4 ? C.ink : C.red, 0, 0, 0.3, 0, 0, 1, 1.4); }
      for (i = 0; i < 3; i++) this.ring(sim.x, 1.2, -2 - i * 3, 0.5, 16 + i * 8, 0.7 + i * 0.2, 0.8, i ? C.ink : C.red, 0.85, 1, 0, 0);
    }
  };
  F._crack = function () { // photograph the last frame of this side of light, then break it
    var t = this.rt; this.rt = this.rtB; this.rtB = t; this.shardT = 0; this.glass.visible = true; this.gU.tD.value = this.rtB.texture; this.gU.uCalm.value = this.reduce ? 1 : 0;
    var r = this.runner.footPos[0], v = this._v = this._v || new T.Vector3(); v.set(r.x, 0.03, r.z).project(this.cam); this.gU.uC.value.set(clamp(v.x, -0.8, 0.8), clamp(v.y, -0.9, 0.5));
  };

  F._pieces = function (rdt, sdt, sim) {
    var M = this.world.mod, p = sim.p, S = L.STAGES, st = this.world.stage, t, q, k;
    this.pieceT += sdt; t = this.pieceT;
    M.bendX = M.bendY = 0; M.giant = -1; M.earthUp = 1; M.glow = 0; this.heatX = 0; this.tight = 0; this.camPitch = 0; this.camRollX = 0; this.blurX = 0; this.fovX = 0; this.pitchUp = 0; this.calm = 0;
    // resting values for the relativistic sky
    var g5 = clamp((p - S[5].p) / (S[6].p - S[5].p), 0, 1);
    M.beta = st === 5 ? lerp(0.62, 0.93, g5) : st === 4 ? lerp(0, 0.18, clamp((p - S[4].p) / 37, 0, 1)) : 0; M.bow = st === 5 ? 1 : 0; M.bowR = lerp(0.66, 0.46, g5);
    switch (this.piece) {
      case 'choke': k = clamp((p - (S[2].p - 1.5)) / 1.5, 0, 1); this.tight = k; this.trauma = Math.max(this.trauma, 0.25 + 0.4 * k); this.fovX = -20 * k * k; this.blurX = 0.35 * k; if (p < S[2].p - 3) this.piece = null; break;
      case 'boom': this.blurX = 0.8 * Math.exp(-t * 2.5); if (t > 2.4) this.piece = null; break;
      case 'leaveEarth':
        q = smooth(0, 1.1, t) * (1 - smooth(1.9, 3.1, t)); M.bendY = 1.7 * q; this.camPitch = 0.13 * q; k = smooth(0, 0.35, t) * (1 - smooth(1.95, 2.15, t)); this.heatX = 1.7 * k; if (t < 2) this.trauma = Math.max(this.trauma, 0.62 * k); this.blurX = 0.5 * k; this.calm = smooth(1.95, 2.3, t) * (1 - smooth(3.4, 5, t)); M.earthUp = smooth(1.5, 3.2, t); this.fovX = 12 * k - 8 * this.calm;
        if (t < 2.0 && sdt > 0) for (var i = 0; i < 5; i++) this.emit(sim.x + rnd(-1.2, 1.2), rnd(0.2, 2.4), rnd(-1.5, 0), rnd(-2, 2), rnd(-1, 3), rnd(16, 40), rnd(0.3, 0.7), rnd(0.06, 0.18), i % 2 ? C.hot : C.ember, 0.75, 0, 0.6, 0, 0, 1, 1);
        if (t > 5) this.piece = null; break;
      case 'slingshot':
        q = clamp(t / 3.1, 0, 1); M.giant = q < 1 ? q : -1; k = Math.sin(clamp(q * 1.12, 0, 1) * PI); M.bendX = 1.7 * k; this.camRollX = -0.24 * k; this.blurX = 0.3 * k; if (t < 2.4) this.trauma = Math.max(this.trauma, 0.3 * k);
        if (q > 0.76 && !this.fling) { this.fling = true; this.fovV += 150; this.shake(0.6); this.shock(1.1); this.world.mod.pulse = 1; for (i = 0; i < 70; i++) this.emit(rnd(4, 9), rnd(0, 6), -rnd(0, 40), rnd(-8, 4), rnd(-2, 4), rnd(30, 80), rnd(0.4, 0.9), rnd(0.06, 0.2), i % 2 ? C.rock : C.dust, 0, 0, 0.4, 0, 0, 1, 1.2); }
        if (t > 3.5) this.piece = null; break;
      case 'starbow': q = smooth(0, 2.4, t); M.beta = lerp(0.1, 0.62 + 0.2 * Math.sin(q * PI), q); M.bow = smooth(0.25, 1.7, t); M.bowR = lerp(2.2, 0.66, 1 - Math.pow(1 - clamp(t / 2.4, 0, 1), 3)); this.blurX = 0.25 * Math.sin(q * PI); if (t > 0.9 && !this.fling) { this.fling = true; this.shock(0.8); } if (t > 2.6) this.piece = null; break;
      case 'drain': k = clamp((p - (S[6].p - 2.4)) / 2.37, 0, 1); M.bowR = Math.max(0.012, 0.46 * Math.pow(1 - k, 1.25)); M.beta = lerp(0.93, 0.985, k); this.drain = smooth(0.08, 0.85, k); this.lbK = k; this.fovX = -30 * smooth(0.3, 1, k); this.runner.hold = smooth(0.72, 1, k); if (p < S[6].p - 4) { this.piece = null; this.drain = 0; this.runner.hold = 0; this.lbSoon = false; } break;
      case 'beyond': this.blurX = 1.1 * Math.exp(-t * 1.8); this.fovX = 6 * Math.exp(-t); if (t > 3) this.piece = null; break;
    }
    if (M.pulse > 0) { M.pulse += sdt * 230; if (M.pulse > 330) M.pulse = 0; }
    if (st < 5) M.bow = 0;
  };

  // How fast should game time run right now? Called with real time, before the sim steps.
  F.timeScale = function (rdt, sim) {
    var h = this.tsHold, ts = 1;
    sim.cap = this.lbSoon ? L.STAGES[6].p - 0.01 : 0;       // sparks and overdrive must not skip the hold
    if (h.length) { ts = h[1]; h[0] -= rdt; if (h[0] <= 0) h.splice(0, 2); }
    if (this.lbSoon && !sim.dead) {
      var pL = L.STAGES[6].p, k = this.lbK || 0;
      if (this.holdT < 0) { ts = Math.min(ts, lerp(1, 0.26, smooth(0.5, 0.95, k))); if (sim.p >= pL - 0.014) { this.holdT = 0; OL.say('lightBarrier', { phase: 'hold' }); this.runner.foot = 1; } }
      if (this.holdT >= 0) {
        this.holdT += rdt; ts = 0.005; this.runner.hold = 1; this.runner.foot = 1 - smooth(0.92, 1.08, this.holdT);
        if (this.holdT > 1.1 && this.shardT < 0) { OL.say('lightBarrier', { phase: 'break' }); this._crack(sim); this.shake(0.5); }
        if (this.shardT > 0.3) { ts = 1; sim.cap = 0; if (sim.p < pL) sim.p = pL; }
      }
    }
    return this.lastTs = ts;
  };

  // ----------------------------------------------------------- every frame
  F.update = function (sdt, rdt, sim, f, view) {
    var W = this.world, st = W.stage, R = this.runner, u = sim.u, v = sim.v, x = sim.x, y = R.dead ? R.dy : sim.y, i, run = view.mode === 'run', acc = W.pal.accent, over = sim.over > 0 && run;
    this.t += sdt; this.real += rdt; this.uT.value = this.t; this.uS.value = W.scroll;
    if (!view.piecesOff) this._pieces(rdt, sdt, sim);
    var red = this.reduce, M = W.mod;

    // overdrive: pull in for 150 ms, then burst
    if (this.suck > 0) { this.overT += rdt; this.suck = Math.sin(clamp(this.overT / 0.15, 0, 1) * PI * 0.5); if (this.overT > 0.15) { this.suck = 0; var ac = this._acc(); this.shock(1.4, this.pU.uRun.value.x, this.pU.uRun.value.y); this.fovV += 190; this.shake(0.45); M.pulse = 1; for (i = 0; i < 3; i++) this.ring(x, 1, -0.4 - i, 0.5, 7 + 4 * i, 0.5 + i * 0.12, 0.6, i % 2 ? C.white : ac, 0.95, 1, 0, 0); this.ring(x, 0, 0, 0.5, 9, 0.6, 1, ac, 0.9, 0, 0, 0); this.burst(x, 1, ac, 50); } }
    M.glow = over ? 0.8 + 0.2 * Math.sin(this.t * 9) : Math.max(M.glow, view.beat * 0.10 * f);

    // what gets kicked up behind the runner
    var ground = !R.dead && sim.jumpT < 0 && view.mode !== 'end', WK = WAKE[st];
    this.wakeAcc += sdt * (ground ? (6 + 70 * f) : 10 * f) * (view.mode === 'menu' ? 0 : 1);
    while (this.wakeAcc >= 1) { this.wakeAcc -= 1; i = Math.random(); this.emit(x + rnd(-0.35, 0.35), rnd(0.05, 0.25), 0.3, rnd(-2.5, 2.5), rnd(1, 3.5 + 3 * f), u * rnd(0.12, 0.3), rnd(0.5, 1.0), i < 0.3 ? rnd(0.12, 0.3) : rnd(0.035, 0.085), WK[Math.floor(Math.random() * 4)], st >= 3 && st <= 5 ? 0.55 : 0, 3, 1, 0.1, 0, i < 0.3 ? 0 : st >= 3 ? 1 : 2, st >= 3 && i >= 0.3 ? 0.8 : 0); }
    // slide: two trails of bouncing sparks from the shoes
    if (sim.slideT > 0 && !R.dead) { this.stepAcc += sdt * 130; while (this.stepAcc >= 1) { this.stepAcc -= 1; var fp = R.footPos[Math.random() < 0.5 ? 0 : 1]; this.emit(fp.x, 0.08, Math.min(fp.z, 0.2), rnd(-2.5, 2.5), rnd(1.5, 6), rnd(6, 16) + u * 0.1, rnd(0.35, 0.8), rnd(0.045, 0.085), Math.random() < 0.35 ? C.gold : C.hot, st === 0 || st === 2 || st === 6 ? 0 : 0.8, 16, 0.4, 0, 1, 1, 0.9); } }

    // air, vapour, heat
    var rx = this.wU.uPos.value.set(x, y - (sim.slideT > 0 ? 0.45 : 0), 0), air = smooth(230, 420, v) * (st < 3 ? 1 : 0.55) * (run && !R.dead ? 1 : 0) * (1 - this.calm) * (1 - this.drain);
    this.wU.uA.value = air * 0.8; this.wMesh.visible = air > 0.01; this.wU.uCone.value = smooth(800, 1100, v); this.wU.uTight.value = this.tight; this.wU.uC.value.copy(H(st === 6 ? '#2A2540' : '#FFFFFF'));
    var heat = (smooth(4200, 9000, v) * (st >= 3 ? 0.55 : 1) * (st === 6 ? 0.8 : 1) + this.heatX) * (1 - this.calm) * (1 - this.drain), vap = smooth(800, 1150, v) * (1 - smooth(1500, 4200, v)) + this.tight * 0.8;
    var b = this.bow, bA = run && !R.dead ? Math.min(1.25, Math.max(heat * 0.85, vap * 0.7)) : 0; b.m.visible = bA > 0.02;
    if (b.m.visible) {
      b.u.uA.value = bA; b.u.uPos.value.set(x, y + (sim.slideT > 0 ? 0.55 : 1.05), -1.75 + 0.2 * this.tight - this.heatX * 0.1); var w = lerp(1.25, 0.86, this.tight) + this.heatX * 0.16; b.u.uSc.value.set(w, w * 1.08, 2.7 + this.heatX * 0.9); b.u.uTr.value = this.tight * 1.5 + this.heatX * 0.7;
      if (heat > vap) { b.u.uC1.value.copy(H('#FFE9B0')); b.u.uC2.value.copy(H(st === 5 ? '#6FA0FF' : st === 6 ? '#FF4D2E' : '#FF6A14')); b.u.uAdd.value = st === 6 || st === 2 ? 0.1 : 0.6; } else { b.u.uC1.value.copy(H('#FFFFFF')); b.u.uC2.value.copy(H('#FFFFFF')); b.u.uAdd.value = 0; }
    }
    this.embAcc += sdt * heat * 34 * (run && !R.dead ? 1 : 0); while (this.embAcc >= 1) { this.embAcc -= 1; i = Math.random() * 2 * PI; this.emit(x + Math.cos(i) * 0.6, y + 1 + Math.sin(i) * 0.8, -0.8, Math.cos(i) * 2, Math.sin(i) * 2 + 1, rnd(8, 22), rnd(0.35, 0.8), rnd(0.03, 0.08), st === 5 ? C.star : i < 3 ? C.hot : C.ember, st === 6 || st === 2 ? 0 : 0.8, 0, 0.5, 0, 0, 1, 0.8); }
    var fl = this.flame, fA = over ? Math.min(1, sim.over * 3) : Math.min(1, this.heatX * 0.62); fl.m.visible = fA > 0.01;
    if (fl.m.visible) { fl.u.uA.value = fA; fl.u.uPos.value.set(x, y + (sim.slideT > 0 ? 0.6 : 1.02), 0.35); fl.u.uSc.value.set(over ? 0.92 : 1.15, sim.slideT > 0 ? 0.8 : over ? 1.3 : 1.45, over ? 1.7 : 2.3); fl.u.uTr.value = 0.8; fl.u.uFl.value = 1; if (over) fl.u.uC1.value.copy(acc); else fl.u.uC1.value.copy(H('#FF5A14')); fl.u.uC2.value.copy(H('#FFF6D8')); fl.u.uAdd.value = st === 0 || st === 2 || st === 6 ? 0 : 0.35; }
    R.rimC.value.copy(acc); if (st === 5) R.rimC.value.copy(H('#8FB4FF')); R.rimU.value = Math.max(over ? 0.9 : 0, (run && !R.dead ? 1 : 0) * Math.max(smooth(L.LIGHT * 0.07, L.LIGHT * 0.12, v) * 0.85 * (1 - this.drain), sim.invuln > 0 ? 0.55 + 0.35 * Math.sin(this.real * 14) : 0, heat * 0.5));

    // speed lines
    var s = this.sU; s.uPh.value = (s.uPh.value + u * sdt * 1.15) % 18000; s.uAmt.value = clamp((f - 0.06) * 1.15, 0, 1) * (run || view.mode === 'dead' ? 1 : 0) * (1 - 0.85 * this.calm) * (1 - 0.9 * this.drain) * (red ? 0.35 : 1) * this.lite; s.uLen.value = 1.2 + u * 0.13; s.uA.value = lerp(0.35, 0.85, f); s.uSpace.value = st >= 3 ? 1 : 0;
    if (st === 6) { s.uC1.value.copy(W.pal.line); s.uC2.value.copy(W.pal.line); } else if (st === 5) { s.uC1.value.copy(H('#8FC0FF')); s.uC2.value.copy(H('#FF5A4A')); } else { s.uC1.value.copy(H('#FFFFFF')); s.uC2.value.copy(W.pal.kerb2); if (st === 2) { s.uC1.value.copy(H('#C9B79A')); s.uC2.value.copy(H('#B9A78E')); } }
    s.uAdd.value = st >= 3 && st <= 5 ? 0.7 : 0;

    // slash, sparks spiralling in, streak ribbon
    if (this.slT < 0.3) { this.slT += rdt; this.slU.uK.value = this.slT / 0.3; var sd = this.slSide; this.slash.position.set(x + sd * 1.0, y + 1.0, 0.7); this.slash.rotation.set(0, sd * -0.95, sd * 0.42); this.slash.scale.set(4.2, 1.5, 1); if (sd > 0) this.slash.scale.x = -4.2; this.slU.uC.value.copy(H('#FFD21E')); } else this.slash.visible = false;
    for (i = 0; i < 8; i++) { var o = this.picks[i], d = o.userData; if (d.t < 0.26) { d.t += sdt; var q = clamp(d.t / 0.26, 0, 1), an = q * 9 + i, rr = (1 - q) * 0.75; o.position.set(x + d.x * (1 - q) + Math.cos(an) * rr, lerp(d.y, y + 1.1, q) + Math.sin(an) * rr, 0.2); o.scale.setScalar(1.1 - q * 0.8); o.rotation.y = an; } else o.visible = false; }
    var want = (this.streak || 0) >= 10 && run ? 1 : 0; this.trA += (want - this.trA) * Math.min(1, rdt * 5); this.trail.visible = this.trA > 0.02;
    this.trAcc += sdt; while (this.trAcc > 1 / 60) { this.trAcc -= 1 / 60; if (this.trAcc > 0.1) this.trAcc = 0; for (i = TN - 1; i > 0; i--) { this.trH[i * 2] = this.trH[i * 2 - 2]; this.trH[i * 2 + 1] = this.trH[i * 2 - 1]; } this.trH[0] = x; this.trH[1] = y; }
    if (this.trail.visible) { for (i = 0; i < TN; i++) { var hz = 0.25 + i * 0.24, hw = 0.11 * (1 - i / TN) + 0.02; for (var j = 0; j < 2; j++) { var n = (i * 2 + j) * 3; this.trP[n] = this.trH[i * 2] + (j ? hw : -hw); this.trP[n + 1] = 0.75 + this.trH[i * 2 + 1] * 0.8 - i * 0.012 + Math.sin(this.t * 12 - i * 0.5) * 0.05; this.trP[n + 2] = hz; } } this.trail.geometry.attributes.position.needsUpdate = true; this.trU.uA.value = this.trA * 0.85; }

    this.P.flush(); this.D.flush(); this.R.flush();
    this._camera(sdt, rdt, sim, f, view);

    // full-screen pass values
    var U = this.pU, V = this._v2 = this._v2 || new T.Vector3();
    V.set(this.camLook.x * 0.0 + x * 0.3, 1.2, -120).project(this.cam); U.uVP.value.set(clamp(V.x * 0.5 + 0.5, 0.2, 0.8), clamp(V.y * 0.5 + 0.5, 0.2, 0.85));
    V.set(x, y + 0.9, 0).project(this.cam); if (view.mode !== 'run') V.set(0, -0.2, 0); U.uRun.value.set(clamp(V.x * 0.5 + 0.5, 0, 1), clamp(V.y * 0.5 + 0.5, 0, 1));
    this.flash = Math.max(0, this.flash - rdt * 3.4); this.hitDrain = Math.max(0, (this.hitDrain || 0) - rdt * 1.5); this.shockT += Math.max(sdt, rdt * 0.4);
    var bl = red || view.mode === 'menu' ? 0 : (Math.pow(f, 1.25) * 0.62 + this.blurX + (over ? 0.25 : 0)) * (1 - this.calm * 0.8) * (1 - this.drain);
    U.uBlur.value = bl; U.uFr.value = red ? 0 : (0.15 * f + 0.75 * f * f + this.trauma * 0.8 + (over ? 0.35 : 0)) * (1 - this.drain) * (view.mode === 'menu' ? 0 : 1);
    U.uVig.value = lerp(0.12, 0.42, f) * (st === 6 ? 0.35 : 1) + this.drain * 0.3; U.uDrain.value = clamp(Math.max(this.drain, this.hitDrain * 0.95), 0, 1); U.uCrush.value = this.drain;
    U.uFlash.value = red ? 0 : this.flash; U.uSuck.value = red ? 0 : this.suck; var sk = this.shockT < 0.9 && !red ? this.shockK * (1 - this.shockT / 0.9) : 0; U.uShock.value.set(this.shockAt.x, this.shockAt.y, this.shockT * 2.1, sk);
    U.uTint.value.set(acc.r, acc.g, acc.b, over ? 0.2 : 0);
    if (this.shardT >= 0) { this.shardT += rdt; this.gU.uTm.value = this.shardT; if (this.shardT > 1.9) { this.shardT = -1; this.glass.visible = false; } }
  };

  // ----------------------------------------------------------------- camera
  function wob(t, s) { return Math.sin(t * 13.1 + s) * 0.5 + Math.sin(t * 21.7 + s * 2.3) * 0.3 + Math.sin(t * 34.9 + s * 4.1) * 0.2; }
  F.camLook = new T.Vector3(); var _t = new T.Vector3(), _m = new T.Vector3();
  F._camera = function (sdt, rdt, sim, f, view) {
    var cam = this.cam, tall = this.asp <= 1.1, red = this.reduce, h = Math.min(rdt, 0.05), n;
    this.trauma = Math.max(0, this.trauma - rdt * 1.25);
    for (n = 0; n < 2; n++) { var e = h / 2; this.fovV += (-this.fovKick * 60 - this.fovV * 11) * e; this.fovKick += this.fovV * e; this.rollV += (-this.roll * 210 - this.rollV * 15) * e; this.roll += this.rollV * e; this.camYV += (-this.camY * 150 - this.camYV * 16) * e; this.camY += this.camYV * e; }
    var fov = lerp(62, 108, f) + (this.fovX || 0) + clamp(this.fovKick, -20, 26); if (red) fov = Math.min(75, fov); fov = clamp(fov, 34, 124);
    // the plan's angle, measured on a 1.4:1 frame, so wide and tall screens both see all three lanes
    var tan = Math.tan(fov * PI / 360) * (tall ? 1.02 : 0.72), vf = 2 * Math.atan(tan) * 180 / PI;
    var d = tall ? lerp(8.8, 6.2, f) : lerp(6.9, 6.5, f), hgt = tall ? lerp(4.3, 3.7, f) : lerp(3.5, 3.2, f);
    this.camX += (sim.x * (tall ? 0.78 : 0.6) - this.camX) * (1 - Math.exp(-sdt * 12));
    var foot = tall ? 0.42 : 0.5, pitch = Math.atan(hgt / d) - Math.atan(foot * tan) + (this.camPitch ? -this.camPitch : 0);
    _t.set(this.camX * 0.86 + sim.x * 0.1, hgt - Math.tan(pitch) * (d + 20), -20);

    // the menu looks at the runner's face, the end screen circles; both glide into the chase view
    var m = view.cam, th = 0, r = d, hy = hgt + this.camY * 0.16 + (sim.y || 0) * 0.26, me = m * m * (3 - 2 * m);
    var side = tall ? 0 : 1;
    if (me < 1) {
      var end = view.mode === 'end' || view.mode === 'dead', wth = (end ? 2.55 + Math.sin(this.real * 0.25) * 0.2 : 2.62 + Math.sin(this.real * 0.22) * 0.16) * (sim.x > 0.5 ? -1 : 1), wr = tall ? 7.2 : 5.2, wh = 1.35;
      th = lerp(wth, 0, me); r = lerp(wr, d, me); hy = lerp(wh, hy, me);
      var ox = side * 1.75, oy = tall ? (end ? -0.75 : -0.45) : 1.05; _m.set(sim.x + Math.cos(th) * -ox, oy, Math.sin(th) * ox); _t.lerpVectors(_m, _t, me * me * me); vf = lerp(tall ? 50 : 40, vf, me);
    }
    // in the stillness before light we lean in, low and to the side, to watch the foot
    var hc = this.runner.hold; this.hc = (this.hc || 0) + (hc - (this.hc || 0)) * (1 - Math.exp(-rdt * (hc > 0 ? 3.2 : 9)));
    if (this.hc > 0.002 && !red) { var q = this.hc; th += 0.62 * q; r *= 1 - 0.42 * q; hy = lerp(hy, 1.15, q); _m.set(sim.x + 0.35, 1.2, -3); _t.lerp(_m, q * 0.75); }
    cam.fov = vf; cam.updateProjectionMatrix();
    cam.position.set(lerp(sim.x, this.camX, me * (1 - (this.hc || 0))) + Math.sin(th) * r, hy, Math.cos(th) * r);
    var tr = red ? 0 : this.trauma * this.trauma, tt = this.real;
    cam.position.x += wob(tt, 1) * tr * 0.16; cam.position.y += wob(tt, 5) * tr * 0.12;
    cam.up.set(0, 1, 0); cam.lookAt(_t);
    cam.rotateX(wob(tt, 9) * tr * 0.035); cam.rotateY(wob(tt, 3) * tr * 0.03);
    cam.rotateZ((red ? 0 : this.roll + wob(tt, 7) * tr * 0.06) + (this.camRollX || 0) * (red ? 0.3 : 1) - (sim.x - this.camX) * 0.012);
    this.camLook.copy(_t); cam.updateMatrixWorld();
  };

  F.render = function () {
    var r = this.r; r.info.reset(); r.setRenderTarget(this.rt); r.render(this.scene, this.cam); this._spill(); r.setRenderTarget(null); this.pU.tD.value = this.rt.texture; r.render(this.pScene, this.pCam);
  };
  F.counts = function () { return { particles: this.P.alive(this.t), chunks: this.D.alive(this.t), rings: this.R.alive(this.t) }; };
  // debug: fire any one-shot by name
  F.fire = function (name, sim) {
    var k = L.intensity(sim.p);
    if (name === 'spark') this.on('spark', sim, { x: sim.x, y: 1 }); else if (name === 'near') { this.on('near', sim, 1); this.runner.near(1); }
    else if (name === 'hit' || name === 'smash') { this.on(name, sim, { x: sim.x, kind: 'block' }); if (name === 'hit') this.runner.hit(); }
    else if (name === 'lane') { this.on('lane', sim, 1); this.runner.lane(1, k); } else if (name === 'shock') this.shock(1.5); else if (name === 'flash') this.doFlash(0.8); else if (name === 'shake') this.shake(1);
    else if (name === 'over') { this.on('over', sim, k); this.runner.power(); } else this.on(name, sim, k);
  };
  OL.FX = FX;
})();
