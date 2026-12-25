import * as THREE from 'three';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { fadedDepth } from './crossfade.ts';
import { HOUSE_ROW, type Dress } from './dress.ts';
import type { Facing } from './facing.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { glslNumber, glslVector } from './glsl.ts';
import { createHerds, createSpots, measure, patchesOf } from './herd.ts';
import { Solid, type Triple } from './solid.ts';
import { type Bay, baysOf, TOWN_BAYS } from './town-bays.ts';
import { TOWN_SKIN } from './town-skin.ts';
import { loneHouses, type TownAssets } from './town.ts';

export const TOWN_LIFE = {
  seed: 512,
  step: 6,
  reach: 330,
  cell: 48,
  aerials: { share: 0.86, second: 0.42, inset: 0.34, turn: 0.6, sunk: 0.1, below: 0.2, tall: [1.7, 3.3], mast: 0.05, boom: [0.7, 1.25], bars: 5, bar: [0.36, 0.86], thin: 0.024, colour: [0.17, 0.165, 0.16] },
  tanks: { share: 0.4, wide: 0.86, tall: 1.15, foot: 0.24, inset: 0.26, flat: 0.12, near: 0.5, lowest: 0.6, sides: 14, rim: [0.03, 0.05], shoulder: 0.8, lid: [0.36, 0.95], knob: 0.09, colours: [[0.34, 0.36, 0.37], [0.5, 0.47, 0.42], [0.13, 0.15, 0.17]] },
  laundry: { share: 0.62, most: 3, wide: 3.2, cloths: 5, start: 0.02, filled: [0.55, 0.94], sag: 0.05, loose: 0.05, uneven: 0.04, drop: [0.45, 1.05], out: 0.42, storey: 3.1, above: 0.72, inset: 0.24, flat: 0.12, rope: 0.018, kinds: 4, colours: [[0.72, 0.7, 0.65], [0.66, 0.67, 0.68], [0.24, 0.32, 0.42], [0.46, 0.12, 0.09], [0.6, 0.44, 0.2], [0.3, 0.38, 0.28], [0.7, 0.62, 0.56]], keep: 0.42, day: [0.6, 0.56, 0.52] },
  balconies: { seed: 977, houses: 0.78, share: 0.6, most: 5, sill: [0.8, 1.3], widest: 1.3, wide: 1.72, deep: 0.74, slab: 0.13, tall: 0.98, rail: 0.045, inset: 0.05, flat: 0.12, washed: 0.45, cloth: [0.5, 0.8], over: 0.03, casts: 110, outward: 2, panel: 2, brackets: { at: 0.6, wide: 0.12, tall: 0.26, deep: 0.52 }, colours: { slab: [0.36, 0.31, 0.25], under: [0.14, 0.117, 0.092], rail: [0.045, 0.043, 0.04], behind: [0.1, 0.09, 0.078] }, bars: { every: 0.115, wide: 0.026, least: 0.001, melts: [4, 1.5], colour: [0.05, 0.047, 0.043] } },
} as const;

export const HUNG_LIGHT = `#if defined( RE_IndirectDiffuse )
  irradiance = mix(irradiance, dot(irradiance, ${glslVector(TOWN_SKIN.luma)}) * ${glslVector(TOWN_SKIN.light.filled.high)}, ${glslNumber(TOWN_SKIN.light.filled.share)} * (1.0 - uTurn) * (1.0 - uDusk));
#endif`;

export const LEDGE_LIGHT = `reflectedLight.directDiffuse *= mix(vec3(1.0), ${glslVector(TOWN_SKIN.light.sun)}, (1.0 - uTurn) * (1.0 - ${glslNumber(TOWN_SKIN.light.dusk)} * uDusk));
${HUNG_LIGHT}`;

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
  const random = seededRandom(seed), solid = new Solid(), { wide, cloths, start, filled, sag: hang, loose, uneven, drop, colours } = TOWN_LIFE.laundry;
  let x = -wide / 2 + start;
  for (let i = 0; i < cloths; i++) {
    const room = wide / cloths, across = room * between(random, filled[0], filled[1]), fall = between(random, drop[0], drop[1]), sag = hang * Math.sin((x + wide / 2) / wide * Math.PI), colour: Triple = colours[Math.floor(random() * colours.length)] ?? colours[0], top = -sag, low = top - fall;
    const corners: Triple[] = [[x, low, between(random, -loose, loose)], [x + across, low + between(random, -uneven, uneven), between(random, -loose, loose)], [x + across, top, 0], [x, top, 0]];
    solid.face(corners, [[0, 0], [1, 0], [1, 1], [0, 1]], { colour });
    x += room;
  }
  return solid.geometry();
}

export function tank(): THREE.BufferGeometry {
  const { wide, tall, foot, sides, rim, shoulder, lid: [lidWide, lidTall], knob } = TOWN_LIFE.tanks, outline = [[0, 0], [wide / 2 - rim[0], 0], [wide / 2, rim[1]], [wide / 2, tall * shoulder], [wide * lidWide, tall * lidTall], [knob, tall], [0, tall]].map(([across = 0, up = 0]) => new THREE.Vector2(across, up + foot));
  return new THREE.LatheGeometry(outline, sides);
}

export const balconyAt = ({ low, high, storey, sill }: Pick<Bay, 'low' | 'high' | 'storey' | 'sill'>): readonly [number, number] => [(low + high) / 2, storey * TOWN_BAYS.storey + sill];

export function balcony(): THREE.BufferGeometry {
  const { wide, deep, slab, tall, rail, inset, outward, panel: flag, brackets, colours } = TOWN_LIFE.balconies, solid = new Solid(), half = wide / 2, front = deep - inset, side = half - inset, foot = -slab - brackets.tall;
  const box = (x: number, z: number): (readonly [number, number])[] => [[-x, 0], [x, 0], [x, z], [-x, z]];
  solid.prism(box(half, deep), -slab, 0, { colour: colours.slab });
  solid.face([[-half, -slab, 0], [half, -slab, 0], [half, -slab, deep], [-half, -slab, deep]], [[0, 0], [0, 0], [0, 0], [0, 0]], { colour: colours.under });
  for (const at of [-brackets.at, brackets.at]) {
    const left = at - brackets.wide / 2, right = at + brackets.wide / 2;
    solid.face([[left, -slab, 0], [left, foot, 0], [left, -slab, brackets.deep]], [], { colour: colours.slab });
    solid.face([[right, -slab, 0], [right, -slab, brackets.deep], [right, foot, 0]], [], { colour: colours.slab });
    solid.face([[left, foot, 0], [right, foot, 0], [right, -slab, brackets.deep], [left, -slab, brackets.deep]], [], { colour: colours.under });
  }
  const panel = (from: readonly [number, number], to: readonly [number, number]): void => {
    const run = Math.hypot(to[0] - from[0], to[1] - from[1]);
    solid.face([[from[0], 0, from[1]], [to[0], 0, to[1]], [to[0], tall, to[1]], [from[0], tall, from[1]]], [[0, flag], [run, flag], [run, flag], [0, flag]], { colour: colours.behind });
  };
  panel([-side, front], [side, front]);
  panel([side, front], [side, 0]);
  panel([-side, 0], [-side, front]);
  for (const [x, z, long, thick] of [[0, front, side, rail / 2], [side, front / 2, rail / 2, front / 2], [-side, front / 2, rail / 2, front / 2]] as const) solid.prism([[x - long, z - thick], [x + long, z - thick], [x + long, z + thick], [x - long, z + thick]], tall - rail, tall, { colour: colours.rail });
  const made = solid.geometry(), normal = made.getAttribute('normal'), turned = Math.hypot(1, outward);
  for (let i = 0; i < normal.count; i++) if (Math.abs(normal.getX(i)) > Math.abs(normal.getY(i)) + Math.abs(normal.getZ(i))) normal.setXYZ(i, Math.sign(normal.getX(i)) / turned, 0, outward / turned);
  return made;
}

export interface TownLifeView {
  readonly group: THREE.Group;
  update(at: Facing): void;
}

export function buildTownLife(assets: TownAssets, dress: Dress, shared: MirageUniforms): TownLifeView {
  const group = new THREE.Group(), random = seededRandom(TOWN_LIFE.seed), row = Object.keys(HOUSE_ROW).length, { houses, note } = dress, { aerials, tanks, laundry, balconies } = TOWN_LIFE, chance = seededRandom(balconies.seed), up = new THREE.Vector3(0, 1, 0), still = new THREE.Quaternion(), read = (at: number, field: keyof typeof HOUSE_ROW): number => houses[at * row + HOUSE_ROW[field]] ?? 0;
  const forms = note.houses.map((name) => {
    const geometry = assets.kit.get(`${name}-far`)?.[0]?.geometry;
    if (!geometry) return null;
    geometry.computeBoundingBox();
    const box = geometry.boundingBox ?? new THREE.Box3();
    const near = assets.kit.get(`${name}-near`)?.[0]?.geometry, doors = (near ? baysOf(near) : []).filter(({ side, storey, low, high, sill, shut, leaved }) => side === 0 && storey > 0 && (shut || leaved) && high - low < balconies.widest && sill > balconies.sill[0] && sill < balconies.sill[1]);
    return { doors, roof: roofOf(geometry), front: frontOf(geometry), box, size: box.getSize(new THREE.Vector3()), middle: box.getCenter(new THREE.Vector3()) };
  });
  const parts: { readonly kind: number; readonly matrix: THREE.Matrix4 }[] = [], lone = loneHouses(houses);
  for (let at = 0; at < houses.length / row; at++) {
    const form = forms[read(at, 'piece')];
    if (!form || lone[at]) continue;
    const { size, middle, box } = form, house = new THREE.Matrix4().makeRotationAxis(up, read(at, 'yaw')).setPosition(read(at, 'x'), read(at, 'y'), read(at, 'z'));
    const put = (kind: number, place: Spot, scale: Spot, turn = 0): void => {
      parts.push({ kind, matrix: new THREE.Matrix4().compose(new THREE.Vector3(...place), turn === 0 ? still : new THREE.Quaternion().setFromAxisAngle(up, turn), new THREE.Vector3(...scale)).premultiply(house) });
    };
    const across = (share: number): number => middle.x + size.x * (random() - 0.5) * 2 * (0.5 - share), deep = (share: number): number => middle.z + size.z * (random() - 0.5) * 2 * (0.5 - share);
    for (const share of [aerials.share, aerials.second]) {
      const ax = across(aerials.inset), az = deep(aerials.inset), foot = form.roof(ax, az), tall = between(random, aerials.tall[0], aerials.tall[1]), turn = between(random, -aerials.turn, aerials.turn), boom = between(random, aerials.boom[0], aerials.boom[1]);
      if (random() > share || !Number.isFinite(foot)) continue;
      put(0, [ax, foot + tall / 2 - aerials.sunk, az], [aerials.mast, tall, aerials.mast]);
      put(0, [ax, foot + tall - aerials.below, az], [aerials.thin, aerials.thin, boom], turn);
      for (let bar = 0; bar < aerials.bars; bar++) {
        const along = (bar / (aerials.bars - 1) - 0.5) * boom, wide = aerials.bar[1] + (aerials.bar[0] - aerials.bar[1]) * bar / (aerials.bars - 1);
        put(0, [ax + Math.sin(turn) * along, foot + tall - aerials.below, az + Math.cos(turn) * along], [wide, aerials.thin, aerials.thin], turn);
      }
    }
    const tx = across(tanks.inset), tz = deep(tanks.inset), base = form.roof(tx, tz), { near } = tanks, level = [form.roof(tx + near, tz), form.roof(tx - near, tz), form.roof(tx, tz + near), form.roof(tx, tz - near)].every((other) => Math.abs(other - base) < tanks.flat);
    if (random() < tanks.share && level && base > size.y * tanks.lowest) put(1, [tx, base, tz], [1, 1, 1], random() * Math.PI);
    for (let line = 0; line < laundry.most; line++) {
      const lx = across(laundry.inset), ly = laundry.storey * (1 + Math.floor(random() * Math.max(1, size.y / laundry.storey - 2))) + laundry.above, half = laundry.wide / 2, wall = form.front(lx, ly), kind = 2 + Math.floor(random() * laundry.kinds);
      if (random() > laundry.share || !Number.isFinite(wall) || lx - half < box.min.x || lx + half > box.max.x) continue;
      if ([-half, half].some((off) => Math.abs(form.front(lx + off, ly) - wall) > laundry.flat)) continue;
      put(kind, [lx, ly, wall + laundry.out], [1, 1, 1]);
      put(0, [lx, ly, wall + laundry.out], [laundry.wide, laundry.rope, laundry.rope]);
    }
    let built = chance() < balconies.houses ? 0 : balconies.most;
    for (const door of form.doors) {
      const [x, y] = balconyAt(door), wall = form.front(x, y + balconies.tall), chosen = chance() < balconies.share, washed = chance() < balconies.washed, kind = 2 + Math.floor(chance() * laundry.kinds);
      if (!chosen || built >= balconies.most || !Number.isFinite(wall) || [-1, 1].some((off) => Math.abs(form.front(x + off * balconies.wide / 2, y + balconies.tall) - wall) > balconies.flat)) continue;
      put(2 + laundry.kinds, [x, y, wall], [1, 1, 1]);
      if (washed) put(kind, [x, y + balconies.tall, wall + balconies.deep + balconies.over], [balconies.cloth[0], balconies.cloth[1], 1]);
      built++;
    }
  }
  const gone = { world: 'both', fade: 'detail', probes: true } as const satisfies FinishOptions, spots = createSpots(parts.length, (row, into) => { into.copy(parts[row]?.matrix ?? new THREE.Matrix4()); }), herds = createHerds(shared);
  spots.cut.fill(1);
  const steel = finish(new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...aerials.colour), roughness: 0.6, metalness: 0.2, alphaToCoverage: true }), shared, 'town-aerial', { ...gone, family: 'strands', slim: true, fragment: 'diffuseColor.a *= clamp(vSlim * 2.6, 0.0, 1.0);' });
  const cloth = finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), shared, 'town-laundry', { ...gone, lit: HUNG_LIGHT, fragment: `diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, ${glslNumber(laundry.keep)}) * mix(${glslVector(laundry.day)}, vec3(1.0), uTurn);`, vertex: { declare: 'uniform float uTime;', body: 'transformed.z += sin(uTime * 1.6 + vMirage.x * 0.7 + position.x * 2.1) * 0.12 * max(-position.y, 0.0);' } });
  const vat = finish(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }), shared, 'town-tank', { ...gone, fragment: `float tankWho = shardHash(floor(vMirage.xz / 3.0));\ndiffuseColor.rgb = tankWho < 0.4 ? vec3(${tanks.colours[0].join(', ')}) : tankWho < 0.75 ? vec3(${tanks.colours[1].join(', ')}) : vec3(${tanks.colours[2].join(', ')});` });
  const { every, wide: thin, least, melts, colour: iron } = balconies.bars, railing = glslNumber(balconies.panel - 0.5), ledge = finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, alphaToCoverage: true }), shared, 'town-balcony', {
    ...gone, lit: LEDGE_LIGHT, vertex: { declare: 'varying vec2 vLedge;', body: 'vLedge = uv;' }, declare: 'varying vec2 vLedge;',
    fragment: `float ledgeWide = max(fwidth(vLedge.x), ${glslNumber(least)}), ledgeAt = abs(fract(vLedge.x / ${glslNumber(every)}) - 0.5) * ${glslNumber(every)}, ledgeBar = mix(1.0 - smoothstep(${glslNumber(thin / 2)} - ledgeWide * 0.5, ${glslNumber(thin / 2)} + ledgeWide * 0.5, ledgeAt), ${glslNumber(+(thin / every).toFixed(4))}, smoothstep(${glslNumber(every / melts[0])}, ${glslNumber(every / melts[1])}, ledgeWide));\ndiffuseColor.rgb = mix(diffuseColor.rgb, ${glslVector(iron)}, ledgeBar * step(${railing}, vLedge.y));\ndiffuseColor.a = mix(1.0, ledgeBar, step(${railing}, vLedge.y));`,
  }), hung = 2 + laundry.kinds, slabs = fadedDepth(ledge, shared, { fade: 'detail', world: 'both', body: 'transformed.y = min(transformed.y, 0.0);' });
  [new THREE.BoxGeometry(1, 1, 1), tank(), ...Array.from({ length: laundry.kinds }, (_, kind) => washing(TOWN_LIFE.seed + kind)), balcony()].forEach((geometry, kind) => {
    const rows = parts.flatMap((part, at) => (part.kind === kind ? [at] : []));
    if (rows.length === 0) return;
    measure(spots, rows, [geometry]);
    for (const mesh of herds.add({ name: 'town-life', spots, patches: patchesOf(spots, rows, TOWN_LIFE.cell), parts: [kind === hung ? { geometry, material: ledge, depth: slabs } : { geometry, material: kind === 0 ? steel : kind === 1 ? vat : cloth }], step: TOWN_LIFE.step, outer: -TOWN_LIFE.reach, ...(kind === hung ? { casts: true, shade: balconies.casts } : {}) })) {
      mesh.receiveShadow = kind > 0;
      mesh.layers.set(UNREFLECTED_LAYER);
      group.add(mesh);
    }
  });
  return { group, update: herds.update };
}
