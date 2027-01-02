import * as THREE from 'three';
import { lerp } from '../../sim/math.ts';
import { canHideEmpty } from '../render/stage.ts';
import type { FloorAt } from './debris-floor.ts';
import { shardGeometry, shardMaterial, shardUnderside } from './shards.ts';
import type { BentRoad, RoadBend } from './tyre-smoke.ts';

export const DEBRIS = {
  capacity: 260,
  gravity: 18,
  bounce: 0.35,
  scrub: 0.68,
  restSpeed: 0.4,
  clearSeconds: 0.45,
  maxAgeSeconds: 16,
  fadeSeconds: 0.8,
  maxPerHit: 14,
  spread: 0.9,
  pace: [0.35, 1.25],
  up: { least: 1.5, share: 0.45 },
  high: 0.4,
  tumble: 9,
  carry: [0.4, 0.95],
  drag: 0.7,
  lies: 16,
  flatWithin: 0.03,
  above: 0.01,
  plate: { long: [0.045, 0.34], smaller: 2.4, wide: [0.32, 0.86], thick: [0.003, 0.0065], bow: 0.31 },
  crumb: { each: 1.6, size: [0.006, 0.016], thick: 0.8, colour: 0x9db4ad },
} as const;

const PLAIN_COLOUR = new THREE.Color(0xffffff), GLASS = new THREE.Color(DEBRIS.crumb.colour), AT_REST = { vx: 0, vz: 0 } as const;

const lying = (turn: number): number => Math.round(turn / Math.PI) * Math.PI;

interface Piece {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number;
  wx: number; wy: number; wz: number;
  sx: number; sy: number; sz: number;
  bow: number;
  way: number;
  seed: number;
  age: number;
  floorAt: FloorAt;
  under: RoadBend | null;
  station: number;
  resting: boolean;
  colour: THREE.Color | null;
}

export class Debris {
  readonly object: THREE.InstancedMesh;
  private readonly pieces: Piece[] = [];
  private readonly shapes = new THREE.InstancedBufferAttribute(new Float32Array(DEBRIS.capacity * 4), 4);
  private next = 0;
  private shrink = 1;
  private clearing = false;
  private readonly matrix = new THREE.Matrix4();
  private readonly bend = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly scale = new THREE.Vector3();

  constructor() {
    const geometry = shardGeometry();
    geometry.setAttribute('aShard', this.shapes);
    this.object = new THREE.InstancedMesh(geometry, shardMaterial(), DEBRIS.capacity);
    this.object.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(DEBRIS.capacity * 3).fill(1), 3);
    this.object.count = 0;
    this.object.frustumCulled = false;
    this.object.castShadow = true;
  }

  get count(): number {
    return this.pieces.length;
  }

  spawn(x: number, y: number, z: number, awayX: number, awayZ: number, speed: number, count: number, colours: readonly THREE.Color[], floorAt: FloorAt = () => 0, car: { readonly vx: number; readonly vz: number } = AT_REST, bent?: Pick<BentRoad, 'under' | 'station'>): void {
    if (this.clearing) this.finishClear();
    const { plate, crumb, up, high, tumble } = DEBRIS, plates = Math.min(count, DEBRIS.maxPerHit), luck = Math.random, around = (most: number): number => (luck() * 2 - 1) * most;
    for (let i = 0; i < plates + Math.round(plates * crumb.each); i++) {
      const glass = i >= plates, angle = Math.atan2(awayX, awayZ) + around(DEBRIS.spread), pace = speed * lerp(...DEBRIS.pace, luck()), carried = lerp(...DEBRIS.carry, luck());
      const size = lerp(...crumb.size, luck()), long = lerp(...plate.long, luck() ** plate.smaller);
      this.add({
        x, y: y + luck() * high, z,
        vx: car.vx * carried + Math.sin(angle) * pace, vy: up.least + luck() * speed * up.share, vz: car.vz * carried + Math.cos(angle) * pace,
        rx: luck() * Math.PI * 2, ry: luck() * Math.PI * 2, rz: luck() * Math.PI * 2,
        wx: around(tumble), wy: around(tumble), wz: around(tumble),
        sx: glass ? size : long, sy: glass ? size * crumb.thick : lerp(...plate.thick, luck()), sz: glass ? size : long * lerp(...plate.wide, luck()),
        bow: glass ? 0 : around(plate.bow) * long,
        way: luck() * Math.PI,
        seed: (glass ? -1 : 1) * (0.01 + luck()),
        age: 0,
        floorAt,
        under: bent?.under ?? null,
        station: bent?.station ?? 0,
        resting: false,
        colour: glass ? GLASS : colours[Math.floor(luck() * colours.length)]?.clone() ?? null,
      });
    }
    this.object.count = this.pieces.length;
    this.object.visible = true;
    this.recolour();
    this.object.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    if (this.pieces.length > 0) this.clearing = true;
  }

  update(dt: number): void {
    if (this.pieces.length === 0) {
      if (this.object.visible && canHideEmpty(this.object)) this.object.visible = false;
      return;
    }
    if (this.clearing) {
      this.shrink = Math.max(0, this.shrink - dt / DEBRIS.clearSeconds);
      if (this.shrink === 0) {
        this.finishClear();
        return;
      }
    }
    let moved = this.clearing;
    let colorsDirty = false;
    let write = 0;
    let oldest = -1;
    for (let read = 0; read < this.pieces.length; read++) {
      const piece = this.pieces[read];
      if (!piece) continue;
      piece.age += dt;
      if (piece.age >= DEBRIS.maxAgeSeconds) continue;
      if (oldest < 0 && read >= this.next) oldest = write;
      const lay = piece.resting;
      if (!lay) {
        moved = true;
        const slows = Math.exp(-DEBRIS.drag * dt);
        piece.vx *= slows;
        piece.vz *= slows;
        piece.vy -= DEBRIS.gravity * dt;
        piece.x += piece.vx * dt;
        piece.y += piece.vy * dt;
        piece.z += piece.vz * dt;
        piece.rx += piece.wx * dt;
        piece.ry += piece.wy * dt;
        piece.rz += piece.wz * dt;
        const road = piece.floorAt(piece.x, piece.z) + DEBRIS.above;
        if (piece.y < road + shardUnderside(piece)) {
          piece.vy = -piece.vy * DEBRIS.bounce;
          piece.vx *= DEBRIS.scrub;
          piece.vz *= DEBRIS.scrub;
          piece.wx *= DEBRIS.scrub;
          piece.wy *= DEBRIS.scrub;
          piece.wz *= DEBRIS.scrub;
          const flatX = lying(piece.rx), flatZ = lying(piece.rz), leans = Math.exp(-DEBRIS.lies * dt);
          piece.rx = lerp(flatX, piece.rx, leans);
          piece.rz = lerp(flatZ, piece.rz, leans);
          if (Math.hypot(piece.vx, piece.vy, piece.vz) < DEBRIS.restSpeed && Math.abs(piece.rx - flatX) + Math.abs(piece.rz - flatZ) < DEBRIS.flatWithin) {
            piece.resting = true;
            piece.rx = flatX;
            piece.rz = flatZ;
          }
          piece.y = road + shardUnderside(piece);
        }
      }
      const fadeScale = this.fadeScale(piece);
      const shifted = write !== read;
      if (shifted) {
        this.pieces[write] = piece;
        this.dress(write, piece);
        colorsDirty = true;
        moved = true;
      }
      if (!lay || this.clearing || fadeScale < 1 || shifted) {
        moved = true;
        this.write(write, piece, fadeScale);
      }
      write++;
    }
    if (write < this.pieces.length) {
      this.pieces.length = write;
      this.object.count = write;
      if (oldest > 0) {
        this.pieces.push(...this.pieces.splice(0, oldest));
        for (let slot = 0; slot < write; slot++) {
          const piece = this.pieces[slot];
          if (!piece) continue;
          this.dress(slot, piece);
          this.write(slot, piece, this.fadeScale(piece));
        }
        colorsDirty = true;
        moved = true;
      }
      this.next = 0;
      if (write === 0) {
        this.finishClear();
        return;
      }
    }
    if (colorsDirty) this.recolour();
    if (moved) this.object.instanceMatrix.needsUpdate = true;
  }

  private add(piece: Piece): void {
    const full = this.pieces.length >= DEBRIS.capacity, slot = full ? this.next : this.pieces.length;
    this.pieces[slot] = piece;
    if (full) this.next = (slot + 1) % DEBRIS.capacity;
    this.dress(slot, piece);
    this.write(slot, piece, 1);
  }

  private dress(slot: number, piece: Piece): void {
    this.object.setColorAt(slot, piece.colour ?? PLAIN_COLOUR);
    this.shapes.setXYZW(slot, piece.seed, piece.bow / piece.sy, Math.cos(piece.way), Math.sin(piece.way));
  }

  private recolour(): void {
    if (this.object.instanceColor) this.object.instanceColor.needsUpdate = true;
    this.shapes.needsUpdate = true;
  }

  private fadeScale(piece: Piece): number {
    return piece.age > DEBRIS.maxAgeSeconds - DEBRIS.fadeSeconds ? Math.max(0, (DEBRIS.maxAgeSeconds - piece.age) / DEBRIS.fadeSeconds) : 1;
  }

  private write(slot: number, piece: Piece, fadeScale: number): void {
    this.rotation.setFromEuler(this.euler.set(piece.rx, piece.ry, piece.rz));
    this.scale.set(piece.sx, piece.sy, piece.sz).multiplyScalar(this.shrink * fadeScale);
    this.matrix.compose(this.position.set(piece.x, piece.y, piece.z), this.rotation, this.scale);
    if (piece.under) {
      piece.station = piece.under(piece.x, piece.z, piece.station, this.bend);
      this.matrix.premultiply(this.bend);
    }
    this.object.setMatrixAt(slot, this.matrix);
  }

  private finishClear(): void {
    this.pieces.length = 0;
    this.next = 0;
    this.shrink = 1;
    this.clearing = false;
    this.object.count = 0;
    if (this.object.visible && canHideEmpty(this.object)) this.object.visible = false;
  }
}
