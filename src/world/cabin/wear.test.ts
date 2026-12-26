import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOLD_GLSL, GLOVE_DECLARE, GLOVE_HIDE, GLOVE_RELIEF, GLOVE_SURFACE, GLOVE_VERTEX, WAVE_GLSL, WEAR, WEAR_DECLARE, WEAR_SHINE, WEAR_SURFACE, wearVertex, wearWave } from './wear.ts';
import { RIM } from './rim.ts';
import { TRIM } from './trim.ts';

const vertex = wearVertex({ nap: 'isNap', sleeve: 'isSleeve', leather: 'isLeather', stitch: 'isStitch', metal: 'isMetal', vinyl: 'isVinyl' });
const texts = { declare: WEAR_DECLARE, surface: WEAR_SURFACE, shine: WEAR_SHINE, vertex: vertex.declare, shape: vertex.shape, gloveDeclare: GLOVE_DECLARE, glove: GLOVE_SURFACE, gloveVertex: GLOVE_VERTEX.declare, gloveShape: GLOVE_VERTEX.shape };
const pictures = { hide: GLOVE_HIDE, relief: GLOVE_RELIEF };
const spots = Array.from({ length: 400 }, (_, i) => [i * 0.137 - 20, i * 0.0713 + 3, i * -0.0391] as const);

test('the wave stays between its two ends and repeats after one turn', () => {
  for (const [x, y, z] of spots) {
    const [, , , height] = wearWave([x, y, z]), [, , , again] = wearWave([x + 1, y - 2, z + 3]);
    assert.ok(Math.abs(height) < 1.75, `${height}`);
    assert.ok(Math.abs(height - again) < 1e-9);
  }
});

test('the wave has no step, not even where one turn meets the next', () => {
  let last = wearWave([0, 0, 0])[3];
  for (let turn = 0; turn < 3; turn += 0.001) {
    const now = wearWave([turn, turn * 0.7, turn * 0.31])[3];
    assert.ok(Math.abs(now - last) < 0.02, `${turn}: ${last} to ${now}`);
    last = now;
  }
});

test('the slope the wave gives points up the hill it draws', () => {
  const step = 1e-4;
  for (const [x, y, z] of spots) {
    const [dx, dy, dz] = wearWave([x, y, z]), rise = ([a, b, c]: readonly [number, number, number]): number => (wearWave([x + a, y + b, z + c])[3] - wearWave([x - a, y - b, z - c])[3]) / (step * 4 * Math.PI);
    for (const [given, real] of [[dx, rise([step, 0, 0])], [dy, rise([0, step, 0])], [dz, rise([0, 0, step])]] as const) assert.ok(Math.abs(given - real) < 0.3, `${given} and ${real}`);
  }
});

test('the marks of a triangle can be told apart', () => {
  const marks = Object.values(WEAR.marks);
  assert.equal(new Set(marks).size, marks.length);
  for (const mark of marks) assert.ok(Number.isInteger(mark) && mark > 0 && vertex.shape.includes(`${mark}.0`));
});

test('every number in the shaders is written as a decimal', () => {
  for (const [name, text] of Object.entries({ ...texts, ...pictures })) for (const [found] of text.matchAll(/(?:smoothstep|clamp|mix|step|max|min|pow|vec[234])\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g)) assert.doesNotMatch(found, /(?<![\w.[])(?<!\[ )\d+(?![\w.\]])(?! \])/, `${name}: ${found}`);
});

test('the shaders are whole: brackets close and no value is missing', () => {
  for (const [name, text] of Object.entries({ ...texts, ...pictures })) {
    for (const [open, close] of [['(', ')'], ['{', '}'], ['[', ']']] as const) assert.equal(text.split(open).length, text.split(close).length, `${name} leaves ${open} open`);
    assert.doesNotMatch(text, /undefined|NaN|Infinity/, name);
  }
});

const declared = (text: string): readonly string[] => {
  let braces = 0;
  return text.split('\n').flatMap((line) => {
    const names = braces === 0 ? [...line.matchAll(/\b(?:float|vec[234]|mat3) (\w+) =|, (wear\w+) =/g)].map((found) => found[1] ?? found[2] ?? '') : [];
    braces += line.split('{').length - line.split('}').length;
    return names;
  });
};

test('what the shaders add to the main program carries its own names, each once', () => {
  for (const text of [WEAR_SURFACE, `${GLOVE_HIDE}${GLOVE_RELIEF}${GLOVE_SURFACE}`]) {
    const names = declared(text);
    assert.ok(names.length > 6, names.join());
    assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), []);
    for (const name of names) assert.match(name, /^wear/);
  }
});

test('the wear costs arithmetic only and fades before it is finer than the picture', () => {
  for (const [name, text] of Object.entries(texts)) assert.doesNotMatch(text, /texture/, name);
  for (const text of [WEAR_SURFACE, GLOVE_SURFACE]) assert.ok(text.includes('dFdx(') && text.includes('dFdy(') && !text.slice(0, text.indexOf('dFdy(')).includes('if ('));
  for (const [from, to] of [WEAR.fine.gone, WEAR.dash.pucker.gone, WEAR.glove.crack.gone, WEAR.sleeve.knit.gone, WEAR.sleeve.rib.gone, WEAR.sleeve.yarn.gone, WEAR.vinyl.gone, WEAR.dash.grain.gone]) assert.ok(from > 0 && to > from && to < 0.5);
});

test('the sleeve moves away from the middle of the arm, so points that lie together stay together', () => {
  assert.ok(vertex.shape.includes('transformed += (vec3(around.x, 0.0, 0.0)') && !vertex.shape.includes('transformed += normal'));
  assert.ok(FOLD_GLSL.startsWith(WAVE_GLSL) && FOLD_GLSL.includes('float wearSlack(float along)'));
  const { axis, side, wheel, high } = WEAR.sleeve, dot = (a: readonly number[], b: readonly number[]): number => a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);
  for (const way of [axis, side, wheel]) assert.ok(Math.abs(Math.hypot(...way) - 1) < 1e-3);
  assert.ok(Math.abs(dot(axis, side)) < 1e-3);
  assert.ok(Math.max(...high.metres) < 0.006 && high.cuff[0] < high.cuff[1] && high.cuff[1] <= high.wrist[0] && high.wrist[1] <= high.elbow[0]);
});

test('the knitting closes around the arm and gives way to the ribs of the cuff', () => {
  const { knit, rib, high } = WEAR.sleeve, around = Math.PI * 2 * 0.045;
  for (const count of [knit.columns, rib.count]) assert.ok(Number.isInteger(count) && count > 0);
  assert.ok(rib.from[0] < rib.from[1] && rib.from[0] > high.cuff[1] && rib.from[1] < high.wrist[0]);
  assert.ok(rib.tone + WEAR.sleeve.fluff < 1 && knit.tone[0] + knit.tone[1] < 1);
  assert.ok(around / rib.count < 0.003 && around / knit.columns < 0.0035 && 1 / knit.rows < 0.0035);
});

test('one seam runs along the sleeve: a groove between two rows of stitches, drawn on the wool and never finer than a pixel', () => {
  const { seam: { turn, groove, dark, lap, thread, pucker }, wool } = WEAR.sleeve;
  assert.ok(Math.abs(turn) < 0.45 && groove < lap.wide && lap.wide < thread.beside && thread.beside + thread.half < pucker.reach && dark > 0.4 && dark < 0.9);
  assert.ok(thread.long > 0.5 && thread.long < 0.85 && thread.every > thread.half * 6 && thread.gone[0] < thread.gone[1] && Math.max(...wool) * (1 + thread.tone) < 0.2, 'the thread is lighter than the wool and never shines');
  for (const width of [groove, thread.half]) assert.ok(WEAR_SURFACE.includes(`* min(${width * 2} / seamSoft, 1.0)`));
  assert.ok(WEAR_SURFACE.indexOf('float seamAway = ') < WEAR_SURFACE.indexOf('climb.xy = vec2(climb.x * vTwist.x'));
});

test('the glove is darkest where it presses on the rim and where the sleeve covers it, and an open hand lifts the first', () => {
  const { press, cuff } = WEAR.glove, near = (gap: number): number => 1 - press.dark * Math.exp(-gap / press.wide), [toward, , back] = cuff.along;
  assert.ok(near(0) < 0.45 && near(0.005) > near(0) && near(0.02) > 0.95 && press.tube > 0.015 && press.open[0] < press.open[1]);
  assert.ok(Math.abs(Math.hypot(...cuff.along) - 1) < 0.001 && back > 0 && toward > 0 && cuff.from[0] < cuff.from[1] && cuff.round[0] < cuff.round[1] && cuff.dark < 0.8);
  assert.ok(GLOVE_SURFACE.includes('exp(-wearGap * ') && GLOVE_SURFACE.includes('abs(vWear.x)') && GLOVE_DECLARE.includes('uniform float uOpen;'));
});

test('only the light hide of the glove is lifted out of its creases, never the red thread or the black patches', () => {
  const { hue, green, least, lift, luma, yellow } = WEAR.glove.hide, ramp = (from: number, to: number, at: number): number => Math.min(Math.max((at - from) / (to - from), 0), 1);
  const beige = ([r, g, b]: readonly [number, number, number]): number => ramp(hue[0], hue[1], (r - b) / r) * (1 - ramp(hue[2], hue[3], (r - b) / r)) * ramp(green[0], green[1], g / r);
  assert.ok(beige([0.45, 0.38, 0.25]) > 0.9);
  for (const colour of [[0.6, 0.05, 0.03], [0.05, 0.05, 0.053], [0.2, 0.06, 0.055]] as const) assert.ok(beige(colour) < 0.05, colour.join());
  assert.ok(least > 0 && lift > 0 && lift < 1 && luma > 0 && GLOVE_HIDE.includes('pow(max('));
  assert.ok(yellow.from[0] > hue[1] && yellow.from[1] > yellow.from[0] && yellow.calm < 0.7 && GLOVE_HIDE.indexOf('vec3(wearLuma)') < GLOVE_HIDE.indexOf('diffuseColor.rgb *= '), 'only the ochre of the palm is calmed, the light hide keeps its colour');
});

test('metal shines unevenly but never brighter than before, and everything else keeps its shine', () => {
  const { shine: { least, from }, tone: [middle, broad, small] } = WEAR.metal;
  assert.ok(least > 0 && least < 1 && from[0] < from[1]);
  assert.ok(middle + broad + small <= 1.001 && middle - broad - small > 0.3);
  assert.ok(WEAR_SURFACE.includes(`wearShine = 1.0, wearHeld = ${1 / WEAR.held}.0;`) && WEAR_SURFACE.split('wearShine = ').length === 3);
  assert.ok(WEAR_SHINE.includes('reflectedLight.directSpecular *= wearShine / (1.0 + wearHeld * '));
});

test('sunlight is held back everywhere, the brighter the more, and tan leather stays brighter in it than black suede', () => {
  const { sunlit } = WEAR.leather, lit = (light: number): number => light / (1 + light / sunlit);
  assert.ok(sunlit > 0.04 && sunlit < 0.3 && WEAR_SURFACE.includes(`wearHeld = ${1 / sunlit}.0;`));
  assert.ok(WEAR.held < WEAR.suede.sunlit && WEAR.suede.sunlit < sunlit && WEAR.black.bright <= 0.3 && WEAR_SURFACE.includes(`wearHeld = ${1 / WEAR.suede.sunlit};`) && WEAR_SURFACE.split('wearHeld = ').length === 5);
  for (let light = 0; light < 2; light += 0.01) assert.ok(lit(light + 0.01) > lit(light) && lit(light) < sunlit);
  for (const kind of ['directDiffuse', 'directSpecular']) assert.ok(WEAR_SHINE.includes(`wearHeld * dot(reflectedLight.${kind}, `));
});

test('the rim is polished where the hands slide, and nowhere on the dash', () => {
  const { deep, wide, turn, spread, tone, rough } = WEAR.polish, shine = (turned: number): number => Math.exp(-(((Math.abs(turned) - turn) / spread) ** 2));
  assert.ok(shine(turn) === 1 && shine(0) < 0.01 && shine(Math.PI * 0.8) < 0.01);
  assert.ok(deep < -WEAR.dash.behind && wide < RIM.radius / 4 && tone < 0.5 && rough > 0.3);
  assert.ok(WEAR_SURFACE.indexOf('float polished = clamp(') > WEAR_SURFACE.indexOf('float wearCrack = '));
});

test('the tips of the fingers are darker than the back of the hand and never black', () => {
  const { tip, soft, relief } = WEAR.glove;
  assert.ok(tip.from[0] < tip.from[1] && tip.from[1] < RIM.radius && Math.min(...tip.colour) > 0.4 && Math.max(...tip.colour) < 0.75);
  assert.ok(soft < 0.5 && relief > 1, 'the seams of the picture stay visible');
});

test('black trim stays dark in the sun, tan leather and pale buttons take all of it', () => {
  const { sun, nap, tan, pale } = WEAR.black, [red, , blue] = TRIM.leather.colour;
  assert.ok(sun > 0.15 && sun < nap && nap < 0.7 && tan[0] < tan[1] && pale[0] < pale[1]);
  assert.ok((red - blue) / red > tan[1] && pale[0] > 0.1);
  assert.ok(WEAR_SURFACE.includes('float wearSun = mix(') && WEAR_SHINE.indexOf('directDiffuse *= wearSun;') < WEAR_SHINE.indexOf('directDiffuse /= '));
});
