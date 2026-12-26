import * as THREE from 'three';
import { clamp, lerp } from '../../sim/math.ts';
import type { CraftParts } from '../../sim/mirage/craft.ts';
import { SEA_LEVEL } from '../../sim/mirage/sky-way.ts';
import type { Corner } from './screen-bounds.ts';

export const CRAFT_BOXES = {
  wings: { low: [-0.1, -0.1, -1.25], high: [4.7, 1.1, 0.95], upright: { from: 0.38, to: 0.95, top: 2.4 } },
  canards: { low: [0.9, 0.62, 0.98], high: [1.72, 0.94, 1.6] },
  hull: { low: [-0.1, -0.4, -2.34], high: [1.56, 0.36, 3.05] },
  stem: { low: [-0.1, 0.2, 1.4], high: [0.62, 0.56, 3.05] },
  bow: { from: 0.5, to: 0.75, short: 2.05 },
  nozzle: { low: [-0.1, 0.12, -2.6], high: [0.6, 0.8, -2.3] },
  loose: 0.22,
  none: 9,
  spray: 0.05,
  level: 0.45,
  rival: { nozzle: 2.85, fins: 1.6, steepest: 0.5, spray: 0.15 },
} as const;

type Box = { readonly low: Corner; readonly high: Corner };

const BOXES = 4, AT = { wings: 0, canards: 1, hull: 2, nozzle: 3 } as const;

export const CRAFT_GLSL = `uniform vec4 uCraft; uniform vec4 uCraftSea; uniform vec3 uCraftLow[${BOXES}], uCraftHigh[${BOXES}];
bool withinCraft(vec3 place){
  vec3 at = vec3(abs(place.x), place.yz);
  for(int i = 0; i < ${BOXES}; i++) if(all(greaterThan(at, uCraftLow[i])) && all(lessThan(at, uCraftHigh[i]))) return true;
  return false;
}`;

export const CRAFT_RAY_GLSL = `bool craftOnRay(vec3 from, vec3 ray){
  for(int i = 0; i < ${BOXES}; i++){
    vec3 first = (vec3(-uCraftHigh[i].x, uCraftLow[i].yz) - from) / ray, second = (uCraftHigh[i] - from) / ray;
    vec3 enter = min(first, second), leave = max(first, second);
    if(uCraftLow[i].x < uCraftHigh[i].x && min(min(leave.x, leave.y), leave.z) > max(max(max(enter.x, enter.y), enter.z), 0.0)) return true;
  }
  return false;
}`;

export const unfolded = (parts: CraftParts | null | undefined): parts is CraftParts =>
  parts != null && (parts.wheels > 0 || parts.tail > 0 || parts.wings > 0 || parts.jet > 0 || parts.hull > 0);

const wingTop = ({ wings }: CraftParts): number => {
  const { high, upright } = CRAFT_BOXES.wings;
  return wings > upright.from && wings < upright.to ? upright.top : high[1];
};

const bowReach = ({ hull: out }: CraftParts): number => {
  const { hull: { high }, bow } = CRAFT_BOXES;
  return lerp(bow.short, high[2], clamp((out - bow.from) / (bow.to - bow.from), 0, 1));
};

const depthOf = ({ near, far }: THREE.PerspectiveCamera, metres: number): number => clamp(far * (metres - near) / (Math.max(metres, near) * (far - near)), 0, 1);

export class CraftBoxes {
  readonly state: THREE.Vector4;
  readonly sea = new THREE.Vector4(0, 1, 0, 0);
  readonly low = Array.from({ length: BOXES }, () => new THREE.Vector3());
  readonly high = Array.from({ length: BOXES }, () => new THREE.Vector3());
  readonly least: [number, number, number];
  readonly most: [number, number, number];
  private readonly car: Box;

  constructor(car: Box) {
    this.car = car;
    this.state = new THREE.Vector4(0, car.low[2], 0, 1);
    this.least = [...car.low];
    this.most = [...car.high];
    this.clear();
  }

  follow({ elements }: THREE.Matrix4, parts: CraftParts | null | undefined): void {
    this.state.set(0, this.car.low[2], 0, 1);
    this.clear();
    if (!unfolded(parts)) return;
    const { wings, canards, hull, stem, nozzle, spray } = CRAFT_BOXES, afloat = parts.wheels > 0, loose = afloat ? CRAFT_BOXES.loose : 0;
    this.state.x = 1;
    this.sea.set(elements[1], elements[5], elements[9], elements[13] - SEA_LEVEL - spray);
    if (parts.wings > 0) this.put(AT.wings, wings, 0, wings.high[2], wingTop(parts));
    if (parts.tail > 0) this.put(AT.canards, canards, loose, canards.high[2]);
    if (parts.hull > 0) this.put(AT.hull, afloat ? hull : stem, loose, bowReach(parts));
    if (parts.jet <= 0) return;
    this.put(AT.nozzle, nozzle, loose, nozzle.high[2]);
    this.state.y = nozzle.low[2];
  }

  seenFrom(camera: THREE.PerspectiveCamera, { elements: at }: THREE.Matrix4): void {
    if (this.state.x <= 0) return;
    const { elements: view } = camera.matrixWorldInverse, [, , rear] = this.car.low, away = -(view[2] * at[12] + view[6] * at[13] + view[10] * at[14] + view[14]);
    this.state.z = depthOf(camera, away + rear);
    this.state.w = depthOf(camera, away - rear);
  }

  private clear(): void {
    const { none } = CRAFT_BOXES;
    for (const corner of this.low) corner.setScalar(none);
    for (const corner of this.high) corner.setScalar(-none);
    for (const axis of [0, 1, 2] as const) {
      this.least[axis] = this.car.low[axis];
      this.most[axis] = this.car.high[axis];
    }
  }

  private put(slot: number, { low: [near, bottom, rear], high: [wide, top] }: Box, loose: number, front: number, highest: number = top): void {
    const { least, most } = this, under = bottom - loose, over = highest + loose;
    this.low[slot]?.set(near, under, rear);
    this.high[slot]?.set(wide, over, front);
    least[0] = Math.min(least[0], -wide);
    least[1] = Math.min(least[1], under);
    least[2] = Math.min(least[2], rear);
    most[0] = Math.max(most[0], wide);
    most[1] = Math.max(most[1], over);
    most[2] = Math.max(most[2], front);
  }
}

export interface Reach {
  wide: number;
  tall: number;
  long: number;
  middle: number;
}

export const freshReach = (): Reach => ({ wide: 0, tall: 0, long: 0, middle: 0 });

export function reachOf([wide, tall, long]: Corner, centreY: number, parts: CraftParts | undefined, { elements }: THREE.Matrix4, into: Reach): Reach {
  into.wide = wide;
  into.tall = tall;
  into.long = long;
  into.middle = centreY;
  if (!unfolded(parts)) return into;
  const { wings, canards, hull, loose, rival } = CRAFT_BOXES, wheelsIn = parts.wheels > 0, water = (SEA_LEVEL + rival.spray - elements[13]) / Math.max(elements[5], rival.steepest);
  const low = wheelsIn ? Math.max(hull.low[1] - loose, water) : centreY - tall, high = Math.max(centreY + tall, parts.wings > 0 ? wingTop(parts) : 0, parts.tail > 0 ? rival.fins : 0);
  if (wheelsIn) into.wide = Math.max(wide, parts.wings > 0 ? wings.high[0] : canards.high[0]);
  into.tall = (high - low) / 2;
  into.long = Math.max(long, parts.jet > 0 ? rival.nozzle : 0, parts.hull > 0 ? bowReach(parts) : 0);
  into.middle = (high + low) / 2;
  return into;
}
