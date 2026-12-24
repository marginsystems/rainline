import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { carHull } from '../../sim/world/car-hull.ts';
import { BARE, COAT, coatFragment, coatVertex, createCoatUniforms } from './car-coat.ts';
import { createPaintShop } from './car-paint.ts';
import { openPack } from './mirage/pack.ts';
import { coatsFor, dressingsFor, lacquer, LIGHT_BAR, PANE, RIVAL_FINISH, rivalPaint, styleOf, WELL, type RivalCut } from './rival-finish.ts';
import { FLEET } from './rival-fleet.ts';
import { RIVAL_PACK, type RivalNote } from './rival-pack.ts';

const { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
const GAPS = { dark: 0.45, near: 0.03, step: 0.02, ribbon: 0.004 } as const;

async function openCar(file: string) {
  await MeshoptDecoder.ready;
  const raw = readFileSync(`public/${file}`);
  return openPack<RivalNote>(Uint8Array.from(raw[0] === 0x1f ? gunzipSync(raw) : raw).buffer, MeshoptDecoder);
}

test('every rival on the grid shows its surroundings in its lacquer, and an unknown car keeps the usual one', () => {
  for (const { id } of FLEET) {
    const { gloss, lamp, pane } = styleOf(id);
    assert.ok(gloss.face > COAT.gloss.face && gloss.spill < 1, id);
    assert.ok(lamp > 0.5 && lamp < 1 && pane > 0.3 && pane < 0.76, id);
  }
  assert.ok(styleOf('ponente').gloss.graze > COAT.gloss.graze);
  const usual = styleOf('strada');
  assert.deepEqual([usual.gloss, usual.lamp, usual.side.length, usual.top.length], [COAT.gloss, 1, 0, 0]);
});

test('from behind, where the roof mirrors the bright sky, red stays red and green stays green', () => {
  for (const id of ['libeccio', 'ostro']) {
    const { gloss, parts } = styleOf(id);
    assert.ok(gloss.graze < COAT.gloss.graze && gloss.blaze === 0 && (parts['Paint']?.under ?? 1) < 0.2, id);
  }
});

test('the white car is pearl: cooler along its outline and under the warm lamps, and the coloured cars keep their colour', () => {
  const { edge, night } = styleOf('ponente').pearl;
  for (const [red, green, blue] of [edge, night]) assert.ok(red < green && green < blue && blue / red < 1.6);
  for (const id of ['libeccio', 'ostro', 'strada']) assert.deepEqual(styleOf(id).pearl, { edge: [1, 1, 1], night: [1, 1, 1] }, id);
  const { uniforms } = dressingsFor(styleOf('ponente'), BARE)('Paint');
  assert.deepEqual([uniforms['uPearlEdge']?.value.toArray(), uniforms['uPearlNight']?.value.toArray()], [[...edge], [...night]]);
});

test('the lid of the white car stays black and its windows stay glass, and both share all other light with the car', () => {
  const style = styleOf('ponente'), coats = createCoatUniforms(undefined, style.gloss), pick = coatsFor(coats, style), lid = pick('Graphite'), glass = pick('Glass'), { x: face, y: graze, z: blaze, w: spill } = lid.uCarGloss.value;
  assert.equal(pick('Paint'), coats);
  assert.ok(face < style.gloss.face / 2 && graze <= COAT.gloss.graze);
  assert.deepEqual([blaze, spill], [0, style.gloss.spill]);
  assert.ok(glass.uCarGloss.value.x < style.gloss.face / 2 && glass.uCarGloss.value.z < style.gloss.blaze / 4);
  for (const name of ['uCarNight', 'uCarBrake', 'uCarTravel', 'uCarLampFrom', 'uCarLampTo'] as const) for (const part of [lid, glass]) assert.equal(part[name], coats[name], name);
});

const along = (lines: readonly RivalCut[]): [number, number][] => lines.flatMap((line) => line.slice(1).flatMap((to, i) => {
  const from = line[i] ?? to, count = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / GAPS.step);
  return Array.from({ length: count + 1 }, (_, k): [number, number] => [from[0] + (to[0] - from[0]) * k / count, from[1] + (to[1] - from[1]) * k / count]);
}));

test('the drawn cuts stay on the car, and those round the doors run along the gaps of the model', async () => {
  for (const { id, file } of FLEET) {
    const { side, top } = styleOf(id), { front, rear, halfWidth, tall } = carHull(id);
    for (const [z, y] of along(side)) assert.ok(z < front && z > rear && y > 0.1 && y < tall, `${id} ${z} ${y}`);
    for (const [x, z] of along(top)) assert.ok(x > -GAPS.step && x < halfWidth && z < front && z > rear, `${id} ${x} ${z}`);
    if (id !== 'ponente') continue;
    const pack = await openCar(file), dark: [number, number][] = [];
    for (const { name, material } of pack.note.pieces) {
      if (material !== 'Paint') continue;
      const place = pack.part(`${name}-place`);
      for (let i = 0; i < place.length; i += 4) if ((place[i + 3] ?? 0) / 32767 < GAPS.dark && (place[i] ?? 0) * RIVAL_PACK.metresPerUnit > 0.6) dark.push([(place[i + 2] ?? 0) * RIVAL_PACK.metresPerUnit, (place[i + 1] ?? 0) * RIVAL_PACK.metresPerUnit]);
    }
    const lost = along(side.slice(0, 3)).filter(([z, y]) => !dark.some(([darkZ, darkY]) => Math.hypot(darkZ - z, darkY - y) < GAPS.near));
    assert.ok(lost.length < 6, `${lost.length} points of the door cuts lie beside the gap: ${JSON.stringify(lost.slice(0, 6))}`);
  }
});

test('the door handles and the fuel flap are drawn where the model had them, each on its own side, and the thin ribbon is not sent', async () => {
  const car = FLEET.find(({ id }) => id === 'ponente');
  assert.ok(car);
  const { marks, drawn } = styleOf(car.id), pack = await openCar(car.file), used = new Set<number>();
  const away = (x: number, y: number, z: number): readonly (readonly [number, number])[] => marks.flatMap(({ at, half, soft, side }, i) => {
    if (x * side < 0) return [];
    const across = Math.abs(z - at[0]) - half[0] + soft, up = Math.abs(y - at[1]) - half[1] + soft;
    return [[Math.abs(Math.hypot(Math.max(across, 0), Math.max(up, 0)) + Math.min(Math.max(across, up), 0) - soft), i] as const];
  });
  assert.deepEqual(drawn, ['Seam']);
  for (const { name, material } of pack.note.pieces) {
    if (!drawn.includes(material)) continue;
    const place = pack.part(`${name}-place`);
    for (let i = 0; i < place.length; i += 4) {
      const [x = 0, y = 0, z = 0] = [place[i], place[i + 1], place[i + 2]].map((value) => (value ?? 0) * RIVAL_PACK.metresPerUnit), [gap, mark] = away(x, y, z).reduce((best, next) => (next[0] < best[0] ? next : best), [1, -1] as const);
      assert.ok(gap < GAPS.ribbon, `${x} ${y} ${z}: ${gap}`);
      used.add(mark);
    }
  }
  assert.equal(used.size, marks.length);
});

test('the spokes of every rival lie on the outer side of the wheel, where the arch lets light in', async () => {
  const { deep: [from], open, dark } = RIVAL_FINISH.well;
  assert.ok(open > 0 && open < 1 && dark < 1);
  for (const { id, file } of FLEET) {
    const pack = await openCar(file);
    for (const { name, part, material } of pack.note.pieces) {
      if (part === 'body' || material !== 'Rim') continue;
      const place = pack.part(`${name}-place`), across = Array.from({ length: place.length / 4 }, (_, i) => (place[i * 4] ?? 0) * RIVAL_PACK.metresPerUnit).sort((a, b) => a - b), middle = across[Math.floor(across.length / 2)] ?? 0;
      assert.ok(middle < -from, `${id} ${name}: ${middle}`);
    }
  }
});

test('the cuts of a car reach its paint, sides first, and too many are refused', () => {
  const { side, top, flop, pearl, marks } = styleOf('ponente'), { uniforms, key } = rivalPaint(BARE, { side, top, flop, pearl, marks }), points = (lines: readonly RivalCut[]): number => lines.reduce((sum, line) => sum + line.length, 0);
  const seams: readonly THREE.Vector4[] = uniforms['uSeams']?.value, [first, second] = side[0] ?? [], over = top[0]?.[0];
  assert.ok(first && second && over && key !== BARE.key);
  assert.equal(seams.length, RIVAL_FINISH.seams.most);
  assert.deepEqual([seams[0]?.toArray(), seams[1]?.toArray()], [[0, first[1], first[0], 1], [0, second[1], second[0], 0]]);
  assert.deepEqual(seams[points(side)]?.toArray(), [over[0], 0, over[1], 1]);
  assert.deepEqual(uniforms['uPaintwork']?.value.toArray(), [points(side), points(side) + points(top), flop]);
  const line: RivalCut = Array.from({ length: RIVAL_FINISH.seams.most + 1 }, (_, i) => [i, 0]);
  assert.throws(() => rivalPaint(BARE, { side: [line], top: [], flop: 1, pearl, marks: [] }), /the paint draws/);
  assert.throws(() => rivalPaint(BARE, { side: [], top: [], flop: 1, pearl, marks: [...marks, ...marks] }), /marks, the paint draws/);
});

test('every finish of a rival fits the current shader', () => {
  const { dressing } = createPaintShop(null);
  for (const { id } of FLEET) {
    const pick = dressingsFor(styleOf(id), dressing);
    for (const material of ['Paint', 'Glass', 'Tyre', 'Rim', 'Lip', 'BrakeRotor', 'TailCore', 'Taillight', 'Accent', 'Undertray', 'Mesh']) {
      const chosen = pick(material), source = coatFragment(fragmentShader, chosen);
      assert.ok(source.includes(chosen.surface) && coatVertex(vertexShader, chosen.vertex).includes('vRest = aRest;'), `${id} ${material}`);
    }
    assert.equal(pick('Mesh'), BARE);
    assert.equal(pick('Rim'), WELL);
    assert.equal(pick('Glass'), PANE);
  }
  assert.equal(dressingsFor(styleOf('ponente'), dressing)('TailCore'), LIGHT_BAR);
});

test('a rival carries road dirt low on its body and shade along its gaps, by day only, and both leave the roof clean', () => {
  const { grime, crease } = RIVAL_FINISH, { surface, settled } = rivalPaint(BARE, styleOf('ponente')), day = surface.slice(surface.indexOf('if (uCarNight < 1.0) {'));
  assert.ok(grime.most < 0.5 && grime.low.height[1] + grime.uneven.tall < 0.62 && crease.shade < 0.6);
  assert.ok(day.includes('finishGrime = ') && day.includes('* (1.0 - uCarNight) * max(grimeBeside, grimeBehind);') && day.includes('* (1.0 - uCarNight) * seamShow * exp('));
  assert.ok(surface.includes('float finishGrime = 0.0;') && settled?.includes('material.clearcoat *= 1.0 - finishGrime'));
});

test('the cuts and outlines bring no name the paint already uses', () => {
  const { dressing } = createPaintShop(null);
  for (const { id } of FLEET) {
    const chosen = dressingsFor(styleOf(id), dressing)('Paint'), names = [...coatFragment(fragmentShader, chosen).matchAll(/^\s*uniform \w+ (\w+)/gm)].map(([, name]) => name);
    assert.ok(names.length > 20 && new Set(names).size === names.length, `${id}: ${names.filter((name, i) => names.indexOf(name) !== i).join(', ')}`);
    for (const name of Object.keys(chosen.uniforms)) assert.ok(names.includes(name), `${id} ${name}`);
    for (const [name, uniform] of Object.entries(dressing.uniforms)) assert.equal(chosen.uniforms[name], uniform, `${id} ${name}`);
  }
});

test('lacquer and glass keep their own polish by day and by night, and the lens finds a rival behind its windows too', () => {
  const style = { pane: 0.5, parts: { Paint: { under: 0.1 } } }, [paint, glass, trim] = ['Paint', 'Glass', 'Trim'].map((name) => {
    const material = new THREE.MeshPhysicalMaterial({ roughness: 0.3, clearcoatRoughness: 0.39, depthWrite: false });
    material.name = name;
    return material;
  });
  assert.ok(paint && glass && trim);
  assert.deepEqual([paint, glass, trim].map((material) => lacquer(material, style)), [true, true, false]);
  for (const { roughness, clearcoatRoughness } of [paint, glass]) assert.ok(roughness < 0.25 && clearcoatRoughness < 0.25);
  assert.deepEqual([glass.depthWrite, glass.opacity, paint.depthWrite], [true, 0.5, false]);
  assert.deepEqual([paint.specularIntensity, glass.specularIntensity], [0.1, 1]);
  assert.deepEqual([trim.roughness, trim.clearcoatRoughness, trim.depthWrite, trim.specularIntensity], [0.3, 0.39, false, 1]);
});

test('glass gives its reflection in full, whatever shows through it', () => {
  const source = coatFragment(fragmentShader, PANE), last = source.lastIndexOf('gl_FragColor = vec4(gl_FragColor.rgb / (1.0 - paneThrough), 1.0 - paneThrough);');
  assert.ok(last > source.indexOf('#include <opaque_fragment>'));
  assert.ok(RIVAL_FINISH.pane.most < 1);
});

test('from afar the segments of the light bar melt into its mean light instead of flickering', () => {
  const { gap: [from, to], floor } = RIVAL_FINISH.bar, mean = Number((floor + (1 - floor) * (from + to) / 2).toFixed(3)), steps = 20000;
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const place = Math.abs((i + 0.5) / steps - 0.5) * 2, t = Math.min(Math.max((place - from) / (to - from), 0), 1);
    sum += floor + (1 - floor) * (1 - t * t * (3 - 2 * t));
  }
  assert.ok(Math.abs(sum / steps - mean) < 0.002, `${sum / steps} ${mean}`);
  assert.ok(LIGHT_BAR.surface.includes(String(mean)));
});
