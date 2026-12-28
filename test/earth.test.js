// OUTRUN_BROWSER=/path/to/chromium node --test test/earth.test.js
// The real Earth must be the real size: places where they belong, and trips that take the time the speedometer says.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const browser = process.env.OUTRUN_BROWSER;

function runPage(exercise) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'outrun-earth-'));
  try {
    const root = path.resolve(__dirname, '..');
    for (const sub of ['js', 'css', 'data']) fs.cpSync(path.join(root, sub), path.join(dir, sub), {recursive:true});
    const page = path.join(dir, 'index.html');
    fs.writeFileSync(page, fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('</body>', () => '<script>(' + checks + ')(' + exercise + ')</script></body>'));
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

test('the real Earth is the real size', {skip: browser ? false : 'Set OUTRUN_BROWSER to a Chromium executable'}, () => {
  runPage((d, check) => {
    const g = d.land.globe, me = d.me, R = 6371;
    const km = (a, b) => g.debug.angleTo(g.debug.toDir(a.lat, a.lon, []), g.debug.toDir(b.lat, b.lon, [])) * R;
    const height = (lat, lon) => g.debug.height(lat, lon, g.tops);
    const stand = (place, yaw, v) => { g.ax = me.x; g.az = me.z; g.setAt(place.lat, place.lon); d.put(me.x, me.z, yaw, v); g.S = Math.max(1, v / 3.6 / 170); };
    d.start(); d.land.travel('globe');

    // Places and heights.
    for (const [a, b, far] of [['London', 'New York', 5570], ['Cairo', 'Cape Town', 7240], ['Tokyo', 'Sydney', 7820], ['Paris', 'Rio de Janeiro', 9170]]) check(Math.abs(km(g.find(a), g.find(b)) / far - 1) < 0.01, a + ' to ' + b);
    check(Math.abs(height(27.988, 86.925) - 8849) < 2 && Math.abs(height(35.361, 138.727) - 3776) < 2, 'summits have their true height');
    check(height(11.35, 142.2) < -8000 && height(0, -30) < -3000, 'the sea floor is deep');
    for (const [name, lat, lon, land] of [['Sahara', 23, 10, true], ['Amazon', -4, -63, true], ['Siberia', 62, 100, true], ['Greenland', 72, -40, true], ['Antarctica', -82, 60, true], ['Netherlands', 52.4, 4.9, true], ['Atlantic', 30, -45, false], ['Pacific', -20, -130, false], ['Mediterranean', 34, 20, false], ['Caspian Sea', 41.5, 50.5, false]]) check(height(lat, lon) > 0 === land, name + ' is ' + (land ? 'land' : 'water'));

    // Distance covered matches the speedometer.
    d.bot(i => Object.assign(i, {x:0, z:1, go:false, focus:false, brake:false, jumpHeld:false}));
    for (const v of [3000, 50000, 5e6]) { stand({lat:25, lon:10}, 0.7, v); const from = {lat:g.lat, lon:g.lon}; d.sim(2); check(Math.abs(km(from, g) / (v / 1800) - 1) < 0.01, 'distance at ' + v + ' km/h'); }

    // A straight run is the shortest way, and arrives on time.
    const york = g.find('New York'); stand(g.find('London'), 0, 1e6); me.yaw = d.cam.yaw = g.wayTo(york).yaw;
    const total = g.wayTo(york).km; let frames = 0, nearest = 1e9;
    d.sim(30, () => { frames++; const left = g.wayTo(york).km; nearest = Math.min(nearest, left); return left <= nearest || left > 200; });
    check(nearest < 10 && Math.abs(frames / 60 / (total / 1e6 * 3600) - 1) < 0.02, 'London to New York: missed by ' + nearest.toFixed(1) + ' km in ' + (frames / 60).toFixed(1) + ' s');

    // Straight over the pole and down the other side.
    stand({lat:85, lon:20}, 0, 4e6); let top = 0; d.sim(2.5, () => { top = Math.max(top, g.lat); return true; });
    check(top > 89.9 && Math.abs(g.lon + 160) < 1, 'over the north pole');

    // The Sun: run west along the equator as fast as the ground turns east, and it stands still.
    stand({lat:0, lon:-30}, Math.PI / 2, 1670); const noon = g.localTime(); d.sim(10); check(Math.abs(g.localTime() - noon) * 3600 < 2, 'the Sun stands still');

    // Shrinking and growing keeps the runner on the ground.
    stand(g.find('Matterhorn'), 2.2, 40000); g.S = 1; let gap = 0; d.sim(3, () => { const h = d.land.ground(me.x, me.z); if (!me.air) gap = Math.max(gap, Math.abs(me.y - Math.max(h, 0))); return true; });
    check(gap < 3 && !me.air, 'stays on the ground while the world shrinks, gap ' + gap.toFixed(1));

    // And home again, with everything as it was.
    d.land.travel('earth'); d.put(30, 62, 0, 0); d.sim(0.2); d.step(1 / 60);
    check(d.state().place === 'Starting Meadow' && d.land.sheets[0].m.visible && !g.group.visible && Math.abs(d.land.sets[1].scale.x - 1) < 1e-6, 'back home');
    const broken = d.fx.r.info.programs.filter(p => p.diagnostics && !p.diagnostics.runnable);
    check(!broken.length, broken.length + ' broken shaders');
  });
});
