import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOLD_GLSL, GLOVE_DECLARE, GLOVE_SURFACE, GLOVE_VERTEX, WAVE_GLSL, WEAR, WEAR_DECLARE, WEAR_SHINE, WEAR_SURFACE, wearVertex, wearWave } from './wear.ts';

const vertex = wearVertex({ nap: 'isNap', sleeve: 'isSleeve', leather: 'isLeather', stitch: 'isStitch', metal: 'isMetal', vinyl: 'isVinyl' });
const texts = { declare: WEAR_DECLARE, surface: WEAR_SURFACE, shine: WEAR_SHINE, vertex: vertex.declare, shape: vertex.shape, gloveDeclare: GLOVE_DECLARE, glove: GLOVE_SURFACE, gloveVertex: GLOVE_VERTEX.declare, gloveShape: GLOVE_VERTEX.shape };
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
  for (const [name, text] of Object.entries(texts)) for (const [found] of text.matchAll(/(?:smoothstep|clamp|mix|step|max|min|pow|vec[234])\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g)) assert.doesNotMatch(found, /(?<![\w.[])(?<!\[ )\d+(?![\w.\]])(?! \])/, `${name}: ${found}`);
});

test('the shaders are whole: brackets close and no value is missing', () => {
  for (const [name, text] of Object.entries(texts)) {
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
  for (const text of [WEAR_SURFACE, GLOVE_SURFACE]) {
    const names = declared(text);
    assert.ok(names.length > 6, names.join());
    assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), []);
    for (const name of names) assert.match(name, /^wear/);
  }
});

test('the wear costs arithmetic only and fades before it is finer than the picture', () => {
  for (const [name, text] of Object.entries(texts)) assert.doesNotMatch(text, /texture/, name);
  for (const text of [WEAR_SURFACE, GLOVE_SURFACE]) assert.ok(text.includes('dFdx(') && text.includes('dFdy(') && !text.slice(0, text.indexOf('dFdy(')).includes('if ('));
  for (const [from, to] of [WEAR.fine.gone, WEAR.dash.pucker.gone, WEAR.glove.crack.gone, WEAR.sleeve.knit.gone, WEAR.sleeve.rib.gone, WEAR.vinyl.gone]) assert.ok(from > 0 && to > from && to < 0.5);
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
  const { knit, rib, high } = WEAR.sleeve;
  for (const count of [knit.columns, rib.count]) assert.ok(Number.isInteger(count) && count > 0);
  assert.ok(rib.from[0] < rib.from[1] && rib.from[0] > high.cuff[1] && rib.from[1] < high.wrist[0]);
  assert.ok(rib.tone + WEAR.sleeve.fluff < 1 && knit.tone[0] + knit.tone[1] < 1);
});

test('metal shines unevenly but never brighter than before, and everything else keeps its shine', () => {
  const { least, from } = WEAR.metal.shine;
  assert.ok(least > 0 && least < 1 && from[0] < from[1]);
  assert.ok(WEAR_SURFACE.includes('wearShine = 1.0, wearHeld = 0.0;') && WEAR_SURFACE.split('wearShine = ').length === 3);
  assert.ok(WEAR_SHINE.includes('reflectedLight.directSpecular *= wearShine / (1.0 + wearHeld * '));
});

test('sunlight on the tan leather is held back, the brighter the more, and nothing else is', () => {
  const { sunlit } = WEAR.leather, lit = (light: number): number => light / (1 + light / sunlit);
  assert.ok(sunlit > 0.04 && sunlit < 0.3 && WEAR_SURFACE.includes(`wearHeld = ${1 / sunlit}.0;`));
  assert.ok(WEAR_SURFACE.includes('wearHeld = 0.0;') && WEAR_SURFACE.split('wearHeld = ').length === 3);
  for (let light = 0; light < 2; light += 0.01) assert.ok(lit(light + 0.01) > lit(light) && lit(light) < sunlit);
  for (const kind of ['directDiffuse', 'directSpecular']) assert.ok(WEAR_SHINE.includes(`wearHeld * dot(reflectedLight.${kind}, `));
});
