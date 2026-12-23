import type { CarState } from '../../sim/car.ts';
import type { CircuitDrive } from '../../sim/coastline/race.ts';
import { Fixtures } from '../../sim/coastline/fixtures.ts';
import { createRoadTraffic, ROAD_TRAFFIC } from '../../sim/mirage/road-traffic.ts';
import { createPassByTracker } from '../../sim/passby.ts';
import { sampleAt, type Track } from '../../sim/track.ts';
import { resolveCarTraffic, type Traffic } from '../../sim/traffic.ts';
import type { OfferExhaust } from '../fx/near-exhaust.ts';
import type { Stage } from '../render/stage.ts';
import type { ActiveVenue } from '../venue-session.ts';
import { seededRandom } from './random.ts';
import { groundUnder, loadTrafficView, type TrafficView } from './traffic-view.ts';

export const ROAD_RACE = {
  captureSeed: 7,
  idleStep: 1 / 30,
  clearance: 1.3,
} as const;

export interface RoadRaceOptions {
  readonly stage: Pick<Stage, 'scene' | 'hideFromAo' | 'compile'>;
  readonly capture: boolean;
  readonly wanted: () => boolean;
  readonly passed: (heavy: boolean, intensity: number) => void;
}

export interface RoadFrame {
  readonly racing: boolean;
  readonly alpha: number;
  readonly seconds: number;
  readonly dt: number;
  readonly daylight: number;
  readonly exhaust?: OfferExhaust | undefined;
}

class RoadContacts extends Fixtures {
  private readonly touch: (car: CarState, dt: number) => boolean;
  constructor(touch: (car: CarState, dt: number) => boolean) {
    super([]);
    this.touch = touch;
  }
  override step(car: CarState, dt: number): boolean {
    return this.touch(car, dt);
  }
}

export function createRoadRace({ stage, capture, wanted, passed }: RoadRaceOptions) {
  const random = capture ? seededRandom(ROAD_RACE.captureSeed) : Math.random, passBys = createPassByTracker();
  let track: Track | null = null, road: ReturnType<typeof createRoadTraffic> | null = null, traffic: Traffic | null = null;
  let view: TrafficView | null = null, loading: Promise<void> | null = null, hidden = false;

  const load = (): void => {
    loading ??= loadTrafficView().then(async (loaded) => {
      await stage.compile(loaded.group);
      view = loaded;
      stage.scene.add(loaded.group);
    }).catch((error: unknown) => {
      loading = null;
      console.error(error);
    });
  };

  const airborne = (car: CarState, ride: CircuitDrive['ride']): boolean => track !== null && ride.bodyY - groundUnder(track, car.progress, car.lateral) > ROAD_RACE.clearance;

  let riding: CircuitDrive['ride'] | null = null;
  const contacts = new RoadContacts((car, dt) => {
    if (!traffic || !track || (riding && airborne(car, riding))) return false;
    return resolveCarTraffic(traffic, car, track, false, false, dt) !== null;
  });

  return {
    get fixtures(): Fixtures | undefined { return traffic ? contacts : undefined; },
    mount(active: ActiveVenue): void {
      track = active.info.id === 'mirage' ? active.track : null;
      road = track ? createRoadTraffic(track, random) : null;
      hidden = false;
    },
    reset(car: CarState): void {
      traffic = road && wanted() ? road.fill(car.distance, capture ? ROAD_TRAFFIC.stagedSpawn : ROAD_TRAFFIC.firstSpawn) : null;
      if (traffic) load();
    },
    step(car: CarState, ride: CircuitDrive['ride'], dt: number): void {
      riding = ride;
      if (!traffic || !road || !track) return;
      road.step(traffic, car.distance, car.lateral, dt);
      const along = sampleAt(track, car.trackIndex), pass = passBys.step(traffic.vehicles, car.distance, car.lateral, car.vx * along.tx + car.vz * along.tz);
      if (pass) passed(pass.heavy, pass.intensity);
    },
    frame(car: CarState, { racing, alpha, seconds, dt, daylight, exhaust }: RoadFrame): void {
      if (view) view.group.visible = traffic !== null;
      if (!traffic || !road || !track) return;
      if (!racing && dt > 0) road.step(traffic, car.distance, car.lateral, Math.min(dt, ROAD_RACE.idleStep));
      if (!view) return;
      if (!hidden) for (const overlay of [...view.overlays, ...view.glass]) stage.hideFromAo(overlay);
      hidden = true;
      view.setDaylight?.(daylight);
      view.update(traffic, track, alpha, seconds, exhaust);
    },
  };
}

export type RoadRace = ReturnType<typeof createRoadRace>;
