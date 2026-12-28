# Outrun Light: game plan

A 3D endless runner. You start at a jog, 10 km/h. You never stop accelerating.
Two and a half minutes later you break the speed of light, and then it keeps going.

**The hook:** you overtake real things on the way up (a sprinter, a cheetah, an F1 car,
sound, a space station, light), and the world changes to match how fast you are.

---

## 1. The core problem, and the rule that solves it

A runner that truly speeds up 100 million times is unplayable within 20 seconds, because
obstacles arrive faster than anyone can react. So there are two separate speeds:

| | What it is | Range |
|---|---|---|
| **Displayed speed** `v` | The number on the speedometer | 10 km/h to light speed and beyond |
| **World speed** `u` | How fast the track really moves, in units/s | 10 to 220 |

**Obstacles are spaced in seconds, never in distance.** Every balance number below is in seconds.
Everything else (camera, blur, scale of scenery, sound) exists to make `u` feel like `v`.

### Formulas (put these in `js/logic.js`, with no DOM or Three.js use)

`p` is **charge**, in seconds. It is the single value that drives the whole game.

```
v(p)   = 10 * 10^(0.045*p + 0.000057*p*p)     km/h
u(p)   = min(220, 10 + 20*(log10(v) - 1))     world units per second
gap(p) = max(0.55, 1.35 - 0.0053*p)           seconds between obstacle rows
```

Speed doubles every 6.7 s at the start and every 4.8 s at light speed, so the acceleration
itself accelerates. Check values: p=0 is 10, p=44 is about 1,235 (sound), p=150 is about
1.08 billion (light).

`p` changes like this:

| Event | Change to `p` |
|---|---|
| Time passes | +1 per second |
| Collect a spark | +0.25 |
| Near miss (cleared by a hair) | +0.5 |
| Overdrive active | +3 per second instead of +1 |
| Hit an obstacle | -8 (never below 0), lose 1 of 3 hearts, 1.5 s of invulnerability |

So time alone makes you fast, and skill makes you fast sooner. The third hit ends the run.

---

## 2. Controls

| Action | Keyboard | Touch |
|---|---|---|
| Change lane (3 lanes) | Left/Right or A/D | Swipe left/right |
| Jump | Up, W or Space | Swipe up |
| Slide (in the air: slam down) | Down or S | Swipe down |
| Overdrive (when the meter is full) | Shift or E | Double tap, or the on-screen button |
| Pause / mute | P or Esc / M | Buttons |

Feel requirements:
- Lane change takes 0.16 s at the start, shrinking to 0.09 s. Jump lasts 0.55 s, shrinking to
  0.42 s. Slide lasts 0.5 s, shrinking to 0.38 s. These are times, so they stay fair at any `u`.
- Buffer inputs for 0.12 s. A press just before landing must still work.
- A swipe fires as soon as it passes 24 px, not when the finger lifts.
- Death to running again takes one key press and under 1 second.

---

## 3. Obstacles

Low (jump), high (slide), full block (change lane), and from stage 4 a **sweeper** that slides
between two lanes, with its path drawn on the track well ahead.

**Every pattern must be survivable.** Generate the safe path first: each row picks a safe lane at
most one lane from the last, and an action for it (run, jump or slide). Then fill the other lanes.
Sparks trace the safe path, so they double as a hint. Rows start sparse and fill up as `p` rises.
No obstacles for the first 3 s, and none for 1.2 s after a stage change.

Every row must be visible at least 1.8 s before it arrives, so spawn distance is based on `u`.
Collision must be swept (compare last and current position), because at 220 units/s an obstacle can
pass between two frames. Use a fixed 120 Hz simulation step, and clamp long frames after a tab switch.

**Overdrive:** near misses (+12%) and sparks (+2%) fill the meter. When used: 3 s of
invulnerability, smash through anything, `p` rises at triple rate.

---

## 4. The world: seven stages by displayed speed

Stages crossfade over about 2 s. No loading and no stopping.

| Stage | Starts at | Setting | Look |
|---|---|---|---|
| 1. Park | 10 km/h | Tree-lined path, lamp posts, benches, hills | Bright morning: sky blue, leaf green, cream path |
| 2. City | 120 km/h | Highway, towers, gantries, trucks as blocks | Late afternoon: coral sky, plum buildings, warm windows |
| 3. Desert | 1,235 km/h | Salt flat and mesas. **Entry is the sonic boom** | White ground, burnt red rock, hard blue sky |
| 4. Orbit | 28,000 km/h | Glass track above a huge curved Earth, satellites | Deep teal space, bright blue Earth limb, white hardware |
| 5. Planets | 700,000 km/h | Ringed giants and moons sweep past, asteroids | Ochre, rust and cream planets on ink |
| 6. Starbow | 107,925,285 km/h (10% of light) | Stars bunch ahead of you, blue in front and red behind | Real relativistic effect, drawn as a rainbow ring |
| 7. Beyond light | 1,079,252,849 km/h | **Entry is the light barrier**: white-out, silence, then a warp tunnel | Inverted: pale tunnel, dark streaks |

Stage 7 is endless and counts in multiples of light speed.

### Things you overtake

At each speed a low-poly model appears ahead beside the track (never in a lane), you draw level, and it
falls away behind. A small card names it.

| Thing | km/h | | Thing | km/h |
|---|---|---|---|---|
| Cyclist | 25 | | Fastest jet, SR-71 | 3,530 |
| Fastest human sprint | 44.7 | | Space station | 27,600 |
| Cheetah | 105 | | Escaping Earth's gravity | 40,270 |
| Bullet train | 320 | | Parker Solar Probe | 692,000 |
| Formula 1 car | 372 | | Solar wind | 1,600,000 |
| Airliner | 900 | | Lightning bolt (about) | 360,000,000 |
| Sound | 1,235 | | Light | 1,079,252,849 |

---

## 5. The character

A chunky low-poly runner in a white tracksuit with a **long signal-red scarf**. The scarf is the
signature of the game: it is a simulated ribbon that starts at 1 unit long and grows with speed until it
is a comet tail.

The body shows the speed too:
1. **Jog:** upright, relaxed arms, soft bounce.
2. **Sprint** (45 km/h and up): leaning forward, arms pumping, faster steps.
3. **Leg wheel** (Mach 1 and up): the legs become a spinning cartoon blur, arms swept back.
4. **Comet** (10% of light and up): the whole body glows at the edges and leaves afterimages.

Also needed: lean into lane changes, tuck on jump, a proper slide pose, stumble on hit, tumble on death.

---

## 6. Making it feel fast

Everything here is driven by one 0 to 1 value from `p`, so it rises smoothly.

- Field of view widens from 62 to 108 degrees. The camera drops lower and moves back.
- One full-screen shader pass: radial blur, slight colour fringing at the edges, vignette.
  Keep the centre sharp, because that is where the player reads obstacles.
- Speed lines, ground streaks, dust and sparks, wind ribbons.
- Track markings **stretch longer** as `u` rises. Fixed-length dashes would strobe and seem to run
  backwards at high speed.
- Scenery grows and moves further out with each stage (trees, towers, mesas, planets).
- Set pieces: a vapour cone and shock ring at Mach 1, a white-out at the light barrier.
- Short slow motion (0.25 s) on a hit and on each barrier.
- Sound, all made with WebAudio and no files: footsteps that merge into a hum, wind that rises in pitch, a
  music pulse from 96 to 180 bpm that adds a layer per stage, a sonic boom, and full silence at the light barrier.

**Comfort and safety:** with `prefers-reduced-motion`, turn off shake, blur, fringing and flashes, and limit
the field of view to 75. Never flash more than 3 times a second, for anyone. Include a "Reduce effects" switch in the
pause menu.

---

## 7. Screen layout

- **Speedometer:** bottom centre, very large. Units move up as you do: km/h, then Mach, then km/s, then % of
  light, then x light.
- **Ladder:** a thin vertical scale at the right with the next thing to overtake and how far off it is.
- **Top left:** hearts and overdrive meter. **Top right:** distance, best, pause, mute.
- **Start screen:** the runner already jogging in the park behind the title, with "Press any key or tap to run".
- **End screen:** top speed as the headline, the last thing you overtook, what was next, time, distance,
  best, and a run-again button. Saved bests go in `localStorage` inside try/catch.

Look: a sporting-event poster. Flat confident colour, a heavy italic display face for the numbers
(for example Barlow Condensed 800 italic, with fallbacks), a plain sans for the rest. Avoid neon on black, purple
gradients, glowing text, emoji, and all-caps monospace labels. Must work from 360 px wide phones to desktop.

---

## 8. Build

Plain HTML, CSS and JavaScript. No bundler, no minifying, no image or audio files. All art is made in code.

```
index.html        page, HUD markup, script tags
css/style.css
js/logic.js       formulas, charge, patterns, collisions, formatting. Pure. Also loads in Node
js/world.js       stages, scenery pools, overtaken things
js/runner.js      character, animation, scarf
js/fx.js          camera, shader pass, particles, set pieces
js/audio.js
js/main.js        loop, input, state, HUD
test/logic.test.js
```

- Classic scripts sharing one `OL` namespace, not ES modules, so opening `index.html` directly from disk works.
- Three.js 0.159.0 from `https://cdnjs.cloudflare.com/ajax/libs/three.js/0.159.0/three.min.js`.
- Fonts only from Google Fonts. No other outside requests.
- Reuse objects from pools and use instancing. Create nothing per frame. Target 60 fps on a normal laptop, with pixel
  ratio capped at 2 and lowered automatically when frames run slow.
- `window.OL.debug` with `setCharge(p)`, `autopilot(on)`, `state()` and `step(seconds)` for testing.

### Order of work
1. `logic.js` and its tests.
2. Grey-box playable: track, runner as a capsule, obstacles, input, death, restart. **Get this feeling good first.**
3. Runner model, animation, scarf.
4. Stages 1 to 7 and the things you overtake.
5. Speed effects and set pieces.
6. Sound.
7. HUD, start, pause and end screens, touch.
8. Performance and balance pass.

---

## 9. Done means

- [ ] `node test/logic.test.js` passes: check values for `v`, speed always rising, unit formatting, and
      a perfect-play bot surviving 1,000 generated runs of 240 s, which proves patterns are always survivable.
- [ ] No collision is missed at `u` = 220 and 30 fps.
- [ ] No console errors from start to stage 7 on autopilot.
- [ ] A screenshot of each of the 7 stages, the start screen and the end screen, all looked at and fixed where weak.
- [ ] Works at 390 x 844 and 1440 x 900 with nothing overlapping.
- [ ] A first-time player understands it without instructions, and restarts within 1 second.
