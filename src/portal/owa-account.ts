import type { RealtimeSession } from '../net/protocol.ts';
import type { ArcadeSdk, ArcadeUnit } from './arcade.ts';
import type { GuestTag } from './guest.ts';

export const OWA_SUBDOMAIN = {
  origin: 'https://openwebarcade.com',
  gameSlug: 'rainline',
  hostSuffix: '.openwebarcade.com',
  excludedHost: 'play.openwebarcade.com',
  timeoutMs: 8000,
} as const;

export interface OwaUser {
  readonly name: string;
  readonly handle: string | null;
  readonly avatarUrl: string | null;
}

export interface WindowLike {
  readonly parent: unknown;
  readonly location: { readonly hostname: string; readonly href: string };
}

type FetchFn = typeof fetch;

let cachedUser: OwaUser | null = null;
const userListeners: ((user: OwaUser | null) => void)[] = [];

export function getStandaloneUser(): OwaUser | null {
  return cachedUser;
}

export function setStandaloneUser(user: OwaUser | null): void {
  cachedUser = user;
  for (const listener of userListeners) listener(user);
}

export function onStandaloneUser(listener: (user: OwaUser | null) => void): () => void {
  userListeners.push(listener);
  return () => {
    const index = userListeners.indexOf(listener);
    if (index >= 0) userListeners.splice(index, 1);
  };
}

export function isStandaloneSubdomain(root: unknown): boolean {
  if (typeof root !== 'object' || root === null) return false;
  let parent: unknown;
  let loc: unknown;
  try {
    parent = Reflect.get(root, 'parent');
    loc = Reflect.get(root, 'location');
  } catch {
    return false;
  }
  if (parent !== root || typeof loc !== 'object' || loc === null) return false;
  const rawHost: unknown = Reflect.get(loc, 'hostname');
  if (typeof rawHost !== 'string') return false;
  const host = rawHost.toLowerCase();
  return host.endsWith(OWA_SUBDOMAIN.hostSuffix) && host !== OWA_SUBDOMAIN.excludedHost;
}

function safeAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 500) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export function parseOwaUser(raw: unknown): OwaUser | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const user: unknown = Reflect.get(raw, 'user');
  if (typeof user !== 'object' || user === null) return null;
  const name: unknown = Reflect.get(user, 'name');
  if (typeof name !== 'string' || name.trim().length === 0) return null;
  const rawHandle: unknown = Reflect.get(user, 'handle');
  const handle = typeof rawHandle === 'string' && rawHandle.trim().length > 0 ? rawHandle.trim() : null;
  const avatarUrl = safeAvatarUrl(Reflect.get(user, 'avatar_url'));
  return { name: name.trim(), handle, avatarUrl };
}

export function signInUrl(currentHref: string): string {
  return `${OWA_SUBDOMAIN.origin}/signin?next=${encodeURIComponent(currentHref)}`;
}

export function profileUrl(handle: string): string {
  return `${OWA_SUBDOMAIN.origin}/u/${encodeURIComponent(handle)}`;
}

export function gameUrl(): string {
  return `${OWA_SUBDOMAIN.origin}/games/${OWA_SUBDOMAIN.gameSlug}`;
}

export function accountUrl(): string {
  return `${OWA_SUBDOMAIN.origin}/account`;
}

export function userInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P';
  if (parts.length === 1) return (parts[0] ?? 'P').slice(0, 2).toUpperCase();
  return `${(parts[0] ?? '').charAt(0)}${(parts[1] ?? '').charAt(0)}`.toUpperCase();
}

export async function fetchOwaUser(fetcher: FetchFn = fetch): Promise<OwaUser | null> {
  const response = await fetcher(`${OWA_SUBDOMAIN.origin}/auth/me`, {
    method: 'GET',
    credentials: 'include',
    signal: AbortSignal.timeout(OWA_SUBDOMAIN.timeoutMs),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`auth/me responded ${response.status}`);
  const parsed = parseOwaUser(await response.json());
  setStandaloneUser(parsed);
  return parsed;
}

export async function signOutOwa(fetcher: FetchFn = fetch): Promise<boolean> {
  try {
    const response = await fetcher(`${OWA_SUBDOMAIN.origin}/auth/logout`, {
      method: 'POST',
      credentials: 'include',
      signal: AbortSignal.timeout(OWA_SUBDOMAIN.timeoutMs),
    });
    if (!response.ok) return false;
    setStandaloneUser(null);
    return true;
  } catch {
    return false;
  }
}

export async function fetchStandaloneRealtimeSession(fetcher: FetchFn = fetch): Promise<RealtimeSession | null> {
  try {
    const response = await fetcher(`${OWA_SUBDOMAIN.origin}/api/realtime/ticket`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ game: OWA_SUBDOMAIN.gameSlug }),
      signal: AbortSignal.timeout(OWA_SUBDOMAIN.timeoutMs),
    });
    if (!response.ok) return null;
    const data: unknown = await response.json();
    if (typeof data !== 'object' || data === null) return null;
    const server: unknown = Reflect.get(data, 'server');
    const ticket: unknown = Reflect.get(data, 'ticket');
    if (typeof server !== 'string' || typeof ticket !== 'string' || !/^wss:\/\//.test(server)) return null;
    return { server, ticket };
  } catch {
    return null;
  }
}

export function createStandaloneArcade(guest: () => GuestTag, fetcher: FetchFn = fetch): ArcadeSdk {
  return {
    score(value: number, unit: ArcadeUnit, board: string) {
      const { name, token } = guest();
      void fetcher(`${OWA_SUBDOMAIN.origin}/api/scores`, {
        method: 'POST',
        keepalive: true,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ game: OWA_SUBDOMAIN.gameSlug, score: value, unit, board, source: 'sdk', player_name: name, guest_token: token }),
      }).catch(() => undefined);
    },
  };
}
