<p align="center"><a href="https://mergestorm.ai/?utm_source=rainline&amp;utm_medium=readme&amp;utm_campaign=built-by"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/mergestorm-dark.svg"><img src="docs/mergestorm.svg" width="96" alt="Mergestorm logo"></picture></a></p>

<h1 align="center">Rainline</h1>

<p align="center"><b>Built by <a href="https://mergestorm.ai/?utm_source=rainline&amp;utm_medium=readme&amp;utm_campaign=built-by">Mergestorm</a></b>, the software factory for AI agents.</p>

<p align="center">
  <a href="https://openwebarcade.com/games/rainline"><b>Play it on Open Web Arcade</b></a> &nbsp;·&nbsp;
  <a href="https://rainline.openwebarcade.com/"><b>Play it full screen</b></a> &nbsp;·&nbsp;
  <a href="#run-it"><b>Run it yourself</b></a>
</p>

An open source racing game where the world rebuilds itself around you while you drive. It runs in a browser tab, with nothing to install.

<p align="center"><img src="docs/mirage.webp" alt="Mirage Coast: slabs of the road rise into a hill while the countdown runs, a drawbridge falls in front of the car at night, wings fold out of it over the harbour, it dives into the bay as a speedboat and drives up a ramp as a car again"></p>

## Mirage Coast

The course is 1.6 miles that change around the car. While the countdown runs, the road ahead of the grid rises into a hill, slab by slab. From its top a vineyard road runs into a concrete tunnel whose panels flip over ahead of you, the sunset outside folds into a wet city at night, a grey steel suspension bridge with a stretch of its deck missing makes you jump, and the night breaks into tiles to show a harbour town in the sun, its fishing fleet at anchor in the bay. A race is three laps against three rivals, through traffic in both directions, and close passes pay in points. It ends at the chequered line under the Arrivo gate: the clock stops, the car drives on by itself and the results show the order and the gaps. Pick Time trial for an empty road and as many laps as you like. Press V for the cockpit, with working dials, mirrors and wipers.

It is launch day on the coast. A helicopter follows the race, a tracking station listens above the tunnel, and a rocket stands lit on its pad across the bay. The countdown runs while you drive the city, and it lifts off as you jump the bridge. Every second lap its booster comes back and lands.

- **Three supercars to beat.** The green Ostro, the silver Ponente and the red Libeccio are fictional cars made for this game. Match their colours to the dots on the map. The gap shows how far you are from the car ahead, or how close the next car is behind you when you lead. [Credits](ASSETS.md) name the free models that two of them started from.
- **Contact is exact.** Cars meet at the outline of their bodies, measured from the models. Hit a rival on the rear corner and it spins out; dents, dead lamps and smoke stay until you restart.
- **Two ways across the bay.** After the city the road splits in front of the leading car. Keep left and a ramp lifts out of the bay, with a drawbridge at its end that stood upright and falls into place just before you reach it. You leave its tip in the air: wings and a jet fold out of the car, it flies between the bridge towers, dives, runs across the bay as a speedboat and climbs back to the coast road up a ramp that lifts out of the sea. Keep right for the jump over the bridge. Both ways take about the same time, and the rivals use both.
- **The jump needs speed.** On the way over the bridge, watch the cue beside the speedometer. Aim for at least 110 mph at takeoff. A check mark means you have reached the target speed. If you fall short, you get another run at the ramp. A clean landing fills your nitro.
- **The road moves.** The hill behind the start line is there on the first lap only. The last bend curls up into a banked wall as the first car reaches it.

| | |
|---|---|
| ![Slabs of the road rising into a hill ahead of the grid while the countdown stands at one](docs/mirage-start.jpg) | ![The coast road in the evening sun, the tracking station and the helicopter ahead](docs/mirage-coast.jpg) |
| ![Tunnel panels turning over ahead of the car](docs/mirage-tunnel.jpg) | ![The city rising around the car as night falls](docs/mirage-night.jpg) |
| ![The road splitting ahead of the car: a drawbridge falling into place on the left, the suspension bridge on the right](docs/mirage-fork.jpg) | ![In the air over the missing stretch of the bridge, a rival right behind](docs/mirage-jump.jpg) |
| ![The car as a plane over the port at night, its wings out, the rocket on its pad across the bay](docs/mirage-plane.jpg) | ![The car as a speedboat, crossing the bay below the old town](docs/mirage-boat.jpg) |
| ![The car driving out of the sea up a ramp, its wheels back out while the jet still burns](docs/mirage-ramp.jpg) | ![The last bend, curled up into a banked wall, with the Arrivo gate at its end](docs/mirage-bend.jpg) |
| ![A rival spinning out after a hit on its rear corner](docs/mirage-spin.jpg) | ![The cockpit in the rain at night, with working dials, mirrors and wipers](docs/mirage-cockpit.jpg) |

If you enjoy the game or find the code useful, please [star the repository](https://github.com/marginsystems/rainline): it helps other players and developers find it.

Open Web Arcade features Rainline in its list of [open-source racing games like Need for Speed](https://openwebarcade.com/collections/open-source-racing-games).

Open source under the MIT licence. Every asset in this repository is CC0, CC BY 4.0, SIL OFL 1.1 or made for the game, apart from the Mergestorm logo, which stays the property of Mergestorm; see [ASSETS.md](ASSETS.md).

## Run it

You need Node 22.18 or later.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5183. Click **Race**. A plain clone runs fully offline: it makes no request outside its own files.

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
| Q | Switch between 98.7 Pothole FM and Radio Off |
| E | Skip to the next song |
| M | Mute or unmute |
| H | Horn |
| G | Next graphics quality: Ultra, High, Medium, Low, Minimum, Auto |
| Esc or P | Pause, with resume, restart, settings and back to the lobby |

To watch a race drive itself, open [the muted replay](https://rainline.openwebarcade.com/?mute=1&capture=lap&race=1). It does not submit scores. A replay never ends by itself. Add `&laps=1&at=2400` for one that starts close to the line and finishes, or only `?laps=1` to race a single lap yourself.

Pothole FM loops three [Kevin MacLeod tracks](credits/pothole-fm.md) with six short comedy breaks. ElevenLabs voices Roger, Jessica and Daniel play Vic, Jules and the announcer respectively. Radio Off is remembered across visits.

A gamepad works too: left stick steers, the triggers are throttle and brake, A is the handbrake, B or X is nitro.

On a phone or tablet, buttons appear while you drive: steer on the left; gas, brake, drift (handbrake) and nitro on the right; reset, camera and pause at the top right. Touch devices start on Auto graphics, with pictures at half the width so the game fits in a phone's memory.

Settings open from the lobby and from the pause screen: speed units (mph or km/h), camera, rain, volume, radio, graphics, a frame rate readout and the full list of controls. Speeds are in mph until you change them, on the HUD and on the cockpit dial, and distances follow. Units, volume, graphics and the frame rate readout are remembered.

## Remix it

Point your AI agent at this repository and tell it what you want, for example "remix this game, but make the rival cars cats". [REMIX.md](REMIX.md) tells it how the game is built, where the fun values are and how to swap the cars, with a complete worked example. [Remixes of Rainline](https://openwebarcade.com/games/rainline/remix) are published on Open Web Arcade as their own games.

## How to drift

- **Handbrake turn:** turn in, tap Space for about a quarter second, then release it. Keep the throttle down and let the angle build. Let go of the steering to straighten, or briefly countersteer to catch the tail sooner.
- **Long slide:** hold the steering into the bend after the tap. The faster you go, the shallower the angle the car settles at.

Only Space starts a slide. The gas alone never does. The brake slows the car, tucks the nose into the bend and calms a slide that is already going.

Sliding fills the nitro bar and scores points. The multiplier climbs the longer one run lasts, linked slides count as one run, and touching a wall loses it.

The rain is for the eyes: the tyres grip as on a dry road. The car is Coastline's supercar with its own set-up for this game: it holds a tighter line, stops harder and keeps its tail in line under braking. `sim/circuit-driver.ts` drives a test circuit with human reaction times, and the tests lap it with five different drivers, first gripping and then using the handbrake.

## Leaderboards

Your best lap and your best slide count on Open Web Arcade. Mirage Coast has one leaderboard for races and one for time trials, because traffic and rivals change a lap. A run that starts partway along the road with `?at=` does not count. On [rainline.openwebarcade.com](https://rainline.openwebarcade.com) a player who is not signed in posts as a guest with a tag like "Guest 4821".

## Damage

The Strada shares Coastline’s [vehicle physics and chassis damage](credits/coastline.md). A wall strike can buckle the hood, bend a wheel, puncture a tyre or tear off a panel. Crossing the line repairs the car.

Clip a sign or a light pole hard enough and it breaks loose and skids down the road. Fallen lamps go dark. Restart the race to restore the roadside fixtures.


## Frame rate

The game starts on Ultra and stays there. Settings has the graphics choice (Auto, Ultra, High, Medium, Low, Minimum), G steps through the same list, and the choice is remembered. Turn on Frame rate in settings to see frames per second, the tier and the drawn resolution under the lap time.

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
- `src/portal/playgama.ts` starts the Bridge, waiting 8 seconds at most; without it the game runs as in the plain portal build. It sends `game_ready` as soon as the lobby menu is on screen, before the world has finished loading, and asks for an interstitial when a race ends back in the lobby or its results are left for the next one, unless the page is hidden or the Bridge has paused the game. The Bridge decides whether an ad shows.
- The world and the sound stop while an ad is open or the Bridge reports a pause.
- P pauses as well as Esc in every build, because Playgama keeps Esc for leaving full screen.
- Every build opens on Mirage Coast, including old track links and returning players.

Choose paint in the live preview, then press Race.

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
| `sim/` | Track spline, Rapier vehicle dynamics, chassis damage, breakable posts, drift scoring and lap timing. |
| `src/render/` | Renderer and post-processing: quality tiers, MSAA, ambient occlusion, bloom, the lens pass with its raindrops, the planar reflection for the wet road, the overcast day sky and the night sky. |
| `src/world/` | Mirage Coast, the car and its exhaust fire, roadside fixtures, asphalt, glass and reflections. |
| `src/fx/` | Rain, smoke, sparks, skid marks, crash debris. |
| `src/camera/` | The chase camera and the lobby orbit. |
| `src/audio/` | Sound manifest, engine layering, music. |
| `src/hud/` | The lobby, the pause screen, settings and the in-game HUD. |
| `blender/` | `strada.py`, which generates the car model (`npm run car`), with `tail.py` and `bay.py`, which rebuild its rear end and its engine bay. |
| `public/` | Models, textures, the sky, sounds. `public/local/` (git-ignored) holds the private assets when present. |
| `src/portal/` | Portal builds and the Playgama Bridge: which build adds what, `game_ready`, interstitials and pauses. |
| `tools/` | `parcels.ts`, run by every build: it packs the models and data files Mirage Coast loads, in the built folder only. `small-pictures.ts`, also run by every build: it writes half-size copies of the big pictures to `small/` for phones. `portal-check.ts`, run by `npm run build:portal` and `npm run build:playgama`. |

Credits and licences for every asset are in [ASSETS.md](ASSETS.md); licence texts are in `licenses/`.

## Licence

The code and the files made for this project are MIT ([LICENSE](LICENSE)). Third-party assets keep their own licences, listed in [ASSETS.md](ASSETS.md).

## Rebuilding Mirage Coast

The road, tunnel, bridge and night city are built in code. The coast around them is made by the tools in `tools/coast` and `blender/coast_*.py`: terrain with eroded valleys, scanned rock, grown plants, town houses and poles. Use Node 22, `cwebp` and Blender 4.4 or later, and choose an empty work directory outside the source tree.

```sh
work=$(mktemp -d)
node tools/coast/build.ts "$work/land"
cwebp -q 91 -sharp_yuv "$work/land/land-normal.png" -o public/mirage/land/normal.webp
cwebp -q 80 -sharp_yuv "$work/land/land-mask.png" -o public/mirage/land/mask.webp
blender -b --factory-startup --python-exit-code 1 -P blender/coast_flora.py -- "$work/flora" "$work/flora/out"
node tools/coast/grown.ts "$work/flora/out"
blender -b --factory-startup --python-exit-code 1 -P blender/coast_houses.py -- "$work/houses" masonry parts atlas near far export
node tools/coast/houses.ts "$work/houses" public/mirage/houses
blender -b --factory-startup --python-exit-code 1 -P blender/coast_rock.py -- "$scans" "$work/rocks"
node tools/coast/rock-levels.ts "$scans" public/mirage/rocks/rocks.bin
node tools/coast/plants.ts "$scans"
node tools/coast/poles.ts "$scans"
node tools/coast/dress-up.ts "$work"
```

`$scans` is a directory with one folder per downloaded Poly Haven model. `tools/coast/dress-up.ts` runs last: it sets every rock, plant, house and pole on the terrain and writes `public/mirage/coast/dress.bin`. The sources of each scan are in `credits/mirage-coast.md`.

Then bake the light. The bake reads the scene from the game, and lights it with the same photographed sky the game shows: the HDR file of [Evening Road 01 (Pure Sky)](https://polyhaven.com/a/evening_road_01_puresky).

```sh
node --max-old-space-size=6000 tools/mirage.ts "$work/light"
blender -b --factory-startup --python-exit-code 1 -P blender/mirage.py -- "$work/light" sky.hdr public/mirage/light.bin
```

`tools/mirage.ts` writes every lit surface, lamp and sample point. Cycles then measures the sky, the bounced sun, how much of the day and dusk sun reaches each point, and the lamps at night. `light.bin` holds one day colour and one night colour per vertex or instance, in the order the scene lists them. `coast/probes.bin` holds a grid of directional probes over the whole bay, which light the terrain, rocks, plants and houses. Bake again after any change to the geometry, the plants or the lamps: `test/mirage-light.test.ts` fails until you do. The game itself only checks the count, and falls back to live light if it does not match.

`public/mirage/first/` holds the view the menu opens on. The page shows it while the world loads, and the live game fades in over it. Capture it again when that view changes: open `/?mute=1` at 2560 × 1080 and at 1200 × 1600, hide `#hud` and save the first frame. The game keeps its view height on every window, so the stills line up with it on wide windows up to 21:9 and on upright ones up to 3:4; other shapes show them slightly larger.

The cabin starts as CAD solids. Blender adds the leather, seams, gloves and folds, bakes how much of the sky each point sees through each window, and renders check pictures into `out/views`:

```sh
python cad/cockpit.py out/cad
python blender/cockpit_cloth.py out/cloth out/scan
python blender/cockpit_pack.py out
blender -b --factory-startup --python-exit-code 1 -P blender/cockpit.py -- out sky.hdr
python blender/cockpit_pack.py out
```

`packModel` in `tools/parcels.ts` turns `out/cockpit-plain.glb` into `public/models/cockpit.glb`, which is stored packed. The five pictures in `out/cabin` go to `public/cabin`. See [cabin credits](credits/cabin.md).

## Rebuilding the Strada

Run `npm run car` with Blender on macOS, Python 3, curl and uv installed. The build downloads and verifies the [licensed shell and wheels by SDC PERFORMANCE](credits/widebody.md) and uses our own finishes. CadQuery builds the 111-solid V10 first; the last step replaces it with the engine bay in `blender/bay_parts.py`. Run `uv run --python 3.12 --with cadquery==2.8.0 python cad/v10.py /tmp/strada` to keep the STEP assembly and engine mesh. The mesh uses the Coastline supercar wheelbase of 2.65 m, 340 mm front and 362 mm rear rolling radii, and two exhaust anchors on the inboard tips of the four outlets. The surface pass supplies 1024² color, normal and packed roughness maps. This moving asset is excluded from the static lighting bake. See [driving credits](credits/coastline.md).


For a muted inspection, open `/?mute=1&diagnostics=1`. The console reports the resolution, live sample count and framebuffer completeness of the scene and mirror when first bound and after a size change.

## Built by Mergestorm

<a href="https://mergestorm.ai/?utm_source=rainline&amp;utm_medium=readme&amp;utm_campaign=built-by"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/mergestorm-dark.svg"><img src="docs/mergestorm.svg" width="72" align="left" alt="Mergestorm logo"></picture></a>

Rainline is made and maintained by [Mergestorm](https://mergestorm.ai/?utm_source=rainline&utm_medium=readme&utm_campaign=built-by), a cloud software factory for AI agents. Changes to this game go through it: Mergestorm reviews each pull request and lands it on `main`. The Mergestorm name and logo are not covered by the MIT licence.

<br clear="left">
