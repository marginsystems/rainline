import * as THREE from 'three';
import { changeDirectLights } from '../render/direct-lights.ts';
import { sendUvOnce } from '../render/lean-vertices.ts';
import { CAR_SHADE_DECLARE, COAT_SHADE } from './car-shade.ts';
import type { WearKind } from './rival-damage.ts';

export const COAT = {
  mirror: 0.04,
  day: { face: 1.1, paint: { face: 0.7, graze: 1.67 }, most: 0.3 },
  dark: { lamp: 0.46, shine: 0.55, side: 0.66, top: 0.72, facing: [-0.3, 0.8], mirror: 0.68, aloft: 0.79 },
  mirrored: { pivot: 0.31, power: 1.35, least: 0.5, most: 2.4, skimmed: { least: 0.6, most: 2, facing: [0.2, 0.85] }, brightest: 1.6, zenith: { rise: [0.2, 0.8], share: 0.85 }, pale: 0.5, warm: [0.2, 0.8], tinted: 0.9, sheen: 0.45, reach: 1.36, crisp: 0.45 },
  skyline: { soft: 0.03, ground: { near: 0.55, far: 1.1, fall: 0.5 }, sky: { brink: 1.8, rise: 0.32 }, night: 0.4 },
  broad: 0.25,
  aloft: { most: 3, full: 1.5, dark: 0.7, under: [-0.75, 0.3], mirror: 0.65, below: [-0.25, 0.06], bounce: 0.6 },
  calm: { rough: { day: 0.06, night: 0.36 }, lean: 0.35, share: 0.75 },
  bounce: { gain: 0.05, floor: 3, facing: [0.6, 0.4], cave: 0.5, high: 0.4, rise: [0.16, 0.55], low: 0.5 },
  cast: { half: [0.95, 2.1], tall: 1.05, soft: 0.35, slope: 0.06, lowest: 0.2, level: 0.05, dark: 0.3 },
  baseGraze: { open: 0.8, lacquered: 0.08 },
  gloss: { face: 0.04, graze: 0.62, blaze: 0, spill: 1 },
  blaze: [1.4, 3],
  lamp: { from: [0.46, 0.8, -1.98], to: [0.88, 0.8, -1.8], colour: [1, 0.05, 0.022], strength: 0.05, soft: 0.012 },
  brakeGain: 2.6,
  dayShare: 0.25,
  street: {
    height: 6.2, rows: [[4.6, 0, 1], [11.2, 0.5, 0.75]], spacing: 26, pitch: 13, colour: [1, 0.76, 0.5], rise: [0.015, 0.09], pixel: 0.8, soft: 1.1, farthest: 60,
    line: { width: 0.24, reach: 3.4, strength: 10 }, halo: { width: 1.1, reach: 4.6, strength: 0.9 }, ceiling: 0.85, wet: { share: 0.08, rough: 0.5 },
  },
  shops: { side: 11, height: [0.5, 3.2], soft: 0.35, pitch: 6.5, half: 2.35, colour: [1, 0.84, 0.6], strength: 1.5, uneven: 0.35, seen: [0.012, 0.09], nearest: 0.05 },
  wet: { tint: [1, 0.86, 0.7], share: 0.032, matte: 0.01, under: 0.5, pool: { at: -3.5, size: [1.35, 1.5], strength: 0.09, braked: 1.6 } },
  lift: { below: 0.055, tint: [1, 1, 0.45] },
  road: { tint: [1, 0.94, 0.86], share: 0.05, matte: 0.35, seen: 0.34, shadow: [0.95, 2.1], edge: [-0.15, 0.75], spread: 1.6, slope: 0.15, sag: 0.6, cave: [0.08, 0.6] },
  tucked: { ahead: [-0.1, 0.2], flat: [0.8, 0.97], raised: [0.4, 0.7], open: [0, 0.35] },
} as const;

export const TUCK = { behind: 1, under: 2 } as const;

const { street, shops, wet, mirrored, cast, bounce, skyline, broad, aloft, calm, dark } = COAT;
const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const list = (values: readonly number[]): string => values.map(glsl).join(', ');
const vec3 = (value: readonly number[]): string => `vec3(${value.map(glsl).join(', ')})`;

export interface CoatUniforms {
  readonly uCarNight: THREE.IUniform<number>;
  readonly uCarBrake: THREE.IUniform<number>;
  readonly uCarTravel: THREE.IUniform<number>;
  readonly uCarAloft: THREE.IUniform<number>;
  readonly uCarLampFrom: THREE.IUniform<THREE.Vector3>;
  readonly uCarLampTo: THREE.IUniform<THREE.Vector3>;
  readonly uCarGloss: THREE.IUniform<THREE.Vector4>;
}

export interface Gloss {
  readonly face: number;
  readonly graze: number;
  readonly blaze: number;
  readonly spill: number;
}

export interface LampLine {
  readonly from: readonly [number, number, number];
  readonly to: readonly [number, number, number];
}

export const createCoatUniforms = ({ from, to }: LampLine = COAT.lamp, { face, graze, blaze, spill }: Gloss = COAT.gloss): CoatUniforms => ({
  uCarNight: { value: 0 }, uCarBrake: { value: 0 }, uCarTravel: { value: 0 }, uCarAloft: { value: 0 }, uCarLampFrom: { value: new THREE.Vector3(...from) }, uCarLampTo: { value: new THREE.Vector3(...to) },
  uCarGloss: { value: new THREE.Vector4(face, graze, blaze, spill) },
});

const VERTEX_DECLARE = `
attribute vec3 aRest;
attribute float _ao;
varying vec3 vRest;
varying vec3 vRestNormal;
varying vec3 vRestView;
varying vec3 vAhead;
varying float vShade;`;

const VERTEX_BODY = `
vRest = aRest;
vRestNormal = normal;
vShade = _ao;
vRestView = (cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz) * mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz));
vAhead = normalize(mat3(modelMatrix)[2]);`;

const FRAGMENT_DECLARE = `${CAR_SHADE_DECLARE}
varying vec3 vRest;
varying vec3 vRestNormal;
varying vec3 vRestView;
varying vec3 vAhead;
varying float vShade;
uniform float uCarNight;
uniform float uCarBrake;
uniform float uCarTravel;
uniform float uCarAloft;
uniform vec3 uCarLampFrom;
uniform vec3 uCarLampTo;
uniform vec4 uCarGloss;
float coatDull = 0.0;
float coatClear = 0.0;
float coatHue = 0.0;
float coatLift = 0.0;
float coatWorld = 0.0;
float coatFlake = 0.0;
float coatCandy = 0.0;
float coatBounce = 0.0;
vec2 groundReach(vec3 p, vec3 way, float slope){ return p.xz + way.xz * ((max(p.y, 0.0) + uCarAloft) / max(-way.y, slope)); }
float skyline(float up, float over){
  float ground = mix(${glsl(skyline.ground.far)}, ${glsl(skyline.ground.near)}, smoothstep(0.0, ${glsl(skyline.ground.fall)}, -up)), sky = mix(${glsl(skyline.sky.brink)}, 1.0, smoothstep(0.0, ${glsl(skyline.sky.rise)}, up));
  return mix(ground, sky, over);
}
vec3 placeLift(vec3 light){
  float bright = dot(light, vec3(0.2126, 0.7152, 0.0722)) / ${glsl(COAT.lift.below)};
  return 1.0 + ${vec3(COAT.lift.tint)} * coatLift * uCarNight / (1.0 + bright * bright);
}
vec3 lampSpill(vec3 p, vec3 way){
  vec3 here = vec3(abs(p.x), p.yz), facing = vec3(way.x * sign(p.x), way.yz);
  vec3 along = uCarLampTo - uCarLampFrom;
  vec3 gap = uCarLampFrom + along * clamp(dot(here - uCarLampFrom, along) / dot(along, along), 0.0, 1.0) - here;
  float reach = dot(gap, gap);
  float share = max(dot(facing, gap) / sqrt(reach + 0.0001) * 0.8 + 0.2, 0.0);
  return ${vec3(COAT.lamp.colour)} * ${glsl(COAT.lamp.strength)} * uCarGloss.w * share / (reach + ${glsl(COAT.lamp.soft)}) * (1.0 + uCarBrake * ${glsl(COAT.brakeGain)}) * mix(${glsl(COAT.dayShare)}, 1.0, uCarNight);
}
float lampRow(vec2 hit, vec2 wide, float side, float phase){
  vec2 off = vec2(abs(hit.x) - side, (fract((hit.y + uCarTravel) / ${glsl(street.pitch)} + phase) - 0.5) * ${glsl(street.pitch)}) / wide;
  return exp(-dot(off, off));
}
vec2 streetLamps(vec3 p, vec3 bounce, float rough){
  float down = step(bounce.y, 0.0), rise = abs(bounce.y), far = (${glsl(street.height)} + (p.y + uCarAloft) * (2.0 * down - 1.0)) / max(rise, ${glsl(street.rise[0])});
  vec2 hit = p.xz + bounce.xz * far, dull = vec2(max(rough, ${glsl(street.wet.rough)} * down)), soft = dull * dull * far * ${glsl(street.soft)} + min(fwidth(hit), vec2(${glsl(street.farthest)})) * ${glsl(street.pixel)};
  vec2 slim = vec2(${glsl(street.line.width)}, ${glsl(street.line.reach)}), wide = sqrt(slim * slim + soft * soft), halo = vec2(${glsl(street.halo.width)}, ${glsl(street.halo.reach)});
  float line = ${street.rows.map(([side, phase, share]) => `${glsl(share)} * lampRow(hit, wide, ${glsl(side)}, ${glsl(phase)})`).join(' + ')};
  return vec2(${glsl(street.line.strength)} * sqrt(slim.x * slim.y / (wide.x * wide.y)) * line, ${glsl(street.halo.strength)} * lampRow(hit, halo, ${glsl(street.rows[0][0])}, ${glsl(street.rows[0][1])})) * smoothstep(${list(street.rise)}, rise) * mix(1.0, ${glsl(street.wet.share)}, down);
}
float shopWindows(vec3 p, vec3 bounce){
  vec2 hit = p.yz + bounce.yz * ((${glsl(shops.side)} - p.x * sign(bounce.x)) / max(abs(bounce.x), ${glsl(shops.nearest)}));
  vec2 soft = min(fwidth(hit), vec2(${glsl(street.farthest)})) * ${glsl(street.pixel)} + ${glsl(shops.soft)};
  float place = (hit.y + uCarTravel) / ${glsl(shops.pitch)}, off = abs(fract(place) - 0.5) * ${glsl(shops.pitch)};
  float pane = mix(1.0 - smoothstep(${glsl(shops.half)} - soft.y, ${glsl(shops.half)} + soft.y, off), ${glsl(Number((2 * shops.half / shops.pitch).toFixed(3)))}, smoothstep(${glsl(shops.half / 2)}, ${glsl(shops.half * 2)}, soft.y));
  float tall = smoothstep(${glsl(shops.height[0])} - soft.x, ${glsl(shops.height[0])} + soft.x, hit.x) * (1.0 - smoothstep(${glsl(shops.height[1])} - soft.x, ${glsl(shops.height[1])} + soft.x, hit.x));
  return ${glsl(shops.strength)} * pane * tall * (1.0 - ${glsl(shops.uneven)} * (0.5 - 0.5 * cos(floor(place) * 1.5707963)));
}
vec3 wetRoad(vec3 p, vec3 way){
  vec2 pool = (groundReach(p, way, ${glsl(COAT.road.slope)}) - vec2(0.0, ${glsl(wet.pool.at)})) / vec2(${list(wet.pool.size)});
  return ${vec3(wet.tint)} * ${glsl(wet.share)} + ${vec3(COAT.lamp.colour)} * ${glsl(wet.pool.strength)} * (1.0 + uCarBrake * ${glsl(wet.pool.braked)}) * exp(-dot(pool, pool));
}
float tuckedFloor(float from, float to){ return smoothstep(from, to, normalize(vRestNormal).y); }
float tuckedLight(vec3 way, float under){
  float ahead = dot(way, mat3(viewMatrix) * vAhead), open = smoothstep(${COAT.tucked.open.map(glsl).join(', ')}, -ahead - dot(way, viewMatrix[1].xyz));
  return (1.0 - smoothstep(${COAT.tucked.ahead.map(glsl).join(', ')}, ahead)) * mix(1.0, open, under);
}
float sunlitRoad(vec3 p, vec3 way){
  vec2 beyond = abs(groundReach(p, way, ${glsl(COAT.road.slope)})) - vec2(${COAT.road.shadow.map(glsl).join(', ')});
  return clamp(0.5 - way.y * ${glsl(COAT.road.spread)}, 0.0, 1.0) * smoothstep(${COAT.road.edge.map(glsl).join(', ')}, max(beyond.x, beyond.y));
}
float dayCast(vec3 p, vec3 way, vec3 sun){
  vec3 world = normalize((vec4(sun, 0.0) * viewMatrix).xyz), side = normalize(vec3(vAhead.z + 0.00001, 0.0, -vAhead.x));
  vec2 fall = vec2(dot(world, side), dot(world, vAhead)) * (-(${glsl(cast.tall)} + uCarAloft) / max(world.y, ${glsl(cast.lowest)})), hit = groundReach(p, way, ${glsl(cast.slope)});
  vec2 beyond = abs(hit - fall * clamp(dot(hit, fall) / max(dot(fall, fall), 0.0001), 0.0, 1.0)) - vec2(${list(cast.half)});
  return mix(${glsl(cast.dark)}, 1.0, mix(smoothstep(-${glsl(cast.soft)}, ${glsl(cast.soft)}, max(beyond.x, beyond.y)), 1.0, smoothstep(-${glsl(cast.level)}, ${glsl(cast.level)}, way.y)));
}
float dayMirror(vec3 light, vec3 way, float facing, float lit){
  float bright = max(dot(light, vec3(0.2126, 0.7152, 0.0722)), 0.0001);
  float turned = smoothstep(${list(mirrored.skimmed.facing)}, facing);
  float gain = min(clamp(pow(max(bright / ${glsl(mirrored.pivot)}, 0.0), ${glsl(mirrored.power)}), mix(${glsl(mirrored.skimmed.least)}, ${glsl(mirrored.least)}, turned), mix(${glsl(mirrored.skimmed.most)}, ${glsl(mirrored.most)}, turned)), max(${glsl(mirrored.brightest)} / bright, 1.0));
  return mix(1.0, gain * lit * mix(1.0, ${glsl(mirrored.zenith.share)}, smoothstep(${list(mirrored.zenith.rise)}, way.y)), coatWorld);
}`;

function swap(source: string, target: string, next: string): string {
  if (!source.includes(target)) throw new Error(`the car shader has no ${target}`);
  return source.replace(target, next);
}

export type Tucked = 'behind' | 'under' | 'either';

const RAISED = `tuckedFloor( ${list(COAT.tucked.raised)} )`, FLAT = `1.0 - tuckedFloor(${list(COAT.tucked.flat)})`;
const TUCKS: Readonly<Record<Tucked, { readonly sun: string; readonly lamp: string | null; readonly before: string; readonly sky: string }>> = {
  behind: { sun: 'directLight.color *= tuckedLight( directLight.direction, 0.0 );', lamp: null, before: '', sky: '' },
  under: { sun: `directLight.color *= tuckedLight( directLight.direction, ${RAISED} );`, lamp: `directLight.color *= tuckedLight( directLight.direction, ${RAISED} );`, before: '', sky: ` * (${FLAT})` },
  either: {
    sun: `if ( uSuit.z > ${glsl(TUCK.behind / 2)} ) directLight.color *= tuckedLight( directLight.direction, uSuit.z > ${glsl(TUCK.behind + 0.5)} ? ${RAISED} : 0.0 );`,
    lamp: `if ( uSuit.z > ${glsl(TUCK.behind + 0.5)} ) directLight.color *= tuckedLight( directLight.direction, ${RAISED} );`,
    before: `float bodyOpen = uSuit.z > ${glsl(TUCK.behind + 0.5)} ? ${FLAT} : 1.0;\n`,
    sky: ' * bodyOpen',
  },
};

export const tuckedLights = (chunk: string, tucked: Tucked): string => changeDirectLights(chunk, TUCKS[tucked]);

export function coatLights(chunk: string, tucked?: Tucked): string {
  const { before, sky } = tucked ? TUCKS[tucked] : { before: '', sky: '' };
  return `${before}${swap(chunk, 'geometryClearcoatNormal, material.clearcoatRoughness )', `geometryClearcoatNormal, max( ${glsl(COAT.mirror)}, geometryRoughness ) + coatDull )`)}
float bodyFacing = max(dot(geometryNormal, geometryViewDir), 0.0);
float bodySheen = clamp(pow(max(bodyFacing + coatShade, 0.0), exp2(-16.0 * material.roughness - 1.0)) - 1.0 + coatShade, 0.0, 1.0);
vec3 bodyWay = normalize(vRestNormal), bodyMirror = reflect(-normalize(vRestView), bodyWay);
float bodyUp = dot(reflect(-geometryViewDir, nonPerturbedNormal), viewMatrix[1].xyz), bodyBrink = ${glsl(skyline.soft)} + fwidth(bodyUp), bodyOver = smoothstep(-bodyBrink, bodyBrink, bodyUp), bodyLine = skyline(bodyUp, bodyOver), bodyAir = smoothstep(0.0, ${glsl(aloft.full)}, uCarAloft);
float bodyUnder = 1.0 - bodyAir * ${glsl(aloft.dark)} * (1.0 - smoothstep(${list(aloft.under)}, dot(nonPerturbedNormal, viewMatrix[1].xyz))), bodyDeep = 1.0 - bodyAir * ${glsl(aloft.mirror)} * (1.0 - smoothstep(${list(aloft.below)}, bodyUp));
vec3 bodyBroad = vec3(0.0);
#if defined( RE_IndirectSpecular ) && defined( USE_CLEARCOAT )
  bodyBroad = clearcoatRadiance;
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular ) && defined( USE_CLEARCOAT )
  if (coatFlake > 0.0) {
    vec3 bodyAcross = normalize(reflect(-geometryViewDir, nonPerturbedNormal) + viewMatrix[1].xyz * mix(-${glsl(calm.lean)}, ${glsl(calm.lean)}, bodyOver) * (1.0 - coatWorld));
    bodyBroad = getIBLRadiance( bodyAcross, bodyAcross, mix(${glsl(calm.rough.night)}, ${glsl(calm.rough.day)}, coatWorld) );
    clearcoatRadiance = mix(clearcoatRadiance, bodyBroad, ${glsl(calm.share)} * (1.0 - coatWorld));
  }
#endif
float bodyHigh = mix(1.0, ${glsl(dark.aloft)}, bodyAir), bodyDim = mix(1.0, mix(${glsl(dark.side)}, ${glsl(dark.top)}, smoothstep(${list(dark.facing)}, dot(nonPerturbedNormal, viewMatrix[1].xyz))) * bodyHigh, uCarNight);
bodyDeep *= mix(1.0, ${glsl(dark.mirror)}, uCarNight);
reflectedLight.directDiffuse *= mix(1.0, ${glsl(dark.lamp)} * bodyHigh, uCarNight);
reflectedLight.directSpecular *= mix(1.0, ${glsl(dark.shine)}, uCarNight);
vec3 bodyLamps = vec3(0.0), bodyGlow = vec3(0.0), bodyRoad = vec3(0.0), bodyLeast = vec3(0.0), bodyWet = vec3(0.0);
#if NUM_DIR_LIGHTS > 0
  bodyRoad = ${vec3(COAT.road.tint)} * ${glsl(COAT.road.share)} * (1.0 - uCarNight) * smoothstep(${COAT.road.cave.map(glsl).join(', ')}, coatShade) * dot(directionalLights[0].color, vec3(0.2126, 0.7152, 0.0722));
  bodyLeast = ${vec3(COAT.road.tint)} * ${glsl(COAT.road.share * bounce.floor)} * coatBounce * mix(${glsl(bounce.cave)}, 1.0, smoothstep(${list(COAT.road.cave)}, coatShade)) * dot(directionalLights[0].color, vec3(0.2126, 0.7152, 0.0722)) * clamp(dot(viewMatrix[1].xyz, directionalLights[0].direction) / ${glsl(bounce.high)}, 0.0, 1.0) * (1.0 - bodyAir * ${glsl(aloft.bounce)});
  ${COAT_SHADE}
  #if defined( RE_IndirectSpecular ) && defined( USE_CLEARCOAT )
    if (coatWorld > 0.0) {
      float bodyCast = dayCast(vRest, bodyMirror, directionalLights[0].direction) * bodyLine;
      clearcoatRadiance *= dayMirror(clearcoatRadiance, bodyMirror, bodyFacing, bodyCast);
      bodyBroad *= dayMirror(bodyBroad, bodyMirror, bodyFacing, bodyCast);
    }
    if (coatFlake > 0.0) {
      float bodyDusk = mix(1.0, bodyLine, ${glsl(skyline.night)} * (1.0 - coatWorld));
      clearcoatRadiance *= bodyDusk;
      bodyBroad *= bodyDusk;
    }
  #endif
#endif
if (uCarNight > 0.0) {
  float bodyRough = material.roughness, bodyShine = 1.0;
  vec3 bodySeen = vec3(0.0);
  #if defined( RE_IndirectSpecular )
    bodySeen = radiance;
  #endif
  #ifdef USE_CLEARCOAT
    float bodyRim = 1.0 - bodyFacing;
    bodyRough = material.clearcoatRoughness;
    bodyShine = mix(uCarGloss.x, uCarGloss.y, bodyRim * bodyRim * bodyRim * bodyRim * bodyRim);
    #if defined( RE_IndirectSpecular )
      bodySeen = clearcoatRadiance;
    #endif
  #endif
  vec2 bodyStreet = streetLamps(vRest, bodyMirror, bodyRough) * (1.0 - bodyAir);
  float bodyTube = bodyStreet.x / (1.0 + bodyStreet.x * bodyShine / ${glsl(street.ceiling)});
  bodyGlow = ${vec3(street.colour)} * bodyStreet.y * uCarNight * coatShade;
  bodyLamps = bodyGlow + (${vec3(street.colour)} * bodyTube + ${vec3(shops.colour)} * (1.0 - bodyAir) * shopWindows(vRest, bodyMirror) * smoothstep(${list(shops.seen)}, dot(bodySeen, vec3(0.2126, 0.7152, 0.0722)))) * uCarNight * coatShade;
  bodyWet = wetRoad(vRest, bodyMirror) * mix(${glsl(wet.under)}, 1.0, sunlitRoad(vRest, bodyMirror)) * clamp(0.5 - bodyMirror.y * ${glsl(COAT.road.spread)}, 0.0, 1.0) * uCarNight * smoothstep(${list(COAT.road.cave)}, coatShade);
}
#ifndef USE_CLEARCOAT
  bodyGlow = bodyLamps;
#endif
#if defined( RE_IndirectDiffuse )
  irradiance *= coatShade;
  iblIrradiance *= coatShade;
  irradiance += ${vec3(wet.tint)} * ${glsl(wet.matte)} * PI * (0.5 - 0.5 * bodyWay.y) * uCarNight * smoothstep(${list(COAT.road.cave)}, coatShade);
  irradiance += max(bodyRoad * PI * ${glsl(COAT.road.matte)} * (0.5 - 0.5 * bodyWay.y) * sunlitRoad(vRest, normalize(bodyWay - vec3(0.0, ${glsl(COAT.road.sag)}, 0.0))) - irradiance - iblIrradiance, vec3(0.0));
  vec3 bodyLift = placeLift((irradiance + iblIrradiance) * RECIPROCAL_PI);
  irradiance *= bodyLift;
  iblIrradiance *= bodyLift;
  irradiance *= 1.0 + coatBounce * ${glsl(bounce.gain)};
  iblIrradiance *= 1.0 + coatBounce * ${glsl(bounce.gain)};
  irradiance += max(bodyLeast * (${glsl(bounce.facing[0])} - ${glsl(bounce.facing[1])} * bodyWay.y) - irradiance - iblIrradiance, vec3(0.0));
  irradiance *= bodyUnder * bodyDim;
  iblIrradiance *= bodyUnder * bodyDim;
#endif
bodyRoad *= sunlitRoad(vRest, bodyMirror) * ${glsl(COAT.road.seen)};
bodyRoad += bodyWet;
bodyRoad *= 1.0 - bodyAir;
#if defined( RE_IndirectSpecular )
  #if defined( RE_IndirectDiffuse )
    radiance = mix(radiance, (irradiance + iblIrradiance) * RECIPROCAL_PI, coatFlake * ${glsl(broad)} * (1.0 - coatWorld));
  #endif
  #ifdef USE_CLEARCOAT
    radiance = mix(radiance, bodyBroad, mix(coatClear, coatCandy * ${glsl(mirrored.crisp)}, coatWorld));
    radiance /= 1.0 + coatFlake * coatWorld * dot(radiance, vec3(0.2126, 0.7152, 0.0722)) * max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) / ${glsl(mirrored.reach)};
  #endif
  radiance *= placeLift(radiance);
  radiance = max(radiance * bodySheen * bodyDeep + bodyGlow, bodyRoad)${sky};
  #ifdef USE_CLEARCOAT
    clearcoatRadiance *= 1.0 + uCarGloss.z * smoothstep(${COAT.blaze.map(glsl).join(', ')}, dot(clearcoatRadiance, vec3(0.2126, 0.7152, 0.0722)));
    clearcoatRadiance = max(clearcoatRadiance * bodySheen * bodyDeep + bodyLamps, bodyRoad)${sky};
    float bodyMost = max(max(diffuseColor.r, diffuseColor.g), max(diffuseColor.b, 0.0001)), bodyPale = 1.0 - bodyFacing;
    clearcoatRadiance *= mix(vec3(1.0), pow(max(diffuseColor.rgb / bodyMost, 0.0), vec3(mix(1.0, ${glsl(mirrored.sheen)}, coatWorld))), mix(coatHue, ${glsl(mirrored.tinted)} * smoothstep(${list(mirrored.warm)}, (diffuseColor.r - diffuseColor.b) / bodyMost) * (1.0 - ${glsl(mirrored.pale)} * bodyPale * bodyPale * bodyPale), coatWorld));
  #endif
#endif`;
}

export const SPILL = 'totalEmissiveRadiance += diffuseColor.rgb * lampSpill(vRest, normalize(vRestNormal)) * coatShade;';

export function coatVertex(source: string, vertex: Dressing['vertex'] = { declare: '', body: '' }): string {
  return swap(swap(source, '#include <common>', `#include <common>\n${VERTEX_DECLARE}\n${vertex.declare}`), '#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_BODY}\n${vertex.body}`);
}

export function coatFragment(source: string, { declare, surface, spill, tucked, settled, finish }: Dressing): string {
  let next = swap(source, '#include <common>', `#include <common>\n${FRAGMENT_DECLARE}\n${declare}`);
  next = swap(next, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nfloat coatShade = vShade;\n${surface}${spill ? `\n${SPILL}` : ''}`);
  next = swap(next, '#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.specularF90 *= mix(${glsl(COAT.baseGraze.open)}, ${glsl(COAT.baseGraze.lacquered)}, material.clearcoat);
  material.clearcoatF0 = vec3(min(uCarGloss.x * mix(mix(${glsl(COAT.day.face)}, ${glsl(COAT.day.paint.face)}, coatWorld), 1.0, uCarNight), ${glsl(COAT.day.most)}));
  material.clearcoatF90 = min(uCarGloss.y * mix(1.0, ${glsl(COAT.day.paint.graze)}, coatWorld), 1.0);
#else
  material.specularF90 *= ${glsl(COAT.baseGraze.open)};
#endif${settled ?? ''}`);
  if (finish) next = swap(next, '#include <opaque_fragment>', `#include <opaque_fragment>\n${finish}`);
  if (tucked) next = swap(next, '#include <lights_fragment_begin>', tuckedLights(THREE.ShaderChunk.lights_fragment_begin, tucked));
  return swap(next, '#include <lights_fragment_maps>', coatLights(THREE.ShaderChunk.lights_fragment_maps, tucked));
}

export interface Dressing {
  readonly key: string;
  readonly declare: string;
  readonly surface: string;
  readonly uniforms: Readonly<Record<string, THREE.IUniform>>;
  readonly spill: boolean;
  readonly tucked?: Tucked;
  readonly settled?: string;
  readonly finish?: string;
  readonly vertex?: { readonly declare: string; readonly body: string };
  readonly parts?: readonly string[];
  readonly wears?: readonly WearKind[];
  readonly dark?: number;
  readonly bounce?: number;
}

export const withPart = ({ parts }: Dressing, part: string): Pick<Dressing, 'parts'> => (parts ? { parts: [...parts, part] } : {});

export const BARE: Dressing = { key: 'bare', declare: '', surface: '', uniforms: {}, spill: true, parts: [] };

export interface Metal {
  readonly clear: number;
  readonly hue: number;
  readonly lift: number;
}

export const metallic = (base: Dressing, { clear, hue, lift }: Metal): Dressing => ({
  ...base,
  ...withPart(base, 'metal'),
  key: `${base.key}-metal-${clear}-${hue}-${lift}`,
  surface: `${base.surface}\ncoatClear = ${glsl(clear)};\ncoatHue = ${glsl(hue)};\ncoatLift = ${glsl(lift)};`,
});

export const bounceLine = (share: string, spins = false): string => `coatBounce = ${share} * (1.0 - uCarNight)${spins ? '' : ` * mix(${glsl(bounce.low)}, 1.0, smoothstep(${list(bounce.rise)}, vRest.y))`};`;

export const SPINNING = 'spinning';

export const bounced = (base: Dressing, share: number, spins = false): Dressing => ({
  ...base,
  ...(spins ? withPart(base, SPINNING) : {}),
  bounce: share,
  key: `${base.key}-bounced-${share}${spins ? '-spinning' : ''}`,
  surface: `${base.surface}\n${bounceLine(glsl(share), spins)}`,
});

export function coat(material: THREE.MeshStandardMaterial, shared: CoatUniforms, dressing: Dressing): void {
  const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    Object.assign(shader.uniforms, shared, dressing.uniforms);
    shader.vertexShader = coatVertex(shader.vertexShader, dressing.vertex);
    shader.fragmentShader = coatFragment(shader.fragmentShader, dressing);
  };
  material.customProgramCacheKey = () => `${key()}|coat-${dressing.key}`;
  sendUvOnce(material);
}

export function restBody(body: THREE.Object3D): THREE.MeshStandardMaterial[] {
  const found = new Set<THREE.MeshStandardMaterial>(), rests = new Map<THREE.BufferAttribute, THREE.BufferAttribute>();
  body.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const geometry: THREE.BufferGeometry = child.geometry, position = geometry.getAttribute('position');
    if (!(position instanceof THREE.BufferAttribute)) return;
    const rest = rests.get(position) ?? position.clone();
    rests.set(position, rest);
    geometry.setAttribute('aRest', rest);
    if (!geometry.hasAttribute('_ao')) geometry.setAttribute('_ao', new THREE.BufferAttribute(new Uint8Array(position.count).fill(255), 1, true));
    for (const material of [child.material].flat()) if (material instanceof THREE.MeshStandardMaterial) found.add(material);
  });
  return [...found];
}
