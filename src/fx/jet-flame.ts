import * as THREE from 'three';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../render/reflection.ts';
import { CRAFT_PLACES } from '../world/craft-pose.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { CRAFT_GLSL, drawFor, type CraftUniforms } from './craft-light.ts';
import { TRAIL } from './craft-trail.ts';

const [mouthX, mouthY, mouthZ] = CRAFT_PLACES.nozzle;

export const JET = {
  name: 'craft-jet',
  nozzle: [mouthX, mouthY, mouthZ + 0.05],
  box: [0.36, 3.6],
  long: [1.15, 3.3],
  steps: 26,
  fray: { scale: [8.5, 2.7, 17], most: 0.62, near: 0.2, far: 1.5, until: 1.2 },
  sway: { metres: 0.035, beats: [23, 19], along: [2.1, 1.7] },
  cells: { metres: 0.42, longer: 0.1, first: 0.62, ahead: 0.16, behind: 0.34, shuts: [0.3, 0.5] },
  heart: { radius: 0.069, slim: [0.9, 1.8, 0.3], fall: 1.15, colour: [1, 0.83, 0.56], gain: 18 },
  gas: { radius: 0.112, bulge: 0.3, spreads: 0.018, fall: 1, least: 0.5, colour: [1, 0.45, 0.17], gain: 5.2 },
  skin: { radius: 0.118, spreads: 0.03, fall: 0.3, colour: [0.34, 0.62, 0.9], gain: 2.4 },
  tail: { radius: 0.1, spreads: 0.045, from: [0.2, 0.95], fall: 0.85, ragged: [0.28, 0.8], colour: [1, 0.38, 0.11], gain: 7.6 },
  mouth: { metres: 0.08, radius: 0.1, gain: 1.3 },
  room: [0.24, 0.35],
  end: [2.7, 3.5],
  day: 0.45,
  flicker: [0.06, 41],
  order: 2.2,
  least: 0.01,
} as const;

const { fray, sway, cells, heart, gas, skin, tail, mouth } = JET, pair = (values: readonly number[]): string => values.map(number).join(', '), [side, deep] = JET.box;

const VERTEX = `${CRAFT_GLSL}
varying vec3 vLocal;
varying vec3 vEye;
varying float vPower;
void main(){
  vec4 at = trailAt(0, 0), run = trailAt(1, 0), force = trailAt(2, 0);
  mat3 pose = poseOf(at.w, run.w, force.x);
  vec3 nozzle = ${vector(JET.nozzle)};
  vLocal = vec3(position.xy * ${number(side)}, position.z * ${number(deep)});
  vEye = transpose(pose) * (cameraPosition - at.xyz) - nozzle;
  vPower = force.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(at.xyz + pose * (nozzle + vLocal), 1.0);
}`;

const FRAGMENT = `${CRAFT_GLSL}
varying vec3 vLocal;
varying vec3 vEye;
varying float vPower;
float jetHash(vec3 at){ return fract(sin(dot(at, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float jetNoise(vec3 at){
  vec3 cell = floor(at), part = fract(at);
  part = part * part * (3.0 - 2.0 * part);
  vec4 low = vec4(jetHash(cell), jetHash(cell + vec3(1.0, 0.0, 0.0)), jetHash(cell + vec3(0.0, 1.0, 0.0)), jetHash(cell + vec3(1.0, 1.0, 0.0)));
  vec4 high = vec4(jetHash(cell + vec3(0.0, 0.0, 1.0)), jetHash(cell + vec3(1.0, 0.0, 1.0)), jetHash(cell + vec3(0.0, 1.0, 1.0)), jetHash(cell + vec3(1.0, 1.0, 1.0)));
  vec4 mid = mix(low, high, part.z);
  return mix(mix(mid.x, mid.y, part.x), mix(mid.z, mid.w, part.x), part.y);
}
vec3 jetAt(vec3 at, float power){
  float down = max(-at.z, 0.0), share = down * ${number(JET.long[1])} / mix(${pair(JET.long)}, power), bent = min(share, ${number(fray.until)});
  at.xy += ${number(sway.metres)} * bent * bent * vec2(sin(uClock * ${number(sway.beats[0])} - down * ${number(sway.along[0])}), cos(uClock * ${number(sway.beats[1])} - down * ${number(sway.along[1])}));
  float torn = jetNoise(vec3(at.xy * ${number(fray.scale[0])}, down * ${number(fray.scale[1])} - uClock * ${number(fray.scale[2])}));
  float from = length(at.xy), r = from * (1.0 + ${number(fray.most)} * (torn - 0.5) * (${number(fray.near)} + ${number(fray.far)} * bent));
  float cell = ${number(cells.metres)} * (0.8 + 0.4 * power) * (1.0 + share * ${number(cells.longer)}), phase = fract(down / cell + ${number(1 - cells.first)}) - 0.5, after = max(phase, 0.0), before = max(-phase, 0.0);
  float knot = exp(-pow(max(before / ${number(cells.ahead)}, 0.0), 2.0) - after / ${number(cells.behind)}) * (1.0 - smoothstep(${pair(cells.shuts)}, after));
  float slim = ${number(heart.radius)} * max(1.0 - ${number(heart.slim[0])} * before - ${number(heart.slim[1])} * after, ${number(heart.slim[2])});
  float hot = exp(-pow(max(r / slim, 0.0), 2.0) - share / ${number(heart.fall)}) * knot * smoothstep(0.0, 0.35, down / cell);
  float wide = ${number(gas.radius)} * (1.0 + ${number(gas.bulge)} * (0.5 + 0.5 * cos(phase * 6.2831853)) * exp(-share)) + ${number(gas.spreads)} * down;
  float gas = exp(-pow(max(r / wide, 0.0), 3.0) - share / ${number(gas.fall)}) * mix(${number(gas.least)}, 1.0, knot);
  float blue = exp(-pow(max(r / (${number(skin.radius)} + ${number(skin.spreads)} * down), 0.0), 2.0) - share / ${number(skin.fall)});
  float loose = ${number(tail.radius)} + ${number(tail.spreads)} * down;
  float lick = exp(-pow(max(r / loose, 0.0), 2.0) - share / ${number(tail.fall)}) * smoothstep(${pair(tail.from)}, share) * smoothstep(${pair(tail.ragged)}, torn + 0.3 * exp(-4.0 * pow(max(from / loose, 0.0), 2.0)));
  float glare = exp(-down / ${number(mouth.metres)} - pow(max(from / ${number(mouth.radius)}, 0.0), 6.0)) * ${number(mouth.gain)};
  vec3 light = ${vector(heart.colour)} * (hot * ${number(heart.gain)} + glare) + ${vector(gas.colour)} * gas * ${number(gas.gain)} + ${vector(skin.colour)} * blue * ${number(skin.gain)} + ${vector(tail.colour)} * lick * ${number(tail.gain)};
  return light * (1.0 - smoothstep(${pair(JET.room)}, from)) * (1.0 - smoothstep(${pair(JET.end)}, down));
}
void main(){
  if (vPower < ${number(JET.least)}) discard;
  vec3 way = normalize(vLocal - vEye), room = vec3(${number(side)}, ${number(side)}, 0.0), low = vec3(-${number(side)}, -${number(side)}, -${number(deep)});
  vec3 safe = mix(way, vec3(0.0001), step(abs(way), vec3(0.0001))), one = (low - vEye) / safe, two = (room - vEye) / safe, near = min(one, two), far = max(one, two);
  float from = max(max(near.x, max(near.y, near.z)), 0.0), to = min(far.x, min(far.y, far.z));
  if (to <= from) discard;
  float stride = (to - from) / ${number(JET.steps)};
  vec3 light = vec3(0.0);
  for (int i = 0; i < ${JET.steps}; i++) light += jetAt(vEye + way * (from + (float(i) + 0.5) * stride), vPower);
  float beat = 1.0 + ${number(JET.flicker[0])} * sin(uClock * ${number(JET.flicker[1])}) * sin(uClock * 17.3);
  light *= stride * beat * smoothstep(0.0, 0.22, vPower) * (0.5 + 0.5 * vPower) * mix(1.0, ${number(JET.day)}, uDaylight);
  gl_FragColor = vec4(light, 0.0);
}`;

export function jetGeometry(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(2, 2, 1).translate(0, 0, -0.5);
}

export function buildJets(uniforms: CraftUniforms): THREE.Mesh[] {
  const geometry = jetGeometry(), material = new THREE.ShaderMaterial({ name: JET.name, uniforms: { ...uniforms }, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, transparent: true, premultipliedAlpha: true, depthWrite: false });
  return Array.from({ length: TRAIL.bodies }, (_, body) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${JET.name}-${body}`;
    mesh.renderOrder = JET.order;
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    drawFor(mesh, material, uniforms, body);
    return mesh;
  });
}

export const JET_SHADERS = { vertex: VERTEX, fragment: FRAGMENT } as const;
