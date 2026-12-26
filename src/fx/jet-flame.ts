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
  core: { radius: 0.1, pinch: 0.34, fall: 1.05, colour: [1, 0.9, 0.72], gain: 15 },
  cells: { metres: 0.3, longer: 0.2, wide: 0.062, slim: 0.72, fall: 1.25 },
  sheath: { radius: 0.125, spreads: 0.035, fall: 0.85, colour: [0.32, 0.55, 1], gain: 2.1 },
  tongue: { radius: 0.13, spreads: 0.055, from: [0.25, 1.1], fall: 1.25, colour: [1, 0.44, 0.13], gain: 3.4, noise: [7.5, 2.1, 15], ragged: [0.32, 0.72] },
  mouth: { metres: 0.09, gain: 1.6 },
  day: 0.6,
  flicker: [0.06, 41],
  order: 2.2,
  least: 0.01,
} as const;

const { core, cells, sheath, tongue, mouth } = JET, pair = (values: readonly number[]): string => values.map(number).join(', '), [side, deep] = JET.box;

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
  float down = max(-at.z, 0.0), r = length(at.xy), reach = mix(${pair(JET.long)}, power) / ${number(JET.long[1])};
  float share = down / reach, cell = ${number(cells.metres)} * (0.8 + 0.4 * power) * (1.0 + share * ${number(cells.longer)}), phase = fract(down / cell), taper = 1.0 - abs(phase * 2.0 - 1.0);
  float jet = ${number(core.radius)} * (1.0 - ${number(core.pinch)} * (0.5 - 0.5 * cos(phase * 6.2831853)) * exp(-share / ${number(cells.fall)}));
  float shell = exp(-pow(max(r / jet, 0.0), 4.0)) * exp(-share / ${number(core.fall)});
  float stone = exp(-pow(max(r / (${number(cells.wide)} * (1.0 - ${number(cells.slim)} * (1.0 - taper))), 0.0), 2.0)) * smoothstep(0.1, 0.75, taper) * exp(-share / ${number(cells.fall)});
  float blue = exp(-pow(max(r / (${number(sheath.radius)} + ${number(sheath.spreads)} * down), 0.0), 2.0)) * exp(-share / ${number(sheath.fall)});
  float torn = jetNoise(vec3(at.xy * ${number(tongue.noise[0])}, down * ${number(tongue.noise[1])} - uClock * ${number(tongue.noise[2])}));
  float wide = ${number(tongue.radius)} + ${number(tongue.spreads)} * down;
  float lick = exp(-pow(max(r / wide, 0.0), 2.0)) * smoothstep(${pair(tongue.from)}, share) * exp(-share / ${number(tongue.fall)}) * smoothstep(${pair(tongue.ragged)}, torn + 0.35 * exp(-pow(max(r / (wide * 0.5), 0.0), 2.0)));
  float glare = exp(-down / ${number(mouth.metres)}) * exp(-pow(max(r / ${number(core.radius)}, 0.0), 6.0)) * ${number(mouth.gain)};
  return ${vector(core.colour)} * (stone * ${number(core.gain)} + shell * 1.6 + glare) + ${vector(sheath.colour)} * blue * ${number(sheath.gain)} + ${vector(tongue.colour)} * lick * ${number(tongue.gain)};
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
