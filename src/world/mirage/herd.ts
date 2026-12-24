import * as THREE from 'three';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { fadeEnd, fadeHolds, fadesApart, fadeWhole, watch, type FadeMeasure } from './crossfade.ts';
import { beside, coneOf, createStepper, faces, sweeps, type Cone, type Facing } from './facing.ts';
import type { MirageUniforms } from './finish.ts';
import { HORIZON, sawFrom, strayed, type Eye, type Horizon } from './horizon.ts';
import { MIRAGE_SKY } from './sky.ts';

export const HERD = {
  lowestSun: 0.15,
  shadowLength: 1.3,
  high: 3,
  boxSlack: 24,
  wideSeconds: 0.5,
  spread: 0.618034,
  smallestCell: 8,
  middleCell: 4096,
  ranges: 8,
  castless: -1,
  taller: 1.1,
  shadowPieces: 4,
} as const;

const GROUP = { both: 0, shown: 1, reaching: 2, boxed: 3, rest: 4 } as const;
type Group = (typeof GROUP)[keyof typeof GROUP];
const SHOWN_FIRST: readonly Group[] = [GROUP.both, GROUP.shown, GROUP.reaching, GROUP.boxed, GROUP.rest];
const CAST_FIRST: readonly Group[] = [GROUP.both, GROUP.reaching, GROUP.boxed, GROUP.shown, GROUP.rest];

export interface Spots {
  readonly matrices: Float32Array;
  readonly size: Float32Array;
  readonly room: Float32Array;
  readonly tall: Float32Array;
  readonly cut: Float32Array;
}

export interface Patch {
  readonly x: number;
  readonly z: number;
  readonly reach: number;
  readonly top: number;
  readonly rows: Int32Array;
}

export interface Patches {
  readonly cell: number;
  readonly list: readonly Patch[];
  readonly cells: ReadonlyMap<number, Patch>;
}

export interface Kept {
  readonly name: string;
  readonly wide: number;
  readonly from: Float32Array;
}

export interface HerdPart {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly depth?: THREE.Material | undefined;
}

export interface HerdPlan {
  readonly name: string;
  readonly spots: Spots;
  readonly patches: Patches;
  readonly parts: readonly HerdPart[];
  readonly kept?: readonly Kept[];
  readonly step: number;
  readonly inner?: number;
  readonly outer?: number;
  readonly shade?: number;
  readonly casts?: boolean;
  readonly mirrored?: boolean;
  readonly share?: 'whole' | 'fading' | undefined;
  readonly phase?: number;
}

export interface Herds {
  add(plan: HerdPlan): readonly THREE.InstancedMesh[];
  update(at: Facing): void;
}

export function createSpots(count: number, matrixOf: (row: number, into: THREE.Matrix4) => void): Spots {
  const matrices = new Float32Array(count * 16), matrix = new THREE.Matrix4();
  for (let row = 0; row < count; row++) {
    matrixOf(row, matrix);
    matrix.toArray(matrices, row * 16);
  }
  return { matrices, size: new Float32Array(count).fill(1), room: new Float32Array(count), tall: new Float32Array(count), cut: new Float32Array(count) };
}

export function measure(spots: Spots, rows: Iterable<number>, geometries: readonly THREE.BufferGeometry[]): void {
  const box = new THREE.Box3(), { matrices, room, tall } = spots;
  for (const geometry of geometries) {
    geometry.computeBoundingBox();
    if (geometry.boundingBox) box.union(geometry.boundingBox);
  }
  if (box.isEmpty()) return;
  const { min, max } = box, corners = [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => [x, y, z] as const)));
  for (const row of rows) {
    const at = row * 16, turned = (axis: number, [x, y, z]: readonly [number, number, number]): number => (matrices[at + axis] ?? 0) * x + (matrices[at + 4 + axis] ?? 0) * y + (matrices[at + 8 + axis] ?? 0) * z;
    for (const corner of corners) {
      room[row] = Math.max(room[row] ?? 0, Math.hypot(turned(0, corner), turned(2, corner)));
      tall[row] = Math.max(tall[row] ?? 0, turned(1, corner));
    }
  }
}

const cellOf = (across: number, along: number): number => (across + HERD.middleCell) * HERD.middleCell * 2 + along + HERD.middleCell;

function binned({ matrices }: Spots, rows: Iterable<number>, cell: number): Map<number, number[]> {
  const cells = new Map<number, number[]>();
  for (const row of rows) {
    const key = cellOf(Math.floor((matrices[row * 16 + 12] ?? 0) / cell), Math.floor((matrices[row * 16 + 14] ?? 0) / cell)), held = cells.get(key);
    if (held) held.push(row);
    else cells.set(key, [row]);
  }
  return cells;
}

export function patchesOf(spots: Spots, rows: readonly number[], cell = Infinity): Patches {
  const { matrices, tall } = spots, middle = (values: readonly number[]): number => (values.reduce((low, value) => Math.min(low, value), Infinity) + values.reduce((high, value) => Math.max(high, value), -Infinity)) / 2;
  const cells = new Map([...binned(spots, rows, cell)].map(([key, held]): [number, Patch] => {
    const xs = held.map((row) => matrices[row * 16 + 12] ?? 0), zs = held.map((row) => matrices[row * 16 + 14] ?? 0), x = middle(xs), z = middle(zs);
    return [key, { x, z, reach: xs.reduce((far, value, i) => Math.max(far, Math.hypot(value - x, (zs[i] ?? 0) - z)), 0), top: held.reduce((top, row) => Math.max(top, (matrices[row * 16 + 13] ?? 0) + (tall[row] ?? 0) * HERD.taller), -Infinity), rows: Int32Array.from(held) }];
  }));
  return { cell, cells, list: [...cells.values()] };
}

export function mostWithin(spots: Spots, rows: readonly number[], reach: number): number {
  if (!Number.isFinite(reach)) return rows.length;
  const around = new Map<number, number>();
  let most = 0;
  for (const [key, { length }] of binned(spots, rows, Math.max(HERD.smallestCell, reach))) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const near = key + cellOf(i, j) - cellOf(0, 0), sum = (around.get(near) ?? 0) + length;
    around.set(near, sum);
    most = Math.max(most, sum);
  }
  return Math.min(rows.length, most);
}

export interface Look {
  readonly at: Facing;
  readonly cone: Cone;
  readonly half: number;
  readonly boxX: number;
  readonly boxZ: number;
  readonly rightX: number;
  readonly rightZ: number;
  readonly upX: number;
  readonly upY: number;
  readonly upZ: number;
  readonly throwX: number;
  readonly throwZ: number;
}

export function lookFrom(at: Facing, sun: THREE.Vector3, half: number): Look {
  const cone = coneOf(at), lead = half * MIRAGE_SKY.shadowLead, long = Math.max(sun.length(), 1e-4), x = sun.x / long, y = sun.y / long, z = sun.z / long, flat = Math.max(Math.hypot(x, z), 1e-4), rightX = z / flat, rightZ = -x / flat, low = Math.max(y, HERD.lowestSun);
  return { at, cone, half: half + HERD.boxSlack, boxX: at.x + cone.aheadX * lead, boxZ: at.z + cone.aheadZ * lead, rightX, rightZ, upX: y * rightZ, upY: flat, upZ: -y * rightX, throwX: -x / low, throwZ: -z / low };
}

function shadowHidden(horizon: Horizon, x: number, top: number, z: number, room: number, throwX: number, throwZ: number, drop: number): boolean {
  const pieces = HERD.shadowPieces, wide = room + Math.hypot(throwX, throwZ) / pieces / 2;
  for (let i = 0; i < pieces; i++) if (!horizon.hides(x + throwX * (i + 0.5) / pieces, top - drop * i / pieces, z + throwZ * (i + 0.5) / pieces, wide)) return false;
  return true;
}

export function groupOf(look: Look, x: number, y: number, z: number, room: number, tall: number, casts: boolean, horizon: Horizon | null = null): Group {
  const top = y + tall * HERD.taller, shown = beside(look.cone, x, z) <= room && !horizon?.hides(x, top, z, room);
  if (!casts) return shown ? GROUP.shown : GROUP.rest;
  const px = x - look.boxX, pz = z - look.boxZ, across = Math.abs(px * look.rightX + pz * look.rightZ), up = px * look.upX + y * look.upY + pz * look.upZ, edge = look.half + room;
  if (across > edge || up > edge || up + tall * look.upY < -edge) return shown ? GROUP.shown : GROUP.rest;
  if (shown) return GROUP.both;
  const drop = tall * HERD.shadowLength + (tall > HERD.high ? Math.max(0, y) : 0);
  const throwX = look.throwX * drop, throwZ = look.throwZ * drop;
  return sweeps(look.cone, x, z, throwX, throwZ, room) && !(horizon && shadowHidden(horizon, x, top, z, room, throwX, throwZ, drop)) ? GROUP.reaching : GROUP.boxed;
}

export function shellOf(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const shell = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) if (!(attribute instanceof THREE.InstancedBufferAttribute)) shell.setAttribute(name, attribute);
  return shell.setIndex(geometry.getIndex());
}

const instanced = (count: number, wide: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(count * wide), wide).setUsage(THREE.DynamicDrawUsage);

function touch(attribute: THREE.InstancedBufferAttribute, from: number, to: number): void {
  if (attribute.updateRanges.length >= HERD.ranges) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, attribute.array.length);
  } else attribute.addUpdateRange(from * attribute.itemSize, (to - from + 1) * attribute.itemSize);
  attribute.needsUpdate = true;
}

export const stays = (cut: number, turned: number): boolean => cut === 0 || cut < 0 && turned >= 1;

export function alongTrack(track: Track, station: number, { uWatch: { value } }: Pick<MirageUniforms, 'uWatch'>): Facing {
  const { tx, tz } = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  return { x: value.x, z: value.y, yaw: Math.atan2(tx, tz), detail: 1 };
}

export function createHerds(shared: Pick<MirageUniforms, 'uWatch' | 'uTime' | 'uSunWay' | 'uTurn'>, fade: FadeMeasure = 'detail', skyline: Horizon | null = null): Herds {
  const herds: { readonly stepped: (at: Facing, now: boolean) => boolean; readonly fill: (look: Look, from: Eye | null) => void; readonly renews: (eye: Eye | undefined, begins: boolean) => boolean }[] = [], picks = SHOWN_FIRST.map(() => new Int32Array(0));
  let half: number = MIRAGE_SKY.shadowWide.halfExtent, measured = half, wideUntil = -1, turning = false;
  return {
    add({ name, spots, patches, parts, kept = [], step, inner = 0, outer = 0, shade = 0, casts = false, mirrored = false, share, phase = (herds.length * HERD.spread) % 1 }) {
      const { matrices, size, room, tall, cut } = spots, rows = patches.list.flatMap((patch) => [...patch.rows]), sizes = rows.map((row) => size[row] ?? 1), biggest = sizes.reduce((most, value) => Math.max(most, value), 0), smallest = sizes.reduce((least, value) => Math.min(least, value), Infinity), roomiest = rows.reduce((most, row) => Math.max(most, room[row] ?? 0), 0);
      if (sizes.some((large) => [outer, casts ? shade : 0].some((edge) => !fadesApart(inner * large, edge * large)))) throw new Error(`${name} leaves before it has come`);
      const most = Math.max(1, mostWithin(spots, rows, outer === 0 ? Infinity : fadeEnd(outer * biggest) + step)), held = new Int32Array(most).fill(-1), used = SHOWN_FIRST.map(() => 0);
      picks.forEach((pick, group) => { if (pick.length < rows.length) picks[group] = new Int32Array(rows.length); });
      const places = instanced(most, 16), fades = instanced(most, 4), copies = kept.map((one) => ({ ...one, into: instanced(most, one.wide) })), counts = { shown: 0, cast: 0, wide: 0, all: 0 };
      const horizon = step < HORIZON.step ? null : skyline;
      let cone = coneOf({ x: 0, z: 0, yaw: 0, detail: 1 }), seenFrom: Eye | null = null;
      const sure = (camera: THREE.Camera): boolean => seenFrom === null || sawFrom(seenFrom, camera);
      const meshes = parts.map(({ geometry, material, depth }) => {
        const mesh = new THREE.InstancedMesh(geometry, material, 0);
        mesh.instanceMatrix = places;
        geometry.setAttribute('aFade', fades);
        for (const copy of copies) {
          if (copy.name === 'instanceColor') mesh.instanceColor = copy.into;
          else geometry.setAttribute(copy.name, copy.into);
        }
        mesh.name = name;
        mesh.frustumCulled = false;
        mesh.castShadow = casts;
        if (depth) mesh.customDepthMaterial = depth;
        mesh.onBeforeRender = (_renderer, _scene, camera) => {
          const ahead = faces(cone, camera);
          if (!ahead && camera.layers.isEnabled(UNREFLECTED_LAYER)) wideUntil = shared.uTime.value + HERD.wideSeconds;
          mesh.count = ahead && sure(camera) ? counts.shown : counts.all;
        };
        mesh.onBeforeShadow = (_renderer, _object, camera, shadowCamera) => {
          if (shadowCamera instanceof THREE.OrthographicCamera) measured = shadowCamera.right;
          mesh.count = wideUntil < shared.uTime.value && faces(cone, camera) && sure(camera) ? counts.cast : counts.wide;
        };
        mesh.onAfterRender = mesh.onAfterShadow = () => { mesh.count = counts.all; };
        return mesh;
      });
      const write = (slot: number, row: number): void => {
        const large = size[row] ?? 1;
        for (let k = 0; k < 16; k++) places.array[slot * 16 + k] = matrices[row * 16 + k] ?? 0;
        fades.setXYZW(slot, inner * large, outer * large, casts ? shade * large : HERD.castless, cut[row] ?? 0);
        for (const { into, from, wide } of copies) for (let k = 0; k < wide; k++) into.array[slot * wide + k] = from[row * wide + k] ?? 0;
      };
      const put = (group: Group, row: number): void => {
        const pick = picks[group], slot = used[group] ?? 0;
        if (pick) pick[slot] = row;
        used[group] = slot + 1;
      };
      const visit = (look: Look, patch: Patch, sight: Horizon | null): void => {
        const { at: { x, z, detail }, cone: way } = look, scale = outer < 0 ? 1 : detail, gap = Math.hypot(patch.x - x, patch.z - z), low = gap - patch.reach, high = gap + patch.reach, begins = mirrored || inner === 0 ? -Infinity : inner * detail;
        if (outer !== 0 && low > fadeEnd(outer * biggest) * scale + step || high < begins * smallest - step) return;
        const side = beside(way, patch.x, patch.z), casting = casts && (shade === 0 || low - step < fadeEnd(shade * biggest) * detail) && Math.abs((patch.x - look.boxX) * look.rightX + (patch.z - look.boxZ) * look.rightZ) - patch.reach <= look.half + roomiest;
        const settled = share === undefined && !casting && low > begins * biggest - step && (outer === 0 || high < fadeEnd(outer * smallest) * scale + step);
        const gone = side - patch.reach > roomiest || sight?.hides(patch.x, patch.top, patch.z, patch.reach + roomiest) === true, together = casting ? null : gone ? GROUP.rest : side + patch.reach <= 0 && !sight ? GROUP.shown : null;
        if (settled && together !== null) {
          for (let i = 0; i < patch.rows.length; i++) put(together, patch.rows[i] ?? 0);
          return;
        }
        for (let i = 0; i < patch.rows.length; i++) {
          const row = patch.rows[i] ?? 0, px = matrices[row * 16 + 12] ?? 0, pz = matrices[row * 16 + 14] ?? 0, dx = px - x, dz = pz - z, away = Math.sqrt(dx * dx + dz * dz), large = size[row] ?? 1;
          const whole = share !== undefined && stays(cut[row] ?? 0, shared.uTurn.value) && fadeWhole(inner * large, outer * large, away, detail, step);
          if (share === 'whole' ? !whole : whole || !fadeHolds(mirrored ? 0 : inner * large, outer * large, away, detail, step)) continue;
          put(together ?? groupOf(look, px, matrices[row * 16 + 13] ?? 0, pz, room[row] ?? 0, tall[row] ?? 0, casting && (shade === 0 || away - step < fadeEnd(shade * large) * detail), sight), row);
        }
      };
      const fill = (look: Look, from: Eye | null): void => {
        const { cell, cells, list } = patches, { x, z, detail } = look.at, reach = outer === 0 ? Infinity : fadeEnd(outer * biggest) * (outer < 0 ? 1 : detail) + step, wide = Math.ceil(reach / cell), sight = from && horizon;
        used.fill(0);
        if ((wide * 2 + 1) ** 2 < list.length) {
          const across = Math.floor(x / cell), along = Math.floor(z / cell);
          for (let i = -wide; i <= wide; i++) for (let j = -wide; j <= wide; j++) {
            const patch = cells.get(cellOf(across + i, along + j));
            if (patch) visit(look, patch, sight);
          }
        } else for (const patch of list) visit(look, patch, sight);
        const [both = 0, shown = 0, reaching = 0, boxed = 0] = used, shownFirst = shown <= reaching + boxed;
        let slot = 0, first = most, final = -1;
        for (const group of shownFirst ? SHOWN_FIRST : CAST_FIRST) for (let i = 0, many = used[group] ?? 0; i < many && slot < most; i++, slot++) {
          const row = picks[group]?.[i] ?? 0;
          if (held[slot] === row) continue;
          held[slot] = row;
          write(slot, row);
          first = Math.min(first, slot);
          final = slot;
        }
        if (final >= first) for (const attribute of [places, fades, ...copies.map(({ into }) => into)]) touch(attribute, first, final);
        cone = look.cone;
        seenFrom = sight && from;
        counts.all = slot;
        counts.shown = Math.min(slot, both + shown + (shownFirst ? 0 : reaching + boxed));
        counts.cast = Math.min(slot, both + reaching + (shownFirst ? shown : 0));
        counts.wide = Math.min(slot, counts.cast + boxed);
        for (const mesh of meshes) {
          mesh.count = slot;
          mesh.visible = slot > 0;
        }
      };
      herds.push({ stepped: createStepper(horizon ? HORIZON.step : step, phase), fill, renews: (eye, begins) => begins && (horizon !== null || share !== undefined) || eye !== undefined && seenFrom !== null && strayed(seenFrom, eye) });
      return meshes;
    },
    update(at) {
      const seen = fade === 'detail' ? watch(shared, at) : { ...at, detail: 1 }, resized = measured !== half, turns = shared.uTurn.value > 0 && shared.uTurn.value < 1, begins = turns && !turning;
      let look: Look | null = null, from: Eye | null = null;
      half = measured;
      turning = turns;
      for (const { stepped, fill, renews } of herds) if (stepped(seen, resized || renews(at.eye, begins))) {
        if (skyline && at.eye) from ??= skyline.look(at.eye, at.yaw, shared.uTurn.value > 0);
        fill(look ??= lookFrom(seen, shared.uSunWay.value, half), from);
      }
    },
  };
}
