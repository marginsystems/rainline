import * as THREE from 'three';
import { deckHeight, SPAN } from '../../../sim/mirage/course.ts';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { surfaceMaps } from '../surfaces.ts';
import { givesLight, takesLight } from './baked.ts';
import { BRIDGE, bridgePlace, planBridge, planHangers } from './bridge-plan.ts';
import { buildCableLights } from './cable-lights.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { LAND } from './ground-plan.ts';
import type { Steelwork } from './steelwork.ts';
import { tileAt } from './place.ts';
import { createTileField, type Tile } from './tiles.ts';

export const BRIDGE_LOOK = {
  steel: [0.6, 0.62, 0.63],
  concrete: [0.72, 0.71, 0.69],
  formwork: { lift: 1.22, bay: 2.44, half: 0.008, even: [0.235, 0.228, 0.215], share: 0.38, shade: 0.42 },
  footing: { name: 'bridge-footings', weed: [0.36, 0.39, 0.3], wet: [0.3, 1.05], ragged: 0.9 },
  rope: 0xa3a7a8,
  roughness: 0.62,
  metalness: 0.12,
  scan: 2.6,
  rust: [0.23, 0.135, 0.08],
  paint: { gain: 0.74, panel: 0.16, grime: 0.42, seam: { at: 0.055, half: 0.006, dark: 0.55 } },
  rivet: { edge: 0.13, every: 0.19, half: [0.019, 0.036], widest: 0.36, tall: 0.017, dark: 0.3 },
  joint: { every: 3.1, half: 0.012, tall: 0.008 },
  fade: [0.018, 0.06],
  lens: { size: [0.62, 0.05, 0.26], off: [0.32, 0.33, 0.33], on: [3.9, 3.6, 3.1], candela: 520 },
  flood: { heights: [6, 17, 29, 41], candela: 430, ahead: 8, size: 0.16 },
  warm: [1, 0.86, 0.68],
  white: [1, 0.97, 0.92],
  beacon: { colour: [2.2, 0.1, 0.05], radius: 0.3, lift: 2.9 },
} as const;

export interface BridgeView {
  readonly group: THREE.Group;
  readonly glowing: THREE.Object3D[];
  update(night: number, seconds: number, tall: number): void;
}

const vec3 = (value: readonly number[]): string => `vec3(${value.map((n) => n.toFixed(4)).join(', ')})`;

function steelShader(): { readonly fragment: string; readonly normal: string; readonly declare: string } {
  const { rivet, joint, fade, rust, paint } = BRIDGE_LOOK;
  const declare = `varying vec3 vPlate;
float plateFade(){ return 1.0 - smoothstep(${fade[0]}, ${fade[1]}, max(fwidth(vPlate.x), fwidth(vPlate.y))); }
float plateRivet(){
  float edge = min(vPlate.x, vPlate.z - vPlate.x);
  vec2 at = vec2(edge - ${rivet.edge}, (fract(vPlate.y / ${rivet.every}) - 0.5) * ${rivet.every});
  return (1.0 - smoothstep(${rivet.half[0]}, ${rivet.half[1]}, length(at))) * step(${rivet.widest}, vPlate.z);
}
float plateSeam(){ return (1.0 - smoothstep(${paint.seam.half}, ${paint.seam.half * 2.5}, abs(min(vPlate.x, vPlate.z - vPlate.x) - ${paint.seam.at}))) * step(0.2, vPlate.z); }
float plateJoint(){ return (1.0 - smoothstep(${joint.half}, ${joint.half * 2.4}, abs(fract(vPlate.y / ${joint.every.toFixed(2)}) - 0.5) * ${joint.every.toFixed(2)})) * step(${rivet.widest}, vPlate.z); }`;
  const normal = `float plateNear = plateFade();
if (plateNear > 0.0) {
  float plateRise = (plateRivet() * ${rivet.tall} - plateJoint() * ${joint.tall}) * plateNear;
  vec3 plateX = dFdx(-vViewPosition), plateY = dFdy(-vViewPosition), plateA = cross(plateY, normal), plateB = cross(normal, plateX);
  float plateTurn = dot(plateX, plateA);
  vec3 plateLean = sign(plateTurn) * (dFdx(plateRise) * plateA + dFdy(plateRise) * plateB);
  normal = normalize(abs(plateTurn) * normal - plateLean + normal * 0.0000001);
}`;
  const fragment = `float steelGrain = texture2D(map, vMapUv * 0.17 + 0.2).g, steelFine = texture2D(map, vMapUv * 0.9).g, steelRun = texture2D(map, vec2(vPlate.x * 0.33 + vPlate.z, vPlate.y * 0.021)).g;
float steelFlat = step(0.001, abs(vPlate.z));
float steelPanel = fract(sin(floor(vPlate.y / ${joint.every.toFixed(2)} + 0.5) * 12.9898 + floor(vPlate.z * 37.0)) * 43758.5453) - 0.5;
float steelGrime = smoothstep(0.38, 0.72, steelRun * 0.55 + steelFine * 0.45);
diffuseColor.rgb = diffuse * ${paint.gain} * mix(1.02, (0.8 + 0.3 * steelGrain + 0.12 * steelFine) * (1.0 + steelPanel * ${paint.panel}) * (1.0 - ${paint.grime} * steelGrime), steelFlat);
diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(rust)}, smoothstep(0.62, 0.86, steelRun * 0.7 + steelGrain * 0.4) * 0.34 * steelFlat);
diffuseColor.rgb *= 1.0 - plateFade() * min(0.75, 0.5 * plateJoint() + ${paint.seam.dark} * plateSeam() + ${rivet.dark} * plateRivet());`;
  return { fragment, normal, declare };
}

export function buildBridge(track: Track, shared: MirageUniforms): BridgeView {
  const group = new THREE.Group(), glowing: THREE.Object3D[] = [], plan = planBridge(track), place = bridgePlace(track);
  const { formwork } = BRIDGE_LOOK;
  const show = (mesh: THREE.Mesh, below: boolean): void => {
    mesh.castShadow = mesh.receiveShadow = true;
    if (below) mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    group.add(mesh);
  };
  const paint = finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / BRIDGE_LOOK.scan), color: new THREE.Color().setRGB(...BRIDGE_LOOK.steel), roughness: BRIDGE_LOOK.roughness, metalness: BRIDGE_LOOK.metalness, normalScale: new THREE.Vector2(0.18, 0.18) }), shared, 'bridge-steel', {
    baked: true, vertex: { declare: 'attribute vec3 aPlate;\nvarying vec3 vPlate;', body: 'vPlate = aPlate;' }, ...steelShader(),
  });
  const poured = `vec2 formAt = vec2(abs(fract(vPlate.x / ${formwork.lift} + 0.5) - 0.5) * ${formwork.lift}, abs(fract(vPlate.y / ${formwork.bay} + 0.5) - 0.5) * ${formwork.bay});
float formSoft = max(fwidth(vPlate.x), fwidth(vPlate.y)) * 1.5, formLine = 1.0 - smoothstep(${formwork.half}, ${formwork.half} + max(formSoft, 0.012), min(formAt.x, formAt.y));
float formBroad = texture2D(map, vMapUv * 0.13 + 0.4).g;
diffuseColor.rgb = mix(diffuse * ${vec3(formwork.even)}, diffuseColor.rgb, ${formwork.share}) * (0.82 + 0.5 * formBroad) * (1.0 - ${formwork.shade} * formLine * (1.0 - smoothstep(0.02, 0.2, formSoft)));`;
  const concrete = (name: string, options: FinishOptions): THREE.MeshStandardMaterial => finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / BRIDGE_LOOK.scan), color: new THREE.Color().setRGB(...BRIDGE_LOOK.concrete), roughness: 1 }), shared, name, {
    vertex: { declare: 'attribute vec3 aPlate;\nvarying vec3 vPlate;', body: 'vPlate = aPlate;' }, declare: 'varying vec3 vPlate;', fragment: poured, ...options,
  });
  const stone = concrete('bridge-stone', { baked: true }), { footing } = BRIDGE_LOOK, footings = new THREE.Mesh(plan.footings.geometry(place), concrete(footing.name, {
    probes: true,
    fragment: `${poured}
float tide = vMirage.y - (${LAND.seaLevel.toFixed(2)}) + (formBroad - 0.5) * ${footing.ragged};
diffuseColor.rgb *= mix(${vec3(footing.weed)}, vec3(1.0), smoothstep(${footing.wet[0]}, ${footing.wet[1]}, tide));`,
  }));
  footings.name = footing.name;
  show(footings, true);
  const solids: readonly (readonly [string, Steelwork, THREE.Material, boolean])[] = [['bridge-steel', plan.steel, paint, false], ['bridge-under', plan.under, paint, true], ['bridge-curb', plan.concrete, stone, false], ['bridge-piers', plan.foundations, stone, true]];
  for (const [key, work, material, below] of solids) show(takesLight(new THREE.Mesh(work.geometry(place), material), { key }), below);

  const slim = finish(new THREE.MeshStandardMaterial({ color: BRIDGE_LOOK.rope, roughness: 0.55, metalness: 0.2, alphaToCoverage: true }), shared, 'bridge-rope', { slim: true, probes: true, fragment: 'diffuseColor.rgb /= max(vSlim, 0.02);\ndiffuseColor.a *= clamp(vSlim * 1.15, 0.0, 1.0);' });
  const { hanger, cable, lamps } = BRIDGE, ropes: Tile[] = [], heads: Tile[] = [], lenses: Tile[] = [], box = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1);
  const spot = (station: number, lateral: number, y: number, size: readonly [number, number, number]): Tile => tileAt(track, { station, lateral, y, size, pitch: 0 });
  for (const { station, side, low, high } of planHangers()) for (const along of [-hanger.apart / 2, hanger.apart / 2]) ropes.push(spot(station + along, side * cable.lateral, (low + high) / 2, [hanger.thick, high - low, hanger.thick]));
  for (let station: number = lamps.from; station < lamps.last; station += lamps.every) for (const side of [-1, 1]) {
    const foot = deckHeight(station), x = side * lamps.lateral, { size } = BRIDGE_LOOK.lens;
    ropes.push(spot(station, x, foot + lamps.height / 2 - 0.4, [lamps.pole, lamps.height + 0.8, lamps.pole]), spot(station, x - side * lamps.reach / 2, foot + lamps.height, [lamps.reach, 0.09, 0.1]));
    heads.push(spot(station, x - side * lamps.reach, foot + lamps.height + 0.02, [size[0] + 0.2, 0.13, size[2] + 0.1]));
    lenses.push(spot(station, x - side * lamps.reach, foot + lamps.height - 0.06, size));
  }
  const field = (tiles: readonly Tile[], material: THREE.Material, geometry = box()): THREE.InstancedMesh => {
    const made = createTileField(tiles, material, 'grow', geometry);
    made.update(() => 1);
    group.add(made.mesh);
    return made.mesh;
  };
  field([...ropes, ...heads], slim).layers.enable(WATER_LAYER);

  const off = new THREE.Color().setRGB(...BRIDGE_LOOK.lens.off), on = new THREE.Color().setRGB(...BRIDGE_LOOK.lens.on), lens = new THREE.MeshBasicMaterial({ color: on.clone() });
  const lit = field(lenses, lens);
  givesLight(lit, { candela: BRIDGE_LOOK.lens.candela, colour: BRIDGE_LOOK.warm, down: true });
  lit.layers.enable(WATER_LAYER);
  const { flood, beacon } = BRIDGE_LOOK, floods = BRIDGE.towers.flatMap((station) => flood.heights.flatMap((y) => [-1, 1].map((way) => spot(station + way * flood.ahead, 0, SPAN.height + y, [flood.size, flood.size, flood.size]))));
  const lights = field(floods, new THREE.MeshBasicMaterial({ visible: false }));
  givesLight(lights, { candela: flood.candela, colour: BRIDGE_LOOK.white });
  const tops = BRIDGE.towers.flatMap((station) => [-1, 1].map((side) => spot(station, side * BRIDGE.tower.spread[1], SPAN.height + BRIDGE.tower.top + beacon.lift, [beacon.radius, beacon.radius, beacon.radius])));
  const beacons = field(tops, new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...beacon.colour) }), new THREE.SphereGeometry(1, 10, 8));
  const strings = buildCableLights(track);
  group.add(strings.points);
  glowing.push(lit, beacons, strings.points);
  return {
    group, glowing,
    update(night, seconds, tall) {
      lens.color.copy(off).lerp(on, night);
      strings.update(night, seconds, tall);
      beacons.visible = night > 0;
    },
  };
}
