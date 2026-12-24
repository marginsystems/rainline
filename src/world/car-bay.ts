import * as THREE from 'three';
import { clamp, damp } from '../../sim/math.ts';
import type { Dressing } from './car-coat.ts';
import { CARBON } from './car-rear.ts';

interface Skin {
  readonly colour: readonly [number, number, number];
  readonly metal: number;
  readonly rough: number;
}

export const BAY_SKINS: Readonly<Record<string, Skin>> = {
  carbon: { colour: [0.03, 0.03, 0.03], metal: 0, rough: 0.2 },
  crackle: { colour: [0.021, 0.021, 0.023], metal: 0, rough: 0.58 },
  cast: { colour: [0.4, 0.4, 0.39], metal: 0.86, rough: 0.5 },
  bright: { colour: [0.58, 0.58, 0.57], metal: 1, rough: 0.3 },
  rubber: { colour: [0.014, 0.014, 0.015], metal: 0, rough: 0.66 },
  iron: { colour: [0.15, 0.118, 0.094], metal: 0.6, rough: 0.6 },
  foil: { colour: [0.94, 0.6, 0.22], metal: 1, rough: 0.27 },
  silicone: { colour: [0.26, 0.014, 0.01], metal: 0, rough: 0.4 },
  cap: { colour: [0.7, 0.4, 0.02], metal: 0, rough: 0.38 },
  satin: { colour: [0.012, 0.012, 0.013], metal: 0, rough: 0.3 },
  void: { colour: [0.002, 0.002, 0.002], metal: 0, rough: 1 },
  pipe: { colour: [0.63, 0.64, 0.65], metal: 1, rough: 0.2 },
};

export const BAY_KINDS = Object.keys(BAY_SKINS);

export const BAY = {
  crackle: { size: 0.0026, tilt: 0.62 },
  cast: { size: 0.0017, tilt: 0.24 },
  foil: { size: 0.0125, tilt: 0.3, crease: 0.12, near: [0.1, 0.42] },
  near: [0.35, 0.8],
  temper: { straw: [0.25, 0.15, 0.055], blue: [0.085, 0.1, 0.2], from: 0.55, wave: 0.03 },
  soil: { from: 0.08, to: 0.55, least: 0.5 },
  glow: { colour: [1, 0.085, 0.006], hotter: 0.05, gain: 0.3, dark: 0.02, patch: 0.045, cool: 0.45, limb: 0.35 },
  light: { half: 0.09, y: 1.0, z: -0.82, colour: [1, 0.16, 0.03], strength: 0.0028, soft: 0.006 },
  heat: { rise: 0.85, fall: 0.3, cruise: 0.4, least: 0.001 },
} as const;

export const PANE = {
  bare: 0.04,
  both: 1.42,
  filter: { share: 0.5, most: 0.24 },
  pass: 0.86,
  flank: { x: 0.2525, z: -0.597, spread: 0.09965, slant: 0.995 },
  border: { inset: 0.024, front: -0.64, rear: -1.58, round: 0.02 },
  dots: { pitch: 0.0042, reach: 0.013, most: 0.46 },
  rim: { width: 0.0042, pixels: 1.35, colour: [0.74, 0.96, 0.88], gain: 0.62, inner: 0.0105, second: 0.22 },
  ripple: { size: 0.075, tilt: 0.0065 },
  boil: { tilt: 0.011, waves: [61, 47], speeds: [9, 13] },
  dust: { colour: [0.5, 0.45, 0.38], least: 0.01, streak: 0.022, across: 0.011, along: 0.24, grain: 0.01, speck: 0.0034, edge: 0.035, edgeReach: 0.02 },
  seconds: Math.PI * 200,
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const vec3 = (value: readonly number[]): string => `vec3(${value.map(glsl).join(', ')})`;
const list = (values: readonly string[], kind: string): string => `const ${kind} BAY_${kind === 'vec4' ? 'SKIN' : 'METAL'}[${values.length}] = ${kind}[${values.length}](${values.join(', ')});`;
const skins = Object.values(BAY_SKINS), kind = (name: string): string => `bayKind == ${BAY_KINDS.indexOf(name)}`;

export interface BayUniforms {
  readonly uBayHeat: THREE.IUniform<number>;
  readonly uBayTime: THREE.IUniform<number>;
}

export const createBayUniforms = (): BayUniforms => ({ uBayHeat: { value: 0 }, uBayTime: { value: 0 } });

const NOISE = `
float bayHash(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float bayNoise(vec3 p){
  vec3 cell = floor(p), f = p - cell; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bayHash(cell), bayHash(cell + vec3(1.0, 0.0, 0.0)), f.x), mix(bayHash(cell + vec3(0.0, 1.0, 0.0)), bayHash(cell + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(bayHash(cell + vec3(0.0, 0.0, 1.0)), bayHash(cell + vec3(1.0, 0.0, 1.0)), f.x), mix(bayHash(cell + vec3(0.0, 1.0, 1.0)), bayHash(cell + vec3(1.0)), f.x), f.y), f.z);
}`;

const BAY_DECLARE = `
${CARBON.declare}
varying vec2 vBay;
uniform float uBayHeat;
${list(skins.map(({ colour, rough }) => `vec4(${[...colour, rough].map(glsl).join(', ')})`), 'vec4')}
${list(skins.map(({ metal }) => glsl(metal)), 'float')}
${NOISE}
vec3 bayGrain(vec3 p){ return vec3(bayNoise(p), bayNoise(p + 17.7), bayNoise(p + 43.1)) - 0.5; }
vec3 bayCrumple(vec2 p, float blur){
  vec2 cell = floor(p), here = p - cell; float first = 9.0, second = 9.0; vec2 own = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 next = vec2(float(x), float(y)); vec3 seed = vec3(cell + next, 3.0); vec2 gap = next + vec2(bayHash(seed), bayHash(seed + 11.3)) - here; float far = dot(gap, gap);
    if (far < first) { second = first; first = far; own = cell + next; } else if (far < second) second = far;
  }
  return vec3(vec2(bayHash(vec3(own, 7.0)), bayHash(vec3(own, 23.0))) - 0.5, 1.0 - smoothstep(0.0, ${glsl(BAY.foil.crease)} + blur, sqrt(second) - sqrt(first)));
}`;

const BAY_SURFACE = `
int bayKind = int(vBay.x);
vec3 bayFlat = normal, bayStep = fwidth(vRest);
float bayPixel = max(bayStep.x, max(bayStep.y, bayStep.z));
${CARBON.surface}
roughnessFactor = BAY_SKIN[bayKind].a;
metalnessFactor = BAY_METAL[bayKind];
if (!(${kind('carbon')})) { diffuseColor.rgb = BAY_SKIN[bayKind].rgb; normal = bayFlat; }
vec3 bayTilt = vec3(0.0);
if (${kind('crackle')}) bayTilt = bayGrain(vRest / ${glsl(BAY.crackle.size)}) * ${glsl(BAY.crackle.tilt)} * (1.0 - smoothstep(${BAY.near.map(glsl).join(', ')}, bayPixel / ${glsl(BAY.crackle.size)}));
else if (${kind('cast')}) bayTilt = bayGrain(vRest / ${glsl(BAY.cast.size)}) * ${glsl(BAY.cast.tilt)} * (1.0 - smoothstep(${BAY.near.map(glsl).join(', ')}, bayPixel / ${glsl(BAY.cast.size)}));
else if (${kind('foil')}) {
  vec3 fold = bayCrumple(vRest.xy / ${glsl(BAY.foil.size)}, bayPixel / ${glsl(BAY.foil.size)});
  bayTilt = vec3(fold.xy, 0.0) * ${glsl(BAY.foil.tilt)} * (1.0 - smoothstep(${BAY.foil.near.map(glsl).join(', ')}, bayPixel / ${glsl(BAY.foil.size)}));
  diffuseColor.rgb *= 1.0 - 0.3 * fold.z;
}
normal = normalize(normal + normalMatrix * bayTilt);
if (${kind('iron')}) {
  float scorch = vBay.y + (bayNoise(vRest / ${glsl(BAY.temper.wave)}) - 0.5) * 0.4;
  diffuseColor.rgb = mix(mix(diffuseColor.rgb, ${vec3(BAY.temper.straw)}, smoothstep(${glsl(BAY.temper.from)}, 0.85, scorch) * 0.6), ${vec3(BAY.temper.blue)}, smoothstep(0.9, 1.1, scorch) * 0.55);
}
diffuseColor.rgb *= mix(${glsl(BAY.soil.least)}, 1.0, smoothstep(${glsl(BAY.soil.from)}, ${glsl(BAY.soil.to)}, vShade));
if (uBayHeat > ${glsl(BAY.glow.dark)}) {
  float bayHot = ${kind('iron')} ? vBay.y * uBayHeat * mix(${glsl(BAY.glow.cool)}, 1.0, smoothstep(0.2, 0.7, bayNoise(vRest / ${glsl(BAY.glow.patch)}))) : 0.0;
  float bayFire = bayHot * bayHot * bayHot * mix(${glsl(BAY.glow.limb)}, 1.0, max(dot(normalize(vRestNormal), normalize(vRestView)), 0.0));
  vec3 bayGap = vec3(clamp(vRest.x, -${glsl(BAY.light.half)}, ${glsl(BAY.light.half)}), ${glsl(BAY.light.y)}, ${glsl(BAY.light.z)}) - vRest;
  float bayReach = dot(bayGap, bayGap), bayLit = max(dot(normalize(vRestNormal), bayGap) / sqrt(bayReach + 0.0001) * 0.8 + 0.2, 0.0) / (bayReach + ${glsl(BAY.light.soft)});
  totalEmissiveRadiance += (${vec3(BAY.glow.colour)} + vec3(0.0, ${glsl(BAY.glow.hotter)} * bayHot, 0.0)) * bayFire * ${glsl(BAY.glow.gain)};
  totalEmissiveRadiance += diffuseColor.rgb * ${vec3(BAY.light.colour)} * bayLit * ${glsl(BAY.light.strength)} * uBayHeat * uBayHeat * uBayHeat * vShade;
}`;

const PANE_DECLARE = `
uniform mat3 normalMatrix;
varying vec2 vBay;
uniform float uBayHeat;
uniform float uBayTime;
${NOISE}
float paneInside(vec2 p){
  float wide = ${glsl(PANE.flank.x)} + ${glsl(PANE.flank.spread)} * (${glsl(PANE.flank.z)} - p.y) - ${glsl(PANE.border.inset)};
  vec2 q = vec2((abs(p.x) - wide) * ${glsl(PANE.flank.slant)}, max(p.y - ${glsl(PANE.border.front)}, ${glsl(PANE.border.rear)} - p.y)) + ${glsl(PANE.border.round)};
  return ${glsl(PANE.border.round)} - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
}`;

const PANE_SURFACE = `
float paneStep = max(fwidth(vBay.x), 0.00001), paneIn = paneInside(vRest.xz), paneInStep = max(fwidth(paneIn), 0.00001);
vec3 paneSpot = vec3(vRest.xz, 0.0);
vec2 paneTilt = (vec2(bayNoise(paneSpot / ${glsl(PANE.ripple.size)}), bayNoise(paneSpot / ${glsl(PANE.ripple.size)} + 7.3)) - 0.5) * ${glsl(PANE.ripple.tilt)};
paneTilt += vec2(sin(vRest.x * ${glsl(PANE.boil.waves[0])} + uBayTime * ${glsl(PANE.boil.speeds[0])}), sin(vRest.z * ${glsl(PANE.boil.waves[1])} - uBayTime * ${glsl(PANE.boil.speeds[1])} + vRest.x * 30.0)) * ${glsl(PANE.boil.tilt)} * uBayHeat * uBayHeat;
normal = normalize(normal + normalMatrix * vec3(paneTilt.x, 0.0, paneTilt.y));
float paneFar = 1.0 - smoothstep(0.4, 1.0, max(fwidth(vRest.x), fwidth(vRest.z)) / ${glsl(PANE.dust.speck)});
float paneDust = ${glsl(PANE.dust.least)} + ${glsl(PANE.dust.streak)} * smoothstep(0.4, 0.8, bayNoise(vec3(vRest.x / ${glsl(PANE.dust.across)}, vRest.z / ${glsl(PANE.dust.along)}, 0.0)) * 0.6 + bayNoise(vec3(vRest.x / ${glsl(PANE.dust.across * 3)}, vRest.z / ${glsl(PANE.dust.along)}, 5.0)) * 0.4)
  + ${glsl(PANE.dust.grain)} * smoothstep(0.62, 0.9, bayNoise(paneSpot / ${glsl(PANE.dust.speck)})) * paneFar + ${glsl(PANE.dust.edge)} * exp(-vBay.x / ${glsl(PANE.dust.edgeReach)});
diffuseColor.rgb = ${vec3(PANE.dust.colour)} * paneDust;
metalnessFactor = 0.0;`;

const PANE_FINISH = `
float paneFace = max(dot(geometryNormal, geometryViewDir), 0.0), paneBare = ${glsl(PANE.bare)} + ${glsl(1 - PANE.bare)} * pow(max(1.0 - paneFace, 0.0), 5.0);
float panePass = (1.0 - paneBare) / (1.0 + paneBare) * ${glsl(PANE.pass)};
float paneShare = clamp(1.0 - paneIn / ${glsl(PANE.dots.reach)}, 0.0, 1.0) * ${glsl(PANE.dots.most)};
vec2 paneCell = abs(fract(vRest.xz / ${glsl(PANE.dots.pitch)}) - 0.5);
float paneDot = smoothstep(-0.12, 0.12, sqrt(paneShare / PI) * 1.25 - length(paneCell)), paneDotStep = max(fwidth(vRest.x), fwidth(vRest.z)) / ${glsl(PANE.dots.pitch)};
float paneBlack = max(1.0 - smoothstep(-paneInStep, paneInStep, paneIn), mix(paneDot, paneShare, smoothstep(0.2, 0.55, paneDotStep)));
float paneWide = max(${glsl(PANE.rim.width)}, paneStep * ${glsl(PANE.rim.pixels)}), paneRim = 1.0 - smoothstep(paneWide * 0.45, paneWide, vBay.x), paneGround = 1.0 - smoothstep(0.0, max(0.0016, paneStep), abs(vBay.x - ${glsl(PANE.rim.inner)}));
vec3 paneAround = (irradiance + iblIrradiance) * RECIPROCAL_PI;
vec3 paneSeen = (reflectedLight.directSpecular + reflectedLight.indirectSpecular) * ${glsl(PANE.both)} * mix(${glsl(PANE.filter.share)}, 1.0, uCarNight);
paneSeen /= 1.0 + dot(paneSeen, vec3(0.2126, 0.7152, 0.0722)) * (1.0 - uCarNight) / ${glsl(PANE.filter.most)};
vec3 paneLight = paneSeen + reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
paneLight += paneAround * ${vec3(PANE.rim.colour)} * ${glsl(PANE.rim.gain)} * (paneRim + paneGround * ${glsl(PANE.rim.second)});
gl_FragColor = vec4(paneLight, clamp(1.0 - panePass * (1.0 - paneBlack) * (1.0 - paneDust), 0.0, 1.0));`;

const NOTE = { declare: 'varying vec2 vBay;', body: 'vBay = uv;' } as const;

export const bayDressing = (uniforms: BayUniforms): Dressing => ({ key: 'bay', declare: BAY_DECLARE, surface: BAY_SURFACE, uniforms: { ...uniforms }, spill: false, vertex: NOTE });

export const paneDressing = (uniforms: BayUniforms): Dressing => ({ key: 'pane', declare: PANE_DECLARE, surface: PANE_SURFACE, finish: PANE_FINISH, uniforms: { ...uniforms }, spill: false, vertex: NOTE });

export function glaze(material: THREE.Material): void {
  material.transparent = true;
  material.opacity = 1;
  material.side = THREE.FrontSide;
  material.depthWrite = false;
  material.blending = THREE.CustomBlending;
  material.blendEquation = THREE.AddEquation;
  material.blendSrc = material.blendSrcAlpha = THREE.OneFactor;
  material.blendDst = material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
}

export function warmBay(uniforms: BayUniforms, burn: number, throttle: number, dt: number): void {
  const { uBayHeat, uBayTime } = uniforms, { rise, fall, cruise, least } = BAY.heat, target = clamp(Math.max(burn, throttle * cruise), 0, 1);
  const heat = damp(uBayHeat.value, target, target > uBayHeat.value ? rise : fall, dt);
  uBayHeat.value = target <= 0 && heat < least ? 0 : heat;
  uBayTime.value = (uBayTime.value + dt) % PANE.seconds;
}

export function chillBay({ uBayHeat }: BayUniforms): void {
  uBayHeat.value = 0;
}
