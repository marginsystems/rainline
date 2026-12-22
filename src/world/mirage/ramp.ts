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
  girder: { depth: 1.15, thick: 0.42 },
  deck: 0.2,
  jitter: 20,
  steel: 0x3c4a4c,
  gate: { station: STATION.rampFrom - 26, lateral: 9.4, long: 7.6, lean: 1.18 },
  beacon: [3.4, 1.35, 0.2],
  posts: [STATION.rampFrom - 26, STATION.rampFrom + 1, STATION.rampTo - 1],
  textureMetres: 9.5,
  light: [0.42, 0.29, 0.17],
} as const;

export interface BridgeView {
  readonly group: THREE.Group;
  readonly glowing: THREE.Object3D[];
  update(station: number, visible: boolean): void;
}

function deckTexture(): THREE.CanvasTexture {
  const random = seededRandom(12), size = 1024;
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
    for (let i = 0; i < 900; i++) {
      context.fillStyle = `rgba(${random() < 0.5 ? '30,28,26' : '90,60,38'},${(random() * 0.22).toFixed(3)})`;
      context.fillRect(random() * size, random() * size, 2 + random() * 10, 10 + random() * 90);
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
  const steel = finish(new THREE.MeshStandardMaterial({ color: BRIDGE.steel, roughness: 0.5, metalness: 0.55 }), shared, 'bridge-steel', { fragment: glow });
  const deck = finish(new THREE.MeshStandardMaterial({ map: deckTexture(), normalMap: surfaceMaps('concrete', 1 / 3).normalMap, normalScale: new THREE.Vector2(0.3, 0.3), roughness: 0.4, metalness: 0.35 }), shared, 'bridge-deck', { plates: true, fragment: glow });
  const box = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1);
  const add = (tiles: readonly Tile[], material: THREE.Material | THREE.Material[], geometry?: THREE.BufferGeometry, shines = false): void => {
    const field = createTileField(tiles, material, 'rise', geometry);
    field.mesh.receiveShadow = !shines;
    group.add(field.mesh);
    if (shines) glowing.push(field.mesh);
    fields.push(field);
  };
  const tops: Tile[] = [], girders: Tile[] = [], { step, girder } = BRIDGE;
  const spot = (station: number, lateral: number, y: number, size: Triple, extra: { turn?: number; lean?: number; pitch?: number; side?: number; place?: readonly [number, number, number, number] } = {}): Tile =>
    tileAt(track, { station, lateral, y, size, seed: random(), delay: random() * BRIDGE.jitter, ...extra });
  for (let station: number = STATION.rampFrom; station < STATION.rampTo - 0.1; station += step) {
    const at = station + step / 2, y = courseHeight(at, 0, 0), rise = courseHeight(Math.min(at + 0.9, STATION.rampTo - 0.01), 0, 0) - courseHeight(at - 0.9, 0, 0), pitch = -Math.atan2(rise, 1.8), long = step * 1.02 / Math.cos(pitch);
    for (const side of [-1, 1]) {
      tops.push(spot(at, side * RAMP.halfWidth / 2, y - BRIDGE.deck / 2 + 0.01, [RAMP.halfWidth, BRIDGE.deck, long], { pitch, side, place: [side < 0 ? 0 : RAMP.halfWidth, station - STATION.rampFrom, RAMP.halfWidth, step] }));
      girders.push(spot(at, side * (RAMP.halfWidth - 0.1), y - girder.depth / 2 + 0.1, [girder.thick, girder.depth, long], { pitch, side }), spot(at, side * (RAMP.halfWidth - 0.1), y + 0.14, [girder.thick + 0.16, 0.1, long], { pitch, side }));
    }
    if (Math.round((station - STATION.rampFrom) / step) % 2 === 0) girders.push(spot(at, 0, y - 0.62, [RAMP.halfWidth * 2 - 0.4, 0.62, 0.24], { pitch }));
  }
  for (const side of [-1, 1]) {
    girders.push(spot(STATION.rampTo - 5, side * 2.7, -2.4, [0.85, 9.2, 0.85], { side }), spot(STATION.rampTo - 12, side * 2.7, -3, [0.6, 8.4, 0.6], { side }));
    girders.push(spot(BRIDGE.gate.station, side * (BRIDGE.gate.lateral + 0.2), 0.8, [0.7, 1.6, 0.7], { side }));
  }
  add(tops, [deck, steel, steel]);
  add(girders, steel, box());
  add([-1, 1].map((side) => spot(BRIDGE.gate.station, side * (BRIDGE.gate.lateral - Math.cos(BRIDGE.gate.lean) * BRIDGE.gate.long / 2), 1.3 + Math.sin(BRIDGE.gate.lean) * BRIDGE.gate.long / 2, [BRIDGE.gate.long, 0.16, 0.08], { lean: side > 0 ? -BRIDGE.gate.lean : BRIDGE.gate.lean, side })), finish(new THREE.MeshStandardMaterial({ map: stripedPole(), roughness: 0.5 }), shared, 'gate-arm', { fragment: glow }), box());
  add([-2.7, 2.7].flatMap((lateral) => [spot(STATION.rampTo + 0.35, lateral, -3.6, [1.6, 1.1, 1.6])]), steel, box());
  const beacons = BRIDGE.posts.flatMap((station, i) => [-1, 1].map((side) => spot(station, side * (i === 0 ? BRIDGE.gate.lateral + 0.2 : RAMP.halfWidth - 0.1), (i === 0 ? 1.78 : courseHeight(Math.min(station, STATION.rampTo - 0.01), 0, 0) + 0.34), [0.24, 0.3, 0.24], { side })));
  add(beacons, new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...BRIDGE.beacon) }), new THREE.CylinderGeometry(0.5, 0.5, 1, 14), true);
  return {
    group, glowing,
    update(station, visible) {
      group.visible = visible;
      if (visible) for (const field of fields) field.update((tile) => nightPhase(station, tile.station, tile.delay));
    },
  };
}
