// OUTRUN_BROWSER=/path/to/chromium node --test test/power.test.js
// Power: nine stages, the hard stop and what it leaves behind, the switches for effects, and the whole opening run in one go.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-power-'));
  try {
    for (const sub of ['js', 'css', 'data']) fs.cpSync(path.join(root, sub), path.join(dir, sub), {recursive:true});
    // listen from the very first line: a shader that does not build only says so in the console
    const page = path.join(dir, 'index.html'), ear = '<script>window.SAID=[];const was_=console.error;console.error=function(...a){SAID.push(a.map(String).join(" ").slice(0,300));was_.apply(console,a)};</script>';
    fs.writeFileSync(page, fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('<body>', () => '<body>' + ear).replace('</body>', () => '<script>const lib=' + lib + ';(' + checks + ')(' + exercise + ')</script></body>'));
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

const lib = function () {
  const d = OL.debug, me = d.me, L = d.land;
  window.drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false, actHeld:false}, keys));
  window.until = (fn, max = 6, dt = 1 / 60) => { for (let t = 0; t < max; t += dt) { if (fn()) return true; d.sim(dt, null, dt); } return !!fn(); };
  window.heard = (n, phase) => HEARD.filter(e => e.n === n && (!phase || e.phase === phase));
  window.FLAT = [-1740, -620];
  // a deliberate stop from this speed, on open ground
  window.halt = v => { d.put(...FLAT, Math.PI, v); d.sim(.2); drive({brake:true}); const ok = until(() => d.power.phase === 'plant' || me.v < 1, 8); return ok && d.power.phase === 'plant'; };
  window.options = names => { document.getElementById('pauseBtn').click(); document.getElementById('tab-options').click(); names.forEach(n => document.querySelector('[aria-label="' + n + '"]').click()); document.getElementById('resumeBtn').click(); };
  const k = L.bh.findIndex((h, i) => h > 60 && i % 128 > 1 && i % 128 < 8 && Math.floor(i / 128) > 105 && Math.floor(i / 128) < 118);
  window.B = {x:(k % 128 + .5) * 64, z:(Math.floor(k / 128) + .5) * 64, w:L.bw[k], d:L.bd[k]};
};

function checks(exercise) {
  const d = OL.debug, failures = [];
  d.hold(true);
  // write down every sound the game asks for
  window.HEARD = []; const was = OL.audio.event; OL.audio.event = function (n, x) { HEARD.push(Object.assign({n, at:d.fx.real}, x)); return was.apply(OL.audio, arguments); };
  window.SAID = []; const err = console.error; console.error = function (...a) { SAID.push(a.map(String).join(' ').slice(0, 300)); err.apply(console, a); };
  lib(); Promise.resolve().then(() => exercise(d, (good, message) => { if (!good) failures.push(message); })).catch(e => failures.push(e.stack || e.message)).then(() => {
    const output = document.createElement('output');
    output.id = 'results';
    output.textContent = failures.join(' | ') || 'ok';
    document.body.appendChild(output);
  });
}

test('the rules: thresholds, hysteresis, one reveal for many stages, and what a stop leaves', () => {
  const N = require('../js/power.js'), A = 1235, C = N.C, S = N.fresh(0), run = (v, dt = 1 / 60, beyond = false, sound = A) => N.track(S, v, beyond, sound, dt);
  assert.deepEqual([0, 99, 100, 500, 1235, 6175, 30875, C * .01, C * .5].map(v => N.raw(v, false, A)), [0, 0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(N.raw(C * 2, false, A), 7, 'only the game says when you are beyond light'); assert.equal(N.raw(C * .8, true, A), 8);
  assert.equal(N.raw(818, false, 818), 3, 'the sound of Mars'); assert.equal(N.raw(1234, false, 0), 2); assert.equal(N.raw(1235, false, 0), 3, 'no air: the same looks as on Earth');
  for (const s of [1235, 818, 0]) for (let n = 1; n < 8; n++) assert.ok(N.at(n, s) > N.at(n - 1, s));
  // hovering round a border: one reveal, however long it goes on, and however wide the swing
  let shows = 0; for (let i = 0; i < 6000; i++) if (run(500 + 45 * Math.sin(i / 7))) shows++; assert.equal(shows, 1); assert.equal(S.stage, 2);
  shows = 0; for (let i = 0; i < 600; i++) if (run(i % 40 < 20 ? 300 : 600)) shows++; assert.equal(shows, 0, 'not even right through the gap');
  // everything at once, or one after another within a tenth of a second
  Object.assign(S, N.fresh(0)); let got = []; for (let i = 0; i < 30; i++) got.push(run(1e6)); assert.deepEqual(got.filter(Boolean), [5]);
  Object.assign(S, N.fresh(0)); got = []; [120, 600, 1300, 7000, 4e4, 2e7].concat(Array(20).fill(2e7)).forEach(v => got.push(run(v))); assert.deepEqual(got.filter(Boolean), [6]);
  Object.assign(S, N.fresh(0)); assert.equal(N.track(S, 1e6, false, A, 1), 5, 'one very long frame'); Object.assign(S, N.fresh(0)); run(700); assert.equal(run(50), 0); assert.equal(S.stage, 0); for (let i = 0; i < 20; i++) assert.equal(run(50), 0, 'gone before it was shown');
  // the stop
  assert.equal(N.residual(6, 6), 0); assert.equal(N.residual(250, 250), 0); assert.equal(N.residual(1e6, 200), 0, 'braking gently at the end of a long glide'); assert.ok(N.residual(500, 400) >= .3); assert.equal(N.residual(1e300, 1e300), 1);
  assert.equal(N.lasts(.3), 5); assert.equal(N.lasts(1), 12); let last = 2; for (let t = 0; t <= 12.1; t += .1) { const k = N.fade(t, 12, 1); assert.ok(k <= last && k >= 0); last = k; } assert.equal(last, 0);
  let p = 1e5; for (let i = 0; i < 240; i++) p = N.peak(p, 0, 1 / 60); assert.ok(Math.abs(p - 1e4) < 200, 'forgotten slowly: ' + p);
});

test('stages in play: one reveal, clean borders, no boom without air, and nothing left after leaving', options, () => {
  runPage((d, check) => {
    const me = d.me, P = d.power, L = d.land; d.start(); drive({z:1}); d.put(...FLAT, Math.PI, 0); d.sim(2); check(P.stage === 0 && !P.reveals && !d.runner.divU.value && !P.streams.visible, 'walking is human');
    drive({z:1}); me.v = 1e6; d.sim(.5); check(P.reveals === 1 && P.stage === 5, 'five stages in one frame: ' + P.reveals + ' at ' + P.stage); d.sim(1); check(P.streams.visible && d.runner.menU.value > .4, 'dark: ' + d.runner.menU.value);
    // hold a speed that swings round a border
    d.put(...FLAT, Math.PI, 450); let before = P.reveals; for (let i = 0; i < 400; i++) { me.v = 500 + 60 * Math.sin(i / 5); me.x = L.wrap(FLAT[0]); me.z = L.wrap(FLAT[1]); d.sim(1 / 60); } check(P.reveals - before <= 1, 'no spam: ' + (P.reveals - before));
    // going somewhere else
    me.v = 1e6; d.sim(1); Object.assign(d.play.save.seen, {moon:1}); d.depart('moon'); d.sim(.5); check(P.stage === 0 && !P.rest && !P.dashK, 'nothing on the way'); before = P.reveals; until(() => !me.trip, 20); drive({}); d.sim(1); check(L.id === 'moon' && P.reveals === before, 'arriving is not a reveal');
    // no air: the same looks, felt and not heard as a blast
    d.put(30, 62, 0, 1000); d.sim(.1); HEARD.length = 0; me.v = 3000; drive({z:1}); d.sim(.5); const e = heard('power'); check(e.length === 1 && e[0].level === 3 && e[0].air === false && !heard('soundBarrier').length, 'in silence: ' + JSON.stringify(e)); check(P.stage === 3 && P.cone.visible, 'but not to be missed');
  });
});

test('a hard stop: only from real speed, once, then it fades; the next start and the aura still work', options, () => {
  runPage((d, check) => {
    const me = d.me, P = d.power, A = d.aura, mo = d.mo, R = d.runner; d.start(); drive({}); d.sim(.5);
    for (const v of [5, 20, 60, 140, 280]) { check(!halt(v), 'light braking from ' + v); d.sim(.5); } check(P.waves === 0 && !R.plant && !R.bow, 'ordinary');
    d.put(...FLAT, Math.PI, 3000); d.sim(.1); drive({}); d.sim(20); check(P.waves === 0 && me.v < 1, 'letting go is not braking');
    HEARD.length = 0; check(halt(3000), 'the real thing'); drive({}); check(P.waves === 0 && heard('stop', 'plant').length === 1, 'first the feet'); const k = P.restK, dur = P.dur; check(dur >= 5 && dur <= 12, 'lasts ' + dur); d.sim(.35); check(R.plant > .8 && P.waves === 0, 'planted: ' + R.plant); d.sim(.5); check(P.waves === 1 && heard('stop', 'wave').length === 1 && P.rest > .1, 'then the wave: ' + P.rest); check(R.susp > .4 && R.bow > .9, 'cloth hangs, head down: ' + R.susp + ' ' + R.bow);
    const r = P.rest; d.sim(1.5); check(P.rest < r && R.plant < .7, 'fading'); drive({}); let n = 0; while (P.phase && n++ < 900) d.sim(1 / 60); check(Math.abs(P.t - dur) < .1 && !P.rest && P.waves === 1, 'all of it: ' + P.t); d.sim(1); check(!R.susp && !R.bow && !R.plant && !d.land.menace && d.fx.pU.uInk.value === 0, 'nothing left');
    // stored speed: used once, and moving ends the pose at once
    halt(3000); drive({}); d.sim(1); check(mo.store > 300 && P.phase === 'rest', 'coiled'); const s = mo.store; drive({z:1, go:true}); d.sim(1 / 30); const v = me.v; check(v >= s * .95 && v < s * 1.1, 'one boost: ' + v + ' of ' + s); check(!mo.store, 'used'); d.sim(.4); check(R.plant < .05 && P.waves === 2 && me.v < s * 1.4, 'running again');
    // the aura takes over what is in the air: no second beginning, no bang by itself, one start and not two
    halt(3000); drive({}); d.sim(1.2); HEARD.length = 0; const shows = A.reveals, rest = P.rest; A.call(); d.sim(.1); check(A.on && A.merged && A.k >= rest * .9 && !heard('menace', 'gather').length, 'goes on from ' + rest + ': ' + A.k); d.sim(16); check(A.reveals === shows && A.phase === 'gather' && A.k > .9 && !heard('menace').length && P.waves === 3, 'held: ' + A.k); mo.store = 400; drive({z:1, go:true}); d.sim(1 / 30); check(me.v >= 390 && me.v < 430, 'the stronger one counts, not both: ' + me.v); check(A.reveals === shows + 1 && !A.on, 'and now it breaks loose');
    halt(3000); drive({}); d.sim(1.2); mo.store = 0; A.call(); d.sim(9); drive({z:1, go:true}); d.sim(1 / 30); check(me.v >= 160 && me.v < 175, 'the 160 floor after braking: ' + me.v);
    // called before the wave: the aura has its own, and only that one
    halt(3000); drive({}); until(() => me.v < 1, 1); const w = P.waves; if (P.phase === 'plant') { A.call(); d.sim(1.5); check(P.waves === w && A.on && !A.merged, 'one or the other: ' + P.waves); }
    // travel, a jump on the map and a new start clear it
    for (const leave of [() => { d.depart('moon'); d.sim(.1); }, () => d.put(30, 62, 0, 0)]) { d.put(...FLAT, Math.PI, 0); if (d.land.id === 'earth') { halt(3000); drive({}); d.sim(1); check(P.rest > 0, 'there'); } leave(); d.sim(1 / 60); check(!P.rest && !P.phase && !R.plant && !R.bow && !R.susp && !P.words, 'cleared'); until(() => !me.trip, 20); }
  });
});

test('options: every effect by itself, reduce effects before all of them, and old saves', options, () => {
  runPage((d, check) => {
    const o = d.play.save.opt, U = d.fx.pU, P = d.power, me = d.me; localStorage.clear(); d.start(); drive({z:1}); check(o.fxShake && o.fxFlash && o.fxBend && o.fxBlur && o.fxRoll && o.fxManga && !o.charge, 'an old save gets them all, and no meter');
    const peak = (names, sec = 3) => { const m = {blur:0, bend:0, flash:0, ink:0, word:0, shake:0}; let last = 0, flashes = 0; halt(60000); drive({}); d.sim(sec, () => { m.blur = Math.max(m.blur, U.uBlur.value); m.bend = Math.max(m.bend, U.uShock.value.w, U.uAura.value.w, U.uSuck.value); m.ink = Math.max(m.ink, U.uImp.value.x); m.flash = Math.max(m.flash, U.uFlash.value); m.word = Math.max(m.word, P.words && d.aura.cold[4].visible ? 1 : 0); m.shake = Math.max(m.shake, d.fx.trauma); }); return m; };
    let m = peak(); check(m.bend > .3 && m.ink > 0 && m.word === 1 && m.shake > .2, 'all on: ' + JSON.stringify(m));
    options(['Shake']); m = peak(); check(m.shake === 0 && m.bend > .3, 'no shake: ' + JSON.stringify(m)); options(['Shake', 'Distortion']); m = peak(); check(m.bend < .01 && m.shake > .2, 'no distortion: ' + JSON.stringify(m)); options(['Distortion', 'Flashes']); m = peak(); check(m.ink === 0 && m.flash === 0, 'no flashes'); options(['Flashes', 'Manga letters']); m = peak(); check(m.word === 0 && m.ink > 0, 'no letters'); options(['Manga letters', 'Blur']);
    drive({z:1}); d.put(...FLAT, Math.PI, 5000); d.sim(.5); check(U.uBlur.value === 0, 'no blur'); options(['Blur']); d.sim(.1); check(U.uBlur.value > .1, 'blur: ' + U.uBlur.value);
    options(['Charge meter']); halt(3000); drive({}); d.sim(.2); check(!document.getElementById('charge').hidden && /0\.\d*[5-9]|\(1/.test(document.getElementById('chargeBar').style.transform), 'the meter: ' + document.getElementById('chargeBar').style.transform); d.play.flush(); check(JSON.parse(localStorage.getItem('outrunlight.v2')).opt.charge === true, 'saved');
    options(['Reduce effects']); d.sim(.5); m = peak(); check(o.fxShake && o.fxFlash && m.shake === 0 && m.bend < .01 && m.ink === 0 && m.flash === 0 && m.blur === 0, 'reduced: ' + JSON.stringify(m)); check(P.waves > 5 && P.rest > 0 && P.awe > 0, 'but still there'); check(!d.epic.view(0), 'and no camera move');
  });
});

test('the air dash reads at a walk, the camera clears a kick, and the street reacts', options, () => {
  runPage((d, check) => {
    const me = d.me, P = d.power, L = d.land, mo = d.mo; d.start(); drive({z:1}); d.put(30, 62, 0, 40); d.inp.jump = .14; d.sim(.25); d.inp.act = .12; d.sim(1 / 20); check(P.dashK > .8 && P.streams.visible && P.cone.visible && d.runner.echo > .8 && d.fx.sMesh.visible, 'at 40 km/h: ' + P.dashK); d.sim(.6); check(!P.dashK && !P.streams.visible, 'and gone');
    // from the wall: within a quarter of a second there is room, and never inside a building
    for (const dir of [{}, {x:-1}, {x:-1, z:1}]) { d.put(B.x - B.w - 4, B.z + B.d - 2, -.6, 200); drive({go:true}); until(() => me.wall, 2); drive({z:1}); d.sim(.2); drive(dir); d.inp.jump = .14; d.sim(.27); const c = d.camera.position, o = {}; const far = Math.hypot(c.x - 0, c.z - 0); check(far > 2.6, 'room: ' + far.toFixed(1)); L.probe(me.x + c.x, me.z + c.z, o, false); check(!(o.kind === 1 && o.g > c.y), 'outside the walls'); const f = new THREE.Vector3(0, me.y, 0).project(d.camera), h = new THREE.Vector3(0, me.y + 1.8, 0).project(d.camera); check(f.y > -.72 && h.y < .95 && Math.abs(f.x) < .8, 'all of the runner: ' + f.y.toFixed(2) + ' to ' + h.y.toFixed(2)); }
    // lamps and people: nothing for a walker, something for this
    L.phase = .95; drive({}); d.put(64, -900, 0, 0); d.sim(1); check(d.life.dimmed === 0, 'quiet street'); d.life.awed = d.play.awed = 0; d.aura.call(); let low = 1; d.sim(8, () => { low = Math.min(low, d.life.low); }); check(d.life.dimmed > 0 && low < .7, 'lamps sink: ' + d.life.dimmed + ' ' + low); drive({z:1}); d.sim(6); check(d.life.dimmed === 0 && d.life.low === 1, 'and come back');
  });
});

const opening = mode => (`(d, check) => {
    const me = d.me, mo = d.mo, P = d.power, L = d.land, mode = '${mode}', to = (x, z, keys) => { d.bot(i => { d.cam.yaw = Math.atan2(-L.wrap(x - me.x), -L.wrap(z - me.z)); d.cam.look = 0; Object.assign(i, {x:0, z:1, go:true, focus:false, brake:false, jumpHeld:false}, keys); }); }; d.start(); drive({}); if (mode === 'Reduce effects') options([mode]); if (mode === 'muted') document.getElementById('muteBtn').click();
    // stand, gather, and go
    d.put(B.x - B.w - 7, B.z + B.d + 75, 0, 0); d.sim(1); let x = me.x, z = me.z, jump = 0; const watch = () => { jump = Math.max(jump, Math.hypot(L.wrap(me.x - x), L.wrap(me.z - z)) - (me.w + mo.push) / 60); x = me.x; z = me.z; }, go = (fn, max) => until(() => { watch(); return fn(); }, max);
    d.aura.call(); d.sim(7); drive({z:1, go:true}); d.sim(.1); watch(); check(me.v >= 160, 'launch: ' + me.v);
    drive({x:.6, z:1, brake:true}); check(go(() => mo.mode === 'drift', .5), 'drift'); go(() => false, .12); check(P.phase === '', 'a drift is not a stop');
    to(B.x - B.w - 5, B.z + B.d - 2, {go:false}); check(go(() => L.wrap(me.z - B.z) < B.d + 1.5, 4), 'to the corner'); to(B.x - B.w + 8, B.z + B.d - 14, {go:false}); check(go(() => me.wall, 1), 'wall run: ' + mo.state() + ' ' + me.v); go(() => false, .2); drive({x:-1, z:1, go:true}); d.inp.jump = .14; check(go(() => mo.kicks > 0, .5), 'kick'); go(() => false, .2); d.inp.act = .12; check(go(() => P.dashK > 0, .3), 'dash');
    go(() => !me.air, 5); to(B.x, B.z); check(go(() => me.climb, 12), 'up the tower: ' + mo.state()); check(go(() => !me.climb, 12), 'over the edge'); to(B.x, B.z, {go:false}); check(go(() => !me.air && !me.climb && me.y > 20, 8), 'the roof: ' + me.y);
    // west, over the coast, holding back until there is water underneath
    d.bot(i => { d.cam.yaw = Math.atan2(-L.wrap(-3300 - me.x), -L.wrap(-620 - me.z)); Object.assign(i, {x:0, z:1, go:me.v < 700 || me.water, brake:false}); }); const barrier = () => d.epic.bars[0].done; check(go(() => me.water && me.v > 600, 60), 'the sea: ' + [me.x, me.z, me.v].map(Math.round)); check(!barrier(), 'not yet'); check(go(() => barrier() && me.v > 1235, 20) && me.water, 'the sound barrier, over the sea: ' + me.v);
    go(() => false, .6); d.inp.jump = .14; check(go(() => me.air && me.y > 5, 3), 'up'); HEARD.length = 0; d.inp.slam = .1; check(go(() => me.slam, .5) && go(() => !me.air, 6) && heard('slam').length, 'slam');
    // back to the beach, and stop
    to(-1740, -620); d.bot(i => { d.cam.yaw = Math.atan2(-L.wrap(-1700 - me.x), -L.wrap(-620 - me.z)); Object.assign(i, {x:0, z:1, go:me.v < 900}); }); check(go(() => !me.water && !me.air && L.wrap(me.x) > -1960, 60), 'land: ' + [me.x, me.z, me.v].map(Math.round)); const from = me.v, waves = P.waves; drive({brake:true}); check(go(() => P.phase === 'plant', 4), 'the stop, from ' + from + ': ' + me.v); drive({}); d.sim(1.2); check(P.waves === waves + 1 && P.rest > .1 && me.v < 1 && d.runner.susp > .3, 'still, and the air is not'); check(jump < 45, 'never thrown about: ' + jump); check(P.stage === 0, 'human again'); check(mode !== 'Reduce effects' || (d.fx.pU.uImp.value.x === 0 && d.fx.pU.uAura.value.w < .01), 'calm');
  }`);
for (const mode of ['normal', 'muted', 'Reduce effects']) test('the opening, start to finish, ' + mode, options, () => { runPage(opening(mode)); });
