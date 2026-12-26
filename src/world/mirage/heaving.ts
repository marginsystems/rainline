import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { heave, swing, type Arm, type HeavePose } from './heave.ts';
import type { Triple } from './solid.ts';

export interface HeavingSpec {
  readonly pivot: Triple;
  readonly across: Triple;
  readonly drop: number;
  readonly lock: number;
  readonly over?: number;
  readonly arm?: Arm;
}

export interface HeavingLayer {
  readonly name: string;
  readonly material: THREE.Material;
  readonly parts: readonly (THREE.BufferGeometry | null)[];
  readonly dress?: (mesh: THREE.Mesh) => void;
  readonly lasts?: number;
}

export interface Heaving {
  readonly group: THREE.Group;
  readonly meshes: readonly THREE.Mesh[];
  update(phaseOf: (section: number) => number, station?: number): void;
  carry(section: number, spot: THREE.Vector3): boolean;
}

interface Laid {
  readonly still: THREE.Mesh;
  readonly movers: readonly (THREE.Mesh | null)[];
  readonly ends: readonly number[];
  readonly lasts: number;
}

const drawnCorners = (geometry: THREE.BufferGeometry): number => geometry.getIndex()?.count ?? geometry.getAttribute('position').count;

function sharing(whole: THREE.BufferGeometry, from: number, count: number, around: THREE.Sphere): THREE.BufferGeometry {
  const view = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(whole.attributes)) view.setAttribute(name, attribute);
  view.setIndex(whole.getIndex());
  view.setDrawRange(from, count);
  view.boundingSphere = around;
  return view;
}

function layOut({ name, material, parts, dress, lasts = Infinity }: HeavingLayer, specs: readonly HeavingSpec[]): Laid | null {
  const some = parts.flatMap((part, i) => (part && drawnCorners(part) > 0 ? [{ part, i }] : []));
  if (some.length === 0) return null;
  for (const { part, i } of some) part.setAttribute('aLock', new THREE.BufferAttribute(new Float32Array(part.getAttribute('position').count).fill(specs[i]?.lock ?? 0), 1));
  const whole = mergeGeometries(some.map(({ part }) => part)), movers: (THREE.Mesh | null)[] = parts.map(() => null), ends: number[] = [];
  const show = (geometry: THREE.BufferGeometry): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    dress?.(mesh);
    return mesh;
  };
  let at = 0;
  parts.forEach((part, i) => {
    const count = part ? drawnCorners(part) : 0;
    if (part && count > 0) {
      part.computeBoundingSphere();
      movers[i] = show(sharing(whole, at, count, part.boundingSphere ?? new THREE.Sphere()));
    }
    at += count;
    ends.push(at);
  });
  whole.computeBoundingSphere();
  return { still: show(whole), movers, ends, lasts };
}

export function buildHeaving(specs: readonly HeavingSpec[], layers: readonly HeavingLayer[]): Heaving {
  const group = new THREE.Group(), laid = layers.flatMap((layer) => layOut(layer, specs) ?? []), meshes = laid.flatMap(({ still, movers }) => [still, ...movers.filter((mover) => mover !== null)]);
  const pose: HeavePose = { up: 0, tilt: 0 }, places = specs.map(() => new THREE.Matrix4()), moves = specs.map(() => false), away = new THREE.Matrix4(), axes = specs.map(({ across }) => new THREE.Vector3(...across).normalize());
  for (const mesh of meshes) mesh.visible = false;
  if (meshes.length > 0) group.add(...meshes);
  return {
    group, meshes,
    update(phaseOf, station = -Infinity) {
      let still = 0;
      while (still < specs.length && phaseOf(still) >= 1) still++;
      for (const { still: whole, ends, lasts } of laid) {
        let past = 0;
        while (past < still && station > (specs[past]?.lock ?? 0) + lasts) past++;
        const from = ends[past - 1] ?? 0;
        whole.visible = still > past;
        whole.geometry.setDrawRange(from, (ends[still - 1] ?? 0) - from);
      }
      specs.forEach(({ pivot, drop, over, arm }, i) => {
        const phase = i < still ? 1 : phaseOf(i), moving = i >= still && phase > 0, axis = axes[i], matrix = places[i];
        moves[i] = moving;
        if (moving && axis && matrix) {
          if (arm) swing(phase, arm, pose);
          else heave(phase, drop, pose, over);
          matrix.makeRotationAxis(axis, pose.tilt);
          away.makeTranslation(-pivot[0], -pivot[1], -pivot[2]);
          matrix.multiply(away);
          away.makeTranslation(pivot[0], pivot[1] + pose.up, pivot[2]);
          matrix.premultiply(away);
        }
        for (const { movers } of laid) {
          const mover = movers[i];
          if (!mover) continue;
          mover.visible = moving;
          if (!moving || !matrix) continue;
          mover.matrix.copy(matrix);
          mover.matrixWorldNeedsUpdate = true;
        }
      });
    },
    carry(section, spot) {
      const place = places[section];
      if (!moves[section] || !place) return false;
      spot.applyMatrix4(place);
      return true;
    },
  };
}
