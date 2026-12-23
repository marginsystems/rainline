import type { CarState } from '../../sim/car.ts';
import { Fixtures } from '../../sim/coastline/fixtures.ts';
import type { CircuitDrive } from '../../sim/coastline/race.ts';
import { createRivals, RIVALS, type Bump, type Rivals } from '../../sim/mirage/rivals.ts';
import { createRoadTraffic, ROAD_TRAFFIC } from '../../sim/mirage/road-traffic.ts';
import { createPassByTracker } from '../../sim/passby.ts';
import { sampleAt, type Track } from '../../sim/track.ts';
import { resolveCarTraffic, type Ram, type Traffic } from '../../sim/traffic.ts';
import type { RoadCast } from '../capture-mode.ts';
import type { OfferExhaust } from '../fx/near-exhaust.ts';
import type { Stage } from '../render/stage.ts';
import type { ActiveVenue } from '../venue-session.ts';
import { seededRandom } from './random.ts';
import { loadRivalView, type RivalView } from './rival-view.ts';
import { groundUnder, loadTrafficView, type TrafficView } from './traffic-view.ts';

export const ROAD_RACE = {
  venue: 'mirage',
  captureSeed: 7,
  idleStep: 1 / 30,
  clearance: 1.3,
} as const;

export interface RoadRaceOptions {
  readonly stage: Pick<Stage, 'scene' | 'hideFromAo' | 'compile'>;
  readonly capture: boolean;
  readonly cast: () => RoadCast;
  readonly paint: () => string;
  readonly passed: (heavy: boolean, intensity: number) => void;
}

export interface RoadFrame {
  readonly racing: boolean;
  readonly alpha: number;
  readonly seconds: number;
  readonly dt: number;
  readonly daylight: number;
  readonly glint: number | null;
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

export function createRoadRace({ stage, capture, cast, paint, passed }: RoadRaceOptions) {
  const random = capture ? seededRandom(ROAD_RACE.captureSeed) : Math.random, passBys = createPassByTracker();
  let track: Track | null = null, body: ActiveVenue['carVisual'] | null = null, road: ReturnType<typeof createRoadTraffic> | null = null, field: Rivals | null = null;
  let traffic: Traffic | null = null, racing: Rivals | null = null, riding: CircuitDrive['ride'] | null = null;
  let cars: TrafficView | null = null, rivals: RivalView | null = null, carsLoading: Promise<void> | null = null, rivalsLoading: Promise<void> | null = null;
  let sprayed = '';
  const hiddenFromAo = new Set<object>();

  const show = async (group: Parameters<Stage['compile']>[0]): Promise<void> => {
    await stage.compile(group);
    stage.scene.add(group);
  };
  const loadCars = (): void => {
    carsLoading ??= loadTrafficView().then(async (loaded) => {
      await show(loaded.group);
      cars = loaded;
    }).catch((error: unknown) => {
      carsLoading = null;
      console.error(error);
    });
  };
  const loadRivals = (): void => {
    if (body) rivalsLoading ??= loadRivalView(body.root).then(async (loaded) => {
      await show(loaded.group);
      rivals = loaded;
    }).catch((error: unknown) => {
      rivalsLoading = null;
      console.error(error);
    });
  };
  const hide = (view: { readonly overlays: readonly Parameters<Stage['hideFromAo']>[0][] }): void => {
    if (hiddenFromAo.has(view)) return;
    hiddenFromAo.add(view);
    for (const overlay of view.overlays) stage.hideFromAo(overlay);
  };

  let lastRam: Ram | null = null, lastBump: Bump | null = null;
  const contacts = new RoadContacts((car, dt) => {
    if (!track) return false;
    const surface = Math.max(0, groundUnder(track, car.progress, car.lateral)), height = riding?.bodyY ?? surface;
    const ram = traffic && height - surface < ROAD_RACE.clearance ? resolveCarTraffic(traffic, car, track, false, false, dt, RIVALS.hitCap) : null;
    const bump = racing?.bump(car, height) ?? null;
    lastRam = ram ?? lastRam;
    lastBump = bump ?? lastBump;
    return ram !== null || bump !== null;
  });

  return {
    get fixtures(): Fixtures | undefined { return traffic || racing ? contacts : undefined; },
    async ready(): Promise<void> {
      await Promise.all([traffic ? carsLoading : null, racing ? rivalsLoading : null]);
    },
    mount(active: ActiveVenue): void {
      const here = active.info.id === ROAD_RACE.venue;
      body = active.carVisual;
      track = here ? active.track : null;
      road = here ? createRoadTraffic(active.track, random) : null;
      field = here ? field ?? createRivals(active.track) : null;
      hiddenFromAo.clear();
    },
    reset(car: CarState, ride: CircuitDrive['ride']): void {
      const wanted = cast();
      riding = ride;
      lastRam = lastBump = null;
      traffic = road && wanted.traffic ? road.fill(car.distance, capture ? ROAD_TRAFFIC.stagedSpawn : ROAD_TRAFFIC.firstSpawn) : null;
      racing = wanted.rivals ? field : null;
      racing?.reset(car.distance, car.speed);
      if (racing) rivals?.settle(racing.rivals);
      if (traffic) loadCars();
      if (racing) loadRivals();
    },
    step(car: CarState, dt: number): void {
      if (!track) return;
      if (racing) {
        rivals?.settle(racing.rivals);
        racing.step({ distance: car.distance, lateral: car.lateral, speed: car.speed }, traffic, dt);
      }
      if (!traffic || !road) return;
      road.step(traffic, car.distance, car.lateral, dt);
      const along = sampleAt(track, car.trackIndex), pass = passBys.step(traffic.vehicles, car.distance, car.lateral, car.vx * along.tx + car.vz * along.tz);
      if (pass) passed(pass.heavy, pass.intensity);
    },
    frame(car: CarState, { racing: running, alpha, seconds, dt, daylight, glint, exhaust }: RoadFrame): void {
      if (cars) cars.group.visible = traffic !== null;
      if (rivals) rivals.group.visible = racing !== null;
      if (!track) return;
      if (traffic && road && !running && dt > 0) road.step(traffic, car.distance, car.lateral, Math.min(dt, ROAD_RACE.idleStep));
      if (traffic && cars) {
        hide(cars);
        cars.setDaylight?.(daylight);
        cars.update(traffic, track, alpha, seconds, exhaust);
      }
      if (racing && rivals) {
        hide(rivals);
        if (sprayed !== paint()) rivals.spray(sprayed = paint());
        rivals.update(racing.rivals, track, { alpha, dt: running ? dt : 0, daylight, glint, exhaust });
      }
    },
  };
}

export type RoadRace = ReturnType<typeof createRoadRace>;
