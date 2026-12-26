import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp } from '../../../sim/math.ts';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { frameAlong, type Track, type TrackFrame } from '../../../sim/track.ts';
import type { Triple } from './solid.ts';
import { SKIN } from './steel-skin.ts';
import { Steelwork } from './steelwork.ts';
import { alongOn, climbOn, floorAt, spotOn, type DeckRow, type DeckSection } from './way-deck.ts';

export const FRAME = {
  slab: { thick: 0.3, sunk: 0.02 },
  girder: { inside: 0.36, web: 0.16, deep: 1.25, flange: [0.66, 0.1], rib: [0.5, 0.05], ribs: 1.5 },
  beam: { every: 2, wide: 0.34, deep: 0.9, below: 0.32 },
  pile: { radius: 0.66, sides: 14, below: 6.2, inside: 3.1, from: 1.6, head: [1.7, 1.05], brace: 0.17, least: 4.4, wide: 7 },
  ram: { lateral: 3.7, barrel: [0.52, 0.55], rod: 0.29, sides: 12, least: 7.2, collar: [0.62, 0.34] },
  rail: { kerb: [0.36, 0.34], beams: [0.6, 1.02], beam: 0.17, face: 0.05, ledge: 0.17, post: [0.14, 1.12, 0.18], every: 2, behind: 0.46 },
  wall: { thick: 0.36, tall: 0.82, coping: [0.44, 0.14], face: 0.05, metres: 3 },
  piles: { inside: 2.2, apart: 5.6 },
  apart: 99,
} as const;

export type DeckEnds = readonly [from: number, to: number];

const UP: Triple = [0, 1, 0], frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };

export function deckTop(track: Track, { rows }: DeckSection, [from, to]: DeckEnds): THREE.BufferGeometry {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], fences: number[] = [], edges: number[] = [], index: number[] = [];
  for (const { along, left, right, bend, rails, edge } of rows) {
    const { tx, tz } = frameAlong(track, along, frame), climb = climbOn(track, along, 0, from, to), long = Math.hypot(climb, 1), normal = [-climb * tx / long, 1 / long, -climb * tz / long];
    for (const lateral of [Math.min(left, right), clamp(bend, Math.min(left, right), left), left]) {
      positions.push(...spotOn(track, along, lateral));
      normals.push(...normal);
      uvs.push(lateral, along);
      fences.push(...rails);
      edges.push(edge ? Math.abs(lateral - edge.lateral) * edge.straight : FRAME.apart);
    }
  }
  for (let row = 0; row < rows.length - 1; row++) for (const at of [row * 3, row * 3 + 1]) index.push(at, at + 3, at + 1, at + 1, at + 3, at + 4);
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  top.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  top.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  top.setAttribute('aRails', new THREE.Float32BufferAttribute(fences, 2));
  top.setAttribute('aEdge', new THREE.Float32BufferAttribute(edges, 1));
  top.setIndex(index);
  return top;
}

export interface Edges {
  readonly left: boolean;
  readonly right: boolean;
}

export function deckFrame(track: Track, { rows }: DeckSection, free: (row: DeckRow) => Edges, into: Steelwork, slabs = into): void {
  const { slab, girder, beam } = FRAME, skins = [SKIN.plate, SKIN.plate, SKIN.plate] as const, last = rows.length - 1;
  rows.forEach((row, k) => {
    const next = rows[k + 1], open = row.left - row.right > 0.1;
    if (next && (open || next.left - next.right > 0.1)) {
      const y = -slab.sunk - slab.thick / 2, corner = (at: DeckRow, side: 'left' | 'right'): Triple => spotOn(track, at.along, side === 'left' ? at.left : Math.min(at.left, at.right), y);
      slabs.plate([corner(row, 'right'), corner(row, 'left'), corner(next, 'left'), corner(next, 'right')], [0, slab.thick, 0]);
      for (const side of ['left', 'right'] as const) {
        if (!free(row)[side]) continue;
        const inside = side === 'left' ? -girder.inside : girder.inside, at = (one: DeckRow, below: number): Triple => spotOn(track, one.along, one[side] + inside, -slab.thick - below);
        into.member(at(row, girder.deep / 2), at(next, girder.deep / 2), { wide: girder.web, deep: girder.deep, up: UP, caps: k === 0 || k + 1 === last, skins });
        into.member(at(row, girder.deep), at(next, girder.deep), { wide: girder.flange[0], deep: girder.flange[1], up: UP, caps: k === 0 || k + 1 === last });
        into.member(at(row, 0), at(row, girder.deep), { wide: girder.rib[0], deep: girder.rib[1], up: alongOn(track, row.along) });
      }
    }
    if (open && (k % beam.every === 0 || k === last) && row.left - row.right > 1) into.member(spotOn(track, row.along, row.right + girder.inside, -beam.below - beam.deep / 2), spotOn(track, row.along, row.left - girder.inside, -beam.below - beam.deep / 2), { wide: beam.wide, deep: beam.deep, up: UP, metres: 3.7, skins });
  });
}

export interface PileLine {
  readonly along: number;
  readonly laterals: readonly number[];
}

export function deckPiles(track: Track, { along, laterals }: PileLine, into: Steelwork, braces = into): void {
  const { pile, slab, girder } = FRAME, low = SEA_LEVEL - pile.below, top = floorAt(track, along, 0) - slab.thick - girder.deep - pile.head[1] / 2, foot = (lateral: number, y: number): Triple => {
    const [x, , z] = spotOn(track, along, lateral);
    return [x, y, z];
  };
  const first = laterals[0], last = laterals.at(-1);
  if (first === undefined || last === undefined) return;
  into.member(foot(first - 1.1, top), foot(last + 1.1, top), { wide: pile.head[0], deep: pile.head[1], up: UP, metres: 3.7, skins: [SKIN.plate, SKIN.plate, SKIN.plate] });
  for (const lateral of laterals) into.tube(top > SEA_LEVEL ? [foot(lateral, low), foot(lateral, SEA_LEVEL), foot(lateral, top)] : [foot(lateral, low), foot(lateral, top)], pile.radius, pile.sides);
  if (top - SEA_LEVEL < pile.least) return;
  laterals.slice(1).forEach((lateral, i) => {
    const before = laterals[i] ?? lateral;
    for (const [a, b] of [[before, lateral], [lateral, before]] as const) braces.tube([foot(a, SEA_LEVEL + 0.9), foot(b, top - 0.4)], pile.brace, 6);
  });
}

export function deckRams(track: Track, along: number, barrels: Steelwork, rods: Steelwork): void {
  const { ram, slab, beam } = FRAME, top = floorAt(track, along, 0) - slab.thick - beam.deep - 0.2, tall = top - SEA_LEVEL;
  if (tall < ram.least) return;
  for (const lateral of [-ram.lateral, ram.lateral]) {
    const [x, , z] = spotOn(track, along, lateral), shoulder = SEA_LEVEL + tall * ram.barrel[1];
    barrels.tube([[x, SEA_LEVEL - 4, z], [x, SEA_LEVEL, z], [x, shoulder, z]], ram.barrel[0], ram.sides);
    barrels.tube([[x, shoulder - ram.collar[1], z], [x, shoulder, z]], ram.collar[0], ram.sides);
    rods.member([x, top - 0.3, z], [x, top + 0.2, z], { wide: 1.3, deep: 1.3, up: alongOn(track, along) });
    rods.tube([[x, shoulder - 0.5, z], [x, top, z]], ram.rod, ram.sides);
  }
}

export function guardRail(track: Track, from: number, to: number, lateralAt: (along: number) => number, side: 1 | -1, kerb: Steelwork, beams: Steelwork): void {
  const { rail } = FRAME, steps = Math.max(1, Math.round((to - from) / rail.every)), at = (k: number): number => from + (to - from) * k / steps;
  const spot = (along: number, out: number, y: number): Triple => spotOn(track, along, side * (lateralAt(along) + rail.face + out), y);
  for (let k = 0; k < steps; k++) {
    const a = at(k), b = at(k + 1), middle = (a + b) / 2, ends = k === 0 || k === steps - 1;
    kerb.member(spot(a, rail.kerb[0] / 2, rail.kerb[1] / 2 - 0.05), spot(b, rail.kerb[0] / 2, rail.kerb[1] / 2 - 0.05), { wide: rail.kerb[0], deep: rail.kerb[1] + 0.1, up: UP, caps: ends });
    for (const y of rail.beams) beams.member(spot(a, rail.ledge + rail.beam / 2, y), spot(b, rail.ledge + rail.beam / 2, y), { wide: rail.beam, deep: rail.beam, up: UP, caps: ends });
    kerb.member(spot(middle, rail.behind, 0), spot(middle, rail.behind, rail.post[1]), { wide: rail.post[0], deep: rail.post[2], up: alongOn(track, middle) });
  }
}

export function sideWall(track: Track, from: number, to: number, lateralAt: (along: number) => number, side: 1 | -1, into: Steelwork): void {
  const { wall } = FRAME, steps = Math.max(1, Math.round((to - from) / wall.metres)), at = (k: number): number => from + (to - from) * k / steps, middle = wall.face + wall.thick / 2;
  const spot = (along: number, y: number): Triple => spotOn(track, along, side * (lateralAt(along) + middle), y);
  for (let k = 0; k < steps; k++) {
    const a = at(k), b = at(k + 1), ends = k === 0 || k === steps - 1;
    into.member(spot(a, wall.tall / 2 - 0.1), spot(b, wall.tall / 2 - 0.1), { wide: wall.thick, deep: wall.tall + 0.2, up: UP, caps: ends });
    into.member(spot(a, wall.tall + wall.coping[1] / 2), spot(b, wall.tall + wall.coping[1] / 2), { wide: wall.coping[0], deep: wall.coping[1], up: UP, caps: ends });
  }
}

export function disc(into: Steelwork, [x, y, z]: Triple, radius: number, sides: number, thick: number): void {
  into.plate(Array.from({ length: sides }, (_, k): Triple => [x + Math.cos(k / sides * Math.PI * 2) * radius, y, z + Math.sin(k / sides * Math.PI * 2) * radius]), [0, thick, 0]);
}

export function facingOut(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), index = geometry.getIndex(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), out = new THREE.Vector3(), one = new THREE.Vector3();
  if (!index) return geometry;
  for (let i = 0; i < index.count; i += 3) {
    const first = index.getX(i), second = index.getX(i + 1), third = index.getX(i + 2);
    a.fromBufferAttribute(position, first);
    b.fromBufferAttribute(position, second).sub(a).cross(c.fromBufferAttribute(position, third).sub(a));
    out.fromBufferAttribute(normal, first).add(one.fromBufferAttribute(normal, second)).add(one.fromBufferAttribute(normal, third));
    if (b.dot(out) >= 0) continue;
    index.setX(i + 1, third);
    index.setX(i + 2, second);
  }
  return geometry;
}

const PLACE = new THREE.Matrix4();

export function tinted(work: Steelwork, colour: Triple): THREE.BufferGeometry | null {
  if (work.corners === 0) return null;
  const geometry = facingOut(work.geometry(PLACE)), count = geometry.getAttribute('position').count, tones = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) tones.set(colour, i * 3);
  return geometry.setAttribute('color', new THREE.BufferAttribute(tones, 3));
}

export function mergeAll(parts: readonly (THREE.BufferGeometry | null)[]): THREE.BufferGeometry | null {
  const some = parts.filter((part) => part !== null);
  return some.length > 0 ? mergeGeometries(some) : null;
}

export function pilesUnder({ rows }: DeckSection): number[] {
  const row = rows[Math.floor(rows.length / 2)], { inside, apart } = FRAME.piles;
  if (!row) return [];
  const wide = row.left - row.right - inside * 2, gaps = Math.max(1, Math.round(wide / apart));
  if (wide <= 0) return [];
  return wide < apart / 2 ? [row.left - inside] : Array.from({ length: gaps + 1 }, (_, i) => row.right + inside + wide * i / gaps);
}

export interface Lens {
  readonly at: Triple;
  readonly colour: Triple;
  readonly across?: Triple;
}

export function lensBoxes(lenses: readonly Lens[], size: Triple): THREE.BufferGeometry | null {
  return mergeAll(lenses.map(({ at, colour, across = [1, 0, 0] }) => {
    const turned = new THREE.Matrix4().makeBasis(new THREE.Vector3(...across), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-across[2], 0, across[0])).setPosition(...at);
    const box = new THREE.BoxGeometry(...size).applyMatrix4(turned), count = box.getAttribute('position').count, tones = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) tones.set(colour, i * 3);
    return box.setAttribute('color', new THREE.BufferAttribute(tones, 3));
  }));
}
