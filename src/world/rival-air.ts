import { clamp, damp, lerp, smoothstep } from '../../sim/math.ts';
import { SPAN } from '../../sim/mirage/course.ts';

export const RIVAL_AIR = {
  noses: [1.15, 1.5, 1.3],
  steepest: 0.17,
  slowest: 12,
  roll: [0.045, 0.085],
  shuffle: [0.618, 0.382],
  climb: [1.5, 4],
  touchdown: [0.05, 0.46],
  gap: -1,
  sinking: 0.1,
  noseRate: 15,
  rollRate: 13,
  groundRate: 11,
  quickest: 0.38,
} as const;

export interface AirMoment {
  readonly airborne: boolean;
  readonly climb: number;
  readonly speed: number;
  readonly pitch: number;
  readonly height: number;
  readonly ground: number;
  readonly slope: number;
}

export interface RivalAir {
  readonly pitch: number;
  readonly roll: number;
  reset(): void;
  step(moment: AirMoment, dt: number): void;
}

export function rollOf(seat: number, jump: number): number {
  const [bySeat, byJump] = RIVAL_AIR.shuffle, share = (seat * bySeat + jump * byJump) % 1;
  return lerp(...RIVAL_AIR.roll, share) * ((seat + jump) % 2 === 0 ? 1 : -1);
}

export function createRivalAir(seat: number): RivalAir {
  const nose = RIVAL_AIR.noses[seat % RIVAL_AIR.noses.length] ?? RIVAL_AIR.noses[0];
  let pitch = 0, roll = 0, jumps = 0, lean = 0, flying = false;
  const towards = (now: number, wanted: number, rate: number, dt: number): number => now + clamp(damp(now, wanted, rate, dt) - now, -RIVAL_AIR.quickest * dt, RIVAL_AIR.quickest * dt);
  return {
    get pitch() { return pitch; },
    get roll() { return roll; },
    reset() {
      pitch = roll = 0;
      flying = false;
    },
    step({ airborne, climb, speed, pitch: rode, height, ground, slope }, dt) {
      if (airborne && !flying) lean = rollOf(seat, jumps++) * smoothstep(...RIVAL_AIR.climb, climb);
      flying = airborne;
      if (!airborne) {
        pitch = damp(pitch, 0, RIVAL_AIR.groundRate, dt);
        roll = damp(roll, 0, RIVAL_AIR.groundRate, dt);
        return;
      }
      const deck = ground > RIVAL_AIR.gap ? ground : SPAN.height, free = climb >= 0 ? 1 : smoothstep(...RIVAL_AIR.touchdown, (height - deck) / Math.max(-climb, RIVAL_AIR.sinking));
      const arc = clamp(Math.atan2(climb, Math.max(speed, RIVAL_AIR.slowest)) * nose, -RIVAL_AIR.steepest, RIVAL_AIR.steepest);
      pitch = towards(rode + pitch, lerp(clamp(slope, -RIVAL_AIR.steepest, RIVAL_AIR.steepest), -arc, free), RIVAL_AIR.noseRate, dt) - rode;
      roll = towards(roll, lean * free, RIVAL_AIR.rollRate, dt);
    },
  };
}
