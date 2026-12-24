import { clamp, damp, dampAngle, lerp } from '../../sim/math.ts';
import { quintic, type ShotPose } from './opening-shot.ts';

export const FINISH_SHOT = {
  seconds: 3.4,
  aimed: 0.86,
  beside: { out: 7.6, along: -1, height: 4.6 },
  wide: { aspect: 1.6, radius: 6.6, height: 0.98, look: 0.62, aside: 0.7, angle: 0.5, fov: 42 },
  upright: { aspect: 0.5, radius: 10.5, height: 1.4, look: -0.9, aside: -0.25, angle: 0.28, fov: 50 },
  sway: { turn: 0.2, near: 0.45, rise: 0.3, seconds: [19, 27, 14] },
  yawRate: 3.2,
  frameRate: 5,
  clear: 0.5,
  settleRate: 3,
  squeezed: { perMetre: 0.7, most: 3, rate: 5 },
} as const;

const TURN = Math.PI * 2;

export class FinishShot {
  private playing = false;
  private progress = 0;
  private seconds = 0;
  private yaw = 0;
  private tall = Number.NaN;
  private lift = 0;
  private risen = 0;

  get active(): boolean {
    return this.playing;
  }

  get share(): number {
    return this.playing ? quintic(this.progress) : 0;
  }

  play(yaw: number): void {
    this.playing = true;
    this.progress = this.seconds = this.lift = this.risen = 0;
    this.tall = Number.NaN;
    this.yaw = yaw;
  }

  stop(): void {
    this.playing = false;
  }

  anchor(yaw: number): void {
    this.yaw = yaw;
  }

  step(live: ShotPose, x: number, z: number, yaw: number, aspect: number, dt: number, out: ShotPose): void {
    const { seconds, aimed, beside, wide, upright, sway, yawRate, frameRate } = FINISH_SHOT, wanted = clamp((wide.aspect - aspect) / (wide.aspect - upright.aspect), 0, 1);
    this.progress = Math.min(1, this.progress + dt / seconds);
    this.seconds += dt;
    this.yaw = dampAngle(this.yaw, yaw, yawRate, dt);
    this.tall = Number.isNaN(this.tall) ? wanted : damp(this.tall, wanted, frameRate, dt);
    const wave = (i: number): number => Math.sin(this.seconds / (sway.seconds[i] ?? 1) * TURN), size = (name: keyof typeof wide): number => lerp(wide[name], upright[name], this.tall);
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), dx = live.position.x - x, dz = live.position.z - z;
    const turned = size('angle') + wave(0) * sway.turn, radius = size('radius') + wave(1) * sway.near, right = Math.sin(turned) * radius, ahead = Math.cos(turned) * radius;
    const share = quintic(this.progress), rest = 1 - share, a = rest * rest, b = 2 * rest * share, c = share * share;
    const across = a * (dz * sin - dx * cos) + b * beside.out + c * right, along = a * (dx * sin + dz * cos) + b * beside.along + c * ahead;
    const aim = quintic(this.progress / aimed), aside = size('aside') / radius, { target } = live;
    const wantX = x - (ahead * cos + right * sin) * aside, wantZ = z + (ahead * sin - right * cos) * aside;
    out.target.set(lerp(target.x, wantX, aim), lerp(target.y, size('look'), aim), lerp(target.z, wantZ, aim));
    out.position.set(x + along * sin - across * cos, a * live.position.y + b * beside.height + c * (size('height') + wave(2) * sway.rise), z + along * cos + across * sin);
    out.fov = lerp(live.fov, size('fov'), share);
  }

  riseOver(pushed: number, dt: number): number {
    const { perMetre, most, rate } = FINISH_SHOT.squeezed;
    this.risen = damp(this.risen, Math.min(most, pushed * perMetre), rate, dt);
    return this.risen;
  }

  liftOver(height: number, ground: number, dt: number): number {
    const need = Math.max(0, ground + FINISH_SHOT.clear - height) * this.share;
    this.lift = need > this.lift ? need : damp(this.lift, need, FINISH_SHOT.settleRate, dt);
    return this.lift;
  }
}
