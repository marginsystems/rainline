import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { lerp, smoothstep } from '../../sim/math.ts';
import { TOWN_SUN, type TownWeather } from '../../sim/world/town-weather.ts';
import { coastalSunStrength } from './coastal-air.ts';
import { createShadowLight, type Sky } from './sky.ts';
import { photoBlendEnvironment, photoEnvironment, skyEnvironment, type PhotoBlendEnvironment } from './sky-environment.ts';
import { warmNightPhoto } from './night-photo.ts';
import { loadVisibleSkyPhoto, SKY_PHOTO } from './sky-photo.ts';

export const NIGHT = {
  moonDirection: [0.35, 0.5, -0.8],
  moonDisc: [1.5, 1.6, 1.85],
  moonHalo: 0.2,
  moonColour: 0xc9d4ec,
  moonIntensity: 1.5,
  skyFillColour: 0x76839c,
  groundFillColour: 0x2b2926,
  skyFill: 0.3,
  zenith: [0.004, 0.006, 0.013],
  horizon: [0.035, 0.038, 0.052],
  cityGlow: [0.2, 0.125, 0.07],
  fogColour: 0x0f1218,
  fogDensity: 0.0021,
  environmentIntensity: 2.2,
  environmentUrl: 'hdr/city_night_1k.hdr',
  photoEnvironmentIntensity: 0.035,
  domeRadius: 1450,
  environmentSigma: 0.015,
  shadowHalfExtent: 70,
  shadowDistance: 220,
  exposure: 1.15,
  look: { shadows: [0.96, 0.98, 1.1], lights: [1.05, 0.99, 0.96], contrast: 1.06, saturation: 1.26, vibrance: 0.4, bright: [1, 0, 1], pale: 0, yellow: 0, leaves: 0 },
} as const;

const CIRCUIT_PHOTO = {
  fadeSeconds: 0.64,
  horizon: [-0.075, 0.075],
  spill: 0.24,
} as const;

export function circuitPhotoMix(started: number, seconds: number): number {
  return smoothstep(0, CIRCUIT_PHOTO.fadeSeconds, seconds - started);
}

export const GRADE_DAYLIGHT = {
  sunRise: [0.02, 0.12],
} as const;

export function gradeDaylight(day: number, elevation: number): number {
  return day * smoothstep(...GRADE_DAYLIGHT.sunRise, elevation);
}

const DAY = {
  exposure: 0.76,
  sunColour: 0xffedda,
  sunIntensity: 2.4,
  stormSunIntensity: 0.68,
  skyColour: 0xcaddec,
  skyFill: 0.66,
  groundBounce: 0x77715e,
  stormGroundBounce: 0x48494a,
  stormFill: 0.83,
  streetShadowHalfExtent: 52,
  streetShadowDistance: 150,
  streetShadowBias: -0.00025,
  streetNormalBias: 0.031,
  streetShadowRadius: [0.9, 1.6],
  starTwilight: [0.26, 0.67],
  starCloudFade: [0.43, 0.91],
  probeClouds: 0.49,
  probeDirection: [0.25, 0.86, -0.43],
  probeSigma: 0.12,
  probeBlend: [0.55, 0.94],
  fog: 0x87979c,
  stormFog: 0x686e78,
  clearDensity: 0.00046,
  nightRainDensityGain: 0.00152,
  stormDensity: 0.0015,
} as const;

export function townLighting(day: number, clouds: number, rain: number): { fill: number; sun: number; exposure: number; fogDensity: number } {
  const overcast = clouds * clouds;
  return {
    fill: lerp(NIGHT.skyFill, lerp(DAY.skyFill, DAY.stormFill, overcast), day),
    sun: lerp(NIGHT.moonIntensity * (1 - clouds * 0.5), lerp(DAY.sunIntensity, DAY.stormSunIntensity, overcast), day),
    exposure: lerp(NIGHT.exposure, DAY.exposure, day),
    fogDensity: lerp(NIGHT.fogDensity, DAY.clearDensity, day) + rain * lerp(DAY.nightRainDensityGain, DAY.stormDensity - DAY.clearDensity, day),
  };
}

const STARS = {
  edgeSoftening: 0.23,
  outerRadius: 0.48,
  unresolvedPixel: [0.24, 0.88],
  twinkleShare: 0.08,
} as const;

export const PHOTO_DAY = {
  url: 'hdr/kloofendal_overcast_puresky_2k.hdr',
  clearUrl: 'hdr/kloofendal_48d_partly_cloudy_puresky_2k.hdr',
  clearSunAzimuth: 0.5967,
  clearClouds: [0.22, 0.55],
  environmentStep: 0.1,
  skyScale: 0.55,
  environmentIntensity: 0.58,
  stormLight: 0.55,
} as const;

export interface NightSky extends Sky {
  setTownWeather(state: TownWeather): void;
}

const glslNumber = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

const SKY_VERTEX = `varying vec3 vDirection;
void main(){
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const SKY_FRAGMENT = `uniform vec3 uMoon; uniform float uTime; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uGlow; uniform vec3 uDisc; uniform float uHalo;
uniform vec3 uSun; uniform float uDay; uniform float uClouds; uniform float uTwilight; uniform float uTown;
uniform sampler2D uPhoto; uniform sampler2D uPhotoClear; uniform float uPhotoClearShare; uniform mat3 uPhotoTurn; uniform float uPhotoMix; uniform float uPhotoScale;
uniform sampler2D uNightPhoto; uniform float uNightPhotoReady; uniform float uCircuitPhotoMix; uniform float uDetailedDay; uniform float uDetailedClear;
varying vec3 vDirection;
float skyHash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float skyHash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float skyNoise(vec2 p){
  vec2 cell = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(skyHash2(cell), skyHash2(cell + vec2(1.0, 0.0)), f.x), mix(skyHash2(cell + vec2(0.0, 1.0)), skyHash2(cell + vec2(1.0, 1.0)), f.x), f.y);
}
vec2 skyPhotoUv(vec3 dir){
  return vec2(atan(dir.z, dir.x) * 0.15915494 + 0.5, asin(clamp(dir.y, -1.0, 1.0)) * 0.31830989 + 0.5);
}
vec3 decodeSkyPhoto(vec3 rgb){
  return (exp2(rgb * ${glslNumber(SKY_PHOTO.encodeStops)}) - 1.0) / ${glslNumber(SKY_PHOTO.encodeGain)};
}
vec3 sampleSkyPhoto(sampler2D image, vec2 uv){
  vec2 east = dFdx(uv), north = dFdy(uv);
  east.x = fract(east.x + 0.5) - 0.5;
  north.x = fract(north.x + 0.5) - 0.5;
  return texture2DGradEXT(image, uv, east, north).rgb;
}
void main(){
  vec3 dir = normalize(vDirection);
  float rise = clamp(dir.y, 0.0, 1.0);
  float low = max(1.0 - rise, 0.0);
  vec3 colour = mix(uZenith, uHorizon, pow(max(low, 0.0), 3.0));
  colour += uGlow * pow(max(low, 0.0), 12.0);
  vec2 drift = dir.xz / max(dir.y + 0.35, 0.05) * 1.6 + vec2(uTime * 0.004, 0.0);
  float cells = skyNoise(drift) * 0.6 + skyNoise(drift * 2.3 + 7.0) * 0.4;
  if(uTown > 0.5) cells = mix(cells, skyNoise(drift * 5.7 - 12.0), 0.13);
  float cloudFloor = mix(0.5, mix(0.67, 0.25, uClouds), uTown);
  float cloud = smoothstep(cloudFloor, cloudFloor + 0.35, cells) * smoothstep(mix(-0.02, -0.08, uTown), 0.25, dir.y);
  if(uTown > 0.5) {
    vec3 skyDay = mix(vec3(0.12, 0.34, 0.63), vec3(0.55, 0.67, 0.76), pow(max(low, 0.0), 2.2));
    float warmBand = uTwilight * pow(max(low, 0.0), 7.0) * max(0.0, dot(dir.xz, uSun.xz));
    skyDay += vec3(0.32, 0.126, 0.027) * warmBand;
    colour = mix(colour, skyDay, uDay);
    float sunAngle = acos(clamp(dot(dir, uSun), -1.0, 1.0));
    float sun = (1.0 - smoothstep(0.013, 0.022, sunAngle)) * smoothstep(-0.04, 0.02, uSun.y);
    colour += vec3(1.0, 0.78, 0.47) * (sun * 4.1 + exp(-sunAngle * 7.0) * 0.39) * uDay * (1.0 - cloud * 0.85);
  }
  vec3 grid = dir * 220.0;
  vec3 cell = floor(grid);
  float seed = skyHash3(cell);
  float starPixel = max(length(dFdx(grid)), length(dFdy(grid)));
  float starEdge = min(${STARS.outerRadius}, 0.4 + starPixel * ${STARS.edgeSoftening});
  float coverage = 1.0 - smoothstep(${STARS.unresolvedPixel.join(', ')}, starPixel);
  float star = step(0.988, seed) * (1.0 - smoothstep(0.0, starEdge, length(fract(grid) - 0.5))) * coverage;
  float twinkle = 0.75 + ${STARS.twinkleShare} * sin(uTime * (1.0 + seed * 4.0) + seed * 60.0);
  float cloudCover = mix(1.0, 1.0 - smoothstep(${DAY.starCloudFade[0]}, ${DAY.starCloudFade[1]}, uClouds), uTown);
  float darkEnoughForStars = 1.0 - smoothstep(${DAY.starTwilight.join(', ')}, uDay);
  colour += vec3(0.9, 0.95, 1.0) * star * twinkle * 4.0 * darkEnoughForStars * (1.0 - cloud) * cloudCover * smoothstep(0.03, 0.22, dir.y) * (1.0 - uTown);
  if(uTown > 0.5 && uNightPhotoReady > 0.0) {
    vec3 night = decodeSkyPhoto(sampleSkyPhoto(uNightPhoto, skyPhotoUv(dir))) * ${glslNumber(SKY_PHOTO.nightExposure)};
    float overcast = smoothstep(${SKY_PHOTO.cloudFade.join(', ')}, uClouds);
    float photoShare = (1.0 - uDay) * mix(1.0, ${glslNumber(SKY_PHOTO.overcastNightPhotoShare)}, overcast);
    colour = mix(colour, night, photoShare);
  }
  float angle = acos(clamp(dot(dir, uMoon), -1.0, 1.0));
  float moonVisible = mix(1.0, smoothstep(-0.06, 0.05, uMoon.y), uTown) * (1.0 - uDay);
  float halo = exp(-angle * 9.0);
  colour += vec3(0.75, 0.82, 1.0) * halo * uHalo * moonVisible * (1.0 - cloud * 0.5);
  vec3 silverCloud = vec3(0.66, 0.7, 0.74) * mix(1.0, 0.42, uClouds);
  colour = mix(colour, silverCloud, cloud * uDay * 0.91);
  colour += vec3(0.1, 0.11, 0.16) * cloud * (0.5 + 1.5 * exp(-angle * 3.0)) * (1.0 - uDay);
  float disc = 1.0 - smoothstep(0.03, 0.034, angle);
  float craters = 0.8 + 0.2 * skyNoise(dir.xy * 70.0 + dir.z * 31.0);
  colour += uDisc * disc * craters * moonVisible * (1.0 - cloud * 0.7);
  if(uTown > 0.5 && uPhotoMix > 0.0) {
    vec2 photoUv = skyPhotoUv(uPhotoTurn * dir);
    vec3 overcast = sampleSkyPhoto(uPhoto, photoUv);
    vec3 clear = sampleSkyPhoto(uPhotoClear, photoUv);
    if(uDetailedDay > 0.0) overcast = decodeSkyPhoto(overcast);
    if(uDetailedClear > 0.0) clear = decodeSkyPhoto(clear);
    vec3 photo = mix(overcast, clear, uPhotoClearShare) * uPhotoScale * mix(1.0, ${glslNumber(PHOTO_DAY.stormLight)}, smoothstep(0.6, 1.0, uClouds));
    colour = mix(colour, photo, uDay * uPhotoMix);
  }
  if(uCircuitPhotoMix > 0.0) {
    vec3 night = decodeSkyPhoto(sampleSkyPhoto(uNightPhoto, skyPhotoUv(dir))) * ${glslNumber(SKY_PHOTO.nightExposure)};
    vec3 citySpill = uGlow * pow(max(low, 0.0), 12.0) * ${glslNumber(CIRCUIT_PHOTO.spill)};
    float aboveHorizon = smoothstep(${CIRCUIT_PHOTO.horizon.join(', ')}, dir.y);
    vec3 backdrop = mix(uHorizon * ${glslNumber(CIRCUIT_PHOTO.spill)}, night, aboveHorizon) + citySpill;
    colour = mix(colour, backdrop, uCircuitPhotoMix);
  }
  gl_FragColor = vec4(colour, 1.0);
}`;

let nightPhoto: Promise<THREE.DataTexture | null> | undefined;
const skyPhotos = new Map<string, Promise<THREE.DataTexture | null>>();

function loadSkyPhoto(url: string): Promise<THREE.DataTexture | null> {
  const cached = skyPhotos.get(url);
  if (cached) return cached;
  const loading = new HDRLoader().loadAsync(url).then((photo) => {
    photo.mapping = THREE.EquirectangularReflectionMapping;
    photo.generateMipmaps = false;
    photo.minFilter = THREE.LinearFilter;
    photo.magFilter = THREE.LinearFilter;
    return photo;
  }).catch((error: unknown) => {
    console.warn(`Could not load the sky photo ${url}.`, error);
    skyPhotos.delete(url);
    return null;
  });
  skyPhotos.set(url, loading);
  return loading;
}

export function loadDayPhoto(): Promise<THREE.DataTexture | null> {
  return loadSkyPhoto(PHOTO_DAY.url);
}

export function loadClearPhoto(): Promise<THREE.DataTexture | null> {
  return loadSkyPhoto(PHOTO_DAY.clearUrl);
}

export function clearSkyShare(clouds: number): number {
  return 1 - smoothstep(...PHOTO_DAY.clearClouds, clouds);
}

export function photoTurn(sun: THREE.Vector3): number {
  return PHOTO_DAY.clearSunAzimuth - Math.atan2(sun.z, sun.x);
}

export function photoEnvironmentRotation(turn: number): THREE.Euler {
  return new THREE.Euler(0, turn, 0);
}

export function loadNightPhoto(): Promise<THREE.DataTexture | null> {
  nightPhoto ??= new HDRLoader().loadAsync(NIGHT.environmentUrl).then((photo) => {
    photo.mapping = THREE.EquirectangularReflectionMapping;
    warmNightPhoto(photo);
    return photo;
  }).catch((error: unknown) => {
    console.warn('Could not load the night photo.', error);
    nightPhoto = undefined;
    return null;
  });
  return nightPhoto;
}

export function createNightSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer, initiallyActive = true, lighting: 'circuit' | 'town' = 'circuit'): NightSky {
  const direction = new THREE.Vector3(...NIGHT.moonDirection).normalize();
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  const uniforms = {
    uMoon: { value: direction.clone() },
    uTime: { value: 0 },
    uZenith: { value: new THREE.Vector3(...NIGHT.zenith) },
    uHorizon: { value: new THREE.Vector3(...NIGHT.horizon) },
    uGlow: { value: new THREE.Vector3(...NIGHT.cityGlow) },
    uDisc: { value: new THREE.Vector3(...NIGHT.moonDisc) },
    uHalo: { value: NIGHT.moonHalo },
    uSun: { value: new THREE.Vector3(0, -1, 0) },
    uDay: { value: 0 },
    uClouds: { value: 0 },
    uTwilight: { value: 0 },
    uTown: { value: 0 },
    uPhoto: { value: blank as THREE.Texture },
    uPhotoClear: { value: blank as THREE.Texture },
    uNightPhoto: { value: blank as THREE.Texture },
    uNightPhotoReady: { value: 0 },
    uCircuitPhotoMix: { value: 0 },
    uDetailedDay: { value: 0 },
    uDetailedClear: { value: 0 },
    uPhotoClearShare: { value: 0 },
    uPhotoTurn: { value: new THREE.Matrix3() },
    uPhotoMix: { value: 0 },
    uPhotoScale: { value: PHOTO_DAY.skyScale as number },
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false, fog: false });
  const geometry = new THREE.SphereGeometry(1, 48, 24);
  const dome = new THREE.Mesh(geometry, material);
  dome.scale.setScalar(NIGHT.domeRadius);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  scene.add(dome);

  const skyOnly = new THREE.Scene();
  const probe = new THREE.Mesh(geometry, material);
  probe.scale.setScalar(100);
  skyOnly.add(probe);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let nightEnv: THREE.Texture | null = skyEnvironment(renderer, skyOnly, NIGHT.environmentSigma, 1, 400);
  let dayEnv: THREE.Texture | null = null;
  if (lighting === 'town') {
    const daylight = material.clone();
    daylight.uniforms.uTown = { value: 1 };
    daylight.uniforms.uDay = { value: 1 };
    daylight.uniforms.uClouds = { value: DAY.probeClouds };
    daylight.uniforms.uSun = { value: new THREE.Vector3(...DAY.probeDirection).normalize() };
    probe.material = daylight;
    dayEnv = skyEnvironment(renderer, skyOnly, DAY.probeSigma, 1, 400);
    probe.material = material;
    daylight.dispose();
  }
  let nightIntensity: number = NIGHT.environmentIntensity;
  let probeDay = 0;
  let photoDay = false;
  let dayPhotoTexture: THREE.DataTexture | null = null;
  let clearPhotoTexture: THREE.Texture | null = null;
  let photoBlend: PhotoBlendEnvironment | null = null;
  let clearShare = 0;
  let clearBlendOn = true;
  let clearRequested = false;
  let clearBackdropRequested = false;
  const backdrops: THREE.Texture[] = [];
  let turn = 0;
  const turnMatrix = new THREE.Matrix4();
  let probeClouds = 0;
  let active = initiallyActive;
  let disposed = false;
  let pmremDisposed = false;
  const background = new THREE.Color(0x000000);
  const fog = new THREE.FogExp2(NIGHT.fogColour, NIGHT.fogDensity);
  const town = lighting === 'town';
  const moon = createShadowLight(scene, {
    direction: NIGHT.moonDirection, colour: NIGHT.moonColour, intensity: NIGHT.moonIntensity,
    halfExtent: town ? DAY.streetShadowHalfExtent : NIGHT.shadowHalfExtent, distance: town ? DAY.streetShadowDistance : NIGHT.shadowDistance,
  });
  if (town) {
    moon.light.shadow.bias = DAY.streetShadowBias;
    moon.light.shadow.normalBias = DAY.streetNormalBias;
  }
  const coastalSun = { light: moon.light, direction: uniforms.uSun.value, strength: 0 };
  const fill = new THREE.HemisphereLight(NIGHT.skyFillColour, NIGHT.groundFillColour, NIGHT.skyFill);
  scene.add(fill);

  const applyEnvironment = (): void => {
    if (!active) return;
    const dayMix = dayEnv ? smoothstep(...DAY.probeBlend, probeDay) : 0;
    if (dayMix > 0 && dayEnv) {
      scene.environment = dayEnv;
      scene.environmentRotation.copy(photoEnvironmentRotation(photoDay ? turn : 0));
      const daylight = PHOTO_DAY.environmentIntensity * lerp(1, PHOTO_DAY.stormLight, probeClouds * probeClouds);
      scene.environmentIntensity = daylight * dayMix;
    } else {
      scene.environment = nightEnv;
      scene.environmentRotation.set(0, 0, 0);
      scene.environmentIntensity = nightIntensity * (dayEnv ? 1 - smoothstep(0, DAY.probeBlend[0], probeDay) : 1);
    }
  };
  const applyActive = (next: boolean): void => {
    active = next;
    dome.visible = next;
    moon.light.visible = next;
    fill.visible = next;
    if (!next) {
      scene.environmentRotation.set(0, 0, 0);
      return;
    }
    applyEnvironment();
    scene.background = background;
    scene.fog = fog;
  };
  applyActive(initiallyActive);

  void loadNightPhoto().then((photo) => {
    if (!photo) return;
    if (disposed) {
      photo.dispose();
      if (!pmremDisposed) {
        pmremDisposed = true;
        pmrem.dispose();
      }
      return;
    }
    const previous = nightEnv;
    nightEnv = pmrem.fromEquirectangular(photo).texture;
    nightIntensity = NIGHT.photoEnvironmentIntensity;
    applyEnvironment();
    previous?.dispose();
    photo.dispose();
    if (!pmremDisposed) {
      pmremDisposed = true;
      pmrem.dispose();
    }
  });
  const useClearBlend = (photo: THREE.DataTexture, clear: THREE.DataTexture): THREE.Texture => {
    clearPhotoTexture = clear;
    if (!uniforms.uDetailedClear.value) uniforms.uPhotoClear.value = clear;
    photoBlend = photoBlendEnvironment(renderer, photo, clear, PHOTO_DAY.environmentStep);
    photoBlend.setShare(clearShare);
    return photoBlend.texture;
  };
  const requestBackdrop = (url: string, image: { value: THREE.Texture }, ready: { value: number }): void => {
    void loadVisibleSkyPhoto(url).then((texture) => {
      if (!texture) return;
      if (disposed) {
        texture.dispose();
        return;
      }
      backdrops.push(texture);
      image.value = texture;
      ready.value = 1;
      if (image === uniforms.uPhoto) uniforms.uPhotoMix.value = 1;
    });
  };
  const requestClearBackdrop = (): void => {
    if (!clearBlendOn || clearBackdropRequested || disposed) return;
    clearBackdropRequested = true;
    requestBackdrop(SKY_PHOTO.clear, uniforms.uPhotoClear, uniforms.uDetailedClear);
  };
  const requestClearBlend = (): void => {
    const photo = dayPhotoTexture;
    if (clearRequested || !clearBlendOn || !photo || disposed) return;
    clearRequested = true;
    void loadClearPhoto().then((clear) => {
      clearRequested = clear !== null;
      if (!clear || disposed) return;
      const previous = dayEnv;
      dayEnv = useClearBlend(photo, clear);
      applyEnvironment();
      previous?.dispose();
    });
  };
  requestBackdrop(SKY_PHOTO.night, uniforms.uNightPhoto, uniforms.uNightPhotoReady);
  if (town) {
    requestBackdrop(SKY_PHOTO.overcast, uniforms.uPhoto, uniforms.uDetailedDay);
    requestClearBackdrop();
    void loadDayPhoto().then(async (photo) => {
      if (!photo || disposed) return;
      const clear = clearBlendOn ? await loadClearPhoto() : null;
      clearRequested = clear !== null;
      if (disposed) return;
      dayPhotoTexture = photo;
      if (!uniforms.uDetailedDay.value) uniforms.uPhoto.value = photo;
      uniforms.uPhotoMix.value = 1;
      const previous = dayEnv;
      dayEnv = clear ? useClearBlend(photo, clear) : photoEnvironment(renderer, photo);
      photoDay = true;
      applyEnvironment();
      previous?.dispose();
    });
  }
  const moonColour = new THREE.Color(NIGHT.moonColour), sunColour = new THREE.Color(DAY.sunColour);
  const dayFog = new THREE.Color(DAY.fog), nightFog = new THREE.Color(NIGHT.fogColour), stormFog = new THREE.Color(DAY.stormFog);
  const dayFill = new THREE.Color(DAY.skyColour), nightFill = new THREE.Color(NIGHT.skyFillColour);
  const dayBounce = new THREE.Color(DAY.groundBounce), stormBounce = new THREE.Color(DAY.stormGroundBounce);
  const nightBounce = new THREE.Color(NIGHT.groundFillColour), daylightBounce = new THREE.Color();
  let exposure: number = NIGHT.exposure;
  let sunElevation = 0;
  let circuitPhotoStarted: number | null = null;

  return {
    dome,
    bloomFollowsExposure: lighting === 'town',
    ...(lighting === 'town' ? { coastalSun } : { look: NIGHT.look }),
    get daylight() {
      return gradeDaylight(uniforms.uDay.value, sunElevation);
    },
    get exposure() { return exposure; },
    setTownWeather(state) {
      uniforms.uTown.value = 1;
      sunElevation = Math.sin(state.angle);
      uniforms.uSun.value.set(...TOWN_SUN);
      coastalSun.strength = coastalSunStrength(uniforms.uSun.value.y, state.clouds, state.rain);
      uniforms.uMoon.value.copy(uniforms.uSun.value).negate();
      uniforms.uDay.value = state.day;
      uniforms.uClouds.value = state.clouds;
      uniforms.uTwilight.value = state.dusk;
      probeDay = state.day;
      probeClouds = state.clouds;
      clearShare = photoBlend && clearBlendOn ? clearSkyShare(state.clouds) : 0;
      uniforms.uPhotoClearShare.value = clearShare;
      photoBlend?.setShare(clearShare);
      turn = photoTurn(uniforms.uSun.value);
      uniforms.uPhotoTurn.value.setFromMatrix4(turnMatrix.makeRotationY(-turn));
      applyEnvironment();
      moon.direction.copy(uniforms.uSun.value);
      const light = townLighting(state.day, state.clouds, state.rain);
      moon.light.intensity = light.sun;
      moon.light.color.copy(moonColour).lerp(sunColour, state.day);
      moon.light.shadow.radius = lerp(...DAY.streetShadowRadius, state.clouds * state.clouds);
      fill.intensity = light.fill;
      fill.color.copy(nightFill).lerp(dayFill, state.day);
      daylightBounce.copy(dayBounce).lerp(stormBounce, state.clouds);
      fill.groundColor.copy(nightBounce).lerp(daylightBounce, state.day);
      fog.color.copy(nightFog).lerp(dayFog, state.day).lerp(stormFog, state.rain * state.day);
      fog.density = light.fogDensity;
      exposure = light.exposure;
    },
    follow: moon.follow,
    setClearSkyBlend(enabled) {
      clearBlendOn = enabled;
      if (town) requestClearBackdrop();
      requestClearBlend();
    },
    update(camera, seconds) {
      dome.position.setFromMatrixPosition(camera.matrixWorld);
      uniforms.uTime.value = seconds;
      if (!town && uniforms.uNightPhotoReady.value && uniforms.uCircuitPhotoMix.value < 1) {
        circuitPhotoStarted ??= seconds;
        uniforms.uCircuitPhotoMix.value = circuitPhotoMix(circuitPhotoStarted, seconds);
      }
    },
    setShadowMapSize: moon.setMapSize,
    setShelter() {
      return;
    },
    setActive(next) {
      applyActive(next);
    },
    dispose() {
      disposed = true;
      scene.remove(dome, moon.light, moon.light.target, fill);
      if (scene.environment === nightEnv || scene.environment === dayEnv) scene.environment = null;
      scene.environmentRotation.set(0, 0, 0);
      nightEnv?.dispose();
      if (photoBlend) photoBlend.dispose();
      else dayEnv?.dispose();
      photoBlend = null;
      nightEnv = dayEnv = null;
      clearPhotoTexture?.dispose();
      clearPhotoTexture = null;
      dayPhotoTexture?.dispose();
      dayPhotoTexture = null;
      for (const texture of backdrops) texture.dispose();
      blank.dispose();
      if (!pmremDisposed) {
        pmremDisposed = true;
        pmrem.dispose();
      }
      moon.light.shadow.map?.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
