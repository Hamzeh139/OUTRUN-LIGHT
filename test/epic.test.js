// OUTRUN_BROWSER=/path/to/chromium node --test test/epic.test.js
// The big moments: every barrier strikes once, the light barrier stays free, hard landings leave a crater you can stand in.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-epic-'));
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
  d.land.globe.load().then(() => exercise(d, (good, message) => { if (!good) failures.push(message); })).catch(e => failures.push(e.stack || e.message)).then(() => {
    const output = document.createElement('output');
    output.id = 'results';
    output.textContent = failures.join(' | ') || 'ok';
    document.body.appendChild(output);
  });
}

test('barriers build, strike once, and never take over', options, () => {
  runPage((d, check) => {
    const me = d.me, E = d.epic, C = OL.logic.LIGHT, sent = [], event = OL.audio.event; OL.audio.event = function (n, x) { sent.push([n, x || {}]); return event.apply(this, arguments); };
    const drive = keys => d.bot(i => Object.assign(i, {x:0, z:1, go:false, focus:false, brake:false, jumpHeld:false}, keys)), hits = id => sent.filter(s => /arrier$/.test(s[0]) && s[1].phase === 'hit' && s[1].id === id).length;
    d.start();
    for (const b of E.bars) {
      const at = b.at(d.land.def); E.stopAll(); sent.length = 0; drive({go:true}); d.put(30, 62, -1.25, at * (b.from + 1) / 2); d.sim(0.2);
      check(E.b > 0.05, b.id + ' builds');
      drive({}); d.sim(0.8); check(E.b < 0.05, b.id + ' lets go when you ease off: ' + E.b);
      drive({go:true}); let least = 1e9, n = 0; while (!hits(b.id) && n++ < 1200) { const x = me.x, z = me.z; d.sim(1 / 60); least = Math.min(least, Math.hypot(d.land.wrap(me.x - x), d.land.wrap(me.z - z))); }
      check(hits(b.id) === 1, b.id + ' strikes'); check(me.v >= at && least >= 0 && !me.lb && !me.trip, b.id + ' leaves you running');
      drive({brake:true}); d.sim(0.4); check(me.v < at * 1.05, b.id + ': the brakes work during the moment, ' + me.v / at); d.sim(4);
      check(E.time() === 1 && !E.hush, b.id + ': time is running again');
      drive({go:true}); n = 0; while (hits(b.id) < 2 && n++ < 1500) d.sim(1 / 60); check(sent.filter(s => s[1].phase === 'hit' && s[1].id === b.id).every((s, i) => i ? s[1].k < 1 : s[1].k === 1), b.id + ': soon after, only a small one');
    }
    // Being put somewhere else in the middle of a hush never leaves time stuck
    d.put(30, 62, -1.25, 1234); d.sim(0.1); d.put(30, 62, 0, 0); drive({}); d.sim(0.5); check(E.time() === 1 && Number.isFinite(me.v), 'time is never stuck');

    // Light, on every world: 99.99%, hold jump, free
    for (const world of ['earth', 'moon', 'mars', 'globe']) {
      if (d.land.id !== world) d.land.travel(world); if (world === 'globe') { const g = d.land.globe; g.ax = me.x; g.az = me.z; g.setAt(20, 10); }
      drive({go:true, jumpHeld:true}); d.put(0, 30, 0, C * 0.99995); d.sim(9); check(me.beyond && !me.trip && Number.isFinite(me.y), 'light breaks on ' + world + ': ' + JSON.stringify(d.state()));
      drive({brake:true}); d.sim(14); check(!me.beyond && !d.epic.charge, 'and lets go again on ' + world); d.epic.stopAll();
    }
  });
});

test('hard landings leave a real crater, and never trap anyone', options, () => {
  runPage((d, check) => {
    const me = d.me, E = d.epic, L = d.land, hit = {}, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    const fall = (x, z, h, slam) => { drive({}); d.put(x, z, 0, 0); me.y += h; me.air = true; me.vy = slam ? -60 : 0; me.slam = !!slam; let n = 0; while (me.air && n++ < 1500) d.sim(1 / 60); };
    d.start(); const flat = L.ground(60, 40); fall(60, 40, 3); check(!E.pits.some(p => p.on), 'a small hop leaves nothing');
    fall(60, 40, 400); const pit = E.pits.find(p => p.on); check(pit && pit.r > 8, 'falling from 400 m leaves a crater'); d.sim(0.2);
    check(me.y < flat - 1 && Math.abs(me.y - L.ground(me.x, me.z)) < 0.2, 'and you stand in it: ' + (me.y - flat).toFixed(1));
    drive({z:1}); d.sim(24); check(Math.hypot(L.wrap(me.x - 60), L.wrap(me.z - 40)) > pit.r * 1.2 && Math.abs(me.y - L.ground(me.x, me.z)) < 0.2, 'and you can walk out');
    // On a roof nothing is dug, and you stay on the roof
    const block = L.bh.findIndex(h => h > 60 && h < 120), x = (block % 128 + 0.5) * 64, z = (Math.floor(block / 128) + 0.5) * 64, roof = L.probe(x, z, {}, false).g; E.clearPits(); d.put(x, z, 0, 0); me.y = roof + 300; me.air = true; me.vy = 0; let n = 0; while (me.air && n++ < 1500) d.sim(1 / 60); d.sim(0.3);
    check(Math.abs(me.y - roof) < 0.5 && !E.pits.some(p => p.on), 'a roof holds: ' + (me.y - roof).toFixed(2));
    // Pits go when you leave the world
    fall(60, 40, 300); check(E.pits.some(p => p.on), 'a crater'); drive({go:true, jumpHeld:true}); d.put(30, 62, 0, 50000); d.sim(1.8); drive({}); d.sim(13); check(L.id === 'moon' && Number.isFinite(me.y), 'on the Moon'); L.probe(me.x, me.z, hit, false); check(hit.kind === 0 && !me.inside, 'on open ground');
    d.step(1 / 60); const broken = d.fx.r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable); check(!broken.length, broken.length + ' broken shaders');
  });
});

test('the falling star: smashed with the ordinary controls, ignored without harm, and back again later', options, () => {
  runPage((d, check) => {
    const me = d.me, S = d.epic.star, L = d.land, key = (code, type = 'keydown') => document.getElementById('view').dispatchEvent(new KeyboardEvent(type, {code, bubbles:true, cancelable:true}));
    const press = (code, sec) => { key(code); d.sim(sec); key(code, 'keyup'); }, until = (f, sec) => { let n = 0; while (!f() && n++ < sec * 60) d.sim(1 / 60); return f(); };
    d.start();
    // It comes by itself, but not at once and not in the way
    check(!S.phase && S.next > 60, 'no star in the first minute'); me.t = 100; S.next = 0.5; d.sim(1); check(S.phase === 'far', 'it turns up by itself');
    // Ignored: it breaks up high above, nothing is lost, and another one is coming
    until(() => S.phase === 'near', 60); const y0 = me.y, feats = JSON.stringify(d.play.save.feats); check(S.phase === 'near', 'it comes close'); until(() => S.phase === 'shower', 80); check(S.phase === 'shower' && S.y > 500, 'it breaks up high above: ' + S.y);
    d.sim(24); check(!S.phase && S.next > 200 && S.next < 1200, 'another one is coming, not soon: ' + S.next); check(Math.abs(me.y - y0) < 0.01 && JSON.stringify(d.play.save.feats) === feats && !E_pits(d), 'nothing happened to you');
    // Called from the menu, then smashed with W, Shift and two presses of Space
    document.getElementById('pauseBtn').click(); [...document.querySelectorAll('#tabs button')].find(b => b.textContent === 'Feats').click(); const call = [...document.querySelectorAll('#panel button')].find(b => b.textContent === 'Call it down'); check(!!call, 'a button in the menu'); call.click(); check(d.state().mode === 'run' && S.phase === 'far', 'the button calls one');
    until(() => S.phase === 'near', 30); const turn = () => { let a = Math.atan2(-S.x, -S.z); d.cam.yaw = a; };
    turn(); key('KeyW'); key('ShiftLeft'); let secs = 0; while (me.v < S.need && secs++ < 40 * 60) { turn(); d.sim(1 / 60); } check(secs / 60 < 20, 'a new runner is fast enough in ' + (secs / 60).toFixed(1) + ' s');
    check(S.advice() !== '', 'the game says what to do: ' + S.advice()); until(() => { turn(); return S.flat < S.reach() && !me.air; }, 20);
    press('Space', 0.1); d.sim(0.12); check(me.air && !me.star, 'one jump is only a jump'); press('Space', 0.05); check(me.star && S.phase === 'fly', 'the second takes you up: ' + S.phase + ' ' + Math.round(S.flat) + ' of ' + Math.round(S.reach())); key('ShiftLeft', 'keyup');
    // Braking lets go
    key('KeyS'); d.sim(0.05); check(!me.star && S.phase === 'near', 'braking lets go'); key('KeyS', 'keyup'); key('ShiftLeft'); until(() => { turn(); return !me.air && me.v > S.need + 20 && S.flat < S.reach(); }, 20); press('Space', 0.1); d.sim(0.12); press('Space', 0.05); check(me.star, 'and you can try again'); key('ShiftLeft', 'keyup');
    check(until(() => S.phase === 'burst', 20), 'smashed: ' + S.phase); check(d.play.save.feats.star === 1, 'a feat'); d.play.wear('meteor'); check(d.play.save.look === 'meteor', 'and a new look');
    check(!me.star && me.air && Number.isFinite(me.y), 'you have the controls back'); key('KeyW', 'keyup'); until(() => !me.air, 40); check(!me.air && !me.inside, 'down again'); check(until(() => !S.phase, 30) && S.next > 300, 'and the next one takes its time');
    // Leaving the island ends it quietly
    S.call(true); d.sim(3); L.travel('moon'); d.sim(0.2); check(!S.phase && !L.mood.turn, 'no star over the Moon'); L.travel('earth');
    d.step(1 / 60); const broken = d.fx.r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable); check(!broken.length, broken.length + ' broken shaders');
    function E_pits(d) { return d.epic.pits.some(p => p.on); }
  });
});

test('the falling star: a wall between the two jumps does not cost you the catch', options, () => {
  runPage((d, check) => {
    const me = d.me, S = d.epic.star, until = (f, sec) => { let n = 0; while (!f() && n++ < sec * 60) d.sim(1 / 60); return f(); }, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    d.start(); drive({}); d.put(64, -900, 0, 0); S.call(true); check(until(() => S.phase === 'near', 40), 'it comes close');
    // hop: up the wall after a jump, or straight from the street. The star is held within reach, so that only the wall matters
    for (const hop of [true, false]) { S.phase = 'near'; d.put(56, -930, Math.PI / 2, 1100); const reach = S.reach; S.reach = () => 1e9; drive({z:1, go:true}); if (hop) { d.inp.jump = 0.14; } check(until(() => me.climb, 3), 'on the wall, jumped: ' + hop + ', ' + d.mo.state()); check(!!me.hop === hop, 'it knows whether you jumped: ' + me.hop); d.inp.jump = 0.14; d.sim(0.05); check(!!me.star === hop, hop ? 'caught from the wall' : 'the first jump is only a kick'); if (!hop) { until(() => me.airT > 0.12, 1); d.inp.jump = 0.14; d.sim(0.05); check(me.star, 'and the second one catches it'); } drive({brake:true}); d.sim(0.1); check(!me.star, 'let go'); drive({}); S.reach = reach; }
  });
});

test('the ages: right things at the right dates, today is one step away, and light at the end begins again', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, g = L.globe, A = g.age, C = OL.logic.LIGHT, Y = OL.time.YEAR, hit = {}, sky = L.skU, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    const stand = (lat, lon, years, v) => { if (L.id !== 'globe') L.travel('globe'); me.trip = null; me.lb = 0; me.ahead = years * Y; g.ax = me.x; g.az = me.z; d.epic.ages.frame(0, 0); g.setAt(lat, lon); me.y = 1e6; d.put(me.x, me.z, 0, v || 0); d.sim(0.5); };
    d.start(); drive({});
    // Nothing old about Kinetic Island, whatever the clock says
    me.ahead = 1e13 * Y; d.sim(0.2); check(L.id === 'earth' && L.age.k === 0 && sky.uDead.value === 0 && d.epic.ages.time() === 1, 'the island stays in the present'); check(d.play.save.notes.age1b === undefined, 'no pages from there');
    // Today
    stand(40.75, -73.98, 0); check(A.sea === 0 && A.tall === 1 && !A.ruin && !A.bake && L.age.k < 0.01, 'today is today'); const block = () => { for (let i = 0; i < g.city.n; i++) for (let j = 0; j < g.city.n; j++) { const b = g._block(i, j); if (b) return b.h; } return 0; }, count = () => { let n = 0, h = 0; for (let i = 0; i < g.city.n; i++) for (let j = 0; j < g.city.n; j++) { const b = g._block(i, j); if (b) { n++; h += b.h; } } return [n, h]; }, now = count();
    // 200 years: taller. 10,000: fallen, with trees in the streets. A million: nothing left
    stand(40.75, -73.98, 220); const tall = count(); check(tall[0] === now[0] && tall[1] > now[1] * 1.7, 'towers climb'); check(d.play.save.notes.age200 !== undefined, 'its page');
    stand(40.75, -73.98, 1.1e4); const old = count(); check(old[0] < now[0] && old[1] < now[1] * 0.45 && old[0] > 10, 'towns crumble: ' + old + ' of ' + now); check(d.land.sets.reduce((n, s) => n + (s ? s.count : 0), 0) > 60, 'trees in the streets'); stand(40.75, -73.98, 1e6); check(count()[0] === 0, 'nothing stands after a million years');
    // A quarter of a billion years: still seas. 1.5 billion: the real sea floor is dry land
    stand(35, -40, 2.5e8); d.land.probe(me.x, me.z, hit, false); check(A.sea === 0 && hit.g < 0, 'the Atlantic is still there');
    const deep = g.debug.height(35, -40, g.localTops); stand(35, -40, 1.5e9); check(A.sea < -11000 && !me.water && !me.inside && Math.abs(me.y - (deep - A.sea)) < 60, 'standing on the floor of the Atlantic: ' + me.y + ' against ' + (deep - A.sea)); const x0 = g.lat; drive({z:1, go:true}); d.sim(9); check(Math.abs(g.lat - x0) > 0.002 && !me.water && Number.isFinite(me.y), 'and running there'); drive({});
    stand(11.35, 142.2, 1.5e9); check(!me.water && me.y < 2500 && me.y >= 0, 'down in the Mariana Trench: ' + me.y); check(d.state().place.startsWith('Floor of the'), d.state().place);
    // The red Sun, the ember, the end
    stand(20, 10, 7.4e9); check(sky.uSunS.value.x > 0.9 && A.hot > 0.9, 'the Sun fills the sky'); stand(20, 10, 1e11); check(sky.uSunS.value.x < 0.02 && !A.hot && sky.uDead.value === 0, 'an ember, and stars'); stand(20, 10, 5e13); check(sky.uDead.value > 0.5 && sky.uDead.value < 1, 'stars going out'); stand(20, 10, 1.2e14); check(sky.uDead.value >= 1 && A.end > 0.9, 'all dark');
    // Slow down and it stays
    const when = me.ahead; drive({z:1}); d.sim(5); check(me.ahead - when < 1, 'an age stays while you walk through it');
    // Today is one step away, from the menu, even from the bottom of the sea
    stand(11.35, 142.2, 2e9); document.getElementById('pauseBtn').click(); document.getElementById('tab-travel').click(); const back = [...document.querySelectorAll('#panel button')].find(b => b.textContent === 'Back to today'); check(!!back, 'a way back in the menu'); back.click(); drive({}); d.sim(1);
    check(me.ahead < 60 && A.sea === 0 && d.state().mode === 'run', 'today again'); check(me.y > -1.5 && me.y < 2 && Number.isFinite(d.cam.y), 'afloat, not drowned: ' + me.y); drive({z:1, go:true}); d.sim(6); check(me.v > 50 && Number.isFinite(me.x), 'and free to run');
    // The clock runs slower where there is most to see, but both clocks together
    stand(10, 10, 0, C * 0.9); me.eta = 34; me.v = OL.time.speed(34); me.vSet = me.v; me.factor = OL.time.factor(34); me.ahead = 1e9 * Y; const own = me.own, a0 = me.ahead; check(d.epic.ages.time() < 0.6, 'a slower moment'); drive({z:1}); d.sim(0.5); const share = (me.ahead - a0) / ((me.own - own) * OL.time.gain(34)); check(share > 0.9 && share < 1.1 && me.own - own < 0.35, 'both clocks agree: ' + share);
    // Breaking light at the very end begins the world again. A moment earlier it does what it always does
    stand(10, 10, 0, C * 0.99995); me.ahead = 1e12 * Y; drive({z:1, go:true, jumpHeld:true}); d.sim(8); check(me.beyond && !d.play.save.feats.dawn, 'before the end: beyond light, as always'); drive({brake:true}); d.sim(14);
    drive({z:1, go:true}); stand(10, 10, 0, C * 0.99995); me.ahead = 3e14 * Y; drive({z:1, go:true, jumpHeld:true}); let n = 0; while (d.epic.ages.born < 0 && n++ < 600) d.sim(1 / 60); check(d.epic.ages.born >= 0 && !me.beyond, 'light at the end of everything'); drive({z:1, go:true}); d.sim(2.5); check(me.ahead < 60 && d.play.save.feats.dawn === 1 && d.play.save.feats.light === 1, 'the world begins again'); drive({z:1}); d.sim(8);
    check(d.epic.ages.born < 0 && A.sea === 0 && !A.end && sky.uDead.value <= 0 && L.age.k < 0.01 && Number.isFinite(me.y) && !me.lb, 'and it is today'); d.play.wear('dawn'); check(d.play.save.look === 'dawn', 'a look for it');
    drive({brake:true}); d.sim(12); L.travel('mars'); d.sim(0.2); check(L.age.k === 0 && sky.uDead.value === 0, 'Mars does not change');
    L.travel('globe'); d.step(1 / 60); const broken = d.fx.r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable); check(!broken.length, broken.length + ' broken shaders');
  });
});

test('progress saved before this update still loads', options, () => {
  runPage((d, check) => {
    const s = d.play.save; check(s.shards.length === 2 && s.feats.boom === 1 && s.feats.moon === 1 && s.times.downtown === 14.2 && s.count.lumber === 7 && s.look === 'lunar', 'kept: ' + JSON.stringify(s)); check(s.opt.look === 1.4 && s.opt.invert === true, 'options kept'); check(s.opt.cine === true, 'the new switch starts on'); check(s.notes.sound === 1235 && s.sights['Petra'] === 1, 'notebook and landmarks kept');
    d.start(); document.getElementById('pauseBtn').click(); document.getElementById('tab-options').click(); const sw = [...document.querySelectorAll('#panel [role=switch]')].find(b => b.getAttribute('aria-label') === 'Cinematic camera'); check(!!sw && sw.getAttribute('aria-checked') === 'true', 'the switch is there'); sw.click(); check(d.play.save.opt.cine === false && !d.epic.cine(), 'and turns off');
    document.getElementById('resumeBtn').click(); d.bot(i => Object.assign(i, {x:0, z:1, go:true, jumpHeld:false})); d.put(30, 62, -1.25, 1100); let far = 0; d.sim(4, () => { far = Math.max(far, d.epic.w); return true; }); check(far === 0, 'no camera moves with it off');
  }, {shards:['earth0', 'moon3'], feats:{boom:1, moon:1}, times:{downtown:14.2}, count:{lumber:7}, look:'lunar', opt:{look:1.4, invert:true}, seen:{moon:1}, sights:{Petra:1}, notes:{sound:1235}});
});

test('the marks you leave: walls of water, a ring round the planet, lights at night', options, () => {
  runPage((d, check) => {
    const me = d.me, M = d.epic.marks, L = d.land, g = L.globe, drive = keys => d.bot(i => Object.assign(i, {x:0, z:1, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    d.start(); drive({}); d.put(60, 180, 0, 900); d.sim(0.5); check(!M.sea.m.visible, 'no water on land');
    d.put(-2950, 1500, 0.05, 200); d.sim(1); const low = M.sea.H; check(me.water && M.sea.m.visible && M.sea.k > 0.9, 'walls on water'); d.put(-2950, 1500, 0.05, 3000); d.sim(1); check(M.sea.H > low * 2, 'taller with speed: ' + low.toFixed(1) + ' to ' + M.sea.H.toFixed(1)); d.put(60, 180, 0, 0); d.sim(3.5); check(!M.sea.m.visible, 'and they fall');
    L.travel('globe'); g.ax = me.x; g.az = me.z; g.setAt(10, 20); g.S = 1e5; d.put(me.x, me.z, 0.7, 4e8); d.sim(4, () => { me.v = 4e8; return true; }); const R = M.ring(); check(R.laps > 1.5 && R.m.visible, 'round the world ' + R.laps.toFixed(1) + ' times, and it stays');
    const P = R.g.attributes.position.array, Z = R.g.attributes.aT.array; let bad = 0, n = 0; for (let i = 0; i < P.length; i += 3) if (Z[i + 2] > 0) { n++; const r = Math.hypot(P[i], P[i + 1], P[i + 2]) / 6371000; if (!(r > 1.002 && r < 1.007)) bad++; } check(n > 400 && !bad, n + ' points, ' + bad + ' out of place');
    drive({brake:true}); d.sim(12); check(me.v < 60 && R.m.visible, 'still there once you stand still'); d.sim(1, () => { d.fx.t += 5; return true; }); check(!R.m.visible, 'gone after some minutes');
    L.travel('earth'); drive({}); L.phase = 0.5; d.put(0, -500, 0, 700); d.sim(2, () => { me.v = 700; return true; }); check(L.U.uRip.value.y > 0.4, 'lights ripple'); d.put(0, -500, 0, 0); d.sim(4); check(L.U.uRip.value.y < 0.01, 'and settle');
    d.step(1 / 60); const broken = d.fx.r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable); check(!broken.length, broken.length + ' broken shaders');
  });
});

test('never more than three flashes a second, and none at all with reduced effects', options, () => {
  runPage((d, check) => {
    const me = d.me, E = d.epic, C = OL.logic.LIGHT, drive = keys => d.bot(i => Object.assign(i, {x:0, z:1, go:true, focus:false, brake:false, jumpHeld:false}, keys)); let t = 0, was = 0, wasLand = 0, seen = [], most = 0, brightest = 0;
    const watch = sec => d.sim(sec, () => { t += 1 / 60; const f = d.fx.pU.uFlash.value; brightest = Math.max(brightest, f); if (f > was + 0.08) seen.push(t); was = f; seen = seen.filter(x => x > t - 1); most = Math.max(most, seen.length); return true; });
    const everything = () => {
      for (const b of E.bars) { b.last = -99; d.put(30, 62, -1.25, b.at(d.land.def) * 0.9); watch(5); } drive({jumpHeld:true}); d.put(30, 62, -1.25, C * 0.99995); watch(12); drive({brake:true}); watch(10); drive({go:false});
      if (d.land.id !== 'earth') d.land.travel('earth');                 // orbit speed opened the island onto the whole Earth
      d.put(60, 40, 0, 0); me.y += 400; me.air = true; watch(12); E.star.stop(); E.star.call(true); watch(14); E.star.t = 50; d.put(60, 40, 0, 700); me.v = 700; for (let i = 0; i < 2; i++) { d.inp.jump = 0.14; watch(0.2); } watch(22);
    };
    d.start(); drive({}); everything(); check(d.play.save.feats.star === 1, 'the star was part of it'); check(brightest > 0.3 && most <= 3, 'at most three: ' + most + ', brightest ' + brightest.toFixed(2));
    document.getElementById('pauseBtn').click(); document.getElementById('tab-options').click(); [...document.querySelectorAll('#panel [role=switch]')].find(b => b.getAttribute('aria-label') === 'Reduce effects').click(); document.getElementById('resumeBtn').click();
    brightest = 0; let shake = 0, moved = 0; const w = d.sim; d.sim = (sec, each) => w.call(d, sec, () => { moved = Math.max(moved, E.w); return each ? each() : true; }); drive({}); everything(); d.sim = w; check(brightest === 0, 'no flashes at all: ' + brightest); check(moved === 0, 'no camera moves: ' + moved);
  });
});
