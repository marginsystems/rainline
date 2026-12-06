import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeGhost } from '../../sim/ghost.ts';
import { ARCADE } from './arcade.ts';
import { createStandaloneGhosts, readGhostEntries, readGhostService } from './ghosts.ts';

const RUN = encodeGhost({ hz: 1, frames: Array.from({ length: 61 }, () => ({ x: 0, z: 0, yaw: 0, flags: 0 })) }) ?? '';

test('a page without the arcade ghosts reads as none', () => {
  assert.equal(readGhostService(undefined), null);
  assert.equal(readGhostService({}), null);
  assert.equal(readGhostService({ [ARCADE.global]: { score: () => true } }), null);
  assert.equal(readGhostService({ [ARCADE.global]: { ghosts: { list: 1, save: () => true } } }), null);
});

test('the arcade SDK lists a board and saves a run with its board', async () => {
  const asked: unknown[][] = [];
  const saved: unknown[][] = [];
  const ghosts = {
    list: async (...args: unknown[]) => {
      asked.push(args);
      return [{ rank: 1, name: 'Night Racer', ms: 60000, verified: true, data: RUN }];
    },
    save: (...args: unknown[]) => saved.push(args),
  };
  const service = readGhostService({ [ARCADE.global]: { ghosts } });
  assert.ok(service);
  assert.deepEqual(await service.list('coast-highway'), [{ rank: 1, name: 'Night Racer', ms: 60000, data: RUN }]);
  assert.deepEqual(asked, [[{ board: 'coast-highway', limit: 3 }]]);
  service.save('coast-highway', 61250, RUN);
  assert.deepEqual(saved, [[61250, RUN, { board: 'coast-highway' }]]);
});

test('a failing arcade SDK lists nothing and never throws', async () => {
  const service = readGhostService({ [ARCADE.global]: { ghosts: { list: () => { throw new Error('gone'); }, save: () => { throw new Error('gone'); } } } });
  assert.ok(service);
  assert.deepEqual(await service.list('night-circuit'), []);
  service.save('night-circuit', 1000, RUN);
});

test('entries the game cannot use are dropped', () => {
  assert.deepEqual(readGhostEntries('nope'), []);
  assert.deepEqual(readGhostEntries([
    { name: 'Good', ms: 60000, data: RUN },
    { name: 'No time', ms: 0, data: RUN },
    { name: 'Bad data', ms: 61000, data: 'not base64 ?' },
    null,
    { name: 3, ms: 61000, data: RUN },
  ]), [{ rank: 1, name: 'Good', ms: 60000, data: RUN }]);
});

test('on its own subdomain the game reads the arcade API and saves only when signed in', async () => {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify({ ghosts: [{ rank: 1, name: 'Lead', ms: 60000, data: RUN }] }), { status: 200 });
  };
  let signedIn = false;
  const service = createStandaloneGhosts(() => signedIn, fetcher);
  assert.deepEqual(await service.list('beaver-run'), [{ rank: 1, name: 'Lead', ms: 60000, data: RUN }]);
  assert.equal(calls[0]?.url, 'https://openwebarcade.com/api/ghosts?game=rainline&board=beaver-run&limit=3');
  service.save('beaver-run', 60000, RUN);
  assert.equal(calls.length, 1);
  signedIn = true;
  service.save('beaver-run', 60000, RUN);
  assert.equal(calls[1]?.url, 'https://openwebarcade.com/api/ghosts');
  assert.equal(calls[1]?.init?.credentials, 'include');
  assert.deepEqual(JSON.parse(String(calls[1]?.init?.body)), { game: 'rainline', board: 'beaver-run', ms: 60000, data: RUN });
});
