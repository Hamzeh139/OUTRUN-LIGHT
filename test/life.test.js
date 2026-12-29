// OUTRUN_BROWSER=/path/to/chromium node --test test/life.test.js
// Life in the streets, famous places, and arriving there.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-life-'));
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
  // write down every sound the game asks for
  window.HEARD = []; const was = OL.audio.event; OL.audio.event = function (n, x) { HEARD.push(Object.assign({n, at:d.fx.real}, x)); return was.apply(OL.audio, arguments); };
  window.SAID = []; const err = console.error; console.error = function (...a) { SAID.push(a.map(String).join(' ').slice(0, 300)); err.apply(console, a); };
  d.land.globe.load().then(() => OL.past.load()).then(() => exercise(d, (good, message) => { if (!good) failures.push(message); })).catch(e => failures.push(e.stack || e.message)).then(() => {
    const output = document.createElement('output');
    output.id = 'results';
    output.textContent = failures.join(' | ') || 'ok';
    document.body.appendChild(output);
  });
}

test('traffic keeps to its streets, stops at red, and never crashes', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, F = d.life, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), out = () => F.pool.filter(c => c.near !== undefined && c.id && F.pool.indexOf(c) < F.cars), near = v => Math.abs(v - 64 * Math.round(v / 64));
    d.start(); drive({}); d.put(30, 62, 0, 0); d.sim(1); check(F.cars === 0, 'none in a meadow: ' + F.cars);
    const watch = (name, frame) => {
      let least = 1e9, moved = 0, off = 0, ran = 0, most = 0; for (let n = 0; n < 240; n++) {
        const was = out().map(c => [c.id, c.x, c.z]); d.sim(1 / 6); const now = out(), o = frame(); most = Math.max(most, now.length);
        for (let a = 0; a < now.length; a++) { const p = now[a], x = L.wrap(p.x - me.x) + o.x, z = L.wrap(p.z - me.z) + o.z, ns = p.id[0] === '0'; if (Math.abs(near(ns ? x : z) - 3.5) > 0.06) off++;
          for (let b = a + 1; b < now.length; b++) { const q = now[b], g = Math.hypot(p.x - q.x, p.z - q.z); if (g < least) least = g; }
          const w = was.find(e => e[0] === p.id); if (w) { const v = Math.hypot(p.x - w[1], p.z - w[2]) * 6; if (v > 1) { moved++; if (v > 32) ran++; } else if (near(ns ? z : x) < 8.5) off++; } } }
      check(most > 25, name + ', cars: ' + most); check(least > 3.2, name + ', closest: ' + least.toFixed(2)); check(!off, name + ', off the road or standing in a crossing: ' + off); check(moved > 200 && !ran, name + ', driving: ' + moved + ', racing: ' + ran);
    };
    d.put(64, -900, 0, 0); d.sim(1); watch('Kinetic City', () => ({x: L.wrap(me.x), z: L.wrap(me.z)}));
    d.depart('globe', {x:0, z:0, yaw:0, lat:48.853, lon:2.2945, name:'x'}); d.sim(8); check(L.globe.city && F.folk > 60, 'people in Paris: ' + F.folk); watch('Paris', () => { const o = L.globe._fromCity(L.globe.p); return {x: o.x, z: o.z}; });
    // on the ground, and never in the square round the tower
    const o = L.globe._fromCity(L.globe.p), X = o.x, Z = o.z, gap = out().map(c => Math.abs(L.ground(c.x, c.z) - c.y)); check(gap.reduce((p, q) => p + q, 0) / gap.length < 0.2 && Math.max(...gap) < 1.2, 'on the road: ' + (gap.reduce((p, q) => p + q, 0) / gap.length).toFixed(2) + ' off, at most ' + Math.max(...gap).toFixed(2)); for (const c of out()) { const x = L.wrap(c.x - me.x) + X, z = L.wrap(c.z - me.z) + Z; if (L.globe.city.open.some(q => Math.hypot(x - q.x, z - q.z) < q.r)) { check(false, 'in the square'); break; } }
    d.depart('globe', {x:0, z:0, yaw:0, lat:20, lon:-40, name:'x'}); d.sim(8); check(F.cars === 0 && F.folk === 0, 'none at sea: ' + F.cars);
  });
});

test('a car you hit is gone for a while, and only that one', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, F = d.life, count = () => d.play.save.count.crash, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    d.start(); drive({}); d.put(64, -900, 0, 0); d.sim(1); const was = count(); let hit = ''; for (let n = 0; n < 40 && count() === was; n++) { const c = F.pool.slice(0, F.cars).filter(q => q.near)[n % 7]; if (!c) { d.put(64, -900 - 64 * n, 0, 0); d.sim(1); continue; } hit = c.id; const ns = c.id[0] === '0', k = c.id.split(':')[2] > 0 ? 1 : -1; d.put(c.x - (ns ? 0 : k * -14), c.z - (ns ? k * -14 : 0), ns ? (k > 0 ? 0 : Math.PI) : (k > 0 ? Math.PI / 2 : -Math.PI / 2), 220); drive({z:1}); d.sim(0.5); drive({}); }
    check(count() > was, 'crash'); d.put(64, -900, 0, 0); d.sim(1); check(F.cars > 20, 'the others drive on: ' + F.cars);
  });
});

test('famous places: every one can be built, stands as high as it should, and draws without a fault', options, () => {
  runPage((d, check) => {
    for (const w of OL.wonders) { if (!w.make) continue; const g = OL.kit.merge(w.make()); g.computeBoundingBox(); const b = g.boundingBox, p = g.attributes.position.array; let bad = 0; for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) bad++; check(!bad, w.name + ', broken points: ' + bad); if (!w.land && w.tall > 15 && w.name !== 'Petra' && w.name !== 'Machu Picchu') check( /* those two stand in a cliff and on a ridge */ Math.abs(b.max.y - w.tall) < Math.max(6, w.tall * 0.16), w.name + ', ' + b.max.y.toFixed(0) + ' m high and not ' + w.tall); check(p.length / 9 < 30000, w.name + ', ' + p.length / 9 + ' triangles'); }
    d.start(); d.bot(i => Object.assign(i, {x:0, z:0, go:false})); const G = d.land.globe; for (const n of ['Eiffel Tower', 'Taj Mahal']) { const w = G.find(n), v = G.viewOf(w); SAID.length = 0; d.depart('globe', {x:0, z:0, yaw:0, lat:v.lat, lon:v.lon, at:v.at, name:n}); d.sim(8); d.step(1 / 60); check(G.sight && G.sight.name === n && w.mesh && w.mesh.visible, 'at the ' + n); check(!SAID.length, n + ': ' + SAID[0]); }
    // seats that climb: low by the arena, high at the wall
    const c = G.find('Colosseum'); check(c.ring[4] === undefined || c.ring[4] < c.ring[3], 'seats');
  });
});

test('arriving: a name in the sky, fireworks the first time, and the camera back as soon as you run', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, G = L.globe, F = d.life, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), heard = n => HEARD.filter(e => e.n === n).length, title = () => document.getElementById('grand').textContent, go = n => { const v = G.viewOf(G.find(n)); d.depart('globe', {x:0, z:0, yaw:0, lat:v.lat, lon:v.lon, at:v.at, name:n}); let k = 0; d.sim(1); while (me.trip && k++ < 900) d.sim(1 / 60); };
    d.start(); drive({}); d.put(30, 62, 0, 0); d.sim(1); go('Big Ben'); d.sim(1.5); const day = L.U.uNight.value; check(/^Big Ben/.test(title()) && /London/.test(title()) && heard('landmark') === 1, 'its name: ' + title()); check(d.epic.w > 0.5, 'the camera swings round: ' + d.epic.w);
    d.sim(5); check(L.dusk > 0.6 && L.U.uNight.value > 0.5, 'dusk falls: ' + L.dusk); d.sim(9); check(F.show.n >= 15, 'rockets: ' + F.show.n); d.sim(14); check(L.dusk === 0 && L.U.uNight.value < 0.2, 'and the day is back: ' + L.dusk); check(d.epic.w < 0.01, 'the camera too');
    // seen before: the name, but no fireworks. And whoever runs off gets the camera at once
    go('Colosseum'); d.sim(16); d.sim(14); HEARD.length = 0; go('Big Ben'); d.sim(1.5); check(heard('landmark') === 1 && F.show && !F.show.first, 'an old friend'); drive({z:1, go:true}); d.sim(1.2); check(d.epic.w < 0.02, 'camera given back: ' + d.epic.w); d.sim(6); check(F.show.n === 0 && L.dusk === 0, 'no fireworks twice: ' + F.show.n);
  });
});
