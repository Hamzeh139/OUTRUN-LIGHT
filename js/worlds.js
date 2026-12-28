/* Outrun Light: the worlds. What makes each one itself: its land, sky, gravity, escape speed and landmarks. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth;
  function C3(h) { return new T.Color(h); }
  function day(rows) { return rows.map(function (r) { return [r[0], C3(r[1]), C3(r[2]), C3(r[3]), C3(r[4])]; }); }
  function mixc(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

  /** Empty arrays for a world with no city, roads or water. */
  function blank() { var k = OL.landKit, n = k.N * k.N, b = k.BN * k.BN; return { H: new Float32Array(n), C: new Uint8Array(n * 4), B: new Uint8Array(n), bh: new Float32Array(b), bw: new Float32Array(b), bd: new Float32Array(b), bc: new Uint8Array(b), bb: new Float32Array(b), ramp: new Uint8Array(b), sk: new Uint8Array(n), sx: new Float32Array(n), sz: new Float32Array(n), ss: new Float32Array(n), cityM: new Float32Array(n) }; }
  /** Press a crater into the land: a bowl, a raised rim, and a central peak if it is big. */
  function crater(H, cx, cz, r, peak) {
    var k = OL.landKit, N = k.N, R = Math.ceil(r * 1.4 / k.CELL), ci = Math.round(k.mod(cx, k.SIZE) / k.CELL), cj = Math.round(k.mod(cz, k.SIZE) / k.CELL), deep = r * 0.24, rim = r * 0.085;
    for (var b = -R; b <= R; b++) for (var a = -R; a <= R; a++) {
      var d = Math.sqrt(a * a + b * b) * k.CELL / r; if (d > 1.38) continue; var i = k.mod(cj + b, N) * N + k.mod(ci + a, N);
      H[i] += d < 1 ? (d * d - 1) * deep + rim * smooth(0.65, 1, d) : rim * (1 - smooth(1, 1.38, d)); if (peak && d < 0.3) H[i] += r * 0.17 * Math.pow(1 - d / 0.3, 1.4);
    }
  }
  function steep(H, i, j, N, cell) { var h = H[j * N + i]; return Math.max(Math.abs(H[j * N + (i + 1) % N] - h), Math.abs(H[((j + 1) % N) * N + i] - h), Math.abs(H[j * N + (i + N - 1) % N] - h)) / cell; }
  function paint(o, k, c) { o.C[k * 4] = c[0]; o.C[k * 4 + 1] = c[1]; o.C[k * 4 + 2] = c[2]; }
  function rocks(o, k, r, chance, big) { var a = r(), b = r(), c = r(), d = r(); o.sx[k] = (b - 0.5) * 11; o.sz[k] = (c - 0.5) * 11; o.ss[k] = 0.6 + d * d * big; o.sk[k] = a < chance ? 3 : 0; }

  function makeMoon() {
    var k = OL.landKit, N = k.N, o = blank(), H = o.H, n1 = k.noise(71, 12), n2 = k.noise(72, 40), n3 = k.noise(73, 128), r = L.rng(74), i, j, q, x, z;
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) { x = i * k.CELL; z = j * k.CELL; H[j * N + i] = 150 + 90 * (n1(x, z) - 0.5) + 16 * (n2(x, z) - 0.5) + 2.2 * n3(x, z); }
    crater(H, 1900, -1500, 820, true); for (q = 0; q < 95; q++) { var s = Math.pow(r(), 2.6), cx = k.wrap(r() * k.SIZE), cz = k.wrap(r() * k.SIZE), rad = 38 + 330 * s; if (Math.hypot(cx, cz) < rad * 1.5 + 90) continue; crater(H, cx, cz, rad, rad > 200); }
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
      q = j * N + i; x = i * k.CELL; z = j * k.CELL; H[q] = Math.max(H[q], 14); var sl = steep(H, i, j, N, k.CELL), c = mixc([176, 178, 188], [122, 124, 138], smooth(0.42, 0.62, n1(x + 900, z))); c = mixc(c, [214, 214, 220], smooth(0.6, 0.85, n3(x, z)) * 0.5); c = mixc(c, [92, 94, 110], smooth(0.35, 0.8, sl)); paint(o, q, c);
      o.B[q] = Math.hypot(k.wrap(x - 1900), k.wrap(z + 1500)) < 900 ? 2 : H[q] > 178 ? 1 : 0; rocks(o, q, r, 0.045, 1.5); if (Math.hypot(k.wrap(x), k.wrap(z)) < 60) o.sk[q] = 0;
    }
    return o;
  }

  function canyon(x) { var k = OL.landKit, a = x * 2 * Math.PI / k.SIZE; return -1300 + 380 * Math.sin(a * 2) + 130 * Math.sin(a * 5 + 1); }
  var PEAK = [700, 2350, 1750];       // the volcano: x, z, radius
  function makeMars() {
    var k = OL.landKit, N = k.N, o = blank(), H = o.H, n1 = k.noise(81, 12), n2 = k.noise(82, 40), n3 = k.noise(83, 128), n4 = k.noise(84, 26), r = L.rng(85), i, j, q, x, z;
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
      x = k.wrap(i * k.CELL); z = k.wrap(j * k.CELL); var h = 165 + 60 * (n1(x, z) - 0.5) + 9 * Math.abs(Math.sin((x * 2 + z * 3 + 260 * n4(x, z)) * Math.PI * 2 / k.SIZE * 9)) + 2 * n3(x, z) + smooth(0.7, 0.74, n4(x, z)) * 52;
      var d = Math.hypot(k.wrap(x - PEAK[0]), k.wrap(z - PEAK[1])) / PEAK[2]; if (d < 1) h += 560 * Math.pow(1 - d, 1.25) * (1 - smooth(0.13, 0.05, d) * 0) - 150 * (1 - smooth(0.085, 0.14, d));
      var e = Math.abs(k.wrap(z - canyon(x))) + 26 * (n2(x, z) - 0.5), fl = 20 + 7 * n2(x, z); h = lerp(fl, h, 0.36 * smooth(95, 118, e) + 0.30 * smooth(150, 172, e) + 0.34 * smooth(205, 232, e)); H[j * N + i] = h;
    }
    for (q = 0; q < 26; q++) { var cx = k.wrap(r() * k.SIZE), cz = k.wrap(r() * k.SIZE), rad = 45 + 170 * r() * r(); if (Math.hypot(cx, cz) < rad + 140 || Math.abs(k.wrap(cz - canyon(cx))) < rad + 260 || Math.hypot(k.wrap(cx - PEAK[0]), k.wrap(cz - PEAK[1])) < 600) continue; crater(H, cx, cz, rad, false); }
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
      q = j * N + i; x = k.wrap(i * k.CELL); z = k.wrap(j * k.CELL); H[q] = Math.max(H[q], 12); var sl = steep(H, i, j, N, k.CELL), c = mixc([214, 118, 70], [186, 88, 54], smooth(0.35, 0.65, n2(x, z))); c = mixc(c, [238, 164, 108], smooth(0.55, 0.85, n3(x, z)) * 0.6); var band = Math.floor(H[q] / 17) & 1; c = mixc(c, band ? [150, 66, 46] : [198, 104, 66], smooth(0.4, 0.8, sl)); c = mixc(c, [250, 236, 226], smooth(560, 640, H[q]) * 0.8); paint(o, q, c);
      o.B[q] = Math.abs(k.wrap(z - canyon(x))) < 230 ? 1 : Math.hypot(k.wrap(x - PEAK[0]), k.wrap(z - PEAK[1])) < 1300 ? 2 : 0; rocks(o, q, r, 0.05, 1.9); if (Math.hypot(x, z) < 60) o.sk[q] = 0;
    }
    return o;
  }

  /** Dead level: the disc of gas round a black hole. well.js draws it. */
  function makeWell() { var o = blank(), n = o.H.length, i; for (i = 0; i < n; i++) { o.H[i] = 4; o.C[i * 4] = 60; o.C[i * 4 + 1] = 34; o.C[i * 4 + 2] = 30; } return o; }

  OL.WORLDS = {
    globe: { id: 'globe', name: 'Planet Earth', the: 'Earth', escape: 40270, g: 1, sound: L.MACH, air: 1, next: 'moon', start: [0, 0], rock: '#FFFFFF', cloud: 0.8, stars: 0, phase: 0.9, ball: [-0.55, 0.5, -0.67, 0.05], ballKind: 1, day: null, places: [] },
    earth: { id: 'earth', name: 'Kinetic Island', the: 'Earth', escape: 40270, g: 1, sound: L.MACH, air: 1, next: 'moon', start: [30, 62], rock: '#FFFFFF', cloud: 1, stars: 0, phase: 0.9, ball: [-0.55, 0.5, -0.67, 0.05], ballKind: 1, day: null,
      places: [{ id: 'city', name: 'Kinetic City' }, { id: 'town', name: 'Port Velocity' }, { id: 'desert', name: 'The Dry Sea' }, { id: 'mountain', name: 'Mach Mountains' }, { id: 'sea', name: 'Slipstream Sea' }, { id: 'forest', name: 'Pinewhistle Forest' }, { id: 'meadow', name: 'Starting Meadow' }] },
    moon: { id: 'moon', name: 'The Moon', the: 'the Moon', escape: 8570, g: 0.27, sound: 0, air: 0, next: 'mars', start: [0, 30], rock: '#C9CCDA', cloud: 0, stars: 1, phase: 0.86, ball: [0.28, 0.42, -0.86, 0.2], ballKind: 0, make: makeMoon,
      day: day([[0, '#04050C', '#0A0C18', '#FFFFFF', '#5C6486'], [0.25, '#04050C', '#0C0E1C', '#FFE9CC', '#4A5174'], [0.5, '#03040A', '#080A16', '#9FB6FF', '#3A4166'], [0.75, '#04050C', '#0C0E1C', '#FFF1DC', '#4A5174'], [1, '#04050C', '#0A0C18', '#FFFFFF', '#5C6486']]),
      places: [{ id: 'moon', name: 'Quiet Plain' }, { id: 'moon', name: 'Rim Country' }, { id: 'moon', name: 'The Great Bowl' }] },
    well: { id: 'well', name: 'The Well', the: 'the Well', escape: 3.2e8, g: 0.6, sound: 0, air: 0, next: 'earth', start: [0, 0], rock: '#FFFFFF', cloud: 0, stars: 1, phase: 0.9, ball: [0, -1, 0, 0.01], ballKind: 0, make: makeWell,
      day: day([[0, '#05040C', '#0A0714', '#FFC48C', '#6A5470'], [1, '#05040C', '#0A0714', '#FFC48C', '#6A5470']]), places: [{ id: 'moon', name: 'The Well' }] },
    mars: { id: 'mars', name: 'Mars', the: 'Mars', escape: 18100, g: 0.52, sound: 818, air: 0.55, next: 'well', start: [0, 30], rock: '#E08A5C', cloud: 0.45, stars: 0, phase: 0.88, ball: [-0.4, 0.55, -0.73, 0.022], ballKind: 1, make: makeMars,
      day: day([[0, '#B9764E', '#F2C79C', '#FFEBD2', '#B08A7C'], [0.17, '#A8683F', '#F0B98A', '#FFD9B0', '#A67C70'], [0.25, '#4A3A52', '#86A9CF', '#CFE2FF', '#7A6A86'], [0.36, '#170E18', '#3A2638', '#6F6C9A', '#4E4462'], [0.64, '#170E18', '#3A2638', '#6F6C9A', '#4E4462'], [0.76, '#5A4256', '#9DB4CC', '#DCE8FF', '#86748A'], [0.86, '#A8683F', '#EFC094', '#FFE3C2', '#A98476'], [1, '#B9764E', '#F2C79C', '#FFEBD2', '#B08A7C']]),
      places: [{ id: 'mars', name: 'Rust Flats' }, { id: 'mars', name: 'The Long Canyon' }, { id: 'mars', name: 'Mount Redline' }] }
  };
  OL.marsCanyon = canyon;

  // ------------------------------------------------------------------------------------------- landmarks
  /** Things worth running to, and things that drift about. solid: circles you cannot walk through, each [x, z, radius, height] from its centre. */
  OL.landmarks = function () {
    var K = OL.kit, part = K.part, box = K.box, cyl = K.cyl, ball = K.ball, cone = K.cone, M = K.mat({}, false, 0, true), out = [], i, r = L.rng(5150);
    function add(world, x, z, parts, yaw, more) { var o = { world: world, x: x, z: z, yaw: yaw || 0, g: new T.Mesh(parts.isBufferGeometry ? parts : K.merge(parts), M), lift: 0 }; o.g.rotation.y = o.yaw; for (var k in more || {}) o[k] = more[k]; out.push(o); return o; }
    function dome(c) { return part(new T.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), c, [0, 0, 0], [9, 8, 9]); }
    // the Moon: a lander that has been waiting, its flag, and a small base
    var legs = []; for (i = 0; i < 4; i++) { var a = i * Math.PI / 2 + 0.78; legs.push(part(cyl(0.12, 0.12, 4.2, 5), '#E8C46A', [Math.cos(a) * 2.7, 1.7, Math.sin(a) * 2.7], null, [Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55]), part(cyl(0.6, 0.6, 0.12, 8), '#E8C46A', [Math.cos(a) * 3.8, 0.1, Math.sin(a) * 3.8])); }
    add('moon', 26, -34, legs.concat([part(cyl(2.4, 2.6, 1.8, 8), '#D9A93C', [0, 3.4, 0]), part(cyl(1.6, 2.1, 1.9, 8), '#DDE3EC', [0, 5.2, 0]), part(box(1.1, 1.1, 0.3), '#14121C', [0, 5.2, 1.85]), part(cyl(0.7, 0.9, 0.8, 8), '#8E94A6', [0, 2.2, 0]), part(cyl(0.05, 0.05, 1.6, 4), '#DDE3EC', [0.7, 6.8, 0]), part(cyl(0.8, 0.1, 0.35, 10), '#FFFFFF', [0.7, 7.6, 0], null, [0.6, 0, 0])]), 0, { solid: [[0, 0, 3.3, 7]] });
    add('moon', 14, -26, [part(cyl(0.05, 0.05, 4.4, 5), '#FFFFFF', [0, 2.2, 0]), part(box(2.2, 1.3, 0.05), '#E5202B', [1.12, 3.7, 0]), part(box(0.5, 1.3, 0.07), '#FFF4DC', [1.12, 3.7, 0])], 0, { solid: [[0, 0, 0.2, 4.4]] });
    add('moon', -420, 260, [dome('#DDE3EC'), part(box(7, 3, 4), '#FFFFFF', [9, 1.4, 0]), part(new T.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), '#7FC9E8', [19, 0, 2], [7, 6.4, 7]), part(cyl(0.2, 0.2, 14, 5), '#8E94A6', [-10, 7, 4]), part(ball(0.7), '#E5202B', [-10, 14.4, 4])], 0, { solid: [[0, 0, 8.8, 8], [9.5, 0, 3, 3], [19, 2, 6.8, 6.4], [-10, 4, 0.4, 14]] });
    // Mars: a rover, and domes on the canyon edge
    add('mars', -22, -20, [part(box(2.4, 0.7, 3.4), '#E9E4DA', [0, 1.5, 0]), part(box(2.1, 0.12, 2.4), '#1F3F8C', [0, 1.95, 0.3]), part(cyl(0.1, 0.12, 1.5, 6), '#E9E4DA', [0.5, 2.5, -1.3]), part(box(0.8, 0.4, 0.4), '#FFFFFF', [0.5, 3.3, -1.4]), part(box(0.16, 0.16, 0.1), '#14121C', [0.32, 3.3, -1.62]), part(box(0.16, 0.16, 0.1), '#14121C', [0.68, 3.3, -1.62])].concat([[-1.4, -1.4], [1.4, -1.4], [-1.45, 0], [1.45, 0], [-1.4, 1.4], [1.4, 1.4]].map(function (w) { return part(cyl(0.52, 0.52, 0.42, 10), '#2A2630', [w[0], 0.52, w[1]], null, [0, 0, 1.57]); })), 0.7, { solid: [[0, 0, 2.1, 3.5]] });
    add('mars', 520, -760, [dome('#F0E6DA'), part(new T.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), '#8FD0C0', [20, 0, -4], [11, 9, 11]), part(box(8, 3, 4), '#FFFFFF', [9.5, 1.4, -1]), part(cyl(0.25, 0.3, 20, 6), '#B9653C', [-12, 10, 3]), part(cyl(2.2, 0.3, 1, 12), '#FFFFFF', [-12, 20, 3], null, [0.5, 0, 0.3])], 0.3, { solid: [[0, 0, 8.8, 8], [9.5, -1, 3, 3], [20, -4, 10.7, 9], [-12, 3, 0.5, 20]] });
    // Earth: a lighthouse, hot-air balloons and sailing boats
    add('earth', -1560, 300, [part(cyl(4.4, 6, 5, 8), '#8E7F86', [0, 1, 0]), part(cyl(2.5, 3.3, 9, 12), '#FFFFFF', [0, 7.5, 0]), part(cyl(2.1, 2.5, 7, 12), '#E5202B', [0, 15.5, 0]), part(cyl(1.7, 2.1, 6, 12), '#FFFFFF', [0, 22, 0]), part(cyl(2.7, 2.7, 0.5, 12), '#14121C', [0, 25.2, 0]), part(cyl(1.3, 1.3, 2.6, 10), '#FFE9A8', [0, 26.8, 0]), part(cone(2, 1.9, 12), '#E5202B', [0, 29, 0])], 0, { solid: [[0, 0, 5.4, 29]] });
    var BC = [['#E5202B', '#FFF4DC'], ['#FFC814', '#1E6BFF'], ['#FF7A12', '#FFFFFF'], ['#2FB6BE', '#FFF4DC'], ['#8A3F78', '#FFC814'], ['#1E6BFF', '#FFFFFF'], ['#E5202B', '#FFC814']], BP = [[-280, 90], [-420, 300], [620, -140], [1100, 260], [2050, -350], [2500, -1250], [-700, 900]];
    BP.forEach(function (p, n) { var s = [], c = BC[n]; for (var w = 0; w < 10; w++) s.push(part(new T.SphereGeometry(7.5, 3, 10, w * Math.PI / 5, Math.PI / 5), c[w % 2], [0, 14, 0], [1, 1.12, 1])); s.push(part(cone(5.2, 6, 10), c[0], [0, 5.6, 0], null, [Math.PI, 0, 0]), part(box(2.2, 1.6, 2.2), '#8A5A34', [0, 0, 0])); for (w = 0; w < 4; w++) s.push(part(cyl(0.05, 0.05, 3.6, 4), '#14121C', [w % 2 ? 1 : -1, 2.3, w > 1 ? 1 : -1])); add('earth', p[0], p[1], s, n, { drift: true, up: 34 + 16 * (n % 4), ph: n * 1.7 }); });
    var boat = K.merge([part(box(2.4, 1, 7), '#FFFFFF', [0, 0.5, 0]), part(cone(1.2, 2.6, 4), '#FFFFFF', [0, 0.5, -4.6], [1, 1, 0.42], [-1.57, 0.78, 0]), part(box(2.5, 0.25, 7.1), '#E5202B', [0, 1.05, 0]), part(cyl(0.08, 0.08, 9, 5), '#8A5A34', [0, 5.4, -0.4])].concat([part(sail(4.2, 7), '#FFF4DC', [0, 1.8, -0.2]), part(sail(-3, 6), '#FFC814', [0, 1.8, -0.7])]));
    function sail(w, h) { var g = new T.BufferGeometry(), z = w; g.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 0, 0, z, 0, h, 0, 0, 0, z, 0, 0, 0, 0, h, 0], 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(12), 2)); return g; }
    for (i = 0; i < 12; i++) add('earth', -2950 + (r() - 0.5) * 1500, 200 + (r() - 0.5) * 2900, boat, r() * 6.28, { boat: true, ph: r() * 9, sp: 2 + r() * 3, solid: [[0, 0, 2.6, 2.4]] });
    return out;
  };
})();
