/* Outrun Light: what the famous places are made of.

   A landmark is a few hundred simple shapes. What makes it look built is drawn on them here, from the place of each pixel in metres: courses of
   stone, iron lattice you can see through, rows of arches, church windows, glass, copper, gold. After dark they are lit from below.

   K.as(kind, a, b, parts) says what parts are made of. a: a size in metres, below 1000. b: for round things the radius, so that a pattern runs
   round them; for walls with arches or windows also the height of a storey, as radius + height / 100.
   For flat walls that do not begin at the ground: -(where they begin + height / 100). */
(function () {
  'use strict';
  var OL = window.OL, T = window.THREE, K = OL.kit;
  if (!T || !K) return;
  var KIND = K.KIND = { plain: 0, block: 1, iron: 2, arch: 3, gothic: 4, glass: 5, copper: 6, shell: 7, gold: 8, rock: 9, lamp: 10, onion: 11, iwan: 12, water: 13 };
  K.as = function (kind, a, b, parts) {
    [].concat(parts).forEach(function (p) {
      var g = p.g.index ? p.g.toNonIndexed() : p.g, n = g.attributes.position.count, u = new Float32Array(n * 2), x = KIND[kind] + Math.min(a || 0, 999) / 1000; for (var i = 0; i < n; i++) { u[i * 2] = x; u[i * 2 + 1] = b || 0; }
      g.setAttribute('uv', new T.BufferAttribute(u, 2)); p.g = g; p.cell = null;
    }); return parts;
  };

  /** Rings of points joined into a skin. rings: [[ [x,y,z], ... ], ...], all of the same length. shut: join the last point of each ring to the first. */
  K.skin = function (rings, shut) {
    var P = [], m = rings[0].length, i, j; for (i = 0; i < rings.length - 1; i++) for (j = 0; j < (shut ? m : m - 1); j++) { var a = rings[i][j], b = rings[i][(j + 1) % m], c = rings[i + 1][j], d = rings[i + 1][(j + 1) % m]; P.push.apply(P, a.concat(c, b, b, c, d)); }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2)); g.computeVertexNormals(); return g;
  };
  /** A square tower whose middle and width change with height: [[y, x, z, half width], ...]. */
  K.mast = function (pts) { return K.skin(pts.map(function (q) { var h = q[3], x = q[1], z = q[2], y = q[0]; return [[x - h, y, z - h], [x - h, y, z + h], [x + h, y, z + h], [x + h, y, z - h]]; }), true); };
  /** Cloth: a round shape with folds. pts: [[y, radius, depth of the folds, shift x, shift z], ...]. n folds round it. */
  K.robe = function (pts, n, flat) { return K.skin(pts.map(function (q, i) { var r = [], m = n * 4; for (var j = 0; j < m; j++) { var t = j / m * 2 * Math.PI, k = q[1] * (1 + q[2] * Math.cos(t * n + i * 0.5) + q[2] * 0.5 * Math.cos(t * 3 + 1)); r.push([Math.cos(t) * k + (q[3] || 0), q[0], Math.sin(t) * k * (flat || 1) + (q[4] || 0)]); } return r; }), true); };

  var CODE = [
    'varying vec3 vRp,vRn; varying vec2 vRk; uniform float uNight,uLamp,uWind; uniform vec3 uSkyT,uFogC;',
    'float rh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }',
    'float rn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(rh(i),rh(i+vec2(1,0)),f.x),mix(rh(i+vec2(0,1)),rh(i+vec2(1,1)),f.x),f.y); }',
    // everything here changes c, the colour, or adds to glow, the light it gives off itself
    'void relief(inout vec3 c,out vec3 glow,vec3 vn,vec3 vv){ glow=vec3(0.); float k=floor(vRk.x+.0005), a=max(.05,fract(vRk.x+.0005)*1000.), R=floor(vRk.y+.0005), h=max(1.,fract(vRk.y+.0005)*100.), lit=uNight*uLamp; vec3 an=abs(vRn); float px=length(fwidth(vRp))*.62, y=vRp.y, x=an.x>an.z?vRp.z:vRp.x; if(R>.5) x=atan(vRp.z,vRp.x)*R; float up0=0.; if(vRk.y<-.0005){ R=0.; up0=floor(-vRk.y+.0005); h=max(1.,fract(-vRk.y+.0005)*100.); } bool flat_=an.y>.75; if(flat_){ x=vRp.x; y=vRp.z; }',
    ' float grime=rn(vec2(x*.21,y*.07))*.6+rn(vec2(x*.9,y*.22))*.4, fine=1.-smoothstep(.04,.2,px); vec3 base=c; c*=.86+.26*grime; c*=1.+(rn(vec2(x,y)*3.7)-.5)*.14*fine;',
    ' if(k<.5){ }',
    ' else if(k<1.5){ float row=floor(y/a), bx=x/(a*2.1)+.5*mod(row,2.), nb=1.-smoothstep(a*.07,a*.26,px), t=rh(vec2(floor(bx),row)); c*=mix(1.,.78+.40*t,nb); c*=1.-.46*nb*max(smoothstep(.470,.496,abs(fract(bx)-.5)),smoothstep(.435,.485,abs(fract(y/a)-.5))); }',
    // iron: crossed bars between uprights. Close by the gaps are really open; far away they turn into a darker shade. At night it glitters
    ' else if(k<2.5){ vec2 f=fract(vec2(x,y)/a); float e=min(abs(f.x-f.y),abs(f.x+f.y-1.))*.707, b=min(min(f.x,1.-f.x),min(f.y,1.-f.y)), near=1.-smoothstep(a*.09,a*.34,px); if(e>.062&&b>.075){ if(rh(gl_FragCoord.xy*.71)<near) discard; c*=.62; } else c*=.92+.26*step(b,.075); glow+=base*vec3(1.,.72,.34)*lit*1.15; vec3 cell=floor(vRp*.75); float s=rh(cell.xy+cell.z*7.3+floor(uWind*7.)*3.1); glow+=vec3(1.,.93,.78)*step(.986,s)*lit*5.*(.3+.7*step(.35,fract(uWind*.07))); }',
    // a storey of round arches between half columns
    ' else if(k<3.5&&!flat_){ float q=fract(x/a)*a-a*.5, v=mod(y-up0,h), w=a*.29, sp=h*.46, r=length(vec2(q,max(0.,v-sp))), s=px*.8+.02, in_=smoothstep(w+s,w-s,r)*step(.2,v); float col=smoothstep(a*.40,a*.43,abs(q)), band=smoothstep(h-h*.17,h-h*.15,v); vec3 st=c*(1.+.16*band)*(1.-.30*smoothstep(h*.985,h,v)); st*=mix(1.,1.18-.42*pow(abs(abs(q)-a*.5)/(a*.10),2.),col*(1.-band)); st*=1.+.16*smoothstep(w+.75,w+.65,r)*(1.-in_); vec3 inn=c*(.10+.20*smoothstep(sp+w,0.,v)); c=mix(st,inn,in_); glow+=vec3(1.,.55,.20)*lit*(in_*(.55+.5*rh(vec2(floor(x/a),floor(y/h))))+.05); }',
    // tall pointed windows
    ' else if(k<4.5&&!flat_){ float q=fract(x/a)*a-a*.5, v=mod(y-up0,h), w=a*.24, lo=h*.16, sp=h*.58; float r=v<sp?abs(q):length(vec2(abs(q)+w*.9,v-sp))-w*.9, s=px*.8+.01, in_=smoothstep(w+s,w-s,r)*step(lo,v); float bar=max(smoothstep(.07+s,.05,abs(q)),smoothstep(.07+s,.05,abs(fract(v/(h*.21))-.5)*h*.21)); vec3 gl=mix(vec3(.03,.045,.06)+uSkyT*.10,c*.7,bar*fine); c=mix(c*(1.+.20*smoothstep(a*.43,a*.46,abs(q)))*(1.-.35*smoothstep(h*.96,h,v)),gl,in_); glow+=vec3(1.,.62,.26)*in_*(1.-bar)*lit*(.35+.8*rh(vec2(floor(x/a),floor(y/h)+3.))); }',
    // glass: fins and floors, the sky in it, and lit rooms after dark
    ' else if(k<5.5&&!flat_){ float v=y/a, u=x/(a*.42); vec2 id=vec2(floor(u*.5),floor(v)); float nf=1.-smoothstep(a*.12,a*.5,px); vec3 q=(vec4(reflect(-vv,vn),0.)*viewMatrix).xyz; vec3 s=mix(uFogC,uSkyT,pow(clamp(q.y,0.,1.),.55)); float fr=.34+.66*pow(1.-abs(dot(vv,vn)),4.); float fin=smoothstep(.40,.46,abs(fract(u)-.5))*nf, fl=smoothstep(.38,.44,abs(fract(v)-.5)); c=mix(c*.42,c*1.25,max(fin,fl*.8)); glow+=s*fr*.62*(1.-max(fin,fl)); float r=rh(id+R*3.); glow+=mix(vec3(1.,.70,.36),vec3(.75,.88,1.),step(.7,fract(r*17.)))*step(.52,r)*lit*(1.-max(fin,fl))*(.25+.7*fract(r*31.)); }',
    ' else if(k<6.5){ float s=rn(vec2(x*1.6,y*.10)); c*=.74+.50*s; c=mix(c,vec3(.20,.17,.11),.32*smoothstep(.60,.85,rn(vec2(x*.5+9.,y*.16)))); glow+=c*lit*.55; }',
    ' else if(k<7.5){ float s=abs(fract((vRp.x+vRp.y)*a*.5)-.5), t=abs(fract((vRp.y-vRp.x)*a*.5)-.5); c*=1.-.16*fine*max(smoothstep(.44,.49,s),smoothstep(.44,.49,t)); glow+=c*(.06+lit*.62); }',
    ' else if(k<8.5){ vec3 q=(vec4(reflect(-vv,vn),0.)*viewMatrix).xyz; glow+=base*(.25+.9*pow(clamp(q.y,0.,1.),2.))*mix(1.,.5,uNight)+base*lit*.9; }',
    ' else if(k<9.5){ float w=rn(vec2(x*.05,y*.09))*5.; c*=.74+.46*rn(vec2(y*.55+w,3.))+.16*(rn(vec2(y*2.3+w,9.))-.5); c*=1.-.35*fine*smoothstep(.03,.0,abs(rn(vec2(x*.35,y*.5))-.5)); }',
    ' else if(k<10.5){ glow+=base*(.12+a*lit); }',
    // onion domes: twists, zigzags or ribs, in the colour of the dome and one lighter
    ' else if(k<11.5){ float t=atan(vRn.z,vRn.x)*.15915, l=vRn.y, s; if(R<.5) s=fract(t*a+l*1.4); else if(R<1.5) s=fract(l*3.2+abs(fract(t*a)-.5)*1.1); else s=fract(t*a); float m=smoothstep(.46,.50,s)*smoothstep(1.,.96,s); c=mix(c,mix(vec3(.95,.93,.84),c.gbr,.28),m); c*=.82+.34*abs(cos((s*2.-.5)*3.14)); glow+=c*lit*.5; }',
    // a great pointed niche with an inlaid border
    ' else if(k<12.5&&!flat_){ float q=fract(x/a+.5)*a-a*.5, v=mod(y-up0,h), w=a*.30, sp=h*.50; float r=v<sp?abs(q):length(vec2(abs(q)+w*.55,(v-sp)*.86))-w*.55, s=px*.8+.02, in_=smoothstep(w+s,w-s,r); float rim=smoothstep(w+a*.10,w+a*.09,max(abs(q),0.))*step(v,sp+w*1.75)*(1.-in_); c=mix(c,c*.70+vec3(.02,.03,.03),rim*(.35+.4*step(.5,fract((v+abs(q))*2.3))*fine)); vec3 inn=c*mix(.42,.80,smoothstep(0.,h*.8,v))*(.9+.2*step(.5,fract(v*1.1))*fine); inn=mix(inn,vec3(.05,.045,.04),smoothstep(w*.42+s,w*.42-s,abs(q))*step(v,h*.32)); c=mix(c,inn,in_); glow+=c*lit*.55+vec3(1.,.66,.32)*in_*lit*.12; }',
    // a still pool
    ' if(k>12.5){ vec2 w=vec2(rn(vec2(x,y)*2.3+uWind*.35),rn(vec2(y,x)*2.3-uWind*.3))-.5; vec3 q=(vec4(reflect(-vv,normalize(vn+vec3(w*.05,0.))),0.)*viewMatrix).xyz; c=base*.16; glow+=mix(uFogC,uSkyT,pow(clamp(abs(q.y),0.,1.),.55))*(.30+.62*pow(1.-abs(dot(vv,vn)),2.)); }',
    // floodlight from below, on walls and not on lawns
    ' if(k<1.5||k>2.5&&k<4.5) glow+=c*vec3(1.,.74,.44)*lit*(.62*exp(-max(0.,vRp.y)/38.)+.16)*(1.-step(.7,vRn.y)); }', ''].join('\n');

  /** The one material all landmarks share. */
  K.relief = function (land) {
    var m = K.mat({ side: T.DoubleSide }, false, 0, true), was = m.onBeforeCompile;
    m.onBeforeCompile = function (sh) {
      was(sh); var u = sh.uniforms; u.uNight = land.U.uNight; u.uFogC = land.U.uFogC; u.uLamp = land.bU.uLamp; u.uWind = K.sunU.uWind; u.uSkyT = K.sunU.uSkyT;
      sh.vertexShader = 'varying vec3 vRp,vRn; varying vec2 vRk;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRp=position; vRn=normal; vRk=uv;');
      sh.fragmentShader = CODE + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nvec3 olGl; relief(diffuseColor.rgb,olGl,normalize(vNormal)*(gl_FrontFacing?1.:-1.),normalize(vViewPosition));').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=olGl;');
    };
    m.customProgramCacheKey = function () { return 'olrelief'; }; return m;
  };
})();
