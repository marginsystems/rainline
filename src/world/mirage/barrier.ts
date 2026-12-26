import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STATION } from '../../../sim/mirage/course.ts';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { surfaceMaps, surfaceUrl, tiledTexture } from '../surfaces.ts';
import { SIDE_FACES, takesLight } from './baked.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { mayOpen } from './openings.ts';
import { chevronTexture } from './murals.ts';
import { extrude, tileAt, type ProfilePoint } from './place.ts';
import { createTileField, type Tile } from './tiles.ts';

const LAP = 2595.64;

export const BARRIER = {
  walls: [[STATION.shoreFrom + 26, 2262], [2470, LAP + 118], [STATION.tunnelTo, 930]],
  rails: [[2264, 2468], [LAP + 120, LAP + STATION.tunnelFrom - 3]],
  wall: { lateral: -12.56, thick: 0.4, height: 0.86, plinth: 0.2, out: 0.05, coping: 0.12, lip: 0.055, bevel: 0.03, step: 1.5 },
  pier: { every: 11.6, size: [0.6, 1.12, 0.66], cap: [0.72, 0.12, 0.78], rise: 0.1 },
  joint: 2.9,
  plaster: [1.32, 1.08, 0.82],
  stain: [0.36, 0.27, 0.19],
  rail: { lateral: -12.5, middle: 0.62, half: 0.156, deep: 0.082, back: -0.004, step: 2, posts: 2, post: [0.11, 1.5, 0.008], blockout: [0.15, 0.32, 0.1], behind: 0.2, tube: 0.95 },
  steel: { colour: [0.5, 0.51, 0.51], rust: [0.21, 0.1, 0.045], metal: 0.42, scan: 1.4, sheet: 4 },
  chevron: { every: 13, lateral: 12.62, size: [1.9, 0.92, 0.05], y: 1.62, turn: 0.62, post: [0.07, 1.5, 0.07] },
} as const;

export function wallProfile(): ProfilePoint[] {
  const { lateral, thick, height, plinth, out, coping, lip, bevel } = BARRIER.wall, half = thick / 2, top = height + coping;
  const side = (sign: number): ProfilePoint[] => [
    { lateral: lateral + sign * (half + out), y: -0.6 }, { lateral: lateral + sign * (half + out), y: plinth - bevel }, { lateral: lateral + sign * half, y: plinth }, { lateral: lateral + sign * half, y: height },
    { lateral: lateral + sign * (half + lip), y: height + 0.004 }, { lateral: lateral + sign * (half + lip), y: top - bevel }, { lateral: lateral + sign * (half + lip - bevel), y: top },
  ];
  return [...side(1), { lateral, y: top + 0.015 }, ...side(-1).reverse()];
}

export function beamProfile(): ProfilePoint[] {
  const { lateral, middle, half, deep } = BARRIER.rail, points: ProfilePoint[] = [], steps = 28;
  for (let i = 0; i <= steps; i++) {
    const across = i / steps * 2 - 1, wave = Math.cos(across * Math.PI * 2) * -0.5 + 0.5, edge = Math.abs(across) > 0.94 ? 0.72 : 1;
    points.push({ lateral: lateral + (wave * edge) * deep, y: middle + across * half });
  }
  return points;
}

function creased(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = geometry.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

function ibeam(): THREE.BufferGeometry {
  const { post } = BARRIER.rail, [wide, tall, thick] = post, flange = (z: number): THREE.BufferGeometry => new THREE.BoxGeometry(wide, tall, thick).translate(0, 0, z);
  return mergeGeometries([flange(-wide / 2), flange(wide / 2), new THREE.BoxGeometry(thick, tall, wide)]).scale(1 / wide, 1 / tall, 1 / wide);
}

export function buildBarrier(track: Track, shared: MirageUniforms): THREE.Group {
  const group = new THREE.Group(), box = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1);
  const show = (mesh: THREE.Mesh, key: string): void => {
    takesLight(mesh, mesh instanceof THREE.InstancedMesh ? { key, faces: SIDE_FACES } : { key });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    group.add(mayOpen(track, mesh, 'coast'));
  };
  const day = { world: 'day', baked: true } as const;
  const { wall, pier, joint, rail, chevron } = BARRIER;
  const weathered = `vec2 wallAt = vec2(vRun, vMirage.y);
float wallGrain = texture2D(map, vMapUv * 0.13).g, wallFine = texture2D(map, vMapUv * 0.61 + 0.3).g;
float wallJoint = abs(fract(vRun / ${joint.toFixed(2)}) - 0.5) * ${joint.toFixed(2)};
float wallDrip = smoothstep(0.42, 0.66, texture2D(map, vec2(vRun * 0.21, vUp * 0.03)).g) * smoothstep(0.1, 0.86, vUp) * (1.0 - smoothstep(0.86, 0.9, vUp));
float wallDamp = (1.0 - smoothstep(0.0, 0.42, vUp + (wallGrain - 0.5) * 0.7));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${BARRIER.stain.join(', ')}) * (0.6 + wallFine), clamp(wallDrip * 0.55 + wallDamp * 0.6, 0.0, 0.8));
diffuseColor.rgb *= 0.8 + 0.42 * wallGrain;
diffuseColor.rgb *= mix(0.35, 1.0, smoothstep(0.006, 0.02, wallJoint));`;
  const run = { declare: 'attribute vec2 aRun;\nvarying float vRun; varying float vUp;', body: 'vRun = aRun.x;\nvUp = aRun.y;' };
  const stucco = (key: string, vertex: typeof run): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / 2.2), color: new THREE.Color().setRGB(...BARRIER.plaster), roughness: 1, side: THREE.DoubleSide }), shared, key, { family: 'walls', ...day, vertex, declare: 'varying float vRun; varying float vUp;', fragment: weathered });
  const profile = wallProfile();
  const wallMesh = creased(mergeGeometries(BARRIER.walls.map(([from, to]) => {
    const geometry = extrude(track, from, to, wall.step, profile), uv = geometry.getAttribute('uv'), along = new Float32Array(uv.count * 2);
    for (let i = 0; i < uv.count; i++) along.set([uv.getY(i), profile[i % profile.length]?.y ?? 0], i * 2);
    geometry.setAttribute('aRun', new THREE.BufferAttribute(along, 2));
    return geometry;
  })));
  show(new THREE.Mesh(wallMesh, stucco('parapet', run)), 'parapet');

  const piers: Tile[] = [], caps: Tile[] = [];
  for (const [from, to] of BARRIER.walls) for (let station = from + 0.4; station <= to; station += pier.every) {
    piers.push(tileAt(track, { station, lateral: wall.lateral, y: pier.size[1] / 2 - 0.1, size: pier.size, place: [station, station * 0.7, pier.size[0], pier.size[1]] }));
    caps.push(tileAt(track, { station, lateral: wall.lateral, y: pier.size[1] - 0.1 + pier.cap[1] / 2, size: pier.cap, place: [station, station * 0.4, pier.cap[0], pier.cap[2]] }));
  }
  const block = finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / 2.2), color: new THREE.Color().setRGB(...BARRIER.plaster), roughness: 1 }), shared, 'pier', { family: 'cast', ...day, plates: true, fragment: 'diffuseColor.rgb *= 0.72 + 0.5 * texture2D(map, vMapUv * 0.17).g;' });
  for (const [tiles, key] of [[piers, 'pier'], [caps, 'pier-cap']] as const) {
    const field = createTileField(tiles, block, 'grow', box());
    field.update(() => 1);
    show(field.mesh, key);
  }

  const { colour, rust, metal, scan, sheet } = BARRIER.steel;
  const galvanised = `float zincFine = texture2D(map, vMapUv * 0.9).g, zincWide = texture2D(map, vMapUv * vec2(0.5, 0.11) + 0.37).g;
float zincLap = abs(fract(vMapUv.y * ${(scan / sheet).toFixed(3)}) - 0.5) * ${sheet.toFixed(1)}, zinc = clamp(zincFine * 5.0 + zincWide * 4.0, 0.0, 1.3);
diffuseColor.rgb = diffuse * mix(0.66, 1.12, zinc) * mix(0.3, 1.0, smoothstep(0.004, 0.012, zincLap));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${rust.join(', ')}), 0.7 * exp(-zincLap * 6.0) * smoothstep(0.05, 0.14, zincFine));
roughnessFactor = mix(0.68, 0.46, zinc);`;
  const steel = (key: string, sides: THREE.Side): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial({ map: tiledTexture(surfaceUrl('guardrail', 'diff'), true, 1 / scan, 1 / scan), color: new THREE.Color().setRGB(...colour), metalness: metal, side: sides }), shared, key, { family: sides === THREE.DoubleSide ? 'sheets' : 'signs', ...day, fragment: galvanised });
  const beam = mergeGeometries(BARRIER.rails.map(([from, to]) => extrude(track, from, to, rail.step, beamProfile())));
  show(new THREE.Mesh(beam, steel('rail', THREE.DoubleSide)), 'rail');
  const posts: Tile[] = [], blocks: Tile[] = [];
  for (const [from, to] of BARRIER.rails) for (let station = from + 1; station < to; station += rail.posts) {
    posts.push(tileAt(track, { station, lateral: rail.lateral - rail.behind, y: rail.middle + 0.2 - rail.post[1] / 2, size: [rail.post[0], rail.post[1], rail.post[0]] }));
    blocks.push(tileAt(track, { station, lateral: rail.lateral - rail.behind / 2 + 0.02, y: rail.middle, size: [rail.blockout[0], rail.blockout[1], rail.blockout[2]] }));
  }
  for (const [tiles, key, shape] of [[posts, 'rail-post', ibeam()], [blocks, 'rail-block', box()]] as const) {
    const field = createTileField(tiles, steel(key, THREE.FrontSide), 'grow', shape);
    field.update(() => 1);
    show(field.mesh, key);
  }

  const boards: Tile[] = [], legs: Tile[] = [];
  for (let station: number = STATION.chevronsFrom; station < STATION.chevronsTo; station += chevron.every) {
    const turn = Math.PI + chevron.turn;
    boards.push(tileAt(track, { station, lateral: chevron.lateral, y: chevron.y, size: chevron.size, turn }));
    for (const side of [-0.55, 0.55]) legs.push(tileAt(track, { station: station + side * Math.sin(turn) * 1.02, lateral: chevron.lateral + side * Math.cos(turn) + 0.05, y: chevron.post[1] / 2 - 0.1, size: chevron.post, turn }));
  }
  const chevrons = createTileField(boards, finish(new THREE.MeshStandardMaterial({ map: chevronTexture(), roughness: 0.55 }), shared, 'chevrons', { family: 'signs', baked: true }), 'grow', box());
  const stands = createTileField(legs, steel('chevron-leg', THREE.FrontSide), 'grow', box());
  for (const [field, key] of [[chevrons, 'chevrons'], [stands, 'chevron-leg']] as const) {
    field.update(() => 1);
    show(field.mesh, key);
  }
  return group;
}
