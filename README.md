# Rainline

An arcade drifting game in the browser, on Three.js and TypeScript. Drift the turbo coupe through night traffic, bank points for linking slides and spend the nitro you earn on the straights.

If you enjoy the game or find the code useful, please [star the repository](https://github.com/marginsystems/rainline): it helps other players and developers find it.

**Play it:** https://rainline.openwebarcade.com

Open source under the MIT licence. Every asset in this repository is CC0, CC BY 4.0, SIL OFL 1.1 or made for the game; see [ASSETS.md](ASSETS.md).

- **Coast Highway**: a 6.4 km loop of mostly straight road under grey daylight, along a wooded coast, through two tiled tunnels and over a suspension bridge, with light traffic in four lanes. Hit a car and it is shoved on as a wreck; hit a bus and you bounce off it.
- **Night Circuit** (default) is a twisty 2.1 km circuit under a city skyline. Hold throttle and steer into a corner, tap Space to kick the rear out, then ease off the steering to catch the slide.
- **Malibu** is an open driving map with garages, traffic and ramps.
- **Beaver Run** puts a motorcycle on the coast highway. Z bumps left and C bumps right. Impacts can send cars, vans, trucks and buses over the guardrail or into the next lane and score points. Wrecks stay on the road, and the traffic behind brakes for them or piles into them. Quick bumps build a combo.

Pick the track in the lobby, or open `/?track=coast`, `/?track=city` or `/?track=beaver`.

![Beaver Run](docs/beaver.png)

![The lobby](docs/lobby.png)

![The coast road](docs/drift.png)

![The bridge](docs/bridge.png)

![The tunnel](docs/tunnel.png)

![The night circuit](docs/night-circuit.png)

![The car](docs/car-front.png)

## Run it

You need Node 22.18 or later.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5183. Click **Enter**, then **Drive**. A plain clone runs fully offline: it makes no request outside its own files.

| Key | Action |
|---|---|
| W / ↑ | Throttle |
| S / ↓ | Brake, then reverse |
| A D / ← → | Steer |
| Space | Handbrake |
| Shift | Nitro |
| Move the mouse | Look around the car; the view swings back behind it after a moment |
| Hold right click or C | Look behind |
| R | Put the car back on the track |
| T | Rain on or off |
| M | Mute or unmute |
| H | Horn |
| G | Next graphics quality: Ultra, High, Medium, Low, Minimum, Auto |
| Esc or P | Back to the lobby |

A gamepad works too: left stick steers, the triggers are throttle and brake, A is the handbrake, B or X is nitro.

On a phone or tablet, buttons appear while you drive: steer on the left; gas, brake, drift (handbrake) and nitro on the right; kicks above them in Beaver Run; menu and reset at the top left. Touch devices start on Auto graphics.

The volume slider and mute button sit in the bottom right corner, and the setting is remembered.

## How to drift

- **Power slide:** stay on the throttle and hold the steering at full lock. After a moment the tail steps out and the car settles into a slide at about 80 km/h. Ease the steering to straighten.
- **Handbrake turn:** steer and tap Space, then stay on the throttle and hold the slide with the steering.
- **Brake flick:** at speed, turn in and tap the brake.
- **Donut:** from a crawl, full throttle and full lock.

The circuit is 2.1 km with 24 corners and no long straights, so most of a lap is spent sideways.

Sliding fills the nitro bar and scores points. The multiplier climbs the longer one run lasts, linked slides count as one run, and touching a wall loses it.

## Damage

Hitting a wall harder than a brush dents the body where it hit, fills the damage bar and costs a little engine pull. A hard hit also leaves pieces on the track. Crossing the line repairs the car and clears the pieces.

![A dented car](docs/damage.png)

## Frame rate

The game starts on Ultra and stays there. The sliders button beside the volume opens the graphics menu (Ultra, High, Medium, Low, Minimum, Auto), G steps through the same list, and the choice is remembered. The corner of the screen shows frames per second, the tier and the drawn resolution.

The top three tiers draw at the display's native resolution with 4x anti-aliasing and give up ambient occlusion and reflection detail first; only Low and Minimum lower the resolution. Auto steps down only when most frames in a second are slow, so a few hitches from a busy machine do not count, and it goes back up and stops trying if the lower tier was no faster.

## Checks

```bash
npm run typecheck
```

```bash
npm test
```

```bash
npm run build
```

## Private assets

The hosted game plays sounds licensed from Splice. The licences cover use inside a game. This repository has a CC0 stand-in under the same name for every private sound.

The originals live in a private repository. With access, clone it into the git-ignored `public/local` folder:

```bash
git clone https://github.com/marginsystems/rainline-assets.git public/local
```

The game reads `local/manifest.json` and loads the files it names in place of the stand-ins (`src/local-assets.ts`). Without the folder it uses the stand-ins and makes no other request.

## Portal build

```bash
npm run build:portal
```

Writes `dist-portal/` and `rainline-portal.zip` for game portals: relative paths, no `public/local/` files, no share tags or links to outside addresses. `tools/portal-check.ts` fails the build if any of those slip in.

### Playgama build

```bash
npm run build:playgama
```

The portal build plus Playgama's Bridge SDK, in `dist-playgama/` and `rainline-playgama.zip`. Only this mode (`PORTAL_BUILDS` in `src/portal/builds.ts`) adds these:

- The Bridge script from `bridge.playgama.com` is the first script in `<head>`, and `playgama-bridge-config.json` sits beside `index.html`. It is the only outside address `tools/portal-check.ts` lets through in this build.
- `src/portal/playgama.ts` starts the Bridge, waiting 8 seconds at most; without it the game runs as in the plain portal build. It sends `game_ready` as soon as the lobby menu is on screen, before the world has finished loading, and asks for an interstitial when a race ends back in the lobby, unless the page is hidden or the Bridge has paused the game. The Bridge decides whether an ad shows.
- The world and the sound stop while an ad is open or the Bridge reports a pause.
- P opens the lobby as well as Esc in every build, because Playgama keeps Esc for leaving full screen.
- A first visit opens on the Coast Highway instead of the Malibu open world (`startVenue` in `PORTAL_BUILDS`). A `?track=` address or a track the player picked before still wins.

In every build the lobby appears while the world loads: the title, track picker and paints show at once, the picker and paints stay dimmed and inert, and the start button reads Loading until the venue is mounted. Before building the world, the game waits up to 4 seconds (`BOOT.readyHoldMs`) for the portal to deliver `game_ready`; builds without a portal do not wait. Building the world compiles every shader and blocks the page, for over half a minute on a machine without a GPU, and the Bridge needs about a second of free page time to deliver a message. Playgama's automatic archive check runs on such a machine and waits a limited time for `game_ready`.

## Deploy

```bash
npm run build
```

```bash
npx wrangler deploy
```

`wrangler.jsonc` serves `dist/` as static assets on Cloudflare Workers at rainline.openwebarcade.com. The public build runs on its own. Add `?mute=1` to keep the audio engine disabled for a playtest.

## Layout

| Folder | What is in it |
|---|---|
| `sim/` | The rules, with no Three.js and no DOM: the track spline, the car's handling, drift scoring, lap timing, the traffic, the box physics that wrecks and kicked pedestrians tumble by, and the Beaver Run kicks. Fixed 120 Hz step. |
| `src/render/` | Renderer and post-processing: quality tiers, MSAA, ambient occlusion, bloom, the lens pass with its raindrops, the planar reflection for the wet road, the overcast day sky and the night sky. |
| `src/world/` | What is drawn. `venue.ts` lists the tracks; `coast/` builds the highway (road, guardrails, hillside, power lines, tunnels, bridge) and `city-venue.ts` the night circuit (walls, lamps, arches, trees, skyline). Also the car model and its dents. |
| `src/fx/` | Rain, smoke, sparks, nitro flames, skid marks, crash debris. |
| `src/camera/` | The chase camera and the lobby orbit. |
| `src/audio/` | Sound manifest, engine layering, music. |
| `src/hud/` | The lobby and the in-game HUD. |
| `blender/` | `build_car.py`, which generates the car model (`npm run car`). |
| `public/` | Models, textures, the sky, sounds. `public/local/` (git-ignored) holds the private assets when present. |
| `src/portal/` | Portal builds and the Playgama Bridge: which build adds what, `game_ready`, interstitials and pauses. |
| `tools/` | `portal-check.ts`, run by `npm run build:portal` and `npm run build:playgama`. |

Credits and licences for every asset are in [ASSETS.md](ASSETS.md); licence texts are in `licenses/`.

## Licence

The code and the files made for this project are MIT ([LICENSE](LICENSE)). Third-party assets keep their own licences, listed in [ASSETS.md](ASSETS.md).

## Rebuilding Night Circuit

Use Node 22, Python 3.12 with ezdxf 1.4.5, CadQuery 2.8.0 and trimesh 5.2.5, and Blender 4.4.3. From the repository root after npm ci, choose an empty work directory outside the source tree.

```sh
work=$(mktemp -d)
node tools/circuit.ts > "$work/plan.json"
python cad/draw.py "$work"
blender -b --factory-startup --python-exit-code 1 -P blender/circuit.py -- "$work"
python cad/axle.py
```

The DXF sheets describe horizontal sections by layer, elevation and extrusion thickness. Each tower tier has its own sheet. Blender reads the CAD solids, adds barriers, the road, moon, street lights and emissive rooms, then saves circuit.blend. The render geometry uses the same procedural dimensions as the drawings. The bake uses simplified cladding, representative lit windows, and no foliage or moving traffic. Repeat it when the layout or lights change.

Cycles samples four walls per tier, 48 points across each metre of road and 14 directions per cell of a 100 × 3 × 84 volume. Three.js r187 reads the half-float spherical harmonics atlas with LightProbeGridWebGL. The RGB files are linear irradiance. Keep them together in public/circuit. The axle generator also writes axle.step in the current directory for CAD inspection.

## Rebuilding the coupe finish

The original Blender export is available from the first Night Circuit release. The finish pass keeps the lamp, trim, rubber and carbon artwork, adds surface grain and packed roughness, and projects replacement coordinates for primitives with missing or collapsed UVs. It modifies the moving model only. The static Cycles scene excludes cars.

```sh
git show 61929b6:public/models/car.glb > "$work/base.glb"
uv run --with numpy --with Pillow python cad/finish.py "$work/base.glb" public/models/car.glb
```

For a muted inspection, open `/?track=city&mute=1&diagnostics=1`. The console reports the resolution, live sample count and framebuffer completeness of the scene and mirror when first bound and after a size change.
