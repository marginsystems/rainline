import * as THREE from 'three';
import { createGhostRecorder, decodeGhost, encodeGhost, finishGhost, GHOST, ghostFlags, ghostSeconds, recordGhost, sampleGhost, type GhostRecorder, type GhostRun } from '../sim/ghost.ts';
import { formatLapTime, type RaceEvent } from '../sim/race.ts';
import { createNameTags, type NameTagView } from './hud/name-tags.ts';
import { ARCADE } from './portal/arcade.ts';
import { readGhostService, type GhostEntry } from './portal/ghosts.ts';
import { decodeFleetFlags, loadFleetView, type FleetCar, type FleetView } from './world/open-world/fleet-view.ts';
import type { VenueId } from './world/venue.ts';

export const GHOST_RACE = {
  model: 'models/strada.glb',
  capacity: 2,
  opacity: 0.42,
  rivalPaint: 0xc9d2de,
  ownPaint: 0xe6dcc6,
  storagePrefix: 'rainline.ghost.',
  ownName: 'Your best',
  msPerSecond: 1000,
  brakeFrom: 0.1,
  durationSlackSeconds: 1,
} as const;

export type GhostRole = 'rival' | 'own';

export interface Ghost {
  readonly role: GhostRole;
  readonly name: string;
  readonly ms: number;
  readonly data: string;
  readonly run: GhostRun;
}

export interface GhostStorage {
  read(key: string): string | null;
  write(key: string, value: string): void;
}

export interface GhostRaceOptions {
  readonly scene: THREE.Scene;
  readonly hudRoot: HTMLElement;
  readonly hideFromAo: (object: THREE.Object3D) => void;
  readonly prepare: (object: THREE.Object3D) => Promise<void>;
  readonly root: unknown;
  readonly storage: GhostStorage;
  readonly toast: (text: string) => void;
  readonly venue: VenueId;
}

export interface GhostRace {
  readonly ghosts: readonly Ghost[];
  setVenue(venue: VenueId | null): void;
  step(event: RaceEvent | null, lapSeconds: number | null, x: number, z: number, yaw: number, brake: number, boosting: boolean): void;
  update(lapSeconds: number | null, camera: THREE.Camera, dt: number): void;
  dispose(): void;
}

export const ghostBoardFor = (venue: VenueId | null): string | null => (venue === null || venue === 'world' ? null : ARCADE.boards[venue]);

export function readOwnGhost(text: string | null): Ghost | null {
  if (text === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const ms: unknown = Reflect.get(parsed, 'ms');
  const data: unknown = Reflect.get(parsed, 'data');
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0 || typeof data !== 'string') return null;
  const run = decodeGhost(data);
  return run && runFitsTime(run, ms) ? { role: 'own', name: GHOST_RACE.ownName, ms, data, run } : null;
}

export function runFitsTime(run: GhostRun, ms: number): boolean {
  const length = ghostSeconds(run);
  return length <= GHOST.maxSeconds && Math.abs(length - ms / GHOST_RACE.msPerSecond) <= GHOST_RACE.durationSlackSeconds;
}

export function chooseRival(entries: readonly GhostEntry[], own: Ghost | null): Ghost | null {
  for (const entry of entries) {
    if (own && entry.data === own.data) continue;
    const run = decodeGhost(entry.data);
    if (run && runFitsTime(run, entry.ms)) return { role: 'rival', name: `${entry.rank}. ${entry.name}`, ms: entry.ms, data: entry.data, run };
  }
  return null;
}

export const ghostLabel = (ghost: Ghost): string => `${ghost.name}  ${formatLapTime(ghost.ms / GHOST_RACE.msPerSecond)}`;

export function ghostClock(run: GhostRun, lapSeconds: number): number {
  const length = ghostSeconds(run);
  return length > 0 ? lapSeconds % length : 0;
}

export function createGhostRace(options: GhostRaceOptions): GhostRace {
  const { scene, hudRoot, hideFromAo, prepare, root, storage, toast } = options;
  const enabled = root !== null;
  const service = enabled ? readGhostService(root) : null;
  const tags = createNameTags();
  hudRoot.prepend(tags.element);
  let view: FleetView | null = null;
  let disposed = false;
  let board: string | null = null;
  let token = 0;
  let own: Ghost | null = null;
  let rival: Ghost | null = null;
  let recorder: GhostRecorder | null = null;
  const cars: FleetCar[] = [];
  const views: NameTagView[] = [];
  const shown = (): Ghost[] => [rival, own].filter((ghost): ghost is Ghost => ghost !== null);

  void loadFleetView(GHOST_RACE.model, GHOST_RACE.capacity, { lightbar: false, opacity: GHOST_RACE.opacity, prepare }).then((loaded) => {
    if (disposed) {
      loaded.dispose();
      return;
    }
    view = loaded;
    hideFromAo(loaded.group);
    scene.add(loaded.group);
  }).catch((error: unknown) => console.error(error));

  const fetchRival = (forBoard: string, at: number): void => {
    if (!service) return;
    void service.list(forBoard).then((entries) => {
      if (at !== token || disposed) return;
      rival = chooseRival(entries, own);
      if (rival) toast(`Ghost  ${ghostLabel(rival)}`);
    });
  };

  const keepIfBest = (finished: GhostRun | null, seconds: number): void => {
    const ms = Math.round(seconds * GHOST_RACE.msPerSecond);
    if (!finished || board === null || (own !== null && ms >= own.ms)) return;
    const data = encodeGhost(finished);
    if (data === null) return;
    own = { role: 'own', name: GHOST_RACE.ownName, ms, data, run: finished };
    storage.write(`${GHOST_RACE.storagePrefix}${board}`, JSON.stringify({ ms, data }));
    service?.save(board, ms, data);
  };

  const race: GhostRace = {
    get ghosts() { return shown(); },
    setVenue(venue) {
      token++;
      board = enabled ? ghostBoardFor(venue) : null;
      recorder = null;
      rival = null;
      own = board === null ? null : readOwnGhost(storage.read(`${GHOST_RACE.storagePrefix}${board}`));
      if (board !== null) fetchRival(board, token);
    },
    step(event, lapSeconds, x, z, yaw, brake, boosting) {
      if (event?.kind === 'lap') keepIfBest(recorder ? finishGhost(recorder) : null, event.seconds);
      if (event) recorder = board === null ? null : createGhostRecorder();
      if (recorder && lapSeconds !== null) recordGhost(recorder, lapSeconds, { x, z, yaw, flags: ghostFlags(brake > GHOST_RACE.brakeFrom, boosting) });
    },
    update(lapSeconds, camera, dt) {
      cars.length = 0;
      views.length = 0;
      if (lapSeconds !== null) {
        for (const ghost of shown()) {
          const frame = sampleGhost(ghost.run, ghostClock(ghost.run, lapSeconds));
          if (!frame) continue;
          const { braking, boosting } = decodeFleetFlags(frame.flags);
          cars.push({ x: frame.x, y: 0, z: frame.z, yaw: frame.yaw, pitch: 0, paint: ghost.role === 'own' ? GHOST_RACE.ownPaint : GHOST_RACE.rivalPaint, strobe: false, dim: false, braking, boosting });
          views.push({ id: ghost.role, name: ghostLabel(ghost), x: frame.x, y: 0, z: frame.z, wanted: false });
        }
      }
      view?.update(cars, 0, camera);
      tags.update(views, camera, dt);
    },
    dispose() {
      disposed = true;
      tags.element.remove();
      if (view) {
        scene.remove(view.group);
        view.dispose();
        view = null;
      }
    },
  };
  race.setVenue(options.venue);
  return race;
}
