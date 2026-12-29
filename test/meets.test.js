// OUTRUN_BROWSER=/path/to/chromium node --test test/meets.test.js
// Where the big systems meet: leaving one in the middle, and what must not come along. Every check here was once a bug.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const browser = process.env.OUTRUN_BROWSER, root = process.env.OUTRUN_ROOT || path.resolve(__dirname, '..');
const options = {skip: browser ? false : 'Set OUTRUN_BROWSER to a Chromium executable'};

function runPage(exercise, save) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-meets-'));
  try {
    for (const sub of ['js', 'css', 'data']) fs.cpSync(path.join(root, sub), path.join(dir, sub), {recursive:true});
    const page = path.join(dir, 'index.html'), seed = '<script>try { localStorage.setItem("outrunlight.v2", ' + JSON.stringify(JSON.stringify(save || {})) + '); } catch (e) {}</script>';
    fs.writeFileSync(page, fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('<body>', () => '<body>' + seed).replace('</body>', () => '<script>(' + checks + ')(' + exercise + ')</script></body>'));
    // On a busy computer the page can run out of time before it has an answer: then once more, with a longer allowance. A wrong answer is never tried again.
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


test('leaving in the middle: light, the impact, the Well, the falling star', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, E = d.epic, T = OL.time, C = OL.logic.LIGHT, Y = T.YEAR, IMPACT = 6.6e7, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    const el = id => document.getElementById(id), shards = n => { d.play.save.shards = Array.from({length:n}, (_, i) => 'earth' + i); };
    const press = (tab, text, nth = 0) => { if (d.state().mode !== 'paused') el('pauseBtn').click(); el('tab-' + tab).click(); const b = [...document.querySelectorAll('#panel button')].filter(x => x.textContent === text)[nth]; check(b && !b.disabled, 'button ' + text); if (b) b.click(); };
    const go = (to, at) => { drive({}); d.sim(6); d.depart(to, at); d.sim(6); check(L.id === to && !me.trip, 'at ' + to + ', not ' + L.id); }, earth = (lat, lon) => go('globe', {x:0, z:0, yaw:0, lat, lon, name:'x'});
    d.start(); Object.assign(d.play.save.seen, {moon:1, mars:1, well:1});
    // Beyond light, then slower: the speed goes on from where it was, with every way of slowing down
    for (const keys of [{brake:true}, {}, {go:true, z:1}]) { d.put(0, 0, 0, C * 1.03); drive({brake:true}); let n = 0; while (me.beyond && n++ < 900) d.sim(1 / 60); check(!me.beyond && me.v > C * 0.5, 'back under light'); drive(keys); const v = me.v; d.sim(1 / 60); check(me.v > v * 0.85 && me.eta > 0.4, 'no dead stop: ' + (v / C).toFixed(2) + ' then ' + (me.v / C).toFixed(3)); }
    drive({brake:true}); d.sim(8);
    // The impact stays on Earth
    earth(40, -100); shards(12); me.ahead = -6.62e7 * Y; d.sim(1); me.ahead = -(IMPACT + 6) * Y; me.eta = 20; me.v = T.speed(20); drive({z:1, go:true}); let n = 0; while (!(E.ages.hit >= 0) && n++ < 600) d.sim(1 / 60); check(E.ages.hit >= 0, 'the impact came'); drive({}); d.depart('moon'); d.sim(8); check(L.id === 'moon' && E.ages.hit < 0 && E.ages.time() === 1, 'full speed on the Moon: ' + E.ages.time());
    // The fall ends when you leave the Well
    for (const to of ['Kinetic Island', 'The Moon']) { go('well'); E.well.put(1.01, 0); drive({z:1, go:true}); n = 0; while (!E.well.fall && n++ < 600) d.sim(1 / 60); check(E.well.fall, 'falling'); drive({}); d.sim(0.5); d.bot(null); d.play.openMap(); el('pauseBtn').click(); el('tab-travel').click(); const row = [...document.querySelectorAll('#panel .row')].find(r => r.querySelector('strong') && r.querySelector('strong').textContent === to), b = row && row.querySelector('button'); check(b && !b.disabled, 'a way out to ' + to); if (b) b.click(); d.sim(10); check(L.id === (to === 'The Moon' ? 'moon' : 'earth') && !E.well.fall && !me.trip && me.y < 200, 'and there you stay: ' + L.id); }
    // Ruins and fog do not travel. Neither do they the short way home
    earth(47, 2.6); me.ahead = 12000 * Y; d.sim(2); d.step(1 / 60); go('earth'); d.step(1 / 60); check(L.bU.uRuin.value === 0 && L.bU.uLamp.value === 1, 'Kinetic City stands: ' + L.bU.uRuin.value); earth(47, 2.6); me.ahead = 0; d.sim(1); d.step(1 / 60); go('moon'); d.step(1 / 60); check(L.scene.fog.far === 3600 && L.U.uFogR.value.x === 900, 'fog on the Moon: ' + L.scene.fog.far);
    // A crater does not last for ages: the ground may stand at another height by then
    earth(50, 10); check(E.pits.some(p => p.on), 'a crater'); me.ahead = -2e4 * Y; d.sim(1); check(!E.pits.some(p => p.on) && Math.abs(me.y - L.globe.here) < 1.5, 'grown over: ' + me.y + ' ' + L.globe.here); me.ahead = 0; d.sim(1);
    // Travel works on the way up to the star, and while it stands still
    for (const phase of ['fly', 'freeze']) { go('earth'); E.star.stop(); E.star.call(true); n = 0; drive({}); while (E.star.phase !== 'near' && n++ < 100) d.sim(0.5); d.put(me.x + E.star.x, me.z + E.star.z + 900, 0, 1000); d.sim(0.1); let i = 0; while (!me.star && i++ < 200) { E.star.grab(); d.sim(0.05); } check(me.star, 'on the way up'); if (phase === 'freeze') { n = 0; while (E.star.phase !== 'freeze' && n++ < 900) d.sim(1 / 60); } check(E.star.phase === phase, phase + ' or ' + E.star.phase); d.bot(null); press('travel', 'Cairo'); d.sim(8); check(L.id === 'globe' && !me.star, 'to Cairo from ' + phase + ': ' + L.id); }
  });
});

test('time: new branches, doors, feats, clearing and the menu', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, E = d.epic, T = OL.time, C = OL.logic.LIGHT, Y = T.YEAR, D = E.doors, save = d.play.save, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    const el = id => document.getElementById(id), at = (lat, lon) => ({x:0, z:0, yaw:0, lat, lon, name:'x', then:true}), button = text => [...document.querySelectorAll('#panel button')].find(b => b.textContent === text), menu = tab => { if (d.state().mode !== 'paused') el('pauseBtn').click(); el('tab-' + tab).click(); };
    d.start(); d.depart('globe', at(47, 2.6)); d.sim(6); save.shards = Array.from({length:12}, (_, i) => 'earth' + i);
    const back = years => { drive({jumpHeld:true, go:true, z:1}); d.put(me.x, me.z, 0, C * 1.1); me.spent = false; let n = 0; while (me.ahead > -years * Y && n++ < 6000) d.sim(1 / 60); check(me.ahead <= -years * Y, 'gone back ' + years); };
    // Travelling on while still beyond light counts as arriving in the past
    delete save.feats.past; const w0 = E.ages.world; back(3000); check(me.beyond, 'still beyond light'); drive({}); d.depart('globe', at(30, 31)); d.sim(6); check(save.feats.past === 1 && E.ages.world === w0 + 1, 'it counts'); D.place(); check(D.list.length === 1, 'a door: ' + D.why()); drive({z:1, go:true}); d.put(me.x, me.z, 0, C * 1.1); drive({brake:true}); d.sim(8); check(D.list.length === 1 && D.list[0].world === E.ages.world, 'and the door stays'); D.clear();
    // Doors of an earlier branch never stand in a new one
    drive({}); D.place(); const w1 = E.ages.world; E.ages.today(); d.sim(1); back(3000); drive({brake:true}); d.sim(8); check(E.ages.world !== w1 && E.ages.world !== 1 && !D.stands(0), 'a new branch: ' + w1 + ' ' + E.ages.world); D.clear();
    // The arrow goes with the doors. So does a passage that a journey cuts short
    drive({}); E.ages.today(); d.sim(2); D.place(); D.place(); check(D.list.length === 2 && !/ 0 /.test(el('toast').textContent), 'two doors: ' + el('toast').textContent); L.globe.dest = D.list[1]; d.bot(null); menu('travel'); button('Take down').click(); check(!L.globe.dest && !D.list.length, 'no arrow to nothing');
    // Clear progress: no doors left, and today
    el('resumeBtn').click(); drive({}); me.ahead = -3000 * Y; d.sim(1); D.place(); D.place(); d.bot(null); menu('options'); button('Clear progress').click(); button('Press again to clear').click(); check(!D.list.length && me.ahead === 0 && Object.keys(save.feats).length === 0, 'fresh: ' + D.list.length + ' ' + me.ahead); el('resumeBtn').click(); drive({}); d.sim(1); check(D.place(), 'and doors work');  D.clear();
    // "A year younger" is for running
    me.ahead = 5e6 * Y; d.sim(1); check(!save.feats.younger, 'not for falling'); me.eta = 8; me.v = T.speed(8); drive({z:1, go:true}); d.sim(1); check(save.feats.younger === 1, 'for running'); drive({brake:true}); d.sim(8); drive({}); E.ages.today(); d.sim(1);
    // Let there be light, twice, the first cut short: a title each time
    const titles = []; new MutationObserver(() => titles.push(el('grand').textContent)).observe(el('grand'), {childList:true, characterData:true, subtree:true}); let said = 0; const old = E.ages.said;
    for (let i = 0; i < 2; i++) { E.ages.begin(); d.sim(3); check(E.ages.said === true, 'title ' + i); if (!i) { d.depart('moon'); d.sim(6); d.depart('globe', at(47, 2.6)); d.sim(6); E.ages.begin(); check(!E.ages.said, 'told anew'); } }
    d.sim(8);
    // The menu keeps your place, and S held through a pause still brakes
    d.bot(null); menu('options'); const sw = () => [...document.querySelectorAll('#panel .switch')][1]; sw().focus(); sw().click(); check(document.activeElement === sw(), 'focus stays'); sw().click(); menu('notebook'); el('resumeBtn').click();
    const key = (code, type) => window.dispatchEvent(new KeyboardEvent(type, {code, bubbles:true})); d.put(me.x, me.z, 0, 300); key('KeyS', 'keydown'); d.sim(1 / 60); check(d.inp.brake, 'braking'); key('KeyP', 'keydown'); key('KeyP', 'keyup'); d.sim(0.1); key('KeyP', 'keydown'); key('KeyP', 'keyup'); d.sim(1 / 60); check(d.inp.brake, 'still braking after a pause'); key('KeyS', 'keyup');
  });
});

test('the menu with a gamepad only', options, () => {
  runPage((d, check) => {
    const el = id => document.getElementById(id), pad = {connected:true, axes:[0, 0, 0, 0], buttons:Array.from({length:17}, () => ({pressed:false, value:0}))}; Object.defineProperty(navigator, 'getGamepads', {value:() => [pad]});
    const tick = (n = 1) => { for (let i = 0; i < n; i++) d.sim(1 / 60); }, press = (n, times = 1) => { while (times-- > 0) { pad.buttons[n].pressed = true; tick(2); pad.buttons[n].pressed = false; tick(2); } }, tab = () => document.querySelector('#tabs .on').textContent, cur = () => document.activeElement;
    press(9); check(d.state().mode === 'run', 'start'); d.sim(3); d.step(0.2); check(el('hintKey').textContent === 'RT', 'hint: ' + el('hintKey').textContent); press(9); check(d.state().mode === 'paused', 'pause');
    press(1); check(d.state().mode === 'run' && !d.inp.slam, 'B goes back'); press(9); press(0); check(d.state().mode === 'run', 'A on Keep running'); press(9);
    let n = 0; while (tab() !== 'Travel' && n++ < 9) press(5); check(tab() === 'Travel' && el('tabs').contains(cur()), 'RB to Travel'); n = 0; while (cur().textContent !== 'Cairo' && n++ < 12) { press(13); for (const way of [14, 15]) for (let i = 0; i < 8 && cur().textContent !== 'Cairo' && el('panel').contains(cur()); i++) press(way); } check(cur().textContent === 'Cairo', 'D-pad to Cairo, not ' + cur().textContent);
    n = 0; while (tab() !== 'Options' && n++ < 9) press(5); n = 0; while (cur().type !== 'range' && n++ < 12) press(13); check(cur().type === 'range', 'the slider'); const v = +cur().value; press(15); check(+cur().value > v && d.play.save.opt.look > v, 'turned up'); const c0 = d.play.save.opt.invert; n = 0; while (cur().getAttribute('aria-label') !== 'Invert up and down' && n++ < 6) press(13); press(0); check(d.play.save.opt.invert === !c0 && cur().getAttribute('aria-label') === 'Invert up and down', 'switched');
    n = 0; while (tab() !== 'Notebook' && n++ < 9) press(4); const b = el('panel'); for (let i = 0; i < 9; i++) press(13); check(b.scrollTop > 100, 'scrolled ' + b.scrollTop); pad.axes[1] = 1; tick(120); pad.axes[1] = 0; check(b.scrollTop > 300, 'with the stick ' + b.scrollTop); for (let i = 0; i < 80; i++) press(12); check(b.scrollTop < 5 && !b.contains(cur()), 'and up again ' + b.scrollTop); press(1); check(d.state().mode === 'run', 'back in the game');
  });
});

test('touch: a second finger on the buttons, the stick as a brake, and holding on at the Well', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, E = d.epic, el = id => document.getElementById(id), view = el('view'), tick = (s = 1 / 60) => d.sim(s), mode = () => d.state().mode;
    const finger = (type, target, id, x, y) => target.dispatchEvent(new PointerEvent(type, {pointerId:id, pointerType:'touch', isPrimary:id === 1, clientX:x, clientY:y, bubbles:true, cancelable:true}));
    const tap = b => { const r = el(b).getBoundingClientRect(); finger('pointerdown', el(b), 2, r.x + 5, r.y + 5); finger('pointerup', el(b), 2, r.x + 5, r.y + 5); };
    finger('pointerdown', view, 1, 60, 200); finger('pointerup', view, 1, 60, 200); tick(1); check(mode() === 'run' && d.state().touch, 'started by touch'); d.lost.jump('earth', {world:'earth', x:30, z:62, yaw:0}); tick(1); // every game starts in the Lost Valley, this is about the island
    // The thumb rests on the stick, another finger presses
    const down = () => finger('pointerdown', view, 1, 60, 200), pull = (x, y) => finger('pointermove', window, 1, 60 + x, 200 + y), lift = () => finger('pointerup', window, 1, 60, 200);
    down(); pull(0, -50); tick(0.5); const muted = OL.audio.isMuted(); tap('muteBtn'); check(OL.audio.isMuted() !== muted, 'mute'); tap('muteBtn'); tap('pauseBtn'); check(mode() === 'paused', 'pause'); lift(); el('resumeBtn').click(); check(mode() === 'run', 'and on');
    // Back means brake, all the way, and stay. From a standstill it means walk back
    for (const v of [800, 60, 5000]) { d.put(30, 62, 0, v); down(); pull(4, 50); tick(6); check(me.v === 0 && Math.abs(me.yaw) < 0.01, 'stopped from ' + v + ': ' + me.v); const z = me.z; tick(1); check(me.v === 0 && me.z === z, 'and stays'); lift(); tick(0.2); } down(); pull(0, 50); tick(1); check(me.v > 0 && me.z > 62, 'walking back'); lift(); tick(1);
    // The Well: hold on with the stick, or with S, also from a standstill
    d.play.save.seen.well = 1; d.depart('well'); tick(6); const W = E.well, key = (code, type) => window.dispatchEvent(new KeyboardEvent(type, {code, bubbles:true}));
    d.put(me.x, me.z, 0, 0); W.put(1.6, 0); down(); pull(0, 50); tick(0.3); let r = W.r; tick(4); check(Math.abs(W.r - r) < 1e-6 && !W.fall, 'held by the stick: ' + r + ' ' + W.r); lift(); tick(2); check(W.r < r, 'let go: ' + W.r);
    d.put(me.x, me.z, 0, 0); W.put(1.6, 0); key('KeyS', 'keydown'); tick(0.3); r = W.r; tick(4); check(Math.abs(W.r - r) < 1e-6 && !W.fall, 'held by S: ' + r + ' ' + W.r); key('KeyS', 'keyup');
    // A door set down in the crater you landed in stands on the ground
    d.play.save.shards = Array.from({length:12}, (_, i) => 'earth' + i); d.depart('globe', {x:0, z:0, yaw:0, lat:30, lon:31, name:'x'}); tick(6); check(E.pits.some(p => p.on), 'landed in a crater'); finger('pointerdown', view, 1, 60, 200); lift(); tick(0.1); E.doors.place(); tick(0.1); d.step(0.1); check(E.doors.list.length === 1 && !E.pits.some(p => p.on), 'on firm ground: ' + E.doors.why()); check(!el('doorBtn').hidden, 'the button'); down(); me.ahead += 9e9; tick(0.1); tap('doorBtn'); check(E.doors.list.length === 2, 'the second, by a second finger'); lift();
    // Options changed in the pause menu are kept when the page is hidden
    el('pauseBtn').click(); el('tab-options').click(); document.querySelector('#panel .switch').click(); d.hold(false); Object.defineProperty(document, 'hidden', {value:true, configurable:true}); document.dispatchEvent(new Event('visibilitychange')); check(JSON.parse(localStorage.getItem('outrunlight.v2')).opt.invert === true, 'kept'); d.hold(true);
  }, {});
});

test('hints taken word for word: let go of accelerate, then hold jump', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, E = d.epic, T = OL.time, C = OL.logic.LIGHT, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    d.start(); Object.assign(d.play.save.seen, {moon:1, mars:1, well:1});
    const calm = to => { drive({brake:true}); d.sim(10); drive({}); if (L.id !== to) { d.depart(to, to === 'globe' ? {x:0, z:0, yaw:0, lat:47, lon:2.6, name:'x'} : undefined); d.sim(6); } check(L.id === to && !me.trip, 'at ' + to); };
    for (const to of ['earth', 'moon', 'mars', 'well', 'globe']) {
      // Break light: a third of a second between the two keys
      calm(to); if (to === 'well') { me.yaw = d.cam.yaw = Math.PI; E.well.put(9, 0); } me.eta = 5.2; me.v = me.vSet = T.speed(5.2); drive({go:true}); d.sim(0.2); check(me.near, 'near light on ' + to); drive({}); d.sim(0.33); drive({jumpHeld:true}); let n = 0; while (!me.beyond && L.id === to && !me.trip && n++ < 900) d.sim(1 / 60); check(me.beyond && L.id === to, 'broke light on ' + to + ', not off to ' + L.id + (me.trip ? ' or ' + me.trip.to : ''));
      if (to === 'earth' || to === 'globe') { d.sim(1); drive({}); d.sim(1.5); check(me.beyond, 'and glides on'); drive({jumpHeld:true}); d.sim(1.3); check(me.beyond && L.id === to, 'and stays there while jump is held'); drive({}); d.sim(6); check(!me.beyond && me.v < 1e6, 'then slows down: ' + me.v); } else { drive({brake:true}); d.sim(1); check(!me.beyond, 'the brake works at once'); }
      // Leave: the same with the escape speed
      calm(to); const v = L.def.escape * 1.02, away = () => { if (to === 'well') { me.yaw = d.cam.yaw = Math.PI; E.well.put(9, 0); } }; me.eta = T.push(v); me.v = me.vSet = v; away(); drive({go:true}); d.sim(0.1); drive({}); d.sim(0.33); drive({jumpHeld:true}); n = 0; while (!me.trip && n++ < 300) d.sim(1 / 60); check(me.trip && me.trip.to === L.def.next, 'left ' + to + ': ' + [me.trip && me.trip.to, L.def.next, L.id, me.v, me.holdJ, me.canE, me.spent, me.air, me.climb, me.eta, n]); d.sim(6);
    }
    // A hop is only a hop, letting go keeps you here, and so does the brake
    calm('earth'); me.v = 60000; drive({jumpHeld:true}); d.sim(0.2); drive({}); d.sim(3); check(!me.trip && L.id === 'earth' && me.v < 5000, 'a hop'); me.v = 60000; drive({jumpHeld:true}); d.sim(1.2); drive({}); d.sim(1); check(!me.trip, 'let go'); me.eta = 5.2; me.v = me.vSet = T.speed(5.2); drive({go:true}); d.sim(0.1); drive({brake:true}); d.sim(1); drive({jumpHeld:true}); d.sim(0.5); check(!me.near && me.lb === 0, 'braked');
    // Holding both when light is close waits for light, and does not leave for the Moon
    calm('globe'); me.eta = 3; me.v = me.vSet = T.speed(3); drive({go:true, jumpHeld:true, z:1}); let n = 0; while (!me.lb && !me.trip && n++ < 1800) d.sim(1 / 60); check(me.lb === 1 && !me.trip, 'light, not the Moon'); while ((me.lb || !me.beyond) && n++ < 3000) d.sim(1 / 60); check(me.beyond, 'beyond');
  });
});

test('landing, flying, dates and the camera', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, E = d.epic, T = OL.time, C = OL.logic.LIGHT, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    d.start(); Object.assign(d.play.save.seen, {moon:1, mars:1, well:1});
    const calm = to => { drive({brake:true}); d.sim(10); drive({}); if (L.id !== to) { d.depart(to, to === 'globe' ? {x:0, z:0, yaw:0, lat:47, lon:2.6, name:'x'} : undefined); d.sim(6); } check(L.id === to && !me.trip, 'at ' + to); };
    // No air, no drag
    calm('moon'); me.v = 700; d.inp.jump = 0.14; drive({z:1}); d.inp.jump = 0.14; d.sim(0.1); drive({}); d.sim(1); check(!me.air || me.v > 600, 'flying on: ' + me.v + ' ' + me.air); check(me.air, 'in the air');
    // Down in the sea: a splash. Beside a landmark: no crater over it. Elsewhere: a crater
    const down = (at, name) => { drive({}); d.depart('globe', at); d.sim(4.6); return E.pits.some(p => p.on); }, spot = name => Object.assign({x:0, z:0, yaw:0, name}, (s => ({lat:s.lat, lon:s.lon, at:s.at}))(L.globe.viewOf(L.globe.find(name)))); drive({brake:true}); d.sim(8);
    check(!down({x:0, z:0, yaw:0, lat:30, lon:-40, name:'sea'}) && me.water, 'no hole in the sea'); check(!down(spot('Taj Mahal')) && !me.water, 'none at the Taj Mahal'); check(down({x:0, z:0, yaw:0, lat:47, lon:2.6, name:'x'}), 'but one in a field');
    // The same date reads the same in both places
    for (const y of [64.49e6, 64.41e6, 5.55e6, 66.0e6, 12.999e6]) { const a = T.date(Date.now(), -y * T.YEAR).split(' ')[0], b = T.span(y * T.YEAR).split(' ')[0]; check(a === b, 'one number: ' + a + ' ' + b); }
    // The camera: never inside a wall, and always with the runner in the picture, also on the steepest mountains
    let cam = null; const look = THREE.Object3D.prototype.lookAt; THREE.Object3D.prototype.lookAt = function (...q) { if (this.isPerspectiveCamera) cam = this; return look.apply(this, q); };
    calm('earth'); const h = {}, at = L.probe.bind(L), walls = []; for (let k = 0; k < 128 * 128 && walls.length < 400; k++) if (L.bh[k] > 15 && L.bh[k] < 60) walls.push(k); let inside = 0, seen = 0;
    for (let n = 0; n < 24; n++) { const k = walls[Math.floor(n * walls.length / 24)], x = L.wrap((k % 128 + 0.5) * 64), z = L.wrap((Math.floor(k / 128) + 0.5) * 64), a = n % 4 * Math.PI / 2, r = (n % 2 ? L.bw : L.bd)[k] + 0.9; const X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r; at(X, Z, h, false); if (h.kind) continue; d.put(X, Z, a + Math.PI, 0); d.cam.yaw = a + Math.PI; drive({}); d.sim(1.5); seen++; at(me.x + cam.position.x, me.z + cam.position.z, h, false); if (h.kind === 1 && h.g > cam.position.y) inside++; }
    check(seen > 8 && inside === 0, 'camera in the wall ' + inside + ' of ' + seen); let low = 0, far = 0, tried = 0; const p = new THREE.Vector3(); d.inp.jump = 0;
    for (let n = 0; n < 40; n++) { const x = 300 + (n * 137) % 1400 - 700, z = 2750 + (n * 91) % 900 - 450, g = (a, b) => L.ground(a, b), gx = g(x + 3, z) - g(x - 3, z), gz = g(x, z + 3) - g(x, z - 3), s = Math.atan(Math.hypot(gx, gz) / 6); if (s < 0.6) continue; for (const way of [0, Math.PI]) { d.put(x, z, Math.atan2(gx, gz) + way, 0); d.cam.yaw = me.yaw; d.cam.pitch = 0.17; drive({z:1}); d.sim(1.6); tried++; cam.updateMatrixWorld(true); p.set(0, me.y + 1, 0).project(cam); if (Math.abs(p.y) > 0.62) low++; if (Math.hypot(cam.position.x, cam.position.z, cam.position.y - me.y - 1.5) > 14) far++; } }
    check(tried > 10 && low <= tried * 0.1 && far <= tried * 0.1, 'on slopes: ' + low + ' out of the picture, ' + far + ' far away, of ' + tried);
  });
});

test('the camera never goes under the sea', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, E = d.epic, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    let cam = null; const look = THREE.Object3D.prototype.lookAt; THREE.Object3D.prototype.lookAt = function (...q) { if (this.isPerspectiveCamera) cam = this; return look.apply(this, q); };
    d.start(); d.depart('globe', {x:0, z:0, yaw:0, lat:30, lon:-40, name:'sea'}); d.sim(6); check(L.id === 'globe' && me.water, 'on the Atlantic');
    const lowest = sec => { let low = 1e9; d.sim(sec, () => { low = Math.min(low, cam.position.y); }); return low; };
    // Escape speed looks up at the runner from below
    drive({z:1, go:true}); d.put(me.x, me.z, 0, 38500); E.sync(); let n = 0, low = 1e9; while (!(me.v > 40400 && E.busy > 2) && n++ < 900) { d.sim(1 / 60); low = Math.min(low, cam.position.y); } check(me.v > 40270 && E.busy > 2, 'escape speed strikes: ' + me.v + ' ' + E.busy);
    low = Math.min(low, lowest(3)); check(low > 0, 'above the sea at escape speed: ' + low.toFixed(2));
    // Looking up by hand, standing still and running
    for (const v of [0, 300, 5000]) { drive({}); d.put(me.x, me.z, 0, v); for (let i = 0; i < 30; i++) { d.cam.pitch = -0.7; d.cam.look = 1; d.sim(1 / 60); low = Math.min(low, cam.position.y); } check(low > 0, 'above the sea at ' + v + ' km/h: ' + low.toFixed(2)); }
  });
});
