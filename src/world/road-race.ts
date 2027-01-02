import { InstancedBufferGeometry, Object3D } from 'three';
import type { CarState } from '../../sim/car.ts';
import type { Fixtures } from '../../sim/coastline/fixtures.ts';
import type { CircuitDrive } from '../../sim/coastline/race.ts';
import { clamp, mod } from '../../sim/math.ts';
import type { CourseDrive } from '../../sim/mirage/course-drive.ts';
import { guideFirstLap, voyageAsked } from '../road-route.ts';
import type { ForkWay } from '../../sim/mirage/sky-way.ts';
import { isAloft } from '../../sim/mirage/craft.ts';
import { onCrossing } from '../../sim/mirage/fold-ride.ts';
import { followHump, HUMP } from '../../sim/mirage/hump.ts';
import { lapDistance, RACE } from '../../sim/mirage/race-end.ts';
import { createRoadCalls, placeText } from '../../sim/mirage/road-calls.ts';
import { RoadContacts } from '../../sim/mirage/road-contacts.ts';
import { spotOf } from '../../sim/mirage/road-place.ts';
import { createRivals, RIVALS, type Rival, type Rivals } from '../../sim/mirage/rivals.ts';
import { createRoadTraffic, ROAD_TRAFFIC } from '../../sim/mirage/road-traffic.ts';
import { MARK, VOYAGE } from '../../sim/mirage/voyage.ts';
import { voyageAlong } from '../../sim/mirage/voyage-path.ts';
import { LEAD } from '../../sim/mirage/world.ts';
import { createPassByTracker } from '../../sim/passby.ts';
import { sampleAt } from '../../sim/track.ts';
import { vehicleBox, type Traffic } from '../../sim/traffic.ts';
import { roofUnder, type Roof } from '../camera/lens-room.ts';
import { captureLead, raceLaps, roadCast, stagedHit, startsOnGrid } from '../capture-mode.ts';
import { createCraftCrew } from '../fx/craft-crew.ts';
import { createCraftFx } from '../fx/craft-fx.ts';
import type { OfferExhaust } from '../fx/near-exhaust.ts';
import { createRoadHaze } from '../fx/road-haze.ts';
import type { Hud } from '../hud/hud.ts';
import type { RacePlace } from '../hud/race-readout.ts';
import type { Racer } from '../hud/results-panel.ts';
import { runOf, type Run } from '../hud/run-picker.ts';
import { readStorage, writeStorage } from '../page.ts';
import { arcadeRunOf, type ArcadeRun } from '../portal/arcade.ts';
import { holdsLess, ownDevice, type Device } from '../render/small-pictures.ts';
import type { Stage } from '../render/stage.ts';
import type { ActiveVenue } from '../venue-session.ts';
import { foldMotor } from './mirage/fold-motor.ts';
import { seededRandom } from './random.ts';
import { playerRacer, rivalRacer } from './racers.ts';
import { fleetCar } from './rival-fleet.ts';
import { createRivalFx, rivalPools, type FxFrame, type RivalFx, type RivalPools } from './rival-fx.ts';
import { loadRivalView, type RivalView } from './rival-view.ts';
import { createRoadOrder, ROAD_ORDER } from './road-order.ts';
import { createStagedHits, type StagedHits } from './staged-hits.ts';
import { loadTrafficView, roadModels, type TrafficView } from './traffic-view.ts';

export const ROAD_RACE = {
  awayLateral: 60,
  homecoming: 170,
  wakes: 60,
  venue: 'mirage',
  storageKey: 'rainline.mirage-run',
  captureSeed: 7,
  idleStep: 1 / 30,
  rivalHeight: 1.2,
  tripAttempts: 3,
  spray: { full: 1, touch: 0.5 },
} as const;

export const sprayOn = (on: Device): number => (holdsLess(on) ? ROAD_RACE.spray.touch : ROAD_RACE.spray.full);

type GridStage = Pick<Stage, 'scene' | 'awake' | 'settleIn'>;

export async function addToGrid(stage: GridStage, group: Parameters<Stage['settleIn']>[0]): Promise<void> {
  stage.scene.add(group);
  if (stage.awake) await stage.settleIn(group, 'grid');
}

export function showRivalParticles({ overlays }: Pick<RivalPools, 'overlays'>): void {
  for (const mesh of overlays) {
    if (mesh.geometry instanceof InstancedBufferGeometry) mesh.visible = mesh.geometry.instanceCount > 0;
  }
}

export interface RoadRaceOptions {
  readonly stage: GridStage & Pick<Stage, 'camera' | 'hideFromAo' | 'setMovers' | 'firstPicture' | 'arrange' | 'calm'>;
  readonly hud: Pick<Hud, 'toast' | 'setRun' | 'onRun' | 'behindVeil' | 'setLoading'>;
  readonly capture: boolean;
  readonly search: string;
  readonly drive: () => CourseDrive;
  readonly paint: () => string;
  readonly bank: (points: number) => void;
  readonly passed: (heavy: boolean, intensity: number) => void;
}

export interface RoadFrame {
  readonly racing: boolean;
  readonly counting: boolean;
  readonly alpha: number;
  readonly seconds: number;
  readonly dt: number;
  readonly daylight: number;
  readonly wet: number;
  readonly glint: number | null;
  readonly exhaust?: OfferExhaust | undefined;
  readonly tyres?: FxFrame['tyres'];
}

export const firstTraffic = (distance: number, staged: boolean): number => Math.max(staged ? ROAD_TRAFFIC.stagedSpawn : ROAD_TRAFFIC.firstSpawn, HUMP.to - distance);

export const firstRun = (venue: string, capture: boolean): Run | null => (venue === ROAD_RACE.venue && !capture ? runOf(readStorage(ROAD_RACE.storageKey)) : null);

export const seenLateral = (along: number | null, lateral: number): number => (along !== null && voyageAlong(along) < VOYAGE.metres - ROAD_RACE.homecoming ? ROAD_RACE.awayLateral : lateral);

export function sailsOn(along: number | null): boolean {
  if (along === null) return true;
  const v = voyageAlong(along);
  return v < MARK.under || v > MARK.wings + ROAD_RACE.wakes;
}

export function fitOnce(work: () => Promise<void> | undefined) {
  let fitted = false, fitting: Promise<void> | null = null;
  const run = async (): Promise<void> => {
    await work();
    fitted = true;
  };
  return {
    get fitted() { return fitted; },
    fit: (): Promise<void> => fitting ??= run().catch((error: unknown) => {
      fitting = null;
      console.error(error);
    }),
  };
}

export async function prepareVoyage(load: () => Promise<void>, ready: () => boolean): Promise<boolean> {
  for (let attempt = 0; attempt < ROAD_RACE.tripAttempts && !ready(); attempt++) await load();
  return ready();
}

export function createRoadRace({ stage, hud, capture, search, drive, paint, bank, passed }: RoadRaceOptions) {
  const random = capture ? seededRandom(ROAD_RACE.captureSeed) : Math.random, passBys = createPassByTracker(), calls = createRoadCalls(), haze = createRoadHaze();
  let here: ActiveVenue | null = null, road: ReturnType<typeof createRoadTraffic> | null = null, field: Rivals | null = null;
  let traffic: Traffic | null = null, racing: Rivals | null = null, last: { readonly car: CarState; readonly ride: CircuitDrive['ride'] } | null = null;
  let cars: TrafficView | null = null, rivals: RivalView | null = null, carsLoading: Promise<void> | null = null, rivalsLoading: Promise<void> | null = null;
  let run: Run = runOf(readStorage(ROAD_RACE.storageKey)), sprayed = '';
  const hiddenFromAo = new Set<object>(), craftFx = createCraftFx(), crew = createCraftCrew(), share = sprayOn(ownDevice());
  const wantedHit = capture ? stagedHit(search) : null, laps = raceLaps(search, RACE.laps);
  const helm = new Object3D();
  helm.rotation.order = 'YXZ';
  let over = false, staged: StagedHits | null = null, pools: RivalPools | null = null, fx: RivalFx | null = null;

  const opens = voyageAsked(search), guide = guideFirstLap(search, opens), waits = capture && !startsOnGrid(search);
  let extended = false, loadingTrip = false, tripLoading: Promise<void> | null = null, tripFailed = false;
  const lapMetres = (length: number): number => lapDistance(length, racing && laps, extended);
  const finishAt = (): number | null => (here && racing && laps ? laps * lapDistance(here.track.length, laps, guide) : null);
  const kit = fitOnce(() => here?.carVisual.fitVoyage?.((part) => stage.settleIn(part, ROAD_ORDER.trip)));
  const prepared = (): boolean => kit.fitted && here?.venue.voyage?.ready === true;
  const blocks = (): boolean => waits && drive().way.name !== 'bridge';
  const loadVoyage = async (): Promise<void> => {
    if (!blocks()) await stage.calm;
    const trip = drive().prime();
    if (trip && here) await Promise.all([here.venue.voyage?.load(trip), kit.fit()]);
  };
  const startVoyage = (): void => {
    if (!here || tripLoading || prepared() || tripFailed) return;
    tripLoading = prepareVoyage(loadVoyage, () => !here || prepared()).catch((error: unknown) => {
      console.error(error);
    }).then(() => {
      if (!here || prepared()) return;
      tripFailed = true;
      if (guide) hud.toast('World trip unavailable. Short crossing open.', 'bad');
    }).finally(() => { tripLoading = null; });
  };
  const away = (): boolean => drive().voyage !== null, forkWay = (): ForkWay => (drive().way.name === 'bridge' ? 'bridge' : 'sky');

  function advance(car: CarState, dt: number): void {
    if (racing) {
      rivals?.settle(racing.rivals);
      staged?.step(racing, car, dt);
      racing.step({ distance: car.distance, lateral: seenLateral(drive().voyage ? car.progress : null, car.lateral), speed: car.speed, way: forkWay() }, traffic, dt);
    }
    if (traffic && road) road.step(traffic, car.distance, car.lateral, dt);
  }

  const contacts = new RoadContacts(() => here && { track: here.track, circuit: drive().circuit, way: drive().way.name, craft: last?.ride.craft, traffic, rivals: racing, bodyY: last?.ride.bodyY ?? null, advance });

  const loadCars = (): void => {
    carsLoading ??= loadTrafficView(false, roadModels(ROAD_TRAFFIC.cars)).then(async (loaded) => {
      await addToGrid(stage, loaded.group);
      cars = loaded;
    }).catch((error: unknown) => {
      carsLoading = null;
      console.error(error);
    });
  };
  const loadRivals = (active: ActiveVenue): void => {
    rivalsLoading ??= loadRivalView(active.carVisual.root).then(async (loaded) => {
      await addToGrid(stage, loaded.group);
      rivals = loaded;
      if (capture && forkWay() === 'sky') await loaded.fitCraft((part) => stage.settleIn(part, 'grid')).catch((error: unknown) => console.error(error));
      else void stage.firstPicture.then(() => loaded.fitCraft((part) => stage.settleIn(part))).catch((error: unknown) => console.error(error));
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
    extended = false;
    loadingTrip = false;
    over = false;
    contacts.forget();
    fx?.clear();
    craftFx.clear();
    staged = wantedHit && createStagedHits(wantedHit);
    traffic = road && wanted.traffic ? road.fill(car.distance, firstTraffic(car.distance, capture)) : null;
    racing = here && wanted.rivals ? field : null;
    racing?.reset(car.distance - captureLead(search), car.speed, forkWay());
    calls.reset(car.distance, racing?.rivals ?? []);
    if (racing) rivals?.settle(racing.rivals);
    if (racing && !pools) {
      pools = rivalPools();
      fx = createRivalFx(pools);
      addToGrid(stage, pools.group).catch((error: unknown) => console.error(error));
    }
    if (traffic) loadCars();
    if (racing && here) loadRivals(here);
  }

  const ready = async (): Promise<void> => {
    if (here && opens && blocks()) await prepareVoyage(loadVoyage, prepared);
    await Promise.all([traffic ? carsLoading : null, racing ? rivalsLoading : null]);
  };

  let changing = false, requested = 0;
  hud.onRun((next) => {
    const previous = run, change = ++requested;
    run = next;
    changing = true;
    hud.setLoading(true);
    hud.behindVeil(() => {
      if (last && here) reset(last.car, last.ride);
      void ready().then(async () => {
        if (change !== requested) return;
        if ((traffic && !cars) || (racing && !rivals)) {
          run = previous;
          hud.setRun(run);
          if (last && here) reset(last.car, last.ride);
          hud.toast('Could not load the cars. Reload to try again.', 'bad');
          await ready();
          if (change !== requested) return;
        } else writeStorage(ROAD_RACE.storageKey, run);
        changing = false;
        hud.setLoading(false);
      });
    });
  });

  const within = (metres: number): number => (last ? clamp(metres, 0, LEAD.reach) : 0);

  function others(): readonly Roof[] {
    const cars = (traffic?.vehicles ?? []).filter((vehicle) => !vehicle.hidden).map((vehicle): Roof => {
      const { width, length, height } = vehicleBox(vehicle);
      return { distance: vehicle.distance, lateral: vehicle.lateral, speed: vehicle.flying ? 0 : vehicle.pace * vehicle.direction, halfWidth: width / 2, halfLength: length / 2, height };
    });
    const beside = (racing?.rivals ?? []).flatMap(({ distance, lateral, shift, speed, halfWidth, halfLength }): Roof[] => (shift === null ? [] : [{ distance, lateral: lateral + shift, speed, halfWidth, halfLength, height: ROAD_RACE.rivalHeight }]));
    return [...cars, ...beside];
  }

  return {
    reset,
    get fixtures(): Fixtures | undefined { return traffic || racing ? contacts : undefined; },
    get others(): readonly Roof[] { return others(); },
    roofAt(x: number, z: number, { distance, speed }: Pick<CarState, 'distance' | 'speed'>): number {
      if (!here || !over) return 0;
      const { track, fromMain, toMain } = drive().way, spot = spotOf(track, x, z, fromMain(distance));
      return roofUnder({ distance: toMain(spot.distance), lateral: spot.lateral, speed }, others(), here.track.length);
    },
    get arcadeRun(): ArcadeRun | null { return startsOnGrid(search) ? arcadeRunOf(traffic !== null, racing !== null) : null; },
    get laps(): number | null { return racing && laps; },
    lapMetres,
    get field(): readonly Rival[] { return racing?.rivals ?? []; },
    get lead(): number { return within(racing?.lead ?? 0); },
    get split(): number { return within(racing?.split ?? 0); },
    get racers(): readonly Racer[] { return [playerRacer(paint()), ...(racing?.rivals ?? []).map(({ seat }) => rivalRacer(seat))]; },
    get place(): RacePlace | null { return racing ? { now: calls.place, field: racing.rivals.length + 1 } : null; },
    get lapNote(): string { return racing ? `  ·  ${placeText(calls.place)}` : ''; },
    ready,
    get changing(): boolean { return changing; },
    mount(active: ActiveVenue): void {
      here = active.info.id === ROAD_RACE.venue ? active : null;
      road = here && createRoadTraffic(active.track, random);
      field = here && (field ?? createRivals(active.track, active.track.relief, RIVALS.grid.map((_, seat) => fleetCar(seat).id), () => drive().ways));
      hiddenFromAo.clear();
      stage.arrange(createRoadOrder(active.track));
      if (here) addToGrid(stage, craftFx.group).catch((error: unknown) => console.error(error));
      if (here && opens) void stage.firstPicture.then(() => {
        if (here !== active) return;
        drive().prime();
        if (guide) startVoyage();
      });
      hud.setRun(here && !capture ? run : null);
    },
    finish(): void {
      over = true;
      road?.close();
      if (here && laps) racing?.retire(laps * lapMetres(here.track.length));
    },
    step(car: CarState, dt: number): void {
      if (!here) return;
      if (guide && away()) extended = true;
      if (traffic) {
        const along = sampleAt(drive().circuit, car.trackIndex), pass = passBys.step(away() ? [] : traffic.vehicles, car.distance, car.lateral, car.vx * along.tx + car.vz * along.tz);
        if (pass) passed(pass.heavy, pass.intensity);
      }
      if (!traffic && !racing) return;
      const taken = contacts.take(), { call, points } = calls.step({ distance: car.distance, lateral: car.lateral, speed: car.speed, sunk: (last?.ride.sunk ?? 0) > 0 || away(), traffic, rivals: racing?.rivals ?? [], contacts: taken, way: drive().way.name, aloft: isAloft(last?.ride.craft) }, dt);
      staged?.seen(taken);
      for (const hit of taken.hits) fx?.hit(hit, here.track, car.distance);
      if (over) return;
      if (points > 0) bank(points);
      if (call) hud.toast(call.text, call.tone);
    },
    frame(car: CarState, { racing: running, counting, alpha, seconds, dt, daylight, wet, glint, exhaust, tyres }: RoadFrame): void {
      const gone = here?.venue.voyage?.away === true;
      if (cars) cars.group.visible = traffic !== null && !gone;
      if (rivals) rivals.group.visible = racing !== null && !gone;
      if (here && opens && running && !guide && !waits && !loadingTrip) {
        loadingTrip = true;
        startVoyage();
      }
      const available = opens && !over && prepared();
      drive().plan(finishAt(), available, guide && available);
      if (!here) {
        stage.setMovers([]);
        return;
      }
      followHump(car.distance, running ? 'races' : counting ? 'counts' : 'waits', dt, (racing?.rivals ?? []).reduce((last, { distance }) => Math.min(last, distance), car.distance));
      if (running && tyres?.ready) {
        const at = mod(car.distance, here.track.length), flat = onCrossing(at) ? 0 : foldMotor.decal(at, 0);
        haze.emit(car, drive().circuit, { dt, daylight: daylight * flat, wet, grounded: last?.ride.grounded ?? true }, tyres);
      }
      if (traffic && road && !running && dt > 0) road.step(traffic, car.distance, car.lateral, Math.min(dt, ROAD_RACE.idleStep));
      if (traffic && cars) {
        hide(cars);
        cars.setDaylight?.(daylight);
        cars.update(traffic, here.track, alpha, seconds, exhaust, foldMotor);
      }
      if (racing && rivals) {
        hide(rivals);
        if (sprayed !== paint()) rivals.spray(sprayed = paint());
        rivals.update(racing.rivals, here.track, { alpha, dt: running ? dt : 0, daylight, wet, glint, ways: drive().ways, exhaust, progress: mod(car.distance, here.track.length) });
      }
      if (pools) pools.group.visible = !gone;
      if (racing && pools && fx) {
        hide(pools);
        fx.update(racing.rivals, { track: here.track, ways: drive().ways, skids: here.skids, dt: running ? dt : 0, wet, daylight, wheels: rivals?.wheels, bodies: rivals?.movers, tyres });
        showRivalParticles(pools);
      }
      hide(craftFx);
      const { root } = here.carVisual, sails = sailsOn(drive().voyage ? car.progress : null);
      if (gone) {
        helm.position.copy(root.position);
        helm.quaternion.copy(root.quaternion);
      }
      craftFx.update(crew(gone ? helm : root, sails ? drive().ride.craft : null, car.speed, racing?.rivals ?? [], !drive().ride.grounded), { dt: running ? dt : 0, seconds, daylight, eye: stage.camera.position, share });
      stage.setMovers([...(racing && rivals ? rivals.movers : []), ...(traffic && cars ? cars.movers : [])]);
    },
  };
}

export type RoadRace = ReturnType<typeof createRoadRace>;
