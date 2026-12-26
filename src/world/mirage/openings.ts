import * as THREE from 'three';
import { STATION } from '../../../sim/mirage/course.ts';
import { GORE } from '../../../sim/mirage/sky-way.ts';
import type { Wave } from '../../../sim/mirage/world.ts';
import { locate, sampleAt, type Track } from '../../../sim/track.ts';
import { HEAVE, risen, sinking } from './heave.ts';
import type { LandmarkView } from './landmarks.ts';
import { besideMain, DECK, railOn, waysOf } from './way-deck.ts';

export const OPENINGS = {
  tiles: { from: STATION.plateFrom - 22, metres: 3.9 },
  barrier: [1254.6, GORE.meets],
  ground: ['trim', 'paving', 'pier'],
  beside: 0.6,
  street: { from: 1269, until: 1284, wide: [[1281, 18], [1284, 20]], kerb: 15.45 },
  quay: { until: 1327.05, lateral: [12.5, 15.8] },
  lane: { key: 'road', from: 1254, until: 1284, lateral: [12.85, 15.55] },
  coast: DECK.crossing,
  soft: 0.05,
  chunk: { fork: 8, lane: 6, coast: 12 },
  gone: 0.0001,
} as const;

export type OpeningName = 'fork' | 'lane' | 'coast';

interface Region {
  readonly wave: Wave;
  readonly from: number;
  readonly until: number;
  readonly chunk: number;
  holds(station: number, lateral: number, middle?: number): boolean;
  clears(track: Track, station: number, lateral: number): boolean;
}

interface Gate {
  station: number;
  ahead: number;
  armed: boolean;
}

const gates = new WeakMap<Track, Gate>(), known = new WeakMap<Track, { readonly mesh: THREE.Mesh; readonly opening: OpeningName }[]>();

function gateOf(track: Track): Gate {
  const gate = gates.get(track) ?? { station: 0, ahead: 0, armed: false };
  gates.set(track, gate);
  return gate;
}

export function mayOpen<T extends THREE.Mesh>(track: Track, mesh: T, opening: OpeningName): T {
  known.set(track, [...known.get(track) ?? [], { mesh, opening }]);
  return mesh;
}

export const inBarrierGap = (station: number, side: number): boolean => side > 0 && station > OPENINGS.barrier[0] && station < OPENINGS.barrier[1];

export function stands(track: Track, station: number, side: number): number {
  const gate = gates.get(track);
  if (!gate?.armed || !inBarrierGap(station, side)) return 1;
  return 1 - risen(HEAVE.waves.opens, gate.station, gate.ahead, station);
}

const { street, quay, lane, coast, soft, chunk } = OPENINGS;

export const REGIONS: Readonly<Record<OpeningName, Region>> = {
  fork: {
    wave: HEAVE.waves.opens, from: street.from, until: quay.until, chunk: chunk.fork,
    holds(station, lateral, middle = station) {
      if (station < street.from - soft) return false;
      const wide = street.wide.find(([to]) => middle <= to + soft);
      return wide ? lateral > quay.lateral[0] && lateral < wide[1] + soft : station < quay.until + soft && lateral > quay.lateral[0] && lateral < quay.lateral[1];
    },
    clears(track, station, lateral) {
      const along = waysOf(track).sky.fromMain(station);
      return station > OPENINGS.barrier[0] - soft && station < quay.until + soft && lateral > quay.lateral[0] && lateral < besideMain(track, along, railOn(track, along, 1) + OPENINGS.beside).lateral;
    },
  },
  lane: {
    wave: HEAVE.waves.opens, from: lane.from, until: lane.until, chunk: chunk.lane,
    holds: (station, lateral) => station > lane.from - soft && station < lane.until + soft && lateral > lane.lateral[0] && lateral < lane.lateral[1],
    clears: () => false,
  },
  coast: {
    wave: HEAVE.waves.parapet, from: coast.from, until: coast.until, chunk: chunk.coast,
    holds: (station, lateral) => station > coast.from - soft && station < coast.until + soft && lateral > coast.lateral[0] && lateral < coast.lateral[1],
    clears(_track, station, lateral) {
      return this.holds(station, lateral);
    },
  },
};

interface Sinker {
  readonly at: number;
  sink(share: number): void;
}

interface Cut {
  readonly sinkers: readonly Sinker[];
  show(open: boolean): void;
}

type PlaceOf = (x: number, z: number) => { readonly station: number; readonly lateral: number } | null;

function placer(track: Track, { from, until }: Region): PlaceOf {
  const middle = (from + until) / 2, centre = sampleAt(track, Math.round(middle / track.spacing)), reach = (until - from) / 2 + 40;
  return (x, z) => {
    if (Math.hypot(x - centre.x, z - centre.z) > reach) return null;
    let best = Infinity, near = 0;
    for (let station = from - 20; station <= until + 20; station += 10) {
      const spot = sampleAt(track, Math.round(station / track.spacing)), away = Math.hypot(x - spot.x, z - spot.z);
      if (away < best) [best, near] = [away, station];
    }
    const { progress, lateral } = locate(track, x, z, Math.round(near / track.spacing));
    return { station: progress, lateral };
  };
}

function cutInstances(track: Track, mesh: THREE.InstancedMesh, place: PlaceOf, region: Region): Cut | null {
  const base = new THREE.Matrix4(), spot = new THREE.Vector3(), moved: { readonly i: number; readonly matrix: THREE.Matrix4; readonly at: number }[] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, base);
    spot.setFromMatrixPosition(base);
    const found = place(spot.x, spot.z);
    if (found && region.clears(track, found.station, found.lateral)) moved.push({ i, matrix: base.clone(), at: found.station });
  }
  if (moved.length === 0) return null;
  const lowered = new THREE.Matrix4(), size = new THREE.Vector3();
  return {
    sinkers: moved.map(({ i, matrix, at }) => ({
      at,
      sink(share) {
        const kept = share >= 1 ? OPENINGS.gone : 1;
        lowered.copy(matrix).scale(size.setScalar(kept));
        lowered.elements[13] = (matrix.elements[13] ?? 0) + sinking(share);
        mesh.setMatrixAt(i, lowered);
        mesh.instanceMatrix.needsUpdate = true;
      },
    })),
    show: () => undefined,
  };
}

function cutTriangles(mesh: THREE.Mesh, place: PlaceOf, region: Region): Cut | null {
  const geometry: THREE.BufferGeometry = mesh.geometry, position = geometry.getAttribute('position'), whole = geometry.getIndex(), count = whole ? whole.count : position.count, places = new Map<number, ReturnType<PlaceOf>>(), kept: number[] = [], cut = new Map<number, number[]>();
  const placeOf = (corner: number): ReturnType<PlaceOf> => {
    const before = places.get(corner);
    if (before !== undefined) return before;
    const found = place(position.getX(corner), position.getZ(corner));
    places.set(corner, found);
    return found;
  };
  for (let i = 0; i < count; i += 3) {
    const corners = [i, i + 1, i + 2].map((k) => (whole ? whole.getX(k) : k)), found = corners.map(placeOf), at = found.reduce((sum, one) => sum + (one?.station ?? 0), 0) / 3;
    if (!found.every((one) => one && region.holds(one.station, one.lateral, at))) {
      kept.push(...corners);
      continue;
    }
    const group = Math.floor((at - region.from) / region.chunk);
    cut.set(group, [...cut.get(group) ?? [], ...corners]);
  }
  if (cut.size === 0) return null;
  const rest = new THREE.BufferAttribute(new Uint32Array(kept), 1), pieces = [...cut].map(([group, corners]) => {
    const part = new THREE.BufferGeometry(), piece = new THREE.Mesh(part, mesh.material);
    part.setIndex(new THREE.BufferAttribute(new Uint32Array(corners), 1));
    for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name, attribute);
    const box = new THREE.Box3(), corner = new THREE.Vector3();
    for (const k of corners) box.expandByPoint(corner.fromBufferAttribute(position, k));
    part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    piece.name = `${mesh.name || 'piece'}-opened`;
    piece.castShadow = mesh.castShadow;
    piece.receiveShadow = mesh.receiveShadow;
    piece.renderOrder = mesh.renderOrder;
    piece.layers.mask = mesh.layers.mask;
    piece.matrixAutoUpdate = piece.visible = false;
    mesh.parent?.add(piece);
    return { piece, part, at: region.from + (group + 0.5) * region.chunk };
  });
  let open = false;
  return {
    sinkers: pieces.map(({ piece, at }) => ({
      at,
      sink(share) {
        piece.visible = open && share < 1;
        piece.matrix.makeTranslation(0, sinking(share), 0);
        piece.matrixWorldNeedsUpdate = true;
      },
    })),
    show(wanted) {
      if (wanted === open) return;
      open = wanted;
      geometry.setIndex(open ? rest : whole);
      for (const { piece, part } of pieces) {
        piece.visible = open;
        for (const [name, attribute] of Object.entries(geometry.attributes)) if (!part.hasAttribute(name)) part.setAttribute(name, attribute);
      }
    },
  };
}

export interface OpeningView {
  update(view: LandmarkView): void;
}

export function openWay(track: Track, name: OpeningName): OpeningView {
  const region = REGIONS[name], place = placer(track, region), gate = gateOf(track);
  const listed = known.get(track) ?? [], cuts = listed.flatMap(({ mesh, opening }) => (opening === name ? (mesh instanceof THREE.InstancedMesh ? cutInstances(track, mesh, place, region) : cutTriangles(mesh, place, region)) ?? [] : []));
  const sinkers = cuts.flatMap(({ sinkers: own }) => own), shown = new Float64Array(sinkers.length).fill(0), shares = new Float64Array(sinkers.length);
  known.set(track, listed.filter(({ opening }) => opening !== name));
  if (name === 'fork') gate.armed = true;
  return {
    update({ station, route }) {
      const ahead = route?.split ?? 0;
      if (name === 'fork') [gate.station, gate.ahead] = [station, ahead];
      let open = false;
      sinkers.forEach(({ at }, i) => {
        const share = shares[i] = risen(region.wave, station, ahead, at);
        open ||= share > 0;
      });
      for (const cut of cuts) cut.show(open);
      sinkers.forEach((sinker, i) => {
        const share = shares[i] ?? 0;
        if (share === shown[i]) return;
        shown[i] = share;
        sinker.sink(share);
      });
    },
  };
}
