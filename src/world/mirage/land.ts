import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { STATION } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { fetchParcel } from '../../render/parcel.ts';
import { fillTexture } from '../../render/pictures.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { DRAW_ORDER } from './draw-order.ts';
import { evenly, FAR_HILLS_GLSL, FAR_LAND } from './far-land.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { HILLSIDE_GLSL } from './hillside.ts';
import { bored, HORIZON, Horizon, reliefsOf, type Gap, type Spot } from './horizon.ts';
import { openPack } from './pack.ts';
import { growScrub, SCRUB_SHEET } from './scrub-sheet.ts';
import { TORN_GLSL } from './torn-ground.ts';
import { TURNING } from './turning.ts';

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
  grassGrey: { near: 0.62, far: 0.3 },
  rockTint: [0.92, 1.02, 1.2],
  rockGrey: { near: 0.88, far: 0.55 },
  rockPale: { near: [1.1, 1, 0.9], far: [1.12, 0.98, 0.82] },
  scrubTint: [0.058, 0.07, 0.03],
  scrubShare: 0.36,
  scrubFrom: [140, 620],
  relief: { soil: 1.1, grass: 0.9, rock: 1.5 },
  roughness: 0.96,
  road: [-12.9, 17.4],
  turn: 0.7,
  twice: { share: 0.35, least: 0.02 },
  triplanar: { top: 0.4, near: 0.37, far: 0.21, base: 0.55, broad: 0.9, level: 0.24, blend: 0.5 },
  patches: { metres: 173, from: 0.12, gain: 1.6 },
  green: { to: 0.32, straw: [1.24, 1, 0.86], grey: [1.18, 1.02, 0.72], far: 0.7 },
  cover: { to: 0.5, grass: 0.9, base: 0.12, green: 0.35, silt: 0.35 },
  bare: { from: 0.32, to: 0.62, level: 0.2, gain: 0.8, green: 0.12 },
  scrubOnRock: 0.6,
  scrubSharp: 8,
  spike: { rise: 40, steep: 12 },
  farRelief: 0.55,
  ragged: { metres: 20, texels: 2048, reach: 10, level: 3, steep: [0.3, 0.6], from: [14, 60] },
  mouth: { before: [-1.5, 16], side: [12, 29], rise: 5.2 },
} as const;

export const MASS = {
  hash: [0.1031, 33.33],
  broad: { metres: 17, climb: [0.07, 0.05], share: 0.6 },
  middle: { metres: 6.1, climb: [0.19, 0.13], away: 5 },
  spread: [0.27, 0.73],
  thrown: { across: [0.94, -0.342], along: [0.342, 0.94], lean: 2.285, long: 3.4, crowns: 9.5, boughs: 3.1, leaves: 0.95, shares: [0.73, 0.27, 0.11], from: 0.45, to: 0.55, gone: [0.12, 0.42], print: 0.0026 },
  cliff: { level: 0.9, steep: 0.68, dark: 0.64, tone: [0.82, 1.1] },
} as const;

export interface LandAssets {
  readonly geometry: THREE.BufferGeometry;
  readonly shore: Uint8Array;
  readonly note: LandNote;
  readonly normal: THREE.Texture;
  readonly mask: THREE.Texture;
  readonly far: THREE.Texture;
  readonly ground: Readonly<Record<string, THREE.IUniform>>;
}

function sheet(colour: boolean, repeat: boolean): THREE.Texture {
  const texture = new THREE.Texture();
  texture.flipY = false;
  texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = 16;
  return texture;
}

export async function plainTexture(url: string, colour: boolean, repeat: boolean, prepare?: (texture: THREE.Texture) => void): Promise<THREE.Texture> {
  const texture = sheet(colour, repeat);
  prepare?.(texture);
  await fillTexture(texture, url).loaded;
  return texture;
}

export function openingTextures(fill = fillTexture) {
  const pending: Promise<void>[] = [];
  const read: typeof plainTexture = async (url, colour, repeat, prepare) => {
    const texture = sheet(colour, repeat);
    prepare?.(texture);
    const { loaded, sent } = fill(texture, url);
    const ready = Promise.all([loaded, sent]).then(() => undefined);
    void ready.catch(() => undefined);
    pending.push(ready);
    return texture;
  };
  return { read, async ready(): Promise<void> { await Promise.all(pending); } };
}

export function settleSpikes(positions: Float32Array, triangles: ArrayLike<number>): number {
  const { rise, steep } = LAND_LOOK.spike, tall = new Uint8Array(positions.length / 3), spikes = new Map<number, { sum: number; near: number; calm: boolean }>();
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] ?? 0, b = triangles[i + 1] ?? 0, c = triangles[i + 2] ?? 0, ya = positions[a * 3 + 1] ?? 0, yb = positions[b * 3 + 1] ?? 0, yc = positions[c * 3 + 1] ?? 0;
    if (Math.max(ya, yb, yc) - Math.min(ya, yb, yc) < rise) continue;
    const top = ya >= yb && ya >= yc ? a : yb >= yc ? b : c;
    tall[top] = 1;
    spikes.set(top, { sum: 0, near: 0, calm: false });
  }
  if (spikes.size === 0) return 0;
  for (let i = 0; i < triangles.length; i++) {
    const at = triangles[i] ?? 0, spike = tall[at] === 1 ? spikes.get(at) : undefined, corner = i - i % 3;
    if (!spike) continue;
    for (let k = 0; k < 3; k++) {
      const other = triangles[corner + k] ?? 0, low = positions[other * 3 + 1] ?? 0, up = (positions[at * 3 + 1] ?? 0) - low;
      if (other === at) continue;
      if (up < rise || up < steep * Math.hypot((positions[at * 3] ?? 0) - (positions[other * 3] ?? 0), (positions[at * 3 + 2] ?? 0) - (positions[other * 3 + 2] ?? 0))) spike.calm = true;
      spike.sum += low;
      spike.near++;
    }
  }
  let settled = 0;
  for (const [at, { sum, near, calm }] of spikes) if (!calm && near > 0) {
    positions[at * 3 + 1] = sum / near;
    settled++;
  }
  return settled;
}

export function landGeometry(buffer: ArrayBuffer): { readonly geometry: THREE.BufferGeometry; readonly shore: Uint8Array; readonly note: LandNote } {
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
  settleSpikes(positions, triangles);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aCut', new THREE.BufferAttribute(cut, 1, true));
  geometry.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(triangles), 1));
  geometry.computeVertexNormals();
  return { geometry, shore: new Uint8Array(pack.part('shore')), note };
}

function scrubTexture(): THREE.DataTexture {
  const { size } = SCRUB_SHEET, texture = new THREE.DataTexture(growScrub(), size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = LAND_LOOK.scrubSharp;
  texture.needsUpdate = true;
  return texture;
}

const GROUND_SHEETS = [
  ['tSoil', 'textures/field_soil_diff.jpg', true], ['tSoilRelief', 'textures/field_soil_nor_gl.jpg', false], ['tGrass', 'textures/hill_grass_diff.jpg', true], ['tGrassRelief', 'textures/hill_grass_nor_gl.jpg', false],
  ['tRock', 'mirage/land/sandstone-colour.webp', true], ['tRockRelief', 'mirage/land/sandstone-normal.webp', false],
] as const;

async function loadGround(read: typeof plainTexture): Promise<Record<string, THREE.IUniform>> {
  const arriving = Promise.all(GROUND_SHEETS.map(async ([name, url, colour]) => [name, { value: await read(url, colour, true) }] as const)), scrub = scrubTexture();
  return { ...Object.fromEntries(await arriving), tScrub: { value: scrub } };
}

export async function loadLand(read = plainTexture): Promise<LandAssets> {
  const { file, folder } = LAND_LOOK;
  const [shape, normal, mask, far, ground] = await Promise.all([
    Promise.all([fetchParcel(file), MeshoptDecoder.ready]).then(([buffer]) => landGeometry(buffer)),
    read(`${folder}/normal.webp`, false, false),
    read(`${folder}/mask.webp`, false, false),
    read(FAR_LAND.file, false, false, evenly),
    loadGround(read),
  ]);
  return { ...shape, normal, mask, far, ground };
}

const float = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const triple = (value: readonly number[]): string => `vec3(${value.map(float).join(', ')})`;

const { triplanar, patches, green, cover, bare, twice, ragged } = LAND_LOOK, { broad, middle, thrown, cliff } = MASS;

export const MASS_GLSL = `float massHash(vec2 p){
  vec3 q = fract(p.xyx * ${float(MASS.hash[0])});
  q += dot(q, q.yzx + ${float(MASS.hash[1])});
  return fract((q.x + q.y) * q.z);
}
float massNoise(vec2 p){
  vec2 cell = floor(p), t = fract(p);
  t *= t * (3.0 - 2.0 * t);
  return mix(mix(massHash(cell), massHash(cell + vec2(1.0, 0.0)), t.x), mix(massHash(cell + vec2(0.0, 1.0)), massHash(cell + 1.0), t.x), t.y);
}
float massTone(vec3 place){
  float wide = massNoise(place.xz / ${float(broad.metres)} + place.y * vec2(${broad.climb.map(float).join(', ')})), near = massNoise(place.xz / ${float(middle.metres)} + place.y * vec2(${middle.climb.map(float).join(', ')}) + ${float(middle.away)});
  return smoothstep(${MASS.spread.map(float).join(', ')}, mix(near, wide, ${float(broad.share)}));
}
float massShade(vec3 place, float print){
  vec2 fallen = vec2(dot(place.xz, vec2(${thrown.across.map(float).join(', ')})), (dot(place.xz, vec2(${thrown.along.map(float).join(', ')})) - ${float(thrown.lean)} * place.y) / ${float(thrown.long)});
  float crowns = massNoise(fallen / ${float(thrown.crowns)}) * ${float(thrown.shares[0])} + massNoise(fallen / ${float(thrown.boughs)}) * ${float(thrown.shares[1])};
  float leaves = (massNoise(fallen / ${float(thrown.leaves)}) - 0.5) * ${float(thrown.shares[2])} * (1.0 - smoothstep(${thrown.gone.map(float).join(', ')}, print));
  return smoothstep(${float(thrown.from)}, ${float(thrown.to)}, crowns + leaves);
}`;

export const GROUND_PARS = `
uniform sampler2D tSoil; uniform sampler2D tSoilRelief; uniform sampler2D tGrass; uniform sampler2D tGrassRelief; uniform sampler2D tRock; uniform sampler2D tRockRelief;
float groundLuma(vec3 rgb){ return dot(rgb, vec3(0.2126, 0.7152, 0.0722)); }
${MASS_GLSL}
mat2 groundTurn(float angle){ float s = sin(angle), c = cos(angle); return mat2(c, -s, s, c); }
vec3 groundTwice(sampler2D image, vec2 near, vec2 far, float away){
  vec3 close = texture2D(image, near).rgb, wide = texture2D(image, far).rgb;
  return mix(close * mix(vec3(1.0), wide / max(vec3(groundLuma(wide)), vec3(${twice.least})), ${twice.share}), wide, away);
}
vec3 rockSides(vec3 place, vec3 up, float away, out vec3 lean){
  vec3 share = abs(up) * abs(up);
  share.y *= ${triplanar.top};
  share /= max(share.x + share.y + share.z, 0.0001);
  vec2 east = vec2(place.z, -place.y), north = vec2(place.x, -place.y), top = place.xz;
  vec3 nearColour = texture2D(tRock, east / ${float(LAND_LOOK.rockMetres)}).rgb * share.x + texture2D(tRock, north / ${float(LAND_LOOK.rockMetres)} + ${triplanar.near}).rgb * share.z + texture2D(tRock, top / ${float(LAND_LOOK.rockMetres)}).rgb * share.y;
  vec3 farColour = texture2D(tRock, east / ${float(LAND_LOOK.rockFarMetres)} + ${triplanar.far}).rgb * share.x + texture2D(tRock, north / ${float(LAND_LOOK.rockFarMetres)}).rgb * share.z + texture2D(tRock, top / ${float(LAND_LOOK.rockFarMetres)}).rgb * share.y;
  vec3 a = texture2D(tRockRelief, east / ${float(LAND_LOOK.rockMetres)}).xyz * 2.0 - 1.0, b = texture2D(tRockRelief, north / ${float(LAND_LOOK.rockMetres)} + ${triplanar.near}).xyz * 2.0 - 1.0;
  vec3 c = texture2D(tRockRelief, east / ${float(LAND_LOOK.rockFarMetres)} + ${triplanar.far}).xyz * 2.0 - 1.0, d = texture2D(tRockRelief, north / ${float(LAND_LOOK.rockFarMetres)}).xyz * 2.0 - 1.0;
  a.xy += c.xy;
  b.xy += d.xy;
  lean = vec3(b.x * share.z, a.y * share.x + b.y * share.z, a.x * share.x) * ${float(LAND_LOOK.relief.rock)};
  return mix(nearColour * (${triplanar.base} + ${triplanar.broad} * groundLuma(farColour) / ${triplanar.level} * ${triplanar.blend}), farColour, away) * ${triple(LAND_LOOK.rockTint)};
}
struct Ground { vec3 colour; vec3 up; };
Ground groundAt(vec3 place, vec3 up, vec3 mask, float metres){
  Ground made;
  float away = smoothstep(${LAND_LOOK.farFrom.map(float).join(', ')}, metres);
  vec2 plan = place.xz, turned = groundTurn(${LAND_LOOK.turn}) * plan;
  vec3 soil = groundTwice(tSoil, plan / ${float(LAND_LOOK.soilMetres)}, turned / ${float(LAND_LOOK.soilFarMetres)}, away);
  vec3 grass = groundTwice(tGrass, turned / ${float(LAND_LOOK.grassMetres)}, plan / ${float(LAND_LOOK.grassFarMetres)}, away * ${green.far});
  float patches = groundLuma(texture2D(tGrass, plan / ${float(patches.metres)}).rgb), green = smoothstep(0.0, ${green.to}, grass.g - grass.b);
  grass = mix(grass, groundLuma(grass) * mix(${triple(green.straw)}, ${triple(green.grey)}, away), mix(${float(LAND_LOOK.grassGrey.near)}, ${float(LAND_LOOK.grassGrey.far)}, away)) * ${triple(LAND_LOOK.grassTint)};
  vec3 earth = soil * mix(${triple(LAND_LOOK.soilTint)}, ${triple(LAND_LOOK.siltTint)}, mask.g);
  float cover = smoothstep(0.0, ${cover.to}, mask.b * ${cover.grass} + ${cover.base} + green * ${cover.green} + (patches - ${patches.from}) * ${patches.gain} - mask.g * ${cover.silt});
  vec3 colour = mix(earth, grass, cover);
  vec3 lean;
  vec3 stone = rockSides(place, up, away, lean);
  stone = mix(stone, groundLuma(stone) * mix(${triple(LAND_LOOK.rockPale.near)}, ${triple(LAND_LOOK.rockPale.far)}, away), mix(${float(LAND_LOOK.rockGrey.near)}, ${float(LAND_LOOK.rockGrey.far)}, away));
  float bare = smoothstep(${bare.from}, ${bare.to}, mask.r + (groundLuma(stone) - ${bare.level}) * ${bare.gain} - green * ${bare.green});
  float brush = mask.b * smoothstep(${LAND_LOOK.scrubFrom.map(float).join(', ')}, metres);
  float cliff = (1.0 - smoothstep(${float(cliff.steep)}, ${float(cliff.level)}, up.y)) * (1.0 - away);
  if (cliff > 0.0) stone *= mix(1.0, mix(${cliff.tone.map(float).join(', ')}, massTone(place)) * mix(1.0, ${float(cliff.dark)}, massShade(place, metres * ${float(thrown.print)}) * (1.0 - uTurn)), cliff);
  colour = mix(colour, stone, bare);
  colour = mix(colour, ${triple(LAND_LOOK.scrubTint)}, brush * ${float(LAND_LOOK.scrubShare)} * (1.0 - bare * ${LAND_LOOK.scrubOnRock}));
  vec2 soilLean = (texture2D(tSoilRelief, plan / ${float(LAND_LOOK.soilMetres)}).xy * 2.0 - 1.0) * ${float(LAND_LOOK.relief.soil)};
  vec2 grassLean = (texture2D(tGrassRelief, turned / ${float(LAND_LOOK.grassMetres)}).xy * 2.0 - 1.0) * ${float(LAND_LOOK.relief.grass)};
  vec2 flatLean = mix(soilLean, grassLean, cover) * vec2(1.0, -1.0);
  made.colour = colour;
  made.up = normalize(up + mix(vec3(flatLean.x, 0.0, flatLean.y), lean, bare) * (1.0 - away * ${LAND_LOOK.farRelief}));
  return made;
}`;

const LAID = {
  bare: 'vec3 groundUp = vec3(0.0, 1.0, 0.0), groundMask = vec3(0.0);\nfloat groundMetres = length(vViewPosition), groundPrint = 0.0, groundFar = 0.0;\nvec3 groundStory = vec3(1.0, 0.5, 0.0);',
  read: 'Ground ground = groundAt(vMirage, groundUp, groundMask, groundMetres);',
  worn: `diffuseColor.rgb = ground.colour;
normal = normalize((viewMatrix * vec4(ground.up, 0.0)).xyz);
nonPerturbedNormal = normalize((viewMatrix * vec4(groundUp, 0.0)).xyz);`,
} as const;

export const groundLaid = ({ found, dressed }: { readonly found: string; readonly dressed: string }): readonly string[] => [LAID.bare, found, LAID.read, dressed, LAID.worn];

export interface TunnelMouth {
  readonly x: number;
  readonly z: number;
  readonly tx: number;
  readonly tz: number;
  readonly lift: number;
}

export function horizonOf(track: Track, land: THREE.BufferGeometry, mouth: TunnelMouth): Horizon {
  const { road, mouth: { before, side: beside, rise } } = LAND_LOOK, opened: Gap = (x, y, z, side) => {
    const outX = x - mouth.x, outZ = z - mouth.z, ahead = -outX * mouth.tx - outZ * mouth.tz, left = outX * mouth.tz - outZ * mouth.tx;
    return side > road[0] && side < road[1] || ahead > before[0] && ahead < before[1] && left > beside[0] && left < beside[1] && y > mouth.lift + rise;
  };
  const bore: Spot[] = [];
  for (let station: number = STATION.tunnelFrom; station <= STATION.tunnelTo; station += HORIZON.probe) {
    const { x, z, nx, nz } = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
    for (let across: number = road[0]; across <= road[1]; across += HORIZON.probe) bore.push({ x: x + nx * across, z: z + nz * across });
  }
  const { day, night } = reliefsOf(land, opened);
  return new Horizon({ day, night: bored(night, bore), tunnel: bored(day, bore) });
}

export function buildLand(assets: LandAssets, shared: MirageUniforms, mouth: TunnelMouth): THREE.Mesh {
  const span = float(assets.note.half * 2), { before, side, rise } = LAND_LOOK.mouth;
  const material = finish(new THREE.MeshStandardMaterial({ roughness: LAND_LOOK.roughness }), shared, 'land', {
    family: 'grounds',
    probes: true,
    distant: true,
    world: 'both',
    holds: `aSide > 0.0 ? min(${float(TURNING.streetLevel)} - vMirage.y, 0.0) : ${float(-TURNING.sink.metres)}`,
    vertex: { declare: 'attribute float aSide;\nvarying float vSide;', body: 'vSide = aSide;' },
    uniforms: { ...assets.ground, tLandNormal: { value: assets.normal }, tLandMask: { value: assets.mask } },
    declare: `varying float vSide;\nuniform sampler2D tLandNormal; uniform sampler2D tLandMask;\n${GROUND_PARS}\n${HILLSIDE_GLSL}\n${FAR_HILLS_GLSL}\n${TORN_GLSL}`,
    normal: groundLaid({ found: `if (vSide > ${float(LAND_LOOK.road[0])} && vSide < ${float(LAND_LOOK.road[1])}) discard;
vec2 landOut = vMirage.xz - vec2(${mouth.x.toFixed(3)}, ${mouth.z.toFixed(3)});
float landBefore = dot(landOut, vec2(${(-mouth.tx).toFixed(5)}, ${(-mouth.tz).toFixed(5)})), landLeft = dot(landOut, vec2(${mouth.tz.toFixed(5)}, ${(-mouth.tx).toFixed(5)}));
if (landBefore > ${float(before[0])} && landBefore < ${float(before[1])} && landLeft > ${float(side[0])} && landLeft < ${float(side[1])} && vMirage.y > ${(mouth.lift + rise).toFixed(2)}) discard;
vec2 landAt = vMirage.xz / ${span} + 0.5, landX = dFdx(landAt), landY = dFdy(landAt), landLean = texture2D(tLandNormal, landAt).rg * 2.0 - 1.0;
groundPrint = max(length(dFdx(vMirage)), length(dFdy(vMirage)));
float landRagged = smoothstep(${ragged.steep.map(float).join(', ')}, length(landLean)) * smoothstep(${ragged.from.map(float).join(', ')}, groundMetres) * ${float(ragged.reach)} / ${span};
landAt += (textureLod(tRockRelief, vec2(vMirage.x + vMirage.z, vMirage.y) / ${float(ragged.metres)}, max(${float(ragged.level)}, log2(max(groundPrint * ${float(ragged.texels / ragged.metres)}, 1.0)))).rg - 0.5) * landRagged;
landLean = texture2DGradEXT(tLandNormal, landAt, landX, landY).rg * 2.0 - 1.0;
groundUp = normalize(vec3(landLean.x, sqrt(max(1.0 - dot(landLean, landLean), 0.02)), landLean.y));
groundMask = texture2DGradEXT(tLandMask, landAt, landX, landY).rgb;
groundFar = farShare(groundMetres);
groundStory = farLand(vMirage);
if (groundFar > 0.0) farForm(groundUp, groundMask, groundStory, vMirage, groundFar);`, dressed: `if (uTurn < 1.0) clothe(ground.colour, ground.up, vMirage, groundUp, groundMask, uDayWay, groundMetres, groundPrint);
if (groundFar > 0.0) farDressed(ground.colour, ground.up, groundStory, groundFar);
tearGround(ground.colour, ground.up, vMirage, groundPrint);` }),
  });
  const mesh = new THREE.Mesh(assets.geometry, material);
  mesh.name = 'land';
  mesh.renderOrder = DRAW_ORDER.land;
  mesh.receiveShadow = mesh.castShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  mesh.layers.enable(WATER_LAYER);
  mesh.frustumCulled = false;
  return mesh;
}
