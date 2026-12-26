import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { craftParts, freshParts, type CraftParts } from '../../sim/mirage/craft.ts';
import { SEA_LEVEL, SKY } from '../../sim/mirage/sky-way.ts';
import { bareModel } from '../../test/bare-model.ts';
import { flySky } from '../../test/sky-run.ts';
import { CAR_LEAN } from '../world/car-lean.ts';
import { CRAFT_KIT, craftModel, craftShifts, shiftCraft, type CraftModel } from '../world/craft-kit.ts';
import { KIT_SLOTS, LID_NODES, LID_PACK, poseLids, type LidNote } from '../world/craft-lids.ts';
import { CRAFT_NODES, LEVEL, MATRIX, poseCraft } from '../world/craft-pose.ts';
import { openPack } from '../world/mirage/pack.ts';
import { FLEET } from '../world/rival-fleet.ts';
import type { RivalNote } from '../world/rival-pack.ts';
import { SHUTTER } from './camera-shutter.ts';
import { CRAFT_BOXES, CRAFT_GLSL, CraftBoxes, freshReach, reachOf, unfolded } from './craft-boxes.ts';

const [WIDE, TALL, LONG] = SHUTTER.carHalfExtents, UNDER = SHUTTER.carCentreY - TALL, OVER = SHUTTER.carCentreY + TALL;
const PLANE: CraftParts = { wheels: 1, tail: 1, wings: 1, jet: 1, hull: 0 }, BOAT: CraftParts = { wheels: 1, tail: 1, wings: 0, jet: 1, hull: 1 }, HIGH = new THREE.Matrix4().makeTranslation(0, 40, 0);
const TRIMS = [[0, 0, 0.6, 0, 0], [1, 1, 1, 0, 0], [-1, -1, 0, 0, 0], [1, -1, 1, 0, 0], [-1, 1, 0, 0, 0]] as const, AFLOAT = [...TRIMS, [0, 0, 0.6, 0.07, -0.06], [0, 0, 0.6, -0.07, 0.04]] as const, AROUND = { x: [-1.7, 1.7, 0.2], z: [-2.6, 3.1, 0.2] } as const;

const boxes = (): CraftBoxes => new CraftBoxes({ low: [-WIDE, UNDER, -LONG], high: [WIDE, OVER, LONG] });
const inCar = (x: number, y: number, z: number): boolean => Math.abs(x) < WIDE && y > UNDER && y < OVER && Math.abs(z) < LONG;
const aboveSea = ({ sea }: CraftBoxes, x: number, y: number, z: number): boolean => sea.x * x + sea.y * y + sea.z * z + sea.w >= 0;
const inCraft = ({ low, high }: CraftBoxes, x: number, y: number, z: number): boolean => low.some((from, i) => {
  const to = high[i], beside = Math.abs(x);
  return to !== undefined && beside > from.x && y > from.y && z > from.z && beside < to.x && y < to.y && z < to.z;
});

async function kitOf(size: keyof typeof CRAFT_KIT.files, car: string): Promise<CraftModel> {
  await MeshoptDecoder.ready;
  return craftModel(await bareModel(`public/${CRAFT_KIT.files[size]}`), openPack<LidNote>(Uint8Array.from(readFileSync(`public/${LID_PACK.file}`)).buffer, MeshoptDecoder), car);
}

function kitPoints({ shapes }: CraftModel): ReadonlyMap<number, Float32Array> {
  const held = new Map<number, Set<string>>();
  for (const shape of shapes.values()) {
    const place = shape.getAttribute('position'), bone = shape.getAttribute('skinIndex');
    for (let i = 0; i < place.count; i++) {
      const slot = bone.getX(i), seen = held.get(slot) ?? new Set<string>();
      held.set(slot, seen.add([place.getX(i), place.getY(i), place.getZ(i)].map((metres) => metres.toFixed(2)).join()));
    }
  }
  return new Map([...held].map(([slot, seen]) => [slot, new Float32Array([...seen].flatMap((spot) => spot.split(',').map(Number)))]));
}

test('while everything is folded the car keeps its own box, and nothing of the craft is asked for', () => {
  const craft = boxes();
  for (const parts of [undefined, null, freshParts()]) {
    craft.follow(HIGH, PLANE);
    craft.follow(HIGH, parts);
    assert.equal(unfolded(parts), false);
    assert.deepEqual(craft.state.toArray(), [0, -LONG, 0, 1]);
    assert.deepEqual([craft.least, craft.most], [[-WIDE, UNDER, -LONG], [WIDE, OVER, LONG]]);
    for (let x = -5; x <= 5; x += 0.5) for (let y = -1; y <= 3; y += 0.5) for (let z = -4; z <= 4; z += 0.5) assert.ok(!inCraft(craft, x, y, z));
  }
  assert.ok(CRAFT_GLSL.includes('uniform vec4 uCraft;'));
});

test('every part of the kit, at every metre of the way, at full rudder and tilted on its springs, lies in the car or in one box of the craft', async () => {
  const kit = await kitOf('full', CRAFT_KIT.own), points = kitPoints(kit), craft = boxes(), parts = freshParts(), pose = new Float32Array(KIT_SLOTS * MATRIX), outside = new Map<string, number>();
  for (let along: number = SKY.leaps; along <= SKY.wheels + 60; along++) {
    if (along > SKY.leaps + 62 && along < SKY.splashes - 76 || along > SKY.splashes + 6 && along < SKY.wheels - 44) continue;
    craft.follow(HIGH, craftParts(along, parts));
    const ashore = parts.wheels === 0;
    for (const [steer, climb, thrust, tip, heave] of ashore || parts.hull === 0 ? TRIMS : AFLOAT) {
      poseCraft(parts, thrust, { steer, climb }, pose);
      poseLids(parts, kit.frames, pose);
      for (const [slot, spots] of points) {
        const m = pose.subarray(slot * MATRIX, (slot + 1) * MATRIX), [a = 0, b = 0, c = 0, , d = 0, e = 0, f = 0, , g = 0, h = 0, k = 0, , p = 0, q = 0, r = 0, shown = 0] = m;
        if (shown === 0) continue;
        for (let i = 0; i < spots.length; i += 3) {
          const u = spots[i] ?? 0, v = spots[i + 1] ?? 0, w = spots[i + 2] ?? 0, x = a * u + d * v + g * w + p, tall = b * u + e * v + h * w + q, long = c * u + f * v + k * w + r;
          const y = tall * Math.cos(tip) - long * Math.sin(tip) + heave, z = tall * Math.sin(tip) + long * Math.cos(tip) - CAR_LEAN.about * Math.sin(tip);
          if (inCar(x, y, z) || inCraft(craft, x, y, z) || ashore && y < CRAFT_BOXES.stem.low[1]) continue;
          outside.set(`${CRAFT_NODES[slot]?.name ?? LID_NODES[slot - CRAFT_NODES.length]} at ${along}`, Math.hypot(x, y, z));
        }
      }
    }
  }
  assert.deepEqual([...outside], []);
});

test('the sea and the deck of the ramp are never taken for the boat', async () => {
  const craft = boxes(), into = new THREE.Matrix4(), spot = new THREE.Vector3(), taken: string[] = [];
  let looked = 0;
  await flySky({ fps: 20, until: SKY.wheels + 60 }, ({ body, route, rig }) => {
    if (!route.craft || route.along < SKY.splashes - 30) return;
    craft.follow(body.matrixWorld, route.craft.parts);
    into.copy(body.matrixWorld).invert();
    const [fromX, toX, stepX] = AROUND.x, [fromZ, toZ, stepZ] = AROUND.z;
    for (let x = fromX; x <= toX; x += stepX) for (let z = fromZ; z <= toZ; z += stepZ) {
      spot.set(x, 0, z).applyMatrix4(body.matrixWorld);
      spot.y = Math.max(rig.floor?.(spot.x, spot.z) ?? SEA_LEVEL, SEA_LEVEL);
      spot.applyMatrix4(into);
      looked++;
      if (aboveSea(craft, spot.x, spot.y, spot.z) && inCraft(craft, spot.x, spot.y, spot.z)) taken.push(`${route.along.toFixed(0)}: ${spot.toArray().map((metres) => metres.toFixed(2)).join(' ')}`);
    }
  });
  assert.ok(looked > 20000, `${looked}`);
  assert.deepEqual(taken.slice(0, 12), []);
});

test('a search beside the wings stays at the distance of the craft, also where the line of sight never meets their plane', () => {
  const craft = boxes(), camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), place = new THREE.Matrix4().makeTranslation(3, 40, -14), spot = new THREE.Vector3();
  camera.position.set(0, 42, 0);
  camera.updateMatrixWorld();
  craft.follow(place, PLANE);
  craft.seenFrom(camera, place);
  const depth = (metres: number): number => spot.set(0, 42, -metres).project(camera).z * 0.5 + 0.5, { z: nearest, w: farthest } = craft.state;
  assert.ok(Math.abs(nearest - depth(14 - LONG)) < 1e-9 && Math.abs(farthest - depth(14 + LONG)) < 1e-9);
  craft.follow(place.makeTranslation(0, 42, 1), PLANE);
  craft.seenFrom(camera, place);
  assert.ok(craft.state.z === 0 && craft.state.w > 0 && craft.state.w < 1, 'seated in it');
});

test('the fire of the exhaust begins behind the petals while the nozzle is out', () => {
  const craft = boxes(), tips = -2.48;
  craft.follow(HIGH, PLANE);
  assert.ok(craft.state.y < tips && craft.state.y > tips - 0.2 && inCraft(craft, 0.2, 0.5, tips));
  craft.follow(HIGH, { ...PLANE, jet: 0 });
  assert.equal(craft.state.y, -LONG);
});

test('a rival counts as large as it is: wings in the air, bow on the water, and on the road only the car', () => {
  const half = SHUTTER.carHalfExtents, middle = SHUTTER.carCentreY, reach = freshReach(), road = { wide: WIDE, tall: TALL, long: LONG, middle };
  assert.deepEqual(reachOf(half, middle, undefined, HIGH, reach), road);
  assert.deepEqual(reachOf(half, middle, freshParts(), HIGH, reach), road);
  const landing = { ...reachOf(half, middle, { ...BOAT, wheels: 0 }, HIGH, reach) };
  assert.ok(landing.wide === WIDE && Math.abs(landing.middle - landing.tall - UNDER) < 1e-9, 'no wider and no deeper on the ramp, where walls stand beside it');
  assert.ok(landing.middle + landing.tall >= CRAFT_BOXES.rival.fins && landing.long > 2.72, 'but its fins and its nozzle are still out');
  const flying = { ...reachOf(half, middle, PLANE, HIGH, reach) };
  assert.ok(flying.wide > 4.49 && flying.wide < 5 && flying.middle - flying.tall < -0.4 && flying.middle + flying.tall >= OVER && flying.long > 2.72);
  const upright = reachOf(half, middle, { ...PLANE, wings: 0.6 }, HIGH, reach);
  assert.ok(upright.middle + upright.tall > 2.13, 'the outer wing stands upright on its way out');
  const afloat = { ...reachOf(half, middle, BOAT, new THREE.Matrix4().makeTranslation(0, SEA_LEVEL - 0.1, 0), reach) };
  assert.ok(afloat.wide < 1.8 && afloat.long > 2.97 && afloat.middle - afloat.tall > 0.1 + CRAFT_BOXES.spray, 'the water around it streaks past');
});

test('the fins and the nozzle of every rival stay within its box all the way', async () => {
  const parts = freshParts(), pose = new Float32Array(KIT_SLOTS * MATRIX), reach = freshReach(), outside = new Map<string, number>(), stern = /^(Fin|Rudder|LampTail|Collar|Nozzle|Petal|Seal)/;
  for (const { id, file, craft } of FLEET) {
    const kit = await kitOf('light', id), points = kitPoints(kit), { shape } = openPack<RivalNote>(Uint8Array.from(readFileSync(`public/${file}`)).buffer, MeshoptDecoder).note;
    assert.ok(shape && craft, id);
    const shifts = craftShifts(craft);
    let seen = 0;
    for (let along: number = SKY.leaps; along <= SKY.wheels + 60; along += 2) {
      poseCraft(craftParts(along, parts), 0.6, LEVEL, pose);
      shiftCraft(pose, shifts);
      const { tall, long, middle } = reachOf(shape.half, shape.middle, parts, HIGH, reach);
      for (const [slot, spots] of points) {
        const name = CRAFT_NODES[slot]?.name ?? '', m = pose.subarray(slot * MATRIX, (slot + 1) * MATRIX), [, b = 0, c = 0, , , e = 0, f = 0, , , h = 0, k = 0, , , q = 0, r = 0, shown = 0] = m;
        if (shown === 0 || !stern.test(name)) continue;
        for (let i = 0; i < spots.length; i += 3) {
          const u = spots[i] ?? 0, v = spots[i + 1] ?? 0, w = spots[i + 2] ?? 0, over = Math.max(Math.abs(b * u + e * v + h * w + q - middle) - tall, Math.abs(c * u + f * v + k * w + r) - long);
          seen += 1;
          if (over > 0.01) outside.set(`${id} ${name}`, Math.max(outside.get(`${id} ${name}`) ?? 0, over));
        }
      }
    }
    assert.ok(seen > 10000, `${id}: ${seen}`);
  }
  assert.deepEqual([...outside], []);
});
