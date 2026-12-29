// OUTRUN_BROWSER=/path/to/chromium node --test test/momentum.test.js
// Momentum: drifts, walls, kicks, the air dash, clean landings, hills, stored speed and the practice route.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-momentum-'));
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
  const d = OL.debug, me = d.me, mo = d.mo, L = d.land, N = OL.motion;
  window.drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false, actHeld:false}, keys));
  window.until = (fn, dt = 1 / 60, max = 6) => { for (let t = 0; t < max; t += dt) { if (fn()) return true; d.sim(dt, null, dt); } return !!fn(); };
  // a tall block of the city with a street on its west side
  const k = L.bh.findIndex((h, i) => h > 60 && i % 128 > 1 && i % 128 < 8 && Math.floor(i / 128) > 105 && Math.floor(i / 128) < 118);
  window.B = {k, x:(k % 128 + .5) * 64, z:(Math.floor(k / 128) + .5) * 64, w:L.bw[k], d:L.bd[k]};
  window.FLAT = [-1740, -620];
  window.climb = v => { d.put(B.x - B.w - 9, B.z, -Math.PI / 2, v || 200); drive({go:true}); return until(() => me.climb, 1 / 60, 2); };
  window.graze = (v, off = 0) => { d.put(B.x - B.w - 4, B.z + B.d - 2 + off, -.6, v); drive({go:true}); return until(() => me.wall, 1 / 60, 2); };
  /** Runs the practice route. It only says which controls to hold; the device in use turns that into real events. */
  window.pilot = send => {
    const D = d.drill; let n = 0, jumped = false, slid = false, turned = false;
    while (!D.done && D.on && n++ < 60 * 60) {
      const a = -1560 - L.wrap(me.x), e = L.wrap(me.z) + 620, k = {go:true}; let want = 0;
      if (!turned && e < 17) { k.go = false; k.brake = true; k.left = true; if (me.yaw > 1.4) turned = true; }
      else {
        if (turned) want = Math.PI / 2 - Math.max(-.5, Math.min(.5, e * .035)); else want = Math.max(-.3, Math.min(.3, (L.wrap(me.x) + 1560) * .03));
        const off = want - me.yaw; if (off > .05) k.left = true; if (off < -.05) k.right = true;
        if (turned && a > 74 && a < 89) { k.act = true; if (mo.mode === 'slide') slid = true; }
        if (D.k === 4 && !me.air && !me.climb && a > 205 && !jumped) { k.jump = true; jumped = true; }
        if (me.air && jumped && !mo.dashed && me.airT > .2 && a < 240) k.act = n % 2 === 0;
      }
      send(k); d.sim(1 / 60);
    }
    return {done:D.done, slid, t:D.t, k:D.k, did:Object.keys(D.did || {}).join()};
  };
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

// ------------------------------------------------------------------------------------------- the rules, without a page
const N = require(path.join(root, 'js/momentum.js')), near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, `${m || ''} ${a} should be ${b}`);

test('the rules: drifts, kicks, landings, hills, stored speed and gates', () => {
  for (const v of [60, 100, 400, 3200, 1e6]) for (const place of Object.keys(N.GRIP)) for (const f of [0, 1]) { const k = N.keep90(v, place, f); assert.ok(k >= .8 && k <= .95, `${v} ${place} keeps ${k}`); }
  near(N.keep(.9, Math.PI / 2), .9, 1e-12); near(Math.pow(N.keep(.9, Math.PI / 20), 10), .9, 1e-12, 'ten small steps cost the same as one big one');
  // kicks: neutral goes straight out, aimed goes where you point, never into the wall
  const flat = N.kick(0, 1, null, null); near(flat.x, 0, 1e-9); near(flat.z, 1, 1e-9); assert.equal(flat.aimed, false);
  assert.equal(N.kick(0, 1, {x:0, z:-1}, null).aimed, false, 'running at the wall is not aiming');
  for (let a = 0; a < 6.28; a += .1) for (const t of [null, {x:1, z:0}, {x:-1, z:0}]) { const k = N.kick(0, 1, {x:Math.sin(a), z:Math.cos(a)}, t); near(Math.hypot(k.x, k.z), 1, 1e-9); assert.ok(k.z >= .449, 'clear of the wall'); }
  assert.ok(N.kick(0, 1, {x:.7, z:-.7}, null).x > .8 && N.kick(0, 1, {x:-.7, z:-.7}, null).x < -.8, 'left and right differ');
  near(N.contact(2, 0, 20), Math.sqrt(.2), 1e-9); assert.equal(N.contact(0, -5, 20), 0);
  // a hill gives back exactly what it took
  let v = 200; for (let i = 0; i < 100; i++) v = N.slope(v, -.2, 9.8); assert.ok(v < 190); for (let i = 0; i < 100; i++) v = N.slope(v, .2, 9.8); near(v, 200, 1e-6);
  assert.equal(N.store(149), 0); assert.ok(N.store(200) < 100 && N.store(1e9) === 400); let s = 300; for (let t = 0; t < 8; t += .01) s = N.spill(s, t, .01); assert.equal(s, 0, 'it runs out');
  // gates in one long step, in the order they were passed
  assert.deepEqual(N.crossed([[0, -900], [0, -300], [50, -500], [0, -600]], 0, -1000, 9).map(q => q.i), [1, 3, 0]); assert.equal(N.sweep(0, 20, 0, 5, 9), -1, 'moving away');
  // floor, wall and ceiling of the vault are one surface
  let p = N.vault(-N.ROUND); for (let u = -N.ROUND; u <= N.ROUND; u += .01) { const q = N.vault(u); assert.ok(Math.hypot(q.x - p.x, q.y - p.y) < .03 || u === -N.ROUND, 'connected at ' + u); p = q; }
});

test('the rules: controls can move, and odd saves fall back', () => {
  const k = N.readKeys(null); assert.deepEqual(k, N.KEYS); assert.deepEqual(N.readKeys({act:'KeyW', jump:7, slam:'KeyV'}), {...N.KEYS, slam:'KeyV'}); assert.deepEqual(N.readKeys({act:'Space'}), N.KEYS, 'doubled'); assert.deepEqual(N.readPads({act:9, jump:'x', slam:3, again:1}), {...N.PADS, slam:3, again:1});
  assert.equal(N.bind(k, 'act', 'KeyC'), true); assert.equal(k.act, 'KeyC'); assert.equal(k.slam, 'KeyR', 'they swap'); assert.equal(N.bind(k, 'act', 'KeyP'), false); assert.equal(N.bind(k, 'act', 'KeyA'), false);
  const m = N.keyMap(k); assert.equal(m.KeyC, 'act'); assert.equal(m.KeyE, 'go'); assert.equal(m.KeyW, 'f');
});

// ----------------------------------------------------------------------------------------------------- in the game
test('braking, drifting and stored speed, at 30, 60 and 120 frames a second', options, () => {
  runPage((d, check) => {
    const me = d.me, mo = d.mo, kept = {};
    for (const v of [100, 600, 3000]) for (const f of [30, 60, 120]) {
      d.put(...FLAT, 0, v); drive({x:-1, brake:true}); check(until(() => Math.abs(me.yaw) >= Math.PI / 2, 1 / f, 3), 'turns at ' + v); const k = me.v / v; check(k >= .8 && k <= .95, `${v} km/h at ${f}: kept ${k}`); (kept[v] = kept[v] || []).push(k); check(mo.state() === 'drift' && me.slip > .3, 'body leads the way');
    }
    for (const v in kept) check(Math.max(...kept[v]) - Math.min(...kept[v]) < .01, 'frame rate changes the drift at ' + v + ': ' + kept[v]);
    // one long frame is no way round
    d.put(...FLAT, 0, 600); drive({x:-1, brake:true}); d.sim(.05, null, .05); check(me.v < 600 && me.v > 540 && Number.isFinite(me.x), 'long frame');
    // Focus tightens the line
    const wide = f => { d.put(...FLAT, 0, 600); drive({x:-1, brake:true, focus:f}); let run = 0, x = me.x, z = me.z; until(() => { run += Math.hypot(d.land.wrap(me.x - x), d.land.wrap(me.z - z)); x = me.x; z = me.z; return me.yaw >= Math.PI / 2; }, 1 / 60, 9); return run; }; const w0 = wide(false), w1 = wide(true); check(w1 < w0 * .75, 'Focus: ' + w0 + ' then ' + w1); drive({}); d.sim(1);
    // no steering: straight, and as hard as ever
    d.put(...FLAT, 0, 600); drive({brake:true}); d.sim(.5); check(me.yaw === 0 && mo.mode === '' && me.v < 160, 'neutral brake ' + me.v + ' ' + me.yaw);
    d.put(...FLAT, 0, 600); drive({brake:true, x:.2}); d.sim(.5); check(me.yaw === 0 && mo.mode === '', 'a nudge is not steering');
    // a hard stop coils once
    d.put(...FLAT, 0, 900); drive({brake:true}); d.sim(2); check(me.v === 0 && mo.store > 100 && mo.store <= 400, 'coiled ' + mo.store); drive({go:true}); d.sim(1 / 30); check(me.v > 100 && me.v < 420 && mo.store === 0, 'sprung ' + me.v);
    const v1 = me.v; drive({}); d.sim(1 / 60); drive({go:true}); d.sim(1 / 60); check(me.v < v1 * 1.02, 'only once');
    d.put(...FLAT, 0, 900); drive({brake:true}); d.sim(2); drive({}); d.sim(6); check(mo.store === 0, 'it fades'); d.put(...FLAT, 0, 900); drive({brake:true}); d.sim(2); d.put(...FLAT, 0, 0); check(mo.store === 0, 'a move clears it');
    // the charged start and this one do not add up
    d.put(...FLAT, 0, 900); drive({brake:true}); d.sim(2); const s = mo.store; d.aura.k = .9; d.aura.on = true; d.aura.phase = 'gather'; drive({go:true}); d.sim(1 / 30); check(me.v < Math.max(s, 160) * 1.05, 'the stronger of the two: ' + me.v + ' from ' + s); d.aura.end && d.aura.end();
    // taps give nothing
    d.put(...FLAT, 0, 400); let top = 400; for (let i = 0; i < 40; i++) { drive({brake:true}); d.sim(.05); drive({x:0, z:1}); d.sim(.05); top = Math.max(top, me.v); } check(top <= 400 && mo.store === 0, 'brake taps ' + top);
  });
});

test('walls: thresholds, running, corners, kicks and the seam of the world', options, () => {
  runPage((d, check) => {
    const me = d.me, mo = d.mo, L = d.land, N = OL.motion;
    // 45
    for (const [v, up] of [[44.9, false], [45, true], [45.1, true]]) { d.put(B.x - B.w - .3, B.z, -Math.PI / 2, v); drive({x:0, z:1}); d.sim(1 / 30); check(me.climb === up, v + ' km/h at a wall'); }
    // 3,200
    for (const [v, ghost] of [[3199, false], [3200, false], [3201, true]]) { d.put(B.x - B.w - 20, B.z, -Math.PI / 2, v); drive({z:1}); d.sim(1 / 12); check(me.climb === !ghost && (!ghost || me.wasPhased || me.phased || me.x > B.x - B.w), v + ' km/h: ' + mo.state()); }
    // 48, on water
    for (const [v, on] of [[47.9, false], [48, false], [48.2, true]]) { d.put(-2300, -620, Math.PI / 2, v); drive({z:1}); d.cam.yaw = Math.PI / 2; d.sim(.1); check((me.y > -.1) === on, v + ' km/h on water: ' + me.y + ' at ' + me.v); }
    // 1,080: the same speed on the ground up to it, compressed above, never less
    for (const v of [1079, 1080, 1081]) { d.put(...FLAT, 0, v); const w = me.w; check(v <= 1080 ? Math.abs(w - v / 3.6) < 1e-6 : w > 300 && w < v / 3.6 + .3, 'pace at ' + v + ': ' + w); }
    // along a wall, at three frame rates: held off the ground, no free speed, then off its end
    for (const f of [20, 30, 60, 120]) {
      check(graze(200), 'touches the wall at ' + f); check(me.v < 215 && me.yaw === 0 && !me.climb, 'keeps the part along the wall: ' + me.v); drive({z:1}); const v = me.v, y = me.y; let in_ = false, runs = 0; until(() => { const o = {}; L.probe(me.x, me.z, o, false); if (o.kind === 1 && o.g > me.y + .7) in_ = true; if (me.wall) runs++; return !me.wall; }, 1 / f, 3); check(runs / f > .2 && !in_, 'ran ' + runs / f + ' s, inside: ' + in_); check(me.v <= v + .01 && me.air && me.y > y + .4, 'leaves its end: ' + me.v + ' from ' + v);
    }
    // letting go drops you, and the same wall does not catch you at once
    graze(200); drive({}); d.sim(.3); check(!me.wall && me.air, 'let go'); 
    // grazing over and over adds nothing
    let top = 0; d.put(B.x - B.w - 4, B.z + B.d - 2, -.6, 200); drive({z:1}); for (let i = 0; i < 240; i++) { d.cam.yaw = -.6; d.sim(1 / 60); top = Math.max(top, me.v); } check(top <= 200.5, 'grazing ' + top);
    // a head-on kick reverses, an aimed one goes where you point
    check(climb(), 'climbs'); d.sim(.1); d.inp.jump = .14; d.sim(1 / 60); const neutral = me.yaw; check(me.air && Math.abs(neutral - Math.PI / 2) < .05 && me.vy > 15, 'neutral kick ' + neutral);
    climb(); d.sim(.1); d.cam.yaw = -Math.PI / 2; drive({x:-1, z:.3, go:true}); d.inp.jump = .14; d.sim(1 / 60); const left = me.yaw; climb(); d.sim(.1); d.cam.yaw = -Math.PI / 2; drive({x:1, z:.3, go:true}); d.inp.jump = .14; d.sim(1 / 60); const right = me.yaw;
    check(Math.sin(left) > .4 && Math.sin(right) > .4 && Math.abs(left - right) > 1.5 && Math.abs(left - neutral) > .5, 'aimed ' + [left, right]);
    // kicks from wall to wall: between the paired walls of the practice route
    d.drill.begin(); d.sim(.1); d.put(-1560 - 122, -620, Math.PI / 2 + .35, 150); drive({go:true}); let kicks = 0, sides = []; for (let i = 0; i < 200 && kicks < 3; i++) { d.sim(1 / 60); if (me.wall || me.climb) { const o = me.wall || me.climbN; sides.push(o.z); d.cam.yaw = Math.PI / 2; d.inp.jump = .14; drive({x:-.8 * o.z, z:.6, go:true}); d.sim(1 / 60); drive({go:true}); if (me.air && !me.wall) kicks++; } } check(kicks >= 2 && sides[0] === -sides[1], 'wall to wall: ' + kicks + ' ' + sides);
    // an inner corner: along the side wall, into the face ahead
    d.put(-1560 - 160, -620 + 3, Math.PI / 2 + .5, 120); drive({go:true}); check(until(() => me.wall, 1 / 60, 1), 'on the side wall'); drive({go:true}); check(until(() => me.climb, 1 / 60, 2), 'up the wall in the corner: ' + mo.state()); check(until(() => !me.climb, 1 / 60, 3) && me.y > 10 && Number.isFinite(me.v), 'over the edge'); d.drill.leave();
    // the seam of the world, at x = z = 4096
    const at = L.probe; L.probe = function (x, z, o, g) { at.call(this, x, z, o, g); const a = L.wrap(x - 4096), b = L.wrap(z - 4096); if (!g && a > 0 && a < 8 && Math.abs(b) < 40) { o.kind = 1; o.cell = 2e6; o.g = 90; } return o; }; const slip = L.slip; L.slip = function (x, z, k, s, o) { if (k !== 2e6) return slip.call(this, x, z, k, s, o); o.z = 0; o.x = -Math.min(s, L.wrap(x - 4096) + .5); return o; };
    d.put(4096 - 4, 4096 + 25, -.6, 200); me.y = 40; me.air = true; drive({go:true}); check(until(() => me.wall, 1 / 60, 1), 'wall at the seam'); let far = 0; until(() => { far = Math.max(far, Math.abs(L.wrap(me.x - 4095.5))); return !me.wall; }, 1 / 60, 3); check(far < .2, 'stays on it across the seam: ' + far); L.probe = at; L.slip = slip;
    // braking inside one of the route's own blocks lets you out by the wall
    d.drill.begin(); d.sim(.1); d.put(-1560 - 198, -620, 0, 5000); d.sim(.001); drive({brake:true}); me.v = 20; d.sim(2); const o = {}; L.probe(me.x, me.z, o, false); check(o.kind !== 1 && me.y < 6 && !me.climb && !me.wall, 'slips out ' + o.kind + ' ' + me.y); d.drill.leave();
  });
});

test('in the air: one dash, clean landings, slides, hills and nothing for free', options, () => {
  runPage((d, check) => {
    const me = d.me, mo = d.mo, L = d.land, act = () => { d.inp.act = .12; }, hop = v => { d.put(...FLAT, 0, v); drive({z:1}); d.inp.jump = .14; d.sim(1 / 30); };
    // one dash to a flight, not even walls give another
    hop(200); d.sim(.2); const yaw = me.yaw, v0 = me.v; d.cam.yaw = 0; drive({x:1}); act(); d.sim(1 / 60); check(mo.dashed && Math.abs(me.yaw - yaw) > 1.2 && me.v <= v0 && mo.push > 20, 'dash ' + me.yaw); drive({z:1}); d.sim(.1); const y2 = me.yaw, p2 = mo.push; d.cam.yaw = y2; drive({x:-1}); act(); d.sim(1 / 60); check(mo.push < p2 && Math.abs(me.yaw - y2) < .3, 'no second dash ' + (me.yaw - y2));
    drive({z:1}); check(until(() => !me.air, 1 / 60, 4) && !mo.dashed, 'landing gives it back');
    check(climb(), 'at a wall'); d.inp.jump = .14; d.sim(.3); act(); d.sim(1 / 60); check(mo.dashed, 'dash after a kick'); me.yaw = d.cam.yaw = -Math.PI / 2; drive({go:true}); check(until(() => me.climb || me.wall, 1 / 60, 2) && mo.dashed, 'the wall keeps it spent'); d.inp.jump = .14; d.sim(.3); mo.push = 0; act(); d.sim(1 / 60); check(mo.push === 0, 'still spent after the kick');
    // double jump and slam are where they were
    hop(200); d.sim(.2); const vy = me.vy; d.inp.jump = .14; d.sim(1 / 60); check(me.dj === 1 && me.vy > vy, 'double jump'); d.sim(.3); d.inp.slam = .15; d.sim(1 / 60); check(me.slam, 'slam'); until(() => !me.air);
    // the landing window
    for (const f of [30, 60, 120]) { hop(200); until(() => me.vy < 0 && mo.landing() < .1, 1 / f, 3); const n = mo.clean || 0; act(); until(() => !me.air, 1 / f, 1); d.sim(1 / f, null, 1 / f); check((mo.clean || 0) === n + 1 && !mo.dashed, 'clean at ' + f); }
    { hop(200); until(() => me.vy < 0 && mo.landing() < .3); const n = mo.clean; act(); until(() => !me.air); d.sim(.1); check(mo.clean === n, 'too early is a dash'); }
    { hop(200); d.sim(.1); const n = mo.clean; until(() => { act(); return !me.air; }, 1 / 60, 3); check(mo.clean === n, 'hammering is not timing'); }
    // a jump pressed at the same moment is still a jump
    hop(200); me.dj = 1; until(() => me.vy < 0 && mo.landing() < .08, 1 / 60, 3); act(); d.inp.jump = .14; until(() => !me.air || me.vy > 0, 1 / 60, 1); d.sim(1 / 20); check(me.air && me.vy > 0, 'the jump still happens');
    // clean landings do not feed on themselves
    d.put(...FLAT, 0, 200); drive({z:1}); let top = 200; for (let i = 0; i < 8; i++) { d.inp.jump = .14; d.sim(1 / 20); until(() => me.vy < 0 && mo.landing() < .1, 1 / 60, 3); act(); until(() => !me.air); d.sim(.1); top = Math.max(top, me.v); } check(top < 203, 'landings give no speed: ' + top);
    // sliding: low, slower, and up again when there is room
    d.drill.begin(); d.sim(.1); d.put(-1560 - 60, -620, Math.PI / 2, 150); drive({go:true, actHeld:true}); act(); d.sim(1 / 60); check(mo.state() === 'slide', 'slides'); check(until(() => L.wrap(me.x) < -1560 - 90, 1 / 60, 3) && me.v > 100, 'under the bar at ' + me.v);
    d.put(-1560 - 82.5, -620, Math.PI / 2, 40); act(); drive({go:false}); d.sim(1 / 60); check(until(() => mo.tight, 1 / 60, 3), 'under it'); d.sim(.1); check(mo.mode === 'slide', 'no room to stand'); check(until(() => mo.mode === '', 1 / 60, 9) && !L.extra.low(me.x, me.z, me.y), 'stands up behind it'); d.put(-1560 - 75, -620, Math.PI / 2, 150); drive({go:true}); until(() => mo.mode === 'slide', 1 / 60, 1); check(me.v < 125, 'running into it costs speed ' + me.v);
    // downhill gives, uphill takes, accelerating always wins
    d.put(-1560 - 260, -620, Math.PI / 2, 100); drive({z:1}); d.sim(1.5); const down = me.v; check(down > 110 && down < 200, 'down the ramp ' + down); d.put(-1560 - 325, -620, -Math.PI / 2, 100); d.sim(.8); check(me.v < 98, 'up it ' + me.v); d.put(-1560 - 325, -620, -Math.PI / 2, 60); drive({go:true}); d.sim(.5); check(me.v > 60, 'accelerating uphill ' + me.v);
    // the ceiling: only with speed, and a safe way down
    const V = L.extra.vault, enter = v => { d.put(V.x, V.z - 2, 0, v); drive({x:1, z:.5}); }; enter(240); let most = 0, roll = 0; until(() => { most = Math.max(most, mo.on ? mo.on.c ? Math.abs(mo.on.c.roll) : 0 : 0); roll = Math.max(roll, Math.abs(mo.roll)); return L.wrap(me.z) < V.z - V.len - 1; }, 1 / 60, 3); check(most > 2.5 && roll > 2, 'ran the ceiling ' + most); check(until(() => !me.air, 1 / 60, 4) && me.y < 9, 'back on the ground');
    enter(240); until(() => mo.on && mo.on.c && Math.abs(mo.on.c.roll) > 2, 1 / 60, 2); me.v = 100; d.sim(1 / 20); check(!mo.on && me.air, 'too slow lets go'); check(until(() => !me.air, 1 / 60, 3) && Math.abs(mo.roll) < .6 || (d.sim(.4), Math.abs(mo.roll) < .1), 'upright again'); d.drill.leave(); check(!L.extra, 'and the island is as it was');
    // travel cancels everything
    climb(); drive({}); d.depart('moon'); d.sim(.1); check(!me.wall && !me.climb && mo.mode === '' && mo.store === 0, 'travel clears'); d.sim(9); check(L.id === 'moon' && mo.state() !== 'wall', 'arrived');
    check(!SAID.length, SAID.join(' ; '));
  });
});

test('gates at any speed, and the camera stays out of walls', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, S = d.drill;
    for (const v of [300, 3000, 1e6, 1e9]) { S.begin(); d.sim(.05); S.k = 5; d.put(-1560 - 300, -620, Math.PI / 2, 0); drive({}); d.sim(1 / 60); d.put(-1560 - 300, -620, Math.PI / 2, v); S.on = true; drive({z:1}); d.sim(1 / 60); let n = 0; while (S.k < 6 && n++ < 60) d.sim(.05, null, .05); check(S.k >= 6, 'gate at ' + v); }
    // two gates in one frame count as two
    S.begin(); d.sim(.05); S.k = 5; d.put(-1560 - 330, -620, Math.PI / 2, 0); drive({}); d.sim(1 / 60); d.put(-1560 - 330, -620, Math.PI / 2, 1e9); drive({z:1}); let most = 0; for (let i = 0; i < 12 && !S.done; i++) { const k = S.k; d.sim(.05, null, .05); most = Math.max(most, S.k - k); } check(S.done && most === 2, 'both in one step: ' + most); S.leave();
    // sprints too, as fast as you like
    for (const v of [2000, 1e8]) { d.play.stopRace(); d.play.relocate(); d.put(0, -290, 0, 100); drive({go:true}); for (let i = 0; i < 200 && !d.play.race(); i++) d.sim(1 / 60); check(d.play.race(), 'sprint starts'); d.put(0, -400, 0, v); drive({z:1}); let n = 0; while (d.play.race() && n++ < 200) d.sim(1 / 30, null, 1 / 30); check(d.play.save.times.downtown > 0, 'all gates at ' + v); delete d.play.save.times.downtown; }
    // along a wall, up it and off it, the eye is never inside a building
    const o = {}; const mo = d.mo, bad = []; let seen = 0; const look = () => { const c = CAM(); L.probe(me.x + c.x, me.z + c.z, o, false); seen++; if (o.kind === 1 && o.g > c.y + .1) bad.push([mo.state(), me.w.toFixed(0), c.x.toFixed(1), c.y - me.y, c.z.toFixed(1)].join('/')); }; window.CAM = () => d.camera.position;
    for (const go of [() => graze(200), () => climb(300)]) { go(); for (let i = 0; i < 40; i++) { d.sim(1 / 60); look(); if (i === 12) d.inp.jump = .14; } } check(seen > 60 && !bad.length, 'camera in a wall ' + bad.length + ' ' + bad.slice(0, 9) + ' of ' + seen);
  });
});

test('the practice route with keys, gamepad and touch, and controls that move', options, () => {
  runPage((d, check) => {
    const el = id => document.getElementById(id), S = d.drill, me = d.me, saved = () => JSON.parse(localStorage.getItem('outrunlight.v2') || '{}');
    d.start(); el('pauseBtn').click(); el('tab-sprints').click(); [...el('panel').querySelectorAll('button')].find(b => b.textContent === 'Start').click(); d.sim(1 / 60); check(S.on && d.state().mode === 'run', 'starts from the menu');
    // keyboard
    const down = {}, press = (c, on) => { if (!!down[c] === on) return; down[c] = on; window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', {code:c, bubbles:true})); };
    const keys = act => k => { press('ShiftLeft', !!k.go); press('KeyS', !!k.brake); press('KeyA', !!k.left); press('KeyD', !!k.right); press('Space', !!k.jump); press(act, !!k.act); };
    let r = pilot(keys('KeyR')); check(r.done && r.slid && /drift/.test(r.did) && /slide/.test(r.did), 'keyboard ' + JSON.stringify(r)); const first = r.t; keys('KeyR')({}); d.sim(.1); check(d.play.save.practice > 0, 'best kept');
    press('KeyT', true); press('KeyT', false); d.sim(1 / 60); check(S.on && S.k === 0 && !S.done && S.t < .1 && Math.abs(d.land.wrap(me.x) + 1560) < 1, 'at once from the start');
    // moved keys work, are saved, and the old one is free
    el('pauseBtn').click(); el('tab-options').click(); const row = t => [...el('panel').querySelectorAll('.bindlist p')].find(p => p.firstChild.textContent.startsWith(t)); row('Air dash').querySelector('button').click(); window.dispatchEvent(new KeyboardEvent('keydown', {code:'KeyV', bubbles:true, cancelable:true})); check(row('Air dash').querySelector('button').textContent === 'V', 'shows the new key'); el('resumeBtn').click(); d.play.flush(); check(saved().opt.keys.act === 'KeyV', 'saved');
    S.again(); r = pilot(keys('KeyV')); check(r.done && r.slid, 'moved key ' + JSON.stringify(r)); keys('KeyV')({});
    // gamepad
    const pad = {connected:true, axes:[0, 0, 0, 0], buttons:Array.from({length:17}, () => ({pressed:false, value:0}))}; Object.defineProperty(navigator, 'getGamepads', {value:() => pad.connected ? [pad] : [], configurable:true}); const b = (n, on) => { pad.buttons[n] = {pressed:!!on, value:on ? 1 : 0}; };
    const stick = k => { b(7, k.go); b(6, k.brake); b(0, k.jump); b(5, k.act); pad.axes[0] = k.left ? -1 : k.right ? 1 : 0; }; b(3, true); d.sim(1 / 60); b(3, false); check(S.k === 0 && S.t < .1, 'Y starts again'); r = pilot(stick); check(r.done && r.slid, 'gamepad ' + JSON.stringify(r)); stick({}); d.sim(1 / 60); pad.connected = false;
    // touch: thumb on the stick, the other on one button at a time
    const finger = (type, target, id, x, y) => target.dispatchEvent(new PointerEvent(type, {pointerId:id, pointerType:'touch', isPrimary:id === 1, clientX:x, clientY:y, bubbles:true, cancelable:true})), held = {}; finger('pointerdown', el('view'), 1, 90, 180); d.sim(1 / 60); check(d.state().touch, 'touch'); S.again();
    let most = 0; const thumb = k => { const x = k.left ? -1 : k.right ? 1 : 0; finger('pointermove', window, 1, 90 + (k.brake ? x * 34 : x * 52), 180 + (k.brake ? 40 : 0)); const want = k.act ? 'actBtn' : k.jump ? 'jumpBtn' : k.go ? 'goBtn' : ''; ['actBtn', 'jumpBtn', 'goBtn'].forEach(n => { if (held[n] && n !== want) { finger('pointerup', window, 2, 0, 0); held[n] = false; } }); if (want && !held[want]) { finger('pointerdown', el(want), 2, 400, 200); held[want] = true; } most = Math.max(most, Object.values(held).filter(Boolean).length); };
    r = pilot(thumb); check(r.done && r.slid && most === 1, 'touch, one thumb each ' + JSON.stringify(r)); thumb({}); finger('pointerup', window, 1, 90, 180); check(getComputedStyle(el('slamBtn')).display !== 'none', 'slam has a button');
    d.put(-1740, -500, 0, 100); d.inp.jump = .14; d.sim(.1); me.y += 25; d.sim(.1); finger('pointerdown', el('slamBtn'), 3, 0, 0); d.sim(1 / 30); check(me.slam || !me.air, 'slam by touch'); finger('pointerup', window, 3, 0, 0);
    check(d.play.save.shards.length === 0 && Object.keys(d.play.save.times).length === 0, 'practice leaves sprints and shards alone'); check(!SAID.length, SAID.join(' ; '));
  });
});

test('a save without controls gets the usual ones', options, () => {
  runPage((d, check) => { // runs on a fresh page: the reader is what matters
    const s = d.play.save; check(s.opt.keys.act === 'KeyR' && s.opt.pad.act === 5 && s.opt.show === false && s.practice === 0, 'defaults ' + JSON.stringify(s.opt)); check(OL.motion.readKeys('x').go === 'ShiftLeft' && OL.motion.readPads([1]).slam === 1, 'odd values');
  });
});
