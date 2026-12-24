import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { bloomThresholdFor, MultisampledScenePass, RENDER } from './stage.ts';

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
    const scene = new THREE.Scene(), pass = new MultisampledScenePass(scene, new THREE.Camera(), 4), readBuffer = new THREE.WebGLRenderTarget(4, 4), steps: string[] = [];
    let target: THREE.WebGLRenderTarget | null = null;
    const where = (): string => target === pass.target ? 'scene' : target === readBuffer ? 'copy' : 'elsewhere';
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
    pass.render(renderer as unknown as THREE.WebGLRenderer, readBuffer, readBuffer);
    assert.deepEqual(steps, ['scene wiped', 'scene drawn, with shadows', 'copy drawn']);
    assert.equal(renderer.autoClear, autoClear);
  }
});
