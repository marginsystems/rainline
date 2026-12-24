import type { CarInput, CarState } from '../sim/car.ts';
import type { DriftScore } from '../sim/drift-score.ts';
import { createRaceEnd, RACE, type RaceEnd, type Standing } from '../sim/mirage/race-end.ts';
import { placeText } from '../sim/mirage/road-calls.ts';
import type { Race } from '../sim/race.ts';
import type { ShotSound } from './audio/sounds.ts';
import type { Hud } from './hud/hud.ts';
import type { LapView } from './hud/race-readout.ts';
import type { Controls, MenuPad } from './input.ts';
import type { RoadRace } from './world/road-race.ts';

export const FINISH = {
  resultsAfter: 1.5,
  callSeconds: 6,
  armAfter: 0.55,
  refreshEvery: 0.5,
  homeVolume: 0.8,
  lastLapVolume: 0.16,
} as const;

export type SelfDriving = (car: CarState, dt: number) => CarInput;

export interface RunState {
  readonly car: Pick<CarState, 'distance' | 'speed'>;
  readonly race: Race;
  readonly drift: DriftScore;
  readonly lapMetres: number;
}

export interface FinishView extends LapView {
  readonly bestDrift: number;
}

export interface FinishHost {
  play(sound: ShotSound, volume: number): void;
  click(): void;
  crossed(): SelfDriving;
  fade(): Promise<void>;
  leave(restart: boolean): void;
}

export interface RaceFinish {
  readonly over: boolean;
  readonly driver: SelfDriving | null;
  readonly laps: number | null;
  readonly view: FinishView | null;
  reset(): void;
  step(run: RunState, dt: number): void;
  frame(dt: number): void;
}

const REST: MenuPad = { across: 0, press: false };

export const driftCounted = ({ best, active, current }: DriftScore): number => Math.max(best, active ? Math.round(current) : 0);

const crossedOf = (standings: readonly Standing[]): number => standings.filter(({ crossed }) => crossed).length;

export function createRaceFinish(
  hud: Pick<Hud, 'setMode' | 'countdown' | 'announce' | 'results'>,
  controls: Pick<Controls, 'read' | 'menu' | 'consume'>,
  road: Pick<RoadRace, 'laps' | 'field' | 'racers' | 'finish'>,
  host: FinishHost,
): RaceFinish {
  let phase: 'running' | 'called' | 'results' | 'leaving' = 'running', end: RaceEnd | null = null, view: FinishView | null = null, driver: SelfDriving | null = null;
  let seconds = 0, due = 0, home = 0, lastLapCalled = false, armed = false, pad = REST;

  function finish({ race, drift }: RunState, laps: number, standings: readonly Standing[]): void {
    const mine = standings.find(({ seat }) => seat === RACE.player);
    if (!mine) return;
    phase = 'called';
    seconds = 0;
    home = crossedOf(standings);
    view = { lap: laps, laps, lapSeconds: race.lastLap ?? 0, lastLap: race.lastLap, bestLap: race.bestLap, place: { now: mine.place, field: standings.length }, bestDrift: driftCounted(drift) };
    hud.setMode('finished');
    hud.countdown(placeText(mine.place), FINISH.callSeconds);
    host.play(mine.place === 1 ? 'best-lap' : 'lap-complete', FINISH.homeVolume);
    hud.results.show({ place: mine.place, seconds: mine.seconds, bestLap: race.bestLap, bestDrift: view.bestDrift, racers: road.racers, standings });
    road.finish();
    driver = host.crossed();
  }

  async function leave(restart: boolean): Promise<void> {
    if (phase !== 'results' || !armed) return;
    phase = 'leaving';
    host.click();
    hud.setMode('leaving');
    await host.fade();
    host.leave(restart);
  }
  hud.results.onPick((choice) => void leave(choice === 'again'));

  function settle(dt: number): void {
    const standings = end?.standings() ?? [], count = crossedOf(standings);
    due -= dt;
    if (due > 0 && count === home) return;
    due = FINISH.refreshEvery;
    home = count;
    hud.results.order(standings);
  }

  function readMenu(enter: boolean, escape: boolean): void {
    const before = pad;
    pad = controls.menu();
    if (!armed) {
      if (seconds < FINISH.armAfter) return;
      armed = true;
      hud.results.arm(true);
      return;
    }
    if (enter) void leave(true);
    else if (escape) void leave(false);
    else if (pad.across !== 0 && pad.across !== before.across) hud.results.move(pad.across);
    else if (pad.press && !before.press) hud.results.press();
  }

  return {
    get over() { return phase !== 'running'; },
    get driver() { return driver; },
    get laps() { return view?.laps ?? road.laps; },
    get view() { return view; },
    reset() {
      phase = 'running';
      end = view = driver = null;
      seconds = due = home = 0;
      lastLapCalled = armed = false;
      pad = REST;
    },
    step(run, dt) {
      const { laps } = road, { car, race, lapMetres } = run;
      if (!laps) return;
      end ??= createRaceEnd(laps * lapMetres);
      if (phase === 'running' && !lastLapCalled && laps > 1 && race.lap === laps) {
        lastLapCalled = true;
        hud.announce('Final lap');
        host.play('countdown-go', FINISH.lastLapVolume);
      }
      if (end.step([{ seat: RACE.player, distance: car.distance, speed: car.speed, returns: 0 }, ...road.field], dt) && phase === 'running') finish(run, laps, end.standings());
    },
    frame(dt) {
      if (phase === 'running') return;
      controls.read();
      const enter = controls.consume('Enter'), escape = controls.consume('Escape');
      controls.consume('KeyP');
      seconds += dt;
      if (phase === 'called' && seconds >= FINISH.resultsAfter) {
        phase = 'results';
        seconds = 0;
        hud.setMode('results');
      }
      if (phase !== 'results') return;
      settle(dt);
      readMenu(enter, escape);
    },
  };
}
