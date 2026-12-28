/* Outrun Light: the loop, input, game states and HUD. */
(function () {
  'use strict';
  var OL = window.OL = window.OL || {}, L = OL.logic, T = window.THREE;
  function $(id) { return document.getElementById(id); }
  function problem(t) { $('problem').hidden = false; $('problemText').textContent = t; $('goText').hidden = true; }
  if (!T || !OL.World || !OL.Runner || !OL.FX) { problem('The 3D library could not load. Check your connection, then reload the page.'); return; }

  // ---------------------------------------------------------- safe wrappers
  function audio(m, a, b) { try { var o = OL.audio; if (o && typeof o[m] === 'function') return o[m](a, b); } catch (e) { /* the game never depends on sound */ } }
  OL.say = function (name, data) { audio('event', name, data); };
  var store = {
    get: function (k, d) { try { var v = window.localStorage.getItem('outrunlight.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { window.localStorage.setItem('outrunlight.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };

  // --------------------------------------------------------------- renderer
  var game = $('game'), canvas = $('view'), renderer;
  try { renderer = new T.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' }); if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2'); }
  catch (e) { problem('This game needs WebGL, which is not available in this browser. Try another browser, or turn on hardware acceleration.'); return; }
  renderer.info.autoReset = false; renderer.toneMapping = T.NoToneMapping;
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); problem('The graphics were interrupted. Reload the page to carry on.'); });

  var scene = new T.Scene(), camera = new T.PerspectiveCamera(60, 1, 0.1, 1400);
  var world = new OL.World(scene), runner = new OL.Runner(scene), fx = new OL.FX(renderer, scene, camera, world, runner);
  var sim = new L.Sim(1, { empty: true });

  // ------------------------------------------------------------------ state
  var mode = 'menu', view = { mode: 'menu', cam: 0, beat: 0 }, touch = false, auto = null, held = false;
  var best = store.get('best', { p: 0, km: 0 }), taught = store.get('taught', false), reduce = store.get('reduce', null);
  if (reduce === null) reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var deadT = 0, coast = 0, streakN = 0, nearN = 0, acc = 0, maxPR = Math.min(2, window.devicePixelRatio || 1), pr = maxPR, prev = 0, runs = 0;

  function setReduce(on) { reduce = on; fx.reduce = on; $('reduceBtn').setAttribute('aria-checked', String(on)); game.classList.toggle('calm', on); }
  setReduce(reduce);

  function resize() { var w = Math.max(1, game.clientWidth), h = Math.max(1, game.clientHeight); renderer.setPixelRatio(pr); renderer.setSize(w, h, false); fx.resize(w, h, pr); }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(game); window.addEventListener('resize', resize); resize();

  function setMode(m) { mode = m; view.mode = m === 'paused' ? 'run' : m; game.className = game.className.replace(/\b(menu|run|over)\b/g, '').trim() + ' ' + (m === 'menu' ? 'menu' : m === 'end' ? 'over' : 'run'); }

  function wake() { // inside a user gesture
    audio('init');
    try { window.focus(); } catch (e) { /* framed */ } canvas.focus({ preventScroll: true });
  }
  function begin() {
    var again = mode !== 'menu';
    sim = new L.Sim((Date.now() ^ (Math.random() * 1e9)) >>> 0, { teach: !taught || runs === 0 }); runs++;
    world.reset(0); fx.reset(); runner.reset(); view.cam = again ? 0.75 : 0.02; streakN = nearN = 0; acc = 0; hud.reset();
    $('start').classList.add('gone'); $('end').hidden = true; $('paused').hidden = true;
    if (again) restartAnim($('wipe'), 'go');
    setMode('run'); audio('setPaused', false); OL.say('start');
  }
  function pause(on) {
    if (on && mode === 'run') { setMode('paused'); $('paused').hidden = false; OL.say('ui', { kind: 'pause' }); audio('setPaused', true); $('resumeBtn').focus({ preventScroll: true }); }
    else if (!on && mode === 'paused') { setMode('run'); $('paused').hidden = true; audio('setPaused', false); OL.say('ui', { kind: 'resume' }); canvas.focus({ preventScroll: true }); prev = 0; }
  }
  function mute() { var m = !audio('isMuted'); audio('setMuted', m); showMute(); }
  function showMute() { var m = !!audio('isMuted'); $('muteBtn').setAttribute('aria-pressed', String(m)); $('muteBtn').setAttribute('aria-label', m ? 'Turn sound on' : 'Mute sound'); }
  showMute();

  function finish() {
    var nb = sim.topP > best.p + 1e-6, v = L.speed(sim.topP), last = sim.last, topLast = -1;
    for (var i = 0; i < L.THINGS.length; i++) if (L.THINGS[i].p <= sim.topP) topLast = i;
    last = topLast; if (nb) best.p = sim.topP; if (sim.km > best.km) best.km = sim.km; store.set('best', best);
    var txt = L.speedText(v); $('endSpeed').textContent = txt; $('endSpeed').className = txt.length > 13 ? 'long' : ''; $('endCap').textContent = nb ? 'Top speed, a new best' : 'Top speed';
    $('endLast').textContent = last >= 0 ? L.THINGS[last].name : 'Nothing yet'; $('endNext').textContent = last + 1 < L.THINGS.length ? L.THINGS[last + 1].name : 'Nothing left';
    $('endTime').textContent = L.formatTime(sim.t); $('endDist').textContent = L.formatDistance(sim.km); $('endBest').textContent = L.speedText(L.speed(best.p));
    $('end').hidden = false; setMode('end'); if (nb) OL.say('newBest');
  }

  // ------------------------------------------------------------------ input
  var KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', ArrowDown: 'slide', KeyS: 'slide', ShiftLeft: 'over', ShiftRight: 'over', KeyE: 'over' };
  function act(a) { if (mode === 'run') { sim.input(a); drain(); } }
  window.addEventListener('keydown', function (e) {
    var c = e.code, onButton = document.activeElement && document.activeElement.tagName === 'BUTTON' && (c === 'Space' || c === 'Enter');
    if (e.ctrlKey || e.metaKey || e.altKey || c === 'Tab' || /^F\d/.test(c)) return;
    if (/^Arrow|^Space$|^Page|^Home$|^End$/.test(c) && !(onButton && mode === 'paused')) e.preventDefault();
    if (e.repeat) return;
    if (c === 'KeyM') { wake(); mute(); return; }
    if (mode === 'menu') { if (onButton) return; wake(); begin(); return; }
    if (c === 'KeyP' || c === 'Escape') { if (mode === 'run') pause(true); else if (mode === 'paused') pause(false); return; }
    if (mode === 'end') { if ((c === 'Space' || c === 'Enter' || c === 'KeyR' || c === 'ArrowUp') && deadT > 0.6) { e.preventDefault(); wake(); begin(); } return; }
    if (KEYS[c]) { setTouch(false); act(KEYS[c]); }
  });
  function setTouch(on) { if (touch === on) return; touch = on; game.classList.toggle('touch', on); $('goText').textContent = on ? 'Tap to run' : 'Press any key or tap to run'; }
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) setTouch(true);
  var tx = 0, ty = 0, tid = null, swiped = null, lastTap = 0; // swiped: the last move this touch made
  canvas.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'mouse') setTouch(true);
    wake(); tid = e.pointerId; tx = e.clientX; ty = e.clientY; swiped = null;
    if (mode === 'menu') { begin(); swiped = 'start'; }
  });
  window.addEventListener('pointermove', function (e) {
    if (e.pointerId !== tid || mode !== 'run') return;
    // One swipe is one move, however long or slow. Turning a corner without lifting makes a second move.
    var x = e.clientX, y = e.clientY, dx = x - tx, dy = y - ty;
    if ((swiped === 'right' && dx > 0) || (swiped === 'left' && dx < 0) || (swiped === 'slide' && dy > 0) || (swiped === 'jump' && dy < 0)) { tx = x; ty = y; return; }
    if (Math.max(Math.abs(dx), Math.abs(dy)) < (swiped ? 34 : 24)) return;
    swiped = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'slide' : 'jump');
    act(swiped); tx = x; ty = y;
  });
  function up(e) { if (e.pointerId !== tid) return; tid = null; if (!swiped && mode === 'run') { var n = performance.now(); if (n - lastTap < 320) { act('over'); lastTap = 0; } else lastTap = n; } }
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  document.addEventListener('contextmenu', function (e) { if (e.target === canvas) e.preventDefault(); });
  function button(id, fn) { $(id).addEventListener('click', function (e) { wake(); fn(); e.currentTarget.blur(); if (mode !== 'paused') canvas.focus({ preventScroll: true }); }); }
  button('pauseBtn', function () { if (mode === 'run') pause(true); else pause(false); }); button('muteBtn', mute); button('overBtn', function () { act('over'); });
  button('resumeBtn', function () { pause(false); }); button('againBtn', begin); button('runBtn', begin);
  button('reduceBtn', function () { setReduce(!reduce); store.set('reduce', reduce); OL.say('ui', { kind: 'select' }); });
  document.addEventListener('visibilitychange', function () { if (document.hidden && !held) pause(true); });

  // -------------------------------------------------------------- sim events
  function side() { return Math.max(-1, Math.min(1, sim.x / L.LANE_W)); }
  runner.onStep = function (foot, wheel) {
    if (mode !== 'run') { return; }
    if (wheel < 0.6) OL.say('step', { foot: foot, strength: 0.4 + 0.6 * L.intensity(sim.p) }); fx.step(foot, sim, L.intensity(sim.p), wheel);
  };
  runner.onBounce = function (n) { fx.on('bounce', sim, n); };
  function drain() {
    var E = sim.events, k = L.intensity(sim.p);
    for (var i = 0; i < E.length; i++) {
      var e = E[i], s;
      switch (e.type) {
        case 'lane': fx.on('lane', sim, e.dir); runner.lane(e.dir, k); OL.say('lane', { dir: e.dir }); break;
        case 'edge': fx.rollV -= e.dir * 0.7; break;
        case 'jump': fx.on('jump', sim, k); runner.jump(sim.v); OL.say('jump'); break;
        case 'slam': OL.say('slam'); break;
        case 'land': fx.on(e.slam ? 'slam' : 'land', sim, k); runner.land(e.slam ? 1 : k); OL.say('land', { strength: Math.min(1, 0.35 + 0.5 * k + (e.slam ? 0.3 : 0)) }); break;
        case 'slide': fx.on('slide', sim, k); runner.slide(sim.v); OL.say('slide'); break;
        case 'spark': streakN++; fx.on('spark', sim, e); fx.streak = streakN; OL.say('spark', { streak: streakN }); hud.bump(); break;
        case 'miss': streakN = 0; fx.dropStreak(); break;
        case 'near': nearN++; s = e.x > sim.x + 0.4 ? 1 : e.x < sim.x - 0.4 ? -1 : (nearN % 2 ? 1 : -1); fx.on('near', sim, s); runner.near(s); hud.near(nearN, s); hud.bump(); OL.say('nearmiss', { side: s, streak: nearN }); break;
        case 'hit': streakN = nearN = 0; fx.dropStreak(); fx.on('hit', sim, e); runner.hit(); hud.hearts(e.left); OL.say('hit', { hearts: e.left }); break;
        case 'smash': fx.on('smash', sim, e); OL.say('smash', { side: Math.max(-1, Math.min(1, e.x / L.LANE_W)), kind: e.kind === 'sweep' ? 'sweeper' : e.kind }); break;
        case 'full': OL.say('overdriveReady'); break;
        case 'over': fx.on('over', sim, k); runner.power(); OL.say('overdriveStart'); break;
        case 'overEnd': OL.say('overdriveEnd'); break;
        case 'pass': s = L.THINGS[e.index]; world.react(s.key); fx.on('overtake', sim, s); hud.card(s); if (s.key) OL.say('pass', { id: s.id || s.key, side: s.side }); break;
        case 'soon': fx.soon(e.stage); break;
        case 'stage': fx.stage(e.stage, e.up, sim); if (e.up) OL.say('stage', { n: e.stage + 1 }); hud.stage(e.stage, e.up); break;
        case 'row': if (e.row.id < 3 && e.row.id === 2 && !taught) { taught = true; store.set('taught', true); } break;
        case 'dead': deadT = 0; coast = sim.u; runner.die(sim.y); sim.rows.forEach(function (r) { r.cleared = true; }); sim.sparks.length = 0; fx.on('death', sim); OL.say('death'); setMode('dead'); break;
      }
    }
    E.length = 0;
  }

  // --------------------------------------------------------------------- HUD
  function restartAnim(el, c) { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); }
  var hud = (function () {
    var H = { shape: '', unit: 'km/h' }, cells = [], digits = $('digits'), unitEl = $('unit'), slab = document.querySelector('.slab'), txt = {};
    function put(id, s) { if (txt[id] !== s) { txt[id] = s; $(id).textContent = s; } }
    function build(num) { // one rolling column per digit; anything else is plain text
      digits.textContent = ''; cells = [];
      var parts = num.match(/\d|[.,]|[^\d.,]+/g) || [];
      parts.forEach(function (c) {
        var s = document.createElement('span');
        if (/\d/.test(c)) { s.className = 'd'; var r = document.createElement('i'); for (var n = 0; n < 10; n++) { var b = document.createElement('b'); b.textContent = n; r.appendChild(b); } s.appendChild(r); cells.push({ el: r, box: s, v: -1, ch: 0 }); }
        else { s.className = /[.,]/.test(c) ? 'c' : 'w'; s.textContent = c; }
        digits.appendChild(s);
      });
    }
    H.speed = function (v) {
      var f = L.formatSpeed(v), shape = f.num.replace(/\d/g, '0');
      if (shape !== H.shape) { H.shape = shape; build(f.num); }
      var ds = f.num.replace(/\D/g, '');
      for (var i = 0; i < cells.length; i++) {
        var c = cells[i], d = +ds[i]; if (c.v === d) { c.ch *= 0.9; continue; }
        c.ch = c.ch * 0.85 + 1; var fast = c.ch > 2.6 || (c.v === 9 && d === 0); if (c.fast !== fast) { c.fast = fast; c.box.classList.toggle('fast', fast); }
        c.v = d; c.el.style.transform = 'translateY(' + -d * 10 + '%)';
      }
      if (f.unit !== H.unit) {
        if (H.live) { var old = unitEl.cloneNode(true); old.removeAttribute('id'); old.className = 'out'; $('units').appendChild(old); setTimeout(function () { old.remove(); }, 720); restartAnim($('speedo'), 'jolt'); restartAnim(unitEl, 'in'); }
        unitEl.textContent = f.unit; H.unit = f.unit;
      }
    };
    H.reset = function () { H.live = false; H.shape = ''; H.speed(10); H.live = true; H.hearts(3); H.nextI = -1;['stageName', 'card', 'streak'].forEach(function (i) { $(i).classList.remove('go'); }); $('hint').classList.remove('show'); };
    H.hearts = function (n) { var h = $('hearts').children; for (var i = 0; i < 3; i++) h[i].classList.toggle('lost', i >= n); };
    H.bump = function () { restartAnim($('meter'), 'bump'); };
    H.near = function (n, s) { var e = $('streak'); e.textContent = n > 1 ? 'Close! ×' + n : 'Close!'; e.className = s > 0 ? 'r' : 'l'; restartAnim(e, 'go'); };
    H.card = function (t) { var c = $('card'); $('cardName').textContent = t.name; $('cardSpeed').textContent = t.kmh > L.LIGHT ? '' : L.plainSpeed(t.kmh); c.className = t.side > 0 ? 'r' : 'l'; restartAnim(c, 'go'); };
    H.stage = function (i, up) { var e = $('stageName'); e.textContent = up ? (i === 2 ? 'Sound barrier' : L.STAGES[i].name) : 'Back to the ' + L.STAGES[i].name.toLowerCase(); restartAnim(e, 'go'); };
    var lean = -1, fillV = -1, rungV = -1, tick = 0;
    H.update = function (f) {
      H.speed(sim.v);
      var l = Math.round(f * 100); if (l !== lean) { lean = l; slab.style.transform = 'skewX(' + (-5 - 13 * f).toFixed(1) + 'deg) scaleX(' + (1 + 0.07 * f).toFixed(3) + ')'; }
      var on = sim.over > 0, m = Math.round((on ? sim.over / 3 : sim.meter) * 200) / 200; if (m !== fillV) { fillV = m; $('fill').style.transform = 'scaleX(' + m + ')'; }
      var ready = sim.meter >= 1 && !on; if (ready !== H.ready || on !== H.on) { H.ready = ready; H.on = on; $('meter').classList.toggle('ready', ready); $('meter').classList.toggle('on', on); game.classList.toggle('ready', ready); }
      put('meterText', on ? 'Smash through!' : ready ? (touch ? 'Double tap!' : 'Press Shift!') : 'Overdrive');
      if (tick++ % 6 === 0) {
        put('dist', L.formatDistance(sim.km)); put('best', best.p > 0 ? 'Best ' + L.speedText(L.speed(Math.max(best.p, sim.topP))) : '');
        var n = L.THINGS[sim.passed], b = sim.passed ? L.THINGS[sim.passed - 1].p : 0;
        if (n) { put('nextName', n.name); put('nextSpeed', n.kmh > L.LIGHT ? '' : L.speedText(n.kmh)); put('nextIn', Math.max(0, Math.ceil((n.p - sim.p) / (on ? 3 : 1))) + ' s away'); var r = Math.round(L.clamp((sim.p - b) / (n.p - b), 0, 1) * 100) / 100; if (r !== rungV) { rungV = r; $('rung').style.transform = 'scaleY(' + r + ')'; } }
        else { put('nextName', 'Nothing left'); put('nextSpeed', ''); put('nextIn', ''); }
      }
      // teach each move the first time it is needed
      var r0 = sim.opts.teach !== false ? sim.nextRow() : null, show = false;
      if (r0 && r0.id < 3) {
        var tau = (r0.d - sim.S) / sim.u, a = r0.id === 0 ? 'low' : r0.id === 2 ? 'high' : sim.lane !== r0.safe ? (r0.safe < sim.lane ? 'left' : 'right') : null;
        if (tau < 2.1 && tau > 0 && a && !(a === 'low' && sim.jumpT >= 0) && !(a === 'high' && sim.slideT > 0)) { show = true; put('hintKey', a === 'low' ? '↑' : a === 'high' ? '↓' : a === 'left' ? '←' : '→'); put('hintText', a === 'low' ? (touch ? 'Swipe up to jump' : 'Jump') : a === 'high' ? (touch ? 'Swipe down to slide' : 'Slide') : touch ? 'Swipe to dodge' : 'Dodge'); }
      }
      if (show !== H.hint) { H.hint = show; $('hint').classList.toggle('show', show); }
    };
    return H;
  })();

  // -------------------------------------------------------------------- loop
  var aud = { mode: 'menu', p: 0, k: 0, v: 10, stage: 1, x: 0, airborne: false, sliding: false, overdrive: false, timeScale: 1, hearts: 3, meter: 0 }, optM = { menu: false, end: false };
  function frame(dt, draw) { // dt is real seconds
    var ts = 1, sdt = 0, move = 0, f = L.intensity(sim.p), S0;
    if (mode === 'paused') { if (draw) { fx.render(); } return; }
    var b = audio('beat'); view.beat = b && b.phase >= 0 ? Math.pow(1 - b.phase, 3) : 0;
    if (mode === 'run') {
      ts = fx.timeScale(dt, sim); sdt = dt * ts; acc += sdt; S0 = sim.S;
      while (acc >= L.STEP && mode === 'run') { acc -= L.STEP; if (auto) L.bot(sim, auto.over); sim.step(L.STEP); if (sim.events.length) drain(); }
      // draw between steps, so slow motion stays smooth
      move = sim.S - S0; view.cam = Math.min(1, view.cam + dt / 0.95);
      f = L.intensity(sim.p);
    } else if (mode === 'menu') { sdt = dt; move = 8 * dt; view.cam = 0; f = 0; }
    else { // tumbling to a stop, then the end screen
      ts = fx.timeScale(dt, sim); sdt = dt * ts; deadT += dt; coast *= Math.exp(-sdt * 2.2); move = coast * sdt; view.cam = Math.max(0, view.cam - dt / 1.5 * (deadT > 0.35 ? 1 : 0)); f *= Math.exp(-deadT * 1.4);
      if (mode === 'dead' && deadT > 0.75) finish();
    }
    optM.menu = mode === 'menu'; optM.end = mode === 'end';
    runner.update(sdt, dt, sim, f, optM);
    fx.update(sdt, dt, sim, f, view);
    world.update(sdt, move, sim, camera, view.cam < 0.7);
    if (mode === 'run' || mode === 'dead') hud.update(f);
    aud.mode = mode === 'menu' ? 'menu' : mode === 'run' ? 'run' : 'dead'; aud.p = sim.p; aud.k = f; aud.v = sim.v; aud.stage = sim.stage + 1; aud.x = side(); aud.airborne = sim.jumpT >= 0; aud.sliding = sim.slideT > 0; aud.overdrive = sim.over > 0; aud.timeScale = ts; aud.hearts = sim.hearts; aud.meter = sim.meter;
    audio('update', dt, aud);
    if (draw) fx.render();
  }
  // Lower the resolution when frames run slow, judged by the median of 60 frames so a single hitch never counts.
  // A steady 30 fps can also be the device's own limit (battery saver, a background tab), where fewer pixels change
  // nothing: then go back to full sharpness and leave it alone.
  var times = new Float32Array(60), timeN = 0, firstMed = 0, lowMed = 0, good = 0, raised = 0, settled = false;
  function setRes(v) { pr = v; good = 0; resize(); }
  function tuneRes(ms) {
    if (settled) return;
    times[timeN++] = ms; if (timeN < 60) return;
    timeN = 0; times.sort(); var med = times[30];
    if (lowMed) { settled = true; if (med > lowMed * 1.12) { setRes(0.6); fx.lite = 0.5; } } // full sharpness was on trial
    else if (med > 21) {
      if (!firstMed) firstMed = med;
      if (pr > 0.6) { setRes(Math.max(0.6, pr * 0.82)); if (raised > 1) settled = true; }
      else if (med > firstMed * 0.92) { lowMed = med; setRes(maxPR); }
      else { fx.lite = 0.5; settled = true; }
    } else if (pr < maxPR && med < 17.6 && ++good > 9) { raised++; setRes(Math.min(maxPR, pr * 1.12)); }
  }
  function loop(now) {
    requestAnimationFrame(loop);
    if (held) return;
    var raw = prev ? (now - prev) / 1000 : 1 / 60; prev = now;
    var dt = Math.min(raw, 0.05);                       // a tab switch never turns into a jump
    frame(dt, true);
    if (raw < 0.25) tuneRes(raw * 1000);
  }
  requestAnimationFrame(loop);

  // ------------------------------------------------------------------- debug
  function runNow() { if (mode !== 'run') { begin(); view.cam = 1; } }
  OL.debug = {
    setCharge: function (p) { runNow(); fx.reset(); view.cam = 1; sim.setCharge(p); world.reset(sim.stage); acc = 0; hud.update(L.intensity(p)); },
    autopilot: function (on, o) { auto = on ? { over: !o || o.over !== false } : null; },
    hold: function (on) { held = !!on; prev = 0; if (held) { pr = maxPR; resize(); } },
    step: function (sec, dt) { dt = dt || 1 / 60; for (var n = Math.max(1, Math.round(sec / dt)); n > 0; n--) frame(dt, n === 1); },
    setPiece: function (name) {
      var i = { soundBarrier: 2, leaveEarth: 3, slingshot: 4, starbow: 5, lightBarrier: 6 }[name]; if (!i) return false;
      this.setCharge(L.STAGES[i].p - L.STAGES[i].pre - 0.35); return true;
    },
    fire: function (name) { fx.fire(name, sim); },
    state: function () {
      return { mode: mode, p: sim.p, v: sim.v, speed: L.speedText(sim.v), u: sim.u, stage: sim.stage + 1, t: sim.t, hearts: sim.hearts, hits: sim.hits, meter: sim.meter, over: sim.over, lane: sim.lane, x: sim.x, y: sim.y, sliding: sim.slideT > 0, rows: sim.rows.length, piece: fx.piece, timeScale: fx.lastTs, trauma: fx.trauma, reduce: reduce,
        calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs.length, counts: fx.counts(), pixelRatio: pr, scarfDepth: runner.scarfDepth(), post: { blur: fx.pU.uBlur.value, fringe: fx.pU.uFr.value, flash: fx.pU.uFlash.value, shock: fx.pU.uShock.value.w, fov: camera.fov } };
    },
    input: function (a) { sim.input(a); drain(); },
    sim: function () { return sim; }, parts: { world: world, runner: runner, fx: fx, camera: camera }
  };
})();
