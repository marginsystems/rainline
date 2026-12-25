import * as THREE from 'three';
import { STATION } from '../../../sim/mirage/course.ts';
import type { Track } from '../../../sim/track.ts';
import { surfaceMaps } from '../surfaces.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber, glslVector } from './glsl.ts';
import { tileAt } from './place.ts';
import type { Triple } from './solid.ts';
import { createTileField, type Tile, type TileField } from './tiles.ts';

export const FITTINGS = {
  wall: 12.9, bandTop: 2.9,
  lining: { vault: [0.92, 0.9, 0.86], band: [0.98, 0.94, 0.84], joint: 0.03, shade: 0.16, bolt: 0.045, boltIn: 0.38, soot: [4.4, 8], stripe: [2.52, 2.68], stripeColour: [0.05, 0.12, 0.09], damp: [0.6, 1.7] },
  tray: { angle: 0.44, piece: 3.2, wide: 0.52, deep: 0.1, cables: [-0.16, -0.05, 0.08, 0.18], thick: [0.07, 0.05, 0.085, 0.045] },
  pipe: { y: 2.86, out: 0.13, thick: 0.1, clamp: 6.4 },
  door: { from: 30, every: 56, wide: 1.25, high: 2.15, frame: 0.16 },
  hose: { from: 44, every: 56, size: [0.22, 0.86, 0.72] },
  phone: { from: 37, every: 56, size: [0.18, 0.4, 0.3] },
  box: { from: 21, every: 14, size: [0.16, 0.36, 0.3] },
  fan: { from: 48, every: 52, lateral: 2.1, high: 1.2 },
  paints: { steel: [0.34, 0.35, 0.35], dark: [0.05, 0.052, 0.055], door: [0.1, 0.2, 0.15], frame: [0.5, 0.49, 0.46], pipe: [0.15, 0.045, 0.035], red: [0.24, 0.032, 0.024], orange: [0.3, 0.15, 0.05], pale: [0.6, 0.59, 0.55] },
  delay: 34,
} as const;

interface Fitting { readonly tile: Tile; readonly paint: Triple }

export function planFittings(track: Track, vaultPoint: (angle: number, inset: number) => { readonly lateral: number; readonly y: number }, vaultLean: (lateral: number, y: number) => number, crown: number): Fitting[] {
  const { tunnelFrom, tunnelTo } = STATION, { tray, pipe, door, hose, phone, box, fan, paints, wall } = FITTINGS, made: Fitting[] = [];
  const put = (station: number, lateral: number, y: number, size: Triple, paint: Triple, lean = 0): void => { made.push({ tile: tileAt(track, { station, lateral, y, size, lean }), paint }); };
  for (const side of [1, -1]) {
    const angle = side > 0 ? tray.angle : Math.PI - tray.angle, at = vaultPoint(angle, 0.42), lean = vaultLean(at.lateral, at.y), across = [Math.cos(lean), Math.sin(lean)] as const;
    for (let station = tunnelFrom + tray.piece / 2; station < tunnelTo; station += tray.piece) {
      put(station, at.lateral, at.y, [tray.wide, 0.03, tray.piece + 0.01], paints.steel, lean);
      for (const edge of [-1, 1]) put(station, at.lateral + across[0] * edge * tray.wide / 2, at.y + across[1] * edge * tray.wide / 2, [0.03, tray.deep, tray.piece + 0.01], paints.steel, lean);
      tray.cables.forEach((offset, i) => put(station, at.lateral + across[0] * offset + across[1] * 0.05, at.y + across[1] * offset - across[0] * 0.05, [tray.thick[i] ?? 0.05, tray.thick[i] ?? 0.05, tray.piece + 0.01], paints.dark, lean));
      put(station, side * (wall - pipe.out), pipe.y, [pipe.thick, pipe.thick, tray.piece + 0.01], paints.pipe);
    }
    for (let station = tunnelFrom + 2; station < tunnelTo; station += pipe.clamp / 2) put(station, vaultPoint(angle, 0.2).lateral, vaultPoint(angle, 0.2).y, [tray.wide * 0.9, 0.34, 0.06], paints.steel, lean);
    for (let station = tunnelFrom + 1; station < tunnelTo; station += pipe.clamp) put(station, side * (wall - pipe.out / 2), pipe.y, [pipe.out + 0.16, 0.24, 0.08], paints.steel);
    for (let station = tunnelFrom + door.from; station < tunnelTo - 4; station += door.every) {
      const middle = 0.66 + door.high / 2;
      put(station, side * (wall - 0.1), middle, [0.1, door.high, door.wide], paints.door);
      put(station, side * (wall - 0.16), middle + 0.02, [0.06, 0.12, door.wide * 0.72], paints.steel);
      for (const edge of [-1, 1]) put(station + edge * (door.wide + door.frame) / 2, side * (wall - 0.14), middle + door.frame / 2, [0.26, door.high + door.frame, door.frame], paints.frame);
      put(station, side * (wall - 0.14), middle + door.high / 2 + door.frame / 2, [0.26, door.frame, door.wide + door.frame], paints.frame);
    }
    for (let station = tunnelFrom + hose.from; station < tunnelTo - 4; station += hose.every) put(station, side * (wall - 0.13), 1.62, hose.size, paints.red);
    for (let station = tunnelFrom + phone.from; station < tunnelTo - 4; station += phone.every) put(station, side * (wall - 0.12), 1.7, phone.size, paints.orange);
    for (let station = tunnelFrom + box.from; station < tunnelTo - 4; station += box.every) {
      put(station, side * (wall - 0.1), 2.05, box.size, paints.pale);
      put(station, side * (wall - 0.06), 2.38, [0.05, 0.4, 0.05], paints.steel);
    }
  }
  for (let station = tunnelFrom + fan.from; station < tunnelTo - 20; station += fan.every) for (const side of [1, -1]) for (const along of [-1.05, 1.05]) for (const edge of [-0.45, 0.45]) put(station + along, side * fan.lateral + edge, crown - fan.high + 0.82, [0.07, 0.8, 0.09], paints.steel);
  return made;
}

export function fittingField(fittings: readonly Fitting[], shared: MirageUniforms): TileField {
  const material = finish(new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.25 }), shared, 'tunnel-fitting', { family: 'fittings', indoor: true, lamps: true, slim: true });
  const field = createTileField(fittings.map(({ tile }) => tile), material, 'grow', new THREE.BoxGeometry(1, 1, 1)), colour = new THREE.Color();
  fittings.forEach(({ paint }, i) => field.mesh.setColorAt(i, colour.setRGB(...paint)));
  return field;
}

export function liningMaterial(shared: MirageUniforms, key: string, tint: Triple): THREE.MeshStandardMaterial {
  const { lining } = FITTINGS;
  return finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / 3.2), color: new THREE.Color().setRGB(...tint), roughness: 0.8 }), shared, key, {
    family: 'cast', indoor: true, lamps: true, plates: true, uniforms: { uPlateTint: { value: new THREE.Vector3(...tint) } },
    vertex: { declare: 'varying vec2 vPlate; varying vec2 vPlateSize;', body: 'vPlate = uv; vPlateSize = aPlace.zw;' }, declare: 'varying vec2 vPlate; varying vec2 vPlateSize; uniform vec3 uPlateTint;',
    fragment: `float plateRise = vMirage.y - roadLift(vStation.x);
vec2 plateAt = vPlate * vPlateSize, plateEdge = min(plateAt, vPlateSize - plateAt);
float plateStep = max(length(fwidth(plateAt)), 0.002), plateNear = min(plateEdge.x, plateEdge.y), plateClear = 1.0 - smoothstep(0.06, 0.4, plateStep);
float plateLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(plateLuma) * uPlateTint, 0.55) * 1.7;
float plateStreak = texture2D(map, vec2(vMapUv.y * 1.7, vMapUv.x * 0.06)).g, plateCloud = texture2D(map, vMapUv * 0.13 + 0.4).g;
diffuseColor.rgb *= mix(1.0, 0.5, smoothstep(0.34, 0.62, plateStreak)) * (0.68 + 0.6 * plateCloud);
diffuseColor.rgb *= mix(1.0, 0.5, smoothstep(${glslNumber(lining.soot[0])}, ${glslNumber(lining.soot[1])}, plateRise)) * mix(0.42, 1.0, smoothstep(${glslNumber(lining.damp[0])}, ${glslNumber(lining.damp[1])}, plateRise + plateCloud * 0.5));
float plateStripe = smoothstep(${glslNumber(lining.stripe[0])} - plateStep, ${glslNumber(lining.stripe[0])} + plateStep, plateRise) * (1.0 - smoothstep(${glslNumber(lining.stripe[1])} - plateStep, ${glslNumber(lining.stripe[1])} + plateStep, plateRise));
diffuseColor.rgb = mix(diffuseColor.rgb, ${glslVector(lining.stripeColour)} * (0.6 + 0.8 * plateCloud), plateStripe * 0.86);
diffuseColor.rgb *= 1.0 - 0.72 * (1.0 - smoothstep(${glslNumber(lining.joint)}, ${glslNumber(lining.joint)} + plateStep, plateNear)) - 0.2 * (1.0 - smoothstep(0.0, ${glslNumber(lining.shade)}, plateNear));
float plateBolt = length(plateEdge - vec2(${glslNumber(lining.boltIn)}));
diffuseColor.rgb *= 1.0 - 0.7 * plateClear * (1.0 - smoothstep(${glslNumber(lining.bolt)}, ${glslNumber(lining.bolt)} + plateStep, plateBolt));`,
  });
}
