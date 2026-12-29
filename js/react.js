/* Outrun Light: the world notices you.

   Go past things fast and they answer: trees bend after you and lose leaves, walls and lamps rush by the ear, one side at a time. Break the sound
   barrier in a town, or run through it faster than sound, and its windows burst in a ring that spreads down the streets; car alarms follow.
   They are whole again half a minute later. And the first step of a sprint is worth a bang of its own. */
(function () {
  'use strict';
  var OL = window.OL, L = OL.logic, T = window.THREE;
  if (!T) return;
  var clamp = L.clamp, lerp = L.lerp, smooth = L.smooth, PI = Math.PI, K = OL.kit;
  function rnd(a, b) { return a + Math.random() * (b - a); }

  /** api: the same object the other modules get. */
  OL.React = function (api) {
    var me = api.me, land = api.land, fx = api.fx, say = api.say, globe = land.globe, self = { broken: 0 }, U = K.sunU, SH = U.uShat.value, next = 0, sides = [{ wall: false, at: '' }, { wall: false, at: '' }], run_ = 0, since = 0, wasOn = false, idle = 9, out = {}, tch = {}, G1 = [[0.24, 0.52, 0.16], [0.36, 0.66, 0.20], [0.16, 0.38, 0.12]], GLASS = [[1.5, 1.7, 1.9], [0.8, 0.95, 1.05], [2.4, 2.5, 2.6]];
    function here() { return (land.id === 'earth' || (land.id === 'globe' && globe.S < 1.8)) && !me.trip && !me.beyond; }
    function town() { return land.id === 'earth' ? land.cityM[land.cellAt(me.x, me.z)] > 0.45 : !!globe.city; }

    /** Windows burst outwards from the runner. k: how many of them. */
    self.shatter = function (k) {
      if (!here()) return; var s = SH[next = (next + 1) % SH.length]; s.set(0, 0, 0.5, k); s.t = 0; self.broken++;
      if (!town()) return; say('shatter', { k: k });
      // glass in the air in front of the nearest walls
      for (var n = 0, tries = 0; n < 9 * fx.lite && tries < 60; tries++) {
        var a = Math.random() * 2 * PI, r = rnd(10, 46), x = Math.sin(a) * r, z = Math.cos(a) * r, p = land.probe(me.x + x, me.z + z, out, false); if (p.kind !== 1) continue; n++;
        for (var j = 0; j < 12; j++) { var y = me.y + rnd(3, 20), b = 1 - 1 / r * rnd(2, 5); api.puff(me.x + x * b, y, me.z + z * b, -x / r * rnd(1, 9) + rnd(-3, 3), rnd(-2, 4), -z / r * rnd(1, 9) + rnd(-3, 3), rnd(0.9, 2), rnd(0.03, 0.11), GLASS[j % 3], 0.55, 11, 2, 0); }
      }
      if (land.id === 'earth' || Math.random() < 0.7) for (var q = 0; q < 3; q++) api.later(function () { if (here()) say('alarm', { pan: rnd(-0.9, 0.9), k: rnd(0.4, 1) }); }, 500 + q * 420 + Math.random() * 500);
    };
    /** A barrier broke here. */
    self.hit = function (id) { if (id === 'sound') { self.shatter(1); since = 0; } else if (id === 'star') self.shatter(0.7); };

    /** The first step of a sprint: the ground gives, dust stands up in a ring, and the camera is left behind. */
    self.ignite = function () {
      var y = Math.max(0, me.y) + 0.1, c = api.dust(), n; say('ignite', { water: me.water }); fx.shake(0.16); fx.fovV += 70; fx.ring(api.X(), y + 0.1, api.Z(), 0.5, 9, 0.55, 0.9, me.water ? [0.75, 0.95, 1] : [1, 0.92, 0.74], 0.55, 1, 0, 0);
      for (n = 0; n < 46 * fx.lite; n++) { var a = n / 46 * 2 * PI + rnd(-0.1, 0.1), s = rnd(5, 13); api.puff(me.x + Math.sin(a) * 0.6, y, me.z + Math.cos(a) * 0.6, Math.sin(a) * s, rnd(0.6, 3.5), Math.cos(a) * s, rnd(0.5, 1.1), rnd(0.16, 0.5), api.tint(c), 0, 2, 0, 0); }
      if (!me.water) api.chunks(me.x, y, me.z, [api.tint(c), api.tint(c)], 7 * fx.lite, 0.32, 5);
    };

    function leaves(x, z, n, k) { var fxd = -Math.sin(me.yaw), fzd = -Math.cos(me.yaw), g = Math.max(0, land.ground(me.x + x, me.z + z)); for (var j = 0; j < n; j++) api.puff(me.x + x + rnd(-1.6, 1.6), g + rnd(1.6, 5.4), me.z + z + rnd(-1.6, 1.6), fxd * me.w * rnd(0.15, 0.5) * k + rnd(-4, 4), rnd(-1, 6), fzd * me.w * rnd(0.15, 0.5) * k + rnd(-4, 4), rnd(0.9, 2.4), rnd(0.05, 0.13), G1[j % 3], 0, 2.6, 2, 0); }

    /** Every frame. mx, mz: how far the runner went. */
    self.frame = function (dt, sdt, mx, mz, on) {
      var w = me.w || 0, v = me.v, i, s, ok = on && here();
      // broken windows: the ring spreads at the speed of sound, stays, and heals
      for (i = 0; i < SH.length; i++) { s = SH[i]; if (s.w <= 0) continue; s.x -= mx; s.y -= mz; if (land.id === 'globe' && globe.turn) { var c = Math.cos(globe.turn), n = Math.sin(globe.turn), x = s.x * c + s.y * n; s.y = s.y * c - s.x * n; s.x = x; } s.t += dt; s.z = Math.min(s.z + dt * 240, 420); if (s.t > 24) s.w -= dt * 0.16; if (s.w < 0 || !(land.id === 'earth' || land.id === 'globe')) s.w = 0; }
      // how the trees lean: after you, and away from your path
      var R = U.uRun.value, st = ok ? smooth(70, 700, v) : 0; R.set(-Math.sin(me.yaw), -Math.cos(me.yaw), R.z + (st - R.z) * (1 - Math.exp(-dt * 5)), 0);
      // a sprint begins
      idle = me.accel ? idle : idle + dt; if (on && me.accel && !wasOn && idle > 0.7 && v < 45 && !me.air && !me.climb && !me.trip && !me.beyond && !(land.id === 'globe' && globe.S > 1.5) && land.id !== 'well') self.ignite(); if (me.accel) idle = 0; wasOn = me.accel;
      if (!ok || sdt <= 0) return;
      since += w * sdt; if (v > L.MACH * 1.03 && w > 60 && since > 270 && town()) { since = 0; self.shatter(0.55); }
      // what goes by on the left and on the right
      run_ += w * sdt; if (v < 70 || run_ < Math.min(7, 3 + w * 0.02)) return; run_ = 0; var rx = Math.cos(me.yaw), rz = -Math.sin(me.yaw), k = smooth(60, 900, v);
      for (i = 0; i < 2; i++) {
        var d = i ? 1 : -1, q = sides[i], wall = !me.air && land.probe(me.x + rx * d * 18, me.z + rz * d * 18, tch, false).kind === 1; if (wall !== q.wall) { q.wall = wall; if (v > 140) say('whoosh', { pan: d, k: k, big: true }); }
        for (var h = 0; h < 2; h++) { var o = d * (h ? 7.5 : 3.4), t = land.touch(me.x + rx * o, me.z + rz * o, 2.6, out); if (!t || q.at === String(out.k)) continue; q.at = String(out.k); say('whoosh', { pan: d, k: k * (h ? 0.7 : 1), big: false }); if ((t === 1 || t === 2 || t === 5) && v > 110) leaves(rx * o, rz * o, Math.round((2 + 9 * k) * fx.lite), 1); break; }
      }
    };
    return self;
  };
})();
