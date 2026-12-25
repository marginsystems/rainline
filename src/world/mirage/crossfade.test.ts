import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { LOD_FADE } from '../../render/lod-fade.ts';
import { CROSSFADE, FADE_GLSL, fadedDepth, fadeEnd, fadeHolds, fadeKeeps, fadeOf, fadesApart, fadeSent, fadeShare, fadeWhole, fadeWidth, follow, sentKeeps, watch, type ShadeOptions } from './crossfade.ts';
import { createMirageUniforms } from './finish.ts';

const EDGES = [0, 14, 42, 120, 460] as const, LEAVES = EDGES.length - 2, STEP = 0.05;
const levelsAt = (away: number, detail = 1) => EDGES.slice(0, -1).map((inner, level) => {
  const outer = EDGES[level + 1] ?? 0;
  return fadeOf(inner, level === LEAVES ? -outer * CROSSFADE.leaving : outer, away, detail);
});

test('two versions share every pixel: one of them draws it, never both and never none', () => {
  for (const detail of [1, 0.6]) for (let away = 0; away < 400; away += 0.37) for (let noise = 0; noise < 1; noise += 0.083) {
    assert.equal(levelsAt(away, detail).filter((fade) => fadeKeeps(fade, noise)).length, 1, `at ${away} with noise ${noise}`);
  }
});

test('one number says which pixels a version draws', () => {
  for (let away = 0; away < 400; away += 0.37) for (const fade of levelsAt(away)) {
    if (fade.size === 0 || fade.to <= fade.from) continue;
    for (let noise = 0; noise < 1; noise += 0.083) assert.equal(sentKeeps(Math.fround(fadeSent(fade)), noise), fadeKeeps(fade, noise), `at ${away} with noise ${noise}`);
  }
});

test('one number is enough only while a version has fully come before it starts to leave', () => {
  assert.ok(fadesApart(0, 5) && fadesApart(14, 42) && fadesApart(14, 0) && fadesApart(14, -17));
  assert.ok(!fadesApart(14, 16) && !fadesApart(14, -15) && !fadesApart(40, 45));
});

test('driving five centimetres never changes a version by more than a few percent', () => {
  let last = levelsAt(0), most = 0;
  for (let away = STEP; away < 500; away += STEP) {
    const now = levelsAt(away);
    now.forEach(({ from, to, size }, level) => { most = Math.max(most, Math.abs(size * (to - from) - (last[level]?.size ?? 0) * ((last[level]?.to ?? 0) - (last[level]?.from ?? 0)))); });
    last = now;
  }
  assert.ok(most < 1.6 * STEP / CROSSFADE.least, `${most}`);
});

test('the last version shrinks away and is gone before its reach ends', () => {
  const edge = 460 * CROSSFADE.leaving, last = levelsAt(edge)[LEAVES], gone = levelsAt(fadeEnd(edge))[LEAVES];
  assert.deepEqual(last, { from: 0, to: 1, size: 1 });
  assert.equal(gone?.size, 0);
  assert.ok(fadeEnd(edge) < 460 * 1.02);
  assert.equal(fadeShare(edge, edge), 0);
  assert.equal(fadeWidth(2), CROSSFADE.least);
});

test('a list holds everything that can become visible before it is sorted again', () => {
  for (const room of [1.5, 6]) for (let away = 0; away < 500; away += 0.21) for (let moved = -room; moved <= room; moved += room / 2) {
    levelsAt(Math.max(0, away + moved)).forEach(({ from, to, size }, level) => {
      const inner = EDGES[level] ?? 0, outer = level === LEAVES ? -460 * CROSSFADE.leaving : EDGES[level + 1] ?? 0;
      if (size > 0 && to > from) assert.ok(fadeHolds(inner, outer, away, 1, room), `level ${level} at ${away} moved ${moved}`);
      if (fadeWhole(inner, outer, away, 1, room)) assert.deepEqual({ from, to, size }, { from: 0, to: 1, size: 1 });
    });
  }
});

test('the reach follows a slower machine gradually, the first time at once', () => {
  const shared = createMirageUniforms(), at = { x: 3, z: 4, yaw: 0, detail: 0.5 };
  assert.equal(watch(shared, at).detail, 0.5);
  shared.uTime.value = 1 / 60;
  const next = watch(shared, { ...at, detail: 1 });
  assert.ok(next.detail > 0.5 && next.detail < 0.5 + 2 * CROSSFADE.glidePerSecond / 60);
  shared.uTime.value = 90;
  assert.ok(watch(shared, { ...at, detail: 1 }).detail <= next.detail + CROSSFADE.glidePerSecond * LOD_FADE.maxGlideSeconds + 1e-9);
  assert.deepEqual(shared.uWatch.value.toArray().slice(0, 2), [3, 4]);
});

test('a later field follows the spot the first one set and never moves it', () => {
  const shared = createMirageUniforms(), { value } = shared.uWatch;
  shared.uTime.value = 5;
  watch(shared, { x: 12, z: -30, yaw: 0, detail: 0.4 });
  const before = value.toArray(), at = follow(shared, 1.2);
  assert.deepEqual(at, { x: 12, z: -30, yaw: 1.2, detail: 0.4 });
  assert.deepEqual(watch(shared, at), at);
  assert.deepEqual(value.toArray(), before);
});

function depthShader(source: THREE.MeshStandardMaterial, options: ShadeOptions): { readonly vertexShader: string; readonly fragmentShader: string; readonly uniforms: Record<string, THREE.IUniform>; readonly key: string } {
  const depth = fadedDepth(source, createMirageUniforms(), options), shader = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader, fragmentShader: THREE.ShaderLib.depth.fragmentShader };
  Reflect.apply(depth.onBeforeCompile, depth, [shader, null]);
  return { ...shader, key: depth.customProgramCacheKey() };
}

test('the shadow of a fading thing fades with it and never thins out twice', () => {
  const leafy = new THREE.MeshStandardMaterial({ alphaTest: 0.4, side: THREE.DoubleSide }), { vertexShader, fragmentShader, uniforms } = depthShader(leafy, { fade: 'detail', world: 'both', body: 'transformed.y += 0.0;' });
  for (const part of ['attribute vec4 aFade;', 'varying vec3 vShade;', 'transformed.y += 0.0;', 'fadeShare(aFade.z, fadeSeen)', 'vShade = vec3(', '1.0 - uTurn']) assert.ok(vertexShader.includes(part), part);
  for (const part of ['varying vec3 vShade;', 'shadeNoise >= vShade.z', 'shadeNoise < vFade || shadeNoise >= 1.0 + vFade', '#include <map_fragment>']) assert.ok(fragmentShader.includes(part), part);
  assert.ok('uWatch' in uniforms && 'uTurn' in uniforms);
  assert.ok(vertexShader.indexOf('#include <begin_vertex>') < vertexShader.indexOf('transformed.y += 0.0;'));
});

test('a solid thing casts its shadow without reading its picture', () => {
  const solid = depthShader(new THREE.MeshStandardMaterial(), { fade: 'detail' }), holed = depthShader(new THREE.MeshStandardMaterial({ alphaTest: 0.5 }), { fade: 'detail' });
  assert.ok(!solid.fragmentShader.includes('#include <map_fragment>'));
  assert.notEqual(solid.key, holed.key);
});

test('the shadow of a leaf is cut the way the leaf itself is cut', () => {
  const leaf = new THREE.MeshStandardMaterial({ alphaTest: 0.42 }), cut = depthShader(leaf, { fade: 'detail', pars: 'uniform vec4 uHere[4];', cutout: 'diffuseColor.a *= uHere[0].x;' }).fragmentShader, plain = depthShader(leaf, { fade: 'detail' });
  assert.ok(cut.includes('uniform vec4 uHere[4];'));
  assert.ok(cut.indexOf('#include <map_fragment>') < cut.indexOf('diffuseColor.a *= uHere[0].x;') && cut.indexOf('diffuseColor.a *= uHere[0].x;') < cut.indexOf('#include <alphatest_fragment>'));
  assert.notEqual(plain.key, depthShader(leaf, { fade: 'detail', cutout: 'diffuseColor.a *= 0.5;' }).key);
});

test('the shader knows both ways to leave', () => {
  assert.ok(FADE_GLSL.vertex('detail', false).includes('transformed *= 1.0 - fadeFrom'));
  assert.ok(FADE_GLSL.vertex('metres', true).includes('vSlim *= 1.0 - fadeFrom'));
  assert.ok(FADE_GLSL.vertex('detail', false).includes('fadeAway / uWatch.z'));
  assert.ok(!FADE_GLSL.vertex('metres', false).includes('uWatch.z'));
});
