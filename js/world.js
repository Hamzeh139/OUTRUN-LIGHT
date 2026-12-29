/* Outrun Light: stages, track, sky, scenery pools, obstacles, and the things you overtake. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth;
  var INK = '#14121C', WHITE = '#FFFFFF', CREAM = '#FFF4DC';

  // ------------------------------------------------------------ shared pieces
  // One gentle bend for the whole world, applied in view space by every material.
  var bend = { value: new T.Vector4(0, 0, 0, 0) };
  var BEND = 'uniform vec4 uBend;\nvec4 olBend(vec4 mv){ float z = clamp(-mv.z - 12.0, 0.0, 230.0); mv.xy += uBend.xy * z * z * 0.001; return mv; }\n';
  var FOG = 'uniform vec3 uFogC; uniform vec2 uFogR;\n';
  // What a runner near light speed really sees. xyz: direction of travel, w: speed as a share of light.
  // Light takes time to arrive, so a point at distance r appears moved along the direction of travel: x becomes g(x + b r).
  // That one rule gives the crowding forward, the bending and the turned buildings all at once. Colours shift with the Doppler factor.
  // A note on the odd '+abs(x)*1e-9' in these shaders: some graphics drivers rebuild a whole shader, for a tenth of a second, whenever a
  // branch that depends on uniforms alone flips. Mixing in something that differs from point to point stops that, so nothing hitches.
  var rel = { value: new T.Vector4(0, 0, -1, 0) };
  var REL = 'uniform vec4 uRel;\nvec3 olSeen(vec3 p,vec3 eye){ if(uRel.w+abs(p.x)*1e-9<.01) return p; vec3 v=p-eye; float a=dot(v,uRel.xyz), g=inversesqrt(1.-uRel.w*uRel.w); return p+uRel.xyz*(g*(a+uRel.w*length(v))-a); }\n';
  var HUE = 'uniform vec4 uRel;\nvec3 olHue(vec3 c,vec3 v){ if(uRel.w+abs(v.x)*1e-9<.01) return c; float D=(1.+uRel.w*dot(normalize(v),uRel.xyz))*inversesqrt(1.-uRel.w*uRel.w); float l=dot(c,vec3(.3,.59,.11)); vec3 t=D>1.?mix(vec3(1.),vec3(.45,.78,1.55),smoothstep(1.,3.2,D)):mix(vec3(1.55,.50,.30),vec3(1.),smoothstep(.25,1.,D)); return mix(c,vec3(l),min(abs(log(D))*.4,.6))*t*clamp(D,.22,1.75); }\n';

  // Fronts that cross the land: the shock of a barrier, a hard landing, a star falling. Up to three at once. Every world material
  // uses the same rule, so ground, trees, cars and buildings all answer in the same place at the same moment.
  // uWv: middle (east, south of the runner), radius, height of the swell. uWk: width, speed, how hard things are pushed over, strength.
  // uWc: colour. uWd: the middle as a direction from the centre of the planet. uWo: 1 while any front is out, then the size of the planet
  // on screen, or 0 where the ground may be taken as flat, then how far everything loose has lifted off the ground.
  function three(make) { return { value: [make(), make(), make()] }; }
  function V4() { return new T.Vector4(0, 0, 0, 0); }
  var wave = { uWv: three(V4), uWk: three(function () { return new T.Vector4(1, 1, 0, 0); }), uWc: three(function () { return new T.Color(); }), uWd: three(function () { return new T.Vector3(0, 1, 0); }), uWo: { value: V4() }, uPit: three(V4) };
  var WAVE = 'uniform vec4 uWv[3],uWk[3]; uniform vec3 uWc[3],uWd[3]; uniform vec4 uWo,uPit[3];\n' +
    'float olFrom(vec3 p,int i){ if(uWo.y>abs(p.x)*1e-9){ vec3 n=normalize(p+vec3(0.,uWo.y,0.)); return 2.*uWo.y*asin(min(1.,length(n-uWd[i])*.5)); } return length(p.xz-uWv[i].xy); }\n';
  // p: the point. b: where the thing it belongs to stands. h: how high the point is above that.
  var WAVE_V = WAVE + 'vec3 olWave(vec3 p,vec3 b,float h){ if(uWo.x+abs(p.x)*1e-9<.5) return p; float own=uWo.y>0.?1.:smoothstep(24.,130.,length(b.xz)); if(h>-.5&&uWo.z+abs(p.x)*1e-9>.001){ float r=fract(sin(dot(floor(b.xz*.31+uWo.w),vec2(12.9898,78.233)))*43758.5453); p.y+=uWo.z*(1.+5.*r)*smoothstep(4.,30.,length(b.xz)); }\n' +
    ' for(int i=0;i<3;i++){ vec4 v=uWv[i],k=uWk[i]; if(k.w+abs(p.x)*1e-9<.004) continue; float x=v.z-olFrom(b,i); if(x<-k.x*2.) continue; p.y+=v.w*exp(-x*x/(k.x*k.x))*own; if(h>.02&&k.z>abs(p.x)*1e-9){ float t=max(0.,x)/k.y, a=k.z*k.w*smoothstep(-k.x*.3,k.x*.15,x)*exp(-t*1.7)*cos(t*8.5), q=h/(1.+h*.06); a=clamp(a,-1.,1.35); vec2 o=b.xz-v.xy; o/=length(o)+.01; p.xz+=o*sin(a)*q; p.y-=(1.-cos(a))*q; } } return p; }\n';
  // The light of a front on whatever it passes: a sharp edge, a soft tail, and ground left pale and pressed flat behind it. A pit is open ground: nothing is drawn there.
  var WAVE_F = WAVE + 'vec3 olFront(vec3 c,vec3 p){ if(uWo.x+abs(p.x)*1e-9<.5) return c; for(int i=0;i<3;i++){ vec4 v=uWv[i],k=uWk[i]; if(k.w+abs(p.x)*1e-9<.004) continue; float x=v.z-olFrom(p,i); if(x<-k.x) continue; float e=smoothstep(-k.x*.12,0.,x)*exp(-max(0.,x)/(k.x*.55)), past=smoothstep(0.,k.x*.5,x)*exp(-max(0.,x)/(k.y*1.4)); c=mix(c,c*1.25+vec3(.05),past*.6*k.w); c+=uWc[i]*(e+.10*past)*k.w; } return c; }\n' +
    'bool olPit(vec2 p){ return length(p-uPit[0].xy)<uPit[0].z||length(p-uPit[1].xy)<uPit[1].z||length(p-uPit[2].xy)<uPit[2].z; }\n';
  /** Give a material the uniforms every front needs. */
  function waveOn(u) { for (var k in wave) u[k] = wave[k]; return u; }

  /** Let the Sun's shadows (js/shade.js) fall on one of three.js's own materials. */
  function K_sun(sh, fn) { var K = OL.kit; if (!K.SUN) return; K.sunOn(sh.uniforms); sh.fragmentShader = K.SUN + sh.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= ' + fn + '((vec4(-vViewPosition, 0.) * viewMatrix).xyz + cameraPosition, normalize((vec4(normal, 0.) * viewMatrix).xyz));'); }
  function mat(params, basic, glow, world) {
    params.vertexColors = params.vertexColors !== false;
    var m = basic ? new T.MeshBasicMaterial(params) : new T.MeshLambertMaterial(params);
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uBend = bend;
      if (world) { sh.uniforms.uRel = rel; waveOn(sh.uniforms); }
      sh.vertexShader = BEND + (world ? REL + WAVE_V + 'varying vec3 vRel;\n' : '') + sh.vertexShader.replace('#include <project_vertex>',
        T.ShaderChunk.project_vertex.replace('gl_Position =', 'mvPosition = olBend(mvPosition);\n' + (world ? 'vRel = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz; if(uWo.x>.5+abs(vRel.x)*1e-9){ vec3 wB=modelMatrix[3].xyz;\n#ifdef USE_INSTANCING\nwB=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz;\n#endif\nvec3 wP=vRel+cameraPosition; vRel=olWave(wP,wB,max(0.,wP.y-wB.y))-cameraPosition; }\n mvPosition = viewMatrix * vec4(olSeen(vRel, vec3(0.0)), 0.0) + vec4(0.0, 0.0, 0.0, 1.0);\n' : '') + 'gl_Position ='));
      if (world) sh.fragmentShader = HUE + WAVE_F + 'varying vec3 vRel;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = olHue(olFront(gl_FragColor.rgb, vRel + cameraPosition), vRel);');
      if (world && !basic) K_sun(sh, 'olSun');
      if (glow) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
        'totalEmissiveRadiance += diffuseColor.rgb * ' + glow.toFixed(2) + ';');
    };
    m.customProgramCacheKey = function () { return 'ol' + (glow || 0) + (world ? 'w' : ''); }; m.userData.casts = !!world && !params.transparent;
    return m;
  }

  var _c = new T.Color(), _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3();
  // part(geometry, colour, [x,y,z], [sx,sy,sz], [rx,ry,rz], atlasCell)
  function part(g, color, pos, scale, rot, cell) {
    g = g.index ? g.toNonIndexed() : g;
    pos = pos || [0, 0, 0]; scale = scale || [1, 1, 1]; rot = rot || [0, 0, 0];
    _m.compose(_p.set(pos[0], pos[1], pos[2]), _q.setFromEuler(_e.set(rot[0], rot[1], rot[2])), _s.set(scale[0], scale[1], scale[2]));
    g.applyMatrix4(_m);
    return { g: g, c: color, cell: cell };
  }
  function merge(parts, smoothN) {
    var n = 0, i, j, k = 0;
    for (i = 0; i < parts.length; i++) n += parts[i].g.attributes.position.count;
    var P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), U = new Float32Array(n * 2);
    for (i = 0; i < parts.length; i++) {
      var g = parts[i].g, a = g.attributes, cell = parts[i].cell, m = a.position.count;
      if (!smoothN) g.computeVertexNormals();
      P.set(a.position.array, k * 3); N.set(g.attributes.normal.array, k * 3);
      _c.set(parts[i].c);
      for (j = 0; j < m; j++) {
        C[(k + j) * 3] = _c.r; C[(k + j) * 3 + 1] = _c.g; C[(k + j) * 3 + 2] = _c.b;
        if (cell) {
          U[(k + j) * 2] = cell[0] + a.uv.getX(j) * cell[2]; U[(k + j) * 2 + 1] = cell[1] + a.uv.getY(j) * cell[3];
        } else if (cell === undefined) { U[(k + j) * 2] = 0.8; U[(k + j) * 2 + 1] = 0.95; }
        else { U[(k + j) * 2] = a.uv.getX(j); U[(k + j) * 2 + 1] = a.uv.getY(j); }
      }
      k += m;
    }
    var out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(P, 3));
    out.setAttribute('normal', new T.BufferAttribute(N, 3));
    out.setAttribute('color', new T.BufferAttribute(C, 3));
    out.setAttribute('uv', new T.BufferAttribute(U, 2));
    out.computeBoundingSphere();
    return out;
  }
  function box(w, h, d) { return new T.BoxGeometry(w, h, d); }
  function cyl(a, b, h, n) { return new T.CylinderGeometry(a, b, h, n || 8); }
  function ball(r, d) { return new T.IcosahedronGeometry(r, d === undefined ? 1 : d); }
  function cone(r, h, n) { return new T.ConeGeometry(r, h, n || 7); }

  OL.kit = { mat: mat, part: part, merge: merge, box: box, cyl: cyl, ball: ball, cone: cone, bend: bend, BEND: BEND, INK: INK, rel: rel, REL: REL, HUE: HUE, wave: wave, waveOn: waveOn, WAVE_V: WAVE_V, WAVE_F: WAVE_F, sunFall: K_sun };

  function canvas(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }

  // ------------------------------------------------------------- the palettes
  // Each stage drifts from a to b while you are in it, so it never sits still.
  var FIELDS = ['top', 'hor', 'low', 'ground', 'ground2', 'track', 'track2', 'line', 'kerb', 'kerb2', 'sun', 'key', 'sky', 'bounce', 'accent'];
  var STAGE = [
    { a: ['#3E9FE0', '#D8F1EC', '#8CCB72', '#79C254', '#5DAA40', '#F2E2BC', '#E8D3A4', '#FFFFFF', '#E9573F', '#FFFFFF', '#FFF6C8', '#FFF3D6', '#CFE9FF', '#8FBF6A', '#FF7A1A'],
      b: ['#2F86D6', '#FBE9C0', '#8CCB72', '#8CC24C', '#6BAA38', '#F6DFAE', '#EBCB92', '#FFFFFF', '#E9573F', '#FFFFFF', '#FFE9A0', '#FFE7B4', '#CFE4FF', '#A0B95E', '#FF7A1A'],
      ga: 1, ta: 1, stars: 0, sunR: 0.055, sunX: 0.5, sunY: 0.42, tex: 0, fog: 270 },
    { a: ['#D9566A', '#FFC38A', '#4A2C50', '#53325A', '#452749', '#45304F', '#382642', '#FFE0B0', '#FF8A5C', '#FFE0B0', '#FFF0C0', '#FFC08A', '#F09AA0', '#5A3560', '#FFB52E'],
      b: ['#7B2F6B', '#FF8E62', '#36203F', '#3F2548', '#331C3C', '#352340', '#2A1A34', '#FFD39A', '#FF7350', '#FFD39A', '#FFD98A', '#FF9A72', '#B4688F', '#45284F', '#FFB52E'],
      ga: 1, ta: 1, stars: 0, sunR: 0.13, sunX: -0.2, sunY: 0.17, tex: 0, fog: 260 },
    { a: ['#1258C8', '#BFE4F8', '#F1ECE0', '#F6F1E4', '#E4DAC8', '#FFFFFF', '#EDE7DA', '#C9402B', '#C9402B', '#FFFFFF', '#FFFFFF', '#FFF6E6', '#BFDDFF', '#E8DAC6', '#FF5A1F'],
      b: ['#0A3388', '#8FC4EA', '#E8DCCB', '#F2E9DA', '#DCCBB4', '#FFFFFF', '#E9DFCF', '#C9402B', '#C9402B', '#FFFFFF', '#FFFFFF', '#FFEFD6', '#A9CDF6', '#E8DAC6', '#FF5A1F'],
      ga: 1, ta: 1, stars: 0, sunR: 0.05, sunX: -0.6, sunY: 0.6, tex: 1, fog: 300 },
    { a: ['#021219', '#06303A', '#021219', '#06303A', '#06303A', '#1C7F88', '#12646E', '#FFFFFF', '#FFFFFF', '#2FB6BE', '#FFFFFF', '#FFFFFF', '#7FC9D8', '#2C86C8', '#36E0C8'],
      b: ['#020B13', '#04222E', '#020B13', '#04222E', '#04222E', '#15606E', '#0D4855', '#FFFFFF', '#FFFFFF', '#2FB6BE', '#FFFFFF', '#FFF4E4', '#5FA9C0', '#2464A0', '#36E0C8'],
      ga: 0, ta: 0.62, stars: 0.8, sunR: 0.014, sunX: 0.45, sunY: 0.5, tex: 0, fog: 420 },
    { a: ['#120D1C', '#261827', '#120D1C', '#2A1C28', '#2A1C28', '#4A2F33', '#38232B', '#F3D7A4', '#E08A3C', '#F3D7A4', '#FFE2B0', '#FFE9C8', '#8A6A78', '#7A3E2C', '#FF8A3C'],
      b: ['#0D0A18', '#1E1228', '#0D0A18', '#22182C', '#22182C', '#3A2636', '#2B1C2B', '#F3D7A4', '#C9583A', '#F3D7A4', '#FFE2B0', '#FFD9B8', '#7A5A80', '#6A3038', '#FF8A3C'],
      ga: 0, ta: 0.94, stars: 1, sunR: 0, sunX: -0.55, sunY: 0.35, tex: 0, fog: 420 },
    { a: ['#07070F', '#0E1024', '#07070F', '#0E1024', '#0E1024', '#1B1D33', '#12142A', '#DDE6FF', '#FFFFFF', '#5B77FF', '#FFFFFF', '#F2F5FF', '#6C78C0', '#4A2A5C', '#7FA4FF'],
      b: ['#050509', '#0A0C1C', '#050509', '#0A0C1C', '#0A0C1C', '#16182A', '#0E1020', '#DDE6FF', '#FFFFFF', '#5B77FF', '#FFFFFF', '#F2F5FF', '#6C78C0', '#4A2A5C', '#7FA4FF'],
      ga: 0, ta: 0.94, stars: 1, sunR: 0, sunX: 0, sunY: 0.5, tex: 0, fog: 420 },
    { a: ['#EFE9DC', '#FBF7EE', '#E2DACA', '#EFE9DC', '#EFE9DC', '#FFFDF6', '#E9E1D1', '#2A2540', '#2A2540', '#FFFDF6', '#FFFFFF', '#FFFFFF', '#F2EEFF', '#D8CDBE', '#FF4D2E'],
      b: ['#EFE9DC', '#FBF7EE', '#E2DACA', '#EFE9DC', '#EFE9DC', '#FFFDF6', '#E9E1D1', '#2A2540', '#2A2540', '#FFFDF6', '#FFFFFF', '#FFFFFF', '#F2EEFF', '#D8CDBE', '#FF4D2E'],
      ga: 0, ta: 0.97, stars: 0, sunR: 0, sunX: 0, sunY: 0.5, tex: 0, fog: 420 }
  ];
  STAGE.forEach(function (s) {
    s.a = s.a.map(function (h) { return new T.Color(h); }); s.b = s.b.map(function (h) { return new T.Color(h); });
  });
  // Beyond light: every doubling of speed is a new tunnel. sides 0 is round.
  var TUNNELS = [
    { a: '#FFFDF6', b: '#F6ECD6', ink: '#2A2540', sides: 0, twist: 0.2 },
    { a: '#CDEFE0', b: '#93D3BE', ink: '#12433F', sides: 6, twist: 0.0 },
    { a: '#FFDCC4', b: '#FFB08C', ink: '#5A1E2E', sides: 4, twist: 0.35 },
    { a: '#D3E6FF', b: '#9CC1F5', ink: '#152C66', sides: 0, twist: 0.9 },
    { a: '#FFF0A8', b: '#F5D25A', ink: '#4A2A0A', sides: 3, twist: 0.0 },
    { a: '#F3D6EC', b: '#DDA3CE', ink: '#4A1450', sides: 8, twist: -0.6 }
  ];
  TUNNELS.forEach(function (t) { t.a = new T.Color(t.a); t.b = new T.Color(t.b); t.ink = new T.Color(t.ink); });

  var CRACK = new T.Color('#B9A78E');

  // --------------------------------------------------------------------- sky
  var SKY_F = [
    'precision highp float; varying vec3 vDir;',
    'uniform vec3 uTop,uHor,uLow,uSunC,uSunDir; uniform float uSunR,uStars,uBeta,uBow,uBowR,uBowW,uEarth,uEarthH,uSpin,uTun,uPhase,uSmear;',
    'uniform vec3 uTA,uTB,uTI,uTA2,uTB2,uTI2; uniform vec2 uShape,uShape2; uniform float uTMix;',
    'float h1(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }',
    'vec3 h3(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }',
    'float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);',
    ' return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),',
    '  mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z); }',
    'float fbm(vec3 p){ return vn(p)*.5+vn(p*2.1+7.)*.27+vn(p*4.3+3.)*.15+vn(p*8.7+1.)*.08; }',
    'float star(vec3 d,float s,float cut,float size){ vec3 p=d*s,i=floor(p),f=fract(p)-.5; vec3 h=h3(i); float r=length(f-(h-.5)*.6);',
    ' return step(cut,h.x)*smoothstep(size,size*.35,r)*(.45+.55*h.y); }',
    'vec3 tunnel(vec3 d,vec3 A,vec3 B,vec3 I,vec2 shape){',
    ' float ang=atan(d.y,d.x); float r=max(length(d.xy),1e-3)/max(-d.z,.02); float facet=0.;',
    ' if(shape.x>2.5){ float s=6.28318/shape.x; float a=mod(ang+1.5708+s*.5,s)-s*.5; r*=cos(a)/cos(s*.5); facet=mod(floor((ang+1.5708+s*.5)/s),2.); }',
    ' float dep=1./r; if(d.z>-.02) dep=0.; float tw=ang/6.28318+shape.y*dep*.06;',
    ' vec3 c=mix(B,A,smoothstep(.2,6.,dep)); c=mix(c,B*.93,facet*.35*smoothstep(9.,1.,dep));',
    ' float ring=abs(fract(dep*.35+uPhase*.55)-.5); c=mix(c,B*.9,smoothstep(.16,.13,ring)*.5*smoothstep(7.,1.,dep));',
    ' for(int k=0;k<3;k++){ float n=k==0?26.:k==1?44.:70.; float x=fract(tw+float(k)*.137)*n; float id=floor(x); float h=h1(vec3(mod(id,n),float(k)*7.,3.)); float h2=h1(vec3(mod(id,n),float(k)*7.,9.));',
    '  float l=fract(dep*(.10+.14*h)+uPhase*(.35+.5*h)+h2); float len=.22+.42*h2; float w=(.10+.30*h)*(1.-float(k)*.2);',
    '  float m=smoothstep(w,w*.6,abs(fract(x)-.5)*2.)*smoothstep(0.,.05,l)*smoothstep(len,len*.4,l)*step(.35,h2);',
    '  c=mix(c,I,m*(k==0?.92:.6)*smoothstep(16.,4.,dep)); }',
    ' return mix(c,vec3(1.,.995,.98),smoothstep(6.,20.,dep)); }',
    'void main(){ vec3 d=normalize(vDir); float h=d.y; vec3 c;',
    ' if(uTun>.995){ c=mix(tunnel(d,uTA,uTB,uTI,uShape),tunnel(d,uTA2,uTB2,uTI2,uShape2),uTMix); gl_FragColor=vec4(c,1.); return; }',
    ' c=mix(uHor,uTop,pow(clamp(h*2.6,0.,1.),.7)); c=mix(c,uLow,smoothstep(0.,-.1,h));',
    ' if(uSunR>.001){ float a=acos(clamp(dot(d,uSunDir),-1.,1.)); float s=0.; s+=.16*smoothstep(uSunR*3.4,uSunR*3.4-.004,a); s+=.22*smoothstep(uSunR*2.1,uSunR*2.1-.004,a);',
    '  c=mix(c,uSunC,s*step(-.02,h)); c=mix(c,uSunC*1.15,smoothstep(uSunR,uSunR-.004,a)); }',
    ' if(uStars>.01){ float cp=-d.z; float g=sqrt(1.-uBeta*uBeta); float dop=g/(1.-uBeta*cp); float c0=clamp((cp-uBeta)/(1.-uBeta*cp),-1.,1.); float s0=sqrt(max(0.,1.-c0*c0)); float sp=max(length(d.xy),1e-4);',
    '  vec3 dd=vec3(d.xy/sp*s0,-c0); float k=clamp(dop,.35,6.);',
    '  float s=star(dd,38.,.80,.13*k)+star(dd,74.,.84,.16*k)*.8+star(dd+4.,19.,.9,.07*k)*1.3;',
    '  vec3 sc=mix(vec3(1.,.36,.22),vec3(1.,.97,.9),smoothstep(.35,1.,dop)); sc=mix(sc,vec3(.45,.68,1.),smoothstep(1.2,3.2,dop)*smoothstep(0.,.25,uBeta));',
    '  c+=sc*s*uStars*(.6+.5*smoothstep(1.,4.,dop)); }',
    ' if(uBow>.004){ float a=acos(clamp(-d.z,-1.,1.)); float x=(a-uBowR)/uBowW; float in_=smoothstep(uBowR+uBowW*.2,0.,a);',
    '  c+=vec3(.16,.26,.62)*in_*in_*uBow*1.2; c+=vec3(.7,.85,1.)*pow(max(0.,1.-a/max(uBowR*.5,.02)),3.)*uBow;',
    '  if(x>0.&&x<1.){ float b=x*6.; float i=floor(b); vec3 r=i<1.?vec3(.32,.14,.75):i<2.?vec3(.06,.36,.95):i<3.?vec3(.0,.68,.45):i<4.?vec3(1.,.80,.10):i<5.?vec3(1.,.40,.06):vec3(.90,.08,.12);',
    '   float e=smoothstep(0.,.08,fract(b))*smoothstep(1.,.92,fract(b)); c=mix(c,r,uBow*mix(.75,1.,e)); }',
    '  float hal=exp(-abs(x-.5)*2.2)*.12; c+=vec3(.5,.4,.9)*hal*uBow; }',
    ' if(uEarth>.004){ vec3 C=vec3(0.,-1.-uEarthH,-.16); float b=dot(d,C),cc=dot(C,C); float q2=cc-b*b; float q=sqrt(max(q2,0.));',
    '  if(b>0.){ vec3 e=c; if(q<1.){ float t=b-sqrt(1.-q2); vec3 n=d*t-C; float ca=cos(uSpin),sa=sin(uSpin); vec3 m=vec3(n.x,ca*n.y-sa*n.z,sa*n.y+ca*n.z);',
    '    float l=fbm(m*4.2+2.); e=mix(vec3(.01,.16,.42),vec3(.02,.30,.60),smoothstep(.3,.52,l)); e=mix(e,vec3(.05,.52,.62),smoothstep(.505,.53,l));',
    '    vec3 land=mix(vec3(.16,.44,.20),vec3(.72,.58,.32),smoothstep(.45,.6,vn(m*7.))); e=mix(e,land,smoothstep(.53,.54,l));',
    '    float w=fbm(vec3(m.x*5.,m.y*9.,m.z*9.)+20.); e=mix(e,vec3(.95,.98,1.),smoothstep(.53,.60,w)*.92);',
    '    float rim=smoothstep(.90,1.,q); e=mix(e,vec3(.35,.80,1.),rim*rim*.85); }',
    '   else { float g=exp(-(q-1.)*34.); e=c+vec3(.12,.55,1.)*g*1.1+vec3(.6,.9,1.)*exp(-(q-1.)*160.); }',
    '   c=mix(c,e,uEarth); } }',
    ' if(uTun>.004){ vec3 t=mix(tunnel(d,uTA,uTB,uTI,uShape),tunnel(d,uTA2,uTB2,uTI2,uShape2),uTMix); c=mix(c,t,uTun); }',
    ' gl_FragColor=vec4(c,1.); }'
  ].join('\n');

  // ------------------------------------------------------------ track, ground
  var ROAD_V = BEND + 'varying vec3 vP; varying float vZ; void main(){ vP=(modelMatrix*vec4(position,1.)).xyz; vec4 mv=olBend(viewMatrix*vec4(vP,1.)); vZ=-mv.z; gl_Position=projectionMatrix*mv; }';
  var ROAD_C = [
    'precision highp float; varying vec3 vP; varying float vZ;' + FOG,
    'float h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }',
    // undo the depth squeeze, so patterns on the ground move exactly like the obstacles do
    'float deep(){ float z=-vP.z; return z>0.? 60.*(exp(min(z,420.)/60.)-1.) : z; }',
    'float vn2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(vec2(i.x,mod(i.y,64.))),h2(vec2(i.x+1.,mod(i.y,64.))),f.x),mix(h2(vec2(i.x,mod(i.y+1.,64.))),h2(vec2(i.x+1.,mod(i.y+1.,64.))),f.x),f.y); }'
  ].join('\n');
  var TRACK_F = ROAD_C + [
    'uniform vec3 uBase,uAlt,uLine,uKerb,uKerb2,uAccent; uniform float uA,uDash,uLen,uFast,uGlow,uRain,uPulse,uTime;',
    'void main(){ float d=deep(); float x=vP.x, ax=abs(x); float q=d/uLen+uDash; float w=fwidth(q); float far=clamp(1.-w*1.4,0.,1.);',
    ' vec3 c=uBase; float a=uA;',
    ' float sl=step(.5,fract(q*.5)); c=mix(c,uAlt,.55*mix(.5,sl,far));',
    ' float st=smoothstep(.62,.9,vn2(vec2(x*7.,q*1.6)))*far; c=mix(c,mix(uAlt,uLine,.35),st*uFast*.65);',
    ' float fx=fwidth(x)*.9+.004; float l1=smoothstep(.055+fx,.055,abs(ax-1.2)); float dash=smoothstep(0.,w+.01,fract(q)-.0)*smoothstep(.56+w,.56,fract(q)); c=mix(c,uLine,l1*mix(.5,dash,far)); a=max(a,l1*mix(.5,dash,far));',
    ' float kb=smoothstep(3.42-fx,3.42,ax); float kk=step(.5,fract(q)); vec3 kc=mix(uKerb,uKerb2,mix(.5,kk,far));',
    ' if(uRain>.01){ float r=fract(q*.5); vec3 rb=.5+.5*cos(6.28318*(r+vec3(0.,.33,.67))); kc=mix(kc,mix(kc,rb*1.2,far),uRain); }',
    ' c=mix(c,kc,kb); a=max(a,kb); c=mix(c,uLine,smoothstep(.05+fx,.05,abs(ax-3.42)));',
    ' if(uGlow>.01){ float lane=exp(-ax*.35); c=mix(c,uAccent*1.25,uGlow*(.18+.5*exp(-abs(d)*.12))*lane); }',
    ' if(uPulse>0.){ float pr=abs(d-uPulse); c=mix(c,vec3(1.),smoothstep(10.+uPulse*.08,0.,pr)*.8); }',
    ' float fog=smoothstep(uFogR.x,uFogR.y,vZ); c=mix(c,uFogC,fog); a*=1.-smoothstep(uFogR.y*.75,uFogR.y,vZ)*step(uA,.99);',
    ' gl_FragColor=vec4(c,a); }'].join('\n');
  var GROUND_F = ROAD_C + [
    'uniform vec3 uBase,uAlt,uLine; uniform float uA,uG,uCrack,uFast,uWave;',
    'void main(){ if(uA<.01) discard; float d=deep(); float x=vP.x; float q=d/uFast+uG; float w=fwidth(q); float far=clamp(1.-w*1.2,0.,1.);',
    ' float band=step(.5,fract(q*.5)); float n=vn2(vec2(x*.32,q*2.)); vec3 c=mix(uBase,uAlt,mix(.5,band*.55+smoothstep(.45,.62,n)*.45,far));',
    ' if(uCrack>.01){ vec2 p=vec2(x*.22,q*1.7); vec2 i=floor(p),f=fract(p); float m1=9.,m2=9.; for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){ vec2 g=vec2(a,b); vec2 id=i+g; id.y=mod(id.y,64.); vec2 o=vec2(h2(id),h2(id+17.)); float r=length(g+o-f); if(r<m1){m2=m1;m1=r;}else if(r<m2)m2=r; }',
    '  float e=smoothstep(.09,.03,m2-m1); c=mix(c,uLine,e*far*uCrack*.5); }',
    ' if(uWave>0.){ float r=length(vec2(x,vP.z)); float z=uWave; c=mix(c,vec3(1.),smoothstep(9.,0.,abs(r-z))*.85); }',
    ' float fog=smoothstep(uFogR.x,uFogR.y,length(vP.xz)); c=mix(c,uFogC,fog); gl_FragColor=vec4(c,uA); }'].join('\n');

  // ------------------------------------------------------------ scenery pools
  var dummy = new T.Object3D();
  function hash(i, j, k) { var x = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return x - Math.floor(x); }

  // A pool of instances that recycles along the track.
  function Scatter(stage, geom, material, n, o) {
    this.stage = stage; this.n = n; this.o = o;
    this.mesh = new T.InstancedMesh(geom, material, n);
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.seed = Math.floor(n * 13.7 + o.gap);
  }
  Scatter.prototype.update = function (S, w, stretch, wave, t, look) {
    var o = this.o, m = this.mesh;
    m.visible = w > 0.01;
    if (!m.visible) return;
    var len = this.n * o.gap, back = (o.back || 24) + (look ? Math.min(100, this.n * o.gap * 0.5) : 0), par = o.par || 1;
    for (var i = 0; i < this.n; i++) {
      var k = i * o.gap + hash(i, this.seed, 1) * o.gap * (o.jit === undefined ? 0.8 : o.jit) - S * par;
      var cyc = Math.floor((k + back) / len), d = k - cyc * len, s = this.seed + cyc;
      var side = o.both ? (i % 2 ? 1 : -1) : hash(i, s, 2) < 0.5 ? -1 : 1;
      var x = o.x1 === undefined ? 0 : side * lerp(o.x0, o.x1, Math.pow(hash(i, s, 3), 1.3));
      var sc = lerp(o.s0 || 1, o.s1 || 1, hash(i, s, 4));
      var y = o.y1 === undefined ? (o.y0 || 0) : lerp(o.y0, o.y1, hash(i, s, 5));
      var grow = smooth(len - back, (len - back) * 0.82, d) * w;
      var rx = 0, rz = 0, ry = o.yaw ? hash(i, s, 6) * 6.283 : o.face ? (side > 0 ? Math.PI : 0) : 0;
      if (o.spin) { rx = t * o.spin * (0.4 + hash(i, s, 7)); rz = t * o.spin * 0.6 * hash(i, s, 8); }
      var z = -L.viewZ(d), sy = sc * lerp(o.tall0 || 1, o.tall1 || 1, hash(i, s, 9));
      if (o.blow && wave > 0) {                      // the sonic boom throws it aside
        var b = (wave - (-z)) / 34;
        if (b > 0) { x += side * b * b * 26 + side * b * 8; y += b * 22 - b * b * 5; rz -= side * b * 2.6; rx += b * 1.7; grow *= clamp(1.35 - b * 0.55, 0, 1); }
      }
      dummy.position.set(x, y, z);
      dummy.rotation.set(rx, ry, rz);
      if (o.float) dummy.scale.set(sc * grow, sy * grow, sc * grow * (o.long ? stretch * o.long : 1));
      else dummy.scale.set(sc * (0.35 + 0.65 * grow), Math.max(0.001, sy * grow), sc * (0.35 + 0.65 * grow) * (o.long ? stretch * o.long : 1));
      if (grow < 0.004) dummy.scale.set(0.0001, 0.0001, 0.0001);
      dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  };

  // ---------------------------------------------------------------- obstacles
  // Yellow with arrows up: jump. Blue with arrows down: slide under. Red cross: go around.
  var CELL = { low: [0, 0.75, 0.5, 0.25], block: [0, 0.25, 0.5, 0.5], sweep: [0.5, 0.25, 0.5, 0.5], high: [0, 0, 0.5, 0.25] };
  function atlas() {
    return canvas(1024, 1024, function (g) {
      g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 1024);
      function frame(x, y, w, h, bg) {
        g.fillStyle = '#fff'; g.fillRect(x, y, w, h);
        g.fillStyle = INK; g.fillRect(x + 14, y + 14, w - 28, h - 28);
        g.fillStyle = bg; g.fillRect(x + 30, y + 30, w - 60, h - 60);
      }
      function chevron(cx, cy, s, up, col, th) {
        g.strokeStyle = col; g.lineWidth = th; g.lineJoin = 'miter'; g.beginPath();
        g.moveTo(cx - s, cy + (up ? s * 0.55 : -s * 0.55)); g.lineTo(cx, cy + (up ? -s * 0.55 : s * 0.55)); g.lineTo(cx + s, cy + (up ? s * 0.55 : -s * 0.55)); g.stroke();
      }
      frame(0, 0, 512, 256, '#FFC814');
      [158, 354].forEach(function (x) { chevron(x, 124, 66, true, INK, 44); });
      frame(0, 768, 512, 256, '#1E6BFF');
      [158, 354].forEach(function (x) { chevron(x, 900, 66, false, '#fff', 44); });
      frame(0, 256, 512, 512, '#E5202B');
      g.strokeStyle = '#fff'; g.lineWidth = 74; g.lineCap = 'butt';
      g.beginPath(); g.moveTo(128, 384); g.lineTo(384, 640); g.moveTo(384, 384); g.lineTo(128, 640); g.stroke();
      frame(512, 256, 512, 512, '#FF7A12');
      g.fillStyle = '#fff';
      [[-1, 640], [1, 896]].forEach(function (a) {
        g.beginPath(); g.moveTo(a[1] + a[0] * 78, 512); g.lineTo(a[1] - a[0] * 30, 412); g.lineTo(a[1] - a[0] * 30, 612); g.fill();
      });
      g.fillRect(740, 470, 56, 84);
    });
  }
  function panel(w, h, y, z, cell) { return part(new T.PlaneGeometry(w, h), WHITE, [0, y, z], null, null, cell); }
  function plate(w, d) { return part(box(w, 0.05, d), INK, [0, 0.025, 0]); }

  function obstacleGeoms() {
    var g = { low: [], high: [], block: [], sweep: [] }, i;
    var trims = ['#FFFFFF', '#FFE0B0', '#FFFFFF', '#FFFFFF', '#F3D7A4', '#DDE6FF', '#2A2540'];
    for (i = 0; i < 7; i++) {
      g.low.push(merge([
        plate(2.32, 0.8), part(box(2.16, 0.86, 0.34), '#FFC814', [0, 0.5, 0]), panel(2.2, 0.92, 0.5, 0.18, CELL.low),
        part(box(0.2, 1.06, 0.5), INK, [-1.08, 0.53, 0]), part(box(0.2, 1.06, 0.5), INK, [1.08, 0.53, 0]),
        part(box(0.24, 0.1, 0.54), trims[i], [-1.08, 1.08, 0]), part(box(0.24, 0.1, 0.54), trims[i], [1.08, 1.08, 0])
      ]));
      g.high.push(merge([
        plate(2.36, 0.7), part(box(0.17, 3.1, 0.24), INK, [-1.1, 1.55, 0]), part(box(0.17, 3.1, 0.24), INK, [1.1, 1.55, 0]),
        part(box(0.23, 0.16, 0.3), trims[i], [-1.1, 3.14, 0]), part(box(0.23, 0.16, 0.3), trims[i], [1.1, 3.14, 0]),
        part(box(2.1, 1.5, 0.4), '#1E6BFF', [0, 2.12, 0]), panel(2.24, 1.6, 2.12, 0.22, CELL.high)
      ]));
      g.sweep.push(merge([
        plate(2.1, 1.7), part(box(1.9, 1.9, 1.3), '#FF7A12', [0, 1.2, -0.1]), part(box(2.05, 0.25, 1.6), INK, [0, 0.25, 0]),
        panel(2.0, 2.0, 1.25, 0.57, CELL.sweep), part(ball(0.2, 1), trims[i], [0, 2.35, 0])
      ]));
    }
    var sign = function (y) { return panel(2.1, 2.1, y || 1.38, 1.27, CELL.block); };
    // park: crate stack
    g.block.push(merge([plate(2.4, 2.8), part(box(2.1, 2.3, 2.4), '#B9783C', [0, 1.2, 0]), part(box(2.2, 0.16, 2.5), '#7A4A22', [0, 0.32, 0]), part(box(2.2, 0.16, 2.5), '#7A4A22', [0, 2.4, 0]), sign()]));
    // city: truck
    g.block.push(merge([plate(2.4, 3), part(box(2.2, 2.5, 2.5), '#FFF1DA', [0, 1.6, 0]), part(box(2.24, 0.3, 2.54), '#E5202B', [0, 2.74, 0]), part(box(2, 0.4, 2.5), INK, [0, 0.35, 0]),
      part(cyl(0.34, 0.34, 0.3, 10), INK, [-0.95, 0.34, 0.8], null, [0, 0, 1.57]), part(cyl(0.34, 0.34, 0.3, 10), INK, [0.95, 0.34, 0.8], null, [0, 0, 1.57]), sign(1.55)]));
    // desert: tank
    g.block.push(merge([plate(2.4, 2.8), part(cyl(1.08, 1.08, 2.4, 12), '#F2EFE6', [0, 1.3, 0], null, [1.57, 0, 0]), part(box(2.1, 0.5, 2.3), '#8E2C1C', [0, 0.28, 0]), part(box(2.05, 2.05, 0.2), '#8E2C1C', [0, 1.38, 1.15]), sign()]));
    // orbit: station module
    g.block.push(merge([plate(2.4, 2.8), part(cyl(1.15, 1.15, 2.4, 8), '#FFFFFF', [0, 1.3, 0], null, [1.57, 0, 0]), part(cyl(1.2, 1.2, 0.3, 8), '#2F7DB8', [0, 1.3, -0.6], null, [1.57, 0, 0]), part(box(2.05, 2.05, 0.2), '#D8E6EA', [0, 1.38, 1.15]), sign()]));
    // planets: asteroid
    g.block.push(merge([plate(2.4, 2.8), part(ball(1.35, 1), '#B06A3C', [0, 1.35, -0.2], [0.95, 1, 1]), part(box(2.05, 2.05, 0.3), '#6E3A24', [0, 1.38, 1.1]), sign()]));
    // starbow: prism
    g.block.push(merge([plate(2.4, 2.8), part(cyl(0.2, 1.3, 3, 4), '#4B5FD8', [0, 1.5, -0.2], [1, 1, 0.9], [0, 0.785, 0]), part(box(2.05, 2.05, 0.3), '#C9D6FF', [0, 1.38, 1.1]), sign()]));
    // beyond: monolith
    g.block.push(merge([plate(2.4, 2.8), part(box(2.1, 2.9, 2.2), '#2A2540', [0, 1.45, 0]), sign(1.5)]));
    return g;
  }

  // ------------------------------------------------- the things you overtake
  function limb(len, w, col, tip) {
    return merge([part(cyl(w, w * 0.7, len, 6), col, [0, -len / 2, 0]), part(box(w * 1.8, w * 1.2, w * 3), tip || INK, [0, -len, -w * 0.6])]);
  }
  function buildThings(M, MB) {
    var out = {};
    function group(parts) { var g = new T.Group(); if (parts) g.add(new T.Mesh(merge(parts), M)); return g; }
    function legs(g, list) {
      g.userData.legs = list.map(function (l) {
        var m = new T.Mesh(limb(l[3], l[4], l[5], l[6]), M); m.position.set(l[0], l[1], l[2]); m.userData.ph = l[7]; g.add(m); return m;
      });
    }
    function swing(g, t, rate, amp, off) {
      var a = g.userData.legs; for (var i = 0; i < a.length; i++) a[i].rotation.x = Math.sin(t * rate + a[i].userData.ph) * amp + (off || 0);
    }
    var g;

    g = group([part(cyl(0.035, 0.035, 1.05, 5), '#E9573F', [0, 0.95, -0.05], null, [1.35, 0, 0]), part(cyl(0.035, 0.035, 0.75, 5), '#E9573F', [0, 0.72, 0.2], null, [0.5, 0, 0]),
      part(box(0.42, 0.62, 0.26), '#2459C4', [0, 1.5, 0.1], null, [-0.75, 0, 0]), part(ball(0.19), '#D79A6E', [0, 1.98, -0.28]), part(ball(0.21), '#FFC814', [0, 2.05, -0.26], [1, 0.75, 1.15]),
      part(cyl(0.05, 0.05, 0.6, 5), '#2459C4', [0.2, 1.42, -0.32], null, [1.0, 0, 0]), part(cyl(0.05, 0.05, 0.6, 5), '#2459C4', [-0.2, 1.42, -0.32], null, [1.0, 0, 0]), part(box(0.5, 0.05, 0.05), INK, [0, 1.2, -0.55])]);
    var wheelG = merge([part(new T.TorusGeometry(0.4, 0.045, 5, 16), INK, null, null, [0, 1.57, 0]), part(box(0.02, 0.76, 0.03), '#CCCCCC'), part(box(0.02, 0.03, 0.76), '#CCCCCC')]);
    var w1 = new T.Mesh(wheelG, M), w2 = new T.Mesh(wheelG, M); w1.position.set(0, 0.42, -0.62); w2.position.set(0, 0.42, 0.6); g.add(w1, w2);
    legs(g, [[0.12, 1.15, 0.2, 0.85, 0.075, INK, '#fff', 0], [-0.12, 1.15, 0.2, 0.85, 0.075, INK, '#fff', 3.14]]);
    g.userData.anim = function (t) { w1.rotation.x = w2.rotation.x = -t * 14; swing(this, t, 9, 0.45, 0.35); };
    g.userData.react = function (k, r) { this.rotation.z = Math.sin(k * 14) * 0.25 * r; };
    out.cyclist = g;

    g = group([part(box(0.46, 0.66, 0.28), '#FFD21E', [0, 1.42, 0], null, [-0.22, 0, 0]), part(box(0.4, 0.26, 0.28), '#14803C', [0, 1.02, 0.05]), part(ball(0.19), '#6B432C', [0, 1.98, -0.12])]);
    legs(g, [[0.13, 0.98, 0, 0.92, 0.1, '#6B432C', '#fff', 0], [-0.13, 0.98, 0, 0.92, 0.1, '#6B432C', '#fff', 3.14], [0.31, 1.68, -0.08, 0.62, 0.07, '#6B432C', '#6B432C', 3.14], [-0.31, 1.68, -0.08, 0.62, 0.07, '#6B432C', '#6B432C', 0]]);
    g.userData.anim = function (t) { swing(this, t, 15, 1.0, 0.1); this.children[0].position.y = Math.abs(Math.sin(t * 15)) * 0.08; };
    g.userData.react = function (k, r) { this.rotation.y = Math.sin(k * 5) * 0.5 * r; };
    out.sprinter = g;

    g = new T.Group(); // cheetah: two halves hinged at the spine
    var spots = []; for (var i = 0; i < 9; i++) spots.push(part(ball(0.05, 0), INK, [(i % 3 - 1) * 0.16, 0.26, -0.1 - i * 0.075]));
    var front = new T.Mesh(merge([part(box(0.42, 0.44, 0.85), '#F0A93A', [0, 0, -0.42]), part(ball(0.23), '#F0A93A', [0, 0.26, -0.98]), part(cone(0.07, 0.14, 4), INK, [0.12, 0.5, -0.94]), part(cone(0.07, 0.14, 4), INK, [-0.12, 0.5, -0.94])].concat(spots)), M);
    var rear = new T.Mesh(merge([part(box(0.4, 0.42, 0.85), '#F0A93A', [0, 0, 0.42]), part(cyl(0.05, 0.03, 0.9, 5), '#F0A93A', [0, 0.18, 1.2], null, [1.2, 0, 0]), part(ball(0.06, 0), INK, [0, 0.36, 1.62])].concat(spots.map(function (s, n) { return part(ball(0.05, 0), INK, [(n % 3 - 1) * 0.15, 0.24, 0.1 + n * 0.08]); }))), M);
    front.position.y = rear.position.y = 1.0; g.add(front, rear);
    legs(g, [[0.17, 0.9, -0.72, 0.85, 0.07, '#F0A93A', INK, 0], [-0.17, 0.9, -0.72, 0.85, 0.07, '#F0A93A', INK, 0.5], [0.17, 0.9, 0.68, 0.85, 0.08, '#F0A93A', INK, 2.6], [-0.17, 0.9, 0.68, 0.85, 0.08, '#F0A93A', INK, 3.1]]);
    g.userData.anim = function (t) { var f = Math.sin(t * 13); front.rotation.x = f * 0.28; rear.rotation.x = -f * 0.28; front.position.y = rear.position.y = 1.02 + f * 0.1; swing(this, t, 13, 1.05, 0); };
    g.userData.react = function (k, r) { this.position.x += this.userData.side * r * 2.2 * Math.sin(k * 4); this.rotation.y = -this.userData.side * Math.cos(k * 4) * 0.7 * r; };
    out.cheetah = g;

    var tr = [part(cone(1.25, 4.2, 10), '#FFFFFF', [0, 1.6, -13], [1, 1, 0.95], [-1.57, 0, 0]), part(box(1.4, 0.4, 0.8), INK, [0, 2.3, -11.6], null, [0.35, 0, 0])];
    for (i = 0; i < 3; i++) tr.push(part(box(2.4, 2.5, 7.4), '#FFFFFF', [0, 1.6, -7.2 + i * 7.7]), part(box(2.46, 0.6, 6.6), '#1B3E8C', [0, 2.1, -7.2 + i * 7.7]), part(box(2.46, 0.22, 7.4), '#E5202B', [0, 1.05, -7.2 + i * 7.7]));
    g = group(tr); g.userData.x = 8.4; g.userData.react = function (k, r) { this.rotation.z = Math.sin(k * 22) * 0.05 * r; }; out.train = g;

    g = group([part(box(0.7, 0.42, 3.6), '#E5202B', [0, 0.5, 0]), part(cone(0.32, 1.5, 6), '#E5202B', [0, 0.42, -2.4], null, [-1.57, 0, 0]), part(box(1.9, 0.08, 0.5), '#FFFFFF', [0, 0.24, -2.9]), part(box(1.6, 0.5, 0.45), '#FFFFFF', [0, 1.15, 1.95]), part(box(1.7, 0.34, 1.5), '#E5202B', [0, 0.45, 0.6]),
      part(ball(0.22), '#FFC814', [0, 0.95, -0.2]), part(box(0.2, 0.55, 0.9), '#E5202B', [0, 0.95, 0.6])]);
    [[-0.85, -1.7], [0.85, -1.7], [-0.85, 1.4], [0.85, 1.4]].forEach(function (w) { var m = new T.Mesh(merge([part(cyl(0.42, 0.42, 0.42, 12), INK, null, null, [0, 0, 1.57]), part(box(0.44, 0.1, 0.6), '#FFC814')]), M); m.position.set(w[0], 0.42, w[1]); g.add(m); });
    g.userData.anim = function (t) { for (var n = 1; n < 5; n++) this.children[n].rotation.x = -t * 30; };
    g.userData.react = function (k, r) { this.rotation.y = Math.sin(k * 9) * 0.35 * r; }; out.f1 = g;

    function plane(body, wing, L2, span, r) {
      return [part(cyl(r, r, L2, 10), body, [0, 0, 0], null, [1.57, 0, 0]), part(cone(r, r * 2.4, 10), body, [0, 0, -L2 / 2 - r * 1.2], null, [-1.57, 0, 0]), part(cone(r, r * 3.4, 10), body, [0, 0.1, L2 / 2 + r * 1.7], null, [1.57, 0, 0]),
        part(box(span, 0.12, 1.5), wing, [span * 0.24, -0.15, 0.5], [0.5, 1, 1], [0, -0.45, 0.06]), part(box(span, 0.12, 1.5), wing, [-span * 0.24, -0.15, 0.5], [0.5, 1, 1], [0, 0.45, -0.06])];
    }
    g = group(plane('#FFFFFF', '#DCE4EE', 9, 13, 0.8).concat([part(box(0.14, 2, 1.3), '#E5202B', [0, 1.4, 4.9], null, [0.35, 0, 0]), part(box(4, 0.1, 0.9), '#DCE4EE', [0, 0.3, 5]), part(cyl(0.38, 0.34, 1.3, 8), '#1B3E8C', [2.6, -0.65, -0.3], null, [1.57, 0, 0]), part(cyl(0.38, 0.34, 1.3, 8), '#1B3E8C', [-2.6, -0.65, -0.3], null, [1.57, 0, 0]), part(box(1.64, 0.16, 7), '#1B3E8C', [0, 0.25, 0])]));
    g.userData.x = 10; g.userData.y = 4.6; g.userData.anim = function (t) { this.rotation.z = Math.sin(t * 1.4) * 0.08; };
    g.userData.react = function (k, r) { this.rotation.z = Math.sin(k * 7) * 0.5 * r; this.position.y += Math.sin(k * 5) * 1.0 * r; }; out.airliner = g;

    g = new T.Group(); // sound: a train of pressure rings
    for (i = 0; i < 5; i++) { var ring = new T.Mesh(new T.TorusGeometry(0.7 + i * 0.55, 0.09, 6, 36), new T.MeshBasicMaterial({ color: i % 2 ? '#1258C8' : '#FFFFFF' })); ring.position.z = i * 1.5; g.add(ring); }
    g.userData.x = 6.6; g.userData.y = 3; g.userData.anim = function (t) { for (var n = 0; n < 5; n++) { var s = 1 + 0.18 * Math.sin(t * 14 - n * 1.2); this.children[n].scale.set(s, s, 1); } }; out.sound = g;

    g = group([part(cone(0.75, 11, 6), '#22202B', [0, 0, -1], [1.7, 1, 0.55], [-1.57, 0, 0]), part(cone(3.4, 5, 3), '#22202B', [0, 0, 2.6], [1, 1, 0.08], [-1.57, 0, 0]), part(cyl(0.5, 0.5, 4, 8), '#393646', [1.8, 0.1, 2.4], null, [1.57, 0, 0]), part(cyl(0.5, 0.5, 4, 8), '#393646', [-1.8, 0.1, 2.4], null, [1.57, 0, 0]),
      part(box(0.1, 1.2, 1.3), '#22202B', [1.8, 0.9, 3.6], null, [0, 0, 0.25]), part(box(0.1, 1.2, 1.3), '#22202B', [-1.8, 0.9, 3.6], null, [0, 0, -0.25]), part(cone(0.42, 3, 8), '#FF8A2A', [1.8, 0.1, 5.8], null, [1.57, 0, 0]), part(cone(0.42, 3, 8), '#FF8A2A', [-1.8, 0.1, 5.8], null, [1.57, 0, 0])]);
    g.userData.x = 8; g.userData.y = 3.4; g.userData.react = function (k, r) { this.rotation.z = Math.sin(k * 6) * 0.9 * r; }; out.sr71 = g;

    var st = [part(cyl(0.7, 0.7, 7, 10), '#FFFFFF', [0, 0, 0], null, [1.57, 0, 0]), part(cyl(0.6, 0.6, 5, 10), '#E3ECEF', [0, 0, -0.5], null, [0, 0, 1.57]), part(box(15, 0.3, 0.3), '#C6D3D8', [0, 0.9, 0])];
    [-7, -4.8, 4.8, 7].forEach(function (x) { st.push(part(box(1.7, 0.08, 4.6), '#1F5FC0', [x, 0.9, 3]), part(box(1.7, 0.08, 4.6), '#1F5FC0', [x, 0.9, -3])); });
    g = group(st); g.userData.x = 13; g.userData.y = 4; g.userData.anim = function (t) { this.rotation.y = 0.5 + t * 0.12; this.rotation.z = 0.25; }; out.station = g;

    g = group([part(cyl(0.75, 0.75, 6, 12), '#FFFFFF', [0, 0, 0], null, [1.57, 0, 0]), part(cone(0.75, 2.2, 12), '#E5202B', [0, 0, -4.1], null, [-1.57, 0, 0]), part(box(3, 0.12, 1.5), '#E5202B', [0, 0, 2.5]), part(box(0.12, 3, 1.5), '#E5202B', [0, 0, 2.5]), part(cyl(0.78, 0.78, 0.5, 12), INK, [0, 0, -1.5], null, [1.57, 0, 0]), part(cone(0.6, 4, 8), '#FFB02E', [0, 0, 5], null, [1.57, 0, 0]), part(cone(0.32, 2.6, 8), '#FFF6D0', [0, 0, 4.4], null, [1.57, 0, 0])]);
    g.userData.x = 7.5; g.userData.y = 2.6; g.userData.anim = function (t) { this.rotation.z = t; }; g.userData.react = function (k, r) { this.rotation.x = Math.sin(k * 8) * 0.25 * r; }; out.escape = g;

    g = group([part(cyl(1.7, 1.7, 0.3, 12), '#FFF8EC', [0, 0, -1.6], null, [1.57, 0, 0]), part(cyl(1.72, 1.6, 0.14, 12), INK, [0, 0, -1.36], null, [1.57, 0, 0]), part(cyl(0.6, 0.75, 2.4, 6), '#C9BFAE', [0, 0, 0.1], null, [1.57, 0, 0]), part(box(4.4, 0.08, 0.9), '#2A5BD0', [0, 0, 0.7]), part(cyl(0.05, 0.05, 3, 5), '#FFFFFF', [0, 0, 2.6], null, [1.57, 0, 0])]);
    g.userData.x = 7; g.userData.y = 2.6; g.userData.anim = function (t) { this.rotation.z = t * 0.6; }; g.userData.react = function (k, r) { this.rotation.y = Math.sin(k * 6) * 0.5 * r; }; out.probe = g;

    var sw = []; for (i = 0; i < 34; i++) sw.push(part(ball(0.12 + hash(i, 1, 1) * 0.2, 0), i % 3 ? '#FFC45A' : '#FFF3CF', [(hash(i, 2, 1) - 0.5) * 5, (hash(i, 3, 1) - 0.5) * 4.4, (hash(i, 4, 1) - 0.5) * 14], [1, 1, 7]));
    g = new T.Group(); g.add(new T.Mesh(merge(sw), MB)); g.userData.x = 8.5; g.userData.y = 2.6; g.userData.anim = function (t) { this.rotation.z = Math.sin(t * 2) * 0.2; }; g.userData.react = function (k, r) { this.scale.setScalar(1 + r * Math.sin(k * 3) * 0.8); }; out.solarwind = g;

    g = new T.Group(); g.add(new T.Mesh(merge([part(ball(1.6, 2), '#BFE0FF'), part(ball(1.75, 1), '#5BA8FF', [0, 0, 1.1], [0.9, 0.9, 1.4]), part(cone(1.5, 11, 9), '#3A6FE0', [0, 0, 7], null, [1.57, 0, 0]), part(cone(0.9, 14, 7), '#BFE0FF', [0, 0, 8.4], null, [1.57, 0, 0])]), MB)); g.userData.x = 8.5; g.userData.y = 3; g.userData.react = function (k, r) { this.position.x += this.userData.side * Math.sin(k * 3) * 3 * r; }; out.star = g;

    var sn = [part(ball(1.0, 1), '#FFFFFF')];
    for (i = 0; i < 16; i++) {
      var az = i * 2.4, el = Math.acos(1 - 2 * (i + 0.5) / 16), dir = new T.Vector3(Math.sin(el) * Math.cos(az), Math.cos(el), Math.sin(el) * Math.sin(az));
      var sp = cone(0.24, 5, 4); sp.rotateX(Math.PI / 2); sp.lookAt(dir); sp.translate(dir.x * 2.2, dir.y * 2.2, dir.z * 2.2);
      sn.push(part(sp, i % 2 ? '#FF9A3C' : '#FF4F6E'));
    }
    g = new T.Group(); g.add(new T.Mesh(merge(sn), MB)); g.userData.x = 9; g.userData.y = 3.4; g.userData.anim = function (t) { this.rotation.set(t * 0.7, t * 0.5, 0); this.scale.setScalar(1 + 0.12 * Math.sin(t * 8)); }; g.userData.react = function (k, r) { this.scale.setScalar(1 + r * 2.2 * Math.min(1, k * 2)); }; out.supernova = g;

    var bolt = [], bx = 0, bz = -9; for (i = 0; i < 9; i++) { var nx = (hash(i, 9, 2) - 0.5) * 2.6, nz = bz + 2.1, dx = nx - bx, ln = Math.hypot(dx, 2.1); bolt.push(part(box(0.32, 0.32, ln + 0.2), '#FFFFFF', [(bx + nx) / 2, 0, (bz + nz) / 2], null, [0, Math.atan2(dx, 2.1), 0]), part(box(0.8, 0.12, ln), '#7FB4FF', [(bx + nx) / 2, -0.05, (bz + nz) / 2], null, [0, Math.atan2(dx, 2.1), 0])); if (i % 2) bolt.push(part(box(0.16, 0.16, 2.6), '#CFE4FF', [nx + 0.9, 0.5, nz], null, [0.4, 0.9, 0])); bx = nx; bz = nz; }
    g = new T.Group(); g.add(new T.Mesh(merge(bolt), MB)); g.userData.x = 7; g.userData.y = 2.6; g.userData.anim = function (t) { this.scale.x = Math.floor(t * 2.5) % 2 ? 1 : -1; this.rotation.z = Math.floor(t * 2.5) * 1.3; }; g.userData.react = function (k, r) { this.scale.setScalar(1 + r * 0.8); }; out.lightning = g;

    g = new T.Group(); g.add(new T.Mesh(merge([part(cyl(0.12, 0.12, 26, 6), '#FFFFFF', [0, 0, 6], null, [1.57, 0, 0]), part(ball(0.75, 2), '#FFFFFF', [0, 0, -7]), part(cone(0.55, 12, 8), '#FFE9A8', [0, 0, -0.6], null, [1.57, 0, 0])]), MB)); g.userData.x = 5.6; g.userData.y = 2.2; out.light = g;
    return out;
  }

  OL.buildThings = buildThings;
  // =================================================================== World
  function World(scene) {
    this.scene = scene;
    this.scroll = 0; this.time = 0;
    this.w = [1, 0, 0, 0, 0, 0, 0]; this.stage = 0;
    this.pal = {}; for (var i = 0; i < FIELDS.length; i++) this.pal[FIELDS[i]] = new T.Color();
    this.dash = 0; this.gph = 0; this.tph = 0;
    this.wave = 0; this.rel = {};
    // set pieces write here every frame (see fx.js)
    this.mod = { bendX: 0, bendY: 0, giant: -1, earthUp: 1, bow: 0, bowR: 0.6, beta: 0, pulse: 0, glow: 0, fade: 2, tunFlash: 0 };
    this.tun = 0; this.tunPrev = 0; this.tunMix = 0;

    scene.fog = new T.Fog(0xffffff, 60, 300);
    this.hemi = new T.HemisphereLight(0xffffff, 0x888888, 1.6);
    this.key = new T.DirectionalLight(0xffffff, 2.2); this.key.position.set(4, 9, 6);
    scene.add(this.hemi, this.key);

    // sky
    var U = this.sky = {}; var V3 = function () { return { value: new T.Color() }; };
    ['uTop', 'uHor', 'uLow', 'uSunC', 'uTA', 'uTB', 'uTI', 'uTA2', 'uTB2', 'uTI2'].forEach(function (n) { U[n] = V3(); });
    ['uSunR', 'uStars', 'uBeta', 'uBow', 'uBowR', 'uEarth', 'uEarthH', 'uSpin', 'uTun', 'uPhase', 'uSmear', 'uTMix'].forEach(function (n) { U[n] = { value: 0 }; });
    U.uBowW = { value: 0.2 }; U.uSunDir = { value: new T.Vector3(0, 0.3, -1) }; U.uShape = { value: new T.Vector2() }; U.uShape2 = { value: new T.Vector2() };
    this.dome = new T.Mesh(new T.SphereGeometry(500, 32, 20), new T.ShaderMaterial({
      uniforms: U, side: T.BackSide, depthWrite: false, depthTest: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: SKY_F
    }));
    this.dome.renderOrder = -10; this.dome.frustumCulled = false; scene.add(this.dome);

    // ground and track
    this.fogC = { value: new T.Color() }; this.fogR = { value: new T.Vector2(60, 300) };
    var gu = this.gu = { uBend: bend, uFogC: this.fogC, uFogR: this.fogR, uBase: V3(), uAlt: V3(), uLine: V3(), uA: { value: 1 }, uG: { value: 0 }, uCrack: { value: 0 }, uFast: { value: 10 }, uWave: { value: 0 } };
    var pg = new T.PlaneGeometry(900, 560, 40, 70); pg.rotateX(-Math.PI / 2); pg.translate(0, -0.06, -130);
    this.ground = new T.Mesh(pg, new T.ShaderMaterial({ uniforms: gu, vertexShader: ROAD_V, fragmentShader: GROUND_F, transparent: true, depthWrite: true }));
    this.ground.renderOrder = -6; this.ground.frustumCulled = false; scene.add(this.ground);
    var tu = this.tu = { uBend: bend, uFogC: this.fogC, uFogR: this.fogR, uBase: V3(), uAlt: V3(), uLine: V3(), uKerb: V3(), uKerb2: V3(), uAccent: V3() };
    ['uA', 'uDash', 'uLen', 'uFast', 'uGlow', 'uRain', 'uPulse', 'uTime'].forEach(function (n) { tu[n] = { value: 0 }; });
    var tg = new T.PlaneGeometry(7.8, 450, 2, 100); tg.rotateX(-Math.PI / 2); tg.translate(0, 0, -85);
    this.track = new T.Mesh(tg, new T.ShaderMaterial({ uniforms: tu, vertexShader: ROAD_V, fragmentShader: TRACK_F, transparent: true, depthWrite: true }));
    this.track.renderOrder = -5; this.track.frustumCulled = false; scene.add(this.track);

    this._scenery(); this._planets(); this._obstacles();

    // edge posts: evenly spaced in time, so they pick up tempo but never strobe
    this.posts = new T.InstancedMesh(merge([part(box(0.22, 0.62, 0.22), WHITE, [0, 0.31, 0]), part(box(0.24, 0.14, 0.24), '#E5202B', [0, 0.52, 0])]), mat({}), 44);
    this.posts.frustumCulled = false; scene.add(this.posts); this.postPh = 0;

    var M = this.thingMat = mat({ map: this.atlas }, false, 0.25), MB = mat({}, true);
    this.things = buildThings(M, MB);
    for (var k in this.things) { var g = this.things[k]; g.visible = false; g.userData.reactT = 9; g.traverse(function (o) { o.frustumCulled = false; }); scene.add(g); }
  }
  var WP = World.prototype;

  WP._scenery = function () {
    var self = this, M = mat({}), S = this.scatters = [];
    function add(stage, geom, n, o, m) { var s = new Scatter(stage, geom, m || M, n, o); S.push(s); self.scene.add(s.mesh); }
    // 1 park
    add(0, merge([part(cyl(0.18, 0.28, 2, 6), '#8A5A34', [0, 1, 0]), part(ball(1.5), '#3E9A3A', [0, 3, 0]), part(ball(1.1), '#57B545', [0.7, 3.8, 0.2]), part(ball(1), '#2F8436', [-0.8, 2.6, 0.3])]), 48, { gap: 7, x0: 7.2, x1: 34, s0: 0.9, s1: 1.7, yaw: 1, blow: 1 });
    add(0, merge([part(cyl(0.14, 0.2, 1.2, 6), '#8A5A34', [0, 0.6, 0]), part(cone(0.95, 6, 7), '#2C7F43', [0, 3.8, 0])]), 26, { gap: 13, x0: 12, x1: 46, s0: 0.9, s1: 1.6, yaw: 1 });
    add(0, merge([part(cyl(0.07, 0.1, 3.8, 6), '#26433A', [0, 1.9, 0]), part(box(0.9, 0.08, 0.08), '#26433A', [0.4, 3.8, 0]), part(ball(0.24, 1), '#FFF0B0', [0.85, 3.62, 0])]), 16, { gap: 22, x0: 4.9, x1: 4.9, both: 1, face: 1, jit: 0 });
    add(0, merge([part(box(0.6, 0.1, 2), '#C9803E', [0, 0.55, 0]), part(box(0.1, 0.6, 2), '#C9803E', [-0.3, 0.95, 0]), part(box(0.5, 0.5, 0.1), '#26433A', [0, 0.27, 0.8]), part(box(0.5, 0.5, 0.1), '#26433A', [0, 0.27, -0.8])]), 8, { gap: 44, x0: 5.6, x1: 5.6, both: 1, face: 1 });
    add(0, merge([part(ball(0.5, 0), '#4DA83F', [0, 0.3, 0]), part(ball(0.12, 0), '#FFFFFF', [0.2, 0.72, 0.1]), part(ball(0.12, 0), '#FF6FA0', [-0.25, 0.66, 0.2]), part(ball(0.12, 0), '#FFD23E', [0, 0.74, -0.25])]), 34, { gap: 8, x0: 4.9, x1: 11, s0: 0.7, s1: 1.4, yaw: 1 });
    add(0, merge([part(ball(20, 2), '#7CC069', [0, -9, 0], [1.6, 1, 1])]), 12, { gap: 90, x0: 60, x1: 150, s0: 0.8, s1: 1.6, par: 0.35, back: 60 });
    var cloud = merge([part(ball(5, 1), '#FFFFFF', [0, 0, 0], [1.6, 0.7, 1]), part(ball(4, 1), '#FFFFFF', [6, -0.6, 0], [1.4, 0.7, 1]), part(ball(3.4, 1), '#F1F7FF', [-6, -0.8, 1], [1.4, 0.7, 1])]);
    add(0, cloud, 12, { gap: 110, x0: 20, x1: 150, y0: 34, y1: 62, s0: 0.8, s1: 1.8, par: 0.3, float: 1, back: 60 }, mat({ fog: false }, true));
    // 2 city
    function windows(cols, rows, wall, lit, dark, seed) {
      return canvas(256, 512, function (g, w, h) {
        g.fillStyle = wall; g.fillRect(0, 0, w, h);
        for (var y = 0; y < rows; y++) for (var x = 0; x < cols; x++) {
          g.fillStyle = hash(x, y, seed) < 0.55 ? lit : dark;
          g.fillRect((x + 0.2) * w / cols, (y + 0.22) * h / rows, 0.6 * w / cols, 0.52 * h / rows);
        }
      });
    }
    function tower(tex, w, h, d) { return mat({ map: tex }, false, 0.42); }
    var t1 = windows(5, 12, '#5B2F5E', '#FFD27A', '#3E2045', 1), t2 = windows(7, 16, '#7A3A62', '#FFE3A6', '#55284F', 2);
    var bx = function (w, h, d, top) { return merge([part(box(w, h, d), WHITE, [0, h / 2, 0], null, null, null), part(box(w * 0.55, h * 0.12, d * 0.55), top, [0, h * 1.05, 0], [1, 1, 1], null, [0, 0, 0.02, 0.01])]); };
    add(1, bx(7, 20, 9, '#E8C6D0'), 36, { gap: 13, x0: 12, x1: 26, both: 1, s0: 0.8, s1: 1.15, tall0: 0.6, tall1: 1.7, blow: 1 }, tower(t1));
    add(1, bx(12, 44, 14, '#E8C6D0'), 30, { gap: 22, x0: 34, x1: 90, both: 1, s0: 0.8, s1: 1.4, tall0: 0.7, tall1: 1.7, blow: 1 }, tower(t2));
    add(1, merge([part(box(0.4, 7, 0.4), '#2A1A34', [-5.4, 3.5, 0]), part(box(0.4, 7, 0.4), '#2A1A34', [5.4, 3.5, 0]), part(box(11.2, 0.5, 0.5), '#2A1A34', [0, 7, 0]), part(box(3.4, 1.7, 0.2), '#1F8A5B', [-2.4, 7.2, 0.4]), part(box(3.4, 1.7, 0.2), '#1F8A5B', [2.4, 7.2, 0.4]), part(box(2.6, 0.2, 0.05), WHITE, [-2.4, 7.5, 0.52]), part(box(1.6, 0.2, 0.05), WHITE, [-2.6, 7, 0.52]), part(box(2.6, 0.2, 0.05), WHITE, [2.4, 7.5, 0.52]), part(box(1.8, 0.2, 0.05), WHITE, [2.2, 7, 0.52])]), 4, { gap: 120, jit: 0, blow: 1 });
    add(1, merge([part(cyl(0.07, 0.1, 5.4, 5), '#2A1A34', [0, 2.7, 0]), part(box(1.5, 0.12, 0.2), '#2A1A34', [0.7, 5.4, 0]), part(box(0.7, 0.1, 0.24), '#FFF0C0', [1.2, 5.3, 0])]), 18, { gap: 26, x0: 5.1, x1: 5.1, both: 1, face: 1, jit: 0, blow: 1 });
    add(1, merge([part(box(1.7, 0.7, 3.6), '#FF8A5C', [0, 0.6, 0]), part(box(1.4, 0.55, 1.8), '#2A1A34', [0, 1.2, 0.1]), part(box(1.72, 0.16, 0.05), '#FF3B30', [0, 0.7, 1.82])]), 16, { gap: 24, x0: 7.4, x1: 9.8, par: 0.7, long: 1, blow: 1 });
    // 3 desert
    function mesa(seed) {
      var parts = [], cols = ['#A8381F', '#C9532F', '#B8432A', '#DE7A4A'], y = 0, r = 12;
      for (var i = 0; i < 4; i++) { var h = 4 + hash(i, seed, 1) * 4, r2 = r * (i === 3 ? 0.97 : 0.86); parts.push(part(cyl(r2, r, h, 9), cols[i], [0, y + h / 2, 0], [1, 1, 0.8 + hash(i, seed, 2) * 0.3], [0, seed + i * 0.15, 0])); y += h; r = r2 * 0.97; }
      return merge(parts);
    }
    add(2, mesa(1), 14, { gap: 60, x0: 46, x1: 170, s0: 0.9, s1: 2.2, yaw: 1, back: 50 });
    add(2, mesa(2), 12, { gap: 74, x0: 22, x1: 60, s0: 0.35, s1: 0.8, tall0: 1, tall1: 2.2, yaw: 1 });
    add(2, merge([part(ball(0.7, 0), '#C4502E', [0, 0.3, 0], [1.2, 0.8, 1]), part(ball(0.4, 0), '#A8381F', [0.8, 0.15, 0.4])]), 40, { gap: 11, x0: 5.2, x1: 22, s0: 0.5, s1: 1.7, yaw: 1, long: 0.8 });
    add(2, merge([part(cyl(2.2, 3.2, 15, 7), '#B8432A', [-13, 7, 0]), part(cyl(2, 3.4, 15, 7), '#A8381F', [13, 7, 0]), part(new T.TorusGeometry(12.6, 2.3, 6, 12, Math.PI), '#C9532F', [0, 13, 0], [1.03, 0.62, 1.2])]), 3, { gap: 300, jit: 0.4 });
    // 4 orbit
    add(3, merge([part(new T.TorusGeometry(9, 0.32, 5, 8), '#FFFFFF', [0, 1.5, 0]), part(box(1.4, 1.4, 1), '#2F7DB8', [9, 1.5, 0]), part(box(1.4, 1.4, 1), '#2F7DB8', [-9, 1.5, 0]), part(box(2, 0.8, 1), '#FFFFFF', [0, 10.4, 0])]), 7, { gap: 115, jit: 0, float: 1 });
    var sat = merge([part(box(1.6, 1.6, 2.4), '#FFFFFF'), part(box(5, 0.1, 2), '#1F6FD0', [3.8, 0, 0]), part(box(5, 0.1, 2), '#1F6FD0', [-3.8, 0, 0]), part(cone(1, 0.7, 10), '#DDE8EC', [0, 1.3, 0], null, [3.14, 0, 0])]);
    add(3, sat, 16, { gap: 44, x0: 12, x1: 56, y0: -10, y1: 22, s0: 0.7, s1: 2, yaw: 1, spin: 0.25, float: 1 });
    add(3, merge([part(box(1, 0.1, 0.6), '#FFFFFF'), part(box(0.3, 0.3, 0.3), '#36E0C8', [0.4, 0.2, 0])]), 30, { gap: 17, x0: 5.4, x1: 20, y0: -4, y1: 8, s0: 0.5, s1: 1.4, yaw: 1, spin: 1.2, float: 1, long: 1 });
    // 5 planets
    var rock = merge([part(ball(1, 1), '#C98246', [0, 0, 0], [1.2, 0.8, 1]), part(ball(0.6, 0), '#8E4A2E', [0.6, 0.3, 0.3])]);
    add(4, rock, 52, { gap: 13, x0: 6, x1: 46, y0: -12, y1: 18, s0: 0.4, s1: 2.3, yaw: 1, spin: 0.8, float: 1, long: 0.7 });
    // 6 starbow
    var shard = merge([part(new T.OctahedronGeometry(0.6), '#AFC4FF', null, [0.5, 0.5, 2.4])]);
    add(5, shard, 40, { gap: 20, x0: 6, x1: 34, y0: -8, y1: 16, s0: 0.5, s1: 1.3, float: 1, long: 1.4 }, mat({ transparent: true, opacity: 0.8 }, true));
    // 7 beyond: ribs whose outline is the current tunnel's shape
    this.ribs = [0, 3, 4, 6, 8].map(function (n) {
      var seg = n || 40, tg = new T.TorusGeometry(15, 0.42, 4, seg); if (n) tg.rotateZ(Math.PI / n - Math.PI / 2 + (n % 2 ? Math.PI / n : 0));
      var s = new Scatter(6, merge([part(tg, WHITE, [0, 2, 0])]), mat({}, true), 7, { gap: 150, jit: 0, float: 1 });
      s.sides = n; self.scene.add(s.mesh); return s;
    });
  };

  WP._planets = function () {
    var self = this;
    function bands(cols, seed) {
      return canvas(16, 512, function (g, w, h) {
        var y = 0, i = 0; while (y < h) { var b = 10 + hash(i, seed, 1) * 46; g.fillStyle = cols[Math.floor(hash(i, seed, 2) * cols.length)]; g.fillRect(0, y, w, b + 1); y += b; i++; }
      });
    }
    var ringTex = canvas(256, 4, function (g) { for (var i = 0; i < 256; i++) { var a = hash(Math.floor(i / 9), 3, 1); g.fillStyle = 'rgba(' + (a > 0.5 ? '243,215,164' : '201,138,84') + ',' + (a < 0.18 ? 0 : 0.95) + ')'; g.fillRect(i, 0, 1, 4); } });
    function ringGeo(a, b) {
      var g = new T.RingGeometry(a, b, 72, 1), p = g.attributes.position, uv = g.attributes.uv;
      for (var i = 0; i < p.count; i++) uv.setXY(i, (Math.hypot(p.getX(i), p.getY(i)) - a) / (b - a), 0.5);
      return g;
    }
    var sets = [['#E0A458', '#F3D7A4', '#C97B3A', '#E9BE7E'], ['#B9482E', '#D96A3C', '#8E3222', '#E8925A'], ['#F5E6C8', '#E3C99A', '#FFF6E2', '#D9B27E'], ['#6E4A7A', '#9A6C94', '#4E3260', '#C79AA8'], ['#C98246', '#8E4A2E', '#E8B070']];
    var sph = new T.SphereGeometry(1, 40, 28), rg = ringGeo(1.4, 2.3);
    this.planets = sets.map(function (c, i) {
      var g = new T.Group(), m = new T.Mesh(sph, new T.MeshLambertMaterial({ map: bands(c, i + 1), fog: false }));
      g.add(m);
      if (i % 2 === 0) { var r = new T.Mesh(rg, new T.MeshBasicMaterial({ map: ringTex, transparent: true, side: T.DoubleSide, fog: false, depthWrite: false })); r.rotation.x = 1.25; g.add(r); }
      g.rotation.z = (hash(i, 4, 4) - 0.5) * 0.9; g.visible = false; self.scene.add(g); return g;
    });
    // the slingshot giant
    var G = this.giant = new T.Group();
    G.add(new T.Mesh(new T.SphereGeometry(1, 64, 40), new T.MeshLambertMaterial({ map: bands(['#E0A458', '#F3D7A4', '#C97B3A', '#B9482E', '#FFF0CF'], 9), fog: false })));
    var gr = new T.Mesh(ringGeo(1.25, 2.1), new T.MeshBasicMaterial({ map: ringTex, transparent: true, side: T.DoubleSide, fog: false, depthWrite: false })); gr.rotation.x = 1.42; G.add(gr);
    G.rotation.z = 0.32; G.visible = false; this.scene.add(G);
  };

  WP._obstacles = function () {
    this.atlas = atlas();
    this.obGeo = obstacleGeoms();
    this.obMat = mat({ map: this.atlas }, false, 0.38);
    this.obs = [];
    for (var i = 0; i < 48; i++) { var m = new T.Mesh(this.obGeo.low[0], this.obMat); m.visible = false; m.frustumCulled = false; this.scene.add(m); this.obs.push(m); }
    // painted path of a sweeper
    this.paths = [];
    var pt = canvas(256, 64, function (g) { g.fillStyle = 'rgba(20,18,28,0.85)'; g.fillRect(0, 0, 256, 64); g.fillStyle = '#FF7A12'; for (var x = -32; x < 256; x += 64) { g.beginPath(); g.moveTo(x, 58); g.lineTo(x + 32, 58); g.lineTo(x + 64, 6); g.lineTo(x + 32, 6); g.fill(); } });
    var pg = new T.PlaneGeometry(4.7, 5, 1, 1); pg.rotateX(-Math.PI / 2); var pm = mat({ map: pt, transparent: true, vertexColors: false }, true); pm.polygonOffset = true; pm.polygonOffsetFactor = -4; pm.polygonOffsetUnits = -4;
    for (i = 0; i < 6; i++) { var p = new T.Mesh(pg, pm); p.visible = false; p.frustumCulled = false; p.position.y = 0.03; p.renderOrder = -3; this.scene.add(p); this.paths.push(p); }
    // sparks
    this.sparkMesh = new T.InstancedMesh(merge([part(new T.OctahedronGeometry(0.27), '#FFD21E', null, [1, 1.35, 1]), part(new T.OctahedronGeometry(0.16), '#FFFFFF', [0, 0, 0.16], [1, 1.35, 1])]), mat({}, false, 0.9), 72);
    this.sparkMesh.frustumCulled = false; this.scene.add(this.sparkMesh);
    this.sparkOut = new T.InstancedMesh(merge([part(new T.OctahedronGeometry(0.36), INK, null, [1, 1.35, 1])]), mat({ side: T.BackSide }, true), 72);
    this.sparkOut.frustumCulled = false; this.sparkOut.instanceMatrix = this.sparkMesh.instanceMatrix; this.scene.add(this.sparkOut);
  };

  WP.reset = function (stage) {
    this.stage = stage || 0; this.wave = 0;
    for (var i = 0; i < 7; i++) this.w[i] = i === this.stage ? 1 : 0;
    for (var k in this.things) { this.things[k].visible = false; this.things[k].userData.reactT = 9; this.rel[k] = undefined; }
  };
  WP.setStage = function (i, fade) { this.stage = i; this.mod.fade = fade || 2; };
  WP.react = function (key) { var g = this.things[key]; if (g) g.userData.reactT = 0; };
  WP.shock = function () { this.wave = 0.01; };

  // move: world units travelled this frame. sim is read only.
  WP.update = function (dt, move, sim, cam, still) {
    var i, j, f, w = this.w, P = this.pal, M = this.mod, p = sim.p, u = sim.u, st = this.stage;
    this.time += dt; this.scroll += move;
    if (this.wave > 0) { this.wave += dt * 210; if (this.wave > 420) this.wave = 0; }

    var rate = dt / M.fade;
    for (i = 0; i < 7; i++) w[i] = i === st ? Math.min(1, w[i] + rate) : Math.max(0, w[i] - rate);
    var tot = 0; for (i = 0; i < 7; i++) tot += w[i];
    for (f = 0; f < FIELDS.length; f++) P[FIELDS[f]].setRGB(0, 0, 0);
    var ga = 0, ta = 0, stars = 0, sunR = 0, sx = 0, sy = 0, tex = 0, fog = 0;
    for (i = 0; i < 7; i++) {
      if (!w[i]) continue;
      var s = STAGE[i], k = w[i] / tot, end = i < 6 ? L.STAGES[i + 1].p : 200;
      var g = clamp((p - L.STAGES[i].p) / (end - L.STAGES[i].p), 0, 1);
      for (f = 0; f < FIELDS.length; f++) { var c = P[FIELDS[f]], a = s.a[f], b = s.b[f]; c.r += (a.r + (b.r - a.r) * g) * k; c.g += (a.g + (b.g - a.g) * g) * k; c.b += (a.b + (b.b - a.b) * g) * k; }
      ga += s.ga * k; ta += s.ta * k; stars += s.stars * k; sunR += s.sunR * k; tex += s.tex * k; fog += s.fog * k;
      sx += s.sunX * k; sy += (s.sunY - (i === 1 ? g * 0.11 : 0)) * k;
    }

    // which tunnel are we in? a new one for every doubling past light
    var tw = w[6], U = this.sky;
    var n = Math.max(0, Math.floor(Math.log(Math.max(1, sim.v / L.LIGHT)) / Math.LN2 + 1e-6));
    if (n !== this.tun) { this.tunPrev = this.tun; this.tun = n; this.tunMix = 0; }
    this.tunMix = Math.min(1, this.tunMix + dt / 0.7);
    var A = TUNNELS[this.tunPrev % 6], B = TUNNELS[this.tun % 6], mx = this.tunMix;
    U.uTA.value.copy(A.a); U.uTB.value.copy(A.b); U.uTI.value.copy(A.ink); U.uShape.value.set(A.sides, A.twist);
    U.uTA2.value.copy(B.a); U.uTB2.value.copy(B.b); U.uTI2.value.copy(B.ink); U.uShape2.value.set(B.sides, B.twist);
    U.uTMix.value = mx * mx * (3 - 2 * mx);
    if (tw > 0) { // the track, fog and light take on the tunnel's colours
      _c.copy(A.a).lerp(B.a, mx); P.hor.lerp(_c, tw); P.sky.lerp(_c, tw * 0.6);
      _c.copy(A.b).lerp(B.b, mx); P.track2.lerp(_c, tw * 0.8); P.ground.lerp(_c, tw);
      _c.copy(A.ink).lerp(B.ink, mx); P.line.lerp(_c, tw); P.kerb.lerp(_c, tw);
    }
    this.tph += dt * (1.3 + 0.55 * Math.min(8, this.tun + Math.max(0, p - 150) * 0.02)) * (move > 0 || dt > 0 ? 1 : 0);

    U.uTop.value.copy(P.top); U.uHor.value.copy(P.hor); U.uLow.value.copy(P.low); U.uSunC.value.copy(P.sun);
    U.uSunR.value = sunR; U.uSunDir.value.set(sx, sy, -1).normalize();
    U.uStars.value = stars; U.uBeta.value = M.beta; U.uBow.value = M.bow; U.uBowR.value = M.bowR; U.uBowW.value = Math.min(0.17, M.bowR * 0.5);
    U.uEarth.value = w[3] * smooth(0, 0.35, M.earthUp); U.uEarthH.value = 0.035 + 0.13 * clamp((p - 70) / 26, 0, 1);
    this.dome.rotation.x = 0; this.earthDrop = (1 - M.earthUp) * 0.5;
    U.uEarthH.value += this.earthDrop; U.uSpin.value += dt * (0.05 + 0.05 * clamp((p - 70) / 26, 0, 1));
    U.uTun.value = tw; U.uPhase.value = this.tph;
    this.dome.position.copy(cam.position);

    // light and fog
    this.hemi.color.copy(P.sky); this.hemi.groundColor.copy(P.bounce); this.key.color.copy(P.key);
    this.hemi.intensity = lerp(1.9, 1.5, w[4]); this.key.intensity = lerp(2.4, 3.2, w[3] + w[4]);
    this.key.position.set(4 + sx * 8, 9, w[4] > 0.5 ? 3 : 6);
    this.scene.fog.color.copy(P.hor); this.scene.fog.near = fog * 0.28; this.scene.fog.far = fog;
    this.fogC.value.copy(P.hor); this.fogR.value.set(fog * 0.28, fog * 0.86);

    // the road. Marks get longer with speed: they pass faster, but slowly enough to follow.
    var len = 5 + u * 0.14, gu = this.gu, tu = this.tu;
    this.dash = (this.dash + move / len) % 64; this.gph = (this.gph + move / (len * 1.5)) % 64;
    tu.uDash.value = this.dash; tu.uLen.value = len; tu.uFast.value = clamp((u - 12) / 70, 0, 1) * (1 - 0.6 * w[6]); tu.uA.value = ta;
    tu.uBase.value.copy(P.track); tu.uAlt.value.copy(P.track2); tu.uLine.value.copy(P.line); tu.uKerb.value.copy(P.kerb); tu.uKerb2.value.copy(P.kerb2); tu.uAccent.value.copy(P.accent);
    tu.uGlow.value = M.glow; tu.uPulse.value = M.pulse; tu.uRain.value = w[5];
    gu.uG.value = this.gph; gu.uFast.value = len * 1.5; gu.uA.value = ga; gu.uCrack.value = tex;
    gu.uBase.value.copy(P.ground); gu.uAlt.value.copy(P.ground2); gu.uLine.value.copy(CRACK); gu.uWave.value = this.wave;
    this.ground.visible = ga > 0.01;
    bend.value.set(M.bendX + 0.32 * Math.sin(this.scroll * 0.0021) * smooth(12, 60, u), M.bendY + 0.05 * Math.sin(this.scroll * 0.0033) * smooth(12, 60, u), 0, 0);

    // scenery
    var stretch = 1 + clamp((u - 20) / 90, 0, 1.6);
    for (i = 0; i < this.scatters.length; i++) this.scatters[i].update(this.scroll, w[this.scatters[i].stage], stretch, this.wave, this.time, still);
    var want = B.sides;
    for (i = 0; i < this.ribs.length; i++) { var r = this.ribs[i], ro = r.sides === want ? w[6] * mx : r.sides === A.sides ? w[6] * (1 - mx) : 0; r.update(this.scroll, ro, 1, 0, 0); r.mesh.material.color.copy(B.ink); }

    // posts
    var gap = 5 + u * 0.15; this.postPh = (this.postPh + move / gap) % 1;
    for (i = 0; i < 44; i++) {
      var pd = ((i >> 1) - this.postPh - (still ? 13 : 1)) * gap;
      dummy.position.set(i % 2 ? 4.35 : -4.35, w[3] + w[4] + w[5] + w[6] > 0.5 ? -0.25 : 0, -L.viewZ(pd)); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1 + u * 0.035); dummy.updateMatrix(); this.posts.setMatrixAt(i, dummy.matrix);
    }
    this.posts.instanceMatrix.needsUpdate = true; this.posts.material.color.copy(P.kerb2);

    // planets drift past slowly, the giant only in the slingshot
    for (i = 0; i < this.planets.length; i++) {
      var pl = this.planets[i]; pl.visible = w[4] > 0.01 && M.giant < 0;
      if (!pl.visible) continue;
      var span = 900, kk = i * 180 + 90 - this.scroll * 0.42, cy = Math.floor((kk + 60) / span), d = kk - cy * span;
      var side = (i + cy) % 2 ? 1 : -1, rad = lerp(14, 34, hash(i, cy, 1)) * w[4] * smooth(840, 640, d);
      pl.position.set(side * lerp(48, 96, hash(i, cy, 2)), lerp(-14, 44, hash(i, cy, 3)), -d * 0.75); pl.scale.setScalar(Math.max(0.001, rad)); pl.children[0].rotation.y = this.time * 0.2;
    }
    var gv = this.giant; gv.visible = M.giant >= 0;
    if (gv.visible) {
      var q = M.giant; // 0 far ahead, 1 behind us
      gv.position.set(lerp(38, 74, smooth(0.45, 1, q)), lerp(26, 6, smooth(0, 0.6, q)), lerp(-330, 90, q * q * 0.55 + q * 0.45)); gv.scale.setScalar(46 * smooth(-0.05, 0.12, q)); gv.children[0].rotation.y = this.time * 0.3;
    }

    this._drawObstacles(sim, u);
    this._drawThings(dt, sim, p, still);
  };

  WP._drawObstacles = function (sim, u) {
    var n = 0, np = 0, i, j, st = this.stage;
    for (i = 0; i < sim.rows.length; i++) {
      var r = sim.rows[i], z = -L.viewZ(r.d - sim.S), rise = clamp((sim.t - r.spawn) / 0.35, 0, 1);
      if (r.gs === undefined) r.gs = L.stageAt(sim._chargeAt(r.d));     // dressed for the stage it will be met in
      if (r.cleared) { r.sink = Math.max(0, (r.sink === undefined ? 1 : r.sink) - 0.08); rise *= r.sink; }
      for (j = 0; j < r.obs.length; j++) {
        var o = r.obs[j];
        if (o.gone || rise < 0.02 || n >= this.obs.length) continue;
        var m = this.obs[n++]; m.visible = true; m.geometry = this.obGeo[o.type][r.gs];
        m.position.set(o.type === 'sweep' ? L.sweepX(o, r, sim.S) : o.x, o.type === 'sweep' ? 0.12 + Math.sin(sim.t * 6) * 0.05 : 0, z); m.scale.set(1, rise, 1);
        m.rotation.z = o.type === 'sweep' ? -Math.cos((r.d - sim.S) * o.rate + o.phase) * -0.1 : 0;
        if (o.type === 'sweep' && np < 6) { var pa = this.paths[np++]; pa.visible = true; pa.position.set(o.cx, 0.03, z); pa.scale.set(rise, 1, 1 + u * 0.02); }
      }
    }
    for (; n < this.obs.length; n++) this.obs[n].visible = false;
    for (; np < 6; np++) this.paths[np].visible = false;
    var k = 0;
    for (i = 0; i < sim.sparks.length && k < 72; i++) {
      var s = sim.sparks[i]; if (s.got) continue;
      dummy.position.set(s.x, s.y + Math.sin(sim.t * 5 + i) * 0.06, -L.viewZ(s.d - sim.S)); dummy.rotation.set(0, sim.t * 4 + s.d, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); this.sparkMesh.setMatrixAt(k++, dummy.matrix);
    }
    this.sparkMesh.count = this.sparkOut.count = k; this.sparkMesh.instanceMatrix.needsUpdate = true;
  };

  WP._drawThings = function (dt, sim, p, still) {
    for (var i = 0; i < L.THINGS.length; i++) {
      var th = L.THINGS[i]; if (!th.key) break;
      var g = this.things[th.key], D = g.userData, want = th.p - p, r = this.rel[th.key];
      if (r === undefined || Math.abs(want - r) > 12) r = want;
      r += (want - r) * Math.min(1, dt * 6); this.rel[th.key] = r;
      g.visible = !still && r < 6.5 && r > -2.4 && (th.key !== 'light' || this.w[6] < 0.5);
      if (!g.visible) continue;
      var d = r * (9 + sim.u * 0.09) * (r < 0 ? 1.5 : 1), grow = smooth(6.5, 5.2, r);
      D.side = th.side;
      g.position.set(th.side * (D.x || 6), (D.y || 0), -L.viewZ(d)); g.rotation.set(0, 0, 0); g.scale.setScalar(1);
      if (D.anim) D.anim.call(g, this.time);
      if (D.reactT < 1.6) { D.reactT += dt; if (D.react) D.react.call(g, D.reactT, Math.min(1, D.reactT * 5) * (1 - D.reactT / 1.6 * 0.4)); }
      g.scale.multiplyScalar(Math.max(0.001, grow * (D.y ? 1 : 1.25)));
    }
  };

  OL.World = World; OL.TUNNELS = TUNNELS;
})();
