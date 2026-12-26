import * as THREE from 'three';
import { clamp, damp, lerp, mod, smoothstep } from '../../sim/math.ts';

export const OPENING = {
  seconds: 3.3,
  crane: { up: 0.46, down: 0.66, radius: [11, 10.4], height: [4.7, 4.4], fov: [41, 40] },
  tail: { radius: 4.6, height: 1.72, fov: 52 },
  behindBy: 0.56,
  far: 30,
  road: { ahead: 30, high: 2.6, from: 0.14, to: 0.5 },
  roadHalf: 9.2,
  roadEdge: 6,
  watch: 0.72,
  settleFrom: 0.64,
  aimFrom: 0.64,
  boardFrom: 0.72,
  skipRate: 3.6,
  skipEase: 9,
  roadFrom: 0.22,
} as const;

export interface ShotPose {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  fov: number;
}

const TURN = Math.PI * 2;
export const quintic = (share: number): number => { const t = clamp(share, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };

export function sweepTurn(from: number): number {
  const away = mod(Math.PI - from, TURN);
  return away > Math.PI ? away - TURN : away;
}

export function throughKeys(share: number, keys: readonly (readonly [number, number])[]): number {
  const last = keys.length - 1, slope = (i: number): number => {
    const before = keys[i - 1], after = keys[i + 1];
    if (!before || !after) return 0;
    const here = keys[i], rise = here ? (after[1] - here[1]) * (here[1] - before[1]) : 0;
    return rise <= 0 ? 0 : (after[1] - before[1]) / (after[0] - before[0]);
  };
  for (let i = 0; i < last; i++) {
    const a = keys[i], b = keys[i + 1];
    if (!a || !b || (share > b[0] && i < last - 1)) continue;
    const span = b[0] - a[0], t = clamp((share - a[0]) / span, 0, 1), t2 = t * t, t3 = t2 * t;
    return a[1] * (2 * t3 - 3 * t2 + 1) + slope(i) * span * (t3 - 2 * t2 + t) + b[1] * (3 * t2 - 2 * t3) + slope(i + 1) * span * (t3 - t2);
  }
  return keys[last]?.[1] ?? 0;
}

const withinRoad = (radius: number, angle: number): number => radius / (1 + (radius * Math.abs(Math.sin(angle)) / OPENING.roadHalf) ** OPENING.roadEdge) ** (1 / OPENING.roadEdge);

export class OpeningShot {
  private progress = 1;
  private rate = 1;
  private skipped = false;
  private fresh = false;
  private readonly start: ShotPose = { position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 0 };
  private readonly pads = new Set<number>();
  private forget: (() => void) | null = null;

  get active(): boolean {
    return this.progress < 1;
  }

  get boards(): boolean {
    return this.progress >= OPENING.boardFrom;
  }

  play(from: ShotPose): void {
    this.start.position.copy(from.position);
    this.start.target.copy(from.target);
    this.start.fov = from.fov;
    this.progress = 0;
    this.rate = 1;
    this.skipped = false;
    this.fresh = true;
  }

  private nearCar(x: number, z: number, yaw: number): void {
    const { crane, road, far, watch } = OPENING, { position, target } = this.start, back = crane.radius[0];
    this.fresh = false;
    if (Math.hypot(position.x - x, position.z - z) < far) return;
    position.set(x - Math.sin(yaw) * back, crane.height[0], z - Math.cos(yaw) * back);
    target.set(x, watch, z);
    this.start.fov = crane.fov[0];
  }

  skipOn(target: Window): void {
    this.forget?.();
    const key = (event: KeyboardEvent): void => { if (!event.repeat) this.skip(); }, press = (): void => this.skip();
    target.addEventListener('keydown', key);
    target.addEventListener('pointerdown', press);
    this.forget = () => {
      target.removeEventListener('keydown', key);
      target.removeEventListener('pointerdown', press);
      this.forget = null;
    };
    this.pads.clear();
    this.readPads(target.navigator);
  }

  skip(): void {
    this.skipped = true;
  }

  stop(): void {
    this.progress = 1;
    this.forget?.();
  }

  private readPads(navigator: Navigator): boolean {
    let fresh = false;
    for (const pad of navigator.getGamepads?.() ?? []) {
      for (const [i, button] of (pad?.buttons ?? []).entries()) {
        const id = (pad?.index ?? 0) * 100 + i;
        if (!button.pressed) this.pads.delete(id);
        else if (!this.pads.has(id)) { this.pads.add(id); fresh = true; }
      }
    }
    return fresh;
  }

  step(chase: ShotPose, x: number, z: number, yaw: number, dt: number, out: ShotPose): void {
    if (this.forget && typeof navigator !== 'undefined' && this.readPads(navigator)) this.skip();
    this.rate = damp(this.rate, this.skipped ? OPENING.skipRate : 1, OPENING.skipEase, dt);
    this.progress = Math.min(1, this.progress + dt * this.rate / OPENING.seconds);
    if (this.fresh) this.nearCar(x, z, yaw);
    const { crane, tail, road } = OPENING, share = this.progress, { position: from } = this.start;
    const first = Math.atan2(from.x - x, from.z - z) - yaw, turned = first + sweepTurn(first) * quintic(share / OPENING.behindBy), reach = Math.hypot(from.x - x, from.z - z);
    const along = (start: number, [up, down]: readonly [number, number], end: number): number => throughKeys(share, [[0, start], [crane.up, up], [crane.down, down], [1, end]]);
    const free = along(reach, crane.radius, tail.radius), radius = lerp(free, withinRoad(free, turned), smoothstep(0, OPENING.roadFrom, share)), height = along(from.y, crane.height, tail.height);
    const settle = quintic((share - OPENING.settleFrom) / (1 - OPENING.settleFrom)), aim = quintic((share - OPENING.aimFrom) / (1 - OPENING.aimFrom)), leave = smoothstep(0, road.from, share), looks = smoothstep(road.from, road.to, share);
    out.position.set(x + Math.sin(yaw + turned) * radius, height, z + Math.cos(yaw + turned) * radius).lerp(chase.position, settle);
    out.target.set(lerp(this.start.target.x, x, leave) + Math.sin(yaw) * road.ahead * looks, lerp(lerp(this.start.target.y, OPENING.watch, leave), road.high, looks), lerp(this.start.target.z, z, leave) + Math.cos(yaw) * road.ahead * looks).lerp(chase.target, aim);
    out.fov = lerp(along(this.start.fov, crane.fov, tail.fov), chase.fov, settle);
    if (!this.active) this.forget?.();
  }
}
