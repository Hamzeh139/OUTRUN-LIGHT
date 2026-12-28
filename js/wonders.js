/* Outrun Light: famous places on the real Earth, in their true position and close to their true size, simplified.
   Lengths are metres, +x is east, +z is south, y = 0 is the ground.

   tiers say where you can stand, so everything can be run up: [x, z, half width, half depth, top, turn].
   ring is a hollow oval: [radius x, radius z, inner share, top]. clear keeps a city's buildings away. */
(function () {
  'use strict';
  var OL = window.OL, T = window.THREE;
  if (!T) return;
  var K = OL.kit, part = K.part, PI = Math.PI;
  function box(w, h, d, c, x, y, z, rx, ry, rz) { return part(K.box(w, h, d), c, [x || 0, y || 0, z || 0], null, [rx || 0, ry || 0, rz || 0]); }
  function post(top, bottom, h, c, x, y, z, n, ry, rx, rz) { return part(K.cyl(top, bottom, h, n || 12), c, [x || 0, y || 0, z || 0], null, [rx || 0, ry || 0, rz || 0]); }
  function ball(r, c, x, y, z, sx, sy, sz) { return part(K.ball(r, 2), c, [x || 0, y || 0, z || 0], [sx || 1, sy || 1, sz || 1]); }
  function cone(r, h, c, x, y, z, n, ry) { return part(K.cone(r, h, n || 12), c, [x || 0, y || 0, z || 0], null, [0, ry || 0, 0]); }
  function each(n, f) { var a = []; for (var i = 0; i < n; i++) a = a.concat(f(i, i / n * 2 * PI)); return a; }
  var FOUR = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  function onion(r, c, x, y, z) { return [ball(r, c, x, y, z, 1, 1.05, 1), cone(r * 0.62, r * 1.5, c, x, y + r * 1.35, z, 12)]; }

  var W = [
    { name: 'Eiffel Tower', lat: 48.8584, lon: 2.2945, tall: 330, clear: 170, tiers: [[-50, -50, 13, 13, 57], [50, -50, 13, 13, 57], [-50, 50, 13, 13, 57], [50, 50, 13, 13, 57], [0, 0, 38, 38, 61, 0, 50], [-24, -24, 8, 8, 117, 0, 50], [24, -24, 8, 8, 117, 0, 50], [-24, 24, 8, 8, 117, 0, 50], [24, 24, 8, 8, 117, 0, 50], [0, 0, 21, 21, 119.5, 0, 105], [0, 0, 11, 11, 280, 0, 105]], make: function () {
      var c = '#8A6547', d = '#6F4F38', a = [];
      FOUR.forEach(function (s) { a.push(post(8, 14, 62, c, s[0] * 45, 28, s[1] * 45, 4, PI / 4, s[1] * -0.24, s[0] * 0.24), post(4.5, 8, 64, c, s[0] * 24, 86, s[1] * 24, 4, PI / 4, s[1] * -0.2, s[0] * 0.2)); });
      [0, PI / 2].forEach(function (r) { [-1, 1].forEach(function (s) { a.push(part(new T.TorusGeometry(37, 2.4, 6, 18, PI), d, [r ? s * 58 : 0, 14, r ? 0 : s * 58], null, [0, r, 0])); }); });
      return a.concat([box(76, 6, 76, d, 0, 58, 0), box(42, 5, 42, d, 0, 117, 0), post(5, 17, 160, c, 0, 198, 0, 4, PI / 4), box(15, 5, 15, d, 0, 278, 0), post(3, 5, 16, c, 0, 288, 0, 8), post(0.6, 1.6, 34, d, 0, 313, 0, 6)]);
    } },
    { name: 'Statue of Liberty', lat: 40.6892, lon: -74.0445, tall: 93, clear: 190, island: 195, sea: [0, 0, 1100, 1100], from: [26, 176], tiers: [[0, 0, 33, 33, 10], [0, 0, 13, 13, 47], [0, 0, 5, 5, 86]], make: function () {
      var g = '#6FBFA6', h = '#5AA48E', s = '#D8C7A3';
      return [box(66, 10, 66, '#B9AD92', 0, 5, 0), box(66, 10, 66, '#B9AD92', 0, 5, 0, 0, PI / 4), post(17, 21, 37, s, 0, 28, 0, 4, PI / 4), post(5.2, 8.6, 32, g, 0, 62, 0, 10), post(4.6, 5.6, 9, h, 0, 80, 0, 10), ball(3.6, g, 0, 87.5, 0), post(1.2, 1.7, 17, g, 6.4, 90, 0, 8, 0, 0, -0.32), post(2, 1, 2.6, h, 9.4, 99, 0, 8), ball(1.7, '#FFD21E', 9.4, 101.6, 0, 1, 1.5, 1), box(5, 8, 1.2, h, -6.4, 78, -3.4, 0.2, 0, 0.3)].concat(each(7, function (i) { var a = -PI / 2 + (i - 3) * 0.42; return post(0.12, 0.5, 5, g, Math.cos(a + PI / 2) * 0 + Math.sin((i - 3) * 0.42) * 5, 90 + Math.cos((i - 3) * 0.42) * 3.2, 0, 5, 0, 0, -(i - 3) * 0.42); }));
    } },
    { name: 'Big Ben', lat: 51.5007, lon: -0.1246, tall: 96, clear: 150, from: [128, 34], tiers: [[0, 0, 6.5, 6.5, 62], [0, 95, 17, 85, 26]], make: function () {
      var s = '#D9B777', d = '#8C6B3E', a = [box(12, 62, 12, s, 0, 31, 0), box(14, 13, 14, '#C9A35F', 0, 58, 0), post(4, 8.6, 13, '#4A5A5E', 0, 71, 0, 4, PI / 4), box(8, 5, 8, s, 0, 80, 0), post(0.3, 5, 16, '#4A5A5E', 0, 90, 0, 4, PI / 4), box(34, 26, 170, s, 0, 13, 95), box(24, 6, 168, '#5E6E70', 0, 28, 95), box(20, 74, 20, s, -4, 37, 190)];
      [[0, 7.2, 0], [0, -7.2, 0], [7.2, 0, PI / 2], [-7.2, 0, PI / 2]].forEach(function (f) { a.push(part(K.cyl(4.6, 4.6, 0.6, 20), '#FFF8E4', [f[0], 58, f[1]], null, [PI / 2, 0, f[2]])); });
      return a.concat(each(14, function (i) { return box(35, 17, 3.4, d, 0, 12, 18 + i * 11.6); }));
    } },
    { name: 'Colosseum', lat: 41.8902, lon: 12.4922, tall: 48, clear: 215, from: [0, 185], ring: [94, 78, 0.62, 46], make: function () {
      var s = '#E0BE8C', d = '#8A6242', a = [part(new T.CylinderGeometry(94, 94, 48, 40, 1, true), s, [0, 24, 0], [1, 1, 0.83]), part(new T.RingGeometry(58, 94, 40).rotateX(-PI / 2), '#CFAE7E', [0, 48, 0], [1, 1, 0.83]), part(new T.CylinderGeometry(58, 58, 46, 40, 1, true).scale(-1, 1, 1), '#B9935F', [0, 25, 0], [1, 1, 0.83]), part(new T.CircleGeometry(58, 40).rotateX(-PI / 2), '#D9B98A', [0, 0.6, 0], [1, 1, 0.83])];
      return a.concat(each(36, function (i, t) { return [9, 21, 33].map(function (y) { return box(8, 8, 3, d, Math.cos(t) * 93.6, y, Math.sin(t) * 77.8, 0, -t + PI / 2); }); }));
    } },
    { name: 'Leaning Tower of Pisa', lat: 43.7230, lon: 10.3966, tall: 56, clear: 130, from: [0, 105], tiers: [[0, 0, 7, 7, 55]], make: function () {
      var a = []; for (var i = 0; i < 8; i++) { var y = i * 6.8, x = y * 0.07; a.push(post(7.2, 7.2, 5.4, i % 2 ? '#F4EFE4' : '#E9E1D0', x, y + 3, 0, 20), post(8.1, 8.1, 1.2, '#FFFFFF', x + 0.2, y + 6.3, 0, 20)); if (i && i < 7) a = a.concat(each(12, function (k, t) { return box(1.1, 4, 0.5, '#8C8472', x + Math.cos(t) * 7.4, y + 3, Math.sin(t) * 7.4, 0, -t + PI / 2); })); } return a;
    } },
    { name: 'Saint Basil\u2019s Cathedral', lat: 55.7525, lon: 37.6231, tall: 48, clear: 130, tiers: [[0, 0, 20, 20, 10], [0, 0, 5, 5, 38]], make: function () {
      var a = [box(42, 9, 42, '#B5432F', 0, 4.5, 0), post(3.5, 6, 26, '#C4553C', 0, 22, 0, 8), cone(5.4, 14, '#F2E4C8', 0, 41, 0, 8), ball(1.6, '#FFD21E', 0, 49, 0)], col = ['#1E8F6B', '#2E6BFF', '#E5202B', '#FFC814', '#2FB6BE', '#E8703A', '#57B545', '#8A3F78'];
      return a.concat(each(8, function (i, t) { var r = i % 2 ? 15 : 13, h = i % 2 ? 13 : 19, x = Math.cos(t) * r, z = Math.sin(t) * r; return [post(3, 3.6, h, '#C4553C', x, 9 + h / 2, z, 8), post(3.3, 3.3, 1.4, '#FFF4DC', x, 9 + h, z, 8)].concat(onion(4, col[i], x, 13 + h, z)); }));
    } },
    { name: 'Petra', lat: 30.3222, lon: 35.4516, tall: 39, clear: 60, sand: 1, from: [0, 74], tiers: [[0, -34, 90, 26, 66]], make: function () {
      var r = '#C9704A', l = '#E39A6E', d = '#5E2E22', a = [box(180, 66, 52, '#B65F3E', 0, 33, -34), box(70, 50, 30, '#A8553A', -95, 22, -14, 0, 0.5), box(70, 56, 30, '#BD6844', 92, 25, -12, 0, -0.5), box(28, 20, 2, l, 0, 10, -7.5), box(29, 3, 5, l, 0, 21.4, -6), box(28, 17, 2, l, 0, 31, -7.5), post(4.6, 4.6, 11, l, 0, 29, -6.5, 14), cone(5.4, 6, l, 0, 37.5, -6.5, 14), box(5, 9, 1, d, 0, 5, -6.2)];
      [-11.5, -7, -3.5, 3.5, 7, 11.5].forEach(function (x) { a.push(post(1, 1.1, 18, r, x, 10, -5, 10)); }); [-11, -7.6, 7.6, 11].forEach(function (x) { a.push(post(0.9, 0.9, 11, r, x, 28.6, -5.6, 10)); }); a.push(box(9, 3, 4, l, -9.4, 35.4, -6.4, 0, 0, 0.3), box(9, 3, 4, l, 9.4, 35.4, -6.4, 0, 0, -0.3)); return a;
    } },
    { name: 'Great Sphinx', lat: 29.9753, lon: 31.1376, tall: 20, clear: 60, sand: 1, quiet: 1, yaw: -PI / 2, tiers: [[0, 8, 7, 28, 11], [0, -20, 4.5, 4.5, 19]], make: function () {
      var s = '#DDB878', d = '#C49C5E'; return [box(14, 10, 52, s, 0, 6, 8), box(5, 4, 22, s, -5, 2, -30), box(5, 4, 22, s, 5, 2, -30), box(8, 8, 8, s, 0, 13, -19), ball(4.6, s, 0, 16.5, -20.5, 1, 1.1, 1), box(12, 9, 3, d, 0, 14.5, -17.6), box(13, 3, 4, d, 0, 18.6, -18.6), box(12, 1.4, 50, d, 0, 8, 8)];
    } },
    { name: 'Taj Mahal', lat: 27.1751, lon: 78.0421, tall: 73, clear: 290, from: [7.4, 190], tiers: [[0, 0, 48, 48, 7], [0, 0, 28, 28, 33], [0, 0, 10, 10, 62]], make: function () {
      var w = '#FFFDF6', s = '#EDE6D8', d = '#A79E90', a = [box(96, 7, 96, s, 0, 3.5, 0), box(56, 26, 40, w, 0, 20, 0), box(40, 26, 56, w, 0, 20, 0), post(9.5, 9.5, 8, s, 0, 37, 0, 20), ball(13.6, w, 0, 50, 0, 1, 1.08, 1), cone(4, 12, w, 0, 68, 0), box(10, 0.1, 230, '#7FC9E8', 0, 0.08, 170), box(34, 0.1, 230, '#5DAA40', -28, 0.06, 170), box(34, 0.1, 230, '#5DAA40', 28, 0.06, 170)];
      FOUR.forEach(function (q) { a.push(post(4, 4, 6, s, q[0] * 15, 36, q[1] * 15, 10), ball(4.8, w, q[0] * 15, 41.5, q[1] * 15, 1, 1.1, 1), post(1.9, 2.8, 36, w, q[0] * 44, 25, q[1] * 44, 12), post(3, 3, 1.2, s, q[0] * 44, 43, q[1] * 44, 12), ball(2.4, w, q[0] * 44, 45.6, q[1] * 44)); });
      [[0, 28.2, 0], [0, -28.2, 0], [28.2, 0, PI / 2], [-28.2, 0, PI / 2]].forEach(function (f) { a.push(box(17, 23, 1, s, f[0], 19, f[1], 0, f[2]), box(10, 17, 1.6, d, f[0], 16, f[1], 0, f[2])); }); return a;
    } },
    { name: 'Great Wall of China', lat: 40.4319, lon: 116.5704, tall: 9, clear: 0, wall: 46, from: [0, 0] },
    { name: 'Burj Khalifa', lat: 25.1972, lon: 55.2744, tall: 828, clear: 440, town: 1, sand: 1, from: [0, 425], tiers: [[0, 0, 33, 33, 150], [0, 0, 27, 27, 300], [0, 0, 21, 21, 440], [0, 0, 15, 15, 560], [0, 0, 9, 9, 660], [0, 0, 4, 4, 760]], make: function () {
      var a = [], t = [[33, 0, 150], [27, 150, 300], [21, 300, 440], [15, 440, 560], [9, 560, 660], [4, 660, 760]]; t.forEach(function (q, i) { var h = q[2] - q[1], y = q[1] + h / 2, r = q[0]; a.push(box(r * 2, h, r * 0.86, i % 2 ? '#9DB4C9' : '#B4C8D9', 0, y, 0), box(r * 0.86, h, r * 2, i % 2 ? '#A9BFD2' : '#9DB4C9', 0, y, 0), box(r * 1.44, h, r * 1.44, '#7F98B0', 0, y, 0)); for (var k = 1; k < h / 12; k++) a.push(box(r * 1.46, 1.1, r * 1.46, '#E6EEF5', 0, q[1] + k * 12, 0)); a.push(box(r * 1.9, 2.4, r * 1.9, '#E6EEF5', 0, q[2], 0)); }); a.push(post(0.4, 2.4, 70, '#DCE6EE', 0, 793, 0, 8)); return a;
    } },
    { name: 'Christ the Redeemer', lat: -22.9519, lon: -43.2105, tall: 38, clear: 200, peak: 700, from: [56, -8], yaw: -PI / 2, tiers: [[0, 0, 5, 5, 8], [0, 0, 2.6, 2.6, 36]], make: function () {
      var s = '#EDE9DD', d = '#D5CFBF'; return [box(11, 8, 11, '#8E7F86', 0, 4, 0), post(2.6, 3.9, 22, s, 0, 19, 0, 10), box(28, 3.4, 3, s, 0, 29, 0), box(3, 7, 2.4, d, -7, 26, 0, 0, 0, 0.5), box(3, 7, 2.4, d, 7, 26, 0, 0, 0, -0.5), box(2.4, 1.6, 1.4, s, -14.6, 29, 0), box(2.4, 1.6, 1.4, s, 14.6, 29, 0), ball(2.1, s, 0, 34.4, 0, 1, 1.25, 1)];
    } },
    { name: 'Machu Picchu', lat: -13.1631, lon: -72.5450, tall: 60, clear: 0, level: 150, high: 2430, from: [0, -128], yaw: PI, tiers: [[0, 0, 74, 44, 6], [0, -6, 60, 34, 12], [0, -12, 46, 24, 18], [0, -16, 30, 15, 24]], make: function () {
      var a = []; [[148, 88, 6, 0], [120, 68, 12, -6], [92, 48, 18, -12], [60, 30, 24, -16]].forEach(function (q, i) { a.push(box(q[0], 6, q[1], '#A59C8E', 0, q[2] - 3, q[3]), box(q[0] - 1.5, 0.6, q[1] - 1.5, i % 2 ? '#7CC24C' : '#8FCB5C', 0, q[2] + 0.1, q[3])); }); for (var i = 0; i < 22; i++) { var t = i % 4, y = 6 + t * 6, x = ((i * 37) % 100 - 50) * (1 - t * 0.2), z = 32 - t * 13 - (i % 3) * 3; a.push(box(7, 4, 5, '#B9B0A2', x, y + 2, z), box(5.4, 4.4, 3.4, '#6E665B', x, y + 2.1, z)); } return a;
    } },
    { name: 'Easter Island statues', lat: -27.1258, lon: -109.2768, tall: 9, clear: 0, from: [0, -44], yaw: PI, tiers: [[0, 0, 32, 4, 2]], make: function () {
      var a = [box(64, 2, 8, '#6E6268', 0, 1, 0)]; for (var i = 0; i < 13; i++) { var h = 5 + (i * 7 % 5) * 0.8, x = -28 + i * 4.7; a.push(box(2.7, h * 0.62, 2, '#857A72', x, 2 + h * 0.31, 0), box(2.1, h * 0.5, 2.2, '#938880', x, 2 + h * 0.84, 0), box(0.7, h * 0.24, 1, '#7A7069', x, 2 + h * 0.82, 1.4), box(2.3, 0.6, 1.2, '#6E645D', x, 2 + h * 0.98, 0.9)); if (i % 4 === 1) a.push(post(1.3, 1.4, 1.5, '#9E4A35', x, 2.7 + h * 1.12, 0, 10)); } return a;
    } },
    { name: 'Golden Gate Bridge', lat: 37.8199, lon: -122.4783, tall: 227, clear: 0, yaw: 0.17, base: 0, wide: 1400, sea: [0, 0, 5200, 1290], from: [0, 1180], tiers: [[0, 0, 14, 1370, 70, 0, 58], [0, -1350, 15, 22, 70], [0, 1350, 15, 22, 70], [-13, -640, 3.5, 5.5, 227], [13, -640, 3.5, 5.5, 227], [-13, 640, 3.5, 5.5, 227], [13, 640, 3.5, 5.5, 227]], make: function () {
      var r = '#D9432B', d = '#B7341F', a = [box(27, 5, 2740, '#4B4358', 0, 67.5, 0), box(28, 3, 2740, r, 0, 63, 0), box(0.24, 0.1, 2740, '#FFD98A', 0, 70, 0), box(30, 74, 44, '#A9A49C', 0, 32.9, -1350), box(30, 74, 44, '#A9A49C', 0, 32.9, 1350)]; [-640, 640].forEach(function (z) { [-13, 13].forEach(function (x) { a.push(box(5, 227, 9, r, x, 113.5, z)); }); [95, 130, 165, 200, 222].forEach(function (y) { a.push(box(24, 8, 6, d, 0, y, z)); }); });
      function sag(z) { var u = Math.abs(z); return u < 640 ? 76 + 146 * Math.pow(u / 640, 2) : Math.max(70, 222 - (u - 640) * 0.31 + Math.pow((u - 640) / 640, 2) * 46); } for (var z = -1080; z < 1080; z += 40) { var y0 = sag(z), y1 = sag(z + 40), l = Math.hypot(40, y1 - y0), t = -Math.atan2(y1 - y0, 40); [-13, 13].forEach(function (x) { a.push(box(1.6, 1.6, l + 1, r, x, (y0 + y1) / 2, z + 20, t), box(0.5, y0 - 68, 0.5, d, x, 68 + (y0 - 68) / 2, z)); }); } return a;
    } },
    { name: 'Sydney Opera House', lat: -33.8568, lon: 151.2153, tall: 65, clear: 262, sea: [260, -420, 760, 520], from: [118, -176], tiers: [[0, 0, 60, 92, 12]], make: function () {
      var a = [box(120, 12, 184, '#C9A58C', 0, 6, 0)]; function sail(x, z, h, turn) { var g = new T.SphereGeometry(h, 12, 10, 0, PI, 0, PI / 2); g.scale(0.62, 1, 0.86); a.push(part(g, '#FFFDF6', [x, 11.5, z], null, [-0.32 * turn, turn > 0 ? 0 : PI, 0])); } [-27, 27].forEach(function (x) { sail(x, -34, 52, -1); sail(x, -4, 42, -1); sail(x, 24, 32, -1); sail(x, 44, 26, 1); }); sail(-46, 78, 14, -1); return a;
    } },
    { name: 'Stonehenge', lat: 51.1789, lon: -1.8262, tall: 7, clear: 0, make: function () {
      return each(16, function (i, t) { var x = Math.cos(t) * 16, z = Math.sin(t) * 16; return [box(2.1, 4.4, 1.2, i % 3 ? '#A3A19B' : '#8E8C86', x, 2.2, z, 0, -t + PI / 2)].concat(i % 5 === 4 ? [] : [box(6.4, 0.9, 1.2, '#B4B2AB', Math.cos(t + PI / 16) * 15.8, 4.8, Math.sin(t + PI / 16) * 15.8, 0, -t - PI / 16 + PI / 2)]); }).concat([-1, 0, 1].reduce(function (a, k) { var t = -PI / 2 + k * 0.95, x = Math.cos(t) * 7.5, z = Math.sin(t) * 7.5, r = -t + PI / 2; return a.concat([box(1.6, 6.4, 1.2, '#98968F', x - Math.sin(t) * 1.6, 3.2, z + Math.cos(t) * 1.6, 0, r), box(1.6, 6.4, 1.2, '#A3A19B', x + Math.sin(t) * 1.6, 3.2, z - Math.cos(t) * 1.6, 0, r), box(5, 1, 1.3, '#B4B2AB', x, 6.9, z, 0, r)]); }, []));
    } },
    { name: 'Angkor Wat', lat: 13.4125, lon: 103.8670, tall: 65, clear: 0, level: 280, from: [0, 246], tiers: [[0, 175, 6, 100, 1.6], [0, 0, 95, 80, 6], [0, 0, 60, 50, 14], [0, 0, 32, 32, 26], [0, 0, 6, 6, 58]], make: function () {
      var s = '#A08F76', d = '#83745E', a = [box(190, 6, 160, s, 0, 3, 0), box(120, 8, 100, d, 0, 10, 0), box(64, 12, 64, s, 0, 20, 0), box(12, 1.6, 200, '#B7A88E', 0, 0.8, 175)]; function bud(x, z, y, h) { for (var i = 0; i < 6; i++) { var r = h * 0.17 * (1 - i * 0.13); a.push(post(r * 0.86, r, h / 7, i % 2 ? d : s, x, y + h / 14 + i * h / 7, z, 8)); } a.push(cone(h * 0.06, h / 6, d, x, y + h * 0.93, z, 8)); } bud(0, 0, 26, 40); FOUR.forEach(function (q) { bud(q[0] * 26, q[1] * 26, 26, 27); }); return a;
    } },
    { name: 'Tokyo Skytree', lat: 35.7101, lon: 139.8107, tall: 634, clear: 130, town: 1, from: [0, 330], tiers: [[0, 0, 20, 20, 120], [0, 0, 13, 13, 345], [0, 0, 8, 8, 495], [0, 0, 2.4, 2.4, 610]], make: function () {
      var w = '#E8EEF4', b = '#9FB4C8', a = [post(14, 30, 120, w, 0, 60, 0, 3), post(9, 16, 230, w, 0, 232, 0, 12), post(22, 14, 22, b, 0, 350, 0, 20), post(20, 22, 6, '#6D8299', 0, 364, 0, 20), post(6, 9, 80, w, 0, 405, 0, 12), post(14, 9, 14, b, 0, 451, 0, 18), post(4, 6, 40, w, 0, 478, 0, 10), post(1, 3, 136, b, 0, 566, 0, 8)]; for (var i = 1; i < 22; i++) a.push(post(9.6 + (21 - i) * 0.34, 9.8 + (21 - i) * 0.34, 1, b, 0, 118 + i * 10.5, 0, 12)); return a;
    } },
    { name: 'Kennedy Space Center', lat: 28.6084, lon: -80.6043, tall: 110, clear: 0, level: 160, tiers: [[0, 0, 50, 50, 5], [16, 0, 6, 6, 118], [0, 0, 5, 5, 98]], make: function () {
      var a = [box(100, 5, 100, '#A9A49C', 0, 2.5, 0), post(5, 5, 42, '#FFFFFF', 0, 26, 0, 16), post(5.1, 5.1, 8, '#14121C', 0, 30, 0, 16), post(5, 5, 24, '#FFFFFF', 0, 59, 0, 16), post(3.3, 5, 6, '#14121C', 0, 74, 0, 16), post(3.3, 3.3, 17, '#FFFFFF', 0, 85, 0, 16), post(1.9, 3.3, 9, '#DDE3EC', 0, 98, 0, 16), post(0.2, 0.9, 10, '#E5202B', 0, 107, 0, 8)]; FOUR.forEach(function (q) { a.push(box(3, 7, 0.6, '#14121C', q[0] * 5, 8, q[1] * 5, 0, q[0] * q[1] * PI / 4), post(1.1, 1.9, 3, '#4B4358', q[0] * 2.6, 5.5, q[1] * 2.6, 10), box(1, 113, 1, '#D9432B', 16 + q[0] * 5, 61, q[1] * 5)); }); for (var y = 12; y < 118; y += 9) a.push(box(11, 0.8, 11, '#D9432B', 16, y, 0)); [40, 66, 90].forEach(function (y) { a.push(box(8, 1.6, 2, '#D9432B', 8, y, 0)); }); return a;
    } },
    { name: 'South Pole', lat: -89.999, lon: 0, tall: 2, clear: 0, level: 180, wide: 400, from: [3, 24], make: function () {
      var a = [post(0.12, 0.12, 1.5, '#E5202B', 0, 0.75, 0, 10), post(0.13, 0.13, 0.3, '#FFFFFF', 0, 0.5, 0, 10), post(0.13, 0.13, 0.3, '#FFFFFF', 0, 1.1, 0, 10), ball(0.32, '#DDE6EE', 0, 1.8, 0), box(120, 12, 20, '#5B6C86', 0, 9, -140), box(24, 10, 50, '#6F819C', -40, 9, -110), box(24, 10, 50, '#6F819C', 40, 9, -110)], c = ['#1E6BFF', '#E5202B', '#57B545', '#FFC814', '#FFFFFF', '#FF7A12']; for (var i = 0; i < 9; i++) a.push(post(0.4, 0.4, 5, '#4B4358', -50 + i * 12.5, 2, -140, 8)); return a.concat(each(12, function (k, t) { var x = Math.cos(t) * 9, z = Math.sin(t) * 9; return [post(0.06, 0.06, 4, '#DDE6EE', x, 2, z, 6), box(1.6, 1, 0.05, c[k % 6], x + 0.8, 3.4, z)]; }));
    } },
    // these three are part of the land itself: see SHAPES
    { name: 'Pyramids of Giza', lat: 29.9792, lon: 31.1342, tall: 139, clear: 900, sand: 1, land: true, from: [0, 420], make: function () { return [cone(163, 139, '#E3C283', 0, 69, 0, 4, PI / 4), cone(151, 136, '#D9B26C', -330, 68, 345, 4, PI / 4), cone(74, 62, '#E3C283', -590, 31, 745, 4, PI / 4)]; } }, { name: 'Uluru', lat: -25.3444, lon: 131.0369, tall: 348, clear: 0, land: true, wide: 2900, from: [0, -1900], make: function () { return [ball(1000, '#B5502E', 0, 0, 0, 1.75, 0.35, 0.95)]; } }, { name: 'Grand Canyon', lat: 36.0980, lon: -112.0960, tall: 0, clear: 0, land: true, wide: 9000, from: [-500, 5350] }
  ];
  W.forEach(function (w) { w.r = 1500; w.pop = 4e6; w.wonder = 1; });

  // Shapes pressed into the ground: pyramids [lat, lon, half width, height], one great rock, and one great river canyon
  OL.landShapes = {
    pyramids: [[29.9792, 31.1342, 115, 139], [29.9761, 31.1308, 107, 136], [29.9725, 31.1281, 52, 62]],
    rock: { lat: -25.3444, lon: 131.0369, x: 1750, z: 950, h: 348 },
    canyon: [[36.86, -111.59], [36.60, -111.80], [36.25, -111.83], [36.06, -111.92], [36.098, -112.096], [36.20, -112.35], [36.33, -112.75], [36.25, -113.05], [36.18, -113.35], [36.00, -113.75]]
  };
  OL.wonders = W;

  // How cities look, by part of the world: wall colours, and how much taller or lower than usual
  var LOOK = {
    sand: [['#E8D2A0', '#F0E0BC', '#D9B98A', '#C99F6E', '#F4EAD2', '#E0C79A'], 0.45], south: [['#F4EBDD', '#E9C9A0', '#D98E5F', '#F0DDBB', '#C9714A', '#FBF6EC'], 0.4], north: [['#B5523B', '#E7D3B0', '#C98A5E', '#8FA3A8', '#D9C2A0', '#7E4A3A'], 0.4], india: [['#F2C14E', '#E76F51', '#7CC6B5', '#F4A6A0', '#F7E3B5', '#6FA8DC'], 0.7],
    east: [['#DDE6EE', '#9DB7C9', '#F2F2F2', '#E36B5D', '#7A8FA6', '#C9D6DF'], 1.25], america: [['#A8452F', '#C9B79C', '#6F8FA6', '#E5DCCB', '#4A5A6B', '#D98A4F'], 1.3], latin: [['#F2A65A', '#4FB0AE', '#F7D774', '#E8685A', '#FBF1DE', '#6C8EBF'], 0.8], africa: [['#E0A458', '#C8553D', '#F2E3C6', '#588B8B', '#F28F3B', '#D8C3A5'], 0.5], pacific: [['#EAF0F2', '#9CC5C9', '#F3D9B1', '#C98A6B', '#6E93A8', '#FFFFFF'], 0.9], polar: [['#C4553C', '#3F6E9A', '#F2B632', '#6E9A5B', '#E9E4DA', '#A8452F'], 0.2]
  }, TALL = { 'New York': 230, Tokyo: 170, Shanghai: 250, 'Hong Kong': 260, Dubai: 190, Singapore: 200, Chicago: 230, Toronto: 170, Seoul: 180, 'Kuala Lumpur': 190, Shenzhen: 230, Sydney: 150, Mumbai: 150, 'Panama City': 170, 'Kinetic Island': 200 };
  OL.cityLook = function (p) {
    var a = p.lat, o = p.lon, k = a > 64 || a < -60 ? 'polar' : o < -30 ? (a > 25 ? 'america' : 'latin') : o < 62 ? (a > 46 ? 'north' : a > 36 && o < 30 ? 'south' : a > 12 ? 'sand' : 'africa') : o < 93 ? (a > 37 ? 'north' : 'india') : a > -11 ? (a > 55 ? 'north' : 'east') : 'pacific';
    return { walls: LOOK[k][0], tall: TALL[p.name] || Math.max(0, Math.min(90, 26 * (Math.log(Math.max(p.pop, 1e4)) / Math.LN10 - 4))) * LOOK[k][1] };
  };
})();
