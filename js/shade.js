/* Outrun Light: sun shadows, and what surfaces look like close up.

   Two shadow maps, both seen from the Sun. The near one is small and sharp, holds what moves (the runner, cars, people, animals) and is drawn
   every frame. The wide one holds what stands still (buildings, trees, landmarks). It is drawn again only once you have run a few metres or the
   Sun has moved; in between, the old one is slid along under you. Above a few hundred metres a second the world is a blur: shadows fade out and
   cost nothing.

   The second half is shader code shared by the island and the real Earth: streets, bare ground, water. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE, K = OL.kit;
  if (!T || !K) return;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth;
  var NEAR = 24, WIDE = 170, AHEAD = 62, STILL = 3, MOVES = 4;          // half the width of each map in metres, how far ahead the wide one looks, and the two layers

  // tShN, tShF: the two maps. uShN, uShF: from the world to each map. uShK: how dark, is the near map on, and how far to step off the surface for each
  var U = K.sunU = { tShN: { value: null }, tShF: { value: null }, uShN: { value: new T.Matrix4() }, uShF: { value: new T.Matrix4() }, uShK: { value: new T.Vector4(0, 0, 0.045, 0.22) }, uSkyT: { value: new T.Color('#2F86D6') }, uBare: { value: 0 }, uWind: { value: 0 }, uRush: { value: 1 },
    // the weather. uWet: water on the ground. uStm: rain, storm, wind, dust. uBolt: towards the last lightning, and how bright it still is. uShat: rings of broken windows: middle, radius, how many. uRun: which way you run and how much the trees feel it
    uWet: { value: 0 }, uStm: { value: new T.Vector4(0, 0, 0, 0) }, uBolt: { value: new T.Vector4(0, 1, 0, 0) }, uShat: { value: [0, 1, 2, 3].map(function () { return new T.Vector4(0, 0, 0, 0); }) }, uRun: { value: new T.Vector4(0, -1, 0, 0) } };
  K.sunOn = function (u) { for (var k in U) if (U[k].value !== undefined) u[k] = U[k]; return u; }; U.env = 1;          // env: how light it is outside, for things that draw themselves

  K.SUN = [
    'uniform highp sampler2DShadow tShN,tShF; uniform highp mat4 uShN,uShF; uniform vec4 uShK;',
    // four soft taps; the graphics card blends four more in each
    'float olTap(highp sampler2DShadow m,vec3 q,float t){ return (textureLod(m,q+vec3(-t*.42,-t,0.),0.)+textureLod(m,q+vec3(t,-t*.42,0.),0.)+textureLod(m,q+vec3(t*.42,t,0.),0.)+textureLod(m,q+vec3(-t,t*.42,0.),0.))*.25; }',
    'float olWide(vec3 p,vec3 n){ vec3 q=(uShF*vec4(p+n*uShK.w,1.)).xyz; vec2 e=abs(q.xy-.5); float m=max(e.x,e.y); return m>.499?1.:mix(olTap(tShF,q,.00052),1.,smoothstep(.40,.495,m)); }',
    'float olClose(vec3 p,vec3 n){ vec3 q=(uShN*vec4(p+n*uShK.z,1.)).xyz; vec2 e=abs(q.xy-.5); float m=max(e.x,e.y); return m>.499?1.:mix(olTap(tShN,q,.0011),1.,smoothstep(.40,.495,m)); }',
    /* how much sunlight reaches p, from 0 to 1. n: which way the surface faces */
    'float olSun(vec3 p,vec3 n){ if(uShK.x+abs(p.x)*1e-9<.01) return 1.; float s=olWide(p,n); if(uShK.y>.5+abs(p.x)*1e-9) s=min(s,olClose(p,n)); return mix(1.,s,uShK.x); }',
    'float olSunStill(vec3 p,vec3 n){ if(uShK.x+abs(p.x)*1e-9<.01) return 1.; return mix(1.,olWide(p,n),uShK.x); }', ''].join('\n');

  // -------------------------------------------------------------------------------------------- surfaces
  // Everything below is worked out for each pixel from its place in the world. Nothing is loaded, and nothing repeats.
  // px is always the size of a pixel in metres: detail smaller than that is faded out before it can flicker.
  // the tops of the waves, where they break
  var CAPS = 'float olCaps(vec2 m,float cr,float t){ if(cr<.70) return 0.; return smoothstep(1.08,1.34,cr*.74+.44*olN(m*.09+t*.05))*smoothstep(.46,.66,olN(m*3.3+t*.4)*.45+olN(m*8.7-t*.6)*.35+olN(m*19.)*.2)*.8; }';
  K.SURF = [
    'uniform vec3 uSkyT; uniform float uBare,uRush,uWet,uWind; uniform vec4 uStm,uBolt;', /* uRush: 1 when slow; at speed the fine detail draws in closer, where the blur leaves some of it to see */
    'float olH(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }',
    'float olN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(olH(i),olH(i+vec2(1,0)),f.x),mix(olH(i+vec2(0,1)),olH(i+vec2(1,1)),f.x),f.y); }',
    'float olBox(vec2 f,vec2 lo,vec2 hi,float a){ vec2 q=smoothstep(lo-a,lo+a,f)*smoothstep(hi+a,hi-a,f); return q.x*q.y; }',

    // ---- streets, on the 64 metre blocks of every town. q: metres from a crossing. k: how much town there is here
    'vec3 olStreet(vec3 c,vec2 q,float k,float d,float px){',
    ' vec2 g=abs(mod(q+32.,64.)-32.); float st=min(g.x,g.y), fr=max(g.x,g.y), al=g.x<g.y?q.y:q.x, aa=px+.015; vec2 blk=floor(q/64.); float near=1.-smoothstep(.03,.16,px), mid=1.-smoothstep(.12,.7,px), hb=olH(blk+3.);',
    // inside the block: paving, or a lawn with a hedge round it
    ' vec2 s=q/1.6, i=floor(s), e=abs(fract(s)-.5); float joint=smoothstep(.5-.018-aa/1.6,.5-.004,max(e.x,e.y)); float big=olN(q*.21), fine=olN(q*5.3); vec3 pave=vec3(.40,.37,.345)*(.90+.20*olH(i)*mid+.16*(big-.5)); pave*=1.-.42*joint*mid; pave*=1.+(fine-.5)*.16*near;',
    ' vec3 lawn=mix(vec3(.085,.20,.045),vec3(.17,.31,.075),big*.6+fine*.4*mid+.2*(1.-mid)); lawn*=.86+.28*olN(q*vec2(1.7,9.))*near+.14*(1.-near); lawn=mix(lawn,vec3(.045,.12,.035)*(.7+.6*fine),smoothstep(12.5,12.4-aa,st)*step(5.,abs(mod(al,64.)-32.))); vec3 c1=mix(pave,lawn,step(.60,hb)*smoothstep(11.3,11.3+aa,st));',
    // the pavement: smaller slabs, a kerb with joints, and a gutter
    ' vec2 s2=vec2(al,st-7.9)/1.03, e2=abs(fract(s2)-.5); float j2=smoothstep(.5-.022-aa,.5-.005,max(e2.x,e2.y)); vec3 walk=vec3(.47,.435,.405)*(.92+.16*olH(floor(s2)+blk)*mid+.12*(big-.5)); walk*=1.-.38*j2*near; walk*=1.+(fine-.5)*.14*near; c1=mix(walk,c1,smoothstep(11.,11.+aa,st));',
    ' vec3 kerb=vec3(.58,.55,.52)*(1.-.45*smoothstep(.47,.5,abs(fract(al/1.25)-.5))*near); c1=mix(kerb,c1,smoothstep(7.88,7.88+aa,st));',
    // the road: grain, worn wheel tracks, mended patches, cracks
    ' float gr=.5*olN(q*17.)+.5*olH(floor(q*31.)); vec3 tar=vec3(.050,.048,.058)*(.86+.34*big); tar*=1.+(gr-.5)*.5*near; tar*=1.+.22*mid*(exp(-pow((st-1.9)*1.5,2.))+exp(-pow((st-5.1)*1.5,2.))); vec2 pc=floor(q/vec2(9.,7.)); float ph=olH(pc+11.); vec2 pf=fract(q/vec2(9.,7.)); float mend=step(.80,ph)*olBox(pf,vec2(.12,.2),vec2(.5+.4*fract(ph*37.),.8),.004); tar=mix(tar,tar*.66,mend*mid); float ck=abs(olN(q*.62+olN(q*.23)*3.)-.5); tar*=1.-.55*smoothstep(.013,.004,ck)*near*step(.45,big);',
    ' vec2 mh=vec2(st-3.6,mod(al+blk.x*9.,48.)-24.); float mr=length(mh); tar=mix(tar,vec3(.10,.10,.115)*(.7+.6*step(.5,fract((mh.x+mh.y)*6.))),smoothstep(.36+aa,.36,mr)*near); tar*=1.-.5*smoothstep(.05+aa,.03,abs(mr-.38))*near;',
    ' tar*=1.-.35*smoothstep(6.9,7.4,st); vec3 ink=vec3(.80,.78,.72)*(.72+.28*olN(q*3.1)); float cl=smoothstep(.11+aa,.11,st)*step(fract(al/8.),.45)*step(12.8,fr); tar=mix(tar,vec3(.90,.66,.28)*(.75+.25*fine),cl*mid*.95);',
    ' float zebra=step(8.3,fr)*step(fr,11.3)*step(st,6.7)*step(.5,fract((g.x<g.y?g.x:g.y)/1.5)); tar=mix(tar,ink,zebra*(1.-smoothstep(.25,.9,px))); float stop=smoothstep(12.0-aa,12.0,fr)*smoothstep(12.45+aa,12.45,fr)*step(.35,st)*step(st,6.9); tar=mix(tar,ink,stop*mid*.9);',
    ' c1=mix(tar,c1,smoothstep(7.5,7.5+aa,st)); return mix(c,c1,k); }',

    // lamplight after dark: pools along the kerb, and what falls out of the shop windows
    'vec3 olLamps(vec3 c,vec2 q,float k){ if(k<.004) return vec3(0.); vec2 g=abs(mod(q+32.,64.)-32.); float st=min(g.x,g.y), al=g.x<g.y?q.y:q.x; vec2 l=vec2(st-6.2,mod(al+8.,32.)-16.); float pool=exp(-dot(l,l)/46.), shop=smoothstep(10.,13.5,st)*(1.-smoothstep(15.,19.,st))*(.5+.5*olN(vec2(al*.35,3.))); return (c+.012)*vec3(1.,.68,.34)*k*(pool*2.3+shop*.8+.16); }',

    // ---- bare ground. m: metres. n comes in as the face of the land and goes out with its small bumps. keep: 0 where there is town or water
    'vec3 olLand(vec3 c,vec2 m,vec3 p,inout vec3 n,vec3 up,vec3 V,float d,float keep){',
    ' vec3 sx=dFdx(p), sy=dFdy(p); d*=uRush; float near=(1.-smoothstep(45.,190.,d))*keep; if(near<.004) return c;',
    ' float hi=max(c.r,max(c.g,c.b))+1e-4, lo=min(c.r,min(c.g,c.b)), sat=(hi-lo)/hi, fine=1.-smoothstep(9.,42.,d);',
    ' float green=smoothstep(.02,.16,(c.g-max(c.r,c.b))/hi), snow=smoothstep(.42,.60,lo)*(1.-uBare), sand=smoothstep(.28,.52,sat)*step(c.b,c.g)*(1.-green)*(1.-uBare), steep=smoothstep(.20,.46,1.-dot(n,up)); float rock=clamp((1.-green)*(1.-sand)*(1.-snow)*(1.-uBare)+steep*(1.-snow*.6),0.,1.); green*=1.-rock; sand*=1.-rock; snow*=1.-rock;',
    ' if(steep>.35){ vec2 s2=normalize(n.xz+1e-4); m=vec2(dot(p.xz,vec2(-s2.y,s2.x))+dot(m-p.xz,vec2(.7,.7)),p.y*1.25); } float a=olN(m*.83), b=olN(m*2.9+7.), e=olN(m*10.7), h=0.; vec3 k=vec3(1.);',
    // grass: tufts, with dark gaps between them. sand: ripples the wind has made. rock: ledges and cracks. snow: soft drifts
    ' if(green>.01){ h+=green*(a*.08+b*.055+e*.03*fine); k=mix(k,mix(vec3(.70,.78,.64),vec3(1.22,1.16,.98),smoothstep(.15,.85,a*.35+b*.40+e*.25*fine+.12*(1.-fine))),green); }',
    ' if(sand>.01){ float rw=dot(m,vec2(.83,.55))+olN(m*.15)*6.+olN(m*.55)*.8, rp=pow(.5+.5*sin(rw*4.6),1.6)*(.35+.65*olN(m*.06+3.)); h+=sand*(rp*.055*fine+a*.10+e*.006*fine); k=mix(k,vec3(.88+.17*rp*fine+.10*(a-.5)+.09*(1.-fine))*(1.+(e-.5)*.12*fine),sand); }',
    ' if(rock>.01){ float lg=a*4.+b*.8, led=(floor(lg)+smoothstep(.0,.35,fract(lg)))*.25, cr=smoothstep(.035,.0,abs(olN(m*1.15+b*.6)-.5)); h+=rock*(led*.26+b*.07+e*.012*fine-cr*.05*fine); float bed=.5; if(steep>.02) bed=olN(vec2(p.y*.62+olN(m*.045)*3.,2.))*.65+olN(vec2(p.y*2.1+a,7.))*.35; k=mix(k,vec3(.80+.22*b+.16*(led-.5)+steep*(bed-.5)*.95)*(1.-.4*cr*fine),rock); h+=rock*steep*bed*.35; }',
    ' if(snow>.01){ h+=snow*(a*.30+olN(m*.27)*.5+b*.035); k=mix(k,vec3(.90+.12*a,.94+.08*a,1.02),snow); }',
    // the Moon and Mars: dust, pocked with small craters and strewn with grit
    ' if(uBare>.01+abs(p.x)*1e-9){ float cz=0., rim=0.; for(int i=0;i<3;i++){ float s=i==0?1.7:i==1?5.3:17.; vec2 u=m/s+float(i)*7.7, id=floor(u); float q=olH(id+float(i)*31.); if(q>.45){ vec2 o=vec2(olH(id+5.),olH(id+9.))*.28+.36; float r=.07+.16*q*q, t=length(fract(u)-o)/r; cz+=(t<1.?(t*t-1.)*.40:.0)*r*s+.16*r*s*exp(-(t-1.)*(t-1.)*(t<1.?22.:5.))*smoothstep(1.55,1.18,t); rim+=exp(-abs(t-1.)*5.)*.7-step(t,1.)*(1.-t*t)*1.6; } } vec2 gu=m*3.7, gi=floor(gu); float gq=olH(gi+13.), grit=step(.86,gq)*smoothstep(.10+.20*fract(gq*41.),.03,length(fract(gu)-.35-.3*vec2(fract(gq*97.),fract(gq*61.))))*fine; h+=uBare*(cz*1.5+a*.07+b*.03+e*.012*fine+grit*.05); k*=mix(vec3(1.),vec3(.74+.22*a+.14*(b-.5)+.16*(e-.5)*fine+.15*rim-grit*.16),uBare); }',
    ' vec3 r1=cross(sy,n), r2=cross(n,sx); float dt=dot(sx,r1); vec3 gr=sign(dt)*(dFdx(h)*r1+dFdy(h)*r2); vec3 nn=abs(dt)*n-gr*1.25; float ln=length(nn); if(ln>1e-9) n=normalize(mix(n,nn/ln,near));',
    ' c*=mix(vec3(1.),k,near); vec2 gc=floor(m*21.); c+=snow*fine*near*step(.988,fract(olH(gc)+dot(V,vec3(9.1,5.3,7.7))))*.9; return c; }',

    // ---- the sea. Five sets of waves, sharpened at the crest. Gives the way the water faces
    'vec3 olWater(vec2 m,vec3 up,float t,float px,out float crest){ vec2 g=vec2(0.); crest=0.; float f=.19,A=.62; vec2 dr=vec2(.80,.60); vec2 w=m+vec2(olN(m*.05+t*.03),olN(m*.05+9.))*9.; for(int i=0;i<5;i++){ float on=1.-smoothstep(.35,1.6,px*f), ph=dot(w,dr)*f+t*sqrt(f)*2.6, s=exp(sin(ph)-1.); g+=dr*s*cos(ph)*f*A*on; crest+=s*A*on; dr=mat2(-.32,.947,-.947,-.32)*dr; f*=1.86; A*=.56; } float sm=1.-smoothstep(.05,.45,px); if(sm>.01) g+=(vec2(olN(m*1.7+t*.9),olN(m*1.7-t*.8+31.))-.5)*.42*sm+(vec2(olN(m*4.9-t*1.3),olN(m*4.9+t*1.1+17.))-.5)*.26*sm; vec3 n=normalize(up-vec3(g.x,0.,g.y)*.52); return n; }',
    CAPS,
    'vec3 olSky(vec3 r){ return mix(uFogC,uSkyT,pow(clamp(r.y,0.,1.),.62)); }',

    // ---- rain on the ground. What a wet street mirrors: the sky, and the town across the road with its signs and lit windows, worked out by
    // following the reflected ray to the row of houses. q: metres from a crossing
    'vec3 olCity(vec3 R,vec2 q,float k){ vec3 s=olSky(R); if(k<.02) return s; vec2 g=mod(q+32.,64.)-32.; bool ns=abs(g.x)<abs(g.y); float a=ns?g.x:g.y, al=ns?q.y:q.x, ra=ns?R.x:R.z, rl=ns?R.z:R.x, sd=ra>0.?1.:-1., t=(15.-a*sd)/max(abs(ra),.03), y=R.y*t, x=al+rl*t; k*=smoothstep(14.,11.,abs(a)); if(k<.02) return s; float b=olH(vec2(floor(x/64.)*3.1+sd,floor((ns?q.x:q.y)/64.+.5))); if(y>16.+46.*b||t>420.) return s;',
    ' vec3 w=uFogC*.20+.012; if(y<4.6){ float h=olH(vec2(floor(x/6.4),b*70.)); vec3 hue=.5+.5*cos(6.2831*(h*3.7+vec3(0.,.33,.67))); w=mix(vec3(1.,.66,.34)*.62,mix(vec3(dot(hue,vec3(.33))),hue,.7)*hue*.62,step(3.3,y))*(.05+.72*uNight)*step(.08,fract(x/6.4)); } else { vec2 c=floor(vec2(x/3.3,(y-4.8)/3.6)); float r=olH(c+b*70.); w+=mix(vec3(1.,.64,.27),vec3(.8,.9,1.),step(.84,fract(r*13.)))*step(1.-.46*uNight,r)*uNight*.8*step(.25,fract(x/3.3))*mix(.3,1.,fract(r*29.)); } return mix(s,w,k*(1.-smoothstep(200.,420.,t))); }',
    // hard: 1 on streets, 0 on open ground. Puddles gather in the same places every time, with rings where the drops fall
    'vec3 olWetUp(vec3 c,vec2 m,vec3 n,vec3 up,vec3 V,float d,float px,float town,float hard,vec2 q){ vec2 gs=abs(mod(q+32.,64.)-32.); float walk=town*smoothstep(7.4,7.7,min(gs.x,gs.y)), fl=mix(smoothstep(.80,.97,dot(n,up)),1.,hard); float pud=smoothstep(mix(.67,.51,hard),mix(.75,.60,hard),olN(m*.13+4.)*.72+olN(m*.61+9.)*.28)*fl*smoothstep(.15,.7,uWet)*mix(.45,1.,hard)*(1.-.45*walk), w=max(pud,hard*uWet*.58*(1.-.62*walk)); c*=1.-uWet*mix(.28,.46,hard)*(1.-.3*pud); if(w<.01||d>300.) return c;',
    ' vec2 g=(vec2(olN(m*7.3),olN(m*7.3+17.))-.5)*.20*(1.-pud*.93)*(1.-smoothstep(.02,.2,px)); g+=(vec2(olH(floor(m*47.)),olH(floor(m*47.)+5.))-.5)*.16*(1.-pud)*(1.-smoothstep(.006,.05,px)); if(uStm.x>.03+abs(m.x)*1e-9&&px<.06) for(int i=0;i<2;i++){ vec2 u=m/(i==0?.47:.73)+float(i)*3.3, id=floor(u); float h=olH(id+float(i)*19.), t=fract(uWind*1.35+h*7.); vec2 o=fract(u)-.5-(vec2(fract(h*31.),fract(h*57.))-.5)*.5; float l=length(o), r=l-t*.42; g+=o/max(l,.03)*sin(r*62.)*exp(-abs(r)*30.)*(1.-t)*step(h,uStm.x)*.46*(.35+.65*pud); }',
    ' vec3 rn=normalize(up+vec3(g.x,0.,g.y)); float f=min(1.,.06+1.1*pow(1.-max(0.,dot(-V,rn)),4.)+.05*pud); vec3 R=reflect(V,rn); R.y=abs(R.y)+.002; vec3 s=olCity(R,q,town)+vec3(.75,.85,1.)*uBolt.w*.8+uSunC*pow(max(0.,dot(R,uSun)),300.)*2.2*(1.-uStm.y); return mix(c,s,f*w); }', ''].join('\n');

  // ---- buildings. Four ways to build: stone with framed windows, brick, glass towers, and concrete with balconies
  K.FACE = [
    'uniform vec4 uShat[4];',
    'vec3 olPane(vec3 V,vec3 n,float r,float base,vec3 room,float sh){ vec3 q=normalize(n+vec3(fract(r*17.)-.5,fract(r*31.)-.5,fract(r*47.)-.5)*.035); vec3 R=reflect(V,q); float fr=base+(1.-base)*pow(1.-max(0.,-dot(V,q)),5.); vec3 s=olSky(R); float az=atan(R.z,R.x)*7.; s=mix(s,uFogC*.42+uSkyT*.10,.75*smoothstep(.02,.0,R.y-(.05+.26*olH(vec2(floor(az),3.))))); vec2 cu=R.xz/(abs(R.y)+.2)*1.7; s=mix(s,uFogC*1.08+.05,.6*smoothstep(.50,.66,olN(cu)*.65+olN(cu*2.3)*.35)*smoothstep(.05,.3,R.y)); vec3 c=mix(room,s,fr); return c+uSunC*(pow(max(0.,dot(R,uSun)),380.)*3.2+pow(max(0.,dot(R,uSun)),40.)*.16)*sh; }',
    'void main(){ float ki=floor(vK), sd=fract(vK); vec3 wall=uWalls[int(clamp(ki,0.,5.))]; wall*=wall; vec3 V=vP-cameraPosition; float d=length(V); V/=max(d,1e-3); vec3 n=normalize(vN), c=wall; float H=vS.y, sh=dot(n,uSun)>0.?olSun(vP,n):1.; bool sx=abs(n.x)>.5; float dead=uRuin, brk=0., front=0.; for(int i=0;i<4;i++){ vec4 s=uShat[i]; if(s.w+abs(vP.x)*1e-9<.004) continue; float q=length(vP.xz-s.xy); brk=max(brk,step(q,s.z)*s.w); front+=exp(-max(0.,s.z-q)*.16)*step(q,s.z)*min(1.,s.w*1.5)*(1.-smoothstep(200.,400.,s.z)); }',
    ' if(uRuin>.01+abs(vP.x)*1e-9){ float hy=vL.y+vS.y*.5, along=sx?vL.z:vL.x, side=n.x*3.+n.z*7.; float br=olH(vec2(floor(along/3.4+40.),side+sd*50.))*.6+olH(vec2(floor(along/10.2+40.),side+sd*90.))*.4; if(abs(n.y)>.5||hy>vS.y*(1.-uRuin*.62*br)) discard; float moss=smoothstep(.62,1.05,olH(floor(vec2(along,hy)/vec2(1.3,2.9))+sd*30.)*.62+.72*exp(-hy/9.)+.22*olH(vec2(floor(along/9.),sd*70.))); wall=mix(wall*vec3(.62,.60,.58),vec3(.10,.22,.06),moss*uRuin); c=wall; }',
    ' if(abs(n.y)<.5){ float W=sx?vS.z:vS.x, x=(sx?vL.z:vL.x)+W*.5, y=vL.y+H*.5, px=max(length(vec2(dFdx(x),dFdy(x))),length(vec2(dFdx(y),dFdy(y)))); vec2 vt=vec2(dot(V,sx?vec3(0.,0.,1.):vec3(1.,0.,0.)),V.y)/max(-dot(V,n),.14);',
    '  float r0=fract(sd*57.3), near=1.-smoothstep(.035,.14,px), mid=1.-smoothstep(.16,.62,px), far=smoothstep(.55,1.5,px), gf=4.8*step(11.,H), top=1.3; int kind=H>62.?(r0<.62?2:3):(r0<.42?0:r0<.72?1:3);',
    '  vec2 ce=kind==2?vec2(1.9,3.7):kind==3?vec2(4.3,3.5):vec2(3.3,3.6); float nx=max(1.,floor(W/ce.x+.5)), ny=max(1.,floor((H-gf-top)/ce.y)); ce=vec2(W/nx,(H-gf-top)/ny); vec2 p=vec2(x,y-gf)/ce, id=floor(p), f=fract(p)*ce; float r=olH(id+sd*91.+n.xz*17.);',
    '  vec2 lo=kind==2?vec2(.06,.85):kind==3?vec2(.22,.10):vec2(ce.x*.5-.78,.85), hi=kind==2?vec2(ce.x-.06,ce.y-.05):kind==3?vec2(ce.x-.22,ce.y-.42):vec2(ce.x*.5+.78,ce.y-.62); float deep=kind==2?.05:kind==3?.95:.26, body=step(0.,p.y)*step(p.y,ny), a=px*.7+.004, in_=olBox(f,lo,hi,a)*body;',
    // the wall itself
    '  float big=olN(vec2(x,y)*.23+sd*40.), gr=olN(vec2(x,y)*6.1); vec3 lite=mix(wall*1.25+.05,vec3(.62,.59,.54),.45); c=wall*(.90+.20*big)*(1.+(gr-.5)*.12*near);',
    '  if(kind==1){ float row=floor(y/.155); vec2 bk=vec2(x/.44+.5*mod(row,2.),y/.155); float hb=olH(floor(bk)+sd*9.), nb=1.-smoothstep(.025,.075,px); vec2 be=abs(fract(bk)-.5); c=mix(c,c*(.74+.52*hb),nb); c=mix(c,wall*.55+.16,nb*max(smoothstep(.455,.49,be.x),smoothstep(.40,.47,be.y))*.8); }',
    '  if(kind==0){ float q=min(x,W-x); c=mix(c,lite*(.92+.10*step(.5,fract(y/1.2))),smoothstep(.62+a,.62,q+.22*step(.5,fract(y/1.2)))*mid); float bd=step(2.5,mod(id.y,3.))*smoothstep(ce.y-.26,ce.y-.22,f.y); c=mix(c,lite,bd*mid*body); }',
    '  if(kind<2){ float fm=olBox(f,lo-.15,hi+vec2(.15,.20),a)*body; c=mix(c,lite,fm*mid*(kind==0?1.:.55)); float sill=olBox(f,vec2(lo.x-.24,lo.y-.24),vec2(hi.x+.24,lo.y-.08),a)*body; c=mix(c,lite*1.10,sill*mid); c*=1.-.34*mid*body*olBox(f,vec2(lo.x-.20,lo.y-.46),vec2(hi.x+.20,lo.y-.25),.05); float dr=olN(vec2(x*2.3,y*.12+sd*9.)); c*=1.-.16*mid*body*smoothstep(.5,.85,dr)*step(f.y,lo.y); }',
    '  if(kind==2) c=vec3(.10,.12,.14)*(.6+.8*wall)+wall*.16; if(kind==3) c=mix(c,lite,smoothstep(.30+a,.30,f.y)*body*mid);',
    // the openings: look in past the edge of the wall to the glass behind it
    '  vec2 g=f+vt*deep; float gin=olBox(g,lo,hi,a), lamp=0.; vec3 L=uAmb*.8+uSunC*max(0.,dot(n,uSun))*sh, lit=c*L; if(in_>.003){ float tall2=clamp((g.y-lo.y)/(hi.y-lo.y),0.,1.); vec3 room=vec3(.022,.028,.034)*(uAmb+uSunC*.4); float cu=step(.42,fract(r*7.)); float drop=.25+.75*fract(r*23.); vec3 cloth=mix(vec3(.62,.57,.48),wall*.8+.12,step(.6,fract(r*11.)))*(.75+.25*step(.5,fract(g.x*5.)))*.42; if(kind!=2) room=mix(room,cloth*L,cu*step(1.-drop,tall2)*mid);',
    '   float rp=olRip(length(vP.xz))*uNight; lamp=step(1.-.46*uNight-.5*min(rp,1.),r)*uLamp*(mix(.30,1.15,fract(r*29.))+2.6*rp)*uNight; vec3 warm=mix(vec3(1.,.64,.27),vec3(.80,.90,1.),step(.84,fract(r*13.))); vec3 pane=olPane(V,n,r+sd,kind==2?.40:.14,room,sh); if(kind==2) pane*=mix(vec3(1.),wall*1.5+.35,.55); pane=mix(pane,vec3(.012,.016,.014),dead); pane+=warm*lamp*(.55+.65*tall2)*1.05; if(brk>.004){ float hit=step(1.-.82*brk,fract(r*53.)); vec2 e2=min(g-lo,hi-g); float jag=step(min(e2.x,e2.y),.05+.34*olN(g*2.6+r*70.)*olN(g*7.+r*30.)); vec3 hole=room*.6+warm*lamp*.5; pane=mix(pane,mix(hole,pane*1.15+.05,jag),hit*mid); pane+=vec3(1.1,1.25,1.4)*front*hit*(.35+1.3*step(.72,olH(floor(g*9.)+floor(uWind*24.)))); }',
    '   float cx=lo.x+(hi.x-lo.x)*.5, fr2=max(smoothstep(.055+a,.055-a*.5,abs(g.x-cx)),1.-olBox(g,lo+.07,hi-.07,a)); if(kind==0||kind==1) fr2=max(fr2,smoothstep(.045+a,.045-a*.5,abs(g.y-mix(lo.y,hi.y,.62)))); if(kind!=2) pane=mix(pane,(kind==1?vec3(.55,.54,.50):vec3(.72,.70,.66))*L*.8,fr2*near); vec3 cheek=c*(uAmb*.42+uSunC*.10*sh); vec3 op=mix(cheek,pane,gin); if(kind!=2) op*=1.-.45*mid*smoothstep(.5,.0,(hi.y-f.y)/max(deep*1.6,.2))*step(.001,deep);',
    '   if(kind==3){ float rail=step(f.y,1.12); float bar=max(smoothstep(.05+a,.05,abs(f.y-1.08)),smoothstep(.30,.42,abs(fract(x/.16)-.5))*near+.42*(1.-near)); op=mix(op,lite*L*.72,rail*bar*step(.28,fract(sd*13.)+.2)); } lit=mix(lit,op,in_*mix(1.,.55,far)); } c=lit;',
    // the ground floor: shops, with a sign, an awning and a lit window
    '  if(y<gf&&dead<.5){ float nb=max(1.,floor(W/6.4+.5)), bw=W/nb, bi=floor(x/bw), bx=x-bi*bw, hb=olH(vec2(bi,sd*70.)+n.xz*5.); vec3 hue=.5+.5*cos(6.2831*(hb*3.7+vec3(0.,.33,.67))); hue=mix(vec3(dot(hue,vec3(.33))),hue,.75); hue*=hue; vec3 s=mix(wall*.55,vec3(.30,.28,.27),.55)*(1.+(gr-.5)*.10*near)*L;',
    '   vec2 q=vec2(bx,y)+vt*.38; float w1=olBox(vec2(bx,y),vec2(.5,.55),vec2(bw-.5,3.35),a), w2=olBox(q,vec2(.5,.55),vec2(bw-.5,3.35),a); float dx=abs(q.x-bw*(.3+.4*fract(hb*5.))), door=smoothstep(.62+a,.62-a,dx); vec3 in2=mix(vec3(.05,.045,.04),hue*.18+vec3(.10,.085,.06),step(.35,fract(q.x*.9+hb))*step(q.y,1.5+.5*olH(vec2(floor(q.x*1.8),hb*40.))))*L+vec3(1.,.74,.42)*(.05+uNight*uLamp*(.55+.5*fract(hb*9.))); vec3 gl=olPane(V,n,hb,.12,in2,sh); gl=mix(gl,vec3(.12,.11,.11)*L,max(smoothstep(.05+a,.05,abs(dx-.62)),smoothstep(.05+a,.05,abs(fract(q.x/2.1)-.5)*2.1)*(1.-door))*mid); if(brk>.004){ float h2=step(1.-.9*brk,fract(hb*61.)); gl=mix(gl,in2*.8,h2*step(.22+.3*olN(q*3.+hb*40.),min(min(q.x-.5,bw-.5-q.x),min(q.y-.55,3.35-q.y)))); gl+=vec3(1.1,1.25,1.4)*front*h2*step(.7,olH(floor(q*8.)+floor(uWind*24.))); } s=mix(s,mix(s*.45,gl,w2),w1);',
    '   float aw=step(.30,hb)*olBox(vec2(bx,y+.07*abs(sin(bx*6.98))),vec2(.32,2.72),vec2(bw-.32,3.50),a); s*=1.-.5*step(.30,hb)*mid*olBox(vec2(bx,y),vec2(.4,1.7),vec2(bw-.4,2.75),.35); vec3 cloth=mix(hue*.85+.03,vec3(.86,.83,.76),step(.5,fract(bx/.9))); s=mix(s,cloth*(uAmb*.85+uSunC*(.25+.75*max(0.,uSun.y))*sh)*(.72+.36*smoothstep(2.7,3.5,y)),aw);',
    '   float sg=olBox(vec2(bx,y),vec2(.32,3.58),vec2(bw-.32,4.42),a); vec2 lt=vec2((bx-bw*.5)/.36,(y-3.80)/.40); float tx=step(abs(lt.x),2.+4.*fract(hb*19.))*step(0.,lt.y)*step(lt.y,1.)*step(.16,fract(lt.x))*step(.30,olH(vec2(floor(lt.x*3.),floor(lt.y*3.))+hb*77.)); vec3 sgc=mix(hue*.55+.02,vec3(.92,.88,.78),tx*near+.22*(1.-near)); s=mix(s,sgc*L+sgc*uNight*uLamp*(.35+.9*tx),sg); c=mix(s,c,smoothstep(gf-.10-a,gf-.10+a,y)*0.); }',
    // the cornice, and the shade under it
    '  float ct=y-(H-top); c*=1.-.30*mid*smoothstep(-.75,-.02,ct)*step(ct,0.); if(ct>0.) c=lite*L*(1.-.34*near*step(ct,.38)*step(.10,ct)*step(.5,fract(x/.52)))*(.90+.16*smoothstep(.4,1.2,ct)); c*=mix(.76,1.,smoothstep(0.,7.,y)); }',
    // the roof: gravel, a raised edge, and what stands about up there
    ' else { vec2 e=abs(vL.xz)-vS.xz*.5; float edge=max(e.x,e.y), rim=step(-.9,edge), g2=olN(vL.xz*5.); vec3 L=uAmb+uSunC*max(0.,uSun.y)*sh; vec3 rf=mix(wall*.40+.13,vec3(.27,.25,.24),.5)*(.84+.22*olN(vL.xz*.33+sd*9.)+.14*(g2-.5)); vec2 u=(vL.xz+vec2(sd*7.,sd*3.))/8.5, i=floor(u), q=(fract(u)-.5)*8.5; float hs=olH(i+sd*20.); if(hs>.60&&edge<-6.5){ vec2 b=vec2(1.5,1.0)+vec2(hs-.6,.3)*2.; vec2 s2=q+uSun.xz*.9; rf*=1.-.5*step(max(abs(s2.x)-b.x,abs(s2.y)-b.y),0.); float bx2=step(max(abs(q.x)-b.x,abs(q.y)-b.y),0.); vec3 bc=vec3(.55,.56,.57)*(.75+.25*step(.35,fract(q.x*2.6))); float fan=length(q-vec2(b.x*.4,0.)); bc=mix(bc,vec3(.09),step(fan,.62)*step(.12,fan)); rf=mix(rf,bc,bx2); } rf*=1.-.35*smoothstep(-2.2,-.9,edge)*(1.-rim); c=mix(rf,wall*1.05+.10,rim)*L; float ring=length(vL.xz); if(ring<6.&&vS.x>30.&&sd>.6) c=mix(c,vec3(.75,.16,.12)*L,step(4.6,ring)); }',
    ' c+=uGlowC*uGlow.w*exp(-dot(vP-uGlow.xyz,vP-uGlow.xyz)/110.)*(c+.1); gl_FragColor=vec4(olHue(cracked(fogged(olFront(c,vP),d),vP.xz),vP-cameraPosition),1.); }'].join('\n');

  // ---------------------------------------------------------------------------------------- the two maps
  var BIAS = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  function target(n) {
    var d = new T.DepthTexture(n, n, T.UnsignedIntType); d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter;
    return new T.WebGLRenderTarget(n, n, { depthTexture: d, depthBuffer: true, stencilBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter, generateMipmaps: false });
  }

  /** api: { renderer, scene, me, land, fx, cam, reduced() } */
  OL.Shade = function (api) {
    var r = api.renderer, scene = api.scene, land = api.land, me = api.me, fx = api.fx, self = { on: true, drawn: 0, again: 0, dark: 0, x: me.x, z: me.z }, small = !!api.small;
    var near = target(small ? 512 : 1024), wide = target(small ? 1024 : 2048), camN = new T.OrthographicCamera(-NEAR, NEAR, NEAR, -NEAR, 1, 700), camF = new T.OrthographicCamera(-WIDE, WIDE, WIDE, -WIDE, 1, 1500);
    camN.matrixAutoUpdate = camF.matrixAutoUpdate = false; camN.layers.set(MOVES); camF.layers.set(STILL); U.tShN.value = near.depthTexture; U.tShF.value = wide.depthTexture;
    var flat = new T.ShaderMaterial({ side: T.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 3, fragmentShader: 'void main(){}',
      vertexShader: 'void main(){ vec4 p=vec4(position,1.);\n#ifdef USE_INSTANCING\np=instanceMatrix*p;\n#endif\ngl_Position=projectionMatrix*modelViewMatrix*p; }' });
    var town = new T.ShaderMaterial({ side: T.DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 3, uniforms: { uShift: land.bU.uShift, uRuin: land.bU.uRuin }, fragmentShader: 'void main(){}',
      vertexShader: 'attribute vec3 iP; attribute vec4 iS; uniform vec2 uShift; uniform float uRuin; void main(){ vec3 p=vec3(iP.x+uShift.x,iP.y+iS.y*.5,iP.z+uShift.y)+position*iS.xyz; if(position.y>0.) p.y-=iS.y*uRuin*.36; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }' });
    // both maps are made at once: a shader may never look at one that does not exist yet
    [near, wide].forEach(function (t) { var was = r.getRenderTarget(); r.setRenderTarget(t); r.clear(true, true, false); r.setRenderTarget(was); });

    var sun = new T.Vector3(0, 1, 0), last = new T.Vector3(0, 0, 0), X = new T.Vector3(), Y = new T.Vector3(), Z = new T.Vector3(), M = new T.Matrix4(), A = new T.Matrix4(), B = new T.Matrix4(), P = new T.Matrix4(), run = { x: 0, z: 0 }, off = 1e9, yaw = 0, age = 9, seen = 0, was = '';
    /** Look down the Sun's rays at (x, y, z), in whole steps of the map so that edges do not crawl. */
    function aim(c, half, n, x, y, z, back) {
      Z.copy(sun); X.set(Z.z, 0, -Z.x); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Y.crossVectors(Z, X);
      var t = 2 * half / n, a = X.x * x + X.y * y + X.z * z, b = Y.x * x + Y.y * y + Y.z * z, wa = X.x * run.x + X.z * run.z, wb = Y.x * run.x + Y.z * run.z; a = Math.floor((a + wa) / t) * t - wa; b = Math.floor((b + wb) / t) * t - wb; var d = Z.x * x + Z.y * y + Z.z * z + back;
      M.makeBasis(X, Y, Z); M.setPosition(X.x * a + Y.x * b + Z.x * d, X.y * a + Y.y * b + Z.y * d, X.z * a + Y.z * b + Z.z * d); c.matrix.copy(M); c.matrixWorld.copy(M); c.matrixWorldInverse.copy(M).invert(); c.matrixWorldAutoUpdate = false; c.updateProjectionMatrix();
    }
    function toMap(c, out) { out.multiplyMatrices(BIAS, c.projectionMatrix).multiply(c.matrixWorldInverse); }
    // what casts a shadow: everything solid made for the open world (js/world.js marks its material), once it is in the scene
    function find() { scene.traverse(function (o) { if (!o.isMesh || o.userData.shade) return; var m = o.material; if (!m || !m.userData || !m.userData.casts) return; o.userData.shade = 1; o.layers.enable(o.userData.moves ? MOVES : STILL); }); }
    function draw(t, c, buildings) {
      var clear = r.autoClear, over = scene.overrideMaterial, back = scene.background; r.autoClear = false; r.setRenderTarget(t); r.clear(false, true, false); scene.overrideMaterial = flat; r.render(scene, c); scene.overrideMaterial = over;
      if (buildings) { var b = land.bMesh, m = b.material, l = b.layers.mask; b.material = town; b.layers.set(STILL); r.render(b, c); b.material = m; b.layers.mask = l; }
      scene.background = back; r.autoClear = clear; r.setRenderTarget(null); self.drawn++;
    }

    /** Every frame. dx, dz: how far the runner went since the last one. show: is this one drawn */
    self.frame = function (dt, dx, dz, lite, show) {
      self.x = me.x; self.z = me.z;
      var g = land.id === 'globe' ? land.globe : null, S = g ? g.S : 1, w = me.w || 0, want = me.trip || me.beyond || me.lb || land.id === 'well' || !self.on ? 0 : (1 - smooth(330, 640, w)) * (1 - smooth(1.05, 1.6, S)) * (1 - 0.45 * land.U.uNight.value) * (land.id === 'moon' ? 0.98 : 0.86);
      if (land.mood && land.mood.k > 0.3) want *= 0.75; var St = land.storm, bolt = St.flash > 0.12 && want > 0; want *= 1 - 0.80 * (St.on || 0); if (bolt) { want = Math.max(want, 0.9); U.uShK.value.x = want; } U.uSkyT.value.copy(land.skU.uTop.value); U.uWind.value = (U.uWind.value + dt) % 1000; U.uRush.value = 1 + Math.min(5, w / 45); var am = land.U.uAmb.value, sc = land.U.uSunC.value; U.env = clamp((am.r + am.g + am.b) * 0.30 + (sc.r + sc.g + sc.b) * 0.17, 0.2, 1.1); U.uBare.value = land.id === 'moon' ? 1 : land.id === 'mars' ? 0.6 : 0;
      var k = U.uShK.value; if (!(want >= 0)) want = 0; if (!(k.x >= 0)) k.x = 0; k.x += (want - k.x) * (want > k.x ? 1 - Math.exp(-dt * 4) : 1 - Math.exp(-dt * 9)); if (want === 0 && k.x < 0.02) k.x = 0; self.dark = k.x;
      // where the old wide map lies now that we have moved on, and turned
      run.x += dx; run.z += dz; off += Math.hypot(dx, dz); if (Math.abs(run.x) > 16384 || Math.abs(run.z) > 16384) { run.x %= 1024; run.z %= 1024; }
      A.multiply(B.makeTranslation(dx, 0, dz)); if (g && g.turn) A.multiply(B.makeRotationY(g.turn));
      if (k.x <= 0) { off = 1e9; return; } if (!show) return;
      sun.copy(land.U.uSun.value).normalize(); var ground = Math.max(0, land.ground(me.x, me.z)), key = land.id + (land.sAt || '') + (land.bAt || '') + land.sDirty; age += dt;
      if (off > Math.max(9, w * 0.045) || S > 1.001 || sun.dot(last) < 0.999996 && (age > 0.12 || sun.dot(last) < 0.996) || Math.abs(Math.sin((me.yaw - yaw) / 2)) > 0.22 || key !== was || age > 1.5) {
        if (seen-- <= 0) { find(); seen = 6; }
        off = 0; age = 0; self.again++; yaw = me.yaw; was = key; last.copy(sun); A.identity(); aim(camF, WIDE, wide.width, -Math.sin(yaw) * AHEAD, ground, -Math.cos(yaw) * AHEAD, 700); draw(wide, camF, land.bMesh.visible); toMap(camF, P);
      }
      U.uShF.value.multiplyMatrices(P, A);
      k.y = lite > 0.55 ? 1 : 0; if (k.y) { aim(camN, NEAR, near.width, 0, me.y + 1, 0, 90); draw(near, camN, false); toMap(camN, U.uShN.value); }
    };
    self.maps = [near, wide]; self.find = find;
    return self;
  };
})();
