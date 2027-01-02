import * as THREE from 'three';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { CRAFT_PLACES } from '../world/craft-pose.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';
import { CRAFT_GLSL, drawFor, HASH_GLSL, type CraftUniforms } from './craft-light.ts';
import { TRAIL } from './craft-trail.ts';

export const CONTRAIL = {
  tips: {
    name: 'craft-contrails', at: CRAFT_PLACES.wingTip, rows: 56, reach: 13, gather: 1.35, least: 25, lasts: 0.5, order: 1.9,
    half: [0.035, 0.19], opens: 2.8, rises: [0.06, 2.6], fades: [2.6, 12], opacity: 0.22, dim: 0.28, near: [0.5, 2.4],
    curl: { wide: [0.01, 0.13], opens: 5, metres: 5.3 },
    strands: { apart: 0.34, wide: 0.5, share: 0.5, metres: 4.1, from: [0.4, 4] },
    frays: { metres: 1.4, by: 0.8, from: [0.4, 5] },
    gaps: { metres: [3.4, 1.5], cut: [0.34, 0.66], from: [0.3, 3] },
    wisps: { across: 0.17, metres: 5.2, range: [0.14, 0.72] },
    thick: 0.25,
    seen: [1, 3],
  },
  tracks: { name: 'craft-wet-tracks', at: 0.93, half: 0.13, lift: 0.014, lasts: 5, dark: 0.5, sheen: 0.1, run: [0.5, 1.9], order: -0.8 },
} as const;

const { tips, tracks } = CONTRAIL, pair = (values: readonly number[]): string => values.map(number).join(', ');

const TIP_VERTEX = `${CRAFT_GLSL}
uniform float uTall;
varying vec4 vRope;
varying vec3 vPlace;
varying vec3 vAside;
varying float vSide;
vec3 tipOn(int back, float side){
  vec4 at = trailAt(0, back), run = trailAt(1, back);
  return at.xyz + poseOf(at.w, run.w, trailAt(2, back).x) * (${vector(tips.at)} * vec3(side, 1.0, 1.0));
}
vec3 tipAt(float back, float side){
  int near = int(floor(back)), last = trailLast();
  return mix(tipOn(min(near, last), side), tipOn(min(near + 1, last), side), fract(back));
}
void main(){
  float side = position.z, share = position.y / ${number(tips.rows - 1)}, last = float(trailLast()), behind = pow(max(share, 0.0), ${number(tips.gather)}) * ${number(tips.reach)};
  float back = min(trailSince(uClock - behind / max(trailAt(1, 0).z, ${number(tips.least)})), last), metre = trailMix(1, back).x, gone = max(uTrail[uBody].z - metre, 0.0);
  vec3 place = tipAt(back, side), way = tipAt(max(back - 0.6, 0.0), side) - tipAt(min(back + 0.6, last), side);
  way = length(way) > 0.0001 ? normalize(way) : vec3(0.0, 0.0, 1.0);
  vec3 level = normalize(cross(way, vec3(0.0, 1.0, 0.0001))), upright = cross(level, way);
  float turn = (metre / ${number(tips.curl.metres)} + side * 0.21) * 6.2831853, curl = mix(${pair(tips.curl.wide)}, 1.0 - exp(-gone / ${number(tips.curl.opens)})) * smoothstep(0.0, 2.0, gone);
  place += (level * cos(turn) * side + upright * sin(turn)) * curl;
  vec3 toEye = cameraPosition - place, aside = cross(way, toEye);
  float away = max(length(toEye), 0.1), wide = mix(${pair(tips.half)}, 1.0 - exp(-gone / ${number(tips.opens)})), pixel = 2.0 * away / max(uTall * projectionMatrix[1][1], 1.0);
  vAside = aside / max(length(aside), 0.0001);
  vPlace = place + vAside * position.x * max(wide, pixel);
  vSide = side;
  vRope = vec4(position.x, metre, gone, trailMix(3, back).y * smoothstep(${pair(tips.seen)}, 2.0 * wide / pixel) * smoothstep(${pair(tips.near)}, away) * (last > 2.0 ? 1.0 : 0.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const TIP_FRAGMENT = `uniform sampler2D tSpray;
${CRAFT_GLSL}
${HASH_GLSL}
varying vec4 vRope;
varying vec3 vPlace;
varying vec3 vAside;
varying float vSide;
void main(){
  float x = vRope.x, metre = vRope.y, gone = vRope.z, load = vRope.w * mix(${number(tips.rises[0])}, 1.0, smoothstep(0.0, ${number(tips.rises[1])}, gone)) * (1.0 - smoothstep(${pair(tips.fades)}, gone));
  if (load < 0.004) discard;
  x += (wander(metre / ${number(tips.frays.metres)} + vSide * 23.0 + 900.0) - 0.5) * ${number(tips.frays.by)} * smoothstep(${pair(tips.frays.from)}, gone);
  float turn = metre / ${number(tips.strands.metres)} * 6.2831853, open = smoothstep(${pair(tips.strands.from)}, gone);
  float strands = max(bell(x, sin(turn) * ${number(tips.strands.apart)}, ${number(tips.strands.wide)}), 0.8 * bell(x, sin(turn * 0.83 + 2.4) * ${number(tips.strands.apart)}, ${number(tips.strands.wide)}));
  float body = mix(bell(x, 0.0, 0.5), mix(bell(x, 0.0, 0.62), strands, ${number(tips.strands.share)}), open) * (1.0 - smoothstep(0.6, 1.0, abs(vRope.x)));
  vec3 torn = texture2D(tSpray, vec2(x * ${number(tips.wisps.across)} + vSide * 0.29, metre / ${number(tips.wisps.metres)})).rgb;
  float wisps = mix(1.0, smoothstep(${pair(tips.wisps.range)}, torn.b * 0.7 + torn.g * 0.3), open);
  float room = wander(metre / ${number(tips.gaps.metres[0])} + vSide * 17.0 + 200.0) * 0.62 + wander(metre / ${number(tips.gaps.metres[1])} + vSide * 41.0 + 500.0) * 0.38;
  float alpha = ${number(tips.opacity)} * mix(${number(tips.dim)}, 1.0, uDaylight) * clamp(load * body * wisps * mix(1.0, smoothstep(${pair(tips.gaps.cut)}, room), smoothstep(${pair(tips.gaps.from)}, gone)), 0.0, 1.0);
  if (alpha < 0.002) discard;
  vec3 toEye = cameraPosition - vPlace;
  float away = max(length(toEye), 0.1);
  vec3 view = toEye / away, normal = normalize(view * sqrt(max(1.0 - vRope.x * vRope.x, 0.04)) + vAside * vRope.x);
  gl_FragColor = vec4(throughAir(veilLit(normal, view, ${number(tips.thick)}, torn.g), away) * alpha, alpha);
}`;

const TRACK_VERTEX = `${CRAFT_GLSL}
varying vec4 vTrack;
varying vec3 vPlace;
void main(){
  int last = trailLast(), back = min(int(position.y + 0.5), last);
  vec4 at = trailAt(0, back), run = trailAt(1, back), force = trailAt(2, back), more = trailAt(3, back);
  mat3 pose = poseOf(at.w, run.w, force.x);
  float age = max(uClock - run.y, 0.0);
  vPlace = at.xyz + pose * vec3(position.z * ${number(tracks.at)} + position.x * ${number(tracks.half)}, ${number(tracks.lift)}, 0.0);
  vTrack = vec4(position.x, run.x, smoothstep(0.0, 0.3, more.z) * more.z * (1.0 - smoothstep(0.4, 1.0, age / ${number(tracks.lasts)})), position.z);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const TRACK_FRAGMENT = `uniform sampler2D tSpray;
${CRAFT_GLSL}
varying vec4 vTrack;
varying vec3 vPlace;
void main(){
  float ragged = texture2D(tSpray, vec2(vTrack.x * 0.12 + vTrack.w * 0.3, vTrack.y) / ${vector(tracks.run)}).b, edge = 1.0 - smoothstep(0.55, 1.0, abs(vTrack.x) + (ragged - 0.5) * 0.7);
  float wet = vTrack.z * edge * smoothstep(0.1, 0.5, ragged + vTrack.z * 0.6);
  if (wet < 0.004) discard;
  vec3 toEye = normalize(cameraPosition - vPlace);
  float mirror = pow(max(1.0 - abs(toEye.y), 0.0), 4.0);
  gl_FragColor = vec4(skyTone() * wet * (${number(tracks.sheen)} + mirror * 0.55), wet * mix(${number(tracks.dark)}, 0.8, mirror));
}`;

export function threadGeometry(rows: number = TRAIL.samples): THREE.BufferGeometry {
  const places: number[] = [], faces: number[] = [];
  for (const side of [-1, 1]) for (let row = 0; row < rows; row++) {
    const at = places.length / 3;
    places.push(-1, row, side, 1, row, side);
    if (row < rows - 1) faces.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(places, 3)).setIndex(faces);
}

function build(uniforms: CraftUniforms, geometry: THREE.BufferGeometry, name: string, vertexShader: string, fragmentShader: string, order: number): THREE.Mesh[] {
  const material = new THREE.ShaderMaterial({ name, uniforms: { ...uniforms }, vertexShader, fragmentShader, fog: true, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  return Array.from({ length: TRAIL.bodies }, (_, body) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `${name}-${body}`;
    mesh.renderOrder = order;
    mesh.layers.set(UNREFLECTED_LAYER);
    drawFor(mesh, material, uniforms, body);
    return mesh;
  });
}

export interface Threads {
  readonly tips: readonly THREE.Mesh[];
  readonly tracks: readonly THREE.Mesh[];
}

export function buildThreads(uniforms: CraftUniforms): Threads {
  return { tips: build(uniforms, threadGeometry(tips.rows), tips.name, TIP_VERTEX, TIP_FRAGMENT, tips.order), tracks: build(uniforms, threadGeometry(), tracks.name, TRACK_VERTEX, TRACK_FRAGMENT, tracks.order) };
}

export const THREAD_SHADERS = { tip: [TIP_VERTEX, TIP_FRAGMENT], track: [TRACK_VERTEX, TRACK_FRAGMENT] } as const;
