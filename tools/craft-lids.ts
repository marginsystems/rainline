import { readFileSync } from 'node:fs';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import * as THREE from 'three';
import { CAR_LOOK } from '../src/world/car-model.ts';
import { lacquerParts } from '../src/world/car-paint.ts';
import { closeGaps } from '../src/world/car-seams.ts';
import { CRAFT_KIND } from '../src/world/craft-coat.ts';
import { CRAFT_KIT, type CraftFinish, type CraftFit, type LeafCorners, type Nudge } from '../src/world/craft-kit.ts';
import { LID_NODES, LID_PACK, LIDS, openingOf, type LidFrame, type LidNote, type LidOutline } from '../src/world/craft-lids.ts';
import { openPack } from '../src/world/mirage/pack.ts';
import { FINS, liftFins } from '../src/world/rival-fins.ts';
import { styleOf } from '../src/world/rival-finish.ts';
import { FLEET, type FleetCar } from '../src/world/rival-fleet.ts';
import { RIVAL_PACK, type RivalNote } from '../src/world/rival-pack.ts';
import { finishesOf } from '../src/world/rival-view.ts';
import { bareModel } from '../test/bare-model.ts';
import { writePack, type PartSource } from './coast/pack.ts';
import { coverOf, curtainOf, cutSkin, envelope, frameOf, freshSheet, GRAINS, grown, knucklesOf, levelled, panelOf, ribsOf, rimOf, slabOf, throughOf, type Flat, type Grain, type Opening, type Sheet, type Skin } from './craft-cut.ts';
import { besideDoor, TAUT, tautSkin, thinnedSkin, type TautSkin } from './craft-taut.ts';
import { openModel } from './parcels.ts';

export const LID_BAKE = {
  strada: 'public/models/strada.glb',
  flares: /^Coachwork02[67]$/,
  left: /Taillight|LampHousing|TailCore|BrakeLens|ReverseLight|Optic|Headlight|Glass|Badge|TipMetal/,
  pipe: 'TipMetal',
  metal: ['Titanium', 'Chrome'],
  grille: 'Mesh',
  steel: 0.7,
  bright: [0.2126, 0.7152, 0.0722],
  rib: [0.075, 0.36],
  depth: [0.006, 0.85],
  steady: { Paint: 14, other: 4, hole: 0 },
  slack: { panel: 0.006, leaf: 0.03 },
  grown: 0.003,
  byte: 255,
} as const;

type Dark = readonly [number, number];

interface Piece {
  readonly finish: CraftFinish;
  readonly node: string;
  readonly kind: number;
  readonly dark: Dark;
  readonly sheet: Sheet;
}

const NONE: Dark = [0, 0];

interface Look {
  readonly tone: number;
  readonly rough: number;
  readonly metal: number;
}

export interface Body {
  readonly skins: readonly Skin[];
  readonly flares: readonly Skin[];
  readonly looks: ReadonlyMap<string, Look>;
}

interface Bare {
  readonly name?: string;
  readonly pbrMetallicRoughness?: { readonly baseColorFactor?: readonly number[]; readonly metallicFactor?: number; readonly roughnessFactor?: number };
}

const toneOf = (colour: readonly number[]): number => LID_BAKE.bright.reduce((sum, share, k) => sum + share * (colour[k] ?? 1), 0);

function stradaLooks(): Map<string, Look> {
  const materials: readonly Bare[] = openModel(readFileSync(LID_BAKE.strada)).head.materials ?? [], looks = new Map(materials.map(({ name = '', pbrMetallicRoughness: { baseColorFactor = [], metallicFactor = 1, roughnessFactor = 1 } = {} }): [string, Look] => [name, { tone: toneOf(baseColorFactor), rough: Math.max(roughnessFactor, CAR_LOOK.roughnessFloor), metal: metallicFactor }]));
  for (const [name, { colour, roughness, metalness }] of Object.entries(CAR_LOOK.blacks)) looks.set(name, { tone: toneOf(colour), rough: roughness, metal: metalness });
  return looks;
}

const STILL: LeafCorners = [[0, 0], [0, 0], [0, 0], [0, 0]];

export function openingsFor({ fins: [fx, , fz] = [0, 0, 0], jet: [jx, jy] = [0, 0, 0], leaves: [inFront, inRear, outFront, outRear] = STILL, doors = [0, 0], visor: brow = [0, 0] }: CraftFit = {}): Readonly<Record<string, Opening>> {
  const moved = (outline: LidOutline, du: number, dv: number): LidOutline => {
    const [a, b, c, d] = outline.map(([u, v]) => [u + du, v + dv] as const);
    return a && b && c && d ? [a, b, c, d] : outline;
  }, across = (outline: LidOutline): LidOutline => {
    const [a, b, c, d] = outline.map(([u, v]) => [-u, v] as const);
    return a && b && c && d ? [a, b, c, d] : outline;
  };
  const nudged = ([front, rear, ...seam]: LidOutline, [fu, fv]: Nudge, [ru, rv]: Nudge): LidOutline => [[front[0] + fu, front[1] + fv], [rear[0] + ru, rear[1] + rv], ...seam];
  const { sill, leafIn, leafOut, visor, tailDoor } = LIDS, inner = nudged(moved(leafIn.outline, fx, fz), inFront, inRear), outer = nudged(moved(leafOut.outline, fx, fz), outFront, outRear), door = nudged(moved(tailDoor.outline, jx, jy), [0, 0], doors), { panel, leaf } = LID_BAKE.slack;
  return {
    SillL: { ...sill, face: 'left', hinge: 'least', slack: panel }, SillR: { ...sill, face: 'right', hinge: 'least', slack: panel },
    LeafInL: { ...leafIn, outline: inner, face: 'deck', hinge: 'line', slack: leaf }, LeafInR: { ...leafIn, outline: across(inner), face: 'deck', hinge: 'line', slack: leaf },
    LeafOutL: { ...leafOut, outline: outer, face: 'deck', hinge: 'line', slack: leaf }, LeafOutR: { ...leafOut, outline: across(outer), face: 'deck', hinge: 'line', slack: leaf },
    Visor: { ...visor, outline: nudged(moved(visor.outline, jx, jy), brow, brow), face: 'rear', hinge: 'line', slack: panel },
    TailDoorL: { ...tailDoor, outline: door, face: 'rear', hinge: 'line', slack: panel }, TailDoorR: { ...tailDoor, outline: across(door), face: 'rear', hinge: 'line', slack: panel },
  };
}

async function stradaBody(): Promise<Body> {
  const scene = await bareModel(LID_BAKE.strada), skins: Skin[] = [], flares: Skin[] = [], spot = new THREE.Vector3(), turned = new THREE.Matrix3();
  closeGaps(scene);
  lacquerParts(scene, CAR_LOOK.lacquer.parts);
  scene.updateMatrixWorld(true);
  scene.traverse((part) => {
    if (!(part instanceof THREE.Mesh) || !(part.geometry instanceof THREE.BufferGeometry) || !(part.material instanceof THREE.Material)) return;
    const { geometry, matrixWorld } = part, from = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), dark = geometry.getAttribute('_ao'), index = geometry.getIndex(), place = new Float32Array(from.count * 3), way = new Float32Array(from.count * 3), shade = new Float32Array(from.count).fill(1);
    if (!index) return;
    turned.getNormalMatrix(matrixWorld);
    for (let i = 0; i < from.count; i++) {
      spot.fromBufferAttribute(from, i).applyMatrix4(matrixWorld).toArray(place, i * 3);
      spot.fromBufferAttribute(normal, i).applyMatrix3(turned).normalize().toArray(way, i * 3);
      if (dark) shade[i] = dark.getX(i);
    }
    const skin = { finish: part.material.name, place, way, shade, index: index.array };
    skins.push(skin);
    if (LID_BAKE.flares.test(part.name)) flares.push(skin);
  });
  return { skins, flares, looks: stradaLooks() };
}

function rivalBody({ id, file, fins }: FleetCar): Body {
  const { buffer, byteOffset, byteLength } = readFileSync(`public/${file}`), pack = openPack<RivalNote>(new Uint8Array(buffer, byteOffset, byteLength).slice().buffer, MeshoptDecoder), style = styleOf(id), colour = new THREE.Color(), looks = stradaLooks();
  for (const [name, { colour: shown, roughness, metalness }] of Object.entries(finishesOf(pack.note, style))) looks.set(name, { tone: toneOf(colour.set(shown).toArray()), rough: roughness, metal: metalness });
  const skins = pack.note.pieces.filter(({ part, material }) => part === 'body' && !style.drawn.includes(material)).map(({ name, material }) => {
    const at = pack.part(`${name}-place`), ways = pack.part(`${name}-way`), count = at.length / 4, place = new Float32Array(count * 3), way = new Float32Array(count * 3), shade = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) {
        place[i * 3 + k] = (at[i * 4 + k] ?? 0) * RIVAL_PACK.metresPerUnit;
        way[i * 3 + k] = (ways[i * 4 + k] ?? 0) / 127;
      }
      shade[i] = (at[i * 4 + 3] ?? 32767) / 32767;
    }
    if (fins && material === FINS.material) liftFins(place, fins);
    return { finish: material, place, way, shade, index: pack.part(`${name}-index`) };
  });
  return { skins, flares: [], looks };
}

export async function bodyOf(car: string): Promise<Body> {
  await MeshoptDecoder.ready;
  const rival = FLEET.find(({ id }) => id === car);
  return rival ? rivalBody(rival) : stradaBody();
}

export const cutFrom = ({ skins }: Body): readonly Skin[] => skins.filter(({ finish }) => !LID_BAKE.left.test(finish));
export const pipesOf = ({ skins }: Body, { face }: Pick<Opening, 'face'>): readonly Flat[] => (face === 'rear' ? skins.filter(({ finish }) => finish === LID_BAKE.pipe) : []).flatMap(({ place }) => Array.from({ length: place.length / 3 }, (_, i): Flat => [place[i * 3] ?? 0, place[i * 3 + 1] ?? 0]));

function thinned(sheet: Sheet, error: number, steady: number): Sheet {
  if (sheet.index.length === 0) return sheet;
  const count = sheet.shade.length, place = Float32Array.from(sheet.place), notes = new Float32Array(count * 4), scale = MeshoptSimplifier.getScale(place, 3);
  for (let i = 0; i < count; i++) notes.set([sheet.way[i * 3] ?? 0, sheet.way[i * 3 + 1] ?? 0, sheet.way[i * 3 + 2] ?? 0, sheet.shade[i] ?? 1], i * 4);
  const [index] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(sheet.index), place, 3, notes, 4, [steady, steady, steady, steady].map((weight) => weight * error / scale), null, 3, error / scale);
  return { ...sheet, index: [...index] };
}

export interface CutCar {
  readonly pieces: readonly Piece[];
  readonly frames: Readonly<Record<string, LidFrame>>;
}

export function cutLids(body: Body, fit: CraftFit | undefined, grain: Grain): CutCar {
  const pieces: Piece[] = [], frames: Record<string, LidFrame> = {}, { metal, grille, steel, rib, depth, steady } = LID_BAKE, skins = cutFrom(body);
  for (const [node, plan] of Object.entries(openingsFor(fit))) {
    const { sheets, ground } = cutSkin(skins, plan), top = envelope(ground, plan), frame = frameOf(plan, top), through = throughOf(ground, top, pipesOf(body, plan)), wider = { ...plan, outline: grown(plan.outline, LID_BAKE.grown) };
    frames[node] = frame;
    for (const [name, sheet] of sheets) {
      const finish: CraftFinish = name === 'Paint' ? 'Paint' : (metal as readonly string[]).includes(name) ? 'Titanium' : 'Accent', plain = finish === 'Accent' && name !== 'Accent', look = plain ? body.looks.get(name) : undefined;
      if (plain && !look) throw new Error(`Nobody knows what ${name} looks like`);
      const kind = !look ? CRAFT_KIND.part : look.metal > steel ? CRAFT_KIND.steel : CRAFT_KIND.plain, dark: Dark = look ? [look.tone, look.rough] : NONE, hold = finish === 'Paint' ? steady.Paint : steady.other, front = thinned(levelled(thinned(sheet, grain.skin, hold), plan, top, grain, through), grain.skin, hold);
      if (front.index.length > 0) pieces.push({ finish, node, kind, dark, sheet: front }, { finish, node, kind, dark, sheet: rimOf(name === grille ? levelled(thinned(coverOf(plan, sheet), grain.hole, steady.hole), plan, top, grain, through) : front, plan, top, grain) });
    }
    const curtain = thinned(curtainOf(wider, cutSkin(skins, wider).ground), grain.hole, steady.hole), { front, back } = slabOf(thinned(panelOf(plan, top, grain, through), grain.panel, steady.hole), plan);
    pieces.push({ finish: 'Accent', node: openingOf(node), kind: CRAFT_KIND.hole, dark: NONE, sheet: curtain }, { finish: 'Accent', node, kind: CRAFT_KIND.plain, dark: depth, sheet: front }, { finish: 'Accent', node, kind: CRAFT_KIND.part, dark: NONE, sheet: back }, { finish: 'Accent', node, kind: CRAFT_KIND.plain, dark: rib, sheet: ribsOf(plan, top, grain, through) }, { finish: 'Titanium', node, kind: CRAFT_KIND.hinge, dark: NONE, sheet: knucklesOf(plan, frame, grain) });
  }
  return { pieces, frames };
}

export function byteOf(value: number, scale: number): number {
  const whole = Math.round(value * scale);
  if (whole < 0 || whole > LID_BAKE.byte) throw new Error(`${value} does not fit into a byte at ${scale} steps`);
  return whole;
}

function packed(name: string, pieces: readonly Piece[]): readonly PartSource[] {
  const all = freshSheet(), tags: number[] = [];
  for (const { node, kind, dark: [tone, rough], sheet: { place, way, shade, index } } of pieces) {
    const first = all.shade.length, lid = LID_NODES.indexOf(node);
    if (lid < 0) throw new Error(`No lid is called ${node}`);
    for (const value of place) all.place.push(value);
    for (const value of way) all.way.push(value);
    for (const value of shade) {
      all.shade.push(value);
      tags.push(lid, kind, byteOf(tone, LID_PACK.tone), byteOf(rough, LID_PACK.rough));
    }
    for (const corner of index) all.index.push(corner + first);
  }
  const index = Uint32Array.from(all.index), [order, unique] = MeshoptEncoder.reorderMesh(index, true, true), place = new Int16Array(unique * 4), way = new Int8Array(unique * 4), tag = new Uint8Array(unique * 4);
  order.forEach((to, from) => {
    if (to === 0xffffffff) return;
    for (let k = 0; k < 3; k++) {
      place[to * 4 + k] = Math.round((all.place[from * 3 + k] ?? 0) / LID_PACK.metresPerUnit);
      way[to * 4 + k] = Math.round((all.way[from * 3 + k] ?? 0) * 127);
    }
    place[to * 4 + 3] = Math.round((all.shade[from] ?? 1) * LID_PACK.shade);
    tag.set(tags.slice(from * 4, from * 4 + 4), to * 4);
  });
  return [
    { name: `${name}-index`, values: index, squeeze: 'TRIANGLES' }, { name: `${name}-place`, values: place, stride: 8, squeeze: 'ATTRIBUTES' },
    { name: `${name}-way`, values: way, stride: 4, squeeze: 'ATTRIBUTES' }, { name: `${name}-tag`, values: tag, stride: 4, squeeze: 'ATTRIBUTES' },
  ];
}

export const tautFor = ({ skins, flares }: Body): readonly TautSkin[] => (flares.length === 0 ? [] : [1, -1].map((hand) => thinnedSkin(tautSkin(flares, { around: skins.filter((skin) => skin.finish === 'Paint' && !flares.includes(skin)), wanted: ([x, , z]) => x * hand > 0 && z < 0, share: besideDoor }), TAUT.thin.faces)));

function packedTaut(name: string, skins: readonly TautSkin[]): readonly PartSource[] {
  const count = skins.reduce((sum, { shade }) => sum + shade.length, 0), corners: number[] = [], place = new Int16Array(count * 4), way = new Int16Array(count * 4), was = new Int8Array(count * 4), { metresPerUnit, shade: dark, taut } = LID_PACK;
  let first = 0;
  for (const skin of skins) {
    for (const corner of skin.index) corners.push(corner + first);
    skin.shade.forEach((shade, i) => {
      const to = (first + i) * 4;
      for (let k = 0; k < 3; k++) {
        place[to + k] = Math.round((skin.place[i * 3 + k] ?? 0) / metresPerUnit);
        way[to + k] = Math.round((skin.way[i * 3 + k] ?? 0) * taut.way);
        was[to + k] = Math.round((skin.was[i * 3 + k] ?? 0) * taut.was);
      }
      place[to + 3] = Math.round(shade * dark);
      way[to + 3] = Math.round((skin.share[i] ?? 0) * taut.way);
    });
    first += skin.shade.length;
  }
  const index = Uint32Array.from(corners), [order, unique] = MeshoptEncoder.reorderMesh(index, true, true), sorted = <List extends Int16Array | Int8Array>(from: List, into: List): List => {
    order.forEach((to, i) => {
      if (to !== 0xffffffff) into.set(from.subarray(i * 4, i * 4 + 4), to * 4);
    });
    return into;
  };
  return [
    { name: `${name}-index`, values: index, squeeze: 'TRIANGLES' }, { name: `${name}-place`, values: sorted(place, new Int16Array(unique * 4)), stride: 8, squeeze: 'ATTRIBUTES' },
    { name: `${name}-way`, values: sorted(way, new Int16Array(unique * 4)), stride: 8, squeeze: 'ATTRIBUTES' }, { name: `${name}-was`, values: sorted(was, new Int8Array(unique * 4)), stride: 4, squeeze: 'ATTRIBUTES' },
  ];
}

const settled = (frame: LidFrame): LidFrame => {
  const round = ([x, y, z]: LidFrame['at']): LidFrame['at'] => [Number(x.toFixed(6)), Number(y.toFixed(6)), Number(z.toFixed(6))];
  return { at: round(frame.at), x: round(frame.x), y: round(frame.y), z: round(frame.z) };
};

export async function bakeLids(to: string): Promise<void> {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const cars: Record<string, LidNote['cars'][string]> = {}, parts: PartSource[] = [];
  for (const car of [CRAFT_KIT.own, ...FLEET.map(({ id }) => id)]) {
    const body = await bodyOf(car), { pieces, frames } = cutLids(body, FLEET.find(({ id }) => id === car)?.craft, car === CRAFT_KIT.own ? GRAINS.own : GRAINS.rival), finishes = [...new Set(pieces.map(({ finish }) => finish))], taut = tautFor(body);
    cars[car] = { frames: Object.fromEntries(Object.entries(frames).map(([name, frame]) => [name, settled(frame)])), finishes, ...(taut.length > 0 ? { taut: true } : {}) };
    for (const finish of finishes) parts.push(...packed(`${car}-${finish}`, pieces.filter((piece) => piece.finish === finish)));
    if (taut.length > 0) parts.push(...packedTaut(`${car}-${LID_PACK.taut.name}`, taut));
    const count = (kinds: readonly Piece[]): number => kinds.reduce((sum, { sheet }) => sum + sheet.index.length / 3, 0);
    console.log(car, count(pieces), 'triangles, of which', count(pieces.filter(({ kind }) => kind === CRAFT_KIND.hole)), 'behind the lids');
  }
  const note: LidNote = { cars };
  console.log(`${((await writePack(to, note, parts)) / 1024).toFixed(0)} KB`);
}

if (process.argv[1]?.endsWith('tools/craft-lids.ts')) await bakeLids(process.argv[2] ?? `public/${LID_PACK.file}`);
