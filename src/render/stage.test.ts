import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { tierAt } from './quality.ts';
import { bloomThresholdFor, canHideEmpty, createProbePrimer, depthReadNeeded, MultisampledScenePass, RENDER, renderWithFrozenMatrices, SceneAoPass, ShadedCopyPass, STAGE_AWAKE, useScalarAo } from './stage.ts';

test('bloom starts at the tuned threshold at the base exposure', () => {
  assert.equal(bloomThresholdFor(RENDER.exposure), RENDER.bloomThreshold);
});

test('a darker exposure raises the bloom threshold so daylight surfaces do not glow', () => {
  assert.ok(bloomThresholdFor(RENDER.exposure / 2) > RENDER.bloomThreshold * 1.9);
});

test('a zero exposure keeps the bloom threshold finite', () => {
  assert.ok(Number.isFinite(bloomThresholdFor(0)));
});

test('the scene is wiped once, as it starts drawing, so no full-size pass is spent before the shadow map only to be wiped again', () => {
  for (const autoClear of [true, false]) {
    const scene = new THREE.Scene(), pass = new MultisampledScenePass(scene, new THREE.Camera(), 4), steps: string[] = [];
    let target: THREE.WebGLRenderTarget | null = null;
    const where = (): string => target === pass.target ? 'scene' : 'elsewhere';
    const renderer = {
      autoClear,
      shadowMap: { needsUpdate: false },
      setRenderTarget: (next: THREE.WebGLRenderTarget | null) => { target = next; },
      clear: () => { steps.push(`${where()} wiped`); },
      render(drawn: THREE.Object3D) {
        if (this.autoClear) this.clear();
        steps.push(`${where()} drawn${drawn === scene && this.shadowMap.needsUpdate ? ', with shadows' : ''}`);
      },
    };
    pass.render(renderer as unknown as THREE.WebGLRenderer);
    assert.deepEqual(steps, ['scene wiped', 'scene drawn, with shadows']);
    assert.equal(renderer.autoClear, autoClear);
  }
});

test('offscreen primers never replace live shadows or consume a pending shadow refresh', () => {
  const primer = new MultisampledScenePass(new THREE.Scene(), new THREE.Camera(), 4, 'warm-up');
  for (const needsUpdate of [true, false]) {
    const shadowMap = { needsUpdate };
    const renderer = {
      autoClear: false, shadowMap,
      setRenderTarget() {},
      render() {
        assert.equal(shadowMap.needsUpdate, false);
        throw new Error('interrupted');
      },
    };
    assert.throws(() => primer.render(renderer as unknown as THREE.WebGLRenderer), /interrupted/);
    assert.equal(shadowMap.needsUpdate, needsUpdate);
    assert.equal(renderer.autoClear, false);
  }
});

const DRY = { enabled: false, height: 0 };
const shadeOf = (enabled = true) => ({ enabled, blendIntensity: 0.9, pdRenderTarget: new THREE.WebGLRenderTarget(2, 2), depthTexture: new THREE.DepthTexture(2, 2) });

test('the scene is copied once with its shade already on it, and plain on the tiers without shade', () => {
  const ao = shadeOf(), picture = new THREE.Texture(), pass = new ShadedCopyPass(picture, ao, new THREE.PerspectiveCamera(), DRY), readBuffer = new THREE.WebGLRenderTarget(4, 4), drawn: unknown[] = [];
  let target: THREE.WebGLRenderTarget | null = null;
  const renderer = {
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => { target = next; },
    render: ({ material: { uniforms } }: { readonly material: THREE.ShaderMaterial }) => { drawn.push([target === readBuffer, uniforms.tDiffuse?.value === picture, uniforms.tShade?.value === ao.pdRenderTarget.texture, uniforms.uShade?.value]); },
  };
  for (const enabled of [true, false]) {
    ao.enabled = enabled;
    pass.render(renderer as unknown as THREE.WebGLRenderer, new THREE.WebGLRenderTarget(4, 4), readBuffer);
  }
  assert.equal(pass.needsSwap, false);
  assert.deepEqual(drawn, [[true, true, true, 0.9], [true, true, true, 0]]);
});

test('the shade of the road is not laid over the smoke in front of it, and nothing but smoke escapes that shade', () => {
  const pass = new ShadedCopyPass(new THREE.Texture(), shadeOf(), new THREE.PerspectiveCamera(), DRY), [clear, solid] = RENDER.aoBehindSmoke, target = new THREE.WebGLRenderTarget(4, 4);
  let shader = '';
  const renderer = { setRenderTarget: () => undefined, render: ({ material }: { readonly material: THREE.ShaderMaterial }) => { shader = material.fragmentShader; } };
  pass.render(renderer as unknown as THREE.WebGLRenderer, target, target);
  assert.ok(shader.includes(`uShade * smoothstep(${clear.toFixed(2)}, ${solid.toFixed(2)}, gl_FragColor.a)`));
  assert.equal(solid, 0);
  assert.ok(clear < -0.2 && clear > -1);
});

test('what stands under the sea lays no shade on the water above it', () => {
  const ao = shadeOf(), sea = { enabled: true, height: -7 }, camera = new THREE.PerspectiveCamera(66, 16 / 9, RENDER.near, RENDER.far), pass = new ShadedCopyPass(new THREE.Texture(), ao, camera, sea), target = new THREE.WebGLRenderTarget(4, 4);
  const seen = { deep: false, shader: '', sea: 0, high: new THREE.Vector4(), whole: new THREE.Vector4() };
  const renderer = {
    setRenderTarget: () => undefined,
    render: ({ material: { uniforms, fragmentShader } }: { readonly material: THREE.ShaderMaterial }) => {
      seen.deep = uniforms.tDeep?.value === ao.depthTexture;
      seen.shader = fragmentShader;
      seen.sea = uniforms.uSea?.value;
      seen.high.copy(uniforms.uHigh?.value);
      seen.whole.copy(uniforms.uWhole?.value);
    },
  };
  const draw = (): void => pass.render(renderer as unknown as THREE.WebGLRenderer, target, target);
  camera.position.set(-120, -4.5, 190);
  camera.lookAt(-300, -8, 130);
  camera.updateMatrixWorld();
  draw();
  assert.ok(seen.deep && seen.sea === sea.height && seen.shader.includes(`smoothstep(uSea - ${RENDER.aoUnderSea.toFixed(2)}, uSea, high)`));
  for (const place of [[-140, -7, 183], [-180, -12, 170], [-320, 6, 120]] as const) {
    const { x, y, z } = new THREE.Vector3(...place).project(camera), clip = new THREE.Vector4(x, y, z, 1);
    assert.ok(Math.abs(seen.high.dot(clip) / seen.whole.dot(clip) - place[1]) < 1e-3, `${place}`);
  }
  sea.enabled = false;
  draw();
  assert.equal(seen.sea, RENDER.noSea);
});

test('a failed warm-up draw restores the clear setting and leaves the full scene target alone', () => {
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  const main = new MultisampledScenePass(scene, camera, 4), primer = new MultisampledScenePass(scene, camera, main.target.samples, 'warm-up');
  main.setSize(1920, 1080);
  primer.setSize(RENDER.primeSize, RENDER.primeSize);
  const renderer = {
    autoClear: false,
    shadowMap: { needsUpdate: false },
    setRenderTarget(target: THREE.WebGLRenderTarget) {
      assert.equal(target, primer.target);
      assert.equal(target.samples, main.target.samples);
      assert.equal(target.texture.type, main.target.texture.type);
    },
    render() { throw new Error('lost'); },
  };
  assert.throws(() => primer.render(renderer as unknown as THREE.WebGLRenderer), /lost/);
  assert.equal(renderer.autoClear, false);
  assert.deepEqual([main.target.width, main.target.height], [1920, 1080]);
});

test('the reflection probe warms once during opening batches and stays live for quiet arrivals afterwards', () => {
  const probe = createProbePrimer();
  let draws = 0;
  probe.set(() => { draws++; });
  probe.run(true, false);
  assert.equal(draws, 0);
  for (let batch = 0; batch < 15; batch++) probe.run(false, false);
  assert.equal(draws, 1);
  probe.run(false, true);
  probe.run(false, true);
  assert.equal(draws, 3);
  probe.set(() => { draws += 10; });
  probe.run(false, false);
  probe.run(false, false);
  assert.equal(draws, 13);
});

test('depth reads are required only on tiers 0 and 1, and off on tiers 2 through 4', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((level) => depthReadNeeded(tierAt(level))), [true, true, false, false, false]);
});

test('primer skips depth attachment and store, while scene pass toggles depth reads cleanly with a white 1x1 fallback', () => {
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  const primer = new MultisampledScenePass(scene, camera, 4, 'warm-up');
  assert.equal(primer.target.depthTexture, null);
  assert.equal(primer.target.resolveDepthBuffer, false);
  assert.equal(primer.target.resolveStencilBuffer, false);
  assert.equal(primer.target.storeMultisampledDepthBuffer, false);
  assert.equal(primer.target.storeMultisampledStencilBuffer, false);

  const main = new MultisampledScenePass(scene, camera, 4);
  assert.equal(main.target.depthTexture, main.depth);
  assert.equal(main.target.resolveDepthBuffer, true);
  assert.equal(main.target.storeMultisampledDepthBuffer, true);
  assert.equal(main.target.storeMultisampledStencilBuffer, false);

  let depthDisposals = 0, targetDisposals = 0;
  main.depth.addEventListener('dispose', () => { depthDisposals++; });
  main.target.addEventListener('dispose', () => { targetDisposals++; });

  const fallback = main.setDepthRead(false);
  assert.equal(fallback, main.fallbackDepth);
  assert.equal(fallback.minFilter, THREE.NearestFilter);
  assert.equal(fallback.magFilter, THREE.NearestFilter);
  assert.equal(main.target.depthTexture, null);
  assert.equal(main.target.resolveDepthBuffer, false);
  assert.equal(main.target.storeMultisampledDepthBuffer, false);
  assert.equal(main.target.storeMultisampledStencilBuffer, false);
  assert.deepEqual([depthDisposals, targetDisposals], [1, 1]);

  assert.equal(main.setDepthRead(false), main.fallbackDepth);
  assert.deepEqual([depthDisposals, targetDisposals], [1, 1]);

  const restored = main.setDepthRead(true);
  assert.equal(restored, main.depth);
  assert.equal(main.target.depthTexture, main.depth);
  assert.equal(main.target.resolveDepthBuffer, true);
  assert.equal(main.target.storeMultisampledDepthBuffer, true);
  assert.equal(main.target.storeMultisampledStencilBuffer, false);
  assert.deepEqual([depthDisposals, targetDisposals], [1, 2]);
});

test('scalar AO uses RedFormat on both GTAO and denoise targets, updates SAMPLE_LUMINANCE, shrinks to 2x2 when disabled, and reads .rrr in ShadedCopyPass', () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const ao = new SceneAoPass(scene, camera, 100, 100);
  useScalarAo(ao);
  assert.equal(ao.gtaoRenderTarget.texture.format, THREE.RedFormat);
  assert.equal(ao.pdRenderTarget.texture.format, THREE.RedFormat);
  assert.equal(ao.pdMaterial.defines['SAMPLE_LUMINANCE'], 'a.r');
  ao.setSize(1, 1);
  assert.deepEqual([ao.gtaoRenderTarget.width, ao.gtaoRenderTarget.height, ao.pdRenderTarget.width, ao.pdRenderTarget.height], [2, 2, 2, 2]);
  const normalTarget: unknown = Reflect.get(ao, 'normalRenderTarget');
  if (normalTarget instanceof THREE.WebGLRenderTarget) assert.deepEqual([normalTarget.width, normalTarget.height], [2, 2]);

  const copy = new ShadedCopyPass(new THREE.Texture(), ao, camera, DRY), target = new THREE.WebGLRenderTarget(4, 4);
  let shader = '';
  const renderer = { setRenderTarget: () => undefined, render: ({ material }: { readonly material: THREE.ShaderMaterial }) => { shader = material.fragmentShader; } };
  copy.render(renderer as unknown as THREE.WebGLRenderer, target, target);
  assert.ok(shader.includes('texture2D(tShade, vUv).rrr'));
});

test('renderWithFrozenMatrices updates scene matrices once and always restores matrixWorldAutoUpdate', () => {
  const scene = new THREE.Scene();
  let updates = 0;
  const original = scene.updateMatrixWorld.bind(scene);
  scene.updateMatrixWorld = (force?: boolean) => {
    updates++;
    original(force);
  };
  let autoInside = true;
  renderWithFrozenMatrices(scene, () => { autoInside = scene.matrixWorldAutoUpdate; });
  assert.deepEqual([updates, autoInside, scene.matrixWorldAutoUpdate], [1, false, true]);

  assert.throws(() => {
    renderWithFrozenMatrices(scene, () => {
      assert.equal(scene.matrixWorldAutoUpdate, false);
      throw new Error('boom');
    });
  }, /boom/);
  assert.equal(scene.matrixWorldAutoUpdate, true);
});

test('empty-instance hiding waits until the stage scene is awake', () => {
  const scene = new THREE.Scene(), parent = new THREE.Group(), leaf = new THREE.Mesh();
  parent.add(leaf);
  scene.add(parent);
  scene.userData[STAGE_AWAKE] = false;
  assert.equal(canHideEmpty(leaf), false);
  scene.userData[STAGE_AWAKE] = true;
  assert.equal(canHideEmpty(leaf), true);
  assert.equal(canHideEmpty(new THREE.Mesh()), true);
});
