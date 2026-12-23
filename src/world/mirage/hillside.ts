export const HILLSIDE = {
  from: [38, 150],
  shrubs: { cell: 3.1, wide: [0.24, 0.54], thick: [0.34, 1.12], height: 1.05 },
  clumps: { cell: 9.5, wide: [0.2, 0.48], thick: [-0.08, 0.74], height: 1.25 },
  jitter: 0.6,
  shade: { reach: 1.15, dark: 0.62 },
  soft: [0.1, 0.55],
  blend: [0.32, 1.15],
  average: 0.54,
  ragged: { metres: 5.3, gain: 1.5 },
  patches: { metres: 143, from: 0.05, to: 0.34 },
  leaves: { dark: [0.021, 0.027, 0.011], light: [0.074, 0.075, 0.03], sage: [0.112, 0.11, 0.066], rust: [0.088, 0.052, 0.024] },
  wood: { dark: [0.014, 0.021, 0.009], light: [0.04, 0.05, 0.018] },
  straw: { tint: [1.27, 1.07, 0.62], gain: 1.14, share: 0.84 },
  onRock: 0.7,
  least: 0.16,
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const list = (values: readonly number[]): string => values.map(glsl).join(', ');
const triple = (values: readonly number[]): string => `vec3(${list(values)})`;
const { shrubs, clumps, shade, leaves, wood, straw, patches, ragged } = HILLSIDE;

export const HILLSIDE_GLSL = `
struct Bush { float cover; float dark; vec2 lean; float tone; };
vec2 bushHash(vec2 p){
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
Bush bushAt(vec2 plan, float cell, vec2 wide, float thick, vec2 sunFlat, float print){
  Bush made = Bush(0.0, 0.0, vec2(0.0), 0.5);
  vec2 grid = plan / cell, base = floor(grid - 0.5);
  float blur = print / cell, soft = clamp(blur, ${list(HILLSIDE.soft)});
  for (int i = 0; i < 4; i++) {
    vec2 at = base + vec2(float(i & 1), float(i >> 1)), who = bushHash(at), more = bushHash(at + 57.3);
    if (more.y > thick) continue;
    float size = mix(wide.x, wide.y, more.x);
    vec2 away = (grid - at - 0.5 - (who - 0.5) * ${glsl(HILLSIDE.jitter)}) / size;
    float on = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, length(away));
    made.dark = max(made.dark, 1.0 - smoothstep(0.55, 1.35, length(away + sunFlat * ${glsl(shade.reach)})));
    if (on > made.cover) {
      made.cover = on;
      made.lean = away * on;
      made.tone = who.x;
    }
  }
  float keep = 1.0 - smoothstep(${list(HILLSIDE.blend)}, blur), usual = clamp(thick, 0.0, 1.0) * ${glsl(HILLSIDE.average)};
  made.cover = mix(usual, made.cover, keep);
  made.dark = mix(usual * 0.6, made.dark, keep);
  made.lean *= keep;
  made.tone = mix(0.5, made.tone, keep);
  return made;
}
void clothe(inout vec3 colour, inout vec3 up, vec3 place, vec3 mask, vec3 sunWay, float metres, float print){
  float on = smoothstep(${list(HILLSIDE.from)}, metres);
  if (on <= 0.0) return;
  vec2 plan = place.xz, sunFlat = normalize(sunWay.xz + vec2(0.0001));
  vec3 grain = texture2D(tGrass, plan / ${glsl(ragged.metres)}).rgb;
  vec2 torn = plan + (grain.rg - 0.35) * ${glsl(ragged.gain)};
  float patches = smoothstep(${glsl(patches.from)}, ${glsl(patches.to)}, groundLuma(texture2D(tGrass, plan / ${glsl(patches.metres)}).rgb));
  float growth = max(mask.b * (0.5 + 0.75 * patches), ${glsl(HILLSIDE.least)}) * (1.0 - mask.r * ${glsl(HILLSIDE.onRock)});
  Bush low = bushAt(torn, ${glsl(shrubs.cell)}, vec2(${list(shrubs.wide)}), mix(${list(shrubs.thick)}, growth), sunFlat, print);
  Bush high = bushAt(torn.yx + 311.0, ${glsl(clumps.cell)}, vec2(${list(clumps.wide)}), mix(${list(clumps.thick)}, growth * patches), sunFlat.yx, print);
  high.lean = high.lean.yx;
  vec3 dry = groundLuma(colour) * ${triple(straw.tint)} * ${glsl(straw.gain)};
  vec3 leaf = mix(${triple(leaves.dark)}, ${triple(leaves.light)}, low.tone);
  leaf = mix(leaf, ${triple(leaves.sage)}, smoothstep(0.78, 0.84, low.tone));
  leaf = mix(leaf, ${triple(leaves.rust)}, smoothstep(0.93, 0.96, low.tone));
  vec3 crown = mix(${triple(wood.dark)}, ${triple(wood.light)}, high.tone);
  vec3 made = mix(colour, dry, ${glsl(straw.share)} * (1.0 - mask.r * 0.8));
  made *= 1.0 - max(low.dark, high.dark) * ${glsl(shade.dark)};
  made = mix(made, leaf * (0.72 + grain.g * 1.6), low.cover);
  made = mix(made, crown * (0.72 + grain.g * 1.6), high.cover);
  vec2 lean = mix(low.lean * ${glsl(shrubs.height)}, high.lean * ${glsl(clumps.height)}, high.cover);
  colour = mix(colour, made, on);
  up = normalize(up + vec3(lean.x, 0.0, lean.y) * on);
}`;
