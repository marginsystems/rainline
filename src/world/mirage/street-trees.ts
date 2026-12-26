import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { finish, LAMPS, type MirageUniforms } from './finish.ts';
import { LEVEL_GLSL, levelCuts, levelHues } from './flora-levels.ts';
import { NEEDLES, raggedEdge } from './flora-needles.ts';
import { WILD_NOISE } from './flora-wild.ts';
import { FLORA, LEAF_BODY, leafRound, leafWay, type FloraAssets } from './flora.ts';
import { glslNumber, glslVector } from './glsl.ts';
import { alongTrack, createHerds, createSpots, measure, patchesOf, shellOf, type HerdPart } from './herd.ts';
import { CAR_LAMPS } from './lamps.ts';
import { placeAt, RETAINING, standBeside } from './retaining.ts';
import { unevenOf, unevenUniforms, UNEVEN_GLSL } from './uneven-crown.ts';
import { wallTop } from './wall.ts';

export const STREET_TREES = {
  pavement: { from: 946, to: 1280, every: 13, lateral: 16.7, y: 0.16, scale: [1.25, 1.6] },
  promenade: { from: 662, to: 926, every: 15.5, lateral: 16.2, scale: [1.3, 1.9] },
  hanging: { from: 664, to: 926, every: 11, chance: 0.6, lateral: 14.05, scale: [0.9, 1.35] },
  levels: [{ name: 'near', from: 0, until: 42, step: 2 }, { name: 'mid', from: 42, until: 110, step: 4 }, { name: 'far', from: 110, until: 330, step: 8 }],
  lamp: { reach: 7.5, colour: [0.97, 0.95, 0.9], gain: 2.4, through: 0.5, shade: [0.15, 0.85], most: 0.12 },
  middle: { olive: 2.9, bougain: 0.4, cypress: 2.6 },
  dark: { sky: 0.22, passing: 0.4, falls: [0.35, 1] },
  bark: [0.62, 0.58, 0.52],
  leafCalm: 0.5,
  pale: 0.24,
  tuft: { metres: 0.3, fine: [0.3, 0.85], tone: [0.35, 1.65] },
  calm: [60, 160],
  depth: { open: [0.22, 0.95], shade: [0.1, 1.3] },
  lump: { waves: [2.6, 3, 2.3], reach: 0.36, shade: [0.64, 1.22] },
  lot: [0.137, 0.291],
  leaf: [0.38, 0.43, 0.36],
  ivy: [0.34, 0.42, 0.22],
  ivyGain: 1.3,
  above: 0.4,
} as const;

const { lamp: streetLamp, middle: crownMiddle, dark } = STREET_TREES, VERTEX = 'attribute vec4 color;\nattribute vec3 aLamp;\nvarying vec2 vTone;\nvarying vec3 vLamp;\nuniform float uCrownMiddle;';
const SHAPE = UNEVEN_GLSL.body(`fract(dot(instanceMatrix[3].xz, ${glslVector(STREET_TREES.lot)}))`), { depth: crownDepth, lump: crownLump } = STREET_TREES;

const LAMP_VERTEX = `vTone = color.ra;
vec3 lampWay = aLamp - (instanceMatrix * vec4(position, 1.0)).xyz, crownOut = mat3(instanceMatrix) * (position - vec3(0.0, uCrownMiddle, 0.0));
float lampAway = max(length(lampWay), 0.001), lampFaced = dot(crownOut, lampWay) / max(length(crownOut) * lampAway, 0.001) * 0.5 + 0.5;
vLamp = (viewMatrix * vec4(lampWay / lampAway, 0.0)).xyz * (lampFaced * lampFaced / (1.0 + lampAway * lampAway / ${glslNumber(streetLamp.reach ** 2)}));`;

const LAMP_LIGHT = `float lampLean = dot(normal, vLamp);
vec3 lampSent = diffuseColor.rgb * ${glslVector(streetLamp.colour.map((part) => +(part * streetLamp.gain).toFixed(3)))} * (max(lampLean, 0.0) + ${glslNumber(streetLamp.through)} * max(-lampLean, 0.0)) * (${glslNumber(streetLamp.shade[0])} + ${glslNumber(streetLamp.shade[1])} * vTone.x);
float lampPeak = max(lampSent.r, max(lampSent.g, lampSent.b));
totalEmissiveRadiance += lampSent * (${glslNumber(streetLamp.most)} * (1.0 - exp(-lampPeak / ${glslNumber(streetLamp.most)})) / max(lampPeak, 0.0001));`;

const { tuft } = STREET_TREES, TUFTS = `vec2 tuftSpot = (vMirage.xz + vMirage.y * ${glslVector(NEEDLES.bunch.slope)}) / ${glslNumber(tuft.metres)};
float tuftFine = 1.0 - smoothstep(${tuft.fine.map(glslNumber).join(', ')}, length(fwidth(vMirage)) / ${glslNumber(tuft.metres)}), tuftFull = wildNoise(tuftSpot);
${raggedEdge('tuftFull', 'tuftFine')}`, TUFT_TONE = `mix(1.0, mix(${tuft.tone.map(glslNumber).join(', ')}, tuftFull), tuftFine)`;

const NIGHT_SKY = `float treeNight = smoothstep(${dark.falls.map(glslNumber).join(', ')}, uTurn), treeSky = mix(1.0, ${glslNumber(dark.sky)}, treeNight);
reflectedLight.directDiffuse *= mix(1.0, ${glslNumber(dark.passing)}, treeNight);
#if defined( RE_IndirectDiffuse )
  irradiance *= treeSky;
  iblIrradiance *= treeSky;
#endif
#if defined( RE_IndirectSpecular )
  radiance *= treeSky;
#endif`;

type StreetSpecies = keyof typeof crownMiddle;

function leafMaterial(species: StreetSpecies, sheet: string, assets: FloraAssets, shared: MirageUniforms): THREE.MeshStandardMaterial | null {
  const maps = assets.sheets.get(`${species}-${sheet}`), { tint } = FLORA.species[species], leafy = sheet === 'leaf', ivy = leafy && species === 'bougain';
  if (!maps) return null;
  return finish(new THREE.MeshStandardMaterial({ ...maps, roughness: leafy ? 0.7 : 0.95, side: THREE.DoubleSide, ...(leafy ? { alphaTest: FLORA.alpha, alphaToCoverage: true } : {}) }), shared, `street-${species}-${sheet}`, {
    world: 'night', fade: 'metres', vertex: { declare: `${VERTEX}\n${UNEVEN_GLSL.declare}`, body: `${LAMP_VERTEX}\n${SHAPE}` }, lit: NIGHT_SKY, declare: `varying vec2 vTone; varying vec3 vLamp; uniform vec3 uTreeTint; uniform float uTreeCalm; uniform float uLeafRound;\n${leafy ? WILD_NOISE : ''}\n${LEVEL_GLSL.cutPars}\n${LEVEL_GLSL.huePars}`,
    ...(leafy ? { normal: leafWay(glslNumber(LEAF_BODY.card.tree), STREET_TREES.calm.map(glslNumber).join(', ')), cutout: `${LEVEL_GLSL.cut('vTone.y')}\n${TUFTS}` } : {}),
    uniforms: {
      ...unevenUniforms(species),
      uLevelCut: levelCuts(species),
      uLevelHue: levelHues(species),
      uLeafRound: leafRound(species),
      uTreeTint: { value: ivy ? new THREE.Vector3(...STREET_TREES.ivy).multiplyScalar(STREET_TREES.ivyGain) : leafy ? new THREE.Vector3(...tint).multiply(new THREE.Vector3(...STREET_TREES.leaf)) : new THREE.Vector3(...STREET_TREES.bark) },
      uTreeCalm: { value: ivy ? 1 : STREET_TREES.leafCalm },
      uCrownMiddle: { value: crownMiddle[species] },
    },
    fragment: `${leafy ? LEVEL_GLSL.hue : ''}
float leafLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(leafLuma), uTreeCalm)${leafy ? ` * ${TUFT_TONE} / (1.0 + leafLuma / ${glslNumber(STREET_TREES.pale)})` : ''} * uTreeTint * mix(${crownDepth.shade.map(glslNumber).join(', ')}, smoothstep(${crownDepth.open.map(glslNumber).join(', ')}, vTone.x)) * mix(${crownLump.shade.map(glslNumber).join(', ')}, smoothstep(${glslNumber(-crownLump.reach)}, ${glslNumber(crownLump.reach)}, sin(vMirage.x * ${glslNumber(crownLump.waves[0])}) * sin(vMirage.y * ${glslNumber(crownLump.waves[1])}) * sin(vMirage.z * ${glslNumber(crownLump.waves[2])})));
${LAMP_LIGHT}`,
  });
}

export interface StreetTrees {
  readonly group: THREE.Group;
  readonly pits: readonly { readonly station: number }[];
  update(station: number): void;
}

export function treeStations(): number[] {
  const { from, to, every } = STREET_TREES.pavement;
  return Array.from({ length: Math.floor((to - from) / every) }, (_, i) => from + i * every);
}

export const lampBeside = (station: number): number => LAMPS.streetFrom + Math.round((station - LAMPS.streetFrom) / LAMPS.streetSpacing) * LAMPS.streetSpacing;

export function buildStreetTrees(track: Track, assets: FloraAssets, shared: MirageUniforms): StreetTrees {
  const group = new THREE.Group(), random = seededRandom(619), { pavement, promenade, hanging } = STREET_TREES, matrices: THREE.Matrix4[] = [], lamps: number[] = [];
  const plant = (station: number, lateral: number, y: number, scale: readonly [number, number]): number => {
    const { stand, lift } = standBeside(track, station, lateral), [x, z] = stand.at(0, 0), size = scale[0] + random() * (scale[1] - scale[0]);
    lamps.push(...placeAt(track, lampBeside(station), CAR_LAMPS.street.lateral, CAR_LAMPS.street.lift));
    return matrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + lift, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * Math.PI * 2), new THREE.Vector3(size, size * (0.94 + 0.16 * random()), size))) - 1;
  };
  const beds: { readonly species: StreetSpecies; readonly variant: string; readonly rows: number[] }[] = [
    { species: 'olive', variant: 'a', rows: [] }, { species: 'olive', variant: 'b', rows: [] }, { species: 'bougain', variant: 'b', rows: [] }, { species: 'cypress', variant: 'b', rows: [] },
  ];
  treeStations().forEach((station, i) => beds[i % 2]?.rows.push(plant(station, pavement.lateral, pavement.y, pavement.scale)));
  for (let station: number = promenade.from, i = 0; station < promenade.to; station += promenade.every, i++) beds[i % 5 === 3 ? 3 : i % 2]?.rows.push(plant(station, promenade.lateral, wallTop(station) + RETAINING.above + 0.08, i % 5 === 3 ? [0.9, 1.1] : promenade.scale));
  for (let station: number = hanging.from; station < hanging.to; station += hanging.every) if (random() < hanging.chance) beds[2]?.rows.push(plant(station, hanging.lateral, wallTop(station) + RETAINING.above + STREET_TREES.above, hanging.scale));
  const materials = new Map<string, THREE.MeshStandardMaterial | null>(), spots = createSpots(matrices.length, (row, into) => { into.copy(matrices[row] ?? new THREE.Matrix4()); }), herds = createHerds(shared, 'metres'), kept = [{ name: 'aLamp', wide: 3, from: Float32Array.from(lamps) }];
  for (const { species, variant, rows } of beds) {
    const shapes = (level: string): HerdPart[] => (assets.kits.get(species)?.get(`${species}-${variant}-${level}`) ?? []).flatMap(({ material: sheet, geometry }) => {
      const key = `${species}-${sheet}`, material = materials.get(key) ?? leafMaterial(species, sheet, assets, shared);
      materials.set(key, material);
      return material ? [{ geometry: shellOf(geometry), material }] : [];
    });
    if (rows.length === 0) continue;
    measure(spots, rows, shapes('near').map(({ geometry }) => geometry));
    const { stretch, lean, bump } = unevenOf(species);
    for (const row of rows) {
      const scale = matrices[row]?.getMaxScaleOnAxis() ?? 1;
      spots.room[row] = (spots.room[row] ?? 0) * (1 + stretch) + lean * scale;
      spots.tall[row] = (spots.tall[row] ?? 0) + bump * scale;
    }
    const patches = patchesOf(spots, rows);
    for (const { name, from, until, step } of STREET_TREES.levels) for (const mesh of herds.add({ name: 'flora', spots, patches, parts: shapes(name), kept, inner: from, outer: until, step })) {
      mesh.layers.set(UNREFLECTED_LAYER);
      group.add(mesh);
    }
  }
  return { group, pits: treeStations().map((station) => ({ station })), update: (station) => herds.update(alongTrack(track, station, shared)) };
}
