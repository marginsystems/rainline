import * as THREE from 'three';
import { eyeOf, keepSunPlace, keepViewPlace, PIXEL_PLACE, sendUvOnce, sunPlaces, WORLD_PLACE } from '../../render/lean-vertices.ts';
import { FADE_GLSL, type FadeMeasure } from './crossfade.ts';
import { blankProbes, PROBE_PARS, probeLights } from './probes.ts';
import { COURSE_METRES, roadLift, STATION, TUNNEL_FALL } from '../../../sim/mirage/course.ts';

export const SHARDS = {
  columns: 34,
  rows: 15,
  nearMetres: 4.6,
  splitShare: 0.5,
  spread: 0.66,
  edge: 0.05,
  edgeColour: [0.1, 0.062, 0.036],
} as const;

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
} as const;

export const THIN_AIR = { toward: [1.1, 1, 0.94], away: [0.82, 0.96, 1.14], curve: 5, clearMetres: 70 } as const;

export const FRONT_AWAY = -1e6;

export const BLAZE = { reach: 350, sky: { wide: 0.006, wideCurve: 3, air: 0.02, cloud: 0.2, curve: 20 } } as const;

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
  readonly uWatch: THREE.IUniform<THREE.Vector4>;
  readonly uEye: THREE.IUniform<THREE.Vector4>;
}

export function createMirageUniforms(): MirageUniforms {
  return {
    uTurn: { value: 0 }, uOutdoor: { value: 1 }, uIndoor: { value: 0.05 }, uShade: { value: 0 }, uFront: { value: FRONT_AWAY }, uFlipMetres: { value: 1 }, uTime: { value: 0 }, uTall: { value: 1080 },
    uBaked: { value: 0 }, uDusk: { value: 0 }, uDayTint: { value: new THREE.Color(1, 1, 1) }, uSunWay: { value: new THREE.Vector3(0, 1, 0) }, uDayWay: { value: new THREE.Vector3(0, 1, 0) },
    tProbe: { value: blankProbes() }, uProbed: { value: 0 }, uProbeTint: { value: new THREE.Color(1, 1, 1) }, uWatch: { value: new THREE.Vector4(0, 0, 1, -1) }, uEye: { value: new THREE.Vector4() },
    uBlaze: { value: new THREE.Color(0, 0, 0) }, uBlazeAt: { value: new THREE.Vector3(0, 0, 0) },
  };
}

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const vec3 = (value: readonly number[]): string => `vec3(${value.map(glsl).join(', ')})`;

export const SHARD_GLSL = `
uniform float uTurn;
float shardHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec2 shardAt(vec3 dir){
  if (uTurn <= 0.0) return vec2(0.0);
  if (uTurn >= 1.0) return vec2(1.0, 0.0);
  float azimuth = atan(dir.z, dir.x) * 0.15915494 + 0.5;
  float height = asin(clamp(dir.y, -1.0, 1.0)) * 0.63661977 + 0.5;
  vec2 grid = vec2(azimuth * ${glsl(SHARDS.columns)}, height * ${glsl(SHARDS.rows)});
  grid.x += 0.5 * mod(floor(grid.y), 2.0);
  vec2 cell = floor(grid), inside = fract(grid);
  if (shardHash(cell + 3.7) < ${glsl(SHARDS.splitShare)}) {
    inside *= 2.0;
    cell = cell * 2.0 + floor(inside) + 91.0;
    inside = fract(inside);
  }
  float delay = shardHash(cell) * ${glsl(SHARDS.spread)};
  float open = clamp((uTurn - delay) / ${glsl(1 - SHARDS.spread)}, 0.0, 1.0);
  open = open * open * (3.0 - 2.0 * open) * 1.12;
  vec2 lean = (vec2(shardHash(cell + 1.3), shardHash(cell + 2.9)) - 0.5) * (1.0 - min(open, 1.0)) * 0.7;
  vec2 reach = abs(inside - 0.5 - lean * 0.5) * 2.0;
  float border = max(reach.x, reach.y);
  float turned = step(border, open);
  float edge = open > 0.0 && open < 1.0 ? 1.0 - smoothstep(0.0, ${glsl(SHARDS.edge)}, abs(border - open)) : 0.0;
  return vec2(turned, edge);
}
vec2 shardNear(vec3 place){
  if (uTurn <= 0.0) return vec2(0.0);
  if (uTurn >= 1.0) return vec2(1.0, 0.0);
  vec3 grid = place / ${glsl(SHARDS.nearMetres)} + 0.37, cell = floor(grid), reach = abs(fract(grid) - 0.5) * 2.0;
  float delay = shardHash(cell.xz + cell.y * 7.31) * ${glsl(SHARDS.spread)};
  float open = clamp((uTurn - delay) / ${glsl(1 - SHARDS.spread)}, 0.0, 1.0) * 1.08;
  float border = max(reach.x, max(reach.y, reach.z));
  float turned = step(border, open);
  float edge = open > 0.0 && open < 1.0 ? 1.0 - smoothstep(0.0, ${glsl(SHARDS.edge)}, abs(border - open)) : 0.0;
  return vec2(turned, edge);
}`;

export const BAKE = {
  dayRange: 1.6,
  nightRange: 2.4,
  vertex: 'attribute vec4 aBakeDay;\nattribute vec4 aBakeNight;\nvarying vec4 vBakeDay;\nvarying vec4 vBakeNight;',
  fragment: 'varying vec4 vBakeDay;\nvarying vec4 vBakeNight;\nuniform float uBaked; uniform float uDusk; uniform vec3 uDayTint;',
  lights: (turned: string, share: string): string => `
vec3 bakedDay = vBakeDay.rgb * vBakeDay.rgb * ${BAKE.dayRange.toFixed(2)} * uDayTint, bakedNight = vBakeNight.rgb * vBakeNight.rgb * ${BAKE.nightRange.toFixed(2)};
vec3 bakedLight = mix(bakedDay, bakedNight, ${turned});
float bakedShare = ${share};
float bakedSun = mix(1.0, mix(mix(vBakeDay.a, vBakeNight.a, uDusk), 1.0, ${turned}), bakedShare);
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

const UNIFORM_GLSL = 'uniform vec3 uSunWay; uniform vec3 uDayWay; uniform float uOutdoor; uniform float uIndoor; uniform float uShade; uniform float uFront; uniform float uFlipMetres; uniform float uTime; uniform vec3 uBlaze; uniform vec3 uBlazeAt;';

const BLAZE_LIGHT = `if (uBlaze.r > 0.0) {
  vec3 blazeWay = uBlazeAt - vMirage;
  totalEmissiveRadiance += diffuseColor.rgb * uBlaze * max(dot(normal, normalize((viewMatrix * vec4(blazeWay, 0.0)).xyz)), 0.0) / (1.0 + dot(blazeWay, blazeWay) / ${glsl(BLAZE.reach ** 2)});
}`;

export const BLAZE_SKY = `vec3 blazeSky(vec3 dir, float cloud){
  if (uBlaze.r <= 0.0) return vec3(0.0);
  float toward = max(dot(dir, normalize(uBlazeAt - cameraPosition)), 0.0);
  return uBlaze * (${glsl(BLAZE.sky.wide)} * pow(max(toward, 0.0), ${glsl(BLAZE.sky.wideCurve)}) + (${glsl(BLAZE.sky.air)} + ${glsl(BLAZE.sky.cloud)} * cloud) * pow(max(toward, 0.0), ${glsl(BLAZE.sky.curve)}));
}`;

const HAZE = `#ifdef USE_FOG
  vec3 airWay = vMirage - cameraPosition;
  float airMetres = max(length(airWay) - ${glsl(THIN_AIR.clearMetres)}, 0.0), airToward = max(dot(normalize(airWay.xz + vec2(0.0001)), normalize(uDayWay.xz + vec2(0.0001))), 0.0);
  vec3 airTint = mix(vec3(1.0), mix(${vec3(THIN_AIR.away)}, ${vec3(THIN_AIR.toward)}, pow(max(airToward, 0.0), ${glsl(THIN_AIR.curve)})), (1.0 - uTurn) * (1.0 - uShade));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * airTint, 1.0 - exp(-fogDensity * fogDensity * airMetres * airMetres));
#endif`;

export function lampLit<T extends THREE.MeshStandardMaterial>(material: T, shared: MirageUniforms, key: string, tunnel: readonly [number, number], dayGain: readonly [number, number, number], night = '', wear: { readonly pars: string; readonly body: string } = { pars: '', body: '' }): T {
  const before = material.onBeforeCompile;
  material.customProgramCacheKey = () => `mirage-lit-${key}`;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMirage;\n${LAMP_VERTEX}\n${BAKE.vertex}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMirage = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvStation = aStation;\nvMirageNormal = vec3(0.0, 1.0, 0.0);\nvBakeDay = aBakeDay;\nvBakeNight = aBakeNight;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${UNIFORM_GLSL}\nuniform float uTurn;\n${BAKE.fragment}\n${LAMP_GLSL}\n${wear.pars}\nvarying vec3 vMirage;\nfloat mirageInside = 0.0;`)
      .replace('#include <fog_fragment>', HAZE)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
diffuseColor.rgb *= mix(mix(${vec3(dayGain)}, ${vec3(LAMPS.duskRoad)}, uDusk), vec3(1.0), uTurn);
mirageInside = smoothstep(${glsl(tunnel[0] - 3)}, ${glsl(tunnel[0] + 9)}, vStation.x) * (1.0 - smoothstep(${glsl(tunnel[1] - 12)}, ${glsl(tunnel[1] + 2)}, vStation.x));
${wear.body}
totalEmissiveRadiance += diffuseColor.rgb * lampLight(0.0) * mirageInside * ${glsl(LAMPS.roadGain)};
float streetGap = abs(fract(vStation.x / ${glsl(LAMPS.streetSpacing)}) - 0.5) * 2.0;
totalEmissiveRadiance += diffuseColor.rgb * ${vec3(LAMPS.street)} * (${glsl(LAMPS.streetFloor)} + (1.0 - ${glsl(LAMPS.streetFloor)}) * exp(-streetGap * streetGap * 7.0)) * uTurn * (1.0 - mirageInside) * (1.0 - uBaked);
${BLAZE_LIGHT}
${night}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
float mirageSky = mix(uOutdoor, uIndoor, mirageInside), mirageSun = mix(1.0, uShade, mirageInside);
reflectedLight.directDiffuse *= mirageSun;
reflectedLight.directSpecular *= mirageSun;
irradiance *= mirageSky;
iblIrradiance *= mirageSky;
radiance *= mirageSky;
${BAKE.lights('uTurn', 'uBaked * (1.0 - mirageInside)')}`);
  };
  return material;
}

export interface FinishOptions {
  readonly world?: 'day' | 'night' | 'both';
  readonly baked?: boolean;
  readonly probes?: boolean;
  readonly open?: number;
  readonly leafy?: boolean;
  readonly vertex?: { readonly declare: string; readonly body: string };
  readonly near?: boolean;
  readonly lean?: boolean;
  readonly indoor?: boolean;
  readonly lamps?: boolean;
  readonly turnGlow?: readonly [number, number, number];
  readonly plates?: boolean;
  readonly boxed?: boolean;
  readonly slim?: boolean;
  readonly fade?: FadeMeasure;
  readonly cutout?: string;
  readonly lit?: string;
  readonly shown?: string;
  readonly fragment?: string;
  readonly normal?: string;
  readonly declare?: string;
  readonly uniforms?: Readonly<Record<string, THREE.IUniform>>;
}

const recipes = new Map<string, string>(), viewport = new THREE.Vector4();

function programOf(options: FinishOptions): string {
  const recipe = JSON.stringify({ ...options, uniforms: undefined }), known = recipes.get(recipe) ?? `mirage-${recipes.size}`;
  recipes.set(recipe, known);
  return known;
}

export function finish<T extends THREE.MeshStandardMaterial>(material: T, shared: MirageUniforms, name: string, options: FinishOptions): T {
  const baked = options.baked === true, indoor = options.indoor === true, lamps = options.lamps === true, plates = options.plates === true, sendsCut = options.world === 'both' && !options.fade, cut = options.fade ? 'fadeCut' : 'vCut';
  const program = programOf(options), place = `${options.lean ? '' : 'varying '}vec3 vMirage;`;
  material.name = name;
  material.customProgramCacheKey = () => program;
  if (options.lean) material.onBeforeRender = (renderer, _scene, camera) => { eyeOf(camera, renderer.getCurrentViewport(viewport), shared.uEye.value); };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, options.uniforms ?? {});
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
${place}
${lamps ? LAMP_VERTEX : options.boxed ? 'attribute vec2 aStation;' : ''}
${options.vertex?.declare ?? ''}
${options.fade ? FADE_GLSL.vertexPars : ''}
${sendsCut ? 'attribute float aCut;\nvarying float vCut;' : ''}
${baked ? BAKE.vertex : ''}
${plates ? 'attribute vec4 aPlace;' : ''}
${options.slim ? 'uniform float uTall;\nvarying float vSlim;' : ''}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
${plates ? `#ifdef USE_MAP
  vMapUv = ( mapTransform * vec3( aPlace.xy + uv * aPlace.zw, 1 ) ).xy;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv = ( normalMapTransform * vec3( aPlace.xy + uv * aPlace.zw, 1 ) ).xy;
#endif
#ifdef USE_ROUGHNESSMAP
  vRoughnessMapUv = ( roughnessMapTransform * vec3( aPlace.xy + uv * aPlace.zw, 1 ) ).xy;
#endif` : ''}
${options.boxed ? BOXED : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${options.slim ? SLIM_VERTEX : ''}
vec4 miragePlace = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  miragePlace = instanceMatrix * miragePlace;
#endif
vMirage = (modelMatrix * miragePlace).xyz;
${options.vertex?.body ?? ''}
${options.fade ? FADE_GLSL.vertex(options.fade, options.slim === true) : ''}
${sendsCut ? 'vCut = aCut;' : ''}
${baked ? 'vBakeDay = aBakeDay;\nvBakeNight = aBakeNight;' : ''}
${lamps ? `vStation = aStation;
vMirageNormal = objectNormal;
#ifdef USE_INSTANCING
  vMirageNormal = mat3(instanceMatrix) * vMirageNormal;
#endif` : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
${place}
${sendsCut ? 'varying float vCut;' : ''}
${options.fade ? FADE_GLSL.fragmentPars : ''}
${options.slim ? 'varying float vSlim;' : ''}
${UNIFORM_GLSL}
${lamps ? LAMP_GLSL : ''}
${baked ? BAKE.fragment : ''}
${options.probes ? `${baked ? '' : 'uniform float uDusk;'}\n${PROBE_PARS}` : ''}
${SHARD_GLSL}
${options.declare ?? ''}`)
      .replace('#include <fog_fragment>', HAZE)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
${options.fade ? FADE_GLSL.fragment : ''}
${options.lean ? `${PIXEL_PLACE}\nvMirage = ${WORLD_PLACE};\n${sunPlaces('vMirage')}` : ''}
${options.world ? `vec2 shard = ${options.near ? 'shardNear(vMirage)' : 'shardAt(normalize(vMirage - cameraPosition))'};
${options.world === 'both' ? `if (shard.x > 0.5 ? ${cut} > 0.5 : ${cut} < -0.5) discard;` : `if (shard.x ${options.world === 'day' ? '>' : '<'} 0.5) discard;`}` : ''}`)
      .replace('#include <alphatest_fragment>', `${options.cutout ?? ''}
#include <alphatest_fragment>`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
${options.normal ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
${options.slim ? 'diffuseColor.rgb *= vSlim;' : ''}
${BLAZE_LIGHT}
${options.fragment ?? ''}
${options.world && options.world !== 'both' ? `totalEmissiveRadiance += ${vec3(SHARDS.edgeColour)} * shard.y;` : ''}
${lamps ? `float lampShade = 0.45 + 0.55 * max(abs(vMirageNormal.x), abs(vMirageNormal.z));
float turning = sin(lampTurn() * 3.14159265);
totalEmissiveRadiance += diffuseColor.rgb * (lampLight(vMirage.y - roadLift(vStation.x)) * lampShade + ${vec3(options.turnGlow ?? LAMPS.turnGlow)} * turning * turning);` : ''}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
${indoor ? 'reflectedLight.directDiffuse *= uShade;\nreflectedLight.directSpecular *= uShade;' : ''}
#if defined( RE_IndirectDiffuse )
  irradiance *= ${indoor ? 'uIndoor' : 'uOutdoor'};
  iblIrradiance *= ${indoor ? 'uIndoor' : 'uOutdoor'};
#endif
#if defined( RE_IndirectSpecular )
  radiance *= ${indoor ? 'uIndoor * 2.0' : 'uOutdoor'};
#endif
reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(${options.fragment === undefined ? '6.0' : '0.8'}));
${baked ? BAKE.lights(options.world ? 'shard.x' : 'uTurn', 'uBaked') : ''}
${options.probes ? probeLights(options.open ?? 0, options.leafy === true) : ''}
${options.lit ?? ''}`)
      .replace('#include <opaque_fragment>', `${options.shown ?? ''}
#include <opaque_fragment>`);
    if (options.lean) {
      keepSunPlace(shader);
      keepViewPlace(shader);
    }
  };
  sendUvOnce(material);
  return material;
}
