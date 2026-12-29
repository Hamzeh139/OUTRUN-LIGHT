# V4 progress

Branch `feat/v4`, started from `2286d8a` (47 of 47 tests passing). V4.1 and V4.2 are finished. V4.3 to V4.8 are not started.

## V4.1 Momentum: done

| Item | What it does now |
|---|---|
| 1. States | Travel (`me.yaw`), facing (`me.slip`) and wish (`mo.wish()`) are separate. `mo.state()` names the state: run, drift, slide, climb, wall, vault, air, slam, recovery, travel. Travel, arrival, teleport and the falling star reset it |
| 2. Drift | Brake and steer above 60 km/h. Lean, skid marks, trailing camera. Focus tightens the line |
| 3. Wall running | From 45 km/h at an angle; head on (under 44 degrees from square) still climbs. Lets go below 30 km/h, after 0.12 s without input, or above 3,200. The same wall is refused for 0.45 s |
| 4. Kicks | Neutral reverses as before. Aimed goes where you point, at least 27 degrees clear of the wall. Works from wall to wall |
| 5. Air dash | One per flight. Walls do not give it back, a real landing does |
| 6. Clean landing | 120 ms before contact, 60 ms after. Hammering the button does not count |
| 7. Slopes | Hills up to 1,080 km/h, a slide under bars with a check before standing, ceiling running in the hoops of the practice route |
| 8. Stored speed | A held stop from 150 km/h or more, used once, gone after some seconds. The stronger of this and the charged start counts |
| Practice route | Menu, Sprints. 90-degree bend, low bar, paired walls, roof gap, ramp, water exit. Restart with `T`, Y or Again. Optional display of what you press |
| Controls | Seven actions on keys and six on the gamepad can be moved, saved in the browser |

**Files.** New: `js/momentum.js`, `js/practice.js`, `test/momentum.test.js`. Changed: `js/roam.js`, `js/runner.js`, `js/land.js` (a hook for the route), `js/play.js`, `js/audio.js`, `css/style.css`, `index.html`, `README.md`, `EPIC.md`.

## Tests

```bash
node test/logic.test.js
OUTRUN_BROWSER=/usr/bin/google-chrome node --test test/momentum.test.js
OUTRUN_BROWSER=/usr/bin/google-chrome node --test --test-concurrency=3 test/*.test.js
```

Full run: 55 tests, 54 passed, 1 failed (47 old, 8 new). The failure was "free run, controls, saves, sprints and world transitions": it presses the first button of the Sprints tab, and the practice route had taken that place. The row now comes after the sprints in the page and is only shown first. After that fix `roam`, `momentum` and `epic` were run again: 18 of 18 passed. The full suite was not repeated after this small change.

No existing test was changed. Frame rate in the city, old and new code on the same machine at 1600 by 900: 57 to 58 and 57 to 58 fps; 60 and 60 with walls and jumps. These are single short runs, not the full benchmark of the plan.

## Tuning

- Drift keeps 94.5% per quarter turn at low speed, less with speed and on loose ground, never under 80 or over 95%.
- Stored speed: 35% of the speed before the stop, at most 400 km/h.
- A clean landing raises acceleration for 0.5 s and pushes you forward briefly. The speed itself does not change.
- One button for dash, landing and slide: `R`, RB, Dash/Slide. It was free on every device, and jump keeps its meaning.
- The camera now swings round after a kick and no longer enters buildings during a climb. Before, it kept facing the wall you had left.

## Not verified or incomplete

- Gamepad and touch were tested with simulated events only, not on real devices.
- New sounds reuse the synthesised ones at other pitches. They were triggered in tests, not judged by ear.
- Touch buttons cannot be moved.
- Uneven ground bends the legs only while standing. Hands on walls are poses, not exact contact.
- Ceiling running exists only on the practice route.
- Above roughly 1e100 km/h one frame can cross more than half the island, so gates there are not exact.
- Memory, draw calls and the plan's other benchmark scenes were not measured.
- If you kick off a wall and steer straight back into the same one, the body can sink into the façade for about 0.4 s. The runner is never inside the building. Pushing the runner away made it jitter, so that was undone. A better fix: do not let steering turn you back into that wall while it is still refused.

## V4.2 Ascension: done

| Item | What it does now |
|---|---|
| Nine stages | `js/power.js`, one state read by the runner, sound, particles, camera and streets. Borders with a fifth of slack, skipped stages become one reveal |
| Residual power | After a stop from real speed: planted pose, pressure wave half a second later, 5 to 12 s of charged air, stones, floating scarf, slow head lift |
| With the aura | A stop, the stored launch, the manual charge and the idle aura hand over to each other. No second reveal, no second boost |
| World | Lamps flicker and people react close to the runner. The big event system is V4.4 |
| Options | Shake, flashes, bending, blur, camera roll, manga lettering, charge meter. Reduce effects wins over all |
| Falling star | V4.1 made it easier to miss: a wall between the two jumps turned the second one into a kick (6% of tries, 2% before V4). Now the second jump catches it from a wall too: 632 of 632 tries |
| Fixes | The air dash is a clear burst at any speed. The camera pulls out faster after a kick. Lightning obeys Reduce effects in the middle of a flash |

**Files.** New: `js/power.js`, `test/power.test.js`. Changed: `js/aura.js`, `js/audio.js`, `js/life.js`, `js/momentum.js`, `js/play.js`, `js/roam.js`, `js/runner.js`, `js/storm.js`, `css/style.css`, `index.html`, `test/storm.test.js`, `test/epic.test.js` (one new test).

**Tests.** Full suite on the final files: 65 tests, 65 passed (47 from before V4, 18 new). The opening sequence is played start to finish in normal, muted and Reduce effects mode.

**Played live** with real key presses at 2560 by 1440: run, hard stop from 478 km/h, stored launch back to 210 km/h, charge and reveal, wall run, kick and dash. 60 fps in ordinary play, 53 fps during the reveal of the aura. The first seconds after loading are slower while the graphics are prepared (one pause of about a second on the title screen, 54 fps in the first five seconds).

**Not verified.** Real gamepad and phone. Nobody has listened to the new sounds. Memory, draw calls and the full benchmark of the plan. Above Sovereign the stages were only seen in posed pictures.

## Next

V4.3: read its section in the plan, then build a playable blockout of Neo Downtown around a visible tower: hairpin, paired-wall alley, rooftop fork, downhill highway, metro entrance, waterfront exit. Do not move shards, sprints or saves.
