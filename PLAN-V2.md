# Outrun Light V2: places to go, things to do

V1 is a free character in an open world who can accelerate without limit. V2 keeps that exactly as it is and gives
the speed a purpose.

**Rules that do not change:** you can go anywhere, you control the speed, nothing is forced on you, there is no game
over. Everything below is optional and can be ignored.

## 1. New worlds: the Moon and Mars
Reach escape velocity, then **hold jump** to leap off the planet. A tap is still a normal jump, so nobody leaves by accident.

| World | Escape speed (real) | Gravity feel | What is there |
|---|---|---|---|
| Earth | 40,270 km/h | Normal | Everything from V1 |
| The Moon | 8,570 km/h | Very light, huge leaps | Craters, a lander, black sky, Earth overhead |
| Mars | 18,100 km/h | Light | A giant volcano, a deep canyon, rust dunes, blue sunsets |

Leaping goes Earth, Moon, Mars, Earth. Places you have reached can also be picked from the menu.

## 2. Things to do
- **Light shards:** 64 glowing crystals to find: 40 on Earth, 12 on the Moon, 12 on Mars. On rooftops, peaks, pyramids, out at sea.
- **Sprints:** 8 timed runs through gates, with bronze, silver and gold times. Run through a start gate to begin. Wander off
  and it quietly ends.
- **Feats:** 20 goals that reward playing around, such as running up the tallest tower or crossing the sea.

## 3. New powers
- **Double jump.**
- **Focus:** hold to slow time, so you can steer precisely at crazy speed.
- **Slam:** dive from the air and hit the ground with a shockwave.
- **Whirlwind:** run in tight circles and a whirlwind rises. Run into it and it throws you into the sky.

## 4. Your runner
Eight looks, each with its own suit, scarf and trail. Shards and gold times unlock them.

## 5. A livelier Earth
People walking in the city who jump as you blast past, flocks of birds that scatter, sailing boats, hot-air balloons, and the
Moon in the night sky.

## 6. Comfort
Gamepad support, camera speed and invert options, and a menu for feats, looks, travel and options. Progress is saved in the browser.

## Controls added
| Action | Keyboard | Gamepad | Phone |
|---|---|---|---|
| Focus | Q | LB | Focus button |
| Slam (in the air) | C | B | Tap jump again after a double jump |
| Leave the planet | Hold Space at escape speed | Hold A | Hold jump |

## How it is built
- `js/land.js`: the world engine learns to swap between sets of land, sky and gravity.
- `js/worlds.js`: the shapes, colours and landmarks of the Moon and Mars.
- `js/play.js`: shards, sprints, feats, looks, world life, saving and the menu.
- `js/roam.js`: powers, leaving a planet, gamepad.
- `js/audio.js`: new sounds for all of it.

## Done means
- [x] Everything from V1 still passes its checks.
- [x] The leap works in all three directions, and from the menu.
- [x] Every shard can be reached and every sprint finished by a test bot, and gold times are set from real runs.
- [x] Every feat can be triggered.
- [x] Steady 60 fps on a normal laptop on all three worlds, with phone mode still light.
- [x] Works with saving blocked, on phone and desktop, and inside the hosted frame.
