import { M } from './dmath.ts';

export function roadYaw(speed: number, steer: number, wheelbase: number): number {
  return speed / wheelbase * (M.sin(steer) / Math.max(0.2, M.cos(steer)));
}
