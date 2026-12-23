import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { surfaceMaps, tiledTexture } from '../surfaces.ts';
import type { MirageAssets } from './assets.ts';
import { BARRIER } from './barrier.ts';
import { fadedDepth } from './crossfade.ts';
import type { Facing } from './facing.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { createHerds, createSpots, measure, patchesOf } from './herd.ts';
import { LAND } from './ground-plan.ts';
import { extrude, tileAt, type ProfilePoint } from './place.ts';
import { crestLift, footing, planLoose, planPosts, planStones, ROADSIDE, type RoadsideSpot } from './roadside-plan.ts';
import { signCell, signSheet } from './roadside-signs.ts';
import { Solid } from './solid.ts';
import type { Tile } from './tiles.ts';

export const ROADSIDE_LOOK = {
  wall: { colour: 'mirage/roadside/wall-colour.webp', normal: 'mirage/roadside/wall-normal.webp', metres: 2.1, lateral: -12.3, rises: [-0.12, 0.2, 0.52, 0.856], step: 1.5, tint: [1.02, 0.94, 0.84], relief: 1.5 },
  gutter: { profile: [[10.08, 0.01], [10.13, 0.05], [10.24, 0.052], [10.42, 0.018], [10.62, 0.05], [10.76, 0.056], [10.82, 0.012]], step: 1.2, slab: 2.4, tint: [1.62, 1.5, 1.32], silt: [0.2, 0.155, 0.1] },
  post: { tall: 1.02, wide: 0.115, deep: 0.075, white: [0.78, 0.77, 0.73], black: [0.02, 0.02, 0.02], red: [0.5, 0.035, 0.02], band: [0.74, 0.92], sunk: 0.3, cap: [0.72, 0.05, 0.7], proud: 0.004, lens: [0.46, 0.72, 0.014] },
  stone: { wide: 0.34, tall: 0.62, deep: 0.17, tint: [2.1, 2.04, 1.92] },
  reflector: { size: [0.02, 0.075, 0.17], colour: [0.72, 0.2, 0.025], first: 3.3 },
  wing: { station: 104.4, lateral: 16.1, wide: 6.9, low: -0.7, thick: 0.62, coping: [0.09, 0.2], over: 0.05, bedded: 0.02 },
  steel: [0.44, 0.45, 0.45],
  signBack: [0.3, 0.31, 0.31],
  loose: { reach: 95, step: 3, cell: 32, kinds: 3, tint: [1.08, 0.98, 0.86], sunk: 0.34 },
} as const;

type Tint = readonly [number, number, number];
const shade = (tint: Tint): THREE.Color => new THREE.Color().setRGB(...tint);
const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const triple = (value: readonly number[]): string => `vec3(${value.map(glsl).join(', ')})`;

export interface RoadsideView {
  readonly group: THREE.Group;
  update(at: Facing): void;
}

const GRIME = `float grimeUp = vHigh + (shardHash(floor(vMirage.xz * 23.0)) - 0.5) * 0.12;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.12, 0.08), (1.0 - smoothstep(0.02, 0.42, grimeUp)) * 0.72);
diffuseColor.rgb *= 0.86 + 0.2 * shardHash(floor(vMirage.xy * vec2(31.0, 6.0) + vMirage.z * 31.0));`;
const HIGH = { declare: 'varying float vHigh;', body: 'vHigh = transformed.y;' } as const;

function matrixOf(tile: Tile, size: number, into: THREE.Matrix4): THREE.Matrix4 {
  return into.compose(new THREE.Vector3(tile.x, tile.y, tile.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tile.pitch, tile.yaw, tile.lean, 'YXZ')), new THREE.Vector3(size, size, size));
}

export function postGeometry(): THREE.BufferGeometry {
  const solid = new Solid(), { tall, wide, deep, white, black, red, band: [low, high], sunk, cap, proud, lens } = ROADSIDE_LOOK.post, middle = (low + high) / 2;
  solid.box({ x: 0, y: (tall - 0.06 - sunk) / 2, z: 0, yaw: 0, size: [wide, tall - 0.06 + sunk, deep], colour: white });
  solid.box({ x: 0, y: tall - 0.02, z: 0, yaw: 0, size: [wide * cap[0], cap[1], deep * cap[2]], colour: white });
  solid.box({ x: 0, y: middle, z: 0, yaw: 0, size: [wide + proud, high - low, deep + proud], colour: black });
  for (const side of [-1, 1]) solid.box({ x: 0, y: middle, z: side * deep / 2, yaw: 0, size: [wide * lens[0], (high - low) * lens[1], lens[2]], colour: side < 0 ? red : white });
  return solid.geometry();
}

export function stoneGeometry(): THREE.BufferGeometry {
  const { wide, tall, deep } = ROADSIDE_LOOK.stone, outline = new THREE.Shape(), round = wide / 2, bevel = 0.018;
  outline.moveTo(-round, -0.25);
  outline.lineTo(-round, tall - round);
  outline.absarc(0, tall - round, round, Math.PI, 0, true);
  outline.lineTo(round, -0.25);
  outline.closePath();
  return new THREE.ExtrudeGeometry(outline, { depth: deep, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 12 }).translate(0, 0, -deep / 2);
}

export function pebble(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const made = geometry.clone();
  made.computeBoundingBox();
  const box = made.boundingBox ?? new THREE.Box3(), size = box.getSize(new THREE.Vector3()), middle = box.getCenter(new THREE.Vector3()), scale = 1 / Math.max(size.x, size.y, size.z, 0.001);
  return made.translate(-middle.x, -middle.y, -middle.z).scale(scale, scale, scale);
}

export function buildRoadside(track: Track, shared: MirageUniforms, assets: MirageAssets): RoadsideView {
  const group = new THREE.Group(), day = { world: 'day', probes: true } as const satisfies FinishOptions;
  const add = <T extends THREE.Mesh>(mesh: T, shadow: boolean): T => {
    mesh.name = 'roadside';
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
    return mesh;
  };
  const stand = (geometry: THREE.BufferGeometry, material: THREE.Material, matrices: readonly THREE.Matrix4[], shadow: boolean): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.frustumCulled = false;
    return add(mesh, shadow);
  };
  const placed = (spot: RoadsideSpot): THREE.Matrix4 => matrixOf(tileAt(track, { station: spot.station, lateral: spot.lateral, y: spot.y, size: [1, 1, 1], turn: spot.turn, lean: spot.lean, pitch: spot.lean * 0.6 }), spot.size, new THREE.Matrix4());

  const { wall, gutter, stone, reflector, loose } = ROADSIDE_LOOK;
  const facing = mergeGeometries(BARRIER.walls.slice(0, 2).map(([from, to]) => extrude(track, Math.max(from, ROADSIDE.span[0]), to, wall.step, wall.rises.map((y): ProfilePoint => ({ lateral: wall.lateral, y }))))), faced = facing.getAttribute('uv');
  for (let i = 0; i < faced.count; i++) faced.setXY(i, faced.getY(i) / wall.metres, (wall.rises[i % wall.rises.length] ?? 0) / wall.metres);
  add(new THREE.Mesh(facing, finish(new THREE.MeshStandardMaterial({ map: tiledTexture(wall.colour, true, 1, 1), normalMap: tiledTexture(wall.normal, false, 1, 1), normalScale: new THREE.Vector2(wall.relief, wall.relief), color: shade(wall.tint), roughness: 0.96, side: THREE.DoubleSide }), shared, 'roadside-wall', {
    ...day, vertex: { declare: 'varying float vRise;', body: `vRise = uv.y * ${glsl(wall.metres)};` }, declare: 'varying float vRise;',
    fragment: `float facingCloud = texture2D(map, vMapUv * 0.13 + 0.4).g, facingFine = texture2D(map, vMapUv * 0.41).r;
diffuseColor.rgb *= 0.62 + 1.5 * facingCloud;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.155, 0.1) * (0.6 + facingFine), (1.0 - smoothstep(0.0, 0.3, vRise + (facingFine - 0.3) * 0.5)) * 0.8);
diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(0.0, 0.16, ${glsl(wall.rises[3])} - vRise));`,
  })), false);

  const { wing } = ROADSIDE_LOOK, high = LAND.terraceTop + wing.over - wing.low, end = new THREE.Shape([new THREE.Vector2(-wing.wide / 2, 0), new THREE.Vector2(wing.wide / 2, 0), new THREE.Vector2(wing.wide / 2, high), new THREE.Vector2(-wing.wide / 2, high)]);
  const flank = new THREE.ExtrudeGeometry(end, { depth: wing.thick, bevelEnabled: false }).translate(0, 0, -wing.thick / 2), skin = flank.getAttribute('uv');
  for (let i = 0; i < skin.count; i++) skin.setXY(i, skin.getX(i) / wall.metres, skin.getY(i) / wall.metres);
  const [lip, slab] = wing.coping, cap = new THREE.BoxGeometry(wing.wide + lip * 2, slab, wing.thick + lip * 2).translate(0, high + slab / 2 - wing.bedded, 0), stood = tileAt(track, { station: wing.station, lateral: wing.lateral, y: wing.low, size: [1, 1, 1], pitch: 0 });
  const masonry = finish(new THREE.MeshStandardMaterial({ map: tiledTexture(wall.colour, true, 1, 1), normalMap: tiledTexture(wall.normal, false, 1, 1), normalScale: new THREE.Vector2(wall.relief, wall.relief), color: shade(wall.tint), roughness: 0.96 }), shared, 'roadside-wing', { ...day, fragment: 'diffuseColor.rgb *= 0.62 + 1.4 * texture2D(map, vMapUv * 0.13 + 0.4).g;' });
  for (const part of [flank, cap]) {
    const mesh = add(new THREE.Mesh(part, masonry), true);
    mesh.position.set(stood.x, stood.y, stood.z);
    mesh.rotation.y = stood.yaw;
  }

  const channel = extrude(track, ROADSIDE.span[0], ROADSIDE.span[1], gutter.step, (station) => gutter.profile.map(([lateral, y]) => ({ lateral, y: y + crestLift(station) })));
  add(new THREE.Mesh(channel, finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / 1.7), color: shade(gutter.tint), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), shared, 'roadside-gutter', {
    ...day, vertex: { declare: 'varying vec2 vAlong;', body: 'vAlong = uv;' }, declare: 'varying vec2 vAlong;',
    fragment: `float slabAt = vAlong.y / ${glsl(gutter.slab)}, slabWho = shardHash(vec2(floor(slabAt), 4.0)), slabBlur = max(fwidth(vAlong.y), 0.003);
float slabJoint = min(fract(slabAt), 1.0 - fract(slabAt)) * ${glsl(gutter.slab)};
float slabCloud = texture2D(map, vec2(vAlong.y * 0.06, vAlong.x * 0.21)).g, slabFine = texture2D(map, vec2(vAlong.y * 0.31, vAlong.x * 0.7)).g;
diffuseColor.rgb *= (0.66 + 0.34 * slabWho) * (0.62 + 0.8 * slabCloud);
float slabSilt = (1.0 - smoothstep(0.05, 0.24, abs(vAlong.x - 0.37) + (slabFine - 0.5) * 0.34)) * smoothstep(0.3, 0.62, slabCloud + slabFine * 0.3);
diffuseColor.rgb = mix(diffuseColor.rgb, ${triple(gutter.silt)} * (0.5 + slabFine), clamp(slabSilt, 0.0, 1.0) * 0.85);
diffuseColor.rgb *= mix(0.3, 1.0, smoothstep(0.008, 0.012 + slabBlur, slabJoint));`,
  })), false);

  const posts = finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52 }), shared, 'roadside-post', { ...day, vertex: HIGH, declare: 'varying float vHigh;', fragment: GRIME });
  stand(postGeometry(), posts, planPosts().map(placed), true);
  const milestone = finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / 0.8), color: shade(stone.tint), roughness: 1 }), shared, 'roadside-stone', { ...day, vertex: HIGH, declare: 'varying float vHigh;', fragment: GRIME });
  stand(stoneGeometry(), milestone, planStones().map(placed), true);

  const lamps: THREE.Matrix4[] = [], glass = finish(new THREE.MeshStandardMaterial({ color: shade(reflector.colour), roughness: 0.28 }), shared, 'roadside-reflector', { ...day, fragment: 'diffuseColor.rgb *= 0.7 + 0.6 * shardHash(floor(vMirage.xz * 1.3));' });
  for (const [from, to] of BARRIER.walls.slice(0, 2)) for (let station = Math.max(from, ROADSIDE.span[0]) + reflector.first; station < to; station += ROADSIDE.reflectors.every) lamps.push(matrixOf(tileAt(track, { station, lateral: ROADSIDE.reflectors.lateral, y: ROADSIDE.reflectors.y, size: [1, 1, 1] }), 1, new THREE.Matrix4()));
  stand(new THREE.BoxGeometry(...reflector.size), glass, lamps, false);

  const { sign, signs } = ROADSIDE, boards: THREE.Matrix4[] = [], poles: THREE.Matrix4[] = [], cells: number[] = [];
  for (const { station, side, kind } of signs) {
    const lateral = side < 0 ? sign.lateral[0] : sign.lateral[1], ground = side < 0 ? 0 : footing(station, lateral), turn = Math.PI + sign.turn * side;
    boards.push(matrixOf(tileAt(track, { station, lateral, y: ground + sign.y, size: [1, 1, 1], turn, pitch: 0 }), sign.size, new THREE.Matrix4()));
    poles.push(matrixOf(tileAt(track, { station: station + sign.behind, lateral, y: ground + sign.y + sign.size * 0.42 - sign.pole[1] / 2, size: [1, 1, 1], pitch: 0 }), 1, new THREE.Matrix4()));
    cells.push(...signCell(kind));
  }
  const face = new THREE.PlaneGeometry(1, 1);
  face.setAttribute('aPlace', new THREE.InstancedBufferAttribute(new Float32Array(cells), 4));
  stand(face, finish(new THREE.MeshStandardMaterial({ map: signSheet(), roughness: 0.5, alphaTest: 0.5, side: THREE.DoubleSide }), shared, 'roadside-sign', { ...day, plates: true, fragment: `if (!gl_FrontFacing) diffuseColor.rgb = ${triple(ROADSIDE_LOOK.signBack)};` }), boards, true);
  stand(new THREE.CylinderGeometry(sign.pole[0], sign.pole[0], sign.pole[1], 10), finish(new THREE.MeshStandardMaterial({ color: shade(ROADSIDE_LOOK.steel), metalness: 0.5, roughness: 0.5 }), shared, 'roadside-pole', { ...day }), poles, true);

  const sheet = assets.rocks.sheets.get('round'), names = assets.dress.note.rocks.filter((name) => name.startsWith('round')).slice(0, loose.kinds), strewn = planLoose().map((spot, i) => {
    const tile = tileAt(track, { station: spot.station, lateral: spot.lateral, y: spot.y, size: [1, 1, 1], turn: spot.turn, lean: spot.lean, pitch: spot.seed * Math.PI * 2 });
    return { kind: i % Math.max(1, names.length), matrix: matrixOf(tile, spot.size, new THREE.Matrix4()) };
  });
  const gravel = finish(new THREE.MeshStandardMaterial({ ...(sheet ? { map: sheet.map, normalMap: sheet.normalMap } : {}), color: shade(loose.tint), roughness: 0.96 }), shared, 'roadside-gravel', { ...day, fade: 'detail', fragment: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))) * vec3(1.06, 0.98, 0.86), 0.6);' });
  const spots = createSpots(strewn.length, (row, into) => { into.copy(strewn[row]?.matrix ?? new THREE.Matrix4()); }), herds = createHerds(shared), depth = fadedDepth(gravel, shared, { fade: 'detail', world: 'day' });
  names.forEach((name, kind) => {
    const shape = assets.rocks.kit.get(`${name}-far`)?.[0]?.geometry, rows = strewn.flatMap((spot, row) => (spot.kind === kind ? [row] : []));
    if (!shape || rows.length === 0) return;
    const geometry = pebble(shape);
    measure(spots, rows, [geometry]);
    for (const mesh of herds.add({ name: 'roadside', spots, patches: patchesOf(spots, rows, loose.cell), parts: [{ geometry, material: gravel, depth }], step: loose.step, outer: -loose.reach, casts: true })) add(mesh, true);
  });
  return { group, update: herds.update };
}
