import * as THREE from 'three';
import { mod } from '../../../sim/math.ts';
import { STATION } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { surfaceMaps } from '../surfaces.ts';
import { takesLight, WALL_FACES } from './baked.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { LAND } from './ground-plan.ts';
import { footprint, Solid, type Triple } from './solid.ts';

export const HARBOUR = {
  shownFrom: 868,
  rows: [{ station: 1806, lift: 3.4, storeys: [3, 5] }, { station: 1824, lift: 9.5, storeys: [3, 5] }, { station: 1843, lift: 18, storeys: [2, 4] }, { station: 1862, lift: 27, storeys: [2, 4] }],
  lateral: [17.5, 236],
  width: [8.5, 13.5],
  depth: [9.5, 13],
  storey: 3.3,
  gap: 0.35,
  stepBack: 2.5,
  square: [2, 70, -0.04],
  retaining: { back: 67, lateral: [8, 84], height: 19 },
  paint: 2.5,
  quay: { depth: 9, top: 0.4 },
  walls: [[0.8, 0.5, 0.33], [0.84, 0.66, 0.44], [0.72, 0.36, 0.25], [0.86, 0.76, 0.6], [0.78, 0.44, 0.3], [0.82, 0.58, 0.46], [0.88, 0.7, 0.4]],
  shutters: [[0.09, 0.2, 0.14], [0.2, 0.12, 0.07], [0.1, 0.2, 0.25]],
  tile: [0.46, 0.19, 0.11],
  stone: [0.74, 0.64, 0.5],
  boats: 46,
  hulls: [[0.86, 0.85, 0.8], [0.12, 0.28, 0.42], [0.62, 0.16, 0.1], [0.82, 0.72, 0.5], [0.1, 0.36, 0.34]],
  bob: [0.09, 0.05],
  cell: [3.2, 2.6],
} as const;

export interface HarbourView {
  readonly group: THREE.Group;
  update(station: number): void;
}

interface Stand {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly base: number;
  readonly width: number;
  readonly depth: number;
  readonly storeys: number;
}

function house(walls: Solid, trim: Solid, stand: Stand, random: Random): void {
  const paint: Triple = HARBOUR.walls[Math.floor(random() * HARBOUR.walls.length)] ?? HARBOUR.walls[0], shutter: Triple = HARBOUR.shutters[Math.floor(random() * HARBOUR.shutters.length)] ?? HARBOUR.shutters[0];
  const seed = random(), tall = stand.storeys * HARBOUR.storey + 0.6, top = stand.base + tall, cos = Math.cos(stand.yaw), sin = Math.sin(stand.yaw);
  const local = (across: number, forward: number): readonly [number, number] => [stand.x + across * cos + forward * sin, stand.z - across * sin + forward * cos];
  walls.prism(footprint(stand.x, stand.z, stand.yaw, stand.width, stand.depth), stand.base - 7, top, { tag: [seed, 0, 7, 0], colour: paint, cell: HARBOUR.cell }, false);
  const over = 0.55, half = stand.width / 2 + over, deep = stand.depth / 2 + over, rise = 1.7 + random() * 0.7, corner = (across: number, forward: number, y: number): Triple => { const [x, z] = local(across, forward); return [x, y, z]; };
  const ridge = Math.max(0, deep - half * 0.8), a = corner(-half, -deep, top), b = corner(half, -deep, top), c = corner(half, deep, top), d = corner(-half, deep, top), front = corner(0, ridge, top + rise), back = corner(0, -ridge, top + rise);
  const roof = { colour: HARBOUR.tile, tag: [seed, 1, 0, 0] } as const;
  trim.face([d, c, front], [[0, 0], [half * 2, 0], [half, 3]], roof);
  trim.face([b, a, back], [[0, 0], [half * 2, 0], [half, 3]], roof);
  trim.face([a, d, front, back], [[0, 0], [deep * 2, 0], [deep + ridge, 4], [deep - ridge, 4]], roof);
  trim.face([c, b, back, front], [[0, 0], [deep * 2, 0], [deep + ridge, 4], [deep - ridge, 4]], roof);
  trim.box({ x: stand.x, z: stand.z, y: top - 0.1, yaw: stand.yaw, size: [stand.width + 0.7, 0.22, stand.depth + 0.7], colour: [paint[0] * 0.8, paint[1] * 0.78, paint[2] * 0.74] });
  const columns = Math.max(2, Math.round(stand.width / 3.1)), step = stand.width / columns;
  for (let floor = 0; floor < stand.storeys; floor++) for (let column = 0; column < columns; column++) {
    const across = (column + 0.5) * step - stand.width / 2, y = stand.base + 0.7 + floor * HARBOUR.storey + 1.2, tallPane = floor === 1 ? 2.1 : 1.6;
    for (const side of [-1, 1]) {
      const [x, z] = local(across + side * 0.82, stand.depth / 2 + 0.05);
      trim.box({ x, z, y, yaw: stand.yaw, size: [0.52, tallPane, 0.08], colour: shutter });
    }
    const [sx, sz] = local(across, stand.depth / 2 + 0.1);
    trim.box({ x: sx, z: sz, y: y - tallPane / 2 - 0.08, yaw: stand.yaw, size: [1.35, 0.1, 0.26], colour: HARBOUR.stone });
    if (floor > 0 && random() < 0.22) {
      const [bx, bz] = local(across, stand.depth / 2 + 0.5);
      trim.box({ x: bx, z: bz, y: y - tallPane / 2 - 0.12, yaw: stand.yaw, size: [2.2, 0.14, 1], colour: HARBOUR.stone });
      const [rx, rz] = local(across, stand.depth / 2 + 0.97);
      for (let post = 0; post <= 9; post++) {
        const [px, pz] = local(across + (post / 9 - 0.5) * 2.1, stand.depth / 2 + 0.97);
        trim.box({ x: px, z: pz, y: y - tallPane / 2 + 0.4, yaw: stand.yaw, size: [0.04, 0.95, 0.04], colour: [0.05, 0.05, 0.05] });
      }
      trim.box({ x: rx, z: rz, y: y - tallPane / 2 + 0.88, yaw: stand.yaw, size: [2.2, 0.06, 0.06], colour: [0.05, 0.05, 0.05] });
    }
  }
}

export function planHarbour(track: Track): { readonly walls: Solid; readonly trim: Solid; readonly quay: Solid; readonly boats: { readonly x: number; readonly z: number; readonly yaw: number; readonly size: number; readonly paint: number; readonly mast: boolean }[] } {
  const random = seededRandom(515), walls = new Solid(), trim = new Solid(), quay = new Solid();
  const beside = (station: number, lateral: number): { x: number; z: number; yaw: number } => {
    const at = frameAlong(track, mod(station, track.length), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
    return { x: at.x + at.nx * lateral, z: at.z + at.nz * lateral, yaw: Math.atan2(-at.tx, -at.tz) };
  };
  const anchor = beside(HARBOUR.rows[0].station, 0), along = beside(HARBOUR.rows[0].station, 1), ax = along.x - anchor.x, az = along.z - anchor.z, bx = Math.sin(anchor.yaw), bz = Math.cos(anchor.yaw);
  const place = (lateral: number, back: number): readonly [number, number] => [anchor.x + ax * lateral - bx * back, anchor.z + az * lateral - bz * back];
  const [from, to] = HARBOUR.lateral;
  HARBOUR.rows.forEach((row, level) => {
    let lateral = from + level * HARBOUR.stepBack;
    while (lateral < to) {
      const width = between(random, ...HARBOUR.width), depth = between(random, ...HARBOUR.depth), [x, z] = place(lateral + width / 2, row.station - HARBOUR.rows[0].station + between(random, -1.2, 1.2));
      if (random() > 0.05 + level * 0.05) house(walls, trim, { x, z, yaw: anchor.yaw + between(random, -0.05, 0.05), base: row.lift, width, depth, storeys: Math.round(between(random, row.storeys[0] ?? 3, row.storeys[1] ?? 4)) }, random);
      lateral += width + HARBOUR.gap + (random() < 0.12 ? 3 : 0);
    }
    const [qx, qz] = place((from + level * HARBOUR.stepBack + to) / 2 - 1, row.station - HARBOUR.rows[0].station + (level === 0 ? 1 : 2)), high = row.lift + (level === 0 ? -0.2 : 0.2), low = level === 0 ? LAND.seaLevel - 6 : (HARBOUR.rows[level - 1]?.lift ?? 0) - 2;
    quay.box({ x: qx, z: qz, y: (high + low) / 2, yaw: anchor.yaw, size: [to - from - level * HARBOUR.stepBack + 6, high - low, level === 0 ? 24 : 20], colour: HARBOUR.stone, cell: HARBOUR.cell });
  });
  const [left, right, level] = HARBOUR.square, [sx, sz] = place((left + right) / 2, 28);
  quay.box({ x: sx, z: sz, y: level - 0.5, yaw: anchor.yaw, size: [right - left, 1, 80], colour: HARBOUR.stone, cell: HARBOUR.cell });
  const { retaining } = HARBOUR, [rx, rz] = place((retaining.lateral[0] + retaining.lateral[1]) / 2, retaining.back);
  quay.box({ x: rx, z: rz, y: retaining.height / 2 - 1, yaw: anchor.yaw, size: [retaining.lateral[1] - retaining.lateral[0], retaining.height, 3], colour: HARBOUR.stone, cell: HARBOUR.cell });
  const boats = Array.from({ length: HARBOUR.boats }, () => {
    const near = random() < 0.62, lateral = near ? between(random, 20, 190) : between(random, -150, -22), back = near ? between(random, -34, -17) : between(random, -90, 70), [x, z] = place(lateral, back);
    return { x, z, yaw: anchor.yaw + (near ? between(random, -0.25, 0.25) : random() * 6.28), size: between(random, 5.2, 9.5), paint: Math.floor(random() * HARBOUR.hulls.length), mast: random() < 0.36 };
  });
  return { walls, trim, quay, boats };
}

function hullGeometry(): THREE.BufferGeometry {
  const solid = new Solid(), rings = 9, deck: Triple[] = [], keel: Triple[] = [];
  const shape = (t: number): number => 0.17 * Math.sqrt(Math.max(0, 1 - Math.max(0, t * 2 - 0.75) ** 2 / 1.56)) * (t < 0.08 ? 0.82 : 1);
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, wide = i === rings ? 0.004 : shape(t);
    deck.push([wide, 0.13 + t * t * 0.07, t - 0.5]);
    keel.push([wide * 0.6, -0.06, t * 0.94 - 0.5]);
  }
  const white = { colour: [1, 1, 1] } as const, wood = { colour: [0.52, 0.36, 0.22] } as const, flat = [[0, 0], [1, 0], [1, 1], [0, 1]] as const, flip = ([x, y, z]: Triple): Triple => [-x, y, z];
  for (let i = 0; i < rings; i++) {
    const a = deck[i], b = deck[i + 1], c = keel[i + 1], d = keel[i];
    if (!a || !b || !c || !d) continue;
    solid.face([a, d, c, b], flat, white);
    solid.face([flip(b), flip(c), flip(d), flip(a)], flat, white);
    solid.face([a, b, flip(b), flip(a)], flat, wood);
  }
  const [stern, bottom] = [deck[0], keel[0]];
  if (stern && bottom) solid.face([stern, flip(stern), flip(bottom), bottom], flat, white);
  solid.box({ x: 0, y: 0.21, z: 0.02, yaw: 0, size: [0.17, 0.15, 0.26], colour: [0.94, 0.92, 0.86] });
  solid.box({ x: 0, y: 0.23, z: 0.02, yaw: 0, size: [0.176, 0.05, 0.264], colour: [0.03, 0.04, 0.05] });
  return solid.geometry();
}

const WINDOWS = `if (abs(vFace.y) < 0.5 && vFacade.y > vTag.z + 0.7) {
  vec2 quayBay = vec2(fract(vFacade.x / 3.1) * 3.1 - 1.55, mod(vFacade.y - vTag.z - 0.7, 3.3) - 1.2), quayCell = floor(vec2(vFacade.x / 3.1, (vFacade.y - vTag.z - 0.7) / 3.3));
  float quayTall = quayCell.y > 0.5 && quayCell.y < 1.5 ? 1.05 : 0.8, quaySoft = max(max(fwidth(vFacade.x), fwidth(vFacade.y)), 0.004);
  float quayPane = (1.0 - smoothstep(0.5 - quaySoft, 0.5 + quaySoft, abs(quayBay.x))) * (1.0 - smoothstep(quayTall - quaySoft, quayTall + quaySoft, abs(quayBay.y)));
  float quayBar = max(smoothstep(0.035, 0.035 + quaySoft, abs(quayBay.x)) * smoothstep(0.03, 0.03 + quaySoft, abs(quayBay.y - 0.25)), smoothstep(0.02, 0.06, quaySoft));
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.62, 0.55, 0.44), vec3(0.03, 0.036, 0.042), quayBar), quayPane * 0.94);
  roughnessFactor = mix(roughnessFactor, 0.14, quayPane * quayBar);
  float quayWho = shardHash(quayCell + vTag.x * 71.0);
  totalEmissiveRadiance += mix(vec3(1.0, 0.6, 0.27), vec3(1.0, 0.8, 0.56), fract(quayWho * 9.0)) * step(0.46, quayWho) * quayPane * quayBar * (0.4 + fract(quayWho * 31.0)) * uTurn;
}
float quayStain = smoothstep(0.35, 1.0, shardHash(floor(vFacade * vec2(0.9, 0.35)) + vTag.x)) * 0.12;
diffuseColor.rgb *= 1.0 - quayStain - 0.22 * exp(-max(vFacade.y - vTag.z, 0.0) * 0.6);`;

const QUAY = `vec2 quayBrick = vec2(vMirage.x + vMirage.z, vMirage.y) / vec2(0.92, 0.4);
quayBrick.x += 0.5 * mod(floor(quayBrick.y), 2.0);
vec2 quayJoint = min(fract(quayBrick), 1.0 - fract(quayBrick)) * vec2(0.92, 0.4), quayBlur = vec2(max(fwidth(vMirage.y), 0.01));
diffuseColor.rgb *= (0.86 + 0.22 * shardHash(floor(quayBrick))) * mix(0.74, 1.0, smoothstep(0.012, 0.03 + quayBlur.x, min(quayJoint.x, quayJoint.y)));
diffuseColor.rgb *= mix(vec3(0.42, 0.46, 0.36), vec3(1.0), smoothstep(-6.8, -5.0, vMirage.y));`;

export function buildHarbour(track: Track, shared: MirageUniforms): HarbourView {
  const group = new THREE.Group(), plan = planHarbour(track), vertex = { declare: 'attribute vec4 aTag;\nvarying vec4 vTag;\nvarying vec2 vFacade;\nvarying vec3 vFace;', body: 'vTag = aTag;\nvFacade = uv;\nvFace = normal;' };
  const skin = (solid: Solid, name: 'stucco', scale: number, key: string, options: FinishOptions): void => {
    const maps = surfaceMaps(name, 1 / scale), mesh = takesLight(new THREE.Mesh(solid.geometry(), finish(new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, color: new THREE.Color().setScalar(HARBOUR.paint), vertexColors: true, roughness: 0.93 }), shared, key, { ...options, baked: true })), { key });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    group.add(mesh);
  };
  skin(plan.walls, 'stucco', 4, 'harbour-wall', { vertex, declare: 'varying vec4 vTag;\nvarying vec2 vFacade;\nvarying vec3 vFace;', fragment: WINDOWS });
  skin(plan.trim, 'stucco', 3, 'harbour-trim', { vertex, declare: 'varying vec4 vTag;\nvarying vec2 vFacade;\nvarying vec3 vFace;', fragment: 'if (vTag.y > 0.5) diffuseColor.rgb *= 0.72 + 0.4 * abs(sin(vFacade.x * 11.0)) - 0.16 * step(0.82, fract(vFacade.y * 2.4)) + 0.14 * shardHash(floor(vFacade * vec2(3.5, 2.4)));' });
  skin(plan.quay, 'stucco', 5, 'harbour-quay', { fragment: QUAY });

  const paints = plan.boats.map((boat): THREE.Color => { const [r, g, b] = HARBOUR.hulls[boat.paint] ?? HARBOUR.hulls[0]; return new THREE.Color().setRGB(r, g, b); });
  const hulls = takesLight(new THREE.InstancedMesh(hullGeometry(), finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }), shared, 'boat', { baked: true }), plan.boats.length), { key: 'boat', faces: WALL_FACES });
  const masts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 6), finish(new THREE.MeshStandardMaterial({ color: 0xb9b2a4, roughness: 0.5 }), shared, 'mast', {}), plan.boats.length);
  paints.forEach((paint, i) => hulls.setColorAt(i, paint));
  for (const mesh of [hulls, masts]) {
    mesh.frustumCulled = false;
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  const matrix = new THREE.Matrix4(), place = new THREE.Vector3(), turn = new THREE.Quaternion(), roll = new THREE.Quaternion(), size = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), ahead = new THREE.Vector3(0, 0, 1);
  return {
    group,
    update(station) {
      group.visible = station > HARBOUR.shownFrom;
      if (!group.visible) return;
      const time = shared.uTime.value;
      plan.boats.forEach((boat, i) => {
        turn.setFromAxisAngle(up, boat.yaw).multiply(roll.setFromAxisAngle(ahead, Math.sin(time * 0.9 + i * 2.3) * HARBOUR.bob[1]));
        place.set(boat.x, LAND.seaLevel + Math.sin(time * 1.1 + i * 1.7) * HARBOUR.bob[0], boat.z);
        hulls.setMatrixAt(i, matrix.compose(place, turn, size.setScalar(boat.size)));
        place.y += boat.size * 0.72;
        masts.setMatrixAt(i, matrix.compose(place, turn, boat.mast ? size.set(0.09, boat.size * 1.15, 0.09) : size.setScalar(0.0001)));
      });
      hulls.instanceMatrix.needsUpdate = masts.instanceMatrix.needsUpdate = true;
    },
  };
}
