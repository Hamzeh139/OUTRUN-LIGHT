/* Outrun Light: the Well. A black hole you can run round, standing on the glowing disc of gas that circles it.

   Everything is measured in units of its edge (the event horizon, radius 1, drawn RS metres wide). The numbers are those of a black hole
   that does not spin, about as heavy as the one in the middle of our galaxy, four million Suns:
     3     inside this circle nothing can keep circling for long. The bright part of the disc ends here     real
     1.5   the light ring. Light itself can run in a circle, so you can see your own back                  real
     1     the edge. Time outside runs 1 / sqrt(1 - 1 / r) times faster than for someone standing at r      real
     < 1   you come out somewhere else in time                                                             wild
   The picture is worked out ray by ray: each pixel follows a beam of light backwards and bends it the way gravity does, until it
   lands on the disc, falls in, or escapes to the stars. You could not stand on a real one. Here you can (wild). */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var K = OL.kit, clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, C = L.LIGHT, RS = 260, FAR = 7.6;
  function angle(a) { return a - 2 * PI * Math.floor((a + PI) / (2 * PI)); }

  // The arithmetic, kept apart so that it can be tested. r in units of the edge.
  var H = OL.hole = {
    RS: RS,
    /** Seconds outside for one second standing at r. */
    slow: function (r) { return r > 1 ? 1 / Math.sqrt(1 - 1 / r) : Infinity; },
    /** Speed of a circle at r, as someone standing there would measure it, as a share of light. 0.5 at r = 3, 1 at r = 1.5. */
    circle: function (r) { return r > 1.5 ? Math.sqrt(0.5 / (r - 1)) : 1; },
    /** How fast you are drawn in, metres a second on screen, if you stand still. */
    draw: function (r) { return r > 7 ? 0 : 9 * Math.pow(1 / Math.max(r, 1), 2.3) * (1 - smooth(4.5, 7, r)); }
  };

  var FRAG = 'precision highp float; varying vec3 vD; uniform vec3 uP; uniform float uT,uSpin,uLit,uIn,uBlue,uBig; uniform vec2 uO; uniform vec3 uOut;\n' +
    'uniform vec4 uGlow; uniform vec3 uGlowC;\n' + K.WAVE_F + K.CRACK +
    'float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); } float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }\n' +
    'float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }\n' +
    // noise that closes on itself round the circle
    'float vr(vec2 p,float n){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); float a=mod(i.x,n),b=mod(i.x+1.,n); return mix(mix(h21(vec2(a,i.y)),h21(vec2(b,i.y)),f.x),mix(h21(vec2(a,i.y+1.)),h21(vec2(b,i.y+1.)),f.x),f.y); }\n' +
    'vec3 stars(vec3 d){ float cs=cos(uSpin), sn=sin(uSpin); d=vec3(cs*d.x-sn*d.z,d.y,sn*d.x+cs*d.z); vec3 g=d*62., i=floor(g), f=fract(g)-.5; float r=h31(i); float st=step(.955,r)*smoothstep(.34,.0,length(f)); vec3 c=mix(vec3(1.,.82,.62),vec3(.66,.80,1.),fract(r*77.))*st*(.5+1.3*fract(r*913.)); vec3 g2=d*150.; float r2=h31(floor(g2)); c+=vec3(.8,.86,1.)*step(.975,r2)*smoothstep(.4,.0,length(fract(g2)-.5))*.35;\n' +
    ' float b=dot(d,normalize(vec3(.35,.80,-.48))); float n=vn(d.xz*5.+d.y*3.)*.6+vn(d.xz*13.-d.y*7.)*.4; float band=exp(-b*b*22.); c+=mix(vec3(.16,.10,.26),vec3(.52,.40,.42),n)*band*(.25+.75*n)*.62; c+=vec3(.012,.010,.030); return mix(c,c*vec3(.55,.80,1.55)*1.25,uBlue); }\n' +
    // the gas. Hottest near its inner rim, and it turns faster the closer it is. The side that comes towards you is brighter and bluer: real Doppler and beaming.
    'vec3 disc(vec2 q,vec3 v,float t){ float r=length(q), a=atan(q.y,q.x), om=1./pow(max(r,1.05),1.5)*.9; float P=26., t1=fract(uT/P), t2=fract(uT/P+.5), w=abs(t1*2.-1.); float a1=(a+om*t1*P)/6.2831853, a2=(a+om*t2*P)/6.2831853+.37;\n' +
    ' float s=mix(vr(vec2(a1*18.,r*9.),18.)*.55+vr(vec2(a1*44.,r*30.),44.)*.45,vr(vec2(a2*18.,r*9.+7.),18.)*.55+vr(vec2(a2*44.,r*30.+7.),44.)*.45,w); float fine=1.-smoothstep(.10,.9,t); s=mix(s,s*.7+.3*mix(vr(vec2(a1*300.,r*150.),300.),vr(vec2(a2*300.,r*150.),300.),w),fine);\n' +
    ' float hot=smoothstep(2.75,3.35,r)*pow(3.2/max(r,3.2),2.1); float out_=1.-smoothstep(6.,11.,r); vec3 c=mix(vec3(.75,.10,.02),mix(vec3(1.,.46,.10),vec3(1.,.90,.70),smoothstep(.45,1.,hot)),smoothstep(.10,.55,hot)); float br=(.10+1.55*hot)*(.35+1.3*s*s)*out_;\n' +
    ' float vv=sqrt(.5/max(r-1.,.5)); vec2 tn=vec2(q.y,-q.x)/max(r,.01); float D=sqrt(1.-min(vv*vv,.96))/(1.+vv*.85*dot(tn,normalize(v.xz+1e-5))*length(v.xz)/max(length(v),1e-4)); D=clamp(D,.45,1.9); c=mix(c,c*vec3(.75,.95,1.5),smoothstep(1.05,1.7,D)); c*=br*pow(D,2.6);\n' +
    // inside the bright rim the gas falls: thin dark red threads over black glass, and further out cold dust
    ' float in_=1.-smoothstep(2.8,3.3,r); c+=in_*vec3(.50,.09,.03)*pow(s,3.)*1.1*smoothstep(1.,1.5,r); c+=vec3(.045,.032,.060)*(.5+s)*(1.-in_*.55); float px=fwidth(r)+1e-4;\n' +
    // circles to run by, every tenth of the edge, and the two that matter
    ' float k=abs(fract(r*10.+.5)-.5)/10.; c+=vec3(.55,.36,.30)*(1.-smoothstep(.0006,.0006+px*1.5,k))*.16*fine*(1.-hot*.6); float sp=abs(fract(a/6.2831853*72.+.5)-.5)*r*6.2831853/72.; c+=vec3(.55,.36,.30)*(1.-smoothstep(.0006,.0006+px*1.5,sp))*.12*fine;\n' +
    ' float lr=abs(r-1.5); c+=vec3(.55,.90,1.)*((1.-smoothstep(.0022,.0022+px*1.5,lr))*1.1+exp(-lr*70.)*.30); c+=vec3(1.,.72,.40)*(1.-smoothstep(.0016,.0016+px*1.5,abs(r-3.)))*.6; float ed=r-1.; c+=vec3(1.,.95,.85)*exp(-max(ed,0.)*260.)*.55; c*=smoothstep(1.,1.004,r); float lum=dot(c,vec3(.3,.59,.11)); c*=1./(1.+lum*mix(.12,1.25,fine)); return c*uLit; }\n' +
    'vec3 far_(vec3 c,float t){ return mix(c,vec3(.020,.014,.034),smoothstep(5.,30.,t)); }\n' +
    'vec3 land_(vec3 c,vec2 m){ c+=uGlowC*uGlow.w*exp(-dot(m-uGlow.xz,m-uGlow.xz)/110.)*(c*1.1+.05); c=olFront(c,vec3(m.x,0.,m.y)); return cracked(c,m); }\n' +
    'void main(){ vec3 d=normalize(vD), p=uP; float r0=length(p); vec3 o=p/r0; float ang=dot(d,o);\n' +
    // inside the edge: the whole outside world closes to a disc behind you
    ' if(uIn>.001){ float th=acos(clamp(dot(d,uOut),-1.,1.)), lim=mix(1.45,.05,smoothstep(0.,1.,uIn)); vec3 c=vec3(0.); if(th<lim){ float q=th/lim; vec3 ax=normalize(d-uOut*dot(d,uOut)+1e-5); vec3 e=uOut*cos(q*2.6)+ax*sin(q*2.6); c=stars(e)*(1.4+2.*uIn); c+=vec3(1.,.55,.20)*pow(q,9.)*1.3; } c+=vec3(1.,.80,.55)*exp(-abs(th-lim)*mix(26.,60.,uIn))*(.9+.8*uIn); float a=atan(dot(d,normalize(cross(uOut,vec3(.3,1.,.2)))),d.y); c+=vec3(.35,.55,1.)*pow(vr(vec2(a/6.2831853*40.,th*3.-uT*2.2),40.),7.)*(1.-smoothstep(1.2,2.8,th))*.7*uIn; gl_FragColor=vec4(c,1.); return; }\n' +
    ' float down=d.y<-1e-5?-p.y/d.y:1e9; vec3 c;\n' +
    // the ground close by, where light has no room to bend
    ' if(down<.34*r0){ vec3 q=p+d*down; c=length(q.xz)<1.?vec3(0.):far_(disc(q.xz,d,down),down); c=land_(c,(q.xz-p.xz)*' + RS.toFixed(1) + '+uO); gl_FragColor=vec4(c,1.); return; }\n' +
    // someone standing deep in the well sees the sky gather overhead
    ' if(d.y>0.){ float f=sqrt(max(.0009,1.-1./max(r0,1.001))); d=normalize(mix(d,d-o*ang*(1.-f),smoothstep(0.,.16,d.y))); ang=dot(d,o); }\n' +
    ' float b=r0*sqrt(max(0.,1.-ang*ang));\n' +
    // far from the hole: one small bend, worked out in a single step
    ' if(b>6.2){ float al=(1.-ang)/b; vec3 to=normalize(-o+d*ang+1e-5); vec3 e=normalize(d*cos(al)+to*sin(al)); if(e.y<0.&&d.y<0.){ vec3 q=p+d*down; c=far_(disc(q.xz,d,down),down); c=mix(c,vec3(.020,.014,.034),smoothstep(14.,60.,down)); } else c=stars(vec3(e.x,abs(e.y),e.z)); gl_FragColor=vec4(c,1.); return; }\n' +
    ' vec3 x=p, v=d; vec3 hv=cross(x,v); float h2=dot(hv,hv), near=1e3, tr=0.; c=vec3(0.); bool done=false;\n' +
    ' for(int i=0;i<STEPS;i++){ float r=length(x); near=min(near,r); if(r<1.){ done=true; break; } float st=STEP*(r-.55)*(r>3.4?1.55:1.); vec3 y=x; float r2=r*r; v+=x*(-1.5*h2/(r2*r2*r))*st; x+=v*st; tr+=st;\n' +
    '  if(y.y*x.y<0.){ vec3 q=mix(y,x,y.y/(y.y-x.y)); float rq=length(q.xz); if(rq>1.){ c=far_(disc(q.xz,v,tr),tr*.6); if(rq>14.) c=mix(c,vec3(.020,.014,.034),smoothstep(14.,40.,rq)); done=true; break; } }\n' +
    '  if(r>max(r0*1.15,9.)&&dot(x,v)>0.){ break; } }\n' +
    ' if(!done){ vec3 e=normalize(v); c=e.y>-.02||x.y>0.?stars(vec3(e.x,abs(e.y),e.z)):vec3(.020,.014,.034); }\n' +
    // light that went round the ring before it got out piles up in one thin bright line
    ' float rg=abs(near-1.5); if(!done||near<1.62) c+=vec3(1.,.84,.62)*exp(-rg*42.)*(near>1.?1.:0.)*.85*uLit; gl_FragColor=vec4(c,1.); }';

  OL.Well = function (api, epic) {
    var me = api.me, land = api.land, scene = api.scene, fx = api.fx, runner = api.runner, wrap = land.wrap, self = { x: 0, z: FAR * RS, r: FAR, fall: null, slow: 1, near: 0, ring: 0, held: false, told: {}, closest: 99, best: 1 }, lx = 0, lz = 0, spin = 0, dome = null, U = null, SPOTS = [{ id: 'moon', name: 'The outer disc' }, { id: 'moon', name: 'The bright rim' }, { id: 'moon', name: 'The long fall' }, { id: 'moon', name: 'The light ring' }, { id: 'moon', name: 'The edge' }];
    land.well = self; self.spot = SPOTS[0]; self.RS = RS;
    function make() {
      U = { uP: { value: new T.Vector3() }, uT: { value: 0 }, uSpin: { value: 0 }, uLit: { value: 1 }, uIn: { value: 0 }, uBlue: { value: 0 }, uBig: { value: 1 }, uO: { value: new T.Vector2() }, uOut: { value: new T.Vector3(0, 1, 0) }, uGlow: land.U.uGlow, uGlowC: land.U.uGlowC, uCrk: land.U.uCrk }; K.waveOn(U); var light = fx.lite < 0.6;
      dome = new T.Mesh(new T.SphereGeometry(4800, 24, 16), new T.ShaderMaterial({ uniforms: U, side: T.BackSide, depthWrite: false, depthTest: false, fog: false, defines: { STEPS: light ? 40 : 72, STEP: light ? '.26' : '.155' }, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); }', fragmentShader: FRAG })); dome.frustumCulled = false; dome.renderOrder = -10; dome.visible = false; scene.add(dome); self.dome = dome;
    }
    make();
    self.show = function (on) { dome.visible = on; if (on) { self.x = 0; self.z = FAR * RS; self.r = FAR; lx = me.x; lz = me.z; self.fall = null; self.slow = H.slow(FAR); spin = 0; self.closest = 99; if (!land.globe.ready) land.globe.load().catch(function () { /* then falling in leads home */ }); } else { self.slow = 1; self.near = 0; self.fall = null; copies(0); } };
    /** Put the runner somewhere else round the hole: r in units of the edge, a the direction. */
    self.put = function (r, a) { self.x = Math.sin(a || 0) * r * RS; self.z = Math.cos(a || 0) * r * RS; self.r = r; lx = me.x; lz = me.z; };
    function follow() { self.x += wrap(me.x - lx); self.z += wrap(me.z - lz); lx = me.x; lz = me.z; self.r = Math.sqrt(self.x * self.x + self.z * self.z) / RS; }

    /** Gravity, after the runner has moved. It draws you in, and it bends your path: at the right speed you circle without steering. */
    self.pull = function (dt) {
      var bx = self.x, bz = self.z, b0 = Math.sqrt(bx * bx + bz * bz) || 1; follow(); var r = self.r, d = r * RS || 1, ix = -self.x / d, iz = -self.z / d, fx_ = -Math.sin(me.yaw), fz = -Math.cos(me.yaw), side = fx_ * iz - fz * ix, need = H.circle(r) * C, share = me.beyond ? 2 : me.v * Math.abs(side) / need, u = H.draw(r) * Math.max(0, 1 - share * share); self.held = !!api.inp.brake || me.brake > 0.3;
      if (self.held) u = 0; if (me.air) u *= 0.7; if (u > 0) { me.x += ix * u * dt; me.z += iz * u * dt; } // Gravity bends the way ahead: turn by the angle just covered round the hole, and stay on the arc instead of the straight line. k: 1 for a full circle.
      if (!me.beyond && r < 14 && me.v > need * 0.16) { var k = Math.min(1, Math.pow(1.3 * need / me.v, 2)) * smooth(0.16, 0.5, me.v / need), t = angle(Math.atan2(self.x, self.z) - Math.atan2(bx, bz)) * k, out_ = d - (b0 + ((self.x - bx) * bx + (self.z - bz) * bz) / b0); if (Math.abs(t) < 0.6) { me.yaw = angle(me.yaw + t); if (api.cam.look <= 0) api.cam.yaw = angle(api.cam.yaw + t); me.x += ix * out_ * k; me.z += iz * out_ * k; } }
      follow(); self.near = smooth(2.2, 1.02, self.r); self.slow = H.slow(Math.max(self.r, 1.0004)); self.closest = Math.min(self.closest, self.r); var s = self.r; self.spot = SPOTS[s > 3.3 ? 0 : s > 2.8 ? 1 : s > 1.62 ? 2 : s > 1.12 ? 3 : 4];
      var sx = self.x - bx, sz = self.z - bz, sl = sx * sx + sz * sz, q = sl > 1 ? clamp(-(bx * sx + bz * sz) / sl, 0, 1) : 1, over = Math.hypot(bx + sx * q, bz + sz * q) / RS;      // the closest you came during this frame: nobody is fast enough to jump the hole
      if ((self.r <= 1 || over <= 1) && !self.fall && !me.lb) { self.fall = { t: 0, out: new T.Vector3(-ix, 0.55, -iz).normalize() }; me.beyond = false; epic.stopAll(); api.say('well', { phase: 'in' }); fx.fovV += 200; epic.busy = 4.1; epic.shot({ dist: 7.5, pitch: -0.16, yaw: Math.atan2(ix, iz) - api.cam.yaw, fov: 78, in: 0.9, hold: 3, out: 0.3 }); if (api.play()) { api.play().earn('fallin'); api.play().note('inside'); } }
    };
    // Where the way down comes out. Years from now, and where on the Earth. Never the same twice in a row.
    var OUT = [[-6.6035e7, 50, -88], [-6.6035e7, -17, 66], [-20500, 47.4, 1.6], [-20500, 53.6, 3.2], [-4700, 29.985, 31.13], [-150, 48.857, 2.31], [230, 40.75, -73.98], [230, 35.68, 139.76], [11000, 51.5, -0.12], [1.5e9, 11.35, 142.2], [1.5e9, 35, -40], [7.42e9, 20, 10]], lastOut = -1;
    self.exits = OUT;
    /** Falling: about four seconds in which the world outside closes behind you. */
    self.sink = function (dt) {
      var f = self.fall; f.t += dt; me.v = Math.max(me.v * Math.exp(-dt), 40); me.w = 30; me.air = true; me.airT = Math.max(me.airT, 0.4); me.vy = 0; me.y = 4 + Math.sin(f.t * 1.7) * 0.6; me.slam = me.climb = false; me.ahead += 60 * dt; self.slow = 1; if (f.t < 4.2 || (!land.globe.ready && land.globe.loading && f.t < 30)) return;
      self.fall = null; if (!land.globe.ready) { me.trip = { t: 9, to: 'earth', at: null, y: me.y, there: false }; return; }
      var i; do i = Math.floor(Math.random() * OUT.length); while (i === lastOut || (OUT[i][0] < -2e6 && !OL.past.ready)); lastOut = i; var o = OUT[i]; me.ahead = o[0] * OL.time.YEAR; if (o[0] < 0) epic.ages.branch(); me.trip = { t: 9, to: 'globe', at: { x: 0, z: 0, yaw: 0, free: true, lat: o[1], lon: o[2], name: OL.time.date(Date.now(), me.ahead) }, y: me.y, there: false }; api.say('well', { phase: 'out' }); api.toast('Out of the well', o[0] < 0 ? OL.time.span(-me.ahead) + ' back' : OL.time.span(me.ahead) + ' on', 'Wild: nobody knows what is really in there');
    };

    // ------------------------------------------------------------------------------------------- your own back
    // On the light ring, light that leaves your back runs once round the hole and comes to you from in front. Shown nearer and larger than it would be.
    var twins = null, rig = null;
    function copies(k) {
      if (!twins) { if (k <= 0) return; rig = runner.root; twins = []; for (var n = 0; n < 4; n++) { var list = []; rig.traverse(function (m) { if (m.isMesh && m !== runner.shadow && m.material && m.material.type !== 'ShaderMaterial') { var c = new T.Mesh(m.geometry, m.material); c.matrixAutoUpdate = false; c.frustumCulled = false; c.visible = false; scene.add(c); list.push([m, c]); } }); twins.push(list); } }
      var d = self.r * RS || 1, ox = self.x / d, oz = self.z / d, S = new T.Matrix4(), R_ = new T.Matrix4(), O = new T.Matrix4(); for (var i = 0; i < twins.length; i++) {
        var ahead = i % 2 ? -1 : 1, far = (i < 2 ? 0.17 : 0.36) * ahead, a = Math.atan2(ox, oz); var b = a + far, px = Math.sin(b) * d - self.x, pz = Math.cos(b) * d - self.z, s = k * (i < 2 ? 3 : 8), on = k > 0.02; S.makeScale(s, s * (1 + 0.05 * Math.sin(fx.t * 3 + i)), s); R_.makeRotationY(far); O.makeTranslation(px, 4 * (1 - s) + (me.y - 4) * 0, pz).multiply(R_).multiply(S);
        twins[i].forEach(function (q) { q[1].visible = on && q[0].visible; if (on) { q[1].matrix.multiplyMatrices(O, q[0].matrixWorld); q[1].matrixWorldNeedsUpdate = true; } });
      }
    }

    self.frame = function (dt, sdt) {
      if (land.id !== 'well') { if (dome.visible) self.show(false); return; } if (!dome.visible) self.show(true); if (me.trip) { lx = me.x; lz = me.z; }
      var cam = api.camera.position, px = (self.x + cam.x) / RS, pz = (self.z + cam.z) / RS, py = Math.max(0.0012, (cam.y - 4) / RS), l = Math.sqrt(px * px + py * py + pz * pz); if (l < 1.0035 && !self.fall) { px *= 1.0035 / l; py *= 1.0035 / l; pz *= 1.0035 / l; } U.uP.value.set(px, py, pz); U.uO.value.set(cam.x, cam.z);
      U.uT.value = (U.uT.value + sdt * 1.6) % 2600; spin += sdt * Math.min(self.slow - 1, 90) * 0.012; U.uSpin.value = spin; U.uBlue.value += (smooth(1.6, 9, self.slow) - U.uBlue.value) * 0.06; U.uIn.value = self.fall ? clamp(self.fall.t / 4, 0.02, 1) : 0; if (self.fall) U.uOut.value.copy(self.fall.out); U.uLit.value = 1;
      var here = !me.trip && !self.fall, on = here && Math.abs(self.r - 1.5) < 0.05 && me.y < 9; self.ring += ((on ? 1 : 0) - self.ring) * (1 - Math.exp(-dt * 4)); copies(self.ring > 0.02 ? self.ring : 0); var p = api.play(); if (!p || !here) return;
      if (on && self.ring > 0.9) { p.earn('ring'); p.note('ring'); } if (self.r < 3.2) p.note('isco'); if (self.slow > 1.5) p.note('slowtime', self.slow); if (self.slow >= 10) { p.earn('wait'); if (!self.told.wait) { self.told.wait = true; api.toast('Time by the edge', '1 second here', '10 seconds out there. Real'); } } if (me.v > C * 0.3 && self.r < 6 && Math.abs(me.v / C - H.circle(self.r)) < 0.08) p.note('circle');
    };
    /** The corner map: rings, the edge, and you in the middle. */
    self.map = function (x, s) { var k = s / 2 / Math.max(2.6, self.r * 1.25), cx = s / 2 - self.x / RS * k, cy = s / 2 - self.z / RS * k, g; x.save(); x.beginPath(); x.arc(s / 2, s / 2, s / 2, 0, 7); x.clip(); x.fillStyle = '#0a0812'; x.fillRect(0, 0, s, s); g = x.createRadialGradient(cx, cy, 2.9 * k, cx, cy, 9 * k); g.addColorStop(0, '#ffe2a8'); g.addColorStop(0.18, '#ff8a2a'); g.addColorStop(0.6, '#7a1f0c'); g.addColorStop(1, '#0a0812'); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, 9 * k, 0, 7); x.arc(cx, cy, 3 * k, 0, 7, true); x.fill(); x.strokeStyle = '#8fe6ff'; x.lineWidth = s / 90; x.beginPath(); x.arc(cx, cy, 1.5 * k, 0, 7); x.stroke(); x.fillStyle = '#000'; x.strokeStyle = '#fff4dc'; x.beginPath(); x.arc(cx, cy, k, 0, 7); x.fill(); x.stroke(); x.restore(); };
    self.far = function () { var m = (self.r - 1) * RS; return m < 100 ? Math.max(0, m).toFixed(1) + ' m to the edge' : self.r.toFixed(2) + ' \u00d7 the edge'; };
    return self;
  };
})();
