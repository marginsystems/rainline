import * as THREE from 'three';
import { partUploads } from './part-uploads.ts';

export interface LiftCorners {
  readonly full: ArrayLike<number>;
  readonly sunk?: ArrayLike<number>;
  readonly arm?: ArrayLike<number>;
  readonly side?: ArrayLike<number>;
  readonly along?: readonly { readonly tx: number; readonly tz: number; readonly fall: number; readonly climb: number }[];
}

export interface LiftStep {
  share: number;
  swing: number;
  out: number;
  tilt: number;
  lean: number;
}

export interface Lifting {
  readonly geometry: THREE.BufferGeometry;
  update(stepOf: (block: number, into: LiftStep) => void): boolean;
}

const SAME = 1e-5;

export function buildLifting(geometry: THREE.BufferGeometry, counts: readonly number[], { full, sunk, arm, side, along }: LiftCorners, most: number): Lifting {
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  if (!(position instanceof THREE.BufferAttribute) || !(normal instanceof THREE.BufferAttribute)) throw new TypeError('lifting needs its own corners');
  const flat = Float32Array.from({ length: position.count }, (_, k) => position.getY(k)), starts: number[] = [], step: LiftStep = { share: 1, swing: 0, out: 1, tilt: 0, lean: 0 };
  const shown = counts.map((): LiftStep => ({ share: Number.NaN, swing: Number.NaN, out: Number.NaN, tilt: Number.NaN, lean: Number.NaN }));
  let corners = 0;
  for (const count of counts) {
    starts.push(corners);
    corners += count;
  }
  if (corners !== position.count) throw new RangeError('every corner belongs to one block');
  position.setUsage(THREE.DynamicDrawUsage);
  if (along) normal.setUsage(THREE.DynamicDrawUsage);
  const uploads = partUploads(along ? [position, normal] : [position]);

  const place = (block: number, { share, swing, out, tilt, lean }: LiftStep): void => {
    const from = starts[block] ?? 0, count = counts[block] ?? 0;
    for (let k = from; k < from + count; k++) {
      position.setY(k, (flat[k] ?? 0) + (full[k] ?? 0) * share + swing + (sunk?.[k] ?? 0) * (out - 1) + (arm?.[k] ?? 0) * tilt + (side?.[k] ?? 0) * lean);
      const way = along?.[k];
      if (!way) continue;
      const climb = way.fall + way.climb * share + tilt, long = Math.hypot(climb, lean, 1);
      normal.setXYZ(k, -(climb * way.tx + lean * way.tz) / long, 1 / long, -(climb * way.tz - lean * way.tx) / long);
    }
    uploads.moved(from, count);
  };

  const update: Lifting['update'] = (stepOf) => {
    let changed = false;
    shown.forEach((last, block) => {
      stepOf(block, step);
      if (Math.abs(step.share - last.share) < SAME && Math.abs(step.swing - last.swing) < SAME && Math.abs(step.out - last.out) < SAME && Math.abs(step.tilt - last.tilt) < SAME && Math.abs(step.lean - last.lean) < SAME) return;
      Object.assign(last, step);
      place(block, step);
      changed = true;
    });
    if (!changed) return false;
    position.needsUpdate = true;
    if (along) normal.needsUpdate = true;
    return true;
  };

  update((_, into) => Object.assign(into, { share: 1, swing: 0, out: 1, tilt: 0, lean: 0 }));
  for (const attribute of [position, normal]) attribute.clearUpdateRanges();
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += most;
  return { geometry, update };
}
