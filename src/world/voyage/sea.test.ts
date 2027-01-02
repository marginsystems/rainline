import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { createCourseDrive } from '../../../sim/mirage/course-drive.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { freshParts } from '../../../sim/mirage/craft.ts';
import { freshKit, smoothAt, voyageParts, voyageRoom } from '../../../sim/mirage/voyage.ts';
import { buildTrack } from '../../../sim/track.ts';
import { basisAt, freshBasis, type Realm } from './realm.ts';
import { buildSea } from './sea.ts';
import { NEAR } from './sea-near.ts';
import { SEA_LIGHT } from './sea-light.ts';
import { WHALE } from './sea-whale.ts';
import { createVoyageUniforms } from './voyage-light.ts';

const BUDGET = { draws: 120, triangles: 500_000 } as const, CAMERA = { back: 7.2, high: 2.05, look: 1.1, fov: 68 } as const, CRAFT = { half: 2.7, low: -1.5, high: 2.7 } as const, LINE = { from: 60, to: 650, near: 1.5, coarse: 12 } as const, TRACE = 0.95;
const MOVES = new Set(['Humpback whale and her calf', 'Sea turtle', 'Silver bait ball', 'Yellow-striped school', 'Lyretail anthias', 'Falling bubbles', 'Marine snow', 'Kelp']);

globalThis.fetch = async (path) => new Response(readFileSync(`public/${String(path)}`));
Object.assign(globalThis, { self: globalThis });

const trip = (await createCourseDrive(buildTrack(MIRAGE_COAST), true)).prime();
if (!trip) throw new Error('the course has no voyage');
const { path } = trip, basis = freshBasis();

async function build(light: boolean): Promise<Realm> {
  const steps = buildSea({ path, light, uniforms: createVoyageUniforms(), picture: async () => new THREE.Texture(), environment: () => new THREE.Texture() });
  for (;;) {
    const step = await steps.next();
    if (step.done) return step.value;
  }
}

const realm = await build(false), camera = new THREE.PerspectiveCamera(CAMERA.fov, 16 / 9, 0.3, 4000), craft = new THREE.Matrix4(), ahead = new THREE.Vector3(), aim = new THREE.Vector3();
realm.group.updateMatrixWorld(true);

function look(at: Realm, v: number, yaw: number): void {
  const { point, left, up, forward } = basisAt(path, v, 'down', basis);
  ahead.copy(forward).applyAxisAngle(up, yaw);
  camera.position.copy(point).addScaledVector(ahead, -CAMERA.back).addScaledVector(up, CAMERA.high);
  camera.up.copy(up);
  camera.lookAt(aim.copy(point).addScaledVector(up, CAMERA.look));
  camera.updateMatrixWorld();
  camera.getWorldDirection(ahead);
  const parts = freshParts(), kit = freshKit();
  voyageParts(v, parts, kit);
  at.update({ v, half: 'down', dt: 1 / 60, seconds: v / 55, speed: 55, eye: camera.position, ahead, craft: craft.makeBasis(left, up, forward).setPosition(point), parts, kit });
}

const meshes = (root: THREE.Object3D): THREE.Mesh[] => {
  const found: THREE.Mesh[] = [];
  root.traverse((child) => { if (child instanceof THREE.Mesh) found.push(child); });
  return found;
};
const shownBy = (part: THREE.Object3D | null): boolean => part === null || (part.visible && shownBy(part.parent));
const copies = (mesh: THREE.Mesh): number => (mesh instanceof THREE.InstancedMesh ? mesh.count : mesh.geometry instanceof THREE.InstancedBufferGeometry ? mesh.geometry.instanceCount : 1);
const trianglesOf = (mesh: THREE.Mesh): number => (mesh.geometry.getIndex()?.count ?? mesh.geometry.getAttribute('position').count) / 3 * copies(mesh);

function* cornersOf(mesh: THREE.Mesh, stride: number): Generator<THREE.Vector3> {
  const points = mesh.geometry.getAttribute('position'), index = mesh.geometry.getIndex(), whole = new THREE.Matrix4(), corner = new THREE.Vector3(), count = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
  for (let copy = 0; copy < count; copy++) {
    if (mesh instanceof THREE.InstancedMesh) {
      mesh.getMatrixAt(copy, whole);
      whole.premultiply(mesh.matrixWorld);
    } else whole.copy(mesh.matrixWorld);
    for (let i = copy % stride; i < (index?.count ?? points.count); i += stride) yield corner.fromBufferAttribute(points, index?.getX(i) ?? i).applyMatrix4(whole);
  }
}

test('the sea keeps to its budget of draws and triangles, whichever way the camera looks', async () => {
  for (const [at, share] of [[realm, 1], [await build(true), 0.6]] as const) {
    const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), all = meshes(at.group);
    at.group.updateMatrixWorld(true);
    for (let v = 44; v <= 660; v++) for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      look(at, v, yaw);
      frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const drawn = all.filter((mesh) => shownBy(mesh) && (!mesh.frustumCulled || frustum.intersectsObject(mesh))), triangles = drawn.reduce((sum, mesh) => sum + trianglesOf(mesh), 0);
      assert.ok(drawn.length <= BUDGET.draws, `${drawn.length} draws at ${v}, turned by ${yaw.toFixed(1)}`);
      assert.ok(triangles <= BUDGET.triangles * share, `${Math.round(triangles / 1000)}k triangles at ${v}, turned by ${yaw.toFixed(1)}`);
    }
  }
});

test('nothing goes while the water still shows it', () => {
  const fixed = meshes(realm.group).filter(({ name, frustumCulled }) => frustumCulled && !MOVES.has(name)), eye = new THREE.Vector3();
  let gone = 0;
  for (let v = 60; v <= 650; v += 59) {
    look(realm, v, 0);
    const reach = NEAR.dims / smoothAt(SEA_LIGHT.thick, v);
    eye.copy(camera.position);
    for (const mesh of fixed) {
      if (mesh.visible || mesh.name === 'Underside of the sea' || mesh.name === 'Black smoke of the vents') continue;
      gone++;
      for (const corner of cornersOf(mesh, 7)) assert.ok(corner.distanceTo(eye) > reach * TRACE, `${mesh.name || mesh.parent?.name} goes at ${v} with a corner ${corner.distanceTo(eye).toFixed(0)} m away`);
    }
  }
  assert.ok(gone > 100);
});

test('nothing stands in the room the craft can steer through', () => {
  const line = Array.from({ length: LINE.to - LINE.from + 1 }, (_, i) => {
    const { point, left, up, forward } = basisAt(path, LINE.from + i, 'down', basis);
    return { v: LINE.from + i, point: point.clone(), left: left.clone(), up: up.clone(), forward: forward.clone() };
  }), off = new THREE.Vector3();
  const nearest = (corner: THREE.Vector3): number => {
    let best = 0, apart = Infinity;
    for (let i = 0; i < line.length; i += LINE.coarse) {
      const far = line[i]?.point.distanceToSquared(corner) ?? Infinity;
      if (far < apart) { apart = far; best = i; }
    }
    const from = Math.max(0, best - LINE.coarse), to = Math.min(line.length - 1, best + LINE.coarse);
    for (let i = from; i <= to; i++) {
      const far = line[i]?.point.distanceToSquared(corner) ?? Infinity;
      if (far < apart) { apart = far; best = i; }
    }
    return best;
  };
  for (const mesh of meshes(realm.group)) {
    if (!mesh.frustumCulled || MOVES.has(mesh.name) || mesh.geometry instanceof THREE.InstancedBufferGeometry) continue;
    for (const corner of cornersOf(mesh, 5)) {
      const at = line[nearest(corner)];
      if (!at) continue;
      off.copy(corner).sub(at.point);
      const across = Math.abs(off.dot(at.left)), high = off.dot(at.up);
      assert.ok(Math.abs(off.dot(at.forward)) > LINE.near || across > voyageRoom(at.v) + CRAFT.half || high < CRAFT.low || high > CRAFT.high, `${mesh.name || mesh.parent?.name} at ${at.v} stands ${across.toFixed(1)} m aside and ${high.toFixed(1)} m up`);
    }
  }
});

test('the calf catches up, rolls and dives on its own beat', () => {
  const pod = meshes(realm.group).find(({ name }) => name === 'Humpback whale and her calf');
  assert.ok(pod instanceof THREE.InstancedMesh);
  const pace = pod.geometry.getAttribute('aPhase');
  assert.ok(pace && pace.getY(1) > pace.getY(0) * 1.3);
  const offsets = [], turns = [];
  for (const v of [290, 310, 326, 336, 348, 360, 366, 391, 425]) {
    look(realm, v, 0);
    const adult = new THREE.Matrix4(), calf = new THREE.Matrix4();
    pod.getMatrixAt(0, adult);
    pod.getMatrixAt(1, calf);
    offsets.push(new THREE.Vector3().setFromMatrixPosition(adult).distanceTo(new THREE.Vector3().setFromMatrixPosition(calf)));
    turns.push(new THREE.Vector3().setFromMatrixColumn(adult, 2).angleTo(new THREE.Vector3().setFromMatrixColumn(calf, 2)));
  }
  assert.ok(Math.max(...offsets) - Math.min(...offsets) > 1);
  assert.ok(Math.max(...turns) - Math.min(...turns) > 0.06);
});

function sweptSkin(geometry: THREE.BufferGeometry): THREE.Vector3[] {
  const points = geometry.getAttribute('position'), skin = geometry.getAttribute('aSkin'), { beat } = WHALE, bounds = [];
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i), kind = skin.getZ(i);
    const along = 0.5 - z, tail = smoothstep(beat.from, beat.to, along);
    const reach = kind === 1 ? beat.wing * skin.getY(i) ** 2 : kind === 2 ? Math.abs(along - beat.hinge) * beat.flex : 0;
    const rise = beat.high * tail ** 2 + reach, drift = beat.high * (tail ** 2 * beat.lag + 2 * beat.bend * tail) * Math.abs(y) * beat.drift;
    for (const dy of [-rise, rise]) for (const dz of [-drift, drift]) bounds.push(new THREE.Vector3(x, y + dy, z + dz));
  }
  return bounds;
}

function checkSeparation(at: Realm): void {
  const pod = meshes(at.group).find(({ name }) => name === 'Humpback whale and her calf');
  assert.ok(pod instanceof THREE.InstancedMesh && pod.boundingSphere);
  const skin = sweptSkin(pod.geometry), adult = new THREE.Matrix4(), calf = new THREE.Matrix4();
  const forward = new THREE.Vector3(), lift = new THREE.Vector3(), point = new THREE.Vector3();
  for (let v = WHALE.shown[0] + 1; v < WHALE.shown[1]; v++) {
    look(at, v, 0);
    pod.getMatrixAt(0, adult);
    pod.getMatrixAt(1, calf);
    forward.setFromMatrixColumn(adult, 2).normalize();
    lift.set(0, 1, 0).projectOnPlane(forward).normalize();
    const crossing = v >= 300 && v <= 355;
    let top = -Infinity, bottom = Infinity, reach = 0, back = -Infinity, fin = Infinity;
    for (const vertex of skin) {
      top = Math.max(top, point.copy(vertex).applyMatrix4(adult).dot(lift));
      if (crossing) back = Math.max(back, point.project(camera).y);
      bottom = Math.min(bottom, point.copy(vertex).applyMatrix4(calf).dot(lift));
      reach = Math.max(reach, point.distanceToSquared(pod.boundingSphere.center));
      if (crossing) fin = Math.min(fin, point.project(camera).y);
    }
    if (crossing) assert.ok(fin - back > 0.01, `silhouette gap ${(fin - back).toFixed(3)} at ${v}`);
    assert.ok(bottom - top > 0.5, `only ${(bottom - top).toFixed(2)} m between the whales at ${v}`);
    assert.ok(reach < pod.boundingSphere.radius ** 2, `calf beyond the pod bounds at ${v}`);
  }
}

test('open water separates the swimming calf from the adult even at full flipper and tail reach', async () => {
  checkSeparation(realm);
  checkSeparation(await build(true));
});

test('both humpbacks swim across the reef to the right as the submarine overtakes them', () => {
  const pod = meshes(realm.group).find(({ name }) => name === 'Humpback whale and her calf');
  assert.ok(pod instanceof THREE.InstancedMesh);
  const reef = basisAt(path, WHALE.way.station, 'down', freshBasis());
  const right = reef.forward.clone().setY(0).normalize().cross(THREE.Object3D.DEFAULT_UP);
  const matrix = new THREE.Matrix4(), point = new THREE.Vector3(), step = new THREE.Vector3();
  for (const index of [0, 1]) {
    let previousDepth = Infinity;
    const last = new THREE.Vector3();
    for (let v = 300; v <= 380; v++) {
      look(realm, v, 0);
      pod.getMatrixAt(index, matrix);
      point.setFromMatrixPosition(matrix);
      if (v > 300) {
        step.subVectors(point, last);
        assert.ok(step.dot(right) > 0.2 && Math.abs(step.dot(reef.forward)) < 0.1, `whale ${index} follows the sub at ${v}`);
      }
      last.copy(point);
      point.applyMatrix4(camera.matrixWorldInverse);
      assert.ok(-point.z < previousDepth - 0.6, `whale ${index} hovers at ${v}`);
      previousDepth = -point.z;
      if (v === 360) assert.ok(point.x > 0 && point.applyMatrix4(camera.projectionMatrix).x > 0.5);
    }
    assert.ok(previousDepth < 0);
  }
});

test('the whale and her calf cross close to the craft and never touch it', () => {
  const whale = meshes(realm.group).find(({ name }) => name === 'Humpback whale and her calf'), off = new THREE.Vector3();
  assert.ok(whale);
  let closest = Infinity;
  for (let v = 300; v <= 460; v += 4) {
    look(realm, v, 0);
    const { point, left, up, forward } = basisAt(path, v, 'down', basis), room = voyageRoom(v);
    for (const corner of cornersOf(whale, 3)) {
      off.copy(corner).sub(point);
      const across = off.dot(left), high = off.dot(up), along = off.dot(forward), aside = across - Math.max(-room, Math.min(room, across)), apart = Math.hypot(aside, high, along);
      closest = Math.min(closest, apart);
    }
  }
  assert.ok(closest > 4 && closest < 9, `the whale comes ${closest.toFixed(1)} m near the craft`);
});

test('buildSea starts all independent picture fetches in parallel instead of waiting across waterfalls', async () => {
  const asked: string[] = [], release: (() => void)[] = [];
  let held = true;
  const steps = buildSea({
    path,
    light: true,
    uniforms: createVoyageUniforms(),
    picture: (url) => {
      asked.push(url);
      if (!held) return Promise.resolve(new THREE.Texture());
      return new Promise((resolve) => { release.push(() => resolve(new THREE.Texture())); });
    },
    environment: () => new THREE.Texture(),
  });
  await steps.next();
  await steps.next();
  const waiting = steps.next();
  await new Promise((resolve) => { setImmediate(resolve); });
  assert.equal(asked.length, 16);
  held = false;
  for (const done of release) done();
  let step = await waiting;
  while (!step.done) step = await steps.next();
  step.value.dispose();
});
