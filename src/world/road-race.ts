import type { CarState } from '../../sim/car.ts';
import type { Fixtures } from '../../sim/coastline/fixtures.ts';
import type { CircuitDrive } from '../../sim/coastline/race.ts';
import { RACE } from '../../sim/mirage/race-end.ts';
import { createRoadCalls, placeText } from '../../sim/mirage/road-calls.ts';
import { RoadContacts } from '../../sim/mirage/road-contacts.ts';
import { spotOf } from '../../sim/mirage/road-place.ts';
import { createRivals, RIVALS, type Rival, type Rivals } from '../../sim/mirage/rivals.ts';
import { createRoadTraffic, ROAD_TRAFFIC } from '../../sim/mirage/road-traffic.ts';
import { createPassByTracker } from '../../sim/passby.ts';
import { sampleAt } from '../../sim/track.ts';
import { vehicleBox, type Traffic } from '../../sim/traffic.ts';
import { roofUnder, type Roof } from '../camera/lens-room.ts';
import { captureLead, raceLaps, roadCast, stagedHit, startsOnGrid } from '../capture-mode.ts';
import type { OfferExhaust } from '../fx/near-exhaust.ts';
import { createRoadHaze } from '../fx/road-haze.ts';
import type { Hud } from '../hud/hud.ts';
import type { RacePlace } from '../hud/race-readout.ts';
import type { Racer } from '../hud/results-panel.ts';
import { runOf, type Run } from '../hud/run-picker.ts';
import { readStorage, writeStorage } from '../page.ts';
import { arcadeRunOf, type ArcadeRun } from '../portal/arcade.ts';
import type { Stage } from '../render/stage.ts';
import type { ActiveVenue } from '../venue-session.ts';
import { seededRandom } from './random.ts';
import { playerRacer, rivalRacer } from './racers.ts';
import { fleetCar } from './rival-fleet.ts';
import { createRivalFx, rivalPools, type FxFrame, type RivalFx, type RivalPools } from './rival-fx.ts';
import { loadRivalView, type RivalView } from './rival-view.ts';
import { createStagedHits, type StagedHits } from './staged-hits.ts';
import { loadTrafficView, roadModels, type TrafficView } from './traffic-view.ts';

export const ROAD_RACE = {
  venue: 'mirage',
  storageKey: 'rainline.mirage-run',
  captureSeed: 7,
  idleStep: 1 / 30,
  rivalHeight: 1.2,
} as const;

export interface RoadRaceOptions {
  readonly stage: Pick<Stage, 'scene' | 'hideFromAo' | 'settleIn' | 'setMovers'>;
  readonly hud: Pick<Hud, 'toast' | 'setRun' | 'onRun' | 'behindVeil'>;
  readonly capture: boolean;
  readonly search: string;
  readonly paint: () => string;
  readonly bank: (points: number) => void;
  readonly passed: (heavy: boolean, intensity: number) => void;
}

export interface RoadFrame {
  readonly racing: boolean;
  readonly alpha: number;
  readonly seconds: number;
  readonly dt: number;
  readonly daylight: number;
  readonly wet: number;
  readonly glint: number | null;
  readonly exhaust?: OfferExhaust | undefined;
  readonly tyres?: FxFrame['tyres'];
}

export const firstRun = (venue: string, capture: boolean): Run | null => (venue === ROAD_RACE.venue && !capture ? runOf(readStorage(ROAD_RACE.storageKey)) : null);

export function createRoadRace({ stage, hud, capture, search, paint, bank, passed }: RoadRaceOptions) {
  const random = capture ? seededRandom(ROAD_RACE.captureSeed) : Math.random, passBys = createPassByTracker(), calls = createRoadCalls(), haze = createRoadHaze();
  let here: ActiveVenue | null = null, road: ReturnType<typeof createRoadTraffic> | null = null, field: Rivals | null = null;
  let traffic: Traffic | null = null, racing: Rivals | null = null, last: { readonly car: CarState; readonly ride: CircuitDrive['ride'] } | null = null;
  let cars: TrafficView | null = null, rivals: RivalView | null = null, carsLoading: Promise<void> | null = null, rivalsLoading: Promise<void> | null = null;
  let run: Run = runOf(readStorage(ROAD_RACE.storageKey)), sprayed = '';
  const hiddenFromAo = new Set<object>();
  const wantedHit = capture ? stagedHit(search) : null, laps = raceLaps(search, RACE.laps);
  let over = false, staged: StagedHits | null = null, pools: RivalPools | null = null, fx: RivalFx | null = null;

  function advance(car: CarState, dt: number): void {
    if (racing) {
      rivals?.settle(racing.rivals);
      staged?.step(racing, car, dt);
      racing.step({ distance: car.distance, lateral: car.lateral, speed: car.speed }, traffic, dt);
    }
    if (traffic && road) road.step(traffic, car.distance, car.lateral, dt);
  }

  const contacts = new RoadContacts(() => here && { track: here.track, traffic, rivals: racing, bodyY: last?.ride.bodyY ?? null, advance });

  const show = async (group: Parameters<Stage['settleIn']>[0]): Promise<void> => {
    stage.scene.add(group);
    await stage.settleIn(group);
  };
  const loadCars = (): void => {
    carsLoading ??= loadTrafficView(false, roadModels(ROAD_TRAFFIC.cars)).then(async (loaded) => {
      await show(loaded.group);
      cars = loaded;
    }).catch((error: unknown) => {
      carsLoading = null;
      console.error(error);
    });
  };
  const loadRivals = (active: ActiveVenue): void => {
    rivalsLoading ??= loadRivalView(active.carVisual.root).then(async (loaded) => {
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

  function reset(car: CarState, ride: CircuitDrive['ride']): void {
    const wanted = roadCast(search, !capture && run === 'race');
    last = { car, ride };
    over = false;
    contacts.forget();
    fx?.clear();
    staged = wantedHit && createStagedHits(wantedHit);
    traffic = road && wanted.traffic ? road.fill(car.distance, capture ? ROAD_TRAFFIC.stagedSpawn : ROAD_TRAFFIC.firstSpawn) : null;
    racing = here && wanted.rivals ? field : null;
    racing?.reset(car.distance - captureLead(search), car.speed);
    calls.reset(car.distance, racing?.rivals ?? []);
    if (racing) rivals?.settle(racing.rivals);
    if (racing && !pools) {
      pools = rivalPools();
      fx = createRivalFx(pools);
      show(pools.group).catch((error: unknown) => console.error(error));
    }
    if (traffic) loadCars();
    if (racing && here) loadRivals(here);
  }

  hud.onRun((next) => {
    run = next;
    writeStorage(ROAD_RACE.storageKey, next);
    hud.behindVeil(() => { if (last && here) reset(last.car, last.ride); });
  });

  function others(): readonly Roof[] {
    const cars = (traffic?.vehicles ?? []).filter((vehicle) => !vehicle.hidden).map((vehicle): Roof => {
      const { width, length, height } = vehicleBox(vehicle);
      return { distance: vehicle.distance, lateral: vehicle.lateral, speed: vehicle.flying ? 0 : vehicle.pace * vehicle.direction, halfWidth: width / 2, halfLength: length / 2, height };
    });
    return [...cars, ...(racing?.rivals ?? []).map(({ distance, lateral, speed, halfWidth, halfLength }): Roof => ({ distance, lateral, speed, halfWidth, halfLength, height: ROAD_RACE.rivalHeight }))];
  }

  return {
    reset,
    get fixtures(): Fixtures | undefined { return traffic || racing ? contacts : undefined; },
    get others(): readonly Roof[] { return others(); },
    roofAt(x: number, z: number, { distance, speed }: Pick<CarState, 'distance' | 'speed'>): number {
      return here && over ? roofUnder({ ...spotOf(here.track, x, z, distance), speed }, others(), here.track.length) : 0;
    },
    get arcadeRun(): ArcadeRun | null { return startsOnGrid(search) ? arcadeRunOf(traffic !== null, racing !== null) : null; },
    get laps(): number | null { return racing && laps; },
    get field(): readonly Rival[] { return racing?.rivals ?? []; },
    get racers(): readonly Racer[] { return [playerRacer(paint()), ...(racing?.rivals ?? []).map(({ seat }) => rivalRacer(seat))]; },
    get place(): RacePlace | null { return racing ? { now: calls.place, field: racing.rivals.length + 1 } : null; },
    get lapNote(): string { return racing ? `  ·  ${placeText(calls.place)}` : ''; },
    async ready(): Promise<void> {
      await Promise.all([traffic ? carsLoading : null, racing ? rivalsLoading : null]);
    },
    mount(active: ActiveVenue): void {
      here = active.info.id === ROAD_RACE.venue ? active : null;
      road = here && createRoadTraffic(active.track, random);
      field = here && (field ?? createRivals(active.track, active.track.relief, RIVALS.grid.map((_, seat) => fleetCar(seat).id)));
      hiddenFromAo.clear();
      hud.setRun(here && !capture ? run : null);
    },
    finish(): void {
      over = true;
      road?.close();
      if (here && laps) racing?.retire(laps * here.track.length);
    },
    step(car: CarState, dt: number): void {
      if (!here) return;
      if (traffic) {
        const along = sampleAt(here.track, car.trackIndex), pass = passBys.step(traffic.vehicles, car.distance, car.lateral, car.vx * along.tx + car.vz * along.tz);
        if (pass) passed(pass.heavy, pass.intensity);
      }
      if (!traffic && !racing) return;
      const taken = contacts.take(), { call, points } = calls.step({ distance: car.distance, lateral: car.lateral, speed: car.speed, sunk: (last?.ride.sunk ?? 0) > 0, traffic, rivals: racing?.rivals ?? [], contacts: taken }, dt);
      staged?.seen(taken);
      for (const hit of taken.hits) fx?.hit(hit);
      if (over) return;
      if (points > 0) bank(points);
      if (call) hud.toast(call.text, call.tone);
    },
    frame(car: CarState, { racing: running, alpha, seconds, dt, daylight, wet, glint, exhaust, tyres }: RoadFrame): void {
      if (cars) cars.group.visible = traffic !== null;
      if (rivals) rivals.group.visible = racing !== null;
      if (!here) {
        stage.setMovers([]);
        return;
      }
      if (running && tyres?.ready) haze.emit(car, here.track, { dt, daylight, wet, grounded: last?.ride.grounded ?? true }, tyres);
      if (traffic && road && !running && dt > 0) road.step(traffic, car.distance, car.lateral, Math.min(dt, ROAD_RACE.idleStep));
      if (traffic && cars) {
        hide(cars);
        cars.setDaylight?.(daylight);
        cars.update(traffic, here.track, alpha, seconds, exhaust);
      }
      if (racing && rivals) {
        hide(rivals);
        if (sprayed !== paint()) rivals.spray(sprayed = paint());
        rivals.update(racing.rivals, here.track, { alpha, dt: running ? dt : 0, daylight, wet, glint, exhaust });
      }
      if (racing && pools && fx) {
        hide(pools);
        fx.update(racing.rivals, { track: here.track, skids: here.skids, dt: running ? dt : 0, wet, daylight, wheels: rivals?.wheels, bodies: rivals?.movers, tyres });
      }
      stage.setMovers([...(racing && rivals ? rivals.movers : []), ...(traffic && cars ? cars.movers : [])]);
    },
  };
}

export type RoadRace = ReturnType<typeof createRoadRace>;
