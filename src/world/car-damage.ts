import type { Chassis } from '../../sim/chassis.ts';
import * as THREE from 'three';

export const DAMAGE = {
  radius: 1.35,
  depthPerImpactSpeed: 0.011,
  minDepth: 0.03,
  maxDepth: 0.2,
  maxDent: 0.34,
  sag: 0.25,
  repairRate: 7,
  repairedWithin: 0.002,
  halfWidth: 0.85,
  halfLength: 2.16,
  foldsPerMetre: 9,
  bulletRadius: 0.44,
  bulletDepthPerDamage: 0.00095,
  bulletMinDepth: 0.014,
  bulletMaxDepth: 0.058,
  bulletCreaseBase: 0.55,
  bulletCreaseSpan: 0.9,
  bulletSag: 0.16,
  leastTurn: -0.5,
} as const;

export function worldToCarLocal(
  carX: number,
  carZ: number,
  carYaw: number,
  worldX: number,
  worldZ: number,
): { readonly x: number; readonly z: number } {
  const dx = worldX - carX;
  const dz = worldZ - carZ;
  const sin = Math.sin(carYaw);
  const cos = Math.cos(carYaw);
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}

interface Panel {
  readonly attribute: THREE.BufferAttribute;
  readonly geometry: THREE.BufferGeometry;
  readonly rest: Float32Array;
  readonly facing: { readonly attribute: THREE.BufferAttribute; readonly rest: Float32Array } | null;
  lying: Float32Array | null;
}

const fold = (x: number, y: number, z: number): number => 0.5 + 0.5 * Math.sin(x * DAMAGE.foldsPerMetre + z * 7.3 + y * 5.1) * Math.sin(z * DAMAGE.foldsPerMetre * 1.3 - x * 4.1 + y * 3.3);

export function facesOf(positions: ArrayLike<number>, corners: ArrayLike<number> | null): Float32Array {
  const faces = new Float32Array(positions.length), count = corners?.length ?? positions.length / 3;
  const at = (i: number): number => (corners?.[i] ?? i) * 3;
  for (let i = 0; i + 2 < count; i += 3) {
    const a = at(i), b = at(i + 1), c = at(i + 2), ax = positions[a] ?? 0, ay = positions[a + 1] ?? 0, az = positions[a + 2] ?? 0;
    const ux = (positions[b] ?? 0) - ax, uy = (positions[b + 1] ?? 0) - ay, uz = (positions[b + 2] ?? 0) - az, vx = (positions[c] ?? 0) - ax, vy = (positions[c + 1] ?? 0) - ay, vz = (positions[c + 2] ?? 0) - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) {
      faces[o] = (faces[o] ?? 0) + nx;
      faces[o + 1] = (faces[o + 1] ?? 0) + ny;
      faces[o + 2] = (faces[o + 2] ?? 0) + nz;
    }
  }
  for (let o = 0; o < faces.length; o += 3) {
    const x = faces[o] ?? 0, y = faces[o + 1] ?? 0, z = faces[o + 2] ?? 0, long = Math.hypot(x, y, z), share = long > 0 ? 1 / long : 0;
    faces[o] = x * share;
    faces[o + 1] = y * share;
    faces[o + 2] = z * share;
  }
  return faces;
}

export function tilt(into: { [at: number]: number }, normals: ArrayLike<number>, lying: ArrayLike<number>, dented: ArrayLike<number>): void {
  for (let o = 0; o < normals.length; o += 3) {
    const nx = normals[o] ?? 0, ny = normals[o + 1] ?? 0, nz = normals[o + 2] ?? 0, ax = lying[o] ?? 0, ay = lying[o + 1] ?? 0, az = lying[o + 2] ?? 0, bx = dented[o] ?? 0, by = dented[o + 1] ?? 0, bz = dented[o + 2] ?? 0;
    const same = ax * bx + ay * by + az * bz, turns = same > DAMAGE.leastTurn && same < 1, share = turns ? 1 / (1 + same) : 0;
    const vx = turns ? ay * bz - az * by : 0, vy = turns ? az * bx - ax * bz : 0, vz = turns ? ax * by - ay * bx : 0;
    const cx = vy * nz - vz * ny, cy = vz * nx - vx * nz, cz = vx * ny - vy * nx;
    into[o] = nx + cx + (vy * cz - vz * cy) * share;
    into[o + 1] = ny + cy + (vz * cx - vx * cz) * share;
    into[o + 2] = nz + cz + (vx * cy - vy * cx) * share;
  }
}

export class CarDamage {
  private frame: Chassis | undefined;
  private applied = 0;
  private readonly panels: Panel[] = [];
  private dented = false;
  private repairing = false;

  constructor(...parts: THREE.Object3D[]) {
    for (const part of parts) part.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const attribute = child.geometry.getAttribute('position');
      if (!(attribute instanceof THREE.BufferAttribute)) return;
      attribute.setUsage(THREE.DynamicDrawUsage);
      const normal = child.geometry.getAttribute('normal'), facing = normal instanceof THREE.BufferAttribute && normal.array instanceof Float32Array ? { attribute: normal, rest: Float32Array.from(normal.array) } : null;
      this.panels.push({ attribute, geometry: child.geometry, rest: Float32Array.from(attribute.array), facing, lying: null });
    });
  }

  bind(frame: Chassis | undefined): void {
    if (this.frame !== frame) {
      if (this.dented) this.restore();
      this.frame = frame;
      this.applied = 0;
    }
    if (!frame || frame.hitCount === this.applied) return;
    const pending = frame.hitCount - this.applied;
    if (pending > frame.hits.length && this.dented) this.restore();
    const offset = Math.max(0, frame.hits.length - pending);
    for (let i = offset; i < frame.hits.length; i++) {
      const hit = frame.hits[i];
      if (!hit) continue;
      if (hit.bullet) this.bulletHit(hit.x, hit.z, hit.strength);
      else this.hit(hit.x, hit.z, hit.strength);
    }
    this.applied = frame.hitCount;
  }

  static contact(directionX: number, directionZ: number): { x: number; z: number } {
    const reach = Math.min(DAMAGE.halfWidth / Math.max(Math.abs(directionX), 1e-4), DAMAGE.halfLength / Math.max(Math.abs(directionZ), 1e-4));
    return { x: directionX * reach, z: directionZ * reach };
  }

  hit(directionX: number, directionZ: number, impactSpeed: number): void {
    const centre = CarDamage.contact(directionX, directionZ);
    const depth = Math.min(DAMAGE.maxDepth, Math.max(DAMAGE.minDepth, impactSpeed * DAMAGE.depthPerImpactSpeed));
    for (const panel of this.panels) {
      const array = panel.attribute.array, rest = panel.rest;
      let touched = false;
      for (let i = 0; i < panel.attribute.count; i++) {
        const o = i * 3;
        const x = array[o] ?? 0, y = array[o + 1] ?? 0, z = array[o + 2] ?? 0;
        const reach = Math.hypot(x - centre.x, z - centre.z);
        if (reach >= DAMAGE.radius) continue;
        const weight = (1 - reach / DAMAGE.radius) ** 2;
        const crease = fold(rest[o] ?? 0, rest[o + 1] ?? 0, rest[o + 2] ?? 0);
        const push = depth * weight * (0.45 + 1.1 * crease);
        let dx = x - directionX * push - (rest[o] ?? 0);
        let dy = y - push * DAMAGE.sag * (1 - crease) - (rest[o + 1] ?? 0);
        let dz = z - directionZ * push - (rest[o + 2] ?? 0);
        const dent = Math.hypot(dx, dy, dz);
        if (dent > DAMAGE.maxDent) {
          const scale = DAMAGE.maxDent / dent;
          dx *= scale; dy *= scale; dz *= scale;
        }
        array[o] = (rest[o] ?? 0) + dx;
        array[o + 1] = (rest[o + 1] ?? 0) + dy;
        array[o + 2] = (rest[o + 2] ?? 0) + dz;
        touched = true;
      }
      if (!touched) continue;
      panel.attribute.needsUpdate = true;
      this.shade(panel);
    }
    this.dented = true;
    this.repairing = false;
  }

  bulletHit(localX: number, localZ: number, damage: number): boolean {
    if (!Number.isFinite(localX) || !Number.isFinite(localZ) || !Number.isFinite(damage) || damage <= 0) return false;
    const cx = Math.max(-DAMAGE.halfWidth, Math.min(DAMAGE.halfWidth, localX));
    const cz = Math.max(-DAMAGE.halfLength, Math.min(DAMAGE.halfLength, localZ));
    const len = Math.hypot(cx, cz);
    const nx = len > 1e-4 ? cx / len : 0;
    const nz = len > 1e-4 ? cz / len : 1;
    const depth = Math.min(DAMAGE.bulletMaxDepth, Math.max(DAMAGE.bulletMinDepth, damage * DAMAGE.bulletDepthPerDamage));
    let anyTouched = false;
    for (const panel of this.panels) {
      const array = panel.attribute.array, rest = panel.rest;
      let touched = false;
      for (let i = 0; i < panel.attribute.count; i++) {
        const o = i * 3;
        const x = array[o] ?? 0, y = array[o + 1] ?? 0, z = array[o + 2] ?? 0;
        const reach = Math.hypot(x - cx, z - cz);
        if (reach >= DAMAGE.bulletRadius) continue;
        const weight = (1 - reach / DAMAGE.bulletRadius) ** 2;
        const crease = fold(rest[o] ?? 0, rest[o + 1] ?? 0, rest[o + 2] ?? 0);
        const push = depth * weight * (DAMAGE.bulletCreaseBase + DAMAGE.bulletCreaseSpan * crease);
        let dx = x - nx * push - (rest[o] ?? 0);
        let dy = y - push * DAMAGE.bulletSag * (1 - crease) - (rest[o + 1] ?? 0);
        let dz = z - nz * push - (rest[o + 2] ?? 0);
        const dent = Math.hypot(dx, dy, dz);
        if (dent > DAMAGE.maxDent) {
          const scale = DAMAGE.maxDent / dent;
          dx *= scale; dy *= scale; dz *= scale;
        }
        array[o] = (rest[o] ?? 0) + dx;
        array[o + 1] = (rest[o + 1] ?? 0) + dy;
        array[o + 2] = (rest[o + 2] ?? 0) + dz;
        touched = true;
      }
      if (!touched) continue;
      panel.attribute.needsUpdate = true;
      this.shade(panel);
      anyTouched = true;
    }
    if (anyTouched) {
      this.dented = true;
      this.repairing = false;
    }
    return anyTouched;
  }

  repair(): void {
    this.repairing = this.dented;
  }

  update(dt: number): void {
    if (!this.repairing) return;
    const blend = 1 - Math.exp(-DAMAGE.repairRate * dt);
    let furthest = 0;
    for (const panel of this.panels) {
      const array = panel.attribute.array, rest = panel.rest;
      for (let i = 0; i < array.length; i++) {
        const gap = (rest[i] ?? 0) - (array[i] ?? 0);
        if (gap === 0) continue;
        furthest = Math.max(furthest, Math.abs(gap));
        array[i] = (array[i] ?? 0) + gap * blend;
      }
      panel.attribute.needsUpdate = true;
      if (!panel.facing) continue;
      const { attribute: { array: normals }, rest: faced } = panel.facing;
      for (let i = 0; i < normals.length; i++) normals[i] = (normals[i] ?? 0) + ((faced[i] ?? 0) - (normals[i] ?? 0)) * blend;
      panel.facing.attribute.needsUpdate = true;
    }
    if (furthest <= DAMAGE.repairedWithin) this.restore();
  }

  private shade(panel: Panel): void {
    const { attribute, geometry, rest, facing } = panel, corners = geometry.getIndex()?.array ?? null;
    if (!facing) {
      geometry.computeVertexNormals();
      return;
    }
    panel.lying ??= facesOf(rest, corners);
    tilt(facing.attribute.array, facing.rest, panel.lying, facesOf(attribute.array, corners));
    facing.attribute.needsUpdate = true;
  }

  private restore(): void {
    for (const panel of this.panels) {
      panel.attribute.array.set(panel.rest);
      panel.attribute.needsUpdate = true;
      panel.facing?.attribute.array.set(panel.facing.rest);
      if (panel.facing) panel.facing.attribute.needsUpdate = true;
      else panel.geometry.computeVertexNormals();
    }
    this.repairing = false;
    this.dented = false;
  }
}
