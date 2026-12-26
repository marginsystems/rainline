import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp } from '../../../sim/math.ts';
import { SWELL, swellHeight, swellShare, swellSlope } from '../../../sim/mirage/swell.ts';
import { frameAlong, locate, type Track } from '../../../sim/track.ts';
import { buildCurling, type CurlSection, type CurlSpec, type Curling } from './curl.ts';
import type { Triple } from './solid.ts';
import { Steelwork } from './steelwork.ts';

export const SWELL_DECK = {
  metres: 5.52,
  strips: 5,
  rows: 3,
  columns: 3,
  slots: 9,
  later: SWELL.later / 4,
  lift: 0.014,
  gap: { along: 0.02, across: 0.008 },
  thick: 0.32,
  beam: { at: [0.22, 0.78], wide: 0.24, deep: 0.36, short: 0.12 },
  rod: { strips: [1, 2, 3, 4], radius: 0.13, sides: 10, from: -1.4, head: [0.5, 0.2] },
  rail: { lateral: 10.24, posts: [0.12, 0.62], post: [0.12, 0.16], tall: 1.02, beams: [0.5, 0.86], beam: [0.06, 0.2], under: 0.3 },
  board: { every: 2, size: [1.7, 0.72], middle: 1.42, off: 0.09, legs: [-0.6, 0.6], leg: 0.06 },
} as const;

export const SWELL_CURL: CurlSpec = { strips: SWELL_DECK.strips, wide: (SWELL.outer - SWELL.hinge) / SWELL_DECK.strips, curl: SWELL.curl };

export interface SwellSection extends CurlSection {
  readonly from: number;
  readonly to: number;
}

export type SwellLayer = 'slab' | 'steel' | 'board';

interface Piece {
  readonly geometry: THREE.BufferGeometry;
  readonly section: number;
  readonly strip: number;
}

const frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
const floorOf = ({ relief }: Track, station: number): number => relief?.height(station, SWELL.hinge, 0) ?? 0;

export function swellSections(track: Track): readonly SwellSection[] {
  const count = Math.round((SWELL.to - SWELL.from) / SWELL_DECK.metres);
  const { slots } = SWELL_DECK;
  return Array.from({ length: count }, (_, i) => {
    const from = lerp(SWELL.from, SWELL.to, i / count), to = lerp(SWELL.from, SWELL.to, (i + 1) / count), { nx, nz } = frameAlong(track, (from + to) / 2, frame);
    return { from, to, shares: Array.from({ length: slots }, (_row, row) => swellShare(lerp(from, to, row / (slots - 1)))), nx, nz };
  });
}

export function onSwell(track: Track, station: number, lateral: number, out = 0): Triple {
  const { x, z, nx, nz } = frameAlong(track, station, frame), slope = swellSlope(station, Math.min(lateral, SWELL.outer - 0.001)), long = Math.hypot(slope, 1), aside = lateral - slope / long * out;
  return [x + nx * aside, floorOf(track, station) + swellHeight(station, lateral) + SWELL_DECK.lift + out / long, z + nz * aside];
}

function slab(track: Track, { from, to }: SwellSection, strip: number): THREE.BufferGeometry {
  const { rows, columns, gap, thick } = SWELL_DECK, { wide } = SWELL_CURL, positions: number[] = [], uvs: number[] = [], normals: number[] = [], index: number[] = [];
  const stationAt = (row: number): number => lerp(from + gap.along, to - gap.along, row / (rows - 1)), lateralAt = (column: number): number => SWELL.hinge + lerp(strip * wide + gap.across, (strip + 1) * wide - gap.across, column / (columns - 1));
  const corner = (station: number, lateral: number, out: number, way: Triple): number => {
    positions.push(...onSwell(track, station, lateral, out));
    normals.push(...way);
    uvs.push(lateral, station);
    return positions.length / 3 - 1;
  };
  const wayUp = (station: number, lateral: number): Triple => {
    const { nx, nz } = frameAlong(track, station, frame), slope = swellSlope(station, Math.min(lateral, SWELL.outer - 0.001)), long = Math.hypot(slope, 1);
    return [-nx * slope / long, 1 / long, -nz * slope / long];
  };
  const face = (deep: number, flip: boolean): void => {
    const first = positions.length / 3;
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
      const station = stationAt(row), lateral = lateralAt(column), [x, y, z] = wayUp(station, lateral);
      corner(station, lateral, -deep, flip ? [-x, -y, -z] : [x, y, z]);
    }
    for (let row = 0; row < rows - 1; row++) for (let column = 0; column < columns - 1; column++) {
      const a = first + row * columns + column, b = a + 1, c = a + columns, d = c + 1;
      index.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
    }
  };
  const side = (path: readonly (readonly [number, number])[], way: Triple): void => {
    const first = positions.length / 3;
    for (const [station, lateral] of path) for (const deep of [0, thick]) corner(station, lateral, -deep, way);
    for (let k = 0; k < path.length - 1; k++) index.push(first + k * 2, first + k * 2 + 2, first + k * 2 + 1, first + k * 2 + 1, first + k * 2 + 2, first + k * 2 + 3);
  };
  face(0, false);
  face(thick, true);
  const middle = frameAlong(track, (from + to) / 2, frame), along: Triple = [middle.tx, 0, middle.tz], across: Triple = [middle.nx, 0, middle.nz], back = ([x, y, z]: Triple): Triple => [-x, -y, -z];
  const eachRow = Array.from({ length: rows }, (_, row) => stationAt(row)), eachColumn = Array.from({ length: columns }, (_, column) => lateralAt(column));
  side(eachRow.map((station) => [station, lateralAt(columns - 1)] as const), across);
  side([...eachRow].reverse().map((station) => [station, lateralAt(0)] as const), back(across));
  side(eachColumn.map((lateral) => [stationAt(0), lateral] as const), back(along));
  side([...eachColumn].reverse().map((lateral) => [stationAt(rows - 1), lateral] as const), along);
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  made.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  made.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  made.setIndex(index);
  return made;
}

const HERE = new THREE.Matrix4();

function steelOf(track: Track, section: SwellSection, strip: number): readonly { readonly made: Steelwork; readonly strip: number }[] {
  const { beam, rod, rail, board, thick, strips } = SWELL_DECK, { wide } = SWELL_CURL, { from, to, nx, nz } = section, at = (share: number): number => lerp(from, to, share), low = SWELL.hinge + strip * wide, high = low + wide;
  const frames = new Steelwork(), upward: Triple = [0, 1, 0], across: Triple = [nx, 0, nz];
  for (const share of beam.at) frames.member(onSwell(track, at(share), low + beam.short, -thick - beam.deep / 2), onSwell(track, at(share), high - beam.short, -thick - beam.deep / 2), { wide: beam.wide, deep: beam.deep, up: upward });
  const rods = new Steelwork();
  if (rod.strips.some((one) => one === strip)) {
    const station = at(0.5), [x, y, z] = onSwell(track, station, high - 0.5, -thick - beam.deep), floor = floorOf(track, station) + rod.from;
    if (y - floor > 0.4) rods.tube([[x, floor, z], [x, y, z]], rod.radius, rod.sides);
  }
  if (strip === strips - 1) {
    for (const share of rail.posts) frames.member(onSwell(track, at(share), rail.lateral, -rail.under), onSwell(track, at(share), rail.lateral, rail.tall), { wide: rail.post[0], deep: rail.post[1], up: across });
    for (const out of rail.beams) frames.member(onSwell(track, from + 0.01, rail.lateral - 0.12, out), onSwell(track, to - 0.01, rail.lateral - 0.12, out), { wide: rail.beam[0], deep: rail.beam[1], up: upward });
    if (Math.round(from / SWELL_DECK.metres) % board.every === 0) for (const leg of board.legs) frames.member(onSwell(track, at(0.5) + leg, rail.lateral, 0), onSwell(track, at(0.5) + leg, rail.lateral, board.middle + 0.2), { wide: board.leg, deep: board.leg, up: across });
  }
  return [{ made: frames, strip }, { made: rods, strip }];
}

export const hasBoard = ({ from }: SwellSection): boolean => Math.round(from / SWELL_DECK.metres) % SWELL_DECK.board.every === 0;

function boardOf(track: Track, { from, to }: SwellSection): THREE.BufferGeometry {
  const { board: { size: [wide, tall], middle, off }, rail } = SWELL_DECK, station = (from + to) / 2, positions: number[] = [], uvs: number[] = [], normals: number[] = [];
  const { nx, nz } = frameAlong(track, station, frame), slope = swellSlope(station, SWELL.outer - 0.001), long = Math.hypot(slope, 1);
  for (const [along, up, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]] as const) {
    positions.push(...onSwell(track, station + along * wide / 2, rail.lateral - off, middle + up * tall / 2));
    normals.push(-nx / long, -slope / long, -nz / long);
    uvs.push(u, v);
  }
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  made.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  made.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  made.setIndex([0, 1, 2, 0, 2, 3]);
  return made;
}

export function planSwell(track: Track): { readonly sections: readonly SwellSection[]; readonly layers: Readonly<Record<SwellLayer, Curling>> } {
  const sections = swellSections(track), pieces: Record<SwellLayer, Piece[]> = { slab: [], steel: [], board: [] };
  sections.forEach((section, i) => {
    for (let strip = 0; strip < SWELL_DECK.strips; strip++) {
      pieces.slab.push({ geometry: slab(track, section, strip), section: i, strip });
      for (const { made, strip: held } of steelOf(track, section, strip)) if (made.corners > 0) pieces.steel.push({ geometry: made.geometry(HERE), section: i, strip: held });
    }
    if (hasBoard(section)) pieces.board.push({ geometry: boardOf(track, section), section: i, strip: SWELL_DECK.strips - 1 });
  });
  const curled = (layer: SwellLayer): Curling => {
    const some = pieces[layer], near = (i: number): number => Math.round(((sections[i]?.from ?? 0) + (sections[i]?.to ?? 0)) / 2 / track.spacing);
    const whole = mergeGeometries(some.map(({ geometry }) => geometry));
    return buildCurling(SWELL_CURL, sections, whole, some.map(({ section, strip }) => ({
      section, strip,
      at: (x, y, z) => {
        const { lateral, progress } = locate(track, x, z, near(section)), { from = 0, to = 1 } = sections[section] ?? {};
        return { out: lateral - SWELL.hinge, up: y - floorOf(track, progress) - SWELL_DECK.lift, along: (progress - from) / (to - from) };
      },
    })), some.map(({ geometry }) => geometry.getAttribute('position').count));
  };
  return { sections, layers: { slab: curled('slab'), steel: curled('steel'), board: curled('board') } };
}
