import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HILLSIDE, HILLSIDE_GLSL } from './hillside.ts';
import type { LandNote } from './land.ts';
import { openPack } from './pack.ts';
import { SCRUB_SHEET } from './scrub-sheet.ts';

type Tone = readonly number[];
const lumaOf = ([red = 0, green = 0, blue = 0]: Tone): number => red * 0.2126 + green * 0.7152 + blue * 0.0722;
const { grove, grown, form, bare, straw, herb, air, bend, leaves, wood, quiet, bulk } = HILLSIDE;

test('the shader of a hillside is whole, writes decimals and sticks to the ground', () => {
  for (const [found] of HILLSIDE_GLSL.matchAll(/(?:smoothstep|clamp|mix|step|max|min|mod|fract|vec[234])\((?:[^()]|\([^()]*\))*\)/g)) assert.doesNotMatch(found, /(?<![\w.[])\d+(?![\w.\]])/, found);
  for (const [open, close] of [['(', ')'], ['{', '}'], ['[', ']']] as const) assert.equal(HILLSIDE_GLSL.split(open).length, HILLSIDE_GLSL.split(close).length);
  assert.doesNotMatch(HILLSIDE_GLSL, /undefined|NaN|Infinity|uTime|gl_FragCoord|cameraPosition/);
});

test('woods stand in groups far wider than a tree, more of them in gullies and on slopes that face away from the sun', () => {
  assert.ok(grove.metres.every((metres) => metres > SCRUB_SHEET.metres * 0.7) && grove.metres[0] > grove.metres[1] * 2);
  assert.ok(Math.abs(grove.shares[0] + grove.shares[1] - 1) < 1e-9 && grove.gully > 0.1 && grove.sunny[1] > 0.1);
  assert.ok(HILLSIDE_GLSL.includes(`rough - curve * ${grove.gully} - faces * ${grove.sunny[1]}`) && HILLSIDE_GLSL.includes('faces = clamp(dot(level.xz, sunWay.xz)'));
  assert.ok(grown.share[0] < 0.8 && grown.share[1] > 1 && grown.crowns[0] < grown.crowns[1]);
});

test('between the woods lies pale dry grass, ridges are warm bare rock, and a wood is darker than both', () => {
  for (const [red, green, blue] of [straw.tint, bare.tint]) assert.ok(red > green && green > blue && blue > 0.6);
  assert.ok(herb.tint[1] > herb.tint[0] && herb.tint[0] > herb.tint[2] && herb.gain < straw.gain, 'green herbs grow where it is damp');
  assert.ok(lumaOf(wood.light) < lumaOf(leaves.light) && grown.tone[1] < grown.tone[0]);
  assert.ok(form.hollow > 0.1 && form.hollow < 0.6 && form.crest > 0 && form.crest < 0.4);
});

test('large forms are read from a blurred relief, so no single stone makes a gully', () => {
  assert.equal(openPack<LandNote>(new Uint8Array(readFileSync('public/mirage/coast/land.bin')).buffer, MeshoptDecoder).note.half * 2, HILLSIDE.land);
  assert.ok(bend.blur >= 2 && bend.metres > 6 && bend.metres < 40);
  assert.equal(HILLSIDE_GLSL.match(/textureLod\(tLandNormal, /g)?.length, 4);
  assert.ok(bulk.share > 0 && bulk.share < 1);
});

test('the bank beside the road keeps its own rock and earth, the large forms come in over hundreds of metres', () => {
  const { vast } = HILLSIDE;
  assert.ok(vast[0] >= 90 && vast[1] - vast[0] > 200);
  for (const text of [`* mix(1.0, mix(${grown.share.map((share) => String(share)).join(', ')}, grove), vast)`, `* ${herb.share} * vast`, `* ${bare.share} * vast)`]) assert.ok(HILLSIDE_GLSL.includes(text), text);
});

test('each range behind is paler, bluer and quieter than the one before, and nothing changes at one distance', () => {
  const [red, green, blue] = air.tint;
  assert.ok(red < green && green < blue && lumaOf(air.tint) * air.gain > 0.95);
  for (const [from, to] of [air.from, quiet.from, HILLSIDE.from, HILLSIDE.vast, bulk.from]) assert.ok(to > from * 2);
});
