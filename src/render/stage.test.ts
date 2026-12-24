import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { bloomThresholdFor, MultisampledScenePass, RENDER, ShadedCopyPass } from './stage.ts';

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

test('the scene is copied once with its shade already on it, and plain on the tiers without shade', () => {
  const ao = { enabled: true, blendIntensity: 0.9, pdRenderTarget: new THREE.WebGLRenderTarget(2, 2) }, picture = new THREE.Texture(), pass = new ShadedCopyPass(picture, ao), readBuffer = new THREE.WebGLRenderTarget(4, 4), drawn: unknown[] = [];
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
  const ao = { enabled: true, blendIntensity: 0.9, pdRenderTarget: new THREE.WebGLRenderTarget(2, 2) }, pass = new ShadedCopyPass(new THREE.Texture(), ao), [clear, solid] = RENDER.aoBehindSmoke, target = new THREE.WebGLRenderTarget(4, 4);
  let shader = '';
  const renderer = { setRenderTarget: () => undefined, render: ({ material }: { readonly material: THREE.ShaderMaterial }) => { shader = material.fragmentShader; } };
  pass.render(renderer as unknown as THREE.WebGLRenderer, target, target);
  assert.ok(shader.includes(`uShade * smoothstep(${clear.toFixed(2)}, ${solid.toFixed(2)}, gl_FragColor.a)`));
  assert.equal(solid, 0);
  assert.ok(clear < -0.2 && clear > -1);
});
