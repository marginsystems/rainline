import * as THREE from 'three';
import { HOLDS_SHAPE } from '../render/pixel-motion.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { DAY } from '../world/mirage/sky.ts';
import { TRAIL, TRAIL_GLSL, type CraftTrail } from './craft-trail.ts';
import type { SeaTextures } from './sea-textures.ts';

export const CRAFT_LIGHT = {
  sun: { day: [0.62, 0.53, 0.405], night: [0.03, 0.036, 0.045] },
  sky: { day: [0.262, 0.292, 0.328], night: [0.017, 0.027, 0.05] },
  air: { clear: 70, near: 1.8 },
  froth: { cavity: [0.34, 1], under: 0.72, most: 0.96 },
  veil: { onto: 0.9, through: 0.95, dims: 0.42, ahead: [7, 0.95], cavity: [0.4, 1.12], under: 0.7 },
  clear: { from: 0.04, core: [0.3, 0.72], soft: [0.55, 0.5], until: [0.86, 1], least: 0.1, up: 0.6, behind: [0.45, 0.85] },
  body: { least: 0.1, rival: 0.34, up: 0.84, back: 0.25, half: [0.92, 0.46, 2.35], soft: 0.34, step: 0.45, steps: 6 },
  swept: { wide: [1.6, 2.1], low: [-2, -1.2], high: [1.5, 2], nose: [2.4, 3.1], tail: [-13, -7] },
} as const;

export const HOLDS_WATER = {
  ...HOLDS_SHAPE, blendSrc: THREE.OneFactor, blendEquationAlpha: THREE.ReverseSubtractEquation, blendSrcAlpha: THREE.OneFactor, premultipliedAlpha: true, depthWrite: false,
} as const;

export interface CraftUniforms {
  readonly tTrail: THREE.IUniform<THREE.Texture>;
  readonly tFoam: THREE.IUniform<THREE.Texture>;
  readonly tSpray: THREE.IUniform<THREE.Texture>;
  readonly uTrail: THREE.IUniform<readonly THREE.Vector4[]>;
  readonly uBurst: THREE.IUniform<readonly THREE.Vector4[]>;
  readonly uBurstForce: THREE.IUniform<readonly THREE.Vector4[]>;
  readonly uBody: THREE.IUniform<number>;
  readonly uClock: THREE.IUniform<number>;
  readonly uDaylight: THREE.IUniform<number>;
  readonly uEyeSpeed: THREE.IUniform<THREE.Vector3>;
  readonly uTall: THREE.IUniform<number>;
  readonly fogColor: THREE.IUniform<THREE.Color>;
  readonly fogDensity: THREE.IUniform<number>;
  readonly fogNear: THREE.IUniform<number>;
  readonly fogFar: THREE.IUniform<number>;
}

export function craftUniforms(trail: Pick<CraftTrail, 'texture' | 'heads' | 'bursts' | 'burstForces'>, { foam, spray }: Pick<SeaTextures, 'foam' | 'spray'>): CraftUniforms {
  return {
    tTrail: { value: trail.texture }, tFoam: { value: foam }, tSpray: { value: spray }, uTrail: { value: trail.heads }, uBurst: { value: trail.bursts }, uBurstForce: { value: trail.burstForces }, uBody: { value: 0 }, uClock: { value: 0 },
    uDaylight: { value: 1 }, uEyeSpeed: { value: new THREE.Vector3() }, uTall: { value: 1080 }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 1 }, fogFar: { value: 2000 },
  };
}

const target = new THREE.Vector2();

export function drawFor(mesh: THREE.Mesh, material: THREE.ShaderMaterial, uniforms: Pick<CraftUniforms, 'uBody' | 'uTall'>, body: number, own: { value: number } = { value: 0 }): void {
  mesh.frustumCulled = false;
  mesh.onBeforeRender = (renderer) => {
    uniforms.uBody.value = body;
    own.value = body === 0 ? 1 : 0;
    uniforms.uTall.value = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(target).y;
    material.uniformsNeedUpdate = true;
  };
}

const { sun, sky, air, froth, veil, clear, body, swept } = CRAFT_LIGHT, pair = (values: readonly number[]): string => values.map(number).join(', ');

export const LIGHT_GLSL = `uniform float uDaylight;
uniform vec3 fogColor;
uniform float fogDensity;
const vec3 SUN_WAY = ${vector(new THREE.Vector3(...DAY.sun).normalize().toArray())};
vec3 sunTone(){ return mix(${vector(sun.night)}, ${vector(sun.day)}, uDaylight); }
vec3 skyTone(){ return mix(${vector(sky.night)}, ${vector(sky.day)}, uDaylight); }
vec3 throughAir(vec3 colour, float metres){
  float thick = fogDensity * max(metres - ${number(air.clear)}, 0.0);
  return mix(colour, fogColor, 1.0 - exp(-thick * (thick + ${number(air.near)} * uDaylight)));
}
float bell(float x, float at, float soft){ float away = (x - at) / soft; return exp(-away * away); }
vec3 frothShaded(vec3 normal, float cavity, float seen){
  float open = mix(${pair(froth.cavity)}, cavity), lit = max(dot(normal, SUN_WAY), 0.0);
  return skyTone() * open * mix(${number(froth.under)}, 1.0, max(normal.y, 0.0)) + sunTone() * min(lit, ${number(froth.most)}) * mix(open, 1.0, 0.5) * seen;
}
vec3 frothLit(vec3 normal, float cavity){ return frothShaded(normal, cavity, 1.0); }
vec3 veilLit(vec3 normal, vec3 view, float thick, float cavity){
  float lit = dot(normal, SUN_WAY), ahead = pow(max(dot(-view, SUN_WAY), 0.0), ${number(veil.ahead[0])});
  float sunny = max(lit, 0.0) * ${number(veil.onto)} + max(-lit, 0.0) * ${number(veil.through)} * (1.0 - ${number(veil.dims)} * thick) + ahead * ${number(veil.ahead[1])} * (1.0 - 0.7 * thick), open = mix(${pair(veil.cavity)}, cavity);
  return skyTone() * open * mix(${number(veil.under)}, 1.0, normal.y * 0.5 + 0.5) + sunTone() * sunny * open;
}`;

export const HASH_GLSL = `float hashed(int cell){
  uint state = uint(cell) * 747796405u + 2891336453u, word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return float((word >> 22u) ^ word) / 4294967295.0;
}
float wander(float at){
  float cell = floor(at), part = at - cell;
  return mix(hashed(int(cell)), hashed(int(cell) + 1), part * part * (3.0 - 2.0 * part));
}`;

export const CLEAR_GLSL = `uniform float uOwn;
float sweptAway(vec3 place){
  float left = 1.0;
  for (int body = 0; body < ${TRAIL.bodies}; body++) {
    if (body == uBody || uTrail[body].w < 0.5) continue;
    vec4 car = texelFetch(tTrail, ivec2(int(uTrail[body].x + 0.5), body * ${TRAIL.rows}), 0);
    vec3 off = place - car.xyz;
    vec2 way = vec2(sin(car.w), cos(car.w));
    float ahead = dot(off.xz, way), aside = abs(dot(off.xz, vec2(way.y, -way.x)));
    left *= 1.0 - (1.0 - smoothstep(${pair(swept.wide)}, aside)) * smoothstep(${pair(swept.low)}, off.y) * (1.0 - smoothstep(${pair(swept.high)}, off.y)) * (1.0 - smoothstep(${pair(swept.nose)}, ahead)) * smoothstep(${pair(swept.tail)}, ahead);
  }
  return left;
}
float overBody(vec3 place, vec4 car){
  vec2 way = vec2(sin(car.w), cos(car.w));
  vec3 away = place - cameraPosition, ray = away * ${number(body.step)} / max(length(away), 0.01), from = place - car.xyz;
  float over = 0.0;
  for (int i = 1; i <= ${body.steps}; i++) {
    vec3 on = from + ray * float(i);
    vec3 beyond = max(abs(vec3(dot(on.xz, vec2(way.y, -way.x)), on.y - ${number(body.up)}, dot(on.xz, way) + ${number(body.back)})) - ${vector(body.half)}, 0.0);
    over = max(over, 1.0 - smoothstep(0.0, ${number(body.soft)}, length(beyond)));
  }
  return over;
}
float clearView(vec3 place){
  vec4 car = trailAt(0, 0);
  float bare = mix(1.0, mix(${number(body.rival)}, ${number(body.least)}, uOwn), overBody(place, car));
  if (uOwn < 0.5) return bare * sweptAway(place);
  vec3 line = car.xyz + vec3(0.0, ${number(clear.up)}, 0.0) - cameraPosition, away = place - cameraPosition;
  float share = dot(away, line) / max(dot(line, line), 0.01), off = length(away - line * share), wide = mix(${pair(clear.core)}, share);
  float inside = (1.0 - smoothstep(wide, wide + mix(${pair(clear.soft)}, share), off)) * smoothstep(0.0, ${number(clear.from)}, share) * (1.0 - smoothstep(${pair(clear.until)}, share));
  return bare * mix(1.0, ${number(clear.least)}, inside * smoothstep(${pair(clear.behind)}, dot(normalize(line.xz), vec2(sin(car.w), cos(car.w))))) * sweptAway(place);
}`;

export const CRAFT_GLSL = `${TRAIL_GLSL}\n${LIGHT_GLSL}`;
