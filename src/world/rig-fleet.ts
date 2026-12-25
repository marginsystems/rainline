import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BUS_LINES, COMPANIES, RIG_INKS, type RigName } from './rig-dress.ts';
import { dressRig, RIG_SKIN, rigMaterial, rigUniforms, type RigCoat, type RigRole } from './rig-skin.ts';
import { sitters, type Sitter } from './sitters.ts';
import { isNear, meltAt, spun, STREET_FLEET, turnWith } from './street-fleet.ts';

const BACKWARD = Math.PI;

export const RIG_FLEET = {
  carried: { truck: 0.84, van: 0.62, bus: 1 },
  inner: {
    truck: { ahead: [66, 74], behind: [30, 36] },
    van: { ahead: [66, 74], behind: [30, 36] },
    bus: { ahead: [118, 130], behind: [30, 36] },
  },
  busPlate: 2,
  spread: { carried: [0.7548777, 0.35], company: [0.618034, 0.07], seed: [0.5698403, 0.23], apart: { truck: 0, van: 3, bus: 0 }, widest: 0.98 },
  people: {
    truck: [{ at: [0.52, 1.1, 1.46], who: 1, hands: [[0.73, 1.5, 2.04], [0.35, 1.53, 2.02]] }],
    van: [{ at: [0.45, 0.86, 0.98], who: 0, hands: [[0.62, 1.2, 1.42], [0.28, 1.22, 1.42]] }],
    bus: [
      { at: [0.615, 1.04, 4.04], who: 0, hands: [[0.82, 1.34, 4.4], [0.42, 1.36, 4.42]] },
      { at: [0.84, 0.9, 1.84], who: 3 },
      { at: [0.42, 0.9, 1.1], who: 1 },
      { at: [0.85, 0.9, 0.42], who: 4 },
      { at: [0.86, 0.9, -0.31], who: 2 },
      { at: [0.42, 0.9, -0.3], who: 5 },
      { at: [-0.84, 0.9, 1.1], who: 5 },
      { at: [-0.46, 0.9, 0.41], who: 0 },
      { at: [-0.84, 1.07, 2.44], who: 3, turn: BACKWARD },
      { at: [0.82, 1.33, -1.74], who: 1 },
    ],
  },
} as const satisfies { readonly people: Readonly<Record<RigName, readonly Sitter[]>> } & Record<string, unknown>;

interface RigPart {
  readonly coat: RigCoat;
  readonly role: RigRole;
  readonly shadow: boolean;
  readonly inner: boolean;
}

const part = (coat: RigCoat, role: RigRole = 'trim', shadow = true, inner = false): RigPart => ({ coat, role, shadow, inner });
const LORRY: Readonly<Record<string, RigPart>> = { Body: part('paint'), Trim: part('fitted'), Tyre: part('fitted', 'tyre'), Lamps: part('fitted', 'lamp', false), Interior: part('fitted', 'inside', false, true), Glass: part('glass', 'trim', false) };

export const RIG_PARTS: Readonly<Record<RigName, Readonly<Record<string, RigPart>>>> = {
  truck: LORRY,
  van: LORRY,
  bus: { Paint: part('paint'), material: part('fitted', 'tyre'), material_4: part('fitted', 'tyre'), Lamps: part('fitted', 'front', false), Glass: part('glass', 'trim', false) },
};

export const isRig = (name: string): name is RigName => name in RIG_PARTS;

export interface RigPiece {
  readonly part: RigPart;
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.MeshStandardMaterial;
}

export interface RigModel {
  readonly pieces: readonly RigPiece[];
  readonly bounds: THREE.Box3;
}

export function rigShape(source: THREE.BufferGeometry, coat: RigCoat): THREE.BufferGeometry {
  const shape = new THREE.BufferGeometry(), place = source.getAttribute('position'), tint = source.hasAttribute('color') ? source.getAttribute('color') : null;
  shape.setAttribute('position', place);
  shape.setAttribute('normal', source.getAttribute('normal'));
  if (coat === 'fitted') shape.setAttribute('uv', source.hasAttribute('uv') ? source.getAttribute('uv') : new THREE.BufferAttribute(new Float32Array(place.count * 2), 2));
  if (coat !== 'glass') {
    const colours = new Float32Array(place.count * 3).fill(1);
    if (tint) for (let i = 0; i < place.count; i++) colours.set([tint.getX(i), tint.getY(i), tint.getZ(i)], i * 3);
    shape.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  }
  shape.setIndex(source.index);
  return shape;
}

export function openRig(scene: THREE.Object3D, name: RigName): RigModel {
  const shapes = new Map<THREE.MeshStandardMaterial, { readonly part: RigPart; readonly list: THREE.BufferGeometry[] }>(), bounds = new THREE.Box3();
  scene.updateMatrixWorld(true);
  scene.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const material: unknown = Array.isArray(child.material) ? child.material[0] : child.material, geometry: THREE.BufferGeometry = child.geometry.clone().applyMatrix4(child.matrixWorld);
    geometry.computeBoundingBox();
    if (geometry.boundingBox) bounds.union(geometry.boundingBox);
    if (!(material instanceof THREE.MeshStandardMaterial)) return;
    const known = RIG_PARTS[name][material.name];
    if (!known) return;
    const held = shapes.get(material) ?? { part: known, list: [] };
    held.list.push(rigShape(geometry, known.coat));
    shapes.set(material, held);
  });
  return { bounds, pieces: [...shapes].map(([material, { part: known, list }]) => ({ part: known, material, geometry: list.length === 1 && list[0] ? list[0] : mergeGeometries(list) })) };
}

export function rigPeople(name: RigName): THREE.BufferGeometry {
  const people = rigShape(sitters(RIG_FLEET.people[name]), 'fitted'), colours = people.getAttribute('color'), least = 1 / RIG_SKIN.inside.brighter;
  for (let i = 0; i < colours.count; i++) colours.setXYZ(i, colours.getX(i) * least, colours.getY(i) * least, colours.getZ(i) * least);
  return people;
}

export interface RigIdentity {
  readonly company: number;
  readonly seed: number;
}

const spreadOver = (count: number, [step, start]: readonly [number, number]): number => (count * step + start) % 1;

export function rigIdentity(name: RigName, count: number): RigIdentity {
  const { carried, company, seed, apart, widest } = RIG_FLEET.spread, which = spreadOver(count + apart[name], company);
  return { company: name === 'bus' ? count % BUS_LINES : spreadOver(count, carried) < RIG_FLEET.carried[name] ? Math.floor(which * COMPANIES) : -1, seed: spreadOver(count, seed) * widest };
}

export function rigPaint(name: RigName, company: number, plain: THREE.Color, into: THREE.Color): THREE.Color {
  if (company < 0 || name === 'bus') return into.copy(plain);
  return into.setHex(name === 'truck' ? RIG_INKS.cabs[company] ?? 0xffffff : RIG_INKS.companies[company]?.[0] ?? 0xffffff);
}

export interface RigRide {
  readonly key: object;
  readonly ahead: number;
  readonly speed: number;
  readonly braking: boolean;
  readonly plate: number;
}

interface RigState extends RigIdentity {
  near: boolean;
  turn: number;
  brake: number;
  melt: number;
}

class Row {
  readonly meshes: THREE.InstancedMesh[] = [];
  private readonly matrices: THREE.InstancedBufferAttribute;
  private readonly paints: THREE.InstancedBufferAttribute;
  private readonly rigs: THREE.InstancedBufferAttribute;
  private readonly most: number;
  private count = 0;
  private before = -1;

  constructor(most: number) {
    const moving = (wide: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(most * wide), wide).setUsage(THREE.DynamicDrawUsage);
    this.most = most;
    this.matrices = moving(16);
    this.paints = moving(3);
    this.rigs = moving(4);
  }

  add(name: string, { coat, shadow }: RigPart, geometry: THREE.BufferGeometry, material: THREE.Material): void {
    const mesh = new THREE.InstancedMesh(geometry, material, this.most);
    geometry.setAttribute('aRig', this.rigs);
    if (coat === 'paint') geometry.setAttribute('aPaint', this.paints);
    mesh.instanceMatrix = this.matrices;
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = coat !== 'glass';
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.count = 0;
    this.meshes.push(mesh);
  }

  begin(): void {
    this.count = 0;
  }

  put(matrix: THREE.Matrix4, paint: THREE.Color, plate: number, { company, seed, brake, turn, melt }: RigState): void {
    if (this.count >= this.most) return;
    matrix.toArray(this.matrices.array, this.count * 16);
    paint.toArray(this.paints.array, this.count * 3);
    this.rigs.setXYZW(this.count, company, plate + seed, brake, turnWith(turn, melt));
    this.count += 1;
  }

  end(): void {
    if (this.count > 0 || this.before !== 0) {
      for (const mesh of this.meshes) {
        mesh.count = this.count;
        mesh.visible = this.count > 0;
      }
      this.matrices.needsUpdate = this.paints.needsUpdate = this.rigs.needsUpdate = true;
    }
    this.before = this.count;
  }
}

export interface RigFleet {
  readonly bounds: THREE.Box3;
  readonly meshes: readonly THREE.InstancedMesh[];
  readonly glass: readonly THREE.InstancedMesh[];
  begin(seconds: number, night: number): void;
  put(matrix: THREE.Matrix4, paint: THREE.Color, ride: RigRide): void;
  end(): void;
}

export function createRigFleet(scene: THREE.Object3D, name: RigName, most: number): RigFleet {
  const { pieces, bounds } = openRig(scene, name), uniforms = rigUniforms(name, true), whole = new Row(most), inner = new Row(most), glass: THREE.InstancedMesh[] = [], states = new WeakMap<object, RigState>(), tint = new THREE.Color();
  for (const { part: known, geometry, material } of pieces) {
    const { coat, role } = known, row = known.inner ? inner : whole;
    row.add(`${name}-${coat}-${role}`, known, geometry, dressRig(rigMaterial(coat, `rig-${coat}`, material), coat, uniforms, role));
    if (coat === 'glass') glass.push(...row.meshes.slice(-1));
  }
  inner.add(`${name}-people`, part('fitted', 'inside', false, true), rigPeople(name), dressRig(rigMaterial('fitted', 'rig-fitted'), 'fitted', uniforms, 'inside'));
  let last = 0, dt = 0, seen = 0;
  return {
    bounds,
    meshes: [...whole.meshes, ...inner.meshes],
    glass,
    begin(seconds, night) {
      dt = Math.min(STREET_FLEET.longestStep, Math.max(0, seconds - last));
      last = seconds;
      uniforms.uRig.value.y = night;
      whole.begin();
      inner.begin();
    },
    put(matrix, paint, { key, ahead, speed, braking, plate }) {
      const radius = uniforms.uHubs.value.x, melt = meltAt(speed, radius), state = states.get(key) ?? { ...rigIdentity(name, seen++), near: false, turn: 0, brake: 0, melt }, number = name === 'bus' ? RIG_FLEET.busPlate : plate;
      state.near = isNear(RIG_FLEET.inner[name], state.near, ahead);
      state.turn = spun(state.turn, speed, radius, dt);
      state.melt += (melt - state.melt) * (1 - Math.exp(-dt * STREET_FLEET.melt.rate));
      state.brake += ((braking ? 1 : 0) - state.brake) * (1 - Math.exp(-dt * STREET_FLEET.brakeRate));
      states.set(key, state);
      rigPaint(name, state.company, paint, tint);
      whole.put(matrix, tint, number, state);
      if (state.near) inner.put(matrix, tint, number, state);
    },
    end() {
      whole.end();
      inner.end();
    },
  };
}
