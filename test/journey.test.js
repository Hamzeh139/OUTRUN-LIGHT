// OUTRUN_BROWSER=/path/to/chromium node --test test/journey.test.js
// One long run: the island opens onto the whole Earth, the road between worlds is yours to run, and the story follows along without ever getting in the way.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-journey-'));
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


test('at orbit speed the island turns out to be part of the whole Earth', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)); d.start();
    // Speeds set from outside never open it, and neither does running below orbit
    d.put(30, 1500, 0, 35000); drive({z:1}); d.sim(1); check(L.id === 'earth', 'only by crossing it'); d.put(30, 1500, 0, 9000); drive({z:1, go:true}); d.sim(1); check(L.id === 'earth', 'not before');
    d.put(300, -400, 0, 26500); drive({z:1, go:true}); let n = 0, y = 0, v = 0; while (L.id === 'earth' && n++ < 300) { v = me.v; d.sim(1 / 60); }
    const g = L.globe; check(L.id === 'globe' && !me.trip, 'it opens'); check(me.v >= v && me.v > 28000, 'without losing any speed: ' + me.v); check(Math.abs(g.lat) < 0.2 && Math.abs(g.lon) < 0.2, 'in the same place: ' + g.lat + ' ' + g.lon); check(d.play.save.saga.world === 1, 'and it is remembered');
    let high = 0; d.sim(1.5, () => { high = Math.max(high, Math.abs(me.y)); return true; }); check(L.id === 'globe' && Number.isFinite(me.y) && high < 400, 'on the ground: ' + high); check(g.S > 1 && Number.isFinite(d.cam.y), 'and it shrinks');
    // Home again: stand on the island and everything that lives there is back
    drive({}); g.ax = me.x; g.az = me.z; g.setAt(0, 0); d.put(me.x, me.z, 0, 20); d.sim(0.5); check(L.id === 'earth', 'and back again');
    // Holding jump still wins, and breaking light is untouched
    d.put(30, 62, 0, OL.logic.LIGHT * 0.99995); drive({z:1, go:true, jumpHeld:true}); n = 0; while (!me.beyond && n++ < 900) d.sim(1 / 60); check(me.beyond && L.id === 'earth', 'light breaks on the island as before');
  });
});

test('the road between worlds: steering, jumping, light to catch, and landing on your feet', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, K = d.trek, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)); d.start();
    const trip = (from, to, keys, each) => { me.trip = null; L.travel(from); d.put(0, 0, 0, 0); drive({}); d.depart(to, null, true); let n = 0; while (me.trip && n++ < 1200) { if (me.trip.space && !me.trip.there) { drive(keys || {}); if (each) each(); } d.sim(1 / 60); } drive({}); return n / 60; };
    // Alone, it always ends, on its own
    const idle = trip('earth', 'moon'); check(L.id === 'moon' && !me.trip && !me.air && me.v < 50, 'hands off: ' + idle); check(idle > 7.5 && idle < 13, 'not too long: ' + idle);
    const fast = trip('moon', 'mars', {go:true}); check(L.id === 'mars' && fast < idle - 0.8, 'accelerating gets you there sooner: ' + fast);
    let most = 0, high = 0; trip('mars', 'well', {x:1}, () => { most = Math.max(most, Math.abs(K.x)); if (K.s > 0.3 && K.s < 0.32) d.inp.jump = 0.15; high = Math.max(high, K.h); }); check(L.id === 'well' && !me.trip, 'to the Well'); check(most > 6 && most < 20, 'steering stays on the road: ' + most); check(high > 1, 'and you can jump: ' + high);
    // Coming down running, you are still running
    trip('earth', 'moon', {go:true}); me.trip = null; L.travel('earth'); d.put(0, 0, 0, 0); drive({z:1, go:true}); d.depart('moon', null, true); let n = 0; while (me.trip && n++ < 1200) d.sim(1 / 60); check(me.v > 500 && !me.air, 'landing at a run: ' + me.v);
    // The menu takes the short way, and nothing is left behind in the sky
    drive({}); d.sim(1); d.depart('mars'); d.sim(3.7); check(L.id === 'mars' && !me.trip && !K.on && !K.root.visible, 'the short way');
    d.fx.reduce = true; d.step(1 / 60); const broken = d.fx.r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable); check(!broken.length, broken.length + ' broken shaders');
  }, {seen:{moon:1, mars:1, well:1}});
});

test('the story follows what you do, in any order, can be put away, and ends at home', options, () => {
  runPage((d, check) => {
    const me = d.me, G = d.saga, save = d.play.save, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), line = () => document.getElementById('saga').hidden ? '' : document.getElementById('sagaDo').textContent; d.start(); drive({});
    d.sim(2); check(G.count() === 0 && G.now().id === 'run' && line() === 'Follow the light', 'the first line: ' + line()); check(G.shown > 0.9 && Math.hypot(G.x, G.z) > 3 && Math.hypot(G.x, G.z) < 14, 'someone is there: ' + G.x + ' ' + G.z);
    d.put(30, 62, 0, 150); drive({z:1}); d.sim(1); check(G.now().id === 'sound' && save.saga.run === 1, 'then'); const ahead = -Math.sin(me.yaw) * G.x - Math.cos(me.yaw) * G.z; check(ahead > 5 && ahead < 40, 'it leads: ' + ahead);
    // Out of order: Mars first. The next line is what lies beyond it, and only later what was passed
    save.seen.moon = save.seen.mars = 1; d.sim(0.2); check(G.now().id === 'well', 'further on: ' + G.now().id); ['fallin', 'light', 'dawn'].forEach(k => save.feats[k] = 1); save.seen.well = 1; d.sim(0.2); check(G.now().id === 'sound', 'then what you ran past: ' + G.now().id);
    // Put away: nothing on the screen, nothing on the road, and it still remembers
    save.opt.guide = false; d.sim(1.5); check(line() === '' && G.shown < 0.02, 'put away'); save.opt.guide = true;
    // The end, on foot on the island
    d.put(30, 62, 0, 0); drive({}); me.t = 60; d.sim(8); check(save.saga.home === 1 && G.over() && line() === '', 'home'); d.sim(4); check(G.shown < 0.02 && [me.x, me.y, me.z].every(Number.isFinite), 'and only one of you');
    d.play.flush(); const kept = JSON.parse(localStorage.getItem('outrunlight.v2')); check(kept.saga.home === 1 && kept.saga.run === 1 && kept.opt.guide === true, 'saved');
  });
});

test('a save from before the story still loads, and gets credit for what it holds', options, () => {
  runPage((d, check) => {
    const save = d.play.save; d.start(); d.sim(0.5); check(save.shards.length === 3 && save.feats.boom === 1 && save.opt.guide === true && save.saga.run === undefined, 'as it was'); check(d.saga.count() === 3, 'sound, Moon and Mars: ' + d.saga.count());
  }, {shards:['earth0', 'earth1', 'moon2'], feats:{boom:1}, seen:{earth:1, moon:1, mars:1}, saga:'broken'});
});
