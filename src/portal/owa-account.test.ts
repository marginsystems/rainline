import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  accountUrl,
  createStandaloneArcade,
  fetchOwaUser,
  fetchStandaloneRealtimeSession,
  gameUrl,
  isStandaloneSubdomain,
  OWA_SUBDOMAIN,
  parseOwaUser,
  profileUrl,
  setStandaloneUser,
  signInUrl,
  signOutOwa,
  userInitials,
} from './owa-account.ts';

test('isStandaloneSubdomain accepts first-party game subdomains at top level and rejects embeds and play origin', () => {
  const top: { parent?: unknown; location: { hostname: string; href: string } } = {
    location: { hostname: 'rainline.openwebarcade.com', href: 'https://rainline.openwebarcade.com/' },
  };
  top.parent = top;
  assert.equal(isStandaloneSubdomain(top), true);

  const framed = { parent: {}, location: { hostname: 'rainline.openwebarcade.com', href: 'https://rainline.openwebarcade.com/' } };
  assert.equal(isStandaloneSubdomain(framed), false);

  const playHost: { parent?: unknown; location: { hostname: string; href: string } } = {
    location: { hostname: 'play.openwebarcade.com', href: 'https://play.openwebarcade.com/b/123/' },
  };
  playHost.parent = playHost;
  assert.equal(isStandaloneSubdomain(playHost), false);

  const local: { parent?: unknown; location: { hostname: string; href: string } } = {
    location: { hostname: 'localhost', href: 'http://localhost:5173/' },
  };
  local.parent = local;
  assert.equal(isStandaloneSubdomain(local), false);
});

test('parseOwaUser validates avatar URLs and builds safe OWA links and initials', () => {
  const user = parseOwaUser({
    user: { name: 'Marat A', handle: 'marginsystems', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' },
  });
  assert.deepEqual(user, {
    name: 'Marat A',
    handle: 'marginsystems',
    avatarUrl: 'https://avatars.githubusercontent.com/u/1?v=4',
  });
  assert.equal(parseOwaUser({ user: { name: 'Test', handle: null, avatar_url: 'javascript:alert(1)' } })?.avatarUrl, null);
  assert.equal(parseOwaUser({ user: null }), null);
  assert.equal(userInitials('Marat Arguinbaev'), 'MA');
  assert.equal(userInitials('Drift'), 'DR');
  assert.equal(signInUrl('https://rainline.openwebarcade.com/?track=world'), `${OWA_SUBDOMAIN.origin}/signin?next=https%3A%2F%2Frainline.openwebarcade.com%2F%3Ftrack%3Dworld`);
  assert.equal(profileUrl('marginsystems'), `${OWA_SUBDOMAIN.origin}/u/marginsystems`);
  assert.equal(gameUrl(), `${OWA_SUBDOMAIN.origin}/games/rainline`);
  assert.equal(accountUrl(), `${OWA_SUBDOMAIN.origin}/account`);
});

test('standalone bridge fetches account, submits scores only when signed in, requests realtime tickets, and signs out', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push(init ? { url, init } : { url });
    if (url.endsWith('/auth/me')) {
      return new Response(JSON.stringify({ user: { name: 'Marat', handle: 'marginsystems', avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4' } }), { status: 200 });
    }
    if (url.endsWith('/api/realtime/ticket')) {
      return new Response(JSON.stringify({ server: 'wss://rt.openwebarcade.com/v1/rainline', ticket: 'owa1.abc.def' }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  setStandaloneUser(null);
  const signedOutArcade = createStandaloneArcade(() => false, fakeFetch);
  signedOutArcade.score(500, 'pts', 'malibu');
  assert.equal(calls.length, 0);

  const user = await fetchOwaUser(fakeFetch);
  assert.equal(user?.handle, 'marginsystems');

  const signedInArcade = createStandaloneArcade(() => true, fakeFetch);
  signedInArcade.score(1200, 'pts', 'malibu');
  const scoreCall = calls.find((c) => c.url.endsWith('/api/scores'));
  assert.ok(scoreCall);
  assert.equal(scoreCall.init?.credentials, 'include');
  assert.deepEqual(JSON.parse(String(scoreCall.init?.body)), { game: 'rainline', score: 1200, unit: 'pts', board: 'malibu', source: 'sdk' });

  const session = await fetchStandaloneRealtimeSession(fakeFetch);
  assert.deepEqual(session, { server: 'wss://rt.openwebarcade.com/v1/rainline', ticket: 'owa1.abc.def' });

  const out = await signOutOwa(fakeFetch);
  assert.equal(out, true);
});
