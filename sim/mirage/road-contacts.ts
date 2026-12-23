import type { CarState } from '../car.ts';
import { Fixtures } from '../coastline/fixtures.ts';
import type { Track } from '../track.ts';
import { resolveCarTraffic, type Ram, type Traffic } from '../traffic.ts';
import { RIVALS, type Bump, type Rivals } from './rivals.ts';

export const ROAD_CONTACT = {
  clearance: 1.3,
} as const;

export interface RoadField {
  readonly track: Track;
  readonly traffic: Traffic | null;
  readonly rivals: Pick<Rivals, 'bump'> | null;
  readonly bodyY: number | null;
}

export interface Contacts {
  readonly ram: Ram | null;
  readonly bump: Bump | null;
}

export class RoadContacts extends Fixtures {
  private readonly field: () => RoadField | null;
  private ram: Ram | null = null;
  private bump: Bump | null = null;

  constructor(field: () => RoadField | null) {
    super([]);
    this.field = field;
  }

  override step(car: CarState, dt: number): boolean {
    const field = this.field();
    if (!field) return false;
    const { track, traffic, rivals, bodyY } = field, surface = Math.max(0, track.relief?.height(((car.distance % track.length) + track.length) % track.length, car.lateral, 0) ?? 0), height = bodyY ?? surface;
    const ram = traffic && height - surface < ROAD_CONTACT.clearance ? resolveCarTraffic(traffic, car, track, false, false, dt, RIVALS.hitCap) : null, bump = rivals?.bump(car, height) ?? null;
    if (ram && ram.impact > (this.ram?.impact ?? 0)) this.ram = ram;
    if (bump && bump.closing > (this.bump?.closing ?? 0)) this.bump = bump;
    return ram !== null || bump !== null;
  }

  take(): Contacts {
    const { ram, bump } = this;
    this.ram = this.bump = null;
    return { ram, bump };
  }
}
