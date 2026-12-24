import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FETCH, fetchAgain } from './fetch-again.ts';

function line(...answers: (number | null)[]) {
  const waits: number[] = [];
  let asked = 0;
  const load = (): Promise<Response> => {
    const status = answers[Math.min(asked++, answers.length - 1)];
    return status === null || status === undefined ? Promise.reject(new Error('offline')) : Promise.resolve(new Response('file', { status }));
  };
  return { waits, asked: () => asked, get: () => fetchAgain('road.bin', load, (ms) => { waits.push(ms); return Promise.resolve(); }) };
}

test('a file that arrives is asked for once, and so is one that does not exist', async () => {
  for (const status of [200, 404]) {
    const { get, asked } = line(status);
    assert.equal((await get()).status, status);
    assert.equal(asked(), 1);
  }
});

test('a dropped connection or a busy server is asked again, each time a little later', async (context) => {
  context.mock.method(console, 'warn', () => undefined);
  const { get, waits } = line(null, 503, 200);
  assert.equal((await get()).status, 200);
  assert.deepEqual(waits, FETCH.pausesMs.slice(0, 2));
});

test('in the end the loader hears that the file cannot be had', async (context) => {
  context.mock.method(console, 'warn', () => undefined);
  const { get, asked } = line(null);
  await assert.rejects(get());
  assert.equal(asked(), FETCH.pausesMs.length + 1);
});
