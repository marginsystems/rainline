import * as THREE from 'three';
import { mod } from '../../../sim/math.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { BOARD_SHEET, type Cell } from './festa-art.ts';
import { roadAt } from './festa-plan.ts';
import { Solid, type Triple } from './solid.ts';

export const RIG = {
  white: [0.74, 0.71, 0.63], brick: [0.36, 0.09, 0.055], brass: [0.62, 0.43, 0.16], iron: [0.2, 0.2, 0.195], enamel: [0.06, 0.15, 0.12], bulb: [5.2, 3.9, 2.3],
  pole: { radius: [0.052, 0.036], sunk: 2.4, high: 6.62, ball: 0.074, arm: [6.42, 1.06, 0.017], collar: [0.066, 0.05], rings: 5 },
  mast: { radius: [0.085, 0.06], sunk: 2.4, over: 0.36, ball: 0.1, eye: 0.035 },
  staff: { radius: [0.026, 0.018], high: 2.1, below: 0.6, ball: 0.042 },
  rope: { thick: 0.016, pieces: 26 },
  timber: { metres: [14, 0.985], post: 0.17, rail: [0.07, 0.15], back: 0.11, brace: { out: 3.3, tie: 0.62 }, crossed: [[2, 3], [3, 4]], thick: 0.034, uneven: 0.02 },
  lamp: { spots: [-5.25, -1.75, 1.75, 5.25], rise: 0.36, out: 0.95, tube: 0.021, shade: [0.2, 0.05, 0.19], bulb: 0.055 },
} as const;

const UP = new THREE.Vector3(0, 1, 0);

export function standing(track: Track, station: number, lateral = 0, y = 0): THREE.Matrix4 {
  const at = frameAlong(track, mod(station, track.length), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  return new THREE.Matrix4().makeBasis(new THREE.Vector3(-at.nx, 0, -at.nz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-at.tx, 0, -at.tz)).setPosition(at.x + at.nx * lateral, roadAt(station) + y, at.z + at.nz * lateral);
}

export function facingBack(track: Track, station: number, lateral: number, y: number, towards: number): THREE.Matrix4 {
  const spot = new THREE.Vector3().setFromMatrixPosition(standing(track, station, lateral, y)), aim = new THREE.Vector3().setFromMatrixPosition(standing(track, towards)), front = aim.sub(spot).setY(0).normalize();
  return new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(UP, front), UP, front).setPosition(spot);
}

export function painted(geometry: THREE.BufferGeometry, colour: Triple): THREE.BufferGeometry {
  const { count } = geometry.getAttribute('position'), colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set(colour, i * 3);
  return geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
}

export function rod(from: Triple, to: Triple, [low, high]: readonly [number, number], colour: Triple, sides = 10): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from), way = new THREE.Vector3(...to).sub(a), long = way.length();
  return painted(new THREE.CylinderGeometry(high, low, long, sides).translate(0, long / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, way.normalize())).translate(...from), colour);
}

export const ball = (at: Triple, radius: number, colour: Triple): THREE.BufferGeometry => painted(new THREE.SphereGeometry(radius, 12, 8).translate(...at), colour);
export const block = (at: Triple, size: Triple, colour: Triple): THREE.BufferGeometry => painted(new THREE.BoxGeometry(...size).translate(...at), colour);

export function bannerPole(side: number): THREE.BufferGeometry[] {
  const { white, brick, brass, iron, pole } = RIG, { radius, sunk, high, ball: round, arm: [level, long, thin], collar, rings } = pole, parts = [rod([0, -sunk, 0], [0, high, 0], radius, white, 12), rod([0, 0, 0], [0, 1.15, 0], [radius[0] * 1.05, radius[0] * 1.03], brick, 12), ball([0, high + round * 0.8, 0], round, brass), rod([0, level, 0], [side * long, level, 0], [thin, thin], iron, 8), ball([side * long, level, 0], thin * 1.9, brass)];
  for (let i = 0; i < rings; i++) parts.push(rod([0, level - 0.28 - i * 0.68, 0], [0, level - 0.28 - i * 0.68 + collar[1], 0], [collar[0], collar[0]], iron, 12));
  return parts;
}

export function mast(high: number): THREE.BufferGeometry[] {
  const { white, brick, brass, iron, mast: { radius, sunk, over, ball: round, eye } } = RIG;
  return [rod([0, -sunk, 0], [0, high + over, 0], radius, white, 14), rod([0, 0, 0], [0, 1.4, 0], [radius[0] * 1.04, radius[0] * 1.03], brick, 14), ball([0, high + over + round * 0.8, 0], round, brass), rod([0, high - eye, 0], [0, high + eye, 0], [radius[1] * 1.6, radius[1] * 1.6], iron, 14)];
}

export function staff(foot: Triple): THREE.BufferGeometry[] {
  const { white, brass, staff: { radius, high, below, ball: round } } = RIG, [x, y, z] = foot;
  return [rod([x, y - below, z], [x, y + high, z], radius, white, 8), ball([x, y + high + round * 0.8, z], round, brass)];
}

export function ropeAlong(path: (share: number) => Triple, place: THREE.Matrix4, pieces: number = RIG.rope.pieces): THREE.Matrix4[] {
  const forward = new THREE.Vector3(0, 0, 1), { thick } = RIG.rope;
  return Array.from({ length: pieces }, (_, i) => {
    const from = new THREE.Vector3(...path(i / pieces)).applyMatrix4(place), to = new THREE.Vector3(...path((i + 1) / pieces)).applyMatrix4(place), way = to.clone().sub(from), long = way.length();
    return new THREE.Matrix4().compose(from.lerp(to, 0.5), new THREE.Quaternion().setFromUnitVectors(forward, way.normalize()), new THREE.Vector3(thick, thick, long));
  });
}

const BOX_FACES: readonly (readonly Triple[])[] = [
  [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]],
  [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
];

export function sheetSpot([left, top, wide, tall]: Cell, across: number, up: number): readonly [number, number] {
  const [width, height] = BOARD_SHEET.size;
  return [(left + across * wide) / width, 1 - (top + (1 - up) * tall) / height];
}

export function timberBox(solid: Solid, place: THREE.Matrix4, size: Triple, look: { readonly seed: number; readonly tone: number; readonly front?: Cell }): void {
  const { metres: [long, deep] } = RIG.timber, spot = new THREE.Vector3(), colour: Triple = [look.tone, look.tone, look.tone];
  BOX_FACES.forEach((signs, face) => {
    const corners = signs.map(([x, y, z]): Triple => spot.set(x * size[0] / 2, y * size[1] / 2, z * size[2] / 2).applyMatrix4(place).toArray()), [a, b, c] = signs.map(([x, y, z]) => new THREE.Vector3(x * size[0] / 2, y * size[1] / 2, z * size[2] / 2));
    if (!a || !b || !c) return;
    const first = a.distanceTo(b), second = b.distanceTo(c), { front } = look;
    if (face === 0 && front) {
      solid.face(corners, [sheetSpot(front, 0, 0), sheetSpot(front, 1, 0), sheetSpot(front, 1, 1), sheetSpot(front, 0, 1)], { colour, tag: [1, 0, 0, 0] });
      return;
    }
    const along = Math.max(first, second) / long, across = Math.min(first, second) / deep, u = (look.seed * 7.13) % 1 * Math.max(0, 1 - along), v = (look.seed * 3.71) % 1 * Math.max(0, 1 - across), grain = (s: number, t: number): readonly [number, number] => sheetSpot(BOARD_SHEET.timber, u + s * along, v + t * across);
    solid.face(corners, first >= second ? [grain(0, 0), grain(1, 0), grain(1, 1), grain(0, 1)] : [grain(0, 0), grain(0, 1), grain(1, 1), grain(1, 0)], { colour });
  });
}

export function beamBetween(solid: Solid, from: Triple, to: Triple, thick: number, seed: number, tone: number): void {
  const a = new THREE.Vector3(...from), way = new THREE.Vector3(...to).sub(a), long = way.length();
  timberBox(solid, new THREE.Matrix4().compose(a.clone().addScaledVector(way, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, way.clone().normalize()), new THREE.Vector3(1, 1, 1)), [thick, long, thick], { seed, tone });
}
