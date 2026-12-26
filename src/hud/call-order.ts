import type { ToastTone } from './callouts.ts';

export interface SaidCall {
  readonly text: string;
  readonly tone: ToastTone;
}

export type Caller = 'craft' | 'race';

export const CALL_ORDER = { holds: { craft: 1.2, race: 0.7 }, fresh: 1.4 } as const;

interface Waiting {
  readonly call: SaidCall;
  since: number;
}

export function createCallOrder(show: (call: SaidCall) => void) {
  const waiting: Record<Caller, Waiting | null> = { craft: null, race: null };
  let last: Caller = 'race', held = 0;
  const say = (caller: Caller, call: SaidCall): void => {
    last = caller;
    held = CALL_ORDER.holds[caller];
    waiting[caller] = null;
    show(call);
  };
  const age = (caller: Caller, dt: number): void => {
    const next = waiting[caller];
    if (next && (next.since += dt) > CALL_ORDER.fresh) waiting[caller] = null;
  };
  return {
    offer(caller: Caller, call: SaidCall): void {
      if (held === 0 || (caller === 'race' && last === 'race' && !waiting.craft)) say(caller, call);
      else waiting[caller] = { call, since: 0 };
    },
    step(dt: number): void {
      held = Math.max(0, held - dt);
      age('craft', dt);
      age('race', dt);
      if (held > 0) return;
      const caller = waiting.craft ? 'craft' : 'race', next = waiting[caller];
      if (next) say(caller, next.call);
    },
    clear(): void {
      waiting.craft = waiting.race = null;
      last = 'race';
      held = 0;
    },
  };
}

export type CallOrder = ReturnType<typeof createCallOrder>;
