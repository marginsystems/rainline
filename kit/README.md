# Checks kit

Scripts that test, bake, film and measure Rainline on machines instead of a laptop. This branch is never merged. Pull requests in this repository have no checks of their own, so a full machine round belongs before every landing.

One round on a Mergestorm machine (types, build and all tests in about five minutes):

- Copy `machine-round.sh` into the worktree as `film/round.sh` and the `film` folder beside it, never commit them, then run `mergestorm run --wait 3000 --timeout 2400 -- "SHOTS=none bash film/round.sh"`.

Rounds on GitHub, for the few things that need a Mac's graphics card or Blender:

- `round.sh <name> <worktree> <shots.json> '"a,b", "c,d"' ["start,city"]`: a build and game pictures. `OPENING=1` adds the opening view in five sizes, `COST=1` compares the drawing cost with the live site, `CLIPS='"spin","jump","cabin"'` films short clips with sound, and the last argument counts scenery that changes in a single frame.
- `make.sh <name> <worktree> '<command>'`: one CAD and Blender build (build123d, Blender 4.4.3, node modules, a sky at /tmp/sky.hdr). It keeps `out/`.
- `bake.sh <name> <worktree> <shots.json> '"a,b", "c,d"'`: the light bake, a build, then game pictures.
- `shares.sh <name> <worktree> [shots.json]`: how long each part of a frame takes to draw.
- `wait-run.sh <run id> <folder>`: waits for a run and fetches everything it made.

Every round pushes the working tree, uncommitted edits included, to a temporary branch `claude/<name>-look-on-github` (or `-make-`, `-bake-`). Delete those branches afterwards.

Pictures: `film/stills.mjs` takes them at given seconds of a scripted lap, `film/film.mjs` films frame by frame with sound, `film/pops.mjs` counts what changes in a single frame, `film/still.mjs` takes the opening view, `film/mem.mjs` measures graphics memory at phone size.

Plain Node measurements in `measure/`, each with the worktree as its first argument: `ram.mjs` (three laps of ramming: shared area, spins, damage), `land.mjs` (drops onto a rival), `high.mjs` (cars leaving the ground), `signature.mjs` (whether the light bake still fits the scene), `parts.mjs` (material names in a car file), `ruin-cracks.mjs` (sky seen through the aqueduct), `heli-lean.mjs`, `snap.mjs`.
