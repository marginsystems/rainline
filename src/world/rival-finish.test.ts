import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { carHull } from '../../sim/world/car-hull.ts';
import { BARE, COAT, coatFragment, coatVertex, createCoatUniforms } from './car-coat.ts';
import { MARKS, markAspect } from './car-marks.ts';
import { createPaintShop } from './car-paint.ts';
import { openPack } from './mirage/pack.ts';
import { CAR_SEAMS, SEAM_ROOM } from './car-seams.ts';
import { WEAR } from './car-wear.ts';
import { coatsFor, dressingsFor, lacquer, LIGHT_BAR, PANE, RED_BAR, RED_LENS, RED_RING, RIVAL_FINISH, rivalPaint, STAYS_RED, styleOf, WELL, type RivalCut } from './rival-finish.ts';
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

test('close up at night the coloured rivals keep their colour in the dark parts, and every rival brings the numbers of its own metal', () => {
  for (const { id } of FLEET) {
    const { metal: { clear, hue, lift } } = styleOf(id);
    assert.deepEqual(rivalPaint(BARE, styleOf(id)).uniforms['uFlakes']?.value.toArray(), [clear, hue, lift], id);
    assert.ok(clear > 0.2 && clear < 0.7 && (id === 'ponente' ? hue === 0 && lift < 1.5 : hue > 0.2 && lift > 1 && lift < 2.5), id);
  }
  assert.deepEqual(styleOf('strada').metal, { clear: 0, hue: 0, lift: 0 });
});

test('from behind, where the roof mirrors the bright sky, red stays red and green stays green', () => {
  for (const id of ['libeccio', 'ostro']) {
    const { gloss, parts } = styleOf(id);
    assert.ok(gloss.graze < COAT.gloss.graze && gloss.blaze === 0 && (parts['Paint']?.under ?? 1) < 0.2, id);
  }
});

test('the silver car is a neutral mid grey metal that darkens where it turns away, and the coloured cars keep their colour', () => {
  const { tint: { edge, night }, flop } = styleOf('ponente'), paint = FLEET.find(({ id }) => id === 'ponente')?.paint, spread = (tones: readonly number[]): number => Math.max(...tones) / Math.min(...tones);
  assert.ok(paint);
  const silver = new THREE.Color(paint.colour).toArray();
  assert.ok(Math.min(...silver) > 0.3 && Math.max(...silver) < 0.55 && spread(silver) < 1.06, silver.join(' '));
  assert.ok(paint.metalness > 0.2 && paint.metalness < 0.45 && paint.roughness > 0.35, 'more metal or more polish turns silver into chrome');
  assert.ok(flop > 0.4 && flop < 0.7 && spread(edge) < 1.1 && spread(night) < 1.3 && night[0] < night[2]);
  for (const id of ['libeccio', 'ostro', 'strada']) assert.deepEqual(styleOf(id).tint, { edge: [1, 1, 1], night: [1, 1, 1] }, id);
  const { uniforms } = dressingsFor(styleOf('ponente'), BARE)('Paint');
  assert.deepEqual([uniforms['uTintEdge']?.value.toArray(), uniforms['uTintNight']?.value.toArray()], [[...edge], [...night]]);
});

test('two dark stripes run along the silver car, clear of its number, and only along that car', () => {
  const { stripes } = styleOf('ponente'), [wide, thin] = stripes, wrap = FLEET.find(({ id }) => id === 'ponente')?.paint?.wrap, bonnet = wrap?.marks.find(({ face }) => face === 'deck');
  assert.ok(wrap && bonnet && wide[0] > 0 && wide[0] < wide[1] && wide[1] < thin[0] && thin[0] < thin[1]);
  assert.ok(Math.abs(bonnet.centre[0]) - bonnet.width / 2 > thin[1]);
  const [paint, dark] = wrap.inks.map(({ colour }) => new THREE.Color(colour).g);
  assert.ok(paint && dark && dark < paint / 20);
  assert.deepEqual(rivalPaint(BARE, styleOf('ponente')).uniforms['uStripes']?.value.toArray(), [...wide, ...thin]);
  for (const id of ['libeccio', 'ostro', 'strada']) assert.deepEqual(rivalPaint(BARE, styleOf(id)).uniforms['uStripes']?.value.toArray(), [0, 0, 0, 0], id);
  const cover = (at: number, pixel: number, [from, to]: readonly [number, number]): number => (Math.min(Math.max(at + pixel / 2, from), to) - Math.min(Math.max(at - pixel / 2, from), to)) / pixel;
  for (const [seen, wanted] of [[cover(0.15, 0.01, wide), 1], [cover(0.4, 0.01, wide), 0], [cover(0.2, 0.01, [0, 0]), 0], [cover(0.275, 0.1, thin), (thin[1] - thin[0]) / 0.1]] as const) assert.ok(Math.abs(seen - wanted) < 1e-9, `${seen} ${wanted}`);
});

test('no sun reaches the bottom of a gap, and the gaps are black without ever going below it', () => {
  const { open: [from, to], least, deep } = RIVAL_FINISH.gap, { declare, surface, settled } = rivalPaint(BARE, styleOf('ostro'));
  assert.ok(GAPS.dark > from && GAPS.dark < to && least < 0.1 && deep > 1 && deep * CAR_SEAMS.dark < 1);
  assert.ok(declare.includes('float finishOpen = 1.0;') && surface.includes(`\nfinishOpen = smoothstep(${from}, ${to}, vShade);`) && settled?.includes('material.clearcoat *= finishOpen * '));
});

test('the number on the engine cover lies on the black cover of the silver car, clear of the haunch in front of it', async () => {
  const car = FLEET.find(({ id }) => id === 'ponente'), { lettering } = styleOf('ponente'), [mark] = lettering?.marks ?? [];
  assert.ok(car && lettering && mark);
  const pack = await openCar(car.file), [z, y] = mark.centre, tall = mark.width * markAspect(mark.mark), box = { from: z - mark.width / 2, to: z + mark.width / 2, low: y - tall / 2, high: y + tall / 2 };
  const highest = new Map<string, number>();
  for (const { name, material } of pack.note.pieces) {
    if (material !== lettering.on && material !== 'Paint') continue;
    const place = pack.part(`${name}-place`), way = pack.part(`${name}-way`);
    for (let i = 0; i < place.length; i += 4) {
      const [x = 0, up = 0, along = 0] = [place[i], place[i + 1], place[i + 2]].map((value) => (value ?? 0) * RIVAL_PACK.metresPerUnit), facing = Math.abs(way[i] ?? 0) / Math.hypot(way[i] ?? 0, way[i + 1] ?? 0, way[i + 2] ?? 1);
      if (x > 0.4 && along > box.from && along < box.to && facing > MARKS.facing) highest.set(material, Math.max(highest.get(material) ?? 0, up));
    }
  }
  assert.ok((highest.get(lettering.on) ?? 0) > box.high - GAPS.near && (highest.get('Paint') ?? 1) < box.low + GAPS.near, JSON.stringify([box, ...highest]));
});

test('the lettered cover fits the current shader, shares the lettering of its car and brings no name twice', () => {
  const { dressing } = createPaintShop(new THREE.Texture()), pick = dressingsFor(styleOf('ponente'), dressing), cover = pick('Graphite'), source = coatFragment(fragmentShader, cover);
  assert.ok(cover.key.includes('lettered') && source.includes(cover.surface) && source.includes('stampMarks(vRest, dFdx(vRest), dFdy(vRest)'));
  assert.equal(cover.uniforms['tMarks'], dressing.uniforms['tMarks']);
  assert.equal(cover.uniforms['uMarks']?.value, styleOf('ponente').lettering?.marks.length);
  const names = [...source.matchAll(/^\s*uniform \w+ (\w+)/gm)].map(([, name]) => name);
  assert.equal(new Set(names).size, names.length);
  for (const name of Object.keys(cover.uniforms)) assert.ok(names.includes(name), name);
  for (const id of ['libeccio', 'ostro']) assert.ok(!dressingsFor(styleOf(id), dressing)('Graphite').key.includes('lettered'), id);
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
  const style = styleOf('ponente'), { side, top, flop, grime, marks } = style, { uniforms, key } = rivalPaint(BARE, style), points = (lines: readonly RivalCut[]): number => lines.reduce((sum, line) => sum + line.length, 0);
  const seams: readonly THREE.Vector4[] = uniforms['uSeams']?.value, [first, second] = side[0] ?? [], over = top[0]?.[0];
  assert.ok(first && second && over && key !== BARE.key);
  assert.ok(seams.length === SEAM_ROOM && RIVAL_FINISH.seams.most <= SEAM_ROOM);
  assert.deepEqual([seams[0]?.toArray(), seams[1]?.toArray()], [[0, first[1], first[0], 1], [0, second[1], second[0], 0]]);
  assert.deepEqual(seams[points(side)]?.toArray(), [over[0], 0, over[1], 1]);
  assert.deepEqual(uniforms['uPaintwork']?.value.toArray(), [points(side), points(side) + points(top), flop, grime]);
  const line: RivalCut = Array.from({ length: RIVAL_FINISH.seams.most + 1 }, (_, i) => [i, 0]);
  assert.throws(() => rivalPaint(BARE, { ...style, side: [line], top: [], marks: [] }), /the paint draws/);
  assert.throws(() => rivalPaint(BARE, { ...style, side: [], top: [], marks: [...marks, ...marks] }), /marks, the paint draws/);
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
  for (const id of ['ponente', 'ostro']) assert.equal(dressingsFor(styleOf(id), dressing)('TailCore'), RED_BAR);
  assert.equal(dressingsFor(styleOf('libeccio'), dressing)('TailCore'), RED_RING);
});

test('a rival carries road dirt low on its body and shade along its gaps, by day only, and both leave the roof clean', () => {
  const { grime, crease } = RIVAL_FINISH, { declare, surface, settled } = rivalPaint(BARE, styleOf('ponente')), strongest = Math.max(...FLEET.map(({ id }) => styleOf(id).grime)), day = surface.slice(surface.indexOf('if (uCarNight < 1.0) {'));
  assert.ok(grime.most * strongest <= grime.limit && grime.limit < 0.9 && grime.low.height[1] + grime.uneven.tall < 0.62 && crease.shade < 0.6);
  assert.ok(day.includes('finishGrime = min(') && day.includes(`, ${grime.limit}) * (1.0 - uCarNight);`) && day.includes('* (1.0 - uCarNight) * seamShow * exp('));
  assert.ok(declare.includes('float finishGrime = 0.0;') && settled?.includes('(1.0 - finishGrime * '));
});

test('road dirt is darker than a light paint and lighter than a dark one, and its streaks melt away before they get finer than a pixel', () => {
  const { onLight: { dark, from, to }, streaks: { fine, sharp, range, fade } } = RIVAL_FINISH.grime, luma = (tone: readonly number[]): number => (tone[0] ?? 0) * 0.2126 + (tone[1] ?? 0) * 0.7152 + (tone[2] ?? 0) * 0.0722, dust = luma(WEAR.dust.colour);
  for (const { id, paint } of FLEET) {
    assert.ok(paint, id);
    const own = luma(new THREE.Color(paint.colour).toArray()), light = THREE.MathUtils.smoothstep(own, from, to), dirt = dust * (1 + (dark - 1) * light);
    assert.ok(id === 'ponente' ? dirt < own / 2 : light === 0 && dirt > own, `${id} ${own} ${dirt}`);
  }
  assert.ok(Math.abs(range[0] + range[1] - 2) < 1e-9 && Math.abs(sharp[0] + sharp[1] - 1) < 1e-9 && fade[1] < 2 / Math.max(...fine) && rivalPaint(BARE, styleOf('ponente')).surface.includes(`if (seamPixel < ${fade[1]}) grimeStreak = `));
});

test('only the silver car drops the painted shade low on its body, and only by day, because metal and dirt darken it already', () => {
  for (const { id } of FLEET) {
    const { surface, uniforms } = rivalPaint(BARE, styleOf(id));
    assert.equal(uniforms.uSkirt?.value, id === 'ponente' ? styleOf(id).skirt : RIVAL_FINISH.skirt.least, id);
    assert.ok(surface.includes(`mix(uSkirt, ${RIVAL_FINISH.skirt.least}, uCarNight)`));
  }
  assert.ok(styleOf('ponente').skirt > RIVAL_FINISH.skirt.least && styleOf('ponente').skirt <= 1);
});

test('the bonnet gap runs in a round curve without a visible corner, also where its two halves meet', () => {
  const bonnet = styleOf('ponente').top.find((line) => line.at(-1)?.[0] === 0) ?? [], whole = [...bonnet, ...bonnet.slice(0, -1).reverse().map(([x, z]) => [-x, z] as const)];
  const ways = whole.slice(1).map(([x, z], i) => Math.atan2(z - (whole[i]?.[1] ?? 0), x - (whole[i]?.[0] ?? 0)));
  const corners = ways.slice(1).map((way, i) => Math.abs(THREE.MathUtils.radToDeg(Math.asin(Math.sin(way - (ways[i] ?? 0))))));
  assert.ok(bonnet.length > 8 && Math.max(...corners) < 12, String(corners));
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

test('the lamps of a rival stay red under a bright sky instead of turning pink', () => {
  const { core, lens } = RIVAL_FINISH.red;
  for (const [lamp, most] of [[RED_BAR, core], [RED_RING, core], [RED_LENS, lens]] as const) {
    const source = coatFragment(fragmentShader, lamp);
    assert.ok(source.lastIndexOf('gl_FragColor.gb = min(gl_FragColor.gb, gl_FragColor.r * uReddest);') > source.indexOf('#include <opaque_fragment>'), lamp.key);
    assert.deepEqual(lamp.uniforms['uReddest']?.value.toArray(), [...most]);
    assert.ok(most[1] < most[0] && most[0] < 0.25 && lamp.parts?.at(-1) === STAYS_RED.key);
  }
  assert.ok(core[0] < lens[0]);
});

test('round lamps share the shader of the light bar without its segments', () => {
  assert.deepEqual([RED_RING.key, RED_RING.surface, RED_RING.finish], [RED_BAR.key, RED_BAR.surface, RED_BAR.finish]);
  assert.deepEqual([RED_RING, RED_BAR].map(({ uniforms }) => uniforms['uBarCuts']?.value), [0, 1]);
});
