// OUTRUN_BROWSER=/path/to/chromium node --test test/storm.test.js
// Thunderstorms, and the world answering when you pass: rain that hangs in slow time, thunder that keeps to the speed of sound, windows that heal.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-storm-'));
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

test('a storm: it builds, soaks the ground, hangs in slow time, and blows over', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, W = d.storm, S = L.storm, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), off = () => W.rain.material.uniforms.uOff.value.y;
    d.start(); drive({}); d.put(30, 62, 0, 0); d.sim(3); check(!W.phase && S.k === 0 && !W.rain.visible, 'fair weather first');
    d.sim(400); check(!W.phase, 'none comes by itself while a test is running');
    const fog = L.U.uFogR.value.x, light = L.U.uSunC.value.g; HEARD.length = 0; W.call(true); check(W.phase === 'build' && HEARD.some(e => e.n === 'storm'), 'called'); d.sim(11.5); check(W.phase === 'rage' && S.k > 0.8, 'it rages: ' + S.k); d.sim(9);
    check(S.rain > 0.9 && S.wet > 0.6 && W.rain.visible, 'rain ' + S.rain + ', wet ' + S.wet); check(L.U.uNight.value > 0.45 && L.U.uFogR.value.x < fog * 0.4 && L.U.uSunC.value.g < light, 'dark, and lamps are lit');
    // the drops belong to the world: a slow second lets them fall a quarter as far
    let a = off(); d.sim(1); const fast = (a - off() + 2800) % 2800; drive({z:1, focus:true, go:true}); d.sim(1.5); check(me.focus > 0.8, 'slow motion'); a = off(); d.sim(1); const slow = (a - off() + 2800) % 2800; check(fast > 18 && slow < fast * 0.4, 'they hang in the air: ' + slow.toFixed(1) + ' and not ' + fast.toFixed(1));
    drive({}); W.call(false); d.sim(40); check(!W.phase && S.k === 0 && !W.rain.visible && Math.abs(L.U.uFogR.value.x - fog) < 1, 'over: ' + S.k); d.sim(70); check(S.wet === 0, 'dry again: ' + S.wet);
    // other places, other weather. None where there is no air
    Object.assign(d.play.save.seen, {moon:1, mars:1}); W.call(true); d.sim(14); d.depart('moon'); d.sim(9); check(L.id === 'moon' && !W.phase && S.k === 0 && !W.can(), 'it stays behind'); W.call(true); check(!W.phase, 'no weather on the Moon');
    d.depart('mars'); d.sim(9); W.call(true); d.sim(14); check(W.kind === 'dust' && S.rain === 0 && S.dust > 0.9 && S.wet === 0, 'dust on Mars: ' + W.kind);
  });
});

test('lightning first, thunder at the speed of sound, and never too many flashes', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, W = d.storm, S = L.storm, F = d.play.save.feats, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), heard = n => HEARD.filter(e => e.n === n);
    const calm = () => { W.call(true); W.phase = 'rage'; W.t = 0; W.len = 1e6; W.wait = 1e6; S.k = 1; d.sim(0.1); };
    d.start(); drive({}); d.put(30, 62, 0, 0); d.sim(2); calm(); HEARD.length = 0;
    W.strike(0, -686); const t0 = d.fx.real; d.sim(0.05); check(S.flash > 0.3, 'seen at once: ' + S.flash); d.sim(1.7); check(!heard('thunder').length, 'not heard yet'); d.sim(0.6); check(heard('thunder').length === 1 && Math.abs(heard('thunder')[0].at - t0 - 2) < 0.1, 'two seconds for 686 metres: ' + (heard('thunder')[0] || {at:0}).at);
    // faster than sound, it never catches up. Slower, it does
    HEARD.length = 0; drive({z:1, go:true}); d.put(30, 62, 0, 2200); W.strike(0, 60); d.sim(1); check(!heard('thunder').length, 'ahead of it'); d.sim(8, () => { me.v = Math.min(me.v, 2400); }); check(!heard('thunder').length && F.thunder === 1, 'for good: ' + F.thunder);
    HEARD.length = 0; drive({z:1}); d.put(30, 62, 0, 400); W.strike(0, 200); d.sim(3); check(heard('thunder').length === 1, 'and here it comes');
    // a whole raging storm, watched for brightness: at most two flashes in any second, and calmer with reduced effects
    for (const calmer of [false, true]) { drive({}); d.put(30, 62, 0, 0); if (calmer) { document.getElementById('pauseBtn').click(); document.getElementById('tab-options').click(); document.querySelector('[aria-label="Reduce effects"]').click(); document.getElementById('resumeBtn').click(); } check(document.getElementById('game').classList.contains('calm') === calmer, 'reduced: ' + calmer); calm(); W.wait = 0; const peaks = []; let was = 0, up = false, most = 0; d.sim(90, () => { const f = S.flash; most = Math.max(most, f); if (f > was + 0.08) { if (!up) peaks.push(d.fx.real); up = true; } else if (f < was - 0.001) up = false; was = f; }); let worst = 0; for (const p of peaks) worst = Math.max(worst, peaks.filter(q => q >= p && q < p + 1).length); check(peaks.length > 8 && worst <= 2, 'flashes in one second: ' + worst + ' of ' + peaks.length); check(calmer ? most < 0.3 : most <= 1, 'as bright as ' + most); W.wait = 1e6; }
  });
});

test('the sound barrier opens the sky, and lightning can strike you', options, () => {
  runPage((d, check) => {
    const me = d.me, W = d.storm, S = d.land.storm, F = d.play.save.feats, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    d.start(); drive({}); d.put(30, 62, 0, 0); d.sim(1); W.call(true); W.phase = 'rage'; W.t = 0; W.len = 1e6; W.wait = 1e6; S.k = 1; d.sim(1);
    drive({z:1, go:true}); d.put(30, 62, 0, 1100); let n = 0; while (W.phase === 'rage' && n++ < 900) d.sim(1 / 60); check(W.phase === 'open' && F.storm === 1 && me.v > 1200, 'blown open at ' + me.v); d.sim(6); check(S.k < 0.05 && S.rain === 0, 'clear: ' + S.k); d.sim(8); check(!W.phase, 'and over');
    // struck: charged, faster, and unhurt
    W.call(true); W.phase = 'rage'; W.t = 0; W.len = 1e6; S.k = 1; let struck = 0; for (let i = 0; i < 400 && !struck; i++) { if (me.v < 1300 || me.v > 9000) d.put(30, 62, 0, 1400); W.wait = 0; d.sim(0.4); if (me.volt > 0) struck = me.volt; if (W.phase !== 'rage') { W.phase = 'rage'; S.k = 1; } } check(struck > 0 && F.charged === 1 && Number.isFinite(me.v), 'struck'); d.sim(8); check(!(me.volt > 0) || W.phase === 'rage', 'it wears off');
  });
});

test('the world answers: windows, walls, leaves, and the first step', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, R = d.react, SH = OL.kit.sunU.uShat.value, heard = n => HEARD.filter(e => e.n === n), drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    d.start(); drive({}); d.put(64, -900, 0, 0); d.sim(1.5); HEARD.length = 0;
    // windows burst outwards, stay broken, and are whole again. The ring stays where it was made
    R.shatter(1); const s = SH.find(q => q.w > 0); check(!!s && heard('shatter').length === 1, 'they burst'); d.sim(0.5); check(s.z > 90 && s.z < 160, 'spreading: ' + s.z); drive({z:1}); const z0 = me.z; d.sim(3); check(Math.abs(s.y + (me.z - z0)) < 0.5 && Math.abs(me.z - z0) > 3, 'where it was made: ' + s.y); drive({}); d.sim(30); check(s.w === 0, 'healed: ' + s.w);
    R.shatter(1); check(heard('shatter').length === 2, 'again'); d.put(30, 62, 0, 0); d.sim(1); HEARD.length = 0; R.shatter(1); check(!heard('shatter').length, 'no windows in a meadow');
    // the first step of a sprint, once for each sprint
    d.sim(2); HEARD.length = 0; drive({z:1, go:true}); d.sim(2); check(heard('ignite').length === 1, 'one bang: ' + heard('ignite').length); drive({z:1}); d.sim(0.3); drive({z:1, go:true}); d.sim(0.5); check(heard('ignite').length === 1, 'not for every tap');
    // down a street: walls go by on both sides
    HEARD.length = 0; d.put(64, -500, 0, 420); d.sim(2.5); const w = heard('whoosh'); check(w.length > 6 && w.some(e => e.pan < 0) && w.some(e => e.pan > 0) && w.some(e => e.big), 'going by: ' + w.length);
    HEARD.length = 0; d.put(30, 62, 0, 30); drive({z:1}); d.sim(3); check(!heard('whoosh').length, 'quiet at a walk');
  });
});

test('reducing effects in the middle of a flash dims that flash at once', options, () => {
  runPage((d, check) => {
    const S = d.land.storm, W = d.storm; d.start(); d.bot(i => Object.assign(i, {x:0, z:0, go:false})); d.put(30, 62, 0, 0); d.sim(0.1); W.strike(0, -60); d.sim(1 / 60); check(S.flash > 0.8, 'bright: ' + S.flash);
    document.getElementById('pauseBtn').click(); document.getElementById('tab-options').click(); document.querySelector('[aria-label="Reduce effects"]').click(); document.getElementById('resumeBtn').click(); d.sim(1 / 60); check(S.flash > 0 && S.flash < 0.3, 'dimmed on the next frame: ' + S.flash);
  });
});
