/* Outrun Light: between the worlds. There is no cut and no loading screen: the planet you leave sinks away and turns to a ball behind you, a road
   of light unrolls ahead, you run it, and the next world grows until it is all there is. Everything here moves round the runner, who stays at the
   middle, as in the rest of the game. Steer to gather motes of light, which carry you faster. Miss them all and you still arrive. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  var BIG = 4200, WIDE = 7.5, KIND = { earth: 0, globe: 0, moon: 1, mars: 2, well: 3 };
  var NOISE = 'float h3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); } float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); } float fb(vec3 p){ return vn(p)*.5+vn(p*2.1+3.)*.27+vn(p*4.3+7.)*.15+vn(p*9.1)*.08; }\n';

  /** api: the same object the other modules get. */
  OL.Voyage = function (api) {
    var scene = api.scene, land = api.land, me = api.me, fx = api.fx, say = api.say, self = { on: false, s: 0, got: 0, line: 0 }, root = new T.Group(), sunD = land.skU.uSunD, uT = { value: 0 }, i;
    root.visible = false; scene.add(root);

    // ------------------------------------------------------------------------------------------ the worlds, whole
    function planet() {
      var U = { uKind: { value: 0 }, uA: { value: 0 }, uSun: sunD, uT: uT, tMap: { value: null }, uMap: { value: 0 }, uTurn: { value: 0 } };
      var body = new T.Mesh(new T.SphereGeometry(1, 128, 80), new T.ShaderMaterial({
        uniforms: U, transparent: true, depthWrite: false, vertexShader: 'varying vec3 vO,vN,vV; void main(){ vO=position; vN=normalize(mat3(modelMatrix)*position); vec4 w=modelMatrix*vec4(position,1.); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: 'precision highp float; varying vec3 vO,vN,vV; uniform vec3 uSun; uniform float uKind,uA,uT,uMap,uTurn; uniform sampler2D tMap;\n' + NOISE +
          'float crat(vec3 p){ vec3 i=floor(p); float m=9.; for(int a=0;a<8;a++){ vec3 g=i+vec3(mod(float(a),2.),mod(floor(float(a)/2.),2.),floor(float(a)/4.)); vec3 c=g+.25+.5*vec3(h3(g),h3(g+7.),h3(g+13.)); m=min(m,length(p-c)/(.16+.28*h3(g+21.))); } return smoothstep(1.,.75,m)*-.5+smoothstep(.22,.0,abs(m-1.))*.55; }\n' +
          'void main(){ vec3 n=normalize(vN), o=normalize(vO), v=normalize(vV); float ct=cos(uTurn), st=sin(uTurn); o.xz=mat2(ct,-st,st,ct)*o.xz; float nl=dot(n,uSun), nv=max(0.,dot(n,v)); vec3 c,air=vec3(0.); float day=smoothstep(-.12,.35,nl), thin=0.;\n' +
          ' if(uKind<.5+abs(o.x)*1e-9){ vec3 s; float sea; if(uMap>.5+abs(o.y)*1e-9){ vec2 q=vec2(atan(o.z,o.x)/6.28318+.5,acos(clamp(o.y,-1.,1.))/3.14159); s=texture2D(tMap,q).rgb; s*=s; sea=smoothstep(.02,.10,s.b-s.r*1.05); } else { float l=fb(o*2.3+4.); sea=1.-smoothstep(.49,.51,l); s=mix(mix(vec3(.05,.20,.05),vec3(.36,.27,.13),smoothstep(.52,.66,l)),vec3(.8),smoothstep(.78,.92,abs(o.y)+.2*(l-.5))); } s=mix(s,vec3(.008,.045,.14)+s*.25,sea); s=mix(s,s*1.35+vec3(.01),1.-sea);\n' +
          '  float cl=smoothstep(.55,.80,fb(vec3(o.x,o.y*1.8,o.z)*3.4+vec3(uT*.012,0.,fb(o*2.)*1.6))); vec3 r=reflect(-v,n); float gl=pow(max(0.,dot(r,uSun)),60.)*sea*(1.-cl); c=s*(.02+.95*day)+vec3(1.,.82,.55)*gl*1.6; c=mix(c,vec3(.80,.83,.88)*(.02+.72*day),cl*.66); float town=step(.62,vn(o*38.))*step(.5,vn(o*110.))*(1.-sea)*(1.-cl); c+=vec3(1.,.62,.25)*town*(1.-smoothstep(-.12,.08,nl))*1.4; c+=vec3(1.,.38,.12)*smoothstep(.16,.0,abs(nl-.02))*.16; air=vec3(.22,.52,1.); thin=1.; }\n' +
          ' else if(uKind<1.5+abs(o.x)*1e-9){ float m=fb(o*2.1+3.); float k=crat(o*5.)+crat(o*11.+4.)*.6+crat(o*25.)*.35; c=mix(vec3(.20,.20,.23),vec3(.56,.55,.56),smoothstep(.40,.60,m)); c*=1.+k*.55; c*=.015+1.35*smoothstep(-.03,.25,nl+k*.10); air=vec3(.6,.7,1.); thin=.05; }\n' +
          ' else { float m=fb(o*2.6+9.), m2=fb(o*7.+2.); c=mix(vec3(.40,.12,.045),vec3(.78,.36,.15),smoothstep(.36,.62,m)); c=mix(c,vec3(.22,.08,.05),smoothstep(.56,.68,m2)*.7); float cy=abs(o.y+.10+.05*sin(atan(o.z,o.x)*3.)+.05*(m2-.5)); c*=1.-.6*smoothstep(.022,.006,cy)*smoothstep(-.3,.4,sin(atan(o.z,o.x)+1.)); c=mix(c,vec3(.95,.93,.92),smoothstep(.90,.94,abs(o.y)+.10*(m-.5))); c*=.02+1.3*day; air=vec3(1.,.55,.32); thin=.55; }\n' +
          ' float rim=pow(1.-nv,3.2); c+=air*rim*thin*(.06+.9*smoothstep(-.25,.4,nl)); c=mix(c,air*(.10+.62*day),pow(1.-nv,1.6)*thin*.35); gl_FragColor=vec4(c,uA*smoothstep(0.,.05,nv+thin*.02)); }'
      })); body.frustumCulled = false; body.renderOrder = -4; root.add(body);
      var halo = new T.Mesh(new T.SphereGeometry(1, 96, 48), new T.ShaderMaterial({
        uniforms: U, transparent: true, depthWrite: false, side: T.BackSide, blending: T.AdditiveBlending, vertexShader: 'varying vec3 vN,vV; void main(){ vN=normalize(mat3(modelMatrix)*position); vec4 w=modelMatrix*vec4(position*1.075,1.); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: 'precision highp float; varying vec3 vN,vV; uniform vec3 uSun; uniform float uKind,uA; void main(){ float e=max(0.,-dot(normalize(vN),normalize(vV))); float a=pow(smoothstep(0.,.40,e),2.6); vec3 air=uKind<.5?vec3(.20,.50,1.):uKind<1.5?vec3(.02):vec3(.55,.24,.12); gl_FragColor=vec4(air*a*1.25*smoothstep(-.35,.5,dot(normalize(vN),uSun))*uA,1.); }'
      })); halo.frustumCulled = false; halo.renderOrder = -5; root.add(halo);
      // the Well has no surface: its shadow, the light bent round it, and the disc
      var hole = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
        uniforms: U, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, side: T.DoubleSide, vertexShader: 'varying vec2 v; uniform float uA; void main(){ v=position.xy*6.; vec4 c=modelViewMatrix*vec4(0.,0.,0.,1.); float s=length(modelMatrix[0].xyz); gl_Position=projectionMatrix*(c+vec4(position.xy*6.*s,0.,0.)); }',
        fragmentShader: 'precision highp float; varying vec2 v; uniform float uA,uT;\n' + NOISE + 'void main(){ vec2 p=mat2(.985,.174,-.174,.985)*v; float r=length(p), an=atan(p.y,p.x); vec3 c=vec3(0.); float side=1.-.62*smoothstep(-1.8,1.8,p.x/max(r,.5)*1.4);\n' +
          ' float arc=smoothstep(1.04,1.2,r)*smoothstep(2.35,1.25,r); c+=mix(vec3(1.,.42,.12),vec3(1.,.86,.62),smoothstep(1.9,1.1,r))*arc*(.45+.75*vn(vec3(an*3.,r*9.-uT*.4,uT*.2)))*side*1.5; c+=vec3(1.,.93,.80)*smoothstep(.05,.0,abs(r-1.045))*2.6*side;\n' +
          ' float shadow=smoothstep(1.03,1.0,r); vec2 q=vec2(p.x,(p.y+.04)*8.5); float e=length(q); float band=smoothstep(1.35,1.7,e)*smoothstep(5.6,2.0,e)*(.55+.6*vn(vec3(e*3.2,atan(q.y,q.x)*2.+uT*.9,1.)))*(p.y<.0?1.:smoothstep(.85,1.3,r)); vec3 dc=mix(vec3(.95,.30,.08),vec3(1.,.90,.70),smoothstep(4.2,1.7,e)); c=c*(1.-shadow)+dc*band*2.3*side; c+=vec3(.9,.45,.2)*exp(-max(0.,r-1.)*1.25)*.16*(1.-shadow)*smoothstep(6.,3.,r); float a=max(shadow,clamp(band,0.,1.)); gl_FragColor=vec4(c,a)*uA; }'
      })); hole.frustumCulled = false; hole.renderOrder = -4; root.add(hole);
      return { set: function (id) { var k = KIND[id]; this.kind = k; U.uKind.value = k; var g = land.globe, m = k === 0 && g.ready && g.U && g.U.tCol && g.U.tCol.value; U.uMap.value = m ? 1 : 0; if (m) U.tMap.value = m; },
        show: function (a) { U.uA.value = a; var on = a > 0.004; body.visible = halo.visible = on && this.kind < 3; hole.visible = on && this.kind === 3; },
        at: function (x, y, z, R, turn) { [body, halo, hole].forEach(function (q) { q.position.set(x, y, z); q.scale.setScalar(R); }); U.uTurn.value = turn; }, meshes: [body, halo, hole] };
    }
    var A = planet(), B = planet();

    // a ringed giant, passed on the way out to the Well
    var giant = new T.Group(), GU = { uSun: sunD, uT: uT }; root.add(giant); giant.visible = false;
    giant.add(new T.Mesh(new T.SphereGeometry(1, 80, 48), new T.ShaderMaterial({ uniforms: GU, vertexShader: 'varying vec3 vO,vN; void main(){ vO=position; vN=normalize(mat3(modelMatrix)*position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec3 vO,vN; uniform vec3 uSun; uniform float uT;\n' + NOISE + 'void main(){ float y=vO.y+.02*(fb(vec3(vO.x*5.+uT*.05,vO.y*22.,vO.z*5.))-.5); float b=vn(vec3(y*13.,1.,2.))*.6+vn(vec3(y*37.,4.,2.))*.4; vec3 c=mix(vec3(.62,.42,.24),vec3(.98,.84,.60),b); float l=dot(normalize(vN),uSun); c*=.02+1.15*smoothstep(-.1,.7,l); gl_FragColor=vec4(c,1.); }' })));
    var rg = new T.RingGeometry(1.28, 2.35, 160, 1); rg.rotateX(-PI / 2); giant.add(new T.Mesh(rg, new T.ShaderMaterial({ uniforms: GU, transparent: true, depthWrite: false, side: T.DoubleSide, vertexShader: 'varying vec3 vO; void main(){ vO=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec3 vO;\n' + NOISE + 'void main(){ float r=length(vO.xz), u=(r-1.28)/1.07; float a=(.35+.65*vn(vec3(u*26.,2.,1.)))*(.5+.5*vn(vec3(u*90.,5.,1.)))*(1.-.92*smoothstep(.035,.0,abs(u-.62)))*smoothstep(0.,.05,u)*smoothstep(1.,.93,u); gl_FragColor=vec4(mix(vec3(.95,.80,.58),vec3(.78,.66,.55),u)*1.05,a*.9); }' })));

    // ------------------------------------------------------------------------------------------------- the road of light
    // Its middle, seen from under the runner, d metres on. It bends as you go, and in the end always leads to the next world.
    var ph = 0, aimY = 0, XF = [[46, 0.0041, 0], [17, 0.0113, 1.3]], YF = [[15, 0.0052, 2]];
    function sway(F, d) { var y = 0; for (var n = 0; n < F.length; n++) { var f = F[n]; y += f[0] * (Math.sin((ph + d) * f[1] + f[2]) - Math.sin(ph * f[1] + f[2]) - d * f[1] * Math.cos(ph * f[1] + f[2])); } return y; }
    function road(d, out) { var w = 1 - smooth(500, 2600, d); out.x = sway(XF, d) * w; out.y = sway(YF, d) * w + aimY * d * smooth(200, 2600, d); return out; }
    var SEG = 150, RP = new Float32Array((SEG + 1) * 6), RA = new Float32Array((SEG + 1) * 4), RI = [], rgeo = new T.BufferGeometry(), RD = []; for (i = 0; i <= SEG; i++) { var q = i / SEG; RD.push(-26 + 30 * q + 3400 * Math.pow(q, 2.6)); RA[i * 4] = -1; RA[i * 4 + 2] = 1; if (i < SEG) RI.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    for (i = 0; i <= SEG; i++) RA[i * 4 + 1] = RA[i * 4 + 3] = RD[i]; var rpa = new T.BufferAttribute(RP, 3).setUsage(T.DynamicDrawUsage); rgeo.setAttribute('position', rpa); rgeo.setAttribute('aR', new T.BufferAttribute(RA, 2)); rgeo.setIndex(RI);
    var RU = { uPh: { value: 0 }, uA: { value: 0 }, uC1: { value: new T.Color('#4F86FF') }, uC2: { value: new T.Color('#FFD98A') }, uT: uT, uPulse: { value: 0 } };
    var strip = new T.Mesh(rgeo, new T.ShaderMaterial({ uniforms: RU, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec2 aR; varying vec2 v; void main(){ v=aR; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'precision highp float; varying vec2 v; uniform float uPh,uA,uT,uPulse; uniform vec3 uC1,uC2; void main(){ float x=abs(v.x), far=1./(1.+max(0.,v.y)*.0035); float edge=smoothstep(.90,.965,x)*smoothstep(1.,.985,x); float glow=pow(x,5.)*.5; float z=v.y+uPh; float run=exp(-fract(z/128.)*9.)*smoothstep(1.,.2,x)*far; float bars=smoothstep(.84,.90,fract(z/16.))*smoothstep(1.,.96,fract(z/16.))*smoothstep(.9,.5,x)*far; float lane=smoothstep(.022,.0,abs(x-.33))*step(.45,fract(z/9.))*far; float wave=exp(-abs(v.y-uPulse*900.)*.02)*step(.001,uPulse)*(1.-uPulse); vec3 c=uC1*(.05+glow*.45+bars*.22+lane*.4)+uC2*(run*.10+edge*mix(.35,1.5,far)+wave*.7); c+=vec3(1.)*edge*mix(.1,.5,far); float a=uA*smoothstep(-26.,-8.,v.y)*(1.-smoothstep(2500.,3300.,v.y)); gl_FragColor=vec4(c*a,a*.30*(1.-edge)); }' }));
    strip.frustumCulled = false; strip.renderOrder = 1; root.add(strip); var _r = { x: 0, y: 0 }, _p = { x: 0, y: 0 };

    // motes to gather, and rocks that hang in the dark
    var MOTES = 30, ROCKS = 90, mm = new T.InstancedMesh(new T.IcosahedronGeometry(0.42, 1), new T.MeshBasicMaterial({ color: new T.Color(3.4, 2.3, 0.9), fog: false }), MOTES), rk = new T.InstancedMesh((function () { var g = new T.IcosahedronGeometry(1, 2), p = g.attributes.position, r = L.rng(404), seen = {}; for (var n = 0; n < p.count; n++) { var key = p.getX(n).toFixed(3) + p.getY(n).toFixed(3) + p.getZ(n).toFixed(3), s = seen[key] = seen[key] || 0.72 + 0.5 * r(); p.setXYZ(n, p.getX(n) * s, p.getY(n) * s * 0.8, p.getZ(n) * s); } g.computeVertexNormals(); return g; })(),
      new T.ShaderMaterial({ uniforms: { uSun: sunD, uC: { value: new T.Color('#8B8078') } }, vertexShader: 'varying vec3 vN; varying float vD; void main(){ vec4 p=modelMatrix*instanceMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal); vD=length(p.xyz-cameraPosition); gl_Position=projectionMatrix*viewMatrix*p; }', fragmentShader: 'precision highp float; varying vec3 vN; varying float vD; uniform vec3 uSun,uC; void main(){ vec3 n=normalize(vN); vec3 c=uC*uC*(.05+1.5*max(0.,dot(n,uSun)))+vec3(.03,.05,.12)*(1.+n.y); gl_FragColor=vec4(c*smoothstep(2600.,1500.,vD),1.); }' }), ROCKS);
    [mm, rk].forEach(function (m) { m.frustumCulled = false; m.instanceMatrix.setUsage(T.DynamicDrawUsage); root.add(m); }); var motes = [], rocks = [], O = new T.Object3D();
    for (i = 0; i < MOTES; i++) motes.push({ d: 0, x: 0, y: 0, got: 0 }); for (i = 0; i < ROCKS; i++) rocks.push({ d: 0, x: 0, y: 0, r: 1, on: false, a: rnd(0, 6), b: rnd(0, 6), w: rnd(-1, 1) });
    function lay(m, d) { m.d = d; m.got = 0; var n = Math.floor((ph + d) / 260); m.x = 5 * Math.sin((ph + d) / 95 + n * 2.1); m.y = 1.1 + (n % 3 === 2 ? 2.2 * Math.sin(((ph + d) % 260) / 260 * PI) : 0); }
    function toss(k, d, first) { k.d = d; k.on = !first && Math.random() < 0.10; k.r = k.on ? rnd(0.7, 1.3) : rnd(1.5, 4) * (Math.random() < 0.12 ? 7 : 1); k.x = k.on ? rnd(-6, 6) : (Math.random() < 0.5 ? -1 : 1) * (14 + k.r * 2 + 320 * Math.pow(Math.random(), 1.8)); k.y = k.on ? 0.8 : rnd(-90, 130); k.gone = false; }

    var KM = { moon: 384400, mars: 78000000 }, thick = 1, lastD = 0;
    /** Leave one world for another. long: the whole journey, not the quick hop from the menu. */
    self.start = function (from, to, long) {
      self.on = true; self.from = from; self.to = to; self.long = long; self.s = 0; self.x = self.h = self.hv = 0; self.vx = 0; self.boost = 0; self.got = 0; self.line = 0; self.t = 0; self.k = 0; ph = rnd(0, 2000); A.set(from); B.set(to); A.show(0); B.show(0); RU.uA.value = 0; giant.visible = false; self.giant = to === 'well' && long; thick = to === 'moon' || !long ? 0.25 : 1;
      for (i = 0; i < MOTES; i++) lay(motes[i], 170 + i * 17); for (i = 0; i < ROCKS; i++) toss(rocks[i], rnd(80, 2600), true); mm.visible = rk.visible = strip.visible = false; root.visible = true;
      [api.rig, scene.fog ? null : null, land.dome, land.sun, land.hemi, fx.pMesh, fx.rMesh, fx.dMesh].forEach(function (o) { if (o) o.traverse(function (c) { c.layers.enable(1); }); }); root.traverse(function (c) { c.layers.enable(1); });
    };
    self.stop = function () { self.on = false; root.visible = false; api.camera.layers.set(0); };
    function place(s) { // where both worlds stand, s from 0 to 1 along the way
      var th = 1.45 * smooth(0, 0.42, s), da = BIG * (1.10 + 14 * s * s), db = BIG * (1.10 + 12.5 * Math.pow(1 - s, 1.7)), well = self.to === 'well', el = lerp(0.13, well ? -0.10 : -PI / 2, smooth(0.70, 1, s)); if (well) db = BIG * (1.5 + 16 * Math.pow(1 - s, 1.7)); if (self.from === 'well') da *= 1.6;
      A.at(0, -Math.cos(th) * da, Math.sin(th) * da, BIG * (self.from === 'well' ? 0.5 : 1), 0.6 + s * 0.8); B.at(-90 * (1 - s), Math.sin(el) * db, -Math.cos(el) * db, BIG * (well ? 0.62 : 1), 2.4 - s * 0.7); aimY = Math.tan(clamp(el, -0.5, 0.3)) * smooth(0, 1, 1 - s) * 0.8;
      if (self.giant) { var g = smooth(0.22, 0.80, s); giant.visible = s > 0.12 && s < 0.86; giant.scale.setScalar(1500); giant.position.set(lerp(5200, 4300, g), lerp(900, 300, g), lerp(-15500, 9000, g)); giant.rotation.set(0.42, 0.3, -0.30); }
    }
    function base(dt) { uT.value = (uT.value + dt) % 1000; root.position.set(0, me.y - self.h, 0); root.rotation.y = me.yaw; }
    self.rise = function (dt, k) { self.k = k; base(dt); place(0); A.show(smooth(0.5, 1, k)); B.show(0); };
    self.fall = function (dt, k) { api.camera.layers.set(0); base(dt); place(1); A.show(0); B.show(1 - smooth(0, 0.42, k)); strip.visible = mm.visible = rk.visible = giant.visible = false; if (k > 0.45) root.visible = false; };
    /** One step along the road. inp: the usual controls. Returns true when the next world fills the view. */
    self.run = function (dt, inp, secs) {
      if (!strip.visible) { strip.visible = true; mm.visible = rk.visible = self.long; api.camera.layers.set(1); say('voyage', { phase: 'space', to: self.to, long: self.long }); if (self.long && api.epic.cine()) api.epic.shot({ dist: 9.5, pitch: 0.10, yaw: 2.75, fov: 74, in: 0.9, hold: 1.0, out: 1.3 }); }
      var fast = 1 + (inp.go ? 0.45 : 0) + self.boost, V = (self.long ? 430 : 900) * fast, j, a = smooth(0, 0.10, self.s) * (1 - smooth(0.80, 0.96, self.s)); self.boost *= Math.exp(-dt * 0.35); self.t += dt; self.s = Math.min(1, self.s + dt / secs * (self.dive ? fast : 1 + (inp.go ? 0.35 : 0) + self.boost * 0.22)); if (inp.slam > 0 && self.s > 0.12 && self.s < 0.78) { inp.slam = 0; self.dive = true; say('launch'); fx.fovV += 140; } if (self.dive) { self.boost = Math.max(self.boost, 2.2); if (self.s > 0.8) self.dive = false; }
      ph += V * dt; RU.uPh.value = ph % 5760; RU.uA.value = a; if (RU.uPulse.value > 0) RU.uPulse.value = RU.uPulse.value > 0.98 ? 0 : RU.uPulse.value + dt * 1.1;
      // steering: across the road, and small hops
      var want = inp.x * 15; self.vx += (want - self.vx) * (1 - Math.exp(-dt * 9)); self.x = clamp(self.x + self.vx * dt, -WIDE + 1, WIDE - 1); if (inp.jump > 0 && self.h <= 0) { inp.jump = 0; self.hv = 11; say('jump'); } if (self.h > 0 || self.hv > 0) { self.hv -= 24 * dt; self.h = Math.max(0, self.h + self.hv * dt); if (self.h === 0) { self.hv = 0; say('land', { strength: 0.4 }); } }
      place(self.s); base(dt); A.show(1); B.show(smooth(0, 0.08, self.s));
      for (j = 0; j <= SEG; j++) { var d = RD[j], w = WIDE * (1 + Math.max(0, d) * 0.0002); road(Math.max(d, 0), _r); road(Math.max(d, 0) + 4, _p); var sx = (_p.x - _r.x) / 4, n = 1 / Math.sqrt(1 + sx * sx), o = j * 6; RP[o] = _r.x - self.x - w * n; RP[o + 1] = _r.y - 0.06 - w * 0.06 * sx; RP[o + 2] = -d - w * n * sx; RP[o + 3] = _r.x - self.x + w * n; RP[o + 4] = _r.y - 0.06 + w * 0.06 * sx; RP[o + 5] = -d + w * n * sx; } rpa.needsUpdate = true;
      if (!self.long) return self.s >= 1;
      for (j = 0; j < MOTES; j++) { var m = motes[j]; m.d -= V * dt; if (m.d < 2 && !m.got && m.d > -V * dt - 4 && Math.abs(m.x - self.x) < 2 && Math.abs(m.y - 1.1 - self.h) < 1.9) { m.got = 1; self.got++; self.line++; self.boost = Math.min(1.4, self.boost + 0.13); fx.fovV += 26; RU.uPulse.value = 0.001; say('mote', { n: self.line }); for (var u = 0; u < 9; u++) api.ride(rnd(-0.6, 0.6), rnd(2.2, 4), 0, rnd(-9, 9), rnd(-3, 9), rnd(10, 60), rnd(0.3, 0.7), rnd(0.05, 0.12), [2.4, 1.7, 0.7], 0.9, 0, 1, 0.7); } else if (m.d < -4) { if (!m.got) self.line = 0; lay(m, m.d + MOTES * 17); }
        road(Math.max(0, m.d), _r); O.position.set(_r.x + m.x - self.x, _r.y + m.y, -m.d); O.scale.setScalar(m.got || a < 0.02 ? 0.0001 : a * 1 + 0.18 * a * Math.sin(self.t * 9 + j)); O.rotation.set(0, self.t * 3, 0); O.updateMatrix(); mm.setMatrixAt(j, O.matrix); } mm.instanceMatrix.needsUpdate = true;
      for (j = 0; j < ROCKS; j++) { var k = rocks[j]; k.d -= V * dt * (k.on ? 1 : 0.85); if (k.on && !k.gone && k.d < 2 && k.d > -V * dt - 4 && Math.abs(k.x - self.x) < k.r + 0.7 && self.h < k.r + 0.6) { k.gone = true; fx.shake(0.45); fx.slow(0.05, 0.3); say('smash', { side: clamp((k.x - self.x) * 0.5, -1, 1), kind: 'block' }); api.chunks(me.x, me.y + 0.8, me.z, [[0.5, 0.44, 0.4], [0.3, 0.27, 0.27], [1.6, 1.0, 0.5]], 26, 0.9, 14); if (api.play()) api.play().count('lumber'); } if (k.d < -80) toss(k, 2400 + rnd(0, 260));
        road(clamp(k.d, 0, 2600), _r); O.position.set((k.on ? _r.x : 0) + k.x - self.x, (k.on ? _r.y : 0) + k.y, -k.d); O.scale.setScalar(k.gone || (j / ROCKS > thick) ? 0.0001 : k.r); O.rotation.set(k.a + self.t * k.w, k.b + self.t * k.w * 0.7, 0); O.updateMatrix(); rk.setMatrixAt(j, O.matrix); } rk.instanceMatrix.needsUpdate = true;
      return self.s >= 1;
    };
    /** What is left of the way, for the line on the screen. */
    self.tag = function () { if (!self.long || self.s < 0.1 || self.s > 0.86) return ''; var n = OL.WORLDS[self.to].name, km = self.from === 'mars' || self.to === 'mars' ? KM.mars : KM.moon; if (self.to === 'well' || self.from === 'well') return n; return n + ', ' + L.formatDistance(km * Math.pow(1 - self.s, 1.6)); };
    /** The road n metres ahead, for whoever runs in front of you. */
    self.lead = function (d, out) { road(d, out); out.x -= self.x; return out; };
    self.shown = function () { return strip.visible && RU.uA.value > 0.05; }; self.cold = [A.meshes[0], A.meshes[1], A.meshes[2], strip, mm, rk, giant]; self.root = root;
    /** Drawn once behind the title: every shader of the journey is ready before the first one starts. */
    self.warm = function (on) { if (self.on) return; root.visible = on; [A, B].forEach(function (p) { p.meshes.forEach(function (m) { m.visible = on; }); }); strip.visible = mm.visible = rk.visible = giant.visible = on; };
    return self;
  };
})();
