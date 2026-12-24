import * as THREE from 'three';
import { deckHeight } from '../../../sim/mirage/course.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { BRIDGE } from './bridge-plan.ts';
import { GUSSET, SKIN, type Corner } from './steel-skin.ts';

export const GUSSETS = { name: 'bridge-gussets', gap: 0.002, donor: [0.6, 0.5, 0.55], tones: 3, toneStep: 7, toneParts: 5, channels: ['aBakeDay', 'aBakeNight'] } as const;

export interface GussetPlate {
  readonly node: number;
  readonly station: number;
  readonly side: number;
  readonly face: number;
  readonly low: boolean;
  readonly large: boolean;
}

export interface Gussets {
  readonly mesh: THREE.Mesh;
  borrow(): boolean;
}

const { truss, trussFrom, trussTo, panel } = BRIDGE, PANELS = Math.round((trussTo - trussFrom) / panel), PANEL = (trussTo - trussFrom) / PANELS;
const nodeAt = (node: number): number => trussFrom + node * PANEL;
const axisAt = (node: number, low: boolean): number => deckHeight(nodeAt(node)) - (low ? truss.bottom : truss.top);

export function chordAxis(station: number, low: boolean): number {
  const along = Math.min(PANELS, Math.max(0, (station - trussFrom) / PANEL)), from = Math.min(PANELS - 1, Math.floor(along)), first = axisAt(from, low);
  return first + (axisAt(from + 1, low) - first) * (along - from);
}

export const wholeOutline = (half: readonly Corner[]): Corner[] => [...half, ...half.map(([x, y]) => [-x, y] as const).reverse()];

export function planGussets(): GussetPlate[] {
  return Array.from({ length: PANELS + 1 }, (_, node) => [false, true].flatMap((low) => [-1, 1].flatMap((side) => [-1, 1].map((face) => ({ node, station: nodeAt(node), side, face, low, large: (node % 2 === 1) === low }))))).flat();
}

export function gussetGeometry(plates: readonly GussetPlate[]): THREE.BufferGeometry {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], marks: number[] = [], members: number[] = [], order: number[] = [];
  for (const { node, station, side, face, low, large } of plates) {
    const outline = wholeOutline(large ? GUSSET.large : GUSSET.small), way = low ? 1 : -1, near = side * truss.lateral + face * (truss.chord[0] / 2 + GUSSETS.gap), tone = (large ? 1 : 0) + (node * GUSSETS.toneStep + side + face) % GUSSETS.tones / GUSSETS.toneParts;
    const corner = (at: Corner, x: number, normal: readonly [number, number, number]): number => {
      const along = station + at[0];
      positions.push(x, chordAxis(along, low) + way * at[1], along);
      normals.push(...normal);
      uvs.push(at[0], at[1]);
      marks.push(at[0], at[1], -1);
      members.push(tone, SKIN.gusset);
      return positions.length / 3 - 1;
    };
    const turn = (a: number, b: number, c: number, flipped: boolean): void => { order.push(a, flipped ? c : b, flipped ? b : c); };
    for (const out of [1, 0]) {
      const facing = face * (out ? 1 : -1), rim = outline.map((at) => corner(at, near + face * GUSSET.thick * out, [facing, 0, 0]));
      for (let k = 1; k < rim.length - 1; k++) turn(rim[0] ?? 0, rim[k] ?? 0, rim[k + 1] ?? 0, facing * way > 0);
    }
    outline.forEach((from, k) => {
      const to = outline[(k + 1) % outline.length] ?? from, long = Math.hypot(to[0] - from[0], to[1] - from[1]), normal = [0, way * (from[0] - to[0]) / long, (to[1] - from[1]) / long] as const;
      const [a, b, c, d] = [corner(from, near, normal), corner(to, near, normal), corner(to, near + face * GUSSET.thick, normal), corner(from, near + face * GUSSET.thick, normal)];
      turn(a, b, c, face * way > 0);
      turn(a, c, d, face * way > 0);
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aPlate', new THREE.Float32BufferAttribute(marks, 3));
  geometry.setAttribute('aMember', new THREE.Float32BufferAttribute(members, 2));
  return geometry.setIndex(order);
}

export function lightDonors(taker: THREE.BufferGeometry, giver: THREE.BufferGeometry, plates: readonly GussetPlate[], place: THREE.Matrix4): Uint32Array {
  const home = place.clone().invert(), at = new THREE.Vector3(), near = Array.from({ length: (PANELS + 1) * 4 }, (): number[] => []), [along, across, up] = GUSSETS.donor, spots = giver.getAttribute('position'), ways = giver.getAttribute('normal');
  const jointOf = (node: number, side: number, low: boolean): number => node * 4 + (side > 0 ? 2 : 0) + (low ? 1 : 0);
  for (let slot = 0; slot < spots.count; slot++) {
    at.fromBufferAttribute(spots, slot).applyMatrix4(home);
    const node = Math.round((at.z - trussFrom) / PANEL);
    if (node < 0 || node > PANELS || Math.abs(at.z - nodeAt(node)) > along || Math.abs(Math.abs(at.x) - truss.lateral) > across) continue;
    for (const low of [false, true]) if (Math.abs(at.y - axisAt(node, low)) < up) near[jointOf(node, at.x, low)]?.push(slot);
  }
  const donors = new Uint32Array(taker.getAttribute('position').count), facing = taker.getAttribute('normal');
  let slot = 0;
  for (const { node, side, low, large } of plates) {
    const known = near[jointOf(node, side, low)] ?? [], first = slot;
    for (const end = first + (large ? GUSSET.large : GUSSET.small).length * 12; slot < end; slot++) {
      const x = facing.getX(slot), y = facing.getY(slot), z = facing.getZ(slot);
      if (slot > first && x === facing.getX(slot - 1) && y === facing.getY(slot - 1) && z === facing.getZ(slot - 1)) {
        donors[slot] = donors[slot - 1] ?? 0;
        continue;
      }
      let most = -Infinity;
      for (const donor of known) {
        const same = ways.getX(donor) * x + ways.getY(donor) * y + ways.getZ(donor) * z;
        if (same > most) { most = same; donors[slot] = donor; }
      }
    }
  }
  return donors;
}

export function buildGussets(chords: THREE.Mesh, material: THREE.Material, place: THREE.Matrix4): Gussets {
  const plates = planGussets(), geometry = gussetGeometry(plates).applyMatrix4(place), donors = lightDonors(geometry, chords.geometry, plates, place), mesh = new THREE.Mesh(geometry, material);
  for (const name of GUSSETS.channels) geometry.setAttribute(name, new THREE.BufferAttribute(new Uint8Array(donors.length * 4).fill(255), 4, true));
  mesh.name = GUSSETS.name;
  mesh.receiveShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  return {
    mesh,
    borrow() {
      for (const name of GUSSETS.channels) {
        if (!chords.geometry.hasAttribute(name)) return false;
        const from = chords.geometry.getAttribute(name).array, into = geometry.getAttribute(name);
        donors.forEach((donor, slot) => { for (let k = 0; k < 4; k++) into.array[slot * 4 + k] = from[donor * 4 + k] ?? 0; });
        into.needsUpdate = true;
      }
      return true;
    },
  };
}
