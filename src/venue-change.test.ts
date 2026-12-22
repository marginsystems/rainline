import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVenueChange } from './venue-change.ts';
import type { VenueId } from './world/venue.ts';

function setup(load: (id: VenueId) => Promise<void>, warm: () => Promise<void> = async () => undefined): { readonly log: string[]; readonly change: (id: VenueId) => Promise<boolean> } {
  const log: string[] = [];
  let current: VenueId = 'city';
  return {
    log,
    change: createVenueChange({
      current: () => current,
      begin: async () => { log.push('fade out'); },
      load: async (id) => { await load(id); current = id; log.push(id); },
      warm,
      end: (landed) => { log.push(landed ? 'fade in' : 'failed'); },
    }),
  };
}

test('the scene fades out before the new course loads and back in after it', async () => {
  const { log, change } = setup(async () => undefined);
  assert.equal(await change('mirage'), true);
  assert.deepEqual(log, ['fade out', 'mirage', 'fade in']);
});

test('the course already shown and a second pick while loading are ignored', async () => {
  const { log, change } = setup(async () => undefined);
  assert.equal(await change('city'), false);
  const first = change('mirage');
  assert.equal(await change('mirage'), false);
  assert.equal(await first, true);
  assert.equal(log.filter((line) => line === 'fade out').length, 1);
});

test('a failed load brings the scene back and allows another try', async (context) => {
  context.mock.method(console, 'error', () => undefined);
  let fails = true;
  const { log, change } = setup(async () => { if (fails) throw new Error('offline'); });
  assert.equal(await change('mirage'), false);
  assert.deepEqual(log, ['fade out', 'failed']);
  fails = false;
  assert.equal(await change('mirage'), true);
});

test('a course that loaded stays when warming its shaders fails, since they compile on the first draw anyway', async (context) => {
  context.mock.method(console, 'error', () => undefined);
  const { log, change } = setup(async () => undefined, async () => { throw new Error('no parallel compile'); });
  assert.equal(await change('mirage'), true);
  assert.deepEqual(log, ['fade out', 'mirage', 'fade in']);
  assert.equal(await change('city'), true);
});
