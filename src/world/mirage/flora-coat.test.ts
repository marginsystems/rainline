import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { COAT, COAT_GLSL, coatOf, coatReachOf } from './flora-coat.ts';
import { FLORA, LEAF_LIGHT, speciesNames } from './flora.ts';
import { SOFT_GLSL } from './flora-soft.ts';
import { DAY } from './sky.ts';

type Tone = readonly number[];
const LEAF: Tone = [0.92, 1, 0.59], PICTURES = { scrub: [0.202, 0.19, 0.047], lucida: [0.186, 0.203, 0.078], burchell: [0.139, 0.131, 0.061], didelta: [0.298, 0.325, 0.13] } as const, { kinds, luma, species } = COAT, lumaOf = (tone: Tone): number => tone.reduce((sum, part, i) => sum + part * (luma[i] ?? 0), 0);
const coated = (leaf: Tone, keep: number, kind: Tone, share: number): number[] => leaf.map((part, i) => (lumaOf(leaf) * (1 - keep) + part * keep) * (1 + ((kind[i] ?? 1) - 1) * share));
const paleness = (tone: Tone): number => 1 - Math.min(...tone) / Math.max(...tone);
const BUSHES = ['scrub', 'lucida', 'burchell', 'didelta'] as const, leafOf = (name: (typeof BUSHES)[number]): number[] => PICTURES[name].map((part, i) => part * (FLORA.species[name].tint[i] ?? 1));
const wearing = (name: (typeof BUSHES)[number], kind: Tone): number[] => coated(leafOf(name), species[name].keep, kind, species[name].kinds);

test('a bush is olive, sage, khaki or brown, never a bright green', () => {
  for (const name of BUSHES) for (const kind of [kinds.olive, kinds.sage, kinds.khaki, kinds.brown]) {
    const tone = wearing(name, kind), [red = 0, green = 0, blue = 0] = tone;
    assert.ok(paleness(tone) < 0.64, `${name} ${paleness(tone)}`);
    assert.ok(red > green * 0.94 && blue > green * 0.45, `${name} ${tone.map((part) => part.toFixed(2)).join()}`);
  }
});

test('no bush turns blue-green in the shade, where the light itself is blue', () => {
  for (const name of BUSHES) for (const kind of [kinds.olive, kinds.sage, kinds.khaki, kinds.brown]) {
    const [, green = 0, blue = 0] = wearing(name, kind);
    assert.ok(blue * 1.12 < green * 0.8, `${name} ${(blue / green).toFixed(2)}`);
  }
});

test('olive and sage bushes keep red below green in the leaf, so warm sun turns them golden and not grey', () => {
  const { r, g } = new THREE.Color(DAY.sunColour), { sun } = LEAF_LIGHT.bush;
  for (const name of BUSHES) for (const kind of [kinds.olive, kinds.sage]) {
    const [red = 0, green = 0] = wearing(name, kind);
    assert.ok(red < green * 1.04 && red * r * sun[0] < green * g * sun[1] * 1.2, `${name} ${(red / green).toFixed(2)}`);
  }
});

test('taking colour out keeps the brightness, so one level of detail hands over to the next in the same tone', () => {
  for (const name of speciesNames()) {
    const grey = coated(LEAF, species[name].keep, [1, 1, 1], 1);
    assert.ok(Math.abs(lumaOf(grey) - lumaOf(LEAF)) < 1e-9);
  }
});

test('plants differ in tone, and every kind of plant has its own coat', () => {
  assert.ok(COAT.plant[1] / COAT.plant[0] > 1.4 && COAT.plant[1] / COAT.plant[0] < 1.8);
  for (const name of speciesNames()) {
    const { x, y, z, w } = coatOf(name).value;
    assert.ok(x > 0.3 && x < 0.8 && y >= 0 && y <= 1 && w > z, name);
  }
});

test('inside a crown the leaves go from sunny to shaded in soft patches wider than a leaf, and the brightness stays', () => {
  const { waves, shade, sunny } = COAT.lump, mean = shade.map((part, i) => (part + (sunny[i] ?? 0)) / 2);
  assert.ok(waves.every((wave) => Math.PI / wave > 0.6), 'half a wave is more than a leaf');
  assert.ok(Math.abs(lumaOf(mean) - 1) < 0.04 && lumaOf(sunny) / lumaOf(shade) < 1.6);
  assert.ok(paleness(sunny) > 0.2 && sunny[0] > sunny[2] && shade[2] >= shade[0], 'the sunny patches are warmer');
});

test('leaves that look down are darker, those of a tree darkest, and none is black', () => {
  const { from, to, dark, deep } = COAT.under;
  assert.ok(from < 0 && to > 0 && to < 1 && dark.every((part) => part > 0.4 && part < 0.8));
  assert.ok(deep.every((part, i) => part > 0.15 && part < (dark[i] ?? 0) * 0.6));
  assert.ok(COAT_GLSL.body.includes('dot(nonPerturbedNormal,') && COAT_GLSL.body.includes(`uCoatReach.w), ${SOFT_GLSL.under}, softOn), vec3(1.0), max(`));
});

test('trees are a dull olive: more than half of the colour of their picture is gone, and neighbours differ in all four kinds', () => {
  const { umbrella, olive, cypress } = species;
  for (const { keep } of [umbrella, olive, cypress]) assert.ok(keep < 0.45);
  assert.ok(umbrella.kinds > 0.7 && umbrella.kinds < 1, 'a dry pine is brownish and not dead');
  const pine = (kind: Tone): number[] => coated([0.12, 0.135, 0.06], umbrella.keep, kind, umbrella.kinds), warmth = [kinds.olive, kinds.sage, kinds.khaki, kinds.brown].map((kind) => { const [red = 0, , blue = 0] = pine(kind); return red / blue; });
  assert.ok(Math.max(...warmth) / Math.min(...warmth) > 1.4);
});

test('the foot is darker and browner than the crown', () => {
  const [red, green, blue] = COAT.foot;
  assert.ok(red > green && green > blue && red < 0.6);
});

test('only thin outer leaves let the sun through, and what comes through is golden green, neither neon nor cream', () => {
  const { colour, from, to } = COAT.through, { r, g, b } = new THREE.Color(DAY.sunColour), [red, green, blue] = [colour[0] * r, colour[1] * g, colour[2] * b];
  assert.ok(red > green && red < green * 1.3 && blue < green * 0.5 && from > 0.35 && to <= 1);
  assert.ok(COAT_GLSL.through.includes('leafSent.y'));
});

test('blossoms come in crimson, pink, coral and blush, never violet, and green leaves and brown twigs stay as they are', () => {
  const { from, to, pink, coral, blush, pinksFrom, coralsFrom, blushesFrom } = COAT.bloom, redness = ([r = 0, g = 0, b = 0]: Tone): number => 1 - Math.max(g, b) / r;
  for (const [red, green, blue] of [pink, coral, blush]) assert.ok(red >= 1 && green < red && blue < red * 0.75);
  assert.ok(redness([0.5, 0.03, 0.06]) > to);
  for (const plain of [LEAF, [0.3, 0.2, 0.1], ...BUSHES.flatMap((name) => [kinds.olive, kinds.sage, kinds.khaki, kinds.brown].map((kind) => wearing(name, kind)))]) assert.ok(redness(plain) < from);
  assert.ok(0.3 < pinksFrom[0] && pinksFrom[1] < coralsFrom[0] && coralsFrom[1] < blushesFrom[0] && blushesFrom[1] < 0.95);
});

test('what a plant is given by lot is drawn once per plant, so it cannot flip between two pixels', () => {
  assert.ok(COAT_GLSL.vertex.includes('fract(aGrow'));
  assert.ok(!COAT_GLSL.body.includes('fract('));
});

test('its shader writes every number as a decimal and names nothing twice', () => {
  for (const glsl of [COAT_GLSL.vertex, COAT_GLSL.body, COAT_GLSL.through]) {
    assert.deepEqual(glsl.match(/(?<![\w.])\d+(?![\w.])/g), null);
    assert.ok(!/undefined|NaN/.test(glsl));
  }
  const names = [...COAT_GLSL.body.matchAll(/(?:float|vec[234]) (\w+) = /g)].map(([, name]) => name);
  assert.equal(new Set(names).size, names.length);
});

test('a tree is darker inside and lighter outside than a bush, and as bright on the whole', () => {
  const { base, gain, deep } = COAT.inner, bush = (open: number): number => base + gain * open, tree = (open: number): number => deep.base + deep.gain * open;
  assert.ok(Math.abs(tree(0.55) / bush(0.55) - 1) < 0.06);
  assert.ok(tree(0.3) < bush(0.3) * 0.9 && tree(0.9) > bush(0.9) * 1.1);
  for (const name of speciesNames()) assert.equal(coatReachOf(name).value.w > 0, FLORA.species[name].reach[3] >= 1000 && name !== 'pot', name);
});
