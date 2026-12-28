// OUTRUN_BROWSER=/path/to/chromium node --test test/past.test.js
// The past: going back needs its conditions, the ages look right at the right dates, and time doors never reach a time before they stood.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-past-'));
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

const shards = n => ({shards: Array.from({length: n}, (_, i) => 'earth' + i)});

test('dates, ice and what was built when', options, () => {
  runPage((d, check) => {
    const R = OL.time, P = OL.past, now = Date.UTC(2026, 11, 28, 12), at = y => R.date(now, -y * R.YEAR);
    check(/2018$/.test(at(8).split(',')[0]), at(8)); check(/ 1726/.test(at(300)), at(300)); check(at(1000) === 'Year 1026' || at(1000) === 'Year 1027', at(1000)); check(/^(48[78]) BC$/.test(at(2514)), at(2514)); check(at(20500) === '18,500 BC', at(20500)); check(at(3.24e6) === '3.2 million years ago', at(3.24e6)); check(at(P.LAST) === '66.0 million years ago', at(P.LAST));
    check(P.iceAt(0) === 0 && P.iceAt(5000) === 0 && P.iceAt(22000) === 1 && P.iceAt(122000) === 0 && P.iceAt(5e6) === 0, 'ice at its known dates'); for (let y = 100; y < 7e7; y *= 1.07) { const k = P.iceAt(y); if (!(k >= 0 && k <= 1)) check(false, 'ice at ' + y + ': ' + k); }
    check(OL.wonders.every(w => ['Uluru', 'Grand Canyon'].includes(w.name) ? P.born(w.name) === -Infinity : Number.isFinite(P.born(w.name))), 'every landmark has a date: ' + OL.wonders.filter(w => P.born(w.name) === -Infinity).map(w => w.name));
    check(new Set(OL.NOTES.map(n => n.id)).size === OL.NOTES.length && OL.NOTES.every(n => /^(Real|Theory|Wild)$/.test(n.tag) && !/undefined|NaN/.test(n.text(1))), 'notebook');
    // The ice is where it was: on Canada, Scandinavia and Scotland. Not on Siberia, Alaska's interior, France or the Sahara
    P.ice = 1; for (const [la, lo] of [[55, -85], [62, 16], [57, -4.5], [72, -40], [-80, 0]]) check(P.onIce(la, lo, 0) > 0.9, 'ice at ' + la + ',' + lo); for (const [la, lo] of [[62, 110], [65, -152], [46, 2], [25, 5], [35, -95], [53, 3]]) check(P.onIce(la, lo, 0) < 0.1, 'no ice at ' + la + ',' + lo); P.ice = 0;
  });
});

test('going back: only beyond light, on the real Earth, with ten shards, and only while you hold on', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, A = d.epic.ages, C = OL.logic.LIGHT, Y = OL.time.YEAR, drive = keys => d.bot(i => Object.assign(i, {x:0, z:1, go:true, focus:false, brake:false, jumpHeld:false}, keys)), years = () => -me.ahead / Y;
    const beyond = () => { drive({}); d.put(me.x, me.z, 0, C * 0.99995); drive({jumpHeld:true}); let n = 0; while (!me.beyond && n++ < 900) d.sim(1 / 60); drive({}); d.sim(0.3); return me.beyond; };
    d.start(); check(beyond() && !A.able(), 'light breaks with nothing to unlock, and Kinetic Island has no past'); const a0 = me.ahead; drive({jumpHeld:true}); d.sim(1); check(Math.abs(me.ahead - a0) < 1, 'no going back there'); drive({brake:true}); d.sim(10); while (me.trip) d.sim(0.5);
    L.travel('globe'); L.globe.ax = me.x; L.globe.az = me.z; L.globe.setAt(20, 10); me.ahead = 0; d.put(me.x, me.z, 0, 0); d.play.save.shards.length = 0; check(beyond(), 'light breaks on the real Earth without shards');
    d.play.save.shards = Array.from({length: 9}, (_, i) => 'earth' + i); drive({jumpHeld:true}); d.sim(0.8); check(!A.able() && years() < 1e-3, 'nine shards are not enough: ' + years()); drive({}); d.sim(0.1);
    d.play.save.shards.push('earth9'); if (!me.beyond) beyond(); check(A.able(), 'ten are'); d.sim(0.5); check(years() < 1e-3, 'nothing happens until you hold jump'); drive({jumpHeld:true}); d.sim(4); check(years() > 5 && !me.trip && L.id === 'globe', 'the years run back: ' + years());
    drive({}); d.sim(0.2); const held = years(); d.sim(2); check(Math.abs(years() - held) < 0.01, 'let go and it stops'); check(d.play.save.shards.length === 10, 'the shards are still yours');
    drive({jumpHeld:true}); let last = years(), n = 0; while (years() < 6.6039e7 && n++ < 200) { d.sim(0.25); if (years() < last) check(false, 'only ever backwards'); last = years(); } check(years() <= OL.past.LAST + 1 && years() > 6.6e7, 'as far as the last dinosaurs: ' + years()); d.sim(2); check(years() <= OL.past.LAST + 1, 'and no further'); check(n * 0.25 < 40, 'in ' + n * 0.25 + ' seconds');
    const S = d.play.save; check(['built', 'iceage', 'drift', 'dinos'].every(k => S.notes[k] !== undefined), 'pages on the way: ' + Object.keys(S.notes)); check(!S.feats.past, 'not there yet'); drive({z:0, go:false, brake:true}); d.sim(9); check(S.feats.past === 1 && S.feats.dino === 1 && A.world === 2, 'you have arrived, in a new branch'); check(me.v < 5 && Number.isFinite(me.y), 'standing');
    // From the far future, going back stops at today first
    A.today(); check(me.ahead === 0 && A.world === 1, 'today'); me.ahead = 5e9 * Y; d.sim(0.1); check(beyond(), 'again'); drive({jumpHeld:true}); n = 0; while (me.ahead > 0 && n++ < 400) d.sim(0.1); check(me.ahead === 0, 'home from the future: ' + me.ahead); d.sim(1); check(me.ahead === 0, 'and it waits there'); drive({}); d.sim(0.1); drive({jumpHeld:true}); d.sim(1.5); check(me.ahead < 0, 'hold again to go on');
  }, shards(0));
});

test('the ice age and the world of the last dinosaurs', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, g = L.globe, A = g.age, P = OL.past, Y = OL.time.YEAR, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys)), hit = {};
    const stand = (lat, lon, years) => { if (L.id !== 'globe') L.travel('globe'); me.trip = null; me.lb = 0; me.ahead = -years * Y; g.ax = me.x; g.az = me.z; d.epic.ages.jump(); g.setAt(lat, lon); me.y = 1e6; d.put(me.x, me.z, 0, 0); d.sim(0.6); }, seen = n => g.nearW.some(w => w.name === n);
    d.start(); drive({}); stand(48.8584, 2.2985, 0); const paris = g.debug.height(48.8, 2.5, g.localTops), blocks = () => { let n = 0; if (g.city) for (let i = 0; i < g.city.n; i++) for (let j = 0; j < g.city.n; j++) if (g._block(i, j)) n++; return n; }, today = blocks(); check(seen('Eiffel Tower') && today > 300, 'Paris today'); const hill = () => g.debug.height(29.9792, 31.1342, g.localTops) - g.debug.height(29.9792, 31.139, g.localTops);
    stand(48.8584, 2.2985, 100); check(seen('Eiffel Tower'), 'the tower in 1926'); stand(48.8584, 2.2985, 200); check(!seen('Eiffel Tower') && blocks() < today && blocks() > 20, 'no tower in 1826, and a smaller town: ' + blocks()); stand(48.8584, 2.2985, 9000); check(blocks() < 40 && /will stand/.test(d.state().place), d.state().place + ' ' + blocks());
    stand(29.985, 31.1342, 4000); const now = hill(); check(now > 90 && seen('Pyramids of Giza'), 'the pyramids in 2000 BC: ' + now); stand(29.985, 31.1342, 4700); check(hill() < 30 && !seen('Pyramids of Giza') && !seen('Great Sphinx'), 'not in 2700 BC: ' + hill());
    // 20,500 years ago the sea is 125 m lower. Dry: the Channel, Doggerland, the Bering strait. Still wet: the deep Atlantic
    const dry = (la, lo) => { stand(la, lo, 20500); L.probe(me.x, me.z, hit, false); return hit.g > 0 && !me.water; }; check(dry(50.3, -0.5), 'the Channel'); check(Math.abs(A.sea + P.SEA) < 0.5, 'sea level ' + A.sea); check(dry(53.6, 3.2) && d.state().place === 'Doggerland', d.state().place); check(dry(65.8, -169) && d.state().place === 'Beringia', d.state().place); check(!dry(45, -30), 'the Atlantic is still a sea');
    check(dry(60, -85) && me.y > 1500, 'two kilometres of ice over Hudson Bay: ' + me.y); check(!L.sets.some((s, i) => i && i < 3 && s && s.count > 0), 'nothing grows on it'); stand(47.4, 1.6, 20500); for (let i = 0; i < 40 && !d.epic.beasts.herds.length; i++) d.sim(0.2); check(d.epic.beasts.herds.some(h => /mammoth|reindeer/.test(h.id)), 'mammoths in France');
    // 66 million years ago the map is another one
    stand(50, -88, 6.6035e7); L.probe(me.x, me.z, hit, false); check(P.grid && g.built.ma > 65 && hit.g > 0 && A.sea === 0, 'western North America'); check(!g.city && !g.nearW.length && /North America/.test(d.state().place), d.state().place); const at = (la, lo) => g.debug.height(la, lo, null); check(at(-17, 66) > 0 && at(5, 72) < -1500 && at(48, 90) > 0, 'India is an island, with deep sea between it and Asia: ' + at(5, 72)); check(at(28, 86.9) < 1500, 'no Himalaya'); check(at(-80, 60) > 0 && P.iceAt(6.6e7) === 0, 'Antarctica without ice');
    for (const q of P.stops(6.6e7)) check(at(q[1], q[2]) > 0, q[0] + ' is land'); let kinds = new Set(); for (let i = 0; i < 60 && kinds.size < 2; i++) { d.sim(0.4); d.epic.beasts.herds.forEach(h => kinds.add(h.id)); } check(kinds.size > 1 && [...kinds].every(k => ['trike', 'rex', 'runner', 'long'].includes(k)), [...kinds].join());
    // A Tyrannosaurus runs after you, catches you if you wait, and does nothing worse than roar
    d.epic.beasts.clear(); d.epic.beasts.call('rex'); const rex = d.epic.beasts.herds.find(h => h.id === 'rex'); rex.x = me.x + 40; rex.z = me.z; rex.t = 1; const said = []; const ev = OL.audio.event; OL.audio.event = function (n) { said.push(n); return ev.apply(this, arguments); }; d.sim(12); check(rex.mood === 'proud' || rex.close < 20, 'it came: ' + rex.mood + rex.close); check(said.includes('roar') && !me.trip && Number.isFinite(me.x) && me.v < 1, 'and roared'); OL.audio.event = ev; rex.mood = 'graze'; rex.t = 1; rex.x = me.x + 45; rex.z = me.z + 8; d.sim(1.5); drive({go:true, z:1}); d.sim(9); check(d.play.save.feats.rex === 1, 'outrun: ' + rex.mood + ' ' + rex.close);
    // The day it ended, only for someone who runs forward again
    drive({}); stand(50, -88, 6.6035e7); check(d.epic.ages.hit < 0 && d.epic.ages.omen > 0.9, 'a new light in the sky'); drive({go:true, z:1}); d.put(me.x, me.z, 0, OL.logic.LIGHT * 0.99); me.eta = 26; me.v = OL.time.speed(26); me.vSet = me.v; let n = 0; while (d.epic.ages.hit < 0 && n++ < 1500) d.sim(1 / 60); check(d.epic.ages.hit >= 0 && d.play.save.notes.impact !== undefined, 'the impact'); d.sim(12); check(d.epic.ages.hit < 0 && g.U.uHit.value.w < 0 && -me.ahead / Y < 6.6e7, 'and life goes on');
    // Back to today from the menu, and the ground under Paris is what it was
    drive({brake:true}); d.sim(9); document.getElementById('pauseBtn').click(); document.getElementById('tab-travel').click(); [...document.querySelectorAll('#panel button')].find(b => b.textContent === 'Back to today').click(); drive({}); d.sim(1); check(me.ahead < 60 && !P.grid && P.ice === 0 && A.back === 0, 'today again'); stand(48.8584, 2.2985, 0); check(Math.abs(g.debug.height(48.8, 2.5, g.localTops) - paris) < 1e-6 && seen('Eiffel Tower') && blocks() === today, 'Paris is back');
    // Kinetic Island, the Moon and Mars never change
    me.ahead = -2e4 * Y; L.travel('earth'); d.sim(0.3); check(L.age.k === 0 && A.back === 0 && !d.epic.beasts.herds.length, 'the island stays in the present'); d.step(1 / 60); const broken = d.fx.r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable); check(!broken.length, broken.length + ' broken shaders');
  }, shards(12));
});

test('time doors: two of them, carried apart, and never before they stood', options, () => {
  runPage((d, check) => {
    const me = d.me, L = d.land, g = L.globe, D = d.epic.doors, Y = OL.time.YEAR, now = () => me.own + me.ahead, drive = keys => d.bot(i => Object.assign(i, {x:0, z:0, go:false, focus:false, brake:false, jumpHeld:false}, keys));
    const stand = (lat, lon) => { if (L.id !== 'globe') L.travel('globe'); g.ax = me.x; g.az = me.z; d.epic.ages.jump(); g.setAt(lat, lon); me.y = 1e6; d.put(me.x, me.z, 0, 0); d.sim(0.4); }, away = i => g.wayTo(D.list[i]).km, walk = () => { let n = 0, was = D.passed; drive({z:1}); while (D.passed === was && n++ < 900) d.sim(1 / 60); d.sim(1.2); drive({}); return D.passed > was; };
    d.start(); drive({}); check(!D.place() && !D.list.length, 'not on Kinetic Island'); stand(47.2, 2.6); d.put(me.x, me.z, 0, 5000); drive({go:true, z:1}); check(!D.place(), 'not at speed'); drive({}); stand(47.2, 2.6);
    check(D.place() && D.carrying() && D.stands(0) && !D.works(), 'one door is not a machine'); const built = now(); const lat0 = g.lat; drive({z:1}); d.sim(9); check(!D.passed && Math.abs(me.ahead) < 1, 'it leads nowhere yet'); drive({});
    // Set down at once: a shortcut, not a time machine
    stand(-33.9, 18.6); check(D.place() && !D.works() && D.need() > 0.02 && D.need() < 0.07, 'too young: light needs ' + D.need()); check(walk() && away(0) < 0.05 && !d.play.save.feats.door, 'still a way from Africa to France: ' + away(0)); D.clear();
    // Carried near light speed: the gap is exactly what the world aged
    stand(47.2, 2.6); D.place(); const start = now(); me.ahead += 212 * Y; stand(44.3, 4.6); check(Math.abs(D.drift() / Y - 212) < 0.01, 'its clock has fallen behind'); D.place(); check(D.works() && D.stands(0) && D.stands(1), 'both stand'); const late = now();
    check(walk() && away(0) < 0.05, 'out of the first door'); check(Math.abs((late - now()) / Y - 212) < 0.01 && now() >= start, 'years before you walked in, but not before it was built: ' + (now() - start)); check(d.play.save.feats.door === 1, 'a feat'); check(D.stands(0) && !D.stands(1), 'the second one is not there yet');
    me.yaw += Math.PI; d.cam.yaw = me.yaw; check(walk() && away(1) < 0.05 && Math.abs((now() - late) / Y) < 0.01, 'and forward again'); for (let i = 0; i < 6; i++) { me.yaw += Math.PI; d.cam.yaw = me.yaw; d.sim(1); if (!walk()) check(false, 'pass ' + i); if (now() < start) check(false, 'before the doors: ' + (now() - start)); } check(Math.abs(Math.abs(D.gap) / Y - 212) < 0.01, 'the gap never changes');
    // In the past before they stood, and in another branch, there are no doors. Today they are back
    me.ahead = -500 * Y; d.sim(0.2); check(!D.stands(0) && !D.stands(1), 'no doors 500 years ago'); me.ahead = 212 * Y; d.epic.ages.world = 2; check(!D.stands(0), 'none in another branch'); d.epic.ages.today(); d.sim(0.2); check(D.stands(0), 'home again'); check(d.play.save.shards.length === 0 && d.play.save.notes.doors !== undefined, 'and they cost nothing'); D.clear(); d.sim(0.1); check(!D.list.length, 'taken down');
  }, {});
});
