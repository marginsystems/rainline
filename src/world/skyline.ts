import * as THREE from 'three';
import { locate, sampleAt, type Track } from '../../sim/track.ts';
import { boxes, type BoxPlacement } from './coast/ribbon.ts';
import { between, seededRandom, type Random } from './random.ts';
import { surfaceMaps, surfaceUrl, tiledTexture } from './surfaces.ts';
import { bannerTexture } from './textures.ts';

export const SKYLINE = {
  towers: 230,
  centre: [-10, 70],
  innerRadius: 440,
  outerRadius: 900,
  trackClearance: 125,
  facadeTileMetres: 2.1,
  streetSpacing: 64,
  maxStreetBlocks: 36,
  streetSetback: [18, 52],
  streetWidth: [18, 30],
  streetDepth: [12, 20],
  streetHeight: [9, 26],
  streetPadding: 7,
  roofHousing: [5.2, 1.95, 4.4],
  canopySize: [6.4, 0.34, 2.34],
  canopyHeight: 3.4,
  roofTin: 0x686b68,
  litShare: 0.2,
  officeFloorBoost: 2.4,
  officeShare: 0.45,
  darkFloorShare: 0.3,
  wall: [0.013, 0.014, 0.018],
  wallSpread: 0.7,
  glass: [0.012, 0.017, 0.027],
  streetGlow: [0.06, 0.038, 0.018],
  streetGlowMetres: 30,
  windowGain: 1.05,
  crownGain: 1,
  crownMetres: 1.8,
  crownColours: [[0.5, 0.45, 0.36], [0.32, 0.36, 0.44], [0.6, 0.42, 0.22], [0.14, 0.14, 0.15], [0.14, 0.14, 0.15]],
  beaconColour: [3.2, 0.25, 0.2],
  beaconMetres: 3,
  spireMetres: 3,
  setbackShare: 0.72,
  topShare: 0.5,
  spireShare: 0.35,
  billboards: 12,
  billboardSize: [34, 13],
  billboardGain: 2.6,
  billboardWords: ['KALDERA', 'RAINLINE', 'NOVA', 'DRIFT 24H'],
} as const;

export interface TowerBox {
  readonly x: number;
  readonly z: number;
  readonly base: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly yaw: number;
  readonly seed: number;
  readonly facadeForm?: number;
  readonly crown: readonly [number, number, number];
}

export const TOWER_FACADES = [
  { module: [2.8, 3.6], opening: [0.23, 0.27, 0.79, 0], podiumBay: 4.5, podiumWidth: 0.49, podiumHeight: 0.48 },
  { module: [3.7, 3.1], opening: [0.046, 0.35, 0.76, 0.42], podiumBay: 7.15, podiumWidth: 0.9, podiumHeight: 0.37 },
  { module: [2, 4.14], opening: [0.21, 0.15, 0.94, 0], podiumBay: 3.75, podiumWidth: 0.47, podiumHeight: 0.71 },
  { module: [4.45, 3.78], opening: [0.08, 0.11, 0.92, 0.92], podiumBay: 6.25, podiumWidth: 0.81, podiumHeight: 0.74 },
] as const;

export function towerFacadeStyle(x: number, z: number): number {
  let hash = Math.imul(Math.round(x * 12), 0x27d4eb2d) ^ Math.imul(Math.round(z * 12), 0x165667b1);
  hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b);
  return ((hash ^ (hash >>> 13)) >>> 0) % TOWER_FACADES.length;
}

const TOWER_VERTEX = `#include <common>
#include <fog_pars_vertex>
attribute float aSeed; attribute vec3 aCrown; attribute float aStreet; attribute float aStyle; attribute vec2 aWindowModule; attribute vec4 aOpening;
varying vec2 vWindow; varying float vSeed; varying float vRoof; varying float vRise; varying float vBelowTop; varying float vAboveBase; varying vec3 vCrown;
varying vec2 vCladding; varying float vStreet; varying float vFaceLight;
varying vec4 vOpening; varying float vFacadeStyle;
void main(){
  vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vec2 face = abs(normal.x) > 0.5 ? size.zy : size.xy;
  vWindow = uv * max(vec2(1.0), floor(0.5 + face / aWindowModule));
  vOpening = aOpening;
  vFacadeStyle = aStyle;
  vCladding = uv * face / ${SKYLINE.facadeTileMetres.toFixed(2)};
  vStreet = aStreet;
  vec3 faceNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vFaceLight = 0.76 + 0.24 * max(dot(faceNormal, vec3(-0.48, 0.79, 0.38)), 0.0);
  vRoof = abs(normal.y);
  vRise = uv.y;
  vBelowTop = (1.0 - uv.y) * size.y;
  vAboveBase = (instanceMatrix * vec4(position, 1.0)).y;
  vSeed = aSeed;
  vCrown = aCrown;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const WARM_DIM = 'vec3(1.0, 0.6, 0.28)';
const WARM_BRIGHT = 'vec3(1.0, 0.85, 0.64)';
const COOL_OFFICE = 'vec3(0.74, 0.87, 1.0)';

const TOWER_FRAGMENT = `#include <common>
#include <fog_pars_fragment>
uniform vec3 uWall; uniform vec3 uGlass; uniform vec3 uStreetGlow; uniform float uStreetGlowMetres; uniform float uWallSpread;
uniform float uLit; uniform float uOfficeBoost; uniform float uOfficeShare; uniform float uDarkFloors; uniform float uGain; uniform float uCrownGain; uniform float uCrownMetres;
uniform sampler2D uCladding; uniform float uDaylight;
varying vec2 vWindow; varying float vSeed; varying float vRoof; varying float vRise; varying float vBelowTop; varying float vAboveBase; varying vec3 vCrown;
varying vec2 vCladding; varying float vStreet; varying float vFaceLight;
varying vec4 vOpening; varying float vFacadeStyle;
float towerHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main(){
  vec2 cell = floor(vWindow), f = fract(vWindow);
  vec2 soft = max(fwidth(vWindow) * 1.2, vec2(0.0001));
  float officeMix = step(1.0 - uOfficeShare, towerHash(vec2(vSeed * 91.0, 3.0)));
  float office = max(officeMix * 0.65, step(0.24, vOpening.w));
  float floorSeed = towerHash(vec2(cell.y * 3.1, vSeed * 13.0));
  float floorOn = step(uDarkFloors, floorSeed);
  float share = uLit * mix(1.0, uOfficeBoost, office * step(0.62, floorSeed));
  float utility = (1.0 - step(0.5, mod(cell.y + floor(vSeed * 7.0), 7.0))) * step(5.0, cell.y);
  float lit = step(1.0 - share, towerHash(cell + vSeed * 31.0)) * floorOn * (1.0 - utility);
  float jamb = vOpening.x;
  float sill = vOpening.y;
  float head = vOpening.z;
  float across = smoothstep(jamb - soft.x, jamb + soft.x, f.x) * (1.0 - smoothstep(1.0 - jamb - soft.x, 1.0 - jamb + soft.x, f.x));
  float up = smoothstep(sill - soft.y, sill + soft.y, f.y) * (1.0 - smoothstep(head - soft.y, head + soft.y, f.y));
  float pane = across * up;
  vec3 warm = mix(${WARM_DIM}, ${WARM_BRIGHT}, towerHash(cell.yx + vSeed * 7.0));
  vec3 tint = mix(warm, ${COOL_OFFICE}, office * 0.85);
  float level = 0.12 + 1.1 * pow(max(towerHash(cell * 1.7 + 3.0), 0.0), 2.0);
  float blindHeight = mix(0.35, 0.78, towerHash(cell.yx * 2.3 + vSeed));
  float blind = mix(1.0, 0.32, step(0.36, towerHash(cell * 2.3 + vSeed)) * smoothstep(blindHeight - soft.y, blindHeight + soft.y, f.y));
  float mullion = 1.0 - (1.0 - smoothstep(0.021, 0.043 + soft.x, abs(f.x - 0.5))) * vOpening.w;
  vec3 panes = tint * lit * pane * level * blind * mullion * mix(0.73, 1.0, f.y);
  vec3 blurred = mix(${WARM_BRIGHT}, ${COOL_OFFICE}, office * 0.85) * share * (1.0 - uDarkFloors) * 0.3;
  float detail = 1.0 - smoothstep(0.3, 0.8, max(soft.x, soft.y));
  float curtainWall = step(1.5, vFacadeStyle);
  vec3 skin = mix(vec3(1.25, 1.11, 0.91), vec3(0.76, 1.03, 1.38), curtainWall);
  vec3 wall = uWall * skin * (1.0 + uWallSpread * (towerHash(vec2(vSeed * 17.0, 9.0)) - 0.5)) * (1.25 - 0.5 * vRise);
  vec3 cladding = texture2D(uCladding, vCladding).rgb;
  wall *= mix(vec3(1.0), 0.48 + cladding * 1.23, mix(0.44, 0.86, vStreet)) * vFaceLight * mix(1.0, 1.8, vStreet);
  wall += uStreetGlow * exp(-max(vAboveBase, 0.0) / uStreetGlowMetres) * (1.0 - vRoof);
  float facadeBay = towerHash(vec2(floor(cell.x / 3.0), vSeed * 67.0));
  wall *= mix(1.0, (0.83 + 0.24 * facadeBay) * mix(0.86, 1.04, 1.0 - up), detail * (1.0 - vRoof));
  vec3 glass = uGlass * skin * (0.5 + vRise + 0.13 * floorSeed) * pane * (1.0 - lit) * detail * (1.0 - vRoof) * mullion;
  vec3 colour = wall + glass + mix(blurred, panes, detail) * uGain * (1.0 - vRoof);
  float crown = (1.0 - smoothstep(uCrownMetres - 0.2, uCrownMetres + 0.2, vBelowTop)) * (1.0 - vRoof);
  colour += vCrown * uCrownGain * crown;
  if(uDaylight > 0.0) {
    vec3 stoneTint = mix(vec3(0.24, 0.25, 0.26), vec3(0.32, 0.30, 0.27), towerHash(vec2(vSeed * 19.0, 5.0)));
    vec3 dayWall = (stoneTint + cladding * 0.3) * skin * vFaceLight * mix(0.84, 1.06, vRise);
    vec3 reflectedSky = mix(vec3(0.10, 0.15, 0.19), vec3(0.33, 0.46, 0.56), vRise) * skin
      * (0.69 + 0.31 * mullion) * (0.77 + 0.23 * blind) * (1.0 - utility * 0.37);
    colour = mix(colour, mix(dayWall, reflectedSky, pane * detail * (1.0 - vRoof)), uDaylight);
  }
  gl_FragColor = vec4(colour, 1.0);
  #include <fog_fragment>
}`;

export function stack(random: Random, x: number, z: number, yaw: number, height: number, width: number, depth: number): TowerBox[] {
  const seed = random();
  const crown = SKYLINE.crownColours[Math.floor(random() * SKYLINE.crownColours.length)] ?? SKYLINE.crownColours[0];
  const dark: readonly [number, number, number] = [0, 0, 0];
  const setback = random() < SKYLINE.setbackShare, top = setback && random() < SKYLINE.topShare;
  const first = setback ? height * between(random, 0.5, 0.74) : height;
  const second = top ? height * between(random, 0.82, 0.93) : height;
  const boxes: TowerBox[] = [{ x, z, base: 0, width, depth, height: first, yaw, seed, crown: setback ? crown : dark }];
  if (setback) boxes.push({ x, z, base: first, width: width * 0.78, depth: depth * 0.78, height: second - first, yaw, seed: seed + 0.37, crown: top ? dark : crown });
  if (top) boxes.push({ x, z, base: second, width: width * 0.5, depth: depth * 0.5, height: height - second, yaw, seed: seed + 0.71, crown });
  return boxes;
}

export interface SkylinePlan {
  readonly boxes: TowerBox[];
  readonly streetBlocks: TowerBox[];
  readonly spires: { x: number; z: number; base: number; height: number }[];
  readonly billboards: { x: number; z: number; y: number; yaw: number }[];
}

function planStreetBlocks(track: Track): TowerBox[] {
  const random = seededRandom(173);
  const blocks: TowerBox[] = [];
  const stride = Math.max(1, Math.round(SKYLINE.streetSpacing / track.spacing));
  for (let index = Math.floor(stride / 2); index < track.samples.length && blocks.length < SKYLINE.maxStreetBlocks; index += stride) {
    const sample = sampleAt(track, index);
    const side = random() < 0.5 ? -1 : 1;
    const lateral = side * (track.wallOffset + between(random, ...SKYLINE.streetSetback));
    const x = sample.x + sample.nx * lateral, z = sample.z + sample.nz * lateral;
    const width = between(random, ...SKYLINE.streetWidth), depth = between(random, ...SKYLINE.streetDepth);
    const radius = Math.hypot(width, depth) / 2;
    if (Math.abs(locate(track, x, z, null).lateral) < track.wallOffset + radius) continue;
    if (blocks.some((block) => Math.hypot(block.x - x, block.z - z) < Math.hypot(block.width, block.depth) / 2 + radius + SKYLINE.streetPadding)) continue;
    const yaw = Math.atan2(-side * sample.nx, -side * sample.nz);
    const height = between(random, ...SKYLINE.streetHeight);
    blocks.push({ x, z, width, depth, yaw, height, base: 0, seed: random(), crown: [0, 0, 0] });
  }
  return blocks;
}

export function streetBuildingOccupies(blocks: readonly TowerBox[], x: number, z: number): boolean {
  return blocks.some((block) => {
    const dx = x - block.x, dz = z - block.z;
    const cos = Math.cos(block.yaw), sin = Math.sin(block.yaw);
    return Math.abs(dx * cos - dz * sin) < block.width / 2 + SKYLINE.streetPadding
      && Math.abs(dx * sin + dz * cos) < block.depth / 2 + SKYLINE.streetPadding;
  });
}

export function planSkyline(track: Track): SkylinePlan {
  const random = seededRandom(97);
  const plan: SkylinePlan = { boxes: [], streetBlocks: planStreetBlocks(track), spires: [], billboards: [] };
  let towers = 0;
  for (let attempt = 0; attempt < SKYLINE.towers * 8 && towers < SKYLINE.towers; attempt++) {
    const angle = random() * Math.PI * 2;
    const far = random();
    const radius = SKYLINE.innerRadius + (SKYLINE.outerRadius - SKYLINE.innerRadius) * far;
    const x = SKYLINE.centre[0] + Math.cos(angle) * radius, z = SKYLINE.centre[1] + Math.sin(angle) * radius;
    if (Math.abs(locate(track, x, z, null).lateral) < SKYLINE.trackClearance) continue;
    const height = between(random, 45, 115) + far * between(random, 20, 200);
    const width = between(random, 24, 48), depth = between(random, 24, 48);
    const signed = far < 0.25 && plan.billboards.length < SKYLINE.billboards;
    const facing = Math.atan2(SKYLINE.centre[0] - x, SKYLINE.centre[1] - z);
    const yaw = signed ? facing : random() * Math.PI;
    plan.boxes.push(...stack(random, x, z, yaw, height, width, depth));
    if (signed) plan.billboards.push({ x: x + Math.sin(facing) * (depth / 2 + 0.8), z: z + Math.cos(facing) * (depth / 2 + 0.8), y: Math.min(height * 0.5, 46), yaw: facing });
    if (height > 150 && random() < SKYLINE.spireShare) plan.spires.push({ x, z, base: height, height: between(random, 18, 44) });
    towers++;
  }
  return plan;
}

export function buildSkyline(plan: SkylinePlan): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uWall: { value: new THREE.Vector3(...SKYLINE.wall) }, uLit: { value: SKYLINE.litShare }, uDarkFloors: { value: SKYLINE.darkFloorShare },
      uGain: { value: SKYLINE.windowGain }, uCrownGain: { value: SKYLINE.crownGain }, uCrownMetres: { value: SKYLINE.crownMetres },
      uGlass: { value: new THREE.Vector3(...SKYLINE.glass) }, uStreetGlow: { value: new THREE.Vector3(...SKYLINE.streetGlow) }, uStreetGlowMetres: { value: SKYLINE.streetGlowMetres },
      uWallSpread: { value: SKYLINE.wallSpread }, uOfficeBoost: { value: SKYLINE.officeFloorBoost }, uOfficeShare: { value: SKYLINE.officeShare },
      uCladding: { value: tiledTexture(surfaceUrl('facade', 'diff'), true, 1, 1) },
      uDaylight: { value: 0 },
    }]),
    vertexShader: TOWER_VERTEX,
    fragmentShader: TOWER_FRAGMENT,
    fog: true,
  });
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const buildings = [...plan.boxes, ...plan.streetBlocks];
  const seeds = new Float32Array(buildings.length), crowns = new Float32Array(buildings.length * 3), street = new Float32Array(buildings.length);
  const styles = new Float32Array(buildings.length), modules = new Float32Array(buildings.length * 2), openings = new Float32Array(buildings.length * 4);
  const towers = new THREE.InstancedMesh(geometry, material, buildings.length);
  towers.name = 'Skyline facades';
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  buildings.forEach((box, i) => {
    rotation.setFromAxisAngle(up, box.yaw);
    towers.setMatrixAt(i, matrix.compose(position.set(box.x, box.base + box.height / 2, box.z), rotation, scale.set(box.width, box.height, box.depth)));
    seeds[i] = box.seed;
    crowns.set(box.crown, i * 3);
    street[i] = Number(i >= plan.boxes.length);
    const style = box.facadeForm ?? towerFacadeStyle(box.x, box.z);
    const facade = TOWER_FACADES[style] ?? TOWER_FACADES[0];
    styles[i] = style;
    modules.set(facade.module, i * 2);
    openings.set(facade.opening, i * 4);
  });
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
  geometry.setAttribute('aCrown', new THREE.InstancedBufferAttribute(crowns, 3));
  geometry.setAttribute('aStreet', new THREE.InstancedBufferAttribute(street, 1));
  geometry.setAttribute('aStyle', new THREE.InstancedBufferAttribute(styles, 1));
  geometry.setAttribute('aWindowModule', new THREE.InstancedBufferAttribute(modules, 2));
  geometry.setAttribute('aOpening', new THREE.InstancedBufferAttribute(openings, 4));
  towers.instanceMatrix.needsUpdate = true;
  towers.frustumCulled = false;

  const metal = new THREE.MeshBasicMaterial({ color: 0x06070c });
  const spires = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), metal, plan.spires.length);
  const beacons = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...SKYLINE.beaconColour) }), plan.spires.length);
  rotation.identity();
  plan.spires.forEach((spire, i) => {
    spires.setMatrixAt(i, matrix.compose(position.set(spire.x, spire.base + spire.height / 2, spire.z), rotation, scale.set(SKYLINE.spireMetres, spire.height, SKYLINE.spireMetres)));
    beacons.setMatrixAt(i, matrix.compose(position.set(spire.x, spire.base + spire.height + SKYLINE.beaconMetres / 2, spire.z), rotation, scale.setScalar(SKYLINE.beaconMetres)));
  });
  spires.frustumCulled = false;
  beacons.frustumCulled = false;
  group.add(towers, spires, beacons);

  const buildingDetails: BoxPlacement[] = [];
  for (const block of plan.streetBlocks) {
    const reach = block.depth / 2 + SKYLINE.canopySize[2] / 3;
    buildingDetails.push(
      { x: block.x, z: block.z, y: block.height + SKYLINE.roofHousing[1] / 2, yaw: block.yaw, size: SKYLINE.roofHousing },
      { x: block.x + Math.sin(block.yaw) * reach, z: block.z + Math.cos(block.yaw) * reach, y: SKYLINE.canopyHeight, yaw: block.yaw, size: SKYLINE.canopySize },
    );
  }
  const fittings = boxes(buildingDetails, new THREE.MeshStandardMaterial({ ...surfaceMaps('facade'), color: SKYLINE.roofTin, roughness: 0.92 }));
  fittings.receiveShadow = true;
  group.add(fittings);

  const board = new THREE.PlaneGeometry(...SKYLINE.billboardSize);
  const tints: readonly (readonly [number, number, number])[] = SKYLINE.crownColours;
  plan.billboards.forEach((billboard, i) => {
    const tint = tints[i % tints.length] ?? tints[0];
    const word = SKYLINE.billboardWords[i % SKYLINE.billboardWords.length] ?? 'RAINLINE';
    const sign = new THREE.Mesh(board, new THREE.MeshBasicMaterial({ map: bannerTexture(word), color: new THREE.Color().setRGB((tint?.[0] ?? 1) * SKYLINE.billboardGain * 0.5, (tint?.[1] ?? 1) * SKYLINE.billboardGain * 0.5, (tint?.[2] ?? 1) * SKYLINE.billboardGain * 0.5) }));
    sign.position.set(billboard.x, billboard.y, billboard.z);
    sign.rotation.y = billboard.yaw;
    group.add(sign);
  });
  return group;
}
