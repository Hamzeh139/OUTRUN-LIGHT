/* Run with: node test/logic.test.js */
'use strict';
var assert = require('assert');
var L = require('../js/logic.js');
var failed = 0;
function test(name, fn) {
  var t = Date.now();
  try { var note = fn(); console.log('ok    ' + name + (note ? '  [' + note + ']' : '') + '  ' + (Date.now() - t) + ' ms'); }
  catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + e.message); }
}
function near(a, b, rel) { assert(Math.abs(a - b) <= Math.abs(b) * rel, a + ' is not within ' + rel * 100 + '% of ' + b); }

test('speed check values: jog, sound, light', function () {
  assert.strictEqual(L.speed(0), 10);
  near(L.speed(44), 1235, 0.01);
  near(L.speed(150), 1.08e9, 0.01);
});
test('speed always rises, world speed never falls, gap never grows', function () {
  for (var p = 0; p < 400; p += 0.05) {
    assert(L.speed(p + 0.05) > L.speed(p));
    assert(L.world(p + 0.05) >= L.world(p));
    assert(L.gap(p + 0.05) <= L.gap(p));
    assert(L.intensity(p + 0.05) > L.intensity(p) && L.intensity(p) <= 1);
  }
  assert.strictEqual(L.world(0), 10); assert.strictEqual(L.world(400), 220); assert.strictEqual(L.gap(400), 0.55);
});
test('chargeFor is the inverse of speed; stages and things are in order', function () {
  [10, 44.7, 1235, 1e6, L.LIGHT, L.LIGHT * 1e4].forEach(function (v) { near(L.speed(L.chargeFor(v)), v, 1e-6); });
  for (var i = 1; i < L.STAGES.length; i++) {
    assert(L.STAGES[i].p > L.STAGES[i - 1].p);
    assert.strictEqual(L.stageAt(L.STAGES[i].p + 1e-6), i);
    assert.strictEqual(L.stageAt(L.STAGES[i].p - 1e-3), i - 1);
  }
  for (i = 1; i < L.THINGS.length; i++) assert(L.THINGS[i].kmh > L.THINGS[i - 1].kmh);
});
test('unit formatting', function () {
  function is(v, s) { assert.strictEqual(L.speedText(v), s); }
  is(10, '10.0 km/h'); is(44.7, '44.7 km/h'); is(372, '372 km/h'); is(1234.9, '1,234 km/h');
  is(1235, 'Mach 1.00'); is(3530, 'Mach 2.85'); is(27600, 'Mach 22.3');
  is(28000, '7.7 km/s'); is(692000, '192 km/s'); is(L.LIGHT * 0.1, '10.0% of light');
  is(L.LIGHT * 0.99999, '99.9% of light'); is(L.LIGHT, '1.00 × light'); is(L.LIGHT * 12.34, '12.3 × light');
  is(L.LIGHT * 45678, '45,678 × light'); is(L.LIGHT * 2.5e6, '2.5 million × light');
  assert.strictEqual(L.formatDistance(0.42), '420 m'); assert.strictEqual(L.formatDistance(1234), '1,234 km');
  assert.strictEqual(L.formatTime(125.9), '2:05');
});
test('depth squeeze is monotonic and true near the runner', function () {
  near(L.viewZ(1), 1, 0.01); assert.strictEqual(L.viewZ(-5), -5);
  for (var d = 0; d < 1000; d++) assert(L.viewZ(d + 1) > L.viewZ(d));
});

function drive(sim, sec, over, dt, each) {
  dt = dt || L.STEP;
  for (var n = Math.round(sec / dt); n > 0 && !sim.dead; n--) {
    L.bot(sim, over); sim.step(dt); if (each) each(sim); sim.events.length = 0;
  }
}
test('perfect-play bot survives 1,000 runs of 240 s without one hit', function () {
  var minGap = 9, minSeen = 9, rows = 0, top = 0;
  for (var seed = 1; seed <= 1000; seed++) {
    var sim = new L.Sim(seed), last = -1, lastSafe = 1, seen = -1;
    drive(sim, 240, seed % 2 === 0, L.STEP, function (s) {
      var r = s.rows[s.rows.length - 1];
      if (r && r.id !== seen) {               // newly generated rows
        for (var i = 0; i < s.rows.length; i++) {
          var q = s.rows[i]; if (q.id <= seen) continue;
          assert(Math.abs(q.safe - lastSafe) <= 1, 'safe lane jumped two lanes'); lastSafe = q.safe;
          q.seenAt = s.t; rows++;
          assert(q.obs.every(function (o) { return o.lane !== q.safe || o.type === q.action; }), 'safe lane is not safe');
        }
        seen = r.id;
      }
      for (var k = 0; k < s.events.length; k++) if (s.events[k].type === 'row') {
        var e = s.events[k].row;
        if (e.cleared) { last = -1; continue; }
        if (last >= 0) minGap = Math.min(minGap, s.t - last);
        minSeen = Math.min(minSeen, s.t - e.seenAt); last = s.t;
      }
    });
    assert(!sim.dead && sim.hits === 0 && sim.t > 239.9, 'seed ' + seed + ': ' + sim.hits + ' hits, t=' + sim.t.toFixed(1) + ' p=' + sim.p.toFixed(1));
    top = Math.max(top, sim.p);
  }
  assert(minSeen >= 1.8, 'a row was visible for only ' + minSeen.toFixed(2) + ' s');
  assert(minGap >= 0.5, 'two rows were only ' + minGap.toFixed(3) + ' s apart');
  return rows + ' rows, tightest gap ' + minGap.toFixed(3) + ' s, shortest warning ' + minSeen.toFixed(2) + ' s, top charge ' + top.toFixed(0);
});
test('nothing for the first 3 s, nor during the quiet time after a stage change', function () {
  for (var seed = 1; seed <= 60; seed++) {
    var sim = new L.Sim(seed), changed = -9, quiet = 0;
    drive(sim, 200, seed % 2 === 0, L.STEP, function (s) {
      s.events.forEach(function (e) { if (e.type === 'stage') { changed = s.t; quiet = L.STAGES[e.stage].post; } });
      s.rows.forEach(function (r) {
        if (!r.passed && !r.cleared && Math.abs(r.d - s.S) < 1) {
          assert(s.t > 3, 'row at ' + s.t);
          assert(s.t - changed > Math.max(1.2, quiet) - 0.02, 'row ' + (s.t - changed).toFixed(2) + ' s after a stage change');
        }
      });
    });
  }
});
['low', 'high', 'block', 'sweep'].forEach(function (type) {
  test('no missed collision at u = 220, 30 fps: ' + type, function () {
    [1 / 30, L.STEP].forEach(function (dt) {
      for (var i = 0; i < 1000; i++) {
        var sim = new L.Sim(i, { empty: true });
        sim.setCharge(300); assert.strictEqual(sim.u, 220);
        var o = sim._ob(1, type); o.cx = 0; o.rate = 0;
        sim.rows.push({ id: 9, d: sim.S + 60 + i * 0.0123, safe: 0, action: 'run', obs: [o], passed: false, cleared: false });
        for (var n = 0; n < 0.6 / dt; n++) sim.step(dt);
        assert.strictEqual(sim.hits, 1, 'missed at offset ' + i);
      }
    });
  });
});
test('a hit costs 8 charge and a heart, then 1.5 s of safety; the third ends the run', function () {
  var sim = new L.Sim(5); sim.setCharge(60);
  var log = [];
  for (var n = 0; n < 120 * 60 && !sim.dead; n++) {
    var p = sim.p; sim.step(L.STEP);
    sim.events.forEach(function (e) { if (e.type === 'hit') { log.push(sim.t); near(p - sim.p, 8, 0.01); } });
    sim.events.length = 0;
  }
  assert(sim.dead && log.length === 3 && log[1] - log[0] >= 1.5 && log[2] - log[1] >= 1.5);
  sim = new L.Sim(5, { empty: true }); sim.step(L.STEP); sim._hit({}, { x: 0, type: 'block' });
  assert.strictEqual(sim.p, 0);
});
test('a press just before landing still works; down in the air slams into a slide', function () {
  var s = new L.Sim(1, { empty: true });
  s.input('jump'); while (s.jumpT < s.jumpDur - 0.1) s.step(L.STEP);
  s.input('jump'); for (var i = 0; i < 20; i++) s.step(L.STEP);
  assert(s.jumpT > 0 && s.jumpT < 0.1, 'buffered jump did not fire');
  s = new L.Sim(1, { empty: true });
  s.input('jump'); for (i = 0; i < 30; i++) s.step(L.STEP);
  s.input('slide'); for (i = 0; i < 12; i++) s.step(L.STEP);
  assert(s.y === 0 && s.slideT > 0, 'slam did not become a slide');
});
test('overdrive: smashes through, triple charge, no hearts lost', function () {
  var s = new L.Sim(3); s.setCharge(80); s.meter = 1; s.input('over');
  var p = s.p; for (var i = 0; i < 120 * 2.9; i++) s.step(L.STEP);
  assert(s.hits === 0 && s.smashed > 0 && s.p - p > 8.6);
});
test('near misses: a late dodge counts once, an early one does not', function () {
  [[0.14, 1], [0.6, 0]].forEach(function (c) {
    var s = new L.Sim(3, { empty: true }); s.setCharge(60);
    s.rows.push({ id: 9, d: s.S + s.u, safe: 0, action: 'run', obs: [s._ob(1, 'block')], passed: false, cleared: false });
    var done = false;
    for (var i = 0; i < 200; i++) { if (!done && (s.rows[0] ? s.rows[0].d - s.S : 0) / s.u < c[0]) { s.input('left'); done = true; } s.step(L.STEP); }
    assert.strictEqual(s.nears, c[1]); assert.strictEqual(s.hits, 0); near(s.meter, 0.12 * c[1], 1e-6);
  });
});
test('a cap holds charge just below light, even in overdrive', function () {
  var s = new L.Sim(3, { empty: true }), pL = L.STAGES[6].p; s.setCharge(pL - 1); s.cap = pL - 0.01; s.meter = 1; s.input('over');
  for (var i = 0; i < 240; i++) s.step(L.STEP);
  assert(s.stage === 5 && s.p === s.cap); s.cap = 0; s.step(L.STEP); s.step(L.STEP); assert.strictEqual(s.stage, 6);
});
console.log(failed ? failed + ' FAILED' : 'all passed');
process.exit(failed ? 1 : 0);
