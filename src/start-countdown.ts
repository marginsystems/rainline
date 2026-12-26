export const COUNTDOWN = { seconds: 3, leadSeconds: 0.35 } as const;

export interface StartCountdown {
  reset(): void;
  step(dt: number): boolean;
  restore(): void;
}

export function createStartCountdown(show: (text: string) => void, beep: () => void, go: () => void): StartCountdown {
  let remaining = 0;
  return {
    reset() {
      remaining = COUNTDOWN.seconds + COUNTDOWN.leadSeconds;
    },
    step(dt) {
      if (remaining <= 0) return false;
      const previous = Math.ceil(remaining);
      remaining -= dt;
      const digit = Math.ceil(remaining);
      if (digit === previous) return false;
      if (digit > 0) {
        show(String(digit));
        beep();
        return false;
      }
      show('GO');
      go();
      return true;
    },
    restore() {
      if (remaining > 0 && remaining <= COUNTDOWN.seconds) show(String(Math.ceil(remaining)));
    },
  };
}
