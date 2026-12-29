// OUTRUN_BROWSER=/path/to/chromium node --test test/roam.test.js
// The real page uses Three.js from cdnjs. Use a fresh profile and a copy of the
// page so test saves, simulated input and debug timing never affect a player.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const browser = process.env.OUTRUN_BROWSER;

function runPage(save, exercise) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-test-'));
  try {
    const root = path.resolve(__dirname, '..');
    for (const sub of ['js', 'css']) fs.cpSync(path.join(root, sub), path.join(dir, sub), {recursive:true});
    const page = path.join(dir, 'index.html');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
      .replace('<script src="js/roam.js">', '<script>window.onerror = msg => window.bootError = msg;' +
        'localStorage.setItem("outrunlight.v2",' + JSON.stringify(JSON.stringify(save)) + ');</script>$&')
      .replace('</body>', () => '<script>(' + checks + ')(' + exercise + ')</script></body>');
    fs.writeFileSync(page, html);
    const result = spawnSync(browser, ['--headless', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-sync', '--no-first-run',
      '--user-data-dir=' + path.join(dir, 'profile'), '--window-size=960,600', '--dump-dom', pathToFileURL(page).href],
      {encoding:'utf8', timeout:60000, maxBuffer:4*1024*1024});
    if (result.error) throw result.error;
    const match = result.stdout.match(/<output id="results">([^<]*)<\/output>/);
    assert.ok(match, result.stderr.slice(-1000));
    assert.equal(match[1], 'ok');
  } finally {
    fs.rmSync(dir, {recursive:true, force:true, maxRetries:3});
  }
}

function checks(exercise) {
  const output = document.createElement('output');
  output.id = 'results';
  document.body.appendChild(output);
  const failures = [];
  try {
    const d = window.OL && OL.debug;
    if (!d) throw Error(window.bootError || document.getElementById('problemText').textContent || 'No game');
    d.hold(true);
    d.step(1/60);
    exercise(d, (condition, message) => { if (!condition) failures.push(message); });
  } catch (e) { failures.push(e.stack || e.message); }
  output.textContent = failures.join(' | ') || 'ok';
}

const options = {skip: browser ? false : 'Set OUTRUN_BROWSER to a Chromium executable'};
test('recover valid progress from a damaged save', options, () => {
  runPage({count:null, opt:null, seen:[], times:{downtown:'bad', sea:21.3}, shards:['earth0', null, 'earth0', 'mars99']}, (d, check) => {
    const save = d.play.save;
    check(save.seen.earth && save.count.crash === 0 && save.opt.look === 1, 'default fields');
    check(save.shards.join() === 'earth0' && save.times.sea === 21.3 && !save.times.downtown, 'valid progress');
  });
});

test('free run, controls, saves, sprints and world transitions', options, () => {
  runPage({}, (d, check) => {
    const el = id => document.getElementById(id);
    const key = (code, type = 'keydown') => {
      const e = new KeyboardEvent(type, {code, bubbles:true, cancelable:true});
      document.activeElement.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const up = code => key(code, 'keyup');
    const tick = () => d.sim(1/60);
    const pad = {connected:true, axes:[], buttons:Array.from({length:10}, () => ({pressed:false}))};
    Object.defineProperty(navigator, 'getGamepads', {value:() => pad.connected ? [pad] : []});
    const press = n => { pad.buttons[n].pressed = true; tick(); pad.buttons[n].pressed = false; tick(); };
    press(9);
    check(d.state().mode === 'run', 'Start begins game');
    d.start();
    press(9);
    check(d.state().mode === 'paused', 'Start pauses');
    press(9);
    check(d.state().mode === 'run', 'Start resumes');
    pad.buttons[0].pressed = true; tick(); pad.connected = false; tick();
    check(!d.inp.jumpHeld, 'disconnect releases jump');

    d.put(30, 62, 0, 200); tick();
    const peak = d.me.v;
    key('Space'); key('KeyC'); key('Escape');
    check(!d.inp.jump && !d.inp.slam && !d.inp.jumpHeld, 'pause discards queued input');
    up('Space'); up('KeyC');
    check(+localStorage.getItem('outrunlight.freebest') === peak, 'short speed record');
    el('tab-options').click(); el('camSpeed').focus();
    check(!key('ArrowRight') && !key('Home'), 'keyboard range control');
    el('resumeBtn').click();
    key('ShiftLeft'); key('KeyS'); d.sim(2);
    check(d.me.v === 0 && Math.abs(d.me.yaw) < 0.01, 'braking against throttle');
    up('ShiftLeft'); up('KeyS');
    d.put(30, 62, 0, 0); key('KeyS'); d.sim(0.6); up('KeyS');
    check(d.me.v > 0 && d.me.z > 62, 'backward walk from rest');

    key('ShiftLeft'); key('KeyE'); up('ShiftLeft'); tick();
    check(d.inp.go, 'second accelerator remains held');
    up('KeyE');
    const touch = (id, type, pointerId) => el(id).dispatchEvent(new PointerEvent(type, {pointerId, pointerType:'touch', bubbles:true}));
    touch('jumpBtn', 'pointerdown', 3); touch('goBtn', 'pointerdown', 4);
    window.dispatchEvent(new Event('blur')); tick();
    check(!d.inp.jumpHeld && !d.inp.go && !el('jumpBtn').classList.contains('down'), 'release touch on blur');
    touch('jumpBtn', 'pointerdown', 5); tick();
    check(d.me.air && d.inp.jumpHeld, 'jump after touch cancellation');
    touch('jumpBtn', 'pointercancel', 5); tick();
    check(!d.inp.jumpHeld, 'touch cancel releases jump');

    d.put(205, 532, 0, 0); d.sim(0.05);
    key('Escape'); el('tab-sprints').click(); document.querySelectorAll('#panel button')[5].click(); tick();
    check(!d.play.save.shards.includes('earth32'), 'no distant shard on teleport');
    const sprint = () => {
      key('Escape'); el('tab-sprints').click(); document.querySelector('#panel button').click();
      key('ShiftLeft'); d.sim(5); up('ShiftLeft');
      check(d.play.race()?.r.id === 'downtown', 'sprint start');
    };
    sprint();
    d.play.race().t = 119.96; tick();
    check(el('raceTime').textContent === '2:00.0', 'clock rounds across minutes');
    sprint();
    key('ShiftLeft'); d.sim(15, () => !!d.play.race()); up('ShiftLeft');
    check(d.play.save.times.downtown > 0 && !d.play.race(), 'finish Downtown Dash');
    window.dispatchEvent(new Event('pagehide'));
    check(JSON.parse(localStorage.getItem('outrunlight.v2')).times.downtown === d.play.save.times.downtown, 'record sprint on pagehide');
    d.sim(0.5);
    d.put(30, 62, 0, OL.logic.LIGHT * 1.1);
    key('ShiftLeft'); key('Space'); d.sim(1.65); up('Space');
    check(d.me.trip && !d.me.lb, 'only one transition at a time');
    key('Escape'); el('tab-sprints').click();
    check(document.querySelector('#panel button').disabled, 'no teleport during travel');
    el('resumeBtn').click(); key('ShiftLeft'); key('Space'); up('Space');
    d.sim(3.6); up('ShiftLeft'); d.sim(10);
    check(d.land.id === 'moon' && !d.me.trip && !d.me.lb && d.me.v < 50 && !d.me.air, 'arrival without stored jump or speed');
    for (const world of ['moon', 'mars', 'earth']) {
      if (d.land.id !== world) { d.depart(world); d.sim(3.7); }
      const c = d.land.cars[0];
      d.put(c.x, c.z, 0, 0); tick();
      check(d.land.id === world && d.land.cars.some(car => car.near) === (world === 'earth'), 'traffic in ' + world);
      check(Number.isFinite(d.me.y) && Number.isFinite(d.cam.y), 'finite positions in ' + world);
      d.step(1/60);
    }
    // A slam and a direct collision in one simulation step should score once.
    d.put(30, 62, 0, 120);
    for (const car of d.land.cars) car.near = false;
    Object.assign(d.land.cars[0], {near:true, gone:0, x:d.me.x, y:d.me.y, z:d.me.z});
    Object.assign(d.me, {air:true, slam:true, vy:-100});
    const hits = d.play.save.count.crash;
    tick();
    check(d.play.save.count.crash === hits + 1, 'one crash per car');
  });
});

test('leaving a planet, solid things, air, the mouse and held keys', options, () => {
  runPage({seen:{moon:1, mars:1}}, (d, check) => {
    const L = d.land, me = d.me, hit = {};
    const key = (code, type = 'keydown') => document.activeElement.dispatchEvent(new KeyboardEvent(type, {code, bubbles:true, cancelable:true}));
    const up = code => key(code, 'keyup');
    const drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    const sent = [], event = OL.audio.event;
    OL.audio.event = function (name) { sent.push(name); return event.apply(this, arguments); };
    d.start();

    // Holding jump for a high leap must not throw anyone off the planet. A long hold does it on purpose.
    key('KeyW'); d.put(30, 62, 0, 50000); key('Space'); d.sim(1);
    check(!me.trip && me.holdJ > 0.9, 'a one second jump stays on the planet');
    up('Space'); d.sim(0.1);
    check(!me.trip && me.holdJ === 0, 'letting go cancels leaving');
    d.put(30, 62, 0, 50000); key('Space'); d.sim(1.6); up('Space'); up('KeyW');
    check(me.trip, 'a long hold leaves the planet');
    d.sim(13);

    // Running out of speed inside a building.
    L.travel('earth');
    const block = L.bh.findIndex(h => h > 60 && h < 120), x = (block % 128 + 0.5) * 64, z = (Math.floor(block / 128) + 0.5) * 64;
    const floor = L.ground(x, z), within = () => { L.probe(me.x, me.z, hit, false); return hit.kind === 1 && hit.cell === block; };
    for (const slow of [1000, 25]) {
      drive({z: slow > 100 ? 1 : 0}); d.put(x, z + 4, 0, 3300); d.sim(1 / 60);
      check(within(), 'starts inside the building'); me.v = slow;
      let rose = false;
      d.sim(2, () => { if (within() && me.y > floor + 2) rose = true; return within(); });
      check(!rose && !within(), 'slowing to ' + slow + ' km/h inside a building leaves by the wall, not the roof');
    }

    // Landmarks, met head on at a walk and at a run.
    for (const [world, lx, lz, name] of [['earth', -1560, 300, 'lighthouse'], ['moon', 26, -34, 'lander'], ['mars', -22, -20, 'rover']]) {
      if (L.id !== world) L.travel(world);
      for (const [v, time] of [[5.6, 9], [120, 0.45]]) {
        let inside = 0;
        drive({z:1}); d.put(lx, lz + 12, 0, v);
        d.sim(time, () => { if (Math.hypot(L.wrap(me.x - lx), L.wrap(me.z - lz)) < 1.9) inside++; return true; });
        check(!inside, name + ' is solid at ' + v + ' km/h');
      }
    }

    // Cars, corners included, never overlap a ramp.
    L.travel('earth');
    let overlaps = 0;
    for (let t = 0; t < 600; t++) {
      L._moveCars(0.1);
      for (const c of L.cars) for (const a of [-2.2, 0, 2.2]) for (const b of [-0.95, 0.95]) {
        L.probe(c.x + (c.ns ? b : a), c.z + (c.ns ? a : b), hit, true);
        if (hit.kind === 2) overlaps++;
      }
    }
    check(!overlaps, overlaps + ' car and ramp overlaps');

    // No air on the Moon: no sonic boom, no whirlwind, no Mach number. Thin air on Mars: a slower sound barrier.
    L.travel('moon'); d.play.save.feats = {}; sent.length = 0;
    drive({z:1, go:true}); d.put(0, 30, 0, 700); d.sim(6);
    check(me.v > 1500 && !sent.includes('soundBarrier') && !d.play.save.feats.boom, 'no sound barrier on the Moon');
    check(document.getElementById('unit').textContent !== 'Mach', 'no Mach number on the Moon');
    drive({x:1}); d.put(0, 30, 0, 300); d.sim(9);
    check(!sent.includes('whirl'), 'no whirlwind on the Moon');
    L.travel('mars'); sent.length = 0;
    drive({z:1, go:true}); d.put(0, 30, 0, 600); d.sim(4, () => !me.boomed);
    check(sent.includes('soundBarrier') && me.v > 800 && me.v < 900, 'the sound barrier on Mars is near 818 km/h');

    // No cap on speed that anyone could reach.
    L.travel('earth'); drive({z:1, go:true}); d.put(30, 62, 0, 9.9e29); d.sim(4);
    check(me.v > 1e30 && Number.isFinite(me.x) && Number.isFinite(me.w), 'speed keeps rising');

    // A shader that fails to compile draws nothing but does not stop the game, so look for it.
    d.step(1 / 60);
    const broken = d.fx.r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable);
    check(d.fx.r.info.programs.length > 20 && !broken.length, broken.length + ' broken shaders');

    // The sky near light speed follows the real speed, without a rainbow.
    drive({z:1}); d.put(30, 62, 0, OL.logic.LIGHT * 0.5); d.sim(0.1);
    check(!d.land.dome.material.fragmentShader.includes('rb*rb'), 'no rainbow ring');
    check(Math.abs((d.land.skU.uBeta || {value:0}).value - 0.5) < 0.02, 'stars use the real speed');

    // Freeing the mouse pauses. The Esc that some browsers also send does not undo that.
    d.bot(null); d.put(30, 62, 0, 0); d.sim(0.1);
    let locked = document.getElementById('view');
    Object.defineProperty(document, 'pointerLockElement', {configurable:true, get:() => locked});
    document.dispatchEvent(new Event('pointerlockchange'));
    locked = null; document.dispatchEvent(new Event('pointerlockchange'));
    check(d.state().mode === 'paused', 'freeing the mouse pauses');
    key('Escape'); up('Escape');
    check(d.state().mode === 'paused', 'the same Esc does not resume');
    document.getElementById('resumeBtn').click();

    // Keys held through a pause.
    d.put(30, 62, 0, 0); key('KeyW'); d.sim(0.5); key('KeyP'); up('KeyP'); d.sim(0.1); key('KeyP'); up('KeyP'); d.sim(0.5);
    check(me.v > 5, 'W still works after a pause');
    key('KeyP'); up('KeyP'); up('KeyW'); key('KeyP'); up('KeyP'); d.sim(1);
    check(me.v === 0, 'W released during a pause stays released');
  });
});
