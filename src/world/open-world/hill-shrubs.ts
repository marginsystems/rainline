import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { blocksNear, type World } from '../../../sim/world/world.ts';
import { filteredLeafAlpha } from '../../render/foliage-coverage.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { grassMaskAt, hillsHeightAt } from './lush-grass.ts';

export const HILL_SHRUBS = {
  colourUrl: 'textures/chaparral-impostor.webp',
  normalUrl: 'textures/chaparral-impostor-normal.webp',
  contactUrl: 'textures/chaparral-contact.png',
  contactReach: 1.3,
  contactOpacity: 0.8,
  contactLift: 0.03,
  normalStep: 0.8,
  seed: 523,
  views: 12,
  frames: [2.5403, 2.0539, 1.9822, 1.4663, 1.1254],
  variantShare: [0.3, 0.25, 0.2, 0.15, 0.1],
  minHillHeight: 10,
  cellMetres: 2.1,
  ring: [0.1, 0.93],
  rimFade: [0.78, 0.93],
  thicketMetres: 26,
  clumpMetres: 7.5,
  thicketWeight: 0.65,
  thicket: [0.4, 0.62],
  cover: 0.9,
  roadMargin: 6,
  scale: [1.1, 2],
  sink: 0.1,
  shade: [0.56, 0.86],
  warm: [0.92, 1, 0.7],
  dryShare: 0.22,
  dry: [1.18, 1.04, 0.7],
  roughness: 0.88,
  alphaTest: 0.42,
  normalScale: 0.6,
  flatNormal: [128, 128, 255, 255],
  blendBand: [0.3, 0.7],
  anisotropy: 4,
  tintRange: [0, 2],
} as const;

export const FIELD_SCRUB = {
  seed: 619,
  cellMetres: 3.2,
  broadMetres: 46,
  clumpMetres: 12,
  broadWeight: 0.6,
  patch: [0.62, 0.7],
  cover: 0.85,
  minGrass: 0.7,
  townClearance: 45,
  roadMargin: 7,
  scale: [0.7, 1.55],
  variantShare: [0.08, 0.14, 0.22, 0.28, 0.28],
  dryShare: 0.5,
} as const;

export interface HillShrub {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly variant: number;
  readonly scale: number;
  readonly tint: readonly [number, number, number];
}

const lattice = (x: number, z: number, seed: number): number => {
  const value = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453;
  return value - Math.floor(value);
};

export function valueNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = lattice(ix, iz, seed), b = lattice(ix + 1, iz, seed), c = lattice(ix, iz + 1, seed), d = lattice(ix + 1, iz + 1, seed);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function thicketDensity(x: number, z: number): number {
  const look = HILL_SHRUBS;
  const broad = valueNoise(x / look.thicketMetres, z / look.thicketMetres, look.seed);
  const clump = valueNoise(x / look.clumpMetres, z / look.clumpMetres, look.seed + 1);
  return smoothstep(look.thicket[0], look.thicket[1], broad * look.thicketWeight + clump * (1 - look.thicketWeight));
}

function pickVariant(roll: number, shares: readonly number[] = HILL_SHRUBS.variantShare): number {
  let total = 0;
  for (let index = 0; index < shares.length; index++) {
    total += shares[index] ?? 0;
    if (roll < total) return index;
  }
  return shares.length - 1;
}

function shrubTint(shadeRoll: number, dry: boolean): [number, number, number] {
  const look = HILL_SHRUBS;
  const value = look.shade[0] + (look.shade[1] - look.shade[0]) * shadeRoll;
  const hue = dry ? look.dry : look.warm;
  return [value * hue[0], value * hue[1], value * hue[2]];
}

export function planHillShrubs(world: World): HillShrub[] {
  const look = HILL_SHRUBS;
  const random = seededRandom(world.map.seed + look.seed);
  const shrubs: HillShrub[] = [];
  for (const mound of world.mounds) {
    if (mound.height < look.minHillHeight) continue;
    for (let gx = mound.x - mound.rx; gx < mound.x + mound.rx; gx += look.cellMetres) {
      for (let gz = mound.z - mound.rz; gz < mound.z + mound.rz; gz += look.cellMetres) {
        const x = gx + random() * look.cellMetres, z = gz + random() * look.cellMetres;
        const keep = random(), yaw = random() * Math.PI * 2, variantRoll = random(), scaleRoll = random(), shade = random(), dry = random();
        const r = Math.hypot((x - mound.x) / mound.rx, (z - mound.z) / mound.rz);
        if (r < look.ring[0] || r > look.ring[1]) continue;
        const rim = 1 - smoothstep(look.rimFade[0], look.rimFade[1], r);
        if (keep > thicketDensity(x, z) * rim * look.cover) continue;
        if (onAnyRoad(world.index, x, z, look.roadMargin)) continue;
        const variant = pickVariant(variantRoll);
        const scale = look.scale[0] + (look.scale[1] - look.scale[0]) * scaleRoll;
        const frame = look.frames[variant] ?? 1;
        const ground = hillsHeightAt(world.mounds, x, z);
        shrubs.push({ x, y: ground - look.sink * frame * scale, z, yaw, variant, scale, tint: shrubTint(shade, dry < look.dryShare) });
      }
    }
  }
  return shrubs;
}

export function fieldScrubDensity(x: number, z: number): number {
  const look = FIELD_SCRUB;
  const broad = valueNoise(x / look.broadMetres, z / look.broadMetres, look.seed);
  const clump = valueNoise(x / look.clumpMetres, z / look.clumpMetres, look.seed + 1);
  return smoothstep(look.patch[0], look.patch[1], broad * look.broadWeight + clump * (1 - look.broadWeight));
}

export function planFieldScrub(world: World): HillShrub[] {
  const look = FIELD_SCRUB;
  const random = seededRandom(world.map.seed + look.seed);
  const { minX, maxX, minZ, maxZ } = world.map.bounds;
  const tall = world.mounds.filter((mound) => mound.height >= HILL_SHRUBS.minHillHeight);
  const shrubs: HillShrub[] = [];
  for (let gx = minX; gx < maxX; gx += look.cellMetres) {
    for (let gz = minZ; gz < maxZ; gz += look.cellMetres) {
      const x = gx + random() * look.cellMetres, z = gz + random() * look.cellMetres;
      const keep = random(), yaw = random() * Math.PI * 2, variantRoll = random(), scaleRoll = random(), shade = random(), dry = random();
      if (keep > fieldScrubDensity(x, z) * look.cover) continue;
      if (tall.some((mound) => Math.hypot((x - mound.x) / mound.rx, (z - mound.z) / mound.rz) < HILL_SHRUBS.ring[1])) continue;
      if (onAnyRoad(world.index, x, z, look.roadMargin)) continue;
      if (blocksNear(world, x, z, look.townClearance).length > 0) continue;
      if (grassMaskAt(world, x, z).density < look.minGrass) continue;
      const variant = pickVariant(variantRoll, look.variantShare);
      const scale = look.scale[0] + (look.scale[1] - look.scale[0]) * scaleRoll;
      const frame = HILL_SHRUBS.frames[variant] ?? 1;
      const ground = hillsHeightAt(world.mounds, x, z);
      shrubs.push({ x, y: ground - HILL_SHRUBS.sink * frame * scale, z, yaw, variant, scale, tint: shrubTint(shade, dry < look.dryShare) });
    }
  }
  return shrubs;
}

const VERTEX_COMMON = `
attribute vec2 aShrub;
varying vec2 vFrameA;
varying vec2 vFrameB;
varying float vFrameBlend;
vec3 shrubCentre;
vec3 shrubRight;
vec3 shrubToward;
float shrubSize;
void shrubBasis() {
  shrubCentre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  shrubSize = length(instanceMatrix[0].xyz);
  vec3 toward = projectionMatrix[3][3] > 0.5 ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : cameraPosition - shrubCentre;
  toward.y = 0.0;
  shrubToward = length(toward) > 1e-4 ? normalize(toward) : vec3(0.0, 0.0, 1.0);
  shrubRight = vec3(shrubToward.z, 0.0, -shrubToward.x);
  float views = ${HILL_SHRUBS.views.toFixed(1)};
  float azimuth = atan(-shrubToward.z, shrubToward.x);
  float local = mod((azimuth - aShrub.x) / (6.28318530718 / views), views);
  float from = floor(local);
  vFrameBlend = smoothstep(${HILL_SHRUBS.blendBand[0].toFixed(2)}, ${HILL_SHRUBS.blendBand[1].toFixed(2)}, local - from);
  vec2 cell = vec2(1.0 / views, 1.0 / ${HILL_SHRUBS.frames.length.toFixed(1)});
  float row = ${(HILL_SHRUBS.frames.length - 1).toFixed(1)} - aShrub.y;
  vFrameA = vec2(mod(from, views), row) * cell;
  vFrameB = vec2(mod(from + 1.0, views), row) * cell;
}
vec3 shrubWorld(vec3 local) {
  return shrubCentre + shrubRight * local.x * shrubSize + vec3(0.0, local.y * shrubSize, 0.0);
}
`;

const FRAGMENT_COMMON = `
varying vec2 vFrameA;
varying vec2 vFrameB;
varying float vFrameBlend;
const vec2 shrubCell = vec2(1.0 / ${HILL_SHRUBS.views.toFixed(1)}, 1.0 / ${HILL_SHRUBS.frames.length.toFixed(1)});
vec4 shrubSample(sampler2D atlas, vec2 uv) {
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec2 frame = (dither < vFrameBlend ? vFrameB : vFrameA) + clamp(uv, 0.0, 1.0) * shrubCell;
  return textureGrad(atlas, frame, dFdx(uv) * shrubCell, dFdy(uv) * shrubCell);
}
`;

function billboardVertex(source: string, lit: boolean): string {
  let shader = source
    .replace('#include <common>', `#include <common>\n${VERTEX_COMMON}`)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nshrubBasis();')
    .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(shrubWorld(transformed), 1.0);\ngl_Position = projectionMatrix * mvPosition;');
  if (lit) {
    shader = shader
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nshrubBasis();\ntransformedNormal = normalize(mat3(viewMatrix) * shrubToward);')
      .replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(shrubWorld(transformed), 1.0);');
  }
  return shader;
}

function frameFragment(source: string): string {
  return filteredLeafAlpha(source)
    .replace('#include <common>', `#include <common>\n${FRAGMENT_COMMON}`)
    .replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'shrubSample( map, vMapUv )'))
    .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv )', 'shrubSample( normalMap, vNormalMapUv )'))
    .replaceAll('fwidth(vMapUv)', 'fwidth(vMapUv) * shrubCell');
}

function shrubTexture(url: string, colour: boolean, ready: (texture: THREE.Texture) => void): void {
  new THREE.TextureLoader().load(url, (texture) => {
    texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.anisotropy = HILL_SHRUBS.anisotropy;
    ready(texture);
  }, undefined, (error: unknown) => console.warn(`Could not load ${url}.`, error));
}

export interface ShrubMaterials {
  readonly lit: THREE.Material;
  readonly depth: THREE.Material;
}

function shrubMaterials(): ShrubMaterials {
  const look = HILL_SHRUBS;
  const placeholder = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  placeholder.needsUpdate = true;
  const flatNormal = new THREE.DataTexture(new Uint8Array(look.flatNormal), 1, 1);
  flatNormal.needsUpdate = true;
  const lit = new THREE.MeshStandardMaterial({
    map: placeholder, normalMap: flatNormal, normalScale: new THREE.Vector2(look.normalScale, look.normalScale),
    roughness: look.roughness, alphaTest: look.alphaTest, alphaToCoverage: true, side: THREE.DoubleSide,
  });
  lit.customProgramCacheKey = () => 'hill-shrub-impostor';
  lit.onBeforeCompile = (shader) => {
    shader.vertexShader = billboardVertex(shader.vertexShader, true);
    shader.fragmentShader = frameFragment(shader.fragmentShader);
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: placeholder, alphaTest: look.alphaTest, side: THREE.DoubleSide });
  depth.customProgramCacheKey = () => 'hill-shrub-impostor-depth';
  depth.onBeforeCompile = (shader) => {
    shader.vertexShader = billboardVertex(shader.vertexShader, false);
    shader.fragmentShader = frameFragment(shader.fragmentShader);
  };
  shrubTexture(look.colourUrl, true, (texture) => {
    lit.map = texture;
    depth.map = texture;
    placeholder.dispose();
    lit.needsUpdate = true;
    depth.needsUpdate = true;
  });
  shrubTexture(look.normalUrl, false, (texture) => {
    lit.normalMap = texture;
    flatNormal.dispose();
    lit.needsUpdate = true;
  });
  return { lit, depth };
}

export function shrubBatch(shrubs: readonly HillShrub[], materials: ShrubMaterials): THREE.InstancedMesh {
  const look = HILL_SHRUBS;
  const geometry = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const attribute = new Float32Array(shrubs.length * 2);
  shrubs.forEach((shrub, index) => {
    attribute[index * 2] = shrub.yaw;
    attribute[index * 2 + 1] = shrub.variant;
  });
  geometry.setAttribute('aShrub', new THREE.InstancedBufferAttribute(attribute, 2));
  const mesh = new THREE.InstancedMesh(geometry, materials.lit, Math.max(1, shrubs.length));
  mesh.name = 'Hillside chaparral';
  mesh.customDepthMaterial = materials.depth;
  const matrix = new THREE.Matrix4(), colour = new THREE.Color();
  shrubs.forEach((shrub, index) => {
    const size = (look.frames[shrub.variant] ?? 1) * shrub.scale;
    matrix.makeScale(size, size, size).setPosition(shrub.x, shrub.y, shrub.z);
    mesh.setMatrixAt(index, matrix);
    mesh.setColorAt(index, colour.setRGB(clamp(shrub.tint[0], look.tintRange[0], look.tintRange[1]), clamp(shrub.tint[1], look.tintRange[0], look.tintRange[1]), clamp(shrub.tint[2], look.tintRange[0], look.tintRange[1])));
  });
  mesh.count = shrubs.length;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  return mesh;
}

export function groundNormal(world: World, x: number, z: number): THREE.Vector3 {
  const step = HILL_SHRUBS.normalStep;
  const east = hillsHeightAt(world.mounds, x + step, z) - hillsHeightAt(world.mounds, x - step, z);
  const south = hillsHeightAt(world.mounds, x, z + step) - hillsHeightAt(world.mounds, x, z - step);
  return new THREE.Vector3(-east, 2 * step, -south).normalize();
}

export function contactDecals(world: World, shrubs: readonly HillShrub[], material: THREE.Material): THREE.InstancedMesh {
  const look = HILL_SHRUBS;
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const decals = new THREE.InstancedMesh(plane, material, Math.max(1, shrubs.length));
  decals.name = 'Chaparral contact shadows';
  const matrix = new THREE.Matrix4(), tilt = new THREE.Quaternion(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), position = new THREE.Vector3(), size = new THREE.Vector3();
  shrubs.forEach((shrub, index) => {
    const reach = (look.frames[shrub.variant] ?? 1) * shrub.scale * look.contactReach;
    const normal = groundNormal(world, shrub.x, shrub.z);
    tilt.setFromUnitVectors(up, normal).multiply(turn.setFromAxisAngle(up, shrub.yaw));
    position.set(shrub.x, hillsHeightAt(world.mounds, shrub.x, shrub.z) + look.contactLift, shrub.z);
    decals.setMatrixAt(index, matrix.compose(position, tilt, size.set(reach, 1, reach)));
  });
  decals.count = shrubs.length;
  decals.frustumCulled = false;
  decals.layers.set(UNREFLECTED_LAYER);
  return decals;
}

function contactMaterial(): THREE.Material {
  const look = HILL_SHRUBS;
  const material = new THREE.MeshBasicMaterial({
    color: 0x000000, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  new THREE.TextureLoader().load(look.contactUrl, (texture) => {
    material.map = texture;
    material.opacity = look.contactOpacity;
    material.needsUpdate = true;
  }, undefined, () => {});
  return material;
}

export function buildHillShrubs(world: World): THREE.Group {
  const shrubs = [...planHillShrubs(world), ...planFieldScrub(world)];
  const group = new THREE.Group();
  group.name = 'Malibu chaparral';
  group.add(contactDecals(world, shrubs, contactMaterial()), shrubBatch(shrubs, shrubMaterials()));
  return group;
}
