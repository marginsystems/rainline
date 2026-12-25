# Polishing one part of Rainline while others polish theirs

Several people work on the game at the same moment, each on a part with its own files. Stay inside your files (table below), then nothing collides.

## Look at the game

- `kit/before/<shot>-<seconds>.jpg` are full-size pictures of the current game. Open the ones named in your task first. `kit/shots/*.json` (`touch`, `lanes`, `day`, `night`, `judge3`, `lapnow`) say where on the course each was taken.
- Take your own pictures with one round on a GitHub Mac (6 to 9 minutes). It sends your folder as it is, uncommitted edits included:

      git fetch origin claude/checks-kit && mkdir -p /tmp/kit && git archive origin/claude/checks-kit kit | tar -x -C /tmp/kit
      bash /tmp/kit/kit/round.sh <your part> "$PWD" /tmp/<your part>.json '"shota,shotb,shotc"'
      bash /tmp/kit/kit/wait-run.sh <run id it printed> /tmp/<your part>-1
      bash /tmp/kit/kit/shader-check.sh <run id>

  Put all shots into ONE group, as above: only five Macs run at once for everybody. At most three rounds per part. `shader-check.sh` has to say 0: no test compiles a shader, a broken one only shows here (as a black picture).
- If the push of that round is refused (a login that may not write workflow files), commit your work to your own branch, push it, open the pull request as a draft with the shot list in its text and say so in your last message. The pictures are then taken for you.
- A shot is `{ "name": "bay", "query": "track=mirage&capture=lap&sound=1&pace=1&race=1&view=chase&traffic=0&at=2110&kmh=150", "settle": 9000, "aim": [[0, 0, -3], [9, 0, -3]], "at": [0.4, 2.6] }`. `at` in the query is the place in metres along the lap, `at` in the shot the seconds after that. `sound=1` has to stay (the browser is muted). `race=0&rivals=0` leaves the rivals out, `traffic=1` adds traffic, `view=cockpit` sits inside. `aim` is `[seconds, yaw, pitch]`: positive yaw looks to the left of the road, negative to the right over the bay, 180 looks back at the car from the front.
- The lap has 2,596 m: vineyard 106 to 250, tunnel 384 to 640, the world changes 676 to 860, night city 690 to 1,180, ramp 1,370 to 1,408, open bridge 1,408 to 1,462, bridge to 1,660, shore from 1,770, harbour quarter 1,794 to 1,864, aqueduct 2,238, finish line 0.

## What must stay as it is

- **The baked light.** `public/mirage/light.bin` belongs to the exact geometry. Never add, remove, move, recolour or reorder vertices or meshes that `gather()` in `tools/mirage-plan.ts` visits (ground, tunnel, coast, city, bridge, harbour, night street, lamp posts, crowns of the plants), nor the sun and sky values in `sky.ts`. `test/mirage-light.test.ts` tells you. No new bake today. Free to change: shader text, textures, uvs, signs, sprites, cars, traffic, boats, smoke, water, and new separate meshes that are added outside that list.
- **The drawing cost.** The frame rate is somebody else's work: no new render pass, no new shadow caster, at most three more draw calls, no new shader program where an existing one can be extended. Say in the pull request what your change costs.
- **A calm picture.** Nothing may appear, vanish or change its size or brightness within one frame. Nothing may be thinner than a pixel where the player sees it (`src/render/pixel-footprint.ts`). Fade shader noise out with `fwidth` before it gets finer than a pixel, or it sparkles while driving.
- **The quality on desktop** only goes up. Pictures are never compressed harder.
- **Handling, scoring, laps:** nothing in `sim/`.
- **Style:** realistic. Lamps are warm white or sodium. No neon, no purple, no low poly, no real brands or logos.
- **Shared files nobody edits today:** `src/main.ts`, `src/hud/*`, `src/styles/*`, `src/start-files.ts`, `index.html`, `tools/parcels.ts`, and in `src/world/mirage`: `finish.ts`, `sky.ts`, `looks.ts`, `baked.ts`, `night.ts`, `coast.ts`, `barrier.ts`, `venue.ts`, `landmarks.ts`, `assets.ts`, `tiles.ts`; in `src/render`: `stage.ts`, `world-grade.ts`, `lens-pass.ts`, `pixel-motion.ts`, `warm-up.ts`.

| Part | Files |
| --- | --- |
| `night-towers` | in `src/world/mirage`: `facade*.ts`, `rooms.ts`, `roof-signs.ts`, `shopfront.ts`, `night-hills.ts` |
| `hill-town` | in `src/world/mirage`: `town.ts`, `town-skin.ts`, `town-shade.ts`, `town-paint.ts`, `town-bays.ts`, `town-life.ts`, `horizon.ts`, `distant.ts`, `hillside.ts`, `murals.ts`, `signs.ts` |
| `plants` | in `src/world/mirage`: `flora*.ts`, `flower-banks.ts`, `slope-plants.ts`, `street-trees.ts`, `roadside-plants.ts`, `town-plants.ts`, `vineyard.ts`, `scrub-sheet.ts`, `dapple.ts`; `src/render/foliage-coverage.ts` |
| `water-boats` | in `src/world/mirage`: `water.ts`, `fleet.ts`, `port.ts`, `quay.ts`, `harbour.ts`, `glimmer.ts`; `src/render/coast-reflections.ts` |
| `smoke` | `src/fx/*.ts`; in `src/world/mirage`: `rise-dust*.ts`, `dust-lumps.ts` |
| `road` | in `src/world/mirage`: `road-wear.ts`, `ground.ts`, `street.ts`, `rumble.ts`; `src/world/road-water.ts` |
| `car-paint` | in `src/world`: `car-*.ts`, `rival-finish.ts`, `rival-view.ts`, `rival-shadow.ts`, `ground-shadow.ts`, `vehicle-probe.ts` in `src/render` |
| `traffic` | in `src/world`: `rig-*.ts`, `street-*.ts`, `traffic-*.ts`; `herd.ts`, `parked.ts`, `monorail.ts` in `src/world/mirage` |

## Code

Read `AGENTS.md` first. The rules people trip over: no comments, no `any`, no `!`; every number in a named constant object at the top of its file; a test beside each file with the same name; at most 799 lines per file; a row in `credits/<feature>.md` for every file under `public/`; British spelling. Numbers joined into shader text need a decimal point (`glslNumber`, `glslVector` and `glsl` do that): a whole number in a `smoothstep` turns the whole picture black. A shader never divides by something that can reach zero. Two shader blocks of the same mesh must not declare the same name.

## Landing

Nothing tests a pull request here, so test before you push: `npx tsc -p tsconfig.json && npm run build && npm test`, all green, plus a picture round with 0 shader errors that you have looked at yourself.

      gh issue create -R marginsystems/rainline --title "..." --body-file issue.md
      git push origin HEAD:refs/heads/claude/polish-<your part>
      gh pr create -R marginsystems/rainline --base main --head claude/polish-<your part> --title "..." --body-file pr.md      (the text says "Closes <issue URL>.")
      mergestorm stack adopt "marginsystems/rainline#<number>" --auto-land on --auto-patch off
      mergestorm stack watch <stack id>      (one plain command in the background, until MS-WATCH LANDED)

On `MS-WATCH ATTENTION` read `mergestorm pr "marginsystems/rainline#<number>"`, check each finding against the code, fix the real ones in ONE push, dismiss a wrong one with `mergestorm dismiss "marginsystems/rainline#<number>" --head <live sha> --finding <id> --reason "..." --evidence <link to the line>`, then watch again. When main has moved, merge `origin/main` into your branch. Never push to main. Do not deploy. At the end delete your temporary branch `claude/<your part>-look-on-github`.

GitHub's request limit is shared: no loops around `gh`, only `wait-run.sh`.
