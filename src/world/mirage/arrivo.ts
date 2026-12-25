import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { CLOTH_SHEET } from './festa-art.ts';
import type { Cloth, Hold } from './festa-cloth.ts';
import { block, RIG, ropeAlong, standing } from './festa-rig.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber } from './glsl.ts';
import type { LandmarkMaker } from './landmarks.ts';
import { footing } from './roadside-plan.ts';
import type { Triple } from './solid.ts';

export const GATE = {
  station: 0,
  lateral: 13.3,
  deep: 0.46,
  low: 9,
  sunk: 2.4,
  pitch: 0.58,
  chord: 0.054,
  lace: 0.024,
  sides: 8,
  steel: { colour: [0.55, 0.56, 0.555], rough: 0.42, metal: 0.3, clear: 1.3, least: 0.02 },
  cloth: { size: [13.4, 2.1], under: 0.1, off: 0.29, hem: 0.012, steps: [64, 8], free: 0.05, run: [0.5, 0.2], phases: [0.37, 0.81] },
  ties: { every: 0.96, inset: 0.08, down: 0.55 },
  ballast: { size: [1.16, 0.5, 1.3], plate: [0.74, 0.03, 0.74], colour: [0.4, 0.385, 0.35] },
} as const;

export interface Tube {
  readonly from: Triple;
  readonly to: Triple;
  readonly thick: number;
}

const along = (from: Triple, way: Triple, share: number): Triple => [from[0] + way[0] * share, from[1] + way[1] * share, from[2] + way[2] * share];

export function lattice(corners: readonly [Triple, Triple, Triple, Triple], way: Triple): Tube[] {
  const { chord, lace, pitch } = GATE, bays = Math.max(1, Math.round(Math.hypot(...way) / pitch)), tubes: Tube[] = corners.map((corner) => ({ from: corner, to: along(corner, way, 1), thick: chord }));
  corners.forEach((corner, i) => {
    const next = corners[(i + 1) % corners.length] ?? corner;
    for (let bay = 0; bay < bays; bay++) {
      const [near, far] = bay % 2 === 0 ? [corner, next] : [next, corner];
      tubes.push({ from: along(near, way, bay / bays), to: along(far, way, (bay + 1) / bays), thick: lace });
    }
    for (const end of [0, 1]) tubes.push({ from: along(corner, way, end), to: along(next, way, end), thick: lace });
  });
  return tubes;
}

export function planTruss(): Tube[] {
  const { lateral, deep, low, sunk } = GATE, half = deep / 2, end = lateral + half;
  const beam = lattice([[-end, low, -half], [-end, low + deep, -half], [-end, low + deep, half], [-end, low, half]], [end * 2, 0, 0]);
  const tower = (x: number): Tube[] => lattice([[x - half, -sunk, -half], [x + half, -sunk, -half], [x + half, -sunk, half], [x - half, -sunk, half]], [0, low + sunk, 0]);
  return [...beam, ...tower(-lateral), ...tower(lateral)];
}

const UP = new THREE.Vector3(0, 1, 0);

export function tubeMatrix({ from, to, thick }: Tube, place: THREE.Matrix4): THREE.Matrix4 {
  const start = new THREE.Vector3(...from), way = new THREE.Vector3(...to).sub(start), long = way.length();
  return new THREE.Matrix4().compose(start.addScaledVector(way, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, way.normalize()), new THREE.Vector3(thick, long, thick)).premultiply(place);
}

const LEAN = Math.asin((GATE.cloth.off - GATE.cloth.hem) / GATE.cloth.size[1]), HEM = GATE.low - GATE.cloth.under - GATE.cloth.size[1] * Math.cos(LEAN);

export const gateHold: Hold = (across, down) => GATE.cloth.free * Math.sin(Math.PI * across) * Math.sin(Math.PI * down);

export function gateCloth(track: Track): Cloth[] {
  const { station, low, cloth: { size, under, off, steps, run, phases } } = GATE, place = standing(track, station);
  return phases.map((phase, i) => ({
    place: place.clone().multiply(new THREE.Matrix4().makeRotationY(i * Math.PI)).multiply(new THREE.Matrix4().makeRotationX(LEAN).setPosition(0, low - under, off)),
    size, cell: CLOTH_SHEET.arrivo, steps, hold: gateHold, run, strength: 1, phase,
  }));
}

export function gateRopes(track: Track): THREE.Matrix4[] {
  const { station, lateral, deep, low, cloth: { size: [wide], under, off, hem }, ties } = GATE, place = standing(track, station), half = wide / 2, last = half - ties.inset, count = Math.round(last * 2 / ties.every), ropes: THREE.Matrix4[] = [];
  const line = (from: Triple, to: Triple): void => { ropes.push(...ropeAlong((share) => along(from, [to[0] - from[0], to[1] - from[1], to[2] - from[2]], share), place, 1)); };
  for (const z of [off, -off]) {
    for (let i = 0; i <= count; i++) {
      const x = -last + i / count * last * 2;
      line([x, low - under, z], [x, low, Math.sign(z) * deep / 2]);
    }
    for (const side of [-1, 1]) line([side * half, HEM, Math.sign(z) * hem], [side * (lateral - deep / 2), HEM - ties.down, Math.sign(z) * deep / 2]);
  }
  return ropes;
}

export function gateFeet(track: Track): THREE.BufferGeometry[] {
  const { station, lateral, ballast: { size, plate, colour } } = GATE, ground = footing(station, lateral), place = standing(track, station);
  return [block([-lateral, ground, 0], size, colour), block([-lateral, ground + size[1] / 2 + plate[1] / 2, 0], plate, RIG.iron)].map((piece) => piece.applyMatrix4(place));
}

function steel(shared: MirageUniforms): THREE.MeshStandardMaterial {
  const { colour, rough, metal, clear, least } = GATE.steel;
  return finish(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...colour), roughness: rough, metalness: metal, alphaToCoverage: true }), shared, 'arrivo-steel', {
    family: 'strands', world: 'day', probes: true, open: 1, slim: true, fragment: `diffuseColor.rgb /= max(vSlim, ${glslNumber(least)});
diffuseColor.a *= clamp(vSlim * ${glslNumber(clear)}, 0.0, 1.0);
${DAY_FILL_GLSL}`,
  });
}

export const buildGate: LandmarkMaker = ({ track, shared }) => {
  const group = new THREE.Group(), tubes = planTruss(), place = standing(track, GATE.station);
  const truss = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.5, 1, GATE.sides, 1, true), steel(shared), tubes.length);
  tubes.forEach((tube, i) => truss.setMatrixAt(i, tubeMatrix(tube, place)));
  truss.name = 'arrivo-truss';
  truss.castShadow = truss.receiveShadow = true;
  truss.layers.set(UNREFLECTED_LAYER);
  group.name = 'arrivo';
  group.add(truss);
  return { group, overlays: [truss], update({ night }) { group.visible = night < 1; } };
};
