/* Outrun Light: the living air and ground close to you. Grass that leans in the wind and out of your way, and what drifts through
   the air of each place: pollen, fireflies, blown sand, snow, red dust. All of it is moved by the graphics card alone. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var smooth = L.smooth, clamp = L.clamp, K = OL.kit;

  /** api: { me, land, scene, fx, reduced() } */
  OL.Lush = function (api) {
    var land = api.land, me = api.me, U = land.U, self = {}, r = L.rng(90210), i, j;

    // ------------------------------------------------------------------------------------------ grass
    var SPAN = 128, TUFTS = 30000, BL = 4, P = [], I = [], g = new T.InstancedBufferGeometry(), A = new Float32Array(TUFTS * 4);
    for (i = 0; i < BL; i++) { // each tuft: a few blades, wide at the foot and bent at the tip. x: across, y: up the blade, z: which blade
      var b = P.length / 3; [[-1, 0], [1, 0], [-0.7, 0.5], [0.7, 0.5], [0, 1]].forEach(function (q) { P.push(q[0], q[1], i); }); I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4);
    }
    for (i = 0; i < TUFTS; i++) { A[i * 4] = r() * SPAN; A[i * 4 + 1] = r() * SPAN; A[i * 4 + 2] = r() * 6.283; A[i * 4 + 3] = r(); }
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I); g.setAttribute('aG', new T.InstancedBufferAttribute(A, 4)); g.instanceCount = TUFTS;
    var GU = { uH: { value: land.hTex }, uCol: { value: land.cTex }, uAmt: { value: 0 }, uMe: { value: new T.Vector4(0, 0, 0, 0) } }, k; for (k in U) GU[k] = U[k];
    var grass = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: GU, side: T.DoubleSide,
      vertexShader: 'precision highp sampler2D; attribute vec4 aG; uniform sampler2D uH,uCol; uniform vec2 uP; uniform float uT,uFlat,uAmt; uniform vec4 uMe,uStm; varying vec3 vP,vC; varying float vK,vB,vS;\n' + K.SUN + K.REL + K.WAVE_V +
        'float hh(ivec2 i){ return texelFetch(uH,ivec2(i.x&511,i.y&511),0).r; }\n' +
        'void main(){ vec2 q=mod(aG.xy-uP+64.,128.)-64.; vec2 w=mod(q+uP,8192.); vec2 c=w/16.; ivec2 i=ivec2(floor(c)); vec2 f=fract(c); float a=hh(i),b=hh(i+ivec2(1,0)),d=hh(i+ivec2(0,1)),e=hh(i+ivec2(1,1));\n' +
        // the same two triangles the ground is made of, so no blade floats or sinks
        ' float h=f.x+f.y<1.?a+(b-a)*f.x+(d-a)*f.y:e+(d-e)*(1.-f.x)+(b-e)*(1.-f.y); vec4 col=texelFetch(uCol,i,0); vec2 s=w-8192.*step(4096.,w); float dist=length(q);\n' +
        ' float on=step(col.r*1.1,col.g)*step(col.b*1.25,col.g)*(1.-step(.08,col.a))*smoothstep(.5,1.6,h)*step(' + (land.roadW + 0.7).toFixed(1) + ',min(abs(s.x-' + land.roadX.toFixed(1) + '),abs(s.y-' + land.roadZ.toFixed(1) + ')))*uAmt*(1.-smoothstep(38.,62.,dist));\n' +
        ' float tall=(.20+.30*aG.w*aG.w)*on; float an=aG.z+position.z*1.71; vec2 dir=vec2(cos(an),sin(an)); float y=position.y;\n' +
        ' float gust=sin(dot(w,vec2(.21,.13))-uT*2.1)+.6*sin(dot(w,vec2(-.07,.31))-uT*3.3+aG.z); vec2 lean=dir*.45+vec2(.55,.28)*(.35+.32*gust)*(1.+1.7*uStm.z);\n' +
        // it lies down as you come past, and streams after you when you are fast
        ' vec2 o=q-uMe.xy*clamp(dot(q,uMe.xy),-9.*uMe.z,0.); float near=exp(-dot(o,o)*mix(1.1,.28,uMe.z))*uMe.w; lean+=(normalize(q+1e-3)*1.1+uMe.xy*2.2*uMe.z)*near; tall*=1.-.45*near;\n' +
        ' vec3 p=vec3(q.x,h>8.?8.+(h-8.)*uFlat:h,q.y); p.xz+=dir.yx*vec2(-1.,1.)*position.x*(.026+dist*.0012)*(1.-y*.55)*step(.001,on)+dir*.13*on+lean*y*y*tall; p.y+=y*tall*(1.-.25*dot(lean,lean)*.3); if(on<.001) p=vec3(0.,-900.,0.);\n' +
        ' vC=col.rgb*col.rgb*(.25+.75*col.rgb); vK=y; vB=aG.w; vS=on<.001?1.:olSun(p,vec3(0.,1.,0.)); vP=olWave(p,p,-1.); gl_Position=projectionMatrix*viewMatrix*vec4(olSeen(vP,cameraPosition),1.); }',
      fragmentShader: 'precision highp float; varying vec3 vP,vC; varying float vK,vB,vS; uniform vec3 uFogC,uSun,uSunC,uAmb,uGlowC; uniform vec4 uGlow; uniform vec2 uFogR;\n' + K.HUE + K.WAVE_F +
        'void main(){ if(uWo.x>.5+abs(vP.x)*1e-9&&olPit(vP.xz)) discard; vec3 v=normalize(vP-cameraPosition); vec3 c=vC*(.72+.62*vK)*mix(vec3(.9,1.,.85),vec3(1.22,1.10,.72),vB*vK); vec3 lit=uAmb+uSunC*(.62*max(0.,uSun.y)+.38+.75*vK*pow(max(0.,dot(v,uSun)),4.))*vS; c*=lit; c+=uGlowC*uGlow.w*exp(-dot(vP-uGlow.xyz,vP-uGlow.xyz)/110.)*(c*2.+.06); gl_FragColor=vec4(olHue(olFront(c,vP),v),1.); }'
    })); grass.frustumCulled = false; grass.visible = false; api.scene.add(grass); self.grass = grass;

    // ---------------------------------------------------------------------------------------- in the air
    var N = 1400, mg = new T.InstancedBufferGeometry(), M = new Float32Array(N * 4); for (i = 0; i < N * 4; i++) M[i] = r();
    mg.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); mg.setIndex([0, 1, 2, 0, 2, 3]); mg.setAttribute('aM', new T.InstancedBufferAttribute(M, 4)); mg.instanceCount = N;
    // uDr: drift east, up and south, and how much they wander. uLk: size, stretch along the drift, twinkle, how much is light rather than dust
    var MU = { uP: U.uP, uT: U.uT, uA: { value: 0 }, uBase: { value: 0 }, uC: { value: new T.Color('#FFF2C0') }, uDr: { value: new T.Vector4(0.6, 0.1, 0.3, 0.6) }, uLk: { value: new T.Vector4(0.02, 0, 0, 0.6) }, uRun: { value: new T.Vector3() } };
    var motes = new T.Mesh(mg, new T.ShaderMaterial({
      uniforms: MU, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 aM; uniform vec2 uP; uniform float uT,uBase; uniform vec4 uDr,uLk; uniform vec3 uRun; varying vec2 vU; varying float vA; void main(){ vec3 b=aM.xyz*vec3(64.,26.,64.); vec3 w=b+uDr.xyz*uT*(.7+.6*aM.w)+uDr.w*vec3(sin(uT*.9+aM.w*40.),.6*sin(uT*1.3+aM.x*50.),cos(uT*.8+aM.z*60.)); vec3 p=vec3(mod(w.x-uP.x+32.,64.)-32.,mod(w.y,26.)+uBase-2.,mod(w.z-uP.y+32.,64.)-32.); vec4 mv=viewMatrix*vec4(p,1.); float sz=uLk.x*(.5+aM.w)+max(0.,-mv.z)*.0007; vec3 dv=mat3(viewMatrix)*(uDr.xyz-uRun)*uLk.y; vec2 ax=length(dv.xy)>1e-4?normalize(dv.xy):vec2(1.,0.); vec2 o=position.x*ax*(sz+min(length(dv.xy),1.6))+position.y*vec2(-ax.y,ax.x)*sz; mv.xy+=o; float tw=.5+.5*sin(uT*(2.+3.*aM.w)+aM.y*70.); vA=mix(1.,tw*tw*tw,uLk.z)*(1.-smoothstep(20.,31.,length(p.xz)))*smoothstep(.6,2.2,-mv.z); vU=position.xy; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'precision highp float; varying vec2 vU; varying float vA; uniform vec3 uC; uniform float uA; uniform vec4 uLk; void main(){ float d=length(vU); float a=smoothstep(1.,.1,d)*vA*uA; gl_FragColor=vec4(uC*a,a*(1.-uLk.w)); }'
    })); motes.frustumCulled = false; motes.visible = false; motes.renderOrder = 6; api.scene.add(motes); self.motes = motes;
    //          colour, amount, drift (4), look (size, stretch, twinkle, light)
    var AIR = {
      meadow: ['#FFF0B8', 0.75, 0.7, 0.12, 0.3, 0.7, 0.014, 0, 0.35, 0.7], forest: ['#FFE9A0', 0.9, 0.3, 0.08, 0.2, 0.8, 0.016, 0, 0.4, 0.75], town: ['#FFF0D0', 0.4, 0.5, 0.1, 0.3, 0.5, 0.012, 0, 0.3, 0.6], city: ['#FFF0D0', 0.4, 0.5, 0.1, 0.3, 0.5, 0.012, 0, 0.3, 0.6],
      desert: ['#F6CE92', 0.6, 13, 0.1, 5, 0.5, 0.02, 0.03, 0, 0.2], mountain: ['#FFFFFF', 0.95, 2.2, -2.6, 1.1, 0.8, 0.034, 0, 0, 0.1], sea: ['#FFFFFF', 0.5, 5, 0.3, 2, 0.6, 0.016, 0.03, 0.2, 0.5],
      mars: ['#F0A070', 0.7, 9, 0.1, 4, 0.8, 0.022, 0.03, 0, 0.25], moon: ['#DCE4FF', 0.3, 0.05, 0.02, 0.05, 0.4, 0.011, 0, 0.9, 0.9], fly: ['#D8FF6A', 2.6, 0.25, 0.05, 0.2, 1.7, 0.026, 0, 1, 1]
    }, now = '', c = new T.Color(), want = new T.Vector4();
    Object.keys(AIR).forEach(function (n) { AIR[n][0] = new T.Color(AIR[n][0]); });

    self.frame = function (dt, lite) {
      var on = land.id !== 'globe' && land.id !== 'well' && !me.trip && !me.beyond, v = me.v, gr = on && land.id === 'earth' && lite > 0.6 ? 1 - smooth(1400, 5200, v) : 0; gr *= 1 - smooth(30, 90, me.y - Math.max(0, land.ground(me.x, me.z)));
      GU.uAmt.value += (gr - GU.uAmt.value) * Math.min(1, dt * 6); grass.visible = GU.uAmt.value > 0.02; g.instanceCount = Math.round(TUFTS * (lite < 0.9 ? 0.45 : 1)); GU.uH.value = land.hTex; GU.uCol.value = land.cTex;
      GU.uMe.value.set(-Math.sin(me.yaw), -Math.cos(me.yaw), smooth(30, 500, v), clamp(1 - (me.y - Math.max(0, land.ground(me.x, me.z))) / 2.5, 0, 1));
      var id = me.place ? me.place.id : 'meadow', night = U.uNight.value; if (land.id === 'earth' && night > 0.55 && (id === 'meadow' || id === 'forest')) id = 'fly'; var a = AIR[id] || AIR.meadow, out = on ? 1 - smooth(500, 2600, v) : 0;
      // one kind fades out before the next fades in
      if (id !== now) { MU.uA.value -= dt * 1.6; if (MU.uA.value <= 0.02 || !now) { now = id; MU.uA.value = 0; MU.uC.value.copy(a[0]); MU.uDr.value.set(a[2], a[3], a[4], a[5]); MU.uLk.value.set(a[6], a[7], a[8], a[9]); } }
      else MU.uA.value += (a[1] * out - MU.uA.value) * Math.min(1, dt * 1.5);
      motes.visible = MU.uA.value > 0.02; mg.instanceCount = Math.round(N * lite); MU.uBase.value = Math.max(me.y - 6, Math.max(0, land.ground(me.x, me.z))); MU.uRun.value.set(0, 0, 0);
    };
    /** Shown once behind the title, so that no shader is built in the middle of a run. */
    self.cold = [grass, motes];
    return self;
  };
})();
