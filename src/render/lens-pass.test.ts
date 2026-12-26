import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { LuminosityHighPassShader } from 'three/examples/jsm/shaders/LuminosityHighPassShader.js';
import { TAIL_LAMP } from '../world/car-rear.ts';
import { SHUTTER } from './camera-shutter.ts';
import { CRAFT_BOXES } from './craft-boxes.ts';
import { BLOOM_CEILING, BLOOM_CEILING_LEAST, BLOOM_EDGE, BLOOM_EDGE_FADE, bloomCeilingOf, EDGE_BLUR, edgeBlur, barrelStrength, BLOOM_FINITE_GUARD, BLOOM_HUE_SHARE, BLOOM_LUMA_READ, BLOOM_TEXEL_READ, createLensShader, finiteChannel, finiteRgb, guardedHighPass, HDR_CEILING, LENS_DROPS, LENS_NEAR_FOCUS, dropsLeft, LENS_DROPLETS } from './lens-pass.ts';
import { MOTION_FRAGMENT } from './pixel-motion.ts';
import { RENDER } from './stage.ts';
import { gradeWorldOutput } from './world-grade.ts';

const LEAST_UNIFORMS = 224;

test('the bloom high pass drops non-finite pixels and caps bright ones before it blurs them', () => {
  const guarded = guardedHighPass(LuminosityHighPassShader.fragmentShader);
  assert.ok(guarded.includes(`${BLOOM_TEXEL_READ}\n${BLOOM_FINITE_GUARD}`));
  assert.ok(BLOOM_FINITE_GUARD.includes(finiteRgb('texel')) && BLOOM_FINITE_GUARD.includes(HDR_CEILING.toFixed(1)));
  assert.equal(guardedHighPass(guarded), guarded);
});

test('the finite guard is a plain comparison, so it holds on drivers where isnan and isinf do nothing', () => {
  const guard = finiteChannel('c.r', 16);
  assert.equal(guard, '( c.r >= 0.0 ? min( c.r, 16.0 ) : 0.0 )');
  assert.ok(!finiteRgb('c').includes('isnan') && !finiteRgb('c').includes('isinf'));
  const evaluate = (value: number): number => (value >= 0 ? Math.min(value, 16) : 0);
  assert.equal(evaluate(Number.NaN), 0);
  assert.equal(evaluate(Number.POSITIVE_INFINITY), 16);
  assert.equal(evaluate(Number.NEGATIVE_INFINITY), 0);
  assert.equal(evaluate(3), 3);
});

test('guarding fails loudly if the bloom shader stops reading its input the known way', () => {
  assert.throws(() => guardedHighPass('void main(){ gl_FragColor = vec4(0.0); }'));
});

test('every tap of the lens pass goes through the finite guard', () => {
  const fragment = createLensShader().fragmentShader;
  const reads = fragment.split('texture2D(tDiffuse').length - 1;
  assert.equal(reads, 1);
  assert.ok(fragment.includes(finiteRgb('tap')));
});

test('the lens draws no lines over the picture, speed shows in the blur alone', () => {
  assert.ok(!/speed ?lines?/i.test(createLensShader().fragmentShader));
});

test('the lens computes its droplet layers only while drops show', () => {
  const fragment = createLensShader().fragmentShader;
  const main = fragment.slice(fragment.indexOf('void main(){'));
  const guard = main.indexOf(`if(${LENS_DROPS} > 0.0){`);
  const close = main.indexOf('}', guard);
  const calls = [...main.matchAll(/dropLayer\(vUv/g)].map((match) => match.index ?? -1);
  assert.ok(guard > 0 && main.indexOf('vec3 drop = vec3(0.0);') < guard);
  assert.equal(calls.length, 2);
  for (const at of calls) assert.ok(at > guard && at < close);
});

test('the wind blows the drops off the lens little by little', () => {
  assert.deepEqual([0, ...LENS_DROPLETS.blown].map(dropsLeft), [1, 1, 0]);
  let before = 1;
  for (let speed = 0; speed <= 60; speed += 0.5) {
    const left = dropsLeft(speed);
    assert.ok(left <= before && before - left < 0.05, `${speed} m/s: ${before} to ${left}`);
    before = left;
  }
});

test('wide driving lenses bend more gently at parking FOV and stay bounded at boost', () => {
  assert.ok(barrelStrength(60) < barrelStrength(74));
  assert.equal(barrelStrength(20), barrelStrength(40));
  assert.equal(barrelStrength(78), barrelStrength(95));
  assert.ok(barrelStrength(95) < 0.05);
});

test('edge blur builds with speed, jumps with nitro and stays off when standing or reversing', () => {
  for (const speed of [-40, 0]) assert.equal(edgeBlur(0, speed, true), 0);
  assert.equal(edgeBlur(0, EDGE_BLUR.onset, false), 0);
  let last = 0;
  for (let speed = EDGE_BLUR.onset + 2; speed <= EDGE_BLUR.peak; speed += 2) {
    const blur = edgeBlur(0, speed, false);
    assert.ok(blur > last);
    last = blur;
  }
  assert.ok(edgeBlur(0, 45, false) < edgeBlur(0, 45, true));
  assert.equal(edgeBlur(1, EDGE_BLUR.peak, true), EDGE_BLUR.trail + EDGE_BLUR.nitro);
});

test('edge blur leaves the player car sharp with and without scene depth', () => {
  const shader = createLensShader().fragmentShader;
  assert.ok(shader.includes('bool inside = uShutter > 0.0 ? insideVehicle(source, depth) : vehicleOnRay(source);\n  Rim rim = Rim(inside ? 1.0 : 0.0, depth, colour);'));
  assert.ok(shader.includes('edge > 0.0) && (rim.share < 1.0 || open)){'));
});

test('wings, nozzle and bow count as the car while they are out, and cost nothing while they are folded', () => {
  const shader = createLensShader().fragmentShader, inside = shader.slice(shader.indexOf('bool insideVehicle('), shader.indexOf('int moverAt('));
  assert.ok(inside.includes('if(uCraft.x > 0.0 && dot(uCraftSea, vec4(place, 1.0)) < 0.0) return false;\n  if(uCraft.x > 0.0 && withinCraft(place)) return true;\n  return withinCar('), 'the sea first, then the craft, then the car');
  assert.ok(shader.includes('if(uCraft.x > 0.0 && craftOnRay('));
  assert.equal(shader.split('withinCraft(').length, 3);
  assert.equal(shader.split('craftOnRay(').length, 3);
  assert.ok(shader.includes('return place.z < uCraft.y && all('), 'the fire begins behind the nozzle');
  let vectors = 0;
  for (const [, kind = '', list = ''] of shader.matchAll(/uniform\s+(\w+)\s+([^;]+);/g)) for (const name of list.split(',')) vectors += kind.startsWith('sampler') ? 0 : Number(name.match(/\[(\d+)\]/)?.[1] ?? 1) * (kind === 'mat4' ? 4 : 1);
  assert.ok(vectors > 100 && vectors < LEAST_UNIFORMS - 30, `${vectors} of the ${LEAST_UNIFORMS} every phone has`);
});

test('beside a turning wing the lens looks along the way that wing itself moves', () => {
  const shader = createLensShader().fragmentShader, camera = new THREE.PerspectiveCamera(60, 1.8, 0.3, 1600), craft = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.1, Math.PI, 0.7, 'YXZ')).setPosition(0, 28, -11), { level } = CRAFT_BOXES;
  assert.ok(shader.includes(`depth = (${level} * from.w - from.y) * 0.5 / (abs(room) > 0.000001 ? room : 0.000001);`) && shader.includes('return swingTrail(uv, clamp(depth, uCraft.z, uCraft.w)) * 0.5;') && shader.includes('if(winged) reach = wingTrail(uv);'));
  camera.position.set(0, 31, 0);
  camera.updateMatrixWorld();
  const fromClip = new THREE.Matrix4().copy(craft).invert().multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse), { elements } = fromClip;
  for (const x of [-4.4, -2, 0.5, 3.3]) {
    const seen = new THREE.Vector3(x, level, -0.5).applyMatrix4(craft).project(camera), from = new THREE.Vector4(seen.x, seen.y, -1, 1).applyMatrix4(fromClip);
    assert.ok(Math.abs((level * from.w - from.y) * 0.5 / (elements[9] - level * elements[11]) - (seen.z * 0.5 + 0.5)) < 1e-6, `${x}`);
  }
});

test('exhaust fire stays as sharp as the car it comes from, and the road behind it keeps its blur', () => {
  const shader = createLensShader().fragmentShader, main = shader.slice(shader.indexOf('void main()'));
  const [x, y, z] = SHUTTER.fireCentre, [wide, tall, long] = SHUTTER.fireHalfExtents, [side, , half] = SHUTTER.carHalfExtents;
  assert.ok(z + long > -half && z - long < -half);
  assert.ok(Math.abs(x) + wide < side / 2 && y - tall > SHUTTER.carCentreY - SHUTTER.carHalfExtents[1]);
  assert.match(shader, /bool insideVehicle[^}]+\|\| exhaustFire\(place\);/);
  const steps = ['exhaustFire(place) && moverAt(source, depth) < 0', 'fire = colour;', 'depth = behindFire(source, depth, place.x);', 'behind = shutterBlur(source, rim.depth, colour, inside ? 0.0 : known', 'colour = overRim(rim, colour, behind, inside, streaked);', 'if(known < 0.5) colour = mix(colour, fire + colour * clamp(1.0 - fire.b'].map((step) => main.indexOf(step));
  assert.ok(steps.every((at, index) => at > (steps[index - 1] ?? 0)), `${steps}`);
  assert.ok(shader.includes('vec3 colour = lensTexel(at);'));
  assert.ok(main.includes('known = 0.0;') && shader.includes('vec4 sum = vec4(sharp, 1.0) * (known * ownRate * 0.5), front = vec4(0.0)'));
  assert.ok(shader.includes('sum.a > 0.0 ? sum.rgb / sum.a : front.a > 0.0 ? front.rgb / front.a : sharp;'), 'at the rim of the flame a blur that finds only nearer road takes its colour from that road, not from the black it starts with');
});

function wholeNumbers(shader: string): string[] {
  return [...shader.matchAll(/\b(?:smoothstep|clamp|mix|step|pow)\(/g)].flatMap(({ index, 0: call }) => {
    const parts: string[] = [];
    let depth = 0, part = '';
    for (const sign of shader.slice(index + call.length)) {
      if (sign === ')' && depth === 0) break;
      depth += sign === '(' ? 1 : sign === ')' ? -1 : 0;
      if (sign === ',' && depth === 0) {
        parts.push(part);
        part = '';
      } else part += sign;
    }
    parts.push(part);
    return parts.some((value) => /^\s*-?\d+\s*$/.test(value)) ? [`${call}${parts.join(',')})`] : [];
  });
}

test('no whole number slips into the picture passes, a graphics card would refuse them and show a black screen', () => {
  assert.deepEqual(wholeNumbers('a = smoothstep(1.20, 3, x) + pow(dot(a, b), 2) + mix(vec3(0), b, 0.5);'), ['smoothstep(1.20, 3, x)', 'pow(dot(a, b), 2)']);
  const { material } = new OutputPass();
  gradeWorldOutput(material);
  for (const [name, shader] of Object.entries({ lens: createLensShader().fragmentShader, motion: MOTION_FRAGMENT, grade: material.fragmentShader })) assert.deepEqual(wholeNumbers(shader), [], name);
});

test('the road seen through the faint rim of a flame stays blurred, the flame itself stays whole', () => {
  const [, redder, brighter, share] = /float redder = (.+);\n  float brighter = (.+);\n  return (.+);/.exec(createLensShader().fragmentShader) ?? [];
  assert.ok(redder && brighter && share);
  type Light = Readonly<{ r: number; g: number; b: number }>;
  const flame = new Function('seen', 'behind', `const { max } = Math, weights = 0, dot = (light) => light.r * 0.2126 + light.g * 0.7152 + light.b * 0.0722, smoothstep = (low, high, value) => { const t = Math.min(Math.max((value - low) / (high - low), 0), 1); return t * t * (3 - 2 * t); }, redder = ${redder}, brighter = ${brighter}; return ${share};`) as (seen: Light, behind: Light) => number;
  const road: Light = { r: 0.2, g: 0.19, b: 0.18 }, streaked: Light = { r: 0.23, g: 0.22, b: 0.21 }, lamplit: Light = { r: 0.3, g: 0.03, b: 0.03 };
  assert.equal(flame(streaked, road), 0);
  assert.equal(flame({ r: 0.9, g: 0.4, b: 0.1 }, road), 1);
  assert.equal(flame({ r: 1.4, g: 0.6, b: 0.1 }, lamplit), 1);
});

test('the exhaust shimmer never drags a piece of the car over the road', () => {
  const shader = createLensShader().fragmentShader;
  assert.ok(shader.includes('if(!insideVehicle(0.5 + shimmer, texture2D(uHeatDepth, 0.5 + shimmer).x)) fromCentre = shimmer;'));
  assert.equal(shader.match(/heatDisplacement\(sceneUv\)/g)?.length, 1);
});

test('a course can lower how bright a pixel may be before it blooms', () => {
  const guarded = guardedHighPass(LuminosityHighPassShader.fragmentShader);
  assert.ok(guarded.includes(`uniform float ${BLOOM_CEILING};`));
  assert.ok(guarded.indexOf(BLOOM_FINITE_GUARD) < guarded.indexOf(`texel.rgb *= ${BLOOM_CEILING}`));
  assert.equal(bloomCeilingOf(null), HDR_CEILING);
  assert.equal(bloomCeilingOf(2.4), 2.4);
  for (const bad of [0, -3]) assert.equal(bloomCeilingOf(bad), BLOOM_CEILING_LEAST);
});

test('a pure red lamp blooms by the strength of its colour, sunlit paint does not', () => {
  const guarded = guardedHighPass(LuminosityHighPassShader.fragmentShader), lamp = TAIL_LAMP.core * TAIL_LAMP.night;
  assert.ok(!guarded.includes(BLOOM_LUMA_READ) && guarded.includes(`${BLOOM_HUE_SHARE} * ( max( texel.r, max( texel.g, texel.b ) ) - min( texel.r, min( texel.g, texel.b ) ) )`));
  const weight = (red: number, green: number, blue: number): number => Math.max(0.2126 * red + 0.7152 * green + 0.0722 * blue, BLOOM_HUE_SHARE * (Math.max(red, green, blue) - Math.min(red, green, blue)));
  assert.ok(weight(lamp, lamp * 0.009, lamp * 0.003) > RENDER.bloomThreshold && 0.2126 * lamp < RENDER.bloomThreshold);
  assert.ok(weight(1.4, 0.4, 0.1) < RENDER.bloomThreshold);
  assert.throws(() => guardedHighPass(LuminosityHighPassShader.fragmentShader.replace(BLOOM_LUMA_READ, 'float v = 1.0;')));
});

test('colour fringes add only what the shift changes, so blurred edges keep their own colour', () => {
  const fragment = createLensShader().fragmentShader;
  assert.ok(fragment.includes('vec3 straight = lensTap(source);'));
  for (const channel of ['r', 'b']) assert.ok(new RegExp(`colour\\.${channel} \\+ \\(lensTap\\(source [+-] shift\\)\\.${channel} - straight\\.${channel}\\)`).test(fragment), channel);
});

test('what is close to the eye goes soft over the finished road behind it, and outside the car nothing is asked', () => {
  const { fragmentShader, uniforms } = createLensShader(), main = fragmentShader.slice(fragmentShader.indexOf('void main()'));
  assert.equal(uniforms[LENS_NEAR_FOCUS]?.value, 0);
  const steps = ['colour = overRim(', 'colour = swungCar(', 'colour += coastalScatter(source);', `if(${LENS_NEAR_FOCUS} > 0.0) colour = nearFocus(source, colour);`, 'float luma = dot(colour, '].map((step) => main.indexOf(step));
  assert.ok(steps.every((at, index) => at > (steps[index - 1] ?? 0)), `${steps}`);
  assert.equal(fragmentShader.split('nearFocus(').length, 3);
});

test('nearby cars carry their own motion through the blur, and none are read when none are given', () => {
  const { fragmentShader, uniforms } = createLensShader();
  assert.equal(uniforms['uMovers']?.value, 0);
  assert.match(fragmentShader, /if\(i >= uMovers\) break;/);
  assert.match(fragmentShader, /if\(mover < 0\) return shutterTrail\(uv, depth\);/);
  assert.match(fragmentShader, /if\(local\.w <= 0\.0\) continue;/);
  for (const name of ['uMoverFromClip', 'uMoverPreviousClip', 'uMoverBounds', 'uMoverSizes']) assert.equal(uniforms[name]?.value.length, SHUTTER.movers);
});

const partOf = (shader: string, name: string, from = name): string => {
  const start = shader.indexOf(from, shader.indexOf(name));
  return shader.slice(start, shader.indexOf('\n}', start));
};

test('the blur reads the motion of each pixel it crosses and never works it out again', () => {
  const shader = createLensShader().fragmentShader;
  for (const part of [partOf(shader, 'vec2 passingTrail(', 'for(int i = 0;'), partOf(shader, 'vec4 blurTap(')]) {
    assert.equal(part.split('texelFetch(uMotion').length - 1, 1);
    assert.ok(part.includes('seen.x >= 0.0 &&'));
    for (const work of ['moverAt(', 'insideVehicle(', 'trailOf(', 'shutterTrail(', 'uHeatDepth']) assert.ok(!part.includes(work), work);
  }
});

test('the blur takes every sample without a branch and asks for the picture size once', () => {
  const shader = createLensShader().fragmentShader, loop = partOf(shader, 'vec3 shutterBlur(', 'for(int i = 0;');
  for (const part of [partOf(shader, 'vec2 passingTrail('), partOf(shader, 'vec4 blurTap('), loop]) assert.doesNotMatch(part, /\bif\(|continue|break|textureSize/);
  assert.equal(SHUTTER.velocitySamples % 2, 0);
  assert.ok(loop.startsWith(`for(int i = 0; i < ${SHUTTER.velocitySamples}; i += 2){`));
  assert.equal(loop.split('sum += blurTap(').length - 1, 2);
});

const BLUR = createLensShader().fragmentShader;
const blurLine = (name: string): string => {
  const at = BLUR.indexOf(name, BLUR.indexOf('vec2 passingTrail(')) + name.length;
  return BLUR.slice(at, BLUR.indexOf(';', at));
};
const GLSL_MATHS = 'const { min, max, floor, abs } = Math, float = (value) => value, clamp = (value, low, high) => min(max(value, low), high), exp2 = (value) => 2 ** value, mod = (value, by) => value - floor(value / by) * by;';
const probeAt = new Function('i', `${GLSL_MATHS} return ${blurLine('float share = ')};`) as (i: number) => number;
const tapWeigh = new Function('here', 'away', 'ownRate', 'trail', 'seen', `${GLSL_MATHS} const counts = true, rate = 2 / max(trail, 0.5), gap = ${blurLine('gap = ')}, over = ${blurLine('float over = ')}, under = ${blurLine('float under = ')}, ahead = ${blurLine('float ahead = ')}; seen.w = -1; return [over - ahead + under, ahead];`) as (here: number, away: number, ownRate: number, trail: number, seen: { x: number }) => [number, number];
const coverOf = new Function('front', 'passing', `${GLSL_MATHS} return ${blurLine('float cover = ')};`) as (front: { a: number }, passing: number) => number;

interface Seen { readonly trail: number; readonly depth: number; readonly light: number }
function blurred(at: number, scene: (spot: number) => Seen): number {
  const mine = scene(at), taps = SHUTTER.velocitySamples, longest = 170;
  let trail = mine.trail;
  for (let i = 0; i < SHUTTER.nearSearch; i++) {
    const away = longest * probeAt(i), passing = scene(at + away).trail;
    if (passing > trail * SHUTTER.longerTrail && Math.abs(away) < passing / 2 + 1) trail = passing;
  }
  const ownRate = 2 / Math.max(mine.trail, 0.5), front = { a: 0, light: 0 };
  let whole = ownRate / 2, light = mine.light * whole;
  for (let i = 0; i < taps; i += 2) {
    [[trail, (i + 0.5) / taps - 0.5, 1], [mine.trail, (i + 1.5) / taps - 0.5, 0]].forEach(([long = 0, share = 0, counts = 0]) => {
      const seen = scene(at + long * share), [weight, ahead] = tapWeigh(mine.depth, long * Math.abs(share), ownRate, seen.trail, { x: seen.depth });
      light += seen.light * weight;
      whole += weight;
      front.a += ahead * counts;
      front.light += seen.light * ahead * counts;
    });
  }
  return front.a > 0 ? light / whole + (front.light / front.a - light / whole) * coverOf(front, trail) : light / whole;
}

test('what passes close by smears over the world behind it, so no outline stays cut out while its inside is blurred', () => {
  for (const [trail, slow] of [[20, 1], [40, 2], [90, 5]] as const) {
    const wall = (at: number): Seen => at < 0 ? { trail, depth: 400 / trail, light: 1 } : { trail: slow, depth: 600, light: 0 }, seen = Array.from({ length: trail * 2 }, (_, i) => blurred(i - trail + 0.5, wall));
    seen.forEach((light, i) => assert.ok(i === 0 || light <= (seen[i - 1] ?? 0) + 1e-9 && (seen[i - 1] ?? 0) - light < 0.32, `${trail} over ${slow}, ${i - trail}: ${seen[i - 1]} ${light}`));
    assert.ok((seen[Math.round(trail * 0.95)] ?? 0) < 0.8 && (seen[Math.round(trail * 1.1)] ?? 0) > 0.2 && (seen[trail * 2 - 1] ?? 1) < 0.01, `${trail}`);
  }
});

test('a pole that streaks by gives the picture as much light as one standing still', () => {
  for (const wide of [6, 12, 20]) {
    const pole = (at: number): Seen => Math.abs(at) < wide / 2 ? { trail: 40, depth: 10, light: 1 } : { trail: 2, depth: 600, light: 0 };
    const whole = Array.from({ length: 120 }, (_, i) => blurred(i - 59.5, pole)).reduce((sum, light) => sum + light, 0);
    assert.ok(whole > wide * 0.8 && whole < wide * 1.15, `${wide}: ${whole}`);
  }
});

test('the glow of a light fades out before the light leaves the picture', () => {
  const guarded = guardedHighPass(LuminosityHighPassShader.fragmentShader);
  assert.ok(guarded.indexOf('float v = ') < guarded.indexOf(BLOOM_EDGE_FADE) && guarded.indexOf(BLOOM_EDGE_FADE) < guarded.indexOf('gl_FragColor'));
  const [across, up] = BLOOM_EDGE, perFrame = 0.034;
  assert.ok(across / perFrame > 3 && up / perFrame > 3 && across < 0.2 && up < 0.25);
});
