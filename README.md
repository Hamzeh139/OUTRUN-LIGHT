# Outrun Light

**Walk anywhere. Hold to accelerate. There is no top speed.**

A 3D running game for the browser. You start at walking pace on a small island. Hold one button and you pass cars, jets and the space station, and in the end light itself.

![Running through Kinetic City at Mach 19.6](docs/speed.jpg)

| Kinetic Island | The real Earth | The black hole |
|---|---|---|
| ![Passing 400 km/h on the way to the city](docs/city.jpg) | ![The Pyramids of Giza](docs/giza.jpg) | ![The Well, a black hole with a glowing disc](docs/well.jpg) |

## Play

1. Download the project: **Code → Download ZIP**, then unzip it. Or clone it with git.
2. Open `index.html` in your browser.
3. Click the game, then press any key to start. Press **F11** for full screen.

There is nothing to install or build. You need an internet connection, because the 3D library (Three.js) and the fonts load from the web.

Your progress is saved in the browser you play in.

## Controls

| | Keyboard and mouse | Gamepad | Touch |
|---|---|---|---|
| Move | `W` `A` `S` `D` or arrows | Left stick | Left thumb |
| Look around | Mouse | Right stick | Right thumb |
| **Accelerate** | Hold `Shift` or `E` | Hold RT | Hold the red button |
| Brake | Hold `S` | Hold LT | Pull the stick down |
| Jump, and again in the air | `Space` | A | Jump |
| Slow time | Hold `Q` | Hold LB | Hold Focus |
| Slam down from the air, or gather your power on the ground | `C` | B | Stand still |
| Set down a time door | `F` | X | Place door |
| Pause and menu | `P` or `Esc` | Start | Pause button |
| World map, on the real Earth | `Tab` | In the menu | In the menu |
| Sound on or off | `M` | In the menu | Sound button |

If the flashes, blur or shaking are too much, turn on **Reduce effects** in the menu under Options.

## How to do the big things

- **Leave a world:** run faster than its escape speed (40,270 km/h on Earth) and hold jump. The way leads from Earth to the Moon, then Mars, then the Well.
- **Break light speed:** reach 99.99% of the speed of light and hold jump. It is always possible, with nothing to unlock.
- **Run on the real Earth:** open the menu, choose Travel, and pick a city or one of 24 landmarks. The planet is true size, 40,075 km around.
- **Travel to the future:** run near light speed on the real Earth. The world's clock races ahead of yours, and the planet ages around you.
- **Travel to the past:** find 10 light shards, go beyond light on the real Earth, and hold jump. The years run backwards, as far as the last dinosaurs.
- **Gather your power:** stand perfectly still, or press `C` on the ground. Wait for the silence, or hold it in and let your first step carry it.
- **Outrun a thunderstorm:** one rolls in now and then, or call it from the menu under Feats. Its thunder travels at the speed of sound, so a fast runner never hears it. Break the sound barrier underneath and the sky opens.
- **Build a time machine:** set down one time door, carry the second near light speed, then set that down too.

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
