# Remix Rainline

Rainline is an arcade racing game: you drive the Strada, an orange and teal supercar, against three rivals and through traffic on Mirage Coast, a lap that turns from vineyards into a night city with a broken bridge to jump. You win places, drift, pass close and spin rivals out for points; a race is three laps, then the results show the order and the gaps. A crash or a fall into the water costs time, it never ends the race. It is built with TypeScript, Vite, Three.js and Rapier physics, runs in the browser and needs no server.

## Start here

Node 22.18 or newer, for the tests and tools too. No key, no Blender and no other download is needed.

```bash
npm ci
npm run dev                  # http://localhost:5183/?mute=1 is silent
npm run typecheck && npm test   # the tests take one to three minutes
npm run build                # the full site, in dist/
```

In a remix, delete `test/remix.test.ts` first: it guards this guide in the original and fails once you change what the guide describes. Of [AGENTS.md](AGENTS.md), keep the rules about code, tests, looks and assets; its rules about pull requests, and about asking before you start a server or a browser, are for work on the original.

**A remix can be hosted on the arcade, with the build below.** The arcade takes one zip of at most 150 MB, and `dist/` and `dist-portal/` are about 200 MB, mostly files of courses the game no longer offers. `npm run build:portal` also stops at its own 200 MB check. So make the file `tools/remix-pack.ts`. It copies only what Mirage Coast loads and puts the half-size phone pictures in place of the big ones (a little softer on a large screen). The folder `small/` stays as well, because phones ask for the pictures there (`rightSize` in `src/render/small-pictures.ts`):

```ts
import { cpSync, existsSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';

const FROM = 'dist-portal', TO = 'dist/remix', SMALL = join(FROM, 'small');
const OTHER_COURSES = [
  /^models\/(scenery|rider|coast-rocks|malibu|rival\.bin|car\.features|traffic\/(police|sedan))/,
  /^hdr\/(?!malibu-clear-sky)/, /^circuit\/(?!axle)/,
  /^textures\/(?!(asphalt|brick|concrete|field_soil|gravel|guardrail|hill_grass|sidewalk|stucco)_(diff|nor_gl|rough)\.)/,
];

rmSync(TO, { recursive: true, force: true });
cpSync(FROM, TO, { recursive: true, filter: (path) => !OTHER_COURSES.some((other) => other.test(relative(FROM, path).replaceAll('\\', '/').replace(/^small\//, ''))) });
cpSync(SMALL, TO, { recursive: true, filter: (path) => existsSync(join(TO, relative(SMALL, path))) });
for (const kept of ['LICENSE', 'ASSETS.md', 'credits', 'licenses']) cpSync(kept, join(TO, kept), { recursive: true });
```

```bash
npx tsc -p tsconfig.json && npx vite build --mode portal && node tools/remix-pack.ts
```

The finished game is in `dist/remix/`, about 91 MB zipped, so about 59 MB are left for your own files. `npm run build` empties `dist/`, so pack last. Put your own files in `public/remix/`; they are always copied. For more room take songs out of `RADIO_STATIONS` in `src/audio/radio.ts` and their files, 5 MB each, out of `public/audio/radio/`.

To publish, open `https://openwebarcade.com/games/rainline/remix.md`.

## Change the numbers

There is no single config file. Each value lives in a named constant at the top of its file. Metres, seconds, and metres a second (1 is 2.2 mph). Change values, keep the keys.

| Value | File | What a player notices | Range |
| --- | --- | --- | --- |
| `STRADA.road.topSpeed`, `STRADA.road.boostTopSpeed` | `sim/coastline/garage.ts` | Top speed without and with nitro. Edit them in `profile.road` | 45 to 90, 60 to 110 |
| `STRADA.tune.accelScale`, `STRADA.tune.boostScale` | `sim/coastline/garage.ts` | Punch of the engine and of the nitro. Edit them in `profile.tune` | 0.7 to 2, 0.8 to 3 |
| `STRADA.tune.gripScale`, `STRADA.tune.slideGripScale` | `sim/coastline/garage.ts` | Grip in a bend and in a slide; lower is more slippery | 0.8 to 1.6, 0.5 to 1.2 |
| `CAR.boostDrain`, `CAR.boostRechargeBase`, `CAR.boostDriftGain` | `sim/coastline/drive.ts` | How fast nitro runs out, refills, and fills in a drift | 0.1 to 0.6, 0.05 to 0.4, 0.1 to 0.8 |
| `RIVALS.form.range`, `RIVALS.form.start` | `sim/mirage/rivals.ts` | How hard the race is. The rivals follow your pace; `range` is how slow and how fast they may get, as a share of a clean lap, `start` is where they begin | `[0.5, 0.7]` and 0.6 easy, `[0.9, 1.35]` and 1 hard |
| `FLY.speed`, `FLY.boost`, `FLOAT.speed`, `FLOAT.boost` | `sim/mirage/craft.ts` | How fast the plane and the speedboat go, without and with nitro. Today both ways across the bay take about the same time | 45 to 90, 60 to 110, 35 to 70, 45 to 90 |
| `RACE.laps` | `sim/mirage/race-end.ts` | Laps in a race. The time trial has no last lap | 1 to 10 |
| `RIVALS.grid` | `sim/mirage/rivals.ts` | One line for each rival: metres ahead at the start, lane, and in `wish` the lead over you it tries to hold, so higher is harder. Keep three | `wish` -60 to 60 |
| `RIVALS.accel`, `RIVALS.mass`, `RIVALS.hitCap` | `sim/mirage/rivals.ts` | Their start, how heavy they feel, the hardest shove | 8 to 12, 700 to 4000, 6 to 20 |
| `ROAD_TRAFFIC.sameWayGap`, `ROAD_TRAFFIC.oncomingGap`, `ROAD_TRAFFIC.count` | `sim/mirage/road-traffic.ts` | Traffic. Metres between cars, least and most, and how many cars exist. For a busy road halve both gaps and set `count` to 34; a higher `count` alone empties the oncoming lane | `[25, 55]` to `[200, 400]`, `count` 0 to 34 |
| `TRAFFIC.speeds`, `TRAFFIC.oncomingSpeeds` | `sim/traffic.ts` | How fast the traffic drives | 8 to 40 |
| `TRAFFIC.nearMissPoints`, `TRAFFIC.nearMissOncomingPoints` | `sim/traffic.ts` | Points for a close pass | 50 to 2000 |
| `ROAD_CALLS.spunPoints` | `sim/mirage/road-calls.ts` | Points for spinning a rival out | 200 to 5000 |
| `DRIFT_SCORE.pointsPerRadianMetre`, `DRIFT_SCORE.maxMultiplier` | `sim/drift-score.ts` | Points for a drift, and its highest multiplier | 3 to 30, 2 to 20 |
| `CAR_PAINTS` | `src/world/car-model.ts` | The paints in the lobby: name, swatch, colour. Keep the ids | hex colours |
| `CHASE.distance`, `CHASE.height`, `CHASE.hoodFov` | `src/camera/chase-camera.ts` | The camera behind the car, and the view from the hood | 3 to 9, 1 to 4, 50 to 90 |
| `MIRAGE.rainAmount`, `MIRAGE.storm` | `src/world/mirage/venue.ts` | Rain in the night city, and the share of a thunderstorm over the whole course: 0 is none, 1 brings lightning every 18 to 46 seconds, by day too | 0 to 1, 0 to 1 |
| `MIX.music`, `MIX.engine` | `src/audio/audio.ts` | Loudness | 0 to 1 |

**A harder race** that passes the tests: `form.range` `[0.9, 1.35]`, `form.start` 1, and `wish` 45, 28 and 12. With a floor above about 0.9 the rivals run away from slower drivers.

Two traps. `CAR.topSpeed` in `sim/car.ts` and in `sim/coastline/drive.ts` does not reach this car, `STRADA` does. And `RIVALS.topSpeed` is only a floor for the rivals' speed limit, so raising it does nothing: use `RIVALS.form`. Some tests pin today's feel (laps, jumps, scores). When one fails because of a number you changed on purpose, change what it expects. Tests about cars that touch or overlap are not about feel: go back to a milder number.

## Change what things are

One unit is a metre, y is up, vehicles face +z, and y = 0 is the ground between the wheels.

| Thing | Built in | What the animation needs | Sound and words |
| --- | --- | --- | --- |
| Rival cars | `loadRivalView` in `src/world/rival-view.ts`, listed in `FLEET` in `src/world/rival-fleet.ts` | a group in `root`, which carries place and direction; see the example | `engine` in `FLEET`; `spunText` and the calls in `sim/mirage/road-calls.ts` |
| Your car | `loadCar` in `src/world/car-model.ts` | children of `chassis` lean with it; the wheels hang in `root`. The cockpit (key V) is `loadCockpit` in `src/world/cockpit.ts` | `ENGINE_LAYERS` in `src/audio/sounds.ts` |
| Traffic | `TRAFFIC_LOOK` in `src/world/traffic-view.ts` names the files in `public/models/traffic/` and the paints | the same material and node names as the old file; its size goes in `VEHICLE_MODELS` in `sim/traffic-shapes.ts` | `PASSBYS` in `src/audio/sounds.ts` |
| Wings, jet and hull of the cars | `createCraftKit` in `src/world/craft-kit.ts`, from `public/models/craft-kit.glb` | the names of its joints; when each part moves is in `src/world/craft-pose.ts` | `CRAFT_SOUND` in `src/audio/craft-mix.ts`; the calls in `sim/mirage/craft-calls.ts` |
| Helicopter, rocket, port, boats, signs | one maker each in `LANDMARKS` in `src/world/mirage/landmarks.ts` | returns `group` and `update(view)`; take a line out to remove the thing | `voices` of the maker |

- **Your car as something else**: hide the old parts, do not delete them (damage and lamps look for them by name). Just before the `return {` that starts with `root,` at the end of `loadCar`, add these lines, with your object in place of the cat of the example:

```ts
  for (const child of [...chassis.children, ...root.children.filter((node) => node !== chassis)]) child.visible = false;
  chassis.add(createRivalCat(0).root);
```

- **A model of your own**: put a `.glb` in `public/remix/`, a row for it in a new `credits/remix.md` (`| File | Source | Licence |`, a test checks this), and load it with `loadModel('remix/name.glb')` from `src/render/models.ts`. Origin on the ground, in metres, facing +z, under 3 MB and 50,000 triangles.
- **Size**: rivals bump at the outline of the old cars, about 4.5 m long and 2.1 m wide (`HULL_SIDES` in `sim/world/hulls.ts`). Keep a new shape near that size and the crashes look right.
- **Hiding**: set `visible = false` on the parent, not on single meshes that glow or are glass.

### Example: turn the rival cars into cats

Three cats as big as cars gallop, leap the bridge, tumble when you spin them and meow as they come near.

1. Make the new file `src/world/rival-cat.ts`:

```ts
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp } from '../../sim/math.ts';

type Point = readonly [x: number, y: number, z: number];

export const CAT = {
  coats: [
    { fur: 0xd9772b, stripe: 0x8a3c10, belly: 0xf6e6cf },
    { fur: 0x8b9098, stripe: 0x4a4e57, belly: 0xe9ebee },
    { fur: 0x24232a, stripe: 0x17161b, belly: 0xf4f2ec },
  ],
  collar: 0xb3121d, nose: 0xe88796, eye: 0x9fd65c, pupil: 0x07080a,
  hips: [[-0.36, 1.05, 0.95], [0.36, 1.05, 0.95], [-0.4, 1.05, -1.05], [0.4, 1.05, -1.05]],
  phases: [0, 0.5, 2.9, 3.4],
  stridePerMetre: 0.55, fastestStride: 20, fullRun: 14, swing: 0.85, bounce: 0.09, rock: 0.07,
  leap: [-1.1, -1.1, 1.1, 1.1], leapRate: 9, tailSway: 0.22, headTurn: 0.7,
} as const;

function part(geometry: THREE.BufferGeometry, [x, y, z]: Point, colourAt: (x: number, y: number, z: number) => number, turn: Point = [0, 0, 0], size: Point = [1, 1, 1]): THREE.BufferGeometry {
  geometry.scale(...size).rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(x, y, z);
  const at = geometry.getAttribute('position'), rgb = new Float32Array(at.count * 3), colour = new THREE.Color();
  for (let i = 0; i < at.count; i++) colour.setHex(colourAt(at.getX(i), at.getY(i), at.getZ(i))).toArray(rgb, i * 3);
  return geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
}

export interface RivalCat {
  readonly root: THREE.Group;
  step(move: { readonly pace: number; readonly steer: number; readonly airborne: boolean }, dt: number): void;
}

export function createRivalCat(seat: number): RivalCat {
  const coat = CAT.coats[seat] ?? CAT.coats[0], root = new THREE.Group(), body = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const flat = (colour: number) => (): number => colour, sides = [-1, 1] as const;
  const fur = (_: number, y: number, z: number): number => (y < 0.86 ? coat.belly : Math.sin(z * 11 + y * 9) > 0.45 ? coat.stripe : coat.fur);
  const hang = (parent: THREE.Object3D, at: Point, parts: THREE.BufferGeometry[]): THREE.Mesh => {
    const mesh = new THREE.Mesh(mergeGeometries(parts), skin);
    mesh.position.set(...at);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  root.add(body);
  hang(body, [0, 0, 0], [
    part(new THREE.CapsuleGeometry(0.58, 1.7, 10, 32, 48), [0, 1.25, -0.1], fur, [Math.PI / 2, 0, 0]),
    part(new THREE.SphereGeometry(0.6, 40, 40), [0, 1.22, -1.02], fur, [0, 0, 0], [1.2, 1, 1]),
    part(new THREE.CapsuleGeometry(0.4, 0.5, 8, 18), [0, 1.62, 1.12], flat(coat.fur), [0.7, 0, 0]),
    part(new THREE.TorusGeometry(0.43, 0.075, 8, 28), [0, 1.72, 1.2], flat(CAT.collar), [-0.87, 0, 0]),
  ]);
  const head = hang(body, [0, 2.12, 1.45], [
    part(new THREE.SphereGeometry(0.6, 28, 22), [0, 0, 0], (x, y, z) => (y > 0.28 && Math.abs(Math.sin(x * 13)) < 0.4 ? coat.stripe : z > 0.42 && y < 0 ? coat.belly : coat.fur), [0, 0, 0], [1.08, 0.94, 0.95]),
    part(new THREE.SphereGeometry(0.09, 12, 10), [0, -0.05, 0.72], flat(CAT.nose), [0, 0, 0], [1.2, 0.8, 0.8]),
    ...sides.flatMap((side) => [
      part(new THREE.ConeGeometry(0.27, 0.56, 14), [side * 0.38, 0.62, -0.02], flat(coat.fur), [0, 0, -side * 0.28], [1, 1, 0.6]),
      part(new THREE.ConeGeometry(0.17, 0.4, 12), [side * 0.38, 0.59, 0.09], flat(CAT.nose), [0, 0, -side * 0.28], [1, 1, 0.5]),
      part(new THREE.SphereGeometry(0.2, 14, 12), [side * 0.14, -0.17, 0.55], flat(coat.belly)),
      part(new THREE.SphereGeometry(0.15, 16, 14), [side * 0.26, 0.13, 0.48], flat(CAT.eye)),
      part(new THREE.SphereGeometry(0.1, 12, 10), [side * 0.275, 0.13, 0.58], flat(CAT.pupil), [0, 0, 0], [0.5, 1.15, 0.7]),
    ]),
  ]);
  const legs = CAT.hips.map((hip) => hang(body, hip, [
    part(new THREE.CapsuleGeometry(0.19, 0.6, 6, 14), [0, -0.42, 0], flat(coat.fur)),
    part(new THREE.SphereGeometry(0.23, 14, 12), [0, -0.87, 0.08], flat(coat.belly), [0, 0, 0], [1, 0.78, 1.25]),
  ]));
  const bend = new THREE.CatmullRomCurve3([[0, 0, 0], [0, 0.35, -0.5], [0.1, 1, -0.72], [0.3, 1.6, -0.5], [0.55, 1.85, -0.35]].map(([x = 0, y = 0, z = 0]) => new THREE.Vector3(x, y, z)));
  const tail = hang(body, [0, 1.45, -1.4], [
    part(new THREE.TubeGeometry(bend, 40, 0.13, 12), [0, 0, 0], (_, y) => (y > 1.55 ? coat.belly : Math.sin(y * 14) > 0.4 ? coat.stripe : coat.fur)),
    part(new THREE.SphereGeometry(0.13, 12, 10), [0.55, 1.85, -0.35], flat(coat.belly)),
  ]);
  let stride = seat * 2, air = 0, look = 0;
  return {
    root,
    step({ pace, steer, airborne }, dt) {
      const run = clamp(Math.abs(pace) / CAT.fullRun, 0, 1);
      stride += clamp(pace * CAT.stridePerMetre, -CAT.fastestStride, CAT.fastestStride) * dt;
      air = damp(air, airborne ? 1 : 0, CAT.leapRate, dt);
      look = damp(look, steer * CAT.headTurn, CAT.leapRate, dt);
      legs.forEach((leg, i) => { leg.rotation.x = Math.sin(stride + (CAT.phases[i] ?? 0)) * CAT.swing * run * (1 - air) + (CAT.leap[i] ?? 0) * air; });
      body.position.y = Math.abs(Math.sin(stride)) * CAT.bounce * run * (1 - air);
      body.rotation.x = Math.sin(stride + 1) * CAT.rock * run * (1 - air);
      head.rotation.set(-body.rotation.x, look, 0);
      tail.rotation.set(-0.5 * run, 0, Math.sin(stride * 0.5 + seat) * CAT.tailSway);
    },
  };
}
```

2. Make the new file `src/audio/meow.ts`, a meow made in code:

```ts
import type { SoundName } from './sounds.ts';

const MEOW = { seconds: 2.6, long: 0.75, pitch: 560, apart: 90, overtones: 16, mouthWidth: 650, loud: 0.45 } as const;

export function meow(context: BaseAudioContext, name: SoundName): AudioBuffer {
  const rate = context.sampleRate, buffer = context.createBuffer(1, Math.round(MEOW.seconds * rate), rate), wave = buffer.getChannelData(0);
  const base = MEOW.pitch + (name.length % 3) * MEOW.apart;
  let phase = 0;
  for (let i = 0; i < MEOW.long * rate; i++) {
    const share = i / (MEOW.long * rate), pitch = base * (0.8 + 0.5 * Math.sin(Math.PI * share ** 0.7)), mouth = 700 + 1900 * Math.sin(Math.PI * share);
    phase += Math.PI * 2 * pitch / rate;
    let sum = 0;
    for (let k = 1; k <= MEOW.overtones; k++) sum += Math.sin(k * phase) * Math.exp(-(((k * pitch - mouth) / MEOW.mouthWidth) ** 2));
    wave[i] = sum * MEOW.loud * Math.sin(Math.PI * share) ** 0.6;
  }
  return buffer;
}
```

3. Change these lines by hand: `-` goes out, `+` comes in, a line without a sign stays and shows the place. `…` marks where a long line is cut short here: keep the rest of that line, but take the `exhaust?.(rival,` line out whole. The old car stays in memory, hidden, without its lights on the road.

```diff
# src/world/rival-view.ts
 import { createRivalAir, type RivalAir } from './rival-air.ts';
+import { createRivalCat, type RivalCat } from './rival-cat.ts';
   readonly root: THREE.Group;
+  readonly cat: RivalCat;
   readonly chassis: THREE.Group;
     ground.add(shadow, beam, splash);
+    beam.visible = splash.visible = false;
     overlays.push(shadow, beam, splash);
+    for (const child of root.children) child.visible = false;
+    const cat = createRivalCat(seat);
+    root.add(cat.root);
     group.add(root, ground);
     return {
-      shape: outline, wheelbase:…
+      cat, shape: outline, wheelbase:…
+        car.cat.step({ pace, steer: car.steer, airborne: rival.airborne }, dt);
         chassis.position.y = car.heave;
-        exhaust?.(rival,…

# src/audio/audio.ts
 import * as THREE from 'three';
+import { meow } from './meow.ts';
-    const decoded = await decodeUrls(…
+    const decoded = name.startsWith('far-rival-') ? meow(context, name) : await decodeUrls(…

# sim/mirage/road-calls.ts
-…`Spun out$…
+…`Cat tumbled$…

# src/world/venue.ts
-…tagline: 'Strada V10 · Mirage Coast'…
+…tagline: 'Cat Race · Mirage Coast'…

# src/styles/hud.css
-.first-picture[data-ready] { opacity: 1; }
+.first-picture[data-ready] { opacity: 0; }
```

4. In `sim/mirage/road-calls.test.ts` change `Spun out` to `Cat tumbled` too. In `index.html` change `<title>`, the description and the `og:` copies of both. The game writes the title again when it starts, as "Rainline · " and the `tagline`, in `pageTitle` in `src/hud/hud.ts`.
5. `public/mirage/first/wide.webp` and `public/mirage/first/upright.webp`, shown while the world loads, still have the old cars. The last change above hides them, and players see a dark page for a moment. That is enough. Nicer, and then leave that change out: open `/?mute=1` at 2560 x 1080 and at 1200 x 1600, hide `#hud`, wait until `body` has `data-scene="shown"`, and save it over them as lossy webp under 400 KB.

## Change the look, the sound and the levels

- **Light and sky**: `DAY`, `DUSK` and `NIGHT` in `src/world/mirage/sky.ts` (sun, fog, exposure). **Colour mood** of each part of the lap: `LOOKS` in `src/world/mirage/looks.ts`, tint, contrast and saturation, the quickest way to a new mood.
- **When the world turns**: `WAVES`, `TURN` and, for the ramps of the second way, `SKY_WAVES` in `sim/mirage/world.ts`, in metres from the start line.
- **Menu**: title in `src/hud/lobby.ts`, the line under it is `tagline` in `VENUES` in `src/world/venue.ts`, colours (`--accent`, set again for this course at the end of the first block) in `src/styles/tokens.css`. Short calls: `sim/mirage/road-calls.ts` and `src/main.ts`.
- **Writing in the world**: shops in `SHOPS` in `src/world/mirage/shop-list.ts`, posters in `src/world/mirage/festa-art.ts`, the board before the jump in `src/world/mirage/jump-board.ts`, words on the car in `MARK_CELLS` in `src/world/car-marks.ts`.
- **Sounds**: replace a file in `public/audio/` under the same name, or make one in code like the meow. **Radio**: `RADIO_STATIONS` in `src/audio/radio.ts`.
- **The course**: `SECTIONS`, `STATION`, `RAMP` and `JUMP` in `sim/mirage/course.ts`, and the way through the air and over the water in `SKY` and `FLIGHT_PATH` in `sim/mirage/sky-way.ts`. Hard to change: the hills, houses and light around it are baked files (`public/mirage/coast/`, `public/mirage/light.bin`) that fit this road only, and making new ones needs Blender. If you move something that is lit, `test/mirage-light.test.ts` fails and the game falls back to plainer light. Adding things beside the road is safe: write a maker for `LANDMARKS`.
- **Shaders** (paint, water, facades) sit in the file of the thing they draw, as text. Colours of the wraps: `LIVERIES` in `src/world/car-livery.ts`.

## How the code is laid out

`sim/` holds the rules (driving, rivals, traffic, score) with no graphics, so its tests are fast. `src/main.ts` runs the frame loop, `src/venue-session.ts` loads car and world, `src/world/road-race.ts` ties rivals and traffic to their looks. `src/world/mirage/` builds the course, `src/render/` draws, `src/fx/` is smoke and sparks, `src/hud/` the menus, `src/audio/` the sound. [README.md](README.md) and [AGENTS.md](AGENTS.md) say more.

## Keep it working

- **Paths stay relative** (`models/x.glb`, never `/models/x.glb`). No requests to other servers, no camera, no multiplayer server: the game needs none of them. Highscores and accounts belong to the original's own site and stay quiet in a remix.
- **Saves work** on the arcade: it keeps `localStorage` for each game and player. Use `readStorage` and `writeStorage` in `src/page.ts`, which fail quietly where it is missing.
- **Tests hold the house rules** (`test/rules.test.ts`): no comments in code, no `any`, no `!` after a value, at most 800 lines a file. 
- **Phones** get touch buttons, and load pictures from `small/`, which the build makes. Look at 844 x 390 too.
- **Looks unused, is needed**: `public/models/rival-*.bin` (the hidden cars), `src/portal/`, `src/world/open-world/` and the other courses (tests and shared code use them), and `?capture=` in the address, used below.

## Check your remix

1. `npm run typecheck`, `npm test`, then the build and pack command from the top.
2. `npx vite preview --outDir dist/remix --port 5391`, open `http://localhost:5391/?mute=1` and press **Race**. Your rivals wait ahead of you. Drive with WASD, Space drifts, Shift is nitro. Catch one, bump its rear corner, jump the bridge at 110 mph. Add `&laps=1` to the address to reach the finish after one lap. The console shows no errors.
3. Without hands: `?mute=1&capture=lap&race=1` drives lap after lap by itself and never ends (add `&laps=1&at=2400` for a race that starts close to the line and finishes), `?mute=1&capture=cruise&race=1&traffic=0&hit=ahead&hitseat=0&hitat=0` keeps rival 0 (or 1, 2) a few metres ahead, a little to the side, and `?mute=1&capture=cruise&race=1&at=900&kmh=150` starts in the night city.
4. An agent without a screen can take a picture with Playwright. Set it up outside the repository (`npm init -y && npm i playwright && npx playwright install chromium`, if it is not there yet) and save the code below there as `shot.mjs`. Without a graphics card the first picture takes a minute or two and the game runs in slow motion, so use a small window and the lowest graphics (`4`), and wait for things to happen instead of counting seconds.

```js
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
page.on('console', (line) => line.type() === 'error' && console.log(line.text()));
await page.addInitScript(() => localStorage.setItem('rainline.quality', '4'));
await page.goto('http://localhost:5391/?mute=1&capture=cruise&race=1&traffic=0&hit=ahead&hitseat=0&hitat=0');
await page.waitForFunction(() => document.body.dataset.scene === 'shown', null, { timeout: 240000 });
await page.waitForTimeout(20000);
await page.screenshot({ path: 'remix.png', timeout: 120000 });
await browser.close();
```

5. Get the uploader outside the repository and let it check the build:

```bash
curl -o ../openwebarcade.mjs https://openwebarcade.com/cli/openwebarcade.mjs
node ../openwebarcade.mjs check dist/remix
```

## Credit

`LICENSE` (MIT) and every copyright line stay as they are. `ASSETS.md`, `credits/` and `licenses/` name the makers of the models, sounds and pictures; many are CC BY and must be named, so `tools/remix-pack.ts` puts them all in the build. The "Built by Mergestorm" part of `README.md` stays; the Mergestorm name and logo are not under the MIT licence, so do not use them for your remix. Add your own name in `README.md` next to these, not in their place. One other use of the name is welcome, and it is a request, not a licence term: please keep the small line "Built by Mergestorm" in the lobby (`#maker`, made by `createMakerCredit` in `src/hud/maker-credit.ts`) as the credit for the original, and add your own name beside it.
