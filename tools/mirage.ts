import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../sim/mirage/course.ts';
import { buildTrack } from '../sim/track.ts';
import { PlanarReflection } from '../src/render/reflection.ts';
import { BAKED, collectLit, giverOf, type LitMesh } from '../src/world/mirage/baked.ts';
import { buildCoast } from '../src/world/mirage/coast.ts';
import { createMirageUniforms } from '../src/world/mirage/finish.ts';
import { buildGround } from '../src/world/mirage/ground.ts';
import { LAND } from '../src/world/mirage/ground-plan.ts';
import { buildHarbour } from '../src/world/mirage/harbour.ts';
import { buildNight } from '../src/world/mirage/night.ts';
import { buildPlants } from '../src/world/mirage/plants.ts';
import { DAY, DUSK, NIGHT } from '../src/world/mirage/sky.ts';
import { buildTown } from '../src/world/mirage/town.ts';
import { buildTrain } from '../src/world/mirage/train.ts';
import { buildTunnel } from '../src/world/mirage/tunnel.ts';

type Triple = readonly [number, number, number];

const MAPS: Readonly<Record<string, Triple>> = {
  rock: [0.13, 0.08, 0.045], grass: [0.31, 0.23, 0.1], stucco: [0.26, 0.21, 0.17], concrete: [0.25, 0.22, 0.19], sidewalk: [0.23, 0.2, 0.18], asphalt: [0.1, 0.095, 0.09], house: [0.62, 0.55, 0.48],
};
const SURFACE: Readonly<Record<string, string>> = {
  cliff: 'rock', 'cliff-dusk': 'rock', shore: 'rock', 'shore-dusk': 'rock', bank: 'grass', 'bank-dusk': 'grass', terraces: 'grass', hill: 'grass', cape: 'grass', ridge: 'grass', plaster: 'stucco', murals: 'stucco', parapet: 'stucco',
  headwall: 'concrete', barrier: 'concrete', monorail: 'concrete', trim: 'concrete', facade: 'concrete', paving: 'sidewalk', quay: 'sidewalk', pier: 'sidewalk', road: 'asphalt', house: 'house', 'harbour-wall': 'stucco', 'harbour-trim': 'stucco', 'harbour-quay': 'stucco',
};
const GLOW = { shop: [0.34, 0.22, 0.12], room: [0.062, 0.041, 0.022], house: [0.05, 0.03, 0.014], harbour: [0.07, 0.045, 0.022] } as const;
const OFFSET = 0.07, INWARD = 0.2, STATE = { day: 100, night: 1560 } as const, LATE = ['barrier', 'monorail'];

const handler: ProxyHandler<object> = {
  get: (_, key) => key === 'measureText' ? () => ({ width: 40 }) : key === 'getImageData' || key === 'createImageData' ? (...size: number[]) => ({ data: new Uint8ClampedArray((size.at(-2) ?? 1) * (size.at(-1) ?? 1) * 4), width: size.at(-2), height: size.at(-1) }) : () => new Proxy({}, handler),
  set: () => true,
};
const element = (): object => ({ width: 1, height: 1, style: {}, getContext: () => new Proxy({}, handler), addEventListener: () => undefined, removeEventListener: () => undefined });
Object.assign(globalThis, { document: { createElement: element, createElementNS: element, fonts: { ready: Promise.resolve(), load: () => Promise.resolve([]) } } });

const out = process.argv[2];
if (!out) throw new Error('Pass an output folder');
mkdirSync(out, { recursive: true });

const track = buildTrack(MIRAGE_COAST), shared = createMirageUniforms(), reflection = new PlanarReflection(0);
const ground = buildGround(track, reflection, shared), tunnel = buildTunnel(track, shared), coast = buildCoast(track, shared), town = buildTown(track, shared), harbour = buildHarbour(track, shared), plants = buildPlants(track, shared), city = buildNight(track, shared), train = buildTrain(track, shared, reflection);
coast.group.add(town, plants);
const root = new THREE.Group();
root.add(ground.group, tunnel.group, coast.group, city.group, train.group, harbour.group);

const settle = (station: number, dark: boolean): void => {
  shared.uTurn.value = dark ? 1 : 0;
  ground.update(station, 0);
  tunnel.update(station);
  coast.update(station, !dark);
  city.update(station, dark);
  train.update(station, dark);
  harbour.update(2400);
  root.updateMatrixWorld(true);
};

settle(STATE.night, true);
settle(STATE.day, false);
const lit = collectLit(root), keys = new Map(lit.map(({ mesh, taker }) => [mesh, taker.key]));
const spots: number[] = [], counts: number[] = [], modes: number[] = [], links: number[] = [], matrix = new THREE.Matrix4(), instance = new THREE.Matrix4(), turn = new THREE.Matrix3();

function vertexSpots(mesh: THREE.Mesh): void {
  const position = mesh.geometry.getAttribute('position'), normal = mesh.geometry.getAttribute('normal'), index = mesh.geometry.getIndex(), corners = index ? index.count : position.count;
  const middle = new Float64Array(position.count * 4), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < corners; i += 3) {
    const tri = [0, 1, 2].map((k) => index ? index.getX(i + k) : i + k);
    for (const at of tri) for (const from of tri) {
      middle[at * 4] = (middle[at * 4] ?? 0) + position.getX(from);
      middle[at * 4 + 1] = (middle[at * 4 + 1] ?? 0) + position.getY(from);
      middle[at * 4 + 2] = (middle[at * 4 + 2] ?? 0) + position.getZ(from);
      middle[at * 4 + 3] = (middle[at * 4 + 3] ?? 0) + 1;
    }
  }
  if (index) for (let i = 0; i < corners; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) links.push(counts.length + index.getX(i + a), counts.length + index.getX(i + b));
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material, both = material?.side === THREE.DoubleSide;
  for (let i = 0; i < position.count; i++) {
    const share = middle[i * 4 + 3] || 1;
    p.fromBufferAttribute(position, i).lerp(new THREE.Vector3((middle[i * 4] ?? 0) / share, (middle[i * 4 + 1] ?? 0) / share, (middle[i * 4 + 2] ?? 0) / share), middle[i * 4 + 3] ? INWARD : 0);
    n.fromBufferAttribute(normal, i).normalize();
    for (const side of both ? [1, -1] : [1]) spots.push(p.x + n.x * side * OFFSET, p.y + n.y * side * OFFSET, p.z + n.z * side * OFFSET, n.x * side, n.y * side, n.z * side);
    counts.push(both ? 2 : 1);
    modes.push(both ? 1 : 0);
  }
}

function instanceSpots(mesh: THREE.InstancedMesh, faces: readonly Triple[]): void {
  mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox ?? new THREE.Box3(), centre = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, instance);
    turn.getNormalMatrix(instance);
    for (const [x, y, z] of faces) {
      n.set(x, y, z).applyMatrix3(turn).normalize();
      p.set(centre.x + x * half.x, centre.y + y * half.y, centre.z + z * half.z).applyMatrix4(instance).addScaledVector(n, OFFSET * 2);
      spots.push(p.x, p.y, p.z, n.x, n.y, n.z);
    }
    counts.push(faces.length);
    modes.push(3);
  }
}

interface Soup { readonly corners: number[]; readonly paint: number[]; readonly glow: number[] }

const ball = new THREE.IcosahedronGeometry(0.42, 1);

function gather(): { readonly soup: Soup; readonly lamps: object[] } {
  const soup: Soup = { corners: [], paint: [], glow: [] }, lamps: object[] = [], p = new THREE.Vector3(), tint = new THREE.Color();
  const shown = (object: THREE.Object3D | null): boolean => object === null || (object.visible && shown(object.parent));
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !shown(object)) return;
    const key = keys.get(object) ?? '', giver = giverOf(object), material = Array.isArray(object.material) ? object.material[0] : object.material;
    if (key === 'vine' || key === 'paint' || !(material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial)) return;
    const geometry: THREE.BufferGeometry = key === 'plant' ? ball : object.geometry, position = geometry.getAttribute('position'), index = geometry.getIndex(), colours = geometry.getAttribute('color'), tags = geometry.getAttribute('aTag'), uv = geometry.getAttribute('uv'), cut = geometry.getAttribute('aCut');
    const map = MAPS[SURFACE[key] ?? ''] ?? [1, 1, 1], shines = material instanceof THREE.MeshBasicMaterial, copies = object instanceof THREE.InstancedMesh ? object.count : 1, corners = index ? index.count : position.count;
    for (let copy = 0; copy < copies; copy++) {
      matrix.copy(object.matrixWorld);
      tint.copy(material.color);
      if (object instanceof THREE.InstancedMesh) {
        object.getMatrixAt(copy, instance);
        matrix.multiply(instance);
        if (Math.abs(instance.determinant()) < 1e-7) continue;
        if (object.instanceColor) tint.multiply(new THREE.Color(object.instanceColor.getX(copy), object.instanceColor.getY(copy), object.instanceColor.getZ(copy)));
        if (giver && shared.uTurn.value > 0) lamps.push({ at: p.setFromMatrixPosition(matrix).toArray(), ...giver });
      }
      for (let i = 0; i < corners; i += 3) {
        const first = index ? index.getX(i) : i;
        if (shared.uTurn.value > 0 && cut && cut.getX(first) > 0.5) continue;
        for (let k = 0; k < 3; k++) soup.corners.push(...p.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(matrix).toArray());
        const paint = colours ? [colours.getX(first), colours.getY(first), colours.getZ(first)] : [1, 1, 1], colour = [tint.r * map[0], tint.g * map[1], tint.b * map[2]].map((value, k) => Math.min(0.9, value * (paint[k] ?? 1)));
        soup.paint.push(...(shines ? [0, 0, 0] : colour));
        const lights = shared.uTurn.value > 0 && !giver;
        if (lights && key === 'facade' && tags && uv) soup.glow.push(...(uv.getY(first) < tags.getW(first) ? [0, 0, 0] : uv.getY(first) < tags.getZ(first) - 0.5 ? GLOW.shop : GLOW.room));
        else if (lights && key === 'house') soup.glow.push(...GLOW.house);
        else if (lights && key === 'harbour-wall') soup.glow.push(...GLOW.harbour);
        else soup.glow.push(...(shines && lights && tint.r < 8 ? [tint.r * 0.5, tint.g * 0.5, tint.b * 0.5] : [0, 0, 0]));
      }
    }
  });
  const reach = 900, level = LAND.seaLevel;
  soup.corners.push(-reach, level, -reach, -reach, level, reach, reach, level, reach, -reach, level, -reach, reach, level, reach, reach, level, -reach);
  soup.paint.push(0.03, 0.06, 0.07, 0.03, 0.06, 0.07);
  soup.glow.push(0, 0, 0, 0, 0, 0);
  return { soup, lamps };
}

const save = (name: string, values: ArrayBufferView): void => writeFileSync(join(out, name), new Uint8Array(values.buffer, values.byteOffset, values.byteLength));
const store = (name: string, { corners, paint, glow }: Soup): void => {
  save(`${name}-corners.f32`, new Float32Array(corners));
  save(`${name}-paint.f32`, new Float32Array(paint));
  save(`${name}-glow.f32`, new Float32Array(glow));
};

const day = gather();
const isLate = (mesh: LitMesh): boolean => LATE.includes(mesh.taker.key), take = ({ mesh, taker }: LitMesh): void => mesh instanceof THREE.InstancedMesh ? instanceSpots(mesh, taker.faces ?? []) : vertexSpots(mesh);
const order = [...lit.filter((mesh) => !isLate(mesh)), ...lit.filter(isLate)], firsts = new Map<LitMesh, number>();
for (const mesh of order) {
  if (isLate(mesh) && shared.uTurn.value === 0) settle(STATE.night, true);
  firsts.set(mesh, counts.length);
  take(mesh);
}
const night = gather();
store('day', day.soup);
store('night', night.soup);
save('spots.f32', new Float32Array(spots));
save('links.u32', new Uint32Array(links));
save('counts.u8', new Uint8Array(counts));
save('modes.u8', new Uint8Array(modes));
const look = ({ sun, sunColour, sunIntensity, environment }: typeof DAY): object => ({ sun, colour: new THREE.Color(sunColour).toArray(), strength: sunIntensity, environment });
writeFileSync(join(out, 'plan.json'), JSON.stringify({ mark: BAKED.mark, lamps: night.lamps, day: look(DAY), dusk: look(DUSK), night: look(NIGHT), meshes: lit.map((mesh) => [mesh.taker.key, firsts.get(mesh) ?? 0, mesh.slots]) }));
console.log(JSON.stringify({ slots: counts.length, spots: spots.length / 6, dayTriangles: day.soup.paint.length / 3, nightTriangles: night.soup.paint.length / 3, lamps: night.lamps.length, meshes: lit.map(({ taker, slots }) => `${taker.key}:${slots}`) }));
