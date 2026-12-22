import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createVenueSwitcher } from './venue-switcher.ts';
import type { VenueId } from './world/venue.ts';

interface FakeVenue {
  readonly id: VenueId;
  disposed: boolean;
  dispose(): void;
}

test('createVenueSwitcher disposes the previous venue before mounting the next one', async () => {
  const order: string[] = [];
  const switcher = createVenueSwitcher<FakeVenue, string>(
    async (id) => `prepared:${id}`,
    (id) => {
      order.push(`mount:${id}`);
      const entry: FakeVenue = {
        id,
        disposed: false,
        dispose() {
          entry.disposed = true;
          order.push(`dispose:${id}`);
        },
      };
      return entry;
    },
    (active) => order.push(`ready:${active.id}`),
  );

  const first = await switcher.switchTo('world');
  assert.ok(first);
  assert.equal(switcher.current?.id, 'world');

  const second = await switcher.switchTo('city');
  assert.ok(second);
  assert.equal(first.disposed, true);
  assert.equal(second.disposed, false);
  assert.equal(switcher.current?.id, 'city');
  assert.deepEqual(order, ['mount:world', 'ready:world', 'dispose:world', 'mount:city', 'ready:city']);
});

test('createVenueSwitcher drops superseded in-flight switches without touching the active venue', async () => {
  const resolvers = new Map<VenueId, (value: string) => void>();
  const mounted: VenueId[] = [];
  const switcher = createVenueSwitcher<FakeVenue, string>(
    (id) => new Promise((resolve) => { resolvers.set(id, resolve); }),
    (id) => {
      mounted.push(id);
      const entry: FakeVenue = { id, disposed: false, dispose() { entry.disposed = true; } };
      return entry;
    },
  );

  const slowCity = switcher.switchTo('city');
  const fastCoast = switcher.switchTo('coast');
  resolvers.get('coast')?.('ok');
  const coast = await fastCoast;
  assert.equal(coast?.id, 'coast');

  resolvers.get('city')?.('late');
  const late = await slowCity;
  assert.equal(late, null);
  assert.equal(switcher.current?.id, 'coast');
  assert.deepEqual(mounted, ['coast']);
});

test('when the next venue cannot be mounted the previous one comes back', async () => {
  const ready: VenueId[] = [];
  const switcher = createVenueSwitcher<FakeVenue, null>(
    async () => null,
    (id) => {
      if (id === 'mirage') throw new Error('no memory');
      const entry: FakeVenue = { id, disposed: false, dispose() { entry.disposed = true; } };
      return entry;
    },
    (active) => ready.push(active.id),
  );
  await switcher.switchTo('city');
  await assert.rejects(switcher.switchTo('mirage'));
  assert.equal(switcher.current?.id, 'city');
  assert.equal(switcher.current?.disposed, false);
  assert.deepEqual(ready, ['city', 'city']);
});

test('when the previous venue cannot be mounted either, no disposed venue is left as the current one', async () => {
  let broken = false;
  const switcher = createVenueSwitcher<FakeVenue, null>(
    async () => null,
    (id) => {
      if (broken) throw new Error('no memory');
      const entry: FakeVenue = { id, disposed: false, dispose() { entry.disposed = true; } };
      return entry;
    },
  );
  await switcher.switchTo('city');
  broken = true;
  await assert.rejects(switcher.switchTo('mirage'));
  assert.equal(switcher.current, null);
});
