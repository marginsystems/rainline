import { glslNumber } from './glsl.ts';

export const DAPPLE = {
  cells: [0.9, 0.3],
  weights: [0.46, 0.54],
  open: 0.4,
  wrap: 512,
  hash: [0.1031, 33.33],
} as const;

const [scatter, spread] = DAPPLE.hash;

export const DAPPLE_GLSL = {
  pars: `float dappleHash(vec2 p){
  p = fract(mod(p, ${glslNumber(DAPPLE.wrap)}) * ${glslNumber(scatter)});
  float both = p.x * (p.y + ${glslNumber(spread)}) + p.y * (p.x + ${glslNumber(spread)}) + p.x * (p.x + ${glslNumber(spread)});
  return fract((p.x + p.y + 2.0 * both) * (p.x + both));
}
float dappleNoise(vec2 p){
  vec2 cell = floor(p), t = fract(p);
  t *= t * (3.0 - 2.0 * t);
  return mix(mix(dappleHash(cell), dappleHash(cell + vec2(1.0, 0.0)), t.x), mix(dappleHash(cell + vec2(0.0, 1.0)), dappleHash(cell + 1.0), t.x), t.y);
}`,
  cut: `if (${DAPPLE.cells.map((cell, i) => `dappleNoise(vShade.xy / ${glslNumber(cell)}) * ${glslNumber(DAPPLE.weights[i] ?? 0)}`).join(' + ')} < ${glslNumber(DAPPLE.open)}) discard;`,
} as const;
