# Outrun Light

**Walk anywhere. Hold to accelerate. There is no top speed.**

A 3D running game for the browser. You start at walking pace in a valley full of dinosaurs. Hold one button and you pass cars, jets and the space station, and in the end light itself.

![Riding a T. rex to Kinetic City at 349 km/h](docs/ride.jpg)

![Running through Kinetic City at Mach 8.59](docs/speed.jpg)

| Kinetic Island | The real Earth | The black hole |
|---|---|---|
| ![Passing 948 km/h on the way to the city](docs/city.jpg) | ![The Pyramids of Giza](docs/giza.jpg) | ![The Well, a black hole with a glowing disc](docs/well.jpg) |

## Play

**Online:** open **[hamzeh139.github.io/OUTRUN-LIGHT](https://hamzeh139.github.io/OUTRUN-LIGHT/)**, click the game and press any key. Press **F11** for full screen.

**On your own computer:**

1. Download the project: **Code → Download ZIP**, then unzip it. Or clone it with git.
2. Open `index.html` in your browser.

There is nothing to install or build. You need an internet connection either way, because the 3D library (Three.js) and the fonts load from the web. A computer with a graphics card runs it best.

Your progress is saved in the browser you play in.

## Controls

| | Keyboard and mouse | Gamepad | Touch |
|---|---|---|---|
| Move | `W` `A` `S` `D` or arrows | Left stick | Left thumb |
| Look around | Mouse | Right stick | Right thumb |
| **Accelerate** | Hold `Shift` or `E` | Hold RT | Hold the red button |
| Brake | Hold `S` | Hold LT | Pull the stick down |
| Jump, and again in the air | `Space` | A | Jump |
| Drift | Brake and steer | Hold LT and steer | Pull the stick down and to the side |
| Air dash, once per flight | `R` in the air | RB | Dash |
| Clean landing | `R` just before you touch the ground | RB | Dash |
| Slide under things | `R` on the ground, hold to stay low | RB | Slide |
| Ride a dinosaur, and jump off | `R` next to it | RB | Dash / Slide |
| Run along a wall | Hit it at an angle, 45 km/h or more. Hit it head on to climb | The same | The same |
| Kick off a wall | `Space`, and steer to aim | A | Jump |
| Slow time | Hold `Q` | Hold LB | Hold Focus |
| Slam down from the air, or gather your power on the ground | `C` | B | Slam in the air. On the ground, Slam or stand still |
| Start the practice route again | `T` | Y | Again |
| Set down a time door | `F` | X | Place door |
| Pause and menu | `P` or `Esc` | Start | Pause button |
| World map, on the real Earth | `Tab` | In the menu | In the menu |
| Sound on or off | `M` | In the menu | Sound button |

You can change most keys and gamepad buttons in the menu under Options, and show what you press on screen.

If the flashes, blur or shaking are too much, turn on **Reduce effects** in the menu under Options. You can also switch shaking, flashes, bending, blur, camera roll and the manga lettering off one by one.

## How to do the big things

- **Live with the dinosaurs:** every game starts in the Lost Valley, 66 million years ago. Walk between the herds, meet six kinds, and find a friend. Stay as long as you like.
- **Ride a dinosaur:** walk up to one and press `R`. It gets your speed, so a T. rex can break the sound barrier. Press `R` again to jump off.
- **Outrun the last day:** open the menu, choose Travel, then **Call the star**. Run from the fire at 1,000 km/h and you burst into today. **Back to today** in the same place takes you there at once.
- **Leave a world:** run faster than its escape speed (40,270 km/h on Earth) and hold jump. The way leads from Earth to the Moon, then Mars, then the Well.
- **Break light speed:** reach 99.99% of the speed of light and hold jump. It is always possible, with nothing to unlock.
- **Run on the real Earth:** open the menu, choose Travel, and pick a city or one of 24 landmarks. The planet is true size, 40,075 km around.
- **Travel to the future:** run near light speed on the real Earth. The world's clock races ahead of yours, and the planet ages around you.
- **Travel to the past:** find 10 light shards, go beyond light on the real Earth, and hold jump. The years run backwards, as far as the last dinosaurs.
- **Learn the moves:** open the menu, choose Sprints, and start the practice route.
- **Coil and spring:** brake hard from 150 km/h or more to a stop, then accelerate at once. Part of the speed you gave up comes back.
- **Run the ceiling:** enter the hoops on the practice route above 130 km/h and steer to one side.
- **Watch your power grow:** nine stages, from Human through Supersonic, Inferno and Sovereign to Transcendent beyond light. Each one looks and sounds different.
- **Stop like you mean it:** brake to a halt after passing 500 km/h. The pressure behind you arrives half a second later, and the air stays charged for a while.
- **Gather your power:** stand perfectly still, or press `C` on the ground. Wait for the silence, or hold it in and let your first step carry it.
- **Outrun a thunderstorm:** one rolls in now and then, or call it from the menu under Feats. Its thunder travels at the speed of sound, so a fast runner never hears it. Break the sound barrier underneath and the sky opens.
- **Build a time machine:** set down one time door, carry the second near light speed, then set that down too.

![Gathering power in the city at night](docs/aura.jpg)

There are also 64 light shards, 8 sprints, 39 feats, new looks to unlock, and a notebook with 55 pages of physics.

## The physics

The notebook marks every idea with one of three labels:

- **Real:** measured physics, such as time slowing down as you near light speed.
- **Theory:** the equations allow it, but nobody has seen it, such as time doors.
- **Wild:** made up for fun, such as running faster than light.

## Tests

You need [Node.js](https://nodejs.org) and Chrome or Chromium. The rules of speed and physics can be checked without a browser:

```bash
node test/logic.test.js
```

Everything, in a hidden browser:

```bash
OUTRUN_BROWSER=/usr/bin/google-chrome node --test --test-concurrency=3 test/*.test.js
```

## What is where

| | |
|---|---|
| `index.html`, `css/`, `js/` | The game: plain HTML, CSS and JavaScript |
| `data/` | The maps of the Earth, today and in the past |
| `test/` | The tests |
| `PLAN-V3.md` | The plan, including what is not built yet: rewinding time, running beside your past self, and splitting in two |
| `lane-version/` | The first version, a lane runner, kept for reference |

## Credits

- **Heights of the Earth:** NOAA/NGDC ETOPO5 ([doi:10.7289/V5D798BF](https://doi.org/10.7289/V5D798BF))
- **Colours of the Earth:** NASA Blue Marble
- **Coasts and towns:** made with [Natural Earth](https://www.naturalearthdata.com)
- **Ancient continents:** PALEOMAP PaleoDEMs by Christopher R. Scotese and Nicky M. Wright, 2018 ([doi:10.5281/zenodo.5460860](https://doi.org/10.5281/zenodo.5460860)), used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed: rounded to 256 height steps and packed into one picture.
- **3D library:** [Three.js](https://threejs.org)
- **Fonts:** Barlow and Barlow Condensed, from Google Fonts
