# Outrun Light: sound, effects and animation

This extends PLAN.md. Where the two differ, this file wins.

**The aim:** every action gets an answer you can see, hear and feel within one frame, and the game keeps
topping itself. If a moment in this file would not make someone say "whoa", push it further.

**Two rules that always hold**
1. The player can always read the next two obstacle rows. Effects live at the screen edges, behind the runner
   and beside the track. Nothing opaque ever covers the centre of the track ahead.
2. Comfort rules in PLAN.md section 6 stay: no more than 3 flashes a second, and "Reduce effects" works.

**Who owns what:** `js/audio.js` belongs to the sound agent. Every other file belongs to the main build agent.
Neither edits the other's files. They meet at the contract in section 4.

---

## 1. Effects (`js/fx.js`)

### Always on, growing with speed
- **Ground tearing past:** streaks along the track edge that lengthen with speed, and a wake of dust, leaves, paper, salt,
  ice crystals or starlight behind the runner, depending on the stage.
- **Air you can see:** from 300 km/h, thin curved wind ribbons wrap around the runner. From 900 km/h they pull into a
  cone of vapour in front.
- **Heat:** from 5,000 km/h the leading edge glows orange like re-entry, with embers peeling off.
- **World stretch:** a vertex-shader bend that curves the far track gently and pulls side scenery longer along the
  direction of travel as speed rises.
- **Afterimages:** from 10% of light speed, 4 to 6 fading copies of the runner's real pose trail behind.

### One-shot effects
| Moment | What happens |
|---|---|
| Lane change | Short sideways smear, scarf whips, camera rolls 3 to 5 degrees and settles with a slight overshoot |
| Jump | Dust ring at take-off, camera dips then lifts |
| Landing | Ring of debris that grows with speed, small camera thud. A slam makes a cracked-ground flash and a wider ring |
| Slide | Two trails of real sparks from the shoes, thrown backwards and bouncing |
| Spark collected | It spirals into the runner, a small ring pops. A streak of 10+ leaves a ribbon joining them |
| Near miss | A bright slash on the side you grazed, 60 ms of slow motion, streak counter pops. The most satisfying small moment in the game |
| Hit | 90 ms freeze, then 0.25 s slow motion, debris flying from the actual obstacle, colour drains then returns |
| Overdrive starts | Everything pulls inward for 150 ms, then a shock ring bursts out along the track and the field of view kicks +12 |
| Overdrive on | Runner wrapped in a flame-like shell in the stage's accent colour, track lights up beneath each step |
| Smash | Obstacle bursts into 20 to 40 tumbling chunks that keep its colours and fly past the camera |
| Overtaking something | It gets a real reaction: the cheetah swerves, the jet rocks in your wake, lightning forks beside you |

### Big set pieces
Each lasts 2 to 4 seconds. Control stays with the player throughout, with no obstacles during them.

1. **Sound barrier (1,235 km/h):** vapour cone tightens and trembles, sound chokes off, then a ring of
   compressed air blasts outward and flattens the grass and dust all the way down the track. The city shatters away into
   salt flats.
2. **Leaving Earth (28,000 km/h):** the track tilts up, the sky darkens from blue to black, flames lick round the
   runner, then sudden calm. The Earth's curve rolls into view below.
3. **Planet slingshot (700,000 km/h):** the track banks hard round a ringed giant that fills half the screen, and flings
   you out.
4. **Starbow (10% of light):** all the stars slide forward and gather into a rainbow ring ahead.
5. **Light barrier (1.08 billion km/h), the peak of the game:** the ring closes to one point. Colour drains to
   black and white. Everything slows to near stillness for a full second, with the runner's foot held just above the
   ground. The foot lands, cracks of white spread from it across the whole screen, the world breaks
   apart like glass, and you burst into the pale tunnel at full speed.
6. **Beyond light:** every doubling of speed brings a new tunnel shape or palette, so the endless part keeps changing.

### How to build it
- One particle system, one draw call per material, positions worked out in the vertex shader from spawn time. No
  per-particle JavaScript, no allocation per frame. Budget: 4,000 particles, under 150 draw calls in total.
- Depth comes from layered additive sprites, not from a bloom pass.
- The full-screen shader takes: blur, fringe, vignette, colour drain, shock-ring position and strength, crack amount.
- All shake goes through one trauma value (shake = trauma squared, smooth noise not random jitter), and rotation is used
  more than position.

---

## 2. Animation (`js/runner.js`)

A proper joint hierarchy: hips, spine, chest, head, upper and lower arms, upper and lower legs, feet, and hair or
a headband. Poses are blended, never switched.

- **Run cycle** made from real key poses: contact, down, passing, up. Feet stay planted during contact at jogging speed, so no
  skating. Hips drop and twist, shoulders twist the other way, the head stays level, elbows bend more as speed rises.
- **Four gaits blended by speed:** jog, sprint, leg wheel, comet (PLAN.md section 5). The leg wheel is a real cartoon blur: a
  disc of smeared legs with 2 or 3 sharp shoes visible in it, kicking up a dust trail.
- **Anticipation and follow-through on everything:** a 1 or 2 frame crouch before a jump that never delays the input,
  a stretched body going up, squash on landing, arms that catch up late.
- **Jumps vary:** hurdle leap, tucked front flip, and corkscrew from Mach 1. Chosen in turn so they don't repeat.
- **Slides vary:** baseball slide at low speed, then a one-hand-down power slide with the other arm trailing.
- **Lane change:** the head turns first, then shoulders, then hips. Push off the outside foot. At high speed it becomes a dash
  with a smear shape.
- **Near miss:** the body twists away from the obstacle.
- **Hit:** stumble with arms windmilling, then scramble back into stride. **Death:** a ragdoll-like tumble
  with bounces, scarf settling over last. Funny, not violent.
- **Overdrive:** a short fists-back power pose, then a lower, more aggressive run.
- **Scarf:** at least 24 points, simulated with verlet at the fixed step, with wind, turbulence, drag from lane
  changes, and no passing through the back. Two tails of slightly different lengths. Its tips catch light at high speed.
- **Idle on the start screen:** jogging in place with small extras such as shaking out arms, looking back at the
  camera, and pulling the scarf tight. On the end screen, the runner gets up, dusts off and looks ready.
- **Overtaken things are animated too:** the cheetah gallops with a flexing spine, the cyclist pedals, the jet rolls away.

---

## 3. HUD motion (`css/style.css`, `js/main.js`)

- Speed digits roll. The readout leans and stretches with speed and shakes slightly at each unit change.
- Each unit change (km/h to Mach and so on) is an event: the old unit is knocked off the screen by the new one.
- Stage names slam in, hold and get left behind by the wind, clear of the track centre.
- Overtake cards enter from the side the thing is on and blow away backwards.
- The overdrive meter ripples as it fills, and is unmissable when ready. Hearts crack, not just vanish.
- Animate only transform and opacity.

---

## 4. The contract between the game and the sound

`js/audio.js` defines `OL.audio`. The game must run fine if the file is missing or a method throws, so wrap calls
in one small helper in `main.js`.

```js
OL.audio.init()                 // call inside the first user gesture, safe to call again
OL.audio.setMuted(bool)         // remembers the choice itself
OL.audio.isMuted()
OL.audio.setPaused(bool)
OL.audio.update(dt, s)          // every rendered frame
OL.audio.event(name, data)      // one-shots
OL.audio.beat()                 // { phase: 0..1, bar: 0..1, bpm } so effects can pulse gently in time
```

`s` in `update`: `{ mode: 'menu'|'run'|'dead', p, k, v, stage, x, airborne, sliding, overdrive, timeScale, hearts, meter }`
where `k` is 0 to 1 overall intensity, `stage` is 1 to 7, `x` is the runner's position from -1 (left lane) to 1.

| Event | Data | When |
|---|---|---|
| `start` | | A run begins |
| `step` | `{ foot: 0\|1, strength: 0..1 }` | Foot contact, until the leg wheel takes over |
| `lane` | `{ dir: -1\|1 }` | Lane change starts |
| `jump`, `slide`, `slam` | | Action starts |
| `land` | `{ strength: 0..1 }` | Touchdown |
| `spark` | `{ streak }` | Each spark collected |
| `nearmiss` | `{ side: -1..1, streak }` | |
| `hit` | `{ hearts }` | Hearts left after the hit |
| `smash` | `{ side: -1..1, kind: 'low'\|'high'\|'block'\|'sweeper' }` | Obstacle destroyed in overdrive |
| `overdriveReady`, `overdriveStart`, `overdriveEnd` | | |
| `pass` | `{ id, side: -1\|1 }` | Level with an overtaken thing. ids: `cyclist sprinter cheetah train f1 airliner sound sr71 station escape probe solarwind lightning light` |
| `stage` | `{ n }` | Stage 2 to 7 begins |
| `soundBarrier` | `{ phase: 'choke'\|'break' }` | |
| `lightBarrier` | `{ phase: 'drain'\|'hold'\|'break' }` | |
| `death`, `newBest` | | |
| `ui` | `{ kind: 'move'\|'select'\|'pause'\|'resume' }` | |

---

## 5. Sound (`js/audio.js`)

All synthesised with WebAudio, no files. It should sound like a produced game, not like beeps: layered, filtered,
with space around it. Build short noise and impulse buffers once at `init`.

### The trick at the centre: speed that never stops rising
- **Endless riser:** a Shepard-Risset glissando (8 to 10 octave-spaced partials, sliding up under a bell-shaped
  loudness curve, fading in at the bottom as they fade out at the top). It seems to rise forever. Slide rate and brightness
  follow `k`. Keep it low in the mix, as an engine you feel more than notice.
- **Endless accelerating rhythm:** the same idea for the percussion, with layers at 1x, 2x and 4x tempo that crossfade
  as the tempo climbs, so the beat seems to speed up for the whole run although real tempo stays between 96 and 180 bpm.

### Music
One tune that grows with the run, scheduled ahead on the audio clock. Give it a real bass line, chord movement
and a short hook that people will hum, in a key that stays put so effects can be tuned to it.

| Stage | What is added or changed |
|---|---|
| 1 Park | Light plucks, soft kick, bird chirps |
| 2 City | Funky bass, claps, hats |
| 3 Desert | Overdriven bass, big drums, wide lead |
| 4 Orbit | Drums thin out, glassy arpeggio, deep pad, everything more distant |
| 5 Planets | Heavy half-time drums, low brass-like swells |
| 6 Starbow | Fast arpeggio, choir-like pad, filter slowly opening |
| 7 Beyond light | Full power, the hook an octave up, new variation each time speed doubles |

Overdrive adds a driving extra layer. After a hit, the music is muffled for a second and then opens again. After death it slows
down like a tape stopping. The menu has a calm version of the hook.

### Effects
- **Footsteps:** layered thump and scuff, different by stage (gravel, tarmac, salt crunch, glass ping), slight random
  variation, merging into a flutter and then a hum as the leg wheel takes over.
- **Wind:** filtered noise in stereo, with gusts, opening up with speed. In space it is replaced by a deep inner hum.
- **Jump, land, slide, slam, lane:** quick air movements with weight. Lane changes pan with direction. Slides scrape for as long as
  they last.
- **Sparks:** each one in a streak steps up the scale of the current chord, resetting when the streak breaks.
- **Near miss:** a fast whip past the ear on the correct side, with a bright tail that rises with the streak.
- **Hit:** heavy thud, crunch and a short ring-out. **Smash:** different debris for each kind, panned.
- **Overdrive:** a rising "ready" shimmer, an inward suck then a boom on start, a power-down at the end.
- **Overtaking:** each thing has its own sound with a true Doppler drop: bicycle ticking, cheetah breath and paws,
  train horn, F1 scream, jet roar, radio chatter-like blips for the station, crackle for lightning.
- **Sound barrier:** `choke` pulls everything down to a tight muffled rumble. `break` is a double crack, then a
  sub-bass boom that rolls away, and the music slams back in with the new stage.
- **Light barrier:** `drain` strips layers away one by one while the riser speeds up. `hold` is true silence with one soft
  heartbeat. `break` is the biggest sound in the game: glass shatter spread wide, sub drop, then a full chord that opens.

### Mix
- Buses for music, effects and ambience, a shared short reverb and a tempo delay, and a limiter on the master. Peaks never pass
  -1 dBFS and loud moments are at most about 8 dB above the music around them, so nobody is hurt on headphones.
- Big effects duck the music for a moment.
- At most 32 voices, with the oldest and quietest dropped first. Rate-limit repeats. Stop and disconnect finished nodes.
- `timeScale` below 1 lowers pitch and closes the filter, so slow motion can be heard.
- Fade on pause and when the tab is hidden, and resume cleanly.
- Never throw. If WebAudio is missing, every method does nothing.
