import { glslNumber as n, glslVector as v } from './glsl.ts';

export const RUIN_SKIN = {
  stone: [0.147, 0.131, 0.108],
  sheet: { mean: 0.15, span: [-2.2, 1.3], share: [0.17, 0.36], from: [0.3, 0.7], hue: 0.3, far: 0.7 },
  joint: { from: [0.25, 0.72], tone: [1.3, 0.92] },
  scan: { mean: 0.495, broad: 0.043, turn: 0.55, middle: 0.17, soft: [2.4, 1], shift: 0.37, least: 0.004, level: [7.3, 7.3], side: [3.1, 0] },
  weather: { tone: [0.62, 1.24], from: [0.3, 0.66], crust: [0.086, 0.083, 0.076], mixed: 0.22, crusted: [0.42, 0.9], share: 0.52, high: [9, 25, 0.16] },
  streak: { colour: [0.034, 0.032, 0.029], ledges: [18.75, 24.1, 25.9], tops: [19.3, 24.4], lip: [-0.05, 0.12], thread: [0.31, 0.02], from: [0.3, 0.62], reach: [0.9, 5.6], share: 0.62 },
  foot: { hill: [-14.5, 6.2, -20, 0.36], bay: [14.5, 0.87], soft: 0.6, high: [0.5, 3.6], ragged: 5, stain: [0.074, 0.062, 0.043], stained: 0.65 },
  moss: { colour: [0.04, 0.049, 0.018], foot: 0.6, ledge: 0.45, level: [0.55, 0.9], from: [0.36, 0.56] },
  grain: { tone: 0.4, lean: 0.35, close: [0.008, 0.07] },
  relief: [0.5, 0.75],
  air: 2.3,
  bounce: { colour: [0.72, 0.56, 0.38], under: 2.3, side: 0.9, dusk: 0.55 },
  occlusion: 0.75,
  distant: 0.93,
  fill: { dark: [0.053, 0.047, 0.037], pale: [0.11, 0.099, 0.082], broad: 0.4, fine: 1.7, mixed: 0.4, from: [0.28, 0.68], air: 0.75 },
} as const;

export interface RuinShader {
  readonly vertex: { readonly declare: string; readonly body: string };
  readonly declare: string;
  readonly normal: string;
  readonly fragment: string;
  readonly lit: string;
}

const SENT = 'varying vec3 vRuin;', LUMA = 'vec3(0.2126, 0.7152, 0.0722)';
const SCAN = `${SENT} uniform sampler2D tGrain; float ruinClose = 1.0;
float ruinScan(vec2 at, float soft){ return texture2D(tGrain, at, soft).g; }`;
const vertex = { declare: SENT, body: 'vRuin = vec3(transformed.xy, transformed.z * sign(determinant(mat3(modelMatrix))));' } as const;
const between = ([low, high]: readonly [number, number], value: string): string => `smoothstep(${n(low)}, ${n(high)}, ${value})`;
const blend = ([low, high]: readonly [number, number], share: string): string => `mix(${n(low)}, ${n(high)}, ${share})`;

function shapes(): string {
  const { stone, sheet, joint, scan, weather } = RUIN_SKIN, along = Math.cos(scan.turn) * scan.broad, across = Math.sin(scan.turn) * scan.broad;
  return `vec3 ruinRise = inverseTransformDirection(nonPerturbedNormal, viewMatrix), ruinFace = abs(cross(dFdx(vRuin), dFdy(vRuin)));
vec2 ruinWall = ruinFace.y > max(ruinFace.x, ruinFace.z) ? vRuin.xz + ${v(scan.level)} : ruinFace.x > ruinFace.z ? vRuin.zy + ${v(scan.side)} : vRuin.xy;
float ruinBroad = ruinScan(vec2(ruinWall.x * ${n(along)} - ruinWall.y * ${n(across)}, ruinWall.x * ${n(across)} + ruinWall.y * ${n(along)}), ${n(scan.soft[0])}), ruinMiddle = ruinScan(ruinWall * ${n(scan.middle)} + ${n(scan.shift)}, ${n(scan.soft[1])});
vec3 ruinSheet = diffuseColor.rgb / diffuse;
float ruinOpen = ${between(sheet.from, 'ruinMiddle')}, ruinLuma = max(dot(ruinSheet, ${LUMA}), ${n(scan.least)});
float ruinTone = clamp(log2(ruinLuma / ${n(sheet.mean)}), ${n(sheet.span[0])}, ${n(sheet.span[1])}) * ${blend(sheet.share, 'ruinOpen')} * mix(${n(sheet.far)}, 1.0, ruinClose);
diffuseColor.rgb = ${v(stone)} * diffuse * exp2(ruinTone) * mix(vec3(1.0), ruinSheet / ruinLuma, ${n(sheet.hue)});
diffuseColor.rgb *= mix(${blend(joint.tone, 'ruinOpen')}, 1.0, ${between(joint.from, 'texelRoughness.r')}) * ${blend(weather.tone, between(weather.from, 'ruinBroad'))};
float ruinCrust = 1.0 - mix(ruinBroad, ruinMiddle, ${n(weather.mixed)}) + smoothstep(${n(weather.high[0])}, ${n(weather.high[1])}, vRuin.y) * ${n(weather.high[2])};
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(weather.crust)}, ${between(weather.crusted, 'ruinCrust')} * ${n(weather.share)});`;
}

function stains(): string {
  const { scan, streak, foot, moss } = RUIN_SKIN, { hill, bay, soft } = foot;
  return `float ruinDrop = (vRuin.y < ${n(streak.tops[0])} ? ${n(streak.ledges[0])} : vRuin.y < ${n(streak.tops[1])} ? ${n(streak.ledges[1])} : ${n(streak.ledges[2])}) - vRuin.y;
float ruinStreak = ${between(streak.lip, 'ruinDrop')} * exp(-max(ruinDrop, 0.0) / ${blend(streak.reach, 'ruinBroad')}) * ${between(streak.from, `1.0 - ruinScan(ruinWall * ${v(streak.thread)}, 0.0)`)};
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(streak.colour)}, ruinStreak * ${n(streak.share)});
float ruinFoot = mix(${n(hill[1])} + max(${n(hill[2])} - vRuin.x, 0.0) * ${n(hill[3])}, -max(vRuin.x - ${n(bay[0])}, 0.0) * ${n(bay[1])}, smoothstep(${n(-soft)}, ${n(soft)}, vRuin.x - ${n(hill[0])}));
float ruinDamp = 1.0 - ${between(foot.high, `vRuin.y - ruinFoot + (ruinMiddle - ${n(scan.mean)}) * ${n(foot.ragged)}`)};
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(foot.stain)}, ruinDamp * ${n(foot.stained)});
float ruinMoss = max(ruinDamp * ruinDamp * ${n(moss.foot)}, ${between(moss.level, 'ruinRise.y')} * ${n(moss.ledge)}) * ${between(moss.from, 'ruinMiddle')};
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(moss.colour)}, ruinMoss);`;
}

export function ruinShader(): RuinShader {
  const { scan, grain, relief, air, bounce } = RUIN_SKIN;
  return {
    vertex,
    declare: `${SCAN} uniform sampler2D tGrainLean; uniform float uGrain;`,
    normal: `ruinClose = 1.0 - ${between(grain.close, 'length(fwidth(vRuin))')};
vec2 ruinLean = texture2D(tGrainLean, vNormalMapUv * uGrain).xy * 2.0 - 1.0;
normal = normalize(mix(nonPerturbedNormal, normal, ${blend(relief, 'ruinClose')}) + (tbn[0] * ruinLean.x - tbn[1] * ruinLean.y) * ${n(grain.lean)} * ruinClose);`,
    fragment: `${shapes()}
${stains()}
diffuseColor.rgb *= 1.0 + (ruinScan(vMapUv * uGrain, 0.0) - ${n(scan.mean)}) * ${n(grain.tone)} * ruinClose;`,
    lit: `#if defined( RE_IndirectDiffuse )
  irradiance *= mix(${n(air)}, 1.0, uTurn);
  irradiance += ${v(bounce.colour)} * (max(-ruinRise.y, 0.0) * ${n(bounce.under)} + (1.0 - abs(ruinRise.y)) * ${n(bounce.side)}) * (1.0 - uTurn) * mix(1.0, ${n(bounce.dusk)}, uDusk);
#endif`,
  };
}

export function fillShader(): RuinShader {
  const { fill } = RUIN_SKIN;
  return {
    vertex,
    declare: SCAN,
    normal: '',
    fragment: `diffuseColor.rgb = mix(${v(fill.dark)}, ${v(fill.pale)}, ${between(fill.from, `mix(ruinScan(vRuin.xy * ${n(fill.broad)}, 0.0), ruinScan(vRuin.xy * ${n(fill.fine)}, 0.0), ${n(fill.mixed)})`)});`,
    lit: `#if defined( RE_IndirectDiffuse )
  irradiance *= mix(${n(fill.air)}, 1.0, uTurn);
#endif`,
  };
}
