import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { smoothstep } from '../../sim/math.ts';
import type { CraftParts } from '../../sim/mirage/craft.ts';
import { castClose } from '../render/close-shadow.ts';
import { loadModel } from '../render/models.ts';
import { fetchParcel } from '../render/parcel.ts';
import { fadeReflections } from '../render/vehicle-probe.ts';
import { coat, type CoatUniforms, type Dressing } from './car-coat.ts';
import { softenGlints } from './car-glint.ts';
import { CRAFT_COAT, CRAFT_KIND, craftDressing, createCraftLight, lightCraft, slipped, wingMarks, wrapPlace, type CraftLight, type WingMarks } from './craft-coat.ts';
import { KIT_SLOTS, LID_NODES, LID_PACK, lidSlot, poseLids, TAUT_SLOT, type LidFrame, type LidNote } from './craft-lids.ts';
import { CRAFT, CRAFT_NODES, CRAFT_PLACES, craftFolded, MATRIX, poseCraft, type CraftTrim, type Point } from './craft-pose.ts';
import type { ExhaustBurn } from './exhaust-backfire.ts';
import { openPack, type Pack } from './mirage/pack.ts';
import { UNHARMED, wear, wearKind, type WearUniforms } from './rival-damage.ts';

export const CRAFT_KIT = {
  files: { full: 'models/craft-kit.glb', light: 'models/craft-kit-light.glb' },
  own: 'strada',
  finishes: ['Paint', 'Accent', 'Titanium'],
  weave: 0.85,
  around: { middle: [0, 0.4, 0.2], radius: 5.4 },
  wayRange: 32767,
  douses: [0, 0.13],
} as const;

export type CraftFinish = (typeof CRAFT_KIT.finishes)[number];

export interface CraftModel {
  readonly skinned: boolean;
  readonly shapes: ReadonlyMap<CraftFinish, THREE.BufferGeometry>;
  readonly frames: ReadonlyMap<string, LidFrame>;
}

export type LidPack = Pack<LidNote>;

const FAMILIES = { fins: /^(Fin|Rudder|LampTail)/, canards: /^Canard/, intakes: /^Intake/, jet: /^(Collar|Nozzle|Petal|Seal)/, floats: /^(Sponson|Arm)/ } as const;

export type Nudge = readonly [number, number];
export type LeafCorners = readonly [Nudge, Nudge, Nudge, Nudge];
export type CraftFit = Readonly<Partial<Record<keyof typeof FAMILIES, Point>>> & { readonly leaves?: LeafCorners; readonly doors?: Nudge; readonly visor?: Nudge };

interface Slab {
  readonly points: number[];
  readonly rests: number[];
  readonly ways: number[];
  readonly shades: number[];
  readonly threads: number[];
  readonly notes: number[];
  readonly slots: number[];
  readonly corners: number[];
}

const slab = (): Slab => ({ points: [], rests: [], ways: [], shades: [], threads: [], notes: [], slots: [], corners: [] });
const finishOf = (name: string): CraftFinish | null => CRAFT_KIT.finishes.find((finish) => finish === name) ?? null;

const facing = ({ x, y, z }: THREE.Vector3): number => {
  const across = Math.abs(x), up = Math.abs(y), along = Math.abs(z);
  return up > Math.max(across, along) ? 1 : across > along ? 0 : 2;
};

type Note = readonly [number, number, number, number];

const PLAIN: Note = [0, 0, 0, CRAFT_KIND.part], [ASIDE_X, ASIDE_Y, ASIDE_Z] = CRAFT_COAT.aside, LAMP_SIDES = { 1: CRAFT_KIND.left, [-1]: CRAFT_KIND.right, 0: CRAFT_KIND.tail } as const;

function noteOf({ name, pivot: [px, py, pz], side }: (typeof CRAFT_NODES)[number], finish: CraftFinish, { x, y, z }: THREE.Vector3): Note {
  if (name.startsWith('Lamp')) return finish === 'Accent' ? [x - px, y - py, z - pz, name.startsWith('LampTail') ? CRAFT_KIND.tail : LAMP_SIDES[side]] : PLAIN;
  if (finish === 'Paint') return [...wrapPlace(name, x, y, z), CRAFT_KIND.part];
  if (finish !== 'Titanium' || !FAMILIES.jet.test(name)) return PLAIN;
  const { collar } = CRAFT.jet, [, , end] = CRAFT_PLACES.nozzle;
  return [THREE.MathUtils.clamp((z - collar.from) / (end - collar.from), 0, 1), 0, 0, CRAFT_KIND.hot];
}

const at = new THREE.Vector3(), way = new THREE.Vector3(), turned = new THREE.Matrix3(), corner = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const, side = new THREE.Vector3();

function lay(mesh: THREE.Mesh, node: (typeof CRAFT_NODES)[number], slot: number, finish: CraftFinish, into: Slab): void {
  const shape: THREE.BufferGeometry = mesh.geometry, place = shape.getAttribute('position'), normal = shape.getAttribute('normal'), shade = shape.getAttribute('_ao'), index = shape.getIndex();
  if (!index) throw new Error(`The craft kit's ${mesh.name} has no triangles`);
  const held = new Map<number, number>(), mirrored = mesh.matrixWorld.determinant() < 0;
  turned.getNormalMatrix(mesh.matrixWorld);
  const vertex = (from: number, face: number): number => {
    const key = from * 3 + face, known = held.get(key);
    if (known !== undefined) return known;
    const made = into.slots.length;
    at.fromBufferAttribute(place, from).applyMatrix4(mesh.matrixWorld);
    way.fromBufferAttribute(normal, from).applyMatrix3(turned).normalize();
    into.points.push(at.x, at.y, at.z);
    into.rests.push(at.x + ASIDE_X, at.y + ASIDE_Y, at.z + ASIDE_Z);
    into.notes.push(...noteOf(node, finish, at));
    into.ways.push(way.x, way.y, way.z);
    into.shades.push(shade ? shade.getX(from) : 1);
    into.threads.push((face === 0 ? at.z : at.x) * CRAFT_KIT.weave, (face === 1 ? at.z : at.y) * CRAFT_KIT.weave);
    into.slots.push(slot);
    held.set(key, made);
    return made;
  };
  for (let i = 0; i < index.count; i += 3) {
    corner.forEach((spot, k) => spot.fromBufferAttribute(place, index.getX(i + k)).applyMatrix4(mesh.matrixWorld));
    const face = facing(side.subVectors(corner[1], corner[0]).cross(way.subVectors(corner[2], corner[0]))), [a, b, c] = [0, 1, 2].map((k) => vertex(index.getX(i + k), face));
    if (a === undefined || b === undefined || c === undefined) continue;
    if (mirrored) into.corners.push(a, c, b);
    else into.corners.push(a, b, c);
  }
}

const besideAxle = (x: number, y: number, z: number, { at, x: [rx, ry, rz] }: LidFrame): Point => {
  const across = x - at[0], up = y - at[1], along = z - at[2], run = across * rx + up * ry + along * rz;
  return [across - rx * run, up - ry * run, along - rz * run];
};

function layLids(pack: LidPack, car: string, finish: CraftFinish, into: Slab): void {
  const name = `${car}-${finish}`, place = pack.part(`${name}-place`), aims = pack.part(`${name}-way`), tags = pack.part(`${name}-tag`), first = into.slots.length, count = place.length / 4;
  for (let i = 0; i < count; i++) {
    const [x = 0, y = 0, z = 0] = [0, 1, 2].map((k) => (place[i * 4 + k] ?? 0) * LID_PACK.metresPerUnit), [wx = 0, wy = 0, wz = 0] = [0, 1, 2].map((k) => (aims[i * 4 + k] ?? 0) / 127), kind = tags[i * 4 + 1] ?? 0, node = LID_NODES[tags[i * 4] ?? 0] ?? '', axle = kind === CRAFT_KIND.hinge ? pack.note.cars[car]?.frames[node] : undefined, face = facing(way.set(wx, wy, wz));
    into.points.push(x, y, z);
    into.rests.push(x, y, z);
    into.ways.push(wx, wy, wz);
    into.shades.push((place[i * 4 + 3] ?? 0) / LID_PACK.shade);
    into.threads.push((face === 0 ? z : x) * CRAFT_KIT.weave, (face === 1 ? z : y) * CRAFT_KIT.weave);
    into.notes.push(...(kind === CRAFT_KIND.plain || kind === CRAFT_KIND.steel ? [(tags[i * 4 + 2] ?? 0) / LID_PACK.tone, (tags[i * 4 + 3] ?? 0) / LID_PACK.rough, 0] : axle ? besideAxle(x, y, z, axle) : [x, y, z]), kind + CRAFT_KIND.lid);
    into.slots.push(lidSlot(node));
  }
  for (const corner of pack.part(`${name}-index`)) into.corners.push(corner + first);
}

function layTaut(pack: LidPack, name: string, slot: number, into: Slab): void {
  const { metresPerUnit, shade, taut } = LID_PACK, place = pack.part(`${name}-place`), aims = pack.part(`${name}-way`), olds = pack.part(`${name}-was`), first = into.slots.length;
  for (let i = 0; i < place.length; i += 4) {
    at.set(place[i] ?? 0, place[i + 1] ?? 0, place[i + 2] ?? 0).multiplyScalar(metresPerUnit);
    into.points.push(at.x, at.y, at.z);
    into.rests.push(at.x, at.y, at.z);
    for (let k = 0; k < 3; k++) into.ways.push((aims[i + k] ?? 0) / taut.way);
    into.shades.push((place[i + 3] ?? 0) / shade);
    into.threads.push((aims[i + 3] ?? 0) / taut.way, 0);
    into.notes.push((olds[i] ?? 0) / taut.was, (olds[i + 1] ?? 0) / taut.was, (olds[i + 2] ?? 0) / taut.was, CRAFT_KIND.taut);
    into.slots.push(slot);
  }
  for (const corner of pack.part(`${name}-index`)) into.corners.push(corner + first);
}

function shapeOf({ points, rests, ways, shades, threads, notes, slots, corners }: Slab): THREE.BufferGeometry {
  const shape = new THREE.BufferGeometry(), count = slots.length, aim = new Int16Array(count * 4), bone = new Uint8Array(count * 4), weight = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) aim[i * 4 + k] = Math.round((ways[i * 3 + k] ?? 0) * CRAFT_KIT.wayRange);
    bone[i * 4] = slots[i] ?? 0;
    weight[i * 4] = 255;
  }
  shape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3));
  shape.setAttribute('aRest', new THREE.BufferAttribute(new Float32Array(rests), 3));
  shape.setAttribute('aCraft', new THREE.BufferAttribute(new Float32Array(notes), 4));
  shape.setAttribute('normal', new THREE.BufferAttribute(aim, 4, true));
  shape.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(threads), 2));
  shape.setAttribute('_ao', new THREE.BufferAttribute(Uint8Array.from(shades, (shade) => Math.round(shade * 255)), 1, true));
  shape.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4));
  shape.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  shape.setIndex(new THREE.BufferAttribute(count > 0xffff ? new Uint32Array(corners) : new Uint16Array(corners), 1));
  shape.computeBoundingSphere();
  return shape;
}

export function craftModel(scene: THREE.Object3D, lids: LidPack, car: string, size: keyof typeof CRAFT_KIT.files = 'light'): CraftModel {
  const slabs = new Map(CRAFT_KIT.finishes.map((finish) => [finish, slab()])), cut = lids.note.cars[car], paint = slabs.get('Paint');
  if (!cut) throw new Error(`Nobody cut the lids of ${car}`);
  scene.updateMatrixWorld(true);
  for (const [slot, node] of CRAFT_NODES.entries()) {
    const held = scene.getObjectByName(node.name);
    if (!held) throw new Error(`The craft kit has no ${node.name}`);
    held.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.Material)) return;
      const finish = finishOf(part.material.name), into = finish && slabs.get(finish);
      if (into) lay(part, node, slot, finish, into);
    });
  }
  for (const [finish, into] of slabs) if (cut.finishes.includes(finish)) layLids(lids, car, finish, into);
  if (paint && cut.taut && size === 'full') layTaut(lids, `${car}-${LID_PACK.taut.name}`, TAUT_SLOT, paint);
  return { skinned: size === 'full', shapes: new Map([...slabs].filter(([, { corners }]) => corners.length > 0).map(([finish, held]) => [finish, shapeOf(held)])), frames: new Map(Object.entries(cut.frames)) };
}

export async function loadCraftKits(size: keyof typeof CRAFT_KIT.files, cars: readonly string[]): Promise<ReadonlyMap<string, CraftModel>> {
  const [{ scene }, bytes] = await Promise.all([loadModel(CRAFT_KIT.files[size]), fetchParcel(LID_PACK.file), MeshoptDecoder.ready]), lids = openPack<LidNote>(bytes, MeshoptDecoder);
  return new Map(cars.map((car) => [car, craftModel(scene, lids, car, size)]));
}

function slipForward(material: THREE.MeshStandardMaterial): void {
  const compile = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    shader.vertexShader = slipped(shader.vertexShader);
  };
}

export function dressCraft<Finish extends THREE.MeshStandardMaterial>(material: Finish, fitted: Dressing, coats: CoatUniforms, light: CraftLight, harm: WearUniforms = UNHARMED, skinned = false): Finish {
  const { name } = material, full = skinned && name === 'Paint';
  fadeReflections(material);
  coat(material, coats, craftDressing(fitted, light, full));
  if (full) slipForward(material);
  if (fitted.wears) wear(material, harm, wearKind(name), fitted.wears);
  material.name = `Craft${name}`;
  return material;
}

export const craftShifts = (fit: CraftFit): Float32Array => new Float32Array(CRAFT_NODES.flatMap(({ name, side: hand }) => {
  const [x, y, z] = Object.entries(FAMILIES).map(([family, names]) => (names.test(name) ? fit[family as keyof typeof FAMILIES] : undefined)).find((shift) => shift) ?? [0, 0, 0];
  return [x * hand, y, z];
}));

export function shiftCraft(pose: Float32Array, shifts: Float32Array): void {
  for (let i = 0; i < CRAFT_NODES.length; i++) {
    const last = i * MATRIX + 12;
    if (pose[last + 3] === 0) continue;
    for (let k = 0; k < 3; k++) pose[last + k] = (pose[last + k] ?? 0) + (shifts[i * 3 + k] ?? 0);
  }
}

class CraftFrame extends THREE.Skeleton {
  private moved = false;
  private readonly frames: CraftModel['frames'];
  private readonly shifts: Float32Array | null;

  constructor(frames: CraftModel['frames'], fit?: CraftFit) {
    super(Array.from({ length: KIT_SLOTS }, () => new THREE.Bone()), Array.from({ length: KIT_SLOTS }, () => new THREE.Matrix4()));
    this.frames = frames;
    this.shifts = fit ? craftShifts(fit) : null;
  }

  hold(parts: CraftParts, thrust: number, trim: CraftTrim): void {
    if (!this.boneMatrices) return;
    poseCraft(parts, thrust, trim, this.boneMatrices);
    if (this.shifts) shiftCraft(this.boneMatrices, this.shifts);
    poseLids(parts, this.frames, this.boneMatrices);
    this.moved = true;
  }

  override update(): void {
    if (!this.moved || !this.boneTexture) return;
    this.boneTexture.needsUpdate = true;
    this.moved = false;
  }
}

export interface CraftSeat {
  readonly root: THREE.Object3D;
  readonly view: number;
  readonly fit?: CraftFit;
}

export interface CraftCloth {
  readonly bare: THREE.MeshStandardMaterial;
  readonly fitted: Dressing;
  readonly harm?: WearUniforms;
}

export interface CraftKit {
  readonly group: THREE.Group;
  readonly made: ReadonlyMap<CraftFinish, THREE.MeshStandardMaterial>;
  pose(parts: CraftParts, thrust: number, trim: CraftTrim, metres: number): void;
}

export function createCraftKit({ skinned, shapes, frames }: CraftModel, cloth: (name: CraftFinish) => CraftCloth, coats: CoatUniforms | ((name: CraftFinish) => CoatUniforms), { root, view, fit }: CraftSeat): CraftKit {
  const group = new THREE.Group(), frame = new CraftFrame(frames, fit), light = createCraftLight(fit?.jet), made = new Map<CraftFinish, THREE.MeshStandardMaterial>(), { middle, radius } = CRAFT_KIT.around;
  let marks: WingMarks | null = null;
  group.name = 'Craft kit';
  group.visible = false;
  for (const [name, shape] of shapes) {
    const { bare, fitted, harm } = cloth(name), own = name === 'Paint' ? wingMarks(fitted) : null, material = dressCraft(bare, own ? { ...fitted, uniforms: { ...fitted.uniforms, ...own.uniforms } } : fitted, typeof coats === 'function' ? coats(name) : coats, light, harm, skinned), mesh = new THREE.SkinnedMesh(shape, material);
    marks ??= own;
    made.set(name, material);
    mesh.name = `Craft kit ${name}`;
    mesh.bindMode = THREE.DetachedBindMode;
    mesh.bind(frame, new THREE.Matrix4());
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(...middle), radius);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    castClose(mesh, root, view);
    group.add(mesh);
  }
  return {
    group,
    made,
    pose(parts, thrust, trim, metres) {
      group.visible = !craftFolded(parts);
      if (!group.visible) return;
      frame.hold(parts, thrust, trim);
      lightCraft(light, parts, thrust, metres);
      marks?.follow();
    },
  };
}

const dozing: { -readonly [Key in keyof ExhaustBurn]: ExhaustBurn[Key] } = { burn: 0, flash: 0, swell: 0, lit: false, spent: false };

export function pipesBehind(jet: number, boost: ExhaustBurn): ExhaustBurn {
  if (jet <= 0) return boost;
  const left = 1 - smoothstep(...CRAFT_KIT.douses, jet);
  dozing.burn = boost.burn * left;
  dozing.flash = boost.flash * left;
  dozing.swell = boost.swell;
  return dozing;
}

export interface OwnCloth {
  readonly from: THREE.MeshStandardMaterial;
  readonly fitted: Dressing;
}

export interface OwnCraft extends CraftKit {
  follow(): void;
  readonly soften: ReturnType<typeof softenGlints>;
}

export function ownCraft(model: CraftModel, cloth: (name: CraftFinish) => OwnCloth, coats: CoatUniforms, seat: CraftSeat): OwnCraft {
  const from = new Map<CraftFinish, THREE.MeshStandardMaterial>(), kit = createCraftKit(model, (name) => {
    const { from: like, fitted } = cloth(name);
    from.set(name, like);
    return { bare: like.clone(), fitted };
  }, coats, seat);
  return {
    ...kit,
    soften: softenGlints([...kit.made.values()]),
    follow() {
      for (const [name, to] of kit.made) {
        const like = from.get(name);
        if (!like) continue;
        to.envMap = like.envMap;
        to.envMapIntensity = like.envMapIntensity;
        to.roughness = like.roughness;
        if (to instanceof THREE.MeshPhysicalMaterial && like instanceof THREE.MeshPhysicalMaterial) to.clearcoatRoughness = like.clearcoatRoughness;
      }
    },
  };
}
