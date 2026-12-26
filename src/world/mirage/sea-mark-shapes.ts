import * as THREE from 'three';

type Ring = readonly [radius: number, y: number];
type Spot = readonly [x: number, y: number, z: number];
type Pair = readonly [number, number];

export const MARK_ZONES = { painted: 0, hull: 1, dark: 2, glass: 3, panel: 4, plastic: 5 } as const;
export type MarkKind = 'can' | 'cone' | 'cross' | 'bead';
export type LitKind = Exclude<MarkKind, 'bead'>;

const ball = (half: number, middle: number, from: number, to: number, steps: number): readonly Ring[] => Array.from({ length: steps + 1 }, (_, i) => {
  const turn = (from + (to - from) * i / steps) * Math.PI / 180;
  return [i === 0 && from === -90 ? 0 : half * Math.cos(turn), middle + half * Math.sin(turn)];
});

export const MARK_SHAPES = {
  sides: { round: 32, slim: 14, bead: 16 },
  smooth: 0.62,
  size: { can: 0.86, cone: 0.86, cross: 1 },
  float: [[0, -0.7], [0.82, -0.7], [1, -0.52], [1.07, -0.24], [1.09, 0.44], [1.04, 0.56], [0.92, 0.63], [0.4, 0.68]],
  fender: [[1.08, 0.25], [1.15, 0.27], [1.18, 0.33], [1.15, 0.39], [1.08, 0.41]],
  hatch: [[0.34, 0.68], [0.34, 0.77], [0.26, 0.81], [0, 0.81]],
  tower: { from: 0.64, to: 3.36, foot: 0.47, head: 0.24, leg: 0.04, rail: 0.03, rails: [0.26, 0.52, 0.78], braces: [[0.01, 0.26], [0.26, 0.52]] },
  boards: { from: 2.12, to: 3.26, half: 0.27, thick: 0.016 },
  panels: { from: 1.42, to: 1.94, out: [0.5, 0.42], half: [0.18, 0.014] },
  deck: [[0, 3.36], [0.31, 3.36], [0.33, 3.38], [0.33, 3.42], [0.31, 3.44], [0, 3.45]],
  mast: { can: [[0.042, 3.44], [0.042, 3.94]], cone: [[0.042, 3.44], [0.042, 3.94]], cross: [[0.042, 3.44], [0.042, 4.6]] },
  tops: { can: [[0, 3.92], [0.3, 3.92], [0.3, 4.46], [0, 4.48]], cone: [[0, 3.9], [0.36, 3.9], [0.06, 4.56], [0, 4.57]], cross: [] },
  cross: { middle: 4.2, half: 0.33, bar: [0.062, 0.022] },
  lantern: { foot: [[0.1, 0], [0.1, 0.09], [0.085, 0.1]], glass: [[0.085, 0.1], [0.085, 0.26]], cap: [[0.1, 0.26], [0.1, 0.3], [0, 0.32]] },
  bead: ball(0.25, 0.08, -90, 74, 9),
  eye: [[0.08, 0.31], [0.09, 0.33], [0.08, 0.37], [0.04, 0.39], [0, 0.395]],
  top: { can: 4.47, cone: 4.56, cross: 4.6 },
} as const;

export interface MarkBuilder {
  turned(zone: number, profile: readonly Ring[], sides: number, lift?: number): void;
  beam(zone: number, from: Spot, to: Spot, half: Pair, wide?: Pair): void;
  geometry(): THREE.BufferGeometry;
}

export function markBuilder(size = 1): MarkBuilder {
  const places: number[] = [], ways: number[] = [], zones: number[] = [], faces: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), along = new THREE.Vector3(), aside = new THREE.Vector3(), over = new THREE.Vector3(), out = new THREE.Vector3(), slope = new THREE.Vector3();
  const corner = (x: number, y: number, z: number, way: THREE.Vector3, zone: number, thin: number): number => {
    places.push(x * size, y * size, z * size);
    ways.push(way.x, way.y, way.z);
    zones.push(zone, thin * size);
    return places.length / 3 - 1;
  };
  return {
    turned(zone, profile, sides, lift = 0) {
      const slopes = profile.slice(1).map(([rb, yb], i): Pair => {
        const [ra, ya] = profile[i] ?? [0, 0], long = Math.max(Math.hypot(yb - ya, ra - rb), 1e-6);
        return [(yb - ya) / long, (ra - rb) / long];
      });
      const wayAt = (part: number, point: number): Pair => {
        const own = slopes[part] ?? [1, 0], other = slopes[point === part ? part - 1 : part + 1];
        return other && own[0] * other[0] + own[1] * other[1] > MARK_SHAPES.smooth ? [own[0] + other[0], own[1] + other[1]] : own;
      };
      for (let i = 1; i < profile.length; i++) {
        const [ra, ya] = profile[i - 1] ?? [0, 0], [rb, yb] = profile[i] ?? [0, 0], low = wayAt(i - 1, i - 1), high = wayAt(i - 1, i), first = places.length / 3;
        for (let k = 0; k <= sides; k++) {
          const turn = k / sides * Math.PI * 2, c = Math.cos(turn), s = Math.sin(turn);
          corner(c * ra, ya + lift, s * ra, out.set(c * low[0], low[1], s * low[0]).normalize(), zone, 0);
          corner(c * rb, yb + lift, s * rb, out.set(c * high[0], high[1], s * high[0]).normalize(), zone, 0);
          if (k === sides) continue;
          const at = first + k * 2;
          if (ra > 0) faces.push(at, at + 1, at + 2);
          if (rb > 0) faces.push(at + 1, at + 3, at + 2);
        }
      }
    },
    beam(zone, from, to, [halfA, halfB], [startWide, endWide] = [1, 1]) {
      a.set(...from);
      b.set(...to);
      along.subVectors(b, a).normalize();
      aside.crossVectors(Math.abs(along.y) > 0.9 ? out.set(0, 0, 1) : out.set(0, 1, 0), along).normalize();
      over.crossVectors(along, aside);
      const thin = Math.min(halfA, halfB);
      for (const [way, side, halfWay, halfSide] of [[aside, over, halfA, halfB], [over, aside, halfB, halfA]] as const) for (const hand of [1, -1]) {
        out.copy(way).multiplyScalar(hand);
        slope.crossVectors(along, out);
        const turn = slope.dot(side) > 0 ? 1 : -1, face = [[a, -1, startWide], [a, 1, startWide], [b, 1, endWide], [b, -1, endWide]] as const;
        const [p, q, r, s] = face.map(([end, edge, wide]) => {
          const reach = way === aside ? halfWay * wide : halfWay, broad = side === aside ? halfSide * wide : halfSide;
          return corner(end.x + out.x * reach + side.x * edge * turn * broad, end.y + out.y * reach + side.y * edge * turn * broad, end.z + out.z * reach + side.z * edge * turn * broad, out, zone, thin);
        });
        if (p === undefined || q === undefined || r === undefined || s === undefined) continue;
        faces.push(p, q, r, p, r, s);
      }
    },
    geometry: () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(ways, 3)).setAttribute('_zone', new THREE.Float32BufferAttribute(zones, 2)).setIndex(faces),
  };
}

const { painted, hull, dark, glass, panel, plastic } = MARK_ZONES, SHAPES = MARK_SHAPES, HANDS = [1, -1] as const;

function lantern(build: MarkBuilder, lift: number): void {
  const { foot, glass: pane, cap } = SHAPES.lantern, { slim } = SHAPES.sides;
  build.turned(dark, foot, slim, lift);
  build.turned(glass, pane, slim, lift);
  build.turned(dark, cap, slim, lift);
}

function lattice(build: MarkBuilder): void {
  const { from, to, foot, head, leg, rail, rails, braces } = SHAPES.tower, { boards, panels } = SHAPES;
  const wide = (share: number): number => foot + (head - foot) * share, up = (share: number): number => from + (to - from) * share;
  for (const x of HANDS) for (const z of HANDS) build.beam(painted, [x * foot, from, z * foot], [x * head, to, z * head], [leg, leg]);
  for (const share of rails) {
    const half = wide(share), y = up(share);
    for (const hand of HANDS) {
      build.beam(painted, [-half, y, hand * half], [half, y, hand * half], [rail, rail]);
      build.beam(painted, [hand * half, y, -half], [hand * half, y, half], [rail, rail]);
    }
  }
  for (const [start, end] of braces) for (const hand of HANDS) {
    const a = wide(start), b = wide(end);
    build.beam(painted, [-hand * a, up(start), hand * a], [hand * b, up(end), hand * b], [rail, rail]);
    build.beam(painted, [hand * a, up(start), hand * a], [hand * b, up(end), -hand * b], [rail, rail]);
  }
  build.beam(painted, [0, boards.from, 0], [0, boards.to, 0], [boards.half, boards.thick]);
  build.beam(painted, [0, boards.from, 0], [0, boards.to, 0], [boards.thick, boards.half]);
  for (const hand of HANDS) build.beam(panel, [0, panels.from, hand * panels.out[0]], [0, panels.to, hand * panels.out[1]], panels.half);
}

function crossed(build: MarkBuilder): void {
  const { middle, half, bar } = SHAPES.cross;
  for (const hand of HANDS) {
    build.beam(painted, [-hand * half, middle - half, 0], [hand * half, middle + half, 0], bar);
    build.beam(painted, [0, middle - half, -hand * half], [0, middle + half, hand * half], bar);
  }
}

export function markShape(kind: MarkKind): THREE.BufferGeometry {
  const { round, slim, bead } = SHAPES.sides, build = markBuilder(kind === 'bead' ? 1 : SHAPES.size[kind]);
  if (kind === 'bead') {
    build.turned(plastic, SHAPES.bead, bead);
    build.turned(dark, SHAPES.eye, slim);
    return build.geometry();
  }
  build.turned(hull, SHAPES.float, round);
  build.turned(dark, SHAPES.fender, round);
  build.turned(dark, SHAPES.hatch, slim);
  lattice(build);
  build.turned(dark, SHAPES.deck, slim);
  build.turned(dark, SHAPES.mast[kind], slim);
  build.turned(painted, SHAPES.tops[kind], round);
  if (kind === 'cross') crossed(build);
  lantern(build, SHAPES.top[kind]);
  return build.geometry();
}

export const lampHeight = (kind: LitKind): number => (SHAPES.top[kind] + (SHAPES.lantern.glass[0][1] + SHAPES.lantern.glass[1][1]) / 2) * SHAPES.size[kind];
export const hullHalf = (kind: MarkKind): number => (kind === 'bead' ? Math.max(...SHAPES.bead.map(([radius]) => radius)) : Math.max(...SHAPES.fender.map(([radius]) => radius)) * SHAPES.size[kind]);
