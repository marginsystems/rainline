import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { coastGradedOutput } from './coast-grade.ts';
import { EdgeWeightsPass, smoothOutput } from './edge-smoothing.ts';

Object.assign(globalThis, { Image: class { src = ''; onload = null; } });

test('the edges are found and weighed in two draws, and the picture they came from is left where it is', () => {
  const pass = new EdgeWeightsPass(), readBuffer = new THREE.WebGLRenderTarget(4, 4), drawn: unknown[] = [];
  let target: THREE.WebGLRenderTarget | null = null;
  const renderer = {
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => { target = next; },
    render: ({ material: { uniforms } }: { readonly material: THREE.ShaderMaterial }) => { drawn.push([target, uniforms.tDiffuse?.value]); },
  };
  pass.render(renderer as unknown as THREE.WebGLRenderer, new THREE.WebGLRenderTarget(4, 4), readBuffer);
  assert.deepEqual(drawn, [[pass.edges, readBuffer.texture], [pass.weights, pass.edges.texture]]);
  assert.equal(pass.needsSwap, false);
  assert.deepEqual([pass.edges.texture.format, pass.edges.texture.type], [THREE.RGFormat, THREE.UnsignedByteType]);
});

test('the last draw blends the edges as it reads the picture, and reads it plainly when nothing smooths it', () => {
  const { material } = coastGradedOutput(), smoothing = smoothOutput(material), pass = new EdgeWeightsPass(), { uSmooth, tWeights, resolution } = material.uniforms;
  assert.match(material.fragmentShader, /uSmooth > 0\.5 \? SMAANeighborhoodBlendingPS\( vUv, vOffset, tDiffuse, tWeights \) : texture2D\( tDiffuse, vUv \)/);
  assert.match(material.vertexShader, /vUv = uv;\nSMAANeighborhoodBlendingVS\( vUv \);/);
  for (const source of [material.fragmentShader, material.vertexShader]) assert.equal(source.split('void main()').length, 2);
  assert.deepEqual([uSmooth?.value, tWeights?.value], [0, null]);
  smoothing(pass);
  pass.setSize(200, 100);
  assert.deepEqual([uSmooth?.value, tWeights?.value === pass.weights.texture, resolution?.value.x, resolution?.value.y], [1, true, 1 / 200, 1 / 100]);
  smoothing(null);
  assert.deepEqual([uSmooth?.value, tWeights?.value], [0, null]);
});
