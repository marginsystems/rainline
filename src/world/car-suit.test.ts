import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createBayUniforms } from './car-bay.ts';
import { BARE, bounceLine, coatFragment, coatVertex, SPINNING, TUCK, type Dressing } from './car-coat.ts';
import { CAR_LOOK } from './car-model.ts';
import { createPaintShop } from './car-paint.ts';
import { CARBON, LENS, ROAD_LIGHT, UNDERTRAY } from './car-rear.ts';
import { glsl } from './car-seams.ts';
import { carSuits, suit, type CarSuits, type Suit } from './car-suit.ts';
import { stradaWardrobe } from './car-wardrobe.ts';
import { deeper, DRY, worn } from './car-wear.ts';
import { racePaint, stradaLacquer } from './race-paint.ts';
import { UNHARMED, wearFragment, wearKind, wearVertex } from './rival-damage.ts';
import { dressingsFor, rivalPaint, styleOf, WELL } from './rival-finish.ts';
import { FLEET } from './rival-fleet.ts';
import { createWheelSpin, drilled, spunDisc, spunSpokes, SPOKES } from './wheel-spin.ts';

const { vertexShader, fragmentShader } = THREE.ShaderLib.physical, { dressing: paint } = createPaintShop(new THREE.Texture()), map = new THREE.Texture();
const LAMPS = ['Headlight', 'Taillight', 'BrakeLens', 'TailCore', 'ReverseLight'], SHELLS = ['Shell', 'Trim', 'Slat', 'TipHousing', ...LAMPS, 'Accent', 'Undertray', 'Bumper'];
const OWN = {
  lacquer: { names: [...SHELLS, 'Graphite'], look: { clearcoat: 1, map } },
  raw: { names: ['Chrome', 'Caliper', 'Soot', 'BrakeRotor', 'PanelGap'], look: { clearcoat: 0, map } },
  clear: { names: ['EngineGlass', 'Glass', 'Optic'], look: { clearcoat: 1, map, transparent: true } },
  tyre: { names: ['Tyre'], look: { clearcoat: 0, map } },
} as const;
const THEIRS = {
  lacquer: { names: SHELLS, look: { clearcoat: 1, map } },
  raw: { names: ['PanelGap', 'Soot', 'BrakeRotor'], look: { clearcoat: 0, map } },
  clear: { names: ['Glass', 'EngineGlass', 'Optic'], look: { clearcoat: 1, map, transparent: true } },
  tyre: { names: ['Tyre'], look: { clearcoat: 0, map } },
  bare: { names: ['TipMetal', 'Petal', 'Lip', 'BrakeRotor'], look: { clearcoat: 0 } },
  cover: { names: ['Graphite', 'Caliper'], look: { clearcoat: 1 } },
  wheel: { names: ['Rim'], look: { clearcoat: 0, transparent: true } },
} as const;

interface Cut {
  readonly group: string;
  readonly car: string;
  readonly name: string;
  readonly plain: Dressing;
  readonly dressing: Dressing;
  readonly made: Suit;
}

const wardrobe = stradaWardrobe(paint, { value: 0 }, createBayUniforms(), CAR_LOOK);
const suitsOf = (id: string): CarSuits['suit'] => carSuits(paint, racePaint(paint, stradaLacquer(paint, DRY, CAR_LOOK), rivalPaint(paint, styleOf(id)), true), worn(BARE, DRY, CAR_LOOK.dusty.blacks)).suit;
const lines = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter(Boolean);
const text = ({ uniforms: _, ...rest }: Dressing): string => JSON.stringify(rest);
const namesIn = (source: string): string[] => [...source.matchAll(/^\s*uniform \w+ (\w+)/gm)].map(([, name = '']) => name);
const numbersOf = ({ uniforms }: Dressing): { suit: number[]; look: number[] } => ({ suit: uniforms['uSuit']?.value.toArray(), look: uniforms['uSuitLook']?.value });

function cuts(car: string, groups: Readonly<Record<string, { readonly names: readonly string[]; readonly look: THREE.MeshPhysicalMaterialParameters }>>, pick: (name: string) => Dressing, suits: (material: THREE.MeshStandardMaterial) => Suit | null, finish: (base: Dressing) => readonly Dressing[]): Cut[] {
  return Object.entries(groups).flatMap(([group, { names, look }]) => names.flatMap((name) => {
    const made = suits(new THREE.MeshPhysicalMaterial({ name, ...look }));
    assert.ok(made, name);
    return (group === 'wheel' ? finish(pick(name)) : [pick(name)]).map((plain) => ({ group, car, name, plain, dressing: made.cut(plain), made }));
  }));
}

const turning = (base: Dressing): readonly Dressing[] => [base, spunSpokes(base, createWheelSpin(), SPOKES['ostro-front']), spunDisc(base, createWheelSpin(), SPOKES['ostro-front'])];
const strada = cuts('strada', OWN, wardrobe.dressing, wardrobe.suit, (base) => [base]), rivals = FLEET.flatMap(({ id }) => cuts(id, THEIRS, dressingsFor(styleOf(id), paint), suitsOf(id), turning)), all = [...strada, ...rivals];

test('the small parts of our car and of every rival share seven texts', () => {
  const groups = new Set(all.map(({ group }) => group));
  assert.equal(groups.size, 7);
  for (const group of groups) assert.equal(new Set(all.filter((part) => part.group === group).map(({ dressing }) => text(dressing))).size, 1, group);
  assert.equal(new Set(all.map(({ dressing }) => dressing.key)).size, groups.size);
  for (const group of Object.keys(OWN)) assert.deepEqual([strada, rivals].map((parts) => parts.some((part) => part.group === group)), [true, true], group);
});

test('what has a look of its own keeps its own text', () => {
  for (const name of ['Paint', 'Bay', 'BayGlass']) {
    const plain = wardrobe.dressing(name);
    assert.equal(wardrobe.suit(new THREE.MeshPhysicalMaterial({ name, clearcoat: 1, map }))?.cut(plain), plain, name);
  }
  assert.equal(wardrobe.suit(new THREE.MeshPhysicalMaterial({ name: 'Rim', map })), null);
  assert.equal(wardrobe.suit(new THREE.MeshPhysicalMaterial({ vertexColors: true })), null);
  assert.equal(wardrobe.suit(new THREE.MeshStandardMaterial()), null);
  const spokes = spunSpokes(BARE, createWheelSpin(), SPOKES.strada);
  assert.equal(wardrobe.suit(new THREE.MeshPhysicalMaterial({ name: 'Titanium', clearcoat: 1, map }))?.cut(spokes), spokes);
});

test('a suit does to a part exactly what the part\'s own text does, line by line', () => {
  for (const { car, name, plain: { surface, finish = '', settled = '', parts = [], dark = 1, bounce = 0 }, made } of all) {
    const looks = parts.filter((part) => part !== SPINNING).map((part) => made.looks.find((look) => look.parts?.includes(part)) ?? BARE);
    assert.deepEqual(lines(surface), [...looks.flatMap((look) => lines(look.surface)), ...(dark === 1 ? [] : [`diffuseColor.rgb *= ${glsl(dark)};`]), ...(bounce === 0 ? [] : [bounceLine(glsl(bounce), parts.includes(SPINNING))])], `${car} ${name}`);
    assert.equal(settled, looks.map((look) => look.settled ?? '').join(''), `${car} ${name}`);
    assert.deepEqual(lines(finish), looks.flatMap((look) => lines(look.finish ?? '')), `${car} ${name}`);
    assert.deepEqual(looks.map((look) => made.looks.indexOf(look)), looks.map((look) => made.looks.indexOf(look)).sort(), `${car} ${name}`);
  }
});

test('the numbers of a part travel in its uniforms: road light, lamp glow, shade from the body and depth of colour', () => {
  const { wing, undertray } = CAR_LOOK.carbon, wanted: Readonly<Record<string, readonly [number, number, number, number]>> = {
    Shell: [0, 1, 0, 1], Trim: [5, 1, 0, 1], Headlight: [0, 0, 0, 1], Slat: [3, 0, TUCK.behind, 1], TipHousing: [1, 0, TUCK.under, 1], Accent: [2, 1, 0, wing], Undertray: [8, 0, TUCK.under, undertray], Bumper: [8, 0, 0, 1], Graphite: [4, 1, 0, 1], EngineGlass: [0, 1, 0, 1], Optic: [0, 0, 0, 1], Tyre: [0.5, 1, 0, 1],
  };
  const own = (name: string): { suit: number[]; look: number[] } => {
    const part = strada.find((cut) => cut.name === name);
    assert.ok(part, name);
    return numbersOf(part.dressing);
  };
  for (const [name, numbers] of Object.entries(wanted)) {
    assert.deepEqual(own(name).suit, [...numbers], name);
    assert.equal(numbers[0], ROAD_LIGHT[name] ?? 0, name);
  }
  assert.deepEqual(['Shell', 'Accent', 'Taillight', 'Bumper', 'Graphite'].map((name) => own(name).look), [[0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0], [0, 1, 0, 0, 0, 0], [0, 0, 1, 1, 0, 0], [0, 0, 0, 1, 0, 0]]);
  assert.deepEqual([own('Tyre').look, own('BrakeRotor').look], [[0, 1], [0, 1, 0]]);
});

test('every part brings every number its text reads, the damage it can take included, and no name comes twice', () => {
  for (const { car, name, dressing } of all) {
    const { wears } = dressing, dressed = coatFragment(fragmentShader, dressing), source = wears ? wearFragment(dressed, ...wears) : dressed, names = namesIn(source);
    assert.equal(new Set(names).size, names.length, `${car} ${name}`);
    for (const own of namesIn(dressing.declare)) assert.ok(own in dressing.uniforms || own === 'normalMatrix', `${car} ${name} ${own}`);
    for (const [open, shut] of [['{', '}'], ['(', ')']] as const) assert.equal(source.split(open).length, source.split(shut).length, `${car} ${name} ${open}`);
    assert.doesNotMatch(source, /undefined|NaN|\[object/);
    const vertex = coatVertex(vertexShader, dressing.vertex), varyings = [...source.matchAll(/^\s*varying \w+ (\w+);/gm)].map(([, own = '']) => own), sent = [...(wears ? wearVertex(vertex) : vertex).matchAll(/^\s*varying \w+ (\w+);/gm)].map(([, own = '']) => own);
    assert.deepEqual([new Set(varyings).size, new Set(sent).size], [varyings.length, sent.length], `${car} ${name}`);
    for (const own of varyings.filter((own) => /^v(Rest|Lift|Spun|Torn|Shade|Ahead)/.test(own))) assert.ok(sent.includes(own), `${car} ${name} ${own}`);
  }
});

test('a rival\'s part finds its own kind of damage in the text, and our car, which breaks another way, brings numbers that switch it off', () => {
  for (const { car, name, group, dressing: { wears = [] } } of rivals) assert.equal(wears.includes(wearKind(name)), group !== 'tyre' && group !== 'wheel', `${car} ${name}`);
  assert.equal(UNHARMED.uHarmed.value, 0);
  const declared = namesIn(wearFragment(wearVertex(coatVertex(vertexShader)).concat(coatFragment(fragmentShader, BARE)), 'plain')).filter((name) => /^u(Harmed|Dent|Hanging|CarEnds|CarWheels|Rattle|Broken)/.test(name));
  assert.ok(declared.length >= Object.keys(UNHARMED).length);
  for (const name of declared) assert.ok(name in UNHARMED, name);
});

test('only the cover of the silver car reads its lettering, and all covers carry the same sheet', () => {
  const covers = rivals.filter(({ group }) => group === 'cover'), read = covers.filter(({ dressing }) => (numbersOf(dressing).look[0] ?? 0) > 0);
  assert.deepEqual(read.map(({ car, name }) => [car, name]), [['ponente', 'Graphite']]);
  assert.ok(read.every(({ dressing }) => dressing.uniforms['uMarks']?.value > 0));
  for (const { dressing } of covers) assert.equal(dressing.uniforms['tMarks'], paint.uniforms['tMarks']);
});

test('each brake disc and each wheel turns with its own speed, also in the shared text', () => {
  const [left, right] = [createWheelSpin(), createWheelSpin()], brake = strada.find(({ name }) => name === 'BrakeRotor'), rim = suitsOf('ponente')(new THREE.MeshPhysicalMaterial({ name: 'Rim' }));
  assert.ok(brake && rim);
  assert.deepEqual([left, right].map((spin) => brake.made.cut(drilled(brake.plain, spin)).uniforms['uSpun'] === spin.uSpun), [true, true]);
  assert.deepEqual(numbersOf(brake.made.cut(drilled(brake.plain, left))).look, [0, 1, 1]);
  const { open: [from, to], lip, arms } = SPOKES['ponente-rear'], spokes = rim.cut(spunSpokes(WELL, left, SPOKES['ponente-rear'])), haze = rim.cut(spunDisc(WELL, right, SPOKES['ponente-rear']));
  assert.deepEqual([spokes, haze].map((dressing) => numbersOf(dressing).look), [[0, 1, 1, 0], [1, 1, 0, 1]]);
  assert.deepEqual([spokes.uniforms['uSpun'] === left.uSpun, haze.uniforms['uSpun'] === right.uSpun], [true, true]);
  assert.deepEqual([spokes.uniforms['uSpunOpen']?.value.toArray(), haze.uniforms['uSpunMake']?.value.toArray()], [[from, to, lip], [arms, lip]]);
});

test('a finish the suit does not know, or one with other numbers in its text, is left alone', () => {
  const plain = suit('plain', [LENS, worn(BARE, DRY, 0.5)]), dusty = worn(BARE, DRY, 0.25), open = suit('open', [CARBON], { tucks: false });
  assert.equal(plain.cut(CARBON), CARBON);
  assert.equal(plain.cut(dusty), dusty);
  assert.equal(open.cut(UNDERTRAY), UNDERTRAY);
  assert.notEqual(plain.cut(deeper(LENS, 0.5)).key, LENS.key);
});
