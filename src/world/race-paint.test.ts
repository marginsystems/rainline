import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createBayUniforms } from './car-bay.ts';
import { BARE, coatFragment, SPILL, type Dressing } from './car-coat.ts';
import { CAR_LOOK } from './car-model.ts';
import { createPaintShop } from './car-paint.ts';
import { SEAM_FIND, SEAM_ROOM } from './car-seams.ts';
import { carSuits, suit } from './car-suit.ts';
import { stradaWardrobe } from './car-wardrobe.ts';
import { DRY, worn } from './car-wear.ts';
import { pieces } from './mirage/finish-kin.ts';
import { lacquered, RACED, racePaint, stradaLacquer } from './race-paint.ts';
import { wearFragment } from './rival-damage.ts';
import { RIVAL_FINISH, rivalPaint, styleOf } from './rival-finish.ts';
import { FLEET } from './rival-fleet.ts';

const { fragmentShader } = THREE.ShaderLib.physical, { dressing: paint } = createPaintShop(new THREE.Texture()), rain = { value: 0.5 };
const wardrobe = stradaWardrobe(paint, rain, createBayUniforms(), CAR_LOOK), strada = wardrobe.dressing('Paint'), wet = stradaLacquer(paint, rain, CAR_LOOK);
const rivals = FLEET.map(({ id }) => {
  const alone = rivalPaint(paint, styleOf(id));
  return { id, alone, raced: carSuits(paint, racePaint(paint, stradaLacquer(paint, DRY, CAR_LOOK), alone, true), worn(BARE, DRY, CAR_LOOK.dusty.blacks)).paint };
});
const text = ({ uniforms: _, ...rest }: Dressing): string => JSON.stringify(rest);
const namesIn = (source: string): string[] => [...source.matchAll(/^\s*uniform \w+ (\w+)/gm)].map(([, name = '']) => name);

test('our car and all rivals are painted by one text, and a number says whose it is', () => {
  assert.equal(new Set([strada, ...rivals.map(({ raced }) => raced)].map(text)).size, 1);
  assert.equal(strada.uniforms['uRaced']?.value, RACED.strada);
  for (const { id, raced } of rivals) assert.equal(raced.uniforms['uRaced']?.value, RACED.rival, id);
});

test('each car brings its own cuts, colours and rain to the shared paint', () => {
  for (const [name, { value }] of Object.entries(wet.uniforms)) assert.deepEqual(strada.uniforms[name]?.value, value, name);
  for (const [name, uniform] of Object.entries(paint.uniforms)) assert.equal(strada.uniforms[name], uniform, name);
  assert.equal(strada.uniforms['uCarWet'], rain);
  for (const { id, alone, raced } of rivals) {
    for (const [name, uniform] of Object.entries(alone.uniforms)) assert.equal(raced.uniforms[name], uniform, `${id} ${name}`);
    assert.equal(raced.uniforms['uCarWet'], DRY, id);
    assert.equal(raced.uniforms['uSeams']?.value.length, SEAM_ROOM, id);
  }
  assert.ok(RIVAL_FINISH.seams.most <= SEAM_ROOM && DRY.value === 0);
});

test('every line of either paint stands in the shared text, and the nearest cut is looked for once', () => {
  const lines = (source: string): string[] => source.split('\n').map((line) => line.trim()).filter(Boolean), shared = new Set([...pieces(strada.declare), ...lines(`${strada.surface}\n${strada.settled ?? ''}`)]);
  for (const { declare, surface, settled = '' } of [wet, ...rivals.map(({ alone }) => alone)]) for (const line of [...pieces(declare), ...lines(`${surface}\n${settled}`)]) assert.ok(shared.has(line), line);
  assert.equal(strada.surface.split(SEAM_FIND).length, 2);
  assert.equal(strada.surface.split('seamNear(').length, 2);
});

test('the shared paint fits the current shader, brings no name twice and every number it reads', () => {
  const source = wearFragment(coatFragment(fragmentShader, strada), ...(strada.wears ?? [])), names = namesIn(source);
  assert.equal(new Set(names).size, names.length, names.filter((name, i) => names.indexOf(name) !== i).join(', '));
  for (const dressing of [strada, ...rivals.map(({ raced }) => raced)]) {
    for (const name of namesIn(dressing.declare)) assert.ok(name in dressing.uniforms || name === 'normalMatrix', name);
    for (const name of Object.keys(dressing.uniforms)) assert.ok(names.includes(name), name);
  }
  for (const [open, shut] of [['{', '}'], ['(', ')']] as const) assert.equal(source.split(open).length, source.split(shut).length, open);
});

test('the small lacquered parts wear the text of the paint, and a number keeps the paint off them', () => {
  const part = wardrobe.suit(new THREE.MeshPhysicalMaterial({ name: 'BrakeLens', clearcoat: 1, map: new THREE.Texture() }))?.cut(wardrobe.dressing('BrakeLens')), surface = strada.surface.split('\n');
  assert.ok(part);
  assert.equal(text(part), text(strada));
  assert.equal(part.uniforms['uRaced']?.value, RACED.part);
  assert.deepEqual(Object.keys(strada.uniforms).filter((name) => !(name in part.uniforms)), []);
  assert.equal(surface[0], 'if (uRaced < 1.5) {');
  assert.ok(surface.indexOf(SEAM_FIND) > 0 && surface.indexOf('} else {', surface.indexOf(SPILL)) < surface.findIndex((line) => line.includes('uSuitLook')));
  assert.ok(RACED.strada < RACED.rival && RACED.rival < 1.5 && RACED.part > 1.5);
});

test('what the paint and the parts work out for themselves is never read after their own half of the text', () => {
  const made = [...strada.surface.matchAll(/\b(?:float|int|vec[234])\s+(\w+)/g)].map(([, name = '']) => name);
  assert.ok(made.length > 20);
  for (const name of new Set(made)) assert.doesNotMatch(strada.settled ?? '', new RegExp(`\\b${name}\\b`), name);
});

test('small parts that settle their lacquer another way than the paint are refused', () => {
  assert.throws(() => lacquered(paint, suit('dusty', [worn(BARE, DRY, 1)])), /does not settle its lacquer/);
});

test('a paint that looks for its cuts another way is refused', () => {
  assert.throws(() => racePaint(paint, BARE, wet, false), /does not look for its nearest cut the shared way/);
});
