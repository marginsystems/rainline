import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../../../sim/track.ts';
import { loadModel } from '../../render/models.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { contactShadowTexture } from '../textures.ts';
import { TRAFFIC_FINISH, tuneTrafficMaterial } from '../traffic-materials.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { alongTrack, createHerds, createSpots, measure, patchesOf, type HerdPart, type Kept } from './herd.ts';
import { standBeside } from './retaining.ts';
import type { Triple } from './solid.ts';

export const PARKED = {
  from: 940, to: 1280, every: 6.1, filled: 0.76,
  lateral: 14.42, sway: 0.09, yaw: 0.022, y: 0.01,
  reach: 165,
  step: 5,
  turned: 0.025,
  folder: 'models/traffic',
  models: ['compact', 'hatch', 'sedan', 'wagon', 'van'],
  onePaint: 'compact',
  weights: [0.34, 0.6, 0.8, 0.93, 1],
  paints: [0xc9cbc8, 0x9aa0a5, 0x3f444b, 0x15171a, 0x1c2c45, 0x5d1a1a, 0x8c7d62, 0x2c3a33, 0xb9b2a2, 0x55585c],
  shades: [[1.35, 1.05, 0.88], [0.42, 0.34, 0.3], [1.9, 1.42, 1.16], [1.1, 0.26, 0.2], [0.8, 0.62, 0.52], [0.24, 0.2, 0.18]],
  light: [0.36, 0.28, 0.2],
  shadow: [2.3, 5.6],
  shadowOpacity: 0.8,
} as const;

export interface ParkedSlot {
  readonly station: number;
  readonly model: number;
  readonly paint: number;
  readonly lateral: number;
  readonly yaw: number;
}

export function planParking(): ParkedSlot[] {
  const random = seededRandom(377), { from, to, every, filled, weights, paints, lateral, sway, yaw } = PARKED, slots: ParkedSlot[] = [];
  for (let station: number = from; station < to; station += every) {
    const taken = random() < filled, pick = random(), paint = Math.floor(random() * paints.length), across = random() - 0.5, along = random() - 0.5, turn = random() - 0.5, facing = random() < PARKED.turned;
    if (taken) slots.push({ station: station + along * 0.7, model: weights.findIndex((weight) => pick < weight), paint, lateral: lateral + across * 2 * sway, yaw: turn * 2 * yaw + (facing ? Math.PI : 0) });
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
  const group = new THREE.Group(), slots = planParking(), paints = PARKED.paints.map((hex) => new THREE.Color(hex)), shades = PARKED.shades.map((shade: Triple) => new THREE.Color().setRGB(...shade)), { light, shadow } = PARKED;
  const night = { world: 'night', near: true, fade: 'metres' } as const, colours = new Float32Array(slots.length * 3).fill(1), herds = createHerds(shared, 'metres'), spots = createSpots(slots.length, (row, into) => {
    const slot = slots[row];
    if (!slot) return;
    const { stand, yaw, lift } = standBeside(track, slot.station, slot.lateral), [x, z] = stand.at(0, 0);
    into.makeRotationY(yaw + Math.PI / 2 + slot.yaw).setPosition(x, lift + PARKED.y, z);
    (PARKED.models[slot.model] === PARKED.onePaint ? shades[slot.paint % shades.length] : paints[slot.paint])?.toArray(colours, row * 3);
  });
  const show = (name: string, rows: readonly number[], parts: readonly HerdPart[], kept: readonly Kept[] = []): void => {
    if (rows.length === 0 || parts.length === 0) return;
    measure(spots, rows, parts.map(({ geometry }) => geometry));
    for (const mesh of herds.add({ name, spots, patches: patchesOf(spots, rows), parts, kept, outer: PARKED.reach, step: PARKED.step })) {
      mesh.layers.set(UNREFLECTED_LAYER);
      group.add(mesh);
    }
  };
  const load = async (name: string, model: number): Promise<void> => {
    const { scene } = await loadModel(`${PARKED.folder}/${name}.glb`), rows = slots.flatMap((slot, row) => (slot.model === model ? [row] : [])), tinted: HerdPart[] = [], other: HerdPart[] = [];
    for (const [material, geometry] of partsOf(scene)) {
      if (material.name === TRAFFIC_FINISH.interior || !(material instanceof THREE.MeshStandardMaterial)) continue;
      const { painted } = tuneTrafficMaterial(material);
      material.emissiveIntensity = 0.04;
      (painted || name === PARKED.onePaint ? tinted : other).push({
        geometry,
        material: finish(material, shared, `parked-${name}-${material.name}`, { ...night, fragment: `totalEmissiveRadiance += diffuseColor.rgb * vec3(${light.join(', ')}) * (0.35 + 0.65 * max(dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 0.0));` }),
      });
    }
    show('parked', rows, tinted, [{ name: 'instanceColor', wide: 3, from: colours }]);
    show('parked', rows, other);
  };
  const under = finish(new THREE.MeshStandardMaterial({ map: contactShadowTexture(), color: 0x000000, transparent: true, opacity: PARKED.shadowOpacity, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), shared, 'parked-shadow', night);
  show('flora', slots.map((_, row) => row), [{ geometry: new THREE.PlaneGeometry(shadow[0], shadow[1]).rotateX(-Math.PI / 2), material: under }]);
  if (typeof window !== 'undefined') void Promise.all(PARKED.models.map(load)).catch(console.error);
  return { group, update: (station) => herds.update(alongTrack(track, station, shared)) };
}
