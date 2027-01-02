import * as THREE from 'three';
import { lerp } from '../../sim/math.ts';
import type { ExhaustBurn } from './exhaust-backfire.ts';
import { glslNumber, glslVector } from './mirage/glsl.ts';

export const EMBERS = {
  most: 40,
  burst: 13,
  burstSpread: 0.045,
  rate: { steady: 16, swell: 52 },
  boost: { life: [0.13, 0.28], jet: [11, 25], aside: 1.15, rise: [-0.4, 1.5] },
  pop: { count: [3, 8], life: [0.24, 0.44], jet: [8, 21], aside: 1.8, rise: [-6.4, 0.6] },
  drag: [5, 9],
  gravity: 9.8,
  size: [0.0028, 0.005],
  pixels: 0.75,
  exposure: 0.0042,
  behind: 0.12,
  floor: 0.02,
  bounce: 0.3,
  hot: [15, 7.4, 2.1],
  cool: [5, 0.95, 0.09],
  edge: 0.05,
  renderOrder: 5,
} as const;

const VERTEX = `
attribute vec3 aFrom;
attribute vec4 aBorn;
attribute vec4 aDrift;
uniform float uClock;
uniform float uFloor;
uniform float uHeight;
varying vec2 vAcross;
varying vec3 vHeat;
vec3 emberAt(float t) {
  float ease = (1.0 - exp(-aBorn.w * t)) / max(aBorn.w, 0.001);
  vec3 at = aFrom + vec3(aDrift.x * ease, aDrift.y * ease - ${glslNumber(EMBERS.gravity / 2)} * t * t, (aBorn.y - aBorn.z) * ease - aBorn.y * t);
  at.y = at.y < uFloor ? uFloor + (uFloor - at.y) * ${glslNumber(EMBERS.bounce)} : at.y;
  return at;
}
void main() {
  float t = uClock - aBorn.x, left = 1.0 - t / max(aDrift.z, 0.001);
  vAcross = position.xy * 2.0;
  vHeat = vec3(0.0);
  if (t < 0.0 || left <= 0.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 head = modelViewMatrix * vec4(emberAt(t), 1.0), tail = modelViewMatrix * vec4(emberAt(max(t - ${glslNumber(EMBERS.exposure)}, 0.0)), 1.0);
  float away = max(-head.z, 0.1), least = away * ${glslNumber(EMBERS.pixels * 2)} / max(projectionMatrix[1][1] * uHeight, 1.0), wide = max(aDrift.w, least);
  vec2 path = head.xy / away - tail.xy / max(-tail.z, 0.1);
  float far = length(path);
  vec2 way = far > 0.00001 ? path / far : vec2(0.0, 1.0);
  vec4 at = mix(tail, head, position.y + 0.5);
  at.xy += (vec2(way.y, -way.x) * position.x + way * position.y) * wide * 2.0;
  gl_Position = projectionMatrix * at;
  vHeat = mix(${glslVector(EMBERS.cool)}, ${glslVector(EMBERS.hot)}, left * left) * smoothstep(0.0, 0.3, left) * aDrift.w / wide;
}`;

const FRAGMENT = `
varying vec2 vAcross;
varying vec3 vHeat;
void main() {
  float glow = 1.0 - smoothstep(0.1, 1.0, length(vAcross));
  if (glow < ${glslNumber(EMBERS.edge)}) discard;
  gl_FragColor = vec4(vHeat * glow, 1.0);
}`;

type Throw = typeof EMBERS.boost | typeof EMBERS.pop;
const LONGEST = Math.max(EMBERS.boost.life[1], EMBERS.pop.life[1]);

export function createExhaustEmbers(outlets: readonly THREE.Object3D[], random: () => number = Math.random) {
  const mount = outlets[0], clock = { value: 0 }, height = { value: 1 }, viewport = new THREE.Vector4(), sparks: THREE.Mesh[] = [];
  const tips = outlets.map((outlet) => outlet.position.clone().sub(mount?.position ?? outlet.position));
  const from = new THREE.InstancedBufferAttribute(new Float32Array(EMBERS.most * 3), 3), born = new THREE.InstancedBufferAttribute(new Float32Array(EMBERS.most * 4), 4), drift = new THREE.InstancedBufferAttribute(new Float32Array(EMBERS.most * 4), 4);
  const between = ([low, high]: readonly [number, number]): number => lerp(low, high, random());
  let next = 0, debt = 0, latest = Number.NEGATIVE_INFINITY;
  if (mount) {
    const quad = new THREE.PlaneGeometry(1, 1), geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(quad.getIndex());
    geometry.setAttribute('position', quad.getAttribute('position'));
    for (const [name, attribute] of [['aFrom', from], ['aBorn', born], ['aDrift', drift]] as const) geometry.setAttribute(name, attribute.setUsage(THREE.DynamicDrawUsage));
    geometry.instanceCount = EMBERS.most;
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { uClock: clock, uFloor: { value: EMBERS.floor - mount.position.y }, uHeight: height },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    }));
    mesh.name = 'ExhaustEmbers';
    mesh.frustumCulled = mesh.visible = false;
    mesh.renderOrder = EMBERS.renderOrder;
    mesh.onBeforeRender = (renderer) => { height.value = Math.max(1, renderer.getCurrentViewport(viewport).w); };
    mount.add(mesh);
    sparks.push(mesh);
  }
  const spawn = (speed: number, thrown: Throw, pipe: number): void => {
    const tip = tips[pipe % Math.max(1, tips.length)], ago = random() * EMBERS.burstSpread;
    if (!tip) return;
    from.setXYZ(next, tip.x, tip.y, tip.z - EMBERS.behind);
    born.setXYZW(next, clock.value - ago, speed, between(thrown.jet), between(EMBERS.drag));
    drift.setXYZW(next, (random() * 2 - 1) * thrown.aside, between(thrown.rise), between(thrown.life) + ago, between(EMBERS.size));
    for (const attribute of [from, born, drift]) attribute.needsUpdate = true;
    next = (next + 1) % EMBERS.most;
    latest = clock.value;
  };
  return {
    sparks,
    reset() {
      debt = 0;
      latest = Number.NEGATIVE_INFINITY;
      for (const mesh of sparks) mesh.visible = false;
    },
    update(burn: ExhaustBurn, started: readonly number[], speed: number, dt: number) {
      const alight = clock.value - latest <= LONGEST;
      if (sparks.length === 0 || (burn.burn <= 0 && !burn.lit && started.length === 0 && !alight)) {
        for (const mesh of sparks) mesh.visible = false;
        return;
      }
      clock.value += dt;
      debt += (burn.lit ? EMBERS.burst : 0) + burn.burn * lerp(EMBERS.rate.steady, EMBERS.rate.swell, burn.swell) * dt;
      for (; debt >= 1; debt--) spawn(Math.max(0, speed), EMBERS.boost, next);
      for (const pipe of started) for (let left = Math.round(between(EMBERS.pop.count)); left > 0; left--) spawn(Math.max(0, speed), EMBERS.pop, pipe);
      for (const mesh of sparks) mesh.visible = true;
    },
  };
}
