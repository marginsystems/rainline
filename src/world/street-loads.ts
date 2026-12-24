import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sitter, type Sitter } from './sitters.ts';
import { dressStreet, streetMaterial, streetUniforms } from './street-car.ts';
import type { TrafficModelName } from './traffic-lamps.ts';

type Tone = readonly [red: number, green: number, blue: number];
type Finish = readonly [rough: number, metal: number];
type Spot = readonly [x: number, y: number, z: number];

export const STREET_LOADS = {
  share: 0.3,
  spread: { loaded: [0.618034, 0.02], kind: [0.7548777, 0.4], who: 3 },
  roofs: { lido: [1.462, -0.62], 'lido-cross': [1.51, -0.62], corte: [1.42, -0.42], 'corte-estate': [1.43, -0.72] },
  rack: { wide: 0.54, bars: [0.46, -0.46], high: 0.045, tube: 0.013, rail: 0.62, foot: [0.045, 0.07, 0.03], tone: [0.05, 0.05, 0.052], finish: [0.42, 0.55] },
  finishes: { leather: [0.62, 0], cloth: [0.94, 0], wood: [0.84, 0], metal: [0.34, 0.8], strap: [0.8, 0] },
  tones: {
    tan: [0.092, 0.056, 0.032], green: [0.03, 0.041, 0.033], maroon: [0.05, 0.022, 0.02], strap: [0.055, 0.045, 0.03], brass: [0.3, 0.24, 0.13],
    ticking: [0.31, 0.29, 0.245], stripe: [0.085, 0.115, 0.17], wood: [0.14, 0.092, 0.052], pale: [0.2, 0.148, 0.092], carpet: [0.082, 0.029, 0.025], backing: [0.15, 0.12, 0.082], blanket: [0.1, 0.11, 0.095], hollow: [0.02, 0.014, 0.009], grey: [0.135, 0.122, 0.102], faded: [0.052, 0.076, 0.066], worn: [0.082, 0.096, 0.082],
  },
  mattress: { wide: 1.02, thick: 0.15, long: 1.72, stripes: 17, steps: 6, sag: 0.05, puff: 0.014, rim: 0.8, round: 0.55, bulge: 0.035, strap: 0.012 },
  ladder: { apart: 0.36, rail: [0.026, 0.066], long: 2.5, rungs: 9, rung: 0.015, at: [-0.33, 0.05] },
  carpet: { radius: 0.115, long: 1.95, sides: 18, rows: 26, at: [0.36, 0.115], twist: 3, line: [0.74, 0.8], hem: 0.94 },
  crate: { size: [0.36, 0.24, 0.5], slats: 3, slat: 0.058, thick: 0.012, post: 0.028 },
  shade: { low: 0.55, high: 0.32 },
  cabin: 0.3,
  drivers: {
    lido: { at: [0.36, 0.55, 0.0], hands: [[0.53, 0.97, 0.36], [0.2, 0.99, 0.36]] },
    'lido-cross': { at: [0.36, 0.6, 0.0], hands: [[0.53, 1.02, 0.36], [0.2, 1.04, 0.36]] },
    corte: { at: [0.36, 0.53, 0.11], hands: [[0.53, 0.97, 0.46], [0.2, 0.99, 0.46]] },
    'corte-estate': { at: [0.36, 0.53, 0.11], hands: [[0.53, 0.97, 0.46], [0.2, 0.99, 0.46]] },
  },
} as const;

export const LOAD_KINDS = ['cases', 'mattress', 'ladder'] as const;
export type LoadKind = (typeof LOAD_KINDS)[number];
export type StreetModelName = keyof typeof STREET_LOADS.roofs;

export const isStreetModel = (name: TrafficModelName): name is StreetModelName => name in STREET_LOADS.roofs;

const { tones, finishes, rack, shade } = STREET_LOADS;

function painted(geometry: THREE.BufferGeometry, toneAt: Tone | ((x: number, y: number, z: number) => Tone), [rough, metal]: Finish): THREE.BufferGeometry {
  const whole = geometry.index ? geometry.toNonIndexed() : geometry, place = whole.getAttribute('position'), { count } = place, colours = new Float32Array(count * 4).fill(1), looks = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const corner = i - i % 3, middle = (axis: 'getX' | 'getY' | 'getZ'): number => (place[axis](corner) + place[axis](corner + 1) + place[axis](corner + 2)) / 3;
    colours.set(typeof toneAt === 'function' ? toneAt(middle('getX'), middle('getY'), middle('getZ')) : toneAt, i * 4);
    looks.set([rough, metal, 1, 0], i * 4);
  }
  whole.setAttribute('color', new THREE.BufferAttribute(colours, 4));
  whole.setAttribute('_look', new THREE.BufferAttribute(looks, 4));
  whole.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  return whole;
}

const block = ([wide, high, long]: Spot, [x, y, z]: Spot, tone: Tone, finish: Finish): THREE.BufferGeometry => painted(new THREE.BoxGeometry(wide, high, long).translate(x, y, z), tone, finish);

function rackPieces(): THREE.BufferGeometry[] {
  const { wide, bars, high, tube, rail, foot, tone, finish } = rack, pieces: THREE.BufferGeometry[] = [];
  for (const z of bars) {
    pieces.push(painted(new THREE.CylinderGeometry(tube, tube, wide * 2, 8).rotateZ(Math.PI / 2).translate(0, high, z), tone, finish));
    for (const side of [-1, 1]) pieces.push(block([foot[0], high + foot[1], foot[2]], [side * wide * 0.94, (high - foot[1]) / 2, z], tone, finish));
  }
  for (const side of [-1, 1]) pieces.push(painted(new THREE.CylinderGeometry(tube, tube, rail * 2, 8).rotateX(Math.PI / 2).translate(side * wide * 0.86, high, 0), tone, finish));
  return pieces;
}

function suitcase([wide, high, long]: Spot, at: Spot, turn: number, tone: Tone): THREE.BufferGeometry[] {
  const place = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => geometry.rotateY(turn).translate(...at), edge = 0.004;
  const pieces = [painted(new RoundedBoxGeometry(wide, high, long, 2, 0.035), tone, finishes.leather)];
  pieces.push(painted(new THREE.BoxGeometry(wide + edge, 0.012, long + edge).translate(0, high * 0.12, 0), tones.brass, finishes.metal));
  for (const share of [-0.28, 0.28]) pieces.push(painted(new RoundedBoxGeometry(wide + edge * 2.5, high + edge * 2.5, 0.036, 1, 0.012).translate(0, 0, share * long), tones.strap, finishes.strap));
  pieces.push(painted(new THREE.TorusGeometry(0.052, 0.009, 5, 8, Math.PI).rotateZ(-Math.PI / 2).translate(wide / 2, 0, 0), tones.strap, finishes.leather));
  return pieces.map(place);
}

function casesPieces(): THREE.BufferGeometry[] {
  const floor = rack.high + rack.tube, roll = 0.1;
  return [
    ...rackPieces(),
    ...suitcase([0.5, 0.2, 0.74], [-0.24, floor + 0.1, 0.1], 0.05, tones.tan),
    ...suitcase([0.44, 0.17, 0.62], [0.28, floor + 0.085, 0.2], -0.08, tones.green),
    ...suitcase([0.42, 0.16, 0.6], [-0.2, floor + 0.28, 0.06], -0.13, tones.maroon),
    painted(new THREE.CylinderGeometry(roll, roll, 0.88, 14, 22).rotateZ(Math.PI / 2).translate(0.04, floor + roll, -0.42), (x, y, z) => (Math.abs(x - 0.04) > 0.435 ? (Math.hypot(y - floor - roll, z + 0.42) % 0.036 < 0.018 ? tones.hollow : tones.blanket) : Math.abs(Math.abs(x - 0.04) - 0.24) < 0.03 ? tones.strap : tones.blanket), finishes.cloth),
  ];
}

function bent(shape: THREE.BufferGeometry, more: number): THREE.BufferGeometry {
  const { wide, thick, long, sag, puff, rim, round, bulge } = STREET_LOADS.mattress, place = shape.getAttribute('position');
  for (let i = 0; i < place.count; i++) {
    const x = place.getX(i), y = place.getY(i), z = place.getZ(i), across = x / wide * 2, along = z / long * 2, edge = Math.max(0, Math.max(Math.abs(across), Math.abs(along)) - rim) / (1 - rim), belly = 1 + bulge * Math.min(1, edge) * (1 - (y / thick * 2) ** 2);
    const tufted = puff * Math.abs(Math.sin(along * Math.PI * 2.5)) * Math.sign(y);
    place.setXYZ(i, x * belly, (y + tufted + more * Math.sign(y)) * (1 - Math.min(1, edge) ** 2 * round) - sag * across * across - sag * 0.8 * along * along, z * belly);
  }
  shape.computeVertexNormals();
  return shape;
}

export function mattressShape(): THREE.BufferGeometry {
  const { wide, thick, long, stripes, steps } = STREET_LOADS.mattress;
  return bent(new THREE.BoxGeometry(wide, thick, long, stripes * 2, 4, steps * 2), 0);
}

function mattressPieces(): THREE.BufferGeometry[] {
  const { wide, thick, long, stripes, sag, strap } = STREET_LOADS.mattress, floor = rack.high + rack.tube + thick / 2 + sag * 0.6;
  const body = painted(mattressShape().translate(0, floor, 0), (x) => (Math.floor((x / wide + 0.5) * stripes) % 2 === 0 ? tones.ticking : tones.stripe), finishes.cloth);
  const straps = [-0.27, 0.27].map((share) => painted(bent(new THREE.BoxGeometry(wide + strap, thick, 0.042, 14, 4, 1).translate(0, 0, share * long), strap / 2).translate(0, floor, 0), tones.strap, finishes.strap));
  return [...rackPieces(), body, ...straps];
}

function crate([x, y, z]: Spot, [light, dark]: readonly [Tone, Tone]): THREE.BufferGeometry[] {
  const { size: [wide, high, long], slats, slat, thick, post } = STREET_LOADS.crate, pieces = [block([wide - thick * 2, high * 0.72, long - thick * 2], [x, y + high * 0.36, z], tones.hollow, finishes.wood)];
  for (const across of [-1, 1]) for (const along of [-1, 1]) pieces.push(block([post, high, post], [x + across * (wide / 2 - post / 2 - thick), y + high / 2, z + along * (long / 2 - post / 2 - thick)], dark, finishes.wood));
  for (let row = 0; row < slats; row++) {
    const level = y + slat / 2 + row * (high - slat) / (slats - 1), tone = row % 2 === 0 ? light : dark;
    for (const side of [-1, 1]) pieces.push(block([thick, slat, long], [x + side * (wide / 2 - thick / 2), level, z], tone, finishes.wood), block([wide, slat, thick], [x, level, z + side * (long / 2 - thick / 2)], tone, finishes.wood));
  }
  return pieces;
}

function ladderPieces(): THREE.BufferGeometry[] {
  const { ladder, carpet } = STREET_LOADS, floor = rack.high + rack.tube, [middle, lift] = ladder.at, pieces = rackPieces();
  for (const side of [-1, 1]) pieces.push(block([ladder.rail[0], ladder.rail[1], ladder.long], [middle + side * ladder.apart / 2, floor + lift, 0], tones.grey, finishes.wood));
  for (let rung = 0; rung < ladder.rungs; rung++) pieces.push(painted(new THREE.CylinderGeometry(ladder.rung, ladder.rung, ladder.apart, 7).rotateZ(Math.PI / 2).translate(middle, floor + lift, (rung / (ladder.rungs - 1) - 0.5) * ladder.long * 0.88), tones.wood, finishes.wood));
  const roll = new THREE.CylinderGeometry(carpet.radius, carpet.radius, carpet.long, carpet.sides, carpet.rows).rotateX(Math.PI / 2).translate(carpet.at[0], floor + carpet.at[1], 0.05), end = carpet.long / 2 - 0.01;
  pieces.push(painted(roll, (x, y, z) => {
    const out = Math.abs(z - 0.05), share = out * 2 / carpet.long;
    if (out > end) return Math.sin(Math.hypot(x - carpet.at[0], y - floor - carpet.at[1]) / carpet.radius * Math.PI * carpet.twist) > 0 ? tones.carpet : tones.backing;
    return share > carpet.hem || (share > carpet.line[0] && share < carpet.line[1]) ? tones.backing : tones.carpet;
  }, finishes.cloth));
  for (const along of [-0.5, 0.5]) pieces.push(painted(new THREE.CylinderGeometry(carpet.radius + 0.006, carpet.radius + 0.006, 0.03, carpet.sides, 1, true).rotateX(Math.PI / 2).translate(carpet.at[0], floor + carpet.at[1], 0.05 + along), tones.strap, finishes.strap));
  return [...pieces, ...crate([middle, floor + lift + ladder.rail[1] / 2, -0.28], [tones.pale, tones.wood]), ...crate([middle + 0.02, floor + lift + ladder.rail[1] / 2, 0.29], [tones.worn, tones.faded])];
}

const LOADS: Readonly<Record<LoadKind, () => THREE.BufferGeometry[]>> = { cases: casesPieces, mattress: mattressPieces, ladder: ladderPieces };

export function loadShape(kind: LoadKind): THREE.BufferGeometry {
  const shape = mergeGeometries(LOADS[kind]()), place = shape.getAttribute('position'), normal = shape.getAttribute('normal'), look = shape.getAttribute('_look');
  for (let i = 0; i < place.count; i++) look.setZ(i, Math.min(1, shade.low + (1 - shade.low) * Math.max(0, place.getY(i)) / shade.high) * (normal.getY(i) < -0.5 ? shade.low : 1));
  return shape;
}

export function driverShape(name: StreetModelName, who: number): THREE.BufferGeometry {
  const seat: Pick<Sitter, 'at' | 'hands'> = STREET_LOADS.drivers[name], body = sitter({ ...seat, who }).toNonIndexed(), { count } = body.getAttribute('position'), tint = body.getAttribute('color'), colours = new Float32Array(count * 4).fill(1), looks = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    colours.set([tint.getX(i), tint.getY(i), tint.getZ(i)], i * 4);
    looks.set([0.85, 0, STREET_LOADS.cabin, 0], i * 4);
  }
  body.setAttribute('color', new THREE.BufferAttribute(colours, 4));
  body.setAttribute('_look', new THREE.BufferAttribute(looks, 4));
  body.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  return body;
}

const spreadOver = (count: number, [step, start]: readonly [number, number]): number => (count * step + start) % 1;

export function loadOf(count: number): LoadKind | null {
  const { share, spread } = STREET_LOADS;
  return spreadOver(count, spread.loaded) < share ? LOAD_KINDS[Math.floor(spreadOver(count, spread.kind) * LOAD_KINDS.length)] ?? null : null;
}

class Pile {
  readonly mesh: THREE.InstancedMesh;
  private readonly cars: THREE.InstancedBufferAttribute;
  private count = 0;
  private before = -1;

  constructor(name: string, shape: THREE.BufferGeometry, material: THREE.Material, most: number, shadow: boolean) {
    this.mesh = new THREE.InstancedMesh(shape, material, most);
    this.cars = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4);
    shape.setAttribute('aCar', this.cars);
    this.mesh.name = name;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.count = 0;
  }

  begin(): void {
    this.count = 0;
  }

  put(matrix: THREE.Matrix4): void {
    if (this.count >= this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(this.count, matrix);
    this.count += 1;
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count > 0 || this.before > 0) this.mesh.instanceMatrix.needsUpdate = true;
    this.before = this.count;
  }
}

export interface StreetLoads {
  readonly meshes: readonly THREE.InstancedMesh[];
  begin(): void;
  put(key: object, name: StreetModelName, matrix: THREE.Matrix4, near: boolean): void;
  end(): void;
}

export function createStreetLoads(names: readonly StreetModelName[], most: number): StreetLoads {
  const uniforms = streetUniforms(new THREE.Vector3(), true), material = dressStreet(streetMaterial('Trim'), 'Trim', uniforms);
  const loads = new Map(LOAD_KINDS.map((kind) => [kind, new Pile(`load-${kind}`, loadShape(kind), material, most, true)])), drivers = new Map(names.map((name, at) => [name, new Pile(`driver-${name}`, driverShape(name, at), material, most, false)]));
  const piles = [...loads.values(), ...drivers.values()], carried = new WeakMap<object, { readonly load: LoadKind | null }>(), roof = new THREE.Matrix4(), stood = new THREE.Matrix4();
  let seen = 0;
  return {
    meshes: piles.map(({ mesh }) => mesh),
    begin() {
      for (const pile of piles) pile.begin();
    },
    put(key, name, matrix, near) {
      const held = carried.get(key) ?? { load: loadOf(seen++) }, [high, along] = STREET_LOADS.roofs[name];
      carried.set(key, held);
      if (near) drivers.get(name)?.put(matrix);
      if (held.load) loads.get(held.load)?.put(stood.multiplyMatrices(matrix, roof.makeTranslation(0, high, along)));
    },
    end() {
      for (const pile of piles) pile.end();
    },
  };
}
