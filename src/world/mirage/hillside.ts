import { SCRUB_SHEET } from './scrub-sheet.ts';

export const HILLSIDE = {
  from: [16, 90],
  wide: { metres: 171, turn: 0.61, share: 0.3, slower: 2.6 },
  bunch: 0.87,
  sparse: [0.05, 0.08],
  steep: { wall: 0.74, wobble: 0.16, gone: [0.24, 0.5] },
  soft: [0.07, 0.95],
  blur: [0.25, 2],
  big: { times: 1.83, metres: 411, blur: 5, over: 0.5, ragged: 0.12 },
  relief: 0.6,
  shade: { reach: 1.25, dark: 0.44, soft: 0.08, far: 0.85 },
  quiet: { from: [200, 620], share: 0.92, relief: 0.85 },
  calm: { from: [0.35, 1.8], share: 0.85, tone: 0.5 },
  grain: { metres: 5.3, base: 0.72, gain: 1.6 },
  drift: { metres: 211, from: 0.06, to: 0.3, share: 0.3 },
  leaves: { dark: [0.022, 0.025, 0.0155], light: [0.058, 0.061, 0.035], sage: [0.099, 0.102, 0.072], rust: [0.1, 0.071, 0.04], middle: [0.055, 0.057, 0.036] },
  kinds: { sage: [0.66, 0.74], rust: [0.93, 0.97], thicket: 0.6, rustShare: 0.8 },
  wood: { dark: [0.0155, 0.0195, 0.0115], light: [0.039, 0.044, 0.025] },
  straw: { tint: [1.15, 1.03, 0.74], gain: 0.98, share: 0.84, onRock: 0.8 },
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const list = (values: readonly number[]): string => values.map(glsl).join(', ');
const triple = (values: readonly number[]): string => `vec3(${list(values)})`;
const { wide, sparse, steep, soft, blur, big, shade, quiet, calm, grain, drift, leaves, kinds, wood, straw } = HILLSIDE;

export const HILLSIDE_GLSL = `
uniform sampler2D tScrub;
float grownOver(float growth, float rank, float soft){ return clamp((growth - rank) / soft + 0.5, 0.0, 1.0); }
void clothe(inout vec3 colour, inout vec3 up, vec3 place, vec3 level, vec3 mask, vec3 sunWay, float metres, float print){
  float on = smoothstep(${list(HILLSIDE.from)}, metres);
  if (on <= 0.0) return;
  mat2 turn = groundTurn(${glsl(wide.turn)});
  vec2 turned = turn * place.xz;
  vec4 high = texture2D(tScrub, turned / ${glsl(wide.metres)});
  float wobble = (high.a - 0.5) * ${glsl(steep.wobble)};
  bool wall = level.y + wobble < ${glsl(steep.wall)};
  vec3 across = wall && abs(level.x) + wobble > abs(level.z) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), along = wall ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0), stepX = dFdx(place), stepY = dFdy(place);
  vec2 plan = vec2(dot(place, across), dot(place, along)), planX = vec2(dot(stepX, across), dot(stepX, along)), planY = vec2(dot(stepY, across), dot(stepY, along));
  vec2 toSun = normalize(vec2(dot(sunWay, across), dot(sunWay, along)) + vec2(0.0001)) * ${glsl(shade.reach)};
  bool big = textureLod(tScrub, turned / ${glsl(big.metres)}, ${glsl(big.blur)}).b + (high.a - 0.5) * ${glsl(big.ragged)} > ${glsl(big.over)};
  float sheet = ${glsl(SCRUB_SHEET.metres)} * (big ? ${glsl(big.times)} : 1.0), still = smoothstep(${list(quiet.from)}, metres) * ${glsl(quiet.share)}, far = max(smoothstep(${list(blur)}, print), still);
  vec2 spot = plan / sheet, spotX = planX / sheet, spotY = planY / sheet, sunny = spot + toSun / ${glsl(SCRUB_SHEET.metres)};
  vec4 low = big ? texture2DGradEXT(tScrub, spot.yx, spotX.yx, spotY.yx).grba : texture2DGradEXT(tScrub, spot, spotX, spotY);
  float growth = clamp(mask.b * (1.0 + (0.5 - high.b) * ${glsl(HILLSIDE.bunch)}), 0.0, 1.0) * smoothstep(0.0, ${glsl(sparse[1])}, mask.b) * smoothstep(${list(steep.gone)}, level.y);
  float soft = mix(${list(soft)}, far), some = smoothstep(0.0, ${glsl(sparse[0])}, growth);
  float cover = grownOver(growth, low.b, soft) * some;
  float shade = grownOver(growth, (big ? texture2DGradEXT(tScrub, sunny.yx, spotX.yx, spotY.yx) : texture2DGradEXT(tScrub, sunny, spotX, spotY)).b, soft + ${glsl(shade.soft)}) * some * (1.0 - far * ${glsl(shade.far)});
  float crowns = wall ? 0.0 : grownOver(growth * ${glsl(wide.share)}, high.b, mix(${list(soft)}, smoothstep(${list(blur.map((at) => +(at * wide.slower).toFixed(2)))}, print))) * some;
  float leafy = ${glsl(grain.base)} + texture2DGradEXT(tGrass, plan / ${glsl(grain.metres)}, planX / ${glsl(grain.metres)}, planY / ${glsl(grain.metres)}).g * ${glsl(grain.gain)}, drift = smoothstep(${list([drift.from, drift.to])}, groundLuma(texture2D(tGrass, turned / ${glsl(drift.metres)}).rgb));
  vec3 leaf = mix(${triple(leaves.dark)}, ${triple(leaves.light)}, low.a);
  leaf = mix(leaf, ${triple(leaves.sage)}, smoothstep(${list(kinds.sage)}, low.a + (drift - 0.5) * ${glsl(drift.share)}) * (1.0 - growth * ${glsl(kinds.thicket)}));
  leaf = mix(leaf, ${triple(leaves.rust)}, smoothstep(${list(kinds.rust)}, low.a) * ${glsl(kinds.rustShare)});
  leaf = mix(leaf, ${triple(leaves.middle)}, far * ${glsl(calm.tone)});
  vec3 made = mix(colour, groundLuma(colour) * ${triple(straw.tint)} * ${glsl(straw.gain)}, ${glsl(straw.share)} * (1.0 - mask.r * ${glsl(straw.onRock)})) * (1.0 - shade * ${glsl(shade.dark)});
  made = mix(made, leaf * leafy, cover);
  made = mix(made, mix(${triple(wood.dark)}, ${triple(wood.light)}, high.a) * leafy, crowns);
  float lift = ${glsl(+(SCRUB_SHEET.steepest * HILLSIDE.relief).toFixed(3))} * (1.0 - smoothstep(${list(calm.from)}, print) * ${glsl(calm.share)}) * (1.0 - still * ${glsl(quiet.relief)});
  vec2 lean = (low.rg * 2.0 - 1.0) * cover * (1.0 - crowns) * lift, crownLean = (high.rg * 2.0 - 1.0) * turn * crowns * lift;
  colour = mix(colour, made, on);
  up = normalize(up + (across * lean.x + along * lean.y + vec3(crownLean.x, 0.0, crownLean.y)) * on);
}`;
