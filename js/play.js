/* Outrun Light: things to do. Light shards, sprints, feats, looks, life in the world, saving and the menu.
   All of it is optional: ignore everything here and the game is still a free run. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI;
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function clock(t) {
    if (Math.round(t * 100) < 6000) return t.toFixed(2) + ' s';
    var tenths = Math.round(t * 10);
    return Math.floor(tenths / 600) + ':' + ('0' + (tenths % 600 / 10).toFixed(1)).slice(-4);
  }

  // ---------------------------------------------------------------------------------------------- the lists
  // Sprints. at: start gate, g: the gates after it (the last is the finish), medals: gold, silver, bronze in seconds.
  var RACES = [
    { id: 'downtown', world: 'earth', name: 'Downtown Dash', at: [0, -330], g: [[0, -640], [0, -960], [0, -1280], [0, -1600], [0, -1860]], medals: [13, 17, 26] },
    { id: 'pines', world: 'earth', name: 'Pine Slalom', at: [-300, -2650], g: [[-385, -2800], [-225, -2950], [-395, -3100], [-215, -3250], [-385, -3400], [-250, -3560]], medals: [22, 28, 42] },
    { id: 'pyramids', world: 'earth', name: 'Pyramid Hop', at: [2720, -1290], g: [[2720, -1584], [3072, -1200], [2820, -1860], [2400, -1920], [2560, -1480]], medals: [40, 52, 78] },
    { id: 'sea', world: 'earth', name: 'Skim the Sea', at: [-1640, 420], g: [[-2050, 250], [-2500, 600], [-2950, 150], [-3400, -450], [-3000, -1050], [-2400, -700], [-1900, -200]], medals: [36, 47, 70] },
    { id: 'summit', world: 'earth', name: 'Peak to Peak', at: [60, 1720], g: [[330, 2080], [760, 2380], [330, 2760], [-260, 2500], [-560, 2960]], medals: [52, 66, 100] },
    { id: 'lap', world: 'earth', name: 'Round the World', at: [120, 128], g: [[1000, 128], [2000, 128], [3000, 128], [4000, 128], [-3192, 128], [-2192, 128], [-1192, 128], [120, 128]], medals: [24, 32, 50] },
    { id: 'bowl', world: 'moon', name: 'Bowl Runner', at: [1080, -1500], g: [], medals: [46, 60, 90] },
    { id: 'canyon', world: 'mars', name: 'Canyon Run', at: [200, 0], g: [], medals: [21, 28, 42] }
  ];
  for (var q = 1; q <= 8; q++) RACES[6].g.push([1900 - 820 * Math.cos(q * PI / 4), -1500 - 820 * Math.sin(q * PI / 4)]);
  RACES[7].at[1] = OL.marsCanyon(200); for (q = 1; q <= 8; q++) RACES[7].g.push([200 + q * 420, OL.marsCanyon(200 + q * 420)]);
  var MEDAL = ['Gold', 'Silver', 'Bronze'];

  var FEATS = [
    { id: 'boom', name: 'Sonic boom', how: 'Break the sound barrier' }, { id: 'light', name: 'Faster than light', how: 'Reach 99.99% of light speed, then hold jump' },
    { id: 'tower', name: 'Top of the city', how: 'Run up the tallest tower in Kinetic City and stand on the roof' }, { id: 'sea', name: 'Walk on water', how: 'Run 1.5 km across the sea without stopping' },
    { id: 'lap', name: 'Round the world', how: 'Run in one direction until you are back where you began' }, { id: 'air', name: 'Hang time', how: 'Stay in the air for 10 seconds' },
    { id: 'dive', name: 'High dive', how: 'Drop 100 metres into the sea' }, { id: 'lumber', name: 'Timber', how: 'Smash through 100 trees, rocks and lamps', of: 100 },
    { id: 'crash', name: 'Traffic trouble', how: 'Smash 25 cars', of: 25 }, { id: 'ghost', name: 'Through the wall', how: 'Pass straight through 20 buildings', of: 20 },
    { id: 'midnight', name: 'Midnight run', how: 'Reach 1,000 km/h in Kinetic City at night' }, { id: 'sun', name: 'Outrun the sun', how: 'Run so fast that a whole day goes by' },
    { id: 'whirl', name: 'Whirlwind', how: 'Run in tight circles at speed until a whirlwind rises' }, { id: 'level', name: 'Neck and neck', how: 'Run level with the bullet train for 5 seconds' },
    { id: 'moon', name: 'One giant leap', how: 'Reach the Moon' }, { id: 'mars', name: 'The red planet', how: 'Reach Mars' },
    { id: 'shard10', name: 'Shard hunter', how: 'Find 10 light shards', of: 10 }, { id: 'shards', name: 'Every last one', how: 'Find all 64 light shards', of: 64 },
    { id: 'gold', name: 'Golden', how: 'Win a gold time in any sprint' }, { id: 'golds', name: 'Untouchable', how: 'Win gold in all 8 sprints', of: 8 },
    { id: 'sight', name: 'Sightseer', how: 'Visit 5 landmarks on the real Earth', of: 5 }, { id: 'sights', name: 'Seen them all', how: 'Visit all 24 landmarks', of: 24 },
    { id: 'explorer', name: 'Explorer', how: 'See a quarter of the Earth', of: 25 }, { id: 'still', name: 'Stop the Sun', how: 'On the real Earth, run west and hold the Sun still for 5 seconds' },
    { id: 'younger', name: 'A year younger', how: 'Run near light speed until the world is a year ahead of you' },
    { id: 'star', name: 'Star breaker', how: 'Smash a falling star over Kinetic Island' }, { id: 'dawn', name: 'Let there be light', how: 'On the real Earth, run until the last star goes out. Then break light' },
    { id: 'past', name: 'Back in time', how: 'On the real Earth, beyond light and with 10 shards, hold jump. Then slow down' }, { id: 'dino', name: 'Sixty-six million years', how: 'Go back to the last days of the dinosaurs' },
    { id: 'rex', name: 'Not today', how: 'Let a Tyrannosaurus chase you, and outrun it' }, { id: 'door', name: 'Before you left', how: 'Walk out of a time door earlier than you walked in' },
    { id: 'well', name: 'The Well', how: 'Reach the black hole: leap from Mars' }, { id: 'ring', name: 'Behind you', how: 'Stand on the light ring of the black hole and see your own back' },
    { id: 'wait', name: 'Ten for one', how: 'Get so close to the black hole that 1 second is 10 outside' }, { id: 'fallin', name: 'Over the edge', how: 'Fall into the black hole' },
    { id: 'storm', name: 'Open the sky', how: 'Break the sound barrier under a thunderstorm' }, { id: 'thunder', name: 'Ahead of the thunder', how: 'Let lightning strike behind you, and outrun its sound for 8 seconds' },
    { id: 'menace', name: 'Do not move', how: 'Stand perfectly still until everything goes silent, and then breaks loose' }, { id: 'charged', name: 'Lightning rod', how: 'Run fast through a thunderstorm until it strikes you' }
  ];
  // Looks. suit, trim, accent, shoe; scarf and its glowing tip; trail outer and inner; need: what unlocks it.
  var LOOKS = [
    { id: 'classic', name: 'Classic', c: ['#FFFFFF', '#1C2F6B', '#E5202B', '#FF4B2B'], scarf: '#E5202B', trail: ['#FF5A1F', '#FFE9A0'], need: '' },
    { id: 'night', name: 'Night shift', c: ['#23212E', '#FFC814', '#FFC814', '#FFC814'], scarf: '#FFC814', trail: ['#FFB000', '#FFF6D0'], need: 'Find 5 shards', shards: 5 },
    { id: 'solar', name: 'Solar', c: ['#FFC21A', '#D9480F', '#FFFFFF', '#D9480F'], scarf: '#FFFFFF', trail: ['#FF8A00', '#FFFFFF'], need: 'Find 10 shards', shards: 10 },
    { id: 'reef', name: 'Reef', c: ['#17A398', '#0E3B43', '#FF6B5E', '#FF6B5E'], scarf: '#FF6B5E', trail: ['#17C3B2', '#E8FFF8'], need: 'Find 20 shards', shards: 20 },
    { id: 'lunar', name: 'Moonwalker', c: ['#D5DAE6', '#5B6478', '#2E6BFF', '#2E6BFF'], scarf: '#2E6BFF', trail: ['#5B8CFF', '#FFFFFF'], need: 'Reach the Moon', feat: 'moon' },
    { id: 'rust', name: 'Rust runner', c: ['#C4562E', '#FFF1DA', '#2FB6BE', '#FFF1DA'], scarf: '#2FB6BE', trail: ['#E8703A', '#FFE2B8'], need: 'Reach Mars', feat: 'mars' },
    { id: 'violet', name: 'Afterglow', c: ['#5B2A86', '#FF7AB6', '#FF7AB6', '#FFD6EA'], scarf: '#FF7AB6', trail: ['#FF4FA0', '#FFE0F0'], need: 'Find 40 shards', shards: 40 },
    { id: 'gold', name: 'Champion', c: ['#F2B632', '#FFF4DC', '#FFFFFF', '#FFFFFF'], scarf: '#FFF4DC', trail: ['#FFC814', '#FFFFFF'], need: 'Win every gold', feat: 'golds' },
    { id: 'atlas', name: 'Globetrotter', c: ['#1E6BFF', '#0B2A5E', '#57B545', '#FFFFFF'], scarf: '#57B545', trail: ['#2FB6BE', '#E8FFF8'], need: 'Visit 5 landmarks', feat: 'sight' },
    { id: 'time', name: 'Out of time', c: ['#14121C', '#6FA0FF', '#A9CBFF', '#A9CBFF'], scarf: '#6FA0FF', trail: ['#4F7BFF', '#FFFFFF'], need: 'Get a year younger', feat: 'younger' },
    { id: 'meteor', name: 'Meteor', c: ['#2A2024', '#FF7A1A', '#FFD27A', '#FF4B1A'], scarf: '#FF7A1A', trail: ['#FF4A0A', '#FFF0B0'], need: 'Smash a falling star', feat: 'star' },
    { id: 'dawn', name: 'First light', c: ['#FFF6DC', '#E8B64A', '#FFFFFF', '#FFD21E'], scarf: '#FFE9A8', trail: ['#FFC64A', '#FFFFFF'], need: 'Begin the world again', feat: 'dawn' },
    { id: 'frost', name: 'Ice walker', c: ['#8A6242', '#F2E6D0', '#4E3424', '#D9C4A0'], scarf: '#F2E6D0', trail: ['#9ED8FF', '#FFFFFF'], need: 'Go back in time', feat: 'past' },
    { id: 'fossil', name: 'Fossil', c: ['#3F5B3A', '#D9B44A', '#C8502A', '#D9B44A'], scarf: '#C8502A', trail: ['#7BC043', '#FFF3B0'], need: 'Outrun a Tyrannosaurus', feat: 'rex' },
    { id: 'paradox', name: 'Paradox', c: ['#111018', '#E8E4FF', '#8F6BFF', '#3BE0C8'], scarf: '#8F6BFF', trail: ['#8F6BFF', '#3BE0C8'], need: 'Walk out before you walked in', feat: 'door' },
    { id: 'halo', name: 'Halo', c: ['#0C0A14', '#FF8A2A', '#FFE2A8', '#FF8A2A'], scarf: '#FFB45A', trail: ['#FF7A1A', '#FFF0C8'], need: 'See your own back', feat: 'ring' },
    { id: 'event', name: 'Event horizon', c: ['#05050A', '#05050A', '#FFFFFF', '#FFFFFF'], scarf: '#FFFFFF', trail: ['#FFFFFF', '#8FB4FF'], need: 'Fall into the black hole', feat: 'fallin' }
  ];
  OL.lists = { RACES: RACES, FEATS: FEATS, LOOKS: LOOKS };

  OL.Play = function (api) {
    var me = api.me, land = api.land, scene = api.scene, fx = api.fx, say = api.say, wrap = land.wrap, K = OL.kit, part = K.part, SIZE = land.size, self = {};
    // -------------------------------------------------------------------------------------------- saving
    function record(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
    function readSave() {
      var data = record(api.store.get('v2', null)), times = record(data.times), count = record(data.count);
      var opt = record(data.opt), feats = record(data.feats), seen = record(data.seen);
      var out = { shards: [], feats: {}, times: {}, count: {}, look: data.look, seen: { earth: 1 }, sights: {}, notes: {}, saga: {},
        opt: { look: Number.isFinite(opt.look) ? clamp(opt.look, 0.4, 2.2) : 1, invert: opt.invert === true, cine: opt.cine !== false, guide: opt.guide !== false, storms: opt.storms !== false, aura: opt.aura !== false, fxShake: opt.fxShake !== false, fxFlash: opt.fxFlash !== false, fxBend: opt.fxBend !== false, fxBlur: opt.fxBlur !== false, fxRoll: opt.fxRoll !== false, fxManga: opt.fxManga !== false, charge: opt.charge === true, show: opt.show === true, keys: OL.motion.readKeys(opt.keys), pad: OL.motion.readPads(opt.pad) }, practice: Number.isFinite(data.practice) && data.practice > 0 ? data.practice : 0 };
      // Keep the valid parts of an older or partially damaged save.
      if (Array.isArray(data.shards)) data.shards.forEach(function (id) {
        var m = typeof id === 'string' && /^(earth|moon|mars)(0|[1-9][0-9]?)$/.exec(id);
        if (m && +m[2] < (m[1] === 'earth' ? 40 : 12) && out.shards.indexOf(id) < 0) out.shards.push(id);
      });
      ['lumber', 'crash', 'ghost'].forEach(function (id) { out.count[id] = Number.isSafeInteger(count[id]) && count[id] > 0 ? count[id] : 0; });
      FEATS.forEach(function (f) { if (feats[f.id] === 1 || feats[f.id] === true) out.feats[f.id] = 1; });
      RACES.forEach(function (r) { if (Number.isFinite(times[r.id]) && times[r.id] > 0) out.times[r.id] = times[r.id]; });
      var sights = record(data.sights), notes = record(data.notes); OL.wonders.forEach(function (w) { if (sights[w.name] === 1) out.sights[w.name] = 1; }); OL.NOTES.forEach(function (n) { if (Number.isFinite(notes[n.id])) out.notes[n.id] = notes[n.id]; });
      ['moon', 'mars', 'well', 'lost', 'pip'].forEach(function (id) { if (seen[id] === 1 || seen[id] === true || out.feats[id]) out.seen[id] = 1; });
      var saga = record(data.saga); ['run', 'world', 'end', 'home'].forEach(function (id) { if (saga[id] === 1) out.saga[id] = 1; });
      return out;
    }
    var save = readSave(), k, dirty = 0;
    function keep() { if (!dirty) dirty = 1; }
    var world = land.globe; world.been = save.sights; world.loadSeen(api.store.get('explored', null));
    function flush() { if (dirty) { dirty = 0; api.store.set('v2', save); } if (world.seenNew) { world.seenNew = false; api.store.set('explored', world.saveSeen()); } }
    self.save = save; self.keep = keep; window.addEventListener('pagehide', flush); self.flush = flush;

    // --------------------------------------------------------------------------------------------- feats
    function golds() { var n = 0; RACES.forEach(function (r) { if (save.times[r.id] <= r.medals[0]) n++; }); return n; }
    function progress(f) { return f.id === 'shard10' ? Math.min(10, save.shards.length) : f.id === 'shards' ? save.shards.length : f.id === 'golds' ? golds() : f.id === 'sight' ? Math.min(5, sights()) : f.id === 'sights' ? sights() : f.id === 'explorer' ? Math.min(25, Math.floor(world.seenShare * 100)) : Math.min(f.of, save.count[f.id] || 0); }
    function earn(id) {
      if (save.feats[id]) return; save.feats[id] = 1; keep(); var f = FEATS.filter(function (x) { return x.id === id; })[0]; api.toast('Feat', f.name, Object.keys(save.feats).length + ' of ' + FEATS.length); if (api.epic && (api.epic.busy > 0 || api.epic.hush || me.lb)) api.later(function () { say('feat'); }, 3600); else say('feat'); newLooks();
    }
    self.earn = earn;
    function sights() { return Object.keys(save.sights).length; }
    // ------------------------------------------------------------------------------------------- notebook
    var fresh = [], freshT = 0; self.newNotes = 0;
    function note(id, value) { if (save.notes[id] !== undefined) return; save.notes[id] = Number.isFinite(value) ? value : 0; keep(); fresh.push(OL.NOTES.filter(function (n) { return n.id === id; })[0].name); freshT = 1.6; self.newNotes++; }
    self.note = note;
    self.reached = function (d) { if (trek > 3000) note('arc'); trek = 0; };
    var trek = 0, still = 0, lon0 = null, lightYear = 9.4607e12, mid = false;
    function watchNotes(dt) {
      if (fresh.length && (freshT -= dt) <= 0) { api.toast('Notebook', fresh.length > 1 ? fresh.length + ' new pages' : fresh[0], 'Open it in the menu'); fresh.length = 0; }
      if (me.trip) { lon0 = null; still = 0; return; } var v = me.v, C = L.LIGHT, globe = land.id === 'globe', g = world, S = land.def.sound, near = me.beyond ? 0 : v / C;
      if (me.boomed && S && v >= S) note('sound', S); if (v > 12000 && land.def.air > 0.5) note('heat'); if (me.beyond) note('beyond');
      if (near > 0.5) { note('factor', me.eta); if (near > 0.6) note('hue'); if (near > 0.75) note('crowd'); if (near > 0.85) note('turned'); if (near > 0.9) { note('short', me.eta); if (globe) note('light'); } if (near > 0.95) note('energy', me.eta); if (near > 0.99) note('limit'); if (me.factor > 29.3) note('muon'); }
      if (me.ahead > 86400 && me.factor < 1.3) note('future', me.ahead); if (me.ahead > OL.time.YEAR && OL.time.factor(me.eta) > 1.5) { earn('younger'); note('year'); } if (me.km > lightYear) note('stars');
      if (!globe || !g.ready) { lon0 = null; return; }
      trek += v / 3600 * dt; if (v > 28500) note('orbit'); if (v > 20000) note('shrink'); if (me.water && g.age.sea === 0 && g.here * g.S < -5000) note('deep', -g.here * g.S); if (!me.air && g.age.sea === 0 && g.here * g.S / g.E > 8000 && g.S < 3) note('thin');
      if (lon0 !== null && Math.abs(g.lon - lon0) > 180 && Math.abs(g.lat) < 80) note('dateline'); lon0 = g.lon;
      var turn = 1670 * Math.cos(g.lat * PI / 180), sun = -Math.sin(me.yaw) * v; if (turn > 200 && !me.air && Math.abs(-sun - turn) < turn * 0.08 && Math.abs(Math.cos(me.yaw)) < 0.3) { still += dt; if (still > 5) { earn('still'); note('sun', turn); } } else still = 0;
      var w = g.age.gone > 0.5 ? null : g.sight; if (w && v < 400 && g.S < 1.5 && !me.trip) { var before = !!save.sights[w.name]; if (api.life && (!before || (api.life.came && me.v < 30))) { api.life.came = false; api.life.arrive(w, !before); } if (!before) { save.sights[w.name] = 1; keep(); say('medal', { m: 1 }); api.toast('Landmark', w.name, sights() + ' of ' + OL.wonders.length); if (sights() >= 5) earn('sight'); if (sights() >= OL.wonders.length) earn('sights'); } if (w.tall > 250 && !w.land && me.y * g.S - w.base > 250 && g.age.sea === 0) note('horizon', me.y * g.S - w.base); }
      if (g.seenShare >= 0.25) earn('explorer');
    }
    self.count = function (id) { save.count[id]++; keep(); var f = id === 'lumber' ? 100 : id === 'crash' ? 25 : 20; if (save.count[id] >= f) earn(id); };
    function newRun() { return { sea: 0, lx: 0, lz: 0, air: 0, sun: 0, level: 0, px: me.x, pz: me.z, drop: 0 }; }
    var ctx = newRun();
    function watchFeats(dt) {
      var dx = wrap(me.x - ctx.px), dz = wrap(me.z - ctx.pz), earth = land.id === 'earth'; ctx.px = me.x; ctx.pz = me.z; if (Math.abs(dx) + Math.abs(dz) > 700) dx = dz = 0;
      if (me.boomed) earn('boom'); if (me.beyond) earn('light'); if (me.air) { ctx.air += dt; if (ctx.air > 10 && !me.trip) earn('air'); ctx.drop = Math.max(ctx.drop, me.y); } else { if (me.water && ctx.drop > 100) earn('dive'); ctx.air = 0; ctx.drop = 0; }
      if (me.trip) { ctx.air = 0; ctx.drop = 0; ctx.lx = ctx.lz = 0; return; }
      if (earth) {
        if (!me.air && me.y > 325 && me.place && me.place.id === 'city') earn('tower'); if (me.water && me.v > 48) { ctx.sea += Math.hypot(dx, dz); if (ctx.sea > 1500) earn('sea'); } else if (!me.air) ctx.sea = 0;
        if (me.v > 1000 && me.v < L.LIGHT * 0.02 && me.place && me.place.id === 'city' && land.U.uNight.value > 0.6) earn('midnight'); if (Math.abs(me.v - 320) < 26 && !me.air) { ctx.level += dt; if (ctx.level > 5) earn('level'); } else ctx.level = 0;
        if (me.v > 1e5) { ctx.sun += Math.min(0.28 * dt, me.v / 3600 * dt / 40075 * 3); if (ctx.sun > 1) earn('sun'); }
      }
      if (me.v < 8 || land.id === 'globe' || land.id === 'well') ctx.lx = ctx.lz = 0; else { ctx.lx += dx; ctx.lz += dz; if (Math.abs(ctx.lx) >= SIZE || Math.abs(ctx.lz) >= SIZE) earn('lap'); if (dx * ctx.lx < -Math.abs(dz) * 2) ctx.lx = 0; if (dz * ctx.lz < -Math.abs(dx) * 2) ctx.lz = 0; }
    }

    // -------------------------------------------------------------------------------------------- shards
    // Placed once per world, always the same, only on ground you can stand on.
    var spots = {};
    function top(H, x, z) { var k = OL.landKit, i = Math.round(k.mod(x, SIZE) / k.CELL) % k.N, j = Math.round(k.mod(z, SIZE) / k.CELL) % k.N; for (var n = 0; n < 60; n++) { var b = [i, j], h = H[j * k.N + i]; for (var a = -1; a <= 1; a++) for (var c = -1; c <= 1; c++) { var p = k.mod(j + c, k.N) * k.N + k.mod(i + a, k.N); if (H[p] > h) { h = H[p]; b = [k.mod(i + a, k.N), k.mod(j + c, k.N)]; } } if (b[0] === i && b[1] === j) break; i = b[0]; j = b[1]; } return [i * k.CELL, j * k.CELL]; }
    function shardsOf(id) {
      if (id === 'globe' || id === 'well') return []; if (spots[id]) return spots[id]; var S = land.prepare(id), k = OL.landKit, out = [], r = L.rng(id === 'earth' ? 2024 : id === 'moon' ? 1969 : 1976), i;
      function groundOf(x, z) { var i = Math.round(k.mod(x, SIZE) / k.CELL) % k.N, j = Math.round(k.mod(z, SIZE) / k.CELL) % k.N; return S.H[j * k.N + i]; }
      function add(x, z, y) { out.push({ id: id + out.length, x: k.mod(x, SIZE), z: k.mod(z, SIZE), y: y === undefined ? null : y }); }
      function built(x, z) { return S.bh[Math.floor(k.mod(z, SIZE) / 64) * k.BN + Math.floor(k.mod(x, SIZE) / 64)] > 0; }
      function far(x, z, d) { return out.every(function (o) { return Math.hypot(wrap(o.x - x), wrap(o.z - z)) > d; }); }
      if (id === 'earth') {
        var B = []; for (i = 0; i < k.BN * k.BN; i++) if (S.bh[i] > 34) B.push(i); var tower = B.reduce(function (a, b) { return S.bh[b] > S.bh[a] ? b : a; }); [tower].concat(B.sort(function (a, b) { return (a * 7919 % 1013) - (b * 7919 % 1013); })).forEach(function (c) { var x = (c % k.BN + 0.5) * 64, z = (Math.floor(c / k.BN) + 0.5) * 64; if (out.length < 11 && far(x, z, 150)) add(x, z, S.bb[c] + S.bh[c]); });
        [[2720, -1584], [3072, -1200], [2400, -1920]].forEach(function (p) { add(p[0], p[1]); });
        [[330, 2080], [760, 2380], [330, 2760], [-260, 2500], [-560, 2960], [1250, 2650], [1000, 3150], [-950, 2600]].forEach(function (p) { var t = top(S.H, p[0], p[1]); if (far(t[0], t[1], 60)) add(t[0], t[1]); });
        [[-2300, 700], [-2900, -300], [-3400, 1100], [-2700, 1700], [-3500, -900], [-2500, -1300]].forEach(function (p) { add(p[0], p[1], 0); });
        [[-300, -3330], [-900, -3000], [400, -3500], [1500, 900], [-1500, 1500], [140, 330], [-480, -120], [1900, 300], [2100, -600], [3300, -300], [1350, -1900], [-1200, -700], [-900, 700], [900, 700], [3600, 1500], [-1540, 330]].forEach(function (p) { if (out.length < 40 && far(p[0], p[1], 90) && !built(p[0], p[1])) add(p[0], p[1]); });
        while (out.length < 40) { var x = wrap(r() * SIZE), z = wrap(r() * SIZE); if (far(x, z, 420) && groundOf(x, z) > 4 && !built(x, z)) add(x, z); } out.length = 40;
      } else {
        (id === 'moon' ? [[1900, -1500], [1080, -1500], [-420, 220], [120, -160]] : [[700, 2350], [840, 2200], [520, -720], [1400, OL.marsCanyon(1400)], [2900, OL.marsCanyon(2900)], [-1800, OL.marsCanyon(-1800)]]).forEach(function (p) { add(p[0], p[1]); });
        while (out.length < 12) { var x2 = wrap(r() * SIZE), z2 = wrap(r() * SIZE), t2 = top(S.H, x2, z2); if (r() < 0.6 && far(t2[0], t2[1], 700)) add(t2[0], t2[1]); else if (far(x2, z2, 700)) add(x2, z2); }
      }
      return spots[id] = out;
    }
    self.shardsOf = shardsOf;
    var SN = 40, gem = new T.InstancedMesh(new T.OctahedronGeometry(1, 0).scale(0.62, 1.15, 0.62), new T.MeshLambertMaterial({ color: '#FFE05A', emissive: '#FFB400', emissiveIntensity: 0.75, flatShading: true }), SN);
    var ray = new T.InstancedMesh(new T.CylinderGeometry(0.9, 0.9, 1, 10, 1, true).translate(0, 0.5, 0), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, vertexShader: 'varying float vY; varying float vF; void main(){ vY=position.y; vec4 mv=viewMatrix*instanceMatrix*vec4(position,1.); vF=smoothstep(12.,60.,-mv.z)*(1.-smoothstep(1300.,1900.,-mv.z)); gl_Position=projectionMatrix*mv; }', fragmentShader: 'precision highp float; varying float vY,vF; void main(){ float a=pow(1.-vY,1.6)*.62*vF; gl_FragColor=vec4(vec3(1.,.80,.25)*a,a*.55); }' }), SN);
    gem.frustumCulled = ray.frustumCulled = false; ray.renderOrder = 3; scene.add(gem, ray); var _m = new T.Matrix4(), _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(), _e = new T.Euler();
    function setAt(mesh, i, x, y, z, ry, sx, sy, sz) { _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(sx, sy, sz)); mesh.setMatrixAt(i, _m); }
    var last = { x: me.x, z: me.z }, seg = { x: 0, z: 0, L2: 1e-6 }, time = 0;
    function near(x, z) { // how close the last stretch of running came to this point
      var ax = wrap(x - last.x), az = wrap(z - last.z), t = clamp((ax * seg.x + az * seg.z) / seg.L2, 0, 1); return Math.hypot(ax - seg.x * t, az - seg.z * t);
    }
    function shards() {
      var list = shardsOf(land.id), n = 0, f = Math.min(6, me.w * 0.006);
      for (var i = 0; i < list.length; i++) {
        var s = list[i]; if (save.shards.indexOf(s.id) >= 0) continue; var x = wrap(s.x - me.x), z = wrap(s.z - me.z), y = (s.y === null ? land.ground(s.x, s.z) : s.y) + 1.5 + Math.sin(time * 2 + i) * 0.22;
        if (!me.trip && Math.abs(me.y + 0.9 - y) < (s.y === null ? 9 : 4) + f && near(s.x, s.z) < 2.6 + f) { save.shards.push(s.id); keep(); say('shard', { n: save.shards.length }); api.sparkle(x, y, z); var c = save.shards.length; api.toast('Light shard', c + ' of 64', ''); if (c >= 10) earn('shard10'); if (c >= 64) earn('shards'); newLooks(); continue; }
        setAt(gem, n, x, y, z, time * 1.7 + i, 1, 1, 1); setAt(ray, n, x, y - 1, z, 0, 1, 190, 1); n++;
      }
      gem.count = ray.count = n; gem.instanceMatrix.needsUpdate = ray.instanceMatrix.needsUpdate = true; gem.visible = ray.visible = n > 0 && !me.trip && (me.beyond || me.v < L.LIGHT * 0.05);
    }
    self.found = function (id) { return save.shards.filter(function (s) { return s.indexOf(id) === 0; }).length; };

    // ------------------------------------------------------------------------------------------- sprints
    var gateG = (function () { var a = new T.TorusGeometry(9, 0.55, 8, 28, PI), s = [part(a, '#FFFFFF')]; for (var i = 0; i < 6; i++) s.push(part(K.box(1.5, 2.2, 1.35), '#E5202B', [Math.cos((i + 0.5) * PI / 6) * 9, Math.sin((i + 0.5) * PI / 6) * 9, 0], null, [0, 0, (i + 0.5) * PI / 6])); s.push(part(K.box(1.8, 1.2, 1.8), '#14121C', [9, 0.4, 0]), part(K.box(1.8, 1.2, 1.8), '#14121C', [-9, 0.4, 0])); return K.merge(s); })();
    var idleM = K.mat({}), nextM = K.mat({}, false, 0.55); self.gate = { geo: gateG, idle: idleM, next: nextM }; var starts = RACES.map(function () { var m = new T.Mesh(gateG, idleM); scene.add(m); return m; }), nextG = new T.Mesh(gateG, nextM), afterG = new T.Mesh(gateG, idleM), beam = new T.Mesh(new T.CylinderGeometry(8, 8, 220, 20, 1, true).translate(0, 110, 0), ray.material.clone()); nextM.color.set('#FFD21E');
    beam.material.vertexShader = 'varying float vY; varying float vF; void main(){ vY=position.y/220.; vec4 mv=modelViewMatrix*vec4(position,1.); vF=smoothstep(30.,140.,-mv.z)*.7; gl_Position=projectionMatrix*mv; }'; beam.renderOrder = 3; scene.add(nextG, afterG, beam); [nextG, afterG, beam].concat(starts).forEach(function (m) { m.frustumCulled = false; m.visible = false; });
    var race = null, armed = {};
    function setGate(m, p, dir) { var x = wrap(p[0] - me.x), z = wrap(p[1] - me.z); m.position.set(x, Math.max(land.ground(p[0], p[1]), 0) - 0.2, z); m.rotation.y = dir; m.visible = Math.hypot(x, z) < 3000; }
    function dirOf(a, b) { return Math.atan2(-wrap(b[0] - a[0]), -wrap(b[1] - a[1])); }
    function point(r, i) { return i < 0 ? r.at : r.g[i]; }
    function begin(r) { race = { r: r, k: 0, t: 0, idle: 0, d: 1e9 }; say('race', { n: 0 }); $('raceName').textContent = r.name; $('race').classList.add('on'); }
    function stop(why) { if (!race) return; race = null; $('race').classList.remove('on'); $('arrow').style.opacity = 0; if (why) api.toast('Sprint', why, ''); }
    self.stopRace = function () { stop(); };
    // A teleport is not a segment of the run. Ignore everything between the two locations.
    self.relocate = function () {
      stop(); armed = {}; ctx = newRun(); last.x = me.x; last.z = me.z;
    };
    function finish() {
      var r = race.r, t = Math.round(race.t * 100) / 100, old = save.times[r.id], m = t <= r.medals[0] ? 0 : t <= r.medals[1] ? 1 : t <= r.medals[2] ? 2 : 3, best = old === undefined || t < old; if (best) { save.times[r.id] = t; keep(); }
      api.toast(best ? (m < 3 ? MEDAL[m] + ', a new best' : 'A new best') : (m < 3 ? MEDAL[m] : 'Finished'), clock(t), m === 0 ? r.name : MEDAL[Math.max(0, m - 1)] + ' is ' + clock(r.medals[Math.max(0, m - 1)])); say('medal', { m: m }); armed[r.id] = 4; stop(); if (m === 0) earn('gold'); if (golds() === 8) earn('golds'); newLooks();
    }
    function sprints(dt) {
      var tag = '', i;
      for (i = 0; i < RACES.length; i++) {
        var r = RACES[i], m = starts[i]; if (r.world !== land.id || me.trip || race) { m.visible = false; continue; } setGate(m, r.at, dirOf(r.at, r.g[0])); if (me.v > L.LIGHT * 0.05) m.visible = false; if (armed[r.id] > 0) { armed[r.id] -= dt; continue; }
        var d = near(r.at[0], r.at[1]); if (d < 60) tag = r.name + (save.times[r.id] ? ', best ' + clock(save.times[r.id]) : ', run through to start'); if (d < 9 && me.y - m.position.y < 14 && me.v > 3) { armed[r.id] = 3; begin(r); break; }
      }
      api.label(me.trip && me.trip.tag || api.lost && api.lost.tag || tag); nextG.visible = afterG.visible = beam.visible = false; if (!race) return; if (me.trip || race.r.world !== land.id) { stop('Run ended'); return; }
      race.t += dt; race.idle += dt; var R = race.r, g = R.g, p = g[race.k], q2 = g[race.k + 1]; setGate(nextG, p, dirOf(point(R, race.k - 1), q2 || [p[0] * 2 - point(R, race.k - 1)[0], p[1] * 2 - point(R, race.k - 1)[1]])); if (q2) setGate(afterG, q2, dirOf(p, q2)); beam.position.copy(nextG.position); beam.visible = nextG.visible;
      if (near(p[0], p[1]) < 11.5 + Math.min(5, me.w * 0.006) && me.y - nextG.position.y < 60) { race.k++; race.idle = 0; race.d = 1e9; api.sparkle(wrap(p[0] - me.x), me.y + 1, wrap(p[1] - me.z)); if (race.k >= g.length) { finish(); return; } say('gate', { n: race.k }); }
      var away = Math.hypot(nextG.position.x, nextG.position.z); if (race.idle > 0) race.d = Math.min(race.d, away); if (race.idle > 45 || away > race.d + 700) { stop('Run ended'); return; }
      $('raceTime').textContent = clock(race.t); $('raceGate').textContent = 'Gate ' + Math.min(race.k + 1, g.length) + ' of ' + g.length + ', gold ' + clock(R.medals[0]);
      p = g[race.k]; var bx = wrap(p[0] - me.x), bz = wrap(p[1] - me.z), a = Math.atan2(-bx, -bz) - api.cam.yaw; a -= 2 * PI * Math.round(a / (2 * PI)); $('arrow').style.opacity = Math.abs(a) > 0.35 ? 1 : 0; $('arrow').style.transform = 'translate(-50%,0) rotate(' + (-a * 180 / PI).toFixed(0) + 'deg)';
    }
    self.race = function () { return race; }; self.goTo = function (i) { var r = RACES[i], d = dirOf(r.at, r.g[0]); return { x: r.at[0] + Math.sin(d) * 45, z: r.at[1] + Math.cos(d) * 45, yaw: d, world: r.world }; };

    // --------------------------------------------------------------------------------------------- looks
    function open(l) { return !l.need || (l.shards && save.shards.length >= l.shards) || (l.feat && save.feats[l.feat]); }
    var had = LOOKS.filter(open).length; function newLooks() { var n = LOOKS.filter(open); if (n.length > had) { had = n.length; api.later(function () { api.toast('New look', 'Pick it in the menu', ''); }, 2600); } }
    function wear(id) { var l = LOOKS.filter(function (x) { return x.id === id; })[0]; if (!l || !open(l)) l = LOOKS[0]; save.look = l.id; keep(); api.runner.wear(l); self.trail = [new T.Color(l.trail[0]), new T.Color(l.trail[1])]; }
    self.wear = wear; wear(save.look);

    // ---------------------------------------------------------------------------------- life in the world
    var marks = OL.landmarks();
    marks.forEach(function (o) {
      o.g.visible = false; scene.add(o.g);
      o.cx = o.x; o.cz = o.z;                                    // where it stands now: boats drift
      var c = Math.cos(o.yaw), s = Math.sin(o.yaw);
      (o.solid || []).forEach(function (q) { land.solids.push({ of: o, x: q[0] * c + q[1] * s, z: q[1] * c - q[0] * s, r: q[2], h: q[3] }); });
    });
    var PN = 220, manB = K.merge([part(K.cyl(0.2, 0.26, 0.72, 6), '#FFFFFF', [0, 1.16, 0], [1, 1, 0.75])]), manR = K.merge([part(K.ball(0.17), '#C98A5E', [0, 1.72, 0]), part(K.ball(0.18, 0), '#3A2420', [0, 1.8, 0.03]), part(K.box(0.15, 0.8, 0.17), '#2A3348', [0.11, 0.4, 0]), part(K.box(0.15, 0.8, 0.17), '#2A3348', [-0.11, 0.4, 0])]);
    var men = [new T.InstancedMesh(manB, K.mat({}, false, 0, true), PN), new T.InstancedMesh(manR, K.mat({}, false, 0, true), PN)], COL_ = men.forEach(function (m) { m.userData.moves = 1; }), COL = ['#E5202B', '#FFC814', '#1E6BFF', '#2FB6BE', '#FF7A12', '#FFFFFF', '#8A3F78', '#57B545'], cc = new T.Color(); for (k = 0; k < PN; k++) men[0].setColorAt(k, cc.set(COL[k * 5 % 8])); men.forEach(function (m) { m.frustumCulled = false; m.count = 0; scene.add(m); }); self.folk = men;
    var walk = 0, walked = 0;
    function people(lite) { // they stop and stare when the sky is on fire
      var n = 0, look = api.epic ? smooth(0.35, 0.6, api.epic.star.heat) : 0, S_ = api.epic && api.epic.star; walk += (time - walked) * (1 - look); walked = time; if (land.id === 'earth' && me.v < 6000 && !me.trip) {
        var mx = ((me.x % SIZE) + SIZE) % SIZE, mz = ((me.z % SIZE) + SIZE) % SIZE, ci = Math.floor(mx / 64), cj = Math.floor(mz / 64), R = lite < 1 ? 2 : 3;
        for (var b = -R; b <= R; b++) for (var a = -R; a <= R; a++) { var i = (ci + a + 128) % 128, j = (cj + b + 128) % 128, c = j * 128 + i; if (!land.bh[c]) continue; for (var h = 0; h < 4 && n < PN; h++) {
          var sd = c * 4 + h, dir = sd % 2 ? 1 : -1, s = ((walk * (1.1 + (sd % 5) * 0.16) * dir + sd * 37.7) % 184 + 184) % 184, e = Math.floor(s / 46), o = s % 46 - 23, w = 22.8, x = e === 0 ? o : e === 1 ? w : e === 2 ? -o : -w, z = e === 0 ? -w : e === 1 ? o : e === 2 ? w : -o, ry = (e === 0 ? -PI / 2 : e === 1 ? PI : e === 2 ? PI / 2 : 0) + (dir < 0 ? PI : 0);
          var X = wrap((i + 0.5) * 64 + x - me.x), Z = wrap((j + 0.5) * 64 + z - me.z), D = Math.hypot(X, Z), sc = me.v > 60 && D < 34 ? 1 - D / 34 : 0, y = land.ground((i + 0.5) * 64 + x, (j + 0.5) * 64 + z) + (sc ? Math.abs(Math.sin(time * 9 + sd)) * (0.4 + sc) : Math.abs(Math.sin(walk * 7 + sd)) * 0.05); if (sc) ry = Math.atan2(-X, -Z) + PI; else if (look > 0.5) ry = Math.atan2(X - S_.x, Z - S_.z); else { var aw = api.power ? api.power.awe : 0; if (aw > 0.25 && D < 10 + 16 * aw) { ry = Math.atan2(X, Z); var give = clamp((12 - D) * 0.35, 0, 2.6) * aw / (D || 1); X += X * give; Z += Z * give; self.awed = (self.awed || 0) + 1; } } /* they turn to look, and make room */ setAt(men[0], n, X, y, Z, ry, 1, 1, 1); men[1].setMatrixAt(n, _m); n++; } }
      }
      men.forEach(function (m) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; });
    }
    var FN = 4, FB = 13, wing = new T.BufferGeometry(); wing.setAttribute('position', new T.Float32BufferAttribute([0, 0, -0.35, 0, 0, 0.35, 1.05, 1, 0.1, 0, 0, 0.35, 0, 0, -0.35, -1.05, 1, 0.1], 3)); var flock = new T.InstancedMesh(wing, new T.MeshBasicMaterial({ color: '#2B2836', side: T.DoubleSide }), FN * FB), flocks = []; flock.frustumCulled = false; scene.add(flock); for (k = 0; k < FN; k++) flocks.push({ x: me.x + 90 * (k + 1), z: me.z - 130 * k, y: 24 + k * 6, a: k * 2, up: 0 });
    function birds(dt) {
      var on = land.id === 'earth' && me.v < 4000 && !me.trip && land.U.uNight.value < 0.7; flock.visible = on; if (!on) return; var n = 0;
      flocks.forEach(function (f, i) {
        f.a += dt * (0.22 + i * 0.03); f.up = Math.max(0, f.up - dt * 0.25); var x = wrap(f.x - me.x), z = wrap(f.z - me.z), d = Math.hypot(x, z); if (d > 520) { var a = me.yaw + (Math.random() - 0.5) * 1.6, r = 300 + Math.random() * 180; f.x = me.x - Math.sin(a) * r; f.z = me.z - Math.cos(a) * r; f.up = 0; } if ((d < 60 && me.v > 90) || (api.epic && (api.epic.passed(x, z) || api.epic.star.heat > 0.3))) f.up = Math.min(1, f.up + dt * 5);
        var gone = api.epic ? smooth(0.3, 0.75, api.epic.star.heat) * 900 : 0; if (gone > 880) return; x += Math.sin(i * 1.7 + 2) * gone; z += Math.cos(i * 1.7 + 2) * gone; var gy = Math.max(0, land.ground(f.x, f.z)) + f.y + f.up * 26 + gone * 0.25; for (var b = 0; b < FB; b++) { var t = f.a + b * 0.17, R = 20 + (b % 4) * 3 + f.up * (12 + b * 3), bx = x + Math.cos(t) * R + (b % 3) * 2, bz = z + Math.sin(t) * R, fl = Math.sin(time * (7 + f.up * 9) + b * 1.3) * 0.55 + 0.12; setAt(flock, n++, bx, gy + Math.sin(t * 3 + b) * 1.6, bz, -t, 1, fl, 1); }
      }); flock.count = n; flock.instanceMatrix.needsUpdate = true;
    }
    function landmarks() {
      for (var i = 0; i < marks.length; i++) { var o = marks[i], g = o.g; if (o.world !== land.id) { g.visible = false; continue; } var x = o.x, z = o.z; if (o.boat) { x += Math.sin(time * 0.02 * o.sp + o.ph) * 90; o.cx = x; g.rotation.y = o.yaw + time * 0.01; } if (o.drift) { x += Math.sin(time * 0.05 + o.ph) * 26; z += Math.cos(time * 0.04 + o.ph) * 26; } var dx = wrap(x - me.x), dz = wrap(z - me.z); g.visible = dx * dx + dz * dz < 7e6; if (!g.visible) continue; g.position.set(dx, o.boat ? 0.1 + Math.sin(time * 1.1 + o.ph) * 0.18 : Math.max(0, land.ground(x, z)) + (o.up || 0) + (o.drift ? Math.sin(time * 0.4 + o.ph) * 2.5 : 0), dz); if (o.boat) g.rotation.z = Math.sin(time * 0.9 + o.ph) * 0.05; }
    }

    // ------------------------------------------------------------------------------------------ the menu
    var TABS = ['Feats', 'Sprints', 'Looks', 'Travel', 'Options'], tab = 'Feats';
    function button(text, cls, fn, off) { var b = el('button', cls, text); b.type = 'button'; if (off) b.disabled = true; else b.addEventListener('click', function () { say('ui', { kind: 'select' }); fn(); }); return b; }
    // The real Earth: where to start, and the map you steer by
    function explored() { var s = world.seenShare; return (s * 100).toFixed(s < 0.1 ? 2 : 1) + '% of the Earth seen, ' + L.big(s * 510.1e6) + ' km\u00b2'; }
    function sightList(b, fn, off) { var box = el('div', 'starts'); box.appendChild(el('strong', '', 'Landmarks, ' + sights() + ' of ' + OL.wonders.length + ' visited')); OL.wonders.forEach(function (w) { box.appendChild(button(w.name, 'go2' + (save.sights[w.name] ? ' been' : ''), function () { fn(w); }, off)); }); b.appendChild(box); }
    var STARTS = ['Cairo', 'London', 'New York', 'Tokyo', 'Amman', 'Rio de Janeiro', 'Cape Town', 'Sydney', 'Paris', 'Mumbai', 'Mount Everest', 'Mount Fuji'];
    function eta(km) { var s = km / Math.max(me.v, 5) * 3600; return s < 90 ? s.toFixed(s < 10 ? 1 : 0) + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : s < 172800 ? (s / 3600).toFixed(1) + ' h' : Math.round(s / 86400) + ' days'; }
    self.eta = eta;
    function drawMap(b) {
      var g = land.globe, w = el('div', 'atlas'), c = el('canvas'); c.width = 1440; c.height = 720; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Map of the world. Choose a place to run to.'); w.appendChild(c); b.appendChild(w); g.world(c, me.v);
      c.addEventListener('click', function (e) { var r = c.getBoundingClientRect(), p = g.pick(90 - (e.clientY - r.top) / r.height * 180, (e.clientX - r.left) / r.width * 360 - 180, 7); if (p) { g.dest = p; say('ui', { kind: 'select' }); draw(); } });
      var row = el('div', 'row'), t = el('div', 'w'), d = g.dest; t.appendChild(el('strong', '', d ? d.name : 'Choose a place on the map')); var way = d && g.wayTo(d);
      t.appendChild(el('span', '', d ? L.formatDistance(way.km) + ' away. ' + eta(way.km) + ' at your speed of ' + L.speedText(Math.max(me.v, 5)) + '.' : 'The yellow ring shows how far you could get in ten seconds at your speed.')); row.appendChild(t); if (d) row.appendChild(button('Clear', 'go2', function () { g.dest = null; draw(); })); b.appendChild(row);
      var sr = el('div', 'row'), sw = el('div', 'w'); sw.appendChild(el('strong', '', 'Explorer')); sw.appendChild(el('span', '', explored() + '. Dark parts of the map are waiting for you.')); sr.appendChild(sw); b.appendChild(sr);
      sightList(b, function (o) { g.dest = o; draw(); }, false);
      ['Kinetic Island'].concat(STARTS).forEach(function (n) { var p = g.find(n); if (!p) return; var q = g.wayTo(p), r = el('div', 'row'), x = el('div', 'w'); x.appendChild(el('strong', '', n)); x.appendChild(el('span', '', L.formatDistance(q.km) + ', ' + eta(q.km))); r.appendChild(x); r.appendChild(button(d && d.name === n ? 'Chosen' : 'Run there', 'go2', function () { g.dest = p; draw(); }, d && d.name === n)); b.appendChild(r); });
    }
    // The ways through time, and which of their conditions you have met. Nothing here is a button to another age: you have to run.
    function ways(b, busy) {
      var A = api.epic.ages, D = api.epic.doors, R = OL.time, globe = land.id === 'globe', C = L.LIGHT, n = A.power(), two = D.list.length > 1; function way(name, tag, text, list) { var r = el('div', 'row ways'), w = el('div', 'w'), u = el('ul'); r.appendChild(el('i', 'tag ' + tag.toLowerCase(), tag)); w.appendChild(el('strong', '', name)); w.appendChild(el('span', '', text)); list.forEach(function (c) { u.appendChild(el('li', c[1] ? 'ok' : '', c[0])); }); w.appendChild(u); r.appendChild(w); b.appendChild(r); return r; }
      way('To the future', 'Real', 'Near light speed the world\u2019s clock races ahead of yours. One way only.', [['On the real Earth', globe], ['Above 90% of light', !me.beyond && me.v > C * 0.9]]);
      way('Back in time', 'Theory', 'Beyond light, hold jump and the years run backwards, as far as the last dinosaurs. Slow down to arrive. The shards are not used up.', [['On the real Earth', globe], [n >= A.need ? A.need + ' light shards found' : n + ' of ' + A.need + ' light shards found', n >= A.need], ['Beyond light: reach 99.99%, hold jump', me.beyond]]);
      var W_ = api.epic.well, on = land.id === 'well'; way('Wait by the black hole', 'Real', 'Close to its edge your time runs slowly, and the world\u2019s clock gets ahead. One way only. Falling in is another matter, and wild.', [['At the Well, after Mars', on], ['So close that 1 second is 10 outside', on && W_.slow >= 10]]);
      var far = D.list.length ? R.span(Math.abs(D.drift())) + ' apart' : '', r = way('Time doors', 'Theory', two ? 'Your two doors are ' + far + '. Walk through the green one to go back, the violet one to go forward.' : D.list.length ? 'You are carrying the second door. It is ' + far + ' from the first. Set it down with F, or here.' : 'Set down a door, carry the second one near light speed, then set that down too. Never to a time before the first door.', [['First door standing', D.list.length > 0], ['Second door standing', two], ['Clocks further apart than light needs: ' + R.span(Math.max(D.need(), 1e-9)), D.list.length > 0 && D.works()]]), no = D.why();
      if (two) r.appendChild(button('Take down', 'go2', function () { D.clear(); draw(); })); else r.appendChild(button(busy || no || (D.list.length ? 'Set down the second' : 'Set down a door'), 'go2', function () { api.resume(); D.place(); }, !!busy || !!no));
      if (globe && two) D.list.forEach(function (d, i) { if (!D.stands(i)) return; var q = land.globe.wayTo(d), x = el('div', 'row'), w = el('div', 'w'); w.appendChild(el('strong', '', i ? 'Green door' : 'Violet door')); w.appendChild(el('span', '', L.formatDistance(q.km) + ' away. Leads to ' + R.date(Date.now(), D.beyond(i)).replace(/^Year/, 'year'))); x.appendChild(w); x.appendChild(button('Run there', 'go2', function () { land.globe.dest = d; api.resume(); })); b.appendChild(x); });
    }
    self.openMap = function () { tab = 'Map'; };
    function draw() {
      TABS = land.id === 'globe' ? ['Map', 'Feats', 'Sprints', 'Looks', 'Travel', 'Notebook', 'Options'] : ['Feats', 'Sprints', 'Looks', 'Travel', 'Notebook', 'Options']; if (TABS.indexOf(tab) < 0) tab = 'Feats';
      var busy = me.trip ? 'In transit' : me.lb ? 'At light barrier' : '';
      var t = $('tabs'), b = $('panel'), PICK = 'button, input', at = [].indexOf.call(b.querySelectorAll(PICK), document.activeElement), top = b.className === 'p-' + tab.toLowerCase() ? b.scrollTop : 0; t.textContent = ''; TABS.forEach(function (n) { var x = button(n, n === tab ? 'on' : '', function () { tab = n; draw(); $('tabs').children[TABS.indexOf(n)].focus({ preventScroll: true }); }); x.id = 'tab-' + n.toLowerCase(); x.setAttribute('aria-pressed', String(n === tab)); t.appendChild(x); }); b.textContent = ''; b.scrollTop = 0; b.className = 'p-' + tab.toLowerCase();
      if (tab === 'Map') drawMap(b);
      if (tab === 'Notebook') {
        self.newNotes = 0; var got = OL.NOTES.filter(function (n) { return save.notes[n.id] !== undefined; }), tr = el('div', 'row total'), tw = el('div', 'w'); tw.appendChild(el('strong', '', got.length + ' of ' + OL.NOTES.length + ' pages')); tw.appendChild(el('span', '', 'Pages open as you run into things. Real is measured physics. Theory means the equations allow it, but nobody has seen it. Wild is made up for fun.')); tr.appendChild(tw); b.appendChild(tr);
        got.concat(OL.NOTES.filter(function (n) { return save.notes[n.id] === undefined; })).forEach(function (n) { var open_ = save.notes[n.id] !== undefined, r = el('div', 'row' + (open_ ? '' : ' lock')), w = el('div', 'w'); r.appendChild(el('i', 'tag ' + n.tag.toLowerCase(), n.tag)); w.appendChild(el('strong', '', n.name)); w.appendChild(el('span', '', open_ ? n.text(save.notes[n.id]) : 'To open: ' + n.how.charAt(0).toLowerCase() + n.how.slice(1))); r.appendChild(w); b.appendChild(r); });
      }
      if (tab === 'Feats') { // the story so far
        var sg = api.saga, cur = sg.over() ? null : sg.now(), gr = el('div', 'row wide saga'), gw = el('div', 'w'), gl = el('ol'); gw.appendChild(el('strong', '', 'The Long Run')); gw.appendChild(el('span', '', sg.over() ? 'You ran all of it. The light was yours.' : cur ? 'Next: ' + cur.goal + '. Any order works.' : '')); OL.SAGA.forEach(function (c) { gl.appendChild(el('li', sg.done(c) ? 'done' : c === cur ? 'now' : '', sg.done(c) || c === cur ? c.name : 'Not yet')); }); gw.appendChild(gl); gr.appendChild(gw); gr.appendChild(el('em', '', sg.count() + ' / ' + OL.SAGA.length)); b.appendChild(gr);
      }
      if (tab === 'Feats') { // the falling star can also be called
        var sr0 = el('div', 'row star'), sw0 = el('div', 'w'), star = api.epic.star, coming = star.phase && star.phase !== 'shower' && star.phase !== 'burst'; sw0.appendChild(el('strong', '', 'Falling star')); sw0.appendChild(el('span', '', 'A mountain on fire, over Kinetic Island. Reach ' + star.need + ' km/h, jump at it, and jump again in the air. High places reach further.')); sr0.appendChild(sw0);
        sr0.appendChild(button(busy || (coming ? 'On its way' : star.phase ? 'It just fell' : land.id === 'earth' ? 'Call it down' : 'Go there'), 'go2', function () { if (land.id === 'earth') { api.resume(); star.call(true); } else { star.next = 12; api.visit({ world: 'earth', x: 30, z: 62, yaw: 0 }); } }, !!busy || !!star.phase)); b.appendChild(sr0);
      }
      if (tab === 'Feats') { // and so can a storm
        var W = api.storm, on_ = !!W.phase && W.phase !== 'end' && W.phase !== 'open', wr = el('div', 'row storm'), ww = el('div', 'w'); ww.appendChild(el('strong', '', land.id === 'mars' ? 'Dust storm' : 'Thunderstorm')); ww.appendChild(el('span', '', 'Outrun the thunder, or break the sound barrier underneath and blow the sky open. In slow motion the drops hang in the air.')); wr.appendChild(ww);
        wr.appendChild(button(busy || (on_ ? 'Send it away' : W.phase ? 'Clearing up' : W.can() ? 'Bring it' : 'No weather here'), 'go2', function () { api.resume(); W.call(!on_); }, !!busy || (!on_ && (!!W.phase || !W.can())))); b.appendChild(wr);
      }
      if (tab === 'Feats') FEATS.forEach(function (f) { var d = save.feats[f.id], r = el('div', 'row' + (d ? ' done' : '')); r.appendChild(el('i', 'tick')); var w = el('div', 'w'); w.appendChild(el('strong', '', f.name)); w.appendChild(el('span', '', f.how)); r.appendChild(w); if (f.of && !d) r.appendChild(el('em', '', progress(f) + ' / ' + f.of)); b.appendChild(r); });
      if (tab === 'Sprints') RACES.forEach(function (r, i) { var time_ = save.times[r.id], m = time_ === undefined ? -1 : time_ <= r.medals[0] ? 0 : time_ <= r.medals[1] ? 1 : time_ <= r.medals[2] ? 2 : 3, row = el('div', 'row'); row.appendChild(el('i', 'medal m' + m)); var w = el('div', 'w'); w.appendChild(el('strong', '', r.name)); w.appendChild(el('span', '', (r.world === 'earth' ? '' : OL.WORLDS[r.world].name + '. ') + (time_ === undefined ? 'Not run yet' : 'Best ' + clock(time_)) + ', gold ' + clock(r.medals[0]))); row.appendChild(w); var locked = !save.seen[r.world]; row.appendChild(button(locked ? 'Reach ' + OL.WORLDS[r.world].the : busy || 'Go there', 'go2', function () { api.visit(self.goTo(i)); }, locked || busy)); b.appendChild(row); });
      if (tab === 'Sprints') { // somewhere to try the moves
        var pr = el('div', 'row wide drillrow'), pw = el('div', 'w'); pw.appendChild(el('strong', '', 'Practice route')); pw.appendChild(el('span', '', 'A bend to drift, walls to kick, a gap to dash, a ramp and a way out over the sea. ' + (save.practice ? 'Best ' + clock(save.practice) + '. ' : '') + api.keyFor('again') + ' starts it again.')); pr.appendChild(pw); if (api.drill.on) pr.appendChild(button('Leave', 'go2', function () { api.drill.leave(); draw(); }));
        pr.appendChild(button(busy || (api.drill.on ? 'Start again' : 'Start'), 'go2', function () { api.resume(); api.drill.begin(); }, !!busy)); b.appendChild(pr);
      }
      if (tab === 'Looks') LOOKS.forEach(function (l) { var ok = open(l), c = button('', 'look' + (save.look === l.id ? ' on' : ''), function () { wear(l.id); draw(); }, !ok), s = el('div', 'sw'); [l.c[0], l.c[1], l.scarf, l.trail[0]].forEach(function (h) { var x = el('i'); x.style.background = h; s.appendChild(x); }); c.appendChild(s); c.appendChild(el('strong', '', l.name)); c.appendChild(el('span', '', save.look === l.id ? 'Wearing it' : ok ? 'Wear it' : l.need)); b.appendChild(c); });
      if (tab === 'Travel') { // the way home from any age, always first
        var yrs = me.ahead / OL.time.YEAR, tr0 = el('div', 'row wide'), tw0 = el('div', 'w'); tr0.appendChild(el('i', 'globe earth')); tw0.appendChild(el('strong', '', Math.abs(yrs) > 1 ? 'Today' : 'The ages of the Earth')); tw0.appendChild(el('span', '', Math.abs(yrs) > 1 ? 'The world\u2019s clock says ' + OL.time.date(Date.now(), me.ahead).replace(/^Year/, 'year') + '. ' + (land.id === 'globe' ? 'Go back to today, right where you are.' : 'The real Earth will look that old when you get there. Turn it back to today.') : 'Run near light speed on the real Earth and the planet ages around you: rising towns, falling seas, a swelling Sun, the last star. You can always come back to today here.')); tr0.appendChild(tw0); if (Math.abs(yrs) > 1) tr0.appendChild(button('Back to today', 'go2', function () { api.resume(); api.epic.ages.today(); }, !!busy)); b.appendChild(tr0);
        ways(b, busy);
        var stops = land.id === 'globe' && world.ready ? OL.past.stops(-yrs) : []; if (stops.length) { var sb = el('div', 'starts'); sb.appendChild(el('strong', '', 'Places in this age')); stops.forEach(function (q) { sb.appendChild(button(q[0], 'go2', function () { api.visit({ world: 'globe', x: 0, z: 0, yaw: 0, name: q[0], lat: q[1], lon: q[2], then: true }); }, !!busy)); }); b.appendChild(sb); }
        var er = el('div', 'row wide'), ew = el('div', 'w'); er.appendChild(el('i', 'globe earth')); ew.appendChild(el('strong', '', 'Planet Earth, true size')); ew.appendChild(el('span', '', 'Early version. The whole real world: 40,075 km around. Choose where to start. Heights by NOAA, colours by NASA, coasts and towns made with Natural Earth. The older Earth: PALEOMAP by Scotese and Wright (2018), CC BY 4.0.')); er.appendChild(ew); b.appendChild(er);
        var pick = el('div', 'starts'); STARTS.forEach(function (n) { pick.appendChild(button(n, 'go2', function () { api.visit({ world: 'globe', x: 0, z: 0, yaw: 0, name: n }); }, !!busy)); }); b.appendChild(pick); sightList(b, function (w) { api.visit({ world: 'globe', name: w.name }); }, !!busy);
      }
      if (tab === 'Travel') { var rl = el('div', 'row'), wl = el('div', 'w'), hl = land.id === 'lost'; rl.appendChild(el('i', 'globe lost')); wl.appendChild(el('strong', '', 'The Lost Valley')); wl.appendChild(el('span', '', hl ? 'You are 66 million years ago. Go back to today whenever you like.' : 'Where it began: dinosaurs, 66 million years ago, on their last day.')); rl.appendChild(wl); rl.appendChild(button(busy || (hl ? 'Back to today' : 'Go there'), 'go2', function () { api.resume(); api.lost.jump(hl ? 'earth' : 'lost'); }, !!busy)); b.appendChild(rl); if (hl) { var r9 = el('div', 'row'), w9 = el('div', 'w'), off = api.lost.stage === 'star' || api.lost.stage === 'run'; r9.appendChild(el('i', 'globe fire')); w9.appendChild(el('strong', '', 'The last day')); w9.appendChild(el('span', '', 'A star falls. Outrun the fire, all the way into today.')); r9.appendChild(w9); r9.appendChild(button(off ? 'It is falling' : 'Call the star', 'go2', function () { api.resume(); api.lost.last(); }, off)); b.appendChild(r9); } }
      if (tab === 'Travel') ['earth', 'moon', 'mars', 'well'].forEach(function (id) { var w0 = OL.WORLDS[id], here = land.id === id, seen = save.seen[id], row = el('div', 'row'); row.appendChild(el('i', 'globe ' + id)); var w = el('div', 'w'); w.appendChild(el('strong', '', w0.name)); w.appendChild(el('span', '', (id === 'well' ? (seen ? 'A black hole as heavy as four million Suns. ' : 'Not reached yet. Leap from Mars. ') : seen ? self.found(id) + ' of ' + (id === 'earth' ? 40 : 12) + ' shards found. ' : 'Not reached yet. ') + 'To leave: reach ' + L.plainSpeed(w0.escape) + ' and hold jump.')); row.appendChild(w); row.appendChild(button(here ? 'You are here' : seen ? busy || 'Go there' : 'Locked', 'go2', function () { api.visit({ world: id, x: w0.start[0], z: w0.start[1], yaw: 0 }); }, here || !seen || busy)); b.appendChild(row); });
      if (tab === 'Options') {
        var r1 = el('div', 'row'), w1 = el('div', 'w'); w1.appendChild(el('strong', '', 'Camera speed')); var lab = el('label', '', 'How fast the view turns'); lab.htmlFor = 'camSpeed'; w1.appendChild(lab); var rg = el('input'); rg.type = 'range'; rg.id = 'camSpeed'; rg.min = 0.4; rg.max = 2.2; rg.step = 0.1; rg.value = save.opt.look; rg.addEventListener('input', function () { save.opt.look = +rg.value; keep(); }); r1.appendChild(w1); r1.appendChild(rg); b.appendChild(r1);
        [['Invert up and down', 'Push up to look down', function () { return save.opt.invert; }, function () { save.opt.invert = !save.opt.invert; keep(); }], ['Cinematic camera', 'Short camera moves at the biggest moments', function () { return save.opt.cine; }, function () { save.opt.cine = !save.opt.cine; keep(); }], ['The light ahead', 'Someone to follow, and the next chapter in the corner', function () { return save.opt.guide; }, function () { save.opt.guide = !save.opt.guide; keep(); }], ['Weather', 'Now and then a thunderstorm rolls in by itself', function () { return save.opt.storms; }, function () { save.opt.storms = !save.opt.storms; keep(); }], ['Menacing aura', 'Stand perfectly still and it gathers. Or press ' + api.keyFor('slam') + ' on the ground', function () { return save.opt.aura; }, function () { save.opt.aura = !save.opt.aura; keep(); }], ['Show the controls', 'What you press, at the bottom of the screen', function () { return save.opt.show; }, function () { save.opt.show = !save.opt.show; api.showInputs(); keep(); }], ['Charge meter', 'A thin bar above the speed: what is stored for the next start', function () { return save.opt.charge; }, function () { save.opt.charge = !save.opt.charge; keep(); }], ['Reduce effects', 'No shake, blur or flashes', api.reduced, api.toggleReduce], ['Sound', 'Music and effects', function () { return !api.muted(); }, api.toggleMute]].forEach(function (o) { var row = el('div', 'row'), w = el('div', 'w'); w.appendChild(el('strong', '', o[0])); w.appendChild(el('span', '', o[1])); row.appendChild(w); var s = button('', 'switch', function () { o[3](); draw(); }); s.setAttribute('role', 'switch'); s.setAttribute('aria-checked', String(!!o[2]())); s.setAttribute('aria-label', o[0]); s.appendChild(el('i')); row.appendChild(s); b.appendChild(row); });
        // one row for the six kinds of effect, so that the list stays short
        var er = el('div', 'row wide binds'), ew = el('div', 'w'), eb = el('div', 'bindlist fxs'); ew.appendChild(el('strong', '', 'Effects, one by one')); ew.appendChild(el('span', '', api.reduced() ? 'Reduce effects is on, and goes before all of these' : 'Turn off only what bothers you'));
        [['fxShake', 'Shake'], ['fxFlash', 'Flashes'], ['fxBend', 'Distortion'], ['fxBlur', 'Blur'], ['fxRoll', 'Camera roll'], ['fxManga', 'Manga letters']].forEach(function (q) { var x = button(q[1], 'go2', function () { save.opt[q[0]] = !save.opt[q[0]]; keep(); draw(); }); x.setAttribute('role', 'switch'); x.setAttribute('aria-checked', String(save.opt[q[0]])); x.setAttribute('aria-label', q[1]); eb.appendChild(x); }); ew.appendChild(eb); er.appendChild(ew); b.appendChild(er);
        var M = OL.motion, kr = el('div', 'row wide binds'), kw = el('div', 'w'), kl = el('div', 'bindlist'); kw.appendChild(el('strong', '', 'Controls')); kw.appendChild(el('span', '', 'Press one, then the new key or gamepad button. Taken ones swap. Move, brake, accelerate on the gamepad, pause and sound stay where they are.'));
        M.ACTIONS.forEach(function (a) { var line = el('p'); line.appendChild(el('span', '', a[1])); [['key', save.opt.keys, M.KEYS, M.keyName], ['pad', save.opt.pad, M.PADS, M.padName]].forEach(function (q) { if (!(a[0] in q[2])) return; var x = button(q[3](q[1][a[0]]), 'go2', function () { x.textContent = q[0] === 'key' ? 'Press a key' : 'Press a button'; api.capture(q[0], function (c) { if (c !== 'Escape') { if (M.bind(q[1], a[0], c)) { keep(); api.rekey(); } else api.toast('Controls', 'That one is taken', 'It has a fixed job'); } draw(); }); }); x.setAttribute('aria-label', a[1] + ', ' + (q[0] === 'key' ? 'key ' : 'gamepad ') + q[3](q[1][a[0]])); line.appendChild(x); }); kl.appendChild(line); });
        kl.appendChild(button('Back to the usual controls', 'go2', function () { save.opt.keys = M.readKeys(null); save.opt.pad = M.readPads(null); keep(); api.rekey(); draw(); })); kw.appendChild(kl); kr.appendChild(kw); b.appendChild(kr);
        var r3 = el('div', 'row'), w3 = el('div', 'w'); w3.appendChild(el('strong', '', 'Start fresh')); w3.appendChild(el('span', '', 'Clears shards, feats, times, looks, landmarks and the notebook in this browser')); r3.appendChild(w3); var armed2 = false, rb = button('Clear progress', 'go2', function () { if (!armed2) { armed2 = true; rb.textContent = 'Press again to clear'; return; } self.relocate(); save.shards.length = 0; save.feats = {}; save.times = {}; save.count = { lumber: 0, crash: 0, ghost: 0 }; save.seen = { earth: 1 }; save.seen[land.id] = 1; save.sights = {}; save.notes = {}; api.saga.restart(); world.been = save.sights; world.clearSeen(); world.seenNew = true; api.epic.doors.clear(); if (Math.abs(me.ahead) > OL.time.YEAR) api.epic.ages.today(); me.ahead = me.own = 0; had = 1; wear('classic'); keep(); flush(); draw(); }); r3.appendChild(rb); b.appendChild(r3);
      }
      b.scrollTop = top; if (at >= 0) { var l = b.querySelectorAll(PICK), k = Math.min(at, l.length - 1); while (k > 0 && l[k].disabled) k--; if (l[k]) l[k].focus({ preventScroll: true }); }
    }
    self.draw = draw;
    self.arrived = function (id) { if (land.id === 'moon' || land.id === 'mars' || land.id === 'well') note(land.id); save.seen[id] = 1; keep(); if (FEATS.some(function (f) { return f.id === id; })) earn(id); self.relocate(); };

    /** Every frame. dt is real time, sdt slows with slow motion. */
    self.frame = function (dt, sdt, run, lite) {
      time += sdt; seg.x = wrap(me.x - last.x); seg.z = wrap(me.z - last.z); if (Math.abs(seg.x) + Math.abs(seg.z) > Math.max(700, me.w * 0.1)) seg.x = seg.z = 0; seg.L2 = Math.max(1e-6, seg.x * seg.x + seg.z * seg.z);
      if (run) { watchFeats(sdt); watchNotes(dt); } shards(); sprints(run ? dt : 0); people(lite); birds(sdt); landmarks(); last.x = me.x; last.z = me.z; self.chip = land.id === 'well' ? '1 s here is ' + (api.epic.well.slow < 10 ? api.epic.well.slow.toFixed(2) : api.epic.well.slow.toFixed(0)) + ' s outside' : land.id === 'globe' ? L.formatDistance(me.v / 360) + ' in 10 s' : self.found(land.id) + ' / ' + (land.id === 'earth' ? 40 : 12); if (dirty && (dirty += dt) > 3) flush();
    };
    return self;
  };
})();
