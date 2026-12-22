import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import type { Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { SIDE_FACES, takesLight, TOP_FACES } from './baked.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { coarseLocator, harbourLevel, harbourSite, insideHarbour, groundAt, inHeadland, LAND, layeredNoise, overWater, terraced, type Bearing } from './ground-plan.ts';
import { paintedTexture } from './signs.ts';

export const TOWN = {
  districts: [
    { x: [18, 560], z: [-480, -40], count: 2300, focus: [190, -215], reach: 330 },
    { x: [-700, -330], z: [150, 470], count: 850, focus: [-480, 300], reach: 260 },
    { x: [-430, -190], z: [300, 600], count: 620, focus: [-300, 400], reach: 230 },
  ],
  spacing: 7,
  width: [5.4, 9.5],
  depth: [5.6, 8.6],
  height: [4.4, 8.8],
  roof: [1.1, 1.9],
  clearRoad: 58,
  sunk: 5,
  windowMetres: 2.5,
  walls: [0xeed6c4, 0xe6bda8, 0xdba491, 0xf3e6d0, 0xeacba2, 0xd59a84, 0xecdcc6, 0xe2b2a0, 0xf4ebda, 0xdcb48e, 0xe9c6b6, 0xcf9c88],
  roofTint: 0xb0664c,
} as const;

export interface House {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  readonly roof: number;
  readonly paint: number;
  readonly seed: number;
}

const HOUSE_NIGHT = `if (uTurn > 0.0) {
  vec2 houseGrid = vMapUv * 4.0, houseCell = floor(houseGrid), houseIn = fract(houseGrid), houseSoft = max(fwidth(houseGrid), vec2(0.0001));
  float houseClear = 1.0 - smoothstep(0.35, 1.1, max(houseSoft.x, houseSoft.y));
  float housePane = smoothstep(0.34 - houseSoft.x, 0.35 + houseSoft.x, houseIn.x) * (1.0 - smoothstep(0.65 - houseSoft.x, 0.66 + houseSoft.x, houseIn.x)) * smoothstep(0.23 - houseSoft.y, 0.24 + houseSoft.y, houseIn.y) * (1.0 - smoothstep(0.76 - houseSoft.y, 0.77 + houseSoft.y, houseIn.y));
  float houseWho = shardHash(houseCell + floor(vMirage.y * 0.02) + 0.37), houseLit = step(0.5, houseWho);
  vec3 houseGlow = mix(vec3(1.0, 0.6, 0.27), vec3(1.0, 0.8, 0.56), fract(houseWho * 17.3)) * (0.45 + 0.9 * fract(houseWho * 41.7));
  totalEmissiveRadiance += (mix(vec3(0.075, 0.05, 0.027), houseGlow * houseLit * housePane, houseClear) + diffuseColor.rgb * vec3(0.05, 0.034, 0.02)) * uTurn;
}`;

export function houseAllowed(at: Bearing): boolean {
  if (overWater(at.station) > 0.02) return false;
  if (inHeadland(at.station)) return at.lateral > -84 && (at.lateral > 17 || at.lateral < -17);
  return at.lateral > (terraced(at.station) ? TOWN.clearRoad + 6 : TOWN.clearRoad);
}

export function planTown(track: Track): House[] {
  const random: Random = seededRandom(2024), locate = coarseLocator(track), site = harbourSite(track), houses: House[] = [];
  const taken = new Map<string, number[][]>();
  const free = (x: number, z: number): boolean => {
    const cx = Math.floor(x / TOWN.spacing), cz = Math.floor(z / TOWN.spacing);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const [px = 0, pz = 0] of taken.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(px - x, pz - z) < TOWN.spacing) return false;
    }
    return true;
  };
  for (const district of TOWN.districts) {
    let placed = 0;
    for (let attempt = 0; attempt < district.count * 14 && placed < district.count; attempt++) {
      const x = between(random, district.x[0], district.x[1]), z = between(random, district.z[0], district.z[1]);
      const away = Math.hypot(x - district.focus[0], z - district.focus[1]) / district.reach;
      if (random() > 1.25 - away || layeredNoise(x * 0.012, z * 0.012, 2) < 0.34 || !free(x, z)) continue;
      const at = locate(x, z);
      if (!houseAllowed(at) || insideHarbour(site(x, z))) continue;
      const y = Math.min(groundAt(at, x, z), harbourLevel(site(x, z)));
      if (y < LAND.seaLevel + 1.5 || y > 128) continue;
      const slopeX = groundAt(locate(x + 5, z), x + 5, z) - y, slopeZ = groundAt(locate(x, z + 5), x, z + 5) - y;
      const cell = `${Math.floor(x / TOWN.spacing)},${Math.floor(z / TOWN.spacing)}`;
      taken.set(cell, [...taken.get(cell) ?? [], [x, z]]);
      const centre = 1 - smoothstep(0.1, 0.9, away);
      houses.push({
        x, z, y: y - TOWN.sunk, yaw: Math.atan2(-slopeX, -slopeZ) + between(random, -0.24, 0.24) + (random() < 0.2 ? Math.PI / 2 : 0),
        width: between(random, ...TOWN.width), depth: between(random, ...TOWN.depth), height: between(random, ...TOWN.height) * (0.82 + 0.42 * centre) + TOWN.sunk,
        roof: between(random, ...TOWN.roof), paint: Math.floor(random() * TOWN.walls.length), seed: random(),
      });
      placed++;
    }
  }
  return houses;
}

function windowTexture(): THREE.CanvasTexture {
  const random = seededRandom(5);
  const texture = paintedTexture(512, 512, (context) => {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 400; i++) {
      context.fillStyle = `rgba(120,86,60,${(random() * 0.09).toFixed(3)})`;
      context.fillRect(random() * 512, random() * 512, 8 + random() * 60, 3 + random() * 40);
    }
    for (let row = 0; row < 4; row++) for (let column = 0; column < 4; column++) {
      const x = column * 128 + 44, y = row * 128 + 30, shut = random() < 0.24, door = random() < 0.12;
      const shutter = ['#4e6a50', '#5b4634', '#3f5f66', '#6b4a3a'][Math.floor(random() * 4)] ?? '#4e6a50';
      context.fillStyle = '#b9a18a';
      context.fillRect(x - 5, y - 6, 50, 80);
      context.fillStyle = shut ? shutter : '#2b2a2c';
      context.fillRect(x, y, 40, door ? 94 : 68);
      if (!shut) {
        context.fillStyle = shutter;
        context.fillRect(x - 22, y - 2, 19, 72);
        context.fillRect(x + 43, y - 2, 19, 72);
        context.fillStyle = 'rgba(180,205,220,.35)';
        context.fillRect(x + 4, y + 4, 14, 26);
      }
      context.fillStyle = 'rgba(60,40,28,.35)';
      context.fillRect(x - 7, y + 72, 54, 5);
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function roofGeometry(): THREE.BufferGeometry {
  const over = 0.57, inset = 0.3;
  const corners = [[-over, 0, -over], [over, 0, -over], [over, 0, over], [-over, 0, over], [0, 1, -inset], [0, 1, inset]];
  const faces = [[0, 4, 1], [2, 5, 3], [1, 4, 5], [1, 5, 2], [3, 5, 4], [3, 4, 0]];
  const positions = faces.flatMap((face) => face.flatMap((corner) => corners[corner] ?? []));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function buildTown(track: Track, shared: MirageUniforms): THREE.Group {
  const group = new THREE.Group(), houses = planTown(track);
  const walls = new THREE.BoxGeometry(1, 1, 1), places = new Float32Array(houses.length * 4);
  houses.forEach((house, i) => places.set([Math.floor(house.seed * 9) * 0.25, Math.floor(house.seed * 31) * 0.25, Math.max(1, Math.round(house.width / TOWN.windowMetres)) / 4, house.height / TOWN.windowMetres / 4], i * 4));
  walls.setAttribute('aPlace', new THREE.InstancedBufferAttribute(places, 4));
  const body = takesLight(new THREE.InstancedMesh(walls, finish(new THREE.MeshStandardMaterial({ map: windowTexture(), roughness: 0.95 }), shared, 'house', { plates: true, fragment: HOUSE_NIGHT, baked: true }), houses.length), { key: 'house', faces: SIDE_FACES });
  const top = takesLight(new THREE.InstancedMesh(roofGeometry(), finish(new THREE.MeshStandardMaterial({ color: TOWN.roofTint, roughness: 1 }), shared, 'roof', { baked: true }), houses.length), { key: 'roof', faces: TOP_FACES });
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), colour = new THREE.Color();
  houses.forEach((house, i) => {
    rotation.setFromAxisAngle(up, house.yaw);
    body.setMatrixAt(i, matrix.compose(position.set(house.x, house.y + house.height / 2, house.z), rotation, scale.set(house.width, house.height, house.depth)));
    top.setMatrixAt(i, matrix.compose(position.set(house.x, house.y + house.height, house.z), rotation, scale.set(house.width, house.roof, house.depth)));
    body.setColorAt(i, colour.setHex(TOWN.walls[house.paint] ?? 0xffffff).multiplyScalar(0.86 + house.seed * 0.22));
    top.setColorAt(i, colour.setScalar(0.72 + ((house.seed * 7.7) % 1) * 0.55));
  });
  for (const mesh of [body, top]) {
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
