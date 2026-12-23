import * as THREE from 'three';
import { mod } from '../../../sim/math.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { surfaceMaps } from '../surfaces.ts';
import { takesLight, WALL_FACES } from './baked.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { LAND } from './ground-plan.ts';
import { Solid, type Triple } from './solid.ts';

export const HARBOUR = {
  shownFrom: 868,
  rows: [{ station: 1806, lift: 3.4 }, { station: 1824, lift: 9.5 }, { station: 1843, lift: 18 }, { station: 1862, lift: 27 }],
  lateral: [17.5, 236],
  stepBack: 9,
  square: [2, 70, -0.04],
  retaining: { back: 67, lateral: [22, 84], height: 19 },
  paint: 2.5,
  quay: { depth: 9, top: 0.4 },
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

export function harbourPlace(track: Track): { readonly yaw: number; readonly place: (lateral: number, back: number) => readonly [number, number] } {
  const at = frameAlong(track, mod(HARBOUR.rows[0].station, track.length), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  return { yaw: Math.atan2(-at.tx, -at.tz), place: (lateral, back) => [at.x + at.nx * lateral + at.tx * back, at.z + at.nz * lateral + at.tz * back] };
}

export const quayTop = (level: number): number => (HARBOUR.rows[level]?.lift ?? 0) + (level === 0 ? -0.2 : 0.2);

export function planHarbour(track: Track): { readonly quay: Solid; readonly boats: { readonly x: number; readonly z: number; readonly yaw: number; readonly size: number; readonly paint: number; readonly mast: boolean }[] } {
  const random = seededRandom(515), quay = new Solid(), { yaw, place } = harbourPlace(track), [from, to] = HARBOUR.lateral;
  HARBOUR.rows.forEach((row, level) => {
    const [qx, qz] = place((from + level * HARBOUR.stepBack + to) / 2 - 1, row.station - HARBOUR.rows[0].station + (level === 0 ? 1 : 2)), high = quayTop(level), low = level === 0 ? LAND.seaLevel - 6 : (HARBOUR.rows[level - 1]?.lift ?? 0) - 1;
    quay.box({ x: qx, z: qz, y: (high + low) / 2, yaw, size: [to - from - level * HARBOUR.stepBack + 6, high - low, level === 0 ? 24 : 20], colour: HARBOUR.stone, cell: HARBOUR.cell });
  });
  const [left, right, level] = HARBOUR.square, [sx, sz] = place((left + right) / 2, 28);
  quay.box({ x: sx, z: sz, y: level - 0.5, yaw, size: [right - left, 1, 80], colour: HARBOUR.stone, cell: HARBOUR.cell });
  const { retaining } = HARBOUR, [rx, rz] = place((retaining.lateral[0] + retaining.lateral[1]) / 2, retaining.back);
  quay.box({ x: rx, z: rz, y: retaining.height / 2 - 1, yaw, size: [retaining.lateral[1] - retaining.lateral[0], retaining.height, 3], colour: HARBOUR.stone, cell: HARBOUR.cell });
  const boats = Array.from({ length: HARBOUR.boats }, () => {
    const near = random() < 0.62, lateral = near ? between(random, 20, 190) : between(random, -150, -22), back = near ? between(random, -34, -17) : between(random, -90, 70), [x, z] = place(lateral, back);
    return { x, z, yaw: yaw + (near ? between(random, -0.25, 0.25) : random() * 6.28), size: between(random, 5.2, 9.5), paint: Math.floor(random() * HARBOUR.hulls.length), mast: random() < 0.36 };
  });
  return { quay, boats };
}

export function hullGeometry(): THREE.BufferGeometry {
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
    solid.face([b, c, d, a], flat, white);
    solid.face([flip(a), flip(d), flip(c), flip(b)], flat, white);
    solid.face([flip(a), flip(b), b, a], flat, wood);
  }
  const [stern, bottom] = [deck[0], keel[0]];
  if (stern && bottom) solid.face([bottom, flip(bottom), flip(stern), stern], flat, white);
  solid.box({ x: 0, y: 0.21, z: 0.02, yaw: 0, size: [0.17, 0.15, 0.26], colour: [0.94, 0.92, 0.86] });
  solid.box({ x: 0, y: 0.23, z: 0.02, yaw: 0, size: [0.176, 0.05, 0.264], colour: [0.03, 0.04, 0.05] });
  return solid.geometry();
}

const QUAY = `vec2 quayBrick = vec2(vMirage.x + vMirage.z, vMirage.y) / vec2(0.58, 0.27);
quayBrick.x += 0.5 * mod(floor(quayBrick.y), 2.0);
vec2 quayJoint = min(fract(quayBrick), 1.0 - fract(quayBrick)) * vec2(0.58, 0.27), quayBlur = vec2(max(fwidth(vMirage.y), 0.01));
diffuseColor.rgb *= (0.86 + 0.22 * shardHash(floor(quayBrick))) * mix(0.74, 1.0, smoothstep(0.012, 0.03 + quayBlur.x, min(quayJoint.x, quayJoint.y)));
diffuseColor.rgb *= mix(vec3(0.42, 0.46, 0.36), vec3(1.0), smoothstep(-6.8, -5.0, vMirage.y));`;

export function buildHarbour(track: Track, shared: MirageUniforms): HarbourView {
  const group = new THREE.Group(), plan = planHarbour(track), vertex = { declare: 'attribute vec4 aTag;\nvarying vec4 vTag;\nvarying vec2 vFacade;\nvarying vec3 vFace;', body: 'vTag = aTag;\nvFacade = uv;\nvFace = normal;' };
  const skin = (solid: Solid, name: 'stucco', scale: number, key: string, options: FinishOptions): void => {
    const maps = surfaceMaps(name, 1 / scale), mesh = takesLight(new THREE.Mesh(solid.geometry(), finish(new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, color: new THREE.Color().setScalar(HARBOUR.paint), roughnessMap: maps.roughnessMap, vertexColors: true, roughness: 1 }), shared, key, { ...options, baked: true })), { key });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    group.add(mesh);
  };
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
