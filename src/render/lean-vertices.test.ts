import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { eyeOf, keepSunPlace, keepViewPlace, PIXEL_PLACE, repeatedUvs, sendUvOnce, shareUvs, sunPlaces, WORLD_PLACE } from './lean-vertices.ts';

const source = (): { vertexShader: string; fragmentShader: string } => ({ vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader });

function tiled(repeat: number, channel = 0): THREE.Texture {
  const texture = new THREE.Texture();
  texture.repeat.set(repeat, repeat);
  texture.channel = channel;
  return texture;
}

test('only a texture laid exactly like the colour map repeats its place', () => {
  const material = new THREE.MeshStandardMaterial({ map: tiled(2), normalMap: tiled(2), roughnessMap: tiled(3), metalnessMap: tiled(2), aoMap: tiled(2, 1) });
  assert.deepEqual(repeatedUvs(material), ['vNormalMapUv', 'vMetalnessMapUv']);
  assert.deepEqual(repeatedUvs(new THREE.MeshStandardMaterial({ normalMap: tiled(2), roughnessMap: tiled(2) })), []);
});

test('a repeated place is not sent again, and the pixel reads the colour map place for it', () => {
  const shader = source();
  shareUvs(shader, ['vNormalMapUv']);
  assert.match(shader.vertexShader, /\n\s*vec2 vNormalMapUv;/);
  assert.doesNotMatch(shader.vertexShader, /varying vec2 vNormalMapUv;/);
  assert.match(shader.vertexShader, /varying vec2 vRoughnessMapUv;/);
  assert.match(shader.fragmentShader, /#define vNormalMapUv vMapUv/);
  assert.doesNotMatch(shader.fragmentShader, /varying vec2 vNormalMapUv;/);
  assert.match(shader.fragmentShader, /varying vec2 vRoughnessMapUv;/);
  assert.throws(() => shareUvs({ vertexShader: '', fragmentShader: '' }, ['vNormalMapUv']), /the surface shader has no/);
});

test('a surface keeps its earlier shader change, and laying a texture anew asks for a new program', () => {
  const normalMap = tiled(2), material = new THREE.MeshStandardMaterial({ map: tiled(2), normalMap });
  let earlier = 0;
  material.onBeforeCompile = () => { earlier++; };
  material.customProgramCacheKey = () => 'earlier';
  sendUvOnce(material);
  const shader = { uniforms: {}, ...source() };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(earlier, 1);
  assert.match(shader.fragmentShader, /#define vNormalMapUv vMapUv/);
  assert.equal(material.customProgramCacheKey(), 'earlier|vNormalMapUv');
  normalMap.repeat.set(5, 5);
  assert.equal(material.customProgramCacheKey(), 'earlier');
});

test('the world place worked out from the view is the world place', () => {
  const camera = new THREE.PerspectiveCamera(), place = new THREE.Vector3(-412.5, 7.25, 1630.75);
  camera.position.set(-380, 3.5, 1602);
  camera.lookAt(-420, 1, 1660);
  camera.updateMatrixWorld();
  const seen = place.clone().applyMatrix4(camera.matrixWorldInverse).negate(), back = new THREE.Vector4(seen.x, seen.y, seen.z, 0).applyMatrix4(camera.matrixWorldInverse.clone().transpose());
  assert.equal(WORLD_PLACE, 'cameraPosition - ( vec4( vViewPosition, 0.0 ) * viewMatrix ).xyz');
  assert.ok(new THREE.Vector3(camera.position.x - back.x, camera.position.y - back.y, camera.position.z - back.z).distanceTo(place) < 1e-9);
});

test('the pixel knows its place in the view, also in a small part of a picture and with a shifted camera', () => {
  const camera = new THREE.PerspectiveCamera(62, 1.7, 0.1, 2000), frame = new THREE.Vector4(120, 40, 1440, 860);
  camera.setViewOffset(1440, 860, 12, -7, 1440, 860);
  for (const place of [new THREE.Vector3(0.4, -1.1, -7.3), new THREE.Vector3(-210, 35, -640), new THREE.Vector3(3, 0.2, -0.5)]) {
    const seen = new THREE.Vector4(place.x, place.y, place.z, 1).applyMatrix4(camera.projectionMatrix), eye = eyeOf(camera, frame, new THREE.Vector4());
    const x = frame.x + frame.z * (seen.x / seen.w + 1) / 2, y = frame.y + frame.w * (seen.y / seen.w + 1) / 2, away = seen.w;
    assert.ok(new THREE.Vector3((eye.z - x) * eye.x * away, (eye.w - y) * eye.y * away, away).distanceTo(place.clone().negate()) < 1e-9 * away);
  }
  assert.equal(PIXEL_PLACE, 'vViewPosition = vec3( ( uEye.zw - gl_FragCoord.xy ) * uEye.xy, 1.0 ) / gl_FragCoord.w;');
  const shader = source();
  keepViewPlace(shader);
  for (const text of [shader.vertexShader, shader.fragmentShader]) {
    assert.match(text, /\n\s*vec3 vViewPosition;/);
    assert.doesNotMatch(text, /varying vec3 vViewPosition;/);
  }
  assert.match(shader.fragmentShader, /uniform vec4 uEye;/);
});

test('the pixel works out the sun place from the same numbers the vertex used', () => {
  assert.match(THREE.ShaderChunk.shadowmap_vertex, /shadowWorldPosition = worldPosition \+ vec4\( shadowWorldNormal \* directionalLightShadows\[ i \]\.shadowNormalBias, 0 \);\s+vDirectionalShadowCoord\[ i \] = directionalShadowMatrix\[ i \] \* shadowWorldPosition;/);
  assert.match(THREE.ShaderChunk.shadowmap_vertex, /shadowWorldNormal = transformNormalByInverseViewMatrix\( transformedNormal, viewMatrix \);/);
  assert.match(THREE.ShaderChunk.normal_vertex, /vNormal = normalize\( transformedNormal \);/);
  assert.match(sunPlaces('here'), /directionalShadowMatrix\[ i \] \* vec4\( here \+ \( vec4\( vNormal, 0\.0 \) \* viewMatrix \)\.xyz \* directionalLightShadows\[ i \]\.shadowNormalBias, 1\.0 \);/);
  const shader = source();
  keepSunPlace(shader);
  for (const text of [shader.vertexShader, shader.fragmentShader]) {
    assert.match(text, /\n\s*vec4 vDirectionalShadowCoord\[ NUM_DIR_LIGHT_SHADOWS \];/);
    assert.doesNotMatch(text, /varying vec4 vDirectionalShadowCoord/);
  }
  assert.match(shader.fragmentShader, /uniform mat4 directionalShadowMatrix\[ NUM_DIR_LIGHT_SHADOWS \];/);
});
