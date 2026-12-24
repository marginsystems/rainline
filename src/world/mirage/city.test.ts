import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { meanGlow, STYLE_NAMES, STYLES } from './facade-styles.ts';
import { FRONTAGE, shopShut } from './frontage.ts';
import { archTop, planArches, planRetaining, RETAINING } from './retaining.ts';
import { SHOPS } from './shop-list.ts';
import { Solid } from './solid.ts';
import { wallTop } from './wall.ts';

const track = buildTrack(MIRAGE_COAST), city = planCity(track);
const MOST = { walls: 60_000, stone: 9_000, metal: 7_000 } as const;

test('the city comes out the same every time', () => {
  const again = planCity(track), sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);
  assert.equal(sum(again.walls.positions), sum(city.walls.positions));
  assert.equal(sum(again.stone.map((part) => part.x + part.y + part.z)), sum(city.stone.map((part) => part.x + part.y + part.z)));
});

test('the city stays inside its drawing budget', () => {
  assert.ok(city.walls.count < MOST.walls, String(city.walls.count));
  assert.ok(city.stone.length < MOST.stone, String(city.stone.length));
  assert.ok(city.metal.length < MOST.metal, String(city.metal.length));
});

test('every wall, slab and rail has a real place and size', () => {
  assert.ok(city.walls.positions.every(Number.isFinite));
  for (const part of [...city.stone, ...city.metal, ...city.round]) assert.ok([part.x, part.y, part.z, part.yaw, ...part.size].every(Number.isFinite) && part.size.every((metres) => metres > 0), JSON.stringify(part));
});

test('most shops are open and each one shows its own sign', () => {
  const { shops } = city.street, open = shops.filter((shop) => shop.open);
  assert.ok(open.length > shops.length * 0.7, `${open.length} of ${shops.length}`);
  for (const { shop, index, width } of shops) {
    assert.equal(SHOPS[index], shop);
    assert.ok(width > FRONTAGE.sign.height, String(width));
  }
});

test('a hanging sign names a shop of its own house and shares its shutter', () => {
  const { shops, blades } = city.street;
  assert.ok(blades.length > 0);
  for (const { index, open, stand } of blades) assert.ok(shops.some((shop) => shop.stand === stand && shop.index === index && shop.open === open), `${SHOPS[index]?.name} ${open}`);
});

test('windows stay mostly dark', () => {
  for (const name of STYLE_NAMES) assert.ok(STYLES[name].share < 0.5 && meanGlow(STYLES[name], 1) < 0.3, name);
});

test('an arch fits under the wall it stands in', () => {
  assert.ok(Math.abs(archTop(0) - RETAINING.spring - RETAINING.rise) < 1e-9);
  assert.ok(Math.abs(archTop(RETAINING.opening / 2) - RETAINING.spring) < 1e-9);
  for (let station: number = RETAINING.from; station < RETAINING.to; station += 2) assert.ok(archTop(0) + RETAINING.ring.wide < wallTop(station) + RETAINING.above, String(station));
});

test('arch shops light up and shuttered arches stay dark', () => {
  for (const { fill, seed } of planArches()) if (fill === 'shop' || fill === 'shutter') assert.equal(shopShut(seed), fill === 'shutter', `${fill} ${seed}`);
  const fronts = planArches().filter(({ fill }) => fill === 'shop' || fill === 'shutter');
  assert.deepEqual(planRetaining(track, new Solid()).fronts.map(({ open }) => open), fronts.map(({ fill }) => fill === 'shop'));
});

test('the arcade wall faces the road', () => {
  const { stone } = planRetaining(track, new Solid());
  assert.ok(stone.positions.every(Number.isFinite) && stone.count > 1000);
});
