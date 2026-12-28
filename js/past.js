/* Outrun Light: what the Earth used to be like. The facts of the past, and the maps that go with them.

   globe.js asks this file for the shape and colour of the land once you are far enough back:
     ice   how far the great ice sheets reach, 0 to 1. Outlines drawn by hand from published maps of the last ice age, so rough.
     grid  the heights of a world whose continents stand somewhere else, from the PALEOMAP project (data/past.js, one point per degree).
   Everything smaller than a degree is made up, as it is on today's map below 9 km. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, RAD = PI / 180, R = 6371000, W = 360, H = 181;
  var P = OL.past = { ready: false, ma: [], maps: [], tex: [], grid: null, ice: 0, pyr: true, LAST: 66.04e6, DRIFT: 2.5e6, SEA: 125 };
  function mod(a, n) { return ((a % n) + n) % n; }

  // The year each famous place was finished, or stood much as it does now. Before that it is not there. Negative years are BC, and the old ones are estimates.
  var BORN = {
    'Eiffel Tower': 1889, 'Statue of Liberty': 1886, 'Big Ben': 1859, 'Colosseum': 80, 'Leaning Tower of Pisa': 1372, 'Saint Basil\u2019s Cathedral': 1561, 'Petra': 1, 'Great Sphinx': -2500, 'Taj Mahal': 1653,
    'Great Wall of China': 1569, 'Burj Khalifa': 2010, 'Christ the Redeemer': 1931, 'Machu Picchu': 1450, 'Easter Island statues': 1300, 'Golden Gate Bridge': 1937, 'Sydney Opera House': 1973, 'Stonehenge': -2500,
    'Angkor Wat': 1150, 'Tokyo Skytree': 2012, 'Kennedy Space Center': 1967, 'South Pole': 1957, 'Pyramids of Giza': -2560
  };
  P.born = function (name) { return BORN[name] === undefined ? -Infinity : BORN[name]; };

  // ------------------------------------------------------------------------------------------------ the ice
  /** How much ice there is, y years ago: 1 at its greatest, some 20,000 years back. It came and went about every 100,000 years, and faded out before 2.6 million. */
  var ICE = [[0, 0], [11, 0], [14, 0.35], [17, 0.78], [19.5, 1], [26, 1], [35, 0.7], [45, 0.58], [60, 0.66], [75, 0.35], [90, 0.3], [108, 0.22], [116, 0], [129, 0], [135, 0.9], [142, 1]];
  P.iceAt = function (y) {
    var k = y / 1000, i; if (k <= 142) { for (i = 1; i < ICE.length; i++) if (k <= ICE[i][0]) return lerp(ICE[i - 1][1], ICE[i][1], (k - ICE[i - 1][0]) / (ICE[i][0] - ICE[i - 1][0])); return 0; }
    var most = lerp(1, 0.5, smooth(700, 1100, k)) * (1 - smooth(2000, 2600, k)), q = mod(k - 142, 100) / 100; return most * (q < 0.86 ? 1 - 0.85 * q / 0.86 : q < 0.95 ? 0.15 * (1 - (q - 0.86) / 0.09) : (q - 0.95) / 0.05);
  };
  // Corners of the ice at its greatest: longitude, latitude.
  var SHEETS = [
    [[-165, 54.5], [-158, 57], [-152, 60.5], [-148, 62.5], [-141, 62], [-135, 63], [-133, 66], [-137, 69], [-128, 71], [-124, 76], [-118, 80], [-95, 82.5], [-65, 83], [-62, 80], [-70, 76.5], [-62, 70], [-60, 66], [-62, 62], [-60, 57], [-54, 52], [-51, 47], [-57, 44.5], [-66, 42.5], [-70, 41.3], [-74, 40.8], [-79, 41.8], [-83, 39.4], [-88, 39.6], [-90, 42.6], [-93, 43], [-97, 43], [-101, 46.5], [-107, 48.2], [-113, 48.6], [-118, 47.8], [-123, 47], [-126, 48.5], [-131, 52], [-137, 57.5], [-146, 59.5], [-155, 56]],
    [[-73, 78], [-60, 82.5], [-30, 83.7], [-14, 81], [-18, 75], [-21, 70], [-32, 67.5], [-39, 65], [-43, 59.5], [-50, 61], [-54, 66], [-56, 70], [-60, 75.5]], [[-26, 66.8], [-12, 66.5], [-12, 63.5], [-20, 62.8], [-26, 64]],
    [[-11, 54], [-10.5, 51.8], [-6, 51.7], [-3, 52.3], [-0.5, 53], [0.2, 54], [0.6, 55.8], [3.5, 57.4], [7, 57.2], [9, 56], [9.6, 54.2], [10.5, 53.4], [14, 52], [19, 52.6], [24, 54], [30, 55.6], [35, 58.5], [41, 60.5], [46, 63], [50, 66.5], [60, 69], [70, 71.5], [85, 73.5], [95, 76.5], [92, 81], [60, 82.5], [30, 81.5], [12, 80.5], [10, 76], [14, 70.5], [7, 65], [3, 61.5], [-2, 61.5], [-9, 58.5]],
    [[5.5, 45], [7, 47.2], [10, 47.9], [13.5, 47.7], [14.5, 46.6], [11, 45.7], [7.5, 45.2]], [[-75, -42], [-71.5, -42], [-70.5, -47], [-69.5, -52], [-67, -55.5], [-72, -55], [-76, -50]], [[-180, -65], [180, -65], [180, -90], [-180, -90]]
  ];
  var MW = 360, MH = 180, mask = null; // one degree squares, softened: 0.5 at the edge of the ice, towards 1 deep inside
  P.prepare = function () {
    if (mask) return; var a = new Float32Array(MW * MH), i, j, k; mask = new Float32Array(MW * MH);
    for (j = 0; j < MH; j++) { var la = 89.5 - j; SHEETS.forEach(function (s) { var x = []; for (var n = 0; n < s.length; n++) { var p = s[n], q = s[(n + 1) % s.length]; if ((p[1] > la) !== (q[1] > la)) x.push(p[0] + (la - p[1]) / (q[1] - p[1]) * (q[0] - p[0])); } x.sort(function (u, v) { return u - v; }); for (n = 0; n + 1 < x.length; n += 2) for (i = Math.max(0, Math.ceil(x[n] + 179.5)); i < MW && i - 179.5 <= x[n + 1]; i++) a[j * MW + i] = 1; }); }
    function blur(src, r) { // three passes make it round
      var b = src, c; for (var pass = 0; pass < 3; pass++) {
        c = new Float32Array(MW * MH); for (j = 0; j < MH; j++) { var w = Math.min(60, Math.round(r / Math.max(0.12, Math.cos((89.5 - j) * RAD)))), sum = 0; for (i = -w; i <= w; i++) sum += b[j * MW + mod(i, MW)]; for (i = 0; i < MW; i++) { c[j * MW + i] = sum / (2 * w + 1); sum += b[j * MW + mod(i + w + 1, MW)] - b[j * MW + mod(i - w, MW)]; } }
        b = c; c = new Float32Array(MW * MH); for (i = 0; i < MW; i++) { sum = 0; for (j = -r; j <= r; j++) sum += b[clamp(j, 0, MH - 1) * MW + i]; for (j = 0; j < MH; j++) { c[j * MW + i] = sum / (2 * r + 1); sum += b[clamp(j + r + 1, 0, MH - 1) * MW + i] - b[clamp(j - r, 0, MH - 1) * MW + i]; } } b = c;
      } return b;
    }
    var near = blur(a, 1), far = blur(a, 4); for (k = 0; k < MW * MH; k++) mask[k] = 0.62 * near[k] + 0.38 * far[k];
    var u = new Uint8Array(MW * MH); for (k = 0; k < u.length; k++) u[k] = Math.round(mask[k] * 255); P.iceTex = texture(u, MW, MH);
  };
  function texture(d, w, h) { var t = new T.DataTexture(d, w, h, T.RedFormat, T.UnsignedByteType); t.minFilter = t.magFilter = T.LinearFilter; t.wrapS = T.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t; }
  P.texture = texture;
  function icy(lat, lon) { var x = lon + 179.5, y = clamp(89.5 - lat, 0, MH - 1.001), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, i0 = mod(i, MW), i1 = mod(i + 1, MW); return lerp(lerp(mask[j * MW + i0], mask[j * MW + i1], a), lerp(mask[(j + 1) * MW + i0], mask[(j + 1) * MW + i1], a), b); }
  /** 0 on open land, 1 on the ice. n: a little noise, so the edge is not a ruler line. */
  P.onIce = function (lat, lon, n) { if (P.ice < 0.02 || !mask) return 0; var t = 1.06 - 0.56 * P.ice; return smooth(t - 0.05, t + 0.03, icy(lat, lon) + n * 0.03); };
  P.iced = function (lat, lon, h, n) { var k = P.onIce(lat, lon, n); if (k <= 0) return h; var t = 1.06 - 0.56 * P.ice, s = 60 + 2900 * Math.sqrt(clamp((icy(lat, lon) - t + 0.03) / (1.03 - t), 0, 1)) + n * 40; return lerp(h, Math.max(h * 0.4 + s, h + 40), k); };

  // ------------------------------------------------------------------------------------------ older maps
  var DEC = new Float32Array(256); for (var q = 0; q < 256; q++) DEC[q] = q >= 128 ? Math.pow((q - 128) / 127, 2) * 8000 : -Math.pow((128 - q) / 127, 2) * 11000;
  P.load = function () {
    if (P.loading) return P.loading;
    P.loading = new Promise(function (ok, no) { if (OL.pastData) { ok(); return; } var s = document.createElement('script'); s.src = 'data/past.js'; s.onload = ok; s.onerror = function () { no(new Error('The old maps did not load.')); }; document.head.appendChild(s); }).then(function () {
      return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { no(new Error('The old maps could not be read.')); }; im.src = OL.pastData.map; });
    }).then(function (im) {
      var c = document.createElement('canvas'), x, n, i, d; c.width = W; c.height = H; x = c.getContext('2d', { willReadFrequently: true }); P.ma = OL.pastData.ma;
      for (n = 0; n < P.ma.length; n++) { x.drawImage(im, 0, -n * H); d = x.getImageData(0, 0, W, H).data; var u = new Uint8Array(W * H); for (i = 0; i < u.length; i++) u[i] = d[i * 4]; P.maps.push(u); P.tex.push(texture(u, W, H)); } OL.pastData = null; P.ready = true;
    }); P.loading.catch(function () { P.loading = null; }); return P.loading;
  };
  /** Which two maps lie either side of y years ago, how far between them, and how much of today's detailed map still shows (old 0). */
  var _f = { a: 0, b: 0, f: 0, old: 0 };
  P.between = function (y) { var m = y / 1e6, n = P.ma.length, k = clamp(m / 5 - 1, 0, n - 1); _f.a = Math.floor(k); _f.b = Math.min(n - 1, _f.a + 1); _f.f = k - _f.a; _f.old = P.ready ? smooth(P.DRIFT * 0.7, 5e6, y) : 0; return _f; };
  P.gridAt = function (y) { var o = P.between(y), A = P.maps[o.a], B = P.maps[o.b], g = new Float32Array(W * H); for (var i = 0; i < g.length; i++) g[i] = lerp(DEC[A[i]], DEC[B[i]], o.f); return g; };
  var sH = 0, sR = 0;
  function sample(lat, lon) { // smooth height, and how rough the country is
    var x = lon + 180, y = 90 - lat, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, a2 = a * a, a3 = a2 * a, b2 = b * b, b3 = b2 * b, h = 0, lo = 1e9, hi = -1e9, g = P.grid, i0 = mod(i - 1, W), i1 = mod(i, W), i2 = mod(i + 1, W), i3 = mod(i + 2, W);
    var X0 = (1 - 3 * a + 3 * a2 - a3) / 6, X1 = (4 - 6 * a2 + 3 * a3) / 6, X2 = (1 + 3 * a + 3 * a2 - 3 * a3) / 6, X3 = a3 / 6;
    for (var r = 0; r < 4; r++) { var o = clamp(j - 1 + r, 0, H - 1) * W, p0 = g[o + i0], p1 = g[o + i1], p2 = g[o + i2], p3 = g[o + i3], w = r === 0 ? (1 - 3 * b + 3 * b2 - b3) / 6 : r === 1 ? (4 - 6 * b2 + 3 * b3) / 6 : r === 2 ? (1 + 3 * b + 3 * b2 - 3 * b3) / 6 : b3 / 6; h += w * (X0 * p0 + X1 * p1 + X2 * p2 + X3 * p3); lo = Math.min(lo, p1, p2); hi = Math.max(hi, p1, p2); }
    sH = h; sR = hi - Math.max(lo, 0);
  }
  /** Height of the old land, metres. noise: the same made-up roughness the rest of the planet uses. */
  P.height = function (x, y, z, oct, noise) {
    var k = 0.009, u = x + noise(x * 60, y * 60, z * 60) * k + noise(x * 170, y * 170 + 5, z * 170) * k * 0.45, v = clamp(y + noise(x * 60 + 9, y * 60, z * 60 + 4) * k + noise(x * 170 + 3, y * 170, z * 170) * k * 0.45, -1, 1), w = z + noise(x * 60, y * 60 + 7, z * 60 + 2) * k, l = Math.sqrt(u * u + v * v + w * w);
    sample(Math.asin(clamp(v / l, -1, 1)) / RAD, Math.atan2(-w, u) / RAD); var h = sH, amp = clamp(sR * 0.34, 24, 1500) * smooth(-700, 120, h), rough = smooth(260, 1300, sR), f = R / 48000, n = oct ? oct + 3 : 0;
    for (var i = 0; i < n; i++) { var s = noise(x * f + i * 17.3, y * f - i * 9.1, z * f + i * 4.7); h += amp * lerp(s, 0.55 - 1.5 * Math.abs(s), rough); amp *= 0.52; f *= 2; } return h > 0 ? Math.max(h, 0.6) : Math.min(h, -0.5);
  };
  // Colours of a warm world with forests all the way to the poles. The same numbers live in the shader below, so near and far agree.
  function pick(o, k, r, g, b) { o[0] += (r - o[0]) * k; o[1] += (g - o[1]) * k; o[2] += (b - o[2]) * k; }
  P.tint = function (lat, lon, h, o, noise) {
    var a = Math.abs(lat), n = noise(lon / 9, lat / 7, 3.3), c = [0.42, 0.66, 0.28], i; pick(c, 1 - smooth(8, 16, a), 0.25, 0.55, 0.19); pick(c, smooth(9, 17, a) * (1 - smooth(29, 38, a)) * smooth(-0.15, 0.4, n), 0.84, 0.69, 0.42); pick(c, smooth(54, 70, a), 0.34, 0.51, 0.28); pick(c, smooth(900, 2100, h), 0.54, 0.47, 0.40); pick(c, smooth(3300, 4300, h), 0.94, 0.95, 0.98);
    for (i = 0; i < 3; i++) o[i] = Math.round(c[i] * 255); return o;
  };
  P.GL = 'uniform sampler2D tNow,tCol,tPA,tPB,tIce; uniform vec4 uPast; varying vec3 vD; float dec(float q){ float s=(q*255.-128.)/127.; return s*abs(s)*(s>0.?8000.:11000.); }' +
    ' vec3 olden(float a,float h,float n){ vec3 c=mix(vec3(.42,.66,.28),vec3(.25,.55,.19),1.-smoothstep(8.,16.,a)); c=mix(c,vec3(.84,.69,.42),smoothstep(9.,17.,a)*(1.-smoothstep(29.,38.,a))*smoothstep(-.15,.4,n)); c=mix(c,vec3(.34,.51,.28),smoothstep(54.,70.,a)); c=mix(c,vec3(.54,.47,.40),smoothstep(900.,2100.,h)); return mix(c,vec3(.94,.95,.98),smoothstep(3300.,4300.,h)); }\n' +
    // the map itself, for when the planet is small: sharper than the ground mesh, and it can drift
    ' float farMap(inout vec3 c,float v0){ vec3 D=normalize(vD); float la=asin(clamp(D.y,-1.,1.))*57.29578; vec2 ll=vec2(atan(-D.z,D.x)/6.2831853+.5,.5-la/180.); float n1=vn(D.xy*38.+D.z*21.+60.)-.5, n2=vn(D.yz*97.-D.x*53.+160.)-.5, n=n1+n2*.6;' +
    '  vec3 C=texture2D(tCol,ll).rgb; float h=dec(texture2D(tNow,ll).r); if(uPast.y>.002+abs(vP.x)*1e-9){ vec2 g=vec2(ll.x+.5/360.,(ll.y*180.+.5)/181.)+vec2(n1,n2)*.006; float ho=dec(mix(texture2D(tPA,g).r,texture2D(tPB,g).r,uPast.z)); ho+=n*150.*smoothstep(-500.,200.,ho); C=mix(C,olden(abs(la),ho,n1*2.),uPast.y); h=mix(h,ho,uPast.y); }' +
    '  if(uPast.w>.02+abs(vP.x)*1e-9){ float t=1.06-.56*uPast.w, k=smoothstep(t-.05,t+.03,texture2D(tIce,ll+vec2(n1,n2)*.004).r+n*.04); h=mix(h,1500.,k); C=mix(C,vec3(.90,.95,1.),k); }' +
    '  C=C*C*(.46+.54*C); c=mix(c,C,uPast.x); return mix(v0,h,uPast.x); }\n';

  // ------------------------------------------------------------------------------- names for places long gone
  // Where the pieces of land stood about 66 million years ago, read off the map: name, latitude, longitude, and how far the name reaches in degrees.
  var LANDS = [['North America', 50, -64, 34], ['Western North America', 49, -96, 12], ['Greenland', 62, -9, 10], ['Europe, a sea of islands', 42, 14, 15], ['Asia', 48, 90, 48], ['Africa', -5, 14, 35], ['South America', -22, -45, 30], ['India, an island on the move', -17, 66, 13], ['Madagascar', -32, 39, 6], ['Australia, still near Antarctica', -46, 128, 27], ['Antarctica, green and mild', -80, 60, 34]];
  function away(la, lo, l) { var a = la * RAD, b = l[1] * RAD; return Math.acos(clamp(Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos((lo - l[2]) * RAD), -1, 1)) / RAD; }
  P.region = function (la, lo, sea, y) {
    var best = null, d = 1e9; if (sea) return la > 66 ? 'Arctic Ocean' : la < -58 ? 'Southern Ocean' : lo > 30 && lo < 125 && la > -8 && la < 40 && y > 3e7 ? 'Tethys Ocean' : lo > 35 && lo < 118 && la < 5 ? 'Indian Ocean' : lo > -78 && lo < 20 ? (la > 0 ? 'North Atlantic, still narrow' : 'South Atlantic, still narrow') : 'Pacific Ocean';
    LANDS.forEach(function (l) { var k = away(la, lo, l) / l[3]; if (k < d) { d = k; best = l; } }); return y < 4e7 ? best[0].split(',')[0] : best[0];
  };
  /** Dry land of the last ice age that is sea floor today. */
  P.shelf = function (la, lo) { return la > 48.5 && la < 51.3 && lo > -6 && lo < 2 ? 'The Channel, dry' : la > 50 && la < 59 && lo > -1 && lo < 9 ? 'Doggerland' : la > 56 && la < 73 && (lo > 170 || lo < -157) ? 'Beringia' : la > -9 && la < 14 && lo > 99 && lo < 119 ? 'Sundaland' : la > -21 && la < -5 && lo > 126 && lo < 146 ? 'Sahul' : 'Land that is sea today'; };
  // Good places to start in each age: name, latitude, longitude. All on dry land at the time.
  P.stops = function (y) { return y > 6e7 ? [['Western North America', 50, -88], ['Eastern North America', 45, -62], ['Africa', 4, 14], ['South America', -12, -48], ['India, an island', -17, 66], ['Asia', 50, 88], ['Australia', -47, 128], ['Antarctica, green', -80, 60]]
    : y > 14000 && y < 60000 ? [['Doggerland', 53.6, 3.2], ['The Channel, dry', 50.2, -0.8], ['Mammoth country, France', 47.4, 1.6], ['Beringia', 65.5, -169], ['The edge of the ice, America', 39, -88], ['On top of the ice', 58, -88], ['Siberia', 62, 110], ['Sundaland', 3, 107]] : []; };
  P.lands = LANDS;
})();
