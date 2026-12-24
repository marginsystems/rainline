import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../../../sim/track.ts';
import { loadModel } from '../../render/models.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { dressStreet, openStreetCar, streetMaterial, streetUniforms, type StreetPart } from '../street-car.ts';
import { GROUND_SHADOW, groundShadowTexture } from '../ground-shadow.ts';
import { loadRigSheets } from '../rig-dress.ts';
import { isRig, openRig, rigIdentity, rigPaint } from '../rig-fleet.ts';
import { dressRig, rigMaterial, rigUniforms, type RigCoat } from '../rig-skin.ts';
import { PLATES } from '../traffic-plates.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { alongTrack, createHerds, createSpots, measure, patchesOf, type HerdPart, type Kept } from './herd.ts';
import { standBeside } from './retaining.ts';

export const PARKED = {
  from: 940, to: 1280, every: 6.1, filled: 0.76,
  lateral: 14.42, sway: 0.09, yaw: 0.022, y: 0.01,
  reach: 165,
  step: 5,
  turned: 0.025,
  folder: 'models/traffic',
  models: ['lido', 'lido-cross', 'corte', 'corte-estate', 'van'],
  weights: [0.34, 0.56, 0.78, 0.93, 1],
  close: 38,
  paints: [0xc9cbc8, 0x9aa0a5, 0x3f444b, 0x15171a, 0x1c2c45, 0x5d1a1a, 0x8c7d62, 0x2c3a33, 0xb9b2a2, 0x55585c],
  light: [0.36, 0.28, 0.2],
  shadow: [1.86, 4.6],
  seed: 377,
  along: 0.7,
  dust: 1.7,
  fill: [0.35, 0.65],
} as const;

export interface ParkedSlot {
  readonly station: number;
  readonly model: number;
  readonly paint: number;
  readonly lateral: number;
  readonly yaw: number;
}

export function planParking(): ParkedSlot[] {
  const random = seededRandom(PARKED.seed), { from, to, every, filled, weights, paints, lateral, sway, yaw } = PARKED, slots: ParkedSlot[] = [];
  for (let station: number = from; station < to; station += every) {
    const taken = random() < filled, pick = random(), paint = Math.floor(random() * paints.length), across = random() - 0.5, along = random() - 0.5, turn = random() - 0.5, facing = random() < PARKED.turned;
    if (taken) slots.push({ station: station + along * PARKED.along, model: weights.findIndex((weight) => pick < weight), paint, lateral: lateral + across * 2 * sway, yaw: turn * 2 * yaw + (facing ? Math.PI : 0) });
  }
  return slots;
}

export function partsOf(scene: THREE.Object3D): Map<THREE.Material, THREE.BufferGeometry> {
  const lists = new Map<THREE.Material, THREE.BufferGeometry[]>();
  scene.updateMatrixWorld(true);
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material)) return;
    const geometry = (object.geometry as THREE.BufferGeometry).clone().applyMatrix4(object.matrixWorld), material = object.material as THREE.Material;
    lists.set(material, [...lists.get(material) ?? [], geometry]);
  });
  return new Map([...lists].map(([material, geometries]) => [material, mergeGeometries(geometries)]));
}

export interface ParkedCars {
  readonly group: THREE.Group;
  update(station: number): void;
}

export function buildParkedCars(track: Track, shared: MirageUniforms): ParkedCars {
  const group = new THREE.Group(), slots = planParking(), paints = PARKED.paints.map((hex) => new THREE.Color(hex)), { light, shadow } = PARKED;
  const night = { world: 'night', fade: 'metres' } as const, colours = new Float32Array(slots.length * 3).fill(1), states = new Float32Array(slots.length * 4), herds = createHerds(shared, 'metres'), spots = createSpots(slots.length, (row, into) => {
    const slot = slots[row];
    if (!slot) return;
    const { stand, yaw, lift } = standBeside(track, slot.station, slot.lateral), [x, z] = stand.at(0, 0);
    into.makeRotationY(yaw + Math.PI / 2 + slot.yaw).setPosition(x, lift + PARKED.y, z);
    paints[slot.paint]?.toArray(colours, row * 3);
    states.set([row % PLATES.numbers.length, 0, 0, row * PARKED.dust], row * 4);
  });
  const lit = `totalEmissiveRadiance += diffuseColor.rgb * vec3(${light.join(', ')}) * (${PARKED.fill[0]} + ${PARKED.fill[1]} * max(dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 0.0));`;
  const show = (name: string, rows: readonly number[], parts: readonly HerdPart[], kept: readonly Kept[] = [], inner = 0, outer: number = PARKED.reach): void => {
    if (rows.length === 0 || parts.length === 0) return;
    measure(spots, rows, parts.map(({ geometry }) => geometry));
    for (const mesh of herds.add({ name, spots, patches: patchesOf(spots, rows), parts, kept, inner, outer, step: PARKED.step })) {
      mesh.layers.set(UNREFLECTED_LAYER);
      group.add(mesh);
    }
  };
  const load = async (name: string, model: number): Promise<void> => {
    const [{ scene }] = await Promise.all([loadModel(`${PARKED.folder}/${name}.glb`), loadRigSheets()]), rows = slots.flatMap((slot, row) => (slot.model === model ? [row] : [])), street = openStreetCar(scene), paint = { name: 'instanceColor', wide: 3, from: colours };
    if (street) {
      const uniforms = streetUniforms(street.axles, false), state = { name: 'aCar', wide: 4, from: states };
      const part = (of: StreetPart): HerdPart[] => {
        const geometry = street.parts.get(of);
        return geometry ? [{ geometry, material: dressStreet(finish(streetMaterial(of), shared, `parked-${name}-${of}`, { ...night, fragment: lit }), of, uniforms) }] : [];
      };
      show('parked', rows, part('Body'), [paint, state], 0, PARKED.close);
      show('parked', rows, [...part('Trim'), ...part('Glass')], [state], 0, PARKED.close);
      show('parked', rows, part('Far'), [paint, state], PARKED.close);
      return;
    }
    if (!isRig(name)) return;
    const uniforms = rigUniforms(name, false), rigs = new Float32Array(slots.length * 4), coats = new Float32Array(slots.length * 3), tint = new THREE.Color();
    for (const row of rows) {
      const { company, seed } = rigIdentity(name, row), plain = paints[slots[row]?.paint ?? 0];
      rigs.set([company, row % PLATES.numbers.length + seed, 0, row * PARKED.dust], row * 4);
      if (plain) rigPaint(name, company, plain, tint).toArray(coats, row * 3);
    }
    const { pieces } = openRig(scene, name), rig = { name: 'aRig', wide: 4, from: rigs }, coat = { name: 'aPaint', wide: 3, from: coats };
    const part = (of: RigCoat): HerdPart[] => pieces.flatMap(({ part: known, geometry, material }) => (known.coat === of && !known.inner ? [{ geometry, material: dressRig(finish(rigMaterial(of, name, material), shared, `parked-${name}-${of}-${known.role}`, { ...night, fragment: lit }), of, uniforms, known.role) }] : []));
    show('parked', rows, part('paint'), [coat, rig]);
    show('parked', rows, [...part('fitted'), ...part('glass')], [rig]);
  };
  const under = finish(new THREE.MeshStandardMaterial({ map: groundShadowTexture(), color: 0x000000, transparent: true, opacity: GROUND_SHADOW.opacity, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), shared, 'parked-shadow', night);
  show('flora', slots.map((_, row) => row), [{ geometry: new THREE.PlaneGeometry(shadow[0] * GROUND_SHADOW.spread[0], shadow[1] * GROUND_SHADOW.spread[1]).rotateX(-Math.PI / 2), material: under }]);
  if (typeof window !== 'undefined') void Promise.all(PARKED.models.map(load)).catch(console.error);
  return { group, update: (station) => herds.update(alongTrack(track, station, shared)) };
}
