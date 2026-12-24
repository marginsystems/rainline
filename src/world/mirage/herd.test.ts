import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { CROSSFADE, fadeOf } from './crossfade.ts';
import { beside, coneOf, type Facing } from './facing.ts';
import { createMirageUniforms } from './finish.ts';
import { HORIZON, Horizon, type Relief } from './horizon.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, sampleAt } from '../../../sim/track.ts';
import { alongTrack, createHerds, createSpots, measure, mostWithin, patchesOf, shellOf, stays, type Spots } from './herd.ts';

const EDGES = [0, 12, 30, 80, 200] as const, STEPS = [1.5, 3, 6, 12] as const, SHADE = 150, PLANTS = 900, WIDE = 420, BOX = 150;
const mixed = (seed: number): number => { const value = Math.sin(seed * 12.9898) * 43758.5453; return value - Math.floor(value); };

function field(): { readonly spots: Spots; readonly rows: readonly number[] } {
  const rows = Array.from({ length: PLANTS }, (_, row) => row), spots = createSpots(PLANTS, (row, into) => into.makeTranslation((mixed(row + 1) - 0.5) * WIDE, 0, (mixed(row + 7.3) - 0.5) * WIDE));
  measure(spots, rows, [new THREE.BoxGeometry(2, 4, 2).translate(0, 2, 0)]);
  return { spots, rows };
}

function world(horizon: Horizon | null = null) {
  const shared = createMirageUniforms(), { spots, rows } = field(), herds = createHerds(shared, 'detail', horizon), patches = patchesOf(spots, rows, 24);
  shared.uSunWay.value.set(0.55, 0.4, 0.73).normalize();
  const levels = STEPS.map((step, level) => {
    const outer = EDGES[level + 1] ?? 0, last = level === STEPS.length - 1, inner = EDGES[level] ?? 0;
    return herds.add({ name: 'field', spots, patches, parts: [{ geometry: shellOf(new THREE.BoxGeometry()), material: new THREE.MeshStandardMaterial() }], step, inner, outer: last ? -outer * CROSSFADE.leaving : outer, shade: SHADE < outer ? SHADE : 0, casts: inner < SHADE })[0];
  }).filter((mesh) => mesh !== undefined);
  return { shared, spots, herds, levels };
}

function cameraAt({ x, z, yaw }: Facing, turn = 0): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 2000), way = yaw + turn;
  camera.position.set(x - Math.sin(way) * 7, 2.4, z - Math.cos(way) * 7);
  camera.lookAt(x + Math.sin(way) * 20, 0.6, z + Math.cos(way) * 20);
  camera.layers.enable(UNREFLECTED_LAYER);
  camera.updateMatrixWorld(true);
  return camera;
}

type Pass = 'view' | 'shade';
const light = new THREE.OrthographicCamera(-BOX, BOX, BOX, -BOX);

function drawn(mesh: THREE.InstancedMesh, camera: THREE.Camera, pass: Pass): number {
  const args = [null, null, camera, light, mesh.geometry, mesh.material, null];
  Reflect.apply(pass === 'view' ? mesh.onBeforeRender : mesh.onBeforeShadow, mesh, args);
  const { count } = mesh;
  Reflect.apply(pass === 'view' ? mesh.onAfterRender : mesh.onAfterShadow, mesh, args);
  return mesh.visible ? count : 0;
}

function covers({ levels, shared }: ReturnType<typeof world>, camera: THREE.Camera, pass: Pass): ReadonlyMap<string, number> {
  const sums = new Map<string, number>(), watched = shared.uWatch.value;
  for (const mesh of levels) {
    if (pass === 'shade' && !mesh.castShadow) continue;
    const fades = mesh.geometry.getAttribute('aFade'), matrices = mesh.instanceMatrix.array;
    for (let slot = 0, count = drawn(mesh, camera, pass); slot < count; slot++) {
      const x = matrices[slot * 16 + 12] ?? 0, z = matrices[slot * 16 + 14] ?? 0, away = Math.hypot(x - watched.x, z - watched.y), { from, to, size } = fadeOf(fades.getX(slot), fades.getY(slot), away, watched.z), own = pass === 'shade' && fades.getZ(slot) > 0 ? fadeOf(0, fades.getZ(slot), away, watched.z).from : 0;
      const key = `${x},${z}`;
      sums.set(key, (sums.get(key) ?? 0) + size * Math.max(0, to - Math.max(from, own)));
    }
  }
  return sums;
}

test('along a drive every plant in view is whole until it leaves, and no plant jumps', () => {
  const built = world(), { spots, herds, shared } = built, camera = new THREE.Vector3();
  let before = new Map<number, number>(), most = 0, looked = 0;
  for (let frame = 0; frame < 700; frame++) {
    const at = { x: Math.sin(frame * 0.01) * 6, z: -60 + frame * 0.1, yaw: Math.cos(frame * 0.01) * 0.6, detail: 1 }, eye = cameraAt(at), now = new Map<number, number>();
    shared.uTime.value = frame / 60;
    herds.update(at);
    const sums = covers(built, eye, 'view'), frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
    for (let row = 0; row < PLANTS; row++) {
      const x = spots.matrices[row * 16 + 12] ?? 0, z = spots.matrices[row * 16 + 14] ?? 0;
      if (!frustum.containsPoint(camera.set(x, 1, z))) continue;
      const sum = sums.get(`${x},${z}`) ?? 0, was = before.get(row);
      looked++;
      now.set(row, sum);
      if (was !== undefined) most = Math.max(most, Math.abs(was - sum));
      if (Math.hypot(x - at.x, z - at.z) < 200 * CROSSFADE.leaving) assert.ok(Math.abs(sum - 1) < 1e-4, `plant ${row} covers ${sum} in frame ${frame}`);
    }
    before = now;
  }
  assert.ok(looked > 20_000);
  assert.ok(most < 0.02, `${most}`);
});

test('a shadow stays whole while its plant changes versions, and fades at its own reach', () => {
  const built = world(), { spots, herds, shared } = built;
  let before = new Map<number, number>(), most = 0, whole = 0;
  for (let frame = 0; frame < 300; frame++) {
    const at = { x: 0, z: -30 + frame * 0.1, yaw: 0, detail: 1 }, now = new Map<number, number>();
    shared.uTime.value = frame / 60;
    herds.update(at);
    const sums = covers(built, cameraAt(at), 'shade');
    for (let row = 0; row < PLANTS; row++) {
      const x = spots.matrices[row * 16 + 12] ?? 0, z = spots.matrices[row * 16 + 14] ?? 0, away = Math.hypot(x - at.x, z - at.z);
      if (beside(coneOf(at), x, z) > 0) continue;
      const sum = sums.get(`${x},${z}`) ?? 0, was = before.get(row);
      now.set(row, sum);
      if (was !== undefined) most = Math.max(most, Math.abs(was - sum));
      if (away < SHADE) { whole++; assert.ok(Math.abs(sum - 1) < 1e-4, `plant ${row} shades ${sum} in frame ${frame}`); }
    }
    before = now;
  }
  assert.ok(whole > 1000 && most < 0.02, `${most}`);
});

test('looking back draws the plants behind and their shadows too', () => {
  const built = world(), at = { x: 0, z: 0, yaw: 0, detail: 1 }, ahead = cameraAt(at), back = cameraAt(at, Math.PI), behind = (sums: ReadonlyMap<string, number>): number => [...sums.keys()].filter((key) => Number(key.split(',')[1]) < -50).length;
  built.herds.update(at);
  assert.equal(behind(covers(built, ahead, 'view')), 0);
  const shadeAhead = behind(covers(built, ahead, 'shade'));
  assert.ok(behind(covers(built, back, 'view')) > 100);
  assert.ok(behind(covers(built, ahead, 'shade')) > shadeAhead, 'a mirror looks back in this moment');
  built.shared.uTime.value = 5;
  assert.equal(behind(covers(built, ahead, 'shade')), shadeAhead);
});

function ridge(along: number, high: number): Relief {
  const wide = 120, start = -wide * HORIZON.cell / 2, row = Math.floor((along - start) / HORIZON.cell);
  return { sure: Float32Array.from({ length: wide * wide }, (_, at) => (Math.floor(at / wide) === row ? high : -Infinity)), wide, deep: wide, x: start, z: start };
}

test('plants behind a hill are left out until a camera could see over it, and their shadows stay where they reach the view', () => {
  const hill = ridge(60, 40), built = world(new Horizon({ day: hill, night: hill, tunnel: hill })), at = { x: 0, z: 0, yaw: 0, detail: 1, eye: { x: 0, y: 2.4, z: -7 } }, camera = cameraAt(at);
  const between = (sums: ReadonlyMap<string, number>, from: number, to: number): number => [...sums.keys()].map((key) => key.split(',').map(Number)).filter(([x = 0, z = 0]) => Math.abs(x) < 60 && z > from && z < to).length;
  built.herds.update(at);
  assert.equal(between(covers(built, camera, 'view'), 70, 190), 0);
  assert.ok(between(covers(built, camera, 'view'), 20, 60) > 10);
  assert.ok(between(covers(built, camera, 'shade'), 62, 70) > 0);
  assert.equal(between(covers(built, camera, 'shade'), 90, 140), 0);
  built.herds.update({ ...at, eye: { ...at.eye, y: 80 } });
  camera.position.y = 80;
  camera.updateMatrixWorld(true);
  assert.ok(between(covers(built, camera, 'view'), 70, 190) > 40);
  camera.position.y = 90;
  camera.updateMatrixWorld(true);
  built.herds.update(at);
  assert.ok(between(covers(built, camera, 'view'), 70, 190) > 40);
});

test('the room kept for a list is enough anywhere on the ground', () => {
  const { spots, rows } = field();
  for (const reach of [10, 60]) {
    const kept = mostWithin(spots, rows, reach);
    let most = 0;
    for (let x = -WIDE / 2; x < WIDE / 2; x += 11) for (let z = -WIDE / 2; z < WIDE / 2; z += 11) most = Math.max(most, rows.filter((row) => Math.hypot((spots.matrices[row * 16 + 12] ?? 0) - x, (spots.matrices[row * 16 + 14] ?? 0) - z) <= reach).length);
    assert.ok(kept >= most && kept < PLANTS, `${kept} for ${most}`);
  }
  assert.equal(mostWithin(spots, rows, Infinity), PLANTS);
});

test('a second list on one shape does not share what belongs to its plants', () => {
  const shape = new THREE.BoxGeometry(), shell = shellOf(shape);
  shell.setAttribute('aFade', new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
  assert.equal(shape.getAttribute('aFade'), undefined);
  assert.equal(shell.getAttribute('position'), shape.getAttribute('position'));
  assert.equal(shellOf(shell).getAttribute('aFade'), undefined);
});

test('a thing stays through the turn only when nothing takes it away', () => {
  for (const turned of [0, 0.5, 1]) assert.ok(stays(0, turned));
  assert.ok(!stays(1, 0) && !stays(1, 1) && !stays(-1, 0.5) && stays(-1, 1));
});

test('things of the street look along the road from where the car is', () => {
  const track = buildTrack(MIRAGE_COAST), shared = createMirageUniforms(), { tx, tz } = sampleAt(track, 950);
  shared.uWatch.value.set(12, -30, 0.6, 4);
  const at = alongTrack(track, 950, shared);
  assert.deepEqual([at.x, at.z, at.detail], [12, -30, 1]);
  assert.ok(Math.abs(Math.sin(at.yaw) - tx) < 0.02 && Math.abs(Math.cos(at.yaw) - tz) < 0.02);
});

test('whole houses and fading ones share the work: every house is in exactly one of the two lists', () => {
  const shared = createMirageUniforms(), { spots, rows } = field(), herds = createHerds(shared), patches = patchesOf(spots, rows), outer = 90;
  const lists = (['whole', 'fading'] as const).map((share) => herds.add({ name: 'field', spots, patches, parts: [{ geometry: new THREE.BoxGeometry(), material: new THREE.MeshStandardMaterial() }], step: 6, outer, share, phase: 0.3 })[0]);
  const held = (): number[] => lists.map((mesh) => (mesh?.visible ? mesh.count : 0)), near = rows.filter((row) => Math.hypot(spots.matrices[row * 16 + 12] ?? 0, spots.matrices[row * 16 + 14] ?? 0) < outer * 0.8).length;
  herds.update({ x: 0, z: 0, yaw: 0, detail: 1 });
  const [whole = 0, fading = 0] = held();
  assert.ok(whole >= near && fading > 0 && whole + fading < PLANTS);
  spots.cut.fill(1);
  shared.uTurn.value = 0.01;
  herds.update({ x: 0, z: 0, yaw: 0, detail: 1 });
  assert.deepEqual(held(), [0, whole + fading], 'the first frame of the turn moves the ones that will leave');
});

test('houses cut into patches are the same houses as in one piece', () => {
  const { spots, rows } = field(), outer = 90;
  spots.cut.fill(-1, 0, PLANTS / 3);
  const shown = [Infinity, 128].map((cell) => {
    const shared = createMirageUniforms(), herds = createHerds(shared), patches = patchesOf(spots, rows, cell);
    const lists = (['whole', 'fading'] as const).flatMap((share) => [0, outer].flatMap((inner) => herds.add({ name: 'field', spots, patches, parts: [{ geometry: new THREE.BoxGeometry(), material: new THREE.MeshStandardMaterial() }], step: 6, inner, outer: inner === 0 ? outer : 0, share })));
    return (at: Facing, turn: number): readonly string[] => {
      shared.uTurn.value = turn;
      herds.update(at);
      return lists.map((mesh) => Array.from({ length: mesh.visible ? mesh.count : 0 }, (_, slot) => `${mesh.instanceMatrix.array[slot * 16 + 12]},${mesh.instanceMatrix.array[slot * 16 + 14]}`).sort().join(' '));
    };
  });
  for (let step = 0; step < 60; step++) {
    const at = { x: Math.sin(step * 0.31) * 150, z: Math.cos(step * 0.17) * 150, yaw: step * 0.4, detail: 1 }, [one, many] = shown.map((show) => show(at, step < 30 ? 0 : 1));
    assert.deepEqual(many, one, `${step}`);
    assert.ok(one?.some((held) => held.length > 0), `${step}`);
  }
});

test('a version that would leave before it has fully come is refused', () => {
  const { spots, rows } = field(), patches = patchesOf(spots, rows, 24), herds = createHerds(createMirageUniforms()), parts = [{ geometry: new THREE.BoxGeometry(), material: new THREE.MeshStandardMaterial() }], plan = { name: 'field', spots, patches, parts, step: 3 };
  assert.throws(() => herds.add({ ...plan, inner: 14, outer: 15 }), /field leaves before it has come/);
  assert.throws(() => herds.add({ ...plan, inner: 14, outer: 42, casts: true, shade: 15 }), /field leaves before it has come/);
  assert.equal(herds.add({ ...plan, inner: 14, outer: 42, shade: 15 }).length, 1);
});
