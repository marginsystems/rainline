import * as THREE from 'three';
import { clamp, damp, smoothstep } from '../../sim/math.ts';
import { stepSpring, type SpringState } from '../ui-spring.ts';
import { glslNumber } from './mirage/glsl.ts';

export const TYRE = {
  material: 'Tyre',
  rest: 0.024,
  least: 0.007,
  most: 0.12,
  rate: 11.5,
  power: { full: 15, share: 0.009 },
  bend: { full: 18, share: 0.012 },
  push: 0.005,
  landing: { gain: 0.54, hardest: 10, spring: { response: 0.262, dampingFraction: 0.55 } },
  drag: { bend: 0.008, slide: 0.004, slideSpeed: 6 },
  swell: { share: 0.7, soft: 0.06 },
  room: 0.8,
  soft: 0.7,
  flank: 0.6,
  near: [0.7, 0.985],
  low: [0.1, 0.96],
  far: 0.25,
} as const;

export interface TyreShape {
  readonly rim: number;
  readonly tread: number;
  readonly half: number;
}

export interface TyreSkin {
  readonly shape: TyreShape;
  readonly uTyreRoad: THREE.IUniform<THREE.Vector4>;
  readonly uTyreShape: THREE.IUniform<THREE.Vector3>;
  readonly uTyreGive: THREE.IUniform<THREE.Vector2>;
}

export interface TyreLoad {
  readonly longAccel: number;
  readonly latAccel: number;
  readonly sideways: number;
  readonly push: number;
  readonly grounded: boolean;
  readonly height: number;
  readonly landing: number;
}

export interface TyreLoads {
  readonly drag: number;
  readonly landed: number;
  share(front: boolean, side: number): number;
  step(load: TyreLoad, dt: number): void;
  reset(): void;
}

const ROUND = Math.sqrt(1 + TYRE.soft) - 1;

const pair = (from: readonly [number, number]): string => from.map(glslNumber).join(', ');

const DECLARE = `
uniform vec4 uTyreRoad;
uniform vec3 uTyreShape;
uniform vec2 uTyreGive;
vec3 tyreGive(vec3 p, out float slant) {
  float radius = max(length(p.yz), 0.001), wall = max(uTyreShape.y - uTyreShape.x, 0.001);
  float up = clamp((radius - uTyreShape.x) / wall, 0.0, 1.0), down = -dot(p.yz, uTyreRoad.yz) / radius;
  float under = uTyreShape.y * down - p.x * uTyreRoad.x - uTyreRoad.w, sink = max(uTyreShape.y - uTyreRoad.w, 0.0);
  float press = 0.5 * (under + sqrt(under * under + sink * sink * ${glslNumber(TYRE.soft)}) - sink * ${glslNumber(ROUND)}), carcass = up * up * (3.0 - 2.0 * up);
  float swell = clamp(p.x / (uTyreShape.z * ${glslNumber(TYRE.flank)}), -1.0, 1.0) * uTyreGive.x * smoothstep(${pair(TYRE.near)}, down);
  float drag = uTyreGive.y * mix(${glslNumber(TYRE.far)}, 1.0, smoothstep(${pair(TYRE.low)}, down));
  slant = (swell * PI * cos(PI * up) + drag * 6.0 * up * (1.0 - up)) / wall;
  p.x += swell * sin(PI * up) + drag * carcass;
  return p + uTyreRoad.xyz * max(press * carcass, -dot(p, uTyreRoad.xyz) - uTyreRoad.w);
}`;

const NORMAL = `
float tyreSlant;
vec3 tyrePlace = tyreGive(position, tyreSlant);
objectNormal.yz -= objectNormal.x * tyreSlant * position.yz / max(length(position.yz), 0.001);`;

function after(source: string, target: string, extra: string): string {
  if (!source.includes(target)) throw new Error(`the tyre shader has no ${target}`);
  return source.replace(target, `${target}\n${extra}`);
}

export const tyreVertex = (source: string): string => after(after(after(source, '#include <common>', DECLARE), '#include <beginnormal_vertex>', NORMAL), '#include <begin_vertex>', 'transformed = tyrePlace;');

export function giveTyre(point: THREE.Vector3, { shape: { rim, tread, half }, uTyreRoad, uTyreGive }: TyreSkin): number {
  const { x: nx, y: ny, z: nz, w: gap } = uTyreRoad.value, { x: bulge, y: shift } = uTyreGive.value;
  const radius = Math.max(Math.hypot(point.y, point.z), 0.001), wall = Math.max(tread - rim, 0.001), up = clamp((radius - rim) / wall, 0, 1);
  const down = -(point.y * ny + point.z * nz) / radius, under = tread * down - point.x * nx - gap;
  const sink = Math.max(tread - gap, 0), press = (under + Math.sqrt(under * under + sink * sink * TYRE.soft) - sink * ROUND) / 2;
  const carcass = smoothstep(0, 1, up), swell = clamp(point.x / (half * TYRE.flank), -1, 1) * bulge * smoothstep(...TYRE.near, down);
  const drag = shift * (TYRE.far + (1 - TYRE.far) * smoothstep(...TYRE.low, down));
  point.x += swell * Math.sin(Math.PI * up) + drag * carcass;
  const lift = Math.max(press * carcass, -(point.x * nx + point.y * ny + point.z * nz) - gap);
  point.set(point.x + nx * lift, point.y + ny * lift, point.z + nz * lift);
  return (swell * Math.PI * Math.cos(Math.PI * up) + drag * 6 * up * (1 - up)) / wall;
}

export function tyreShapeOf(geometry: THREE.BufferGeometry): TyreShape {
  const place = geometry.getAttribute('position');
  let rim = Number.POSITIVE_INFINITY, tread = 0, half = 0;
  for (let i = 0; i < place.count; i++) {
    const radius = Math.hypot(place.getY(i), place.getZ(i));
    rim = Math.min(rim, radius);
    tread = Math.max(tread, radius);
    half = Math.max(half, Math.abs(place.getX(i)));
  }
  return { rim, tread, half };
}

export function softTyre(material: THREE.Material, shape: TyreShape): TyreSkin {
  const skin: TyreSkin = {
    shape,
    uTyreRoad: { value: new THREE.Vector4(0, 1, 0, shape.tread) },
    uTyreShape: { value: new THREE.Vector3(shape.rim, shape.tread, shape.half) },
    uTyreGive: { value: new THREE.Vector2() },
  };
  const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    const { uTyreRoad, uTyreShape, uTyreGive } = skin;
    Object.assign(shader.uniforms, { uTyreRoad, uTyreShape, uTyreGive });
    shader.vertexShader = tyreVertex(shader.vertexShader);
  };
  material.customProgramCacheKey = () => `${key()}|tyre`;
  return skin;
}

export function softWheel(wheel: THREE.Object3D): TyreSkin | null {
  let skin: TyreSkin | null = null;
  for (const child of wheel.getObjectsByProperty('isMesh', true)) {
    if (skin || !(child instanceof THREE.Mesh) || !(child.material instanceof THREE.Material) || child.material.name !== TYRE.material) continue;
    child.material = child.material.clone();
    skin = softTyre(child.material, tyreShapeOf(child.geometry));
  }
  return skin;
}

const turned = new THREE.Quaternion(), way = new THREE.Vector3();

export const tyreSink = ({ tread, rim }: TyreShape, share: number, flat: number): number => Math.min(share * tread + flat, (tread - rim) * TYRE.room);

export function pressTyre(skin: TyreSkin, pivot: THREE.Object3D, spin: THREE.Object3D, sink: number, drag: number, slopeX = 0, slopeZ = 0): void {
  way.set(-slopeX, 1, -slopeZ).normalize();
  const gap = (skin.shape.tread - sink) * way.y;
  way.applyQuaternion(turned.copy(pivot.quaternion).multiply(spin.quaternion).invert());
  skin.uTyreRoad.value.set(way.x, way.y, way.z, gap);
  skin.uTyreGive.value.set(TYRE.swell.share * sink / (1 + sink / TYRE.swell.soft), drag * Math.cos(pivot.rotation.y) * Math.min(1, sink / (TYRE.rest * skin.shape.tread)));
}

export function createTyreLoads(): TyreLoads {
  const thud: SpringState = { x: 0, v: 0 };
  let power = 0, bend = 0, slide = 0, push = 0, weight = 1, fall = 0, height = Number.NaN, flying = false, landed = 0, heard = 0;
  return {
    get landed() { return landed; },
    get drag() { return TYRE.drag.bend * bend - TYRE.drag.slide * slide; },
    share(front, side) {
      const load = TYRE.rest + (front ? -1 : 1) * TYRE.power.share * power - Math.sign(side) * TYRE.bend.share * bend + (front ? 0 : TYRE.push * push);
      return clamp(weight * Math.max(load, TYRE.least) + thud.x, 0, TYRE.most);
    },
    step(load, dt) {
      landed = 0;
      if (dt <= 0) return;
      const told = load.landing === heard ? 0 : load.landing;
      heard = load.landing;
      if (load.grounded) {
        landed = Math.min(TYRE.landing.hardest, Math.max(told, flying ? fall : 0));
        thud.v += landed * TYRE.landing.gain;
        fall = 0;
      } else fall = Number.isFinite(height) ? Math.max(0, (height - load.height) / dt) : 0;
      flying = !load.grounded;
      height = load.height;
      stepSpring(thud, 0, TYRE.landing.spring, dt);
      weight = damp(weight, load.grounded ? 1 : 0, TYRE.rate, dt);
      power = damp(power, clamp(load.longAccel / TYRE.power.full, -1, 1), TYRE.rate, dt);
      bend = damp(bend, clamp(load.latAccel / TYRE.bend.full, -1, 1), TYRE.rate, dt);
      slide = damp(slide, clamp(load.sideways / TYRE.drag.slideSpeed, -1, 1), TYRE.rate, dt);
      push = damp(push, load.push, TYRE.rate, dt);
    },
    reset() {
      thud.x = thud.v = power = bend = slide = push = fall = landed = heard = 0;
      weight = 1;
      flying = false;
      height = Number.NaN;
    },
  };
}
