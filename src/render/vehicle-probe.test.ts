import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { PROBE, PROBE_TWIN, VehicleProbe, fadeProbe, fadeReflections } from './vehicle-probe.ts';

const SIDES = 6, STEP = 1 / 60;

function probed() {
  const renderer: THREE.WebGLRenderer = Object.create(THREE.WebGLRenderer.prototype);
  const shadowMap = { enabled: true, needsUpdate: true }, observed: [boolean, boolean][] = [], heights = new Set<number>(), place = new THREE.Vector3();
  Object.assign(renderer, {
    shadowMap,
    getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget: () => {}, clear: () => {},
    render: (_: THREE.Scene, camera: THREE.Camera) => {
      observed.push([shadowMap.enabled, shadowMap.needsUpdate]);
      heights.add(Number(camera.getWorldPosition(place).y.toFixed(3)));
    },
  });
  const developed: THREE.Texture[] = [], prefilter = (_: THREE.CubeTexture, into: THREE.WebGLCubeRenderTarget | null): THREE.WebGLCubeRenderTarget => {
    const look = into ?? new THREE.WebGLCubeRenderTarget(4);
    developed.push(look.texture);
    return look;
  };
  return { probe: new VehicleProbe(renderer, new THREE.Scene(), new THREE.Group(), new THREE.Mesh(), prefilter), shadowMap, observed, heights, developed, mirror: { value: 1 } };
}

test('a capture keeps the shadow maps on, so it draws with the programs of the main view', () => {
  const { probe, shadowMap, observed, mirror } = probed();
  probe.setInterval(1);
  probe.update(0, 0, 0, 0, mirror);
  assert.ok(observed.every(([enabled, update]) => enabled && !update));
  assert.equal(mirror.value, 1);
  assert.deepEqual(shadowMap, { enabled: true, needsUpdate: true });
});

test('the car has its reflection from the first frame, then one side is redrawn per frame', () => {
  const { probe, observed, mirror } = probed();
  probe.setInterval(1);
  const first = probe.update(0, 0, 0, 0, mirror);
  assert.ok(first);
  assert.equal(observed.length, SIDES);
  assert.equal(probe.update(0, 0, 0, 0.5, mirror), first);
  assert.equal(observed.length, SIDES);
  assert.equal(probe.update(0, 0, 0, 1.2, mirror), first);
  assert.equal(observed.length, SIDES + 1);
});

test('the reflection is taken above the road, also where the road climbs', () => {
  const { probe, heights, mirror } = probed();
  probe.setInterval(1);
  probe.update(0, 14, 0, 0, mirror);
  assert.deepEqual([...heights], [14 + PROBE.height]);
});

test('a new interval never leaves the car without its reflection', () => {
  const { probe, observed, mirror } = probed();
  probe.setInterval(1);
  const first = probe.update(0, 0, 0, 0, mirror);
  probe.setInterval(2);
  assert.equal(probe.update(0, 0, 0, 0.1, mirror), first);
  assert.equal(observed.length, SIDES * 2);
  probe.setInterval(0);
  assert.equal(probe.update(0, 0, 0, 0.2, mirror), null);
});

test('a new reflection fades in over the old one and never jumps', () => {
  const { probe, developed, mirror } = probed();
  probe.setInterval(0.4);
  const shown = probe.update(0, 0, 0, 0, mirror);
  let last = PROBE_TWIN.uProbeShare.value, steepest = 0;
  const ends = new Set<number>();
  for (let frame = 1; frame < 240; frame++) {
    const before = developed.length;
    assert.equal(probe.update(frame * 0.9, 0, 0, frame * STEP, mirror), shown);
    const share = PROBE_TWIN.uProbeShare.value;
    if (developed.length > before) {
      assert.ok(last === 0 || last === 1, 'the picture that is redrawn is out of sight');
      assert.equal(share, last);
      assert.equal(developed.at(-1) === shown, last === 1);
      ends.add(last);
    }
    steepest = Math.max(steepest, Math.abs(share - last));
    last = share;
  }
  assert.deepEqual([...ends].sort(), [0, 1]);
  assert.ok(steepest < 1.6 * STEP / PROBE.fadeSeconds, `the reflection changes by ${steepest} in one frame`);
  assert.equal(PROBE_TWIN.uProbeTwin.value, developed[1]);
});

test('without a probe the shader reads one picture only', () => {
  const { probe, mirror } = probed();
  probe.setInterval(0.4);
  for (let frame = 0; frame < 45; frame++) probe.update(frame, 0, 0, frame * STEP, mirror);
  probe.setInterval(0);
  probe.update(0, 0, 0, 1, mirror);
  assert.equal(PROBE_TWIN.uProbeShare.value, 0);
});

test('every read of the reflection in the shader goes through the fade', () => {
  const chunk = THREE.ShaderChunk.envmap_physical_pars_fragment, faded = fadeProbe(chunk), reads = chunk.split('textureLod( envMap').length - 1;
  assert.ok(reads >= 2);
  assert.equal(faded.split('probeLook( envMapRotation').length - 1, reads);
  assert.ok(!faded.includes('textureLod( envMap'));
  assert.throws(() => fadeProbe('vec4 plain;'));
});

test('a reflecting finish keeps its own shader changes and gains the fade', () => {
  const material = new THREE.MeshStandardMaterial(), { fragmentShader } = THREE.ShaderLib.physical;
  const shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string } = { uniforms: {}, vertexShader: '', fragmentShader };
  let earlier = 0;
  material.onBeforeCompile = () => { earlier++; };
  const plain = material.customProgramCacheKey();
  fadeReflections(material);
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(earlier, 1);
  assert.equal(shader.uniforms.uProbeShare, PROBE_TWIN.uProbeShare);
  assert.equal(shader.uniforms.uProbeTwin, PROBE_TWIN.uProbeTwin);
  assert.ok(shader.fragmentShader.includes('vec4 probeLook(vec3 way, float level)') && !shader.fragmentShader.includes('#include <envmap_physical_pars_fragment>'));
  assert.notEqual(material.customProgramCacheKey(), plain);
  assert.throws(() => Reflect.apply(material.onBeforeCompile, material, [{ uniforms: {}, vertexShader: '', fragmentShader: 'void main() {}' }, null]));
});
