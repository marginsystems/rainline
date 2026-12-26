# Checks kit

`POLISH.md`: the rules for several people polishing at the same time, each with their own files. `before/` holds pictures of the game as it is now.

Scripts that test, bake, film and measure Rainline on machines instead of a laptop. This branch is never merged. Pull requests in this repository have no checks of their own, so a full machine round belongs before every landing.

One round on a Mergestorm machine (types, build and all tests in about five minutes):

- Copy `machine-round.sh` into the worktree as `film/round.sh` and the `film` folder beside it, never commit them, then run `mergestorm run --wait 3000 --timeout 2400 -- "SHOTS=none bash film/round.sh"`.

Rounds on GitHub, for the few things that need a Mac's graphics card or Blender:

- `round.sh <name> <worktree> <shots.json> '"a,b", "c,d"' ["start,city"]`: a build and game pictures. `OPENING=1` adds the opening view in five sizes, `COST=1` compares the drawing cost with the live site, `CLIPS='"spin","jump","cabin"'` films short clips with sound, `MEM=1` measures graphics memory at phone size, `SPEED=1` times the first picture against the live site at 50 Mbit in three rounds, and the last argument counts scenery that changes in a single frame.
- `full.sh <name> <worktree> [test files]`: types, build and all tests (or only the named ones) of the committed head in one job, for the times when every Mergestorm machine is taken. It commits nothing and keeps nothing.
- `live.sh <name> <worktree> <absolute shots.json> <a,b,c>`: pictures of the live site in one job, for the look after a deploy (`shots/live.json`).
- `make.sh <name> <worktree> '<command>'`: one CAD and Blender build (build123d, Blender 4.4.3, node modules, a sky at /tmp/sky.hdr). It keeps `out/`.
- `bake.sh <name> <worktree> <shots.json> '"a,b", "c,d"'`: the light bake, a build, then game pictures.
- `shares.sh <name> <worktree> [shots.json]`: how long each part of a frame takes to draw, live against new. The times of single parts scatter by 30 ms and more on GitHub's Macs, so trust only `whole` and the exact draw and triangle counts (`measure/shares-diff.mjs`, `measure/shares-count.mjs`).
- `wait-run.sh <run id> <absolute folder>`: waits for a run and fetches its pictures.
- `shader-check.sh <run id>`: counts shader and graphics errors in the picture jobs. Run it after every round.
- `joblog.sh <run id> "<job name>"`: the log of a finished job.

Every round pushes the working tree, uncommitted edits included, to a temporary branch `claude/<name>-look-on-github` (or `-make-`, `-bake-`, `-full-`, `-live-`). Delete those branches afterwards.

Pictures: `film/stills.mjs` takes them at given seconds of a scripted lap, `film/film.mjs` films frame by frame with sound, `film/pops.mjs` counts what changes in a single frame, `film/still.mjs` takes the opening view, `film/mem.mjs` measures graphics memory at phone size.

Plain Node measurements in `measure/`, each with the worktree as its first argument: `ram.mjs` (three laps of ramming: shared area, spins, damage), `land.mjs` (drops onto a rival), `high.mjs` (cars leaving the ground), `signature.mjs` (whether the light bake still fits the scene), `corners.mjs <root> <out>` and `soups.mjs <root> <out>` (every triangle the bake sees, to compare two versions as sets), `resign.mjs` (writes the present fingerprint into `light.bin`: only after both sets proved equal), `inside.mjs` (cars set down inside each other), `landing.mjs` (the booster), `launch-same.mjs` (a fingerprint of the launch, to rename numbers safely), `rear-view.mjs <root> <out.ppm> <1|0> [car]` (a rival's rear drawn without a graphics card), `teeth.mjs` and `road-hulls.mjs` (what sticks out of an outline), `calls.mjs` (which lines are called out when), `tris.mjs` (triangles per car), `bare.mjs` and `bare-py.py <files>` (numbers without a name), `street-same.mjs` (a fingerprint of the street car tools), `loose-high.mjs` (whether rivals out of control stay on the road), `slam.mjs` (which hits wreck which car of the traffic, and how deep they go), `shading-same.mjs <root> <raw car.glb>` (what the shading transfer of the street cars misses), `parts.mjs` (material names in a car file), `ruin-cracks.mjs` (sky seen through the aqueduct), `heli-lean.mjs`, `snap.mjs`.

Newer parts:

- `round.sh` also takes `TRACE=<shot>` with `FROM=<frame>` (every graphics call of the last frames, `film/gltrace.mjs`), `POPSFILE=`, `COSTFILE=`, `CLIPSFILE=`, `TUNE=<folder>` (loose files laid over the worktree), `SCALE=` and `NOID=1`. It refuses shots without `sound=1`, which would never load.
- `film/pops.mjs` keeps both frames of every jump (artifacts `jumps-before` for the live site and `jumps-after` for the branch). `measure/two/bright.py` says how far the whole picture's brightness moved. Drives of 24 seconds or more are needed for faults on a timer: takes of 18 seconds never showed the lightning.
- A crash with `AppleParavirtCommandBuffer` is the test Mac's own graphics driver, not the game. The coast drive meets it at frame 214 on every version. Start it again, or use `TRACE`, whose other timing gets past it.
- `laps=3` in a shot's query starts inside a real lap. Without it, distances just before the line are negative and the start hill stands behind the finish.
- Films: `push-film.sh <worktree> <absolute shots.json> '"a", "b"'` records every shot on its own Mac, up to three takes each. `RAINLINE=<clone> push-cut.sh <run ids>` cuts the takes together after `cut/plan.json` (later runs win), and `cut/mix.py` lays music under the result. The music is not in this repository.
- `measure/two/`: plain Node measurements of the two-way course, run as `ROOT=<worktree> MODULES=<folder with node_modules> node --experimental-strip-types --no-warnings --import ./boot.mjs <script>.mjs`. `sink4.mjs` (does a fast car fall through a steep downhill), `slope.mjs` and `steep.mjs` (how steep the driven road is), `hill-test.mjs`, `leap.mjs` and `start-trace.mjs` (the hill at the start), `spring-trace.mjs` (wheel travel over it), `lead-time.mjs` and `reveal.mjs` (when a moving road is seen), `oncoming.mjs` (traffic near the fork).
