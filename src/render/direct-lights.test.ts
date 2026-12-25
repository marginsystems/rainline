import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { changeDirectLights, skipUnlitDirectLights } from './direct-lights.ts';

const DIRECT_CALLS = /RE_Direct\( directLight,/g, GUARDED_CALLS = /if \( directLight\.visible \) RE_Direct\( directLight,/g;
const AREA_SUNS = '#if ( NUM_SUN_LIGHTS > 0 )', SUNS = /#if \( NUM_DIR_LIGHTS > 0 \)[^\n]* && defined\( RE_Direct \)/;
const chunk = THREE.ShaderChunk.lights_fragment_begin, lit = skipUnlitDirectLights(chunk), loop = lit.slice(lit.indexOf('#define BEAMS'), lit.indexOf(AREA_SUNS));
const order = (text: string, ...parts: readonly string[]): void => { parts.reduce((from, part) => { const at = text.indexOf(part, from); assert.ok(at >= from, part); return at + part.length; }, 0); };

test('lamps, beams and the sun share one loop, and a light that adds nothing is skipped', () => {
  assert.equal(chunk.match(DIRECT_CALLS)?.length, 4);
  assert.equal(lit.match(DIRECT_CALLS)?.length, lit.match(GUARDED_CALLS)?.length);
  assert.equal(loop.match(DIRECT_CALLS)?.length, 1);
  assert.equal(loop.match(/for \(/g)?.length, 1);
  assert.doesNotMatch(loop, /unroll_loop|UNROLLED_LOOP_INDEX/);
  assert.match(loop, /for \( int i = 0; i < NUM_POINT_LIGHTS \+ BEAMS \+ int\( SUN_JOINS \); i \+\+ \) \{/);
});

test('a dark lamp is passed over before its distance or cone is worked out', () => {
  order(loop, 'if ( lampColour == vec3( 0.0 ) ) continue;', 'vec3 lampWay = lampAt - geometryPosition;', 'getDistanceAttenuation(', 'RE_Direct( directLight,');
});

test('a lamp shines every way: its cone is open whatever the direction', () => {
  const [, from = NaN, to = NaN] = (/lampCone = vec2\( - ([\d.]+), - ([\d.]+) \)/.exec(loop) ?? []).map(Number);
  assert.equal(THREE.MathUtils.smoothstep(0, -from, -to), 1);
  assert.match(loop, /lampAxis = vec3\( 0\.0 \);/);
});

test('the shadow of the sun is read once, before the loop, just as three reads it', () => {
  const read = (text: string): string | undefined => /getShadow\( directionalShadowMap\[[^;]+\) : 1\.0;/.exec(text)?.[0].replaceAll('[ i ]', '[ 0 ]');
  assert.equal(read(loop), read(chunk));
  order(loop, 'getShadow( directionalShadowMap[ 0 ]', 'for ( int i = 0;', 'directLight.color *= sunOpen;');
});

test('several suns are lit as three lights them, one alone is not lit twice, and the rest of the text is unchanged', () => {
  const after = (text: string): string => text.slice(text.indexOf(AREA_SUNS)).replace(SUNS, '').replaceAll('if ( directLight.visible ) RE_Direct(', 'RE_Direct(');
  assert.equal(after(lit), after(chunk));
  assert.match(lit, /#if \( NUM_DIR_LIGHTS > 0 \) && ! SUN_JOINS && defined\( RE_Direct \)/);
  assert.equal(lit.slice(0, lit.indexOf('#define BEAMS')), chunk.slice(0, chunk.indexOf('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )')));
});

test('changing the lights chunk twice changes nothing more', () => {
  assert.equal(skipUnlitDirectLights(lit), lit);
  const change = { sun: 'sunny();', lamp: 'dimmed();' };
  assert.equal(changeDirectLights(lit, change), changeDirectLights(chunk, change));
});

test('a material changes the sun and the lamps right after they are worked out, wherever the sun is lit', () => {
  const next = changeDirectLights(chunk, { sun: 'sunny();', lamp: 'dimmed();' });
  assert.equal(next.match(/getDirectionalLightInfo\( directionalLight, directLight \);\s+sunny\(\);/g)?.length, 2);
  assert.equal(next.match(/directLight\.visible = \( directLight\.color != vec3\( 0\.0 \) \);\s+dimmed\(\);/g)?.length, 1);
  assert.doesNotMatch(changeDirectLights(chunk, { sun: 'sunny();' }), /dimmed/);
  assert.throws(() => changeDirectLights('void main() {}', { sun: '' }), /the direct lights have no/);
});

test('a material may keep the sun out of the loop and leave out the beams', () => {
  const next = changeDirectLights(chunk, { sun: 'sunny();', sunApart: true, beams: false });
  assert.match(next, /#define SUN_JOINS \( 0 == 1 \)/);
  assert.match(next, /#define BEAMS 0\n/);
  assert.equal(next.match(/#define (SUN_JOINS|BEAMS)/g)?.length, 2);
});
