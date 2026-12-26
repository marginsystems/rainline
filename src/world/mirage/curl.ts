import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';

export const CURL = { arrives: 0.82, over: 0.05 } as const;

export interface CurlSpec {
  readonly strips: number;
  readonly wide: number;
  readonly curl: number;
}

export interface CurlSection {
  readonly shares: readonly number[];
  readonly nx: number;
  readonly nz: number;
}

export interface CurlPart {
  readonly geometry: THREE.BufferGeometry;
  readonly section: number;
  readonly strip: number;
  readonly at: (x: number, y: number, z: number) => CurlSpot;
}

export interface CurlSpot {
  readonly out: number;
  readonly up: number;
  readonly along: number;
}

interface Hinge {
  baseOut: number;
  baseUp: number;
  restOut: number;
  restUp: number;
  sine: number;
  cosine: number;
  sag: number;
}

export interface Curling {
  readonly geometry: THREE.BufferGeometry;
  update(phaseOf: (section: number, strip: number) => number): boolean;
}

const smooth = (share: number): number => share * share * share * (share * (share * 6 - 15) + 10);

export function curlShare(phase: number): number {
  const { arrives, over } = CURL;
  if (phase <= 0) return 0;
  if (phase >= 1) return 1;
  return phase < arrives ? smooth(phase / arrives) * (1 + over) : 1 + over * (1 + Math.cos(Math.PI * (phase - arrives) / (1 - arrives))) / 2;
}

export function hinges({ strips, wide, curl }: CurlSpec, share: number, turned: (strip: number) => number): readonly Hinge[] {
  let baseOut = 0, baseUp = 0, restOut = 0, restUp = 0;
  return Array.from({ length: strips }, (_, strip) => {
    const slope = curl * share * (strip + 0.5) * wide, lean = Math.atan(slope), up = turned(strip), now = lean * up, long = wide / Math.cos(lean);
    const hinge = { baseOut, baseUp, restOut, restUp, sine: Math.sin(now - lean), cosine: Math.cos(now - lean), sag: curl * share * (1 - clamp(up, 0, 1)) / 2 };
    baseOut += Math.cos(now) * long;
    baseUp += Math.sin(now) * long;
    restOut += wide;
    restUp += slope * wide;
    return hinge;
  });
}

export function buildCurling(spec: CurlSpec, sections: readonly CurlSection[], whole: THREE.BufferGeometry, parts: readonly Omit<CurlPart, 'geometry'>[], counts: readonly number[]): Curling {
  const position = whole.getAttribute('position'), normal = whole.getAttribute('normal'), corners = position.count;
  if (!(position instanceof THREE.BufferAttribute) || !(normal instanceof THREE.BufferAttribute)) throw new TypeError('curling needs its own corners');
  const restAt = Float32Array.from(position.array), restWay = Float32Array.from(normal.array), outs = new Float32Array(corners), ups = new Float32Array(corners), rows = new Uint8Array(corners);
  const ranges = sections.map(() => [] as { readonly from: number; readonly count: number; readonly strip: number }[]);
  let at = 0;
  parts.forEach(({ section, strip, at: spotAt }, i) => {
    const count = counts[i] ?? 0, last = (sections[section]?.shares.length ?? 1) - 1;
    ranges[section]?.push({ from: at, count, strip });
    for (let k = at; k < at + count; k++) {
      const x = restAt[k * 3] ?? 0, y = restAt[k * 3 + 1] ?? 0, z = restAt[k * 3 + 2] ?? 0;
      const { out, up, along } = spotAt(x, y, z);
      outs[k] = out;
      ups[k] = up;
      rows[k] = Math.round(Math.min(Math.max(along, 0), 1) * last);
    }
    at += count;
  });
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  whole.computeBoundingSphere();
  const shown = sections.map(() => new Float32Array(spec.strips).fill(1));

  const pose = (section: number): void => {
    const place = sections[section], turned = shown[section];
    if (!place || !turned) return;
    const { nx, nz, shares } = place, bent = shares.map((share) => hinges(spec, share, (strip) => curlShare(turned[strip] ?? 1)));
    for (const { from, count, strip } of ranges[section] ?? []) {
      for (let k = from; k < from + count; k++) {
        const hinge = bent[rows[k] ?? 0]?.[strip];
        if (!hinge) continue;
        const { baseOut, baseUp, restOut, restUp, sine, cosine, sag } = hinge;
        const i = k * 3, u = (outs[k] ?? 0) - restOut, over = clamp(u, 0, spec.wide), v = (ups[k] ?? 0) - restUp + sag * over * (spec.wide - over), out = baseOut + u * cosine - v * sine - (outs[k] ?? 0), up = baseUp + u * sine + v * cosine - (ups[k] ?? 0);
        position.setXYZ(k, (restAt[i] ?? 0) + nx * out, (restAt[i + 1] ?? 0) + up, (restAt[i + 2] ?? 0) + nz * out);
        const wayX = restWay[i] ?? 0, wayY = restWay[i + 1] ?? 0, wayZ = restWay[i + 2] ?? 0, across = wayX * nx + wayZ * nz, turnedAcross = across * cosine - wayY * sine - across;
        normal.setXYZ(k, wayX + nx * turnedAcross, across * sine + wayY * cosine, wayZ + nz * turnedAcross);
      }
      for (const attribute of [position, normal]) attribute.addUpdateRange(from * 3, count * 3);
    }
  };

  return {
    geometry: whole,
    update(phaseOf) {
      let changed = false;
      sections.forEach((_, section) => {
        const turned = shown[section];
        if (!turned) return;
        let moved = false;
        for (let strip = 0; strip < spec.strips; strip++) {
          const phase = phaseOf(section, strip);
          if (Math.abs(phase - (turned[strip] ?? 1)) < 1e-6) continue;
          turned[strip] = phase;
          moved = true;
        }
        if (!moved) return;
        if (!changed) for (const attribute of [position, normal]) attribute.clearUpdateRanges();
        pose(section);
        changed = true;
      });
      if (changed) position.needsUpdate = normal.needsUpdate = true;
      return changed;
    },
  };
}
