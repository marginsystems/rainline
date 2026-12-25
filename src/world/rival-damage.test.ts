import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { freshHarm, HARM, hurt, mendHarm } from '../../sim/mirage/rival-harm.ts';
import { carHull } from '../../sim/world/car-hull.ts';
import { BARE, coat, coatFragment, coatVertex, createCoatUniforms } from './car-coat.ts';
import { createWear, WEAR, wear, wearFragment, wearKind, wearVertex, type WearKind } from './rival-damage.ts';

const { vertexShader, fragmentShader } = THREE.ShaderLib.physical, FRAME = 1 / 60, hull = carHull('strada');
const HUBS = { front: [0.896, 0.35, 1.325], rear: [0.929, 0.36, -1.325] } as const;
const KINDS: readonly WearKind[] = ['paint', 'plain', 'glass', 'lamp'];
const BLOW = { x: 0.75, z: -1.9, nx: -0.5, nz: 0.85, force: 11, sliding: 4 };

const count = (source: string, mark: string): number => source.split(mark).length - 1;

test('the damage finds every place it needs in the coated car shader, and leaves it closed and declared', () => {
  const vertex = wearVertex(coatVertex(vertexShader));
  assert.match(vertex, /if \(uHarmed > 0\.5\) harmShift = harmPush\(aRest, objectNormal\);/);
  assert.match(vertex, /transformed \+= harmShift;/);
  assert.match(vertex, /vRestNormal = objectNormal;/);
  assert.ok(vertex.indexOf('attribute vec3 aRest') < vertex.indexOf('harmPush(aRest'));
  for (const kind of KINDS) {
    const source = wearFragment(coatFragment(fragmentShader, BARE), kind);
    for (const [open, shut] of [['{', '}'], ['(', ')'], ['[', ']']] as const) assert.equal(count(source, open), count(source, shut), `${kind} ${open}`);
    assert.equal(count(source, `uDentAt[${HARM.slots}]`), 1);
    assert.ok(source.indexOf('float harmBare') < source.indexOf('material.clearcoat *= 1.0 - harmBare'), kind);
    assert.doesNotMatch(source, /undefined|NaN|\[object/);
  }
  assert.equal(count(vertex, '{'), count(vertex, '}'));
  assert.equal(count(vertex, '('), count(vertex, ')'));
});

test('a shader without the coat is refused instead of drawn wrong', () => {
  assert.throws(() => wearVertex(vertexShader), /has no vRestNormal/);
  assert.throws(() => wearFragment('void main() {}', 'paint'), /has no/);
});

test('paint, glass and lamps wear in their own way, everything else like plastic', () => {
  assert.deepEqual(['Paint', 'EngineGlass', 'Taillight', 'Headlight', 'Trim', 'Undertray'].map(wearKind), ['paint', 'glass', 'lamp', 'lamp', 'plain', 'plain']);
});

test('a hard hit leaves scratches in grey primer, never one bare patch', () => {
  const { scuff, streaks, primer } = WEAR, usual = 0.5;
  assert.ok(Math.abs(streaks.share.reduce((sum, part) => sum + part, 0) - 1) < 1e-9);
  assert.ok(scuff.gain - 1 + usual <= scuff.primer[0] && scuff.gain - 1 + usual * 1.5 > scuff.metal[1]);
  assert.ok(scuff.merge > scuff.primer[1] && primer.every((shade) => shade < 0.25));
});

test('a worn material keeps the coat below it and says so in its cache key', () => {
  const material = new THREE.MeshPhysicalMaterial(), { uniforms } = createWear(hull, HUBS), shader = { uniforms: {}, vertexShader, fragmentShader };
  coat(material, createCoatUniforms(), BARE);
  wear(material, uniforms, 'paint');
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.match(material.customProgramCacheKey(), /coat-bare\|wear-paint$/);
  assert.ok('uCarNight' in shader.uniforms && 'uDentAt' in shader.uniforms && 'uRattle' in shader.uniforms);
  assert.match(shader.vertexShader, /harmPush/);
});

test('parts that wear in different ways can share one text, and each one says which way is its own', () => {
  const source = wearFragment(coatFragment(fragmentShader, BARE), 'plain', 'lamp'), alone = KINDS.map((kind) => wearFragment(coatFragment(fragmentShader, BARE), kind));
  assert.ok(alone.every((text) => !text.includes('uWearKind')) && source.includes('uniform float uWearKind;'));
  const pick = source.indexOf('if (uWearKind < 0.5) {'), other = source.indexOf('} else {', pick), harmed = source.indexOf('if (uHarmed > 0.5) {');
  assert.ok(harmed > 0 && pick > harmed && source.slice(pick, other).includes('harmMetal') && source.slice(other).includes('harmDead') && !source.slice(pick, other).includes('harmDead'));
  const { uniforms } = createWear(hull, HUBS), worn = (kind: WearKind, among: readonly WearKind[]): readonly unknown[] => {
    const material = new THREE.MeshPhysicalMaterial(), shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string } = { uniforms: {}, vertexShader, fragmentShader };
    coat(material, createCoatUniforms(), BARE);
    wear(material, uniforms, kind, among);
    Reflect.apply(material.onBeforeCompile, material, [shader, null]);
    return [material.customProgramCacheKey(), shader.uniforms['uWearKind']?.value, shader.uniforms['uWearShare']?.value.toArray()];
  };
  const [plain, lamp] = (['plain', 'lamp'] as const).map((kind) => worn(kind, ['plain', 'lamp']));
  assert.deepEqual([plain?.[1], lamp?.[1]], [0, 1]);
  assert.equal(plain?.[0], lamp?.[0]);
  const all: readonly WearKind[] = ['paint', 'plain', 'lamp'], whole = wearFragment(coatFragment(fragmentShader, BARE), ...all);
  assert.deepEqual([count(whole, 'float harmStreaks = '), count(whole, 'float harmDead = ')], [1, 1]);
  assert.deepEqual(all.map((kind) => worn(kind, all)[1]), [0, 0, 1]);
  assert.deepEqual([worn('paint', all)[2], worn('plain', all)[2], worn('plain', ['plain'])[2]], [WEAR.share.paint, WEAR.share.plain, WEAR.share.plain].map((share) => [...share]));
});

test('damage grows over a few frames, never in one, and stays until the car is mended', () => {
  const harm = freshHarm(), worn = createWear(hull, HUBS), { uDentAt, uBroken, uHanging, uHarmed } = worn.uniforms, state = (): readonly number[] => [uDentAt.value[0]?.w ?? 0, uBroken.value.z, uHanging.value.y];
  worn.follow(harm, 0, FRAME, true);
  assert.equal(uHarmed.value, 0);
  hurt(harm, hull, BLOW);
  const goal = [harm.dents[0]?.depth ?? 0, harm.lamps[2], harm.bumper.rear];
  let before = state();
  for (let i = 0; i < 40; i++) {
    worn.follow(harm, 40, FRAME, false);
    const now = state();
    now.forEach((value, k) => assert.ok(value >= (before[k] ?? 0) - 1e-9 && value - (before[k] ?? 0) < (goal[k] ?? 0) * 0.4, `${k}: ${before[k]} jumps to ${value}`));
    before = now;
  }
  before.forEach((value, k) => assert.ok(Math.abs(value - (goal[k] ?? 0)) < 0.001, `${k}: ${value}`));
  assert.ok(uHarmed.value > 0 && worn.dark.rear > 0.4 && worn.dark.front === 0);
  mendHarm(harm);
  worn.follow(harm, 0, 0, true);
  assert.deepEqual([...state(), uHarmed.value, worn.dark.rear], [0, 0, 0, 0, 0]);
});

test('a new dent that takes the place of an old one waits until the old one is gone, and never slides over the panel', () => {
  const harm = freshHarm(), worn = createWear(hull, HUBS), { uDentAt, uDentWay } = worn.uniforms, spot = uDentAt.value[0], line = uDentWay.value[0];
  assert.ok(spot && line);
  hurt(harm, hull, BLOW);
  for (let i = 0; i < 60; i++) worn.follow(harm, 40, FRAME, false);
  assert.ok(spot.w > 0.05 && line.z > 0.2);
  mendHarm(harm);
  hurt(harm, hull, { x: -0.9, z: 1.2, nx: 1, nz: 0, force: 9, sliding: 0 });
  let moved = 0;
  for (let i = 0; i < 90; i++) {
    const { x, y, w } = spot, scuff = line.z;
    worn.follow(harm, 40, FRAME, false);
    if (Math.hypot(spot.x - x, spot.y - y) < 1e-6) continue;
    moved++;
    assert.ok(w === 0 && scuff === 0, `moved while ${w} deep and ${scuff} worn`);
  }
  assert.ok(moved === 1 && spot.x === -0.9 && Math.abs(spot.w - (harm.dents[0]?.depth ?? 0)) < 0.001, `${moved} moves, ${spot.w}`);
});
