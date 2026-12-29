// OUTRUN_BROWSER=/path/to/chromium node --test test/lost.test.js
// The Lost Valley: where a new game begins, and how it lets you go.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-lost-'));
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

const HELP = `const me = d.me, L = d.land, V = d.lost, B = d.epic.beasts, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), until = (f, sec) => { let n = 0; while (!f() && n++ < sec * 60) d.sim(1 / 60); return f(); };`;
const page = fn => { const s = fn.toString(); runPage('(d, check) => {' + HELP + s.slice(s.indexOf('{') + 1)); };

test('every game begins among the dinosaurs, and you may leave at any time', options, () => {
  page((d, check) => {
    d.play.save.seen.lost = 1; d.start(true); drive({}); d.sim(1); check(L.id === 'lost' && V.on && V.stage === 'explore', 'in the valley: ' + L.id + ' ' + V.stage); let bad = 0; for (let i = 0; i < L.H.length; i++) if (!Number.isFinite(L.H[i])) bad++; check(!bad, 'broken ground: ' + bad); check(me.y > 2 && !me.water, 'on dry land: ' + me.y);
    check(['long', 'trike', 'runner', 'duck', 'anky'].every(k => B.herds.some(h => h.id === k)), 'five kinds near you: ' + B.herds.map(h => h.id)); check(L.water.visible && !L.carM.visible, 'a lake, and no cars'); check(L.sets[1].geometry !== L.sets[1].own, 'plants of that time');
    // the herds stay out of the water and do not run from somebody who walks
    drive({z:1}); d.sim(8); check(B.herds.every(h => h.mood !== 'run'), 'calm: ' + B.herds.map(h => h.mood)); check(B.herds.every(h => L.ground(h.x, h.z) > -0.3), 'on land'); check(V.pip === 1, 'a friend'); drive({}); d.sim(8); check(!d.aura.on, 'nothing menacing while you look around');
    // out by the menu, at any time
    document.getElementById('pauseBtn').click(); [...document.querySelectorAll('#tabs button')].find(b => b.textContent === 'Travel').click(); const out = [...document.querySelectorAll('#panel button')].find(b => b.textContent === 'Back to today'); check(!!out, 'a way out in the menu'); out.click(); d.sim(0.5);
    check(L.id === 'earth' && !V.on && d.play.save.seen.lost === 1, 'today: ' + L.id); check(L.sets[1].geometry === L.sets[1].own && L.water.visible && L.carM.visible, 'the island is itself again'); check(!B.herds.length && B.panic === null, 'no herds here'); check(d.state().mode === 'run', 'running'); L.travel('moon'); check(!L.water.visible, 'no water on the Moon');
  });
});

test('you can stay for ever, and the last day begins when you say so', options, () => {
  page((d, check) => {
    d.start(true); drive({}); d.sim(1); check(until(() => V.stage === 'hunted', 100), 'the hunter comes: ' + V.stage + ' ' + V.t); check(B.herds.some(h => h.id === 'rex' && h.close < 80), 'close'); d.sim(12); check(me.v < 40 && Number.isFinite(me.x) && V.on, 'it does not hurt you');
    check(until(() => V.stage === 'explore', 45), 'and goes again: ' + V.stage); d.sim(120); check(L.id === 'lost' && V.stage !== 'star' && V.stage !== 'run', 'nobody throws you out: ' + V.stage);
    document.getElementById('pauseBtn').click(); [...document.querySelectorAll('#tabs button')].find(b => b.textContent === 'Travel').click(); const star = [...document.querySelectorAll('#panel button')].find(b => b.textContent === 'Call the star'); check(!!star, 'a button in the menu'); star.click(); check(V.stage === 'star', 'a new star: ' + V.stage); check(!V.last(), 'only one'); check(until(() => V.stage === 'run', 20), 'it lands'); check(B.panic !== null && V.wall > 1000, 'everything runs: ' + V.wall);
    let last = V.wall, back = 0; for (let n = 0; n < 60 && L.id === 'lost'; n++) { d.sim(0.25); if (V.wall > last + 0.01) back++; last = V.wall; } check(!back, 'the fire comes nearer to somebody who stands: ' + back); check(until(() => L.id === 'earth', 20), 'thrown into today: ' + V.wall); check(!V.on && B.panic === null && d.play.save.seen.lost === 1, 'and nothing left behind'); d.sim(3); check(L.id === 'earth' && me.y > 0, 'you stand in the meadow');
  });
});

test('riding: up, off, any speed you like, and out of the valley', options, () => {
  page((d, check) => {
    d.start(true); drive({}); d.sim(1); const count = () => B.herds.reduce((n, h) => n + h.m.length, 0), go = id => { const h = B.herds.find(q => q.id === id && !q.ridden); if (!h) return null; const m = h.m[0]; m.s = 1; me.x = m.wx + 2; me.z = m.wz; me.y = L.ground(me.x, me.z); me.v = 0; d.sim(0.1); return h; };
    // far from everything the button does what it always did
    { const x = me.x, z = me.z; B.herds.forEach(h => { if (Math.hypot(L.wrap(h.x - x), L.wrap(h.z - z)) < 20) h.x += 40; }); d.sim(0.1); check(!V.act() && !V.riding, 'nothing to ride here'); }
    for (const id of ['trike', 'duck', 'anky', 'long', 'runner', 'rex']) {
      if (!B.herds.some(h => h.id === id)) B.add(id, me.x + 20, me.z, 0, id === 'rex' ? 1 : 3); d.sim(0.3); if (!go(id)) { check(false, 'no ' + id); continue; } check(/ride/.test(V.tag), id + ', the game says so: ' + V.tag); const n = count(); check(V.act() && V.riding && V.riding.id === id, 'on the ' + id); d.sim(1); const top = B.kinds[id].top; check(Math.abs(V.lift - top) < 0.8, id + ', on its back: ' + V.lift + ' of ' + top); check(count() === n, id + ', nobody lost: ' + count() + ' of ' + n);
      drive({z:1, go:true}); d.sim(4); drive({}); const h = V.riding; check(h && Math.hypot(L.wrap(h.x - me.x), L.wrap(h.z - me.z)) < 3, id + ', under you'); check(me.v > 40, id + ', it runs: ' + me.v); drive({brake:true}); until(() => me.v < 2, 6); drive({}); check(V.act() && !V.riding && V.lift === 0 && me.air, id + ', off'); check(until(() => !me.air, 4), id + ', down again'); me.x += 60; d.sim(0.2);
    }
    // no limit: beyond sound on a T. rex, and out into today on its back
    B.add('rex', me.x + 5, me.z, 0, 1); d.sim(0.1); go('rex'); V.act(); drive({z:1, go:true}); check(until(() => me.v > 2500, 30), 'faster than sound: ' + me.v); check(V.riding && Number.isFinite(V.lift), 'still up there'); drive({}); V.jump('earth'); d.sim(1); check(L.id === 'earth' && V.riding && V.riding.id === 'rex' && B.herds.length === 1, 'in Kinetic City on a T. rex: ' + B.herds.length); drive({brake:true}); until(() => me.v < 2, 8); drive({}); V.act(); d.sim(2); check(!V.riding && B.herds.length === 1, 'it stays with you'); go('rex'); check(V.act(), 'and up again');
    // a journey between worlds takes only you
    d.depart('moon'); d.sim(0.5); check(!V.riding && V.lift === 0, 'not to the Moon');
  });
});

test('the fire can be outrun, a friend comes along, and light is never locked', options, () => {
  page((d, check) => {
    d.start(true); drive({}); d.sim(6); check(until(() => V.pip, 6), 'Pip'); V.force('star'); until(() => V.stage === 'run', 20); d.cam.yaw += Math.PI; me.yaw = d.cam.yaw; drive({z:1, go:true}); check(until(() => L.id === 'earth', 40), 'outrun: ' + me.v + ' ' + V.wall); check(V.wall > 25, 'it never reached you: ' + V.wall); check(me.v > 30 && me.v < 400, 'you come out running, not flying: ' + me.v);
    drive({brake:true}); d.sim(3); drive({}); d.sim(4); const f = V.friend, far = Math.hypot(L.wrap(f.x - me.x), L.wrap(f.z - me.z)); check(far < 9, 'Pip is with you, today: ' + far); check(d.play.save.seen.pip === 1, 'and stays');
    // again, from the menu. Beyond light from there as from anywhere
    V.jump('lost'); d.sim(0.5); check(L.id === 'lost' && V.stage === 'explore', 'back again'); d.put(0, 30, 0, OL.logic.LIGHT * 0.99995); drive({z:1, go:true, jumpHeld:true}); check(until(() => me.beyond, 25), 'faster than light in the valley: ' + me.v); check(Number.isFinite(me.x) && Number.isFinite(me.y), 'and whole');
  });
});

test('a new player can begin with a tap, and walk, run and jump among the dinosaurs by touch', options, () => {
  page((d, check) => {
    const view = document.getElementById('view'), finger = (type, target, id, x, y) => target.dispatchEvent(new PointerEvent(type, {pointerId:id, pointerType:'touch', isPrimary:id === 1, clientX:x, clientY:y, bubbles:true, cancelable:true}));
    finger('pointerdown', view, 1, 60, 200); finger('pointerup', view, 1, 60, 200); d.sim(1); check(d.state().mode === 'run' && d.state().touch && L.id === 'lost', 'a tap leads into the valley: ' + L.id);
    const x = me.x, z = me.z, at = id => { const r = document.getElementById(id).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, press = (id, sec) => { const [a, b] = at(id), e = document.getElementById(id); finger('pointerdown', e, 2, a, b); d.sim(sec); finger('pointerup', e, 2, a, b); };
    finger('pointerdown', view, 1, 60, 200); finger('pointermove', window, 1, 60, 150); d.sim(2); const walked = Math.hypot(L.wrap(me.x - x), L.wrap(me.z - z)); check(walked > 1, 'the stick walks: ' + walked); const slow = me.v; press('goBtn', 2.5); check(me.v > slow + 15, 'the red button runs: ' + me.v); press('jumpBtn', 0.15); check(me.air, 'jump'); finger('pointerup', window, 1, 60, 150);
  });
});
