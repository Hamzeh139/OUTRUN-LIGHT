/* Outrun Light: the real Earth at its true size.

   The runner always stands at the centre of the picture with +x east and +z south, and the planet turns underneath.
   Distances are real. To keep them watchable, the world shrinks as you speed up: S is how many real metres fit in one
   metre on screen. At S = 1 you run through streets. At S = 10,000 the planet is a ball you run round.

   Land (land.js) hands over to this file while land.id is 'globe', so the runner, camera and effects need not know. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var K = OL.kit, PAST = OL.past, clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, RAD = PI / 180;
  var R = 6371000;                         // mean radius of the Earth, metres
  var MW = 4320, MH = 2160;                // height map: one point every 5 minutes of arc, about 9 km
  var S_MAX = 1e5, PACE = 170;             // the ground never passes faster than PACE metres a second on screen, up to S_MAX
  function mod(a, n) { return ((a % n) + n) % n; }

  // Famous summits, metres. The height map averages 9 km at a time, which flattens them, so their true height is put back.
  var PEAKS = [
    ['Mount Everest', 27.988, 86.925, 8849], ['K2', 35.881, 76.513, 8611], ['Kangchenjunga', 27.703, 88.147, 8586], ['Annapurna', 28.596, 83.820, 8091], ['Nanga Parbat', 35.237, 74.589, 8126],
    ['Aconcagua', -32.653, -70.011, 6961], ['Chimborazo', -1.469, -78.817, 6263], ['Cotopaxi', -0.677, -78.436, 5897], ['Denali', 63.069, -151.007, 6190], ['Mount Logan', 60.567, -140.405, 5959],
    ['Popocatépetl', 19.023, -98.622, 5393], ['Mount Whitney', 36.578, -118.292, 4421], ['Mount Rainier', 46.853, -121.760, 4392], ['Mauna Kea', 19.821, -155.468, 4207], ['Kilimanjaro', -3.076, 37.353, 5895],
    ['Mount Kenya', -0.152, 37.308, 5199], ['Toubkal', 31.060, -7.915, 4167], ['Teide', 28.272, -16.643, 3715], ['Table Mountain', -33.957, 18.403, 1085], ['Mont Blanc', 45.833, 6.865, 4806],
    ['Matterhorn', 45.976, 7.658, 4478], ['Etna', 37.751, 14.993, 3357], ['Vesuvius', 40.821, 14.426, 1281], ['Mount Olympus', 40.086, 22.358, 2917], ['Elbrus', 43.353, 42.439, 5642],
    ['Ararat', 39.702, 44.298, 5137], ['Damavand', 35.955, 52.110, 5610], ['Mount Hermon', 33.416, 35.857, 2814], ['Mount Fuji', 35.361, 138.727, 3776], ['Puncak Jaya', -4.079, 137.158, 4884],
    ['Aoraki', -43.595, 170.142, 3724], ['Vinson Massif', -78.525, -85.617, 4892], ['Ben Nevis', 56.797, -5.004, 1345]
  ];

  // -------------------------------------------------------------------------------------------- directions
  // Earth frame: x to 0N 0E, y to the north pole, z to 0N 90W.
  function toDir(lat, lon, o) { var a = lat * RAD, b = lon * RAD, c = Math.cos(a); o[0] = c * Math.cos(b); o[1] = Math.sin(a); o[2] = -c * Math.sin(b); return o; }
  function latOf(d) { return Math.asin(clamp(d[1], -1, 1)) / RAD; }
  function lonOf(d) { return Math.atan2(-d[2], d[0]) / RAD; }
  function angleTo(a, b) { var x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return 2 * Math.asin(Math.min(1, Math.sqrt(x * x + y * y + z * z) / 2)); }

  // --------------------------------------------------------------------------------------------- the data
  var H8 = null, M8 = null, COL = null, CW = 0, CH = 0, LUT = new Float32Array(256);
  for (var q = 0; q < 256; q++) LUT[q] = q >= 128 ? Math.pow((q - 128) / 127, 2) * 8000 : -Math.pow((128 - q) / 127, 2) * 11000;
  // Reading the maps is heavy work, so it is done in small bites with a frame drawn between them.
  function pause(v) { return new Promise(function (ok) { setTimeout(function () { ok(v); }, 0); }); }
  function pixels(uri, bite) { // bite(data, first pixel, count) gets the picture in strips
    return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { (im.decode ? im.decode() : Promise.resolve()).then(function () { ok(im); }, function () { ok(im); }); }; im.onerror = function () { no(new Error('The map of the Earth could not be read.')); }; im.src = uri; }).then(pause).then(function (im) {
      var c = document.createElement('canvas'), x, y = 0; c.width = im.width; c.height = im.height; x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
      function next() { if (y >= c.height) return { w: c.width, h: c.height, canvas: c }; var h = Math.min(120, c.height - y); bite(x.getImageData(0, y, c.width, h).data, y * c.width, h * c.width); y += h; return pause().then(next); }
      return pause().then(next);
    });
  }

  var bH = 0, bM = 0, bRel = 0;            // results of sample(): height, share of land, relief nearby
  /** Smooth height and land cover from the real map. */
  function sample(lat, lon) {
    var x = (lon + 180) * 12 - 0.5, y = (90 - lat) * 12 - 0.5, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
    var a2 = a * a, a3 = a2 * a, b2 = b * b, b3 = b2 * b, lo = 1e9, hi = -1e9, h = 0;
    var X0 = (1 - 3 * a + 3 * a2 - a3) / 6, X1 = (4 - 6 * a2 + 3 * a3) / 6, X2 = (1 + 3 * a + 3 * a2 - 3 * a3) / 6, X3 = a3 / 6;
    var i0 = mod(i - 1, MW), i1 = mod(i, MW), i2 = mod(i + 1, MW), i3 = mod(i + 2, MW);
    for (var r = 0; r < 4; r++) {
      var o = clamp(j - 1 + r, 0, MH - 1) * MW, p0 = LUT[H8[o + i0]], p1 = LUT[H8[o + i1]], p2 = LUT[H8[o + i2]], p3 = LUT[H8[o + i3]];
      var w = r === 0 ? (1 - 3 * b + 3 * b2 - b3) / 6 : r === 1 ? (4 - 6 * b2 + 3 * b3) / 6 : r === 2 ? (1 + 3 * b + 3 * b2 - 3 * b3) / 6 : b3 / 6;
      h += w * (X0 * p0 + X1 * p1 + X2 * p2 + X3 * p3); if (p1 < lo) lo = p1; if (p1 > hi) hi = p1; if (p2 < lo) lo = p2; if (p2 > hi) hi = p2;
    }
    var o1 = clamp(j, 0, MH - 1) * MW, o2 = clamp(j + 1, 0, MH - 1) * MW;
    bM = ((M8[o1 + i1] * (1 - a) + M8[o1 + i2] * a) * (1 - b) + (M8[o2 + i1] * (1 - a) + M8[o2 + i2] * a) * b) / 255;
    bH = h; bRel = hi - Math.max(lo, 0);
  }
  function hash(x, y, z) { var n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; }
  function noise(x, y, z) { // -1 to 1
    var i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c);
    var p = lerp(lerp(hash(i, j, k), hash(i + 1, j, k), a), lerp(hash(i, j + 1, k), hash(i + 1, j + 1, k), a), b), q = lerp(lerp(hash(i, j, k + 1), hash(i + 1, j, k + 1), a), lerp(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), a), b);
    return lerp(p, q, c) * 2 - 1;
  }
  // Hills smaller than the map can show, down to wavelengths of 2.5 cells. The land is real, these are not.
  function octaves(cell) { return clamp(Math.floor(Math.log(7000 / (2.5 * cell)) / Math.LN2) + 1, 0, 8); }
  // Places where the land itself is the landmark, or where it has been made level. They live in the same list as the summits.
  var HOME = null, bT = 0, bC = [0, 0, 0];  // Kinetic Island's own land; how strongly, and with what colour, a shape paints the ground
  function dye(k, r, g, b) { bT = k; bC[0] = r; bC[1] = g; bC[2] = b; }
  function homeAt(x, z) { var N_ = 512, u = mod(x, 8192) / 16, v = mod(z, 8192) / 16, i = Math.floor(u) % N_, j = Math.floor(v) % N_, a = u - Math.floor(u), b = v - Math.floor(v), H = HOME.H, i1 = (i + 1) % N_, j1 = (j + 1) % N_; if (a + b < 1) { var p = H[j * N_ + i]; return p + a * (H[j * N_ + i1] - p) + b * (H[j1 * N_ + i] - p); } var q = H[j1 * N_ + i1]; return q + (1 - a) * (H[j1 * N_ + i] - q) + (1 - b) * (H[j * N_ + i1] - q); }
  function shaped(p, d, h) {
    var vx = d[0] - p.d[0], vy = d[1] - p.d[1], vz = d[2] - p.d[2], x = (vx * p.e[0] + vy * p.e[1] + vz * p.e[2]) * R, z = (vx * p.s[0] + vy * p.s[1] + vz * p.s[2]) * R, r = Math.sqrt(x * x + z * z), k, i;
    if (p.kind === 'level') { k = 1 - smooth(p.flat, p.r, r); return lerp(h, p.h, k); }
    if (p.kind === 'sea') { i = Math.cos(p.yaw || 0); k = Math.sin(p.yaw || 0); var lx = i * x - k * z - p.x, lz = k * x + i * z - p.z; r = Math.max(Math.abs(lx) - p.w, Math.abs(lz) - p.l); k = (1 - smooth(-130, 20, r)) * (p.isle ? smooth(p.isle, p.isle + 46, Math.sqrt(x * x + z * z)) : 1); return k > 0 ? lerp(h, -24, k) : h; }
    if (p.kind === 'hills') { k = 1 - smooth(3500, 7000, r); if (k <= 0) return h; i = 1 - Math.abs(noise(x / 1500, 2.5, z / 1500)); r = 1 - Math.abs(noise(x / 520, 9.5, z / 520)); dye(0.6 * k, 104, 128, 70); return h + k * (i * i * 330 + r * r * i * 110); }
    if (p.kind === 'horn') { k = Math.max(0, 1 - r / p.w + noise(x / 60, 6.1, z / 60) * 0.1 * smooth(0, 60, r)); if (k > 0) dye(Math.min(1, k * 5), k > 0.55 ? 120 : 84, k > 0.55 ? 124 : 136, k > 0.55 ? 104 : 62); return h + p.tall * Math.pow(k, 0.85); }
    if (p.kind === 'pyramid') { r = Math.max(Math.abs(x), Math.abs(z)); if (r < p.w) { h += p.tall * (1 - r / p.w); k = Math.floor(h / 9) & 1; dye(1, k ? 232 : 218, k ? 198 : 180, k ? 136 : 116); } return h; }
    if (p.kind === 'rock') { r = Math.sqrt(x * x / (p.x * p.x) + z * z / (p.z * p.z)) + noise(x / 260, 3.1, z / 260) * 0.07; k = 1 - smooth(0.62, 1, r); if (k > 0.02) { h += p.tall * k * (0.94 + 0.06 * noise(x / 120, 7.7, z / 120)); i = Math.sin(x / 38 + noise(x / 90, 1.3, z / 90) * 2) > 0.55; dye(Math.min(1, k * 4), i ? 150 : 190, i ? 62 : 84, i ? 38 : 50); } return h; }
    if (p.kind === 'canyon') {
      var best = 1e9, at = 0, L_ = p.line; for (i = 0; i < L_.length - 1; i++) { var ax = L_[i][0], az = L_[i][1], bx = L_[i + 1][0] - ax, bz = L_[i + 1][1] - az, t = clamp(((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz), 0, 1), q = Math.hypot(x - ax - bx * t, z - az - bz * t); if (q < best) { best = q; at = (i + t) / (L_.length - 1); } }
      best += (noise(x / 2300, 5.5, z / 2300) * 1500 + noise(x / 640, 8.5, z / 640) * 560) * smooth(150, 1500, best); if (best > 5400) return h;
      var river = lerp(950, 420, at), u = clamp((best - 90) / 4500, 0, 1), st = u * 5, f = Math.floor(st); u = (f + smooth(0.68, 0.98, st - f)) / 5; u = lerp(u, clamp((best - 90) / 4500, 0, 1), 0.16); var rim = Math.max(h, river + 1300), g = lerp(river, rim, u); i = Math.floor(g / 70 + noise(x / 900, 2.2, z / 900) * 0.8) % 5; i = i < 0 ? i + 5 : i;
      var B_ = [[196, 104, 66], [222, 158, 108], [172, 82, 56], [234, 190, 146], [206, 126, 84]][i]; if (best < 95) dye(1, 86, 128, 104); else dye(0.94 * (1 - smooth(4500, 5300, best)), B_[0], B_[1], B_[2]); return lerp(g, h, smooth(4700, 5400, best));
    }
    if (p.kind === 'home') { if (r > 4300) return h; k = 1 - smooth(3250, 4000, r + noise(x / 600, 4.4, z / 600) * 260); var y = homeAt(x, z); h = lerp(Math.min(h, -40), y, k); if (h > 0.4) { i = ((Math.round(mod(z, 8192) / 16) % 512) * 512 + Math.round(mod(x, 8192) / 16) % 512) * 4; dye(1, HOME.C[i], HOME.C[i + 1], HOME.C[i + 2]); if (k < 0.95 && y > 60) dye(1, 134, 120, 116); if (h < 5 && k < 0.6) dye(1, 240, 214, 150); } return h; }
    return h;
  }
  /** Height in metres at a direction from the centre of the Earth. Below 0 is sea, as deep as it really is. */
  function height(x, y, z, oct, peaks) {
    bT = 0; if (PAST.grid) return PAST.height(x, y, z, oct, noise);
    var h = natural(x, y, z, oct, peaks); if (peaks) for (var i = 0; i < peaks.length; i++) if (peaks[i].kind && (PAST.pyr || peaks[i].kind !== 'pyramid')) h = shaped(peaks[i], [x, y, z], h);
    if (PAST.ice > 0.02) { var d = [x, y, z], la = latOf(d), lo = lonOf(d); if (Math.abs(lo) + Math.abs(la) > 9) h = PAST.iced(la, lo, h, noise(x * R / 9000, y * R / 9000, z * R / 9000)); } return h;
  }
  function natural(x, y, z, oct, peaks) {
    var d = [x, y, z]; sample(latOf(d), lonOf(d));
    var c = (bM - 0.5) * 110 + noise(x * R / 2600, y * R / 2600, z * R / 2600) * 16 + noise(x * R / 700, y * R / 700, z * R / 700) * 6, k, h;     // metres past the shoreline, roughened
    if (c <= 0) { k = smooth(2, 40, -c); return k * Math.min(bH, -4) + (1 - k) * Math.max(c * 0.3 - 0.2, -4); }
    k = smooth(2, 40, c); h = k * Math.max(bH, 3) + (1 - k) * Math.min(c * 0.5 + 0.2, 3);
    var amp = clamp(bRel * 0.28, 3, 1100) * k, rough = smooth(120, 900, bRel), f = R / 7000;
    for (var i = 0; i < oct; i++) { var n = noise(x * f + i * 17.3, y * f - i * 9.1, z * f + i * 4.7); h += amp * lerp(n, 0.55 - 1.5 * Math.abs(n), rough); amp *= 0.5; f *= 2; }
    if (peaks) for (i = 0; i < peaks.length; i++) { var p = peaks[i]; if (!p.lift) continue; var e = Math.sqrt((x - p.d[0]) * (x - p.d[0]) + (y - p.d[1]) * (y - p.d[1]) + (z - p.d[2]) * (z - p.d[2])) * R / p.r; if (e < 1) h += p.lift * (0.5 * (1 - e) * (1 - e) + (e < 0.3 ? 0.5 * Math.pow(1 - e / 0.3, 1.35) : 0)); }
    return Math.max(h, 0.6);
  }

  // ---------------------------------------------------------------------------------------------- the globe
  function Globe(land, scene) {
    this.land = land; this.scene = scene; this.S = 1; this.E = 1; this.ready = false; this.loading = null; this.turn = 0; this.lift = 0; this.frame = 0; this.space = 0;   /* known from the first frame on: the light asks for it before the planet has been drawn once */
    this.p = [1, 0, 0]; this.e = [0, 0, -1]; this.s = [0, -1, 0]; this.lat = 0; this.lon = 0; this.ax = 0; this.az = 0; this.bx = 0; this.bz = 0; this.sunLon = 0; this.clock = 0; this.dest = null;
    this.nodes = new Map(); this.want = []; this.city = null; this.spot = { id: 'meadow', name: 'Earth' }; this.broken = {}; this.treeAt = null; this.metres = 0; this.nearW = []; this.tops = []; this.wonders = [];
    // What time has done to the planet (ages.js sets this). sea: metres the sea stands above where it is today, so 0 or below. tall: how high towns stand. ruin, green, bake,
    // hot, cold: 0 to 1. lamp: town lights. end: 1 when there is no light left in the sky. Heights are always counted from the sea of the day, so the sea stays at 0 for the runner.
    this.age = { sea: 0, tall: 1, ruin: 0, green: 0, bake: 0, hot: 0, cold: 0, lamp: 1, grow: 0, end: 0, log: 0, back: 0, year: 1e9, fewer: 0, ice: 0 }; this.seaTo = 0;
    this.built = { ma: 0, ice: 0, pyr: true }; this.cover = 0; this.waited = 0;
  }
  var G = Globe.prototype;
  G.R = R; G.peaks = PEAKS;

  /** Fetch and unpack the map. Safe to call again. */
  G.load = function () {
    var self = this; if (this.loading) return this.loading;
    this.loading = new Promise(function (ok, no) {
      if (OL.earthData) { ok(); return; }
      var s = document.createElement('script'); s.src = 'data/earth.js'; s.onload = ok; s.onerror = function () { no(new Error('The map of the Earth did not load. Check your connection and try again.')); }; document.head.appendChild(s);
    }).then(pause).then(function () {
      var n = MW * MH; H8 = new Uint8Array(n); M8 = new Uint8Array(n); return pixels(OL.earthData.map, function (d, at, many) { for (var i = 0; i < many; i++) { H8[at + i] = d[i * 4]; M8[at + i] = d[i * 4 + 1]; } });
    }).then(function (m) { m.canvas.width = 1; COL = new Uint8Array(2048 * 1024 * 4); return pixels(OL.earthData.color, function (d, at) { COL.set(d, at * 4); }); }).then(function (c) {
      CW = c.w; CH = c.h; self.picture = document.createElement('canvas'); self.picture.width = CW; self.picture.height = CH; var px = self.picture.getContext('2d'); px.filter = 'brightness(1.6) saturate(1.3)'; px.drawImage(c.canvas, 0, 0);
    }).then(pause).then(function () { self._places(OL.earthData.places); }).then(pause).then(function () { self._sites(); OL.earthData = null; }).then(pause).then(function () { self._draw(); }).then(pause).then(function () { self._charts(); }).then(pause).then(function () { PAST.prepare(); self.U.tIce.value = PAST.iceTex; self.ready = true; PAST.load().catch(function () { /* without them, time stops before the land moves */ }); });
    this.loading.catch(function () { self.loading = null; });
    return this.loading;
  };
  /** Today's heights and colours as two pictures, so the planet stays sharp when it is small. */
  G._charts = function () {
    var w = 1440, h = 720, u = new Uint8Array(w * h), i, j; for (j = 0; j < h; j++) for (i = 0; i < w; i++) { var o = (j * 3 + 1) * MW + i * 3 + 1, v = H8[o]; u[j * w + i] = M8[o] > 127 ? Math.max(v, 131) : Math.min(v, 124); }
    var c = document.createElement('canvas'), t; c.width = 1024; c.height = 512; c.getContext('2d').drawImage(this.picture, 0, 0, 1024, 512); t = new T.CanvasTexture(c); t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = T.RepeatWrapping; this.U.tCol.value = t; this.U.tNow.value = PAST.texture(u, w, h);
  };
  // ------------------------------------------------------------------------------------- the land of another time
  /** What the ground should look like at the date on the world's clock. */
  G._epoch = function () { var y = this.age.back, o = { ma: 0, ice: 0, pyr: true }; if (y > 1) { o.ice = PAST.iceAt(y); o.pyr = this.age.year > PAST.born('Pyramids of Giza'); if (PAST.ready && y > PAST.DRIFT) { o.ma = y / 1e6; o.ice = 0; } } return o; };
  /** Throw the old ground away and start again. The far view covers for it while the new one is made. */
  G.remake = function (e) {
    var self = this, me = this.runner; this.built = e; PAST.ice = e.ice; PAST.pyr = e.pyr; PAST.grid = e.ma ? PAST.gridAt(e.ma * 1e6) : null; this.nodes.forEach(function (n) { if (n.mesh) { self.group.remove(n.mesh); n.mesh.geometry.dispose(); n.mesh = null; } }); this.nodes.clear(); for (var k = 0; k < 6; k++) this._build(this._node(k, 0, 0, 0));
    this.cover = 1; this.hurry = 200; this.city = null; this.cityAt = null; this.cityKey = null; this.treeAt = null; this.treeDirty = true; this.broken = {}; this.pic = null; this.here = this._high(this.p); this._city(true); this.here = this._high(this.p); if (me && !me.air && !me.trip && this.S < 3) { me.y = Math.max(this.here, -0.95); me.climb = false; }
  };
  G._has = function (w) { return !PAST.grid && this.age.year >= PAST.born(w.name); };
  /** The map of the day: today's picture, or one drawn for the past, a few rows at a time. */
  G._chart = function () {
    var e = this.built; if (!e.ma && e.ice < 0.05) { this.pic = null; this.draft = null; return this.picture; } if (this.pic) return this.pic; var d = this.draft, w = 540, h = 270; if (!d || d.e !== e) { d = this.draft = { e: e, y: 0, c: document.createElement('canvas') }; d.c.width = w; d.c.height = h; d.x = d.c.getContext('2d'); d.x.drawImage(this.picture, 0, 0, w, h); d.im = d.x.createImageData(w, 1); }
    var t0 = performance.now(), v = [0, 0, 0], o = [0, 0, 0]; while (d.y < h && performance.now() - t0 < 4) { var la = 90 - (d.y + 0.5) / h * 180; for (var i = 0; i < w; i++) { var lo = (i + 0.5) / w * 360 - 180; toDir(la, lo, v); var g = height(v[0], v[1], v[2], 0, null) + (e.ma ? 0 : PAST.SEA * e.ice), p = i * 4, q = d.im.data; if (g > 0) { tint(la, lo, g, o); var dark = e.ma || o[2] > 200 ? 0.9 : 0.8; q[p] = o[0] * dark; q[p + 1] = o[1] * dark; q[p + 2] = o[2] * dark; } else { var k = smooth(0, 3500, -g); q[p] = lerp(44, 14, k); q[p + 1] = lerp(120, 44, k); q[p + 2] = lerp(160, 92, k); } q[p + 3] = 255; } d.x.putImageData(d.im, 0, d.y); d.y++; }
    if (d.y >= h) { this.pic = d.c; this.draft = null; } return d.c;
  };
  G._places = function (list) {
    var self = this; PEAKS.forEach(function (k) { var d = toDir(k[1], k[2], []); self.tops = self.tops || []; self.tops.push({ d: d, r: 15000, lift: Math.max(0, k[3] - height(d[0], d[1], d[2], 8, null)), name: k[0] }); });
    this.places = list.filter(function (p) { return p[1] > -89; }).map(function (p) { return { name: p[0], lat: p[1], lon: p[2], pop: p[3], d: toDir(p[1], p[2], []), r: 500 + 340 * Math.sqrt(Math.min(p[3], 2.2e7) / 1e5) }; });
    HOME = this.land.sets_.earth; this.home = frame({ name: 'Kinetic Island', lat: 0, lon: 0, pop: 3e6, r: 3600, home: true }); this.places.unshift(this.home); this.tops.push(frame({ kind: 'home', lat: 0, lon: 0, r: 4400 }));
  };
  /** Add the directions a place needs: up, east and south. */
  function frame(o) { var a = o.lat * RAD, b = o.lon * RAD; o.d = toDir(o.lat, o.lon, []); o.e = [-Math.sin(b), 0, -Math.cos(b)]; o.s = [Math.sin(a) * Math.cos(b), -Math.cos(a), -Math.sin(a) * Math.sin(b)]; return o; }
  // The famous places: shapes pressed into the land, level ground to stand them on, and how high that ground is.
  G._sites = function () {
    var self = this, K_ = OL.landShapes, tops = this.tops, a = K_.canyon, r = K_.rock; this.wonders = OL.wonders; this.wonders.forEach(frame);
    K_.pyramids.forEach(function (p) { tops.push(frame({ kind: 'pyramid', lat: p[0], lon: p[1], w: p[2], tall: p[3], r: p[2] * 1.5 })); });
    tops.push(frame({ kind: 'rock', lat: r.lat, lon: r.lon, x: r.x, z: r.z, tall: r.h, r: 2000 }));
    var c = frame({ kind: 'canyon', lat: 36.2, lon: -112.7, r: 150000 }); c.line = a.map(function (p) { var d = toDir(p[0], p[1], []), x = 0, z = 0; for (var i = 0; i < 3; i++) { x += (d[i] - c.d[i]) * c.e[i] * R; z += (d[i] - c.d[i]) * c.s[i] * R; } return [x, z]; }); tops.push(c);
    this.wonders.forEach(function (w) {
      var close = near(tops, w.d, 1000).filter(function (t) { return t.kind !== 'pyramid' && t.kind !== 'rock'; }); if (w.peak) { var up = { d: w.d, r: 2600, lift: w.peak - height(w.d[0], w.d[1], w.d[2], 8, close), name: w.name }; tops.push(up); close.push(up); }
      var h = height(w.d[0], w.d[1], w.d[2], 8, close); w.open = Math.max(w.clear, w.level || 0, w.island || 0, 46); w.base = w.base === 0 ? 0 : w.high || Math.max(h, 4);
      if (w.base && !w.wall && w.name !== 'Uluru' && w.name !== 'Grand Canyon') { var f = h < 1 && !w.island && !w.sea ? 420 : w.peak ? 74 : w.clear > 300 ? w.clear : Math.max(46, w.level || 0, w.island || 0, Math.min(w.clear, 200)); tops.unshift(frame({ kind: 'level', lat: w.lat, lon: w.lon, flat: w.high ? 280 : f, r: w.high ? 8000 : w.island ? f + 60 : f * 1.5 + 20, h: w.base })); }
      if (w.sea) tops.unshift(frame({ kind: 'sea', lat: w.lat, lon: w.lon, yaw: w.yaw && w.base === 0 ? w.yaw : 0, x: w.sea[0], z: w.sea[1], w: w.sea[2], l: w.sea[3], isle: w.base === 0 ? 0 : w.island || w.clear, r: Math.hypot(w.sea[0], w.sea[1]) + Math.hypot(w.sea[2], w.sea[3]) + 60 }));
      if (w.wall) { tops.push(frame({ kind: 'hills', lat: w.lat, lon: w.lon, r: 7000 })); self._wallPath(w); }
      if (w.name === 'Machu Picchu') tops.push(frame({ kind: 'horn', lat: w.lat - 0.0052, lon: w.lon - 0.001, w: 330, tall: 300, r: 420 }));
      if (w.town) { var t = null; self.places.forEach(function (q) { if (q.pop > 1e6 && !q.home && (!t || angleTo(q.d, w.d) < angleTo(t.d, w.d))) t = q; }); t.r = Math.max(t.r, angleTo(t.d, w.d) * R + 1300); }
    });
  };
  function near(list, d, metres) { return list.filter(function (k) { return angleTo(k.d, d) * R < metres + k.r; }); }

  /** Stand at a real place, in the middle of the morning. */
  G.setAt = function (lat, lon) {
    this.age.sea = this.seaTo; this.lat = clamp(lat, -89.9998, 89.9998); this.lon = lon; toDir(this.lat, lon, this.p); this._axes(); this.S = 1; this.E = 1; this.sunLon = lon + 32; this.bx = this.bz = 0; this.cityAt = null; this.treeAt = null; this.broken = {}; this.localTops = near(this.tops, this.p, 60000); this.metres = 0; this.hurry = 150; if (this._stale()) this.remake(this._epoch()); this._city(true);
  };
  G._stale = function () { var a = this._epoch(), b = this.built; return a.pyr !== b.pyr || Math.abs(a.ice - b.ice) > 0.05 || (a.ice < 0.02) !== (b.ice < 0.02) || Math.abs(a.ma - b.ma) > 0.25; };
  G._axes = function () { var a = this.lat * RAD, b = this.lon * RAD, e = this.e, s = this.s; e[0] = -Math.sin(b); e[1] = 0; e[2] = -Math.cos(b); s[0] = Math.sin(a) * Math.cos(b); s[1] = -Math.cos(a); s[2] = -Math.sin(a) * Math.sin(b); };
  /** The direction, from the Earth's centre, of a point given in screen metres. */
  var _d = [0, 0, 0];
  G._at = function (x, z) {
    var w = this.land.wrap, ox = w(x - this.ax) * this.S, oz = w(z - this.az) * this.S, D = Math.sqrt(ox * ox + oz * oz) / R, p = this.p; if (D < 1e-12) { _d[0] = p[0]; _d[1] = p[1]; _d[2] = p[2]; return _d; }
    var c = Math.cos(D), k = Math.sin(D) / (D * R), e = this.e, s = this.s; for (var i = 0; i < 3; i++) _d[i] = p[i] * c + (e[i] * ox + s[i] * oz) * k; return _d;
  };
  G._high = function (d) { var h = height(d[0], d[1], d[2], octaves(Math.max(13, 13 * this.S)), this.localTops) - this.age.sea; return h > 0 ? h * this.E / this.S : h / this.S; };
  G.ground = function (x, z) { return this._high(this._at(x, z)); };

  // ------------------------------------------------------------------------------------------- moving about
  /** Follow the runner: px, pz in screen metres, v in km/h. Afterwards `turn` is what to add to every heading, and `lift` to every height. */
  G.move = function (px, pz, v, dt, factor, calm) {
    var w = this.land.wrap, dx = w(px - this.ax) * this.S, dz = w(pz - this.az) * this.S, dist = Math.sqrt(dx * dx + dz * dz); this.ax = px; this.az = pz; this.turn = 0; this.bx += dx; this.bz += dz; this.metres += dist;
    if (dist > 1e-6) {
      var a = Math.atan2(dx, -dz), D = dist / R, la = this.lat * RAD, sl = Math.sin(la) * Math.cos(D) + Math.cos(la) * Math.sin(D) * Math.cos(a), lb = Math.asin(clamp(sl, -1, 1));
      var lo = this.lon * RAD + Math.atan2(Math.sin(a) * Math.sin(D) * Math.cos(la), Math.cos(D) - Math.sin(la) * sl);
      // a straight run is a great circle, so its compass heading drifts: turn the runner to match
      var dl = this.lon * RAD - lo, back = Math.atan2(Math.sin(dl) * Math.cos(la), Math.cos(lb) * Math.sin(la) - Math.sin(lb) * Math.cos(la) * Math.cos(dl)), t = back + PI - a; this.turn = -(t - 2 * PI * Math.round(t / (2 * PI)));
      this.lat = clamp(lb / RAD, -89.9999, 89.9999); this.lon = mod(lo / RAD + 180, 360) - 180; toDir(this.lat, this.lon, this.p); this._axes();
    }
    // Shrink or grow towards the size that suits this speed. Hills stand taller once they are small (E), or they would vanish.
    this.wide = Math.max(0, (this.wide || 0) - dt / 4.2); var want = clamp(v / 3.6 / PACE * (1 + 9 * smooth(0, 0.7, this.wide)), 1, S_MAX),       /* wide: for a moment, much more of it */
       before = this.here || 0, S = Math.exp(lerp(Math.log(this.S), Math.log(want), 1 - Math.exp(-dt * 5))); if (Math.abs(S - want) < want * 1e-4) S = want;
    this.here = this._high(this.p); var old = this.here; this.S = S; this.age.sea = this.seaTo; this.E = 1 + 2.6 * smooth(0.3, 2.3, Math.log(S) / Math.LN10); this.here = this._high(this.p); this.lift = old > 0 && before !== undefined ? this.here - old : 0;
    this.clock += dt; var f = factor || 1; this.sunLon = mod(this.sunLon - dt * Math.min(f, calm ? 2400 : 14400) / 240 + 180, 360) - 180; this.season = (this.season || 0) + dt * Math.min(f - 1, 3.156e6) / 86400;                    // the Sun moves 15 degrees an hour
  };
  /** Kilometres and heading from here to a place. */
  G.wayTo = function (t) { var d = t.d || toDir(t.lat, t.lon, []), D = angleTo(this.p, d), x = d[0] * this.e[0] + d[1] * this.e[1] + d[2] * this.e[2], z = d[0] * this.s[0] + d[1] * this.s[1] + d[2] * this.s[2]; return { km: D * R / 1000, yaw: Math.atan2(-x, -z) }; };
  G.localTime = function () { return mod(12 + (this.lon - this.sunLon) / 15, 24); };

  // --------------------------------------------------------------------------------------------- the ground
  var FACE = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
  var N = 24, ROW = N + 3, INDEX = null;
  function onCube(f, s, t, o) { var a = Math.tan(s * PI / 4), b = Math.tan(t * PI / 4), F = FACE[f], x = F[0][0] + F[1][0] * a + F[2][0] * b, y = F[0][1] + F[1][1] * a + F[2][1] * b, z = F[0][2] + F[1][2] * a + F[2][2] * b, l = 1 / Math.sqrt(x * x + y * y + z * z); o[0] = x * l; o[1] = y * l; o[2] = z * l; return o; }
  function makeNode(f, l, i, j) { var k = 2 / (1 << l), d = onCube(f, -1 + (i + 0.5) * k, -1 + (j + 0.5) * k, []); return { f: f, l: l, i: i, j: j, d: d, size: PI / 2 * R / (1 << l), mesh: null, used: 0 }; }
  G._node = function (f, l, i, j) { var k = f + l * 8 + i * 256 + j * 256 * 65536, n = this.nodes.get(k); if (!n) { n = makeNode(f, l, i, j); n.key = k; this.nodes.set(k, n); } return n; };
  function tint(lat, lon, h, o) { // the real colour of the land, brightened to match the game
    if (PAST.grid) return PAST.tint(lat, lon, h, o, noise);
    var x = mod((lon + 180) / 360 * CW - 0.5, CW), y = clamp((90 - lat) / 180 * CH - 0.5, 0, CH - 1.001), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, i1 = (i + 1) % CW, A = (j * CW + i) * 4, B = (j * CW + i1) * 4, C = ((j + 1) * CW + i) * 4, D = ((j + 1) * CW + i1) * 4, c = [0, 0, 0], k, m = 0;
    for (k = 0; k < 3; k++) { c[k] = lerp(lerp(COL[A + k], COL[B + k], a), lerp(COL[C + k], COL[D + k], a), b) / 255; m += c[k] / 3; }
    if (c[2] > c[0] * 1.35 && c[2] > c[1] * 1.02 && m < 0.3) { c[0] = 0.40; c[1] = 0.50; c[2] = 0.26; m = 0.39; }                                   // a scrap of sea in the picture: use coastal green
    // nudge the photograph towards the game's own greens and sands
    var green = (c[1] - c[0]) / m, dry = 1 - smooth(-0.09, 0.07, green), G_ = [0.44, 0.70, 0.31], D_ = [0.93, 0.76, 0.48], lum = clamp(0.55 + m * 1.15, 0.55, 1.12), pale = smooth(0.62, 0.8, m);
    var snow = 5300 * (1 - Math.pow(Math.min(1, Math.abs(lat) / 78), 1.6)), w = smooth(snow - 250, snow + 350, h);
    for (k = 0; k < 3; k++) { var v = Math.pow(clamp(m + (c[k] - m) * 1.75, 0.02, 1), 0.56) * 1.05; if (k === 2) v *= 0.9; v = lerp(v, lerp(G_[k], D_[k], dry) * lum, 0.62 * (1 - pale)); o[k] = Math.round(clamp(lerp(v, k === 2 ? 0.98 : 0.93, w), 0, 1) * 255); }
    if (PAST.ice > 0.02) { var al = Math.abs(lat), step = PAST.ice * smooth(33, 45, al) * 0.6 * (1 - w); o[0] = lerp(o[0], 176, step); o[1] = lerp(o[1], 170, step); o[2] = lerp(o[2], 112, step); w = PAST.onIce(lat, lon, 0); o[0] = lerp(o[0], 230, w); o[1] = lerp(o[1], 242, w); o[2] = lerp(o[2], 252, w); for (k = 0; k < 3; k++) o[k] = Math.round(o[k]); }
    return o;
  }
  G._build = function (n) {
    var P = new Float32Array(ROW * ROW * 3), U = new Float32Array(ROW * ROW * 3), Hh = new Float32Array(ROW * ROW), C = new Uint8Array(ROW * ROW * 4), k = 2 / (1 << n.l), s0 = -1 + n.i * k, t0 = -1 + n.j * k, d = [0, 0, 0], c = [0, 0, 0], v = 0, cell = n.size / N, oct = octaves(cell), tops = near(this.tops, n.d, n.size * 0.8), drop = n.size * 0.02 + 20;
    if (cell > 9000) tops = [];
    for (var b = -1; b <= N + 1; b++) for (var a = -1; a <= N + 1; a++, v++) {
      var edge = a < 0 || b < 0 || a > N || b > N; onCube(n.f, s0 + clamp(a, 0, N) / N * k, t0 + clamp(b, 0, N) / N * k, d); var h = height(d[0], d[1], d[2], oct, tops), r = R - (edge ? drop : 0);
      P[v * 3] = d[0] * r - n.d[0] * R; P[v * 3 + 1] = d[1] * r - n.d[1] * R; P[v * 3 + 2] = d[2] * r - n.d[2] * R; U[v * 3] = d[0]; U[v * 3 + 1] = d[1]; U[v * 3 + 2] = d[2]; Hh[v] = h; var bt = bT; tint(latOf(d), lonOf(d), h, c); if (bt > 0) for (var q = 0; q < 3; q++) c[q] = Math.round(lerp(c[q], bC[q], bt)); C[v * 4] = c[0]; C[v * 4 + 1] = c[1]; C[v * 4 + 2] = c[2]; C[v * 4 + 3] = 255;
    }
    if (!INDEX) { var I = []; for (b = 0; b < ROW - 1; b++) for (a = 0; a < ROW - 1; a++) { var q0 = b * ROW + a; I.push(q0, q0 + 1, q0 + ROW, q0 + 1, q0 + ROW + 1, q0 + ROW); } INDEX = new T.BufferAttribute(new Uint16Array(I), 1); }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(U, 3)); g.setAttribute('aH', new T.BufferAttribute(Hh, 1)); g.setAttribute('aC', new T.BufferAttribute(C, 4, true)); g.setIndex(INDEX); g.boundingSphere = new T.Sphere(new T.Vector3(), n.size * 0.8 + 90000);
    n.mesh = new T.Mesh(g, this.mat); n.mesh.matrixAutoUpdate = false; n.mesh.visible = false; this.group.add(n.mesh);
  };
  G._draw = function () { // everything there is to see, made once
    var U = this.U = { uS: { value: 1 }, uE: { value: 1 }, uSunT: { value: new T.Vector3(0, 1, 0) }, uDayP: { value: 1 }, uFar: { value: 0 }, uG1: { value: new T.Vector4() }, uG2: { value: new T.Vector4() }, uMix: { value: 0 }, uCity: { value: new T.Vector3(0, 0, 0) }, uPlaza: { value: new T.Vector4(0, 0, 0, 0) }, uW: { value: new T.Vector2() },
      uSea: { value: 0 }, uAge: { value: new T.Vector4(0, 0, 0, 0) }, uAge2: { value: new T.Vector4(0, 0, 0, 0) }, uAirC: { value: new T.Color(0.34, 0.60, 1) }, uBorn: { value: new T.Vector4(0, 0, 0, 0) },
      tNow: { value: null }, tCol: { value: null }, tPA: { value: null }, tPB: { value: null }, tIce: { value: null }, uPast: { value: new T.Vector4(0, 0, 0, 0) }, uHit: { value: new T.Vector4(0, 1, 0, -1) } }, u, k; for (k in this.land.U) U[k] = this.land.U[k];
    this.group = new T.Group(); this.scene.add(this.group); this.group.visible = false;
    this.mat = new T.ShaderMaterial({ uniforms: U,
      vertexShader: K.REL + K.WAVE_V + 'attribute float aH; attribute vec4 aC; uniform float uE,uSea; varying vec3 vP,vC,vUp,vD; varying float vH; void main(){ vH=aH; vC=aC.rgb; vD=normal; vec4 w=modelMatrix*vec4(position+normal*max(aH-uSea,0.)*uE,1.); vP=olWave(w.xyz,w.xyz,-1.); vUp=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*vec4(olSeen(vP,cameraPosition),1.); }',
      fragmentShader: ['precision highp float; ' + K.SUN + K.HUE + K.WAVE_F + K.CRACK + K.RIP + 'uniform vec3 uFogC,uSun,uSunC; uniform float uNight;' + K.SURF + 'uniform vec4 uPlaza; varying vec3 vP,vC,vUp; varying float vH; uniform vec3 uAmb,uSunT,uGlowC,uCity; uniform vec2 uFogR,uW; uniform vec4 uGlow,uG1,uG2; uniform float uT,uS,uDayP,uFar,uMix,uSea; uniform vec4 uAge,uAge2,uBorn,uHit; uniform vec3 uAirC;',
        'float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }',
        'float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }',
        PAST.GL,
        'float patches(vec4 g,vec2 m){ return h21(mod(floor(m*g.z+g.xy),64.))-.5; }',
        'void main(){ if(uWo.x>.5+abs(vP.x)*1e-9&&olPit(vP.xz)) discard; vec3 V=vP-cameraPosition; float d=length(V); V/=max(d,1e-4); vec3 n=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(n,vUp)<0.) n=-n; vec2 m=vP.xz*uS; float px=max(fwidth(vP.x),fwidth(vP.z));',
        ' vec3 c=vC*vC*(.46+.54*vC); float H=vH; if(uPast.x>.002+abs(vP.x)*1e-9) H=farMap(c,vH); float det=1.-smoothstep(1.2,9.,px), pale=smoothstep(.45,.75,min(c.r,c.b)); c*=1.-.22*pale; c*=1.+(mix(patches(uG1,m),patches(uG2,m),uMix))*.17*det*(1.-.7*pale)*mix(.25,1.,smoothstep(70.,260.,d*uS));',
        // broad fields of lighter and darker ground at every size of world, so speed can always be seen
        ' float fa=vn(mod(m*uG1.z+uG1.xy,64.)*.23), fb=vn(mod(m*uG2.z+uG2.xy,64.)*.23); c*=1.+(smoothstep(.42,.58,mix(fa,fb,uMix))-.5)*.26*(1.-smoothstep(2.,14.,px))*(1.-.6*pale);',
        // what the ages do to the land. uAge: baked, glowing, frozen, overgrown
        ' float town=0.; vec2 lampQ=vec2(0.); float under=1.-smoothstep(-8.,2.,H); if(under>.001&&uSea<-abs(vP.x)*1e-9-.5){ float dd=-H; vec3 bed=mix(vec3(.60,.49,.33),vec3(.235,.185,.165),smoothstep(60.,4200.,dd)); float salt=smoothstep(.50,.66,mix(fa,fb,uMix))*smoothstep(1800.,4300.,dd); bed=mix(bed,vec3(.74,.70,.63),salt*.75); bed=mix(bed,vec3(.27,.31,.11),min(1.,uPast.w*1.3)*(1.-smoothstep(70.,140.,dd))); bed*=1.+(mix(patches(uG1,m),patches(uG2,m),uMix))*.22*det; c=mix(c,bed,under); }',
        ' if(uAge.w>.002+abs(vP.x)*1e-9){ float gk=smoothstep(.0,.10,c.g-c.r*.82)*uAge.w; c=mix(c,c*vec3(.52,1.02,.50)+vec3(.0,.012,.0),gk); }',
        ' if(uAge.x>.002+abs(vP.x)*1e-9){ float lm=dot(c,vec3(.3,.59,.11)); vec3 dry=mix(vec3(.62,.36,.17),vec3(.90,.68,.42),smoothstep(.05,.45,lm))*(.62+1.1*lm); c=mix(c,dry,uAge.x*(1.-.72*under)); }',
        ' if(uAge.z>.002+abs(vP.x)*1e-9){ float lz=dot(c,vec3(.3,.59,.11)); c=mix(c,vec3(.40,.42,.50)*(.35+1.2*lz),uAge.z); }',
        ' float dry=smoothstep(-.02,.6,H-uSea)*(1.-uAge.y)*(1.-under)*(1.-smoothstep(1.6,2.6,uS)); if(dry>.003+abs(vP.x)*1e-9) c=olLand(c,m+uW,vP,n,vUp,V,d*uS,dry*(uCity.z>0.?1.-(1.-smoothstep(uCity.z*.92,uCity.z,length(m-uCity.xy))):1.));',
        // flowers and pebbles underfoot at running size
        ' if(uS+abs(vP.x)*1e-9<2.5){ vec2 q=(m+uW)/1.3; float e=h21(mod(floor(q),977.)); vec2 f=fract(q)-.5; float sp=(1.-max(uAge.x,uAge.z))*step(.9,e)*(1.-smoothstep(.05,.09,length(f+vec2(fract(e*77.)-.5,fract(e*191.)-.5)*.5)))*(1.-smoothstep(50.,200.,d)); c=mix(c,mix(c*1.4,mix(vec3(1.,.95,.7),vec3(.95,.3,.35),step(.5,fract(e*31.))),step(c.r*1.06,c.g)),sp);',
        // streets, on the same 64 metre blocks as the buildings
        '  if(uCity.z>abs(vP.x)*1e-9){ vec2 q2=m-uCity.xy; float k=(1.-smoothstep(uCity.z*.92,uCity.z,length(q2))); if(uPlaza.z>abs(vP.x)*1e-9){ float pr=length(m-uPlaza.xy); k*=smoothstep(uPlaza.z,uPlaza.z+1.,pr); } vec2 g=abs(mod(q2+32.,64.)-32.); float st=min(g.x,g.y), aa=px*uS+.02; float road=(1.-smoothstep(7.5,7.5+aa,st))*k; c=olStreet(c,q2,k,d,px*uS); town=k; lampQ=q2; c+=vec3(1.,.7,.35)*uNight*road*(.012+.9*olRip(d)); } if(uPlaza.z>abs(vP.x)*1e-9){ vec2 q4=m-uPlaza.xy; float pr=length(q4), in_=1.-smoothstep(uPlaza.z,uPlaza.z+1.,pr), aa=px*uS+.05; vec3 g4=uPlaza.w>.5?vec3(.80,.62,.38):vec3(.26,.50,.15); float pn=1.-smoothstep(30.,140.,d*uS); g4*=1.+(olN(q4*.9)*.34+olN(q4*3.3)*.34+olN(q4*vec2(9.,13.))*.26-.47)*pn; vec2 ps=abs(fract(q4/1.4)-.5); vec3 pth=vec3(.62,.55,.45)*(.90+.18*olH(floor(q4/1.4)))*(1.-.34*pn*smoothstep(.470-aa,.495,max(ps.x,ps.y))); float path=max(1.-smoothstep(5.,5.+aa,min(abs(q4.x),abs(q4.y))),1.-smoothstep(3.,3.+aa,abs(pr-uPlaza.z*.62))); path=max(path,smoothstep(uPlaza.z-7.,uPlaza.z-7.+aa,pr)); c=mix(c,mix(g4,pth,path),in_*step(.5,uPlaza.z)); } }',
        ' float cap=max(0.,dot(vUp,normalize(mix(uSun,uSunT,uFar)))); vec3 sd=normalize(mix(uSun,uSunT,uFar)); float lit=max(0.,dot(n,sd)); float day=smoothstep(-.10,.20,dot(vUp,uSunT)); float bal=clamp(mix(.09,1.,day)/mix(.09,1.,uDayP),.05,mix(5.,1.5,max(uAge.x,uAge.z)));',
        ' vec3 seaR=vec3(0.); float seaK=0.; float hh=H-uSea; float sea=1.-smoothstep(-.02,.02+fwidth(H)*.7,hh); if(sea>0.){ float dp=max(0.,-hh); vec3 w=mix(vec3(.05,.46,.50),vec3(.012,.15,.36),smoothstep(3.,900.,dp)); w=mix(w,vec3(.008,.085,.26),smoothstep(900.,5500.,dp)); float a=vn((m+uW)/9.+uT*.35), b=vn((m+uW)/3.7-uT*.5+a*2.); float sm=1.-smoothstep(1.5,5.,uS); float rp=abs(a*.6+b*.4-.5); w+=vec3(.5,.6,.6)*(1.-smoothstep(.006,.018+px*.02,rp))*sm*(1.-smoothstep(120.,520.,d))*.55; w=mix(w,vec3(.75,.92,.92),(1.-smoothstep(0.,1.1,dp))*.7*sm);',
        '  float fr=pow(1.-max(0.,dot(-V,vUp)),4.); vec3 rn=normalize(vUp+vec3(a-.5,0.,b-.5)*.18*sm); if(sm>.003+abs(vP.x)*1e-9){ float cr; vec3 wn=olWater(m+uW,vUp,uT,px*uS,cr); rn=normalize(mix(vUp,wn,sm*(1.-smoothstep(500.,2600.,d*uS)))); float f2=.03+.97*pow(1.-max(0.,dot(-V,rn)),5.); vec3 R=reflect(V,rn); R.y=abs(R.y); vec3 sk=olSky(R)*mix(.92,1.,cr); float sp=pow(max(0.,dot(R,sd)),260.)*3.4+pow(max(0.,dot(R,sd)),28.)*.22; seaR=(sk*f2+uSunC*sp*olSunStill(vP,vUp))*sm*sea; seaK=f2*sm*sea; w+=vec3(.0,.10,.09)*cr*sm*(.5+.5*smoothstep(900.,20.,dp)); float cap2=olCaps(m+uW,cr,uT); w=mix(w,vec3(.86,.93,.95),cap2*sm*.8*(1.-smoothstep(150.,700.,d*uS))); } w=mix(w,uFogC*.8,fr*.55*(1.-sm)); w+=vec3(.9)*pow(max(0.,dot(reflect(V,rn),sd)),mix(60.,26.,uFar))*.55*(1.-sm); c=mix(c,w,sea); lit=mix(lit,max(cap,.35),sea); n=mix(n,vUp,sea); }',
        ' vec3 alb=c; vec3 L=uAmb*(.62+.38*dot(n,vUp))+uSunC*smoothstep(0.,mix(1.,.6,uFar),lit)*1.08*(uFar+abs(vP.x)*1e-9<.02?olSun(vP,n):1.); c*=L*bal*(1.-seaK); if(uWet>.004+abs(vP.x)*1e-9&&uS<2.6&&sea<.5) c=olWetUp(c,m+uW,n,vUp,V,d*uS,px*uS,town,town,lampQ); c+=seaR+olLamps(alb,lampQ,uNight*town); if(uAge.y>.002+abs(vP.x)*1e-9){ float ve=pow(1.-abs(2.*mix(fa,fb,uMix)-1.),7.), low=1.-smoothstep(-5200.,900.,H); c+=vec3(1.,.21,.035)*uAge.y*(ve*(.75+.9*low)+.10+.34*low)*(.75+.25*sin(uT*.7+fb*9.)); c+=vec3(1.,.62,.22)*uAge.y*pow(ve,3.)*low*.9; }\n float rp=olRip(length(vP.xz))*(1.-day)*(1.-uAge.z); c+=rp*mix(vec3(.55,.42,.22)*.10,vec3(.08,.62,.80)*(.30+.9*step(.5,vn(m/mix(4.,max(60.,uS*.9),uFar)+uT*.4))),sea); c+=uGlowC*uGlow.w*(1.-.92*uFar*(1.-uAge2.x))*exp(-dot(vP-uGlow.xyz,vP-uGlow.xyz)/mix(110.,240.,uAge2.x*uFar))*(mix(c,alb,uAge2.x)*2.+.08);',
        ' if(uHit.w>abs(vP.x)*1e-9){ float hr=acos(clamp(dot(normalize(vD),uHit.xyz),-1.,1.)), fr=hr-uHit.w; float hot=exp(-abs(fr)*mix(5.,30.,step(0.,fr)))*(1.-smoothstep(1.6,3.1,uHit.w)); c=mix(c,vec3(.055,.040,.035)*(.6+alb),(1.-smoothstep(-.12,.0,fr))*.86*(1.-smoothstep(2.4,3.3,uHit.w))); c+=vec3(1.,.42,.10)*hot*1.9+vec3(1.,.75,.4)*exp(-hr*hr*90.)*(1.-smoothstep(.2,1.5,uHit.w))*2.; }\n float edge=pow(1.-max(0.,dot(-V,vUp)),5.); c=mix(c,uAirC*day,edge*.42*uFar*uAge2.y);\n if(uBorn.y>.002+abs(vP.x)*1e-9){ float r=length(vUp-vec3(0.,1.,0.))*1.12-uBorn.x; float ve2=pow(1.-abs(2.*mix(fa,fb,uMix)-1.),5.); vec3 raw=vec3(1.,.30,.07)*(ve2*1.5+.10); c=mix(c,raw,smoothstep(.0,.10,r)*uBorn.y); c+=vec3(1.,.90,.66)*exp(-abs(r)*mix(9.,26.,smoothstep(0.,.05,r)))*1.7*uBorn.y; }\n c=olFront(c,vP); c=mix(c,uFogC,smoothstep(uFogR.x,uFogR.y,d)*(1.-uFar*.85)); c=cracked(c,vP.xz); gl_FragColor=vec4(olHue(c,vP-cameraPosition),1.); }'].join('\n') });
    for (k = 0; k < 6; k++) this._build(this._node(k, 0, 0, 0));
    // the thin blue line of air round the edge
    this.air = new T.Mesh(new T.SphereGeometry(1, 96, 64), new T.ShaderMaterial({ side: T.BackSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uA: { value: 0 }, uSunT: U.uSunT, uRel: K.rel, uAirC: U.uAirC }, vertexShader: K.REL + 'varying vec3 vN,vV; void main(){ vec4 w=modelMatrix*vec4(position,1.); vN=normalize(mat3(modelMatrix)*position); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*vec4(olSeen(w.xyz,cameraPosition),1.); }', fragmentShader: 'precision highp float; varying vec3 vN,vV; uniform float uA; uniform vec3 uSunT,uAirC; void main(){ float f=abs(dot(normalize(vN),normalize(vV))); float day=smoothstep(-.25,.3,dot(vN,uSunT)); gl_FragColor=vec4(uAirC*.9*pow(clamp(f/.26,0.,1.),2.2)*uA*(.08+day),1.); }' }));
    this.air.frustumCulled = false; this.air.renderOrder = -4; this.scene.add(this.air); this.air.visible = false;
    // towns as points of light once they are too small to see
    var n = this.places.length, P = new Float32Array(n * 3), D = new Float32Array(n * 3), Z = new Float32Array(n * 2), i; for (i = 0; i < n; i++) { var p = this.places[i], h = Math.max(0, height(p.d[0], p.d[1], p.d[2], 0, null)); for (k = 0; k < 3; k++) { P[i * 3 + k] = p.d[k] * R; D[i * 3 + k] = p.d[k]; } Z[i * 2] = h; Z[i * 2 + 1] = clamp(Math.log(Math.max(p.pop, 1000)) / Math.LN10 - 3, 0, 4.4); }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(D, 3)); g.setAttribute('aZ', new T.BufferAttribute(Z, 2));
    this.lights = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uE: U.uE, uS: U.uS, uSunT: U.uSunT, uA: { value: 0 }, uRel: K.rel, uSea: U.uSea, uAge2: U.uAge2, uRip: U.uRip }, vertexShader: K.REL + '' + K.RIP + 'attribute vec2 aZ; uniform float uE,uS,uA,uSea; uniform vec4 uAge2; uniform vec3 uSunT; varying float vK,vN,vG; void main(){ vG=uAge2.z; vec4 w=modelMatrix*vec4(position+normal*((aZ.x-uSea)*uE+90.*uE),1.); vec3 up=normalize(mat3(modelMatrix)*normal); vec4 mv=viewMatrix*vec4(olSeen(w.xyz,cameraPosition),1.); float need=mix(0.,2.6-1.3*vG,smoothstep(1.6,4.4,log(uS)/2.3026)); vK=smoothstep(need-.5,need+.3,aZ.y)*uA*step(0.,dot(up,normalize(cameraPosition-w.xyz))+.02); vN=1.-smoothstep(-.12,.15,dot(up,uSunT)); float rp=olRip(length(w.xz))*vN; vK=min(vK*(1.+2.*rp)+rp*uA*.8*step(need-1.6,aZ.y)*step(.0,dot(up,normalize(cameraPosition-w.xyz))+.02),2.2); gl_PointSize=(2.2+aZ.y*1.5)*(1.+vN*.8)*(1.+vG*.35)*(1.+1.1*rp); gl_Position=projectionMatrix*mv; }', fragmentShader: 'precision highp float; varying float vK,vN,vG; void main(){ float r=length(gl_PointCoord-.5)*2.; if(r>1.||vK<.01) discard; float a=mix(step(r,.8)*.85,pow(1.-r,1.4)*1.3,vN); gl_FragColor=vec4(mix(mix(vec3(1.,.96,.86),vec3(1.,.72,.34),vN),vec3(.62,.95,1.),vG*.8),min(a,1.)*vK); }' }));
    this.lights.frustumCulled = false; this.lights.matrixAutoUpdate = false; this.lights.renderOrder = 2; this.group.add(this.lights);
  };
  var _m = new T.Matrix4(), _x = new T.Vector3(), _y = new T.Vector3(), _z = new T.Vector3();
  G._place = function (mesh, d) { var S = this.S, p = this.p, k = 1 / S, m = mesh.matrix.elements; m[0] = m[5] = m[10] = k; m[1] = m[2] = m[3] = m[4] = m[6] = m[7] = m[8] = m[9] = m[11] = 0; m[12] = (d[0] - p[0]) * R * k; m[13] = (d[1] - p[1]) * R * k; m[14] = (d[2] - p[2]) * R * k; m[15] = 1; mesh.matrixWorldNeedsUpdate = true; };
  G._pieces = function () { // choose which squares of ground to draw, and build a few that are missing
    var self = this, S = this.S, p = this.p, eye = Math.max(this.here || 0, 0) * S / this.E + 6 * S, reach = Math.acos(R / (R + eye)) + Math.acos(R / (R + 9000 * this.E)) + 0.004, list = this.want; list.length = 0; this.frame++; var f = this.frame, shown = 0;
    function walk(n) {
      n.used = f; var a = angleTo(n.d, p), half = n.size * 0.72 / R; if (a - half > reach) return; var far = Math.max(0, (a - half) * R), cell = n.size / N;
      if (n.l < 15 && cell > 13 * S && far + 4 * S < n.size * (self.fine || 1.08)) {
        var c = [self._node(n.f, n.l + 1, n.i * 2, n.j * 2), self._node(n.f, n.l + 1, n.i * 2 + 1, n.j * 2), self._node(n.f, n.l + 1, n.i * 2, n.j * 2 + 1), self._node(n.f, n.l + 1, n.i * 2 + 1, n.j * 2 + 1)], all = true;
        for (var k = 0; k < 4; k++) { c[k].used = f; if (!c[k].mesh) { all = false; c[k].want = Math.max(0, angleTo(c[k].d, p) * R / c[k].size - 0.72) + n.l * 0.02; list.push(c[k]); } } if (all) { for (k = 0; k < 4; k++) walk(c[k]); return; }
      }
      if (n.mesh) { n.mesh.visible = true; n.mesh.frustumCulled = K.rel.value.w < 0.01; n.shown = f; self._place(n.mesh, n.d); shown++; }
    }
    for (var i = 0; i < 6; i++) walk(this._node(i, 0, 0, 0));
    list.sort(function (a, b) { return a.want - b.want; }); var t0 = performance.now(), built = 0; while (built < list.length && (built < 1 || performance.now() - t0 < this.budget)) this._build(list[built++]);
    this.nodes.forEach(function (n) { if (n.mesh && n.shown !== f) n.mesh.visible = false; }); this.shown = shown; this.missing = list.length - built;
    if (this.nodes.size > 700 && f % 20 === 0) this.nodes.forEach(function (n, k) { if (n.l > 0 && f - n.used > 90) { if (n.mesh) { self.group.remove(n.mesh); n.mesh.geometry.dispose(); } self.nodes.delete(k); } });
  };

  // ------------------------------------------------------------------------------------- towns you can run in
  var BLOCK = 64, _c = { x: 0, z: 0 };
  /** Metres east and south of the middle of the current town. */
  G._fromCity = function (d) { var c = this.city, x = d[0] - c.d[0], y = d[1] - c.d[1], z = d[2] - c.d[2]; _c.x = (x * c.e[0] + y * c.e[1] + z * c.e[2]) * R; _c.z = (x * c.s[0] + y * c.s[1] + z * c.s[2]) * R; return _c; };
  G._city = function (now) {
    if (!now && this.clock - (this.cityAt || -9) < 0.35) return; this.cityAt = this.clock; if (PAST.grid) { this._wild(); return; } var self = this, best = null, bd = 1e9, i, p = this.p, L_ = this.places; for (i = 0; i < L_.length; i++) { var q = L_[i], k = 1 - (q.d[0] * p[0] + q.d[1] * p[1] + q.d[2] * p[2]); if (k < bd) { bd = k; best = q; } }
    var km = angleTo(best.d, p) * R / 1000; this.nearest = best; this.nearKm = km; this.localTops = near(this.tops, p, 40000 + 60 * this.S); var peak = this.localTops.filter(function (t) { return t.name && angleTo(t.d, p) * R < 9000; })[0]; this.nearW = this.wonders.filter(function (w) { w.off = angleTo(w.d, p) * R; return w.off < Math.max(5000, w.wide || 0) && self._has(w); }).sort(function (a, b) { return a.off - b.off; });
    if (km * 1000 < best.r + 2600 && this.S < 8 && (best.home || this.age.fewer < 0.97)) { if (!this.city || this.city.of !== best) { var a = best.lat * RAD, b = best.lon * RAD, n = 2 * Math.ceil(best.r / BLOCK); this.city = { of: best, d: best.d, r: best.r, n: n, e: [-Math.sin(b), 0, -Math.cos(b)], s: [Math.sin(a) * Math.cos(b), -Math.cos(a), -Math.sin(a) * Math.sin(b)], base: new Float32Array(n * n).fill(NaN), look: OL.cityLook(best) }; this.city.open = this.wonders.filter(function (w) { return angleTo(w.d, best.d) * R < best.r + w.open; }).map(function (w) { var o = self._fromCity(w.d); return { x: o.x, z: o.z, r: w.open }; }); if (best.home) this.city.n = 128; this.land.paint(best.home ? null : this.city.look.walls); this.cityKey = null; } } else this.city = null;
    var h = this.here || 0, sea = h < 0, c = [0, 0, 0], A = this.age, floor_ = !sea && A.sea < -1 && h * this.S / this.E + A.sea < 0; tint(this.lat, this.lon, h * this.S / this.E + A.sea, c); var id = sea ? 'sea' : PAST.onIce(this.lat, this.lon, 0) > 0.5 ? 'mountain' : A.bake > 0.4 || A.cold > 0.4 || (floor_ && !(A.ice > 0.02)) ? 'desert' : this.city && km * 1000 < best.r ? 'city' : h * this.S / this.E > 2600 || (c[0] > 225 && c[2] > 225) ? 'mountain' : c[0] > c[1] * 1.09 ? 'desert' : c[1] < 128 ? 'forest' : 'meadow';
    var sight = this.nearW.filter(function (w) { return w.off < (w.wide || Math.max(w.open * 1.4, 260, Math.min(w.tall, 400) * 1.6)); })[0] || null; this.sight = sight; var name = sight && !(A.gone > 0.5) ? sight.name : floor_ ? (A.ice > 0.02 ? PAST.shelf(this.lat, this.lon) : 'Floor of the ' + seaName(this.lat, this.lon)) : (A.ruin > 0.45 || A.fewer > 0.75) && !(peak && !sea) && !best.home && !(sea && km > 60) ? (km * 1000 < best.r ? 'Where ' : km < 60 ? 'Near where ' : Math.round(km / 10) * 10 + ' km from where ') + best.name + (A.fewer > 0.75 ? ' will stand' : ' stood') : peak && !sea ? peak.name : km * 1000 < best.r ? best.name : sea && km > 60 ? seaName(this.lat, this.lon) : km < 60 ? 'Near ' + best.name : Math.round(km / 10) * 10 + ' km from ' + best.name; if (name !== this.spot.name || id !== this.spot.id) this.spot = { id: id, name: name };
  };
  /** No towns, no famous places: only the land, and what we call it now. */
  G._wild = function () {
    var h = this.here || 0, sea = h < 0, c = [0, 0, 0], g = h * this.S / this.E; this.city = null; this.nearW = []; this.localTops = []; this.sight = null; this.nearKm = 1e9; this.land.bMesh.visible = false; tint(this.lat, this.lon, g, c); var id = sea ? 'sea' : g > 1700 ? 'mountain' : c[0] > c[1] * 1.09 ? 'desert' : 'forest', name = PAST.region(this.lat, this.lon, sea, this.age.back); if (name !== this.spot.name || id !== this.spot.id) this.spot = { id: id, name: name };
  };
  function seaName(la, lo) {
    if (la > 72) return 'Arctic Ocean'; if (la < -60) return 'Southern Ocean'; if (la > 30 && la < 46 && lo > -5 && lo < 36) return 'Mediterranean Sea'; if (la > 12 && la < 30 && lo > 32 && lo < 43) return 'Red Sea'; if (la > 40 && la < 47 && lo > 27 && lo < 42) return 'Black Sea';
    if (la > 9 && la < 22 && lo > -88 && lo < -60) return 'Caribbean Sea'; if (lo > 20 && lo < 120 && la < 30) return 'Indian Ocean'; if ((lo > -70 && lo < 20) || (la > 18 && lo > -98 && lo < 20)) return la > 0 ? 'North Atlantic Ocean' : 'South Atlantic Ocean'; return la > 0 ? 'North Pacific Ocean' : 'South Pacific Ocean';
  }
  var _b = { h: 0, w: 0, d: 0, base: 0, k: 0 };
  G._block = function (i, j) { // the building on this block, or null
    var c = this.city, n = c.n; if (i < 0 || j < 0 || i >= n || j >= n) return null;
    if (c.of.home) { var q0 = ((j + 64) % 128) * 128 + (i + 64) % 128; if (!HOME.bh[q0]) return null; _b.k = j * n + i; _b.x = (i - 63.5) * BLOCK; _b.z = (j - 63.5) * BLOCK; _b.base = HOME.bb[q0] - this.age.sea; _b.h = HOME.bh[q0]; _b.w = HOME.bw[q0]; _b.d = HOME.bd[q0]; _b.c = HOME.bc[q0] + 0.05 + 0.9 * mod(q0 * 0.6180339, 1); return _b; }
    for (var o = 0; o < c.open.length; o++) { var ox = (i - n / 2 + 0.5) * BLOCK - c.open[o].x, oz = (j - n / 2 + 0.5) * BLOCK - c.open[o].z, or = c.open[o].r + 24; if (ox * ox + oz * oz < or * or) return null; } var x = (i - n / 2 + 0.5) * BLOCK, z = (j - n / 2 + 0.5) * BLOCK, r = Math.sqrt(x * x + z * z) / c.r; if (r > 0.94) return null; var sd = Math.round(c.of.lat * 1000) * 31 + Math.round(c.of.lon * 1000), a = hash(i, j, sd), b = hash(i + 91, j, sd); if (a < 0.13) return null;
    var k = j * n + i, tall = c.look.tall, g = c.base[k]; if (g !== g) { var d = [0, 0, 0]; for (var q = 0; q < 3; q++) d[q] = c.d[q] + (c.e[q] * x + c.s[q] * z) / R; var l = Math.hypot(d[0], d[1], d[2]); g = height(d[0] / l, d[1] / l, d[2] / l, 8, this.localTops); c.base[k] = g; } if (g < 0.5) return null; var up = this._stands(a, b); if (up < 0.05) return null;
    _b.k = k; _b.base = g - 3 - this.age.sea; _b.h = (9 + 13 * b + tall * Math.pow(Math.max(0, 1 - r), 2.2) * (0.5 + 2.2 * a * b)) * up; _b.w = 13 + 8 * a; _b.d = 13 + 8 * b; _b.x = x; _b.z = z; _b.c = Math.floor(hash(i, j + 57, sd) * 6) + 0.05 + 0.9 * a; return _b;
  };
  /** How much of a building is still there, or how much has been added. Some fall long before others. a, b: its own two dice. */
  G._stands = function (a, b) { var A = this.age; if (A.fewer > 0 && hash(Math.floor(a * 4096), Math.floor(b * 4096), 31) < A.fewer) return 0; return A.tall * (A.ruin <= 0 ? 1 : Math.max(0, 1 - A.ruin * (0.45 + 0.75 * hash(Math.floor(a * 4096), Math.floor(b * 4096), 77)))); };
  G.probe = function (x, z, out, ghost) {
    var d = this._at(x, z), g = this._high(d); out.kind = 0; out.base = g; out.g = g; if (ghost || this.S > 3) return out; if (this.S < 1.6) this._solid(d, out); if (!this.city || out.kind) return out; var o = this._fromCity(d), n = this.city.n, i = Math.floor(o.x / BLOCK + n / 2), j = Math.floor(o.z / BLOCK + n / 2), b = this._block(i, j); if (!b) return out;
    if (Math.abs(o.x - b.x) < b.w && Math.abs(o.z - b.z) < b.d) { out.kind = 1; out.cell = b.k; out.g = (b.base + b.h) / this.S; } return out;
  };
  G.slip = function (x, z, k, step, out) { if (k < 0) return this._slide(this._at(x, z), k, step, out); var o = this._fromCity(this._at(x, z)), n = this.city ? this.city.n : 1, b = this.city && this._block(k % n, Math.floor(k / n)); out.x = out.z = 0; if (!b) return out; var ox = o.x - b.x, oz = o.z - b.z, tx = b.w - Math.abs(ox) + 0.5, tz = b.d - Math.abs(oz) + 0.5; if (tx < tz) out.x = Math.min(step, tx) * (ox < 0 ? -1 : 1); else out.z = Math.min(step, tz) * (oz < 0 ? -1 : 1); return out; };
  G._fillCity = function () {
    var L_ = this.land, m = L_.bMesh, c = this.city; if (!c || this.S > 6) { m.visible = false; this.cityKey = null; return; } m.visible = true; var o = this._fromCity(this.p), n = c.n, ci = Math.floor(o.x / BLOCK + n / 2), cj = Math.floor(o.z / BLOCK + n / 2), S = this.S, key = ci + ',' + cj + ',' + S.toFixed(3) + c.of.name + Math.round(this.age.tall * 30) + ',' + Math.round(this.age.ruin * 40) + ',' + Math.round(this.age.fewer * 60) + ',' + Math.round(this.age.sea);
    L_.bU.uShift.value.set(-o.x / S, -o.z / S); if (c.of.home) { var port = o.z > 200; this.U.uCity.value.set((port ? -1536 : 0) - o.x, (port ? 1536 : -1088) - o.z, port ? 400 : 720); } else this.U.uCity.value.set(-o.x, -o.z, this.age.ruin > 0.62 ? 0 : c.r * (1 - 0.6 * smooth(0.3, 0.62, this.age.ruin)) * (this.age.fewer > 0.9 ? 0 : 1 - 0.75 * this.age.fewer)); if (key === this.cityKey) return; this.cityKey = key; var P = L_.iP.array, Q = L_.iS.array, k = 0, max = P.length / 3; for (var j = cj - 25; j <= cj + 25; j++) for (var i = ci - 25; i <= ci + 25; i++) { var b = this._block(i, j); if (!b || k >= max) continue; P[k * 3] = b.x / S; P[k * 3 + 1] = b.base / S; P[k * 3 + 2] = b.z / S; Q[k * 4] = b.w * 2 / S; Q[k * 4 + 1] = b.h / S; Q[k * 4 + 2] = b.d * 2 / S; Q[k * 4 + 3] = b.c; k++; } m.geometry.instanceCount = k; L_.iP.needsUpdate = L_.iS.needsUpdate = true;
  };

  // ------------------------------------------------------------------------------------------ trees and rocks
  var STEP = 23, _t = {};
  G._plant = function (i, j) { // what grows in this 23 metre square of the real world: rows of latitude, then along each row
    var lat = (j + 0.5) * STEP / R / RAD; if (Math.abs(lat) > 85) return null; var cols = Math.max(1, Math.floor(2 * PI * R * Math.cos(lat * RAD) / STEP)); i = mod(i, cols); var a = hash(i, j, 5), A = this.age; if (A.bake > 0.3 || A.cold > 0.3) { if (a > 0.035 || this.broken[i + ',' + j]) return null; } if (a > 0.62 || this.broken[i + ',' + j]) return null;
    var la = lat + (hash(i, j, 6) - 0.5) * 0.6 * STEP / R / RAD, lo = (i + 0.5 + (hash(i, j, 7) - 0.5) * 0.6) / cols * 360 - 180, c = [0, 0, 0]; tint(la, lo, 0, c); var green = c[1] - c[0], dry = c[0] - c[1], kind = 0;
    if (c[0] > 215 && c[2] > 215) kind = a < 0.02 ? 3 : 0; else if (dry > 14) kind = a < 0.012 ? 3 : a < 0.03 && Math.abs(lat) < 36 ? 4 : 0; else if (c[1] < 122 || green > 26) kind = a < 0.46 ? (Math.abs(lat) > 42 ? 2 : 1) : a < 0.52 ? 5 : 0; else kind = a < 0.10 ? (Math.abs(lat) > 50 ? 2 : 1) : a < 0.14 ? 5 : a < 0.15 ? 3 : 0;
    if (A.bake > 0.3 || A.cold > 0.3) kind = 3; else if (A.green > 0.4 && !kind && a < 0.4) kind = Math.abs(lat) > 46 ? 2 : 1;
    if (PAST.ice > 0.02 && !PAST.grid) { if (PAST.onIce(la, lo, 0) > 0.1) return null; if (kind && kind < 3 && Math.abs(la) > 40) kind = a < 0.05 ? 2 : a < 0.09 ? 5 : 0; } else if (PAST.grid && kind === 4) kind = 5;
    if (!kind) return null; _t.kind = kind; _t.lat = la; _t.lon = lo; _t.size = (0.75 + hash(i, j, 8) * 0.8) * (PAST.grid && kind < 3 ? 1.45 : 1); _t.key = i + ',' + j; return _t;
  };
  function treeLine(lat) { return 3900 * (1 - Math.pow(Math.min(1, Math.abs(lat) / 70), 2)); }
  G._rowCol = function (lat, lon) { var j = Math.floor(lat * RAD * R / STEP), c = Math.max(1, Math.floor(2 * PI * R * Math.cos((j + 0.5) * STEP / R) / STEP)); return [Math.floor((lon + 180) / 360 * c), j, c]; };
  G._offset = function (lat, lon, o) { var dl = lon - this.lon; dl -= 360 * Math.round(dl / 360); o.x = dl * RAD * R * Math.cos((lat + this.lat) / 2 * RAD); o.z = -(lat - this.lat) * RAD * R; return o; };
  G._bare = function (d) { if (this.city && !((this.age.ruin > 0.45 || this.age.fewer > 0.75) && !this.city.of.home)) { var q = this._fromCity(d); if (q.x * q.x + q.z * q.z < this.city.r * this.city.r) return true; } var l = this.nearW || []; for (var i = 0; i < l.length; i++) if (angleTo(l[i].d, d) * R < Math.max(l[i].open, l[i].wall ? 60 : 0) && l[i].name !== 'Uluru') return true; return false; };
  G._forest = function (lite) {
    var s = this.land.sets, S = this.S, k; if (S > 2.4) { for (k = 1; k < s.length; k++) s[k].visible = false; this.treeAt = null; return; }
    var at = this._rowCol(this.lat, this.lon), key = at[0] + ',' + at[1]; if (this.treeAt !== key || this.treeDirty || Math.abs(this.treeSea - this.age.sea) > 0.3) { this.treeSea = this.age.sea;
      this.treeAt = key; this.treeDirty = false; this.tx = this.bx; this.tz = this.bz; for (k = 1; k < s.length; k++) s[k].count = 0; var RR = Math.round(20 * lite), o = { x: 0, z: 0 }, d = [0, 0, 0], me = this.lon;
      for (var b = -RR; b <= RR; b++) { var lat = (at[1] + b + 0.5) * STEP / R / RAD, c = Math.max(1, Math.floor(2 * PI * R * Math.cos(lat * RAD) / STEP)), i0 = Math.floor((me + 180) / 360 * c); for (var a = -RR; a <= RR; a++) { if (a * a + b * b > RR * RR) continue; var t = this._plant(i0 + a, at[1] + b); if (!t) continue; var m = s[t.kind]; if (m.count >= 3600) continue; this._offset(t.lat, t.lon, o); toDir(t.lat, t.lon, d); if (this._bare(d)) continue; var h = height(d[0], d[1], d[2], 8, this.localTops); if (h < (this.age.ice > 0.1 ? this.age.sea + 2.5 : this.age.green > 0.4 ? 0.3 : 2.5) || (t.kind !== 3 && h > treeLine(t.lat))) continue;
        var e = m.instanceMatrix.array, w = m.count++ * 16, y = (t.lat * 7919 + t.lon * 104729) % 6.28, cs = Math.cos(y) * t.size, sn = Math.sin(y) * t.size; e.fill(0, w, w + 16); e[w] = cs; e[w + 2] = -sn; e[w + 5] = t.size; e[w + 8] = sn; e[w + 10] = cs; e[w + 12] = o.x; e[w + 13] = h - 0.1 - this.age.sea; e[w + 14] = o.z; e[w + 15] = 1; } }
      for (k = 1; k < s.length; k++) s[k].instanceMatrix.needsUpdate = true;
    }
    for (k = 1; k < s.length; k++) { s[k].visible = s[k].count > 0; s[k].scale.setScalar(1 / S); s[k].position.set((this.tx - this.bx) / S, 0, (this.tz - this.bz) / S); }
  };
  G.touch = function (x, z, r, out) {
    if (this.S > 2.4) return 0; var d = this._at(x, z), la = latOf(d), lo = lonOf(d), at = this._rowCol(la, lo), o = { x: 0, z: 0 }, w = this.land.wrap; if (this._bare(d)) return 0;
    for (var b = -1; b <= 1; b++) { var c = Math.max(1, Math.floor(2 * PI * R * Math.cos((at[1] + b + 0.5) * STEP / R) / STEP)), i0 = Math.floor((lo + 180) / 360 * c); for (var a = -1; a <= 1; a++) { var t = this._plant(i0 + a, at[1] + b); if (!t || t.kind === 5) continue; this._offset(t.lat, t.lon, o); var dx = w(x - this.ax) - o.x / this.S, dz = w(z - this.az) - o.z / this.S, rr = r + (t.kind === 3 ? 1.1 : 0.35) * t.size, l = Math.sqrt(dx * dx + dz * dz); if (l > rr) continue; if (t.kind !== 3 && (this.here || 0) * this.S + this.age.sea > treeLine(t.lat)) continue; out.k = t.key; out.dx = dx / (l || 1); out.dz = dz / (l || 1); out.push = rr - l; out.size = t.size; out.x = x - dx; out.z = z - dz; return t.kind; } }
    return 0;
  };
  G.breakAt = function (k) { this.broken[k] = 1; this.treeDirty = true; };

  // --------------------------------------------------------------------------------------- the famous places
  var _q = { x: 0, z: 0 }, _w = { x: 0, z: 0 };
  /** Metres from the middle of a landmark, in the landmark's own directions. */
  function local(w, d, o) { var x = d[0] - w.d[0], y = d[1] - w.d[1], z = d[2] - w.d[2], a = (x * w.e[0] + y * w.e[1] + z * w.e[2]) * R, b = (x * w.s[0] + y * w.s[1] + z * w.s[2]) * R, t = w.yaw || 0, c = Math.cos(t), s = Math.sin(t); o.x = c * a - s * b; o.z = s * a + c * b; return o; }
  function onTier(t, x, z) { var a = x - t[0], b = z - t[1], r = t[5] || 0; if (r) { var c = Math.cos(r), s = Math.sin(r), k = c * a - s * b; b = s * a + c * b; a = k; } _w.x = a; _w.z = b; return Math.abs(a) < t[2] && Math.abs(b) < t[3]; }
  G._solid = function (d, out) {
    if (this.age.gone > 0.02) return;
    for (var i = 0; i < this.nearW.length; i++) {
      var w = this.nearW[i], S = this.S, high = w.base - this.age.sea, y = this.runner ? this.runner.y * S - high : 1e9, top = -1e9, id = 0, k; if (!w.tiers && !w.ring) continue; local(w, d, _q);
      if (w.ring) { k = Math.sqrt(_q.x * _q.x / (w.ring[0] * w.ring[0]) + _q.z * _q.z / (w.ring[1] * w.ring[1])); if (k < 1 && k > w.ring[2]) { top = w.ring[4] === undefined ? w.ring[3] : lerp(w.ring[4], w.ring[3], Math.min(1, (k - w.ring[2]) / (0.96 - w.ring[2]))); id = 1; } /* seats that climb outwards */ }
      else for (k = 0; k < w.tiers.length; k++) { var t = w.tiers[k]; if (t[6] && y < t[6]) continue; if (!onTier(t, _q.x, _q.z)) continue; var h = t[7] ? lerp(t[7][0], t[7][1], clamp(_w.z / t[3] / 2 + 0.5, 0, 1)) : t[4]; if (h > top) { top = h; id = k + 1; } }
      if (id && (high + top) / S > out.g) { out.kind = 1; out.g = (high + top) / S; out.cell = -(this.wonders.indexOf(w) * 100 + id); }
    }
  };
  G._slide = function (d, k, step, out) { // out of a landmark by its nearest side
    k = -k; var w = this.wonders[Math.floor(k / 100)], t = w.tiers && w.tiers[k % 100 - 1], x = 0, z = 0, c, s; out.x = out.z = 0; local(w, d, _q);
    if (w.ring) { var e = Math.sqrt(_q.x * _q.x / (w.ring[0] * w.ring[0]) + _q.z * _q.z / (w.ring[1] * w.ring[1])), l = Math.hypot(_q.x, _q.z) || 1, dir = e < (1 + w.ring[2]) / 2 ? -1 : 1; x = _q.x / l * dir * step; z = _q.z / l * dir * step; }
    else { if (!t || !onTier(t, _q.x, _q.z)) return out; var ox = t[2] - Math.abs(_w.x) + 0.5, oz = t[3] - Math.abs(_w.z) + 0.5, a = 0, b = 0, r = t[5] || 0; if (ox < oz) a = Math.min(step, ox) * (_w.x < 0 ? -1 : 1); else b = Math.min(step, oz) * (_w.z < 0 ? -1 : 1); c = Math.cos(r); s = Math.sin(r); x = c * a + s * b; z = -s * a + c * b; }
    c = Math.cos(w.yaw || 0); s = Math.sin(w.yaw || 0); out.x = (c * x + s * z) / this.S; out.z = (-s * x + c * z) / this.S; return out;
  };
  // The Great Wall follows the ridges: from the middle, both ways, always towards the highest ground nearby.
  G._wallPath = function (w) {
    var step = 42, half = w.wall / 2, tops = near(this.tops, w.d, 6000), first = 0, best = -1e9, i;
    function h(x, z) { var d = [0, 0, 0], l; for (var i = 0; i < 3; i++) d[i] = w.d[i] + (w.e[i] * x + w.s[i] * z) / R; l = Math.hypot(d[0], d[1], d[2]); return height(d[0] / l, d[1] / l, d[2] / l, 8, tops); }
    for (i = 0; i < 24; i++) { var a = i / 24 * 2 * PI, y = h(Math.sin(a) * step * 3, Math.cos(a) * step * 3); if (y > best) { best = y; first = a; } }
    function run(a) { var x = 0, z = 0, out = []; for (var i = 0; i < half; i++) { var top = -1e9, to = a; for (var k = -2; k <= 2; k++) { var b = a + k * 0.24, y = h(x + Math.sin(b) * step * 1.6, z + Math.cos(b) * step * 1.6) - Math.abs(k) * 2.5; if (y > top) { top = y; to = b; } } a = to; x += Math.sin(a) * step; z += Math.cos(a) * step; out.push([x, z, h(x, z)]); } return out; }
    var P = run(first + PI).reverse().concat([[0, 0, h(0, 0)]], run(first)), n = P.length; for (var r = 0; r < 2; r++) P = P.map(function (p, i) { return i && i < n - 1 ? [p[0], p[1], Math.max(p[2], (P[i - 1][2] + p[2] + P[i + 1][2]) / 3)] : p; });
    w.path = P; w.base = P[half][2]; w.tiers = []; for (i = 0; i < n - 1; i++) { var p = P[i], q = P[i + 1], dx = q[0] - p[0], dz = q[1] - p[1]; w.tiers.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 3.4, Math.hypot(dx, dz) / 2 + 1.6, 0, Math.atan2(dx, dz), 0, [p[2] - w.base + 8, q[2] - w.base + 8]]); }
    w.face = Math.atan2(P[half + 1][0], P[half + 1][1]) + PI;
  };
  function wallMesh(w) {
    var out = [], P = w.path, i, k; function put(g, c, p, q, len, rise, x, y, z) { g.translate(x, y, z); g.rotateX(-Math.atan2(rise, len)); g.rotateY(Math.atan2(q[0] - p[0], q[1] - p[1])); g.translate((p[0] + q[0]) / 2, (p[2] + q[2]) / 2 - w.base, (p[1] + q[1]) / 2); out.push(K.part(g, c)); }
    for (i = 0; i < P.length - 1; i++) { var p = P[i], q = P[i + 1], len = Math.hypot(q[0] - p[0], q[1] - p[1]), rise = q[2] - p[2], l = Math.hypot(len, rise) + 2.4; put(K.box(6.6, 22, l), i % 2 ? '#B3A189' : '#BCAA92', p, q, len, rise, 0, -3, 0); put(K.box(5.2, 0.3, l), '#D8C9AF', p, q, len, rise, 0, 8.05, 0); [-3, 3].forEach(function (s) { put(K.box(0.6, 1.1, l), '#A8957C', p, q, len, rise, s, 8.6, 0); for (k = -4; k <= 4; k++) put(K.box(0.66, 0.9, 2.2), '#B3A189', p, q, len, rise, s, 9.5, k * 4.4); });
      if (i % 6 === 3) { [-3.6, 3.6].forEach(function (s) { put(K.box(1.4, 9, 10), '#A8957C', p, q, len, 0, s, 11, 0); }); put(K.box(9.4, 1.6, 11), '#C6B498', p, q, len, 0, 0, 16, 0); put(K.box(9.8, 1, 1.4), '#A8957C', p, q, len, 0, 0, 17.2, 4.6); put(K.box(9.8, 1, 1.4), '#A8957C', p, q, len, 0, 0, 17.2, -4.6); } }
    return out;
  }
  var _r = new T.Matrix4(), _t = new T.Vector3();
  /** Draw them. Up close they are life size. Once the world has shrunk they stand up like models on a map, so you can still find them. */
  G._sights = function () {
    var S = this.S, p = this.p, e = this.e, s = this.s, lg = Math.log(S) / Math.LN10, self = this, U = this.U, made = 0, blend = smooth(3, 12, S), want = lerp(26, 4.2, smooth(2, 4.9, lg)), eye = Math.max(this.here || 0, 0) * S / this.E + 30 * S, reach = Math.cos(Math.min(1.5, Math.acos(R / (R + eye)) + 0.12)); if (!this.stone) this.stone = K.relief(this.land);
    var c0 = S < 3 && this.nearW[0]; if (c0 && c0.clear) { var q = this._flat(c0.d); U.uPlaza.value.set(q.x, q.z, c0.clear, c0.sand ? 1 : 0); } else U.uPlaza.value.z = 0;
    this.wonders.forEach(function (w) {
      if (!w.make && !w.wall) return; var show = S < 3 ? w.off < 45000 || angleTo(w.d, p) * R < 45000 : w.d[0] * p[0] + w.d[1] * p[1] + w.d[2] * p[2] > reach && !w.quiet; if (w.land && blend <= 0) show = false; if (self.age.gone > 0.98 || !self._has(w)) show = false; if (!show) { if (w.mesh) w.mesh.visible = false; return; }
      if (!w.mesh) { if (made++) return; var g = K.merge(w.wall ? wallMesh(w) : w.make()); g.computeBoundingBox(); var b = g.boundingBox; w.size = Math.max(b.max.y, (b.max.x - b.min.x) / 2, (b.max.z - b.min.z) / 2); w.mesh = new T.Mesh(g, self.stone); w.mesh.matrixAutoUpdate = false; w.mesh.frustumCulled = false; self.scene.add(w.mesh); }
      var k = 1 / S, m = w.mesh.matrix, big = Math.max(k, want / w.size), up = R + (w.base - self.age.sea) * self.E, x = 0, y = 0, z = 0; k += (big - k) * blend; if (w.land) k *= blend; for (var i = 0; i < 3; i++) { var v = w.d[i] * up - p[i] * R; x += v * e[i]; y += v * p[i]; z += v * s[i]; }
      function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
      _x.set(dot(w.e, e), dot(w.e, p), dot(w.e, s)); _t.set(dot(w.d, e), dot(w.d, p), dot(w.d, s)); _z.set(dot(w.s, e), dot(w.s, p), dot(w.s, s)); m.makeBasis(_x, _t, _z); if (w.yaw) m.multiply(_r.makeRotationY(w.yaw)); m.scale(_t.set(k, k * (1 - 0.97 * (self.age.gone || 0)), k)); m.elements[12] = x / S; m.elements[13] = y / S; m.elements[14] = z / S; w.mesh.matrixWorldNeedsUpdate = true; w.mesh.visible = true;
    });
  };
  /** Metres east and south of the runner, for places close by. */
  G._flat = function (d) { var p = this.p, e = this.e, s = this.s, x = d[0] - p[0], y = d[1] - p[1], z = d[2] - p[2]; _q.x = (x * e[0] + y * e[1] + z * e[2]) * R; _q.z = (x * s[0] + y * s[1] + z * s[2]) * R; return _q; };
  /** Where to arrive when you travel to a landmark: a good view of it, facing it. */
  G.viewOf = function (w) {
    if (!w.wonder) return { lat: w.lat, lon: w.lon };
    if (w.name === 'Grand Canyon') { // walk north until the ground falls away, and stop just short of the edge
      var north = function (z) { return height2(w.lat - z / 111195, w.lon, near(self.tops, w.d, 9000)); }, self = this, z0 = 5600; while (z0 > 2500 && north(z0) - north(z0 - 160) < 70) z0 -= 20; return { lat: w.lat - (z0 + 6) / 111195, lon: w.lon, at: w };
    }
    var f = w.from || [0, clamp(w.tall * 1.3 + 50, 60, 430)], t = w.yaw && w.from && w.name === 'Golden Gate Bridge' ? w.yaw : 0, c = Math.cos(t), s = Math.sin(t), x = c * f[0] + s * f[1], z = -s * f[0] + c * f[1], d = [0, 0, 0]; for (var i = 0; i < 3; i++) d[i] = w.d[i] + (w.e[i] * x + w.s[i] * z) / R; return { lat: latOf(d), lon: lonOf(d), at: w }; };

  // ------------------------------------------------------------------------------------ how much you have seen
  // The world is split into squares one degree wide. Pass close enough to one and it is yours. Larger while the world is small.
  G.seen = new Uint8Array(360 * 180); G.seenShare = 0;
  G._see = function (all) {
    if (PAST.grid) return;
    var r = clamp(90 * this.S, 4000, 1.5e6) / R, la = this.lat * RAD, seen = this.seen, j0 = Math.max(0, Math.floor(90 - (this.lat + r / RAD))), j1 = Math.min(179, Math.floor(90 - (this.lat - r / RAD))), i0 = Math.floor(this.lon + 180), n = 0;
    for (var j = j0; j <= j1; j++) { var lb = clamp((89.5 - j) * RAD, la - r, la + r), k = (Math.cos(r) - Math.sin(la) * Math.sin(lb)) / (Math.cos(la) * Math.cos(lb)), w = k >= 1 ? 0 : k <= -1 ? 180 : Math.ceil(Math.acos(k) / RAD - 0.5); for (var i = -w; i <= w; i++) { var c = j * 360 + mod(i0 + i, 360); if (!seen[c]) { seen[c] = 1; this.seenShare += share(j); n++; } } }
    if (n) this.seenNew = true;
  };
  function share(j) { return (Math.sin((90 - j) * RAD) - Math.sin((89 - j) * RAD)) / 720; }
  G.saveSeen = function () { var b = '', s = this.seen; for (var i = 0; i < s.length; i += 8) { var v = 0; for (var k = 0; k < 8; k++) v |= s[i + k] << k; b += String.fromCharCode(v); } return btoa(b); };
  G.loadSeen = function (t) { var b, i, k; if (typeof t !== 'string') return; try { b = atob(t); } catch (e) { return; } if (b.length !== 8100) return; this.seenShare = 0; for (i = 0; i < 8100; i++) for (k = 0; k < 8; k++) { var c = i * 8 + k; this.seen[c] = b.charCodeAt(i) >> k & 1; if (this.seen[c]) this.seenShare += share(Math.floor(c / 360)); } };
  G.clearSeen = function () { this.seen.fill(0); this.seenShare = 0; };
  G._shade = function () { var c = this.shadeC, i; if (!c) { c = this.shadeC = document.createElement('canvas'); c.width = 360; c.height = 180; } var x = c.getContext('2d'), im = x.createImageData(360, 180); for (i = 0; i < 64800; i++) { im.data[i * 4] = 14; im.data[i * 4 + 1] = 12; im.data[i * 4 + 2] = 34; im.data[i * 4 + 3] = this.seen[i] ? 0 : 118; } x.putImageData(im, 0, 0); return c; };

  // ---------------------------------------------------------------------------------------------- every frame
  G.show = function (on) { if (!this.group) return; if (!on) this.wonders.forEach(function (w) { if (w.mesh) w.mesh.visible = false; }); this.group.visible = on; if (!on) { this.air.visible = false; this.land.sets.forEach(function (s) { if (s) s.scale.setScalar(1); }); } };
  G.update = function (o) {
    if (this.S < 3e4 && this._stale()) this.remake(this._epoch());
    var S = this.S, U = this.U, L_ = this.land, e = this.e, s = this.s, p = this.p, k = Math.log(S) / Math.LN2, a = Math.floor(k), sun = _y;
    // the Earth's frame, turned so that up is up
    _m.set(e[0], e[1], e[2], 0, p[0], p[1], p[2], 0, s[0], s[1], s[2], 0, 0, 0, 0, 1); this.group.quaternion.setFromRotationMatrix(_m); this.group.updateMatrix(); this.group.matrixWorldNeedsUpdate = true;
    this.fine = (o.lite || 1) < 1 ? 0.8 : 1.08; this.budget = this.hurry > 0 ? 14 : (o.lite || 1) < 1 ? 2 : 5; if (this.hurry > 0) this.hurry--;                                   // milliseconds a frame for making new ground
    this._city(false); this._pieces(); this._place(this.lights, [0, 0, 0]); this.lights.material.uniforms.uA.value = smooth(3, 9, S); this.lights.visible = S > 3; U.uCity.value.z = 0; this._fillCity(); this._forest(o.lite || 1); this._sights(); this._see();
    var A = this.age, M = PAST.between(Math.max(A.back, 1)), clean = this.frame - this.waited > 6; if (this.missing > 0) this.waited = this.frame; if (this.cover > 0 && clean) this.cover = Math.max(0, this.cover - 0.03);
    U.uPast.value.set(Math.max(smooth(4.0, 4.4, Math.log(S) / Math.LN10), this.cover), A.back > 1 ? M.old : 0, M.f, A.ice * (1 - (A.back > 1 ? M.old : 0))); if (PAST.ready && (U.uPast.value.y > 0 || !U.tPA.value)) { U.tPA.value = PAST.tex[M.a]; U.tPB.value = PAST.tex[M.b]; }
    U.uSea.value = A.sea; U.uAge.value.set(A.bake, A.hot, A.cold, A.green); U.uAge2.value.set(A.end, 1 - Math.max(A.bake * 0.4, A.cold), A.grow, 0); this.lights.material.uniforms.uA.value *= A.lamp * (1 - A.fewer); if (this.lights.material.uniforms.uA.value < 0.01) this.lights.visible = false; L_.bU.uRuin.value = this.city && this.city.of.home ? 0 : Math.min(1, A.ruin * 1.2); L_.bU.uLamp.value = this.city && this.city.of.home ? 1 : A.lamp;
    U.uS.value = S; U.uE.value = this.E; U.uFar.value = smooth(1.3, 2.6, Math.log(S) / Math.LN10); U.uW.value.set(mod(this.bx, 1270.1), mod(this.bz, 1270.1)); var c1 = 16 * Math.pow(2, a), c2 = c1 * 2; U.uG1.value.set(mod(this.bx / c1, 64), mod(this.bz / c1, 64), 1 / c1, 0); U.uG2.value.set(mod(this.bx / c2, 64), mod(this.bz / c2, 64), 1 / c2, 0); U.uMix.value = k - a;
    // the real Sun, over the real place
    var now = new Date(), day = (now - new Date(now.getFullYear(), 0, 0)) / 864e5 + (this.season || 0), tilt = -23.44 * Math.cos(2 * PI * (day + 10) / 365.24), q = toDir(tilt, this.sunLon, []); sun.set(q[0] * e[0] + q[1] * e[1] + q[2] * e[2], q[0] * p[0] + q[1] * p[1] + q[2] * p[2], q[0] * s[0] + q[1] * s[1] + q[2] * s[2]); U.uSunT.value.copy(sun); U.uDayP.value = smooth(-0.10, 0.20, sun.y);
    var ph = Math.acos(clamp(sun.y * 2.4, -1, 1)) / (2 * PI); L_.phase = sun.x > 0 ? 1 - ph : ph;
    var hor = Math.sqrt(2 * R * (6 * S + Math.max(this.here, 0) * S / this.E)) / S; var clear = 1 + 0.9 * Math.max(A.bake * (1 - A.hot * 0.5), A.cold); L_.U.uFogR.value.set(clamp(hor * 0.3, 60, 9000) * clear, clamp(hor * 1.15, 260, 42000) * clear); L_.scene.fog.near = L_.U.uFogR.value.x; L_.scene.fog.far = L_.U.uFogR.value.y;
    var r = R / S; this.air.visible = S > 60; if (this.air.visible) { this.air.position.set(0, -r, 0); this.air.scale.setScalar(r * 1.035); this.air.material.uniforms.uA.value = smooth(60, 500, S) * (1 - this.age.cold); }
    this.space = smooth(1.5, 3.1, Math.log(S) / Math.LN10);
  };
  G.lightDone = function () { var s = this.U.uSunT.value, S = this.land.skU, u = this.land.U.uSun.value, g = s.y < 0 ? -1 : 1; u.set(s.x * g, Math.max(0.42, Math.abs(s.y)), s.z * g).normalize(); var St = this.land.storm; if (St.flash > 0.12) u.lerp(St.dir, Math.min(1, St.flash * 1.6)).normalize(); this.land.sun.position.copy(u).multiplyScalar(50); S.uSunD.value.copy(s); S.uBallA.value *= 1 - this.space * 0.3; };

  // ------------------------------------------------------------------------------------- names on the ground
  // Once the world has shrunk, the best-known places in view say what they are.
  var TAGS = 7, _v = new T.Vector3();
  G.names = function (camera, box, w, h, on) {
    var i, self = this, S = this.S; if (!this.tags) { this.tags = []; for (i = 0; i < TAGS; i++) { var e = document.createElement('span'); box.appendChild(e); this.tags.push({ e: e, p: null }); } this.known = this.wonders.concat(this.places.slice(0, 1500), PEAKS.map(function (k) { return { name: k[0], lat: k[1], lon: k[2], pop: 9e5, h: k[3], d: toDir(k[1], k[2], []) }; })); }
    on = on && S > 5 && this.age.log < 4.6 && this.age.back < 400; if (box.hidden === on) box.hidden = !on; if (!on) return;
    function put(p) { // screen position, or null if it is behind you, over the horizon or off the edge
      var d = p.d, q = self.p, k = R / S, up = 1 + (p.h || 0) * self.E / R, x = (d[0] * up - q[0]) * k, y = (d[1] * up - q[1]) * k, z = (d[2] * up - q[2]) * k, e = self.e, s = self.s; _v.set(x * e[0] + y * e[1] + z * e[2], x * q[0] + y * q[1] + z * q[2], x * s[0] + y * s[1] + z * s[2]);
      var c = camera.position, nx = d[0] * e[0] + d[1] * e[1] + d[2] * e[2], ny = d[0] * q[0] + d[1] * q[1] + d[2] * q[2], nz = d[0] * s[0] + d[1] * s[1] + d[2] * s[2]; if (nx * (c.x - _v.x) + ny * (c.y - _v.y) + nz * (c.z - _v.z) <= 0) return null; var far = _v.distanceTo(c); _v.project(camera); if (_v.z > 1 || Math.abs(_v.x) > 0.94 || _v.y > 0.9 || _v.y < -0.5) return null; return { x: (_v.x + 1) / 2 * w, y: (1 - _v.y) / 2 * h, far: far };
    }
    if (this.frame % 10 === 0) {
      var lim = 260 * S / R, got = [], p = this.p; this.known.forEach(function (k) { var a = angleTo(k.d, p); if (a > Math.max(lim, 0.02) && a > 0.02) return; var q = put(k); if (q) got.push({ k: k, q: q, s: Math.log(k.pop) - 0.012 * q.far }); }); got.sort(function (a, b) { return b.s - a.s; });
      var keep = []; got.forEach(function (g) { if (keep.length < TAGS && keep.every(function (o) { return Math.abs(o.q.x - g.q.x) > 120 || Math.abs(o.q.y - g.q.y) > 26; })) keep.push(g); }); for (i = 0; i < TAGS; i++) { var t = this.tags[i]; t.p = keep[i] ? keep[i].k : null; if (t.p && t.e.textContent !== t.p.name) t.e.textContent = t.p.name; }
    }
    for (i = 0; i < TAGS; i++) { var g = this.tags[i], s = g.p && put(g.p); g.e.style.opacity = s ? 1 : 0; if (s) g.e.style.transform = 'translate(' + s.x.toFixed(1) + 'px,' + s.y.toFixed(1) + 'px) translate(-50%,-150%)'; }
  };

  // ----------------------------------------------------------------------------------------------- the maps
  /** Draw the round map in the corner. */
  G.corner = function (x, size, yaw, v) {
    var im = this._chart(), bare = this.age.fewer > 0.9, deg = clamp(this.S * 0.09, 0.35, 70), k = im.width / 360, px = (this.lon + 180) * k, py = (90 - this.lat) * k, z = size / 2 / (deg * k), sx = 1 / Math.max(0.2, Math.cos(this.lat * RAD)), i; x.save(); x.beginPath(); x.arc(size / 2, size / 2, size / 2, 0, 7); x.clip(); x.fillStyle = '#16324f'; x.fillRect(0, 0, size, size); x.imageSmoothingEnabled = true; x.translate(size / 2, size / 2); x.scale(z / sx, z);
    for (i = -1; i <= 1; i++) x.drawImage(im, -px + i * im.width, -py); x.restore(); x.save(); x.beginPath(); x.arc(size / 2, size / 2, size / 2, 0, 7); x.clip(); x.translate(size / 2, size / 2); var pd = size / 2 / deg, self = this;
    if (!bare) this.places.slice(0, 900).forEach(function (p) { var dl = p.lon - self.lon; dl -= 360 * Math.round(dl / 360); var a = dl * pd / sx, b = (self.lat - p.lat) * pd; if (a * a + b * b > size * size / 4) return; x.fillStyle = '#ffe9a8'; x.fillRect(a - 2, b - 2, 4, 4); });
    if (this.dest) { var w = this.wayTo(this.dest), l = Math.min(size * 0.42, w.km / 111.2 * pd); x.fillStyle = '#e5202b'; x.beginPath(); x.arc(-Math.sin(w.yaw) * l, -Math.cos(w.yaw) * l, size * 0.045, 0, 7); x.fill(); }
    var reach = v / 360 / 111.2 * pd; x.strokeStyle = '#ffc814'; x.lineWidth = size / 60; if (reach > 3) { x.beginPath(); x.arc(0, 0, Math.min(reach, size), 0, 7); x.stroke(); } x.restore();
  };
  /** Draw the whole world, with how far you could get in ten seconds. */
  G.world = function (c, v) {
    var w = c.width, h = c.height, x = c.getContext('2d'), k = w / 360, self = this, bare = this.age.fewer > 0.9; x.imageSmoothingEnabled = true; this._chart(); while (this.draft) this._chart(); x.drawImage(this._chart(), 0, 0, w, h); if (!PAST.grid) x.drawImage(this._shade(), 0, 0, w, h); function at(lat, lon) { return [(mod(lon + 180, 360)) * k, (90 - lat) * k]; }
    x.fillStyle = '#ffe9a8'; if (!bare) this.places.slice(0, 260).forEach(function (p) { var q = at(p.lat, p.lon); x.fillRect(q[0] - 1.5, q[1] - 1.5, 3, 3); });
    this.wonders.forEach(function (o) { if (!self._has(o)) return; var q = at(o.lat, o.lon); x.fillStyle = self.been && self.been[o.name] ? '#ffc814' : '#ffffff'; x.strokeStyle = '#14121c'; x.lineWidth = 2; x.beginPath(); x.moveTo(q[0], q[1] - 7); x.lineTo(q[0] + 5, q[1]); x.lineTo(q[0], q[1] + 7); x.lineTo(q[0] - 5, q[1]); x.closePath(); x.fill(); x.stroke(); });
    var D = Math.min(PI, v / 3.6 * 10 / R), la = this.lat * RAD, n = 180, last = null, i; if (D * 180 / PI * k > 2) { x.strokeStyle = '#ffc814'; x.lineWidth = Math.max(2, w / 400); x.beginPath(); for (i = 0; i <= n; i++) { var a = i / n * 2 * PI, s = Math.sin(la) * Math.cos(D) + Math.cos(la) * Math.sin(D) * Math.cos(a), lo = this.lon * RAD + Math.atan2(Math.sin(a) * Math.sin(D) * Math.cos(la), Math.cos(D) - Math.sin(la) * s), q = at(Math.asin(clamp(s, -1, 1)) / RAD, lo / RAD); if (last === null || Math.abs(q[0] - last) > w / 3) x.moveTo(q[0], q[1]); else x.lineTo(q[0], q[1]); last = q[0]; } x.stroke(); }
    function pin(lat, lon, col, r) { var q = at(lat, lon); x.fillStyle = col; x.strokeStyle = '#fff4dc'; x.lineWidth = Math.max(2, w / 500); x.beginPath(); x.arc(q[0], q[1], r, 0, 7); x.fill(); x.stroke(); } (this.pins ? this.pins() : []).forEach(function (o) { pin(o.lat, o.lon, o.col, w / 120); }); if (this.dest) pin(this.dest.lat, this.dest.lon, '#1e6bff', w / 130); pin(this.lat, this.lon, '#e5202b', w / 110); return self;
  };
  /** The best-known place near a point on the map. */
  G.pick = function (lat, lon, deg) { if (this.age.fewer > 0.9) { var d0 = toDir(lat, lon, []); return { name: PAST.grid ? PAST.region(lat, lon, height(d0[0], d0[1], d0[2], 0, null) < 0, this.age.back) : 'A place on the map', lat: lat, lon: lon, d: d0, r: 9000, pop: 0 }; } var best = null, score = -1, c = Math.cos(lat * RAD); this.places.concat(this.wonders, PEAKS.map(function (k) { return { name: k[0], lat: k[1], lon: k[2], pop: 6e6, d: toDir(k[1], k[2], []) }; })).forEach(function (p) { var dl = p.lon - lon; dl -= 360 * Math.round(dl / 360); var d = Math.hypot(dl * c, p.lat - lat); if (d > deg) return; var s = Math.log(p.pop + 10) * (1 - 0.75 * d / deg); if (s > score) { score = s; best = p; } }); return best; };
  G.find = function (name) { var p = this.wonders.concat(this.places).filter(function (q) { return q.name === name; })[0]; if (p) return p; var k = PEAKS.filter(function (q) { return q[0] === name; })[0]; return k ? { name: k[0], lat: k[1], lon: k[2], pop: 0, d: toDir(k[1], k[2], []) } : null; };

  /** Seconds and kilometres to a stop from v km/h, by letting go or by braking hard. The same rules the runner follows. */
  G.stopping = function (v, brake) { var km = 0, t = 0, h = 0.02; while (v > 1 && t < 90) { var g = Math.log(Math.max(v, 1)) / Math.LN10; v = brake ? (v > 40 ? Math.pow(10, g - (1.15 + 0.12 * g) * h) : v - 70 * h) : (v > 30 ? Math.pow(10, g - (0.55 + 0.05 * g) * h) : v - 34 * h); km += Math.max(0, v) / 3600 * h; t += h; } return km; };
  function height2(lat, lon, tops) { var d = toDir(lat, lon, []); return height(d[0], d[1], d[2], 8, tops); }
  G.debug = { height: height2, tint: tint, colour: function (lat, lon, tops) { height2(lat, lon, tops); return bT ? bC.slice() : null; }, toDir: toDir, latOf: latOf, lonOf: lonOf, angleTo: angleTo };
  OL.Globe = Globe;
})();
