import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { CABIN } from '../camera/cabin-view.ts';
import { readModel } from '../render/models.ts';
import { Driver, DRIVER } from './cabin/driver.ts';
import { panesOf } from './cabin/openings.ts';
import { RIM } from './cabin/rim.ts';
import { TRIM } from './cabin/trim.ts';
import { COCKPIT, meshesByLook, onePerLook } from './cockpit.ts';

const { scene } = await readModel(new Uint8Array(readFileSync(`public/${COCKPIT.url}`)).buffer, ''), looks = meshesByLook(scene);
const KNOWN = ['Trim', 'Stitch', 'Glove', 'Gauges', 'Body', 'MirrorGlass', 'Windscreen', 'SideWindow'];
const ROOF = { middle: 0.34, half: 0.45, mirror: 0.12, above: 0.15, ahead: [-0.53, -0.42], least: 0.02, most: 0.13 };
const ARM = { turn: 0.66, fov: 64, cuff: 0.03, end: 0.5, step: 0.005, most: 0.24 };
const TUBE = { wide: 0.0179, deep: 0.0168, power: 2.25, inside: 0.0015, touch: 0.0012, points: 8 };
const FIELDS: Readonly<Record<string, readonly string[]>> = { Trim: ['uv', '_light', '_tint', '_look'], Stitch: ['uv', '_light', '_tint', '_look'], Glove: ['uv', '_light', '_open', '_pull'], Gauges: ['uv', '_light'], Body: ['_tint', '_look'] };

test('the cabin has every look the game dresses, and none it does not know', () => {
  assert.deepEqual([...looks.keys()].toSorted(), KNOWN.toSorted());
  for (const [look, names] of Object.entries(FIELDS)) for (const { name, geometry } of looks.get(look) ?? []) for (const field of ['position', 'normal', ...names]) assert.ok(geometry.getAttribute(field), `${name} has no ${field}`);
});

test('the cabin costs fewer draws than the one before it', () => {
  const meshes = [...looks.values()].flat();
  assert.ok(meshes.length < 24 && onePerLook(meshes).length < 17, `${meshes.length} meshes, ${onePerLook(meshes).length} looks`);
});

test('wheel, hands, needles and windows are where the code looks for them', () => {
  for (const name of ['NeedleMain', 'NeedleLeft', 'NeedleRight', 'HandRight', 'HandLeft']) assert.ok(scene.getObjectByName(name), name);
  assert.doesNotThrow(() => new Driver(scene));
  const [front, left, right] = panesOf(scene);
  assert.ok(front && left && right && front.outward.z < -0.3 && left.outward.x < -0.8 && right.outward.x > 0.8);
  assert.ok([front, left, right].every((pane) => pane.level > 0));
});

test('the driver sees the edge of the roof, and it keeps to the top of the picture', () => {
  const [x, y, z] = CABIN.eye, [seatX, seatY, seatZ] = CABIN.seat, eye = new THREE.Vector3(seatX - x, y - seatY, seatZ - z), spot = new THREE.Vector3(), [ahead = 0, behind = 0] = ROOF.ahead;
  let edge = Math.PI, seen = 0;
  for (const mesh of looks.get('Trim') ?? []) {
    if (mesh.parent?.name !== 'Cabin') continue;
    const place = mesh.geometry.getAttribute('position');
    for (let i = 0; i < place.count; i++) {
      spot.fromBufferAttribute(place, i);
      const aside = Math.abs(spot.x - ROOF.middle);
      if (spot.y < ROOF.above || spot.z < ahead || spot.z > behind || aside > ROOF.half || aside < ROOF.mirror) continue;
      spot.sub(eye);
      edge = Math.min(edge, Math.atan2(spot.y, -spot.z));
      seen++;
    }
  }
  assert.ok(seen > 0);
  for (const fov of [CABIN.fov, CABIN.fov + CABIN.fovAtSpeed]) {
    const share = 0.5 - Math.tan(edge + Math.atan(CABIN.lookDrop / CABIN.lookAhead)) / Math.tan(THREE.MathUtils.degToRad(fov / 2)) / 2;
    assert.ok(share > ROOF.least && share < ROOF.most, `${share} of the picture at ${fov} degrees`);
  }
});

test('only the sleeves carry the mark that keeps them whole near the eye', () => {
  for (const { name, geometry } of looks.get('Trim') ?? []) {
    const look = geometry.getAttribute('_look');
    let marked = 0;
    for (let i = 0; i < look.count; i++) if (Math.round(look.getW(i) * TRIM.code) === TRIM.kinds.sleeve) marked++;
    assert.ok(name.startsWith('Arm') ? marked > look.count / 2 : marked === 0, `${name}: ${marked} of ${look.count}`);
  }
});

test('both gloves close round the rim, and neither closed nor open does one run through it', () => {
  const fromRim = (x: number, y: number, z: number): number => {
    const out = Math.hypot(x, y) - RIM.radius, level = (Math.abs(out / TUBE.wide) ** TUBE.power + Math.abs(z / TUBE.deep) ** TUBE.power) ** (1 / TUBE.power);
    return (1 - 1 / Math.max(level, 1e-6)) * Math.hypot(out, z);
  };
  const gloves = looks.get('Glove') ?? [];
  assert.equal(gloves.length, 2);
  for (const { name, geometry } of gloves) {
    const place = geometry.getAttribute('position'), open = geometry.getAttribute('_open'), light = geometry.getAttribute('_light'), touching = { outside: 0, front: 0, inside: 0, behind: 0 };
    let bent = 0, straight = 1;
    for (let i = 0; i < place.count; i++) {
      const x = place.getX(i), y = place.getY(i), z = place.getZ(i), out = Math.hypot(x, y) - RIM.radius, gap = fromRim(x, y, z);
      assert.ok(gap > -TUBE.inside, `${name} is ${gap} m inside the rim`);
      assert.ok(fromRim(x + open.getX(i), y + open.getY(i), z + open.getZ(i)) > -TUBE.inside, `${name} opens through the rim`);
      if (gap < TUBE.touch) touching[Math.abs(out) > Math.abs(z) ? (out > 0 ? 'outside' : 'inside') : z > 0 ? 'front' : 'behind']++;
      bent = Math.max(bent, light.getW(i));
      straight = Math.min(straight, light.getW(i));
    }
    for (const [where, count] of Object.entries(touching)) assert.ok(count > TUBE.points, `${name} touches the rim ${where} at ${count} points`);
    assert.ok(bent === 1 && straight === 0, `${name} does not bend at the wrist`);
  }
});

test('in a bend the forearm leaves the picture soon after the cuff', () => {
  const inside = scene.clone(true), arm = inside.getObjectByName('ArmLeft') ?? new THREE.Object3D(), [out, down, back] = DRIVER.elbow, along = new THREE.Vector3(-out, down, back).sub(arm.position).normalize(), driver = new Driver(inside);
  for (let i = 0; i < 240 && driver.grip.turn > -ARM.turn; i++) driver.update({ steer: -Math.min(i / 200, 1), speedKmh: 0, gear: 0, jolt: 0 }, 1 / 60);
  const camera = new THREE.PerspectiveCamera(ARM.fov, 16 / 9, 0.05, 10), way = along.applyQuaternion(arm.quaternion), first = new THREE.Vector3(), spot = new THREE.Vector3();
  camera.position.set(CABIN.seat[0] - CABIN.eye[0], CABIN.eye[1] - CABIN.seat[1], CABIN.seat[2] - CABIN.eye[2]);
  camera.updateMatrixWorld(true);
  first.copy(arm.position).addScaledVector(way, ARM.cuff).project(camera);
  let far = 0;
  for (let along = ARM.cuff; along < ARM.end; along += ARM.step) {
    spot.copy(arm.position).addScaledVector(way, along).project(camera);
    if (Math.abs(spot.x) > 1 || Math.abs(spot.y) > 1 || spot.z > 1) break;
    far = Math.hypot(spot.x - first.x, (spot.y - first.y) * 9 / 16) / 2;
  }
  assert.ok(driver.grip.turn < -ARM.turn && far > 0.05 && far < ARM.most, `${far} of the width at ${driver.grip.turn}`);
});

test('each look is prepared once', () => {
  const shared = new THREE.MeshBasicMaterial(), other = new THREE.MeshBasicMaterial(), mesh = (material: THREE.Material): THREE.Mesh<THREE.BufferGeometry, THREE.Material> => new THREE.Mesh(new THREE.BufferGeometry(), material);
  assert.equal(onePerLook([mesh(shared), mesh(shared), mesh(other)]).length, 2);
});
