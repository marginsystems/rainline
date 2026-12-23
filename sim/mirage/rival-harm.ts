import { clamp, smoothstep } from '../math.ts';
import type { CarHull } from '../world/car-hull.ts';

export const HARM = {
  slots: 8,
  dent: { from: 1.4, full: 13, depth: [0.014, 0.15], radius: [0.3, 0.72] },
  scuff: { from: 0.35, perForce: 0.16, perSlide: 0.012, least: 0.25 },
  merge: { reach: 0.34, facing: 0.5, deeper: 0.35, worn: 0.5 },
  scuffWorth: 0.02,
  height: 0.56,
  body: { from: 2, perForce: 0.034 },
  lamp: { reach: 0.62, from: 3.2, perForce: 0.22, across: 0.72, inset: 0.4 },
  bumper: { from: 6, perForce: 0.13, within: 0.75 },
  cover: { from: 8.5, perForce: 0.1 },
  steam: [0.5, 1],
  slowFrom: [0.45, 1],
  slowest: 0.1,
} as const;

export interface Dent {
  x: number;
  z: number;
  nx: number;
  nz: number;
  depth: number;
  radius: number;
  scuff: number;
  serial: number;
}

export interface Harm {
  readonly dents: Dent[];
  readonly lamps: [number, number, number, number];
  readonly bumper: { front: number; rear: number; side: number };
  cover: number;
  total: number;
  serial: number;
}

export interface Blow {
  readonly x: number;
  readonly z: number;
  readonly nx: number;
  readonly nz: number;
  readonly force: number;
  readonly sliding: number;
}

export const freshHarm = (): Harm => ({ dents: [], lamps: [0, 0, 0, 0], bumper: { front: 0, rear: 0, side: 1 }, cover: 0, total: 0, serial: 0 });

export function mendHarm(harm: Harm): void {
  harm.dents.length = 0;
  harm.lamps.fill(0);
  Object.assign(harm.bumper, { front: 0, rear: 0, side: 1 });
  harm.cover = harm.total = 0;
  harm.serial += 1;
}

export const slowdown = (harm: Harm): number => 1 - HARM.slowest * smoothstep(...HARM.slowFrom, harm.total);

export const steamOf = (harm: Harm): number => smoothstep(...HARM.steam, harm.total);

const worthOf = ({ depth, scuff }: Pick<Dent, 'depth' | 'scuff'>): number => depth + scuff * HARM.scuffWorth;

export function hurt(harm: Harm, hull: CarHull, { x, z, nx, nz, force, sliding }: Blow): void {
  const { dent, scuff, lamp, bumper, cover, body, merge } = HARM, worn = clamp(force * scuff.perForce + (force > scuff.from ? sliding * scuff.perSlide : 0), 0, 1);
  if (force < scuff.from && worn < scuff.least / 4) return;
  harm.serial += 1;
  const share = smoothstep(dent.from, dent.full, force), depth = force < dent.from ? 0 : dent.depth[0] + (dent.depth[1] - dent.depth[0]) * share, radius = dent.radius[0] + (dent.radius[1] - dent.radius[0]) * share;
  const near = harm.dents.find((old) => Math.hypot(old.x - x, old.z - z) < merge.reach && old.nx * nx + old.nz * nz > merge.facing);
  if (near) {
    near.depth = Math.min(dent.depth[1], Math.max(near.depth, depth) + Math.min(near.depth, depth) * merge.deeper);
    near.radius = Math.max(near.radius, radius);
    near.scuff = Math.min(1, near.scuff + worn * merge.worn);
    near.serial = harm.serial;
  } else if (depth > 0 || worn > scuff.least) {
    const fresh: Dent = { x, z, nx, nz, depth, radius, scuff: Math.max(scuff.least, worn), serial: harm.serial };
    if (harm.dents.length < HARM.slots) harm.dents.push(fresh);
    else {
      const least = harm.dents.reduce((low, old) => (worthOf(old) < worthOf(low) ? old : low));
      if (worthOf(fresh) > worthOf(least)) harm.dents[harm.dents.indexOf(least)] = fresh;
    }
  }
  [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([side = 1, end = 1], i) => {
    const away = Math.hypot(x - side * lamp.across * hull.halfWidth, z - (end > 0 ? hull.front - lamp.inset : hull.rear + lamp.inset));
    if (away < lamp.reach && force > lamp.from) harm.lamps[i] = Math.min(1, (harm.lamps[i] ?? 0) + (force - lamp.from + 1) * lamp.perForce);
  });
  const end = z > hull.front - bumper.within ? 'front' : z < hull.rear + bumper.within ? 'rear' : null;
  if (end && force > bumper.from) {
    harm.bumper[end] = Math.min(1, harm.bumper[end] + (force - bumper.from + 1) * bumper.perForce);
    harm.bumper.side = Math.sign(x) || harm.bumper.side;
  }
  if (force > cover.from) harm.cover = Math.min(1, harm.cover + (force - cover.from + 1) * cover.perForce);
  harm.total = Math.min(1, harm.total + Math.max(0, force - body.from) * body.perForce);
}
