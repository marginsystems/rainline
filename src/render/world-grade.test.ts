import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { blendLooks, gradeWorldOutput, PLAIN_LOOK, setWorldLook, WORLD_GRADE_GLSL, type GradeLook } from './world-grade.ts';

const WARM: GradeLook = { shadows: [0.8, 1, 1.2], lights: [1.1, 1, 0.9], contrast: 1.2, saturation: 1.3, vibrance: 0.4, bright: [1.4, 0, 0.2], pale: 0.6, yellow: 0.5, leaves: 0.5 };

test('a blend starts at one look, ends at the other and passes half way', () => {
  assert.equal(blendLooks(PLAIN_LOOK, WARM, 0), PLAIN_LOOK);
  assert.equal(blendLooks(PLAIN_LOOK, WARM, 1), WARM);
  const half = blendLooks(PLAIN_LOOK, WARM, 0.5);
  assert.ok(Math.abs(half.shadows[0] - 0.9) < 1e-9);
  assert.ok(Math.abs(half.contrast - 1.1) < 1e-9);
  assert.ok(Math.abs(half.vibrance - 0.2) < 1e-9);
  assert.ok(Math.abs(half.bright[0] - 1.2) < 1e-9);
  assert.ok(Math.abs(half.pale - 0.3) < 1e-9);
  assert.ok(Math.abs(half.yellow - 0.25) < 1e-9);
  assert.ok(Math.abs(half.leaves - 0.25) < 1e-9);
});

test('the grade replaces the ACES branch of the output pass and only shows with a look', () => {
  const { material } = new OutputPass();
  gradeWorldOutput(material);
  assert.ok(material.fragmentShader.includes('worldGrade( gl_FragColor.rgb )'));
  assert.ok(material.fragmentShader.includes(WORLD_GRADE_GLSL));
  assert.equal(material.uniforms['uLookGraded']?.value, 0);
  setWorldLook(material, WARM);
  assert.equal(material.uniforms['uLookGraded']?.value, 1);
  assert.deepEqual(material.uniforms['uLookShape']?.value, [1.2, 1.3, 0.4]);
  assert.deepEqual(material.uniforms['uLookBright']?.value, WARM.bright);
  assert.equal(material.uniforms['uLookPale']?.value, WARM.pale);
  assert.equal(material.uniforms['uLookYellow']?.value, WARM.yellow);
  assert.equal(material.uniforms['uLookLeaves']?.value, WARM.leaves);
  setWorldLook(material, null);
  assert.equal(material.uniforms['uLookGraded']?.value, 0);
});

test('a brighter look rolls its highlights off to white without clipping or folding back', () => {
  const [, over, out] = /vec3 over = (.+);\n  return (.+);\n}$/.exec(WORLD_GRADE_GLSL) ?? [];
  assert.ok(over && out);
  const roll = new Function('lit', 'gain', `const { min, max } = Math, clamp = (value, low, high) => min(max(value, low), high), spare = gain - 1, over = ${over}; return ${out};`) as (lit: number, gain: number) => number;
  for (const gain of [1, 1.22, 1.32, 1.4]) {
    let last = 0;
    for (let lit = 0; lit <= gain; lit += 0.001) {
      const shown = roll(lit, gain);
      assert.ok(shown >= last - 1e-9 && shown <= 1 + 1e-9, `${lit} at gain ${gain} shows as ${shown}`);
      if (lit < 2 - gain) assert.ok(Math.abs(shown - lit) < 1e-9);
      last = shown;
    }
    assert.ok(Math.abs(roll(gain, gain) - 1) < 1e-9);
  }
});

test('yellow light turns to cream while leaves, orange paint and greys keep their colour', () => {
  const [, redder] = /redder = (.+);/.exec(WORLD_GRADE_GLSL) ?? [], [, golden] = /float golden = (.+);/.exec(WORLD_GRADE_GLSL) ?? [];
  assert.ok(redder && golden);
  const share = new Function('r', 'g', 'b', `const { min, max } = Math, smoothstep = (from, to, value) => { const t = min(max((value - from) / (to - from), 0), 1); return t * t * (3 - 2 * t); }, uLookYellow = 1, toned = { r, g, b }, strongest = max(r, g, b), level = r * 0.2126 + g * 0.7152 + b * 0.0722, redder = ${redder}; return ${golden};`) as (r: number, g: number, b: number) => number;
  assert.ok(share(0.5, 0.33, 0.15) > 0.7, 'a stone wall under a lamp');
  assert.ok(share(0.9, 0.8, 0.5) > 0.6, 'the sky beside the sun');
  assert.ok(share(0.2, 0.26, 0.05) < 0.01, 'a vine leaf');
  assert.ok(share(0.74, 0.81, 0.3) < 0.01, 'a vine leaf in full sun');
  assert.ok(share(0.7, 0.16, 0.04) < 0.01, 'orange paint');
  assert.equal(share(0.5, 0.5, 0.5), 0);
});

test('leaves in warm sunlight are spared from the cream, walls and sky are not', () => {
  const [, redder] = /redder = (.+);/.exec(WORLD_GRADE_GLSL) ?? [], [, sunlit] = /float sunlitLeaf = (.+);/.exec(WORLD_GRADE_GLSL) ?? [];
  assert.ok(redder && sunlit && WORLD_GRADE_GLSL.includes('golden *= 1.0 - uLookLeaves * max(sunlitLeaf, vivid);'));
  const spared = new Function('r', 'g', 'b', `const { min, max } = Math, smoothstep = (from, to, value) => { const t = min(max((value - from) / (to - from), 0), 1); return t * t * (3 - 2 * t); }, toned = { r, g, b }, strongest = max(r, g, b), redder = ${redder}; return ${sunlit};`) as (r: number, g: number, b: number) => number;
  assert.ok(spared(0.27, 0.24, 0.04) > 0.99, 'a vine in the sun');
  assert.ok(spared(0.12, 0.085, 0.022) > 0.5, 'a bush in the sun');
  for (const [r, g, b, name] of [[0.5, 0.33, 0.15, 'a stone wall under a lamp'], [0.9, 0.8, 0.5, 'the sky beside the sun'], [0.68, 0.46, 0.26, 'a rock in the sun'], [0.79, 0.51, 0.16, 'an ochre wall in the sun']] as const) assert.ok(spared(r, g, b) < 0.05, name);
});

test('a changed output shader fails loudly', () => {
  assert.throws(() => gradeWorldOutput(new THREE.ShaderMaterial({ fragmentShader: 'void main(){}' })), /anchor/);
});

test('between a leaf and the earth or rock behind it no pixel turns to cream, so plants get no pale rim', () => {
  const found = (name: string): string => new RegExp(`(?:float |, )${name} = (.+?)(?:, \\w+ = .+)?;`).exec(WORLD_GRADE_GLSL)?.[1] ?? '', read = (text: string): string => text.replaceAll(/max\(toned\.r, max\(toned\.g, toned\.b\)\)/g, 'strongest');
  const cream = new Function('r', 'g', 'b', `const { min, max } = Math, smoothstep = (from, to, value) => { const t = min(max((value - from) / (to - from), 0), 1); return t * t * (3 - 2 * t); }, uLookYellow = 1, toned = { r, g, b }, strongest = max(r, g, b), level = r * 0.2126 + g * 0.7152 + b * 0.0722, redder = (r - g) / strongest, noBlue = (min(r, g) - b) / strongest;
    return ${read(found('golden'))} * (1 - max(${found('sunlitLeaf')}, ${read(found('vivid'))}));`) as (r: number, g: number, b: number) => number;
  type Tone = readonly [number, number, number];
  const leaves: readonly Tone[] = [[0.27, 0.24, 0.04], [0.12, 0.085, 0.022]], grounds: readonly Tone[] = [[0.42, 0.2, 0.09], [0.27, 0.184, 0.104]];
  for (const leaf of leaves) for (const ground of grounds) {
    const most = Math.max(cream(...leaf), cream(...ground));
    for (let share = 0; share <= 1; share += 0.05) {
      const [r = 0, g = 0, b = 0] = leaf.map((part, i) => part + ((ground[i] ?? 0) - part) * share);
      assert.ok(cream(r, g, b) <= most + 0.25, `${leaf.join()} to ${ground.join()} at ${share.toFixed(2)}: ${cream(r, g, b).toFixed(2)} over ${most.toFixed(2)}`);
    }
  }
  assert.ok(cream(0.68, 0.46, 0.26) > 0.5 && cream(0.9, 0.8, 0.5) > 0.6, 'sunlit rock and the sky beside the sun still turn to cream');
});
