import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { contactShadowTexture } from '../textures.ts';
import { TRAFFIC_FINISH, tuneTrafficMaterial } from '../traffic-materials.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { standBeside } from './retaining.ts';
import type { Triple } from './solid.ts';
import { createSpan, spanMesh, type SpanRow } from './span.ts';

export const PARKED = {
  from: 940, to: 1280, every: 6.1, filled: 0.76,
  lateral: 14.42, sway: 0.09, yaw: 0.022, y: 0.01,
  reach: [0, 165],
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

function partsOf(scene: THREE.Object3D): Map<THREE.Material, THREE.BufferGeometry> {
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
  const group = new THREE.Group(), slots = planParking(), updates: ((station: number) => void)[] = [], paints = PARKED.paints.map((hex) => new THREE.Color(hex)), { light, shadow } = PARKED;
  const shades = PARKED.shades.map((shade: Triple) => new THREE.Color().setRGB(...shade));
  const rowOf = (slot: ParkedSlot): SpanRow => {
    const { stand, yaw, lift } = standBeside(track, slot.station, slot.lateral), [x, z] = stand.at(0, 0), colour = PARKED.models[slot.model] === PARKED.onePaint ? shades[slot.paint % shades.length] : paints[slot.paint];
    const matrix = new THREE.Matrix4().makeRotationY(yaw + Math.PI / 2 + slot.yaw).setPosition(x, lift + PARKED.y, z);
    return { station: slot.station, matrix, ...(colour ? { colour } : {}) };
  };
  const show = (mesh: THREE.InstancedMesh): THREE.InstancedMesh => {
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
    return mesh;
  };
  const load = async (name: string, model: number): Promise<void> => {
    const { scene } = await new GLTFLoader().loadAsync(`${PARKED.folder}/${name}.glb`), rows = slots.filter((slot) => slot.model === model).map(rowOf), meshes: THREE.InstancedMesh[] = [];
    for (const [material, geometry] of partsOf(scene)) {
      if (material.name === TRAFFIC_FINISH.interior || !(material instanceof THREE.MeshStandardMaterial)) continue;
      const { painted } = tuneTrafficMaterial(material);
      material.emissiveIntensity = 0.04;
      const mesh = show(spanMesh(geometry, finish(material, shared, `parked-${name}-${material.name}`, { world: 'night', near: true, fragment: `totalEmissiveRadiance += diffuseColor.rgb * vec3(${light.join(', ')}) * (0.35 + 0.65 * max(dot(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)), 0.0));` }), rows.length));
      if (painted || name === PARKED.onePaint) mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      meshes.push(mesh);
    }
    const plain = rows.map(({ station, matrix }) => ({ station, matrix })), tinted = meshes.filter((mesh) => mesh.instanceColor), other = meshes.filter((mesh) => !mesh.instanceColor);
    updates.push(createSpan(rows, [{ reach: PARKED.reach, meshes: tinted }]), createSpan(plain, [{ reach: PARKED.reach, meshes: other }]));
  };
  const under = finish(new THREE.MeshStandardMaterial({ map: contactShadowTexture(), color: 0x000000, transparent: true, opacity: PARKED.shadowOpacity, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), shared, 'parked-shadow', { world: 'night', near: true });
  const shade = show(spanMesh(new THREE.PlaneGeometry(shadow[0], shadow[1]).rotateX(-Math.PI / 2), under, slots.length));
  shade.name = 'flora';
  updates.push(createSpan(slots.map(rowOf).map(({ station, matrix }) => ({ station, matrix })), [{ reach: PARKED.reach, meshes: [shade] }]));
  if (typeof window !== 'undefined') void Promise.all(PARKED.models.map(load)).catch(console.error);
  return { group, update: (station) => updates.forEach((update) => update(station)) };
}
