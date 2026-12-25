import { smoothstep } from '../../../sim/math.ts';
import { hazeAt } from './finish.ts';
import { glslNumber as number, glslVector as vector } from './glsl.ts';
import { RISE, TAKES } from './rise-plan.ts';
import { handOver, MIRAGE_SKY } from './sky.ts';
import type { Triple } from './solid.ts';
import { TURN_GLSL, TURNING } from './turning.ts';

export const DUST_SKIN = {
  sheet: { cells: 4, inside: 0.985, rim: [0.97, 0.72] },
  boxes: [[-0.72, -0.83, 0.87, 0.85], [-0.93, -0.85, 0.83, 0.6], [-0.86, -0.74, 0.95, 0.89], [-0.74, -0.6, 0.84, 0.87], [-0.66, -0.9, 0.83, 0.84], [-0.77, -0.9, 0.58, 0.79], [-0.73, -0.92, 0.9, 0.69], [-0.9, -0.74, 0.87, 0.47], [-0.87, -0.72, 0.8, 0.85], [-0.91, -0.9, 0.8, 0.72], [-0.91, -0.91, 0.61, 0.83], [-0.85, -0.53, 0.86, 0.58], [-0.91, -0.66, 0.89, 0.8], [-0.9, -0.81, 0.65, 0.88], [-0.86, -0.72, 0.91, 0.78], [-0.76, -0.4, 0.87, 0.75]],
  turn: 0.045,
  open: [0.18, 0.5],
  close: 0.28,
  near: [14, 40],
  pull: 0.3,
  least: 0.5,
  cut: 0.004,
  flat: { tall: 0.68, sinks: 0.16 },
  foot: [-0.24, 0.08],
  streaks: { along: [0.0125, 0.0165], up: 0.06, leans: 0.006, blows: 0.035, warp: 0.05, threads: 0.35 },
  tear: { eats: [0.3, 0.64], open: 1.25, whole: 1.1, most: 0.88 },
  body: { curve: 0.8, gaps: [0.3, 1.2] },
  stands: { from: [4, 6], fall: [7.5, 14] },
  lift: 0.18,
  bulk: { over: [-0.8, 0.6], per: 0.03, least: 0.5 },
  shut: { middle: 0.5, lean: 0.6, side: 1.5, back: 1.4 },
  relief: { slope: 0.8, least: 0.45, crease: [0.8, 1.1], calm: [0.6, 0.5] },
  scatter: { curve: 5, more: 1.1, gain: 1.4 },
  albedo: { low: [0.5, 0.465, 0.425], high: [0.74, 0.715, 0.685], over: [1, 20] },
  hours: { sun: [0.86, 0.54, 0.29], glow: [0.235, 0.205, 0.188], glowGone: [0.36, 0.8], day: [0.105, 0.11, 0.124], night: [0.034, 0.04, 0.05], lamps: [0.075, 0.056, 0.037], lampsOver: [0.36, 0.9] },
  haze: { share: [0.5, 0.4], bright: 1 },
  lamp: { fall: 13, over: [0.4, 1.5] },
  sky: { least: 0.38, lean: 0.35, crease: 0.5 },
  low: { over: [0.5, 9], key: 0.42, sky: 0.72 },
  cloth: {
    strand: [0.5, 0.034], finer: [2.7, 2.4], share: 0.4, cover: [0.3, 0.74], frayed: [0.5, 1, 0.8], ends: [0.3, 1], uneven: 0.8, loose: 7, thins: 1.35, wider: 0.35, outward: 0.07, sill: [0, 5], key: [0.62, 0.16], sky: 0.8, high: 60, melts: [0.3, 0.7],
  },
  earth: { soil: [0.17, 0.142, 0.115], stone: [0.42, 0.405, 0.385], stones: 0.42, broken: 0.35, grain: 1.7 },
} as const;

const span = ([from, to]: readonly [number, number]): string => `${number(from)}, ${number(to)}`;
const { albedo, body, bulk, cloth, earth, flat, haze, hours, lamp: LAMP, low, relief, scatter, sheet, shut, sky, stands, streaks, tear } = DUST_SKIN;

export interface DustLight {
  readonly key: Triple;
  readonly air: Triple;
  readonly lamp: Triple;
}

export function dustLightAt(night: number): DustLight {
  const sun = night < MIRAGE_SKY.nightTurn ? handOver(night) : 0, glow = 1 - smoothstep(...hours.glowGone, night), day = (1 - night) ** 2, lamp = smoothstep(...hours.lampsOver, night);
  const each = (light: (part: 0 | 1 | 2) => number): Triple => [light(0), light(1), light(2)];
  return { key: each((part) => hours.sun[part] * sun + hours.glow[part] * glow), air: each((part) => hours.day[part] * day + hours.night[part] * (1 - day)), lamp: each((part) => hours.lamps[part] * lamp) };
}

const DUST_LIGHT = `uniform vec3 fogColor; uniform float fogDensity; uniform float uShade; uniform vec3 uDayWay; uniform vec3 uKey; uniform vec3 uAir; uniform vec3 uLamp;
${TURN_GLSL}
vec3 dustLight(float key, float open, float high){
  float low = 1.0 - smoothstep(${span(low.over)}, high);
  return uKey * key * mix(1.0, ${number(low.key)}, low) + uAir * mix(${number(sky.least)}, 1.0, open) * mix(1.0, ${number(low.sky)}, low) + uLamp * mix(${span(LAMP.over)}, open) * exp(-max(high, 0.0) / ${number(LAMP.fall)});
}
vec3 dustColour(float high){ return mix(${vector(albedo.low)}, ${vector(albedo.high)}, smoothstep(${span(albedo.over)}, high)); }
`;

const AIR = hazeAt('vPlace.xyz');

const { rise, farMetres } = TURNING;
const LIFT_AT = `float liftAt(float turned, float away){
  float rest = 1.0 - clamp((turned - ${number(rise.waits)} * clamp(away / ${number(farMetres)}, 0.0, 1.0)) / ${number(1 - rise.waits)}, 0.0, 1.0);
  return ${number(-rise.metres)} * rest * rest * rest;
}`;

const GONE = 'gl_Position = vec4(2.0, 2.0, 2.0, 1.0);';
const DUST_WAY = `vec3 dustWay(){ return normalize(uDayWay + vec3(0.0, ${number(DUST_SKIN.lift)}, 0.0)); }`;

const ALONG = streaks.along.map((part) => Number((part / Math.hypot(...streaks.along)).toFixed(4)));
const PUFF_VARYINGS = 'varying vec4 vAt; varying vec4 vPuff; varying vec4 vKeyWay; varying vec4 vOver; varying vec4 vPlace; varying vec4 vLump;';

export const PUFF_VERTEX = `attribute vec4 aFrom; attribute vec4 aWay; attribute vec4 aMove; attribute vec4 aSize; attribute vec4 aLook; attribute vec2 aShape;
uniform float uClock; uniform vec3 uDayWay;
${DUST_WAY}
${PUFF_VARYINGS}
const vec4 puffBox[${DUST_SKIN.boxes.length}] = vec4[${DUST_SKIN.boxes.length}](${DUST_SKIN.boxes.map(vector).join(', ')});
void main(){
  float age = uClock - aFrom.w, life = aWay.w;
  if (age <= 0.0 || age >= life) {
    ${GONE}
    vAt = vPuff = vec4(0.0); vKeyWay = vOver = vec4(0.0, 0.0, 1.0, 0.0); vPlace = vLump = vec4(0.0);
    return;
  }
  float gone = 1.0 - exp(-aMove.x * age), share = age / life, size = mix(aSize.x, aSize.y, 1.0 - exp(-aSize.z * age)), ground = aFrom.y - aMove.w * gone;
  vec3 place = vec3(aFrom.x + aWay.x * gone, ground + max(aWay.y * gone + aMove.y * age, size * ${number(RISE.sit)}) - size * ${number(flat.sinks)}, aFrom.z + aWay.z * gone) + ${vector(RISE.wind)} * aMove.z * age;
  float cell = floor(aLook.x), spin = fract(aLook.x) * 6.2831853 + aLook.y * age * ${number(DUST_SKIN.turn)}, c = cos(spin), s = sin(spin);
  vec4 box = puffBox[int(cell)];
  vec2 turned = mix(box.xy, box.zw, position.xy * 0.5 + 0.5), corner = vec2(c * turned.x - s * turned.y, s * turned.x + c * turned.y);
  mat3 seen = mat3(viewMatrix);
  vec3 offset = (vec3(seen[0].x, seen[1].x, seen[2].x) * corner.x * aShape.x + vec3(seen[0].y, seen[1].y, seen[2].y) * corner.y * ${number(flat.tall)}) * size * 0.5, light = dustWay(), way = seen * light;
  float metres = distance(place, cameraPosition), toward = max(dot(normalize(place + offset - cameraPosition), light), 0.0);
  vPlace = vec4(place + offset, 1.0 + ${number(scatter.more)} * pow(max(toward, 0.0), ${number(scatter.curve)}));
  vec4 ahead = viewMatrix * vec4(vPlace.xyz, 1.0);
  gl_Position = projectionMatrix * ahead;
  float nearer = min(ahead.z + size * ${number(DUST_SKIN.pull)}, ${number(-DUST_SKIN.least)});
  gl_Position.z = (projectionMatrix[2].z * nearer + projectionMatrix[3].z) / -nearer * gl_Position.w;
  vAt = vec4((vec2(mod(cell, ${number(sheet.cells)}), floor(cell / ${number(sheet.cells)})) + 0.5 + vec2(turned.x, -turned.y) * ${number(0.5 * sheet.inside)}) / ${number(sheet.cells)}, turned);
  vLump = vec4(dot(vPlace.xz, ${vector(streaks.along)}) - uClock * ${number(streaks.blows)}, (vPlace.x - vPlace.z) * ${number(streaks.leans)} - (vPlace.y - ground) * ${number(streaks.up)}, dot(light.xz, ${vector(ALONG)}), light.y);
  vPuff = vec4(share, aSize.w * smoothstep(0.0, mix(${DUST_SKIN.open.map(number).join(', ')}, aLook.z), age) * (1.0 - smoothstep(${number(DUST_SKIN.close)}, 1.0, share)) * smoothstep(${span(DUST_SKIN.near)}, metres), aLook.z, vPlace.y - ground);
  vKeyWay = vec4(c * way.x + s * way.y, c * way.y - s * way.x, way.z, aLook.w + dot(offset, light) * ${number(bulk.per)});
  vOver = vec4(c * seen[1].x + s * seen[1].y, c * seen[1].y - s * seen[1].x, seen[1].z, (vPlace.y - ground) / size);
}`;

export const PUFF_FRAGMENT = `uniform sampler2D tLight; uniform sampler2D tLumps;
${PUFF_VARYINGS}
${DUST_LIGHT}
void main(){
  float thin = vPuff.z, across = length(vKeyWay.xy);
  vec4 soft = texture2D(tLight, vAt.xy);
  vec4 lump = texture2D(tLumps, vLump.xy + (soft.rg - 0.5) * ${number(streaks.warp)});
  float rough = mix(lump.r, lump.a, ${number(streaks.threads)}), dense = soft.a * (1.0 - smoothstep(mix(${span(sheet.rim)}, thin), 1.0, length(vAt.zw)));
  float eaten = min(mix(${span(tear.eats)}, vPuff.x) * (${number(tear.open)} - ${number(tear.whole)} * rough) * (1.0 - dense), ${number(tear.most)}), body = clamp((dense - eaten) / (1.0 - eaten), 0.0, 1.0);
  float alpha = min(pow(max(body, 0.0), ${number(body.curve)}) * mix(${span(body.gaps)}, rough), 1.0) * vPuff.y * smoothstep(${span(DUST_SKIN.foot)}, vOver.w) * exp(-max(vPuff.w - mix(${span(stands.from)}, thin), 0.0) / mix(${span(stands.fall)}, thin));
  if (alpha < ${number(DUST_SKIN.cut)}) discard;
  vec2 slope = lump.gb * 2.0 - 1.0;
  float live = (1.0 - ${number(relief.calm[0])} * thin) * (1.0 - ${number(relief.calm[1])} * vPuff.x);
  float behind = clamp(${number(shut.middle)} - ${number(shut.lean)} * dot(vAt.zw, vKeyWay.xy) / max(across, 0.05), 0.0, 1.0) * dense;
  float through = exp(-behind * ${number(shut.side)} * across - body * ${number(shut.back)} * max(-vKeyWay.z, 0.0)) * mix(1.0, mix(${span(relief.crease)}, rough), live) * max(1.0 + dot(slope, vLump.zw) * ${number(relief.slope)} * live, ${number(relief.least)});
  through *= mix(${number(bulk.least)}, 1.0, smoothstep(${span(bulk.over)}, vKeyWay.w)) * vPlace.w * ${number(scatter.gain)};
  float open = clamp(0.5 + (dot(vAt.zw, vOver.xy) + slope.y) * ${number(sky.lean)}, 0.0, 1.0) * mix(${number(sky.crease)}, 1.0, rough);
  gl_FragColor = vec4(mix(dustLight(through, open, vPuff.w) * dustColour(vPuff.w), fogColor * ${number(haze.bright)}, mix(${span(haze.share)}, dense)), alpha);
  ${AIR}
  gl_FragColor.rgb *= alpha;
}`;

const NOISE = `float dustNoise(vec2 p){
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(shardHash(i), shardHash(i + vec2(1.0, 0.0)), f.x), mix(shardHash(i + vec2(0.0, 1.0)), shardHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

const CLOTH_VARYINGS = 'varying vec4 vCloth; varying vec4 vFlow; varying vec4 vPlace;';

export const CLOTH_VERTEX = `attribute vec4 aAt; attribute vec4 aCloth; attribute vec4 aFlow; attribute float aSoft;
uniform float uClock; uniform float uTurn;
${CLOTH_VARYINGS}
${LIFT_AT}
void main(){
  float age = uClock - aAt.w, foot = min(aFlow.y * age, aCloth.w), head = aFlow.y * max(age - aFlow.x, 0.0);
  if (age <= 0.0 || head >= aCloth.w) {
    ${GONE}
    vCloth = vFlow = vPlace = vec4(0.0);
    return;
  }
  float down = mix(head, foot, 0.5 - position.y * 0.5), wide = aCloth.z * 0.5 * (1.0 + down / aCloth.w * ${number(cloth.wider)});
  vPlace = vec4(aAt.x, aAt.y - down + liftAt(uTurn, distance(aAt.xz, cameraPosition.xz)), aAt.z, aSoft);
  vPlace.xz += aCloth.xy * position.x * wide + vec2(-aCloth.y, aCloth.x) * down * ${number(cloth.outward)};
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace.xyz, 1.0);
  vCloth = vec4(position.x * wide, position.x, down, down - aFlow.y * age);
  vFlow = vec4(head, foot, aFlow.z * exp(-down / aCloth.w * ${number(cloth.thins)}) * smoothstep(${span(cloth.sill)}, vPlace.y - aFlow.w), fract(float(gl_InstanceID) * 0.618034));
}`;

export const CLOTH_FRAGMENT = `${CLOTH_VARYINGS}
${DUST_LIGHT}
${NOISE}
void main(){
  vec2 spot = vec2(vCloth.x, vCloth.w) * ${vector(cloth.strand)} + vFlow.w * vec2(37.0, 91.0);
  float fine = mix(dustNoise(spot * ${vector(cloth.finer)} + 5.3), 0.5, smoothstep(${span(cloth.melts)}, fwidth(vCloth.x) * ${number(Number((cloth.strand[0] * cloth.finer[0]).toFixed(4)))}));
  float strands = dustNoise(spot), body = mix(strands, fine, ${number(cloth.share)});
  float alpha = smoothstep(${span(cloth.cover)}, body) * vFlow.z * (1.0 - smoothstep(${number(cloth.frayed[0])}, ${number(cloth.frayed[1])}, abs(vCloth.y) + (strands - 0.5) * ${number(cloth.frayed[2])}));
  alpha *= (1.0 - smoothstep(${span(cloth.ends)}, (vCloth.z - vFlow.x) / max(vFlow.y - vFlow.x, 0.1) + (strands - 0.5) * ${number(cloth.uneven)})) * smoothstep(0.0, ${number(cloth.loose)}, vCloth.z - vFlow.x + max(${number(cloth.loose)} - vFlow.x, 0.0));
  alpha *= smoothstep(0.0, vPlace.w, vCloth.z);
  if (alpha < ${number(DUST_SKIN.cut)}) discard;
  gl_FragColor = vec4(dustLight(mix(${span(cloth.key)}, alpha), ${number(cloth.sky)}, ${number(cloth.high)}) * ${vector(albedo.high)}, alpha);
  ${AIR}
  gl_FragColor.rgb *= alpha;
}`;

const ROCK_VARYINGS = 'varying vec4 vFace; varying vec4 vPlace;';
const TURN_ABOUT = 'vec3 turnAbout(vec3 v, vec3 axis, float angle){ float c = cos(angle), s = sin(angle); return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c); }';

export const CLOD_VERTEX = `attribute vec4 aAt; attribute vec4 aFly; attribute vec4 aLump; attribute vec2 aSpin;
uniform float uClock;
${ROCK_VARYINGS}
${LIFT_AT}
${TURN_ABOUT}
void main(){
  float age = uClock - aAt.w;
  vec3 place = aAt.xyz + aFly.xyz * age;
  place.y += liftAt(aAt.w / ${number(TAKES)}, distance(aAt.xz, cameraPosition.xz)) - ${number(RISE.clods.falls / 2)} * age * age;
  if (age <= 0.0 || place.y < aLump.w) {
    ${GONE}
    vFace = vPlace = vec4(0.0);
    return;
  }
  vec3 axis = normalize(vec3(sin(aFly.w), cos(aFly.w * 1.7), sin(aFly.w * 2.3) + 0.1));
  float angle = aSpin.x * age + aFly.w;
  vPlace = vec4(place + turnAbout(position * aLump.xyz * 0.5, axis, angle), 100.0);
  vFace = vec4(turnAbout(normalize(normal / aLump.xyz), axis, angle), aSpin.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace.xyz, 1.0);
}`;

export const SLAB_VERTEX = `attribute vec4 aAt; attribute vec4 aOut; attribute vec4 aBlock;
uniform float uClock;
${ROCK_VARYINGS}
${TURN_ABOUT}
void main(){
  float age = uClock - aAt.w, up = smoothstep(0.0, ${number(RISE.slabs.takes)}, age) * (1.0 - smoothstep(${span(RISE.slabs.sinks)}, age));
  if (up <= 0.0) {
    ${GONE}
    vFace = vPlace = vec4(0.0);
    return;
  }
  vec3 out3 = vec3(aOut.x, 0.0, aOut.y), side = vec3(aOut.y, 0.0, -aOut.x), lump = position * aBlock.xyz * 0.5, face = normalize(normal / aBlock.xyz);
  float lean = aOut.z * up, high = mix(${number(-RISE.slabs.buried)}, aOut.w, up);
  vPlace = vec4(aAt.xyz + vec3(0.0, high, 0.0) + turnAbout(side * lump.x + vec3(0.0, lump.y, 0.0) + out3 * lump.z, side, lean), 0.0);
  vPlace.w = vPlace.y - aAt.y;
  vFace = vec4(turnAbout(side * face.x + vec3(0.0, face.y, 0.0) + out3 * face.z, side, lean), aBlock.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace.xyz, 1.0);
}`;

export const ROCK_FRAGMENT = `${ROCK_VARYINGS}
${DUST_LIGHT}
${DUST_WAY}
${NOISE}
void main(){
  vec3 face = normalize(vFace.xyz);
  float grain = mix(dustNoise((vPlace.xz + vPlace.y) * ${number(earth.grain)}), 0.5, smoothstep(0.3, 0.8, fwidth(vPlace.y) * ${number(earth.grain)}));
  vec3 stuff = mix(${vector(earth.soil)}, ${vector(earth.stone)}, step(${number(1 - earth.stones)}, vFace.w)) * (1.0 + (grain - 0.5) * ${number(earth.broken)});
  gl_FragColor = vec4(stuff * dustLight(max(dot(face, dustWay()), 0.0), 0.5 + 0.5 * face.y, vPlace.w), 1.0);
  ${AIR}
}`;
