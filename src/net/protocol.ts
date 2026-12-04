export const REALTIME = {
  version: 1,
  stateMax: 16,
  devQuery: 'mp',
  nameQuery: 'name',
  ticketMessage: 'realtime-ticket',
  ticketTimeoutMs: 8000,
  interpolationMs: 180,
  keepSamples: 12,
  staleMs: 4000,
} as const;

export interface RealtimeSession {
  readonly server: string;
  readonly ticket: string;
}

export type Profile = Readonly<Record<string, string | number | boolean>>;

export interface RemotePlayer {
  readonly id: string;
  readonly name: string;
  readonly profile: Profile;
  readonly state: readonly number[];
}

export type ServerMessage =
  | { readonly t: 'welcome'; readonly id: string; readonly room: string; readonly tickMs: number; readonly players: readonly RemotePlayer[] }
  | { readonly t: 'error'; readonly code: string; readonly message: string }
  | { readonly t: 'join'; readonly player: RemotePlayer }
  | { readonly t: 'leave'; readonly id: string }
  | { readonly t: 'profile'; readonly id: string; readonly profile: Profile }
  | { readonly t: 'event'; readonly from: string; readonly e: Profile }
  | { readonly t: 'snap'; readonly tick: number; readonly time: number; readonly players: readonly (readonly [string, ...number[]])[] };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const finiteNumbers = (value: unknown): number[] | null => {
  if (!Array.isArray(value) || value.length > REALTIME.stateMax) return null;
  const numbers: number[] = [];
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isFinite(item)) return null;
    numbers.push(item);
  }
  return numbers;
};

function readProfile(value: unknown): Profile {
  if (!isRecord(value)) return {};
  const profile: Record<string, string | number | boolean> = {};
  for (const [key, item] of Object.entries(value)) if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') profile[key] = item;
  return profile;
}

function readPlayer(value: unknown): RemotePlayer | null {
  if (!isRecord(value) || typeof value['id'] !== 'string') return null;
  return { id: value['id'], name: typeof value['name'] === 'string' ? value['name'] : 'Driver', profile: readProfile(value['profile']), state: finiteNumbers(value['state']) ?? [] };
}

export function readServerMessage(text: string): ServerMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value)) return null;
  switch (value['t']) {
    case 'welcome': {
      const players = Array.isArray(value['players']) ? value['players'].map(readPlayer).filter((player): player is RemotePlayer => player !== null) : [];
      if (typeof value['id'] !== 'string') return null;
      return { t: 'welcome', id: value['id'], room: typeof value['room'] === 'string' ? value['room'] : '', tickMs: typeof value['tickMs'] === 'number' ? value['tickMs'] : 100, players };
    }
    case 'error':
      return { t: 'error', code: typeof value['code'] === 'string' ? value['code'] : 'protocol', message: typeof value['message'] === 'string' ? value['message'] : '' };
    case 'join': {
      const player = readPlayer(value['player']);
      return player ? { t: 'join', player } : null;
    }
    case 'leave':
      return typeof value['id'] === 'string' ? { t: 'leave', id: value['id'] } : null;
    case 'profile':
      return typeof value['id'] === 'string' ? { t: 'profile', id: value['id'], profile: readProfile(value['profile']) } : null;
    case 'event':
      return typeof value['from'] === 'string' ? { t: 'event', from: value['from'], e: readProfile(value['e']) } : null;
    case 'snap': {
      if (!Array.isArray(value['players'])) return null;
      const players: (readonly [string, ...number[]])[] = [];
      for (const row of value['players']) {
        if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
        const state = finiteNumbers(row.slice(1));
        if (state) players.push([row[0], ...state]);
      }
      return { t: 'snap', tick: typeof value['tick'] === 'number' ? value['tick'] : 0, time: typeof value['time'] === 'number' ? value['time'] : 0, players };
    }
    default:
      return null;
  }
}

export interface StateSample {
  readonly at: number;
  readonly state: readonly number[];
}

export function pushSample(samples: StateSample[], sample: StateSample): void {
  samples.push(sample);
  if (samples.length > REALTIME.keepSamples) samples.splice(0, samples.length - REALTIME.keepSamples);
}

export function sampleAtTime(samples: readonly StateSample[], at: number, angles: ReadonlySet<number>): number[] | null {
  const first = samples[0];
  if (!first) return null;
  if (at <= first.at) return [...first.state];
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    if (!a || !b || at > b.at) continue;
    const t = b.at > a.at ? (at - a.at) / (b.at - a.at) : 1;
    return b.state.map((value, k) => {
      const from = a.state[k] ?? value;
      if (!angles.has(k)) return from + (value - from) * t;
      const turn = Math.atan2(Math.sin(value - from), Math.cos(value - from));
      return from + turn * t;
    });
  }
  const last = samples[samples.length - 1];
  return last ? [...last.state] : null;
}

export function devSession(search: string): RealtimeSession | null {
  const params = new URLSearchParams(search);
  const server = params.get(REALTIME.devQuery);
  if (!server || !/^wss?:\/\//.test(server)) return null;
  const name = (params.get(REALTIME.nameQuery) ?? `Driver-${Math.floor(Math.random() * 9000 + 1000)}`).slice(0, 24);
  return { server, ticket: `dev:${name}` };
}

export function readSessionReply(data: unknown, id: string): RealtimeSession | 'off' | null {
  if (!isRecord(data) || data['owa'] !== REALTIME.ticketMessage || data['id'] !== id) return null;
  if (data['ok'] !== true) return 'off';
  const server = data['server'], ticket = data['ticket'];
  if (typeof server !== 'string' || typeof ticket !== 'string' || !/^wss:\/\//.test(server)) return 'off';
  return { server, ticket };
}
