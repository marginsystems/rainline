import * as THREE from 'three';
import { SEA_LEVEL } from '../../sim/mirage/sky-way.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { CRAFT_GLSL, drawFor, HASH_GLSL, HOLDS_WATER, type CraftUniforms } from './craft-light.ts';
import { TRAIL } from './craft-trail.ts';
import { WAKE } from './wake.ts';

export const RING = {
  name: 'craft-splash-ring',
  ahead: 9,
  turns: 132,
  shares: [0.3, 0.46, 0.6, 0.72, 0.81, 0.88, 0.93, 0.97, 1, 1.03, 1.07, 1.13, 1.21, 1.32, 1.5],
  fades: [1.3, 1.5],
  lift: 0.036,
  long: 1.75,
  reach: { from: 2.1, more: 8.6, pace: 1.25 },
  crest: { soft: [0.3, 0.72], high: 0.26, lasts: 1.05, foam: 0.96, foamLasts: 2.1, uneven: [0.45, 1.2] },
  inside: { foam: 0.5, lasts: 1.8, from: [0.35, 0.95], comes: [0.25, 0.7] },
  lace: { fine: [1.3, 1.3], coarse: [4.1, 4.1], soft: 0.16, ragged: 1.5, thin: 0.4, even: [0.012, 0.06] },
  boil: [0.5, 0.36, 3.4],
  rises: 0.08,
  order: -0.85,
} as const;

const { reach, crest, inside, lace, boil } = RING, pair = (values: readonly number[]): string => values.map(number).join(', ');

const SHAPE = `float ringReach(float age){ return ${number(reach.from)} + ${number(reach.more)} * (1.0 - exp(-age * ${number(reach.pace)})); }
float ringUneven(vec2 round){ float turn = atan(round.x, round.y) * 1.5915494; return mix(${pair(crest.uneven)}, wander(turn + 40.0) * 0.6 + wander(turn * 2.7 + 80.0) * 0.4) * smoothstep(4.99, 4.4, abs(turn)); }
float ringHigh(float r, float age, float force){
  return ${number(crest.high)} * force * bell(r, ringReach(age), ${number(crest.soft[0])} + ${number(crest.soft[1])} * age) * exp(-age / ${number(crest.lasts)}) * smoothstep(0.0, ${number(RING.rises)}, age);
}`;

const VERTEX = `${CRAFT_GLSL}
${HASH_GLSL}
${SHAPE}
varying vec3 vPlace;
varying vec2 vRing;
void main(){
  vec4 burst = uBurst[uBody];
  float age = max(uClock - burst.w, 0.0), c = cos(burst.z), s = sin(burst.z);
  vec2 round = vec2(sin(position.x), cos(position.x)) * position.y * ringReach(age);
  vRing = round * vec2(1.0, ${number(RING.long)});
  float along = vRing.y + ${number(RING.ahead)};
  vPlace = vec3(burst.x + c * vRing.x + s * along, ${number(SEA_LEVEL + RING.lift)} + float(uBody) * ${number(WAKE.apart)} + ringHigh(length(round), age, uBurstForce[uBody].x * ringUneven(round)), burst.y - s * vRing.x + c * along);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const FRAGMENT = `uniform sampler2D tFoam;
${CRAFT_GLSL}
${HASH_GLSL}
${SHAPE}
varying vec3 vPlace;
varying vec2 vRing;
void main(){
  vec2 round = vRing / vec2(1.0, ${number(RING.long)});
  float age = max(uClock - uBurst[uBody].w, 0.0), force = uBurstForce[uBody].x * ringUneven(round), away = distance(cameraPosition, vPlace), pixel = max(length(dFdx(vPlace.xz)), length(dFdy(vPlace.xz)));
  vec3 fine = texture2D(tFoam, vPlace.xz / ${vector(lace.fine)}).rgb, coarse = texture2D(tFoam, vPlace.xz / ${vector(lace.coarse)}).rgb;
  float bend = texture2D(tFoam, vPlace.xz / 17.0).r - 0.5, r = length(round) + bend * ${number(lace.ragged)}, reach = ringReach(age);
  float amount = max(bell(r, reach, ${number(crest.soft[0])} + ${number(crest.soft[1])} * age) * ${number(crest.foam)} * exp(-age / ${number(crest.foamLasts)}), smoothstep(${pair(inside.from)}, r / reach) * (1.0 - smoothstep(0.98, 1.05, r / reach)) * ${number(inside.foam)} * smoothstep(${pair(inside.comes)}, age) * exp(-age / ${number(inside.lasts)}));
  amount = clamp(amount * min(force, 1.0), 0.0, 1.0) * smoothstep(0.0, ${number(RING.rises)}, age) * (1.0 - smoothstep(${pair(RING.fades)}, length(round) / reach));
  float order = clamp((mix(fine.r, coarse.r, 0.62) - 0.5) * 1.3 + 0.5, 0.0, 1.0), cut = 1.0 - amount, foam = smoothstep(cut - ${number(lace.soft / 2)}, cut + ${number(lace.soft / 2)}, order) * smoothstep(0.0, 0.05, amount);
  foam = mix(foam, amount, smoothstep(${pair(lace.even)}, pixel / ${number(lace.coarse[0])}));
  float alpha = foam * mix(${number(lace.thin)}, 1.0, smoothstep(0.0, 0.34, order - cut));
  if (alpha < 0.004) discard;
  float slope = (ringHigh(r + 0.12, age, force) - ringHigh(r - 0.12, age, force)) / 0.24, c = cos(uBurst[uBody].z), s = sin(uBurst[uBody].z);
  vec2 out2 = round / max(length(round), 0.01), bumps = ((fine.gb - 0.5) * ${number(boil[0])} + (coarse.gb - 0.5) * ${number(boil[1])}) * ${number(boil[2] * 2)} * (1.0 - smoothstep(${pair(lace.even)}, pixel / ${number(lace.fine[0])} * 0.4));
  vec3 normal = normalize(vec3(-slope * (c * out2.x + s * out2.y) - bumps.x, 1.0, -slope * (c * out2.y - s * out2.x) - bumps.y));
  gl_FragColor = vec4(throughAir(frothLit(normal, smoothstep(0.0, 0.5, order - cut)), away) * alpha, alpha);
}`;

export function ringGeometry(turns: number = RING.turns, shares: readonly number[] = RING.shares): THREE.BufferGeometry {
  const places: number[] = [], faces: number[] = [], rows = shares.length;
  for (let turn = 0; turn <= turns; turn++) shares.forEach((share, row) => {
    places.push((turn / turns * 2 - 1) * Math.PI, share, 0);
    if (turn === turns || row === rows - 1) return;
    const at = turn * rows + row;
    faces.push(at, at + 1, at + rows, at + 1, at + rows + 1, at + rows);
  });
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3)).setIndex(faces);
}

export function buildRings(uniforms: CraftUniforms): THREE.Mesh[] {
  const geometry = ringGeometry(), material = new THREE.ShaderMaterial({ name: RING.name, uniforms: { ...uniforms }, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, side: THREE.DoubleSide, ...HOLDS_WATER });
  return Array.from({ length: TRAIL.bodies }, (_, body) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${RING.name}-${body}`;
    mesh.renderOrder = RING.order;
    mesh.layers.set(UNREFLECTED_LAYER);
    drawFor(mesh, material, uniforms, body);
    return mesh;
  });
}

export const RING_SHADERS = { vertex: VERTEX, fragment: FRAGMENT } as const;
