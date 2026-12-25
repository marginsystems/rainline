import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COAT } from './flora-coat.ts';
import { WILD, WILD_GLSL, type WildName, type WildPart } from './flora-wild.ts';
import { FLORA } from './flora.ts';

const NAMES: readonly WildName[] = ['vine', 'flowers'], PARTS: readonly WildPart[] = ['leaf', 'wood'], WHOLE_NUMBER = /(?<![\w.])\d+(?![\w.\]])/g;
const inSpan = ([from, to]: readonly [number, number]): boolean => from < to;

test('a plant and its shadow take the same shape, because both run the same lines', () => {
  for (const name of NAMES) assert.equal(WILD_GLSL[name].body('leaf', true), WILD_GLSL[name].body('leaf', false));
  assert.ok(WILD_GLSL.vine.body('wood', true).startsWith(WILD_GLSL.vine.body('wood', false)));
});

test('the shader text holds no whole numbers, which a browser refuses beside a decimal', () => {
  for (const name of NAMES) {
    const { declare, body, cut, tone, lit } = WILD_GLSL[name];
    for (const text of [declare, cut, tone, lit, ...PARTS.map((part) => body(part, true))]) assert.deepEqual(text.match(WHOLE_NUMBER), null, text);
  }
});

test('what makes one plant differ from the next comes from its place, never from the time or the draw order', () => {
  for (const name of NAMES) for (const part of PARTS) {
    const text = WILD_GLSL[name].body(part, true);
    assert.ok(text.includes('instanceMatrix[3].xyz'));
    assert.doesNotMatch(text, /uTime|gl_InstanceID|gl_VertexID|cameraPosition/);
  }
});

test('gaps and posts are gone before they are finer than a pixel', () => {
  const pixelAt = (metres: number): number => 2 * metres * Math.tan(Math.PI / 6) / 1080, { vine, flowers } = WILD;
  for (const { cell, far } of [vine.hole, flowers.hole]) {
    assert.ok(inSpan(far));
    assert.ok(cell > pixelAt(far[1]));
  }
  assert.ok(inSpan(vine.post.far) && vine.post.far[1] < FLORA.species.vine.reach[3]);
});

test('vines differ in height and width, and none grows taller than it was planted', () => {
  const { tall, wide, spread, shares } = WILD.vine;
  assert.ok(inSpan(tall) && inSpan(wide) && inSpan(spread));
  assert.ok(tall[1] <= 1);
  assert.ok(Math.abs(shares.reduce((sum, share) => sum + share, 0) - 1) < 1e-9);
});

test('a vine is yellow green in weak and in strong growth, never white', () => {
  const PICTURE = [0.148, 0.203, 0.032] as const, { tone, dry } = WILD.vine, { keep } = COAT.species.vine, { luma } = COAT, grey = (leaf: readonly number[]): number => leaf.reduce((sum, part, i) => sum + part * (luma[i] ?? 0), 0);
  for (const grown of [tone.dark, tone.light]) for (const dried of [0, dry.most]) {
    const leaf = PICTURE.map((part, i) => part * (FLORA.species.vine.tint[i] ?? 1) * (grown[i] ?? 1)), turned = leaf.map((part, i) => part + (grey(leaf) * (dry.colour[i] ?? 1) - part) * dried);
    const [red = 0, green = 0, blue = 0] = turned.map((part) => grey(turned) * (1 - keep) + part * keep);
    assert.ok(red > green * 0.85 && red < green * 1.04 && blue < green * 0.65, [red, green, blue].map((part) => part.toFixed(3)).join());
  }
});

test('some wall flowers are missing, some are small and most are whole', () => {
  const { missing, small, sizes } = WILD.flowers;
  assert.ok(missing > 0.1 && missing < 0.35 && small > missing && small < 0.7);
  assert.ok(sizes.small[1] < sizes.full[0]);
});

test('the petals run from wine red to a dusty magenta, never purple, and no two bushes are equally bright', () => {
  const { deep, wine, dim, bright } = WILD.flowers.petals;
  for (const [red, green, blue] of [deep, wine]) assert.ok(blue < red * 0.5 && green > red * 0.1 && green < blue, [red, green, blue].join());
  assert.ok(bright > dim * 1.8 && bright < 0.8);
});
