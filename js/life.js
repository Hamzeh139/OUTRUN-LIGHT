/* Outrun Light: life in the streets, and arriving somewhere.

   Every town, Kinetic City and all those on the real Earth, stands on the same grid: a street every 64 metres. That is enough to know where
   everything is, without keeping any of it in memory. A car is a number: which street, which side, which place in the row. The lights turn green
   for the streets north and south, then for those east and west; on green, every car on them drives exactly two blocks and stops at the next
   light. So nobody ever crashes, except into you.

   And when you come to a famous place, it is a moment: the camera swings round, its name fills the sky, and the first time there are fireworks. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, K = OL.kit, part = K.part, box = K.box, cyl = K.cyl;
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function mod(a, n) { return ((a % n) + n) % n; }
  function hash(a, b, c, d) { var h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177) ^ Math.imul(d | 0, 1597334677); h = Math.imul(h ^ (h >>> 13), 1274126177); h = Math.imul(h ^ (h >>> 16), 2246822519); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
  var STREET = 64, CYCLE = 17, STOP = 15.4, PAINT = ['#E9E6DF', '#1B1C22', '#8F969E', '#B4232A', '#2A4C8F', '#F2B632', '#2F6B5A', '#D9D3C4', '#5B6470', '#C8642E'].map(function (c) { return new T.Color(c); });

  /** api: the same object the other modules get. */
  OL.Life = function (api) {
    var me = api.me, land = api.land, scene = api.scene, fx = api.fx, say = api.say, globe = land.globe, self = { cars: 0, folk: 0, show: null }, i;
    function many(g, m, n, moves) { var q = new T.InstancedMesh(g, m, n); q.instanceMatrix.setUsage(T.DynamicDrawUsage); q.frustumCulled = false; q.count = 0; q.visible = false; if (moves) q.userData.moves = 1; scene.add(q); return q; }
    var lit = K.mat({}, false, 0, true), glow = new T.MeshBasicMaterial({ vertexColors: true }); glow.color.setScalar(1);

    // --------------------------------------------------------------------------------------------- what stands and drives there
    function wheel(x, z) { return part(cyl(0.33, 0.33, 0.24, 10), '#15151A', [x, 0.33, z], null, [0, 0, PI / 2]); }
    function cabin(w, y0, y1, z0, z1, in_, c) { return part(K.skin([[[-w, y0, z0], [-w, y0, z1], [w, y0, z1], [w, y0, z0]], [[-w + in_, y1, z0 + in_ * 2.4], [-w + in_, y1, z1 - in_ * 1.7], [w - in_, y1, z1 - in_ * 1.7], [w - in_, y1, z0 + in_ * 2.4]], [[0, y1, 0], [0, y1, 0.1], [0, y1, 0.1], [0, y1, 0]]], true), c); }
    var carG = K.merge([part(box(1.82, 0.52, 4.3), '#FFFFFF', [0, 0.62, 0]), part(box(1.70, 0.20, 4.44), '#26262C', [0, 0.42, 0]), cabin(0.82, 0.88, 1.42, -0.95, 1.55, 0.16, '#1C2530'), part(box(1.42, 0.05, 1.5), '#FFFFFF', [0, 1.44, 0.34]), wheel(-0.86, -1.36), wheel(0.86, -1.36), wheel(-0.86, 1.36), wheel(0.86, 1.36), part(box(1.6, 0.14, 0.04), '#E9EDF2', [0, 0.70, -2.16]), part(box(1.6, 0.12, 0.04), '#7A1218', [0, 0.72, 2.16])]);
    var busG = K.merge([part(box(2.5, 2.5, 10.4), '#FFFFFF', [0, 1.75, 0]), part(box(2.54, 0.95, 9.4), '#1C2530', [0, 2.15, 0.2]), part(box(2.3, 1.2, 0.1), '#1C2530', [0, 2.0, -5.2]), part(box(2.52, 0.3, 10.42), '#26262C', [0, 0.55, 0]), wheel(-1.1, -3.4), wheel(1.1, -3.4), wheel(-1.1, 3.2), wheel(1.1, 3.2)]);
    var MOVE = 120, PARK = 130, cars = many(carG, lit, MOVE + PARK, true), buses = many(busG, lit, 24, true), lampG = K.merge([part(box(0.34, 0.15, 0.06), '#FFF6DC', [-0.62, 0.70, -2.19]), part(box(0.34, 0.15, 0.06), '#FFF6DC', [0.62, 0.70, -2.19]), part(box(0.36, 0.12, 0.06), '#FF2A20', [-0.62, 0.72, 2.19]), part(box(0.36, 0.12, 0.06), '#FF2A20', [0.62, 0.72, 2.19])]), lamps = many(lampG, glow.clone(), MOVE);
    lamps.material.color.setScalar(2.4); for (i = 0; i < MOVE + PARK; i++) cars.setColorAt(i, PAINT[0]); for (i = 0; i < 24; i++) buses.setColorAt(i, PAINT[3]);
    // headlights on the road
    var beam = many(new T.PlaneGeometry(1, 1).rotateX(-PI / 2), new T.ShaderMaterial({ uniforms: { uA: { value: 0 } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }', fragmentShader: 'precision highp float; varying vec2 v; uniform float uA; void main(){ float x=abs(v.x-.5)*2., y=v.y; float w=mix(.35,1.,y); float a=smoothstep(w,w*.2,x)*smoothstep(0.,.10,y)*pow(1.-y,1.5); gl_FragColor=vec4(vec3(1.,.90,.66)*a*uA,1.); }' }), MOVE); beam.renderOrder = -1;
    var TREES = 190, trees = many(land.streetTree, land.leafM, TREES), POSTS = 110, posts = many(K.merge([part(cyl(0.07, 0.11, 6.6, 7), '#2B3238', [0, 3.3, 0]), part(box(0.09, 0.09, 2.3), '#2B3238', [0, 6.5, -1.1]), part(box(0.34, 0.12, 0.75), '#2B3238', [0, 6.5, -2.2])]), lit, POSTS), heads = many(part(box(0.28, 0.07, 0.62), '#FFFFFF', [0, 6.42, -2.2]).g, new T.MeshBasicMaterial({ color: '#FFD9A0' }), POSTS); heads.material.color.multiplyScalar(2.2);
    var SIGNS = 200, signs = many(K.merge([part(cyl(0.06, 0.08, 4.2, 6), '#2B3238', [0, 2.1, 0]), part(box(0.34, 0.98, 0.3), '#14141A', [0, 4.2, 0])]), lit, SIGNS), eyes_ = many(new T.CircleGeometry(0.115, 10).translate(0, 0, -0.17).rotateY(0), new T.MeshBasicMaterial({ side: T.DoubleSide }), SIGNS); for (i = 0; i < SIGNS; i++) eyes_.setColorAt(i, PAINT[0]); var FULL = new T.Color(1, 1, 1), dimmed = false; for (i = 0; i < POSTS; i++) heads.setColorAt(i, FULL);
    var FOLK = 180, folk = null;

    // --------------------------------------------------------------------------------------------- where the streets are
    var C = { x: 0, z: 0, r: 0, id: '' }, hs = new Map(), was = '', gone = {}, time = 0, _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3(1, 1, 1), _c = new T.Color(), pool = [];
    for (i = 0; i < MOVE; i++) { var c0 = { x: 0, z: 0, y: 0, near: false, gone: 0, id: '', town: true }; pool.push(c0); land.cars.push(c0); }
    /** The town around the runner, or null. x, z: the runner's place in it. */
    function here() {
      if (me.trip || me.beyond || (me.w || 0) > 330) return null;
      if (land.id === 'earth') { C.x = land.wrap(me.x); C.z = land.wrap(me.z); C.r = 0; C.id = 'home'; return land.cityM[land.cellAt(me.x, me.z)] > 0.2 || land.cityM[land.cellAt(me.x - Math.sin(me.yaw) * 220, me.z - Math.cos(me.yaw) * 220)] > 0.2 ? C : null; }
      if (land.id !== 'globe' || globe.S > 1.6 || !globe.city || OL.past.grid) return null; var A = globe.age; if (A.ruin > 0.2 || A.fewer > 0.5 || A.gone > 0.02 || A.bake > 0.3 || A.cold > 0.3 || globe.city.of.home) return null;
      var o = globe._fromCity(globe.p); C.x = o.x; C.z = o.z; C.r = globe.city.r * 0.88; C.id = globe.city.of.name; C.open = globe.city.open; return Math.hypot(o.x, o.z) < C.r + 260 ? C : null;
    }
    /** Is there a street here? In town, on land, and clear of the squares round famous places. */
    function street(x, z) { if (land.id === 'earth') return land.cityM[land.cellAt(x, z)] > 0.66; if (x * x + z * z > C.r * C.r) return false; for (var k = 0; k < C.open.length; k++) { var q = C.open[k], dx = x - q.x, dz = z - q.z, r = q.r + 9; if (dx * dx + dz * dz < r * r) return false; } return high(x, z) > 0.7; }
    /** The height of a street, remembered every 6 metres. */
    function high(x, z) {
      if (land.id === 'earth') return land.ground(x, z); var a = Math.floor(x / 6), b = Math.floor(z / 6), fx_ = x / 6 - a, fz = z / 6 - b; function at(i, j) { var k = i * 65536 + j, h = hs.get(k); if (h === undefined) { if (hs.size > 30000) hs.clear(); h = globe.ground(me.x + i * 6 - C.x, me.z + j * 6 - C.z); hs.set(k, h); } return h; }
      return lerp(lerp(at(a, b), at(a + 1, b), fx_), lerp(at(a, b + 1), at(a + 1, b + 1), fx_), fz);
    }
    function put(m, n, x, y, z, ry, sx, sy, sz) { _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(sx || 1, sy || 1, sz || 1)); m.setMatrixAt(n, _m); }
    /** How far the cars on green have come. half: 0 for north and south, half a cycle later for east and west. */
    function driven(half) { var t = time / CYCLE + half, n = Math.floor(t), p = clamp((t - n) / 0.44, 0, 1); return 128 * (n + p * p * (3 - 2 * p)); }
    function green(half) { var t = time / CYCLE + half; return t - Math.floor(t) < 0.40; }

    function traffic(dt) {
      var n = 0, b = 0, l = 0, R = fx.lite < 0.7 ? 150 : 215, dark = land.U.uNight.value, x0 = C.x, z0 = C.z; for (var axis = 0; axis < 2; axis++) {
        var a0 = axis ? z0 : x0, s0 = axis ? x0 : z0, go = driven(axis * 0.5); for (var st = Math.ceil((a0 - R) / STREET); st * STREET < a0 + R; st++) {
          if (land.id === 'earth' && (axis ? st === 2 : st === 0)) continue;                                   // the great roads have their own traffic
          for (var dir = -1; dir <= 1; dir += 2) for (var row = 0; row < 3; row++) {
            var base = dir * go - dir * (STOP + row * 6.6), k0 = Math.ceil((s0 - R - base) / STREET), k1 = Math.floor((s0 + R - base) / STREET); for (var k = k0; k <= k1 && n < MOVE; k++) {
              var h = hash(st * 2 + axis, k, dir, row + 7), much = [0.50, 0.34, 0.18][row]; if (h > much) continue; var s = k * STREET + base, x = axis ? s : st * STREET - dir * 3.5, z = axis ? st * STREET + dir * 3.5 : s; if (!street(x, z)) continue;
              var id = axis + ':' + st + ':' + dir + ':' + row + ':' + k; if (gone[id] > time) continue; var c = pool[n], y = high(x, z), bus = row === 0 && h < 0.045, ry = axis ? (dir > 0 ? -PI / 2 : PI / 2) : (dir > 0 ? PI : 0), X = x - x0, Z = z - z0;
              c.id = id; c.gone = 0; c.x = me.x + X; c.z = me.z + Z; c.y = y; c.near = X * X + Z * Z < 3600; if (bus && b < 24) { put(buses, b, X, y, Z, ry); buses.setColorAt(b++, PAINT[Math.floor(h * 1000) % 2 ? 3 : 4]); } else { put(cars, n - b, X, y, Z, ry); cars.setColorAt(n - b, PAINT[Math.floor(h / much * 997) % PAINT.length]); if (dark > 0.2) { put(lamps, l, X, y, Z, ry); put(beam, l++, X - Math.sin(ry) * 9.4, y + 0.07, Z - Math.cos(ry) * 9.4, ry, 5.2, 1, 14); } } n++;
            }
          }
        }
      }
      for (var q = n; q < MOVE; q++) { pool[q].near = false; } self.cars = n; buses.count = b; lamps.count = beam.count = l; beam.material.uniforms.uA.value = 0.34 * smooth(0.2, 0.7, dark); return n - b;
    }
    // what was hit stays away for a while: roam.js marks the car, and here it is written down
    function smashed() { for (var q = 0; q < MOVE; q++) { var c = pool[q]; if (c.gone > 0 && c.id) { gone[c.id] = time + 40; c.gone = 0; c.near = false; } } }

    /** Everything that only stands there: worked out again when you enter another block. */
    var key = '', still = { cars: [], first: 0 };
    function furniture() {
      var bx = Math.floor(C.x / STREET), bz = Math.floor(C.z / STREET), now = C.id + bx + ',' + bz + ',' + fx.lite + ',' + Math.round((globe.age.sea || 0)); if (now === key) return; key = now; still.x = C.x; still.z = C.z; var P = [], t = 0, p = 0, g = 0, R = fx.lite < 0.7 ? 2 : 3;
      for (var axis = 0; axis < 2; axis++) for (var st = -R; st <= R + 1; st++) for (var k = -R; k <= R; k++) {
        var line = ((axis ? bz : bx) + st), block = ((axis ? bx : bz) + k), a = line * STREET, main = land.id === 'earth' && (axis ? line === 2 : line === 0), side, s, h; if (main) continue;
        for (side = -1; side <= 1; side += 2) {
          for (s = 20; s <= 44; s += 12) { h = hash(line * 2 + axis, block, side, s); var u = block * STREET + s, x = axis ? u : a + side * 10.1, z = axis ? a + side * 10.1 : u; if (h < 0.62 && t < TREES && street(x, z)) { put(trees, t++, x - C.x, high(x, z) - 0.05, z - C.z, h * 40, 0.62 + 0.5 * hash(block, line, s, side), 0.62 + 0.5 * h, 0.62 + 0.5 * hash(line, s, block, side)); } }
          for (s = 8; s <= 40; s += 32) { u = block * STREET + s; x = axis ? u : a + side * 8.5; z = axis ? a + side * 8.5 : u; if (p < POSTS && street(x, z)) { put(posts, p, x - C.x, high(x, z), z - C.z, axis ? (side > 0 ? 0 : PI) : (side > 0 ? PI / 2 : -PI / 2)); put(heads, p++, x - C.x, high(x, z), z - C.z, axis ? (side > 0 ? 0 : PI) : (side > 0 ? PI / 2 : -PI / 2)); } }
          for (s = 19; s <= 45; s += 6.5) { h = hash(line * 2 + axis, block * 100 + s | 0, side, 5); if (h > 0.34 || P.length >= PARK) continue; u = block * STREET + s; x = axis ? u : a + side * 6.35; z = axis ? a + side * 6.35 : u; if (street(x, z)) P.push([x, high(x, z), z, axis ? (side > 0 ? -PI / 2 : PI / 2) : (side > 0 ? 0 : PI), Math.floor(h * 9973) % PAINT.length]); }
        }
        // the lights: one for each way into a crossing
        if (!axis) { var cz = block * STREET; if (land.id === 'earth' && block === 2) continue; for (var w = 0; w < 4 && g < SIGNS; w++) { var ns = w < 2, d = w % 2 ? 1 : -1; x = a + (ns ? -d * 8.4 : -d * 12.6); z = cz + (ns ? -d * 12.6 : d * 8.4); if (!street(x, z)) continue; signs.userData.at = signs.userData.at || []; signs.userData.at[g] = ns ? 0 : 1; put(signs, g, x - C.x, high(x, z), z - C.z, ns ? (d > 0 ? 0 : PI) : (d > 0 ? PI / 2 : -PI / 2)); g++; } }
      }
      still.cars = P; trees.count = t; posts.count = heads.count = p; signs.count = g; [trees, posts, heads, signs].forEach(function (m) { m.instanceMatrix.needsUpdate = true; m.visible = m.count > 0; }); shown = -1;
    }
    var shown = -1;
    function lights() { // which lamp is lit, on every signal
      var ns = green(0) ? 2 : (time / CYCLE % 1) < 0.46 ? 1 : 0, ew = green(0.5) ? 2 : ((time / CYCLE + 0.5) % 1) < 0.46 ? 1 : 0, now = ns * 3 + ew; if (now === shown) return; shown = now; var at = signs.userData.at || [], e = signs.instanceMatrix.array, o = eyes_.instanceMatrix.array;
      for (var n = 0; n < signs.count; n++) { var s = at[n] ? ew : ns; for (var j = 0; j < 16; j++) o[n * 16 + j] = e[n * 16 + j]; o[n * 16 + 13] += 4.2 + (1 - s) * 0.30; eyes_.setColorAt(n, _c.set(s === 2 ? '#1BFF6A' : s === 1 ? '#FFB020' : '#FF2A1E').multiplyScalar(1.9)); } eyes_.count = signs.count; eyes_.instanceMatrix.needsUpdate = true; eyes_.instanceColor.needsUpdate = true;
    }

    /** Something powerful goes by, or stands there: the lamps near it stutter and sink. k: 0 to 1. Never all at once, and never faster than three times a second. */
    function falter(k) {
      if (k < 0.02 && !dimmed) return; dimmed = k >= 0.02; var e = heads.instanceMatrix.array, ox = heads.position.x, oz = heads.position.z, R = 16 + 62 * k, n = heads.count, low = 1, lit_ = 0; for (var h = 0; h < n; h++) {
        var d = Math.hypot(e[h * 16 + 12] + ox, e[h * 16 + 14] + oz), near = clamp(1 - d / R, 0, 1), b = 1; if (dimmed && near > 0) { near = Math.min(1, near * 2.2) * Math.min(1, k * 1.5); var beat = hash(Math.floor(time * 5.5 + h * 0.37), h, 3, 1); b = 1 - near * (0.45 + 0.5 * smooth(0.35, 0.65, beat)); } if (b < 0.9) lit_++; low = Math.min(low, b); heads.setColorAt(h, _c.setScalar(b)); } heads.instanceColor.needsUpdate = true; self.dimmed = lit_; self.low = low;
    }
    self.dimmed = 0; self.low = 1;

    /** People on the pavements of the real Earth. (Kinetic City's own are in js/play.js.) They jump out of the way, and cheer. */
    function people() {
      if (!folk) { var men = api.play().folk; if (!men) return; folk = men.map(function (m) { var q = many(m.geometry, m.material, FOLK, true); return q; }); for (i = 0; i < FOLK; i++) folk[0].setColorAt(i, _c.setHSL(hash(i, 3, 1, 1), 0.25 + 0.5 * hash(i, 4, 1, 1), 0.35 + 0.4 * hash(i, 5, 1, 1))); }
      var n = 0; if (land.id === 'globe') { var N = globe.city.n, ci = Math.floor(C.x / STREET + N / 2), cj = Math.floor(C.z / STREET + N / 2), R = fx.lite < 0.7 ? 2 : 3;
        for (var b = -R; b <= R; b++) for (var a = -R; a <= R; a++) { var B = globe._block(ci + a, cj + b); if (!B) continue; var X0 = B.x - C.x, Z0 = B.z - C.z, y0 = B.base + 3; for (var h = 0; h < 5 && n < FOLK; h++) {
          var sd = Math.floor(hash(ci + a, cj + b, h, 9) * 1e6), dir = sd % 2 ? 1 : -1, s = mod(time * (1.0 + (sd % 7) * 0.13) * dir + sd * 0.37, 184), e = Math.floor(s / 46), o = s % 46 - 23, w = 22.6, x = e === 0 ? o : e === 1 ? w : e === 2 ? -o : -w, z = e === 0 ? -w : e === 1 ? o : e === 2 ? w : -o, ry = (e === 0 ? -PI / 2 : e === 1 ? PI : e === 2 ? PI / 2 : 0) + (dir < 0 ? PI : 0), X = X0 + x, Z = Z0 + z, D = Math.hypot(X, Z), sc = (me.v > 60 && D < 34) || (self.show && self.show.t < 9) ? 1 : 0;
          var y = high(B.x + x, B.z + z) + (sc ? Math.abs(Math.sin(time * 9 + sd)) * 0.55 : Math.abs(Math.sin(time * 7 + sd)) * 0.05); if (sc) ry = Math.atan2(-X, -Z) + PI; else { var aw = api.power ? api.power.awe : 0; if (aw > 0.25 && D < 10 + 16 * aw) { ry = Math.atan2(X, Z); var give = clamp((12 - D) * 0.35, 0, 2.6) * aw / (D || 1); X += X * give; Z += Z * give; self.awed = (self.awed || 0) + 1; } } if (y0 < -50 || (D < 9 && Math.hypot(X - api.camera.position.x, Z - api.camera.position.z) < 2.4)) continue; put(folk[0], n, X, y, Z, ry); folk[1].setMatrixAt(n, _m); n++; } } }
      self.folk = n; folk.forEach(function (m) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; });
    }

    // ---------------------------------------------------------------------------------------------------- arriving
    var rockets = [], COL = [[[3.4, 1.0, 0.5], [3.6, 2.6, 1.0]], [[0.7, 1.7, 3.8], [2.6, 3.0, 3.8]], [[3.6, 0.5, 1.5], [3.4, 2.0, 2.8]], [[0.7, 3.2, 1.3], [2.9, 3.6, 1.8]], [[3.6, 2.7, 0.8], [3.8, 3.6, 2.8]], [[2.1, 0.8, 3.6], [3.0, 2.2, 3.8]]];
    /** You have come to a famous place. first: never seen before. */
    self.arrive = function (w, first) {
      if (self.show && self.show.w === w && self.show.t < 60) return; var at = globe._flat(w.d), town = globe.city && Math.hypot(at.x, at.z) < 9000 ? globe.city.of.name : ''; self.show = { w: w, t: 0, x: at.x, z: at.z, first: first, n: 0, next: 1.4, shot: null };
      api.title(w.name, 1, (town && town !== w.name && w.name.indexOf(town) < 0 ? town : '') + (w.tall > 20 && !w.land ? (town && w.name.indexOf(town) < 0 ? ', ' : '') + Math.round(w.tall) + ' m' : '')); say('landmark', { first: first }); api.epic.busy = Math.max(api.epic.busy, 4.2);
      if (me.v < 60) { self.show.shot = { dist: 14, pitch: -0.10, yaw: 0.62, fov: 76, eye: 1.7, in: 0.7, hold: 3.6, out: 1.6 }; api.epic.shot(self.show.shot); }
    };
    function burst(x, y, z, big) {
      var c = COL[Math.floor(Math.random() * COL.length)], n = Math.round((big ? 90 : 62) * fx.lite), v = rnd(62, 84) * (big ? 1.35 : 1), kind = Math.random(); for (var i = 0; i < n; i++) { var u = Math.random() * 2 - 1, a = Math.random() * 2 * PI, r = Math.sqrt(1 - u * u), s = kind < 0.35 ? v : v * rnd(0.55, 1); api.puff(me.x + x, y, me.z + z, Math.cos(a) * r * s, u * s + 5, Math.sin(a) * r * s, rnd(1.5, 2.9), rnd(1.0, 2.0) * (big ? 1.5 : 1), c[i % 2], 0.95, 8, 1, 1.4); }
      var far = Math.hypot(x, z); api.later(function () { say('firework', { far: far, pan: clamp((x * Math.cos(me.yaw) - z * Math.sin(me.yaw)) / (far || 1), -1, 1), big: big }); }, far / 343 * 1000);
    }
    function celebrate(dt, mx, mz) {
      var s = self.show; if (!s) return; s.t += dt; s.x -= mx; s.z -= mz; if (s.shot) { var k = smooth(0.2, 4.6, s.t); s.shot.yaw = lerp(0.62, 0, k); s.shot.dist = lerp(14, 7, k); s.shot.pitch = -Math.asin(clamp(1.25 / s.shot.dist, 0, 0.4)) * (1 - 0.7 * k); if (me.accel || me.v > 60) { api.epic.cut(0.5); s.shot = null; } else if (s.t > 6) s.shot = null; }
      if (s.first && s.t < 12 && land.id === 'globe' && globe.S < 1.4) { s.next -= dt; if (s.next <= 0 && s.n < 19) { s.n++; s.next = s.n > 13 ? 0.15 : rnd(0.30, 0.75); var d = Math.hypot(s.x, s.z), a = Math.atan2(s.x, s.z), D = clamp(d, 90, 240), h = clamp(s.w.tall * 0.8, 58, D * 0.62), W = D * 0.62, o = rnd(-1, 1) * W; rockets.push({ x: Math.sin(a) * D + Math.cos(a) * o, z: Math.cos(a) * D - Math.sin(a) * o, y: Math.max(0, me.y), top: Math.max(0, me.y) + h * rnd(0.75, 1.15), t: 0, big: s.n > 13 }); } }
      for (var i = rockets.length - 1; i >= 0; i--) { var q = rockets[i]; q.t += dt; q.x -= mx; q.z -= mz; var f = Math.min(1, q.t / 1.05), y = lerp(q.y, q.top, 1 - (1 - f) * (1 - f)); if (Math.random() < 0.9) api.puff(me.x + q.x + rnd(-0.4, 0.4), y, me.z + q.z + rnd(-0.4, 0.4), rnd(-1, 1), -8, rnd(-1, 1), 0.6, 0.9, [3.2, 2.2, 1.0], 0.9, 2, 1, 0.5); if (f >= 1) { burst(q.x, y, q.z, q.big); rockets.splice(i, 1); } }
      if (s.t > 60 || land.id !== 'globe') { self.show = null; rockets.length = 0; }
    }
    /** Night comes early for a show, so that the town and the landmark light up under it. */
    function dusk(dt) { var s = self.show, want = s && s.first && s.t < 13 && !me.trip && me.v < 2500 ? 1 : 0; land.dusk = (land.dusk || 0) + (want - (land.dusk || 0)) * (1 - Math.exp(-dt * (want ? 1.5 : 0.7))); if (!want && land.dusk < 0.004) land.dusk = 0; }

    // ------------------------------------------------------------------------------------------------------ every frame
    var all = [cars, buses, lamps, beam, trees, posts, heads, signs, eyes_], honk = 0;
    self.frame = function (dt, sdt, mx, mz, run) {
      time += sdt; if (time > 1e5) { time = 0; gone = {}; } smashed(); celebrate(dt, mx, mz); dusk(dt); var c = here(), i; if (!c) { if (was) { was = ''; key = ''; self.cars = self.folk = 0; all.forEach(function (m) { m.visible = false; }); if (folk) folk.forEach(function (m) { m.visible = false; }); for (i = 0; i < MOVE; i++) pool[i].near = false; } return; }
      if (was !== c.id) { was = c.id; key = ''; hs.clear(); gone = {}; }
      furniture(); lights(); var n = traffic(dt), P = still.cars; for (i = 0; i < P.length; i++) { var q = P[i]; put(cars, n + i, q[0] - C.x, q[1], q[2] - C.z, q[3]); cars.setColorAt(n + i, PAINT[q[4]]); } cars.count = n + P.length;
      var dx = still.x - C.x, dz = still.z - C.z; [trees, posts, heads, signs, eyes_].forEach(function (m) { m.position.set(dx, 0, dz); }); heads.visible = posts.count > 0 && land.U.uNight.value > 0.18; eyes_.visible = signs.count > 0; [cars, buses, lamps, beam].forEach(function (m) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }); falter(api.power && run ? api.power.awe : 0); people();
      // a near miss gets you the horn
      honk -= dt; if (honk <= 0 && run && me.v > 25 && !me.air) for (i = 0; i < MOVE; i++) { var h = pool[i]; if (!h.near) continue; var d = Math.hypot(land.wrap(h.x - me.x), land.wrap(h.z - me.z)); if (d < 6.5 && d > 2.8) { honk = rnd(1.2, 3); say('honk', { pan: clamp((h.x - me.x) * Math.cos(me.yaw) - (h.z - me.z) * Math.sin(me.yaw), -1, 1) }); break; } }
    };
    self.cold = all; self.pool = pool; self.time = function (t) { if (t !== undefined) time = t; return time; }; self.driven = driven;
    return self;
  };
})();
