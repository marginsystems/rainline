import * as THREE from 'three';
import { clamp, smoothstep } from '../../sim/math.ts';
import type { WheelFootprint } from '../../sim/suspension.ts';
import type { CarHull } from '../../sim/world/car-hull.ts';
import type { RivalNote } from './rival-pack.ts';

export const FOOT_SHADOW = {
  size: [3.2, 5.8],
  texels: [160, 288],
  corner: 0.4,
  gap: 0.13,
  flank: 0.5,
  wide: 0.8,
  tyre: { half: [0.15, 0.09], height: 0.24 },
  print: { half: [0.17, 0.13], height: 0.05 },
  border: 0.3,
  steepest: 0.2,
} as const;

export const FOOT_BY_DAY = {
  floor: { edge: [-0.2, 0.14], shade: 0.74 },
  tyre: { half: 0.15, beside: 0.13, lift: 0.08, shade: 0.92 },
  around: 0.62,
  bounce: [0.022, 0.0205, 0.019],
  sun: [1.8, 4.8],
  clouded: 0.78,
  aloft: 0.5,
} as const;
export const FOOT_BY_NIGHT = 1.22;
export const FOOT_ALOFT = { blur: 4.2, pale: 0.4, border: 0.16 } as const;

type Outline = Pick<CarHull, 'front' | 'rear' | 'halfWidth'>;
type Hubs = RivalNote['hubs'];

const covered = (away: number, height: number): number => 0.5 * (1 - away / Math.hypot(away, height));

function outside(x: number, z: number, wide: number, long: number, corner: number): number {
  const across = Math.abs(x) - wide + corner, along = Math.abs(z) - long + corner;
  return Math.hypot(Math.max(across, 0), Math.max(along, 0)) + Math.min(Math.max(across, along), 0) - corner;
}

export function footShade(x: number, z: number, { front, rear, halfWidth }: Outline, hubs: Hubs): number {
  const { corner, gap, flank, tyre, print } = FOOT_SHADOW, body = outside(x, z - (front + rear) / 2, halfWidth, (front - rear) / 2, corner);
  let light = 1 - covered(body, body > 0 ? flank : gap), printed = 1;
  for (const [hubX, , hubZ] of [hubs.front, hubs.rear]) {
    const aside = Math.abs(x) - Math.abs(hubX), ahead = z - hubZ;
    light *= 1 - covered(outside(aside, ahead, ...tyre.half, 0), tyre.height);
    printed *= 1 - covered(outside(aside, ahead, ...print.half, 0), print.height);
  }
  return (1 - (1 - (1 - light) * FOOT_SHADOW.wide) * printed) * within(x, z);
}

const within = (x: number, z: number): number => smoothstep(0, FOOT_SHADOW.border, Math.min(FOOT_SHADOW.size[0] / 2 - Math.abs(x), FOOT_SHADOW.size[1] / 2 - Math.abs(z)));

export const floorShade = (x: number, z: number, { front, rear, halfWidth }: Outline): number =>
  (1 - smoothstep(...FOOT_BY_DAY.floor.edge, outside(x, z - (front + rear) / 2, halfWidth, (front - rear) / 2, FOOT_SHADOW.corner))) * within(x, z);

export const tyreShade = (x: number, z: number, hubs: Hubs): number => Math.max(...[hubs.front, hubs.rear].map(([hubX, radius, hubZ]) => {
  const { half, beside, lift } = FOOT_BY_DAY.tyre, away = Math.max(Math.abs(Math.abs(x) - Math.abs(hubX)) - half, 0), clear = (z - hubZ) ** 2 / (2 * radius);
  return (1 - smoothstep(0, beside, away)) * (1 - smoothstep(0, lift, clear));
}));

export const dayShade = (floor: number, tyre: number, around: number): number => 1 - (1 - floor * FOOT_BY_DAY.floor.shade) * (1 - tyre * FOOT_BY_DAY.tyre.shade) * (1 - around * FOOT_BY_DAY.around);

export function footShadow(outline: Outline, hubs: Hubs): THREE.DataTexture {
  const { size: [wide, long], texels: [across, down] } = FOOT_SHADOW, data = new Uint8Array(across * down * 4);
  for (let row = 0; row < down; row++) {
    for (let column = 0; column < across / 2; column++) {
      const x = ((column + 0.5) / across - 0.5) * wide, z = (0.5 - (row + 0.5) / down) * long;
      const texel = [floorShade(x, z, outline), tyreShade(x, z, hubs), 0, footShade(x, z, outline, hubs)].map((shade) => Math.round(shade * 255));
      data.set(texel, (row * across + column) * 4);
      data.set(texel, ((row + 1) * across - 1 - column) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, across, down);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function climbAcross(places: readonly number[], heights: ArrayLike<number>): number {
  const middle = places.reduce((sum, place) => sum + place, 0) / Math.max(places.length, 1);
  let rise = 0, run = 0;
  places.forEach((place, i) => {
    rise += (place - middle) * (heights[i] ?? 0);
    run += (place - middle) ** 2;
  });
  return run > 0 ? clamp(rise / run, -FOOT_SHADOW.steepest, FOOT_SHADOW.steepest) : 0;
}

export function layFoot(plane: THREE.Object3D, wheels: readonly Pick<WheelFootprint, 'x' | 'z'>[], heights: ArrayLike<number>, above: number): void {
  const across = climbAcross(wheels.map(({ x }) => x), heights), along = climbAcross(wheels.map(({ z }) => z), heights);
  plane.rotation.set(-Math.atan(along), 0, Math.atan(across));
  plane.position.y = above + Math.min(...wheels.map(({ x, z }, i) => (heights[i] ?? 0) - across * x - along * z));
}

export interface FootMaterial {
  readonly material: THREE.MeshBasicMaterial;
  setDay(day: number): void;
  setSun(sun: number): void;
  setDown(down: number): void;
}

export function sunShare(car: THREE.Object3D): number {
  let world = car;
  while (world.parent) world = world.parent;
  const sun = world.children.find((child) => child instanceof THREE.DirectionalLight);
  return sun instanceof THREE.DirectionalLight ? smoothstep(...FOOT_BY_DAY.sun, sun.intensity) : 1;
}

const decimal = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export function footMaterial(map: THREE.Texture, opacity: number, night: number = FOOT_BY_NIGHT, order = -4): FootMaterial {
  const byDay = { value: 0 }, inSun = { value: 1 }, onRoad = { value: 1 };
  const material = new THREE.MeshBasicMaterial({
    map, opacity, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: order, polygonOffsetUnits: order,
    blendEquationAlpha: THREE.ReverseSubtractEquation, blendSrcAlpha: THREE.ConstantAlphaFactor, blendDstAlpha: THREE.OneFactor,
  });
  material.customProgramCacheKey = () => `foot-by-day-${night}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uFootDay = byDay;
    shader.uniforms.uFootSun = inSun;
    shader.uniforms.uFootDown = onRoad;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFootDay;\nuniform float uFootSun;\nuniform float uFootDown;')
      .replace('#include <map_fragment>', `vec4 sampledDiffuseColor = texture2D( map, vMapUv, (1.0 - uFootDown) * ${decimal(FOOT_ALOFT.blur)} );
diffuseColor *= sampledDiffuseColor;
vec2 footBorder = smoothstep(vec2(0.0), vec2(${decimal(FOOT_ALOFT.border)}), min(vMapUv, 1.0 - vMapUv));
float footWithin = mix(footBorder.x * footBorder.y, 1.0, uFootDown), footAloft = mix(${decimal(FOOT_BY_DAY.aloft)}, 1.0, uFootDown) * footWithin, footLit = mix(${decimal(FOOT_BY_DAY.clouded)}, 1.0, uFootSun);
diffuseColor.rgb = vec3(${FOOT_BY_DAY.bounce.map(decimal).join(', ')}) * uFootDay * footLit;
diffuseColor.a = mix(min(diffuseColor.a * ${decimal(night)} * mix(${decimal(FOOT_ALOFT.pale)}, 1.0, uFootDown) * footWithin, opacity), (1.0 - (1.0 - sampledDiffuseColor.r * ${decimal(FOOT_BY_DAY.floor.shade)} * footLit * footAloft) * (1.0 - sampledDiffuseColor.g * ${decimal(FOOT_BY_DAY.tyre.shade)} * footLit * uFootDown) * (1.0 - sampledDiffuseColor.a * ${decimal(FOOT_BY_DAY.around)} * footAloft)) * opacity / ${decimal(opacity)}, uFootDay);`);
  };
  return {
    material,
    setDay(day) {
      byDay.value = day;
      material.blendAlpha = day;
      material.blending = day > 0 ? THREE.CustomBlending : THREE.NormalBlending;
    },
    setSun(sun) { inSun.value = sun; },
    setDown(down) { onRoad.value = down; },
  };
}
