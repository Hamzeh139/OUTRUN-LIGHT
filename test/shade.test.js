// OUTRUN_BROWSER=/path/to/chromium node --test test/shade.test.js
// What you see: every shader builds in every world, the Sun casts shadows where it should, and the scarf never twists into a bow.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const root = process.env.OUTRUN_ROOT || path.resolve(__dirname, '..');
const browser = process.env.OUTRUN_BROWSER;
const options = { skip: !browser && 'Set OUTRUN_BROWSER to a Chromium executable.' };

function runPage(exercise) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-shade-'));
  try {
    for (const sub of ['js', 'css', 'data']) fs.cpSync(path.join(root, sub), path.join(dir, sub), {recursive:true});
    // listen from the very first line: a shader that does not build only says so in the console
    const page = path.join(dir, 'index.html'), ear = '<script>window.SAID=[];const was_=console.error;console.error=function(...a){SAID.push(a.map(String).join(" ").slice(0,300));was_.apply(console,a)};</script>';
    fs.writeFileSync(page, fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('<body>', () => '<body>' + ear).replace('</body>', () => '<script>(' + checks + ')(' + exercise + ')</script></body>'));
    let match = null, result;
    for (const budget of [60000, 240000]) {
      result = spawnSync(browser, ['--headless', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking',
      '--disable-sync', '--no-first-run', '--user-data-dir=' + path.join(dir, 'profile'), '--window-size=480,300', '--virtual-time-budget=' + budget, '--dump-dom', pathToFileURL(page).href],
        {encoding:'utf8', timeout:170000, maxBuffer:8*1024*1024});
      if (result.error) throw result.error;
      match = result.stdout.match(/<output id="results">([^<]*)<\/output>/); if (match) break;
    }
    assert.ok(match, result.stderr.slice(-1000));
    assert.equal(match[1], 'ok');
  } finally {
    fs.rmSync(dir, {recursive:true, force:true, maxRetries:3});
  }
}

function checks(exercise) {
  const d = OL.debug, failures = [];
  d.hold(true);
  d.land.globe.load().then(() => OL.past.load()).then(() => exercise(d, (good, message) => { if (!good) failures.push(message); })).catch(e => failures.push(e.stack || e.message)).then(() => {
    const output = document.createElement('output');
    output.id = 'results';
    output.textContent = failures.join(' | ') || 'ok';
    document.body.appendChild(output);
  });
}

test('every shader builds, on every world', options, () => {
  runPage((d, check) => {
    const E = d.epic, see = () => d.step(1 / 60), drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    d.start(); Object.assign(d.play.save.seen, {moon:1, mars:1, well:1}); drive({}); d.sim(1); see(); check(SAID.length === 0, 'the island: ' + SAID[0]);
    for (const [to, at] of [['globe', {lat:48.853, lon:2.2945}], ['globe', {lat:20, lon:-40}], ['moon'], ['mars'], ['well']]) { SAID.length = 0; d.depart(to, at && Object.assign({x:0, z:0, yaw:0, name:'x'}, at)); d.sim(7); see(); check(d.land.id === to && SAID.length === 0, to + ': ' + SAID[0]); }
    check(d.fx.r.info.programs.every(p => !p.diagnostics || p.diagnostics.runnable), 'every program runs');
  });
});

test('shadows: there when you can see them, gone when you cannot, and in the right place', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, S = d.shade, U = OL.kit.sunU, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), run = (n) => { for (let i = 0; i < n; i++) d.step(1 / 60); };
    // where a point of the world lies in the wide map, and whether it is dark there: read back from the map itself
    const inMap = (m, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(m.value);
    d.start(); drive({}); d.put(30, 62, 0, 0); d.sim(1.5); run(2); check(S.dark > 0.5, 'shadows by day: ' + S.dark);
    const c = inMap(U.uShN, 0, me.y + 1, 0); check(Math.abs(c.x - 0.5) < 0.02 && Math.abs(c.y - 0.5) < 0.02 && c.z > 0 && c.z < 1, 'the runner in the middle of the near map');
    // a tree stays where it is on the wide map while you run past it, also between two drawings
    drive({z:1}); let far = 0; for (let k = 0; k < 40; k++) { const x0 = me.x, z0 = me.z, a = inMap(U.uShF, 20, me.y, -40), w = S.again; d.step(1 / 60); if (S.again !== w) continue; const b = inMap(U.uShF, 20 - L.wrap(me.x - x0), me.y, -40 - L.wrap(me.z - z0)); far = Math.max(far, Math.hypot(b.x - a.x, b.y - a.y)); } check(far < 2e-3, 'the map slides along: ' + far);
    // the things that cast one
    S.find(); const has = (m, l) => (m.layers.mask & (1 << l)) !== 0; check(L.sets.filter(Boolean).every(m => has(m, 3) && !has(m, 4)), 'plants stand still'); check(has(L.carM, 4) && !has(L.carM, 3), 'cars move'); check(!has(L.water, 3) && !has(L.dome, 3), 'not the sea or the sky');
    // nothing is drawn for nothing
    drive({z:1, go:true}); d.put(30, 62, 0, 90000); d.sim(1.2); run(2); let n = S.drawn; run(3); check(S.dark === 0 && S.drawn === n, 'none at high speed: ' + S.dark); drive({brake:true}); d.sim(9); drive({}); d.sim(2); run(2); check(S.dark > 0.5, 'back again: ' + S.dark);
    Object.assign(d.play.save.seen, {moon:1}); d.depart('moon'); d.sim(0.9); run(2); check(S.dark < 0.2, 'none on the way: ' + S.dark); d.sim(9); run(2); check(L.id === 'moon' && S.dark > 0.8 && U.uBare.value === 1, 'sharp on the Moon: ' + S.dark);
    // the camera's own view is left as it was
    check(L.scene.overrideMaterial === null && d.fx.r.autoClear === true && L.bMesh.layers.mask === 1, 'everything put back');
  });
});

test('from the island to the whole Earth to the Moon, no value of the light is ever lost', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, U = OL.kit.sunU, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), bad = new Set();
    const watch = () => { for (const k in L.U) { const v = L.U[k].value, a = typeof v === 'number' ? [v] : v && v.toArray ? v.toArray() : []; if (a.some(x => !Number.isFinite(x))) bad.add(k + ' on ' + L.id); } };
    // by the road a player takes: orbit speed opens the island, then escape speed, then the leap
    d.start(); drive({z:1, go:true}); d.put(30, 62, 0, 25000); let n = 0; while (L.id === 'earth' && n++ < 1500) { d.sim(1 / 60); watch(); } check(L.id === 'globe', 'the island opened'); for (let i = 0; i < 6; i++) { d.step(1 / 60); watch(); }
    n = 0; while (me.v < 41000 && n++ < 900) { d.sim(1 / 60); watch(); } drive({z:1}); d.sim(0.3); drive({z:1, jumpHeld:true}); n = 0; while (!me.trip && n++ < 600) { d.sim(1 / 60); watch(); } check(me.trip, 'on the way'); drive({z:1}); d.sim(16, watch); for (let i = 0; i < 6; i++) { d.step(1 / 60); watch(); } d.sim(1); d.step(1 / 60);
    check(L.id === 'moon' && !me.trip, 'on the Moon'); check(!bad.size, 'lost: ' + [...bad].join(', ')); check(d.shade.dark > 0.5, 'with shadows: ' + d.shade.dark);
  });
});

test('the scarf hangs flat, and streams flat', options, () => {
  runPage((d, check) => {
    const drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), P = d.runner.scarf.geometry.attributes.position.array, SN = P.length / 3 / 2 / 6;
    const worst = () => { let low = 1; for (let t = 0; t < 2; t++) for (let i = 1; i < SN; i++) { const v = k => { const a = (t * SN + k) * 18, b = a + 15; const x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }, p = v(i - 1), q = v(i); low = Math.min(low, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]); } return low; };
    d.start(); let low = 1; for (const [keys, v] of [[{}, 0], [{z:1}, 0], [{z:1, go:true}, 200], [{z:1, go:true}, 3000]]) { drive(keys); d.put(30, 62, 0, v); d.sim(1.5, () => { low = Math.min(low, worst()); }); } check(low > -0.5, 'no fold turns over: ' + low.toFixed(2));
  });
});
