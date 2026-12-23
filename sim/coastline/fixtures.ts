import type { CarState } from '../car.ts';
import { strikeCar } from './drive.ts';
import { clamp } from '../math.ts';
import { VEHICLES } from './spec.ts';

export const BREAK = {
  lamp: { breakSpeed: 6.5, retainedSpeed: 0.8, impactDamage: 0.45, mass: 143, launch: 0.45, radius: 0.1 },
  sign: { breakSpeed: 7.5, retainedSpeed: 0.97, impactDamage: 0.1, mass: 19, launch: 1, radius: 0.065 },
  signSeconds: 0.34, rateMin: 1.3, rateMax: 3, speedToRate: 0.09, acceleration: 5.4, settlingSeconds: 0.36,
  bounceAngle: 0.065, friction: 7.5, tumbleDrag: 0.026, restitution: 0.15, tangentShare: 0.3,
  maxLaunch: 44, thudLimit: 2.8, thudShare: 0.12, faceMargin: 0.3, faceSpeed: 2, faceTicks: 1.2, faceInset: 0.1,
} as const;

export interface Post {
  readonly kind: 'lamp' | 'sign';
  readonly x: number;
  readonly z: number;
}

function release(post: Post, car: CarState, nx: number, nz: number, closing: number, depth: number) {
  const rule = BREAK[post.kind];
  const mass = VEHICLES.supercar.mass;
  const share = mass / (mass + rule.mass);
  const away = closing * (1 + BREAK.restitution) * share;
  const tangent = (car.vx * nz - car.vz * nx) * BREAK.tangentShare;
  const vx = -nx * away + nz * tangent, vz = -nz * away - nx * tangent;
  const scale = rule.launch * Math.min(1, BREAK.maxLaunch / Math.hypot(vx, vz));
  const rate = clamp(closing * BREAK.speedToRate, BREAK.rateMin, BREAK.rateMax);
  const contactTime = (Math.sqrt(rate * rate + BREAK.acceleration * Math.PI) - rate) / BREAK.acceleration;
  const speed = Math.hypot(car.vx, car.vz);
  const dx = post.kind === 'sign' ? -nx : car.vx / speed, dz = post.kind === 'sign' ? -nz : car.vz / speed;
  car.x += nx * depth * (1 - share);
  car.z += nz * depth * (1 - share);
  strikeCar(car, Math.max(closing * rule.impactDamage, Math.min(BREAK.thudLimit, closing * BREAK.thudShare)), -nx, -nz);
  const lost = closing * (1 - rule.retainedSpeed);
  car.vx += nx * lost;
  car.vz += nz * lost;
  return { x: post.x - nx * depth * share, z: post.z - nz * depth * share, dx, dz, vx: vx * scale, vz: vz * scale, rate, contactTime, seconds: 0, angle: 0 };
}

function fall(post: Post, motion: ReturnType<typeof release>, dt: number): void {
  const speed = Math.hypot(motion.vx, motion.vz);
  if (speed > 0) {
    const keep = Math.max(0, speed - (BREAK.friction + BREAK.tumbleDrag * speed * speed) * dt) / speed;
    motion.vx *= keep;
    motion.vz *= keep;
    motion.x += motion.vx * dt;
    motion.z += motion.vz * dt;
  }
  motion.seconds += dt;
  const { seconds, contactTime, rate } = motion;
  if (post.kind === 'sign') {
    const t = Math.min(1, seconds / BREAK.signSeconds);
    motion.angle = Math.PI / 2 * t * (2 - t);
  } else if (seconds < contactTime) {
    motion.angle = seconds * (rate + seconds * BREAK.acceleration * 0.5);
  } else {
    const settled = Math.min(1, (seconds - contactTime) / BREAK.settlingSeconds);
    motion.angle = Math.PI / 2 - BREAK.bounceAngle * (1 - settled) * Math.sin(Math.PI * settled);
  }
}

export class Fixtures {
  readonly fallen = new Map<Post, ReturnType<typeof release>>();
  readonly posts: readonly Post[];
  lift: { readonly y: number; readonly climb: number } | null = null;
  constructor(posts: readonly Post[]) { this.posts = posts; }
  reset(): void { this.fallen.clear(); }
  step(car: CarState, dt: number): boolean {
    const { halfWidth, halfLength } = VEHICLES.supercar;
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    let moved = false;
    for (const post of this.posts) {
      const motion = this.fallen.get(post);
      if (motion) { fall(post, motion, dt); continue; }
      const dx = post.x - car.x, dz = post.z - car.z;
      const across = dx * fz - dz * fx, ahead = dx * fx + dz * fz;
      const rule = BREAK[post.kind];
      const side = halfWidth + rule.radius - Math.abs(across);
      const end = halfLength + rule.radius - Math.abs(ahead);
      if (side <= 0 || end <= 0) continue;
      const speed = car.vx * fx + car.vz * fz;
      const gap = halfLength - ahead * (speed < 0 ? -1 : 1);
      const bumper = side < end && Math.abs(speed) > BREAK.faceSpeed && Math.abs(across) < halfWidth
        && gap < Math.abs(speed) * dt * BREAK.faceTicks + BREAK.faceMargin;
      const front = end <= side || bumper;
      const direction = -Math.sign((front ? ahead : across) || 1);
      const nx = direction * (front ? fx : fz), nz = direction * (front ? fz : -fx);
      const depth = bumper ? Math.max(0, gap) + BREAK.faceInset : Math.min(side, end);
      const closing = -(car.vx * nx + car.vz * nz);
      if (closing >= rule.breakSpeed) {
        this.fallen.set(post, release(post, car, nx, nz, closing, depth));
      } else {
        car.x += nx * depth;
        car.z += nz * depth;
        if (closing > 0) {
          car.vx += nx * closing * (1 + BREAK.restitution);
          car.vz += nz * closing * (1 + BREAK.restitution);
        }
      }
      moved = true;
    }
    return moved;
  }
}
