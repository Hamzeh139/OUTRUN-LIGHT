// OUTRUN_BROWSER=/path/to/chromium node --test test/well.test.js
// The black hole: its numbers, its pull, its clock, the light ring, and the way through.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const browser = process.env.OUTRUN_BROWSER, root = path.resolve(__dirname, '..');
const options = {skip: browser ? false : 'Set OUTRUN_BROWSER to a Chromium executable'};

function runPage(exercise, save) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-well-'));
  try {
    for (const sub of ['js', 'css', 'data']) fs.cpSync(path.join(root, sub), path.join(dir, sub), {recursive:true});
    const page = path.join(dir, 'index.html'), seed = '<script>try { localStorage.setItem("outrunlight.v2", ' + JSON.stringify(JSON.stringify(save || {})) + '); } catch (e) {}</script>';
    fs.writeFileSync(page, fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('<body>', () => '<body>' + seed).replace('</body>', () => '<script>(' + checks + ')(' + exercise + ')</script></body>'));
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
  d.land.globe.load().then(() => OL.past.load()).then(() => exercise(d, (good, message) => { if (!good) failures.push(message); })).catch(e => failures.push(e.stack || e.message)).then(() => {
    const output = document.createElement('output');
    output.id = 'results';
    output.textContent = failures.join(' | ') || 'ok';
    document.body.appendChild(output);
  });
}

test('the Well: numbers, pull, orbits, the clock at the edge and the light ring', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, W = d.epic.well, H = OL.hole, C = OL.logic.LIGHT, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), near = (a, b, k) => Math.abs(a / b - 1) < (k || 1e-3);
    // The textbook: sqrt(1 - 1/r), and a circle needs half of light speed at 3 and all of it at 1.5
    check(near(H.slow(1 + 1 / 99), 10) && near(H.slow(1.5), Math.sqrt(3)) && near(H.slow(1e9), 1) && H.slow(1) === Infinity, 'clocks'); check(near(H.circle(3), 0.5) && near(H.circle(1.5), 1) && near(H.circle(9), 0.25), 'circles');
    // Leap from Mars, as from every other world
    d.start(); L.travel('mars'); d.play.save.seen.mars = 1; drive({z:1, go:true}); d.put(0, 30, 0, 20000); drive({z:1, go:true, jumpHeld:true}); let n = 0; while (!me.trip && n++ < 300) d.sim(1 / 60); check(me.trip && me.trip.to === 'well', 'the way there'); drive({}); d.sim(13); check(L.id === 'well' && !me.trip && W.r > 7 && me.y === 4, 'arrived ' + W.r); check(d.play.save.seen.well === 1 && d.play.save.feats.well === 1 && d.play.save.notes.well !== undefined, 'remembered');
    const put = (r, yaw, share) => { d.put(me.x, me.z, yaw, C * share); W.put(r, 0); d.cam.look = 0; };
    // Stand still and you are drawn in, faster the closer you are. Hold the brake and you stay. Run and you get away
    drive({}); put(6.8, 0, 0); d.sim(3); check(Math.abs(W.r - 6.8) < 0.01, 'far out you can stand'); put(3, 0, 0); d.sim(3); const slowly = 3 - W.r; put(1.6, 0, 0); d.sim(3); check(slowly > 0.005 && 1.6 - W.r > slowly * 2, 'drawn in: ' + slowly + ' ' + (1.6 - W.r)); drive({brake:true}); put(1.02, 0, 0); d.sim(8); check(near(W.r, 1.02, 1e-6) && !W.fall, 'holding on: ' + W.r); drive({z:1, go:true}); put(1.05, Math.PI, 0); d.sim(7); check(W.r > 1.3 && !W.fall, 'and running out: ' + W.r);
    // The right speed goes round without steering. Too fast flies off
    for (const r of [5, 3, 2]) { drive({z:1}); put(r, -Math.PI / 2, H.circle(r)); let turn = 0, a = Math.atan2(W.x, W.z); for (let i = 0; i < 300; i++) { d.sim(1 / 60); const b = Math.atan2(W.x, W.z); let t = b - a; t -= 2 * Math.PI * Math.round(t / (2 * Math.PI)); turn += t; a = b; } check(Math.abs(W.r / r - 1) < 0.08 && Math.abs(turn) > 6.3, 'a circle at ' + r + ': ' + W.r + ', turned ' + turn); } drive({z:1}); put(3, -Math.PI / 2, 0.95); d.sim(3); check(W.r > 6, 'too fast: ' + W.r); check(d.play.save.notes.circle !== undefined, 'its page');
    // The world's clock: at 1 + 1/99 it runs ten times as fast
    drive({brake:true}); put(1.01, 0, 0); d.sim(0.1); const a0 = me.ahead, o0 = me.own; d.sim(5); check(near((me.ahead - a0) / (me.own - o0) + 1, 10, 0.02) && near(me.factor, 10, 0.02), 'ten for one: ' + ((me.ahead - a0) / (me.own - o0) + 1)); check(d.play.save.feats.wait === 1, 'a feat'); put(3, 0, 0); d.sim(0.2); check(near(me.factor, H.slow(3), 0.01), 'and hardly at all further out');
    // Your own back
    drive({brake:true}); put(1.5, Math.PI / 2, 0); d.sim(2); d.step(1 / 60); check(W.ring > 0.9 && d.play.save.feats.ring === 1, 'the light ring'); const twins = d.runner.root.parent.parent.children.filter(c => c.isMesh && !c.matrixAutoUpdate && c.visible && c.geometry && c.matrix.elements[13] < 40).length; check(twins > 20, 'you, from behind: ' + twins); put(2.5, 0, 0); d.sim(2); check(W.ring < 0.05, 'only there');
    // Light breaks here as everywhere, with nothing to unlock
    d.play.save.shards.length = 0; drive({z:1, go:true}); put(6, Math.PI, 0.99995); drive({z:1, go:true, jumpHeld:true}); n = 0; while (!me.beyond && n++ < 900) d.sim(1 / 60); check(me.beyond && L.id === 'well', 'breaking light'); drive({brake:true}); d.sim(12); check(!me.beyond && me.v < 1 && Number.isFinite(W.r), 'and stopping');
    d.step(1 / 60); const broken = d.fx.r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable); check(!broken.length, broken.length + ' broken shaders');
  }, {seen:{moon:1, mars:1}});
});

test('over the edge: out at another time, never stuck, and today is always there', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, W = d.epic.well, C = OL.logic.LIGHT, Y = OL.time.YEAR, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), dates = new Set();
    const until = (ok, sec) => { for (let i = 0; i < sec * 60; i++) { if (ok()) return true; d.sim(1 / 60); } return ok(); }; d.start();
    for (let i = 0; i < 5; i++) {
      if (L.id !== 'well') { L.travel('well'); me.trip = null; } drive({z:1, go:i > 1}); d.put(me.x, me.z, 0, i === 3 ? 5e5 : i === 4 ? C * 0.7 : 0); W.put(i === 4 ? 1.6 : 1.04, 0); d.cam.look = 0;
      check(until(() => W.fall, 20), 'falls in, ' + i); check(until(() => !W.fall, 8), 'it takes a few seconds'); check(until(() => L.id === 'globe' && !me.trip, 8), 'and comes out on the Earth'); d.sim(0.5); const y = me.ahead / Y; dates.add(Math.round(y)); check(Math.abs(y) > 100 && W.exits.some(e => Math.abs(e[0] / y - 1) < 0.01), 'at another date: ' + y);
      check([me.x, me.y, me.z, me.v, d.cam.y].every(Number.isFinite) && !me.inside && !me.lb && me.v < 100, 'standing'); drive({z:1, go:true}); const g = L.globe, a = [g.lat, g.lon]; d.sim(4); check(g.lat !== a[0] && me.v > 20, 'and free to run'); drive({brake:true}); d.sim(2);
    }
    check(dates.size > 1, 'not always the same place: ' + [...dates]); check(d.play.save.feats.fallin === 1 && d.play.save.notes.inside !== undefined, 'a feat'); check(!d.play.save.feats.past, 'which is not the same as running back'); d.epic.ages.today(); d.sim(0.5); check(me.ahead < 60 && !OL.past.grid, 'today');
    // Every way out leaves room to run
    for (const e of W.exits) { if (e[0] < -2e6 && !OL.past.ready) continue; me.ahead = e[0] * Y; me.trip = null; if (L.id !== 'globe') L.travel('globe'); drive({}); d.depart('globe', {x:0, z:0, yaw:0, free:true, lat:e[1], lon:e[2], name:''}); d.sim(4.2); drive({z:1, go:true}); const g = L.globe, a = [g.lat, g.lon]; d.sim(3); check(!me.trip && me.v > 20 && Math.hypot(g.lat - a[0], g.lon - a[1]) > 5e-5, 'room to run at ' + e + ': ' + me.v); }
    d.epic.ages.today(); drive({brake:true}); d.sim(1);
    // Leaving the ordinary way leads home
    L.travel('well'); drive({z:1, go:true}); d.put(me.x, me.z, Math.PI, 3.4e8); W.put(7, 0); drive({z:1, go:true, jumpHeld:true}); check(until(() => me.trip, 5) && me.trip.to === 'earth', 'the way home'); drive({}); d.sim(13); check(L.id === 'earth' && !L.well.dome.visible && L.dome.visible && Number.isFinite(me.y), 'Kinetic Island'); d.play.flush(); const kept = JSON.parse(localStorage.getItem('outrunlight.v2')); check(kept.feats.fallin === 1, 'saved');
  }, {seen:{moon:1, mars:1, well:1}});
});
