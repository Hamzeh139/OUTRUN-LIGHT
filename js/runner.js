/* Outrun Light: the runner. Joints, key-posed gaits, blending, moves, afterimages and the scarf. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var K = OL.kit, part = K.part, box = K.box, cyl = K.cyl, ball = K.ball, INK = K.INK;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI;

  // A pose is an array of angles. Positive always means "forward" or "bent".
  var N = 0;
  var HY = N++, HP = N++, HYAW = N++, HR = N++,            // hip height, pitch, yaw, roll
    SP = N++, SYAW = N++, SR = N++, NP = N++, NYAW = N++, NR = N++,   // spine, neck
    LS = N++, LSR = N++, LE = N++, RS = N++, RSR = N++, RE = N++,     // shoulders, elbows
    LH = N++, LHR = N++, LK = N++, LA = N++, RH = N++, RHR = N++, RK = N++, RA = N++; // legs
  function pose() { return new Float32Array(N); }
  function set(p, o) { p.fill(0); p[HY] = 0.96; for (var i = 0; i < o.length; i += 2) p[o[i]] = o[i + 1]; return p; }

  var THIGH = 0.5, SHIN = 0.5, ANKLE = 0.09;
  var P = {
    hurdle: set(pose(), [HY, 0.98, SP, 0.62, NP, -0.4, SYAW, -0.25, LS, -1.1, LSR, 0.7, LE, 0.7, RS, 1.75, RSR, 0.15, RE, 0.25, LH, 1.62, LK, 0.12, LA, 0.2, RH, 0.35, RHR, 0.85, RK, 1.9]),
    tuck: set(pose(), [SP, 0.75, NP, 0.45, LS, 1.0, LE, 1.5, RS, 1.0, RE, 1.5, LSR, 0.1, RSR, 0.1, LH, 2.05, LK, 2.2, RH, 2.05, RK, 2.2]),
    cork: set(pose(), [SP, 0.1, NP, -0.2, LS, 0.7, LSR, -0.35, LE, 2.0, RS, 0.7, RSR, -0.35, RE, 2.0, LH, 0.15, LK, 0.15, RH, -0.1, RK, 0.35]),
    fall: set(pose(), [HY, 0.98, SP, 0.35, NP, 0.1, LS, -0.5, LSR, 1.35, LE, 0.5, RS, -0.5, RSR, 1.35, RE, 0.5, LH, 0.7, LHR, 0.25, LK, 1.0, RH, -0.15, RHR, 0.25, RK, 0.9]),
    base: set(pose(), [HY, 0.3, HP, -0.35, SP, -0.62, NP, 0.75, LS, 0.9, LSR, 0.7, LE, 0.5, RS, -1.0, RSR, 0.55, RE, 0.2, LH, 1.42, LK, 0.02, LA, 0.35, RH, 1.62, RHR, 0.35, RK, 2.05]),
    power: set(pose(), [HY, 0.42, HP, 0.1, SP, 0.55, SR, -0.42, SYAW, 0.35, NP, -0.35, NR, 0.3, LS, 0.35, LSR, 0.45, LE, 0.05, RS, -1.7, RSR, 0.75, RE, 0.15, LH, 1.75, LHR, 0.25, LK, 2.2, RH, 0.25, RHR, 1.12, RK, 0.05]),
    stagger: set(pose(), [HY, 0.88, SP, 0.95, NP, -0.5, LH, 1.0, LK, 0.7, RH, -0.5, RK, 0.9, LSR, 0.7, RSR, 0.7, LE, 0.2, RE, 0.2]),
    flop: set(pose(), [HY, 0.96, SP, 0.2, NP, -0.3, LS, 2.6, LSR, 0.6, LE, 0.6, RS, 2.0, RSR, 0.9, RE, 0.3, LH, 0.5, LHR, 0.35, LK, 0.9, RH, -0.2, RHR, 0.45, RK, 0.4]),
    sit: set(pose(), [HY, 0.28, SP, 0.45, NP, 0.2, LS, -0.7, LSR, 0.35, LE, 0.1, RS, -0.7, RSR, 0.35, RE, 0.1, LH, 1.7, LK, 1.5, RH, 1.6, RK, 1.2, LHR, 0.2, RHR, 0.3]),
    ready: set(pose(), [HY, 0.93, SP, 0.18, NP, -0.1, LS, -0.35, LSR, 0.55, LE, 1.75, RS, -0.35, RSR, 0.55, RE, 1.75, LH, 0.16, LHR, 0.14, LK, 0.25, RH, 0.02, RHR, 0.14, RK, 0.2]),
    fists: set(pose(), [HY, 0.72, SP, 0.75, NP, -0.7, LS, -1.5, LSR, 0.55, LE, 1.2, RS, -1.5, RSR, 0.55, RE, 1.2, LH, 1.3, LK, 1.35, RH, -0.35, RK, 0.9]),
    hero: set(pose(), [HY, 0.40, HP, 0.12, SP, 0.78, SR, 0.16, SYAW, -0.35, NP, -0.55, LS, -1.45, LSR, 0.75, LE, 0.1, RS, 0.72, RSR, 0.12, RE, 0.08, LH, 1.72, LHR, 0.35, LK, 2.05, LA, 0.2, RH, 0.05, RHR, 0.22, RK, 1.95, RA, -0.7]),
    wheel: set(pose(), [HY, 0.94, SP, 0.72, NP, -0.62, LS, -1.55, LSR, 0.42, LE, 0.12, RS, -1.55, RSR, 0.42, RE, 0.12])
  };

  P.drift = set(pose(), [HY, 0.6, HP, 0.1, SP, 0.52, SR, 0.3, NP, -0.4, NYAW, 0.35, LS, 0.25, LSR, 1.15, LE, 0.05, RS, -1.0, RSR, 0.95, RE, 0.35, LH, 1.3, LHR, 0.15, LK, 1.85, LA, 0.2, RH, 0.3, RHR, 0.95, RK, 0.15]);   // turning left: the left hand skims the ground, the right leg holds the line
  P.wall = set(pose(), [HY, 0.94, SP, 0.35, NP, -0.25, NR, 0.45, LS, 0.35, LSR, 1.0, LE, 0.1, RS, -0.7, RSR, 0.7, RE, 0.9]);
  P.kick = set(pose(), [HY, 0.98, SP, 0.25, NP, -0.3, LS, 1.9, LSR, 0.5, LE, 0.4, RS, -1.2, RSR, 0.7, RE, 0.3, LH, 1.75, LK, 2.0, RH, -0.55, RK, 0.05, RA, -0.6]);
  // the hard stop: sideways, wide and low, one hand flat on the ground, the other flung up behind, the head down
  P.plant = set(pose(), [HY, 0.50, HP, 0.12, HYAW, -0.55, SP, 0.74, SYAW, 0.20, SR, 0.10, NP, 0.05, NYAW, 0.35, LS, 1.25, LSR, 0.30, LE, 0.02, RS, -2.0, RSR, 0.75, RE, 0.25, LH, 1.62, LHR, 0.30, LK, 1.95, LA, 0.1, RH, 0.12, RHR, 1.02, RK, 0.05, RA, 0.05]);
  // Inferno: torn forward, claws out. Sovereign: upright and in no hurry, arms low and open. From Divine on nobody runs any more: one knee up, the arms trailing, carried
  P.claw = set(pose(), [HY, 0.86, SP, 1.02, NP, -0.86, LS, -1.25, LSR, 0.95, LE, 0.55, RS, -1.25, RSR, 0.95, RE, 0.55]);
  P.lofty = set(pose(), [HY, 0.97, SP, 0.14, NP, -0.02, LS, -0.42, LSR, 0.62, LE, 0.30, RS, -0.42, RSR, 0.62, RE, 0.30]);
  P.hover = set(pose(), [HY, 1.12, HP, -0.10, SP, 0.20, NP, -0.22, LS, -0.75, LSR, 0.70, LE, 0.18, RS, -0.75, RSR, 0.70, RE, 0.18, LH, 0.95, LHR, 0.06, LK, 1.35, LA, -0.35, RH, -0.30, RHR, 0.05, RK, 0.30, RA, -0.65]);
  P.dash = set(pose(), [HY, 0.98, SP, 0.25, NP, -0.75, LS, -0.9, LSR, 0.35, LE, 0.05, RS, -0.9, RSR, 0.35, RE, 0.05, LH, 0.1, LK, 0.25, LA, -0.5, RH, -0.25, RK, 0.6, RA, -0.6]);
  function flip(p) { var q = pose(); q.set(p); [[LS, RS], [LSR, RSR], [LE, RE], [LH, RH], [LHR, RHR], [LK, RK], [LA, RA]].forEach(function (a) { q[a[0]] = p[a[1]]; q[a[1]] = p[a[0]]; }); [HYAW, HR, SYAW, SR, NYAW, NR].forEach(function (i) { q[i] = -p[i]; }); return q; }
  P.driftR = flip(P.drift); P.wallR = flip(P.wall);

  // Two-bone leg: where should thigh and knee be to put the ankle (fwd, down) from the hip?
  var ik = [0, 0];
  function solve(fwd, down) {
    var r = Math.min(Math.sqrt(fwd * fwd + down * down), (THIGH + SHIN) * 0.998);
    var c = clamp((THIGH * THIGH + SHIN * SHIN - r * r) / (2 * THIGH * SHIN), -1, 1), inner = Math.acos(c);
    ik[1] = PI - inner; ik[0] = Math.atan2(fwd, down) + (PI - inner) / 2;
  }

  function fine(a, b, c, d, e) { var q = part(a, b, c, d, e); q.fine = true; return q; }
  function soft(r, n) { // a disc that fades out towards its edge
    var g = new T.CircleGeometry(r, n), c = new Float32Array((n + 2) * 4), i; for (i = 0; i < n + 2; i++) { c[i * 4] = c[i * 4 + 1] = c[i * 4 + 2] = 1; c[i * 4 + 3] = i ? 0 : 1.9; }
    g.setAttribute('color', new T.BufferAttribute(c, 4)); return g;
  }
  function outline(geo, w) { // a fatter copy, seen from inside: the ink line round the figure
    var g = geo, p = g.attributes.position, n = g.attributes.normal, map = {}, i, k;
    for (i = 0; i < p.count; i++) {
      k = p.getX(i).toFixed(3) + p.getY(i).toFixed(3) + p.getZ(i).toFixed(3);
      if (!map[k]) map[k] = new T.Vector3(); map[k].x += n.getX(i); map[k].y += n.getY(i); map[k].z += n.getZ(i);
    }
    for (i = 0; i < p.count; i++) {
      k = p.getX(i).toFixed(3) + p.getY(i).toFixed(3) + p.getZ(i).toFixed(3); var v = map[k]; if (v.lengthSq() > 0) v.normalize();
      p.setXYZ(i, p.getX(i) + v.x * w, p.getY(i) + v.y * w, p.getZ(i) + v.z * w);
    }
    return g;
  }

  function Runner(scene) {
    var self = this;
    this.scene = scene;
    this.cur = pose(); this.tgt = pose(); this.tmp = pose();
    this.time = 0; this.phase = 0; this.settle = 1; this.mode = 'run';
    this.sq = 1; this.sqV = 0; this.wheelA = 0; this.wheelR = 0; this.rim = 0;
    this.jumpKind = 0; this.slideKind = 0; this.jumps = 0; this.slides = 0; this.jumpK = 0;
    this.laneT = 9; this.laneDir = 1; this.nearT = 9; this.nearSide = 1; this.hitT = 9; this.overT = 9;
    this.dead = false; this.deadT = 0; this.dy = 0; this.dvy = 0; this.dpitch = 0; this.droll = 0; this.smear = 0;
    this.hold = 0; this.foot = 1;           // light barrier: foot frozen above the ground
    this.onStep = null; this.lastFoot = -1;
    this.footPos = [new T.Vector3(), new T.Vector3()]; this.neckPos = new T.Vector3();

    this.divU = { value: 0 }; this.plant = this.bow = this.susp = this.hover = this.lofty = this.claw = this.echo = this.ghostX = 0; this.ghostGap = 0.34;      // the stages of power and the hard stop, see js/power.js
    this.menU = { value: 0 }; this.press = 0;      // how much of the menacing aura is on the runner, see js/aura.js
    this.rimU = { value: 0 }; this.rimC = { value: new T.Color('#FF7A1A') };
    this.mat = K.mat({ transparent: true }, false, 0.3);          // drawn after the afterimages, so the body stays crisp
    var obc = this.mat.onBeforeCompile;
    this.mat.onBeforeCompile = function (sh) {
      obc(sh); if (K.sunFall) K.sunFall(sh, 'olSunStill'); sh.uniforms.uMen = self.menU; sh.uniforms.uDiv = self.divU; sh.uniforms.uRim = self.rimU; sh.uniforms.uRimC = self.rimC;
      sh.fragmentShader = 'uniform float uRim,uMen,uDiv; uniform vec3 uRimC;' + (K.SUN ? 'uniform vec3 uSkyT;' : '') + '\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
        'if (uMen > 0.004) { float ndv = abs(dot(normalize(normal), normalize(vViewPosition))); outgoingLight *= mix(1.0, 0.030, uMen); outgoingLight += vec3(1.55, 0.06, 0.04) * pow(1.0 - ndv, 3.2) * uMen; } float olm = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); if (olm > 0.62) outgoingLight *= (0.62 + 0.26 * (1.0 - exp(-(olm - 0.62) * 1.5))) / olm;' + (K.SUN ? ' outgoingLight += uSkyT * pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 3.0) * 0.22;' : '') + ' float olr = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 1.6); outgoingLight = mix(outgoingLight, uRimC, clamp(olr * uRim, 0.0, 0.95)); outgoingLight = mix(outgoingLight, vec3(1.18, 1.04, 0.80) * (0.62 + 0.75 * olr), uDiv);\n#include <opaque_fragment>');
    };
    this.mat.customProgramCacheKey = function () { return 'olrunner'; };
    this.inkMat = K.mat({ vertexColors: false, color: INK, side: T.BackSide, transparent: true }, true);
    this.joints = [];
    this._build(); this._wheel(); this._ghosts(); this._scarf();
    set(this.cur, []);
  }
  var R = Runner.prototype;

  R._joint = function (parent, x, y, z, parts) {
    var g = new T.Group(); g.position.set(x, y, z); parent.add(g);
    if (parts) {
      var big = parts.filter(function (q) { return !q.fine; }), hull = outline(K.merge(big), 0.026);   // small details get no ink line
      var geo = K.merge(parts), m = new T.Mesh(geo, this.mat), o = new T.Mesh(hull, this.inkMat);
      m.frustumCulled = o.frustumCulled = false; o.renderOrder = 4; m.renderOrder = 4.1; m.layers.enable(4); /* casts a shadow, see js/shade.js */ g.add(o, m); g.userData.geo = geo; this.joints.push(g);
    }
    return g;
  };
  R._build = function () {
    var W = '#FFFFFF', NAVY = '#1C2F6B', RED = '#E5202B', SKIN = '#C98A5E', HAIR = '#2A1B1A', SHOE = '#FF4B2B', SOLE = '#FFFFFF';
    var root = this.root = new T.Group(); this.scene.add(root);
    var piv = this.piv = new T.Group(); piv.position.y = 1; root.add(piv);
    var hips = this.hips = this._joint(piv, 0, 0, 0, [part(cyl(0.2, 0.23, 0.26, 8), W, [0, 0.02, 0], [1.05, 1, 0.8]), fine(cyl(0.215, 0.215, 0.06, 8), NAVY, [0, 0.13, 0], [1.05, 1, 0.82])]);
    var spine = this.spine = this._joint(hips, 0, 0.13, 0, [
      part(cyl(0.3, 0.2, 0.52, 8), W, [0, 0.28, 0], [1.08, 1, 0.74]), part(cyl(0.2, 0.31, 0.12, 8), NAVY, [0, 0.58, 0], [1.06, 1, 0.74]),
      fine(box(0.36, 0.05, 0.03), NAVY, [0, 0.33, 0.205]), fine(box(0.05, 0.3, 0.03), RED, [0.15, 0.17, 0.185]), fine(box(0.05, 0.3, 0.03), RED, [-0.15, 0.17, 0.185]),
      fine(box(0.03, 0.42, 0.03), NAVY, [0, 0.3, -0.215]), part(new T.TorusGeometry(0.135, 0.075, 6, 12), RED, [0, 0.66, 0], [1.1, 1.0, 1], [1.45, 0, 0]), fine(ball(0.085, 0), RED, [0, 0.64, 0.16])]);
    this.neck = this._joint(spine, 0, 0.7, 0, [
      part(cyl(0.07, 0.08, 0.12, 6), SKIN, [0, 0.01, 0]), part(ball(0.2, 2), SKIN, [0, 0.2, -0.01], [0.92, 1.08, 0.98]),
      part(ball(0.215, 1), HAIR, [0, 0.265, 0.035], [0.96, 0.92, 0.98]), part(cone4(), HAIR, [0, 0.45, 0.06], [1, 1, 1], [0.9, 0, 0]), part(cone4(), HAIR, [0.1, 0.42, 0.1], [0.8, 0.8, 0.8], [1.2, 0, -0.5]), part(cone4(), HAIR, [-0.1, 0.42, 0.1], [0.8, 0.8, 0.8], [1.2, 0, 0.5]),
      fine(cyl(0.21, 0.21, 0.06, 12), RED, [0, 0.3, 0.0], [0.97, 1, 1.04], [-0.12, 0, 0]),
      fine(box(0.05, 0.085, 0.03), INK, [0.075, 0.205, -0.187], null, [0, -0.3, 0]), fine(box(0.05, 0.085, 0.03), INK, [-0.075, 0.205, -0.187], null, [0, 0.3, 0]), fine(box(0.07, 0.018, 0.03), HAIR, [0.075, 0.262, -0.185], null, [0, -0.3, 0.12]), fine(box(0.07, 0.018, 0.03), HAIR, [-0.075, 0.262, -0.185], null, [0, 0.3, -0.12]), fine(ball(0.03, 0), SKIN, [0, 0.15, -0.205]),
      fine(ball(0.04, 0), SKIN, [0.185, 0.19, 0]), fine(ball(0.04, 0), SKIN, [-0.185, 0.19, 0]), fine(box(0.09, 0.022, 0.03), '#7A2A24', [0.01, 0.085, -0.175], null, [0, 0, 0.12])]);
    function cone4() { return new T.ConeGeometry(0.07, 0.2, 5); }
    var i, s;
    this.arm = []; this.fore = []; this.leg = []; this.shin = []; this.ank = [];
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      this.arm[i] = this._joint(spine, s * 0.34, 0.54, 0, [part(ball(0.115, 1), NAVY, [0, 0, 0]), part(cyl(0.1, 0.075, 0.32, 7), W, [0, -0.17, 0]), fine(box(0.03, 0.3, 0.05), RED, [s * 0.085, -0.17, 0])]);
      this.fore[i] = this._joint(this.arm[i], 0, -0.33, 0, [part(cyl(0.078, 0.062, 0.27, 7), W, [0, -0.12, 0]), fine(cyl(0.068, 0.068, 0.05, 7), NAVY, [0, -0.25, 0]), part(ball(0.082, 1), SKIN, [0, -0.33, 0])]);
      this.leg[i] = this._joint(hips, s * 0.125, -0.03, 0, [part(ball(0.13, 1), W, [0, 0, 0]), part(cyl(0.135, 0.098, THIGH, 7), W, [0, -THIGH / 2, 0]), fine(box(0.03, THIGH * 0.95, 0.06), NAVY, [s * 0.115, -THIGH / 2, 0], null, [0, 0, s * 0.05])]);
      this.shin[i] = this._joint(this.leg[i], 0, -THIGH, 0, [part(ball(0.1, 1), W), part(cyl(0.1, 0.07, SHIN * 0.86, 7), W, [0, -SHIN * 0.43, 0]), fine(cyl(0.076, 0.076, 0.05, 7), NAVY, [0, -SHIN * 0.86, 0])]);
      this.ank[i] = this._joint(this.shin[i], 0, -SHIN, 0, shoe(0));
    }
    function shoe(z) { return [part(box(0.17, 0.12, 0.34), SHOE, [0, -0.0, -0.08 + z]), part(box(0.15, 0.1, 0.12), SHOE, [0, 0.06, 0.03 + z]), part(box(0.19, 0.05, 0.4), SOLE, [0, -0.065, -0.08 + z]), fine(box(0.18, 0.05, 0.08), '#FFFFFF', [0, 0.03, -0.12 + z])]; }
    this._shoe = shoe;
    // contact shadow
    this.shadow = new T.Mesh(soft(0.62, 24), new T.MeshBasicMaterial({ color: INK, vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    this.shadow.rotation.x = -PI / 2; this.shadow.position.y = 0.035; this.shadow.renderOrder = -2; this.scene.add(this.shadow);
  };

  // ------------------------------------------------- leg wheel: smear plus sharp shoes
  R._wheel = function () {
    this.wheels = []; this.wheelU = { value: 0 }; this.wheelO = { value: 0 };
    var geo = new T.SphereGeometry(0.52, 24, 16); geo.scale(0.4, 1, 1);
    var m = new T.ShaderMaterial({
      uniforms: { uR: this.wheelU, uO: this.wheelO, uBend: K.bend }, transparent: true, depthWrite: false, side: T.DoubleSide,
      vertexShader: 'varying vec3 vL; void main(){ vL=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'precision highp float; varying vec3 vL; uniform float uR,uO; float h(float n){return fract(sin(n*91.7)*4375.5);} void main(){ float a=atan(vL.y,-vL.z)/6.28318; float r=length(vL.yz)/.52; float lane=floor(vL.x*46.); float k=fract(a*2.+uR+h(lane)*.35); float s=smoothstep(0.,.12,k)*smoothstep(.95,.35,k); vec3 c=mix(vec3(.02,.04,.18),vec3(.75,.82,1.),s*s); c=mix(c,vec3(1.,.10,.03),smoothstep(.72,.86,r)*(.35+.65*step(.45,fract(a*3.+uR*1.)))); float al=(.78+.2*s)*uO; gl_FragColor=vec4(c,al); }'
    });
    var shoes = [];
    for (var i = 0; i < 2; i++) this._shoe(0).forEach(function (q) { if (q.c === '#FFFFFF') q.c = '#FFD9B0'; q.g.scale(1.0, 1.05, 0.86); q.g.translate(0, -0.45, 0); q.g.rotateX(i * PI); shoes.push(q); });
    var sg = K.merge(shoes), so = outline(sg.clone(), 0.022);
    for (i = 0; i < 2; i++) {
      var w = new T.Group(), disc = new T.Mesh(geo, m), sh = new T.Group(); sh.add(new T.Mesh(so, this.inkMat), new T.Mesh(sg, this.mat));
      disc.frustumCulled = false; disc.renderOrder = 4.3; sh.children[0].renderOrder = 4.4; sh.children[1].renderOrder = 4.5; w.add(disc, sh); w.position.set(i ? 0.17 : -0.17, 0, 0); w.visible = false; this.root.add(w); this.wheels.push({ g: w, s: sh, disc: disc });
    }
  };

  // ------------------------------------------------- afterimages: the real pose, a moment ago
  var GH = 5, HIST = 40;
  R._ghosts = function () {
    var n = this.joints.length;
    this.hist = new Float32Array(HIST * n * 16); this.hi = 0; this.hAcc = 0;
    this.ghostA = new T.InstancedBufferAttribute(new Float32Array(GH), 1);
    this.ghostU = { uC: { value: new T.Color('#7FA4FF') }, uC2: { value: new T.Color('#FF4D6A') }, uBend: K.bend };
    var m = new T.ShaderMaterial({
      uniforms: this.ghostU, transparent: true, depthWrite: false,
      vertexShader: 'attribute float aA; varying float vA; varying vec3 vN; varying vec3 vV; void main(){ vA=aA; vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.); vN=mat3(modelViewMatrix)*mat3(instanceMatrix)*normal; vV=-mv.xyz; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'precision highp float; varying float vA; varying vec3 vN,vV; uniform vec3 uC,uC2; void main(){ float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),1.2); gl_FragColor=vec4(mix(uC2,uC,vA*1.6),vA*(.05+.8*f)); }'
    });
    this.ghosts = [];
    for (var i = 0; i < n; i++) {
      var g = this.joints[i].userData.geo.clone(); g.setAttribute('aA', this.ghostA);
      var im = new T.InstancedMesh(g, m, GH); im.frustumCulled = false; im.visible = false; im.renderOrder = 3; this.scene.add(im); this.ghosts.push(im);
    }
  };
  R._updateGhosts = function (dt, amt) {
    var n = this.joints.length, i, k, j;
    this.hAcc += dt;
    var steps = 0;
    while (this.hAcc >= 1 / 90) { this.hAcc -= 1 / 90; if (++steps > 3) { this.hAcc = 0; break; } }
    if (steps) {
      this.hi = (this.hi + 1) % HIST;
      for (i = 0; i < n; i++) this.hist.set(this.joints[i].matrixWorld.elements, (this.hi * n + i) * 16);
    }
    var on = amt > 0.02;
    for (i = 0; i < n; i++) {
      var im = this.ghosts[i]; im.visible = on; if (!on) continue;
      var arr = im.instanceMatrix.array;
      for (k = 0; k < GH; k++) {
        var src = (((this.hi - (k + 1) * 4) % HIST + HIST) % HIST * n + i) * 16, off = k * 16;
        for (j = 0; j < 16; j++) arr[off + j] = this.hist[src + j];
        arr[off + 14] += (k + 1) * this.ghostGap; if (this.ghostX) arr[off + 12] += (k % 2 ? 1 : -1) * (1 + (k >> 1)) * this.ghostX;                   // they stream back
      }
      im.instanceMatrix.needsUpdate = true;
    }
    if (on) { for (k = 0; k < GH; k++) this.ghostA.array[k] = amt * (0.5 + 0.35 * this.echo) * Math.pow(0.72 + 0.1 * this.echo, k); this.ghostA.needsUpdate = true; }
  };

  // ------------------------------------------------- scarf: two verlet tails
  var SN = 26, ACROSS = 6;
  R._scarf = function () {
    this.tails = [];
    var g = new T.BufferGeometry(), V = 2 * SN * ACROSS;
    this.sPos = new Float32Array(V * 3); this.sCol = new Float32Array(V * 3);
    var idx = [];
    for (var t = 0; t < 2; t++) {
      var tail = { x: new Float32Array(SN * 3), o: new Float32Array(SN * 3), k: t ? 0.78 : 1, side: t ? 1 : -1 };
      for (var i = 0; i < SN; i++) { tail.x[i * 3 + 1] = tail.o[i * 3 + 1] = 1.6; tail.x[i * 3 + 2] = tail.o[i * 3 + 2] = i * 0.04 + 0.2; }
      this.tails.push(tail);
      for (i = 0; i < SN - 1; i++) for (var a = 0; a < 3; a++) { var b = (t * SN + i) * ACROSS + a * 2, c = b + ACROSS; idx.push(b, b + 1, c, b + 1, c + 1, c); }
    }
    g.setAttribute('position', new T.BufferAttribute(this.sPos, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('color', new T.BufferAttribute(this.sCol, 3).setUsage(T.DynamicDrawUsage)); g.setIndex(idx);
    this.scarf = new T.Mesh(g, K.mat({ side: T.DoubleSide, transparent: true }, true)); this.scarf.frustumCulled = false; this.scarf.renderOrder = 4.2; this.scarf.layers.enable(4); this.scene.add(this.scarf);
    this.sAcc = 0; this.sLen = 1; this.sTime = 0; this.hipPos = new T.Vector3(); this.headPos = new T.Vector3();
  };
  R._stepScarf = function (h, f, wind) {
    var tm = this.sTime += h, n = this.neckPos, hp = this.hipPos, hd = this.headPos;
    for (var t = 0; t < 2; t++) {
      var S = this.tails[t], x = S.x, o = S.o, seg = this.sLen * S.k / (SN - 1), i, a, it;
      var sway = Math.sin(tm * 0.9 + t) * 0.2, drag = Math.pow(0.12, h);
      for (i = 1; i < SN; i++) {
        a = i * 3; var q = i / SN, w1 = tm * (7 + 9 * f) - i * (0.42 + 0.1 * t) + t * 1.7;
        var lift = this.press, ax = lift * (S.side * 3.2 + 7 * Math.sin(tm * 3.1 + i * 0.5 + t * 2)) + wind * (S.side * (0.10 + 0.20 * f) + sway * 0.45 + Math.sin(w1) * (0.16 + 0.3 * q)), ay = lift * (15 + 6 * Math.sin(tm * 4.3 + i * 0.4 + t)) - 9 * (1 - 0.75 * f) + wind * (0.05 + Math.cos(w1 * 1.13 + 1) * (0.08 + 0.15 * q)), az = wind;
        for (it = 0; it < 3; it++) { var v = (x[a + it] - o[a + it]) * drag; o[a + it] = x[a + it]; x[a + it] += v + (it === 0 ? ax : it === 1 ? ay : az) * h * h; }
      }
      for (it = 0; it < 5; it++) {
        x[0] = n.x + S.side * 0.07; x[1] = n.y; x[2] = n.z;
        for (i = 1; i < SN; i++) {
          a = i * 3; var dx = x[a] - x[a - 3], dy = x[a + 1] - x[a - 2], dz = x[a + 2] - x[a - 1], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5, e = (d - seg) / d;
          if (i === 1) { x[a] -= dx * e; x[a + 1] -= dy * e; x[a + 2] -= dz * e; }
          else { e *= 0.5; x[a] -= dx * e; x[a + 1] -= dy * e; x[a + 2] -= dz * e; x[a - 3] += dx * e; x[a - 2] += dy * e; x[a - 1] += dz * e; }
        }
        // keep it out of the back, the head and the ground
        for (i = 1; i < SN; i++) {
          a = i * 3; this._push(x, a, hp.x, hp.y, hp.z, n.x, n.y, n.z - 0.1, 0.33); this._push(x, a, hd.x, hd.y, hd.z, hd.x, hd.y, hd.z, 0.27);
          this._push(x, a, hp.x, 0.1, hp.z, hp.x, hp.y, hp.z, 0.27);
          if (x[a + 1] < 0.06) x[a + 1] = 0.06;
          var top = n.y + 0.3; if (x[a + 1] > top) x[a + 1] += (top - x[a + 1]) * 0.12;      // never billow up over the lane ahead
        }
      }
    }
  };
  R._push = function (x, a, ax, ay, az, bx, by, bz, r) {
    var ex = bx - ax, ey = by - ay, ez = bz - az, L2 = ex * ex + ey * ey + ez * ez;
    var t = L2 > 1e-6 ? clamp(((x[a] - ax) * ex + (x[a + 1] - ay) * ey + (x[a + 2] - az) * ez) / L2, 0, 1) : 0;
    var dx = x[a] - ax - ex * t, dy = x[a + 1] - ay - ey * t, dz = x[a + 2] - az - ez * t, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < r) { if (d < 1e-3) { dz = 1; d = 1; } x[a] += dx / d * (r - d); x[a + 1] += dy / d * (r - d); x[a + 2] += Math.abs(dz) / d * (r - d); }
  };
  // How far the deepest scarf point sits inside the torso (0 = clear). For tests.
  R.scarfDepth = function () {
    var worst = 0, hp = this.hipPos, n = this.neckPos;
    for (var t = 0; t < 2; t++) for (var i = 2; i < SN; i++) {
      var x = this.tails[t].x, a = i * 3, ex = n.x - hp.x, ey = n.y - hp.y, ez = n.z - 0.1 - hp.z, k = clamp(((x[a] - hp.x) * ex + (x[a + 1] - hp.y) * ey + (x[a + 2] - hp.z) * ez) / (ex * ex + ey * ey + ez * ez), 0, 1);
      worst = Math.max(worst, 0.22 - Math.hypot(x[a] - hp.x - ex * k, x[a + 1] - hp.y - ey * k, x[a + 2] - hp.z - ez * k));
    }
    return worst;
  };
  var _a = new T.Vector3(), _b = new T.Vector3(), _u = new T.Vector3(), _c = new T.Vector3();
  R._drawScarf = function (f) {
    var sc = this.sc || [0.80, 0.018, 0.024], v = 0, P0 = this.sPos, C = this.sCol, off = [-1, -0.84, -0.84, 0.84, 0.84, 1];
    for (var t = 0; t < 2; t++) {
      var x = this.tails[t].x, wd = 0.115 + 0.05 * f, env = (K.sunU ? 0.25 + 0.75 * K.sunU.env : 1) * (1 - 0.62 * this.menU.value); _c.set(1, 0, 0);
      for (var i = 0; i < SN; i++) {
        var a = i * 3, p = Math.max(0, i - 1) * 3, n = Math.min(SN - 1, i + 1) * 3, q = i / (SN - 1);
        _a.set(x[n] - x[p], x[n + 1] - x[p + 1], x[n + 2] - x[p + 2]).normalize();
        var tw = (0.35 + 0.5 * Math.min(1, f * 6)) * Math.sin(this.sTime * (3 + 4 * f) - i * 0.33 + t * 2) * Math.min(1, q * 3);
        _c.addScaledVector(_a, -_c.dot(_a)); if (_c.lengthSq() < 0.02) _c.set(0, 0, 1).addScaledVector(_a, -_a.z); _c.normalize(); _u.crossVectors(_a, _c); _b.copy(_c).multiplyScalar(Math.cos(tw)).addScaledVector(_u, Math.sin(tw)).normalize(); _u.crossVectors(_a, _b);
        var wid = wd * (0.55 + 0.75 * Math.sin(Math.min(1, q * 1.25 + 0.1) * PI * 0.62)) * (q > 0.94 ? 0.8 : 1);
        var lit = (0.50 + 0.55 * Math.abs(_u.y * 0.62 + _u.z * 0.70 + _u.x * 0.34)) * env, tip = smooth(0.72, 1, q) * smooth(0.25, 0.8, f);
        for (var k = 0; k < ACROSS; k++, v++) {
          var o = off[k] * wid; P0[v * 3] = x[a] + _b.x * o; P0[v * 3 + 1] = x[a + 1] + _b.y * o; P0[v * 3 + 2] = x[a + 2] + _b.z * o;
          if (k === 0 || k === 5) { C[v * 3] = sc[0] * 0.13 + 0.5 * tip; C[v * 3 + 1] = sc[1] * 0.13 + 0.05 * tip; C[v * 3 + 2] = sc[2] * 0.13; }
          else { C[v * 3] = sc[0] * lit + 0.25 * tip; C[v * 3 + 1] = sc[1] * lit + 0.42 * tip; C[v * 3 + 2] = sc[2] * lit + 0.10 * tip; }
        }
      }
    }
    this.scarf.geometry.attributes.position.needsUpdate = true; this.scarf.geometry.attributes.color.needsUpdate = true;
  };

  // ------------------------------------------------------------------ events
  R.reset = function () {
    this.dead = false; this.hitT = this.nearT = this.laneT = this.overT = 9; this.sq = 1; this.sqV = 0; this.settle = 0; this.hold = 0; this.jumps = this.slides = 0; this.mode = 'run'; this.dy = 0; this.dpitch = this.droll = 0; this.smear = 0;
    this.sLen = 1;
    this.piv.rotation.set(0, 0, 0);
  };
  R.jump = function (v) {
    var kinds = v >= L.MACH ? [0, 2, 1] : v > 45 ? [0, 1] : [0];
    this.jumpKind = kinds[this.jumps++ % kinds.length]; this.settle = 0; this.sq = 0.8; this.sqV = 5.5;
  };
  /** Down on one knee, one fist to the ground, for a moment. */
  /** A short pose laid over whatever else is going on: kick, dash or land. */
  R.act = function (kind, sec) { this.mv = { k: kind, t: 0, d: sec }; };
  R.hero = function (sec) { this.heroT = sec; };
  R.land = function (k) { this.sqV -= 5 + 4 * k; this.settle = 0.05; };
  R.slide = function (v) { this.slideKind = v < 300 ? 0 : this.slides++ % 3 === 2 ? 0 : 1; this.settle = 0; };
  R.lane = function (dir, k) { this.laneT = 0; this.laneDir = dir; this.smear = 0.35 + 0.65 * k; };
  R.near = function (side) { this.nearT = 0; this.nearSide = side || 1; };
  R.hit = function () { this.hitT = 0; this.settle = 0; };
  R.power = function () { this.overT = 0; this.settle = 0; };
  R.die = function (y) { this.dead = true; this.deadT = 0; this.dy = y; this.dvy = 7.5; this.dpitch = 0; this.dspin = -10.5; this.droll = 0; this.bounces = 0; this.settle = 0; };

  // ------------------------------------------------------------------- gaits
  R._leg = function (out, i, ph, duty, a, lift, hy) {
    var fz, fy = 0, toe;
    if (ph < duty) { var s = ph / duty; fz = lerp(a, -a, s); toe = lerp(0.28, -0.35, s); fy = s > 0.75 ? (s - 0.75) * 0.12 : 0; }
    else {
      var q = (ph - duty) / (1 - duty); fz = lerp(-a, a, q * q * (3 - 2 * q)) - Math.sin(q * PI) * 0.1; fy = Math.sin(Math.pow(q, 0.72) * PI) * lift + (1 - q) * 0.03; toe = lerp(-0.7, 0.28, smooth(0.1, 0.9, q));
    }
    solve(fz, hy - 0.03 - ANKLE - fy);
    var H = i ? RH : LH; out[H] = ik[0]; out[H + 2] = ik[1]; out[H + 3] = toe - ik[0] + ik[1];
  };
  R._run = function (out, k, u) {
    out.fill(0);
    var a = lerp(0.44, 0.62, k), f = this.cad, duty = clamp(2 * a * f / u, 0.12, 0.45), ph = this.phase, c2 = Math.cos(2 * PI * (2 * ph - duty));
    var hy = 0.95 - 0.045 * c2 - 0.03 * k; out[HY] = hy;
    this._leg(out, 0, ph, duty, a, lerp(0.34, 0.56, k), hy); this._leg(out, 1, (ph + 0.5) % 1, duty, a, lerp(0.34, 0.56, k), hy);
    var sw = Math.cos(2 * PI * (ph - 0.04)), A = lerp(0.62, 1.15, k);
    out[HYAW] = sw * -0.16; out[HR] = Math.sin(2 * PI * ph) * 0.06; out[SP] = lerp(0.12, 0.46, k) + 0.03 * c2; out[SYAW] = sw * (0.3 + 0.1 * k); out[NP] = -out[SP] * 0.85; out[NYAW] = -sw * 0.18;
    out[LS] = -sw * A + 0.12; out[RS] = sw * A + 0.12; out[LSR] = out[RSR] = 0.2; out[LE] = lerp(1.25, 1.75, k) - sw * 0.35; out[RE] = lerp(1.25, 1.75, k) + sw * 0.35;
  };
  // An easy walk: long contact, straight arms, hardly any bounce. The feet match the ground speed exactly.
  var WALK_A = 0.36, WALK_D = 0.62;
  R._walk = function (out, w) {
    var ph = this.phase, c2 = Math.cos(4 * PI * (ph - WALK_D / 4)), a = WALK_A * Math.min(1, 0.35 + w), hy = 0.968 - 0.018 * c2, sw = Math.cos(2 * PI * (ph - 0.03)), p = this.wk = this.wk || pose();
    p.fill(0); p[HY] = hy; this._leg(p, 0, ph, WALK_D, a, 0.13, hy); this._leg(p, 1, (ph + 0.5) % 1, WALK_D, a, 0.13, hy);
    p[HYAW] = sw * -0.1; p[HR] = Math.sin(2 * PI * ph) * 0.035; p[SP] = 0.045; p[SYAW] = sw * 0.16; p[NP] = -0.02; p[NYAW] = -sw * 0.06; p[LS] = -sw * 0.42 + 0.05; p[RS] = sw * 0.42 + 0.05; p[LSR] = p[RSR] = 0.13; p[LE] = 0.32 - sw * 0.12; p[RE] = 0.32 + sw * 0.12;
    return p;
  };
  R._stand = function () { // breathing, a slow look around, weight shifting from foot to foot
    var p = this.st = this.st || pose(), t = this.time, b = Math.sin(t * 1.9), w = Math.sin(t * 0.55); p.fill(0);
    p[HY] = 0.975 + b * 0.004; p[SP] = 0.03 + b * 0.02; p[NP] = -0.03; p[NYAW] = 0.55 * Math.sin(t * 0.37) * smooth(0.2, 0.8, Math.sin(t * 0.21 + 1)); p[HR] = w * 0.03; p[SR] = -w * 0.03;
    p[LS] = 0.06 + b * 0.02; p[RS] = 0.06 + b * 0.02; p[LSR] = p[RSR] = 0.16 + b * 0.015; p[LE] = p[RE] = 0.28; p[LHR] = p[RHR] = 0.07; p[LK] = 0.03 + Math.max(0, w) * 0.1; p[RK] = 0.03 + Math.max(0, -w) * 0.1; p[LH] = p[LK] / 2; p[RH] = p[RK] / 2; p[LA] = p[LK] / 2; p[RA] = p[RK] / 2;
    return p;
  };
  /** The body turned by da: the scarf keeps its place in the world and swings round to follow. */
  /** Change the whole outfit. look.c: suit, trim, accent, shoes; look.scarf. Skin and hair stay. */
  R.wear = function (look) {
    var from = ['#FFFFFF', '#1C2F6B', '#E5202B', '#FF4B2B', '#FFD9B0'], to = [look.c[0], look.c[1], look.c[2], look.c[3], look.c[0]], c = new T.Color(), F = from.map(function (h) { c.set(h); return [c.r, c.g, c.b]; }), G = to.map(function (h) { c.set(h); return [c.r, c.g, c.b]; }), list = this.joints.map(function (j) { return j.userData.geo; }); list.push(this.wheels[0].s.children[1].geometry);
    list.forEach(function (g) { var a = g.attributes.color, o = g.userData.first || (g.userData.first = a.array.slice()); for (var i = 0; i < o.length; i += 3) for (var k = 0; k < F.length; k++) if (Math.abs(o[i] - F[k][0]) + Math.abs(o[i + 1] - F[k][1]) + Math.abs(o[i + 2] - F[k][2]) < 0.004) { a.array[i] = G[k][0]; a.array[i + 1] = G[k][1]; a.array[i + 2] = G[k][2]; break; } a.needsUpdate = true; });
    c.set(look.scarf); this.sc = [c.r, c.g, c.b];
  };
  R.turned = function (da) {
    if (Math.abs(da) < 1e-6) return; var c = Math.cos(da), q = Math.sin(da), n = this.neckPos;
    for (var t = 0; t < 2; t++) for (var h = 0; h < 2; h++) { var A = h ? this.tails[t].o : this.tails[t].x; for (var i = 1; i < SN; i++) { var a = i * 3, x = A[a] - n.x, z = A[a + 2] - n.z; A[a] = n.x + x * c - z * q; A[a + 2] = n.z + x * q + z * c; } }
  };
  function mix(d, s, w) { if (w <= 0) return; for (var i = 0; i < N; i++) d[i] += (s[i] - d[i]) * w; }
  function bell(t, d) { return t < 0 || t > d ? 0 : Math.sin(t / d * PI); }

  // sdt: game time (slows with slow motion), rdt: real time. s: the sim. opt: { menu, end }
  R.update = function (sdt, rdt, s, f, opt) {
    var tg = this.tgt, u = s.u, v = s.v, menu = opt.menu, i;
    this.time += sdt; this.settle += rdt; this.laneT += sdt; this.nearT += sdt; this.hitT += sdt; this.overT += rdt;
    var sprint = smooth(18, 60, v), wheel = smooth(1100, 1500, v) * (1 - this.hold), air = s.jumpT >= 0, sliding = s.slideT > 0;
    if (menu) { sprint = 0; wheel = 0; }
    this.cad = menu ? 1.75 : Math.min(4.6, 2.0 + (u - 10) * 0.05);
    var strolling = s.free ? 1 - smooth(7, 13, v) : 0, still = s.free ? 1 - smooth(0.3, 2.2, v) : 0;
    if (strolling > 0) this.cad = lerp(this.cad, u * WALK_D / (2 * WALK_A * Math.min(1, 0.35 + u)), strolling);

    // legs keep turning in the air, just slower
    var old = this.phase; this.phase = (this.phase + sdt * this.cad * (air ? 0.4 : 1)) % 1;
    if (!air && !sliding && !this.dead && !(s.free && v < 0.8)) {
      if (this.phase < old) this._contact(0, wheel); else if (old < 0.5 && this.phase >= 0.5) this._contact(1, wheel);
    }

    var x = s.x, y = s.y, pitch = 0, yaw = 0, roll = 0, rate = lerp(20, 90, smooth(0.08, 0.35, this.settle));
    this._run(tg, sprint, menu ? 8 : u);
    if (strolling > 0) mix(tg, this._walk(this.tmp2 = this.tmp2 || pose(), u), strolling);
    if (still > 0) mix(tg, this._stand(), still);
    if (still > 0 && this.menU.value > 0.02) { var am = this.am = this.am || pose(); am.fill(0); am[HY] = 0.965; am[SP] = 0.05; am[NP] = 0.24; am[LS] = -0.05; am[RS] = -0.05; am[LSR] = am[RSR] = 0.30; am[LE] = am[RE] = 0.42; am[LHR] = am[RHR] = 0.13; am[LK] = am[RK] = 0.05; mix(tg, am, smooth(0.05, 0.6, this.menU.value) * still); }        // not a muscle moves
    mix(tg, P.wheel, wheel); if (this.claw > 0.01) mix(tg, P.claw, this.claw * wheel); if (this.lofty > 0.01) mix(tg, P.lofty, this.lofty * wheel);
    if (wheel > 0) { tg[HY] += Math.sin(this.time * 40) * 0.012 * wheel; tg[LSR] += Math.sin(this.time * 31) * 0.05 * wheel; tg[RSR] += Math.cos(this.time * 33) * 0.05 * wheel; }

    if (s.over > 0 && !menu) { // power pose, then a lower and angrier run
      mix(tg, P.fists, clamp(1.4 - this.overT * 5, 0, 1)); tg[HY] -= 0.08; tg[SP] += 0.18; tg[NP] -= 0.15; tg[LSR] += 0.2; tg[RSR] += 0.2;
    }
    var wheelShow = wheel;
    if (this.hover > 0.01 && !air && !sliding) { var hv = this.hover * wheel; mix(tg, P.hover, hv); tg[HY] += Math.sin(this.time * 2.1) * 0.035 * hv; tg[LSR] += Math.sin(this.time * 1.7) * 0.06 * hv; tg[RSR] += Math.sin(this.time * 1.9 + 1) * 0.06 * hv; wheelShow *= 1 - smooth(0.2, 0.7, this.hover); }
    if (air) {
      var k = this.slamK = s.slam ? 1 : clamp(s.jumpT / s.jumpDur, 0, 1), up = smooth(0.0, 0.12, k) * (1 - smooth(0.82, 1, k) * 0.75);
      var pz = this.jumpKind === 0 ? P.hurdle : this.jumpKind === 1 ? P.tuck : P.cork;
      mix(tg, pz, s.slam ? 0.8 : up);
      if (!s.slam) { var sp = smooth(0.08, 0.92, k); if (this.jumpKind === 1) pitch = -2 * PI * sp; else if (this.jumpKind === 2) { roll = 2 * PI * sp * (this.jumps % 2 ? 1 : -1); pitch = -0.6 * Math.sin(k * PI); } }
      wheelShow = wheel * (1 - smooth(0, 0.1, k)) + wheel * smooth(0.9, 1, k); rate = 34;
      if (s.free && s.jumpT > s.jumpDur * 0.9) { mix(tg, P.fall, smooth(0, 0.35, s.jumpT - s.jumpDur * 0.9)); tg[LS] += Math.sin(this.time * 13) * 0.18; tg[RS] += Math.cos(this.time * 12) * 0.18; pitch = 0; roll = 0; rate = 10; }
    } else if (sliding) {
      mix(tg, this.slideKind ? P.power : P.base, 1); wheelShow = 0; rate = 30;
      tg[HY] += Math.sin(this.time * 60) * 0.01; yaw = this.slideKind ? 0.35 : 0;
    }
    // lane change: head, then shoulders, then hips; the outside foot pushes
    if (this.laneT < 0.34) {
      var d = this.laneDir, g = lerp(0.7, 1.1, f);
      tg[NYAW] -= d * 0.6 * bell(this.laneT, 0.22); tg[SYAW] -= d * 0.45 * bell(this.laneT - 0.03, 0.24) * g; tg[HYAW] -= d * 0.4 * bell(this.laneT - 0.06, 0.26) * g;
      roll -= d * 0.42 * g * bell(this.laneT, 0.3); tg[d > 0 ? LHR : RHR] += 0.5 * bell(this.laneT, 0.16); tg[d > 0 ? LSR : RSR] += 0.8 * bell(this.laneT - 0.03, 0.28);
    }
    if (this.nearT < 0.34) { var ns = this.nearSide, nb = bell(this.nearT, 0.34); tg[SYAW] += ns * 0.7 * nb; tg[SR] += ns * 0.45 * nb; tg[ns > 0 ? RSR : LSR] += 1.0 * nb; tg[NYAW] -= ns * 0.5 * nb; }
    if (this.hitT < 0.85 && !this.dead) {
      var hw = 1 - smooth(0.45, 0.85, this.hitT); mix(tg, P.stagger, hw * 0.85); wheelShow *= 1 - hw;
      tg[LS] = lerp(tg[LS], Math.sin(this.time * 19) * 2.4 + 0.6, hw); tg[RS] = lerp(tg[RS], Math.cos(this.time * 19) * 2.4 + 0.6, hw); roll += Math.sin(this.hitT * 17) * 0.24 * hw; tg[HY] += Math.sin(this.hitT * 12) * 0.05 * hw;
    }
    if (s.drift) { mix(tg, s.drift > 0 ? P.drift : P.driftR, Math.min(1, Math.abs(s.drift)) * (air ? 0 : 1)); wheelShow *= 1 - Math.abs(s.drift); rate = Math.max(rate, 24); }
    if (s.wall) { // the legs keep running, the near hand feels along the wall
      var wp = s.wall > 0 ? P.wall : P.wallR; tg[SP] = wp[SP]; tg[NP] = wp[NP]; tg[NR] = wp[NR]; if (s.wall > 0) { tg[LS] = wp[LS]; tg[LSR] = wp[LSR]; tg[LE] = wp[LE]; tg[RSR] = wp[RSR]; } else { tg[RS] = wp[RS]; tg[RSR] = wp[RSR]; tg[RE] = wp[RE]; tg[LSR] = wp[LSR]; } }
    if (still > 0.5 && !air && (s.gl || s.gr)) { // both feet find the ground, whatever the slope
      var gl = clamp(s.gl, -0.3, 0.3), gr = clamp(s.gr, -0.3, 0.3); tg[HY] += Math.min(gl, gr, 0) * still; solve(0.02, tg[HY] - ANKLE - gl); tg[LH] = lerp(tg[LH], ik[0], still); tg[LK] = lerp(tg[LK], ik[1], still); solve(0.02, tg[HY] - ANKLE - gr); tg[RH] = lerp(tg[RH], ik[0], still); tg[RK] = lerp(tg[RK], ik[1], still); }
    if (this.mv && !this.dead) { var M = this.mv; M.t += sdt; var mw = smooth(0, 0.05, M.t) * (1 - smooth(M.d * 0.55, M.d, M.t)); if (M.t >= M.d) this.mv = null; else if (M.k === 'land' ? !air : air) { mix(tg, M.k === 'land' ? P.hero : P[M.k], mw); wheelShow *= 1 - mw; rate = Math.max(rate, 48); if (M.k !== 'land') { roll *= 1 - mw; pitch = pitch * (1 - mw) - (M.k === 'dash' ? 1.05 : 0) * mw; } } }
    if (this.hold > 0) { // frozen stride, one foot over the ground
      var H = this.tmp; H.fill(0); H[HY] = 0.93 - 0.05 * (1 - this.foot); solve(0.46, H[HY] - 0.03 - ANKLE - 0.26 * this.foot); H[LH] = ik[0]; H[LK] = ik[1]; H[LA] = 0.22 - ik[0] + ik[1]; solve(-0.52, H[HY] - 0.62); H[RH] = ik[0]; H[RK] = ik[1]; H[RA] = -0.6;
      H[SP] = 0.42; H[NP] = -0.4; H[SYAW] = 0.42; H[HYAW] = -0.2; H[LS] = -1.2; H[LE] = 1.35; H[RS] = 1.15; H[RE] = 1.55; H[LSR] = H[RSR] = 0.25;
      mix(tg, H, smooth(0, 0.8, this.hold)); rate = 60;
    }
    if (this.plant > 0 && !air && !menu) { mix(tg, P.plant, this.plant); wheelShow *= 1 - this.plant; rate = Math.max(rate, 40 * this.plant); yaw *= 1 - this.plant; } if (this.bow > 0 && still > 0.3 && !air) { tg[NP] += 0.52 * this.bow * (1 - this.plant) * still; tg[SP] += 0.16 * this.bow * (1 - this.plant) * still; tg[NYAW] *= 1 - this.bow; tg[LSR] += 0.12 * this.bow * (1 - this.plant); tg[RSR] += 0.12 * this.bow * (1 - this.plant); if (this.plant < 0.3) rate = Math.min(rate, 5); }       // the head comes up last, and slowly
    if (this.heroT > 0) { this.heroT -= sdt; if (!air && !menu) { mix(tg, P.hero, (1 - smooth(60, 260, v)) * smooth(0, 0.18, this.heroT)); rate = 45; } }
    if (menu) this._idle(tg);
    if (this.dead) { // tumble, bounce, flop, then up again and ready
      this.deadT += rdt; wheelShow = 0; var dt = this.deadT;
      if (dt < 2.1) {
        this.dvy -= 24 * sdt; this.dy += this.dvy * sdt; this.dpitch += this.dspin * sdt; this.droll += this.dspin * 0.18 * sdt;
        var fl = this.bounces > 2 ? 1 : 0;
        if (this.dy < 0) { this.dy = 0; if (this.bounces < 3) { this.dvy = Math.abs(this.dvy) * 0.52; this.dspin *= 0.62; this.bounces++; this.sqV -= 4; if (this.onBounce) this.onBounce(this.bounces); } else { this.dvy = 0; this.dspin *= 0.8; } }
        if (fl) { var rest = Math.round((this.dpitch + PI / 2) / (2 * PI)) * 2 * PI - PI / 2; this.dpitch += (rest - this.dpitch) * Math.min(1, sdt * 14); this.droll *= Math.exp(-sdt * 10); }
        set(tg, []); mix(tg, P.flop, 1); if (!fl) { tg[LS] += Math.sin(dt * 17) * 1.2; tg[RS] += Math.cos(dt * 15) * 1.2; tg[LH] += Math.sin(dt * 13) * 0.9; tg[RH] -= Math.sin(dt * 13) * 0.9; }
        pitch = this.dpitch; roll = this.droll; y = this.dy - 0.74 * fl * Math.min(1, Math.abs(Math.cos(this.dpitch) < 0.5 ? 1 : 0)); this.py = y; rate = 26;
      } else {
        var r = dt - 2.1, back = smooth(0, 0.45, r); this.dpitch = Math.round(this.dpitch / (2 * PI)) * 2 * PI + (this.dpitch - Math.round(this.dpitch / (2 * PI)) * 2 * PI) * Math.exp(-rdt * 9);
        pitch = this.dpitch; this.py *= Math.exp(-rdt * 9); y = this.py; roll = 0; rate = 11;
        set(tg, []); mix(tg, P.sit, 1); mix(tg, P.ready, smooth(0.45, 0.95, r)); this._ready(tg, r - 1, back);
      }
    } else if (opt.end) { set(tg, []); mix(tg, P.ready, 1); this._ready(tg, this.time % 9, 1); }

    var kk = 1 - Math.exp(-rate * (sdt < rdt * 0.3 && this.hold > 0 ? rdt : Math.max(sdt, this.dead ? rdt : 0))), c = this.cur;
    for (i = 0; i < N; i++) c[i] += (tg[i] - c[i]) * kk;

    // squash and stretch: one spring
    var want = air && !s.slam ? 1 + 0.10 * Math.cos(clamp(s.jumpT / s.jumpDur, 0, 1) * PI) : 1; if (s.slam) want = 1.18;
    for (i = 0; i < 2; i++) { this.sqV += ((want - this.sq) * 420 - this.sqV * 24) * sdt * 0.5; this.sq = clamp(this.sq + this.sqV * sdt * 0.5, 0.66, 1.25); }

    var stoop = this.dead ? 1 : clamp(this.sq, 0.6, 1.3);
    this.root.position.set(x, y, 0); this.root.scale.set(1 / Math.sqrt(stoop), stoop, 1 / Math.sqrt(stoop));
    this.piv.rotation.set(pitch, yaw, roll); this.piv.position.y = 1;
    this.hips.position.y = c[HY] - 1; this.hips.rotation.set(-c[HP], c[HYAW], c[HR]);
    this.spine.rotation.set(-c[SP], c[SYAW], c[SR]); this.neck.rotation.set(-c[NP], c[NYAW], c[NR]);
    for (i = 0; i < 2; i++) {
      var sg = i ? 1 : -1, S = i ? RS : LS, Hh = i ? RH : LH;
      this.arm[i].rotation.set(c[S], 0, sg * c[S + 1]); this.fore[i].rotation.x = c[S + 2];
      this.leg[i].rotation.set(c[Hh], 0, sg * c[Hh + 1]); this.shin[i].rotation.x = -c[Hh + 2]; this.ank[i].rotation.x = c[Hh + 3];
    }

    // leg wheel
    this.wheelA += (wheelShow - this.wheelA) * (1 - Math.exp(-rdt * 30)); this.wheelR += sdt * (4.2 + 2.6 * f);
    var wa = this.wheelA, lg = 1 - smooth(0.25, 0.8, wa);
    this.wheelU.value = this.wheelR % 1000; this.wheelO.value = wa;
    for (i = 0; i < 2; i++) {
      this.leg[i].scale.setScalar(Math.max(0.001, lg)); var W = this.wheels[i]; W.g.visible = wa > 0.03;
      W.g.position.y = 0.56 + Math.sin(this.time * 50 + i) * 0.012; W.g.scale.setScalar(0.5 + 0.5 * wa); W.s.rotation.x = -(this.wheelR * 1.05 + i * 0.5) * PI * 0.72;
    }
    this.root.updateMatrixWorld(true);
    this.ank[0].getWorldPosition(this.footPos[0]); this.ank[1].getWorldPosition(this.footPos[1]);
    _a.set(0, 0.63, 0.2); this.spine.localToWorld(_a); this.neckPos.copy(_a); this.hips.getWorldPosition(this.hipPos); _a.set(0, 0.2, 0); this.neck.localToWorld(_a); this.headPos.copy(_a);

    var sh = 1 - clamp(y / 3.2, 0, 0.7); this.shadow.position.x = x; this.shadow.scale.set(sh * (sliding ? 1.5 : 1), sh * (sliding ? 1.7 : 1.1), 1); this.shadow.material.opacity = 0.38 * sh;

    this.smear = Math.max(0, this.smear - sdt * 3.6);
    this._updateGhosts(sdt, Math.max(smooth(L.LIGHT * 0.07, L.LIGHT * 0.12, v) * (1 - this.hold) * (menu || this.dead ? 0 : 1), this.smear * 0.8, this.echo));

    // scarf, always at the same step
    var fl2 = menu || opt.end ? 0.12 : f, len = 1 + 5.0 * Math.pow(fl2, 0.8) + (s.over > 0 ? 0.6 : 0);
    this.sLen += (len - this.sLen) * Math.min(1, rdt * 2);
    this.sAcc = Math.min(this.sAcc + sdt * (1 - 0.86 * this.susp), 0.05);      // after a hard stop the cloth hangs in the air as if it had forgotten to fall

    var wind = this.dead ? Math.max(0, 14 - this.deadT * 16) : opt.end ? 3 : s.wind !== undefined ? s.wind : 15 + 75 * fl2;
    while (this.sAcc >= 1 / 120) { this.sAcc -= 1 / 120; this._stepScarf(1 / 120, this.dead ? 0 : fl2, wind); }
    this._drawScarf(fl2);
  };
  R._contact = function (foot, wheel) { if (this.onStep) this.onStep(foot, wheel); };

  R._idle = function (t) { // small extras while waiting: loosen arms, look back, tug the scarf
    var c = this.time % 11, b;
    if (c > 2 && c < 3.6) { b = bell(c - 2, 1.6); t[LSR] += (0.5 + 0.35 * Math.sin(c * 30)) * b; t[RSR] += (0.5 - 0.35 * Math.sin(c * 30)) * b; t[LE] -= 1.0 * b; t[RE] -= 1.0 * b; t[LS] *= 1 - b; t[RS] *= 1 - b; }
    if (c > 5 && c < 6.8) { b = smooth(5, 5.3, c) * (1 - smooth(6.4, 6.8, c)); t[NYAW] += 0.95 * b; t[SYAW] += 0.3 * b; }
    if (c > 8.2 && c < 9.8) { b = smooth(8.2, 8.5, c) * (1 - smooth(9.4, 9.8, c)); t[LS] = lerp(t[LS], 1.35, b); t[LSR] = lerp(t[LSR], -0.4, b); t[LE] = lerp(t[LE], 2.1 - 0.25 * Math.sin(c * 14), b); t[NP] += 0.2 * b; }
  };
  R._ready = function (t, r, w) { // dust off, then bounce on the spot
    if (r > 0 && r < 1.3) { var b = bell(r, 1.3); t[LS] = lerp(t[LS], 0.35 + 0.3 * Math.sin(r * 26), b); t[LE] = lerp(t[LE], 0.8, b); t[RS] = lerp(t[RS], 0.35 - 0.3 * Math.sin(r * 26), b); t[RE] = lerp(t[RE], 0.8, b); t[SP] += 0.45 * b; t[NP] += 0.35 * b; }
    else if (r >= 1.3) { var q = Math.abs(Math.sin(r * 5)); t[HY] += 0.05 * q - 0.02; t[LK] += 0.2 * (1 - q); t[RK] += 0.2 * (1 - q); t[LH] += 0.1 * (1 - q); t[RH] += 0.1 * (1 - q); }
  };

  OL.Runner = Runner;
})();
