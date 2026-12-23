import type { CarState } from '../../sim/car.ts';
import type { Contacts } from '../../sim/mirage/road-contacts.ts';
import type { Rivals } from '../../sim/mirage/rivals.ts';
import type { StagedHit, StagedKind } from '../capture-mode.ts';

export const STAGED = {
  settleSeconds: 0.7,
  longest: 2.5,
  moves: {
    rub: { along: 0.6, across: 2.6, closing: 1.2, slower: 0 },
    quarter: { along: 3.3, across: 2.9, closing: 6.5, slower: 1 },
    door: { along: 0.3, across: 3.2, closing: 8, slower: 0 },
    nose: { along: 9, across: 0.4, closing: 0, slower: 16 },
    ahead: { along: 7.6, across: 2.3, closing: 0, slower: 0 },
    beside: { along: 2.4, across: 3.2, closing: 0, slower: 0 },
  },
} as const satisfies { readonly moves: Readonly<Record<StagedKind, { readonly along: number; readonly across: number; readonly closing: number; readonly slower: number }>> } & Record<string, unknown>;

export function createStagedHits({ kind, seat, after, every }: StagedHit) {
  const move = STAGED.moves[kind];
  let seconds = 0, due = after, since = -1, side = 1, along = 0, across = 0;

  function begin(car: CarState): void {
    since = 0;
    side = car.lateral > 0 ? -1 : 1;
    along = move.along;
    across = side * move.across;
  }

  function done(): void {
    since = -1;
    due = every > 0 ? seconds + every : Number.POSITIVE_INFINITY;
  }

  return {
    step(rivals: Pick<Rivals, 'rivals'>, car: CarState, dt: number): void {
      const rival = rivals.rivals[seat];
      seconds += dt;
      if (!rival || (since < 0 && seconds < due)) return;
      if (since < 0) begin(car);
      since += dt;
      const closing = since > STAGED.settleSeconds;
      if (closing) {
        across -= side * move.closing * dt;
        along -= move.slower * dt;
      }
      rival.distance = car.distance + along;
      rival.lateral = rival.aim = car.lateral + across;
      rival.speed = car.speed - (closing ? move.slower : 0);
      rival.latVel = closing ? -side * move.closing : 0;
      if (since > STAGED.settleSeconds + STAGED.longest) done();
    },
    seen({ bump }: Pick<Contacts, 'bump'>): void {
      if (since > STAGED.settleSeconds && bump?.rival.seat === seat) done();
    },
  };
}

export type StagedHits = ReturnType<typeof createStagedHits>;
