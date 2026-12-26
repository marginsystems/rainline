import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { NIGHT } from './night.ts';
import { SLOT, slotLamps, slotMean, slotPool } from './slot-lamps.ts';

const compiled = (): { readonly vertexShader: string; readonly fragmentShader: string } => {
  const material = slotLamps(new THREE.MeshBasicMaterial(), NIGHT.barrierMetres), { vertexShader, fragmentShader } = THREE.ShaderLib.basic, shader = { vertexShader, fragmentShader, uniforms: {} };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader;
};

test('the barrier of the night street carries single lamps, never an endless line of light', () => {
  assert.ok(slotMean(NIGHT.barrierMetres) < 0.1, 'most of the bar is dark steel');
  assert.ok(Math.max(...SLOT.bar) < 0.03);
  assert.ok(NIGHT.strip.colour[0] > NIGHT.strip.colour[2] * 2, 'the lamps are warm');
});

test('from afar the lamps melt into their mean light instead of flickering', () => {
  const [from, to] = SLOT.melts;
  assert.ok(from < SLOT.half * 2 && to > SLOT.half * 2);
  assert.ok(compiled().fragmentShader.includes(`mix(slotLit, ${slotMean(NIGHT.barrierMetres)}, smoothstep(${from}, ${to}, slotStep))`));
});

test('the lamp shader fits the current basic material', () => {
  const { vertexShader, fragmentShader } = compiled();
  assert.ok(vertexShader.includes('vSlot = position.z * length(instanceMatrix[2].xyz);'));
  assert.ok(fragmentShader.indexOf('varying float vSlot;') < fragmentShader.indexOf('diffuseColor.rgb = mix('));
  assert.notEqual(slotLamps(new THREE.MeshBasicMaterial(), 3).customProgramCacheKey(), slotLamps(new THREE.MeshBasicMaterial(), 4).customProgramCacheKey());
});

test('each lamp lights the concrete around it at its own height', () => {
  const text = slotPool(NIGHT.strip.height);
  assert.ok(text.includes(`(vMirage.y - ${NIGHT.strip.height})`) && text.includes('* uTurn;'));
  assert.ok(SLOT.pool.reach[0] < NIGHT.barrierMetres / 4, 'the pools of two lamps do not run together');
  assert.ok(SLOT.pool.below > NIGHT.barrier.height && SLOT.pool.below < NIGHT.beam.y);
});
