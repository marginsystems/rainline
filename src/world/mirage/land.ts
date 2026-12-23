import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { openPack } from './pack.ts';

export interface LandNote {
  readonly half: number;
  readonly cells: number;
  readonly low: number;
  readonly high: number;
  readonly side: number;
}

export const LAND_LOOK = {
  file: 'mirage/coast/land.bin',
  folder: 'mirage/land',
  soilMetres: 3.4,
  soilFarMetres: 29,
  grassMetres: 7.5,
  grassFarMetres: 61,
  rockMetres: 9,
  rockFarMetres: 38,
  farFrom: [18, 110],
  soilTint: [1.38, 1.22, 1.02],
  siltTint: [1.86, 1.68, 1.42],
  grassTint: [0.62, 0.74, 0.66],
  grassGrey: 0.3,
  rockTint: [0.92, 1.02, 1.2],
  rockGrey: 0.55,
  rockPale: [1.12, 0.98, 0.82],
  scrubTint: [0.058, 0.07, 0.03],
  scrubShare: 0.7,
  scrubFrom: [140, 620],
  relief: { soil: 1.1, grass: 0.9, rock: 1.5 },
  roughness: 0.96,
  road: [-12.9, 17.4],
} as const;

export interface LandAssets {
  readonly geometry: THREE.BufferGeometry;
  readonly shore: Uint8Array;
  readonly note: LandNote;
  readonly normal: THREE.Texture;
  readonly mask: THREE.Texture;
  readonly ground: Readonly<Record<string, THREE.IUniform>>;
}

const loader = new THREE.TextureLoader();

export async function plainTexture(url: string, colour: boolean, repeat: boolean): Promise<THREE.Texture> {
  const texture = await loader.loadAsync(url);
  texture.flipY = false;
  texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = 16;
  texture.needsUpdate = true;
  return texture;
}

function landGeometry(buffer: ArrayBuffer): { readonly geometry: THREE.BufferGeometry; readonly shore: Uint8Array; readonly note: LandNote } {
  const pack = openPack<LandNote>(buffer, MeshoptDecoder), { note } = pack, packed = pack.part('vertices'), triangles = pack.part('triangles'), count = packed.length / 4;
  const positions = new Float32Array(count * 3), cut = new Uint8Array(count), side = new Float32Array(count), scale = note.half * 2 / note.cells;
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (packed[i * 4] ?? 0) * scale - note.half;
    positions[i * 3 + 1] = note.low + (packed[i * 4 + 1] ?? 0) / 65535 * (note.high - note.low);
    positions[i * 3 + 2] = (packed[i * 4 + 2] ?? 0) * scale - note.half;
    const held = packed[i * 4 + 3] ?? 0;
    cut[i] = held >= 32768 ? 255 : 0;
    side[i] = (held % 32768) / 32767 * note.side * 2 - note.side;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aCut', new THREE.BufferAttribute(cut, 1, true));
  geometry.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(triangles), 1));
  geometry.computeVertexNormals();
  return { geometry, shore: new Uint8Array(pack.part('shore')), note };
}

const GROUND_SHEETS = [
  ['tSoil', 'textures/field_soil_diff.jpg', true], ['tSoilRelief', 'textures/field_soil_nor_gl.jpg', false], ['tGrass', 'textures/hill_grass_diff.jpg', true], ['tGrassRelief', 'textures/hill_grass_nor_gl.jpg', false],
  ['tRock', 'mirage/land/sandstone-colour.webp', true], ['tRockRelief', 'mirage/land/sandstone-normal.webp', false],
] as const;

async function loadGround(): Promise<Record<string, THREE.IUniform>> {
  return Object.fromEntries(await Promise.all(GROUND_SHEETS.map(async ([name, url, colour]) => [name, { value: await plainTexture(url, colour, true) }] as const)));
}

export async function loadLand(): Promise<LandAssets> {
  const { file, folder } = LAND_LOOK;
  const [buffer, normal, mask, ground] = await Promise.all([
    fetch(file).then((response) => {
      if (!response.ok) throw new Error(`Missing ${file}`);
      return response.arrayBuffer();
    }),
    plainTexture(`${folder}/normal.webp`, false, false),
    plainTexture(`${folder}/mask.webp`, false, false),
    loadGround(),
    MeshoptDecoder.ready,
  ]);
  return { ...landGeometry(buffer), normal, mask, ground };
}

const float = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const triple = (value: readonly number[]): string => `vec3(${value.map(float).join(', ')})`;

export const GROUND_PARS = `
uniform sampler2D tSoil; uniform sampler2D tSoilRelief; uniform sampler2D tGrass; uniform sampler2D tGrassRelief; uniform sampler2D tRock; uniform sampler2D tRockRelief;
float groundLuma(vec3 rgb){ return dot(rgb, vec3(0.2126, 0.7152, 0.0722)); }
mat2 groundTurn(float angle){ float s = sin(angle), c = cos(angle); return mat2(c, -s, s, c); }
vec3 groundTwice(sampler2D image, vec2 near, vec2 far, float away){
  vec3 close = texture2D(image, near).rgb, wide = texture2D(image, far).rgb;
  return mix(close * mix(vec3(1.0), wide / max(vec3(groundLuma(wide)), vec3(0.02)), 0.35), wide, away);
}
vec3 rockSides(vec3 place, vec3 up, float away, out vec3 lean){
  vec3 share = abs(up) * abs(up);
  share.y *= 0.4;
  share /= max(share.x + share.y + share.z, 0.0001);
  vec2 east = vec2(place.z, -place.y), north = vec2(place.x, -place.y), top = place.xz;
  vec3 nearColour = texture2D(tRock, east / ${float(LAND_LOOK.rockMetres)}).rgb * share.x + texture2D(tRock, north / ${float(LAND_LOOK.rockMetres)} + 0.37).rgb * share.z + texture2D(tRock, top / ${float(LAND_LOOK.rockMetres)}).rgb * share.y;
  vec3 farColour = texture2D(tRock, east / ${float(LAND_LOOK.rockFarMetres)} + 0.21).rgb * share.x + texture2D(tRock, north / ${float(LAND_LOOK.rockFarMetres)}).rgb * share.z + texture2D(tRock, top / ${float(LAND_LOOK.rockFarMetres)}).rgb * share.y;
  vec3 a = texture2D(tRockRelief, east / ${float(LAND_LOOK.rockMetres)}).xyz * 2.0 - 1.0, b = texture2D(tRockRelief, north / ${float(LAND_LOOK.rockMetres)} + 0.37).xyz * 2.0 - 1.0;
  vec3 c = texture2D(tRockRelief, east / ${float(LAND_LOOK.rockFarMetres)} + 0.21).xyz * 2.0 - 1.0, d = texture2D(tRockRelief, north / ${float(LAND_LOOK.rockFarMetres)}).xyz * 2.0 - 1.0;
  a.xy += c.xy;
  b.xy += d.xy;
  lean = vec3(b.x * share.z, a.y * share.x + b.y * share.z, a.x * share.x) * ${float(LAND_LOOK.relief.rock)};
  return mix(nearColour * (0.55 + 0.9 * groundLuma(farColour) / 0.24 * 0.5), farColour, away) * ${triple(LAND_LOOK.rockTint)};
}
struct Ground { vec3 colour; vec3 up; };
Ground groundAt(vec3 place, vec3 up, vec3 mask, float metres){
  Ground made;
  float away = smoothstep(${LAND_LOOK.farFrom.map(float).join(', ')}, metres);
  vec2 plan = place.xz, turned = groundTurn(0.7) * plan;
  vec3 soil = groundTwice(tSoil, plan / ${float(LAND_LOOK.soilMetres)}, turned / ${float(LAND_LOOK.soilFarMetres)}, away);
  vec3 grass = groundTwice(tGrass, turned / ${float(LAND_LOOK.grassMetres)}, plan / ${float(LAND_LOOK.grassFarMetres)}, away * 0.7);
  float patches = groundLuma(texture2D(tGrass, plan / 173.0).rgb), green = smoothstep(0.0, 0.32, grass.g - grass.b);
  grass = mix(grass, vec3(groundLuma(grass)) * vec3(1.18, 1.02, 0.72), ${float(LAND_LOOK.grassGrey)}) * ${triple(LAND_LOOK.grassTint)};
  vec3 earth = soil * mix(${triple(LAND_LOOK.soilTint)}, ${triple(LAND_LOOK.siltTint)}, mask.g);
  float cover = smoothstep(0.0, 0.5, mask.b * 0.9 + 0.12 + green * 0.35 + (patches - 0.12) * 1.6 - mask.g * 0.35);
  vec3 colour = mix(earth, grass, cover);
  vec3 lean;
  vec3 stone = rockSides(place, up, away, lean);
  stone = mix(stone, groundLuma(stone) * ${triple(LAND_LOOK.rockPale)}, ${float(LAND_LOOK.rockGrey)});
  float bare = smoothstep(0.32, 0.62, mask.r + (groundLuma(stone) - 0.2) * 0.8 - green * 0.12);
  float brush = mask.b * smoothstep(${LAND_LOOK.scrubFrom.map(float).join(', ')}, metres);
  colour = mix(colour, stone, bare);
  colour = mix(colour, ${triple(LAND_LOOK.scrubTint)}, brush * ${float(LAND_LOOK.scrubShare)} * (1.0 - bare * 0.6));
  vec2 soilLean = (texture2D(tSoilRelief, plan / ${float(LAND_LOOK.soilMetres)}).xy * 2.0 - 1.0) * ${float(LAND_LOOK.relief.soil)};
  vec2 grassLean = (texture2D(tGrassRelief, turned / ${float(LAND_LOOK.grassMetres)}).xy * 2.0 - 1.0) * ${float(LAND_LOOK.relief.grass)};
  vec2 flatLean = mix(soilLean, grassLean, cover) * vec2(1.0, -1.0);
  made.colour = colour;
  made.up = normalize(up + mix(vec3(flatLean.x, 0.0, flatLean.y), lean, bare) * (1.0 - away * 0.55));
  return made;
}`;

export function buildLand(assets: LandAssets, shared: MirageUniforms): THREE.Mesh {
  const span = float(assets.note.half * 2);
  const material = finish(new THREE.MeshStandardMaterial({ roughness: LAND_LOOK.roughness }), shared, 'land', {
    probes: true,
    world: 'both',
    vertex: { declare: 'attribute float aSide;\nvarying float vSide;', body: 'vSide = aSide;' },
    uniforms: { ...assets.ground, tLandNormal: { value: assets.normal }, tLandMask: { value: assets.mask } },
    declare: `varying float vSide;\nuniform sampler2D tLandNormal; uniform sampler2D tLandMask;\n${GROUND_PARS}`,
    normal: `if (vSide > ${float(LAND_LOOK.road[0])} && vSide < ${float(LAND_LOOK.road[1])}) discard;
vec2 landAt = vMirage.xz / ${span} + 0.5;
vec2 landLean = texture2D(tLandNormal, landAt).rg * 2.0 - 1.0;
vec3 landUp = normalize(vec3(landLean.x, sqrt(max(1.0 - dot(landLean, landLean), 0.02)), landLean.y));
Ground land = groundAt(vMirage, landUp, texture2D(tLandMask, landAt).rgb, length(vViewPosition));
diffuseColor.rgb = land.colour;
normal = normalize((viewMatrix * vec4(land.up, 0.0)).xyz);
nonPerturbedNormal = normalize((viewMatrix * vec4(landUp, 0.0)).xyz);`,
  });
  const mesh = new THREE.Mesh(assets.geometry, material);
  mesh.name = 'land';
  mesh.receiveShadow = mesh.castShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  mesh.layers.enable(WATER_LAYER);
  mesh.frustumCulled = false;
  return mesh;
}
