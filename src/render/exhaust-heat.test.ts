import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { JET } from '../fx/jet-flame.ts';
import { ExhaustHeat, EXHAUST_HEAT } from './exhaust-heat.ts';
import { createLensShader } from './lens-pass.ts';
import { QUALITY_TIERS } from './quality.ts';
import { ambientOcclusion } from './quality/ambient-occlusion.ts';
import { exhaustHeat } from './quality/exhaust-heat.ts';

const car = new THREE.Matrix4();
const pipes = [-0.48, 0.48, 0.6].map((x) => new THREE.Vector3(x, 0.32, -2.1));

function cameraFrom(z: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 1600);
  camera.position.set(0, 2.5, z);
  camera.lookAt(0, 0.5, 0);
  camera.updateMatrixWorld();
  return camera;
}

test('exhaust heat bounds contain the projected wake and share the lens uniforms', () => {
  const heat = new ExhaustHeat();
  const shader = createLensShader(heat);
  heat.update(cameraFrom(-6), car, pipes, 1080, 1, 16, 0.7, 0, 1 / 60);
  assert.equal(heat.count, EXHAUST_HEAT.plumes);
  assert.equal(shader.uniforms.uHeatBounds?.value, heat.bounds);
  for (const [index, bounds] of heat.bounds.entries()) {
    const segment = heat.segments[index];
    const shape = heat.shapes[index];
    assert.ok(segment && shape);
    assert.ok(bounds.x < Math.min(segment.x, segment.z) && bounds.z > Math.max(segment.x, segment.z));
    assert.ok(bounds.y < Math.min(segment.y, segment.w) && bounds.w > Math.max(segment.y, segment.w));
    assert.ok(shape.y > shape.x && shape.z > shape.w && shape.w > 0);
  }
});

test('heat is omitted on lower presets and when the exhaust is offscreen or the camera is ahead', () => {
  const heat = new ExhaustHeat();
  const chase = cameraFrom(-6);
  const strengths = QUALITY_TIERS.map((tier) => exhaustHeat(tier));
  assert.ok((strengths[0] ?? 0) > (strengths[1] ?? 0) && (strengths[1] ?? 0) > 0);
  assert.ok(QUALITY_TIERS.every((tier) => ambientOcclusion(tier) || !exhaustHeat(tier)));
  assert.ok(strengths.slice(2).every((strength) => strength === 0));
  heat.update(chase, car, pipes, 1080, 0, 0, 0, 0, 1 / 60);
  assert.equal(heat.count, 0);
  heat.update(cameraFrom(6), car, pipes, 1080, 1, 0, 0, 0, 1 / 60);
  assert.equal(heat.count, 0);
  heat.update(chase, new THREE.Matrix4().makeTranslation(100, 0, 0), pipes, 1080, 1, 0, 0, 0, 1 / 60);
  assert.equal(heat.count, 0);
});

test('throttle warms the exhaust wake while rain attenuates its refraction', () => {
  const heat = new ExhaustHeat();
  const view = cameraFrom(-6);
  heat.update(view, car, pipes, 1080, 1, 20, 0, 0, 1);
  const idle = heat.strength;
  heat.update(view, car, pipes, 1080, 1, 20, 1, 0, 1);
  const hot = heat.strength;
  heat.update(view, car, pipes, 1080, 1, 20, 1, 1, 1);
  assert.ok(hot > idle && hot * 1080 < EXHAUST_HEAT.maxPixels);
  assert.ok(heat.strength < hot);
});

test('the shimmer moves from the tailpipes to the jet as the nozzle comes out, and gets longer and wider', () => {
  assert.ok(Math.hypot(...EXHAUST_HEAT.jet.nozzle.map((at, i) => at - (JET.nozzle[i] ?? 0))) < 0.1, 'it starts where the flame does');
  const spans = [0, 0.25, 0.5, 0.75, 1].map((jetting) => {
    const heat = new ExhaustHeat();
    heat.update(cameraFrom(-9), car, pipes, 1080, 1, 60, 1, 0, 1 / 60, jetting);
    const [left, right] = heat.segments, [shape] = heat.shapes;
    assert.ok(left && right && shape && heat.count === EXHAUST_HEAT.plumes);
    return { apart: Math.abs(left.x - right.x), long: Math.hypot(left.z - left.x, left.w - left.y), wide: shape.y, strength: heat.strength };
  });
  for (const [i, span] of spans.entries()) {
    const before = spans[i - 1];
    if (before) assert.ok(span.apart < before.apart && span.long > before.long && span.wide > before.wide && span.strength > before.strength, String(i));
  }
  assert.ok((spans.at(-1)?.apart ?? 1) < 1e-9);
});
