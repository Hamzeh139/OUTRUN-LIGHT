// OUTRUN_BROWSER=/path/to/chromium node --test test/aura.test.js
// The menacing aura: it gathers while you stand still, goes silent, breaks loose, and leaves nothing behind.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-aura-'));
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
  d.land.globe.load().then(() => OL.past.load()).then(() => exercise(d, (good, message) => { if (!good) failures.push(message); })).catch(e => failures.push(e.stack || e.message)).then(() => {
    const output = document.createElement('output');
    output.id = 'results';
    output.textContent = failures.join(' | ') || 'ok';
    document.body.appendChild(output);
  });
}

test('standing still: it gathers, everything goes silent, and it breaks loose', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, A = d.aura, U = L.U, fx = d.fx, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), phases = () => HEARD.filter(e => e.n === 'menace').map(e => e.phase);
    d.start(); drive({}); d.put(30, 62, 0, 0); d.sim(6); check(!A.on, 'not by itself in a test'); const light = U.uSunC.value.g, amb = U.uAmb.value.g, hour = L.phase; HEARD.length = 0;
    A.call(); d.sim(0.1); check(A.on && A.phase === 'gather', 'called'); const x = me.x, z = me.z; d.sim(6); d.step(1 / 60); check(A.k > 0.5 && A.k < 1 && U.uAmb.value.g < amb * 0.7 && fx.pU.uInk.value > 0.5, 'the light goes: ' + A.k); check(d.runner.menU.value > 0.5 && A.eyes.visible, 'a dark figure with bright eyes');
    // the camera has come round to the face, low, and is moving in
    let cam = null; const look = THREE.Object3D.prototype.lookAt; THREE.Object3D.prototype.lookAt = function (...q) { if (this.isPerspectiveCamera) cam = this; return look.apply(this, q); }; d.sim(1 / 60); const near = () => Math.hypot(cam.position.x, cam.position.z), ahead = cam.position.x * -Math.sin(me.yaw) + cam.position.z * -Math.cos(me.yaw), first = near(); check(ahead > 2 && cam.position.y - me.y < 1.1, 'in front, and low: ' + ahead.toFixed(1) + ' ' + (cam.position.y - me.y).toFixed(1));
    d.sim(4); check(near() < first - 0.5, 'closer: ' + first.toFixed(1) + ' then ' + near().toFixed(1)); check(U.uCrk.value.x > 2 && U.uCrkC.value.w === 1, 'the ground breaks: ' + U.uCrk.value.x); const beats = HEARD.filter(e => e.n === 'heartbeat').length; check(beats >= 7, 'a heart: ' + beats);
    let n = 0; while (A.phase === 'gather' && n++ < 400) d.sim(1 / 60); check(A.phase === 'silence', 'silence'); HEARD.length = 0; d.sim(0.8); check(A.phase === 'silence' && !HEARD.length, 'complete: ' + HEARD.map(e => e.n));
    // then ink on paper, three frames of it, once
    const seen = []; n = 0; while (n++ < 60 * 20) { d.sim(1 / 60); const k = fx.pU.uImp.value.x; if (k !== seen[seen.length - 1]) seen.push(k); } check(seen.join() === '0,1,2,3,0', 'impact frames: ' + seen); check(A.phase === 'loose' && d.play.save.feats.menace === 1 && phases().join() === 'reveal', 'loose: ' + phases()); check(Math.hypot(L.wrap(me.x - x), L.wrap(me.z - z)) < 0.01, 'and not a step taken');
    // the first step ends it, and nothing is left
    drive({z:1}); d.sim(6); check(!A.on && A.k === 0 && L.menace === 0 && L.storm.press === 0 && d.runner.press === 0 && fx.pU.uInk.value === 0 && fx.pU.uAura.value.w < 0.01, 'over: ' + A.k); L.phase = hour; d.sim(1 / 60); check(U.uCrkC.value.w === 0, 'no cracks: ' + U.uCrkC.value.w); check(Math.abs(U.uAmb.value.g - amb) < 0.02 && Math.abs(U.uSunC.value.g - light) < 0.02, 'the day is back: ' + [amb, U.uAmb.value.g, light, U.uSunC.value.g]); check(!A.eyes.visible && d.epic.w < 0.01, 'and so is the camera');
  });
});

test('holding it in, calling it off, and when it must not come', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, A = d.aura, fx = d.fx, save = d.play.save, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), reveal = () => HEARD.some(e => e.n === 'menace' && e.phase === 'reveal');
    // held in until the first step: that step has all of it behind it
    d.start(); drive({}); d.put(30, 62, 0, 0); d.sim(1); A.call(); d.sim(8); HEARD.length = 0; drive({z:1, go:true}); d.sim(0.2); check(reveal() && me.v > 150 && !A.on, 'a start with a bang: ' + me.v);
    // too early, and it only fades
    drive({brake:true}); d.sim(6); drive({}); d.sim(1); A.call(); d.sim(2); HEARD.length = 0; drive({z:1, go:true}); d.sim(0.2); check(!reveal() && me.v < 60, 'not yet: ' + me.v);
    // not in the air, not while running, not where there is no ground to stand on, and not if it is turned off
    drive({z:1}); d.put(30, 62, 0, 200); A.call(); d.sim(0.1); check(!A.on, 'not on the run'); drive({}); d.put(30, 62, 0, 0); d.sim(1); d.inp.jump = 0.14; d.sim(0.3); check(me.air, 'in the air'); A.call(); d.sim(0.1); check(!A.on, 'nor in the air'); d.sim(3);
    save.opt.aura = false; A.call(); d.sim(1); check(!A.on, 'turned off'); save.opt.aura = true; A.call(); d.sim(3); check(A.on, 'and on'); Object.assign(save.seen, {moon:1}); d.depart('moon'); d.sim(0.5); check(!A.on, 'it ends when you leave'); d.sim(12); check(A.k === 0, 'gone: ' + A.k); drive({}); d.sim(2); A.call(); d.sim(4); check(A.on && L.id === 'moon', 'the Moon will do');
    // the player's own camera wins at once. With reduced effects: no ink, no bending, no shaking
    d.cam.look = 1.4; d.sim(1); check(d.epic.w < 0.05, 'camera given back: ' + d.epic.w); drive({z:1}); d.sim(5); drive({});
    document.getElementById('pauseBtn').click(); document.getElementById('tab-options').click(); document.querySelector('[aria-label="Reduce effects"]').click(); document.getElementById('resumeBtn').click(); d.sim(2); A.call(); let ink = 0, bend = 0, flash = 0; d.sim(18, () => { ink = Math.max(ink, fx.pU.uImp.value.x); bend = Math.max(bend, fx.pU.uAura.value.w); flash = Math.max(flash, fx.flash); }); check(A.phase === 'loose' && ink === 0 && flash === 0, 'calm: ' + ink + ' ' + flash);
  });
});

test('it comes by itself, after a few steps and a few seconds of standing still', options, () => {
  runPage((d, check) => {
    const me = d.me, A = d.aura, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), stand = sec => { for (let n = 0; n < sec * 60 && !A.on; n++) A.frame(1 / 60, 1 / 60, true, true); };
    // somebody who has only just arrived is reading, not brooding
    d.start(); drive({}); me.km = 0; stand(8); check(!A.on, 'not before the first step: ' + me.km);
    drive({z:1}); d.sim(5); check(me.km > 0.004 && me.km < 0.02, 'a few steps: ' + me.km); drive({}); d.sim(0.6); stand(3); check(!A.on, 'a short rest is only a rest'); d.cam.look = 1; stand(8); check(!A.on, 'not while you look around'); d.cam.look = 0; d.life.show = {t:3}; stand(8); check(!A.on, 'nor at a famous place'); d.life.show = null; stand(5); check(A.on && A.phase === 'gather', 'and then it gathers');
  });
});
