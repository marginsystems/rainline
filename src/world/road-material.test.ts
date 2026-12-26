import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { lerp, smoothstep } from '../../sim/math.ts';
import { HELD } from '../render/pixel-motion.ts';
import { DRAW_ORDER } from './mirage/draw-order.ts';
import { PAINT_WEAR_BODY } from './mirage/road-wear.ts';
import { PlanarReflection } from '../render/reflection.ts';
import { createRoadSurface, grainBlur, grainSmear, LAMP_PULL, MIRROR_EDGE, mirrorBorder, PAINT_RUSH, ROAD, roadPaint, SOFT_GRAIN, STONES, STREAK, TAIL_ON_ROAD, TAR_SEAL, TAR_SNAKES, WET_MIRROR, WET_PAINT, WET_SHARE, WET_STONES, type WetPaint } from './road-material.ts';
import { HEADLIGHT_ON_WATER, headlightOnRoad } from './road-water.ts';

const compiled = (streaked: boolean) => {
  const road = createRoadSurface(new PlanarReflection(), 3.5, 7, 1, false, streaked), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(road.material.onBeforeCompile, road.material, [shader, null]);
  return { road, shader };
};

const painted = (wet?: WetPaint) => {
  const material = roadPaint(0xd6d2c6, 0.62, wet), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return { material, shader };
};

const SEAL_LINES = ['float tarSnake', 'float tarCrack', 'float tarSeal', 'diffuseColor.rgb = mix('];

test('tar seal chunk declares every term it blends into the asphalt', () => {
  for (const line of SEAL_LINES) assert.ok(TAR_SEAL.includes(line), line);
  assert.ok(!TAR_SEAL.includes('${'), 'template fully resolved');
  assert.ok(!TAR_SEAL.includes('NaN') && !TAR_SEAL.includes('undefined'));
});

test('tar seal fades with pixel footprint instead of aliasing', () => {
  assert.match(TAR_SEAL, /min\(1\.0, tarBand \/ max\(roadFootprint/);
  assert.match(TAR_SEAL, /fwidth\(tarLevel\)/);
  assert.match(TAR_SEAL, /fwidth\(tarCross\)/);
});

test('tar snakes stay thin, dark and patchy', () => {
  assert.ok(TAR_SNAKES.patch[0] < TAR_SNAKES.patch[1]);
  assert.ok(TAR_SNAKES.widthSpread[0] < TAR_SNAKES.widthSpread[1]);
  assert.ok(TAR_SNAKES.halfWidth * TAR_SNAKES.widthSpread[1] < 0.1);
  assert.ok(TAR_SNAKES.crackHalfWidth < TAR_SNAKES.halfWidth);
  assert.ok(TAR_SNAKES.cover > 0 && TAR_SNAKES.cover <= 1);
  for (const channel of TAR_SNAKES.colour) assert.ok(channel < 0.05);
  assert.ok(TAR_SNAKES.roughness > 0 && TAR_SNAKES.roughness < 1);
  assert.ok(TAR_SNAKES.crackKeep > 0 && TAR_SNAKES.crackKeep < 1);
});

test('the road counts its blur from the size its mirror was drawn at', () => {
  const mirror = new PlanarReflection(), { material } = createRoadSurface(mirror, 3.5, 7), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(shader.uniforms.uMirrorLevel, mirror.level);
  assert.match(shader.fragmentShader, /float surfaceMip = mix\(3\.1, puddleMip, puddle\) \+ uMirrorLevel;/);
});

test('a streaked road draws lamps out towards the driver without adding light or a larger mirror', () => {
  const fragmentOf = (streaked: boolean): string => compiled(streaked).shader.fragmentShader;
  const looks = (text: string, how: string): number => text.split(`${how}(tReflection`).length - 1;
  assert.deepEqual([looks(fragmentOf(false), 'textureLod'), looks(fragmentOf(false), 'textureGrad')], [1, 0]);
  assert.deepEqual([looks(fragmentOf(true), 'textureLod'), looks(fragmentOf(true), 'textureGrad')], [0, STREAK.taps.length]);
  assert.ok(Math.abs(STREAK.taps.reduce((sum, [, share]) => sum + share, 0) - 1) < 1e-9);
  assert.ok(STREAK.lean[1] < STREAK.lean[0] / 3 && STREAK.lean[1] > 0, 'a film of water mirrors sharper than damp stone and still draws a lamp out');
  assert.ok(STREAK.rise < 1 && WET_MIRROR.split(', -rise)').length === STREAK.taps.length + 1, 'no look crosses the horizon');
  assert.match(fragmentOf(true), /stoneRough = clamp\(sampledDiffuseColor\.g [^;]*;[^]*float roadGrit = stoneRough \* \(1\.0 - distanceFilter\)/, 'stones smaller than a pixel leave the mirror alone');
});

test('the looks into the mirror join without a gap, so nothing in it shows up twice', () => {
  const ends = STREAK.taps.map(([at]) => [at - STREAK.box / 2, at + STREAK.box / 2] as const);
  ends.forEach(([from], i) => {
    const before = ends[i - 1];
    if (before) assert.ok(from <= before[1] + 0.03, `${i}: ${from} after ${before[1]}`);
  });
});

test('a mirrored edge is wide and soft near the car and the mirror is told how many looks the card takes', () => {
  const soft = (eye: number, away: number, film: number): number => 2 * (STREAK.lean[0] + (STREAK.lean[1] - STREAK.lean[0]) * film) * STREAK.reach / (STREAK.reach + away) * eye / away * 1080;
  const wetEdge = soft(1.3, 4, 1);
  assert.ok(wetEdge > 16 && wetEdge < 26, `wet reflection spreads over ${wetEdge} px at 1080p`);
  assert.ok(soft(1.3, 4, 0) > 60 && soft(1.3, 4, 0.9) > 15, `${soft(1.3, 4, 0)} ${soft(1.3, 4, 0.9)}`);
  const reflection = new PlanarReflection(), told = (probes: number): unknown => {
    const { material } = createRoadSurface(reflection, 3.5, 7, 1, false, true), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    Reflect.apply(material.onBeforeCompile, material, [shader, { capabilities: { getMaxAnisotropy: () => probes } }]);
    return shader.uniforms.uMirrorStretch?.value;
  };
  assert.deepEqual([told(0), told(2), told(16)], [1, 2, STREAK.probes]);
  assert.equal(reflection.target.texture.anisotropy, STREAK.probes);
});

test('the grain is sharp on a slow road and too soft to draw lines on a fast one', () => {
  assert.equal(grainBlur(0), 0);
  assert.ok(grainBlur(6) < 0.1 && grainBlur(50) > 2.2 && grainBlur(200) === SOFT_GRAIN.most);
  for (let speed = 0; speed < 90; speed += 0.5) assert.ok(grainBlur(speed + 0.5) >= grainBlur(speed) && grainBlur(speed + 0.5) - grainBlur(speed) < 0.12, `${speed}`);
  const { fragmentShader } = compiled(true).shader, plain = compiled(false).shader.fragmentShader;
  for (const look of ['textureGrad( map, vMapUv, roadAcross, roadAlong )', 'textureGrad( roughnessMap, vRoughnessMapUv, roadAcross, roadAlong )', 'textureGrad( normalMap, vNormalMapUv, roadAcross, roadAlong )']) assert.ok(fragmentShader.includes(look), look);
  assert.ok(!plain.includes('uGrain') && !plain.includes('uSmear') && !plain.includes('uTail'));
});

test('at speed the asphalt runs into streaks along the road only, and standing still it keeps every stone', () => {
  assert.equal(grainSmear(0), 0);
  assert.equal(grainSmear(-50), grainSmear(50));
  const metres = grainSmear(55) * ROAD.tileMetres;
  assert.ok(metres > 0.4 && metres < 1, `${metres}`);
  const { fragmentShader } = compiled(true).shader;
  assert.ok(fragmentShader.includes('roadAcross = vec2(max(roadStep.x, 0.00001), 0.0), roadAlong = vec2(0.0, max(roadStep.y, uSmear * uStreaks));'));
  assert.ok(fragmentShader.includes('* mix(exp2(uGrain), 1.0, uStreaks), roadAcross'), 'without motion blur the grain only softens, for a few looks into the picture instead of many');
  assert.ok(fragmentShader.indexOf('roadAlong = ') < fragmentShader.indexOf('textureGrad( map'));
});

test('the asphalt is grey of one hue, the squeezed picture lends it no green and pink specks', () => {
  const { fragmentShader } = compiled(true).shader, luma = 0.2126 * ROAD.hue[0] + 0.7152 * ROAD.hue[1] + 0.0722 * ROAD.hue[2];
  assert.ok(fragmentShader.includes(`diffuseColor.rgb = diffuse * dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * vec3(${ROAD.hue.join(', ')});`));
  assert.ok(Math.abs(luma - 1) < 0.01 && ROAD.hue[0] > ROAD.hue[2] && ROAD.hue[0] - ROAD.hue[2] < 0.15);
});

test('the road follows the car: its tail lamps stand behind it and the grain never softens at once', () => {
  const { road, shader: { uniforms } } = compiled(true), tail = uniforms.uTail?.value, before = uniforms.uGrain?.value;
  road.follow({ x: 10, z: 20, yaw: Math.PI / 2, speed: 50, dt: 1 / 60 });
  assert.ok(tail instanceof THREE.Vector4);
  assert.ok(Math.abs(tail.x - (10 - TAIL_ON_ROAD.behind)) < 1e-9 && Math.abs(tail.y - 20) < 1e-9 && Math.abs(tail.z - 1) < 1e-9);
  assert.equal(before, 0);
  assert.ok(uniforms.uGrain?.value > 0 && uniforms.uGrain?.value < 0.3);
  for (let i = 0; i < 240; i++) road.follow({ x: 10, z: 20, yaw: 0, speed: 50, dt: 1 / 60 });
  assert.ok(Math.abs(uniforms.uGrain?.value - grainBlur(50)) < 0.01);
  assert.ok(Math.abs(uniforms.uSmear?.value - grainSmear(50)) < 0.001);
});

test('puddles on a streaked road are no longer than twice their width', () => {
  const [across, along] = STREAK.basin;
  assert.ok(across / along < 2 && 1 / along > 3);
  assert.ok(STREAK.matte < 0.5, 'matte asphalt stays matte');
  assert.ok(ROAD.puddleMip[0] < 1);
});

test('what the water mirrors keeps its shape at speed, because it does not move with the asphalt', () => {
  const [film, stone] = [1, STREAK.stillDamp].map((share) => HELD.share + (1 - HELD.share) * smoothstep(HELD.from, HELD.to, 1 - STREAK.still * share));
  assert.ok(film !== undefined && stone !== undefined && film > 0.3 && film < 0.5 && stone > film && stone < 0.8, `${film} ${stone}`);
  assert.ok(compiled(true).shader.fragmentShader.includes('#include <opaque_fragment>\ngl_FragColor.a = 1.0 - mix(0.7, 1.0, puddle) * uWetness * 0.72;'));
  assert.ok(!compiled(false).shader.fragmentShader.includes('gl_FragColor.a'), 'a plain road keeps its whole trail');
});

test('the tail lamps mirror towards the viewer, only on a wet road and only seen from behind', () => {
  const { fragmentShader } = compiled(true).shader, light = fragmentShader.slice(fragmentShader.indexOf('vec2 tailAway'));
  assert.match(fragmentShader, /if \(uWetness > 0\.0\) \{\s+vec2 tailAway/);
  assert.ok(light.includes('float tailFar = max(length(tailWay), 0.01);') && light.includes('-dot(tailWay, uTail.zw))'));
  assert.ok(TAIL_ON_ROAD.seen[0] > 0 && TAIL_ON_ROAD.gain * TAIL_ON_ROAD.soft < 0.1, 'between the stones the asphalt only glows');
});

const lampLobe = (run: number, aside: number, far = 5.2, eye = 2.7): number => {
  const { apart, height, half, side, long, begin, fades } = TAIL_ON_ROAD, gap = apart - Math.abs(aside), near = Math.hypot(gap, height, run), sight = Math.hypot(aside, eye, far - run), rise = height / near + eye / sight;
  const lean = ((far - run) / sight - run / near) / rise, miss = Math.max(Math.abs(gap / near - Math.abs(aside) / sight) - half / near, 0) / rise / side;
  return Math.exp(-0.5 * (miss ** 2 + (lean / long[lean > 0 ? 0 : 1]) ** 2)) * smoothstep(begin[0], begin[1], run) / (1 + near * near * fades);
};

test('a tail lamp draws a long narrow streak that begins at the tyres and dies away towards the viewer', () => {
  const along = Array.from({ length: 40 }, (_, i) => i / 10), core = (run: number): number => Math.max(...Array.from({ length: 80 }, (_, i) => lampLobe(run, i / 100))), most = Math.max(...along.map(core));
  assert.equal(core(TAIL_ON_ROAD.begin[0]), 0, 'nothing red under the car');
  assert.ok(core(0.2) > most * 0.35, `the streak is attached to the car: ${core(0.2)} of ${most}`);
  assert.ok(core(3) < most * 0.2, `${core(3)} of ${most}`);
  const lit = along.filter((run) => core(run) > most / 3).length / 10, wide = Array.from({ length: 160 }, (_, i) => lampLobe(0.8, i / 100)).filter((light) => light > core(0.8) / 2).length / 100;
  assert.ok(lit > 1.2 && wide < 0.32 && lit > wide * 4, `${lit} m long, ${wide} m wide`);
  assert.ok(lampLobe(0.8, 0) < core(0.8) * 0.1, 'the road between the two lamps stays dark');
});

test('a wet road scatters its lamps from stone to stone, and costs a dry road and a phone nothing', () => {
  const { size, rushed, rush, ground, gain, seen, glint } = STONES, { stones, soft } = TAIL_ON_ROAD, { fragmentShader } = compiled(true).shader;
  assert.ok(/^float stones = 0\.0, stoneSeen = 0\.0, stoneRough = [^;]*;\nif \(uWetness \* uStreaks > 0\.0\) \{/.test(WET_STONES) && fragmentShader.includes(WET_STONES) && !compiled(false).shader.fragmentShader.includes('stoneSeen'));
  assert.ok(fragmentShader.indexOf('vec2 roadStep') < fragmentShader.indexOf('float stones') && fragmentShader.indexOf('float stones') < fragmentShader.indexOf('stones - '));
  assert.ok(!/NaN|undefined|\$\{/.test(WET_STONES));
  assert.ok(seen[1] < 0.03 && seen[0] < seen[1] / 2 && glint.seen[1] < seen[1] && WET_STONES.includes(`roadStep.x * ${ROAD.tileMetres}`), 'stones let go of the light before a pixel covers a handful of them');
  assert.ok(rush[1] < grainSmear(30) && rushed < 0.3 && WET_STONES.split('uSmear').length === 2, 'the speed only chooses between two fixed looks, it never moves the stones');
  const pebble = ROAD.tileMetres / SOFT_GRAIN.texels / size;
  assert.ok(pebble * 2 ** ground < 0.08 && gain > 10, 'a stone counts against the hand of road around it, so no brighter patch of asphalt runs through the streak as a flicker');
  assert.deepEqual([WET_STONES.split('textureGrad(map').length, WET_STONES.split(`, ${ground}).g`).length], [3, 3], 'each look at the stones takes the ground around them away');
  const lit = (stone: number, lobe: number): number => {
    const firm = lobe ** stones.spill, bits = Math.max(stone - lerp(...stones.from, firm), 0) * stones.gain;
    return lobe * soft + bits / (1 + bits * stones.held) * firm;
  };
  assert.ok(lit(1.5, 0.6) > lit(0, 0.6) * 1.5 && lit(-2, 0.6) < lit(1.5, 0.6) / 8, 'a high stone catches the lamp, the pit beside it stays dark');
  for (let lobe = 0; lobe < 1; lobe += 0.01) assert.ok(lit(1, lobe + 0.01) >= lit(1, lobe) && lit(1, lobe + 0.01) - lit(1, lobe) < 0.12, `${lobe}`);
  const { rushing, plain: { wider: spread } } = TAIL_ON_ROAD, sped = (stone: number, lobe: number): number => lobe * rushing.soft + lobe ** spread * rushing.skirt + (lit(stone, lobe) - lobe * soft) * rushing.stones;
  assert.ok(sped(1.5, 0.6) < sped(-2, 0.6) * 2 && sped(1.5, 0.6) > sped(-2, 0.6) * 1.1, 'at speed the stones run into one soft smear with a little grain left in it');
  assert.ok(sped(0, 0.8) < lit(1.5, 0.8) && sped(0, 0.8) > lit(0, 0.8) * 0.6, 'and the smear is about as bright as the stones were together');
  assert.ok(rushing.soft * TAIL_ON_ROAD.gain < 0.2 && fragmentShader.includes(`smoothstep(${rush.join(', ')}, uSmear), tailSkirt`));
  assert.ok(glint.most < 0.1 && glint.from > 1, 'only the highest stones glint, and none is a spark');
  const { plain: { core, skirt, wider, grain } } = TAIL_ON_ROAD;
  assert.ok((core + skirt) * TAIL_ON_ROAD.gain < 0.13 && skirt < core / 2 && wider < 0.5 && grain * -STREAK.gritRange[0] < 1, 'without those looks the lamp stays a soft narrow glow on the asphalt it has already read');
});

test('braking brightens the existing wet tail streak in step with the lamps and leaves no extra glow on release', () => {
  const { road, shader: { uniforms, fragmentShader } } = compiled(true);
  const rider = { x: 3, z: 1, yaw: 0 }, { gain, brakeGain, soft } = TAIL_ON_ROAD;
  const read = (brakeLevel: number): number => {
    road.follow({ ...rider, brakeLevel });
    return uniforms.uTailGain?.value;
  };
  assert.equal(read(0), gain);
  assert.equal(read(0.5), gain + brakeGain / 2);
  assert.equal(read(1), gain + brakeGain);
  assert.ok(brakeGain > 0 && brakeGain < gain && read(1) * soft < 0.1);
  assert.equal(read(2), gain + brakeGain);
  for (const level of [0, -1, Number.NaN]) assert.equal(read(level), gain);
  read(1);
  road.follow(rider);
  assert.equal(uniforms.uTailGain?.value, gain);
  assert.match(fragmentShader, /tailLight \* mix\(.*puddle\) \* uWetness \* uTailGain/);
  assert.ok(!compiled(false).shader.fragmentShader.includes('uTailGain'));
});

const shareAt = (steep: number, film: number, gain = 4.6): number => {
  const { water, most: [stone, wet], gain: [dull, clear], near } = WET_SHARE, most = stone + (wet - stone) * film, close = lerp(1, near.keep, smoothstep(...near.steep, steep));
  return most * (1 - Math.exp(-(water + (1 - water) * (1 - steep) ** 5) * gain * close * (dull + (clear - dull) * film) / most));
};

test('a wet road is never a sheet of ice: its mirror stays well below the thing itself, and damp stone below the film', () => {
  for (let steep = 0; steep < 1; steep += 0.01) {
    for (let film = 0; film <= 1; film += 0.25) {
      const now = shareAt(steep, film), next = shareAt(steep + 0.01, film);
      assert.ok(now < 0.7 && next <= now && now - next < 0.03, `${steep} ${film}`);
    }
    assert.ok(shareAt(steep, 0) < shareAt(steep, 1) * 0.72);
  }
  assert.ok(shareAt(0.05, 1) > 0.55, 'a film far ahead still carries the lamps');
  assert.ok(shareAt(0.45, 1) < 0.17 && shareAt(0.45, 0) < 0.08 && shareAt(0.45, 1) > 0.045, 'beside the car a lamp in the road is hardly more than water really mirrors, so it cannot blink');
  const road = compiled(true).shader.fragmentShader, plain = compiled(false).shader.fragmentShader;
  assert.ok(road.includes(WET_MIRROR) && road.includes('roadMirror * wetShare(roadEye, puddle) * damp * uMirror * roadBorder.x'));
  assert.ok(!plain.includes('wetShare') && plain.includes('roadMirror * roadFresnel * mix(0.25, 1.04, puddle) * damp * uMirror * uMirrorGain * roadBorder.x'), 'other roads keep their mirror');
});

test('at night the wet road drinks the faint light and keeps the lamps, by evening it leaves the sky alone', () => {
  const pull = (bright: number): number => Math.min(Math.max((bright / LAMP_PULL.middle) ** LAMP_PULL.curve, LAMP_PULL.range[0]), LAMP_PULL.range[1]);
  assert.ok(pull(0.015) < 0.6 && Math.abs(pull(LAMP_PULL.middle) - 1) < 1e-9 && pull(2) > 1.6);
  for (let bright = 0.005; bright < 4; bright *= 1.1) assert.ok(bright * 1.1 * pull(bright * 1.1) > bright * pull(bright), `${bright}`);
  assert.match(WET_MIRROR, /mix\(1\.0, clamp\(pow\(max\(bright .*, roadLamps\)/);
});

test('where a sloping road leaves the picture of its mirror, the reflection fades out over a third of the screen and never ends in a line', () => {
  const { gone, whole } = MIRROR_EDGE, left = (at: number): number => smoothstep(gone, whole, Math.min(at, 1 - at));
  for (let step = 0; step <= 100; step++) assert.equal(left(step / 100), 1, `${step} % of the picture`);
  for (let at = -0.5; at < 0; at += 0.01) assert.ok(left(at + 0.01) - left(at) < 0.05, `${at.toFixed(2)}`);
  assert.equal(left(-0.4), 0);
  for (const streaked of [true, false]) assert.ok(compiled(streaked).shader.fragmentShader.includes(mirrorBorder('roadBorder', 'roadUv')));
});

test('the headlights fade from a road that gets wet, and only there', () => {
  const { road } = compiled(true), rider = { x: 0, z: 0, yaw: 0 };
  road.wetness.value = 0;
  road.follow(rider);
  assert.equal(headlightOnRoad.share, 1);
  road.wetness.value = 1;
  road.follow(rider);
  assert.equal(headlightOnRoad.share, HEADLIGHT_ON_WATER.share);
  road.updateRain(1, 1 / 60);
  assert.equal(headlightOnRoad.share, 1, 'a road that nobody follows keeps the whole pool');
});

test('chips in the lane paint run into streaks with the road instead of standing still as dots', () => {
  const { road } = compiled(true), wet = { reflection: new PlanarReflection(), wetness: road.wetness, gain: 1 }, still = painted(wet), rushing = painted({ ...wet, rush: road.rush }), text = rushing.shader.fragmentShader;
  assert.ok(!still.shader.fragmentShader.includes('uSmear') && !still.shader.uniforms.uSmear);
  assert.ok(rushing.shader.uniforms.uSmear === road.rush.uSmear && rushing.shader.uniforms.uStreaks === road.rush.uStreaks);
  assert.ok(text.indexOf('uniform float uSmear;') < text.indexOf('float paintRush') && text.indexOf('float chipped') < text.indexOf('chipped = mix(chipped') && text.indexOf('flecks = mix(flecks') < text.indexOf('chipped * nearPaint'));
  assert.notEqual(still.material.customProgramCacheKey(), rushing.material.customProgramCacheKey());
  assert.ok(grainSmear(10) * ROAD.tileMetres >= PAINT_RUSH.full, 'at town speed no single chip is left');
  assert.ok(PAINT_RUSH.share < 0.5 && 1 / PAINT_RUSH.along > 4 * PAINT_RUSH.full);
});

test('worn lane paint lets the asphalt under it show, so no flat band frames a line', () => {
  const { road } = compiled(true), rushing = painted({ reflection: new PlanarReflection(), wetness: road.wetness, gain: 1, rush: road.rush }), plain = painted();
  assert.ok(rushing.material.transparent && rushing.shader.fragmentShader.includes('1.0 - chipped * nearPaint') && !rushing.shader.fragmentShader.includes('0.078, 0.079, 0.081'));
  assert.ok(!plain.material.transparent && plain.shader.fragmentShader.includes('0.078, 0.079, 0.081'));
  assert.ok(PAINT_WEAR_BODY.includes('diffuseColor.a *= paintLeft;') && !PAINT_WEAR_BODY.includes('mix(vec3(0.07'));
  assert.ok(DRAW_ORDER.roadPaint < 0, 'the shadows of the cars lie on top of the lines');
});

test('a wet line mirrors like the asphalt beside it, a dry one and the lines of other courses stay plain paint', () => {
  const reflection = new PlanarReflection(), wetness = { value: 0 }, wet = painted({ reflection, wetness, gain: 4.6 }), dry = painted(), { fragmentShader, vertexShader, uniforms } = wet.shader;
  assert.ok(!/tReflection|uWetness|vReflectionCoord/.test(dry.shader.fragmentShader + dry.shader.vertexShader));
  assert.notEqual(wet.material.customProgramCacheKey(), dry.material.customProgramCacheKey());
  assert.equal(uniforms.uWetness, wetness);
  assert.equal(uniforms.uMirror, reflection.strength);
  assert.equal(uniforms.tReflection?.value, reflection.target.texture);
  assert.equal(uniforms.uMirrorGain?.value, 4.6);
  assert.ok(vertexShader.includes('vReflectionCoord = uReflectionMatrix * vec4(vRoadWorld, 1.0);'));
  assert.ok(fragmentShader.includes('if (uMirror * uWetness > 0.0) {') && fragmentShader.includes(WET_MIRROR), 'a dry night costs nothing');
  assert.match(fragmentShader, /outgoingLight \+= roadMirror \* wetShare\(roadEye, paintFilm\) \* 0\.8 \* uWetness \* uMirror[^;]*;\s+\}\s+\}\s+#include <opaque_fragment>/);
  assert.equal(fragmentShader.split('textureGrad(tReflection').length - 1, STREAK.taps.length);
  assert.ok(shareAt(0.05, WET_PAINT.film[0]) * WET_PAINT.keep > shareAt(0.05, 0) * 0.9 && shareAt(0.05, WET_PAINT.film[1]) * WET_PAINT.keep < shareAt(0.05, 1), 'a line in a glare is no dark slab, and stays paint');
});

test('the tail lamps fall on the lines of a streaked road as they do on the asphalt around them', () => {
  const { road } = compiled(true), wet = { reflection: new PlanarReflection(), wetness: road.wetness, gain: 1 }, rushing = painted({ ...wet, rush: road.rush }).shader, still = painted(wet).shader;
  assert.ok(rushing.uniforms.uTail === road.rush.uTail && rushing.uniforms.uTailGain === road.rush.uTailGain);
  assert.match(rushing.fragmentShader, /if \(uWetness > 0\.0\) \{\s+vec2 tailAway/);
  assert.ok(rushing.fragmentShader.indexOf('float stones = 0.0') < rushing.fragmentShader.indexOf('void main'), 'the relief of the paint is known to both parts of its text');
  assert.ok(!still.fragmentShader.includes('uTail') && WET_PAINT.tail > 0 && WET_PAINT.tail < 1);
});
