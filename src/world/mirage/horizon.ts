import type * as THREE from 'three';

export const HORIZON = {
  cell: 5,
  probe: 2,
  ways: 384,
  half: 1.3,
  near: 6,
  far: 1400,
  stride: 5,
  growth: 0.03,
  step: 6,
  lead: 3,
  slack: 5,
  stray: 4.5,
  rise: 1,
} as const;

export interface Spot {
  readonly x: number;
  readonly z: number;
}

export interface Eye extends Spot {
  readonly y: number;
}

export interface Relief {
  readonly sure: Float32Array;
  readonly wide: number;
  readonly deep: number;
  readonly x: number;
  readonly z: number;
}

export type Gap = (x: number, y: number, z: number, side: number, cut: number) => boolean;

function lowestAround(from: Float32Array, wide: number, deep: number): Float32Array {
  const across = new Float32Array(from.length).fill(-Infinity), sure = new Float32Array(from.length).fill(-Infinity);
  for (let j = 0; j < deep; j++) for (let i = 1; i < wide - 1; i++) {
    const at = j * wide + i;
    across[at] = Math.min(from[at - 1] ?? 0, from[at] ?? 0, from[at + 1] ?? 0);
  }
  for (let at = wide; at < from.length - wide; at++) sure[at] = Math.min(across[at - wide] ?? 0, across[at] ?? 0, across[at + wide] ?? 0);
  return sure;
}

export function reliefOf(land: THREE.BufferGeometry, gap: Gap): Relief {
  const place = land.getAttribute('position').array, sides = land.getAttribute('aSide').array, cuts = land.getAttribute('aCut').array, corners = land.getIndex()?.array ?? [], { cell } = HORIZON;
  land.computeBoundingBox();
  const { min, max } = land.boundingBox ?? { min: { x: 0, z: 0 }, max: { x: 0, z: 0 } }, x = Math.floor(min.x / cell) * cell, z = Math.floor(min.z / cell) * cell, wide = Math.ceil((max.x - x) / cell) + 1, deep = Math.ceil((max.z - z) / cell) + 1;
  const lows = new Float32Array(wide * deep).fill(Infinity), open = Uint8Array.from(sides, (side, corner) => (gap(place[corner * 3] ?? 0, place[corner * 3 + 1] ?? 0, place[corner * 3 + 2] ?? 0, side, cuts[corner] ?? 0) ? 1 : 0));
  for (let i = 0; i < corners.length; i += 3) {
    const a = corners[i] ?? 0, b = corners[i + 1] ?? 0, c = corners[i + 2] ?? 0;
    const ax = (place[a * 3] ?? 0) - x, ay = place[a * 3 + 1] ?? 0, az = (place[a * 3 + 2] ?? 0) - z, bx = (place[b * 3] ?? 0) - x, by = place[b * 3 + 1] ?? 0, bz = (place[b * 3 + 2] ?? 0) - z, cx = (place[c * 3] ?? 0) - x, cy = place[c * 3 + 1] ?? 0, cz = (place[c * 3 + 2] ?? 0) - z;
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az), upX = area === 0 ? 0 : ((by - ay) * (cz - az) - (cy - ay) * (bz - az)) / area, upZ = area === 0 ? 0 : ((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / area;
    const west = Math.min(ax, bx, cx), east = Math.max(ax, bx, cx), north = Math.min(az, bz, cz), south = Math.max(az, bz, cz), lowest = (open[a] ?? 0) + (open[b] ?? 0) + (open[c] ?? 0) > 0 ? -Infinity : Math.min(ay, by, cy);
    for (let j = Math.floor(north / cell); j <= Math.floor(south / cell); j++) for (let k = Math.floor(west / cell); k <= Math.floor(east / cell); k++) {
      const at = j * wide + k, atX = upX > 0 ? Math.max(west, k * cell) : Math.min(east, (k + 1) * cell), atZ = upZ > 0 ? Math.max(north, j * cell) : Math.min(south, (j + 1) * cell);
      lows[at] = Math.min(lows[at] ?? 0, lowest === -Infinity || area === 0 ? lowest : Math.max(lowest, ay + (atX - ax) * upX + (atZ - az) * upZ));
    }
  }
  for (let at = 0; at < lows.length; at++) if (lows[at] === Infinity) lows[at] = -Infinity;
  return { sure: lowestAround(lows, wide, deep), wide, deep, x, z };
}

export function bored(relief: Relief, holes: readonly Spot[]): Relief {
  const { wide, x, z } = relief, sure = relief.sure.slice();
  for (const hole of holes) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sure[(Math.floor((hole.z - z) / HORIZON.cell) + j) * wide + Math.floor((hole.x - x) / HORIZON.cell) + i] = -Infinity;
  return { ...relief, sure };
}

const heightAt = ({ sure, wide, x, z }: Relief, spot: Spot): number => sure[Math.floor((spot.z - z) / HORIZON.cell) * wide + Math.floor((spot.x - x) / HORIZON.cell)] ?? -Infinity;

const REACHES = ((): Float32Array => {
  const list: number[] = [];
  for (let away: number = HORIZON.near; away < HORIZON.far; away += Math.max(HORIZON.stride, away * HORIZON.growth)) list.push(away);
  return Float32Array.from(list);
})();

const REACH_AT = Uint16Array.from({ length: HORIZON.far + 1 }, (_, metres) => Math.max(0, REACHES.findLastIndex((away) => away <= metres)));

export interface Reliefs {
  readonly day: Relief;
  readonly night: Relief;
  readonly tunnel: Relief;
}

export class Horizon {
  private readonly edge = new Float32Array(HORIZON.ways * REACHES.length);
  private readonly reliefs: Reliefs;
  private seen: { readonly eye: Eye; readonly yaw: number; readonly turned: boolean } | null = null;
  private from: Eye = { x: NaN, y: NaN, z: NaN };
  private yaw = 0;

  constructor(reliefs: Reliefs) {
    this.reliefs = reliefs;
  }

  look(eye: Eye, yaw: number, turned: boolean): Eye {
    const { seen } = this;
    if (seen && seen.eye.x === eye.x && seen.eye.y === eye.y && seen.eye.z === eye.z && seen.yaw === yaw && seen.turned === turned) return this.from;
    const { cell, ways, half, lead, rise } = HORIZON, { edge, reliefs: { day, night, tunnel } } = this, from = { x: eye.x + Math.sin(yaw) * lead, y: eye.y + rise, z: eye.z + Math.cos(yaw) * lead };
    const { sure, wide, deep, x, z } = turned ? night : heightAt(day, from) > from.y ? tunnel : day, fromI = (from.x - x) / cell, fromJ = (from.z - z) / cell;
    this.seen = { eye, yaw, turned };
    this.from = from;
    this.yaw = yaw;
    for (let way = 0, slot = 0; way < ways; way++) {
      const turn = yaw + ((way + 0.5) / ways * 2 - 1) * half, stepI = Math.sin(turn) / cell, stepJ = Math.cos(turn) / cell;
      let most = -Infinity;
      for (let k = 0; k < REACHES.length; k++, slot++) {
        const away = REACHES[k] ?? 1, i = Math.floor(fromI + stepI * away), j = Math.floor(fromJ + stepJ * away);
        if (i >= 0 && j >= 0 && i < wide && j < deep) most = Math.max(most, ((sure[j * wide + i] ?? 0) - from.y) / away);
        edge[slot] = most;
      }
    }
    return from;
  }

  hides(x: number, top: number, z: number, room: number): boolean {
    const { from, edge, yaw } = this, dx = x - from.x, dz = z - from.z, away = Math.sqrt(dx * dx + dz * dz), short = away - room, { ways, half, near, far } = HORIZON;
    if (!(short > near)) return false;
    const raw = Math.atan2(dx, dz) - yaw, turn = raw - Math.round(raw / (Math.PI * 2)) * Math.PI * 2, spread = Math.asin(room / away), scale = ways / 2 / half;
    const first = Math.floor((turn - spread + half) * scale), last = Math.floor((turn + spread + half) * scale);
    if (first < 0 || last >= ways) return false;
    const up = top - from.y, rises = up / (up > 0 ? short : away + room), reach = REACH_AT[Math.min(far, Math.floor(short))] ?? 0;
    for (let way = Math.max(0, first - 1); way <= Math.min(ways - 1, last + 1); way++) if ((edge[way * REACHES.length + reach] ?? 0) < rises) return false;
    return true;
  }
}

export const strayed = (from: Eye, { x, y, z }: Eye): boolean => Math.hypot(x - from.x, z - from.z) > HORIZON.stray || y > from.y;

export function sawFrom({ x, y, z }: Eye, camera: THREE.Camera): boolean {
  const m = camera.matrixWorld.elements;
  return Math.hypot(m[12] - x, m[14] - z) <= HORIZON.slack && m[13] <= y;
}
