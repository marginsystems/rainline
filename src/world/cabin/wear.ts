import { glsl, pair, vector } from './glsl.ts';
import { RIM } from './rim.ts';

export const WEAR = {
  marks: { suede: 1, leather: 2, sleeve: 3, stitch: 4, metal: 5, vinyl: 6 },
  broad: 5.9,
  held: 0.04,
  black: { sun: 0.24, nap: 0.5, tan: [0.22, 0.46], pale: [0.12, 0.3], bright: 0.25 },
  middle: { turns: [15, 6.5], warp: 0.13 },
  fine: { turns: [41, 18], warp: 0.12, gone: [0.16, 0.4] },
  suede: { slope: [0.008, 0.003, 0.004], tone: [0.025, 0.012, 0.014], sunlit: 0.08 },
  leather: { slope: [0.018, 0.008, 0.012], tone: [0.04, 0.02], crease: { wide: 0.3, from: [0.1, 1.1], dark: 0.07, slope: 0.035 }, shine: 0.12, sunlit: 0.25 },
  vinyl: { turns: 165, warp: 0.4, gone: [0.2, 0.44], slope: [0.02, 0.008, 0.034], tone: [0.05, 0.04, 0.03], rough: 0.05 },
  metal: { slope: 0.05, tone: [0.7, 0.2, 0.1], rough: [0.05, 0.03], shine: { least: 0.16, from: [-0.35, 1.05], middle: 0.3 } },
  dust: { up: [0.62, 0.97], deep: [-0.86, -1.42], least: 0.22, patch: [0.62, 0.14, 0.08], colour: [0.32, 0.295, 0.26], most: 0.05 },
  dash: { behind: -0.79, above: -0.31, across: [0.262, 0.546, 1.04], along: -0.853, valley: { sharp: 150, slope: 0.4 }, pucker: { turns: 62, reach: 40, slope: 0.035, gone: [0.14, 0.36] }, dirt: 0.25, brow: { at: -0.803, sharp: 60, lift: 0.28, patch: [0.7, 0.14, 0.1] }, grain: { turns: 150, warp: 0.5, gone: [0.2, 0.44], slope: 0.05, tone: 0.09 }, rub: { across: [31, 0, 9], along: [5, 0, 13], warp: 0.55, from: [0.1, 1.3], lift: 0.08 } },
  polish: { deep: 0.03, wide: 0.032, turn: 0.98, spread: 0.36, tone: 0.26, rough: 0.4, patch: [0.74, 0.3] },
  lid: { from: [0.5, -0.35, -0.7], middle: [0.86, -0.474], half: [0.25, 0.086], round: 0.024, gap: 0.0019, dark: 0.82, lip: { reach: 0.0075, slope: 0.9 }, pad: { reach: 0.05, slope: 0.42 } },
  stitch: { least: 0.3, broad: 0.2, middle: 0.14, faded: [0.2, 0.066, 0.048], share: 0.9, shine: 0.15, thin: 0.8 },
  sleeve: {
    axis: [0, -0.4906, 0.8714],
    side: [0, 0.8714, 0.4906],
    thin: 0.004,
    wheel: [0, 0.4067, 0.9135],
    follow: [0.02, 0.46],
    loose: 0.85,
    broad: { turns: [5, 4.2], warp: 0.34 },
    fold: { round: 6.2, along: 9.5, lean: [7, -4], turned: 9, ease: 0.2, middle: 0.72, taut: [0.12, -0.35, 0.95] },
    high: { cuff: [0.034, 0.06], wrist: [0.1, 0.17], elbow: [0.2, 0.3], metres: [0.0028, 0.0022, 0.005] },
    small: { round: 17, along: 22, warp: 0.5, slope: 0.05 },
    wool: [0.037, 0.042, 0.05],
    crumple: 0.2,
    valley: { from: [-0.46, 0.02], dark: 0.56 },
    fluff: 0.05,
    fuzz: { lift: 0.1, sharp: 1.8, even: 0.7, broken: 0.6 },
    knit: { columns: 96, rows: 320, vee: 0.6, loose: 0.1, gone: [0.24, 0.46], tone: [0.15, 0.32], slope: [0.3, 0.14] },
    rib: { count: 104, from: [0.07, 0.084], gone: [0.2, 0.44], tone: 0.2, slope: 0.34 },
    seam: { turn: 0.29, groove: 0.0009, dark: 0.62, lap: { wide: 0.0034, slope: 0.34 }, thread: { beside: 0.0042, half: 0.00055, every: 0.0048, long: 0.68, tone: 1.2, gone: [0.3, 0.6] }, pucker: { every: 0.013, reach: 0.011, slope: 0.13, stray: 1.5 } },
    yarn: { turns: 270, warp: 0.6, gone: [0.2, 0.44], tone: 0.14 },
  },
  glove: { broad: 13, middle: { turns: [41, 19], warp: 0.14 }, crack: { turns: [118, 67], warp: 0.2, wide: 0.34, slope: 0.24, dark: 0.3, gone: [0.14, 0.34] }, hollow: [0.42, 0.95], tint: [0.36, 0.345, 0.325], grime: [0.5, 0.43, 0.36], patch: [0.3, 0.36, 0.2], shine: [1, 1.15], relief: 1.7, soft: 0.2, tip: { from: [0.138, 0.158], colour: [0.6, 0.54, 0.48], patch: [0.8, 0.2] }, hide: { luma: 0.36, hue: [0.2, 0.36, 0.66, 0.82], green: [0.66, 0.8], least: 0.04, lift: 0.08, yellow: { from: [0.44, 0.62], calm: 0.55 } },
    press: { tube: 0.017, wide: 0.006, dark: 0.62, open: [0.2, 0.75] },
    cuff: { wrist: [0.154, 0.0422, 0.0921], along: [0.1553, -0.8269, 0.5405], from: [0.03, 0.054], round: [0.045, 0.058], dark: 0.55 } },
} as const;

export type Mark = keyof typeof WEAR.marks;

export type Wave = readonly [number, number, number, number];

type Spot = readonly [number, number, number];

const bent = (turns: number): number => {
  const place = (turns - Math.floor(turns)) * 2 - 1;
  return place * (4 - 4 * Math.abs(place));
};

export function wearWave([x, y, z]: Spot): Wave {
  const [a, b, c] = [bent(x), bent(y), bent(z)], [d, e, f] = [bent(x + 0.25), bent(y + 0.25), bent(z + 0.25)];
  return [d * e - a * c, e * f - b * a, f * d - c * b, a * e + b * f + c * d];
}

export const WAVE_GLSL = `
vec4 wearWave(vec3 at){
  vec3 rise = fract(at) * 2.0 - 1.0, level = fract(at + 0.25) * 2.0 - 1.0;
  rise *= 4.0 - 4.0 * abs(rise);
  level *= 4.0 - 4.0 * abs(level);
  return vec4(level * level.yzx - rise * rise.zxy, dot(rise, level.yzx));
}`;

const { seam } = WEAR.sleeve;
const { sleeve, dash, dust, lid, suede, leather, stitch, metal, vinyl, fine, middle } = WEAR, { fold, high, small, broad } = sleeve;

export const FOLD_GLSL = `${WAVE_GLSL}
vec4 wearFold(vec3 at, float turned){
  vec4 slack = wearWave(vec3(at.xy * ${glsl(broad.turns[0])}, at.z * ${glsl(broad.turns[1])}));
  vec2 lean = vec2(${glsl(fold.lean[0])} + ${glsl(fold.turned)} * turned, ${glsl(fold.lean[1])});
  vec4 cloth = wearWave(vec3(at.xy * ${glsl(fold.round)}, at.z * ${glsl(fold.along)} + dot(at.xy, lean)) + slack.xyz * ${glsl(broad.warp)});
  float ridge = sqrt(cloth.w * cloth.w + ${glsl(fold.ease ** 2)});
  vec3 climb = cloth.xyz * (cloth.w / ridge * ${glsl(Math.PI * 2)});
  float loose = mix(${glsl(fold.taut[0])}, 1.0, smoothstep(${pair(fold.taut.slice(1))}, slack.w));
  return vec4(climb.xy * ${glsl(fold.round)} + climb.z * lean, climb.z * ${glsl(fold.along)}, ridge - ${glsl(fold.middle)}) * loose;
}
float wearSlack(float along){
  float wrist = mix(${pair(high.metres.slice(0, 2))}, smoothstep(${pair(high.wrist)}, along));
  return smoothstep(${pair(high.cuff)}, along) * mix(wrist, ${glsl(high.metres[2])}, smoothstep(${pair(high.elbow)}, along));
}`;

const isMark = (mark: Mark): string => `abs(vWear.w - ${glsl(WEAR.marks[mark])}) < 0.5`;

export interface WearKinds {
  readonly nap: string;
  readonly sleeve: string;
  readonly leather: string;
  readonly stitch: string;
  readonly metal: string;
  readonly vinyl: string;
}

const sleeveShape = (isSleeve: string): string => `
if (${isSleeve}) {
  mat3 armTurn = mat3(uCabinFrom * modelMatrix);
  float along = dot(position, ${vector(sleeve.axis)});
  vTwist.z = 0.5 * dot(${vector(sleeve.wheel)}, vec3(armTurn[ 1 ].z - armTurn[ 2 ].y, armTurn[ 2 ].x - armTurn[ 0 ].z, armTurn[ 0 ].y - armTurn[ 1 ].x));
  float held = -vTwist.z * ${glsl(sleeve.loose)} * smoothstep(${pair(sleeve.follow)}, along);
  vTwist.xy = vec2(cos(held), sin(held));
  vec2 around = vec2(position.x, dot(position, ${vector(sleeve.side)}));
  vWear.xyz = vec3(around.x * vTwist.x - around.y * vTwist.y, around.x * vTwist.y + around.y * vTwist.x, along);
  transformed += (vec3(around.x, 0.0, 0.0) + ${vector(sleeve.side)} * around.y) * (wearFold(vWear.xyz, vTwist.z).w * wearSlack(along) / max(length(around), ${glsl(sleeve.thin)}));
}`;

export const wearVertex = (kinds: WearKinds): { readonly declare: string; readonly shape: string } => ({
  declare: `
varying vec4 vWear;
varying vec3 vTwist;${FOLD_GLSL}`,
  shape: `
vWear = vec4(position, ${kinds.sleeve} ? ${glsl(WEAR.marks.sleeve)} : ${kinds.stitch} ? ${glsl(WEAR.marks.stitch)} : ${kinds.nap} ? ${glsl(WEAR.marks.suede)} : ${kinds.leather} ? ${glsl(WEAR.marks.leather)} : ${kinds.metal} ? ${glsl(WEAR.marks.metal)} : ${kinds.vinyl} ? ${glsl(WEAR.marks.vinyl)} : 0.0);
vTwist = vec3(1.0, 0.0, 0.0);${sleeveShape(kinds.sleeve)}`,
});

export const WEAR_DECLARE = `
uniform mat3 normalMatrix;
varying vec4 vWear;
varying vec3 vTwist;${FOLD_GLSL}`;

const hill = (wave: string, [first, second]: readonly [string, string], turns: readonly [number, number], slope: number): string => `${wave}.${first} * ${glsl(turns[0] / Math.hypot(...turns) * slope)} + ${wave}.${second} * ${glsl(turns[1] / Math.hypot(...turns) * slope)}`;
const creased = (slope: number): string => hill('wearMiddle', ['zxy', 'yzx'], middle.turns, slope), grained = (slope: number): string => hill('wearFine', ['yzx', 'zxy'], fine.turns, slope);

const WAVES = `
float wearStep = max(length(dFdx(vWear.xyz)), length(dFdy(vWear.xyz)));
vec4 wearBroad = wearWave(vWear.xyz * ${glsl(WEAR.broad)});
vec4 wearMiddle = wearWave(vWear.yzx * ${glsl(middle.turns[0])} + vWear.zxy * ${glsl(middle.turns[1])} + wearBroad.xyz * ${glsl(middle.warp)});
float wearKept = vWear.w > 0.5 && vWear.w < ${glsl(WEAR.marks.vinyl - 0.5)} ? 1.0 - smoothstep(${pair(fine.gone)}, wearStep * ${glsl(Math.hypot(...fine.turns))}) : 0.0;
vec4 wearFine = vec4(0.0);
if (wearKept > 0.0) wearFine = wearWave(vWear.zxy * ${glsl(fine.turns[0])} + vWear.yzx * ${glsl(fine.turns[1])} + wearMiddle.xyz * ${glsl(fine.warp)}) * wearKept;
vec3 wearSlope = vec3(0.0);
float wearTone = 1.0, wearShine = 1.0, wearHeld = ${glsl(1 / WEAR.held)};`;

const DASH = `
  if (vWear.z < ${glsl(dash.behind)} && vWear.y > ${glsl(dash.above)}) {
    vec3 fromSeam = vWear.x - ${vector(dash.across)};
    float fromCross = vWear.z - ${glsl(dash.along)};
    vec3 near = exp(-abs(fromSeam) * ${glsl(dash.valley.sharp)});
    float nearCross = exp(-abs(fromCross) * ${glsl(dash.valley.sharp)});
    wearSlope.x += dot(sign(fromSeam) * near, vec3(${glsl(dash.valley.slope)}));
    wearSlope.z += sign(fromCross) * nearCross * ${glsl(dash.valley.slope)};
    float pull = max(max(exp(-abs(fromSeam.x) * ${glsl(dash.pucker.reach)}), exp(-abs(fromSeam.y) * ${glsl(dash.pucker.reach)})), exp(-abs(fromSeam.z) * ${glsl(dash.pucker.reach)}));
    float pullCross = exp(-abs(fromCross) * ${glsl(dash.pucker.reach)}), kept = 1.0 - smoothstep(${pair(dash.pucker.gone)}, wearStep * ${glsl(dash.pucker.turns)});
    vec4 pucker = wearWave(vec3(vWear.x, 0.0, vWear.z) * ${glsl(dash.pucker.turns)} + wearMiddle.xyz * 0.4);
    wearSlope.z += pucker.z * pull * kept * ${glsl(dash.pucker.slope)};
    wearSlope.x += pucker.x * pullCross * kept * ${glsl(dash.pucker.slope)};
    wearTone *= 1.0 - ${glsl(dash.dirt)} * max(max(max(near.x, near.y), near.z), nearCross);
    float brow = (vWear.z - ${glsl(dash.brow.at)}) * ${glsl(dash.brow.sharp)};
    wearTone *= 1.0 + ${glsl(dash.brow.lift)} * exp(-brow * brow) * (${glsl(dash.brow.patch[0])} + ${glsl(dash.brow.patch[1])} * wearBroad.w + ${glsl(dash.brow.patch[2])} * wearFine.w);
    vec4 grain = wearWave(vWear.xyz * ${glsl(dash.grain.turns)} + wearMiddle.xyz * ${glsl(dash.grain.warp)}) * (1.0 - smoothstep(${pair(dash.grain.gone)}, wearStep * ${glsl(dash.grain.turns)}));
    vec4 rub = wearWave(vec3(dot(vWear.xyz, ${vector(dash.rub.across)}), vWear.y, dot(vWear.xyz, ${vector(dash.rub.along)})) + wearBroad.xyz * ${glsl(dash.rub.warp)});
    wearSlope += grain.xyz * ${glsl(dash.grain.slope)};
    wearTone *= (1.0 + ${glsl(dash.grain.tone)} * grain.w) * (1.0 + ${glsl(dash.rub.lift)} * smoothstep(${pair(dash.rub.from)}, rub.w + 0.5 * wearBroad.w));
  }`;

const { polish } = WEAR;

const POLISH = `
  if (abs(vWear.z) < ${glsl(polish.deep)} && abs(length(vWear.xy) - ${glsl(RIM.radius)}) < ${glsl(polish.wide)}) {
    float turned = (abs(atan(vWear.x, vWear.y)) - ${glsl(polish.turn)}) / ${glsl(polish.spread)};
    float polished = clamp(exp(-turned * turned) * (${glsl(polish.patch[0])} + ${glsl(polish.patch[1])} * wearMiddle.w), 0.0, 1.0);
    wearTone *= 1.0 - ${glsl(polish.tone)} * polished;
    roughnessFactor = mix(roughnessFactor, ${glsl(polish.rough)}, polished);
  }`;

const SLEEVE = `
  vec4 cloth = wearFold(vWear.xyz, vTwist.z);
  float slack = wearSlack(vWear.z);
  vec3 climb = cloth.xyz * slack;
  vec4 crumple = wearWave(vec3(vWear.xy * ${glsl(small.round)}, vWear.z * ${glsl(small.along)}) + cloth.xyz * ${glsl(small.warp / fold.along / (Math.PI * 2))});
  climb.z += crumple.z * ${glsl(small.slope)} * (1.0 - smoothstep(${pair(fine.gone)}, wearStep * ${glsl(small.along)}));
  float reach = max(length(vWear.xy), 0.004), turn = atan(vWear.y, vWear.x) * ${glsl(1 / (Math.PI * 2))}, wide = wearStep / reach * ${glsl(1 / (Math.PI * 2))};
  float ribbed = 1.0 - smoothstep(${pair(sleeve.rib.from)}, vWear.z), ribKept = ribbed * (1.0 - smoothstep(${pair(sleeve.rib.gone)}, wide * ${glsl(sleeve.rib.count)}));
  float knitKept = (1.0 - ribbed) * (1.0 - smoothstep(${pair(sleeve.knit.gone)}, max(wearStep * ${glsl(sleeve.knit.rows)}, wide * ${glsl(sleeve.knit.columns)}))) * (0.8 + 0.3 * wearFine.w);
  float column = turn * ${glsl(sleeve.knit.columns)} + wearMiddle.w * ${glsl(sleeve.knit.loose)}, lane = abs(fract(column) - 0.5) * 2.0;
  vec4 yarn = wearWave(vWear.xyz * ${glsl(sleeve.yarn.turns)} + wearFine.xyz * ${glsl(sleeve.yarn.warp)}) * (1.0 - smoothstep(${pair(sleeve.yarn.gone)}, wearStep * ${glsl(sleeve.yarn.turns)}));
  float rib = turn * ${glsl(sleeve.rib.count * Math.PI * 2)}, row = (vWear.z * ${glsl(sleeve.knit.rows)} + lane * ${glsl(sleeve.knit.vee)}) * ${glsl(Math.PI * 2)};
  climb.xy += vec2(-vWear.y, vWear.x) * ((cos(rib) * ribKept * ${glsl(sleeve.rib.slope)} + sin(column * ${glsl(Math.PI * 2)}) * knitKept * ${glsl(sleeve.knit.slope[0])}) / reach);
  climb.z -= sin(row) * knitKept * ${glsl(sleeve.knit.slope[1])};
  float seamAway = (turn - ${glsl(seam.turn)}) * reach * ${glsl(Math.PI * 2)}, seamBeside = abs(seamAway), seamSoft = max(wearStep, 0.0002);
  float seamLine = (1.0 - smoothstep(${glsl(seam.groove)} - seamSoft * 0.5, ${glsl(seam.groove)} + seamSoft * 0.5, seamBeside)) * min(${glsl(seam.groove * 2)} / seamSoft, 1.0);
  float seamDash = abs(fract(vWear.z * ${glsl(1 / seam.thread.every)}) - 0.5) * 2.0, seamStep = seamSoft * ${glsl(1 / seam.thread.every)};
  float seamThread = (1.0 - smoothstep(${glsl(seam.thread.half)} - seamSoft * 0.5, ${glsl(seam.thread.half)} + seamSoft * 0.5, abs(seamBeside - ${glsl(seam.thread.beside)}))) * min(${glsl(seam.thread.half * 2)} / seamSoft, 1.0) * mix(1.0 - smoothstep(${glsl(seam.thread.long)} - seamStep, ${glsl(seam.thread.long)} + seamStep, seamDash), ${glsl(seam.thread.long)}, smoothstep(${pair(seam.thread.gone)}, seamStep));
  float seamLap = (1.0 - smoothstep(0.0, ${glsl(seam.lap.wide)}, seamBeside)) * min(${glsl(seam.lap.wide)} / seamSoft, 1.0);
  climb.xy += vec2(-vWear.y, vWear.x) * (sign(seamAway) * seamLap * ${glsl(seam.lap.slope)} / reach);
  climb.z += sin(vWear.z * ${glsl(Math.PI * 2 / seam.pucker.every)} + wearMiddle.w * ${glsl(seam.pucker.stray)}) * exp(-seamBeside * ${glsl(1 / seam.pucker.reach)}) * ${glsl(seam.pucker.slope)};
  climb.xy = vec2(climb.x * vTwist.x + climb.y * vTwist.y, climb.y * vTwist.x - climb.x * vTwist.y);
  wearSlope = vec3(climb.x, 0.0, 0.0) + ${vector(sleeve.side)} * climb.y + ${vector(sleeve.axis)} * climb.z;
  wearTone = mix(${glsl(sleeve.valley.dark)}, 1.0, smoothstep(${pair(sleeve.valley.from)}, cloth.w)) * (1.0 + ${glsl(sleeve.fluff)} * (wearFine.w + wearMiddle.w * 0.5) + ${glsl(sleeve.yarn.tone)} * yarn.w) * (1.0 + sin(rib) * ribKept * ${glsl(sleeve.rib.tone)} + (cos(row) * ${glsl(sleeve.knit.tone[0])} - lane * lane * lane * ${glsl(sleeve.knit.tone[1])}) * knitKept);
  wearTone *= 1.0 + ${glsl(sleeve.fuzz.lift)} * pow(max(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 0.0), ${glsl(sleeve.fuzz.sharp)}) * (${glsl(sleeve.fuzz.even)} + ${glsl(sleeve.fuzz.broken)} * wearFine.w);
  wearTone = (wearTone + ${glsl(seam.thread.tone)} * seamThread) * (1.0 - ${glsl(seam.dark)} * seamLine);`;

const LID = `
  if (vWear.x > ${glsl(lid.from[0])} && vWear.y < ${glsl(lid.from[1])} && vWear.z < ${glsl(lid.from[2])}) {
    vec2 lidAt = vWear.xy - ${vector(lid.middle)}, lidPast = abs(lidAt) - ${vector(lid.half.map((half) => half - lid.round))};
    vec2 lidOut = max(lidPast, 0.0), lidWay = (lidPast.x > 0.0 && lidPast.y > 0.0 ? lidOut / max(length(lidOut), 0.0001) : lidPast.x > lidPast.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * sign(lidAt);
    float lidEdge = length(lidOut) + min(max(lidPast.x, lidPast.y), 0.0) - ${glsl(lid.round)}, lidSoft = max(wearStep, 0.0004);
    wearSlope.xy += lidWay * (${glsl(lid.pad.slope)} * smoothstep(-${glsl(lid.pad.reach)}, 0.0, lidEdge) * step(lidEdge, 0.0) - sign(lidEdge) * ${glsl(lid.lip.slope)} * (1.0 - smoothstep(0.0, ${glsl(lid.lip.reach)}, abs(lidEdge))) * min(${glsl(lid.lip.reach)} / lidSoft * 0.5, 1.0));
    wearTone *= 1.0 - ${glsl(lid.dark)} * (1.0 - smoothstep(${glsl(lid.gap)} - lidSoft * 0.5, ${glsl(lid.gap)} + lidSoft, abs(lidEdge))) * min(${glsl(lid.gap)} * 2.0 / lidSoft, 1.0);
  }`;

const LEATHER = `
  float wearCrack = (1.0 - smoothstep(0.0, ${glsl(leather.crease.wide)}, abs(wearMiddle.w))) * smoothstep(${pair(leather.crease.from)}, wearBroad.w);
  wearSlope = wearBroad.xyz * ${glsl(leather.slope[0])} + (${creased(1)}) * (${glsl(leather.slope[1])} + ${glsl(leather.crease.slope)} * wearCrack * sign(wearMiddle.w)) + ${grained(leather.slope[2])};
  wearTone = (1.0 + ${glsl(leather.tone[0])} * wearBroad.w + ${glsl(leather.tone[1])} * wearFine.w) * (1.0 - ${glsl(leather.crease.dark)} * wearCrack);
  roughnessFactor = clamp(roughnessFactor - ${glsl(leather.shine)} * (wearBroad.w * 0.5 + 0.3) * (1.0 - wearCrack), 0.2, 1.0);
  wearHeld = ${glsl(1 / leather.sunlit)};${POLISH}${LID}`;

const SUEDE = `
  wearSlope = wearBroad.xyz * ${glsl(suede.slope[0])} + ${creased(suede.slope[1])} + ${grained(suede.slope[2])};
  wearTone = 1.0 + ${glsl(suede.tone[0])} * wearBroad.w + ${glsl(suede.tone[1])} * wearMiddle.w + ${glsl(suede.tone[2])} * wearFine.w;
  wearHeld = ${glsl(1 / suede.sunlit)};${DASH}`;

const STITCH = `
  wearTone = clamp(${glsl(1 - stitch.least)} + ${glsl(stitch.broad)} * wearMiddle.w + ${glsl(stitch.middle)} * wearFine.w, ${glsl(stitch.least)}, 1.0);
  wearShine *= ${glsl(stitch.shine)};
  roughnessFactor = 1.0;
  diffuseColor = vec4(mix(diffuseColor.rgb, ${vector(stitch.faded)} * dot(diffuseColor.rgb, vec3(0.6)), ${glsl(stitch.share)}), diffuseColor.a * ${glsl(stitch.thin)});`;

const METAL = `
  wearSlope = wearBroad.xyz * ${glsl(metal.slope)};
  wearTone = ${glsl(metal.tone[0])} + ${glsl(metal.tone[1])} * wearBroad.w + ${glsl(metal.tone[2])} * wearMiddle.w;
  wearShine = mix(${glsl(metal.shine.least)}, 1.0, smoothstep(${pair(metal.shine.from)}, wearBroad.w + ${glsl(metal.shine.middle)} * wearMiddle.w));
  roughnessFactor = clamp(roughnessFactor + ${glsl(metal.rough[0])} * wearBroad.w + ${glsl(metal.rough[1])} * wearFine.w, 0.07, 1.0);`;

const VINYL = `
  vec4 pebble = wearWave(vWear.xyz * ${glsl(vinyl.turns)} + wearMiddle.xyz * ${glsl(vinyl.warp)}) * (1.0 - smoothstep(${pair(vinyl.gone)}, wearStep * ${glsl(vinyl.turns)}));
  wearSlope = wearBroad.xyz * ${glsl(vinyl.slope[0])} + ${creased(vinyl.slope[1])} + pebble.xyz * ${glsl(vinyl.slope[2])};
  wearTone = 1.0 + ${glsl(vinyl.tone[0])} * wearBroad.w + ${glsl(vinyl.tone[1])} * wearMiddle.w + ${glsl(vinyl.tone[2])} * pebble.w;
  roughnessFactor = clamp(roughnessFactor + ${glsl(vinyl.rough)} * wearMiddle.w, 0.2, 1.0);`;

export const WEAR_SHINE = `
reflectedLight.directSpecular *= wearShine / (1.0 + wearHeld * dot(reflectedLight.directSpecular, vec3(0.2126, 0.7152, 0.0722)));
reflectedLight.directDiffuse *= wearSun;
reflectedLight.directDiffuse /= 1.0 + wearHeld * dot(reflectedLight.directDiffuse, vec3(0.2126, 0.7152, 0.0722));`;

export const WEAR_SURFACE = `${WAVES}
if (${isMark('suede')}) {${SUEDE}
} else if (${isMark('leather')}) {${LEATHER}
} else if (${isMark('sleeve')}) {${SLEEVE}
} else if (${isMark('stitch')}) {${STITCH}
} else if (${isMark('metal')}) {${METAL}
} else if (${isMark('vinyl')}) {${VINYL}
}
diffuseColor.rgb *= max(wearTone, 0.0);
float wearDust = vWear.w > 2.5 && vWear.w < ${glsl(WEAR.marks.vinyl - 0.5)} ? 0.0 : smoothstep(${pair(dust.up)}, cabinWay(nonPerturbedNormal).y) * mix(${glsl(dust.least)}, 1.0, smoothstep(${glsl(-dust.deep[0])}, ${glsl(-dust.deep[1])}, -vCabinPlace.z)) * clamp(${glsl(dust.patch[0])} + ${glsl(dust.patch[1])} * wearBroad.w + ${glsl(dust.patch[2])} * wearMiddle.w, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, ${vector(dust.colour)}, wearDust * ${glsl(dust.most)});
float wearPale = smoothstep(${pair(WEAR.black.pale)}, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
float wearSun = mix(${isMark('suede')} ? ${glsl(WEAR.black.nap)} : ${glsl(WEAR.black.sun)}, 1.0, max(smoothstep(${pair(WEAR.black.tan)}, (diffuseColor.r - diffuseColor.b) / max(diffuseColor.r, 0.001)), wearPale));
if (vWear.w < 0.5) wearHeld = mix(wearHeld, ${glsl(1 / WEAR.black.bright)}, wearPale);
wearSlope = normalMatrix * wearSlope;
normal = normalize(normal - wearSlope + normal * dot(normal, wearSlope));`;

const { glove } = WEAR, { crack } = glove;

export const GLOVE_VERTEX = {
  declare: `
varying vec3 vWear;`,
  shape: `
vWear = position;`,
  place: '',
} as const;

export const GLOVE_DECLARE = `
uniform mat3 normalMatrix;
uniform float uOpen;
varying vec3 vWear;${WAVE_GLSL}`;

const { hide, press, cuff, tip } = glove;

export const GLOVE_HIDE = `
vec4 wearHide = texture2D(map, vMapUv, ${glsl(glove.soft)});
float wearHue = (wearHide.r - wearHide.b) / max(wearHide.r, 0.001);
float wearBeige = smoothstep(${pair(hide.hue.slice(0, 2))}, wearHue) * (1.0 - smoothstep(${pair(hide.hue.slice(2))}, wearHue)) * smoothstep(${pair(hide.green)}, wearHide.g / max(wearHide.r, 0.001)), wearLuma = dot(wearHide.rgb, vec3(0.2126, 0.7152, 0.0722));
wearHide.rgb = mix(wearHide.rgb, vec3(wearLuma), ${glsl(hide.yellow.calm)} * wearBeige * smoothstep(${pair(hide.yellow.from)}, wearHue));
diffuseColor.rgb *= wearHide.rgb * mix(1.0, pow(max(wearLuma / ${glsl(hide.luma)}, ${glsl(hide.least)}), ${glsl(-hide.lift)}), wearBeige);`;

export const GLOVE_RELIEF = `
vec3 wearRelief = texture2D(normalMap, vNormalMapUv, ${glsl(glove.soft)}).xyz * 2.0 - 1.0;
normal = normalize(tbn * vec3(wearRelief.xy * normalScale, wearRelief.z));`;

export const GLOVE_SURFACE = `
vec4 wearBroad = wearWave(vWear * ${glsl(glove.broad)});
vec4 wearMiddle = wearWave(vWear.yzx * ${glsl(glove.middle.turns[0])} + vWear.zxy * ${glsl(glove.middle.turns[1])} + wearBroad.xyz * ${glsl(glove.middle.warp)});
vec4 wearCrack = wearWave(vWear.zxy * ${glsl(crack.turns[0])} + vWear.yzx * ${glsl(crack.turns[1])} + wearMiddle.xyz * ${glsl(crack.warp)});
float wearKept = 1.0 - smoothstep(${pair(crack.gone)}, max(length(dFdx(vWear)), length(dFdy(vWear))) * ${glsl(Math.hypot(...crack.turns))});
float wearLine = (1.0 - smoothstep(0.0, ${glsl(crack.wide)}, abs(wearCrack.w))) * wearKept * smoothstep(-0.5, 0.8, wearMiddle.w);
float wearHollow = 1.0 - smoothstep(${pair(glove.hollow)}, texelRoughness.r);
float wearGrime = clamp(${glsl(glove.patch[0])} + ${glsl(glove.patch[1])} * wearBroad.w + ${glsl(glove.patch[2])} * wearMiddle.w, 0.0, 1.0);
diffuseColor.rgb *= ${vector(glove.tint)} * mix(vec3(1.0), ${vector(glove.grime)}, max(wearHollow, wearGrime)) * (1.0 - ${glsl(crack.dark)} * wearLine);
float wearTip = (1.0 - smoothstep(${pair(tip.from)}, length(vWear.xy))) * clamp(${glsl(tip.patch[0])} + ${glsl(tip.patch[1])} * wearMiddle.w, 0.0, 1.0);
diffuseColor.rgb *= mix(vec3(1.0), ${vector(tip.colour)}, wearTip);
float wearGap = max(length(vec2(length(vWear.xy) - ${glsl(RIM.radius)}, vWear.z)) - ${glsl(press.tube)}, 0.0);
vec3 wearBack = vec3(abs(vWear.x), vWear.yz) - ${vector(cuff.wrist)};
float wearUp = dot(wearBack, ${vector(cuff.along)});
float wearCuff = smoothstep(${pair(cuff.from)}, wearUp) * (1.0 - smoothstep(${pair(cuff.round.map((metres) => metres ** 2))}, dot(wearBack, wearBack) - wearUp * wearUp));
diffuseColor.rgb *= (1.0 - ${glsl(press.dark)} * exp(-wearGap * ${glsl(1 / press.wide)}) * (1.0 - smoothstep(${pair(press.open)}, uOpen))) * (1.0 - ${glsl(cuff.dark)} * wearCuff);
roughnessFactor = clamp(roughnessFactor * mix(${pair(glove.shine)}, max(wearHollow, wearLine)), 0.2, 1.0);
vec3 wearSlope = normalMatrix * ((wearCrack.yzx * ${glsl(crack.turns[0] / Math.hypot(...crack.turns))} + wearCrack.zxy * ${glsl(crack.turns[1] / Math.hypot(...crack.turns))}) * (wearLine * sign(wearCrack.w) * ${glsl(crack.slope)}));
normal = normalize(normal - wearSlope + normal * dot(normal, wearSlope));`;
