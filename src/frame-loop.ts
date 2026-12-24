export const FRAME_LOOP = { placingMs: 0.01, failuresInARow: 3 } as const;

export interface Clock {
  now(): number;
  next(frame: (now: number) => void): void;
}

const SCREEN: Clock = { now: () => performance.now(), next: (frame) => void requestAnimationFrame(frame) };

export function createFrameLoop(step: (frameMs: number) => void, broken: () => void = () => undefined, clock: Clock = SCREEN) {
  let last = 0, failures = 0;
  const frame = (now: number): void => {
    const frameMs = now - last;
    last = now;
    try {
      step(frameMs);
      failures = 0;
    } catch (error) {
      console.error(error);
      if (++failures >= FRAME_LOOP.failuresInARow) return broken();
    }
    clock.next(frame);
  };
  return {
    place(): void { step(FRAME_LOOP.placingMs); },
    start(): void {
      last = clock.now();
      clock.next(frame);
    },
  };
}
