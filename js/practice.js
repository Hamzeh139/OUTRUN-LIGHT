/* Outrun Light: the practice route, on the quiet west coast of Kinetic Island. A vault, a bend, a low bar, paired walls,
   a gap between two roofs, a ramp and a way out over the water. It only stands while you practise, so the island stays as it was. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE, N = OL.motion;
  if (!T) return;
  var K = OL.kit, clamp = L.clamp, PI = Math.PI, part = K.part;
  // The first leg runs north from A, the second west from the corner B. Distances in metres along each leg.
  var AX = -1560, AZ = -430, BZ = -620, FLOOR = 3.5, ROOF = 14, CELL = 1e6;
  var BOXES = [ // along the second leg: from, to, side from, side to, height
    [125, 172, 7, 13, 20], [125, 172, -13, -7, 20], [178, 218, -13, 13, ROOF], [236, 258, -13, 13, ROOF]
  ], RAMP = [258, 332, 9], BAR = [84, 86.4, 12, 1.25, 2.6], VAULT = { x: AX, z: AZ - 90, dx: 0, dz: -1, len: 56 };
  var STEPS = [ // a gate on the second leg: distance, lowest height above the floor, what to do
    { a: 34, low: -9, name: 'The bend', act: 'drift' }, { a: 100, low: -9, name: 'The low bar', act: 'slide' }, { a: 150, low: -9, name: 'Between the walls', act: 'kick' },
    { a: 200, low: 8, name: 'Up on the roof', act: 'roof' }, { a: 247, low: 8, name: 'The gap', act: 'dash' }, { a: 344, low: -9, name: 'The ramp', act: 'land' }, { a: 440, low: -99, name: 'Out over the water', act: 'water' }
  ];

  OL.Practice = function (api) {
    var me = api.me, land = api.land, S = { on: false, k: 0, t: 0, done: false, best: null }, scene = api.scene, group = null, nextG, afterG, last = { x: 0, z: 0 }, want = false, wrap = land.wrap, $ = function (id) { return document.getElementById(id); }, text = {};
    function put(id, s) { if (text[id] !== s) { text[id] = s; $(id).textContent = s; } }
    function legX(a) { return AX - a; }
    S.steps = STEPS; S.start = { world: 'earth', x: AX, z: AZ, yaw: 0, name: 'Practice route' };

    // ------------------------------------------------------------------------- what the land has to know about it
    var extra = {
      vault: VAULT,
      probe: function (x, z, out) {
        var a = -wrap(x - AX), b = -wrap(z - BZ), i, B; if (a < 80 || a > 340 || b < -14 || b > 14) return;
        for (i = 0; i < BOXES.length; i++) { B = BOXES[i]; if (a > B[0] && a < B[1] && b > B[2] && b < B[3]) { out.kind = 1; out.cell = CELL + i; out.g = FLOOR + B[4]; return; } }
        if (a >= RAMP[0] && a < RAMP[1] && Math.abs(b) < RAMP[2]) { var g = FLOOR + ROOF * (1 - (a - RAMP[0]) / (RAMP[1] - RAMP[0])); if (g > out.g) { out.kind = 2; out.along = 0; out.g = g; } }
      },
      slip: function (x, z, k, step, out) { var B = BOXES[k - CELL], a = -wrap(x - AX), b = -wrap(z - BZ), d = [a - B[0], B[1] - a, b - B[2], B[3] - b], i = d.indexOf(Math.min.apply(0, d)), s = Math.min(step, d[i] + 0.5); out.x = i === 0 ? s : i === 1 ? -s : 0; out.z = i === 2 ? s : i === 3 ? -s : 0; return out; },
      slope: function (x, z, dx, dz, y) { var a = -wrap(x - AX), b = Math.abs(wrap(z - BZ)); return a > RAMP[0] && a < RAMP[1] && b < RAMP[2] ? dx * ROOF / (RAMP[1] - RAMP[0]) : a > 170 && a <= RAMP[0] && b < 13 && y > FLOOR + 9 ? 0 : null; },
      bar: function (x, z, y) { var a = -wrap(x - AX); return a > BAR[0] && a < BAR[1] && Math.abs(wrap(z - BZ)) < BAR[2] && y < FLOOR + BAR[4] - 0.3 && y > FLOOR - 2; },
      low: function (x, z, y) { var a = -wrap(x - AX); return a > BAR[0] - 0.4 && a < BAR[1] + 0.4 && Math.abs(wrap(z - BZ)) < BAR[2] && y < FLOOR + BAR[4] - 0.3; }
    };

    // ------------------------------------------------------------------------------------------------ what you see
    function build() {
      var s = [], i, B, c = ['#FFF4DC', '#FFF4DC', '#2FB6BE', '#FFC814'], y, x, j; group = new T.Group();
      function add(w, h, d, col, px, py, pz, rx, ry, rz) { s.push(part(K.box(w, h, d), col, [px, py, pz], null, [rx || 0, ry || 0, rz || 0])); }
      for (i = 0; i < BOXES.length; i++) {
        B = BOXES[i]; var w = B[1] - B[0], d = B[3] - B[2], mx = -(B[0] + B[1]) / 2, mz = -(B[2] + B[3]) / 2; add(w, B[4] + 2, d, c[i], mx, B[4] / 2 - 1, mz); add(w + 0.5, 0.7, d + 0.5, '#14121C', mx, B[4] - 0.4, mz); add(w - 0.4, 0.1, d - 0.4, '#FFF4DC', mx, B[4] - 0.03, mz); if (i > 1) for (j = 0; j < 4; j++) { add(0.9, 0.1, d - 3, '#E5202B', -(B[1] - 1.2 - j * 2.2), B[4] + 0.02, 0); }
        for (y = 4; y < B[4] - 2; y += 4) add(w + 0.12, 0.5, d + 0.12, i < 2 ? '#E5202B' : '#14121C', mx, y, mz);
      }
      var len = RAMP[1] - RAMP[0], tilt = Math.atan2(ROOF, len), n = 9; add(Math.hypot(len, ROOF), 0.8, RAMP[2] * 2, '#FF7A12', -(RAMP[0] + RAMP[1]) / 2, ROOF / 2 - 0.42, 0, 0, 0, tilt);
      for (i = 0; i < n; i++) { x = (i + 0.5) / n; add(1.1, 0.12, RAMP[2] * 2 - 2, '#FFF4DC', -(RAMP[0] + len * x), ROOF * (1 - x) + 0.04, 0, 0, 0, tilt); }
      for (i = 1; i < 4; i++) { x = i / 4; add(1.2, ROOF * (1 - x), RAMP[2] * 1.6, '#14121C', -(RAMP[0] + len * x), ROOF * (1 - x) / 2 - 0.9, 0); }
      add(BAR[1] - BAR[0], BAR[4] - BAR[3], BAR[2] * 2, '#E5202B', -(BAR[0] + BAR[1]) / 2, (BAR[4] + BAR[3]) / 2, 0); for (i = -5; i <= 5; i += 2) add(BAR[1] - BAR[0] + 0.1, BAR[4] - BAR[3] + 0.1, 1.1, '#FFF4DC', -(BAR[0] + BAR[1]) / 2, (BAR[4] + BAR[3]) / 2, i * 2.1); [-1, 1].forEach(function (q) { add(1.4, BAR[4] + 0.6, 1, '#14121C', -(BAR[0] + BAR[1]) / 2, BAR[4] / 2, q * (BAR[2] + 0.5)); });
      for (i = 0; i < 6; i++) add(5, 0.1, 1.1, i % 2 ? '#FFC814' : '#E5202B', -8 - i * 2.2 - 2, 0.75 - i * 0.12, 9.5, 0, 0.5, 0);
      var m = new T.Mesh(K.merge(s), K.mat({})); m.position.set(0, FLOOR, 0); group.add(m); m.frustumCulled = false;
      // the vault: open hoops and rails, so the runner on the ceiling can be seen from outside
      var v = [], Q = 26, u, p, q; for (j = 0; j <= 8; j++) for (i = 0; i < Q; i++) { u = (i / Q * 2 - 1) * N.ROUND; p = N.vault(u); q = N.vault(u + 2 * N.ROUND / Q); if (p.y < 0.3 && q.y < 0.3) continue; v.push(part(K.box(Math.hypot(q.x - p.x, q.y - p.y) + 0.12, 0.35, 0.9), j % 2 ? '#FFF4DC' : '#E5202B', [(p.x + q.x) / 2 + Math.sin(p.roll) * 0.3, (p.y + q.y) / 2 - Math.cos(p.roll) * 0.3, -j * VAULT.len / 8], null, [0, 0, Math.atan2(q.y - p.y, q.x - p.x)])); }
      for (i = -8; i <= 8; i++) { u = i / 8 * N.ROUND * 0.999; p = N.vault(u); if (p.y > 0.3) v.push(part(K.box(0.22, 0.22, VAULT.len), i % 4 ? '#4B3A66' : '#FFC814', [p.x + Math.sin(p.roll) * 0.22, p.y - Math.cos(p.roll) * 0.22, -VAULT.len / 2], null, [0, 0, p.roll])); }
      var h = new T.Mesh(K.merge(v), m.material); h.position.set(0, (land.ground(VAULT.x, VAULT.z) + land.ground(VAULT.x, VAULT.z - VAULT.len)) / 2, VAULT.z - BZ); h.rotation.x = Math.atan2(land.ground(VAULT.x, VAULT.z - VAULT.len) - land.ground(VAULT.x, VAULT.z), VAULT.len); h.frustumCulled = false; group.add(h);
      var g = api.play().gate; nextG = new T.Mesh(g.geo, g.next); afterG = new T.Mesh(g.geo, g.idle); [nextG, afterG].forEach(function (o) { o.frustumCulled = false; group.add(o); }); scene.add(group);
    }
    function setGate(m, k) { var s = STEPS[k]; m.visible = !!s; if (!s) return; m.position.set(-s.a, Math.max(s.low > 0 ? FLOOR + ROOF : land.ground(legX(s.a), BZ), 0) - 0.2, 0); m.rotation.y = PI / 2; }
    function clearTrees() { var q = {}, a, b; function at(x, z) { var t = land.touch(x, z, 7, q); if (t) land.breakAt(q.k); } for (a = 0; a <= 210; a += 8) for (b = -16; b <= 16; b += 8) at(AX + b, AZ - a); for (a = -10; a <= 380; a += 8) for (b = -16; b <= 16; b += 8) at(AX - a, BZ + b); }

    /** From the menu, or at once with the restart key. */
    S.begin = function () { if (me.trip || me.lb || me.star) return; want = true; if (land.id === 'earth') place(); else { api.visit(S.start); } };
    function place() {
      want = false; if (!group) build(); land.extra = extra; clearTrees(); api.visit(S.start); S.on = true; S.k = 0; S.t = 0; S.done = false; S.did = {}; last.x = me.x; last.z = me.z; me.wasGo = false; api.mo.reset(); group.visible = true; $('race').classList.add('on'); document.getElementById('game').classList.add('drill'); text = {}; say_(); api.label('');
    }
    S.again = function () { if (S.on) { api.say('ui', { kind: 'select' }); place(); } };
    S.leave = function () { want = false; if (!S.on) return; S.on = false; land.extra = null; group.visible = false; api.mo.reset(); if (me.climb) { me.climb = false; me.air = true; } $('race').classList.remove('on'); $('arrow').style.opacity = 0; document.getElementById('game').classList.remove('drill'); };
    function tip(act) {
      var k = api.keyFor; return act === 'drift' ? k('brake') + ' and steer left to drift' : act === 'slide' ? k('act') + ' to slide under, or jump it' : act === 'kick' ? 'Run at a wall, then ' + k('jump') + ' to kick off' : act === 'roof' ? 'Run straight up the wall' : act === 'dash' ? 'Jump, then ' + k('act') + ' to dash across' : act === 'land' ? k('act') + ' just before you land' : 'Stay above 48 km/h';
    }
    function say_() { var s = STEPS[S.k]; put('raceName', S.done ? 'Route complete' : s.name); put('raceGate', S.done ? api.keyFor('again') + ' to run it again' : tip(s.act)); }
    api.mo.onMove = function (k) { if (S.on) S.did[k] = 1; if (api.moved) api.moved(k); };

    S.frame = function (dt, run) {
      if (want && land.id === 'earth' && !me.trip && run) place(); if (!S.on) return; if (me.trip || land.id !== 'earth' || api.play().race()) { S.leave(); return; }
      group.position.set(wrap(AX - me.x), 0, wrap(BZ - me.z)); var x = wrap(me.x - last.x), z = wrap(me.z - last.z), t0 = 0; if (Math.abs(x) + Math.abs(z) > Math.max(700, me.w * 0.1)) x = z = 0;
      if (Math.hypot(wrap(me.x - AX + 200), wrap(me.z - BZ)) > 900) { S.leave(); return; }
      if (run && !S.done && (S.t > 0 || me.v > 1)) S.t += dt;
      while (run && !S.done) { // every gate of this step, in order
        var s = STEPS[S.k], t = N.sweep(wrap(last.x - legX(s.a)), wrap(last.z - BZ), x, z, 10); if (t < 0 || (t < t0 && N.sweep(wrap(last.x + x - legX(s.a)), wrap(last.z + z - BZ), 0, 0, 10) < 0) || me.y < FLOOR + s.low || me.y > 90) break;
        t0 = t; S.k++; api.sparkle(wrap(legX(s.a) - me.x), me.y + 1, wrap(BZ - me.z)); if (S.k >= STEPS.length) finish(); else { api.say('gate', { n: S.k }); say_(); }
      }
      last.x = me.x; last.z = me.z; put('raceTime', S.t.toFixed(2) + ' s'); setGate(nextG, S.done ? 99 : S.k); setGate(afterG, S.done ? 99 : S.k + 1);
      if (S.done) { $('arrow').style.opacity = 0; return; } s = STEPS[S.k]; if (S.k === 0 && wrap(me.z - BZ) > 45) t = { x: AX, z: BZ }; else t = { x: legX(s.a), z: BZ }; var a = Math.atan2(-wrap(t.x - me.x), -wrap(t.z - me.z)) - api.cam.yaw; a -= 2 * PI * Math.round(a / (2 * PI)); $('arrow').style.opacity = Math.abs(a) > 0.35 ? 1 : 0; $('arrow').style.transform = 'translate(-50%,0) rotate(' + (-a * 180 / PI).toFixed(0) + 'deg)';
    };
    function finish() { S.done = true; var P = api.play(), t = Math.round(S.t * 100) / 100, best = !P.save.practice || t < P.save.practice; if (best) { P.save.practice = t; P.keep(); } api.toast(best ? 'Practice, a new best' : 'Practice route', t.toFixed(2) + ' s', best ? '' : 'Best ' + P.save.practice.toFixed(2) + ' s'); api.say('medal', { m: best ? 0 : 1 }); say_(); }
    return S;
  };
})();
