import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { DETAIL } from '../../render/vehicle-probe.ts';
import { CROSSFADE, fadedDepth } from './crossfade.ts';
import { DAPPLE_GLSL } from './dapple.ts';
import { DRAW_ORDER } from './draw-order.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import type { Facing } from './facing.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { COAT_GLSL, coatOf, coatReachOf } from './flora-coat.ts';
import { LEAF_CUT, LEVEL_GLSL, LEVEL_NAMES, levelCuts, levelHues, shapeLevels } from './flora-levels.ts';
import { NEEDLE_GLSL, needleEven, TUFT_GLSL, tuftOf } from './flora-needles.ts';
import { potKit } from './flora-pot.ts';
import { SOFT_GLSL, softOf } from './flora-soft.ts';
import { WILD_GLSL, type WildGlsl, type WildName } from './flora-wild.ts';
import { glslNumber } from './glsl.ts';
import { createHerds, createSpots, measure, patchesOf, type HerdPart, type Patches } from './herd.ts';
import type { Horizon } from './horizon.ts';
import { loadKit, type Kit, type KitMesh } from './kit.ts';
import { plainTexture } from './land.ts';
import { unevenOf, unevenUniforms, UNEVEN_GLSL } from './uneven-crown.ts';
import { looseVines, rowYaws, VINE_LEAVES } from './vine-leaves.ts';

export type FloraLevel = (typeof LEVEL_NAMES)[number];

interface Growth {
  readonly shared?: string;
  readonly kit?: string;
  readonly folder: string;
  readonly sheets: readonly string[];
  readonly reach: readonly [number, number, number, number];
  readonly shade: number;
  readonly tint: readonly [number, number, number];
  readonly glow: number;
  readonly sway: number;
  readonly alone: number;
  readonly light: keyof typeof LEAF_LIGHT;
  readonly crown?: Crown;
  readonly trunk?: Pair;
  readonly wild?: WildName;
  readonly needles?: boolean;
  readonly fine?: readonly [number, number, number];
  readonly bark?: readonly [number, number, number];
}

type Pair = readonly [number, number];

interface Crown {
  readonly base: number;
  readonly away: Pair;
  readonly sink: Pair;
  readonly thick: Pair;
}

export const LEAF_LIGHT = {
  green: { sun: [0.66, 0.93, 1.3], cap: [0.1, 0.25], lift: 1.3 },
  needle: { sun: [0.31, 0.42, 0.68], cap: [0.1, 0.27], lift: 1.35 },
  bush: { sun: [0.42, 0.6, 0.76], cap: [0.1, 0.25], lift: 1.5 },
  bright: { sun: [1, 1, 1], cap: [1, 2], lift: 1.4 },
  dry: { sun: [0.72, 0.73, 0.7], cap: [0.13, 0.28], lift: 1 },
  vine: { sun: [0.84, 0.98, 1], cap: [0.18, 0.4], lift: 1.2 },
  wood: { sun: [0.76, 0.9, 1.2], cap: [0.08, 0.2], lift: 1 },
} as const;

export const FLORA = {
  levels: LEVEL_NAMES,
  restep: [1.5, 3, 6, 16],
  cells: [24, 24, 192, 192],
  cutFrom: 654,
  cutTo: 1332,
  alpha: LEAF_CUT,
  mirrored: 1000,
  trunk: { pixels: [1.4, 1], limb: [0.7, 1.3], limbRadius: 0.04, gather: [0.1, 0.22] },
  sizes: [0.7, 1.6],
  species: {
    umbrella: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [70, 220, 640, 1500], shade: 640, tint: [0.77, 0.89, 0.87], glow: 0.36, sway: 0.05, alone: 0.5, light: 'needle', needles: true, crown: { base: 6.6, away: [150, 500], sink: [0.15, 0.35], thick: [0.45, 0.45] }, trunk: [0.15, 5], bark: [0.68, 0.75, 0.9] },
    cypress: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [55, 170, 560, 1500], shade: 560, tint: [0.78, 0.68, 0.66], glow: 0.3, sway: 0.05, alone: 0.55, light: 'bush' },
    olive: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [42, 130, 420, 1100], shade: 420, tint: [0.73, 0.73, 0.51], glow: 0.42, sway: 0.04, alone: 0.5, light: 'bush', needles: true, fine: [0.47, 0.52, 0.42], trunk: [0.15, 1.2], bark: [0.68, 0.7, 0.72] },
    vine: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [12, 34, 100, 340], shade: 34, tint: [1.34, 1.12, 1.6], glow: 0.8, sway: 0.03, alone: 0.86, light: 'vine', wild: 'vine', bark: [0.6, 0.5, 0.41] },
    bougain: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [24, 64, 170, 460], shade: 64, tint: [0.88, 0.8, 0.86], glow: 0.4, sway: 0.03, alone: 0.55, light: 'bright', wild: 'flowers' },
    agave: { folder: 'flora', shared: 'flora', sheets: ['leaf'], reach: [14, 36, 90, 220], shade: 36, tint: [0.72, 0.76, 0.54], glow: 0.16, sway: 0, alone: 0.7, light: 'green' },
    grass: { folder: 'flora', shared: 'flora', sheets: ['leaf'], reach: [8, 24, 70, 210], shade: 24, tint: [0.76, 0.76, 1.36], glow: 0.28, sway: 0.09, alone: 0.92, light: 'dry' },
    scrub: { folder: 'flora', shared: 'flora', sheets: ['leaf', 'wood'], reach: [14, 42, 120, 460], shade: 75, tint: [0.76, 0.86, 0.9], glow: 0.28, sway: 0.03, alone: 0.5, light: 'bush' },
    lucida: { folder: 'scans', sheets: ['leaf'], reach: [11, 40, 110, 420], shade: 72, tint: [0.74, 0.72, 0.41], glow: 0.26, sway: 0.03, alone: 0.84, light: 'bush' },
    burchell: { folder: 'scans', sheets: ['leaf'], reach: [11, 42, 115, 450], shade: 75, tint: [0.72, 0.81, 0.42], glow: 0.26, sway: 0.035, alone: 0.87, light: 'bush' },
    rooibos: { folder: 'scans', sheets: ['leaf'], reach: [7, 22, 60, 150], shade: 22, tint: [1.12, 1.12, 0.86], glow: 0.34, sway: 0.02, alone: 0.96, light: 'dry' },
    didelta: { folder: 'scans', sheets: ['leaf'], reach: [10, 34, 100, 360], shade: 60, tint: [0.64, 0.63, 0.25], glow: 0.2, sway: 0.03, alone: 0.77, light: 'bush' },
    straw: { folder: 'scans', sheets: ['leaf'], reach: [5, 19, 58, 130], shade: 19, tint: [1, 0.94, 0.78], glow: 0.4, sway: 0.05, alone: 0.96, light: 'dry' },
    pot: { folder: 'flora', shared: 'flora', sheets: ['wood'], reach: [120, 121, 122, 123], shade: 0, tint: [2.9, 0.88, 0.6], glow: 0, sway: 0, alone: 1, light: 'green' },
  },
} as const satisfies { readonly species: Readonly<Record<string, Growth>> } & Record<string, unknown>;

export type SpeciesName = keyof typeof FLORA.species;
const isSpecies = (name: string): name is SpeciesName => name in FLORA.species;
export const speciesNames = (): SpeciesName[] => Object.keys(FLORA.species).filter(isSpecies);

interface Sheet { readonly map: THREE.Texture; readonly normalMap: THREE.Texture }

export interface FloraAssets {
  readonly kits: ReadonlyMap<SpeciesName, Kit>;
  readonly sheets: ReadonlyMap<string, Sheet>;
}

export async function loadFlora(readKit = loadKit, readTexture = plainTexture): Promise<FloraAssets> {
  const names = speciesNames(), source = (name: SpeciesName): string => {
    const growth: Growth = FLORA.species[name];
    return `mirage/${growth.folder}/${growth.kit ?? name}`;
  };
  const grown = (name: SpeciesName, kit: Kit): Kit => (name === 'vine' ? looseVines(shapeLevels(name, kit)) : shapeLevels(name, kit));
  const shapes = names.map(async (name) => [name, grown(name, name === 'pot' ? potKit() : await readKit(`${source(name)}.bin`))] as const);
  const opened = new Map<string, Promise<Sheet>>(), open = (at: string): Promise<Sheet> => {
    const made = opened.get(at) ?? Promise.all([readTexture(`${at}-colour.webp`, true, true), readTexture(`${at}-normal.webp`, false, true)]).then(([map, normalMap]) => ({ map, normalMap }));
    opened.set(at, made);
    return made;
  };
  const pictures = names.flatMap((name) => {
    const growth: Growth = FLORA.species[name];
    return growth.sheets.map(async (sheet) => [`${name}-${sheet}`, await open(growth.shared ? `mirage/${growth.shared}/${sheet}` : `${source(name)}-${sheet}`)] as const);
  });
  const [kits, sheets] = await Promise.all([Promise.all(shapes), Promise.all(pictures)]);
  return { kits: new Map(kits), sheets: new Map(sheets) };
}

const SWAY = `attribute float aGrow;
attribute vec4 color;
varying vec4 vLeaf;
uniform float uSway; uniform float uTime;`, LEAF_LEVEL = 'floor(vLeaf.w * 0.5 + 0.25)', LEAF_ALONE = `(vLeaf.w - 2.0 * ${LEAF_LEVEL})`, LAST_LEVEL = glslNumber(LEVEL_NAMES.length - 1);

const CROWN_PARS = 'uniform vec3 uCrown; uniform vec4 uCrownShape;', CROWN = `float crownFar = smoothstep(uCrown.y, uCrown.z, distance(uWatch.xy, instanceMatrix[3].xz)), crownSink = mix(uCrownShape.x, uCrownShape.y, crownFar), crownOver = transformed.y - uCrown.x;
transformed.y = crownOver > 0.0 ? uCrown.x * (1.0 - crownSink) + crownOver * (1.0 + mix(uCrownShape.z, uCrownShape.w, crownFar)) : transformed.y * (1.0 - crownSink);`;

const crownUniforms = ({ base, away, sink, thick }: Crown): Readonly<Record<string, THREE.IUniform>> => ({ uCrown: { value: new THREE.Vector3(base, ...away) }, uCrownShape: { value: new THREE.Vector4(...sink, ...thick) } });

const steps = ([from, to]: Pair, value: string): string => `smoothstep(${glslNumber(from)}, ${glslNumber(to)}, ${value})`, TRUNK_PARS = 'uniform vec2 uTrunk; uniform float uTall;', TRUNK = `float trunkAway = max(-(modelViewMatrix * instanceMatrix * vec4(transformed, 1.0)).z, 0.0), trunkPixel = trunkAway / max(projectionMatrix[1][1] * uTall * length(instanceMatrix[0].xyz), 0.001);
float limb = ${steps(FLORA.trunk.limb, 'position.y / uTrunk.y')};
transformed.xz *= 1.0 - limb * ${steps(FLORA.trunk.gather, 'trunkPixel')};
transformed += objectNormal * max(mix(${FLORA.trunk.pixels.map(glslNumber).join(', ')}, limb) * trunkPixel - mix(uTrunk.x, ${glslNumber(FLORA.trunk.limbRadius)}, limb), 0.0);`;

const NO_TRUNK: Pair = [0, 1], LEVEL_CROWN: Crown = { base: 0, away: [150, 500], sink: [0, 0], thick: [0, 0] };

const wildOf = ({ wild }: Growth): WildGlsl | null => (wild === undefined ? null : wild === 'vine' ? VINE_LEAVES : WILD_GLSL[wild]);

export const LEAF_SHEEN = { sun: [0.15, 0.16], sky: [0.12, 0.14] } as const;
export const LEAF_BODY = { relief: [0.7, 0.95], wrap: 0.2, least: 0.05, card: { bush: 0.5, tree: 0.9, calm: [45, 150], gives: 0.75, sharp: 2.5, thin: 0.000001 }, spread: { share: 0.08, fall: 1.25 }, against: { share: 0.16, rim: 5 } } as const;

const { card } = LEAF_BODY;

export const leafWay = (share: string, calm: string, relief = '1.0', bent = ''): string => `if (uLeafRound > 0.5) {
  vec3 leafOut = normalize(vNormal), leafFace = cross(dFdx(vViewPosition), dFdy(vViewPosition));
  leafFace /= max(length(leafFace), ${glslNumber(card.thin)});
  float leafOwn = ${share} * (1.0 - smoothstep(${calm}, length(vViewPosition)));
  vec3 leafLean = leafOut * (1.0 - ${glslNumber(card.gives)} * leafOwn) + leafFace * clamp(dot(leafFace, leafOut) * ${glslNumber(card.sharp)}, -1.0, 1.0) * leafOwn + (normal - nonPerturbedNormal) * mix(${LEAF_BODY.relief.map(glslNumber).join(', ')}, uTurn) * ${relief};
#if NUM_DIR_LIGHTS > 0
  leafLean += directionalLights[0].direction * ${glslNumber(LEAF_BODY.wrap)} * (1.0 - uTurn);
  ${bent}
#endif
  nonPerturbedNormal = leafOut;
  normal = leafLean / max(length(leafLean), ${glslNumber(LEAF_BODY.least)});
}`;
export const LEAF_WAY = leafWay(`mix(mix(${glslNumber(card.bush)}, ${glslNumber(card.tree)}, uCoatReach.w), ${SOFT_GLSL.card}, softOn)`, `max(uCoatReach.x, ${glslNumber(card.calm[0])}), max(uCoatReach.y, ${glslNumber(card.calm[1])})`, SOFT_GLSL.relief, SOFT_GLSL.bent);

export const leafRound = (name: SpeciesName): { value: number } => ({ value: FLORA.species[name].light === 'dry' ? 0 : 1 });

const { spread, against } = LEAF_BODY, LEAF_THROUGH = `#if NUM_DIR_LIGHTS > 0
  vec3 leafEye = normalize(vViewPosition);
  float leafFaced = dot(nonPerturbedNormal, directionalLights[0].direction), leafAgainst = max(dot(-leafEye, directionalLights[0].direction), 0.0), leafRim = 1.0 - abs(dot(nonPerturbedNormal, leafEye));
  float leafBack = mix(max(dot(-normal, directionalLights[0].direction), 0.0), ${glslNumber(spread.share)} * exp(${glslNumber(spread.fall)} * (leafFaced - 1.0)) + ${glslNumber(against.share)} * leafAgainst * leafAgainst * (1.0 + ${glslNumber(against.rim)} * leafRim), uLeafRound) * leafSent.z * leafSent.y;
  float leafCloud = uCloud.y > 0.0 ? mix(1.0, cloudSun(vMirage, uDayWay) / uCloud.x, uCloud.y) : 1.0;
  totalEmissiveRadiance += ${COAT_GLSL.through} * directionalLights[0].color * leafCloud * leafBack * uPlantGlow * 0.31831 * (1.0 - softOn);
  ${SOFT_GLSL.through}
#endif`;

const LEAF_LIT = `reflectedLight.directDiffuse *= mix(uLeafSun * mix(uLeafLight.x, 1.0, probeCast * ${LEAF_ALONE}), vec3(1.0), uTurn);
reflectedLight.directSpecular *= mix(${LEAF_SHEEN.sun.map(glslNumber).join(', ')}, uTurn);
#if defined( RE_IndirectDiffuse )
  irradiance *= mix(uLeafLight.w, 1.0, uTurn);
#endif
#if defined( RE_IndirectSpecular )
  radiance *= mix(${LEAF_SHEEN.sky.map(glslNumber).join(', ')}, uTurn);
#endif`, LEAF_SHOWN = `float leafPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)), leafOver = max(leafPeak - uLeafLight.y, 0.0), leafRoom = uLeafLight.z - uLeafLight.y;
outgoingLight *= mix((leafPeak - leafOver + leafRoom * (1.0 - exp(-leafOver / leafRoom))) / max(leafPeak, 0.0001), 1.0, uTurn);`;

export const LEAF_SPECKLED = `${LEAF_SHOWN}
outgoingLight *= mix(leafSpeck, 1.0, uTurn);`;

function plantMaterial(name: SpeciesName, sheet: string, maps: Sheet, shared: MirageUniforms): THREE.MeshStandardMaterial {
  const growth: Growth = FLORA.species[name], { glow, sway, alone, trunk } = growth, leafy = sheet === 'leaf', tint = leafy ? growth.fine ?? growth.tint : growth.bark ?? growth.tint, wild = wildOf(growth), needles = leafy && growth.needles === true, crown = growth.crown ?? (needles ? LEVEL_CROWN : undefined), { sun, cap, lift } = LEAF_LIGHT[leafy ? growth.light : 'wood'], thickens = !leafy && trunk !== undefined;
  return finish(new THREE.MeshStandardMaterial({ ...maps, roughness: leafy ? 0.78 : 0.95, side: THREE.DoubleSide, ...(leafy ? { alphaTest: FLORA.alpha, alphaToCoverage: true } : {}) }), shared, `flora-${sheet}-${name}`, {
    family: leafy ? 'leaves' : 'wood',
    probes: true,
    leafy: true,
    world: 'both',
    lean: true,
    fade: 'detail',
    lit: [LEAF_LIT, leafy && wild ? wild.lit : ''],
    shown: leafy ? LEAF_SPECKLED : LEAF_SHOWN,
    ...(leafy ? { normal: LEAF_WAY, cutout: [`${NEEDLE_GLSL.held}\n${SOFT_GLSL.held}`, wild ? wild.cut : '', LEVEL_GLSL.cut(`${LEAF_LEVEL} / ${LAST_LEVEL}`), needles ? `${NEEDLE_GLSL.cut}\n${SOFT_GLSL.flat}` : wild ? '' : TUFT_GLSL.cut, SOFT_GLSL.cover] } : {}),
    uniforms: {
      ...(crown ? crownUniforms(crown) : {}), ...unevenUniforms(name), uTrunk: { value: new THREE.Vector2(...(trunk ?? NO_TRUNK)) }, uLevelCut: levelCuts(name), uLevelHue: levelHues(name), uSway: { value: sway },
      uCoat: coatOf(name), uCoatReach: coatReachOf(name), uNeedleEven: needleEven(name), uTuft: tuftOf(name), uSoft: softOf(name), uLeafRound: leafRound(name), uPlantTint: { value: new THREE.Vector3(...tint) }, uPlantGlow: { value: glow }, uLeafSun: { value: new THREE.Vector3(...sun) }, uLeafLight: { value: new THREE.Vector4(leafy ? alone : 1, ...cap, lift) },
    },
    vertex: {
      declare: `${SWAY}\n${leafy ? COAT_GLSL.vertexPars : ''}\n${crown ? CROWN_PARS : ''}\n${wild ? '' : UNEVEN_GLSL.declare}\n${thickens ? TRUNK_PARS : wild && !leafy ? 'uniform float uTall;' : ''}\n${wild ? wild.declare : ''}`,
      body: [leafy ? COAT_GLSL.vertex : '', wild ? wild.body(leafy ? 'leaf' : 'wood', true) : '', `${crown ? CROWN : ''}\n${wild ? '' : UNEVEN_GLSL.body('aGrow')}`, thickens ? TRUNK : '', `float leafAlone = aFade.z < 0.0 ? 0.0 : aFade.z == 0.0 ? 1.0 : 1.0 - fadeShare(aFade.z, distance(uWatch.xy, instanceMatrix[3].xz) / uWatch.z);
vLeaf = vec4(aGrow, color.r, color.b, leafAlone + 2.0 * floor(color.a * ${LAST_LEVEL} + 0.5));
float swayAt = dot(vMirage.xz, vec2(0.23, 0.31)) + aGrow * 6.0;
transformed.xz += uSway * color.g * color.g * vec2(sin(uTime * 1.3 + swayAt), cos(uTime * 1.1 + swayAt * 1.4)) * (1.0 + 0.5 * sin(uTime * 5.1 + swayAt * 9.0) * color.b);`],
    },
    declare: `varying vec4 vLeaf; uniform vec3 uPlantTint; uniform float uPlantGlow; uniform vec3 uLeafSun; uniform vec4 uLeafLight; uniform float uLeafRound;\n${leafy ? `${COAT_GLSL.pars}\n${SOFT_GLSL.pars}` : ''}\n${leafy && wild ? wild.pars : ''}\n${needles ? NEEDLE_GLSL.pars : leafy && !wild ? TUFT_GLSL.pars : ''}\n${LEVEL_GLSL.cutPars}\n${LEVEL_GLSL.huePars}`,
    fragment: [`${leafy ? LEVEL_GLSL.hue : ''}
vec3 leafSent = clamp(vLeaf.xyz, 0.0, 1.0);
diffuseColor.rgb *= uPlantTint * mix(vec3(0.82, 0.86, 0.78), vec3(1.2, 1.12, 0.94), leafSent.x) * (0.4 + 0.6 * leafSent.y);`, leafy && wild ? wild.tone : '', needles ? NEEDLE_GLSL.tone : leafy && !wild ? TUFT_GLSL.tone : '', leafy ? `${COAT_GLSL.body}
${SOFT_GLSL.tone}
${LEAF_THROUGH}` : ''],
  });
}

export interface FloraView {
  readonly group: THREE.Group;
  update(at: Facing): void;
}

export function buildFlora(assets: FloraAssets, dress: Dress, shared: MirageUniforms, horizon: Horizon | null = null): FloraView {
  const group = new THREE.Group(), wide = Object.keys(PLANT_ROW).length, { plants, note } = dress, count = plants.length / wide;
  const read = (row: number, field: keyof typeof PLANT_ROW): number => plants[row * wide + PLANT_ROW[field]] ?? 0;
  const place = new THREE.Vector3(), turn = new THREE.Quaternion(), tall = new THREE.Vector3(), euler = new THREE.Euler();
  const vineyard = note.plants.map((full) => full.startsWith('vine-')), vines = Array.from({ length: count }, (_, row) => row).filter((row) => vineyard[read(row, 'piece')]);
  const yaws = new Map(rowYaws(vines.map((row) => ({ x: read(row, 'x'), y: read(row, 'y'), z: read(row, 'z'), yaw: read(row, 'yaw'), seed: read(row, 'seed') }))).map((yaw, i) => [vines[i] ?? -1, yaw]));
  const spots = createSpots(count, (row, into) => {
    const scale = read(row, 'scale');
    into.compose(place.set(read(row, 'x'), read(row, 'y'), read(row, 'z')), turn.setFromEuler(euler.set(read(row, 'lean') * Math.sin(row), yaws.get(row) ?? read(row, 'yaw'), read(row, 'lean') * Math.cos(row), 'YXZ')), tall.set(scale, scale * (0.88 + 0.24 * read(row, 'seed')), scale));
  });
  const grow = new Float32Array(count), byPiece = note.plants.map((): number[] => []);
  for (let row = 0; row < count; row++) {
    const station = read(row, 'station');
    spots.size[row] = clamp(read(row, 'scale'), ...FLORA.sizes);
    spots.cut[row] = station > FLORA.cutFrom && station < FLORA.cutTo ? 1 : 0;
    grow[row] = read(row, 'seed');
    byPiece[read(row, 'piece')]?.push(row);
  }
  const materials = new Map<string, Omit<HerdPart, 'geometry'>>(), herds = createHerds(shared, 'detail', horizon);
  note.plants.forEach((full, piece) => {
    const [name = '', variant = ''] = full.split('-'), rows = byPiece[piece] ?? [];
    if (!isSpecies(name) || rows.length === 0) return;
    const growth: Growth = FLORA.species[name], { reach, shade, crown } = growth, wild = wildOf(growth), kit = assets.kits.get(name), shapes = (level: FloraLevel): readonly KitMesh[] => kit?.get(`${growth.kit ?? name}-${variant}-${level}`) ?? [];
    measure(spots, rows, FLORA.levels.flatMap(shapes).map(({ geometry }) => geometry));
    if (wild) for (const row of rows) {
      spots.room[row] = (spots.room[row] ?? 0) * wild.wide;
      spots.tall[row] = Math.max(spots.tall[row] ?? 0, wild.tall);
    }
    const { stretch, lean, bump, dome } = unevenOf(name);
    if (stretch > 0) for (const row of rows) {
      const scale = read(row, 'scale'), high = spots.tall[row] ?? 0;
      spots.room[row] = (spots.room[row] ?? 0) * (1 + stretch) + lean * scale;
      spots.tall[row] = high + (bump + dome) * scale + (crown ? Math.max(high - crown.base * scale, 0) * crown.thick[0] : 0);
    }
    const patches = new Map(FLORA.cells.map((cell): [number, Patches] => [cell, patchesOf(spots, rows, cell)]));
    FLORA.levels.forEach((level, step) => {
      const parts = shapes(level).flatMap(({ material: sheet, geometry }): HerdPart[] => {
        const maps = assets.sheets.get(`${name}-${sheet}`), key = `${name}-${sheet}`;
        if (!maps) return [];
        const known = materials.get(key);
        if (known) return [{ geometry, ...known }];
        const material = plantMaterial(name, sheet, maps, shared), leafy = sheet === 'leaf', depth = fadedDepth(material, shared, {
          fade: 'detail', world: 'both',
          declare: `${crown ? CROWN_PARS : ''}${leafy ? 'attribute vec4 color;\nvarying float vLevel;' : ''}\n${wild ? wild.declare : `attribute float aGrow;\n${UNEVEN_GLSL.declare}`}`,
          body: `${wild ? wild.body(leafy ? 'leaf' : 'wood', false) : ''}\n${crown ? CROWN : ''}\n${wild ? '' : UNEVEN_GLSL.body('aGrow')}${leafy ? '\nvLevel = color.a;' : ''}`,
          ...(leafy ? { pars: `varying float vLevel;\n${wild ? wild.pars : ''}\n${LEVEL_GLSL.cutPars}${crown ? `\n${DAPPLE_GLSL.pars}` : ''}`, cutout: `${wild ? wild.cut : ''}\n${LEVEL_GLSL.cut('vLevel')}${crown ? `\n${DAPPLE_GLSL.cut}` : ''}` } : {}),
          uniforms: { ...(crown ? crownUniforms(crown) : {}), ...(wild ? { uSunWay: shared.uSunWay } : unevenUniforms(name)), uLevelCut: levelCuts(name) },
        });
        materials.set(key, { material, depth });
        return [{ geometry, material, depth }];
      });
      const ground = patches.get(FLORA.cells[step] ?? 0);
      if (!ground || parts.length === 0) return;
      const inner = reach[step - 1] ?? 0, outer = reach[step] ?? 0, last = step === FLORA.levels.length - 1, mirrored = last && outer > FLORA.mirrored;
      for (const mesh of herds.add({ name: 'flora', spots, patches: ground, parts, kept: [{ name: 'aGrow', wide: 1, from: grow }], step: FLORA.restep[step] ?? 0, inner, outer: last ? -outer * CROSSFADE.leaving : outer, shade: shade < outer ? shade : 0, casts: inner < shade, mirrored })) {
        mesh.renderOrder = DRAW_ORDER.plants;
        mesh.userData[DETAIL] = true;
        mesh.receiveShadow = true;
        mesh.layers.set(UNREFLECTED_LAYER);
        if (mirrored) mesh.layers.enable(WATER_LAYER);
        group.add(mesh);
      }
    });
  });
  return { group, update: herds.update };
}
