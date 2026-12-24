import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { smoothstep } from '../../../sim/math.ts';
import type { Track } from '../../../sim/track.ts';
import { loadModel } from '../../render/models.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import type { Stage } from '../../render/stage.ts';
import { dressStreet, openStreetCar, streetMaterial, streetUniforms, type StreetCar, type StreetPart } from '../street-car.ts';
import { surfaceMaps } from '../surfaces.ts';
import { contactShadowTexture } from '../textures.ts';
import { TRAFFIC_FINISH, tuneTrafficMaterial } from '../traffic-materials.ts';
import { PLATES } from '../traffic-plates.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { CLOTH_SHEET } from './festa-art.ts';
import { onSheet, wavy } from './festa-cloth.ts';
import { LAUNCH_DAY } from './festa-plan.ts';
import { ball, block, painted, RIG, rod, standing } from './festa-rig.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { partsOf } from './parked.ts';
import { extrude } from './place.ts';
import type { Triple } from './solid.ts';

export type GuestCar = 'lido' | 'van' | 'corte-estate';

export const VISITORS = {
  folder: 'models/traffic',
  waitFrames: 240,
  fadeSeconds: 1.2,
  lampsOff: 0.03,
  reach: [440, 540],
  close: [84, 94],
  layby: { profile: [[-18.9, -3.4], [-17.8, -1.3], [-17.3, -0.46], [-16.95, -0.24], [-16.4, -0.15], [-14.9, -0.11], [-13.6, -0.1], [-13.3, -0.24], [-12.95, -0.74]], step: 1, ends: 4, sink: 1.5, metres: 2.6, tint: [1.5, 1.24, 0.94] },
  cars: [
    { model: 'van', station: 2332.4, lateral: -14.9, turn: 0.03, paint: [0.62, 0.55, 0.42] },
    { model: 'corte-estate', station: 2343.2, lateral: -14.75, turn: Math.PI - 0.04, paint: [0.09, 0.2, 0.22] },
    { model: 'lido', station: 2353.4, lateral: -14.6, turn: 0.05, paint: [0.4, 0.026, 0.017] },
    { model: 'lido', station: 2366.3, lateral: -14.7, turn: Math.PI + 0.03, paint: [0.7, 0.64, 0.53] },
  ],
  chairs: [[2336.6, -15.7, 1.22, 0], [2337.8, -16, 0.98, 1], [2339.3, -15.9, 0.7, 0], [2347.7, -15.7, 0.92, 2], [2348.9, -15.95, 0.62, 3], [2357.4, -15.9, 1.1, 1], [2358.6, -16.1, 0.84, 2], [2361.5, -15.8, 0.52, 0]],
  tables: [[2338.4, -14.9, 0.1], [2359.9, -15.1, -0.2]],
  parasols: [[2338.2, -15.4, 0], [2359.9, -15.7, 1]],
  boxes: [[2348.5, -14.7, 0.3, 'teal'], [2360.8, -14.6, -0.5, 'brick'], [2336.1, -14.6, 0.8, 'cream']],
  glass: [2350.2, -15.6, -1.3],
  chair: { wide: 0.52, seat: 0.43, back: 0.88, deep: 0.27, tube: 0.012, bend: -0.3 },
  parasol: { high: 2.42, rim: 1.98, radius: 1.34, valance: 0.17, gores: 8, tube: 0.021, free: [0.02, 0.07] },
  shadow: { size: [2.3, 5.6], opacity: 0.8, over: 0.012 },
} as const satisfies { readonly cars: readonly { readonly model: GuestCar; readonly station: number; readonly lateral: number; readonly turn: number; readonly paint: Triple }[] } & Record<string, unknown>;

const FABRIC: readonly Triple[] = [[0.36, 0.055, 0.03], [0.78, 0.68, 0.48], [0.03, 0.14, 0.135], [0.6, 0.28, 0.05]];
const BOX = { teal: [0.05, 0.2, 0.22], brick: [0.42, 0.07, 0.04], cream: [0.72, 0.68, 0.6] } as const satisfies Record<string, Triple>;
const STEEL: Triple = [0.5, 0.5, 0.49];

export function laybyAt(lateral: number): number {
  const { profile } = VISITORS.layby, across = Math.min(lateral, Math.max(...profile.map(([side]) => side))), last = profile.findIndex(([side]) => side >= across), [farther, low] = profile[Math.max(0, last - 1)] ?? profile[0], [nearer, high] = profile[last] ?? profile[0];
  return nearer === farther ? high : low + (high - low) * (across - farther) / (nearer - farther);
}

const turned = (track: Track, station: number, lateral: number, turn: number): THREE.Matrix4 => standing(track, station, lateral, laybyAt(lateral)).multiply(new THREE.Matrix4().makeRotationY(turn));

function sling(from: Triple, to: Triple, wide: number, colour: Triple): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from), way = new THREE.Vector3(...to).sub(a), long = way.length();
  return painted(new THREE.BoxGeometry(wide, long, 0.012).translate(0, long / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize())).translate(...from), colour);
}

export function chair(fabric: number): THREE.BufferGeometry[] {
  const { wide, seat, back, deep, tube, bend } = VISITORS.chair, half = wide / 2, thin = [tube, tube] as const, colour = FABRIC[fabric % FABRIC.length] ?? STEEL, parts = [
    sling([0, seat, deep - 0.04], [0, seat - 0.05, 0.02], wide - 0.05, colour), sling([0, seat - 0.05, 0.02], [0, seat + 0.03, -0.13], wide - 0.05, colour), sling([0, seat + 0.03, -0.13], [0, back, bend], wide - 0.05, colour),
    rod([-half, seat, deep - 0.03], [half, seat, deep - 0.03], thin, STEEL, 6), rod([-half, back, bend], [half, back, bend], thin, STEEL, 6), rod([-half, 0.02, -deep], [half, 0.02, -deep], thin, STEEL, 6), rod([-half, 0.02, deep], [half, 0.02, deep], thin, STEEL, 6),
  ];
  for (const side of [-half, half]) parts.push(rod([side, 0, deep], [side, back, bend], thin, STEEL, 6), rod([side, 0, -deep], [side, seat, deep - 0.03], thin, STEEL, 6), rod([side, seat + 0.22, -0.2], [side, seat + 0.2, 0.2], [0.018, 0.018], BOX.cream, 6), rod([side, seat, 0.19], [side, seat + 0.2, 0.19], thin, STEEL, 6));
  return parts;
}

export function table(): THREE.BufferGeometry[] {
  const thin = [0.013, 0.013] as const;
  return [block([0, 0.7, 0], [0.92, 0.025, 0.6], BOX.cream), block([0.2, 0.8, 0.05], [0.09, 0.19, 0.09], [0.05, 0.12, 0.05]), block([-0.18, 0.75, -0.08], [0.24, 0.08, 0.17], [0.5, 0.32, 0.14]), ...[-0.4, 0.4].flatMap((x) => [rod([x, 0, -0.26], [x, 0.69, 0.26], thin, STEEL, 6), rod([x, 0, 0.26], [x, 0.69, -0.26], thin, STEEL, 6)])];
}

export const coolBox = (colour: keyof typeof BOX): THREE.BufferGeometry[] => [block([0, 0.17, 0], [0.52, 0.34, 0.34], BOX[colour]), block([0, 0.365, 0], [0.54, 0.05, 0.36], [0.74, 0.73, 0.7]), rod([-0.2, 0.41, 0], [0.2, 0.41, 0], [0.011, 0.011], STEEL, 6)];

export function telescope(): THREE.BufferGeometry[] {
  const thin = [0.017, 0.013] as const, legs = [0, 1, 2].map((leg) => rod([Math.cos(leg * 2.1) * 0.46, 0, Math.sin(leg * 2.1) * 0.46], [0, 1.16, 0], thin, [0.09, 0.09, 0.09], 6));
  return [...legs, rod([-0.3, 1.1, 0], [0.52, 1.46, 0], [0.046, 0.06], [0.72, 0.71, 0.68], 14), rod([0.5, 1.451, 0], [0.62, 1.504, 0], [0.071, 0.071], [0.08, 0.08, 0.08], 14), rod([-0.36, 1.075, 0], [-0.3, 1.1, 0], [0.024, 0.024], [0.07, 0.07, 0.07], 10), ball([0, 1.2, 0], 0.05, [0.1, 0.1, 0.1])];
}

export function canopy(first: number): THREE.BufferGeometry {
  const { high, rim, radius, valance, gores, free } = VISITORS.parasol, positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [], frees: number[] = [], runs: number[] = [];
  const put = (place: THREE.Vector3, normal: THREE.Vector3, cell: number, across: number, down: number, loose: number, run: number): void => {
    positions.push(...place.toArray());
    normals.push(...normal.toArray());
    uvs.push(...onSheet(CLOTH_SHEET.swatches[cell] ?? CLOTH_SHEET.swatches[0], across, down));
    frees.push(loose);
    runs.push(run);
  };
  for (let gore = 0; gore < gores; gore++) {
    const at = (corner: number, away: number, y: number): THREE.Vector3 => new THREE.Vector3(Math.cos((gore + corner) / gores * Math.PI * 2) * away, y, Math.sin((gore + corner) / gores * Math.PI * 2) * away), from = positions.length / 3, cell = (gore + first) % 2, out = at(0.5, 1, 0), slope = out.clone().multiplyScalar(high - rim).setY(radius).normalize();
    put(at(0.5, 0, high), slope, cell, 0.5, 0, 0, 0);
    for (const corner of [0, 1]) put(at(corner, radius, rim), slope, cell, corner, 1, free[0], (gore + corner) * 1.05);
    for (const [y, loose] of [[rim, free[0]], [rim - valance, free[1]]] as const) for (const corner of [0, 0.5, 1]) put(at(corner, radius * (corner === 0.5 ? Math.cos(Math.PI / gores) : 1), y), out, cell, corner, loose === free[0] ? 0.5 : 0.8, loose, (gore + corner) * 1.05);
    indices.push(from, from + 2, from + 1);
    for (const step of [0, 1]) indices.push(from + 3 + step, from + 4 + step, from + 6 + step, from + 4 + step, from + 7 + step, from + 6 + step);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return wavy(geometry, (vertex) => [frees[vertex] ?? 0, 0, 0], (vertex) => [runs[vertex] ?? 0, 0, 0], 1, first * 0.37 + 0.2);
}

export const visitorCloth = (track: Track): THREE.BufferGeometry[] => VISITORS.parasols.map(([station, lateral, first]) => canopy(first).applyMatrix4(turned(track, station, lateral, first * 0.3)));

export function planFurniture(track: Track): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [], { chairs, tables, parasols, boxes, glass, parasol } = VISITORS, add = (place: THREE.Matrix4, pieces: readonly THREE.BufferGeometry[]): void => { for (const piece of pieces) parts.push(piece.applyMatrix4(place)); };
  for (const [station, lateral, turn, fabric] of chairs) add(turned(track, station, lateral, turn), chair(fabric));
  for (const [station, lateral, turn] of tables) add(turned(track, station, lateral, turn), table());
  for (const [station, lateral] of parasols) add(turned(track, station, lateral, 0), [rod([0, -0.2, 0], [0, parasol.high + 0.06, 0], [parasol.tube, parasol.tube], RIG.white, 8), ball([0, parasol.high + 0.07, 0], 0.035, RIG.brass)]);
  for (const [station, lateral, turn, colour] of boxes) add(turned(track, station, lateral, turn), coolBox(colour));
  add(turned(track, glass[0], glass[1], glass[2]), telescope());
  return parts;
}

export function layby(track: Track): THREE.BufferGeometry {
  const { from, to } = LAUNCH_DAY.lookout, { profile, step, ends, sink } = VISITORS.layby;
  return extrude(track, from - ends, to + ends, step, (station) => {
    const beyond = Math.max(0, from - station, station - to) / ends;
    return profile.map(([lateral, y]) => ({ lateral, y: y - sink * beyond * beyond }));
  });
}

interface Guest {
  readonly stand: THREE.Matrix4;
  readonly paint: Triple;
}

export function streetGuests({ parts, axles }: StreetCar, guests: readonly Guest[], dressed: (material: THREE.MeshStandardMaterial, part: StreetPart) => THREE.MeshStandardMaterial): Map<StreetPart, THREE.InstancedMesh> {
  const uniforms = streetUniforms(axles, false), states = new THREE.InstancedBufferAttribute(new Float32Array(guests.flatMap((_, row) => [(row * 5 + 2) % PLATES.numbers.length, 0, 0, row * 1.3])), 4), colour = new THREE.Color();
  return new Map([...parts].map(([part, geometry]) => {
    const mesh = new THREE.InstancedMesh(geometry, dressStreet(dressed(streetMaterial(part), part), part, uniforms), guests.length);
    geometry.setAttribute('aCar', states);
    guests.forEach(({ stand, paint }, row) => {
      mesh.setMatrixAt(row, stand);
      if (part === 'Body' || part === 'Far') mesh.setColorAt(row, colour.setRGB(...paint));
    });
    return [part, mesh];
  }));
}

export interface VisitorView {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Object3D[];
  update(dt: number, eye: THREE.Vector3): void;
}

export function buildVisitors(track: Track, shared: MirageUniforms, stage: Stage): VisitorView {
  const group = new THREE.Group(), cars = new THREE.Group(), here = { value: 0 }, parked = { value: 0 }, middle = new THREE.Vector3().setFromMatrixPosition(standing(track, (LAUNCH_DAY.lookout.from + LAUNCH_DAY.lookout.to) / 2));
  const { layby: { metres, tint }, shadow, reach: [near, far] } = VISITORS, arrive = 'if (shardHash(floor(gl_FragCoord.xy) * 0.618 + 3.1) >= uShown) discard;', fade = (shown: THREE.IUniform<number>) => ({ uniforms: { uShown: shown }, declare: 'uniform float uShown;', world: 'day', open: 1 }) as const;
  const show = (into: THREE.Group, mesh: THREE.Mesh, name: string, shadow: boolean): void => {
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.layers.set(UNREFLECTED_LAYER);
    into.add(mesh);
  };
  show(group, new THREE.Mesh(layby(track), finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('gravel', 1 / metres), color: new THREE.Color().setRGB(...tint), roughness: 1 }), shared, 'festa-layby', {
    ...fade(here), probes: true, fragment: `${arrive}
float laybyCloud = texture2D(map, vMapUv * 0.13 + 0.31).g, laybyRut = texture2D(map, vec2(vMapUv.x * 0.9, vMapUv.y * 0.045)).g;
diffuseColor.rgb *= 0.55 + 0.9 * laybyCloud;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.225, 0.145), smoothstep(0.34, 0.62, laybyRut) * 0.5);
${DAY_FILL_GLSL}`,
  })), 'festa-layby', false);
  show(group, new THREE.Mesh(mergeGeometries(planFurniture(track)), finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), shared, 'festa-chairs', { ...fade(here), probes: true, fragment: `${arrive}\n${DAY_FILL_GLSL}` })), 'festa-chairs', true);

  const place = ({ station, lateral, turn }: (typeof VISITORS.cars)[number]): THREE.Matrix4 => turned(track, station, lateral, turn + Math.PI);
  const under = finish(new THREE.MeshStandardMaterial({ map: contactShadowTexture(), color: 0x000000, transparent: true, opacity: shadow.opacity, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), shared, 'festa-shadow', { ...fade(parked), fragment: 'diffuseColor.a *= uShown;' });
  const shadows = VISITORS.cars.map((car) => new THREE.Mesh(new THREE.PlaneGeometry(...shadow.size).rotateX(-Math.PI / 2).translate(0, shadow.over, 0).applyMatrix4(place(car)), under));
  for (const flat of shadows) show(cars, flat, 'flora', false);
  const nearby: THREE.Object3D[] = [], distant: THREE.Object3D[] = [];
  const load = async (): Promise<void> => {
    const names = [...new Set(VISITORS.cars.map(({ model }) => model))], lit = { ...fade(parked), probes: true, fragment: `${arrive}\n${DAY_FILL_GLSL}` };
    await Promise.all(names.map(async (name) => {
      const { scene } = await loadModel(`${VISITORS.folder}/${name}.glb`), street = openStreetCar(scene), guests = VISITORS.cars.filter(({ model }) => model === name);
      if (street) {
        for (const [part, mesh] of streetGuests(street, guests.map((car) => ({ stand: place(car), paint: car.paint })), (material, of) => finish(material, shared, `festa-${name}-${of}`, lit))) {
          show(cars, mesh, 'festa-car', part !== 'Glass');
          (part === 'Far' ? distant : nearby).push(mesh);
        }
        return;
      }
      for (const car of guests) for (const [source, geometry] of partsOf(scene)) {
        if (source.name === TRAFFIC_FINISH.interior || !(source instanceof THREE.MeshStandardMaterial)) continue;
        const material = source.clone(), { painted: enamel } = tuneTrafficMaterial(material), [red, green, blue] = car.paint;
        material.emissiveIntensity = VISITORS.lampsOff;
        if (enamel) material.color.setRGB(red, green, blue);
        const mesh = new THREE.Mesh(geometry, finish(material, shared, `festa-${name}-${source.name}`, lit));
        mesh.applyMatrix4(place(car));
        show(cars, mesh, 'festa-car', true);
      }
    }));
    cars.updateMatrixWorld(true);
    group.add(cars);
    await stage.settleIn(cars);
    settled = true;
  };
  let frames = 0, arrived = 0, close = false, settled = false;
  return {
    group,
    overlays: shadows,
    update(dt, eye) {
      frames++;
      if (frames === VISITORS.waitFrames) void load().catch((error: unknown) => console.error(error));
      if (settled) arrived = Math.min(1, arrived + dt / VISITORS.fadeSeconds);
      const away = Math.hypot(eye.x - middle.x, eye.z - middle.z);
      close = away < VISITORS.close[close ? 1 : 0];
      for (const mesh of nearby) mesh.visible = close;
      for (const mesh of distant) mesh.visible = !close;
      here.value = 1 - smoothstep(near, far, away);
      parked.value = here.value * arrived;
      group.visible = here.value > 0;
    },
  };
}
