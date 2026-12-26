import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { PlanarReflection } from '../../render/reflection.ts';
import { ROAD } from '../road-material.ts';
import { createMirageUniforms, roadGain } from './finish.ts';
import { glslVector } from './glsl.ts';
import { buildGround, DASH_END, GROUND, layStripe, LINE_VERTEX, PLATE_SHADE } from './ground.ts';
import { planRoadLine } from './road-wear.ts';

const track = buildTrack(MIRAGE_COAST), ground = buildGround(track, new PlanarReflection(), createMirageUniforms());
const meshes = ground.group.children.filter((child): child is THREE.Mesh => child instanceof THREE.Mesh);

test('every corner of the road knows how far it lies from the racing line', () => {
  const road = meshes.find((mesh) => mesh.geometry.getAttribute('aRaceLine'));
  assert.ok(road);
  const line = planRoadLine(track), uv = road.geometry.getAttribute('uv'), raced = road.geometry.getAttribute('aRaceLine');
  assert.equal(raced.count, road.geometry.getAttribute('position').count);
  for (let i = 0; i < uv.count; i += 101) {
    const { lateral, load } = line(uv.getY(i) * ROAD.tileMetres);
    assert.ok(Math.abs(uv.getX(i) * ROAD.tileMetres - lateral - raced.getX(i)) < 1e-3, String(i));
    assert.ok(Math.abs(load - raced.getY(i)) < 1e-3, String(i));
  }
});

test('the loose plates are made of the same asphalt as the road below them, by day, at dusk and at night', () => {
  const plates = meshes.find((mesh) => mesh instanceof THREE.InstancedMesh);
  assert.ok(plates && Array.isArray(plates.material));
  const top = plates.material[0];
  assert.ok(top instanceof THREE.MeshStandardMaterial);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(top.onBeforeCompile, top, [shader, null]);
  const { dayGain, lampGain } = GROUND, road = meshes.find((mesh) => mesh.geometry.getAttribute('aRaceLine'))?.material;
  assert.ok(shader.fragmentShader.includes(`diffuseColor.rgb *= ${glslVector(PLATE_SHADE)} * ${roadGain(dayGain.road, lampGain.road)};`));
  assert.ok(road instanceof THREE.MeshStandardMaterial);
  const below = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(road.onBeforeCompile, road, [below, null]);
  assert.ok(below.fragmentShader.includes(`diffuseColor.rgb *= ${roadGain(dayGain.road)};`));
  assert.ok(below.fragmentShader.includes(`bakedNight * ${glslVector(lampGain.road)}`), 'the street lamps reach the road through its baked light');
  assert.ok(lampGain.road[0] > lampGain.road[1] && lampGain.road[1] >= lampGain.road[2] && lampGain.road[2] > lampGain.paint[0], 'warm lamps lift the asphalt more than the white lines on it');
  assert.equal(top.color.clone().multiply(new THREE.Color(...PLATE_SHADE)).getHex(), ROAD.tint);
  for (const look of ['textureGrad( map, vMapUv, roadAcross, roadAlong )', 'textureGrad( roughnessMap,', 'textureGrad( normalMap,']) assert.ok(shader.fragmentShader.includes(look) && below.fragmentShader.includes(look), look);
  for (const name of ['uGrain', 'uSmear', 'uStreaks']) assert.ok(Reflect.has(shader.uniforms, name) && Reflect.get(shader.uniforms, name) === Reflect.get(below.uniforms, name), `${name} is one for both, so nothing switches when a plate settles`);
});

test('by day a painted line grows by the same amount on both sides', () => {
  const lines = meshes.find((mesh) => mesh.geometry.getAttribute('aBolder'));
  assert.ok(lines);
  const place = lines.geometry.getAttribute('position'), bolder = lines.geometry.getAttribute('aBolder');
  assert.equal(bolder.count, place.count);
  for (let i = 0; i < place.count; i += 202) {
    const across = [place.getX(i + 1) - place.getX(i), place.getZ(i + 1) - place.getZ(i)] as const, wide = Math.hypot(...across);
    assert.ok(Math.abs(wide - GROUND.lineWidth) < 2e-3, `${i}: ${wide}`);
    for (const [k, side] of [[i, -1], [i + 1, 1]] as const) {
      const outward = (bolder.getX(k) * across[0] + bolder.getZ(k) * across[1]) / wide * side;
      assert.ok(Math.abs(outward - GROUND.lineBolderByDay / 2) < 2e-3, `${k}: ${outward}`);
    }
  }
});

test('far away a line keeps its pixel and gives up its strength, and dashes melt into one steady line', () => {
  const lines = meshes.find((mesh) => mesh.geometry.getAttribute('aBolder')), { dash: [painted, every], farLine, laneLateral, lineLateral } = GROUND;
  assert.ok(lines && lines.material instanceof THREE.MeshStandardMaterial);
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(lines.material.onBeforeCompile, lines.material, [shader, null]);
  assert.ok(shader.vertexShader.includes(LINE_VERTEX.body) && shader.fragmentShader.includes('diffuseColor.a *= vPaintKept;') && lines.material.transparent);
  for (const text of [shader.vertexShader, shader.fragmentShader]) assert.equal(text.split('varying float vPaintKept;').length, 2);
  assert.ok(shader.vertexShader.indexOf('vPaintKept = ') < shader.vertexShader.indexOf('vec4 paintPosition'), 'the world place of the paint is read after it moved');
  const uv = lines.geometry.getAttribute('uv'), place = lines.geometry.getAttribute('position'), bolder = lines.geometry.getAttribute('aBolder');
  let starts = 0, ends = 0;
  for (let i = 0; i < uv.count; i += 2) {
    assert.equal(uv.getY(i), uv.getY(i + 1));
    assert.ok(Math.abs(bolder.getY(i)) < 0.3, `${i}: a road climbs ${bolder.getY(i)}`);
    if (uv.getY(i) === DASH_END.start) starts++;
    if (uv.getY(i) !== DASH_END.end) continue;
    ends++;
    const across = [(place.getX(i + 1) - place.getX(i)) / GROUND.lineWidth, (place.getZ(i + 1) - place.getZ(i)) / GROUND.lineWidth] as const, run = [place.getX(i) - place.getX(i - 2), place.getZ(i) - place.getZ(i - 2)] as const;
    assert.ok((-across[1] * run[0] + across[0] * run[1]) / Math.hypot(...run) > 0.99, `${i}: the end of a dash grows forwards`);
  }
  assert.ok(starts === ends && starts > 300, `${starts} ${ends}`);
  assert.ok(painted < every && farLine.pixels >= 1 && farLine.join[0] > 2 && farLine.join[1] > every - painted && laneLateral < lineLateral);
});

test('the painted lines are as wet as the road they lie on', () => {
  const lines = meshes.find((mesh) => mesh.geometry.getAttribute('aBolder'));
  assert.ok(lines && lines.material instanceof THREE.MeshStandardMaterial);
  const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(lines.material.onBeforeCompile, lines.material, [shader, null]);
  assert.equal(shader.uniforms.uWetness, ground.road.wetness);
  assert.equal(shader.uniforms.uMirrorGain?.value, GROUND.mirrorGain);
  for (const name of ['uniform float uWetness;', 'uniform float uMirror;', 'varying vec3 vRoadWorld;', 'varying vec4 vReflectionCoord;']) assert.equal(shader.fragmentShader.split(name).length, 2, name);
});

test('a painted dash is round where it ends and square where a joint cuts it', () => {
  const stripe = { start: 60, end: 66, lateral: GROUND.laneLateral, step: 2, back: 0, dash: true }, never = (): readonly [number, number] => [0, 0];
  const ends = (cut?: readonly [boolean, boolean]): readonly number[] => { const uv = layStripe(track, cut ? { ...stripe, cut } : stripe, never).getAttribute('uv'); return [uv.getY(0), uv.getY(uv.count - 1)]; };
  assert.deepEqual([ends(), ends([true, false]), ends([false, true])], [[DASH_END.start, DASH_END.end], [DASH_END.middle, DASH_END.end], [DASH_END.start, DASH_END.middle]]);
  const line = layStripe(track, { ...stripe, dash: false }, never).getAttribute('uv');
  assert.ok(Array.from({ length: line.count }, (_, i) => line.getY(i)).every((end) => end === DASH_END.edge));
});
