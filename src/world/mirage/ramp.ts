import * as THREE from 'three';
import { courseHeight, RAMP, STATION } from '../../../sim/mirage/course.ts';
import { nightPhase } from '../../../sim/mirage/world.ts';
import type { Track } from '../../../sim/track.ts';
import { seededRandom } from '../random.ts';
import { surfaceMaps } from '../surfaces.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { tileAt } from './place.ts';
import { paintedTexture } from './signs.ts';
import type { Triple } from './solid.ts';
import { createTileField, type Tile, type TileField } from './tiles.ts';

export const BRIDGE = {
  step: 1.9,
  slopeReach: 0.9,
  overlap: 1.02,
  girder: { depth: 1.15, thick: 0.42, inset: 0.1, lift: 0.1 },
  kerb: { lift: 0.14, wider: 0.16, tall: 0.1 },
  cross: { every: 2, drop: 0.62, narrower: 0.4, tall: 0.62, thick: 0.24 },
  legs: [{ back: 5, y: -2.4, size: [0.85, 9.2, 0.85] }, { back: 12, y: -3, size: [0.6, 8.4, 0.6] }],
  legLateral: 2.7,
  footing: { ahead: 0.35, y: -3.6, size: [1.6, 1.1, 1.6] },
  deck: 0.2,
  deckLift: 0.01,
  jitter: 20,
  steel: 0x3c4a4c,
  gate: { station: STATION.rampFrom - 26, lateral: 9.4, long: 7.6, lean: 1.18, arm: { y: 1.3, tall: 0.16, thick: 0.08, roughness: 0.5 }, post: { out: 0.2, y: 0.8, size: [0.7, 1.6, 0.7] } },
  beacon: [3.4, 1.35, 0.2],
  beaconAt: { gate: 1.78, above: 0.34, size: [0.24, 0.3, 0.24], sides: 14 },
  nearEnd: 0.01,
  posts: [STATION.rampFrom - 26, STATION.rampFrom + 1, STATION.rampTo - 1],
  textureMetres: 9.5,
  finish: { scanMetres: 3, grain: 0.3, roughness: 0.62, metalness: 0.35 },
  steelFinish: { roughness: 0.5, metalness: 0.55 },
  light: [0.42, 0.29, 0.17],
} as const;

export interface BridgeView {
  readonly group: THREE.Group;
  readonly glowing: THREE.Object3D[];
  update(station: number, visible: boolean): void;
}

function deckTexture(): THREE.CanvasTexture {
  const size = 1024;
  const texture = paintedTexture(size, size, (context) => {
    context.fillStyle = '#4a4b4b';
    context.fillRect(0, 0, size, size);
    context.strokeStyle = 'rgba(150,152,150,.5)';
    context.lineWidth = 3;
    for (let row = 0; row < 64; row++) for (let column = 0; column < 64; column++) {
      const x = column * 16 + 8, y = row * 16 + 8, turn = (row + column) % 2 === 0 ? 1 : -1;
      context.beginPath();
      context.moveTo(x - 5, y - 5 * turn);
      context.lineTo(x + 5, y + 5 * turn);
      context.stroke();
    }
    const paint = '#d99a1e';
    context.fillStyle = paint;
    context.beginPath();
    context.moveTo(size * 0.5, size * 0.72);
    context.lineTo(size * 0.86, size * 0.4);
    context.lineTo(size * 0.86, size * 0.22);
    context.lineTo(size * 0.5, size * 0.54);
    context.lineTo(size * 0.14, size * 0.22);
    context.lineTo(size * 0.14, size * 0.4);
    context.closePath();
    context.fill();
    for (const x of [0, size - 62]) for (let k = -1; k < 17; k++) {
      context.fillStyle = k % 2 === 0 ? paint : '#1c1c1c';
      context.beginPath();
      context.moveTo(x, k * 64);
      context.lineTo(x + 62, k * 64 + 62);
      context.lineTo(x + 62, k * 64 + 126);
      context.lineTo(x, k * 64 + 64);
      context.closePath();
      context.fill();
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1 / (RAMP.halfWidth * 2), 1 / BRIDGE.textureMetres);
  return texture;
}

function stripedPole(): THREE.CanvasTexture {
  return paintedTexture(512, 32, (context) => {
    for (let k = 0; k < 10; k++) {
      context.fillStyle = k % 2 === 0 ? '#b3241c' : '#e9e6de';
      context.fillRect(k * 51.2, 0, 51.2, 32);
    }
  });
}

export function buildBridge(track: Track, shared: MirageUniforms): BridgeView {
  const group = new THREE.Group(), glowing: THREE.Object3D[] = [], fields: TileField[] = [], random = seededRandom(43);
  const glow = `totalEmissiveRadiance += diffuseColor.rgb * vec3(${BRIDGE.light.join(', ')});`;
  const steel = finish(new THREE.MeshStandardMaterial({ color: BRIDGE.steel, ...BRIDGE.steelFinish }), shared, 'bridge-steel', { fragment: glow });
  const scan = surfaceMaps('concrete', 1 / BRIDGE.finish.scanMetres);
  const deck = finish(new THREE.MeshStandardMaterial({ map: deckTexture(), normalMap: scan.normalMap, normalScale: new THREE.Vector2(BRIDGE.finish.grain, BRIDGE.finish.grain), roughnessMap: scan.roughnessMap, roughness: BRIDGE.finish.roughness, metalness: BRIDGE.finish.metalness }), shared, 'bridge-deck', { plates: true, fragment: glow });
  const box = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1);
  const add = (tiles: readonly Tile[], material: THREE.Material | THREE.Material[], geometry?: THREE.BufferGeometry, shines = false): void => {
    const field = createTileField(tiles, material, 'rise', geometry);
    field.mesh.receiveShadow = !shines;
    group.add(field.mesh);
    if (shines) glowing.push(field.mesh);
    fields.push(field);
  };
  const tops: Tile[] = [], girders: Tile[] = [], { step, girder, kerb, cross, gate, slopeReach, footing, beaconAt } = BRIDGE, edge = RAMP.halfWidth - girder.inset, lastly = STATION.rampTo - BRIDGE.nearEnd;
  const spot = (station: number, lateral: number, y: number, size: Triple, extra: { turn?: number; lean?: number; pitch?: number; side?: number; place?: readonly [number, number, number, number] } = {}): Tile =>
    tileAt(track, { station, lateral, y, size, seed: random(), delay: random() * BRIDGE.jitter, ...extra });
  for (let station: number = STATION.rampFrom; station < STATION.rampTo - 0.1; station += step) {
    const at = station + step / 2, y = courseHeight(at, 0, 0), rise = courseHeight(Math.min(at + slopeReach, lastly), 0, 0) - courseHeight(at - slopeReach, 0, 0), pitch = -Math.atan2(rise, slopeReach * 2), long = step * BRIDGE.overlap / Math.cos(pitch);
    for (const side of [-1, 1]) {
      tops.push(spot(at, side * RAMP.halfWidth / 2, y - BRIDGE.deck / 2 + BRIDGE.deckLift, [RAMP.halfWidth, BRIDGE.deck, long], { pitch, side, place: [side < 0 ? 0 : RAMP.halfWidth, station - STATION.rampFrom, RAMP.halfWidth, step] }));
      girders.push(spot(at, side * edge, y - girder.depth / 2 + girder.lift, [girder.thick, girder.depth, long], { pitch, side }), spot(at, side * edge, y + kerb.lift, [girder.thick + kerb.wider, kerb.tall, long], { pitch, side }));
    }
    if (Math.round((station - STATION.rampFrom) / step) % cross.every === 0) girders.push(spot(at, 0, y - cross.drop, [RAMP.halfWidth * 2 - cross.narrower, cross.tall, cross.thick], { pitch }));
  }
  for (const side of [-1, 1]) {
    for (const { back, y, size } of BRIDGE.legs) girders.push(spot(STATION.rampTo - back, side * BRIDGE.legLateral, y, size, { side }));
    girders.push(spot(gate.station, side * (gate.lateral + gate.post.out), gate.post.y, gate.post.size, { side }));
  }
  add(tops, [deck, steel, steel]);
  add(girders, steel, box());
  add([-1, 1].map((side) => spot(gate.station, side * (gate.lateral - Math.cos(gate.lean) * gate.long / 2), gate.arm.y + Math.sin(gate.lean) * gate.long / 2, [gate.long, gate.arm.tall, gate.arm.thick], { lean: side > 0 ? -gate.lean : gate.lean, side })), finish(new THREE.MeshStandardMaterial({ map: stripedPole(), roughness: gate.arm.roughness }), shared, 'gate-arm', { fragment: glow }), box());
  add([-1, 1].map((side) => spot(STATION.rampTo + footing.ahead, side * BRIDGE.legLateral, footing.y, footing.size)), steel, box());
  const beacons = BRIDGE.posts.flatMap((station, i) => [-1, 1].map((side) => spot(station, side * (i === 0 ? gate.lateral + gate.post.out : edge), (i === 0 ? beaconAt.gate : courseHeight(Math.min(station, lastly), 0, 0) + beaconAt.above), beaconAt.size, { side })));
  add(beacons, new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...BRIDGE.beacon) }), new THREE.CylinderGeometry(0.5, 0.5, 1, beaconAt.sides), true);
  return {
    group, glowing,
    update(station, visible) {
      group.visible = visible;
      if (visible) for (const field of fields) field.update((tile) => nightPhase(station, tile.station, tile.delay));
    },
  };
}
