import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import type { WorldMoment } from '../../../sim/mirage/world.ts';
import { loadVisibleSkyPhoto, SKY_PHOTO } from '../../render/sky-photo.ts';
import { skyEnvironment } from '../../render/sky-environment.ts';
import { createShadowLight, type Sky } from '../../render/sky.ts';
import type { GradeLook } from '../../render/world-grade.ts';
import { SHARD_GLSL, SHARDS, type MirageUniforms } from './finish.ts';
import { LOOKS, lookAt } from './looks.ts';

interface ActLight {
  readonly sun: readonly [number, number, number];
  readonly sunColour: number;
  readonly sunIntensity: number;
  readonly environment: number;
  readonly fog: readonly [number, number, number];
  readonly fogDensity: number;
  readonly exposure: number;
}

export const DAY: ActLight = { sun: [0.46, 0.52, 0.6], sunColour: 0xffd8a6, sunIntensity: 5.6, environment: 1.25, fog: [0.46, 0.6, 0.76], fogDensity: 0.0006, exposure: 1 };
export const DUSK: ActLight = { sun: [0.86, 0.2, 0.32], sunColour: 0xff9e62, sunIntensity: 6, environment: 1.5, fog: [0.86, 0.47, 0.27], fogDensity: 0.0012, exposure: 1.06 };
export const NIGHT: ActLight = { sun: [-0.3, 0.74, -0.5], sunColour: 0x9fb4d8, sunIntensity: 0.32, environment: 1.5, fog: [0.021, 0.029, 0.043], fogDensity: 0.00105, exposure: 1.2 };

export const MIRAGE_SKY = {
  domeRadius: 1450,
  shadowHalfExtent: 74,
  shadowDistance: 240,
  environmentSigma: 0.012,
  shelteredEnvironment: 0.09,
  indoorEnvironment: 0.05,
  shelteredExposure: 0.86,
  shelteredFog: [0.03, 0.022, 0.016],
  switchDip: 0.34,
  switchPace: 3.2,
  nightTurn: 0.5,
  moonBlend: [0.3, 0.7],
  shelteredFogShare: 0.82,
  dayTint: [1.34, 1.38, 1.46],
  duskTint: [2.3, 1.62, 1.5],
  duskLift: 1.16,
  bloomCeiling: 2.4,
  probeCeiling: 1.5,
  glintCeiling: 0.34,
} as const;

const DAY_TINT = new THREE.Color().setRGB(...MIRAGE_SKY.dayTint);

const VERTEX = `varying vec3 vDirection;
void main(){
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `uniform sampler2D tClear; uniform sampler2D tCloudy; uniform float uPhotos; uniform float uDusk; uniform vec3 uDaySun; uniform vec3 uDuskSun; uniform float uTime; uniform float uProbe;
varying vec3 vDirection;
${SHARD_GLSL}
vec3 skyDecode(vec3 rgb){ return (exp2(rgb * ${SKY_PHOTO.encodeStops.toFixed(1)}) - 1.0) / ${SKY_PHOTO.encodeGain.toFixed(1)}; }
vec3 skyPhoto(sampler2D image, vec3 dir, float turn){
  vec2 at = vec2(atan(dir.z, dir.x) * 0.15915494 + 0.5 + turn, asin(clamp(dir.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  vec2 east = dFdx(at), north = dFdy(at);
  east.x = fract(east.x + 0.5) - 0.5;
  north.x = fract(north.x + 0.5) - 0.5;
  return min(skyDecode(texture2DGradEXT(image, at, east, north).rgb), vec3(24.0));
}
float skyLuma(vec3 rgb){ return dot(rgb, vec3(0.2126, 0.7152, 0.0722)); }
vec3 dayLook(vec3 dir){
  float low = 1.0 - clamp(dir.y, 0.0, 1.0);
  vec3 plain = mix(vec3(0.08, 0.27, 0.62), vec3(0.5, 0.68, 0.86), low * low * low);
  vec3 photo = skyPhoto(tClear, dir, 0.18) * 0.62;
  float light = skyLuma(photo);
  float cloud = smoothstep(0.52, 0.86, photo.r / max(photo.b, 0.001));
  photo = mix(plain * (0.55 + 0.7 * light), vec3(light) * vec3(1.16, 1.1, 1.02), cloud);
  vec3 colour = mix(plain, photo, uPhotos);
  float haze = exp(-max(dir.y, 0.0) * 7.5);
  colour = mix(colour, vec3(0.66, 0.76, 0.84), haze * 0.7);
  float sun = max(dot(dir, uDaySun), 0.0);
  return colour + vec3(1.0, 0.82, 0.56) * (0.12 * sun * sun * sun * sun);
}
vec3 duskLook(vec3 dir){
  float rise = clamp(dir.y, 0.0, 1.0);
  float toward = max(dot(normalize(vec3(dir.x, 0.0001, dir.z)), normalize(vec3(uDuskSun.x, 0.0001, uDuskSun.z))), 0.0);
  float near = toward * toward;
  vec3 horizon = mix(vec3(0.72, 0.42, 0.34), vec3(1.06, 0.5, 0.2), near);
  vec3 colour = mix(horizon, mix(vec3(0.28, 0.46, 0.54), vec3(0.8, 0.5, 0.3), near), smoothstep(0.02, 0.26, rise));
  colour = mix(colour, vec3(0.05, 0.28, 0.46), smoothstep(0.1, 0.55, rise));
  vec3 photo = skyPhoto(tClear, dir, 0.664);
  float cloud = smoothstep(0.5, 0.84, photo.r / max(photo.b, 0.001)) * uPhotos * smoothstep(-0.01, 0.05, dir.y);
  float body = clamp(skyLuma(photo) * 1.15, 0.0, 1.5);
  vec3 lit = mix(vec3(0.7, 0.46, 0.42), vec3(1.3, 0.72, 0.42), near * (1.0 - 0.6 * smoothstep(0.1, 0.7, rise)));
  colour = mix(colour, lit * (0.42 + 0.78 * body), cloud * 0.9);
  float sun = max(dot(dir, uDuskSun), 0.0);
  float sun8 = sun * sun; sun8 *= sun8; sun8 *= sun8;
  float sun64 = sun8 * sun8; sun64 *= sun64; sun64 *= sun64;
  colour += vec3(1.0, 0.62, 0.34) * (0.1 * sun8 + 0.3 * sun64);
  return colour * ${MIRAGE_SKY.duskLift} + vec3(2.4, 1.8, 1.2) * smoothstep(0.99985, 0.99994, sun);
}
vec3 nightLook(vec3 dir){
  float low = 1.0 - clamp(dir.y, 0.0, 1.0);
  float low4 = low * low; low4 *= low4;
  vec3 colour = mix(vec3(0.009, 0.026, 0.078), vec3(0.03, 0.058, 0.118), low4);
  colour += vec3(0.05, 0.036, 0.022) * low4 * low4 * low4;
  vec3 photo = skyPhoto(tClear, dir, 0.3);
  float cloud = smoothstep(0.5, 0.84, photo.r / max(photo.b, 0.001)) * uPhotos;
  colour = mix(colour, vec3(0.02, 0.033, 0.062) + vec3(0.034, 0.026, 0.018) * low4, cloud * (0.35 + 0.4 * skyLuma(photo)));
  return colour;
}
void main(){
  vec3 dir = normalize(vDirection);
  vec2 shard = shardAt(dir);
  vec3 light = uDusk <= 0.0 ? dayLook(dir) : uDusk >= 1.0 ? duskLook(dir) : mix(dayLook(dir), duskLook(dir), uDusk);
  vec3 colour = shard.x > 0.5 ? nightLook(dir) : light;
  if (uProbe > 0.5) {
    vec2 block = vec2((atan(dir.z, dir.x) * 0.15915494 + 0.5) * 46.0, dir.y * 34.0);
    float skyline = 0.06 + 0.24 * shardHash(vec2(floor(block.x * 0.5), 5.0));
    float city = step(dir.y, skyline) * step(0.0, dir.y) * step(0.45, shardHash(floor(block) + 0.5));
    vec3 ground = shard.x > 0.5 ? vec3(0.026, 0.021, 0.018) : mix(vec3(0.3, 0.27, 0.22), vec3(0.2, 0.15, 0.11), uDusk);
    if (shard.x > 0.5) colour += vec3(1.0, 0.68, 0.4) * city * 0.62;
    colour = min(mix(colour, ground, 1.0 - smoothstep(-0.12, 0.02, dir.y)), vec3(${MIRAGE_SKY.probeCeiling.toFixed(1)}));
  }
  gl_FragColor = vec4(colour + ${`vec3(${SHARDS.edgeColour.join(', ')})`} * shard.y, 1.0);
}`;

export interface MirageSky extends Sky {
  readonly lampDay: number;
  readonly sunWay: THREE.Vector3;
  setMoment(moment: WorldMoment): void;
}

export function createMirageSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer, shared: MirageUniforms, initiallyActive: boolean): MirageSky {
  const blank = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255]), 1, 1);
  blank.needsUpdate = true;
  const uniforms = {
    uTurn: shared.uTurn,
    tClear: { value: blank as THREE.Texture }, tCloudy: { value: blank as THREE.Texture }, uPhotos: { value: 0 }, uDusk: { value: 0 }, uTime: shared.uTime, uProbe: { value: 0 },
    uDaySun: { value: new THREE.Vector3(...DAY.sun).normalize() }, uDuskSun: { value: new THREE.Vector3(...DUSK.sun).normalize() },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.BackSide, depthWrite: false, fog: false });
  const geometry = new THREE.SphereGeometry(1, 48, 24);
  const dome = new THREE.Mesh(geometry, material);
  dome.scale.setScalar(MIRAGE_SKY.domeRadius);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);

  const probeUniforms = { ...uniforms, uTurn: { value: 0 }, uDusk: { value: 0 }, uProbe: { value: 1 } };
  const probeMaterial = new THREE.ShaderMaterial({ uniforms: probeUniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.BackSide, depthWrite: false, fog: false });
  const skyOnly = new THREE.Scene();
  const probe = new THREE.Mesh(geometry, probeMaterial);
  probe.scale.setScalar(100);
  skyOnly.add(probe);
  const bake = (turn: number, dusk: number): THREE.Texture => {
    probeUniforms.uTurn.value = turn;
    probeUniforms.uDusk.value = dusk;
    return skyEnvironment(renderer, skyOnly, MIRAGE_SKY.environmentSigma, 1, 400);
  };
  let environments = { day: bake(0, 0), dusk: bake(0, 1), night: bake(1, 0) };
  let disposed = false;
  const photos: THREE.Texture[] = [];
  void Promise.all([loadVisibleSkyPhoto(SKY_PHOTO.clear), loadVisibleSkyPhoto(SKY_PHOTO.overcast)]).then(([clear, cloudy]) => {
    for (const photo of [clear, cloudy]) if (photo) photos.push(photo);
    if (disposed) {
      for (const photo of photos) photo.dispose();
      return;
    }
    if (!clear || !cloudy) return;
    uniforms.tClear.value = clear;
    uniforms.tCloudy.value = cloudy;
    uniforms.uPhotos.value = 1;
    const previous = environments;
    environments = { day: bake(0, 0), dusk: bake(0, 1), night: bake(1, 0) };
    apply();
    previous.day.dispose();
    previous.dusk.dispose();
    previous.night.dispose();
  });

  const sun = createShadowLight(scene, { direction: DAY.sun, colour: DAY.sunColour, intensity: DAY.sunIntensity, halfExtent: MIRAGE_SKY.shadowHalfExtent, distance: MIRAGE_SKY.shadowDistance });
  const background = new THREE.Color(0x000000);
  const fog = new THREE.FogExp2(0xffffff, DAY.fogDensity);
  const colours = [DAY, DUSK, NIGHT].map((act) => new THREE.Color(act.sunColour));
  const fogs = [DAY, DUSK, NIGHT].map((act) => new THREE.Color().setRGB(...act.fog));
  const shelteredFog = new THREE.Color().setRGB(...MIRAGE_SKY.shelteredFog);
  const directions = [DAY, DUSK, NIGHT].map((act) => new THREE.Vector3(...act.sun).normalize());
  let active = initiallyActive;
  let moment: WorldMoment = { station: 0, night: 0, dusk: 0, shelter: 0 };
  let exposure = DAY.exposure;
  let look: GradeLook = LOOKS.riviera;

  const blend = (pick: (act: ActLight) => number): number => lerp(lerp(pick(DAY), pick(DUSK), moment.dusk), pick(NIGHT), moment.night);

  function apply(): void {
    const { night, dusk, shelter } = moment;
    look = lookAt(moment);
    shared.uTurn.value = night;
    shared.uDusk.value = dusk;
    shared.uDayTint.value.setRGB(...MIRAGE_SKY.duskTint).lerp(DAY_TINT, 1 - dusk);
    uniforms.uDusk.value = dusk;
    const dip = 1 - (1 - MIRAGE_SKY.switchDip) * Math.max(0, 1 - Math.abs(night - MIRAGE_SKY.nightTurn) * MIRAGE_SKY.switchPace);
    const open = blend((act) => act.environment) * dip, scale = lerp(1, MIRAGE_SKY.shelteredEnvironment, shelter);
    shared.uOutdoor.value = 1 / scale;
    shared.uIndoor.value = MIRAGE_SKY.indoorEnvironment / scale;
    shared.uShade.value = shelter;
    exposure = lerp(blend((act) => act.exposure), MIRAGE_SKY.shelteredExposure, shelter);
    const [dayColour, duskColour, nightColour] = colours, [dayFog, duskFog, nightFog] = fogs, [dayWay, duskWay, nightWay] = directions;
    if (!dayColour || !duskColour || !nightColour || !dayFog || !duskFog || !nightFog || !dayWay || !duskWay || !nightWay) return;
    sun.light.color.copy(dayColour).lerp(duskColour, dusk).lerp(nightColour, smoothstep(...MIRAGE_SKY.moonBlend, night));
    sun.light.intensity = blend((act) => act.sunIntensity) * dip;
    sun.direction.copy(dayWay).lerp(duskWay, dusk);
    if (night > MIRAGE_SKY.nightTurn) sun.direction.copy(nightWay);
    sun.direction.normalize();
    fog.color.copy(dayFog).lerp(duskFog, dusk).lerp(nightFog, night).lerp(shelteredFog, shelter * MIRAGE_SKY.shelteredFogShare);
    fog.density = blend((act) => act.fogDensity);
    if (!active) return;
    scene.environment = night > MIRAGE_SKY.nightTurn ? environments.night : dusk > MIRAGE_SKY.nightTurn ? environments.dusk : environments.day;
    scene.environmentIntensity = open * scale;
  }

  const setActive = (next: boolean): void => {
    active = next;
    dome.visible = next;
    sun.light.visible = next;
    if (!next) return;
    scene.background = background;
    scene.fog = fog;
    apply();
  };
  setActive(initiallyActive);

  return {
    dome,
    get exposure() { return exposure; },
    get look() { return look; },
    get daylight() { return 0; },
    bloomCeiling: MIRAGE_SKY.bloomCeiling,
    glintCeiling: MIRAGE_SKY.glintCeiling,
    sunWay: sun.direction,
    get lampDay() { return (1 - moment.night) * (1 - moment.shelter); },
    follow: sun.follow,
    update(camera) { dome.position.setFromMatrixPosition(camera.matrixWorld); },
    setShadowMapSize: sun.setMapSize,
    setShelter(shelter) {
      if (shelter === moment.shelter) return;
      moment = { ...moment, shelter };
      apply();
    },
    setMoment(next) {
      moment = next;
      apply();
    },
    setActive,
    dispose() {
      disposed = true;
      scene.remove(dome, sun.light, sun.light.target);
      environments.day.dispose();
      environments.dusk.dispose();
      environments.night.dispose();
      for (const photo of photos) photo.dispose();
      blank.dispose();
      geometry.dispose();
      material.dispose();
      probeMaterial.dispose();
    },
  };
}
