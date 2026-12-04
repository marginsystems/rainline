import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { contactShadowTexture, radialGlowTexture } from '../textures.ts';

export const FLEET_LOOK = {
  environmentIntensity: 1.8,
  paintMaterials: ['Paint', 'Body'],
  glassMaterial: 'Glass',
  roughnessFloor: 0.24,
  shadowOpacity: 0.8,
  shadowScale: [1.25, 1.12],
  shadowLift: 0.006,
  minHalfWidth: 0.8,
  minFrontReach: 1.6,
  minRearReach: -1.6,
  dimShade: 0.35,
  dimLampSize: 0.01,
  strobeRed: [4.4, 0.16, 0.12],
  strobeBlue: [0.18, 0.72, 4.6],
  glowSize: 0.4,
  haloSize: 1.7,
  haloGain: 0.09,
  haloSpread: 0.3,
  barSize: [1.2, 0.1, 0.28],
  barColour: 0x0b0d11,
  barRoughness: 0.45,
  barMetalness: 0.35,
  barSink: 0.012,
  barZShift: 0,
  lensSize: [0.27, 0.125, 0.24],
  lensCentres: [0.15, 0.44],
  lensLift: 0.005,
  lensRed: [3.4, 0.12, 0.1],
  lensBlue: [0.14, 0.55, 3.6],
  lensDarkRed: [0.2, 0.012, 0.012],
  lensDarkBlue: [0.012, 0.03, 0.22],
  roofBand: 0.05,
  roofFallbackShare: 0.9,
  flashCycle: 1,
  flashCount: 4,
  flashOn: 0.05,
  flashGap: 0.04,
  flashFade: 0.3,
  flashOffsetStep: 0.137,
  tailColour: [1.6, 0.05, 0.02],
  tailSize: 0.42,
  headColour: [2.4, 2.25, 1.9],
  headSize: 0.48,
  lampHeight: 0.68,
  lampEdgeShare: 0.68,
} as const;

export function lightbarPhase(seconds: number, offset: number): number {
  const { flashCycle, flashCount, flashOn, flashGap, flashFade } = FLEET_LOOK;
  const t = (((seconds + offset) % flashCycle) + flashCycle) % flashCycle;
  const half = flashCycle / 2;
  const red = t < half;
  const inside = red ? t : t - half;
  const slot = flashOn + flashGap;
  const index = Math.floor(inside / slot);
  const into = inside - index * slot;
  if (index >= flashCount || into >= flashOn) return 0;
  const intensity = 1 - flashFade * (into / flashOn);
  return red ? intensity : -intensity;
}

const SIDES: readonly number[] = [-1, 1];

export interface FleetCar {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly paint: number | null;
  readonly strobe: boolean;
  readonly dim: boolean;
}

export interface FleetView {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Object3D[];
  readonly glass: readonly THREE.Object3D[];
  update(cars: readonly FleetCar[], seconds: number, camera: THREE.Camera): void;
}

interface Part {
  readonly mesh: THREE.InstancedMesh;
  readonly painted: boolean;
}

export async function loadFleetView(url: string, capacity: number): Promise<FleetView> {
  const gltf = await new GLTFLoader().loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  const pieces = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const bounds = new THREE.Box3();
  const paintPieces: THREE.BufferGeometry[] = [];
  gltf.scene.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const material: THREE.Material | undefined = Array.isArray(child.material) ? child.material[0] : child.material;
    if (!material) return;
    const piece: THREE.BufferGeometry = child.geometry.clone().applyMatrix4(child.matrixWorld);
    for (const name of Object.keys(piece.attributes)) if (!['position', 'normal', 'uv'].includes(name)) piece.deleteAttribute(name);
    piece.computeBoundingBox();
    if (FLEET_LOOK.paintMaterials.some((name) => name === material.name)) paintPieces.push(piece);
    if (piece.boundingBox) bounds.union(piece.boundingBox);
    const list = pieces.get(material) ?? [];
    list.push(piece);
    pieces.set(material, list);
  });
  const group = new THREE.Group();
  const glass: THREE.Object3D[] = [];
  const parts: Part[] = [];
  for (const [material, list] of pieces) {
    const geometry = list.length === 1 && list[0] ? list[0] : mergeGeometries(list);
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    const painted = FLEET_LOOK.paintMaterials.some((name) => name === material.name) && material instanceof THREE.MeshStandardMaterial && !material.map;
    if (material instanceof THREE.MeshStandardMaterial) {
      material.envMapIntensity = FLEET_LOOK.environmentIntensity;
      material.roughness = Math.max(material.roughness, FLEET_LOOK.roughnessFloor);
      if (painted) material.color.set(0xffffff);
    }
    const isGlass = material.name === FLEET_LOOK.glassMaterial;
    if (isGlass) glass.push(mesh);
    mesh.castShadow = !isGlass;
    mesh.receiveShadow = !isGlass;
    mesh.frustumCulled = false;
    mesh.count = 0;
    group.add(mesh);
    parts.push({ mesh, painted });
  }
  const halfWidth = Math.max(FLEET_LOOK.minHalfWidth, (bounds.max.x - bounds.min.x) / 2), front = Math.max(FLEET_LOOK.minFrontReach, bounds.max.z), rear = Math.min(FLEET_LOOK.minRearReach, bounds.min.z);
  let roofTop = bounds.max.y * FLEET_LOOK.roofFallbackShare;
  if (paintPieces.length > 0) {
    roofTop = -Infinity;
    for (const piece of paintPieces) {
      const attribute = piece.getAttribute('position');
      for (let k = 0; k < attribute.count; k++) roofTop = Math.max(roofTop, attribute.getY(k));
    }
  }
  let roofMin = Infinity, roofMax = -Infinity;
  for (const piece of paintPieces) {
    const attribute = piece.getAttribute('position');
    for (let k = 0; k < attribute.count; k++) {
      if (attribute.getY(k) < roofTop - FLEET_LOOK.roofBand) continue;
      roofMin = Math.min(roofMin, attribute.getZ(k));
      roofMax = Math.max(roofMax, attribute.getZ(k));
    }
  }
  const roofMid = roofMin <= roofMax ? (roofMin + roofMax) / 2 : 0;
  const barZ = roofMid + FLEET_LOOK.barZShift;
  const [barWidth, barHeight, barDepth] = FLEET_LOOK.barSize;
  const [lensWidth, lensHeight, lensDepth] = FLEET_LOOK.lensSize;
  const barY = roofTop + barHeight / 2 - FLEET_LOOK.barSink;
  const lensY = barY + FLEET_LOOK.lensLift;
  const lensSlots = FLEET_LOOK.lensCentres.length * 2;
  const bar = new THREE.InstancedMesh(
    new THREE.BoxGeometry(barWidth, barHeight, barDepth),
    new THREE.MeshStandardMaterial({ color: FLEET_LOOK.barColour, roughness: FLEET_LOOK.barRoughness, metalness: FLEET_LOOK.barMetalness }),
    capacity,
  );
  bar.castShadow = true;
  bar.frustumCulled = false;
  bar.count = 0;
  const lenses = new THREE.InstancedMesh(new THREE.BoxGeometry(lensWidth, lensHeight, lensDepth), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), capacity * lensSlots);
  lenses.frustumCulled = false;
  lenses.count = 0;
  group.add(bar);
  const glowMap = radialGlowTexture();
  const plane = new THREE.PlaneGeometry(1, 1);
  const glow = (lights: number): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ map: glowMap, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), lights);
    mesh.frustumCulled = false;
    mesh.count = 0;
    return mesh;
  };
  const strobes = glow(capacity * lensSlots), halos = glow(capacity), heads = glow(capacity * 2), tails = glow(capacity * 2);
  const shadows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, opacity: FLEET_LOOK.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    capacity,
  );
  shadows.frustumCulled = false;
  shadows.count = 0;
  shadows.layers.set(UNREFLECTED_LAYER);
  group.add(lenses, strobes, halos, heads, tails, shadows);

  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3(1, 1, 1);
  const euler = new THREE.Euler(0, 0, 0, 'YXZ'), local = new THREE.Vector3(), colour = new THREE.Color(), faceCamera = new THREE.Quaternion();
  const red = new THREE.Color().setRGB(...FLEET_LOOK.strobeRed), blue = new THREE.Color().setRGB(...FLEET_LOOK.strobeBlue);
  const head = new THREE.Color().setRGB(...FLEET_LOOK.headColour), tail = new THREE.Color().setRGB(...FLEET_LOOK.tailColour);
  const lensRed = new THREE.Color().setRGB(...FLEET_LOOK.lensRed), lensBlue = new THREE.Color().setRGB(...FLEET_LOOK.lensBlue);
  const darkRed = new THREE.Color().setRGB(...FLEET_LOOK.lensDarkRed), darkBlue = new THREE.Color().setRGB(...FLEET_LOOK.lensDarkBlue);
  const glowColour = new THREE.Color(), origin = new THREE.Vector3(), barMatrix = new THREE.Matrix4(), lensMatrix = new THREE.Matrix4();
  const flat = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), yawOnly = new THREE.Quaternion(), shadowMatrix = new THREE.Matrix4();

  const light = (mesh: THREE.InstancedMesh, at: number, size: number, tint: THREE.Color): void => {
    mesh.setMatrixAt(at, matrix.compose(local, faceCamera, scale.setScalar(size)));
    mesh.setColorAt(at, tint);
  };

  const toWorld = (x: number, y: number, z: number): void => {
    local.set(x, y, z).applyQuaternion(rotation).add(origin);
  };

  return {
    group,
    overlays: [lenses, strobes, halos, heads, tails, shadows],
    glass,
    update(cars, seconds, camera) {
      const shown = Math.min(cars.length, capacity);
      faceCamera.copy(camera.quaternion);
      let strobeCount = 0, haloCount = 0;
      for (let i = 0; i < shown; i++) {
        const car = cars[i];
        if (!car) continue;
        rotation.setFromEuler(euler.set(car.pitch, car.yaw, 0));
        matrix.compose(position.set(car.x, car.y, car.z), rotation, flat);
        for (const part of parts) {
          part.mesh.setMatrixAt(i, matrix);
          if (part.painted) part.mesh.setColorAt(i, colour.setHex(car.paint ?? 0xffffff).multiplyScalar(car.dim ? FLEET_LOOK.dimShade : 1));
        }
        shadows.setMatrixAt(i, shadowMatrix.compose(position.set(car.x, car.y + FLEET_LOOK.shadowLift, car.z), yawOnly.setFromAxisAngle(up, car.yaw), scale.set(halfWidth * 2 * FLEET_LOOK.shadowScale[0], 1, (front - rear) * FLEET_LOOK.shadowScale[1])));
        origin.set(car.x, car.y, car.z);
        for (const side of SIDES) {
          toWorld(side * halfWidth * FLEET_LOOK.lampEdgeShare, FLEET_LOOK.lampHeight, front);
          light(heads, i * 2 + (side > 0 ? 1 : 0), car.dim ? FLEET_LOOK.dimLampSize : FLEET_LOOK.headSize, head);
          toWorld(side * halfWidth * FLEET_LOOK.lampEdgeShare, FLEET_LOOK.lampHeight, rear);
          light(tails, i * 2 + (side > 0 ? 1 : 0), car.dim ? FLEET_LOOK.dimLampSize : FLEET_LOOK.tailSize, tail);
        }
        toWorld(0, barY, barZ);
        bar.setMatrixAt(i, barMatrix.compose(local, rotation, flat));
        const phase = car.strobe && !car.dim ? lightbarPhase(seconds, i * FLEET_LOOK.flashOffsetStep) : 0;
        const dark = car.dim ? FLEET_LOOK.dimShade : 1;
        for (const side of SIDES) {
          const redSide = side > 0;
          const lit = redSide ? phase > 0 : phase < 0;
          const level = lit ? Math.abs(phase) : 0;
          for (let k = 0; k < FLEET_LOOK.lensCentres.length; k++) {
            const centre = FLEET_LOOK.lensCentres[k] ?? 0;
            const slot = i * lensSlots + (redSide ? 0 : FLEET_LOOK.lensCentres.length) + k;
            toWorld(side * centre, lensY, barZ);
            lenses.setMatrixAt(slot, lensMatrix.compose(local, rotation, flat));
            if (lit) lenses.setColorAt(slot, colour.copy(redSide ? lensRed : lensBlue).multiplyScalar(level));
            else lenses.setColorAt(slot, colour.copy(redSide ? darkRed : darkBlue).multiplyScalar(dark));
            if (!lit) continue;
            toWorld(side * centre, lensY + lensHeight / 2, barZ);
            light(strobes, strobeCount++, FLEET_LOOK.glowSize, glowColour.copy(redSide ? red : blue).multiplyScalar(level));
          }
          if (!lit) continue;
          toWorld(side * FLEET_LOOK.haloSpread, lensY + lensHeight, barZ);
          light(halos, haloCount++, FLEET_LOOK.haloSize, glowColour.copy(redSide ? red : blue).multiplyScalar(level * FLEET_LOOK.haloGain));
        }
      }
      for (const part of parts) {
        part.mesh.count = shown;
        part.mesh.instanceMatrix.needsUpdate = true;
        if (part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
      }
      for (const mesh of [heads, tails]) {
        mesh.count = shown * 2;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      bar.count = shown;
      bar.instanceMatrix.needsUpdate = true;
      lenses.count = shown * lensSlots;
      lenses.instanceMatrix.needsUpdate = true;
      if (lenses.instanceColor) lenses.instanceColor.needsUpdate = true;
      strobes.count = strobeCount;
      halos.count = haloCount;
      for (const mesh of [strobes, halos]) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      shadows.count = shown;
      shadows.instanceMatrix.needsUpdate = true;
    },
  };
}
