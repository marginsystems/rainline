import { damp } from '../math.ts';
import { DRAFT, measureDraft } from '../drafting.ts';
import { checkNearMisses, type Traffic } from '../traffic.ts';
import { spinsForPlayer } from './rival-loose.ts';
import type { Contacts } from './road-contacts.ts';
import type { Rival } from './rivals.ts';

export const ROAD_CALLS = {
  passMargin: 2.4,
  hitFrom: 2.2,
  hitEvery: 1.6,
  draftFrom: 0.42,
  draftOver: 0.1,
  draftEvery: 8,
  holdSeconds: 1.2,
  bestStreak: 3,
  spunPoints: 1200,
  weight: { draft: 1, miss: 2, place: 3, hit: 4, spun: 5 },
} as const;

export interface RoadCall {
  readonly text: string;
  readonly tone: 'good' | 'best' | 'bad';
}

export interface CallView {
  readonly distance: number;
  readonly lateral: number;
  readonly speed: number;
  readonly sunk: boolean;
  readonly traffic: Traffic | null;
  readonly rivals: readonly Rival[];
  readonly contacts: Contacts;
}

export interface CallResult {
  readonly call: RoadCall | null;
  readonly points: number;
}

const ENDINGS = ['th', 'st', 'nd', 'rd'] as const;

export const placeText = (place: number): string => `${place}${ENDINGS[place] ?? 'th'}`;

export function missText(streak: number, oncoming: boolean, points: number): string {
  return `${oncoming ? 'Oncoming miss' : 'Near miss'}${streak > 1 ? ` ×${streak}` : ''}  +${points.toLocaleString('en-US')}`;
}

export const spunText = (cars: number, points: number): string => `Spun out${cars > 1 ? ` ×${cars}` : ''}  +${points.toLocaleString('en-US')}`;

export function createRoadCalls() {
  const ahead: boolean[] = [];
  let draft = 0, drafting = false, draftDue = 0, hitDue = 0, held = 0, weight = 0;

  const placeNow = (): number => 1 + ahead.filter(Boolean).length;

  return {
    get place(): number { return placeNow(); },
    get draft(): number { return draft; },
    reset(distance: number, rivals: readonly Rival[]): void {
      ahead.length = 0;
      for (const rival of rivals) ahead.push(rival.distance > distance);
      draft = draftDue = hitDue = held = weight = 0;
      drafting = false;
    },
    step({ distance, lateral, speed, sunk, traffic, rivals, contacts }: CallView, dt: number): CallResult {
      const rules = ROAD_CALLS;
      let call: RoadCall | null = null, points = 0;
      held = Math.max(0, held - dt);
      if (held === 0) weight = 0;
      draftDue = Math.max(0, draftDue - dt);
      hitDue = Math.max(0, hitDue - dt);
      const say = (next: RoadCall, level: number): void => {
        if (level < weight) return;
        call = next;
        weight = level;
        held = rules.holdSeconds;
      };

      const leaders = rivals.map((rival) => ({ distance: rival.distance, lateral: rival.lateral, direction: rival.direction, flying: rival.airborne })), pull = measureDraft(traffic ? [...leaders, ...traffic.vehicles] : leaders, distance, lateral, speed);
      draft = damp(draft, pull, pull > draft ? DRAFT.riseRate : DRAFT.decayRate, dt);
      if (draft < rules.draftOver) drafting = false;
      if (!drafting && draft > rules.draftFrom) {
        drafting = true;
        if (draftDue === 0) {
          draftDue = rules.draftEvery;
          say({ text: 'Slipstream', tone: 'good' }, rules.weight.draft);
        }
      }

      const { ram, bump } = contacts, push = Math.max(ram?.impact ?? 0, bump?.closing ?? 0);
      for (const miss of traffic && !ram ? checkNearMisses(traffic, distance, lateral, speed) : []) {
        points += miss.points;
        say({ text: missText(miss.streak, miss.oncoming, miss.points), tone: miss.oncoming || miss.streak >= rules.bestStreak ? 'best' : 'good' }, rules.weight.miss);
      }

      const before = placeNow();
      for (const rival of rivals) {
        const lead = rival.distance - distance;
        if (ahead[rival.seat] ? lead < -rules.passMargin : lead > rules.passMargin) ahead[rival.seat] = lead > 0;
      }
      const place = placeNow();
      if (!sunk && place < before) say({ text: place === 1 ? 'Overtake  in the lead' : `Overtake  up to ${placeText(place)}`, tone: place === 1 ? 'best' : 'good' }, rules.weight.place);
      else if (!sunk && place > before) say({ text: `Passed  down to ${placeText(place)}`, tone: 'bad' }, rules.weight.place);

      if (push > rules.hitFrom) {
        if (traffic) traffic.nearMissStreak = 0;
        if (hitDue === 0 && !(bump && spinsForPlayer(bump.rival.loose, Math.hypot(bump.rival.body.vx, bump.rival.body.vz)) && bump.closing >= (ram?.impact ?? 0))) {
          hitDue = rules.hitEvery;
          say({ text: (bump?.closing ?? 0) >= (ram?.impact ?? 0) ? 'Contact' : 'Hit', tone: 'bad' }, rules.weight.hit);
        }
      }
      if (contacts.spun.length > 0) {
        const won = contacts.spun.length * rules.spunPoints;
        points += won;
        say({ text: spunText(contacts.spun.length, won), tone: 'best' }, rules.weight.spun);
      }
      return { call, points };
    },
  };
}

export type RoadCalls = ReturnType<typeof createRoadCalls>;
