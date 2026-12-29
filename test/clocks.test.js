// OUTRUN_BROWSER=/path/to/chromium node --test test/clocks.test.js
// The two clocks must follow the relativity formulas, and the light barrier must open only when its conditions are met.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const browser = process.env.OUTRUN_BROWSER, root = path.resolve(__dirname, '..');

test('the arithmetic of the two clocks', () => {
  const window = {}, context = vm.createContext({window, Math, Date});
  for (const f of ['logic', 'notebook']) vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), context);
  const R = window.OL.time, C = window.OL.logic.LIGHT, close = (a, b, k) => assert.ok(Math.abs(a / b - 1) < (k || 1e-3), a + ' should be ' + b);
  // 1 / sqrt(1 - v2/c2), worked out separately
  for (const [share, factor] of [[0.5, 1.1547], [0.9, 2.2942], [0.99, 7.0888], [0.999, 22.366], [0.999999, 707.107]]) {
    const eta = R.push(C * share); close(R.factor(eta), factor); close(R.speed(eta), C * share, 1e-9); close(R.gain(eta) + 1, factor);
  }
  close(R.gain(R.push(900)), 0.5 * (900 / C) ** 2, 1e-4);                             // an airliner: far too small for factor() to show
  close(R.energy(R.push(C * 0.9)), 1946, 0.005);                                      // megatons
  for (const eta of [20, 60, 250]) assert.ok(R.speed(eta) < C && Number.isFinite(R.factor(eta)), 'never reaches light');
  assert.equal(R.nines(R.push(C * 0.99), 6), '99.0'); assert.ok(/^99\.9+$/.test(R.nines(40, 6)), 'never shows 100');
  assert.equal(R.span(212 * R.YEAR), '212 years'); assert.equal(R.span(3 * 3600 + 5), '3 hours'); assert.equal(R.span(5.2e9 * R.YEAR), '5.2 billion years'); assert.equal(R.span(1e40 * R.YEAR), '10^40 years');
  assert.equal(R.date(Date.UTC(2026, 11, 28, 12), 5e9 * R.YEAR), 'Year 5.0 billion');
  for (const n of window.OL.NOTES) { assert.ok(/^(Real|Theory|Wild)$/.test(n.tag)); for (const v of [0, 1.5, 250]) assert.ok(!/NaN|undefined|Infinity/.test(n.text(v)), n.id); }
  assert.equal(new Set(window.OL.NOTES.map(n => n.id)).size, window.OL.NOTES.length);
});

function runPage(exercise) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-clocks-'));
  try {
    for (const sub of ['js', 'css', 'data']) fs.cpSync(path.join(root, sub), path.join(dir, sub), {recursive:true});
    const page = path.join(dir, 'index.html');
    fs.writeFileSync(page, fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('</body>', () => '<script>(' + checks + ')(' + exercise + ')</script></body>'));
    // On a busy computer the page can run out of time before it has an answer: then once more, with a longer allowance. A wrong answer is never tried again.
    let match = null, result;
    for (const budget of [30000, 120000]) {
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
  d.land.globe.load().then(() => exercise(d, (good, message) => { if (!good) failures.push(message); })).catch(e => failures.push(e.stack || e.message)).then(() => {
    const output = document.createElement('output');
    output.id = 'results';
    output.textContent = failures.join(' | ') || 'ok';
    document.body.appendChild(output);
  });
}
const options = {skip: browser ? false : 'Set OUTRUN_BROWSER to a Chromium executable'};

test('near light, past light and back', options, () => {
  runPage((d, check) => {
    const me = d.me, C = OL.logic.LIGHT, R = OL.time, drive = keys => d.bot(i => Object.assign(i, {x:0, z:1, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    d.start(); drive({go:true}); d.put(30, 62, 0, C * 0.45);
    let last = 0, falls = 0, own = me.own, ahead = me.ahead, sum = 0;
    d.sim(9, () => { if (me.v < last) falls++; last = me.v; sum += (1 / Math.sqrt(1 - (me.v / C) ** 2) - 1) / 60; return true; });
    check(!falls && me.v < C && me.v > C * 0.9995, 'the speed only creeps: ' + me.v / C);
    check(!me.lb && !me.beyond, 'light does not break by itself');
    check(Math.abs((me.ahead - ahead) / sum - 1) < 0.02 && Math.abs(me.own - own - 9) < 0.02, 'the clocks add up: ' + (me.ahead - ahead) + ' against ' + sum);
    const doubled = me.factor; d.sim(1.2); check(Math.abs(me.factor / doubled - 2) < 0.02, 'the factor doubles every 1.2 s');
    d.sim(60); check(me.v < C && Number.isFinite(me.factor) && me.factor > 1e15 && Number.isFinite(me.x) && Number.isFinite(me.y), 'holding on for a minute is safe');

    // Too slow: holding jump leaves the planet. Fast enough: it breaks light. Past light it leaves the planet again.
    drive({go:true, jumpHeld:true}); d.put(30, 62, 0, C * 0.6); d.sim(1.6); check(me.trip && !me.lb, 'below 99.99% holding jump leaves the planet'); d.sim(13);
    d.land.travel('earth'); d.put(30, 62, 0, C * 0.99995); d.sim(1); check(!me.lb, 'a short hold does not break light'); d.sim(0.7); check(me.lb && !me.trip, 'a long hold does'); d.sim(8); check(me.beyond && !me.trip, 'one hold does one thing');
    drive({go:true}); d.sim(1); check(me.beyond && me.v > C, 'past light'); const stopped = me.ahead; d.sim(1); check(me.ahead === stopped && me.factor === 1, 'no clock past light');
    drive({z:0}); d.sim(12); check(!me.beyond && me.v < 100, 'and back to a walk');
    check(document.getElementById('digits').textContent.indexOf('NaN') < 0 && d.play.save.notes.beyond !== undefined && d.play.save.notes.factor !== undefined, 'notebook pages open');
  });
});

test('landmarks, the island at 0, 0 and what you have seen', options, () => {
  runPage((d, check) => {
    const me = d.me, g = d.land.globe, hit = {};
    const drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    const stand = (lat, lon, yaw, v) => { if (d.land.id !== 'globe') d.land.travel('globe'); me.trip = null; me.lb = 0; g.ax = me.x; g.az = me.z; g.setAt(lat, lon); g.S = 1; me.y = 1e6; d.put(me.x, me.z, yaw, v); };
    d.start(); drive({});
    check(OL.wonders.length === 24 && new Set(OL.wonders.map(w => w.name)).size === 24, '24 landmarks');

    // Every one: you arrive on your feet, in the open, near it, and it counts as a visit.
    for (const w of OL.wonders) {
      const at = g.viewOf(w); stand(at.lat, at.lon, 0, 0); d.land.probe(me.x, me.z, hit, false);
      check(hit.kind === 0 || hit.cell < 0, w.name + ': arrives inside a building'); check(!me.inside && Number.isFinite(me.y), w.name + ': height');
      d.sim(0.6); check(g.sight === w && d.play.save.sights[w.name] === 1, w.name + ': visit does not count, at ' + d.state().place); check(Math.abs(me.y - Math.max(d.land.probe(me.x, me.z, hit, false).g, -0.95)) < 0.3, w.name + ': floating');
    }
    check(d.play.save.feats.sight && d.play.save.feats.sights, 'both landmark feats');

    // Run up the tallest building in the world and stand on it.
    const burj = OL.wonders.find(w => w.name === 'Burj Khalifa'); let top = 0; stand(burj.lat - 0.0022, burj.lon, 0, 420); drive({z:1});
    d.sim(30, () => { top = Math.max(top, me.y - burj.base); me.yaw = d.cam.yaw = g.wayTo(burj).yaw; if (me.v < 300) me.v = 300; return top < 700; }); check(top > 700, 'up the Burj Khalifa: ' + top.toFixed(0) + ' m');

    // Under the Eiffel Tower on foot, not into it. Under the Golden Gate by sea, and along the top.
    const eiffel = OL.wonders.find(w => w.name === 'Eiffel Tower'), bridge = OL.wonders.find(w => w.name === 'Golden Gate Bridge');
    stand(eiffel.lat - 0.0009, eiffel.lon, 0, 30); let high = 0; drive({z:1}); d.sim(24, () => { me.v = 30; high = Math.max(high, me.y - eiffel.base); return true; }); check(g.lat > eiffel.lat + 0.0005 && high < 4, 'walks through the arches: ' + high.toFixed(1));
    stand(bridge.lat, bridge.lon - 0.004, -Math.PI / 2, 300); d.sim(8, () => { me.v = 300; return true; }); check(g.lon > bridge.lon + 0.002 && me.y < 30, 'under the bridge: ' + me.y.toFixed(1));
    const deck = g.viewOf(bridge); stand(deck.lat, deck.lon, bridge.yaw, 200); let low = 1e9; d.sim(30, () => { me.v = 250; if (!me.air) low = Math.min(low, me.y); return true; }); check(low > 69, 'along the deck: ' + low.toFixed(1));

    // Kinetic Island is where the real map has nothing, and running onto it brings you home.
    check(g.debug.height(0.03, 0, []) < -1000 && g.debug.height(0, 0, g.tops) > 3, 'an island in the Atlantic');
    stand(0.012, -0.045, -Math.PI / 2, 400); d.sim(40, () => { me.v = 400; return d.land.id === 'globe'; }); check(d.land.id === 'earth' && Math.abs(d.land.wrap(me.x)) < 2400 && !me.trip, 'home by running'); d.sim(0.5); check(Number.isFinite(me.y) && d.state().place !== 'Kinetic Island', 'home is home');

    // How much has been seen: a full loop at speed adds a wide band, and it survives saving.
    g.clearSeen(); stand(0, 40, 0.6, 5e7); drive({z:1}); d.sim(4); const share = g.seenShare; let sum = 0; for (let j = 0; j < 180; j++) for (let i = 0; i < 360; i++) if (g.seen[j * 360 + i]) sum += (Math.sin((90 - j) * Math.PI / 180) - Math.sin((89 - j) * Math.PI / 180)) / 720;
    check(share > 0.05 && share < 0.6 && Math.abs(share - sum) < 1e-9, 'share seen ' + share); const text = g.saveSeen(); g.clearSeen(); g.loadSeen(text); check(Math.abs(g.seenShare - share) < 1e-9, 'saved'); g.loadSeen('broken'); g.loadSeen(null); check(Math.abs(g.seenShare - share) < 1e-9, 'a damaged save changes nothing');

    // The Sun and seasons never race past a comfortable speed, whatever the clocks say.
    stand(20, 0, 0, OL.logic.LIGHT * 0.9999999); drive({z:1, go:true}); let jump = 0, was = g.sunLon; d.sim(2, () => { let a = Math.abs(g.sunLon - was); a = Math.min(a, 360 - a); jump = Math.max(jump, a); was = g.sunLon; return true; }); check(jump < 1.1, 'the Sun moves ' + jump.toFixed(2) + ' degrees a frame');
    d.step(1 / 60); const broken = d.fx.r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable); check(!broken.length, broken.length + ' broken shaders');
  });
});
