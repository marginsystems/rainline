import { SCRUB_SHEET } from './scrub-sheet.ts';

export const HILLSIDE = {
  land: 3072,
  vast: [110, 420],
  bend: { metres: 13, blur: 2.6, gain: 3.2 },
  bulk: { share: 0.55, from: [60, 260] },
  grove: { metres: [152, 49], shares: [0.62, 0.38], apart: [7, 3], gully: 0.3, sunny: [1.6, 0.3], mask: 0.22, from: [0.4, 0.62], high: [120, 260], thin: 0.12, shore: [4, 24] },
  grown: { share: [0.72, 1.35], more: 0.25, near: 0.3, crowns: [0.12, 0.62], tone: [1.12, 0.8] },
  herb: { tint: [0.95, 1, 0.56], gain: 0.85, share: 0.8, from: [0.28, 0.58], shares: [-0.2, 0.5], level: 0.2, drift: 0.3, gully: 0.3, sunny: 0.12 },
  form: { hollow: 0.36, crest: 0.12 },
  bare: { tint: [1.38, 1, 0.66], gain: 1.3, share: 0.5, from: [0.2, 0.75], rock: 0.6 },
  air: { from: [500, 1900], share: 0.55, tint: [0.86, 1, 1.24], gain: 1.05 },
  from: [16, 90],
  wide: { metres: 171, turn: 0.61, slower: 2.6 },
  bunch: 0.87,
  sparse: [0.05, 0.08],
  steep: { wall: 0.74, wobble: 0.16, gone: [0.24, 0.5] },
  soft: [0.07, 0.95],
  blur: [0.25, 2],
  big: { times: 1.83, metres: 411, blur: 5, over: 0.5, ragged: 0.12 },
  relief: 0.6,
  shade: { reach: 1.25, dark: 0.44, soft: 0.08, far: 0.85 },
  quiet: { from: [200, 620], share: 0.92, relief: 0.85, far: 0.75 },
  calm: { from: [0.35, 1.8], share: 0.85, tone: 0.5 },
  grain: { metres: 5.3, base: 0.72, gain: 1.6 },
  drift: { metres: 211, from: 0.06, to: 0.3, share: 0.3 },
  leaves: { dark: [0.036, 0.044, 0.023], light: [0.074, 0.084, 0.042], sage: [0.104, 0.11, 0.072], rust: [0.1, 0.074, 0.042], middle: [0.062, 0.07, 0.037] },
  kinds: { sage: [0.66, 0.74], rust: [0.93, 0.97], thicket: 0.6, rustShare: 0.8 },
  wood: { dark: [0.024, 0.032, 0.017], light: [0.05, 0.062, 0.032] },
  straw: { tint: [1.16, 1.02, 0.7], gain: 1, share: 0.84, onRock: 0.8 },
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const list = (values: readonly number[]): string => values.map(glsl).join(', ');
const triple = (values: readonly number[]): string => `vec3(${list(values)})`;
const step = ([from, to]: readonly [number, number], value: string): string => `smoothstep(${glsl(from)}, ${glsl(to)}, ${value})`;
const { wide, sparse, steep, soft, blur, big, shade, quiet, calm, grain, drift, leaves, kinds, wood, straw, bend, bulk, grove, grown, herb, form, bare, air } = HILLSIDE;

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
  float sheet = ${glsl(SCRUB_SHEET.metres)} * (big ? ${glsl(big.times)} : 1.0), still = smoothstep(${list(quiet.from)}, metres) * ${glsl(quiet.share)}, far = max(smoothstep(${list(blur)}, print), still * ${glsl(quiet.far)});
  vec2 spot = plan / sheet, spotX = planX / sheet, spotY = planY / sheet, sunny = spot + toSun / ${glsl(SCRUB_SHEET.metres)};
  vec4 low = big ? texture2DGradEXT(tScrub, spot.yx, spotX.yx, spotY.yx).grba : texture2DGradEXT(tScrub, spot, spotX, spotY);
  vec2 bendAt = place.xz / ${glsl(HILLSIDE.land)} + 0.5, bendX = vec2(${glsl(+(bend.metres / HILLSIDE.land).toFixed(6))}, 0.0), bendZ = bendX.yx;
  float curve = clamp((textureLod(tLandNormal, bendAt + bendX, ${glsl(bend.blur)}).r - textureLod(tLandNormal, bendAt - bendX, ${glsl(bend.blur)}).r + textureLod(tLandNormal, bendAt + bendZ, ${glsl(bend.blur)}).g - textureLod(tLandNormal, bendAt - bendZ, ${glsl(bend.blur)}).g) * ${glsl(bend.gain)}, -1.0, 1.0), gully = max(-curve, 0.0), crest = max(curve, 0.0);
  vec2 rolls = vec2(massNoise(turned / ${glsl(grove.metres[0])}), massNoise(turned / ${glsl(grove.metres[1])} + vec2(${list(grove.apart)})));
  float rough = dot(rolls, vec2(${list(grove.shares)})), faces = clamp(dot(level.xz, sunWay.xz) * ${glsl(grove.sunny[0])}, -1.0, 1.0), vast = ${step(HILLSIDE.vast, 'metres')};
  float grove = ${step(grove.from, `rough - curve * ${glsl(grove.gully)} - faces * ${glsl(grove.sunny[1])} + (mask.b - 0.5) * ${glsl(grove.mask)} - ${step(grove.high, 'place.y')} * ${glsl(grove.thin)}`)} * ${step(grove.shore, 'place.y')} * ${step(steep.gone, 'level.y')};
  float growth = clamp(clamp(mask.b * (1.0 + (0.5 - high.b) * ${glsl(HILLSIDE.bunch)}), 0.0, 1.0) * mix(1.0, mix(${list(grown.share)}, grove), vast) + grove * ${glsl(grown.more)} * vast, 0.0, 1.0) * smoothstep(0.0, ${glsl(sparse[1])}, mask.b + grove * vast) * smoothstep(${list(steep.gone)}, level.y);
  float soft = mix(${list(soft)}, far), some = smoothstep(0.0, ${glsl(sparse[0])}, growth);
  float cover = grownOver(growth, low.b, soft) * some;
  float shade = grownOver(growth, (big ? texture2DGradEXT(tScrub, sunny.yx, spotX.yx, spotY.yx) : texture2DGradEXT(tScrub, sunny, spotX, spotY)).b, soft + ${glsl(shade.soft)}) * some * (1.0 - far * ${glsl(shade.far)});
  float crowns = wall ? 0.0 : grownOver(growth * mix(${glsl(grown.near)}, mix(${list(grown.crowns)}, grove), vast), high.b, mix(${list(soft)}, smoothstep(${list(blur.map((at) => +(at * wide.slower).toFixed(2)))}, print))) * some;
  float leafy = ${glsl(grain.base)} + texture2DGradEXT(tGrass, plan / ${glsl(grain.metres)}, planX / ${glsl(grain.metres)}, planY / ${glsl(grain.metres)}).g * ${glsl(grain.gain)}, drift = smoothstep(${list([drift.from, drift.to])}, groundLuma(texture2D(tGrass, turned / ${glsl(drift.metres)}).rgb));
  vec3 leaf = mix(${triple(leaves.dark)}, ${triple(leaves.light)}, low.a);
  leaf = mix(leaf, ${triple(leaves.sage)}, smoothstep(${list(kinds.sage)}, low.a + (drift - 0.5) * ${glsl(drift.share)}) * (1.0 - growth * ${glsl(kinds.thicket)}));
  leaf = mix(leaf, ${triple(leaves.rust)}, smoothstep(${list(kinds.rust)}, low.a) * ${glsl(kinds.rustShare)});
  leaf = mix(leaf, ${triple(leaves.middle)}, far * ${glsl(calm.tone)}) * mix(1.0, mix(${list(grown.tone)}, grove), vast);
  float dull = groundLuma(colour), herbs = ${step(herb.from, `dot(rolls, vec2(${list(herb.shares)})) + ${glsl(herb.level)} + drift * ${glsl(herb.drift)} + gully * ${glsl(herb.gully)} - faces * ${glsl(herb.sunny)}`)} * ${glsl(herb.share)} * vast;
  vec3 made = mix(mix(mix(colour, dull * ${triple(straw.tint)} * ${glsl(straw.gain)}, ${glsl(straw.share)} * (1.0 - mask.r * ${glsl(straw.onRock)})), dull * ${triple(herb.tint)} * ${glsl(herb.gain)}, herbs), dull * ${triple(bare.tint)} * ${glsl(bare.gain)}, ${step(bare.from, `crest + mask.r * ${glsl(bare.rock)}`)} * ${glsl(bare.share)} * vast) * (1.0 - shade * ${glsl(shade.dark)});
  made = mix(made, leaf * leafy, cover);
  made = mix(made, mix(${triple(wood.dark)}, ${triple(wood.light)}, high.a) * leafy, crowns);
  made *= mix(1.0, (1.0 - gully * ${glsl(form.hollow)}) * (1.0 + crest * ${glsl(form.crest)}), vast);
  made = mix(made, groundLuma(made) * ${triple(air.tint)} * ${glsl(air.gain)}, ${step(air.from, 'metres')} * ${glsl(air.share)});
  float lift = ${glsl(+(SCRUB_SHEET.steepest * HILLSIDE.relief).toFixed(3))} * (1.0 - smoothstep(${list(calm.from)}, print) * ${glsl(calm.share)}) * (1.0 - still * ${glsl(quiet.relief)});
  vec2 lean = (low.rg * 2.0 - 1.0) * cover * (1.0 - crowns) * lift, crownLean = (high.rg * 2.0 - 1.0) * turn * crowns * lift;
  colour = mix(colour, made, on);
  up = normalize(up + vec3(level.x, 0.0, level.z) * ${glsl(bulk.share)} * ${step(bulk.from, 'metres')} + (across * lean.x + along * lean.y + vec3(crownLean.x, 0.0, crownLean.y)) * on);
}`;
