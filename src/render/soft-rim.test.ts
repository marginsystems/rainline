import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createLensShader } from './lens-pass.ts';
import { OWN_CAR, OWN_FIRE } from './pixel-motion.ts';
import { RIM, RIM_GLSL } from './soft-rim.ts';

const shareBeside = (edge: number): number => {
  let front = 0, all = 0;
  for (let x = -RIM.reach; x <= RIM.reach; x++) for (let y = -RIM.reach; y <= RIM.reach; y++) {
    const weight = Math.exp((-0.5 * (x * x + y * y)) / (RIM.spread * RIM.spread));
    all += weight;
    if (x < edge) front += weight;
  }
  return front / all;
};

test('the outline of the car turns into background over about two pixels, evenly to both sides', () => {
  const shares = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map(shareBeside);
  assert.ok(shares.every((share, i) => share > (shares[i - 1] ?? -1)), `${shares}`);
  assert.ok(Math.abs((shares[2] ?? 0) + (shares[3] ?? 0) - 1) < 1e-9);
  assert.equal(shares[0], 0);
  assert.equal(shares[5], 1);
  assert.ok((shares[1] ?? 1) < 0.12 && (shares[4] ?? 0) > 0.88, `${shares}`);
});

test('a pixel takes its paint from inside the car once most of it is background', () => {
  assert.ok(RIM.own[0] > 0.5 && RIM.own[1] < 1 && RIM.own[0] < RIM.own[1]);
  assert.ok(RIM.inward >= 1 && RIM.inward <= RIM.reach);
});

test('the flame of the exhaust is neither car nor road, so it gets no outline', () => {
  assert.ok(RIM_GLSL.includes('return mark < 0.0 && mark > -1.5;') && RIM_GLSL.includes('if(mark < -1.5) continue;'));
  assert.ok(OWN_FIRE < -1.5 && OWN_CAR > -1.5 && OWN_CAR < 0);
  assert.equal(RIM_GLSL.split('texelFetch(uMotion').length, 3);
});

test('the picture keeps the car sharp and only softens its outline where the background streaks', () => {
  const { fragmentShader } = createLensShader(), main = fragmentShader.slice(fragmentShader.lastIndexOf('void main()'));
  assert.ok(fragmentShader.includes(RIM_GLSL) && fragmentShader.indexOf(RIM_GLSL) > fragmentShader.indexOf('vec3 lensTexel('));
  assert.ok(RIM_GLSL.includes('if(!mixed) return rim;') && RIM_GLSL.includes('if(rim.share <= 0.0) return blurred;'));
  assert.ok(RIM_GLSL.includes('return mix(inside ? colour : blurred, ') && RIM_GLSL.includes(', streaks);'));
  assert.ok(main.includes('if(uShutter > 0.0 && known > 0.5 && vehicleOnRay(source)) rim = rimAt(source, colour, inside, depth);'), 'only near the car, and never on a flame');
  assert.ok(main.includes('streaked *= 1.0 - rim.share;'), 'the weave filter does not smear the car');
});
