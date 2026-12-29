# Outrun Light: the epic update

**The aim in one line:** the player's speed should feel like the biggest thing that has ever happened to the world they are running on.

**What is missing today.** The game is fast, but its big moments are small. The sound barrier is a few rings, a flash and a shake, over in about a
second. Orbit, escape speed and 10% of light barely get a moment at all. Nothing builds up beforehand and nothing is left behind afterwards. Near light speed the
clock races through billions of years while the Earth stays exactly as it is.

**What makes something epic here:**
1. **Build-up, hit, aftermath.** Tension you can feel coming, one huge moment, then a world that is visibly changed by it.
2. **Contrast.** Silence before the loudest sound. Stillness before the fastest movement. If everything is loud, nothing is.
3. **Scale.** Show how big things are: tiny runner, enormous sky. Things that travel to the horizon, not things that pop beside the runner.
4. **The world reacts.** Grass, trees, water, clouds, birds, people, buildings and the sky answer to what the runner does.
5. **Rarity.** The biggest moments are earned and do not repeat every few seconds.

---

## Rules that never change

- You can go anywhere, you control your speed, nothing is forced on you, and there is no game over.
- **Breaking light is always possible and free for everyone:** reach 99.99% of light and hold jump. Never behind shards, unlocks or events.
- The player keeps control during every big moment. The camera may move for effect, but steering and braking always work, and the way ahead stays readable.
- Never more than 3 flashes a second. "Reduce effects" gives a calm version of everything new: no shake, no flashes, no sudden camera moves.
- Physics is labelled Real, Theory or Wild, as in PLAN-V3.md. Never present a guess as a fact.
- 60 fps on a normal laptop, and still light on phones.

---

## The work, in order

Finish each stage, test it and leave the game fully playable before starting the next. If something has to go, drop the last stages and do the first ones properly.

### Stage 1. Barriers become events, with music to match

Sound, orbit, escape speed, 10% of light, and light itself. Each one gets its own look, its own sound and its own 3 to 8 second arc.

- **Build-up:** starts early enough to feel, and gives way at once if the player slows down. Air piles up and glows in front, the camera draws in, the music strips back and
  a riser climbs.
- **Hit:** near silence for an instant, then everything. A shock front that really travels out over the land to the horizon and bends what it passes: grass flattens, trees whip, birds
  scatter, dust lifts, water is thrown up, clouds open in a ring.
- **Aftermath:** a trace that stays for a while, such as a hole in the clouds, a scar of light along the path, settling dust or a glowing sky.
- **Breaking light is the peak.** Keep the way it is triggered and the glass-breaking idea, and make everything around it far greater. It should be the
  moment people show their friends.
- **Music and sound:** big drums, low brass, strings and choir that grow with speed, reach their height at each barrier and drop hard on the hit. Hits need real
  weight in the low end without clipping. All of it is generated in code, as now.
- **Camera:** short moves that show scale, such as falling low behind the runner, or pulling far back and up to show the shock front crossing the land. An Options switch,
  "Cinematic camera", turns these moves off.
- **Hero landing:** coming down from a great height or slamming at high speed cracks the ground, leaves a crater that stays for a while and throws a wave outward, scaled to
  the real fall and speed.

### Stage 2. The falling star

An asteroid comes for Kinetic Island, and the player can run up into the sky and smash it.

- It starts as a new star that is visible by day and grows. Light and shadows shift, birds leave, the music turns. It is a mountain on fire by the time it is close.
- To break it: build up speed, launch off something high, and hit it. The game helps generously with aim once the player is in the air. The needed speed is clearly
  shown and comfortable for a new player to reach.
- The approach goes into slow motion, then the impact: a freeze, cracks of light racing through the rock, and a burst that fills the sky. Burning pieces
  streak to the horizon for a good while and the sky keeps an aurora.
- **It can be ignored.** If nobody comes, it breaks up high above in a beautiful, harmless meteor shower. No failure, no punishment, no nagging.
- It turns up now and then, not constantly, and can also be called from the menu.
- Reward: a feat and a new look.

### Stage 3. The ages pass

On the real Earth, close to light speed, the world's clock already runs away. Now the planet changes with it, as one continuous time-lapse around the runner.

| World's clock | What you see | Label |
|---|---|---|
| About 200 years on | Taller cities, traffic lights in the sky | Wild guess |
| About 10,000 years on | Cities crumble and forest covers them | Wild guess |
| About 1 billion years on (estimates run from 1 to 3) | The oceans sink away and the true sea floor appears. The land bakes | Real science, uncertain date |
| About 5 to 7.5 billion years on | The Sun swells until it fills the sky, red, over glowing ground. Whether it swallows the Earth is uncertain; here the Earth survives | Real science, uncertain date |
| Around 100 trillion years on | The last stars go out, one by one, until the only light left is the runner | Theory |

- The time factor doubles every 1.2 seconds, so the clock passes 10,000 years at about 47 seconds of holding from half of light speed, 1 billion at about 67 and 5 billion at about 69. Changes should therefore
  flow into each other and still be readable. Tune what is shown so each age gets its moment, but never show a false date.
- **Slow down and you stay in that age.** You can run through it at any speed, down into an ocean trench or under the red Sun.
- **Let there be light.** At the end of everything, in total darkness and near silence, breaking light sets off a new beginning: light bursts out of the runner, stars rush out, and the world
  is born again as today. **(Wild)** This is the greatest moment in the whole game. Anywhere else, breaking light works as it always does.
- There is also always a plain way back to today in the Travel menu. Nobody can get stuck in a dead world.
- Kinetic Island, the Moon and Mars stay in the present.
- Not part of this: going into the past, time doors and paradoxes. They come later, as planned in PLAN-V3.md.

### Stage 4. You leave a mark

- Crossing water at speed throws up walls of water on both sides that hang and fall, growing with speed.
- At the highest speeds on the real Earth, the runner's trail stays as a ribbon of light around the planet. Run round and round and it becomes a ring you can see curving over the horizon.
- On the night side, lights ripple outwards where the runner passes.

### Stage 5. The opening

The start screen and first ten seconds should promise all of this: a grand first view, a title that arrives with weight, and the music's opening. One key still starts the game at once.

---

## Done means

- [ ] Every barrier has a build-up, a hit and an aftermath that can be told apart from the others with the sound off, and by ear alone.
- [x] Breaking light works exactly as before: 99.99%, hold jump, free, on every world.
- [x] The falling star can be smashed by a test player using normal controls, can be ignored safely, and comes back later.
- [x] Every age appears at the right date, can be stopped in and explored, and today is always one step away.
- [x] Breaking light at the end of everything brings back today.
- [x] Old saved progress still loads, and every existing test passes without being changed.
- [x] New tests cover the falling star, the ages and the way back to today.
- [x] "Reduce effects" and "Cinematic camera" work on everything new. Never more than 3 flashes a second.
- [x] 60 fps on a normal laptop during every set piece, and playable on a simulated slow phone.

---

## Progress

*(The builder keeps this up to date after every stage, so the work can be picked up again if it is interrupted.)*

**All five stages are finished and tested.** One box above is still open: the barriers look different from each other, and their sounds measure differently, but nobody has listened to them yet.

- New file `js/epic.js` holds the big moments: barriers (build, hush, hit), fronts, craters, short camera moves, the light barrier's cracks. `OL.debug.epic` reaches it.
- The fronts live in shared shader code (`K.wave`, `WAVE_V`, `WAVE_F` in `js/world.js`). Every world material uses it, so new geometry should too (`K.mat(..., true)` does it for you).
- `land.mood` recolours the whole world for a while: sky, horizon, sun, shade, stars. `epic.feel()` sets it.
- **Do not write shader branches that depend only on a uniform that changes during play.** This laptop's AMD driver rebuilds the shader for 0.1 s each time one flips. Mix in something per point, as `+abs(p.x)*1e-9` does everywhere now.
- 10% of light has **no rainbow ring**: `test/roam.test.js` says the owner does not want one. Stars burst into blue and red streaks instead.
- Sound: `barrier` and `soundBarrier` events with phase `hush` or `hit`; `build` and `charge` in `audio.update`; `impact` for hard landings.
- Tests: `test/epic.test.js`. Run the browser tests one file at a time on a busy machine, or they can run out of time.

**Stage 2:** `js/star.js`, reached as `epic.star`. Phases: far, near, fly, freeze, burst, shower. `epic.star.call(true)` brings one down now (first row of the menu, in the Feats tab). While you fly up, `me.star` is set and `epic.star.fly` owns the runner's place, as a journey between worlds does. New feat `star`, new look `meteor`.

**Stage 3:** `js/ages.js`, reached as `epic.ages`. It works out what the planet is like from the years the world is ahead (as a power of ten, `log`) and writes it into `globe.age` (sea level, towns, ruins, trees, ground), `land.age` (sky, light, the Sun, dead stars) and the shaders.
- The sea always stays at height 0 for the runner. When it sinks, the land rises instead (`globe.age.sea` is the real level), so all the water rules still work.
- Time runs slower in five short stretches so each age can be seen (`SLOW`). Both clocks slow together, so every date on screen is true.
- Breaking light when `epic.ages.ready()` runs `begin()` instead of going beyond light. New feat and look `dawn`. "Back to today" is the first row of the Travel tab.

**Stage 4:** `js/marks.js`, reached as `epic.marks`. The water walls follow a small texture of recent places, so they cost almost nothing. The ribbon round the planet is stored in the Earth's own directions and stays 4 minutes. Night ripples are one shared uniform, `uRip`.

**Stage 5:** the opening lives in `opening()` and `begin()` in `js/roam.js`, the title's landing in `css/style.css`, and the overture in the `start` event of `js/audio.js`. `OL.debug.intro` holds its clock.

**Measured on 28 December** on this laptop (AMD graphics, 1280x720): 60 fps through every barrier, the falling star, every age and the new beginning, with no frame over 40 ms. The same at phone size with the processor slowed 4 times. The graphics chip itself could not be slowed, so a weak phone still needs a real try.

## One long run

The game used to be a set of worlds with a cut between them. Now it is one run, from the first step to the last star.

- **The island opens onto the Earth.** Cross orbit speed on Kinetic Island and `widen()` in `js/roam.js` swaps the island for the real Earth under your feet, in the same place, without losing speed. The map loads in the background once you pass 600 km/h, or after 25 seconds. If it is not there yet, the opening waits for it, and the island works as before. Speeds set by tests or menus never open it.
- **The road between worlds.** `js/voyage.js` (`OL.debug.trek`). Holding jump at escape speed takes the long way: up, along a road of light you steer, jump and dive on, and down through the fire. It always arrives by itself in about 11 seconds. If you are still pressing on when you land, you land running. The Travel menu takes the short way.
- **The story.** `js/saga.js` (`OL.debug.saga`). Twelve chapters, in any order. Most are read from feats and worlds already saved, so old saves get credit. Only `run`, `world`, `end` and `home` are new in the save, under `saga`. The figure of light is drawn from the runner's own joints. The option "The light ahead" puts all of it away.
- **Light.** `fx._glow` in `js/fx.js` adds bloom, sun rays, a lens streak and a film curve in one extra pass chain. It is off at the lowest detail level. Reduced effects drops the rays, lens and grain. `js/lush.js` holds the grass and the drifting motes of each place.
- **Sound.** New events: `widen`, `voyage`, `mote`, `saga`. Big hits now roll away as thunder. There is no wind between worlds. The one ahead always has the same four notes (`CALL`).
- Tests: `test/journey.test.js`.

## Light and surfaces

- **Shadows.** `js/shade.js` (`OL.debug.shade`) draws two maps from the Sun: a small sharp one for what moves, every frame, and a wide one for what stands still, only when you have moved. Solid things made with `K.mat({}, false, 0, true)` cast one by themselves; set `mesh.userData.moves = 1` if they move. Shadows fade out at high speed, on the way between worlds and beyond light, and then cost nothing.
- **Surfaces.** `K.SURF` and `K.FACE` in the same file hold the shader code for streets, lamplight, bare ground, water and buildings, shared by the island and the real Earth. Detail always fades by the size of a pixel (`px`) or the distance, and draws in closer at speed (`uRush`).
- **The ground is drawn from the runner outwards** (`outwards` in `js/land.js`), so near hills hide far ones. That pays for most of the rest.
- Tests: `test/shade.test.js`. It also fails if any shader does not build.

## Weather, and a world that notices you

- **Storms.** `js/storm.js` (`OL.debug.storm`). One comes by itself every few minutes (Options, Weather), or from the menu under Feats. Its state lives in `land.storm`: `on` how strong, `rain`, `gale`, `dust`, `wet` how much water lies on the ground, `flash` and `dir` the light of the last bolt. The storm changes the light before the mood of a barrier does, so barriers always win.
- **Drops belong to the world.** They move by the game's own seconds and by how far you ran, so slow motion hangs them in the air and speed lays them flat.
- **Thunder is a ring** that grows at the speed of sound from where the bolt struck, and is heard when it reaches you. Never two bolts within a second and a bit, two flashes each, and with reduced effects only a dim glow.
- **Reactions.** `js/react.js` (`OL.debug.react`): windows that burst in a ring and heal after half a minute, trees that lean after you and lose leaves, walls and posts that rush by the ear, and a bang for the first step of a sprint.
- **The sky** is painted last, only where nothing stands in front of it. Clouds are lit by comparing their thickness here and a step nearer the Sun.
- **Wet streets** mirror a town that is worked out, not looked up: the reflected ray is followed to the row of houses across the road (`olCity` in `js/shade.js`).
- New sounds: `storm`, `zap`, `thunder`, `charged`, `shatter`, `alarm`, `whoosh`, `ignite`, and a loop for the rain.
- Tests: `test/storm.test.js`.

## The living Earth

- **Landmarks.** `js/relief.js` holds what they are made of: stone courses, iron lattice you can see through, arches, church windows, glass, copper, gold, water. `K.as(kind, a, b, parts)` says which. `js/wonders.js` holds their shapes; `limb`, `mast`, `robe`, `bulb` and `star` make the harder ones. After dark they are lit from below.
- **Streets.** `js/life.js` (`OL.debug.life`). Every town has a street every 64 metres, so nothing is kept in memory: a car is a number. On green, all cars on a street drive exactly two blocks and stop at the next light, so they can never meet. They are also in `land.cars`, which is how the runner hits them.
- **Arriving.** `life.arrive(place, first)`: the camera swings round, the name fills the sky, and the first time `land.dusk` brings an early evening for the fireworks.
- **Walls are drawn twice.** First only their distance (`bFront` in `js/land.js`), then each pixel once, for the wall in front. In New York that took a frame from 22 to 13 ms.
- Tests: `test/life.test.js`.

## The menacing aura

- `js/aura.js` (`OL.debug.aura`). It gathers by itself after four and a half seconds of standing perfectly still (not while you look around or arrive somewhere), or at once with the slam button. Phases: `gather`, `silence`, `loose`. Held in until the first step, it goes into that step.
- Flames and letters are drawn twelve times a second, like an animated film. The letter is drawn stroke by stroke on a canvas, so it needs no Japanese font.
- What others read: `land.menace` (the light), `land.storm.press` (trees), `runner.press` (scarf) and `runner.menU` (the dark figure), `uInk`, `uAura` and `uImp` in the last pass of `js/fx.js` (colour, bending, impact frames), `uCrkC` (dark cracks in the ground).
- Three impact frames, once. Reduced effects: none, and no bending or shaking. Sounds: `menace` with a phase, `heartbeat`, `crackle`, and a loop.
- Tests: `test/aura.test.js`.

## Momentum (V4.1)

Steering, walls and landings now matter as much as speed. All of it is optional: brake straight, jump and climb work as before.

- **One movement state.** `me.yaw` is where you travel, `me.slip` how far the body turns away from it, and the stick where you want to go. The rules are plain functions in `js/momentum.js` and are tested without a page.
- **Nothing is free.** A drift keeps 80 to 95% per quarter turn. A coiled start returns at most 35% of the speed you gave up, up to 400 km/h, once. A clean landing makes you accelerate faster for half a second and adds no speed by itself. Hills give back what they took.
- **One button for the moment:** a dash in the air, a clean landing just above the ground, a slide on the ground.
- **The view shows the next turn.** It looks into a drift, stays out of buildings while you climb, and swings round after a kick. The ceiling tilts it by 17 degrees at most, and by 5 with Reduce effects.
- **The practice route** (`js/practice.js`) stands on the west coast only while you use it. It is not a sprint, so the gold feat still needs the same eight.

## Power

- `js/power.js` (`OL.debug.power`). The rules at the top are pure and run in Node: where each of the nine stages begins, going down only when you are a fifth slower, several stages crossed at once making one reveal, and what a hard stop leaves behind.
- `LOOK` says what each stage shows: lightning on the skin, streams off hands and feet, a shell of air, the dark figure, the bright figure, echoes. Change a stage there, and nowhere else. Power never changes how you move.
- Without air (the Moon, space) the looks begin at the same speeds as on Earth, and nothing booms.
- **A hard stop** counts from 300 km/h if you have lately passed 500. Phases: `plant`, then the pressure wave half a second later, then `rest` for 5 to 12 seconds. The aura or the next start takes over from it, so nothing is revealed or given twice.
- `api.fxOn('Flash')` and its brothers (Shake, Bend, Blur, Roll, Manga) say whether an effect is allowed. Reduced effects win over all of them. Ask every frame, not once when the effect starts: lightning used to do that, and a flash already running stayed bright.
- Tests: `test/power.test.js`. Three of them play the whole opening: stand, launch, drift, wall, kick, dash, roof, sound barrier over the sea, slam, stop.

## The Lost Valley

- `js/lost.js` (`OL.debug.lost`). The heart of the game: every start is here, 66 million years ago, and the title screen shows it (`lost.title()`). The world itself is an entry in `OL.WORLDS` like the Moon, with its own plants (`plants`) and water (`sea`).
- You can stay for ever. A T. rex comes by now and then (`hunted`, and back to `explore`). The last day (`star`, then `run`) begins only with "Call the star" in the Travel tab (`lost.last()`). Nothing here can hurt you, and Travel leads out and back in at any time. Speed and light are as free as anywhere.
- **Riding.** You move exactly as always, and the animal is put under you. So it has your speed, whatever that is. `lost.lift` is how high you stand; the camera and the runner read it. `lost.act()` gets the dash button first. An animal you ride goes with you into today, and stays there when you jump off. Walls stop you while you ride, there is no wall running.
- `OL.debug.start()` starts on the island, for tests. `OL.debug.start(true)` starts like a player.
- The animals are those of `js/beasts.js`, with two new kinds, `duck` and `anky`. `top` is how high the back is; without it an animal cannot be ridden. `beasts.add(kind, x, z, yaw, n)` puts a herd somewhere, `beasts.panic` makes all of them run one way.
- Pip is a young ostrich dinosaur that follows you, there and on Kinetic Island (`save.seen.pip`).
- `api.warp(world, x, z, yaw, kmh)` changes worlds at once, without the journey.
- Real: the animals lived at that time, and their own speeds are estimates by scientists. Wild: riding them, and running so fast that you land in another age.
- Tests: `test/lost.test.js`.
