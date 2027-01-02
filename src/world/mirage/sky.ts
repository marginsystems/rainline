import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { lowSunWarmth, morningShare, type WorldMoment } from '../../../sim/mirage/world.ts';
import { loadVisibleSkyPhoto, SKY_PHOTO } from '../../render/sky-photo.ts';
import { skyEnvironment, skyMix, snapShare } from '../../render/sky-environment.ts';
import { createShadowLight, type Sky } from '../../render/sky.ts';
import { blendLooks, type GradeLook } from '../../render/world-grade.ts';
import { AFTERGLOW, AFTERGLOW_GLSL } from './afterglow.ts';
import { cloudSunAt } from './cloud-shade.ts';
import { DAY_SKY, daySkyGlsl, visibleSun } from './day-sky.ts';
import { BLAZE_SKY, type MirageUniforms } from './finish.ts';
import type { GridLight } from './grid-programs.ts';
import { LOOKS, lookAt } from './looks.ts';
import { NIGHT_HILLS_GLSL, townCloud, townSky } from './night-hills.ts';
import { SKY_SHOT } from './sky-shot.ts';
import { sunsetSkyGlsl } from './sunset-sky.ts';
import { nightAt, TURN_GLSL } from './turning.ts';
import type { RealmLight } from '../voyage/realm.ts';

export { SKY_SHOT };

interface ActLight {
  readonly sun: readonly [number, number, number];
  readonly sunColour: number;
  readonly sunIntensity: number;
  readonly environment: number;
  readonly fog: readonly [number, number, number];
  readonly fogDensity: number;
  readonly exposure: number;
}

export const DAY: ActLight = { sun: [0.313, 0.4, 0.859], sunColour: 0xffd4a4, sunIntensity: 4.9, environment: 0.95, fog: [0.42, 0.405, 0.385], fogDensity: 0.00044, exposure: 0.95 };
export const DUSK: ActLight = { sun: SKY_SHOT.dusk.sun, sunColour: 0xffb07e, sunIntensity: 5.4, environment: 1.45, fog: [0.32, 0.268, 0.25], fogDensity: 0.00052, exposure: 1.12 };
export const NIGHT: ActLight = { sun: [-0.3, 0.74, -0.5], sunColour: 0xc6cfd9, sunIntensity: 0.34, environment: 1.5, fog: [0.05, 0.0545, 0.068], fogDensity: 0.0013, exposure: 1.52 };

export const MIRAGE_SKY = {
  domeRadius: 1450,
  shadowHalfExtent: 74,
  shadowWide: { mapSize: 4096, halfExtent: 150, distance: 520 },
  shadowLead: 0.6,
  shadowDistance: 240,
  environmentSigma: 0.012,
  shelteredEnvironment: 0.09,
  indoorEnvironment: 0.05,
  shelteredExposure: 0.86,
  turnLift: 0.3,
  sunGain: { day: 1.4, dusk: 1.45 },
  bay: { dim: 0.2, from: [1236, 1330], until: [1560, 1650] },
  cliff: { lift: 0.12, fill: [1.53, 1.42, 1.3], from: [50, 130], until: [352, 410] },
  fogTurn: [0.06, 0.8],
  ridge: 0.2,
  fogThickens: 2.5,
  shelteredFog: [0.03, 0.022, 0.016],
  switchPace: 3.2,
  nightTurn: 0.5,
  skyStep: 1 / 48,
  moonBlend: [0.3, 0.7],
  shelteredFogShare: 0.82,
  aloft: { from: 60, to: 200, haze: 0.08 },
  dayTint: [1.0, 0.98, 1.0],
  duskTint: [1.22, 1.12, 1.1],
  probeDay: [0.814, 0.819, 0.86],
  probeDusk: [1.08, 0.94, 0.92],
  bloomCeiling: { day: 1.35, night: 2.2 },
  probeCeiling: 1.5,
  glintCeiling: 0.34,
} as const;

export const NIGHT_SKY = {
  high: [0.0095, 0.021, 0.056],
  low: [0.046, 0.076, 0.148],
  city: [0.098, 0.084, 0.052],
  cloud: [0.03, 0.044, 0.078],
  cloudGlow: [0.07, 0.05, 0.036],
  turn: 0.3,
  edge: { broadMip: 4.5, share: 0.58, from: 0.3, to: 1.02 },
  form: { mip: 5.5, least: 0.28, most: 1.7, curve: 1.6, step: 0.045, open: 1.3, behind: 0.42, floor: 0.001 },
} as const;

const DAY_TINT = new THREE.Color().setRGB(...MIRAGE_SKY.dayTint), PROBE_DAY = new THREE.Color().setRGB(...MIRAGE_SKY.probeDay), CLIFF_FILL = new THREE.Color().setRGB(...MIRAGE_SKY.cliff.fill), PLAIN = new THREE.Color(1, 1, 1);
const RETURN_LIGHT = {
  day: new THREE.Color(...AFTERGLOW.dayTint), probe: new THREE.Color(...AFTERGLOW.probeTint),
  sun: new THREE.Color(AFTERGLOW.sun), fog: new THREE.Color(...AFTERGLOW.fog),
};

export const bayDark = (station: number): number => smoothstep(...MIRAGE_SKY.bay.from, station) * (1 - smoothstep(...MIRAGE_SKY.bay.until, station));
export const cliffShade = (station: number): number => smoothstep(...MIRAGE_SKY.cliff.from, station) * (1 - smoothstep(...MIRAGE_SKY.cliff.until, station));

export const hazeAloft = (height: number): number => lerp(1, MIRAGE_SKY.aloft.haze, smoothstep(MIRAGE_SKY.aloft.from, MIRAGE_SKY.aloft.to, height));
export const fogDensityAt = (night: number, dusk: number): number => lerp(lerp(DAY.fogDensity, DUSK.fogDensity, dusk), NIGHT.fogDensity, night ** MIRAGE_SKY.fogThickens);

export const fogTurnAt = (night: number, dusk: number): number => lerp(Math.max(night, 1 - (1 - nightAt(night, MIRAGE_SKY.ridge)) ** 2), smoothstep(...MIRAGE_SKY.fogTurn, night), dusk);

export const handOver = (night: number): number => 1 - smoothstep(0, 1, Math.max(0, 1 - Math.abs(night - MIRAGE_SKY.nightTurn) * MIRAGE_SKY.switchPace));

export interface SkyPair {
  readonly from: 'day' | 'dusk';
  readonly to: 'dusk' | 'night';
  readonly share: number;
}

export function skiesAt(night: number, dusk: number): SkyPair {
  const share = smoothstep(0, 1, snapShare(night > 0 ? night : dusk, MIRAGE_SKY.skyStep));
  return night > 0 ? { from: dusk > MIRAGE_SKY.nightTurn ? 'dusk' : 'day', to: 'night', share } : { from: 'day', to: 'dusk', share };
}

const triple = (value: readonly number[], gain = 1): string => `vec3(${value.map((n) => (n * gain).toFixed(3)).join(', ')})`;
const turnTo = (sunAt: number, [x, , z]: readonly [number, number, number]): number => sunAt - Math.atan2(z, x) / (Math.PI * 2) - 0.5;
export const skyTurn = { day: turnTo(SKY_SHOT.day.sunAt, DAY.sun), dusk: turnTo(SKY_SHOT.dusk.sunAt, DUSK.sun) } as const;

const RAW = {
  vertex: `precision highp float;
#define varying out
in vec3 position;
uniform mat4 modelViewMatrix, projectionMatrix;
`,
  fragment: `precision highp float;
precision highp int;
precision highp sampler2D;
#define varying in
#define gl_FragColor skyColour
#define texture2DGradEXT textureGrad
layout(location = 0) out highp vec4 skyColour;
uniform vec3 cameraPosition;
`,
} as const;

const VERTEX = `varying vec3 vDirection;
void main(){
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `uniform sampler2D tClear; uniform sampler2D tDay; uniform sampler2D tDusk; uniform float uPhotos; uniform float uDusk; uniform vec3 uDaySun; uniform vec3 uDuskSun; uniform float uTime; uniform float uProbe; uniform vec3 uBlaze; uniform vec3 uBlazeAt;
varying vec3 vDirection;
vec2 skyEast, skyNorth;
float skyPixel;
${TURN_GLSL}
${BLAZE_SKY}
vec3 skyDecode(vec3 rgb){ return (exp2(rgb * ${SKY_PHOTO.encodeStops.toFixed(1)}) - 1.0) / ${SKY_PHOTO.encodeGain.toFixed(1)}; }
vec2 skyAt(vec3 dir, float turn){ return vec2(atan(dir.z, dir.x) * 0.15915494 + 0.5 + turn, asin(clamp(dir.y, -1.0, 1.0)) * 0.31830989 + 0.5); }
void skySteps(vec3 dir){
  vec2 at = skyAt(dir, 0.0);
  skyEast = dFdx(at);
  skyNorth = dFdy(at);
  skyEast.x = fract(skyEast.x + 0.5) - 0.5;
  skyNorth.x = fract(skyNorth.x + 0.5) - 0.5;
  skyPixel = max(length(dFdx(dir)), length(dFdy(dir)));
}
vec3 skyPhoto(sampler2D image, vec3 dir, float turn){ return min(skyDecode(texture2DGradEXT(image, skyAt(dir, turn), skyEast, skyNorth).rgb), vec3(24.0)); }
float skyLuma(vec3 rgb){ return dot(rgb, vec3(0.2126, 0.7152, 0.0722)); }
${AFTERGLOW_GLSL}
vec3 skyShot(sampler2D image, vec3 dir, float turn){
  return (exp2(texture2DGradEXT(image, skyAt(dir, turn), skyEast, skyNorth).rgb * ${SKY_SHOT.encodeStops.toFixed(1)}) - 1.0) / ${SKY_SHOT.encodeGain.toFixed(1)};
}
vec3 photoLook(sampler2D image, vec3 dir, vec3 sunWay, float turn, vec3 tint, vec3 near, vec3 far, float fall, float share){
  vec3 photo = skyShot(image, dir, turn) * tint;
  float bright = skyLuma(photo), held = bright > ${SKY_SHOT.shoulder.from} ? ${SKY_SHOT.shoulder.from} + ${SKY_SHOT.shoulder.reach} * (1.0 - exp(-(bright - ${SKY_SHOT.shoulder.from}) / ${SKY_SHOT.shoulder.soft})) : bright;
  photo *= held / max(bright, 0.0001) * mix(1.0, ${SKY_SHOT.shoulder.discBright.toFixed(1)}, smoothstep(${SKY_SHOT.shoulder.disc.join(', ')}, dot(dir, sunWay)));
  float toward = max(dot(normalize(vec3(dir.x, 0.0001, dir.z)), normalize(vec3(sunWay.x, 0.0001, sunWay.z))), 0.0);
  vec3 haze = mix(far, near, toward * toward * toward);
  return mix(photo, haze, exp(-max(dir.y, 0.0) * fall) * share);
}
vec3 dayLook(vec3 dir){ return photoLook(tDay, dir, uDaySun, ${skyTurn.day.toFixed(4)}, ${triple(SKY_SHOT.day.tint, SKY_SHOT.day.gain)}, ${triple(SKY_SHOT.dayHaze.near)}, ${triple(SKY_SHOT.dayHaze.far)}, ${SKY_SHOT.dayHaze.fall.toFixed(1)}, ${SKY_SHOT.dayHaze.share}); }
vec3 duskLook(vec3 dir){ return photoLook(tDusk, dir, uDuskSun, ${skyTurn.dusk.toFixed(4)}, ${triple(SKY_SHOT.dusk.tint, SKY_SHOT.dusk.gain)}, ${triple(SKY_SHOT.duskHaze.near)}, ${triple(SKY_SHOT.duskHaze.far)}, ${SKY_SHOT.duskHaze.fall.toFixed(1)}, ${SKY_SHOT.duskHaze.share}); }
${daySkyGlsl(DAY.sun)}
${sunsetSkyGlsl(skyTurn.dusk, MIRAGE_SKY.turnLift)}
${NIGHT_HILLS_GLSL}
vec3 openLook(vec3 dir){ return uProbe > 0.5 ? dayLook(dir) : viewLook(dir); }
vec3 eveningLook(vec3 dir){ return uProbe > 0.5 ? duskLook(dir) : sunsetLook(dir); }
vec3 nightLook(vec3 dir){
  float low = 1.0 - clamp(dir.y, 0.0, 1.0), inTown = uProbe > 0.5 ? 0.0 : townShare(cameraPosition);
  float low4 = low * low; low4 *= low4;
  vec3 colour = mix(${triple(NIGHT_SKY.high)}, ${triple(NIGHT_SKY.low)}, low4);
  colour += ${triple(NIGHT_SKY.city)} * low4 * low4 * low4;
  colour = ${townSky('colour', 'low4', 'dir.y')};
  vec3 photo = skyPhoto(tClear, dir, ${NIGHT_SKY.turn.toFixed(2)}), broad = skyDecode(textureLod(tClear, skyAt(dir, ${NIGHT_SKY.turn.toFixed(2)}), ${NIGHT_SKY.edge.broadMip.toFixed(1)}).rgb);
  float cloud = smoothstep(${NIGHT_SKY.edge.from.toFixed(2)}, ${NIGHT_SKY.edge.to.toFixed(2)}, mix(broad.r / max(broad.b, 0.001), photo.r / max(photo.b, 0.001), ${NIGHT_SKY.edge.share.toFixed(2)})) * uPhotos;
  colour = mix(colour, mix(${triple(NIGHT_SKY.cloud)}, vec3(0.0), inTown) + ${townCloud} + ${triple(NIGHT_SKY.cloudGlow)} * low4, cloud * (0.35 + 0.4 * skyLuma(photo)));
  if (inTown > 0.0) colour = hillCity(dir, colour, inTown, skyPixel);
  if (uBlaze.r <= 0.0) return colour;
  float calm = skyLuma(skyDecode(textureLod(tClear, skyAt(dir, ${NIGHT_SKY.turn.toFixed(2)}), ${NIGHT_SKY.form.mip.toFixed(1)}).rgb));
  float form = clamp(skyLuma(photo) / max(calm, ${NIGHT_SKY.form.floor.toFixed(3)}), ${NIGHT_SKY.form.least.toFixed(2)}, ${NIGHT_SKY.form.most.toFixed(2)});
  vec3 nearer = skyDecode(textureLod(tClear, skyAt(normalize(mix(dir, normalize(uBlazeAt - cameraPosition), ${NIGHT_SKY.form.step.toFixed(3)})), ${NIGHT_SKY.turn.toFixed(2)}), ${NIGHT_SKY.edge.broadMip.toFixed(1)}).rgb);
  float shaded = mix(${NIGHT_SKY.form.open.toFixed(2)}, ${NIGHT_SKY.form.behind.toFixed(2)}, smoothstep(${NIGHT_SKY.edge.from.toFixed(2)}, ${NIGHT_SKY.edge.to.toFixed(2)}, nearer.r / max(nearer.b, 0.001)));
  return colour * blazeVeil(dir) + blazeSky(dir, cloud * pow(max(form, 0.0), ${NIGHT_SKY.form.curve.toFixed(2)}) * shaded);
}
void main(){
  vec3 dir = normalize(vDirection);
  skySteps(dir);
  float night = nightAt(dir), left = 1.0 - night;
  vec3 light = night >= 1.0 ? vec3(0.0) : uDusk <= 0.0 ? openLook(dir) : uDusk >= 1.0 ? eveningLook(dir) : mix(openLook(dir), eveningLook(dir), uDusk);
  vec3 colour = night <= 0.0 ? light : light * left * left + nightLook(dir) * night;
  if (uAfterglow > 0.0) colour = mix(colour, afterglow(dir, colour), uAfterglow);
  if (uProbe > 0.5) {
    vec2 block = vec2((atan(dir.z, dir.x) * 0.15915494 + 0.5) * 46.0, dir.y * 34.0);
    float skyline = 0.06 + 0.24 * shardHash(vec2(floor(block.x * 0.5), 5.0));
    float city = step(dir.y, skyline) * step(0.0, dir.y) * step(0.45, shardHash(floor(block) + 0.5));
    vec3 ground = night > 0.5 ? vec3(0.026, 0.021, 0.018) : mix(vec3(0.3, 0.27, 0.22), vec3(0.2, 0.15, 0.11), uDusk);
    if (night > 0.5) colour += vec3(1.0, 0.68, 0.4) * city * 0.62;
    colour = min(mix(colour, ground, 1.0 - smoothstep(-0.12, 0.02, dir.y)), vec3(${MIRAGE_SKY.probeCeiling.toFixed(1)}));
  }
  gl_FragColor = vec4(colour, 1.0);
}`;

export const SKY_GLSL = { vertex: RAW.vertex + VERTEX, fragment: RAW.fragment + FRAGMENT } as const;

export const skyMaterial = (uniforms: Record<string, THREE.IUniform>): THREE.RawShaderMaterial => new THREE.RawShaderMaterial({ uniforms, vertexShader: SKY_GLSL.vertex, fragmentShader: SKY_GLSL.fragment, glslVersion: THREE.GLSL3, side: THREE.BackSide, depthWrite: false, fog: false });

export interface MirageSky extends Sky {
  readonly gridLight: GridLight;
  readonly lampDay: number;
  readonly sunWay: THREE.Vector3;
  readonly glintWay: THREE.Vector3;
  setMoment(moment: WorldMoment, height?: number, afterglow?: number): void;
  setView(x: number, z: number): void;
  setRealm(realm: RealmLight | null): void;
}

export function loadSkyPhotos(load = loadVisibleSkyPhoto) {
  const blank = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255]), 1, 1);
  blank.needsUpdate = true;
  const uniforms = { tClear: { value: blank as THREE.Texture }, tDay: { value: blank as THREE.Texture }, tDusk: { value: blank as THREE.Texture }, tView: { value: blank as THREE.Texture }, tMoon: { value: blank as THREE.Texture }, uPhotos: { value: 0 } };
  let disposed = false;
  const photos: THREE.Texture[] = [];
  const loaded = Promise.all([load(SKY_PHOTO.clear), load(SKY_SHOT.day.file), load(SKY_SHOT.dusk.file), load(DAY_SKY.file)]).then(([clear, day, dusk, view]) => {
    for (const photo of [clear, day, dusk, view]) {
      if (!photo) continue;
      if (disposed) photo.dispose();
      else photos.push(photo);
    }
    if (disposed || !clear || !day || !dusk) return;
    uniforms.tClear.value = clear;
    uniforms.tDay.value = day;
    uniforms.tDusk.value = dusk;
    uniforms.tView.value = view ?? day;
    uniforms.uPhotos.value = 1;
  });
  void load(AFTERGLOW.moon).then((moon) => {
    if (!moon) return;
    if (disposed) {
      moon.dispose();
      return;
    }
    photos.push(moon);
    uniforms.tMoon.value = moon;
  }, () => undefined);
  return {
    uniforms,
    loaded,
    refreshIfLate(refresh: () => void): () => void {
      let watching = true;
      if (!uniforms.uPhotos.value) void loaded.then(() => { if (watching && !disposed && uniforms.uPhotos.value) refresh(); });
      return () => { watching = false; };
    },
    dispose() {
      disposed = true;
      for (const photo of photos) photo.dispose();
      blank.dispose();
    },
  };
}

export function createMirageSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer, shared: MirageUniforms, initiallyActive: boolean, photos: ReturnType<typeof loadSkyPhotos>): MirageSky {
  const uniforms = {
    ...photos.uniforms,
    uTurn: shared.uTurn, uBlaze: shared.uBlaze, uBlazeAt: shared.uBlazeAt,
    uViewSun: { value: visibleSun(DAY.sun) }, uDusk: { value: 0 }, uTime: shared.uTime, uProbe: { value: 0 }, uAfterglow: { value: 0 },
    uDaySun: { value: new THREE.Vector3(...DAY.sun).normalize() }, uDuskSun: { value: new THREE.Vector3(...DUSK.sun).normalize() },
  };
  const material = skyMaterial(uniforms);
  const geometry = new THREE.SphereGeometry(1, 48, 24);
  const dome = new THREE.Mesh(geometry, material);
  dome.scale.setScalar(MIRAGE_SKY.domeRadius);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);

  const probeUniforms = { ...uniforms, uTurn: { value: 0 }, uDusk: { value: 0 }, uProbe: { value: 1 }, uAfterglow: { value: 0 } };
  const probeMaterial = skyMaterial(probeUniforms);
  const skyOnly = new THREE.Scene();
  const probe = new THREE.Mesh(geometry, probeMaterial);
  probe.scale.setScalar(100);
  skyOnly.add(probe);
  const bake = (turn: number, dusk: number, afterglow = 0): THREE.Texture => {
    probeUniforms.uTurn.value = turn;
    probeUniforms.uDusk.value = dusk;
    probeUniforms.uAfterglow.value = afterglow;
    return skyEnvironment(renderer, skyOnly, MIRAGE_SKY.environmentSigma, 1, 400);
  };
  type SkyKind = 'day' | 'dusk' | 'night' | 'afterglow';
  const bakeKind = (kind: SkyKind): THREE.Texture => {
    if (kind === 'day') return bake(0, 0);
    if (kind === 'dusk') return bake(0, 1);
    if (kind === 'night') return bake(1, 0);
    return bake(0, 1, 1);
  };
  let environments: Partial<Record<SkyKind, THREE.Texture>> = { day: bakeKind('day') };
  const environmentOf = (kind: SkyKind): THREE.Texture => environments[kind] ??= bakeKind(kind);
  const disposeEnvironments = (held: Partial<Record<SkyKind, THREE.Texture>>): void => {
    for (const texture of Object.values(held)) texture?.dispose();
  };
  const mixed = skyMix(renderer, environmentOf('day'));
  const stopWatching = photos.refreshIfLate(() => {
    const previous = environments;
    environments = { day: bakeKind('day') };
    apply();
    disposeEnvironments(previous);
  });

  const sun = createShadowLight(scene, { direction: DAY.sun, colour: DAY.sunColour, intensity: DAY.sunIntensity, halfExtent: MIRAGE_SKY.shadowHalfExtent, wide: MIRAGE_SKY.shadowWide, distance: MIRAGE_SKY.shadowDistance }), viewed = new THREE.Vector2();
  const background = new THREE.Color(0x000000);
  const fog = new THREE.FogExp2(0xffffff, DAY.fogDensity);
  const colours = [DAY, DUSK, NIGHT].map((act) => new THREE.Color(act.sunColour));
  const fogs = [DAY, DUSK, NIGHT].map((act) => new THREE.Color().setRGB(...act.fog));
  const shelteredFog = new THREE.Color().setRGB(...MIRAGE_SKY.shelteredFog);
  const directions = [DAY, DUSK, NIGHT].map((act) => new THREE.Vector3(...act.sun).normalize());
  const seenSun = visibleSun(DAY.sun), glintWay = seenSun.clone();
  let active = initiallyActive;
  let moment: WorldMoment = { station: 0, night: 0, dusk: 0, shelter: 0 };
  let exposure = DAY.exposure;
  let look: GradeLook = LOOKS.sunrise;
  let realm: RealmLight | null = null, haze = 1;
  const filled = new THREE.Color();

  const blend = (pick: (act: ActLight) => number): number => lerp(lerp(pick(DAY), pick(DUSK), moment.dusk), pick(NIGHT), moment.night);

  let sunlight = DAY.sunIntensity;
  const shadeSun = (): void => {
    if (realm) return;
    const { x, y } = shared.uCloud.value;
    sun.light.intensity = sunlight * lerp(1, x, y);
  };

  function applyRealm(light: RealmLight): void {
    exposure = light.exposure;
    look = light.look;
    sun.light.color.copy(light.sunColour);
    sun.light.intensity = light.sunIntensity;
    sun.direction.copy(light.sun).normalize();
    glintWay.copy(sun.direction);
    fog.color.copy(light.fog);
    fog.density = light.fogDensity;
    background.copy(light.background);
    if (!active) return;
    const from = light.from ?? environmentOf('day');
    mixed.show(from, light.to ?? from, light.to ? snapShare(light.share, MIRAGE_SKY.skyStep) : 0);
    scene.environment = mixed.texture;
    scene.environmentIntensity = light.environment;
  }

  function apply(): void {
    if (realm) return applyRealm(realm);
    const { night, dusk, shelter } = moment, cliff = cliffShade(moment.station), warmth = lowSunWarmth(moment.station);
    const afterglow = uniforms.uAfterglow.value;
    look = blendLooks(lookAt(moment), AFTERGLOW.look, afterglow);
    shared.uTurn.value = night;
    shared.uDusk.value = dusk;
    shared.uMorning.value = morningShare(moment.station);
    filled.copy(PLAIN).lerp(CLIFF_FILL, cliff);
    shared.uDayTint.value.setRGB(...MIRAGE_SKY.duskTint).lerp(DAY_TINT, 1 - warmth).multiply(filled).lerp(RETURN_LIGHT.day, afterglow);
    shared.uProbeTint.value.setRGB(...MIRAGE_SKY.probeDusk).lerp(PROBE_DAY, 1 - warmth).multiply(filled).lerp(RETURN_LIGHT.probe, afterglow);
    uniforms.uDusk.value = dusk;
    const open = blend((act) => act.environment), scale = lerp(1, MIRAGE_SKY.shelteredEnvironment, shelter);
    shared.uOutdoor.value = 1 / scale;
    shared.uIndoor.value = MIRAGE_SKY.indoorEnvironment / scale;
    shared.uShade.value = shelter;
    exposure = lerp(blend((act) => act.exposure) * (1 + MIRAGE_SKY.turnLift * 4 * night * (1 - night) * dusk) * (1 + MIRAGE_SKY.cliff.lift * cliff) * (1 - MIRAGE_SKY.bay.dim * bayDark(moment.station) * night), MIRAGE_SKY.shelteredExposure, shelter);
    const [dayColour, duskColour, nightColour] = colours, [dayFog, duskFog, nightFog] = fogs, [dayWay, duskWay, nightWay] = directions;
    if (!dayColour || !duskColour || !nightColour || !dayFog || !duskFog || !nightFog || !dayWay || !duskWay || !nightWay) return;
    sun.light.color.copy(dayColour).lerp(duskColour, warmth).lerp(nightColour, smoothstep(...MIRAGE_SKY.moonBlend, night)).lerp(RETURN_LIGHT.sun, afterglow);
    sunlight = blend((act) => act.sunIntensity) * handOver(night) * lerp(lerp(MIRAGE_SKY.sunGain.day, MIRAGE_SKY.sunGain.dusk, dusk), 1, night);
    shared.uCloud.value.y = (1 - Math.max(night, dusk)) * (1 - shelter);
    shadeSun();
    sun.direction.copy(dayWay).lerp(duskWay, dusk);
    shared.uDayWay.value.copy(sun.direction).normalize();
    if (night > MIRAGE_SKY.nightTurn) sun.direction.copy(nightWay);
    sun.direction.normalize();
    glintWay.copy(seenSun).lerp(duskWay, dusk).normalize();
    if (night > MIRAGE_SKY.nightTurn) glintWay.copy(nightWay);
    fog.color.copy(dayFog).lerp(duskFog, warmth).lerp(nightFog, fogTurnAt(night, dusk)).lerp(shelteredFog, shelter * MIRAGE_SKY.shelteredFogShare).lerp(RETURN_LIGHT.fog, afterglow);
    shared.uSunWay.value.copy(sun.direction);
    fog.density = fogDensityAt(night, warmth) * haze;
    if (!active) return;
    if (afterglow > 0) {
      const share = snapShare(afterglow, MIRAGE_SKY.skyStep);
      if (share <= 0) mixed.show(environmentOf('dusk'), environmentOf('dusk'), 0);
      else if (share >= 1) mixed.show(environmentOf('afterglow'), environmentOf('afterglow'), 0);
      else mixed.show(environmentOf('dusk'), environmentOf('afterglow'), share);
    } else {
      const { from, to, share } = skiesAt(night, dusk);
      if (share <= 0) mixed.show(environmentOf(from), environmentOf(from), 0);
      else if (share >= 1) mixed.show(environmentOf(to), environmentOf(to), 0);
      else mixed.show(environmentOf(from), environmentOf(to), share);
    }
    scene.environment = mixed.texture;
    scene.environmentIntensity = open * scale;
  }

  const setActive = (next: boolean): void => {
    active = next;
    dome.visible = next && !realm;
    sun.light.visible = next;
    if (!next) return;
    scene.background = background;
    scene.fog = fog;
    apply();
  };
  setActive(initiallyActive);

  return {
    dome,
    gridLight: { sun: sun.light, environment: mixed.texture, fog },
    get exposure() { return exposure; },
    get look() { return look; },
    get daylight() { return 0; },
    get bloomCeiling() { return realm ? realm.bloomCeiling : lerp(MIRAGE_SKY.bloomCeiling.day, MIRAGE_SKY.bloomCeiling.night, moment.night); },
    glintCeiling: MIRAGE_SKY.glintCeiling,
    sunWay: sun.direction,
    glintWay,
    get lampDay() { return realm ? realm.lampDay : (1 - moment.night) * (1 - moment.shelter); },
    follow(x, z, y) {
      shared.uCloud.value.x = cloudSunAt(x, y ?? 0, z, shared.uDayWay.value);
      shadeSun();
      const lead = sun.halfExtent * MIRAGE_SKY.shadowLead;
      sun.follow(x + viewed.x * lead, z + viewed.y * lead, y);
    },
    setView(x, z) { viewed.set(x, z).normalize(); },
    update(camera) { dome.position.setFromMatrixPosition(camera.matrixWorld); },
    setShadowMapSize: sun.setMapSize,
    setShelter(shelter) {
      if (shelter === moment.shelter) return;
      moment = { ...moment, shelter };
      apply();
    },
    setMoment(next, height = 0, afterglow = 0) {
      moment = next;
      uniforms.uAfterglow.value = afterglow;
      haze = hazeAloft(height);
      apply();
    },
    setRealm(next) {
      if (realm && !next) background.set(0);
      realm = next;
      dome.visible = active && !next;
      if (next) applyRealm(next);
    },
    setActive,
    dispose() {
      scene.remove(dome, sun.light, sun.light.target);
      disposeEnvironments(environments);
      mixed.dispose();
      stopWatching();
      geometry.dispose();
      material.dispose();
      probeMaterial.dispose();
    },
  };
}
