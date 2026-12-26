import * as THREE from 'three';
import { fillLater } from '../../render/pictures.ts';
import { glslNumber as number, glslVector as vector } from './glsl.ts';

export const SPRAY_SHEET = {
  file: 'mirage/landmarks/drawbridge-spray.webp',
  empty: 0x3d3d3d,
  anisotropy: 4,
  columns: 8,
  frames: 16,
  first: 0.05,
  curve: 1.5,
  margin: 0.07,
  below: 0.05,
  starts: 0.6,
  hangs: 2.6,
  gravity: 9.81,
  drag: 0.22,
  cover: { from: 0.24, to: 0.76, gain: 1.03, floor: 0.02 },
  light: 0.13,
  stretch: 4,
  close: { within: 0.42, by: 1.7 },
  bursts: [
    { fast: 18.5, wide: 3.8, foot: 1.6, lasts: 3.2 },
    { fast: 16.5, wide: 4.4, foot: 1.9, lasts: 3 },
    { fast: 11, wide: 4.4, foot: 2.8, lasts: 2.3 },
  ],
} as const;

export type Burst = (typeof SPRAY_SHEET.bursts)[number];

export interface SprayWindow {
  readonly reach: number;
  readonly tall: number;
  readonly fall: number;
  readonly low: number;
}

const { below, bursts, close, columns, cover, curve, drag, first, frames, gravity, hangs, light, margin, starts, stretch } = SPRAY_SHEET, sheetRows = Math.ceil(bursts.length * frames / columns);

export const flownOut = (age: number): number => (1 - Math.exp(-drag * age)) / drag;

export function flownHigh(up: number, age: number): number {
  const gone = flownOut(age);
  return up * gone - gravity / drag * (age - gone);
}

export function sprayWindow({ fast, wide, foot }: Burst, age: number): SprayWindow {
  const gone = flownOut(age), fall = gravity / drag * (age - gone), tall = Math.max(fast * gone + starts, fall + hangs);
  return { reach: foot + wide * gone, tall, fall, low: Math.max(fall / tall - below, 0) };
}

export const sprayMoment = ({ lasts }: Burst, frame: number): number => first + (lasts - first) * (frame / (frames - 1)) ** curve;

export function spraySheet(fill: typeof fillLater = fillLater): THREE.Texture {
  const texture = new THREE.Texture();
  texture.flipY = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = SPRAY_SHEET.anisotropy;
  fill(texture, SPRAY_SHEET.file, SPRAY_SHEET.empty);
  return texture;
}

export const SPRAY_SIZE_GLSL = vector([columns, sheetRows]);

export const SPRAY_VERTEX_GLSL = `const vec4 SPRAY_BURSTS[${bursts.length}] = vec4[${bursts.length}](${bursts.map(({ fast, wide, foot, lasts }) => vector([fast, wide, foot, lasts])).join(', ')});
float sprayGone(float age){ return (1.0 - exp(${number(-drag)} * age)) * ${number(1 / drag)}; }
vec4 sprayWindow(vec4 burst, float age){
  float gone = sprayGone(age), fall = ${number(gravity / drag)} * (age - gone), tall = max(burst.x * gone + ${number(starts)}, fall + ${number(hangs)});
  return vec4(burst.z + burst.y * gone, tall, fall, max(fall / tall - ${number(below)}, 0.0));
}
vec2 sprayFrame(float age, float lasts){
  float at = pow(max((age - ${number(first)}) / (lasts - ${number(first)}), 0.0), ${number(1 / curve)}) * ${number(frames - 1)}, frame = min(floor(at), ${number(frames - 2)});
  return vec2(frame, clamp(at - frame, 0.0, 1.0));
}
vec2 sprayMetres(vec4 window){ return vec2(window.x * ${number(2 / (1 - 2 * margin))}, window.y * (1.0 - window.w) * ${number(1 / (1 - margin))}); }
float sprayHigh(vec4 window, float share){ return clamp((share - window.w) / (1.0 - window.w) * ${number(1 - margin)}, 0.0, 1.0); }
float sprayShare(vec4 window, float up){ return window.w + (1.0 - window.w) * up * ${number(1 / (1 - margin))}; }
vec2 sprayAt(float kind, vec4 burst, float frame, float across, float share){
  float age = ${number(first)} + (burst.w - ${number(first)}) * pow(max(frame * ${number(1 / (frames - 1))}, 0.0), ${number(curve)}), place = kind * ${number(frames)} + frame;
  return (vec2(mod(place, ${number(columns)}), floor(place * ${number(1 / columns)} + 0.001)) + vec2(across, 1.0 - sprayHigh(sprayWindow(burst, age), share))) / ${SPRAY_SIZE_GLSL};
}`;

export const SPRAY_FRAGMENT_GLSL = `uniform sampler2D tSpray;
vec3 sprayRead(vec4 at, float between, vec2 smear, float soft){
  vec2 size = vec2(textureSize(tSpray, 0)), across = dFdx(at.xy) * size, down = dFdy(at.xy) * size, moved = smear * size;
  float near = max(1.0 - length(across) * ${number(1 / close.within)}, 0.0) * ${number(close.by)}, wide = soft + near * near;
  float a = across.x * across.x + down.x * down.x + moved.x * moved.x + wide, b = across.x * across.y + down.x * down.y + moved.x * moved.y, c = across.y * across.y + down.y * down.y + moved.y * moved.y + wide;
  float middle = 0.5 * (a + c), apart = sqrt(max(0.25 * (a - c) * (a - c) + b * b, 0.0)), major = sqrt(max(middle + apart, 0.0)), minor = max(sqrt(max(middle - apart, 0.0)), major * ${number(1 / stretch)});
  vec2 way = abs(b) > 0.0001 ? normalize(vec2(b, middle + apart - a)) : (a < c ? vec2(0.0, 1.0) : vec2(1.0, 0.0));
  vec2 longer = way * major / size, wider = vec2(-way.y, way.x) * minor / size;
  return mix(textureGrad(tSpray, at.xy, longer, wider).rgb, textureGrad(tSpray, at.zw, longer, wider).rgb, between);
}
float sprayInside(vec2 cell){ return smoothstep(0.0, ${number(margin)}, cell.x) * smoothstep(0.0, ${number(margin)}, 1.0 - cell.x) * smoothstep(0.0, ${number(margin)}, 1.0 - cell.y); }
vec2 sprayUnpack(vec3 read, float leftward){
  float tone = dot(read, vec3(0.299, 0.587, 0.114)), lit = mix((read.b - tone) * ${number(1 / 1.772)}, (read.r - tone) * ${number(1 / 1.402)}, leftward);
  return clamp(vec2((tone - ${number(cover.from)}) * ${number(cover.gain / (cover.to - cover.from))} - ${number(cover.floor)}, lit * ${number(0.5 / light)} + 0.5), 0.0, 1.0);
}`;
