import { fetchStandaloneRealtimeSession, isStandaloneSubdomain } from '../portal/owa-account.ts';
import { devSession, pushSample, readServerMessage, readSessionReply, REALTIME, sampleAtTime, type Profile, type RealtimeSession, type StateSample } from './protocol.ts';

export const LINK = {
  retrySeconds: [2, 4, 8, 15, 30],
  sendEveryMs: 80,
  replacedCode: 4409,
  finalCodes: [4426, 4503],
} as const;

export interface Remote {
  readonly id: string;
  name: string;
  profile: Profile;
  readonly samples: StateSample[];
  lastHeard: number;
}

export type LinkStatus = 'off' | 'connecting' | 'online' | 'offline' | 'elsewhere';

export interface RealtimeLink {
  readonly remotes: ReadonlyMap<string, Remote>;
  readonly status: LinkStatus;
  readonly room: string;
  send(state: readonly number[], now: number): void;
  setProfile(profile: Profile): void;
  event(event: Profile): void;
  stateOf(remote: Remote, now: number, angles: ReadonlySet<number>, discrete?: ReadonlySet<number>): number[] | null;
  onJoin(handler: (remote: Remote) => void): void;
  onLeave(handler: (remote: Remote) => void): void;
  onEvent(handler: (remote: Remote, event: Profile) => void): void;
  onStatus(handler: (status: LinkStatus) => void): void;
  close(): void;
}

interface OwaRealtime {
  session(): Promise<unknown>;
}

function readOwaRealtime(root: unknown): OwaRealtime | null {
  if (typeof root !== 'object' || root === null) return null;
  const owa: unknown = Reflect.get(root, 'OWA');
  if (typeof owa !== 'object' || owa === null) return null;
  const realtime: unknown = Reflect.get(owa, 'realtime');
  if (typeof realtime !== 'object' || realtime === null) return null;
  const session: unknown = Reflect.get(realtime, 'session');
  if (typeof session !== 'function') return null;
  return { session: async () => Reflect.apply(session, realtime, []) };
}

function askParent(win: Window): Promise<RealtimeSession | null> {
  if (win.parent === win) return Promise.resolve(null);
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return new Promise((resolve) => {
    const finish = (session: RealtimeSession | null): void => {
      win.removeEventListener('message', listen);
      win.clearTimeout(timer);
      resolve(session);
    };
    const listen = (event: MessageEvent<unknown>): void => {
      if (event.source !== win.parent) return;
      const reply = readSessionReply(event.data, id);
      if (reply === null) return;
      finish(reply === 'off' ? null : reply);
    };
    const timer = win.setTimeout(() => finish(null), REALTIME.ticketTimeoutMs);
    win.addEventListener('message', listen);
    win.parent.postMessage({ owa: REALTIME.ticketMessage, id }, '*');
  });
}

export async function findSession(win: Window): Promise<RealtimeSession | null> {
  const dev = import.meta.env.DEV ? devSession(win.location.search) : null;
  if (dev) return dev;
  const shim = readOwaRealtime(win);
  if (shim) {
    const reply = await shim.session().catch(() => null);
    if (typeof reply === 'object' && reply !== null) {
      const server: unknown = Reflect.get(reply, 'server'), ticket: unknown = Reflect.get(reply, 'ticket');
      if (typeof server === 'string' && typeof ticket === 'string' && /^wss:\/\//.test(server)) return { server, ticket };
    }
    return null;
  }
  const fromParent = await askParent(win);
  if (fromParent) return fromParent;
  if (isStandaloneSubdomain(win)) return fetchStandaloneRealtimeSession();
  return null;
}

const round = (value: number): number => Math.round(value * 100) / 100;

export function connectRealtime(win: Window, world: string, profile: Profile, first: RealtimeSession): RealtimeLink {
  const remotes = new Map<string, Remote>();
  const joinHandlers: ((remote: Remote) => void)[] = [];
  const leaveHandlers: ((remote: Remote) => void)[] = [];
  const eventHandlers: ((remote: Remote, event: Profile) => void)[] = [];
  const statusHandlers: ((status: LinkStatus) => void)[] = [];
  let status: LinkStatus = 'connecting';
  let room = '';
  let socket: WebSocket | null = null;
  let retryTimer: number | null = null;
  let attempt = 0;
  let closed = false;
  let lastSent = 0;
  let currentProfile = profile;

  const setStatus = (next: LinkStatus): void => {
    if (status === next) return;
    status = next;
    for (const handler of statusHandlers) handler(next);
  };
  const drop = (id: string, announce: boolean): void => {
    const remote = remotes.get(id);
    if (!remote) return;
    remotes.delete(id);
    if (announce) for (const handler of leaveHandlers) handler(remote);
  };
  const add = (id: string, name: string, remoteProfile: Profile, state: readonly number[], announce: boolean): void => {
    const now = performance.now();
    const remote: Remote = { id, name, profile: remoteProfile, samples: [], lastHeard: now };
    if (state.length > 0) pushSample(remote.samples, { at: now, state });
    remotes.set(id, remote);
    if (announce) for (const handler of joinHandlers) handler(remote);
  };
  const write = (message: Record<string, unknown>): void => {
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  };

  const open = (ticket: RealtimeSession): void => {
    setStatus('connecting');
    const next = new WebSocket(ticket.server);
    socket = next;
    next.addEventListener('open', () => {
      write({ t: 'hello', v: REALTIME.version, ticket: ticket.ticket, world, profile: currentProfile });
    });
    next.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (typeof event.data !== 'string') return;
      const message = readServerMessage(event.data);
      if (!message) return;
      const now = performance.now();
      switch (message.t) {
        case 'welcome':
          attempt = 0;
          room = message.room;
          remotes.clear();
          for (const player of message.players) add(player.id, player.name, player.profile, player.state, false);
          setStatus('online');
          break;
        case 'error':
          console.warn(`realtime: ${message.code} ${message.message}`);
          if (message.code === 'version' || message.code === 'full') closed = true;
          break;
        case 'join':
          if (!remotes.has(message.player.id) && remotes.size >= REALTIME.playerMax) break;
          drop(message.player.id, false);
          add(message.player.id, message.player.name, message.player.profile, message.player.state, true);
          break;
        case 'leave':
          drop(message.id, true);
          break;
        case 'profile': {
          const remote = remotes.get(message.id);
          if (remote) remote.profile = message.profile;
          break;
        }
        case 'event': {
          const remote = remotes.get(message.from);
          if (remote) for (const handler of eventHandlers) handler(remote, message.e);
          break;
        }
        case 'snap':
          for (const [id, ...state] of message.players) {
            const remote = remotes.get(id);
            if (!remote) continue;
            remote.lastHeard = now;
            pushSample(remote.samples, { at: now, state });
          }
          break;
      }
    });
    next.addEventListener('close', (event: CloseEvent) => {
      if (socket !== next) return;
      socket = null;
      remotes.clear();
      if (event.code === LINK.replacedCode) closed = true;
      if (LINK.finalCodes.some((code) => code === event.code)) closed = true;
      setStatus(event.code === LINK.replacedCode ? 'elsewhere' : closed ? 'off' : 'offline');
      if (closed) return;
      retry();
    });
  };
  const retry = (): void => {
    const wait = LINK.retrySeconds[Math.min(attempt, LINK.retrySeconds.length - 1)] ?? 30;
    attempt++;
    if (retryTimer !== null) win.clearTimeout(retryTimer);
    retryTimer = win.setTimeout(() => {
      retryTimer = null;
      if (closed) return;
      void findSession(win).then((fresh) => {
        if (closed) return;
        if (fresh) open(fresh);
        else retry();
      });
    }, wait * 1000);
  };
  open(first);

  return {
    remotes,
    get status() { return status; },
    get room() { return room; },
    send(state, now) {
      if (now - lastSent < LINK.sendEveryMs) return;
      lastSent = now;
      write({ t: 'state', s: state.slice(0, REALTIME.stateMax).map(round) });
    },
    setProfile(next) {
      currentProfile = next;
      write({ t: 'profile', profile: next });
    },
    event(event) {
      write({ t: 'event', e: event });
    },
    stateOf(remote, now, angles, discrete) {
      if (now - remote.lastHeard > REALTIME.staleMs) return null;
      return sampleAtTime(remote.samples, now - REALTIME.interpolationMs, angles, discrete);
    },
    onJoin(handler) { joinHandlers.push(handler); },
    onLeave(handler) { leaveHandlers.push(handler); },
    onEvent(handler) { eventHandlers.push(handler); },
    onStatus(handler) { statusHandlers.push(handler); },
    close() {
      closed = true;
      if (retryTimer !== null) {
        win.clearTimeout(retryTimer);
        retryTimer = null;
      }
      remotes.clear();
      setStatus('off');
      socket?.close();
      socket = null;
    },
  };
}
