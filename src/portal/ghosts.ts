import { decodeGhost, GHOST, ghostSeconds } from '../../sim/ghost.ts';
import { ARCADE } from './arcade.ts';
import { getStandaloneUser, isStandaloneSubdomain, OWA_SUBDOMAIN } from './owa-account.ts';

export const GHOST_SERVICE = {
  limit: 3,
  nameMax: 40,
  dataMax: 65536,
  msMax: GHOST.maxSeconds * 1000,
  timeSlackMs: 2000 / GHOST.hz,
} as const;

export interface GhostEntry {
  readonly rank: number;
  readonly name: string;
  readonly ms: number;
  readonly data: string;
}

export interface GhostService {
  list(board: string): Promise<readonly GhostEntry[]>;
  save(board: string, ms: number, data: string): void;
}

type FetchFn = typeof fetch;

const REPLAY = /^[A-Za-z0-9_-]+$/;

export function readGhostEntries(raw: unknown): GhostEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: GhostEntry[] = [];
  for (const item of raw.slice(0, GHOST_SERVICE.limit)) {
    if (typeof item !== 'object' || item === null) continue;
    const name: unknown = Reflect.get(item, 'name');
    const ms: unknown = Reflect.get(item, 'ms');
    const data: unknown = Reflect.get(item, 'data');
    const rank: unknown = Reflect.get(item, 'rank');
    if (typeof name !== 'string' || typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0 || ms > GHOST_SERVICE.msMax) continue;
    if (typeof data !== 'string' || data.length > GHOST_SERVICE.dataMax || !REPLAY.test(data)) continue;
    const run = decodeGhost(data);
    if (!run) continue;
    const seconds = ghostSeconds(run);
    if (seconds > GHOST.maxSeconds || Math.abs(seconds * 1000 - ms) > GHOST_SERVICE.timeSlackMs) continue;
    entries.push({ rank: typeof rank === 'number' && Number.isInteger(rank) && rank > 0 ? rank : entries.length + 1, name: name.slice(0, GHOST_SERVICE.nameMax), ms, data });
  }
  return entries;
}

function readShimGhosts(root: object): GhostService | null {
  const owa: unknown = Reflect.get(root, ARCADE.global);
  if (typeof owa !== 'object' || owa === null) return null;
  const ghosts: unknown = Reflect.get(owa, 'ghosts');
  if (typeof ghosts !== 'object' || ghosts === null) return null;
  const list: unknown = Reflect.get(ghosts, 'list');
  const save: unknown = Reflect.get(ghosts, 'save');
  if (typeof list !== 'function' || typeof save !== 'function') return null;
  return {
    async list(board) {
      try {
        const answer: unknown = await Reflect.apply(list, ghosts, [{ board, limit: GHOST_SERVICE.limit }]);
        return readGhostEntries(answer);
      } catch {
        return [];
      }
    },
    save(board, ms, data) {
      try {
        void Promise.resolve(Reflect.apply(save, ghosts, [ms, data, { board }])).catch(() => undefined);
      } catch {
        return;
      }
    },
  };
}

export function createStandaloneGhosts(isSignedIn: () => boolean, fetcher: FetchFn = fetch): GhostService {
  return {
    async list(board) {
      try {
        const query = `game=${encodeURIComponent(OWA_SUBDOMAIN.gameSlug)}&board=${encodeURIComponent(board)}&limit=${GHOST_SERVICE.limit}`;
        const response = await fetcher(`${OWA_SUBDOMAIN.origin}/api/ghosts?${query}`, { signal: AbortSignal.timeout(OWA_SUBDOMAIN.timeoutMs) });
        if (!response.ok) return [];
        const body: unknown = await response.json();
        return typeof body === 'object' && body !== null ? readGhostEntries(Reflect.get(body, 'ghosts')) : [];
      } catch {
        return [];
      }
    },
    save(board, ms, data) {
      if (!isSignedIn()) return;
      void fetcher(`${OWA_SUBDOMAIN.origin}/api/ghosts`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ game: OWA_SUBDOMAIN.gameSlug, board, ms, data }),
      }).catch(() => undefined);
    },
  };
}

export function readGhostService(root: unknown): GhostService | null {
  if (typeof root !== 'object' || root === null) return null;
  const shim = readShimGhosts(root);
  if (shim) return shim;
  if (isStandaloneSubdomain(root)) return createStandaloneGhosts(() => getStandaloneUser() !== null);
  return null;
}
