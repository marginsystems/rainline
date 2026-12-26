# Rainline

An arcade drifting game on Three.js, in TypeScript. It runs in the browser with no server. See [README.md](README.md) for how to run it and how the code is laid out.

## Code comments

Do not write comments in code. No block comments, no line comments, no JSDoc, no docstrings used as comments, no TODO notes. Do not replace a comment with a shorter one.

Agents read this source. Names, types, and tests carry the meaning. A comment that explains a change, a workaround, a tuning value, or a ticket belongs in the commit, the issue, or the PR.

Leave lint and type directives, shebangs, generated-file banners, and legal notices.

This applies to TypeScript, Python, GLSL, CSS, and shell. It does not apply to Markdown or user-facing copy. `test/rules.test.ts` enforces it.

## Types

Game code is TypeScript with `strict` on. Do not add `.js` files.

Give every state object and function a real type. Do not use `any`, `@ts-ignore`, or `@ts-expect-error`. Do not use the non-null `!`; check the value instead. Prefer a discriminated union over a string field plus optional fields. `test/rules.test.ts` enforces this.

Python in `blender/` has full type hints.

Run `npm run typecheck` and get zero errors before every PR.

## Tests

Name a test file exactly after the file it tests, in the same directory: `foo.ts` is tested by `foo.test.ts`. Run `npm test`; it takes a few seconds.

Everything in `sim/` is pure TypeScript with no Three.js and no DOM, so the driving rules are tested in Node. A change to how the car drives, how drifts score, or how laps count goes in `sim/` with a test, never in `src/`.

## Tuning values

Every tuning number lives in a named constant object at the top of its file (`CAR` in `sim/car.ts`, `CHASE` in `src/camera/chase-camera.ts`, `RENDER` in `src/render/stage.ts`, and so on). Do not put a bare number in the middle of a function.

## Motion

Every user-visible change in the HUD animates with spring motion: button presses, mode changes, panels, and text that appears or changes. Nothing may change from one frame to the next.

Use the springs in [src/ui-spring.ts](src/ui-spring.ts): the `--spring-snappy`, `--spring-smooth` and `--spring-bouncy` CSS easings with their `-ms` durations, `createSwapText` in `src/hud/swap-text.ts` for text that changes, or `stepSpring` for motion driven from code. Do not write ad-hoc CSS timings or cubic-bezier curves.

No thick or bright borders, outlines or focus rings, no pill-shaped radii, and small corner radii. Glass panels are clean and transparent.

## Rendering budget

The game targets 60 fps or better on an Apple Silicon MacBook at Retina resolution. The frame draws the scene three times (planar reflection, ambient occlusion normals, colour), so keep draw calls low:

- Repeated props are `InstancedMesh`. Track pieces are merged into one geometry per material.
- Flat overlays (decals, glows, skid marks) and particles are passed to `stage.hideFromAo` so they stay out of the ambient occlusion pass.
- Objects that should not appear in the wet road reflection go on `UNREFLECTED_LAYER`.
- The shadow map renders once per frame; do not turn `shadowMap.autoUpdate` back on.
- Lights that sit near the car or a wall are kept dim or set back, because a bright light at close range floods the bloom. The headlight beam on the road is a decal, not the spot lights.
- Anything costly is switched by the quality tiers. A new costly effect gets its own file in `src/render/quality/` that exports `tierSetting([ultra, high, medium, low, minimum])`, and the lower tiers turn it down or off. `src/render/quality.ts` holds only the tier names, pixel budgets and the Auto governor. The default is fixed Ultra; Auto is a choice in the graphics menu, judges a second by its median frame, and undoes a drop that bought no speed.
- The HUD uses no `backdrop-filter`, and its text updates at 30 Hz.

## Clean pixels

- Nothing drawn should be thinner than a pixel where the player sees it. `src/render/pixel-footprint.ts` has the shared formula; a new thin feature gets a test against it, or fades out before it goes sub-pixel (the skyline windows do this with `fwidth`).
- A shader never raises a possibly negative number to a power and never divides by something that can reach zero: wrap the base in `max(x, 0.0)`. One NaN or infinite pixel becomes a black square once bloom blurs it. `test/rules.test.ts` checks `pow`, and the bloom and lens passes drop non-finite pixels as a last line of defence.
- Keep highlights broad. A mirror-sharp clearcoat or puddle under a point light makes single-pixel sparks that flicker; the car and road keep a roughness floor. Only the lacquer of the paint goes below it, so that it mirrors the sky: `car-glint.ts` caps every direct highlight on it, and the curve of the body widens them.
- No light sits inside or right against a mesh it can light.

## Realistic look

The driving is arcade; the picture aims for a real wet night, not a cartoon.

- Ground, road, run-off and walls use scanned CC0 texture sets (colour, normal, roughness) through `src/world/surfaces.ts`. Kerbs keep their red and white paint stripes as the colour map over the scanned concrete normal and roughness maps. A new large surface gets a texture set, not a flat colour or a generated speckle.
- Colours stay neutral: no saturated neon on the track, sky or fog. Lamps are warm white or sodium.
- Image-based light comes from the night photo in `public/hdr/`, kept dim (`NIGHT.photoEnvironmentIntensity`); it is far brighter than the scene.
- Trees are a bark-textured trunk plus alpha-cut foliage cards with outward shading normals (`src/world/trees.ts`), not cones or blobs. Foliage stays out of the ambient occlusion pass and the road reflection.
- Towers show glass panes, mixed office and home lighting and a street glow at the base; no coloured neon trim.
- The car is a plain late-1980s sports coupe, not a supercar: cream solid paint with a modest clearcoat, black rubbing strips and lower trim, raised pop-up headlamps, silver multi-spoke alloys and a thin brushed belt moulding. Only its lamps glow: no emissive trim and no underglow.
- The lens pass applies the grade (`GRADE` in `src/render/lens-pass.ts`): lower saturation and fine film grain. It also draws the raindrops on the lens (`LENS_DROPLETS`), which follow the rain strength.

## Tracks

A track is a venue: a layout in `sim/track.ts` plus a builder that returns a `Venue` (`src/world/venue.ts`) with its sky, road, scenery and a per-frame `update`. `VENUES` lists them; the lobby picker stores the choice and reloads the page behind a fade.

- The coast highway is built in `src/world/coast/`. `plan.ts` is plain code with tests: which stretch of the lap is coast, tunnel or bridge, how sheltered a point is, and the hill, shore and cable profiles. Geometry is extruded along the track with `ribbon` and placed with `boxes`.
- The road surface is the reflection plane, so it stays at height zero on every track that reflects. Anything below it (sea, shore) goes on `UNREFLECTED_LAYER`. A track with `relief` (Mirage Coast) may leave height zero on a ramp or a bridge; its venue moves the reflection plane there while the car is on it. Its dry daylight road also climbs and falls (`roadLift` in `sim/mirage/course.ts`): the road mirror is off there, and the wet night city stays level. Every piece of scenery stands on that road through `place.ts`, which adds `roadLift`, so give heights measured from the road. The climb is part of the surface the car drives on; the driving constants do not change for it.
- Mirage Coast is built in `src/world/mirage/`. What the world looks like is a pure function of how far round the lap the car is: `sim/mirage/world.ts` holds each change as a front that runs ahead of the car, and `tiles.ts` turns a phase into a pose. Do not start a change from a timer or keep state for it, or a reset puts the car in the wrong world. The one exception is the hill in front of the grid (`sim/mirage/hump.ts`): it rises with the countdown, and every reset sets its clock again from the car's distance (`settleHump`). Its light is baked per vertex and per instance (`baked.ts`), so mark a new lit mesh with `takesLight` and bake again.
- The landmarks of the Mirage Coast (helicopter, tracking dish, port, rocket, aqueduct, launch-day signs, fishing fleet) are one maker each, listed in `src/world/mirage/landmarks.ts`. They are moving things, not changes of the world: a place on the lap starts them, then they run in real seconds. When the car's station or lap jumps, build their state again from the station (`stepLaunch` in `launch-plan.ts`) and test it, so a reset cannot leave them wrong.
- Nothing in the scenery switches from one frame to the next. Repeated props go through `herd.ts`, which swaps their detail levels with the dithered cross-fade in `crossfade.ts`; anything that loads late fades in.
- Cars touch exactly at their outline. `node tools/hulls.ts` measures every car model and writes `sim/world/hulls.ts`, so run it after changing one. `sim/world/car-contact.ts` is the one solver for the player, the rivals and the traffic. A rival is packed by `tools/rival.ts` from its file in `tools/rivals/`.
- Mirage Coast is futuristic but real: concrete, steel, tarmac and warm lamps. No neon outlines, no purple, no glowing grids.
- Colour comes from the look, not from dulling the scene. `src/render/world-grade.ts` grades after tone mapping, and a sky hands it a look: `src/world/mirage/looks.ts` has one per world and blends them by where the car is. Judge a change to a light or a material with the look on.
- `Venue.update` returns shelter from 0 to 1. Inside a tunnel the sky dims its lights, fog and exposure with it and the rain stops; do not add a second way to darken a tunnel.
- Beaver Run uses the coast venue and the vehicle interactions in `sim/traffic.ts`. A hit vehicle becomes a box rigid body (`sim/body.ts`) that can tumble over the guardrail, collide with traffic, or become a wreck that traffic brakes for. `src/world/traffic-view.ts` interpolates vehicle poses along `frameAlong`. Traffic uses instanced models of fictional makes: our own four cars (`src/world/street-car.ts`, with a near and a far version in one file) and CC-BY ones with opaque tinted glass. `src/world/rider.ts` animates the CC-BY motorcycle using its `fork`, `wheel-front` and `wheel-back` nodes. The scene renders vehicles and scenery only.
- Thin things seen far away (power lines, bridge hangers, cables and rails) are `thinLines` from `src/world/coast/thin-line.ts`: they keep at least a pixel of width on screen and fade by coverage, so they do not shimmer.

## Assets

This repository is open source. Only commit files that may be redistributed: CC0, CC BY 4.0 with credit, or own work. Every file under `public/` has a row in [ASSETS.md](ASSETS.md) or in a `credits/<feature>.md` file with its source and licence, and `test/assets.test.ts` checks it. Never use a real car brand, logo or livery.

Splice sounds live in the private `marginsystems/rainline-assets` repository. The game reads the manifest in the git-ignored `public/local/` folder (`src/local-assets.ts`). Every private sound has a CC0 stand-in of the same name in `public/audio/`. Portal builds (`npm run build:portal`) leave `public/local/` out.

The car is generated: `npm run car` runs `blender/build_car.py` in headless Blender and writes `public/models/car.glb`. Change the script, not the GLB. The game finds parts by name (`Body`, `WheelFL`, `WheelFR`, `WheelRL`, `WheelRR`, each wheel's `_Spin` child, the `ExhaustL` and `ExhaustR` empties) and materials by name (`Headlight`, `Taillight`, `Accent`), so keep those names. The build also writes `public/models/car.features.json`, the thinnest width of every thin part, and refuses to build one under 12 mm; `src/world/car-features.test.ts` checks that list against the pixel size at the chase camera.

Sounds load by fixed base name (the list is in `src/audio/sounds.ts`): first `public/local/audio/` when the manifest names it, then `public/audio/`, then `public/audio/fallback/`. A missing file is skipped, so a new sound is a new name in that list plus a CC0 file, and a row in ASSETS.md.

Asset URLs are relative (`models/car.glb`, not `/models/car.glb`) so the build runs from any folder, as portals serve it.

The build packs the models and data files Mirage Coast loads (`tools/parcels.ts`); the files in `public/` stay as the tools wrote them. Load a model with `loadModel` (`src/render/models.ts`) and a data file with `fetchParcel` (`src/render/parcel.ts`): both read the packed and the plain file. A new model or data file for the coast goes on the list in `PARCELS`. Phones and tablets load half-size copies (a computer always loads the full pictures, whatever its memory) that the build writes to `small/` (`tools/small-pictures.ts`; the rule is in `src/render/small-pictures.ts`). Load a picture with `fillTexture` or `fillLater` (`src/render/pictures.ts`), which pick the right copy, and never write a picture's pixel size into a shader: use `textureSize`.

## Running things

Do not start a dev server, a browser, or anything that can play sound unless the person asked for it in that session. Verify with `npm run typecheck`, `npm test` and `npm run build`.

## Pull requests

Never push to `main`. Every change goes on a branch and lands through a pull request. One feature per PR.

## Avoiding merge conflicts

Many PRs are open at once. A PR must not append to a shared list that every other PR also appends to.

- New Malibu scenery is one builder file in `src/world/open-world/` plus one file in `src/world/open-world/scenery/` that exports `scenery: Scenery` (`scenery-piece.ts`). `scenery-list.ts` finds it with `import.meta.glob`. Do not edit `venue.ts` to add a prop. Per-frame work goes in the piece's `update`, AO-free overlays in its `overlays`.
- Credits for new files under `public/` go in a new `credits/<feature>.md`, not in `ASSETS.md`.
- A new quality setting is a new file in `src/render/quality/`, read where it is used. Do not add fields to `QualityTier` or the rows of `QUALITY_TIERS`.
- If the same file keeps conflicting, split it so each PR adds a file instead of editing a shared one.

## Files and shell

Never run `rm -r` or `rm -rf`, and never run `rm` on a path built from a shell variable. Write temporary files into a fresh, uniquely named folder and leave them there.
