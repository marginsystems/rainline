import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHOPS, type ShopNight } from './shop-list.ts';
import { STREET } from './street.ts';

const share = (night: ShopNight): number => SHOPS.filter((shop) => shop.night === night).length / SHOPS.length;

test('almost every second shop is bright at night, a few are shut and the rest leave a dim window', () => {
  assert.ok(share('open') > 0.4 && share('open') < 0.5, `open ${share('open')}`);
  assert.ok(share('shutter') > 0.12 && share('shutter') < 0.3, `shutter ${share('shutter')}`);
  assert.ok(share('display') > 0.3, `display ${share('display')}`);
});

test('two bright shops never stand side by side', () => {
  SHOPS.forEach(({ name, night }, i) => assert.ok(night !== 'open' || SHOPS[(i + 1) % SHOPS.length]?.night !== 'open', name));
});

test('nobody sits at a table in front of a closed shutter', () => {
  const rooms: readonly number[] = STREET.terrace.rooms;
  assert.ok(SHOPS.every(({ night, room }) => night !== 'shutter' || !rooms.includes(room)));
});
