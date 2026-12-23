import * as THREE from 'three';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { HOUSE_ROW, type Dress } from './dress.ts';
import { apart, createStepper, unseen, type Facing } from './facing.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { Solid, type Triple } from './solid.ts';
import { loneHouses, type TownAssets } from './town.ts';

export const TOWN_LIFE = {
  seed: 512,
  restep: 12,
  reach: 330,
  room: 6,
  aerials: { share: 0.86, second: 0.42, inset: 0.34, tall: [1.7, 3.3], mast: 0.05, boom: [0.7, 1.25], bars: 5, bar: [0.36, 0.86], thin: 0.024, colour: [0.17, 0.165, 0.16] },
  tanks: { share: 0.4, wide: 0.86, tall: 1.15, foot: 0.24, inset: 0.26, flat: 0.12, colours: [[0.34, 0.36, 0.37], [0.5, 0.47, 0.42], [0.13, 0.15, 0.17]] },
  laundry: { share: 0.62, most: 3, wide: 3.2, cloths: 5, drop: [0.45, 1.05], out: 0.42, storey: 3.1, above: 0.72, inset: 0.24, flat: 0.12, rope: 0.018, kinds: 4, colours: [[0.72, 0.7, 0.65], [0.66, 0.67, 0.68], [0.24, 0.32, 0.42], [0.46, 0.12, 0.09], [0.6, 0.44, 0.2], [0.3, 0.38, 0.28], [0.7, 0.62, 0.56]] },
} as const;

type Spot = readonly [number, number, number];
type Reader = (x: number, y: number) => number;

function crossing(geometry: THREE.BufferGeometry, across: 0 | 1 | 2, along: 0 | 1 | 2, deep: 0 | 1 | 2): Reader {
  const position = geometry.getAttribute('position'), index = geometry.getIndex(), total = index ? index.count : position.count, faces: Spot[][] = [];
  for (let i = 0; i < total; i += 3) faces.push([0, 1, 2].map((k): Spot => {
    const at = index ? index.getX(i + k) : i + k, whole: Spot = [position.getX(at), position.getY(at), position.getZ(at)];
    return [whole[across], whole[along], whole[deep]];
  }));
  return (x, y) => {
    let best = Number.NEGATIVE_INFINITY;
    for (const [a, b, c] of faces) {
      if (!a || !b || !c) continue;
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-6) continue;
      const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area, v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) best = Math.max(best, a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v);
    }
    return best;
  };
}

export const roofOf = (geometry: THREE.BufferGeometry): Reader => crossing(geometry, 0, 2, 1);
export const frontOf = (geometry: THREE.BufferGeometry): Reader => crossing(geometry, 0, 1, 2);

export function washing(seed: number): THREE.BufferGeometry {
  const random = seededRandom(seed), solid = new Solid(), { wide, cloths, drop, colours } = TOWN_LIFE.laundry;
  let x = -wide / 2 + 0.02;
  for (let i = 0; i < cloths; i++) {
    const room = wide / cloths, across = room * between(random, 0.55, 0.94), fall = between(random, drop[0], drop[1]), sag = 0.05 * Math.sin((x + wide / 2) / wide * Math.PI), colour: Triple = colours[Math.floor(random() * colours.length)] ?? colours[0], top = -sag, low = top - fall;
    const corners: Triple[] = [[x, low, between(random, -0.05, 0.05)], [x + across, low + between(random, -0.04, 0.04), between(random, -0.05, 0.05)], [x + across, top, 0], [x, top, 0]];
    solid.face(corners, [[0, 0], [1, 0], [1, 1], [0, 1]], { colour });
    x += room;
  }
  return solid.geometry();
}

export function tank(): THREE.BufferGeometry {
  const { wide, tall, foot } = TOWN_LIFE.tanks, outline = [[0, 0], [wide / 2 - 0.03, 0], [wide / 2, 0.05], [wide / 2, tall * 0.8], [wide * 0.36, tall * 0.95], [0.09, tall], [0, tall]].map(([across = 0, up = 0]) => new THREE.Vector2(across, up + foot));
  return new THREE.LatheGeometry(outline, 14);
}

interface Home { readonly x: number; readonly z: number; readonly parts: readonly (readonly [number, THREE.Matrix4])[] }

export interface TownLifeView {
  readonly group: THREE.Group;
  update(at: Facing): void;
}

export function buildTownLife(assets: TownAssets, dress: Dress, shared: MirageUniforms): TownLifeView {
  const group = new THREE.Group(), random = seededRandom(TOWN_LIFE.seed), row = Object.keys(HOUSE_ROW).length, { houses, note } = dress, { aerials, tanks, laundry } = TOWN_LIFE, up = new THREE.Vector3(0, 1, 0), still = new THREE.Quaternion(), read = (at: number, field: keyof typeof HOUSE_ROW): number => houses[at * row + HOUSE_ROW[field]] ?? 0;
  const forms = note.houses.map((name) => {
    const geometry = assets.kit.get(`${name}-far`)?.[0]?.geometry;
    if (!geometry) return null;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox ?? new THREE.Box3();
    return { roof: roofOf(geometry), front: frontOf(geometry), box, size: box.getSize(new THREE.Vector3()), middle: box.getCenter(new THREE.Vector3()) };
  });
  const homes: Home[] = [], lone = loneHouses(houses);
  for (let at = 0; at < houses.length / row; at++) {
    const form = forms[read(at, 'piece')], parts: [number, THREE.Matrix4][] = [], x = read(at, 'x'), z = read(at, 'z');
    if (!form || lone[at]) continue;
    const { size, middle, box } = form, house = new THREE.Matrix4().makeRotationAxis(up, read(at, 'yaw')).setPosition(x, read(at, 'y'), z);
    const put = (kind: number, place: Spot, scale: Spot, turn = 0): void => {
      parts.push([kind, new THREE.Matrix4().compose(new THREE.Vector3(...place), turn === 0 ? still : new THREE.Quaternion().setFromAxisAngle(up, turn), new THREE.Vector3(...scale)).premultiply(house)]);
    };
    const across = (share: number): number => middle.x + size.x * (random() - 0.5) * 2 * (0.5 - share), deep = (share: number): number => middle.z + size.z * (random() - 0.5) * 2 * (0.5 - share);
    for (const share of [aerials.share, aerials.second]) {
      const ax = across(aerials.inset), az = deep(aerials.inset), foot = form.roof(ax, az), tall = between(random, aerials.tall[0], aerials.tall[1]), turn = between(random, -0.6, 0.6), boom = between(random, aerials.boom[0], aerials.boom[1]);
      if (random() > share || !Number.isFinite(foot)) continue;
      put(0, [ax, foot + tall / 2 - 0.1, az], [aerials.mast, tall, aerials.mast]);
      put(0, [ax, foot + tall - 0.2, az], [aerials.thin, aerials.thin, boom], turn);
      for (let bar = 0; bar < aerials.bars; bar++) {
        const along = (bar / (aerials.bars - 1) - 0.5) * boom, wide = aerials.bar[1] + (aerials.bar[0] - aerials.bar[1]) * bar / (aerials.bars - 1);
        put(0, [ax + Math.sin(turn) * along, foot + tall - 0.2, az + Math.cos(turn) * along], [wide, aerials.thin, aerials.thin], turn);
      }
    }
    const tx = across(tanks.inset), tz = deep(tanks.inset), base = form.roof(tx, tz), level = [form.roof(tx + 0.5, tz), form.roof(tx - 0.5, tz), form.roof(tx, tz + 0.5), form.roof(tx, tz - 0.5)].every((other) => Math.abs(other - base) < tanks.flat);
    if (random() < tanks.share && level && base > size.y * 0.6) put(1, [tx, base, tz], [1, 1, 1], random() * Math.PI);
    for (let line = 0; line < laundry.most; line++) {
      const lx = across(laundry.inset), ly = laundry.storey * (1 + Math.floor(random() * Math.max(1, size.y / laundry.storey - 2))) + laundry.above, half = laundry.wide / 2, wall = form.front(lx, ly), kind = 2 + Math.floor(random() * laundry.kinds);
      if (random() > laundry.share || !Number.isFinite(wall) || lx - half < box.min.x || lx + half > box.max.x) continue;
      if ([-half, half].some((off) => Math.abs(form.front(lx + off, ly) - wall) > laundry.flat)) continue;
      put(kind, [lx, ly, wall + laundry.out], [1, 1, 1]);
      put(0, [lx, ly, wall + laundry.out], [laundry.wide, laundry.rope, laundry.rope]);
    }
    if (parts.length > 0) homes.push({ x, z, parts });
  }
  const totals = new Map<number, number>();
  for (const { parts } of homes) for (const [kind] of parts) totals.set(kind, (totals.get(kind) ?? 0) + 1);
  const steel = finish(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...aerials.colour), roughness: 0.6, metalness: 0.2, alphaToCoverage: true }), shared, 'town-aerial', { slim: true, probes: true, fragment: 'diffuseColor.a *= clamp(vSlim * 2.6, 0.0, 1.0);' });
  const cloth = finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), shared, 'town-laundry', { probes: true, vertex: { declare: 'uniform float uTime;', body: 'transformed.z += sin(uTime * 1.6 + vMirage.x * 0.7 + position.x * 2.1) * 0.12 * max(-position.y, 0.0);' } });
  const vat = finish(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }), shared, 'town-tank', { probes: true, fragment: `float tankWho = shardHash(floor(vMirage.xz / 3.0));\ndiffuseColor.rgb = tankWho < 0.4 ? vec3(${tanks.colours[0].join(', ')}) : tankWho < 0.75 ? vec3(${tanks.colours[1].join(', ')}) : vec3(${tanks.colours[2].join(', ')});` });
  const meshes = [new THREE.BoxGeometry(1, 1, 1), tank(), ...Array.from({ length: laundry.kinds }, (_, kind) => washing(TOWN_LIFE.seed + kind))].map((geometry, kind) => {
    const mesh = new THREE.InstancedMesh(geometry, kind === 0 ? steel : kind === 1 ? vat : cloth, Math.max(1, totals.get(kind) ?? 0));
    mesh.name = 'town-life';
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = kind > 0;
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
    return mesh;
  });
  const stepped = createStepper(TOWN_LIFE.restep);
  return {
    group,
    update(at) {
      if (!stepped(at)) return;
      const used = meshes.map(() => 0);
      for (const { x, z, parts } of homes) {
        if (apart(at, x, z) > TOWN_LIFE.reach || unseen(at, x, z, TOWN_LIFE.room)) continue;
        for (const [kind, matrix] of parts) {
          const slot = used[kind] ?? 0;
          meshes[kind]?.setMatrixAt(slot, matrix);
          used[kind] = slot + 1;
        }
      }
      meshes.forEach((mesh, kind) => {
        mesh.count = used[kind] ?? 0;
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
      });
    },
  };
}
