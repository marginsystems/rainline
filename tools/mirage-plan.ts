import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MIRAGE_COAST, roadLift } from '../sim/mirage/course.ts';
import { buildTrack } from '../sim/track.ts';
import { PlanarReflection } from '../src/render/reflection.ts';
import { BAKED, collectLit, giverOf, signatureOf, type LightGiver, type LitMesh } from '../src/world/mirage/baked.ts';
import { lerp, smoothstep } from '../sim/math.ts';
import { buildBridge } from '../src/world/mirage/bridge.ts';
import { buildCoast } from '../src/world/mirage/coast.ts';
import { createMirageUniforms } from '../src/world/mirage/finish.ts';
import { FOOTING } from '../src/world/mirage/footing.ts';
import { PAPER } from '../src/world/mirage/paper-lanterns.ts';
import { STREET_FLAGS } from '../src/world/mirage/street-flags.ts';
import { buildGround } from '../src/world/mirage/ground.ts';
import { coarseLocator, harbourSite, inHeadland, insideHarbour, LAND, overWater } from '../src/world/mirage/ground-plan.ts';
import { buildHarbour, quaySolid } from '../src/world/mirage/harbour.ts';
import { buildNight, RAIL_LAMPS } from '../src/world/mirage/night.ts';
import { mirageAssets, prepareMirage } from '../src/world/mirage/assets.ts';
import { atMouth, mouths } from '../src/world/mirage/mouth.ts';
import { mouthBanks } from '../src/world/mirage/mouth-slope.ts';
import { PLANT_ROW } from '../src/world/mirage/dress.ts';
import { PROBES, probeSpot } from '../src/world/mirage/probes.ts';
import { townShare } from './coast/land.ts';
import { LIGHT_POINTS, lightPoints } from './light-points.ts';
import { DAY, DUSK, NIGHT, SKY_SHOT, skyTurn } from '../src/world/mirage/sky.ts';
import { buildTunnel } from '../src/world/mirage/tunnel.ts';

type Triple = readonly [number, number, number];

const MAPS: Readonly<Record<string, Triple>> = {
  rock: [0.13, 0.08, 0.045], grass: [0.31, 0.23, 0.1], stucco: [0.26, 0.21, 0.17], concrete: [0.25, 0.22, 0.19], sidewalk: [0.23, 0.2, 0.18], asphalt: [0.1, 0.095, 0.09], house: [0.62, 0.55, 0.48], land: [0.2, 0.165, 0.1], stone: [0.3, 0.24, 0.175], town: [0.5, 0.36, 0.28], leaf: [0.075, 0.085, 0.036],
};
const SURFACE: Readonly<Record<string, string>> = {
  land: 'land', rocks: 'stone', town: 'town', leaves: 'leaf', verge: 'land',
  cliff: 'rock', 'cliff-dusk': 'rock', shore: 'rock', 'shore-dusk': 'rock', bank: 'stone', terraces: 'land', hill: 'grass', cape: 'grass', ridge: 'grass', plaster: 'stucco', murals: 'stucco', parapet: 'stucco', roadside: 'stone',
  headwall: 'stone', 'front-plates': 'concrete', 'bridge-curb': 'concrete', 'bridge-piers': 'concrete', barrier: 'concrete', monorail: 'concrete', trim: 'concrete', facade: 'concrete', paving: 'sidewalk', quay: 'sidewalk', pier: 'sidewalk', road: 'asphalt', house: 'house', 'harbour-wall': 'stucco', 'harbour-trim': 'stucco', 'harbour-quay': 'stucco',
};
const GLOW = { shop: [0.34, 0.22, 0.12], room: [0.062, 0.041, 0.022], house: [0.05, 0.03, 0.014] } as const;
const OFFSET = 0.07, INWARD = 0.2, STATE = { day: 100, night: 1560, tunnel: 890 } as const, LATE = ['barrier', 'monorail'], UNBAKED = ['flora', 'paint', 'bridge-footings', 'bridge-gussets', FOOTING.name, STREET_FLAGS.name, PAPER.name, RAIL_LAMPS.name];
const BESIDE = { flank: [16, 50], out: [-24, 16] } as const;
const SOUP = { reach: 900, flat: 1e-7, brightest: 0.9, sea: [0.03, 0.06, 0.07] } as const;

const handler: ProxyHandler<object> = {
  get: (_, key) => key === 'measureText' ? () => ({ width: 40 }) : key === 'getImageData' || key === 'createImageData' ? (...size: number[]) => ({ data: new Uint8ClampedArray((size.at(-2) ?? 1) * (size.at(-1) ?? 1) * 4), width: size.at(-2), height: size.at(-1) }) : () => new Proxy({}, handler),
  set: () => true,
};
const element = (): object => ({ width: 1, height: 1, style: {}, getContext: () => new Proxy({}, handler), addEventListener: () => undefined, removeEventListener: () => undefined });
Object.assign(globalThis, { document: { createElement: element, createElementNS: element, fonts: { ready: Promise.resolve(), load: () => Promise.resolve([]) } } });

const bytesOf = (path: string): ArrayBuffer => {
  const file = readFileSync(join('public', path));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
};
globalThis.fetch = async (path) => new Response(bytesOf(String(path)));
Reflect.set(THREE.ImageLoader.prototype, 'loadAsync', async () => element());
Reflect.set(GLTFLoader.prototype, 'parseAsync', async () => ({ scene: new THREE.Group() }));
await prepareMirage();

const FAR_OFF = 1e6;
const CROWNS: Readonly<Record<string, readonly [number, number, number]>> = { lucida: [0.62, 0.55, 0.62], burchell: [0.62, 0.6, 0.62], didelta: [0.45, 0.4, 0.45], scrub: [0.9, 0.7, 0.7], umbrella: [4.4, 9.4, 1.3], cypress: [0.9, 4.4, 4], olive: [1.8, 3, 1.5], bougain: [1.4, 0.8, 0.7] };

function crowns(): THREE.InstancedMesh {
  const { plants, note } = mirageAssets().dress, wide = Object.keys(PLANT_ROW).length, places: THREE.Matrix4[] = [];
  for (let at = 0; at < plants.length; at += wide) {
    const crown = CROWNS[(note.plants[plants[at + PLANT_ROW.piece] ?? 0] ?? '').split('-')[0] ?? ''], scale = plants[at + PLANT_ROW.scale] ?? 1;
    if (crown) places.push(new THREE.Matrix4().makeScale(crown[0] * scale, crown[2] * scale, crown[0] * scale).setPosition(plants[at + PLANT_ROW.x] ?? 0, (plants[at + PLANT_ROW.y] ?? 0) + crown[1] * scale, plants[at + PLANT_ROW.z] ?? 0));
  }
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial(), places.length);
  mesh.name = 'leaves';
  places.forEach((place, i) => mesh.setMatrixAt(i, place));
  return mesh;
}

const track = buildTrack(MIRAGE_COAST), shared = createMirageUniforms(), reflection = new PlanarReflection(0);
const ground = buildGround(track, reflection, shared), tunnel = buildTunnel(track, shared), coast = buildCoast(track, shared, mirageAssets()), harbour = buildHarbour(track, shared), city = buildNight(track, shared), bridge = buildBridge(track, shared);
coast.group.add(crowns());
bridge.asBaked();
const root = new THREE.Group();
root.add(ground.group, tunnel.group, coast.group, city.group, bridge.group, harbour.group);

export const BAKE_WORLD = { root, track, shared } as const;

const settle = (station: number, dark: boolean): void => {
  shared.uTurn.value = dark ? 1 : 0;
  ground.update(station, 0, { x: FAR_OFF, z: FAR_OFF, yaw: 0 });
  tunnel.update(dark ? STATE.tunnel : station);
  coast.update(dark ? STATE.tunnel : station, !dark, { x: FAR_OFF, z: FAR_OFF, yaw: 0, detail: 1 });
  city.update(station, dark);
  bridge.update(dark ? 1 : 0, 0, 1080);
  harbour.update(2400);
  root.updateMatrixWorld(true);
};

settle(STATE.night, true);
settle(STATE.day, false);
const lit = collectLit(root), keys = new Map(lit.map(({ mesh, taker }) => [mesh, taker.key]));
const spots: number[] = [], counts: number[] = [], modes: number[] = [], slots: number[] = [], links: number[] = [], matrix = new THREE.Matrix4(), instance = new THREE.Matrix4(), turn = new THREE.Matrix3();

function vertexSpots(mesh: THREE.Mesh): void {
  const position = mesh.geometry.getAttribute('position'), normal = mesh.geometry.getAttribute('normal'), index = mesh.geometry.getIndex(), corners = index ? index.count : position.count, { of, first } = lightPoints(mesh.geometry), base = counts.length;
  const middle = new Float64Array(first.length * 4), p = new THREE.Vector3(), n = new THREE.Vector3(), one = new THREE.Vector3(), other = new THREE.Vector3();
  for (let i = 0; i < corners; i += 3) {
    const tri = [0, 1, 2].map((k) => index ? index.getX(i + k) : i + k);
    for (const at of tri) for (const from of tri) {
      const point = (of[at] ?? 0) * 4;
      middle[point] = (middle[point] ?? 0) + position.getX(from);
      middle[point + 1] = (middle[point + 1] ?? 0) + position.getY(from);
      middle[point + 2] = (middle[point + 2] ?? 0) + position.getZ(from);
      middle[point + 3] = (middle[point + 3] ?? 0) + 1;
    }
    for (const [a = 0, b = 0] of [[tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]]) if (index || of[a] !== of[b] && one.fromBufferAttribute(position, a).distanceTo(other.fromBufferAttribute(position, b)) < LIGHT_POINTS.reach) links.push(base + (of[a] ?? 0), base + (of[b] ?? 0));
  }
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material, both = material?.side === THREE.DoubleSide;
  first.forEach((vertex, i) => {
    const share = middle[i * 4 + 3] || 1;
    p.fromBufferAttribute(position, vertex).lerp(new THREE.Vector3((middle[i * 4] ?? 0) / share, (middle[i * 4 + 1] ?? 0) / share, (middle[i * 4 + 2] ?? 0) / share), middle[i * 4 + 3] ? INWARD : 0);
    n.fromBufferAttribute(normal, vertex).normalize();
    for (const side of both ? [1, -1] : [1]) spots.push(p.x + n.x * side * OFFSET, p.y + n.y * side * OFFSET, p.z + n.z * side * OFFSET, n.x * side, n.y * side, n.z * side);
    counts.push(both ? 2 : 1);
    modes.push(both ? 1 : 0);
  });
  for (const point of of) slots.push(base + point);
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
    slots.push(counts.length);
    counts.push(faces.length);
    modes.push(3);
  }
}

export interface Soup { readonly corners: number[]; readonly paint: number[]; readonly glow: number[] }

interface Lamp extends LightGiver { readonly at: Triple }

function gather(): { readonly soup: Soup; readonly lamps: Lamp[] } {
  const soup: Soup = { corners: [], paint: [], glow: [] }, lamps: Lamp[] = [], p = new THREE.Vector3(), tint = new THREE.Color();
  const shown = (object: THREE.Object3D | null): boolean => object === null || (object.visible && shown(object.parent));
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !shown(object)) return;
    const key = keys.get(object) ?? object.name, giver = giverOf(object), material = Array.isArray(object.material) ? object.material[0] : object.material;
    if (UNBAKED.includes(key) || !(material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial)) return;
    const geometry: THREE.BufferGeometry = object.geometry, position = geometry.getAttribute('position'), index = geometry.getIndex(), colours = key === 'town' ? undefined : geometry.getAttribute('color'), tags = geometry.getAttribute('aTag'), uv = geometry.getAttribute('uv'), cut = geometry.getAttribute('aCut'), fade = geometry.getAttribute('aFade');
    const map = MAPS[SURFACE[key] ?? ''] ?? [1, 1, 1], shines = material instanceof THREE.MeshBasicMaterial, copies = object instanceof THREE.InstancedMesh ? object.count : 1, corners = index ? index.count : position.count;
    for (let copy = 0; copy < copies; copy++) {
      matrix.copy(object.matrixWorld);
      tint.copy(material.color);
      if (object instanceof THREE.InstancedMesh) {
        object.getMatrixAt(copy, instance);
        matrix.multiply(instance);
        if (Math.abs(instance.determinant()) < SOUP.flat) continue;
        if (object.instanceColor) tint.multiply(new THREE.Color(object.instanceColor.getX(copy), object.instanceColor.getY(copy), object.instanceColor.getZ(copy)));
        if (giver && shared.uTurn.value > 0) lamps.push({ at: p.setFromMatrixPosition(matrix).toArray(), ...giver });
      }
      for (let i = 0; i < corners; i += 3) {
        const first = index ? index.getX(i) : i;
        if (shared.uTurn.value > 0 && (cut ? cut.getX(first) : fade ? fade.getW(first) : 0) > 0.5) continue;
        for (let k = 0; k < 3; k++) soup.corners.push(...p.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(matrix).toArray());
        const paint = colours ? [colours.getX(first), colours.getY(first), colours.getZ(first)] : [1, 1, 1], colour = [tint.r * map[0], tint.g * map[1], tint.b * map[2]].map((value, k) => Math.min(SOUP.brightest, value * (paint[k] ?? 1)));
        soup.paint.push(...(shines ? [0, 0, 0] : colour));
        const lights = shared.uTurn.value > 0 && !giver;
        if (lights && key === 'facade' && tags && uv) soup.glow.push(...(uv.getY(first) < tags.getW(first) ? [0, 0, 0] : uv.getY(first) < tags.getZ(first) - 0.5 ? GLOW.shop : GLOW.room));
        else if (lights && key === 'town') soup.glow.push(...GLOW.house);
        else soup.glow.push(...(shines && lights && tint.r < 8 ? [tint.r * 0.5, tint.g * 0.5, tint.b * 0.5] : [0, 0, 0]));
      }
    }
  });
  const { reach } = SOUP, level = LAND.seaLevel;
  soup.corners.push(-reach, level, -reach, -reach, level, reach, reach, level, reach, -reach, level, -reach, reach, level, reach, reach, level, -reach);
  soup.paint.push(...SOUP.sea, ...SOUP.sea);
  soup.glow.push(0, 0, 0, 0, 0, 0);
  return { soup, lamps };
}

const day = gather();
const isLate = (mesh: LitMesh): boolean => LATE.includes(mesh.taker.key), take = ({ mesh, taker }: LitMesh): void => mesh instanceof THREE.InstancedMesh ? instanceSpots(mesh, taker.faces ?? []) : vertexSpots(mesh);
const order = [...lit.filter((mesh) => !isLate(mesh)), ...lit.filter(isLate)], firsts = new Map<LitMesh, number>();
for (const mesh of order) {
  if (isLate(mesh) && shared.uTurn.value === 0) settle(STATE.night, true);
  firsts.set(mesh, slots.length);
  take(mesh);
}
const night = gather();

const probeFirst = spots.length / 6;
function floorOver(): (x: number, z: number) => number {
  const cell = PROBES.half * 2 / PROBES.size, heights = new Float32Array(PROBES.size * PROBES.size).fill(LAND.seaLevel), land = mirageAssets().land.geometry, terraces = coast.group.children.find((object) => object instanceof THREE.Mesh && keys.get(object) === 'terraces');
  if (!(terraces instanceof THREE.Mesh)) throw new Error('The coast has no terraces');
  for (const geometry of [land, terraces.geometry as THREE.BufferGeometry, quaySolid(track).geometry(), ...mouthBanks(track, land), ...rocksBeside()]) raise(geometry, cell, heights);
  return (x, z) => heights[Math.floor((z + PROBES.half) / cell) * PROBES.size + Math.floor((x + PROBES.half) / cell)] ?? LAND.seaLevel;
}

function rocksBeside(): THREE.BufferGeometry[] {
  const ends = mouths(track), found: THREE.BufferGeometry[] = [], { flank, out } = BESIDE, within = (value: number, [from, to]: readonly [number, number]): boolean => value > from && value < to;
  coast.group.traverse((object) => {
    if (!(object instanceof THREE.InstancedMesh) || object.name !== 'rocks') return;
    for (let i = 0; i < object.count; i++) {
      object.getMatrixAt(i, instance);
      const [x, y, z] = new THREE.Vector3().setFromMatrixPosition(instance).toArray();
      if (ends.some((mouth) => { const [s, , ahead] = atMouth(mouth, x, y, z); return within(s * mouth.sea, flank) && within(ahead, out); })) found.push(object.geometry.clone().applyMatrix4(instance));
    }
  });
  return found;
}

function raise(geometry: THREE.BufferGeometry, cell: number, heights: Float32Array): void {
  const position = geometry.getAttribute('position'), index = geometry.getIndex(), corner = (i: number): number => index?.getX(i) ?? i;
  for (let i = 0; i < (index?.count ?? position.count); i += 3) {
    const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)] as const, ax = position.getX(a), az = position.getZ(a), bx = position.getX(b), bz = position.getZ(b), cx = position.getX(c), cz = position.getZ(c), area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(area) < SOUP.flat) continue;
    const column = (x: number): number => Math.floor((x + PROBES.half) / cell);
    for (let row = Math.max(0, column(Math.min(az, bz, cz))); row <= Math.min(PROBES.size - 1, column(Math.max(az, bz, cz))); row++) for (let col = Math.max(0, column(Math.min(ax, bx, cx))); col <= Math.min(PROBES.size - 1, column(Math.max(ax, bx, cx))); col++) {
      const [x, z] = probeSpot(col, row), u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area, v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const at = row * PROBES.size + col;
      heights[at] = Math.max(heights[at] ?? 0, position.getY(a) * (1 - u - v) + position.getY(b) * u + position.getY(c) * v);
    }
  }
}
const floor = floorOver(), nearRoad = coarseLocator(track), site = harbourSite(track);
for (const way of PROBES.ways) for (let row = 0; row < PROBES.size; row++) for (let column = 0; column < PROBES.size; column++) {
  const [x, z] = probeSpot(column, row), at = nearRoad(x, z), road = Math.abs(at.lateral) < 13 && !inHeadland(at.station) && overWater(at.station) < 0.5 ? roadLift(at.station) : LAND.seaLevel;
  spots.push(x, Math.max(floor(x, z), road) + lerp(PROBES.lift, PROBES.townLift, insideHarbour(site(x, z)) ? 1 : smoothstep(0.1, 0.5, townShare(x, z))), z, ...way);
}
const look = ({ sun, sunColour, sunIntensity, environment }: typeof DAY) => ({ sun, colour: new THREE.Color(sunColour).toArray(), strength: sunIntensity, environment });

const looks = [look(DAY), look(DUSK), look(NIGHT)], [daylight, dusk, moonlight] = looks;
const signature = signatureOf([spots, day.soup.corners, day.soup.paint, night.soup.corners, night.soup.paint, night.soup.glow, night.lamps.flatMap(({ at, candela, colour, down }) => [...at, candela, ...colour, down ? 1 : 0]), looks.flatMap(({ sun, colour, strength, environment }) => [...sun, ...colour, strength, environment])]);

export const BAKE_PLAN = {
  day: day.soup, night: night.soup, spots, links, counts, modes, slots,
  plan: {
    mark: BAKED.mark, signature, probes: { first: probeFirst, size: PROBES.size, ways: PROBES.ways.length, range: PROBES.range }, photo: { ...SKY_SHOT.day, turn: skyTurn.day, haze: SKY_SHOT.dayHaze, shoulder: SKY_SHOT.shoulder },
    lamps: night.lamps, day: daylight, dusk, night: moonlight, meshes: lit.map((mesh) => [mesh.taker.key, firsts.get(mesh) ?? 0, mesh.slots] as const) },
};
