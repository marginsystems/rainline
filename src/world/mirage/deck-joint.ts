import { glslNumber as n, glslVector as v } from './glsl.ts';

export const DECK_JOINT = {
  wide: 0.32,
  rim: 0.009,
  comb: { middle: 0.16, reach: 0.052, tooth: 0.105, gap: 0.008, mean: 0.3 },
  bolts: { rows: [0.05, 0.27], every: 0.32, radius: 0.017, ring: 1.7 },
  steel: { colour: [0.185, 0.18, 0.172], metal: 0.6, rough: [0.46, 0.68], glow: 0.42 },
  rust: { colour: [0.105, 0.045, 0.018], from: [0.4, 0.82], most: 0.78, bleeds: 0.22, bled: [1, 0.72, 0.46] },
  worn: { metres: [0.05, 1.25], ragged: 0.95, dark: 0.2, chips: [0.6, 0.76], chipped: 0.34, rough: 0.05 },
  rubber: { across: [2.6, 7.1], along: [0.055, 0.12], from: [0.44, 0.74], lane: 24, near: 5, least: 0.34, dark: 0.5, smooth: 0.05 },
} as const;

export interface JointStep {
  readonly along: number;
  readonly until: number;
}

export const DECK_NOISE = `float deckHash(vec2 at){ return fract(sin(dot(at, vec2(127.1, 311.7))) * 43758.5453); }
float deckNoise(vec2 at){
  vec2 cell = floor(at), inside = fract(at);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(deckHash(cell), deckHash(cell + vec2(1.0, 0.0)), inside.x), mix(deckHash(cell + vec2(0.0, 1.0)), deckHash(cell + vec2(1.0, 1.0)), inside.x), inside.y);
}
float deckCloud(vec2 at, vec2 soft){ return mix(deckNoise(at), 0.5, smoothstep(0.35, 1.1, max(soft.x, soft.y))); }`;

const { wide, rim, comb, bolts, steel, rust, worn, rubber } = DECK_JOINT;

const placed = (step: JointStep | null): string => (step === null ? 'float joinBack = 0.0, joinOff = vEdge;' : `float joinPast = vDeck.y - ${n(step.along)}, joinBack = step(0.0, joinPast) * step(joinPast, vEdge) * step(vDeck.x, ${n(step.until)}), joinOff = mix(vEdge, joinPast, joinBack);`);

export const jointWear = (step: JointStep | null): string => `${placed(step)}
float joinRun = mix(vDeck.y, vDeck.x, joinBack), joinSoft = max(mix(fwidth(vEdge), deckSoft.y, joinBack), 0.0005), joinLong = mix(deckSoft.y, deckSoft.x, joinBack);
float joinOn = clamp((${n(wide)} - joinOff) / joinSoft + 0.5, 0.0, 1.0), wornOff = joinOff - ${n(wide)} + (deckNoise(vDeck * vec2(2.3, 1.1)) - 0.5) * ${n(worn.ragged)};
float deckWorn = (1.0 - smoothstep(${worn.metres.map(n).join(', ')}, wornOff)) * (1.0 - joinOn);
float deckChips = smoothstep(${worn.chips.map(n).join(', ')}, mix(deckNoise(vDeck * vec2(8.7, 6.1)), 0.5, smoothstep(0.02, 0.12, deckSoft.y))) * deckWorn;
float deckRubber = smoothstep(${rubber.from.map(n).join(', ')}, deckNoise(vec2(vDeck.x * ${n(rubber.across[0])}, vDeck.y * ${n(rubber.along[0])})) * 0.6 + deckCloud(vec2(vDeck.x * ${n(rubber.across[1])} + 9.0, vDeck.y * ${n(rubber.along[1])}), vec2(deckSoft.x * ${n(rubber.across[1])}, 0.0)) * 0.4) * exp(-vDeck.x * vDeck.x / ${n(rubber.lane)}) * mix(${n(rubber.least)}, 1.0, exp(-max(joinOff, 0.0) / ${n(rubber.near)})) * (1.0 - joinOn);
diffuseColor.rgb *= (1.0 - deckWorn * ${n(worn.dark)}) * (1.0 - deckChips * ${n(worn.chipped)}) * (1.0 - deckRubber * ${n(rubber.dark)});
diffuseColor.rgb *= mix(vec3(1.0), ${v(rust.bled)}, exp(-max(joinOff - ${n(wide)}, 0.0) / ${n(rust.bleeds)}) * smoothstep(0.4, 0.75, deckNoise(vec2(joinRun * 2.9, 1.7))) * (1.0 - joinOn) * 0.8);
roughnessFactor = clamp(roughnessFactor + deckChips * ${n(worn.rough)} - deckRubber * ${n(rubber.smooth)}, 0.34, 1.0);`;

export const JOINT_STEEL = `if (joinOn > 0.0) {
  float joinClose = 1.0 - smoothstep(0.35, 1.0, joinLong / ${n(comb.tooth)}), joinSide = step(0.5, fract(joinRun / ${n(comb.tooth * 2)})) * 2.0 - 1.0;
  float joinGap = max(deckBand(joinOff - ${n(comb.middle)} - ${n(comb.reach)} * joinSide, ${n(comb.gap)}, joinSoft), deckBand(deckOff(joinRun, ${n(comb.tooth)}), ${n(comb.gap)}, joinLong) * deckBand(joinOff - ${n(comb.middle)}, ${n(comb.reach)}, joinSoft));
  joinGap = mix(deckBand(joinOff - ${n(comb.middle)}, ${n(comb.reach + comb.gap)}, joinSoft) * ${n(comb.mean)}, joinGap, joinClose);
  joinGap = max(joinGap, max(deckBand(joinOff, ${n(rim)}, joinSoft), deckBand(joinOff - ${n(wide)}, ${n(rim)}, joinSoft)) * 0.85);
  float boltFar = length(vec2(min(abs(joinOff - ${n(bolts.rows[0])}), abs(joinOff - ${n(bolts.rows[1])})), deckOff(joinRun, ${n(bolts.every)}))), boltSoft = max(joinSoft, joinLong), boltSeen = 1.0 - smoothstep(0.4, 1.3, boltSoft / ${n(bolts.radius)});
  float bolt = clamp((${n(bolts.radius)} - boltFar) / boltSoft + 0.5, 0.0, 1.0) * boltSeen, boltRing = clamp((${n(Number((bolts.radius * bolts.ring).toFixed(4)))} - boltFar) / boltSoft + 0.5, 0.0, 1.0) * boltSeen - bolt;
  float joinGrime = deckCloud(vec2(joinRun * 3.1, joinOff * 11.0), vec2(joinLong * 3.1, joinSoft * 11.0));
  float joinRust = smoothstep(${rust.from.map(n).join(', ')}, joinGrime * 0.55 + deckNoise(vec2(joinRun * 0.43, 3.0)) * 0.4 + (joinGap + boltRing) * 0.3) * ${n(rust.most)};
  vec3 joinSkin = mix(${v(steel.colour)} * (0.78 + 0.44 * joinGrime), ${v(rust.colour)}, joinRust) * (1.0 - 0.94 * joinGap) * (1.0 - 0.65 * boltRing) * (1.0 + 0.3 * bolt);
  diffuseColor.rgb = mix(diffuseColor.rgb, joinSkin, joinOn);
  metalnessFactor = mix(metalnessFactor, ${n(steel.metal)} * (1.0 - joinRust) * (1.0 - joinGap), joinOn);
  roughnessFactor = mix(roughnessFactor, mix(${n(steel.rough[0])}, ${n(steel.rough[1])}, max(joinRust, joinGap)), joinOn);
  normal = normalize(mix(normal, nonPerturbedNormal, joinOn * 0.85));
}`;

export const JOINT_GLOW = `mix(1.0, ${n(steel.glow)}, joinOn)`;
