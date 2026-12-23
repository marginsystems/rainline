import { clamp, lerp, mod } from '../math.ts';
import { sampleAt, type Track } from '../track.ts';
import { STATION } from './course.ts';

export const RACE_LINE = {
  node: 12,
  side: 5.4,
  bridge: 1.2,
  bridgeFrom: STATION.funnelFrom - 40,
  bridgeTo: STATION.shoreFrom + 30,
  passes: 700,
  relax: 1,
  cornering: 17.5,
  braking: 13,
  top: 56,
  rampSpeed: [47, 54],
  rampFrom: STATION.rampFrom - 60,
} as const;

export interface RaceLine {
  offsetAt(distance: number): number;
  speedAt(distance: number): number;
}

interface Node {
  readonly x: number;
  readonly z: number;
  readonly nx: number;
  readonly nz: number;
  readonly limit: number;
}

function relaxed(nodes: readonly Node[]): Float64Array {
  const count = nodes.length, offsets = new Float64Array(count);
  const px = Float64Array.from(nodes, (node) => node.x), pz = Float64Array.from(nodes, (node) => node.z);
  const smooth = (values: Float64Array, i: number): number => {
    const before = i > 0 ? i - 1 : count - 1, after = i < count - 1 ? i + 1 : 0;
    const back = before > 0 ? before - 1 : count - 1, ahead = after < count - 1 ? after + 1 : 0;
    return (4 * ((values[before] ?? 0) + (values[after] ?? 0)) - (values[back] ?? 0) - (values[ahead] ?? 0)) / 6;
  };
  for (let pass = 0; pass < RACE_LINE.passes; pass++) {
    for (let i = 0; i < count; i++) {
      const node = nodes[i];
      if (!node) continue;
      const x = smooth(px, i), z = smooth(pz, i);
      const wanted = (x - node.x) * node.nx + (z - node.z) * node.nz, held = offsets[i] ?? 0;
      const offset = clamp(held + (wanted - held) * RACE_LINE.relax, -node.limit, node.limit);
      offsets[i] = offset;
      px[i] = node.x + node.nx * offset;
      pz[i] = node.z + node.nz * offset;
    }
  }
  return offsets;
}

export function planRaceLine(track: Track): RaceLine {
  const count = Math.round(track.length / RACE_LINE.node), step = track.length / count;
  const nodes = Array.from({ length: count }, (_, i): Node => {
    const station = i * step, sample = sampleAt(track, Math.round(station / track.spacing));
    const onBridge = station > RACE_LINE.bridgeFrom && station < RACE_LINE.bridgeTo;
    return { x: sample.x, z: sample.z, nx: sample.nx, nz: sample.nz, limit: onBridge ? RACE_LINE.bridge : RACE_LINE.side };
  });
  const offsets = relaxed(nodes), speeds = new Float64Array(count);
  const point = (i: number): readonly [number, number] => {
    const node = nodes[mod(i, count)], offset = offsets[mod(i, count)] ?? 0;
    return node ? [node.x + node.nx * offset, node.z + node.nz * offset] : [0, 0];
  };
  for (let i = 0; i < count; i++) {
    const [ax, az] = point(i - 2), [bx, bz] = point(i), [cx, cz] = point(i + 2);
    const ab = Math.hypot(bx - ax, bz - az), bc = Math.hypot(cx - bx, cz - bz), ca = Math.hypot(cx - ax, cz - az);
    const curvature = 2 * Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / Math.max(ab * bc * ca, 1);
    speeds[i] = Math.min(RACE_LINE.top, Math.sqrt(RACE_LINE.cornering / Math.max(curvature, 1e-5)));
  }
  for (let i = count * 2; i > 0; i--) {
    const next = speeds[mod(i, count)] ?? 0, here = mod(i - 1, count);
    speeds[here] = Math.min(speeds[here] ?? 0, Math.sqrt(next * next + 2 * RACE_LINE.braking * step));
  }
  const read = (values: Float64Array, distance: number): number => {
    const place = mod(distance, track.length) / step, from = Math.floor(place);
    return lerp(values[from % count] ?? 0, values[(from + 1) % count] ?? 0, place - from);
  };
  return { offsetAt: (distance) => read(offsets, distance), speedAt: (distance) => read(speeds, distance) };
}
