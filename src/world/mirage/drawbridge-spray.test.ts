import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { TYRE_SMOKE } from '../../fx/tyre-smoke.ts';
import { BRIDGE_LOOK } from './bridge.ts';
import { DRAWBRIDGE } from './draw-plan.ts';
import { flownHigh, SPRAY_SHEET } from './drawbridge-spray-sheet.ts';
import { buildSplash, cardOver, planSplash, SPLASH, SPLASH_SHADERS, type Card } from './drawbridge-spray.ts';
import type { Triple } from './solid.ts';

const hinge: Triple = [0, 0, 0], edge = 8.8, deck = 1, long = 80, rests: Triple[] = [10, 20, 30, 40, 50, 60, 70, long].flatMap((z): Triple[] => [[-edge, deck, z], [edge, deck, z]]), whole = planSplash(rests, hinge);
const fastOf = ({ burst, scale }: Card): number => (SPRAY_SHEET.bursts[burst]?.fast ?? 0) * Math.sqrt(scale), highOf = (card: Card, age: number): number => card.scale * flownHigh(SPRAY_SHEET.bursts[card.burst]?.fast ?? 0, age / Math.sqrt(card.scale) / card.slow);
const tall = whole.cards.filter(({ burst, soft }) => burst < 2 && soft === 0), foot = whole.cards.filter(({ burst, soft }) => burst === 2 && soft === 0), mist = whole.cards.filter(({ soft }) => soft > 0);

test('the landing throws water up on both sides and leaves the road itself free', () => {
  const { cards, drops } = whole, left = cards.filter(({ from }) => from[0] < 0);
  assert.equal(left.length * 2, cards.length);
  for (const { from, out, drift } of cards) {
    assert.ok(Math.sign(from[0]) === Math.sign(out[0]) && drift > 0 && Math.abs(from[0]) >= edge && from[1] < deck, from.join(' '));
    assert.ok(from[2] > 0 && from[2] < long + 2);
  }
  assert.ok(drops.length > tall.length * 10 && drops.length < 2400);
  assert.deepEqual(planSplash(rests, hinge), whole);
});

test('it is one mass: the foot has no gaps, tall and low plumes stand in front of and behind each other, mist hangs before them', () => {
  for (const side of [-1, 1]) {
    const along = foot.filter(({ from }) => Math.sign(from[0]) === side).map(({ from }) => from[2]).sort((a, b) => a - b), widest = SPRAY_SHEET.bursts[2].foot * SPLASH.rows.foot.scale[0] * 2;
    assert.ok(along.every((at, i) => i === 0 || at - (along[i - 1] ?? 0) < widest + 0.7), along.join(' '));
    const plumes = tall.filter(({ from }) => Math.sign(from[0]) === side), tops = plumes.map((card) => highOf(card, 1.4)), away = plumes.map(({ outside }) => outside);
    assert.ok(Math.max(...tops) > 13 && Math.min(...tops) < 9 && Math.max(...away) - Math.min(...away) > 1.5);
    assert.ok(new Set(plumes.map(({ burst, flip }) => `${burst} ${flip}`)).size === 4 && plumes.some(({ lean }) => lean > 0) && plumes.some(({ lean }) => lean < 0));
  }
  assert.ok(mist.length > 10 && mist.every(({ thick }) => thick < 0.5));
});

test('the lamps on the road light the side of the water that faces them, also in a mirrored picture', () => {
  for (const { from, flip, leftward } of whole.cards) assert.equal(leftward, (from[0] > 0) === flip > 0 ? 0 : 1);
});

test('a driver sees the tall jets above the rail half a second later, and they run away along the bridge', () => {
  for (const card of tall) assert.ok(card.from[1] - deck + highOf(card, 0.5) > 1.3 + 2.5 && fastOf(card) < 21);
  const near = tall.filter(({ from }) => from[2] < 25), far = tall.filter(({ from }) => from[2] > 60);
  assert.ok(Math.max(...near.map(({ born }) => born)) + 0.05 < Math.min(...far.map(({ born }) => born)));
});

test('the far water is drawn before the near water', () => {
  const away = whole.cards.map(({ from }) => Math.hypot(...from));
  assert.ok(away.every((at, i) => i === 0 || at < (away[i - 1] ?? 0) + 3));
});

test('the water hides the old bridge behind it, while the lamps of the leaf and the smoke of the cars stay in front', () => {
  const [water, drops] = buildSplash(whole, BAKE_WORLD.shared, new THREE.Texture()).group.children, { lamps } = SPLASH.draws;
  assert.ok(water && drops && BRIDGE_LOOK.hanger.order < 0 && water.renderOrder > 0 && drops.renderOrder > water.renderOrder && lamps > drops.renderOrder && lamps < TYRE_SMOKE.order);
});

test('all the water has fallen before the bridge forgets its landing', () => {
  const over = Math.max(...whole.cards.map(cardOver), ...whole.drops.map(({ born, lives }) => born + lives));
  assert.ok(over < DRAWBRIDGE.spray, `${over}`);
});

test('it is drawn only while it flies, and the drops streak with the camera, also after a cut', () => {
  const show = buildSplash(whole, BAKE_WORLD.shared, new THREE.Texture()), [water, drops] = show.group.children, eye = new THREE.Vector3(0, 2, 0), seen = (): readonly (boolean | undefined)[] => [water?.visible, drops?.visible];
  assert.ok(drops instanceof THREE.Mesh && drops.material instanceof THREE.ShaderMaterial && show.group.children.length === 2);
  assert.deepEqual(seen(), [false, false]);
  show.update(null, eye, 0.02);
  assert.deepEqual(seen(), [false, false]);
  show.update(0.4, eye.clone().setZ(1), 0.02);
  assert.deepEqual(seen(), [true, true]);
  const rushing = drops.material.uniforms['uEyeSpeed']?.value;
  assert.ok(rushing instanceof THREE.Vector3 && Math.abs(rushing.z - 50) < 1e-6);
  show.update(0.42, eye.clone().setZ(900), 0.02);
  assert.ok(rushing.length() <= SPLASH.rush + 1e-6);
  show.update(DRAWBRIDGE.spray, eye, 0.02);
  assert.deepEqual(seen(), [false, false]);
});

test('its shaders take no root of a negative number and write every number as a decimal', () => {
  for (const { vertex, fragment } of Object.values(SPLASH_SHADERS)) for (const text of [vertex, fragment].map((part) => part.replaceAll('textureSize(tSpray, 0)', ''))) {
    assert.doesNotMatch(text, /pow\((?!max\()/);
    assert.doesNotMatch(text, /sqrt\((?!max\()/);
    assert.doesNotMatch(text, /NaN|undefined|e-\d/);
    assert.doesNotMatch(text, /[ (,*+/-]\d+(?![\d.]|\w)/);
  }
});
