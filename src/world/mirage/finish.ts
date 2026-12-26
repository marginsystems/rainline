import * as THREE from 'three';
import { eyeOf, keepSunPlace, keepViewPlace, PIXEL_PLACE, sendUvOnce, sunPlaces, WORLD_PLACE } from '../../render/lean-vertices.ts';
import { CLOUD_SHADE_GLSL } from './cloud-shade.ts';
import { FADE_GLSL, type FadeMeasure } from './crossfade.ts';
import { blanks, FAMILIES, gathered, KIND, oneOf, whole, type Family, type Text } from './finish-kin.ts';
import { launchLight, lightFall } from './launch-light.ts';
import { blankProbes, PROBE_PARS, probeLights } from './probes.ts';
import { cutFragment, LIFT_GLSL, liftVertex, TURN_GLSL, type Belongs } from './turning.ts';
import { COURSE_METRES, roadLift, STATION, TUNNEL_FALL } from '../../../sim/mirage/course.ts';

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const vec3 = (value: readonly number[]): string => `vec3(${value.map(glsl).join(', ')})`;

export const LAMPS = {
  spacing: 10,
  height: 5.4,
  reach: 6.5,
  drop: 9,
  floor: 0.24,
  roadGain: 3.2,
  duskRoad: [1.42, 1.04, 0.74],
  turnGlow: [0.2, 0.22, 0.22],
  sodium: [1.3, 0.62, 0.2],
  white: [0.4, 0.45, 0.45],
  street: [1, 0.72, 0.5],
  streetFloor: 0.3,
  streetSpacing: 26,
  streetFrom: 13,
  sheen: { from: [0.06, 0.04], soft: [4.4, 12], cool: [0.96, 0.96, 1.02], night: [1, 1.06, 0.86], skyHue: 0.45 },
} as const;

export const ROAD_SUN = { day: 0.8 } as const;

export const SOFT_CUT = { least: 0.001, most: 0.2 } as const;

export const THIN_AIR = { toward: [1.18, 1, 0.88], away: [0.93, 0.985, 1.05], curve: 5, clearMetres: 70, day: { clearMetres: 28, near: 2.7 }, city: { near: 1.6, at: [420, 160], reach: [230, 380], fall: 34, thin: 0.3, low: [2.05, 1.42, 0.84], high: [0.8, 0.9, 1.06], across: { from: [420, 820], tint: [0.28, 0.3, 0.32] } } } as const;

export const cityAir = (eye: string, turned: string): string => `${turned} * (1.0 - smoothstep(${THIN_AIR.city.reach.map(glsl).join(', ')}, distance(${eye}, vec2(${THIN_AIR.city.at.map(glsl).join(', ')}))))`;

export const FRONT_AWAY = -1e6;

export const BLAZE = { reach: 350, leaf: { gain: 0.6, wrap: 0.35, relief: 0.4 }, sky: { wide: 0.003, wideCurve: 4, pale: [0.55, 0.95, 1.1], air: 0.014, airCurve: 16, cloud: 0.018, cloudCurve: 19, veil: [1, 0.9, 0.58], veilCurve: 4, full: 3 } } as const;

export interface MirageUniforms {
  readonly uTurn: THREE.IUniform<number>;
  readonly uOutdoor: THREE.IUniform<number>;
  readonly uIndoor: THREE.IUniform<number>;
  readonly uShade: THREE.IUniform<number>;
  readonly uFront: THREE.IUniform<number>;
  readonly uFlipMetres: THREE.IUniform<number>;
  readonly uTime: THREE.IUniform<number>;
  readonly uTall: THREE.IUniform<number>;
  readonly uBaked: THREE.IUniform<number>;
  readonly uDusk: THREE.IUniform<number>;
  readonly uDayTint: THREE.IUniform<THREE.Color>;
  readonly uSunWay: THREE.IUniform<THREE.Vector3>;
  readonly uDayWay: THREE.IUniform<THREE.Vector3>;
  readonly tProbe: THREE.IUniform<THREE.DataArrayTexture>;
  readonly uProbed: THREE.IUniform<number>;
  readonly uProbeTint: THREE.IUniform<THREE.Color>;
  readonly uBlaze: THREE.IUniform<THREE.Color>;
  readonly uBlazeAt: THREE.IUniform<THREE.Vector3>;
  readonly uCloud: THREE.IUniform<THREE.Vector2>;
  readonly uWatch: THREE.IUniform<THREE.Vector4>;
  readonly uEye: THREE.IUniform<THREE.Vector4>;
}

export function createMirageUniforms(): MirageUniforms {
  return {
    uTurn: { value: 0 }, uOutdoor: { value: 1 }, uIndoor: { value: 0.05 }, uShade: { value: 0 }, uFront: { value: FRONT_AWAY }, uFlipMetres: { value: 1 }, uTime: { value: 0 }, uTall: { value: 1080 },
    uBaked: { value: 0 }, uDusk: { value: 0 }, uDayTint: { value: new THREE.Color(1, 1, 1) }, uSunWay: { value: new THREE.Vector3(0, 1, 0) }, uDayWay: { value: new THREE.Vector3(0, 1, 0) },
    tProbe: { value: blankProbes() }, uProbed: { value: 0 }, uProbeTint: { value: new THREE.Color(1, 1, 1) }, uWatch: { value: new THREE.Vector4(0, 0, 1, -1) }, uEye: { value: new THREE.Vector4() },
    uBlaze: { value: new THREE.Color(0, 0, 0) }, uBlazeAt: { value: new THREE.Vector3(0, 0, 0) }, uCloud: { value: new THREE.Vector2(1, 0) },
  };
}

export const BAKE = {
  dayRange: 1.6,
  nightRange: 2.4,
  sunGone: [0.42, 0.56],
  held: { from: 0.55, reach: 0.55, soft: 0.55, tint: [1, 0.86, 0.68], tinted: [1.2, 2.3] },
  vertex: 'attribute vec4 aBakeDay;\nattribute vec4 aBakeNight;\nvarying vec4 vBakeDay;\nvarying vec4 vBakeNight;',
  fragment: 'varying vec4 vBakeDay;\nvarying vec4 vBakeNight;\nuniform float uBaked; uniform float uDusk; uniform vec3 uDayTint;',
  lights: (turned: string, share: string, lamps = 'vec3(1.0)'): string => `
vec3 bakedDay = vBakeDay.rgb * vBakeDay.rgb * ${BAKE.dayRange.toFixed(2)} * uDayTint, bakedNight = vBakeNight.rgb * vBakeNight.rgb * ${BAKE.nightRange.toFixed(2)};
float bakedPeak = max(bakedNight.r, max(bakedNight.g, bakedNight.b));
if (bakedPeak > ${glsl(BAKE.held.from)}) bakedNight *= mix(vec3(1.0), ${vec3(BAKE.held.tint)}, smoothstep(${BAKE.held.tinted.map(glsl).join(', ')}, bakedPeak)) * (${glsl(BAKE.held.from)} + ${glsl(BAKE.held.reach)} * (1.0 - exp((${glsl(BAKE.held.from)} - bakedPeak) / ${glsl(BAKE.held.soft)}))) / bakedPeak;
vec3 bakedLight = mix(bakedDay, bakedNight * ${lamps}, mix(${turned}, ${turned} * (2.0 - ${turned}), uDusk));
float bakedShare = ${share};
float bakedSun = mix(1.0, mix(mix(vBakeDay.a, vBakeNight.a, uDusk), 1.0, mix(${turned}, smoothstep(${BAKE.sunGone.map(glsl).join(', ')}, ${turned}), uDusk)), bakedShare);
reflectedLight.directDiffuse *= bakedSun;
reflectedLight.directSpecular *= bakedSun;
#if defined( RE_IndirectDiffuse )
  float bakedLean = 1.0 + 0.55 * (dot(normal, vec3(viewMatrix[1].x, viewMatrix[1].y, viewMatrix[1].z)) - dot(nonPerturbedNormal, vec3(viewMatrix[1].x, viewMatrix[1].y, viewMatrix[1].z)));
  irradiance = mix(irradiance, bakedLight * PI * bakedLean, bakedShare);
  iblIrradiance *= 1.0 - bakedShare;
#endif
#if defined( RE_IndirectSpecular )
  radiance *= mix(1.0, clamp(dot(bakedLight, vec3(0.5, 0.9, 0.3)) * mix(1.0, 7.0, ${turned}), 0.12, 1.0), bakedShare);
#endif`,
} as const;

const LAMP_VERTEX = 'attribute vec2 aStation;\nvarying vec2 vStation;\nvarying vec3 vMirageNormal;';

export const ROAD_LIFT_GLSL = `float roadLift(float station){ return ${glsl(roadLift(STATION.tunnelFrom + (TUNNEL_FALL[0] - COURSE_METRES - STATION.tunnelFrom)))} * (1.0 - smoothstep(${TUNNEL_FALL.map((at) => glsl(at - COURSE_METRES)).join(', ')}, station)); }`;

const LAMP_GLSL = `${ROAD_LIFT_GLSL}
varying vec2 vStation;
varying vec3 vMirageNormal;
float lampTurn(){ return clamp((uFront - vStation.y) / uFlipMetres, 0.0, 1.0); }
vec3 lampLight(float y){
  float gap = abs(fract(vStation.x / ${glsl(LAMPS.spacing)}) - 0.5) * ${glsl(LAMPS.spacing)};
  float drop = ${glsl(LAMPS.height)} - y;
  float pool = ${glsl(LAMPS.floor)} + exp(-gap * gap / ${glsl(LAMPS.reach)}) * exp(-drop * drop / ${glsl(LAMPS.drop * LAMPS.drop / 3)});
  return mix(${vec3(LAMPS.sodium)}, ${vec3(LAMPS.white)}, lampTurn()) * pool;
}`;

const BOXED = `#ifdef USE_INSTANCING
  vec3 boxPlace = position * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)) + aStation.x * 0.61, boxWay = abs(normal);
  vec2 boxUv = boxWay.y > 0.5 ? boxPlace.xz : boxWay.x > 0.5 ? boxPlace.zy : boxPlace.xy;
  #ifdef USE_MAP
    vMapUv = (mapTransform * vec3(boxUv, 1.0)).xy;
  #endif
  #ifdef USE_NORMALMAP
    vNormalMapUv = (normalMapTransform * vec3(boxUv, 1.0)).xy;
  #endif
  #ifdef USE_ROUGHNESSMAP
    vRoughnessMapUv = (roughnessMapTransform * vec3(boxUv, 1.0)).xy;
  #endif
#endif`;

export const SLIM = { pixels: 1.25, goneMetres: 0.01 } as const;

const SLIM_VERTEX = `#ifdef USE_INSTANCING
  vec3 slimSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  float slimAway = max(-(modelViewMatrix * instanceMatrix * vec4(transformed, 1.0)).z, 0.0);
  float slimPixel = ${glsl(SLIM.pixels)} * 2.0 * slimAway / max(projectionMatrix[1][1] * uTall, 0.001);
  vec3 slimGrow = mix(vec3(1.0), max(vec3(1.0), slimPixel / max(slimSize, vec3(0.0001))), step(${glsl(SLIM.goneMetres)}, slimSize));
  transformed *= slimGrow;
  vSlim = 1.0 / max(slimGrow.x, max(slimGrow.y, slimGrow.z));
#else
  vSlim = 1.0;
#endif`;

const CLOUDED = 'if (uCloud.y > 0.0) { float clouded = mix(1.0, cloudSun(vMirage, uDayWay) / uCloud.x, uCloud.y); reflectedLight.directDiffuse *= clouded; reflectedLight.directSpecular *= clouded; }';
const UNIFORM_GLSL = 'uniform vec3 uSunWay; uniform vec3 uDayWay; uniform float uOutdoor; uniform float uIndoor; uniform float uShade; uniform float uFront; uniform float uFlipMetres; uniform float uTime; uniform vec3 uBlaze; uniform vec3 uBlazeAt; uniform vec2 uCloud;' + `\n${CLOUD_SHADE_GLSL}`;

const blazeFall = `mix(vec3(1.0 / ${lightFall('blazeWay', BLAZE.reach)}), ${launchLight('blazeWay')}, uTurn)`;

const BLAZE_LIGHT = `if (uBlaze.r > 0.0) {
  vec3 blazeWay = uBlazeAt - vMirage;
  totalEmissiveRadiance += diffuseColor.rgb * uBlaze * max(dot(normal, normalize((viewMatrix * vec4(blazeWay, 0.0)).xyz)), 0.0) * ${blazeFall};
}`;

const LEAF_BLAZE = `if (uBlaze.r > 0.0) {
  vec3 blazeWay = uBlazeAt - vMirage, blazeLeaf = mix(nonPerturbedNormal, normal, ${glsl(BLAZE.leaf.relief)});
  float blazeFaced = dot(blazeLeaf, (viewMatrix * vec4(normalize(blazeWay), 0.0)).xyz) / max(length(blazeLeaf), 0.05);
  totalEmissiveRadiance += diffuseColor.rgb * uBlaze * ${glsl(BLAZE.leaf.gain)} * max((blazeFaced + ${glsl(BLAZE.leaf.wrap)}) / ${glsl(1 + BLAZE.leaf.wrap)}, 0.0) * ${blazeFall};
}`;

export const BLAZE_SKY = `vec3 blazeSky(vec3 dir, float cloud){
  if (uBlaze.r <= 0.0) return vec3(0.0);
  float toward = max(dot(dir, normalize(uBlazeAt - cameraPosition)), 0.0);
  return uBlaze * (${vec3(BLAZE.sky.pale)} * ${glsl(BLAZE.sky.wide)} * pow(max(toward, 0.0), ${glsl(BLAZE.sky.wideCurve)}) + ${glsl(BLAZE.sky.air)} * pow(max(toward, 0.0), ${glsl(BLAZE.sky.airCurve)}) + ${glsl(BLAZE.sky.cloud)} * cloud * pow(max(toward, 0.0), ${glsl(BLAZE.sky.cloudCurve)}));
}
vec3 blazeVeil(vec3 dir){
  float toward = max(dot(dir, normalize(uBlazeAt - cameraPosition)), 0.0);
  return mix(vec3(1.0), ${vec3(BLAZE.sky.veil)}, pow(max(toward, 0.0), ${glsl(BLAZE.sky.veilCurve)}) * min(uBlaze.r / ${glsl(BLAZE.sky.full)}, 1.0));
}`;

export const lowAir = (high: string): string => `exp(-max(${high}, 0.0) / ${glsl(THIN_AIR.city.fall)})`;
export const cityThick = (low: string): string => `${glsl(THIN_AIR.city.near)} * mix(${glsl(THIN_AIR.city.thin)}, 1.0, ${low})`;

export const clearAir = (day: string): string => `mix(${glsl(THIN_AIR.clearMetres)}, ${glsl(THIN_AIR.day.clearMetres)}, ${day})`;
export const seenThrough = (depth: string, day: string, city: string): string => `exp(-${depth} * (${depth} * (1.0 - ${day}) + ${glsl(THIN_AIR.day.near)} * ${day} + ${city}))`;

export const hazeAt = (place: string): string => `vec3 airWay = ${place} - cameraPosition;
  float airDay = (1.0 - uTurn) * (1.0 - uShade), airMetres = max(length(airWay) - ${clearAir('airDay')}, 0.0), airToward = max(dot(normalize(airWay.xz + vec2(0.0001)), normalize(uDayWay.xz + vec2(0.0001))), 0.0);
  float airDepth = fogDensity * airMetres, airCity = ${cityAir('cameraPosition.xz', 'uTurn')}, airLow = ${lowAir(`${place}.y`)};
  vec3 airTint = mix(mix(vec3(1.0), mix(mix(${vec3(THIN_AIR.city.high)}, ${vec3(THIN_AIR.city.across.tint)}, smoothstep(${THIN_AIR.city.across.from.map(glsl).join(', ')}, airMetres)), ${vec3(THIN_AIR.city.low)}, airLow), airCity), mix(${vec3(THIN_AIR.away)}, ${vec3(THIN_AIR.toward)}, pow(max(airToward, 0.0), ${glsl(THIN_AIR.curve)})), airDay);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * airTint, 1.0 - ${seenThrough('airDepth', 'airDay', `${cityThick('airLow')} * airCity`)});`;

const HAZE = `#ifdef USE_FOG
  ${hazeAt('vMirage')}
#endif`;

type Gain = readonly [number, number, number];
const EVEN: Gain = [1, 1, 1];

export const roadGain = (byDay: Gain, byNight = EVEN): string => `mix(mix(${vec3(byDay)}, ${vec3(LAMPS.duskRoad)}, uDusk), ${vec3(byNight)}, uTurn)`;

export function lampLit<T extends THREE.MeshStandardMaterial>(material: T, shared: MirageUniforms, key: string, tunnel: readonly [number, number], dayGain: Gain, night = '', wear: { readonly pars: string; readonly body: string; readonly vertex?: { readonly declare: string; readonly body: string } } = { pars: '', body: '' }, lampGain = EVEN): T {
  const before = material.onBeforeCompile;
  material.customProgramCacheKey = () => `mirage-lit-${key}`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMirage;\n${LAMP_VERTEX}\n${BAKE.vertex}\n${wear.vertex?.declare ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvMirage = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvStation = aStation;\nvMirageNormal = vec3(0.0, 1.0, 0.0);\nvBakeDay = aBakeDay;\nvBakeNight = aBakeNight;\n${wear.vertex?.body ?? ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${UNIFORM_GLSL}\nuniform float uTurn;\n${BAKE.fragment}\n${LAMP_GLSL}\n${wear.pars}\nvarying vec3 vMirage;\nfloat mirageInside = 0.0;\nvec2 mirageShine = vec2(1.0);`)
      .replace('#include <fog_fragment>', HAZE)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
diffuseColor.rgb *= ${roadGain(dayGain)};
mirageInside = smoothstep(${glsl(tunnel[0] - 3)}, ${glsl(tunnel[0] + 9)}, vStation.x) * (1.0 - smoothstep(${glsl(tunnel[1] - 12)}, ${glsl(tunnel[1] + 2)}, vStation.x));
${wear.body}
totalEmissiveRadiance += diffuseColor.rgb * lampLight(0.0) * mirageInside * ${glsl(LAMPS.roadGain)};
float streetGap = abs(fract(vStation.x / ${glsl(LAMPS.streetSpacing)}) - 0.5) * 2.0;
totalEmissiveRadiance += diffuseColor.rgb * ${vec3(LAMPS.street)} * (${glsl(LAMPS.streetFloor)} + (1.0 - ${glsl(LAMPS.streetFloor)}) * exp(-streetGap * streetGap * 7.0)) * uTurn * (1.0 - mirageInside) * (1.0 - uBaked);
${BLAZE_LIGHT}
${night}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
float mirageSky = mix(uOutdoor, uIndoor, mirageInside), mirageSun = mix(1.0, uShade, mirageInside);
reflectedLight.directDiffuse *= mirageSun * mix(${glsl(ROAD_SUN.day)}, 1.0, max(uTurn, uDusk));
reflectedLight.directSpecular *= mix(${vec3(LAMPS.sheen.cool)}, vec3(1.0), uTurn) * mirageSun;
float sheenPeak = max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b));
reflectedLight.directSpecular *= mirageShine.x / (1.0 + max(sheenPeak - mix(${LAMPS.sheen.from.map(glsl).join(', ')}, uTurn), 0.0) * mix(${LAMPS.sheen.soft.map(glsl).join(', ')}, uTurn));
irradiance *= mirageSky;
iblIrradiance *= mirageSky;
radiance = mix(vec3(dot(radiance, vec3(0.2126, 0.7152, 0.0722))), radiance, mix(${glsl(LAMPS.sheen.skyHue)}, 1.0, uTurn));
radiance *= mix(vec3(1.0), ${vec3(LAMPS.sheen.night)}, uTurn) * (mirageSky * mirageShine.y);
${BAKE.lights('uTurn', 'uBaked * (1.0 - mirageInside)', vec3(lampGain))}
${CLOUDED}`);
  };
  return material;
}

export interface FinishOptions {
  readonly family?: Family;
  readonly world?: Belongs;
  readonly holds?: string;
  readonly baked?: boolean;
  readonly probes?: boolean;
  readonly open?: number;
  readonly leafy?: boolean;
  readonly vertex?: { readonly declare: string; readonly body: Text };
  readonly lean?: boolean;
  readonly indoor?: boolean;
  readonly lamps?: boolean;
  readonly turnGlow?: readonly [number, number, number];
  readonly plates?: boolean;
  readonly boxed?: boolean;
  readonly slim?: boolean;
  readonly fade?: FadeMeasure;
  readonly cutout?: Text;
  readonly lit?: Text;
  readonly occluded?: Text;
  readonly shown?: string;
  readonly keepsHue?: boolean;
  readonly carry?: string;
  readonly fragment?: Text;
  readonly normal?: Text;
  readonly declare?: string;
  readonly uniforms?: Readonly<Record<string, THREE.IUniform>>;
}

export const GLINT = {
  channels: (cap: string): string => `reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(${cap}));`,
  hue: (cap: string): string => `reflectedLight.directSpecular *= ${cap} / max(${cap}, max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b)));`,
} as const;

const recipes = new Map<string, string>(), families = new Map<Family, Map<string, FinishOptions>>(), viewport = new THREE.Vector4();

function programOf(options: FinishOptions): string {
  const recipe = JSON.stringify({ ...options, uniforms: undefined }), known = recipes.get(recipe) ?? `mirage-${recipes.size}`;
  recipes.set(recipe, known);
  return known;
}

function familyOf(name: Family, program: string, options: FinishOptions): ReadonlyMap<string, FinishOptions> {
  const known = families.get(name) ?? new Map<string, FinishOptions>();
  families.set(name, known.set(program, options));
  return known;
}

export const missingKin = (): string[] => Object.entries(FAMILIES).flatMap(([name, most]) => [...families].flatMap(([known, { size }]) => (known === name && size !== most ? [`${name} ${size} of ${most}`] : [])));

const cuts = ({ world, fade }: FinishOptions): boolean => world === 'both' && !fade;
const BAKED_NAMES = /\bbaked[A-Z]/, CAP = { plain: 6, dressed: 0.8 } as const, FIXED: Readonly<Record<Belongs, number>> = { day: 0, night: 1, both: -1 };

const vertexHeader = (one: FinishOptions): string => `${one.lean ? '' : 'varying '}vec3 vMirage;
${one.lamps ? LAMP_VERTEX : one.boxed ? 'attribute vec2 aStation;' : ''}
${one.vertex?.declare ?? ''}
${one.fade ? FADE_GLSL.vertexPars : ''}
${one.world ? `${one.fade ? '' : 'uniform float uTurn;'}\n${LIFT_GLSL}` : ''}
${cuts(one) ? 'attribute float aCut;\nvarying float vCut;' : ''}
${one.baked ? BAKE.vertex : ''}
${one.plates ? 'attribute vec4 aPlace;' : ''}
${one.slim ? 'uniform float uTall;\nvarying float vSlim;' : ''}`;

const fragmentHeader = (one: FinishOptions): string => `${one.lean ? '' : 'varying '}vec3 vMirage;
${cuts(one) ? 'varying float vCut;' : ''}
${one.fade ? FADE_GLSL.fragmentPars : ''}
${one.slim ? 'varying float vSlim;' : ''}
${UNIFORM_GLSL}
${one.lamps ? LAMP_GLSL : ''}
${one.baked ? BAKE.fragment : ''}
${one.probes ? `${one.baked ? '' : 'uniform float uDusk;'}\n${PROBE_PARS}` : ''}
${TURN_GLSL}
${one.declare ?? ''}`;

const PLATED = `#ifdef USE_MAP
  vMapUv = ( mapTransform * vec3( aPlace.xy + uv * aPlace.zw, 1 ) ).xy;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv = ( normalMapTransform * vec3( aPlace.xy + uv * aPlace.zw, 1 ) ).xy;
#endif
#ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv = ( roughnessMapTransform * vec3( aPlace.xy + uv * aPlace.zw, 1 ) ).xy;
#endif`;

const strangers = (uniforms: FinishOptions['uniforms'] = {}): Record<string, THREE.IUniform> => Object.fromEntries(Object.entries(uniforms).map(([name, uniform]) => [name, uniform.value instanceof THREE.Texture ? { value: null } : uniform]));

export function finish<T extends THREE.MeshStandardMaterial>(material: T, shared: MirageUniforms, name: string, options: FinishOptions): T {
  const program = programOf(options), family = options.family === undefined ? null : familyOf(options.family, program, options);
  material.name = name;
  material.customProgramCacheKey = () => (family && family.size > 1 ? `mirage-${options.family}-${family.size}` : program);
  if (options.lean) material.onBeforeRender = (renderer, _scene, camera) => { eyeOf(camera, renderer.getCurrentViewport(viewport), shared.uEye.value); };
  material.onBeforeCompile = (shader) => {
    const kin = family ? [...family.values()] : [options], mixed = kin.length > 1, own: Record<string, THREE.IUniform> = family && mixed ? { [KIND]: { value: [...family.keys()].indexOf(program) } } : {};
    const has = (read: (one: FinishOptions) => unknown): boolean => kin.some((one) => Boolean(read(one)));
    const pick = (read: (one: FinishOptions) => Text | undefined): string => oneOf(kin.map((one) => read(one) ?? ''));
    const header = (read: (one: FinishOptions) => string): string => (mixed ? gathered([`uniform int ${KIND};`, ...kin.map(read)]) : read(options));
    const number = (slot: string, read: (one: FinishOptions) => number): string => {
      if (kin.every((one) => read(one) === read(options))) return glsl(read(options));
      own[slot] = { value: read(options) };
      return slot;
    };
    const colour = (slot: string, read: (one: FinishOptions) => readonly [number, number, number]): string => {
      if (kin.every((one) => vec3(read(one)) === vec3(read(options)))) return vec3(read(options));
      own[slot] = { value: new THREE.Vector3(...read(options)) };
      return slot;
    };
    const inside = number('uKinInside', (one) => (one.indoor ? 1 : 0)), cap = number('uKinCap', (one) => (one.fragment === undefined ? CAP.plain : CAP.dressed)), open = number('uKinOpen', (one) => one.open ?? 0), fixed = number('uKinFixed', (one) => FIXED[one.world ?? 'both']);
    const air = (indoors: string): string => (inside === glsl(0) ? 'uOutdoor' : inside === glsl(1) ? indoors : `mix(uOutdoor, ${indoors}, ${inside})`), sun = inside === glsl(1) ? 'uShade' : `mix(1.0, uShade, ${inside})`;
    const turned = fixed === glsl(FIXED.both) ? 'uTurn' : fixed === 'uKinFixed' ? '(uKinFixed < 0.0 ? uTurn : uKinFixed)' : fixed;
    const backGlow = colour('uKinGlow', (one) => one.turnGlow ?? LAMPS.turnGlow), lampGlow = pick((one) => (one.lamps ? `float lampShade = 0.45 + 0.55 * max(abs(vMirageNormal.x), abs(vMirageNormal.z));
float turning = sin(lampTurn() * 3.14159265);
totalEmissiveRadiance += diffuseColor.rgb * (lampLight(vMirage.y - roadLift(vStation.x)) * lampShade + ${backGlow} * turning * turning);` : ''));
    const baked = (one: FinishOptions): string => (one.baked ? BAKE.lights(turned, 'uBaked') : ''), probed = (one: FinishOptions): string => (one.probes ? probeLights(open, one.leafy === true) : ''), apart = kin.some(({ lit = '' }) => BAKED_NAMES.test(whole(lit))) && !kin.every((one) => one.baked);
    Object.assign(shader.uniforms, shared, ...kin.map((one) => strangers(one.uniforms)), options.uniforms ?? {}, own);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${header(vertexHeader)}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${pick((one) => (one.plates ? PLATED : ''))}\n${pick((one) => (one.boxed ? BOXED : ''))}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${mixed ? blanks(gathered(kin.map((one) => one.vertex?.declare ?? ''))) : ''}
${pick((one) => (one.slim ? SLIM_VERTEX : has(({ slim }) => slim) ? 'vSlim = 1.0;' : ''))}
vec4 miragePlace = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  miragePlace = instanceMatrix * miragePlace;
#endif
vMirage = (modelMatrix * miragePlace).xyz;
${pick((one) => one.vertex?.body)}
${pick((one) => (one.fade ? FADE_GLSL.vertex(one.fade, one.slim === true) : ''))}
${has(cuts) ? 'vCut = aCut;' : ''}
${has((one) => one.baked) ? 'vBakeDay = aBakeDay;\nvBakeNight = aBakeNight;' : ''}
${has((one) => one.lamps) ? `vStation = aStation;
vMirageNormal = objectNormal;
#ifdef USE_INSTANCING
  vMirageNormal = mat3(instanceMatrix) * vMirageNormal;
#endif` : ''}`);
    if (has((one) => one.world)) shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
${pick((one) => (one.world ? liftVertex(one.world, one.fade ? 'aFade.w' : 'aCut', one.holds) : ''))}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${header(fragmentHeader)}\n${Object.entries(own).filter(([slot]) => slot !== KIND).map(([slot, { value }]) => `uniform ${value instanceof THREE.Vector3 ? 'vec3' : 'float'} ${slot};`).join('\n')}`)
      .replace('#include <fog_fragment>', HAZE)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
${pick((one) => (one.fade ? FADE_GLSL.fragment : ''))}
${options.lean ? `${PIXEL_PLACE}\nvMirage = ${WORLD_PLACE};\n${sunPlaces('vMirage')}` : ''}
${pick((one) => (cuts(one) ? cutFragment('vCut') : ''))}`)
      .replace('#include <alphatest_fragment>', `${pick((one) => one.cutout)}
#if defined( ALPHA_TO_COVERAGE ) && defined( USE_ALPHATEST )
  float cutSoft = clamp(fwidth(diffuseColor.a) * 0.5, ${glsl(SOFT_CUT.least)}, ${glsl(SOFT_CUT.most)});
  diffuseColor.a = smoothstep(alphaTest - cutSoft, alphaTest + cutSoft, diffuseColor.a);
  if (diffuseColor.a <= 0.0) discard;
#else
#include <alphatest_fragment>
#endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${pick((one) => one.normal)}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
${has((one) => one.slim) ? 'diffuseColor.rgb *= vSlim;' : ''}
${options.leafy ? '' : BLAZE_LIGHT}
${mixed ? gathered(kin.map((one) => one.carry ?? '')) : options.carry ?? ''}
${pick((one) => one.fragment)}
${options.leafy ? LEAF_BLAZE : ''}
${lampGlow}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
${inside === glsl(0) ? '' : `reflectedLight.directDiffuse *= ${sun};\nreflectedLight.directSpecular *= ${sun};`}
${CLOUDED}
#if defined( RE_IndirectDiffuse )
  irradiance *= ${air('uIndoor')};
  iblIrradiance *= ${air('uIndoor')};
#endif
#if defined( RE_IndirectSpecular )
  radiance *= ${air('uIndoor * 2.0')};
#endif
${pick((one) => (one.keepsHue ? GLINT.hue(cap) : GLINT.channels(cap)))}
${apart ? pick((one) => `${baked(one)}\n${probed(one)}\n${whole(one.lit ?? '')}`) : `${pick(baked)}\n${pick(probed)}\n${pick((one) => one.lit)}`}`)
      .replace('#include <aomap_fragment>', `${pick((one) => one.occluded)}
#include <aomap_fragment>`)
      .replace('#include <opaque_fragment>', `${pick((one) => one.shown)}
#include <opaque_fragment>`);
    if (options.lean) {
      keepSunPlace(shader);
      keepViewPlace(shader);
    }
  };
  sendUvOnce(material);
  return material;
}
