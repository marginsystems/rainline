import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { openModel } from '../../../tools/parcels.ts';
import { RENDER } from '../../render/stage.ts';
import { blankUniforms, CABIN_LIGHT, cabinDeclare, cabinFragment, cabinVertex, type Dress } from './light.ts';
import { paneThrough } from './openings.ts';
import { createCoats, sheetMarks, TRIM, trimDress } from './trim.ts';
import { WEAR, WEAR_SHINE, WEAR_SURFACE } from './wear.ts';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const front = paneThrough('front', [at(-0.57, -0.24, -1.16), at(1.25, -0.24, -1.16), at(1.04, 0.18, -0.44), at(-0.36, 0.18, -0.44)]);
const cells = Array.from({ length: TRIM.cells }, (_, i) => [0, 0, i / 10, i / 10]);

test('the model says where each picture lies on the sheet', () => {
  const trim = openModel(readFileSync('public/models/cockpit.glb')).head.materials?.find((material) => 'name' in material && material.name === 'Trim');
  assert.ok(trim && 'extras' in trim && typeof trim.extras === 'object' && trim.extras);
  const marks = sheetMarks({ name: 'Trim', userData: { ...trim.extras } });
  assert.equal(marks.cells.length, TRIM.cells);
  assert.equal(marks.cells[0]?.z, 0);
  for (const { x, y, z, w } of marks.cells.slice(1)) assert.ok(z > 0 && w > 0 && x >= 0 && y >= 0 && x + z <= 1 && y + w <= 1);
});

test('a model without its marks is an error, not a cabin in one colour', () => {
  assert.throws(() => sheetMarks({ name: 'Trim', userData: {} }), /Trim/);
  assert.throws(() => sheetMarks({ name: 'Trim', userData: { cells: cells.slice(1), bump: 1 } }), /Trim/);
  assert.throws(() => sheetMarks({ name: 'Trim', userData: { cells } }), /Trim/);
  assert.equal(sheetMarks({ name: 'Trim', userData: { cells, bump: 1.5 } }).bump, 1.5);
});

test('one shader draws leather, metal, lamps and needles', () => {
  const lamps = { uLamps: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Vector2() } }, dress = trimDress(sheetMarks({ name: 'Trim', userData: { cells, bump: 1.5 } }), new THREE.Texture(), lamps), { standard } = THREE.ShaderLib;
  const vertex = cabinVertex(standard.vertexShader, dress), fragment = cabinFragment(standard.fragmentShader, { panes: [front, front, front], declare: cabinDeclare([front, front, front], { at: at(0, 0, 0), axis: at(0, 0, 1) }), chunk: THREE.ShaderChunk.lights_fragment_begin }, dress);
  assert.ok(vertex.includes(`uniform vec4 uCells[ ${TRIM.cells} ];`) && vertex.includes('_tint') && vertex.includes('_look'));
  assert.equal(fragment.split('textureGrad(').length, 3);
  for (const text of [vertex, fragment]) assert.doesNotMatch(text, /NaN|undefined/);
  assert.equal(dress.uniforms?.['uLamps'], lamps.uLamps);
  assert.equal(Object.keys(blankUniforms()).some((name) => name in (dress.uniforms ?? {})), false);
});

test('bright tan leather is dyed a calm brown and the wear lies on top of the pictures', () => {
  const dress = trimDress(sheetMarks({ name: 'Trim', userData: { cells, bump: 1.5 } }), new THREE.Texture(), { uLamps: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Vector2() } }), { standard } = THREE.ShaderLib;
  const vertex = cabinVertex(standard.vertexShader, dress), [from, to] = TRIM.leather.chroma, [red, green, blue] = TRIM.leather.colour;
  assert.ok(vertex.includes(`_look.b * 255.0 + 0.5) == ${TRIM.leather.cell}) vTone = mix(vTone, `) && from < to);
  assert.ok(red > green && green > blue && (red - blue) / red < 0.7);
  assert.ok(vertex.indexOf('transformed += (vec3(around.x') > vertex.indexOf('#include <begin_vertex>') && vertex.indexOf('transformed += (vec3(around.x') < vertex.indexOf('#include <project_vertex>'));
  const place = dress.swaps?.['#include <normal_fragment_maps>'] ?? '';
  assert.ok(place.startsWith('normal = normalize(tbn * relief);') && place.endsWith(WEAR_SURFACE));
  assert.ok(vertex.includes(`_look.g > ${TRIM.metal} ? ${WEAR.marks.metal}.0`) && dress.swaps?.['#include <lights_fragment_end>']?.endsWith(WEAR_SHINE));
  assert.ok(vertex.includes(`_look.r > ${TRIM.vinyl} ? ${WEAR.marks.vinyl}.0 : 0.0);`));
  const { fade, chroma } = TRIM.enamel;
  assert.ok(vertex.includes('_look.a * 255.0 + 0.5) == 0) vTone *= mix(vec3(1.0), ') && chroma[0] < chroma[1] && chroma[1] < 1);
  assert.ok(fade[0] > 0.3 && fade[0] < fade[1] && fade[1] < fade[2] && fade[2] <= 1);
  for (const way of ['vec4 vWear', 'vec3 vTwist']) assert.ok(vertex.includes(`varying ${way};`) && dress.declare?.includes(`varying ${way};`));
  assert.ok(Math.max(...WEAR.sleeve.wool) < 0.1);
});

test('what lies close to the eye is softer than its picture and shows less of its blotches, the seams keep all of it', () => {
  const dress = trimDress(sheetMarks({ name: 'Trim', userData: { cells, bump: 1.5 } }), new THREE.Texture(), { uLamps: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Vector2() } });
  const vertex = cabinVertex(THREE.ShaderLib.standard.vertexShader, dress), colour = dress.swaps?.['#include <color_fragment>'] ?? '';
  assert.ok(TRIM.soft > 1 && colour.split(`* ${TRIM.soft}`).length === 3 && colour.includes('mix(vEven.x, sheet.r * sheet.r, vEven.y)'));
  assert.equal(TRIM.even.length, TRIM.cells);
  TRIM.even.forEach(([middle, kept], cell) => {
    if (cell === 0 || cell >= TRIM.stitches) assert.ok(kept === 1, `cell ${cell}`);
    else assert.ok(middle > 0 && middle < 1 && kept > 0.2 && kept < 1, `cell ${cell}`);
  });
  assert.ok(vertex.includes('varying vec2 vEven;') && vertex.includes('vEven = ') && dress.declare?.includes('varying vec2 vEven;'));
  assert.ok(CABIN_LIGHT.felt.sun * TRIM.cloth + 1 - TRIM.cloth > 0 && CABIN_LIGHT.felt.sky * TRIM.cloth + 1 - TRIM.cloth > 0);
});

test('a sleeve that comes closer than the camera can see is drawn whole, not cut open', () => {
  const { elements } = new THREE.PerspectiveCamera(60, 16 / 9, RENDER.near, RENDER.far).projectionMatrix, seen = (away: number): number => (elements[14] ?? 0) / away - (elements[10] ?? 0);
  const kept = (away: number): number => THREE.MathUtils.lerp(-1, seen(TRIM.close), away / TRIM.close);
  assert.ok(TRIM.close > RENDER.near && seen(RENDER.near / 2) < -1);
  assert.equal(kept(TRIM.close), seen(TRIM.close));
  for (let away = 0.02; away < TRIM.close; away += 0.02) assert.ok(kept(away) > -1 && kept(away) > kept(away - 0.02), `${away} m`);
  const vertex = cabinVertex(THREE.ShaderLib.standard.vertexShader, trimDress(sheetMarks({ name: 'Trim', userData: { cells, bump: 1.5 } }), new THREE.Texture(), { uLamps: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Vector2() } }));
  assert.ok(vertex.indexOf('gl_Position.z =') > vertex.indexOf('#include <project_vertex>') && vertex.includes(`== ${TRIM.kinds.sleeve} && gl_Position.w <`));
});

test('seams and trim are one program: three.js marks neither as opaque, and a number keeps the trim solid', () => {
  const picture = new THREE.Texture(), of = new Proxy({}, { get: () => picture }) as Parameters<typeof createCoats>[2]['of'], hand = {} as Parameters<typeof createCoats>[4]['right'], worn = new Map<THREE.MeshStandardMaterial, Dress>();
  const { trim, stitch } = createCoats({ coat: (material, dress) => { worn.set(material, dress); } }, sheetMarks({ name: 'Trim', userData: { cells, bump: 1.5 } }), { of }, { uLamps: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Vector2() } }, { right: hand, left: hand });
  assert.ok(!trim.transparent && trim.blending === THREE.NoBlending && stitch.transparent && stitch.blending === THREE.NormalBlending);
  const [first, second] = [worn.get(trim), worn.get(stitch)];
  assert.equal(first?.key, second?.key);
  assert.deepEqual([first?.uniforms?.uSolid?.value, second?.uniforms?.uSolid?.value], [1, 0]);
  assert.ok(first?.surface?.endsWith('diffuseColor.a = max(diffuseColor.a, uSolid);') && first.declare?.includes('uniform float uSolid;'));
});
