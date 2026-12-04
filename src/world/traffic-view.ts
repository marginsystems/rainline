import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { baseOf, poseAt, vec, type Pose } from '../../sim/body.ts';
import { frameAlong, type Track, type TrackFrame } from '../../sim/track.ts';
import { TRAFFIC, type Traffic, type VehicleKind } from '../../sim/traffic.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { contactShadowTexture, headlightBeamTexture, radialGlowTexture } from './textures.ts';

export const TRAFFIC_LOOK = {
  directory: 'models/traffic',
  models: {
    car: ['sedan', 'wagon', 'hatch', 'pickup', 'taxi', 'police'],
    van: ['van', 'ambulance'],
    truck: ['truck'],
    bus: ['bus'],
  },
  bodyMaterial: 'Body',
  busPaintMaterial: 'Paint',
  glassMaterial: 'Glass',
  tyreMaterial: 'Tyre',
  trimMaterial: 'Trim',
  interiorMaterial: 'Interior',
  lampsMaterial: 'Lamps',
  unshadowed: ['Glass', 'Interior'],
  paints: [
    0xdadcd8, 0xa8aeb5, 0x4b515a, 0x181b20, 0x1b3358, 0x264b6e,
    0x203c32, 0x7b181c, 0xa48d68, 0x5c6d7e, 0x7a482c, 0x353942,
  ],
  paintMetalness: 0.28,
  paintRoughness: 0.26,
  tyreMetalness: 0.04,
  tyreRoughness: 0.88,
  trimMetalness: 0.14,
  trimRoughness: 0.56,
  interiorRoughness: 0.92,
  lampsMetalness: 0.08,
  lampsRoughness: 0.14,
  glassColour: 0x0b1218,
  glassMetalness: 0.12,
  glassOpacity: 0.62,
  glassRoughness: 0.08,
  environmentIntensity: 1.75,
  shadowHeight: 0.004,
  shadowScaleWidth: 1.24,
  shadowScaleLength: 1.12,
  shadowOpacity: 0.84,
  beamHeight: 0.005,
  beamWidth: 5.4,
  beamLength: 14,
  beamOpacity: 0.26,
  beamColour: [1, 0.93, 0.82],
  headLampColour: [2.5, 2.35, 2.0],
  headLampSize: 0.52,
  tailIdleColour: [1.5, 0.04, 0.015],
  tailBrakeColour: [4.2, 0.14, 0.03],
  tailIdleSize: 0.44,
  tailBrakeSize: 0.66,
  strobeHz: 6.5,
  strobeSize: 0.72,
  strobeRed: [4.4, 0.16, 0.12],
  strobeBlue: [0.18, 0.72, 4.6],
  strobeWhite: [3.6, 3.8, 4.2],
  lampEdgeShare: 0.68,
  lampHeightCar: 0.66,
  lampHeightTall: 0.92,
  brakeDivePitch: 0.024,
  steerRollFactor: 0.16,
} as const;

export interface TrafficView {
  readonly group: THREE.Group;
  readonly glass: readonly THREE.Object3D[];
  readonly overlays: readonly THREE.Object3D[];
  update(traffic: Traffic, track: Track, alpha: number, seconds?: number): void;
}

type StrobeKind = 'none' | 'police' | 'ambulance';

interface VehicleModel {
  readonly name: string;
  readonly strobe: StrobeKind;
  readonly halfWidth: number;
  readonly height: number;
  readonly frontZ: number;
  readonly rearZ: number;
  readonly lampY: number;
  readonly parts: THREE.InstancedMesh[];
  painted: THREE.InstancedMesh | null;
  count: number;
}

function partsByMaterial(scene: THREE.Object3D): { merged: Map<THREE.Material, THREE.BufferGeometry>; bounds: THREE.Box3 } {
  scene.updateMatrixWorld(true);
  const pieces = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const bounds = new THREE.Box3();
  scene.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const material: THREE.Material | undefined = Array.isArray(child.material) ? child.material[0] : child.material;
    if (!material) return;
    const piece: THREE.BufferGeometry = child.geometry.clone().applyMatrix4(child.matrixWorld);
    piece.computeBoundingBox();
    if (piece.boundingBox) bounds.union(piece.boundingBox);
    const list = pieces.get(material) ?? [];
    list.push(piece);
    pieces.set(material, list);
  });
  const merged = new Map<THREE.Material, THREE.BufferGeometry>();
  for (const [material, list] of pieces) merged.set(material, list.length === 1 && list[0] ? list[0] : mergeGeometries(list));
  return { merged, bounds };
}

function tuneMaterial(material: THREE.MeshStandardMaterial): boolean {
  material.envMapIntensity = TRAFFIC_LOOK.environmentIntensity;
  if (material.name === TRAFFIC_LOOK.glassMaterial) {
    material.map = null;
    material.color.set(TRAFFIC_LOOK.glassColour);
    material.metalness = TRAFFIC_LOOK.glassMetalness;
    material.transparent = true;
    material.opacity = TRAFFIC_LOOK.glassOpacity;
    material.roughness = TRAFFIC_LOOK.glassRoughness;
    material.depthWrite = false;
    return false;
  }
  if (material.name === TRAFFIC_LOOK.tyreMaterial) {
    material.metalness = TRAFFIC_LOOK.tyreMetalness;
    material.roughness = TRAFFIC_LOOK.tyreRoughness;
    return false;
  }
  if (material.name === TRAFFIC_LOOK.trimMaterial) {
    material.metalness = TRAFFIC_LOOK.trimMetalness;
    material.roughness = TRAFFIC_LOOK.trimRoughness;
    return false;
  }
  if (material.name === TRAFFIC_LOOK.interiorMaterial) {
    material.metalness = 0;
    material.roughness = TRAFFIC_LOOK.interiorRoughness;
    return false;
  }
  if (material.name === TRAFFIC_LOOK.lampsMaterial) {
    material.metalness = TRAFFIC_LOOK.lampsMetalness;
    material.roughness = TRAFFIC_LOOK.lampsRoughness;
    return false;
  }
  if (material.name === TRAFFIC_LOOK.bodyMaterial) {
    material.metalness = TRAFFIC_LOOK.paintMetalness;
    material.roughness = TRAFFIC_LOOK.paintRoughness;
    if (!material.map) {
      material.color.set(0xffffff);
      return true;
    }
    return false;
  }
  if (material.name === TRAFFIC_LOOK.busPaintMaterial) {
    material.metalness = TRAFFIC_LOOK.paintMetalness * 0.8;
    material.roughness = Math.max(material.roughness, 0.34);
    return false;
  }
  material.metalness = Math.min(material.metalness, 0.35);
  material.roughness = Math.max(material.roughness, 0.45);
  return false;
}

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material): { mesh: THREE.InstancedMesh; painted: boolean } {
  const mesh = new THREE.InstancedMesh(geometry, material, TRAFFIC.count);
  const painted = material instanceof THREE.MeshStandardMaterial ? tuneMaterial(material) : false;
  const shadowed = !TRAFFIC_LOOK.unshadowed.some((name) => name === material.name);
  mesh.castShadow = shadowed;
  mesh.receiveShadow = shadowed;
  mesh.frustumCulled = false;
  mesh.count = 0;
  return { mesh, painted };
}

function strobeFor(name: string): StrobeKind {
  if (name === 'police') return 'police';
  if (name === 'ambulance') return 'ambulance';
  return 'none';
}

export async function loadTrafficView(): Promise<TrafficView> {
  const group = new THREE.Group();
  const loader = new GLTFLoader();
  const kinds: VehicleKind[] = ['car', 'van', 'truck', 'bus'];
  const looks = new Map<VehicleKind, VehicleModel[]>();
  const glass: THREE.Object3D[] = [];
  const overlays: THREE.Object3D[] = [];
  const files = await Promise.all(kinds.map((kind) => Promise.all(TRAFFIC_LOOK.models[kind].map((name) => loader.loadAsync(`${TRAFFIC_LOOK.directory}/${name}.glb`).then((gltf) => ({ name, gltf }))))));
  for (const [at, kind] of kinds.entries()) {
    const loaded = files[at] ?? [];
    looks.set(kind, loaded.map(({ name, gltf }) => {
      const { merged, bounds } = partsByMaterial(gltf.scene);
      const halfWidth = Math.max(0.75, (bounds.max.x - bounds.min.x) / 2);
      const height = Math.max(1.2, bounds.max.y - bounds.min.y);
      const frontZ = Math.max(1.5, bounds.max.z);
      const rearZ = Math.min(-1.5, bounds.min.z);
      const lampY = kind === 'truck' || kind === 'bus' ? TRAFFIC_LOOK.lampHeightTall : TRAFFIC_LOOK.lampHeightCar;
      const model: VehicleModel = { name, strobe: strobeFor(name), halfWidth, height, frontZ, rearZ, lampY, parts: [], painted: null, count: 0 };
      for (const [material, geometry] of merged) {
        const { mesh, painted } = instanced(geometry, material);
        if (painted) model.painted = mesh;
        if (material.name === TRAFFIC_LOOK.glassMaterial) glass.push(mesh);
        model.parts.push(mesh);
        group.add(mesh);
      }
      return model;
    }));
  }

  const maxLights = TRAFFIC.count * 2;
  const shadowMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, opacity: TRAFFIC_LOOK.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    TRAFFIC.count,
  );
  const beamMesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(TRAFFIC_LOOK.beamWidth, TRAFFIC_LOOK.beamLength).rotateX(-Math.PI / 2).rotateY(Math.PI),
    new THREE.MeshBasicMaterial({ map: headlightBeamTexture(), color: new THREE.Color().setRGB(...TRAFFIC_LOOK.beamColour), transparent: true, opacity: TRAFFIC_LOOK.beamOpacity, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }),
    TRAFFIC.count,
  );
  const glowMap = radialGlowTexture();
  const lampGeometry = new THREE.PlaneGeometry(1, 1);
  const headLampMesh = new THREE.InstancedMesh(
    lampGeometry,
    new THREE.MeshBasicMaterial({ map: glowMap, color: new THREE.Color().setRGB(...TRAFFIC_LOOK.headLampColour), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    maxLights,
  );
  const tailLampMesh = new THREE.InstancedMesh(
    lampGeometry,
    new THREE.MeshBasicMaterial({ map: glowMap, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    maxLights,
  );
  const strobeMesh = new THREE.InstancedMesh(
    lampGeometry,
    new THREE.MeshBasicMaterial({ map: glowMap, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    maxLights,
  );
  for (const overlay of [shadowMesh, beamMesh, headLampMesh, tailLampMesh, strobeMesh]) {
    overlay.frustumCulled = false;
    overlay.count = 0;
    group.add(overlay);
    overlays.push(overlay);
  }
  shadowMesh.layers.set(UNREFLECTED_LAYER);
  beamMesh.layers.set(UNREFLECTED_LAYER);

  const paints = TRAFFIC_LOOK.paints.map((colour) => new THREE.Color(colour));
  const tailIdle = new THREE.Color().setRGB(...TRAFFIC_LOOK.tailIdleColour);
  const tailBrake = new THREE.Color().setRGB(...TRAFFIC_LOOK.tailBrakeColour);
  const strobeRed = new THREE.Color().setRGB(...TRAFFIC_LOOK.strobeRed);
  const strobeBlue = new THREE.Color().setRGB(...TRAFFIC_LOOK.strobeBlue);
  const strobeWhite = new THREE.Color().setRGB(...TRAFFIC_LOOK.strobeWhite);
  const matrix = new THREE.Matrix4(), auxMatrix = new THREE.Matrix4();
  const position = new THREE.Vector3(), localPoint = new THREE.Vector3(), auxScale = new THREE.Vector3(1, 1, 1);
  const rotation = new THREE.Quaternion(), tilt = new THREE.Quaternion(), flip = new THREE.Quaternion(), steerQuat = new THREE.Quaternion(), bodySuspension = new THREE.Quaternion();
  const suspensionEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const scale = new THREE.Vector3(1, 1, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const flipY = new THREE.Quaternion().setFromAxisAngle(up, Math.PI);
  const pose: Pose = { position: vec(0, 0, 0), rotation: { x: 0, y: 0, z: 0, w: 1 } };
  const frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };

  return {
    group,
    glass,
    overlays,
    update(traffic, track, alpha, seconds = 0) {
      for (const models of looks.values()) for (const model of models) model.count = 0;
      let shadowCount = 0, beamCount = 0, headCount = 0, tailCount = 0, strobeCount = 0;

      for (const vehicle of traffic.vehicles) {
        const models = looks.get(vehicle.kind) ?? [];
        const model = models[vehicle.palette % (models.length || 1)];
        if (!model) continue;
        poseAt(vehicle.body, alpha, pose);
        const base = baseOf(pose, vehicle.body.half);
        frameAlong(track, base.z, frame);
        position.set(frame.x + frame.nx * base.x, base.y, frame.z + frame.nz * base.x);
        const trackYaw = Math.atan2(frame.tx, frame.tz);
        rotation.setFromAxisAngle(up, trackYaw);
        if (vehicle.flying) {
          rotation.multiply(tilt.set(pose.rotation.x, pose.rotation.y, pose.rotation.z, pose.rotation.w));
          if (vehicle.direction < 0) rotation.multiply(flipY);
        } else {
          if (vehicle.direction < 0) rotation.multiply(flipY);
          if (Math.abs(vehicle.steerYaw) > 0.001) {
            steerQuat.setFromAxisAngle(up, vehicle.steerYaw * vehicle.direction);
            rotation.multiply(steerQuat);
          }
          const pitch = vehicle.braking ? TRAFFIC_LOOK.brakeDivePitch : 0;
          const roll = -vehicle.steerYaw * vehicle.direction * TRAFFIC_LOOK.steerRollFactor;
          if (pitch !== 0 || Math.abs(roll) > 0.001) {
            suspensionEuler.set(pitch, 0, roll);
            bodySuspension.setFromEuler(suspensionEuler);
            rotation.multiply(bodySuspension);
          }
        }
        matrix.compose(position, rotation, scale);
        for (const part of model.parts) part.setMatrixAt(model.count, matrix);
        const paint = paints[Math.floor(vehicle.palette / models.length) % paints.length];
        if (model.painted && paint) model.painted.setColorAt(model.count, paint);
        model.count += 1;

        if (vehicle.flying) continue;

        if (shadowCount < TRAFFIC.count) {
          auxScale.set(model.halfWidth * 2 * TRAFFIC_LOOK.shadowScaleWidth, 1, (model.frontZ - model.rearZ) * TRAFFIC_LOOK.shadowScaleLength);
          localPoint.set(position.x, TRAFFIC_LOOK.shadowHeight, position.z);
          auxMatrix.compose(localPoint, rotation, auxScale);
          shadowMesh.setMatrixAt(shadowCount, auxMatrix);
          shadowCount += 1;
        }
        if (beamCount < TRAFFIC.count) {
          localPoint.set(0, TRAFFIC_LOOK.beamHeight, model.frontZ + TRAFFIC_LOOK.beamLength / 2).applyQuaternion(rotation).add(position);
          localPoint.y = TRAFFIC_LOOK.beamHeight;
          auxScale.set(1, 1, 1);
          auxMatrix.compose(localPoint, rotation, auxScale);
          beamMesh.setMatrixAt(beamCount, auxMatrix);
          beamCount += 1;
        }

        const lampX = model.halfWidth * TRAFFIC_LOOK.lampEdgeShare;
        for (const side of [-1, 1]) {
          if (headCount < maxLights) {
            localPoint.set(side * lampX, model.lampY, model.frontZ + 0.05).applyQuaternion(rotation).add(position);
            auxScale.set(TRAFFIC_LOOK.headLampSize, TRAFFIC_LOOK.headLampSize * 0.72, 1);
            auxMatrix.compose(localPoint, rotation, auxScale);
            headLampMesh.setMatrixAt(headCount, auxMatrix);
            headCount += 1;
          }
          if (tailCount < maxLights) {
            localPoint.set(side * lampX, model.lampY + 0.04, model.rearZ - 0.05).applyQuaternion(rotation).add(position);
            const size = vehicle.braking ? TRAFFIC_LOOK.tailBrakeSize : TRAFFIC_LOOK.tailIdleSize;
            auxScale.set(size, size * 0.7, 1);
            flip.copy(rotation).multiply(flipY);
            auxMatrix.compose(localPoint, flip, auxScale);
            tailLampMesh.setMatrixAt(tailCount, auxMatrix);
            tailLampMesh.setColorAt(tailCount, vehicle.braking ? tailBrake : tailIdle);
            tailCount += 1;
          }
        }

        if (model.strobe !== 'none' && strobeCount + 1 < maxLights) {
          const flash = Math.floor(seconds * TRAFFIC_LOOK.strobeHz + vehicle.palette * 0.37) % 2 === 0;
          const leftColour = flash ? strobeRed : model.strobe === 'police' ? strobeBlue : strobeWhite;
          const rightColour = flash ? (model.strobe === 'police' ? strobeBlue : strobeWhite) : strobeRed;
          const barY = model.height + 0.04;
          const barZ = model.strobe === 'ambulance' ? model.frontZ * 0.32 : 0.08;
          for (const [side, colour] of [[-0.42, leftColour], [0.42, rightColour]] as const) {
            localPoint.set(side, barY, barZ).applyQuaternion(rotation).add(position);
            auxScale.set(TRAFFIC_LOOK.strobeSize, TRAFFIC_LOOK.strobeSize * 0.78, 1);
            auxMatrix.compose(localPoint, rotation, auxScale);
            strobeMesh.setMatrixAt(strobeCount, auxMatrix);
            strobeMesh.setColorAt(strobeCount, colour);
            strobeCount += 1;
          }
        }
      }

      for (const models of looks.values()) {
        for (const model of models) {
          for (const part of model.parts) {
            part.count = model.count;
            part.instanceMatrix.needsUpdate = true;
          }
          if (model.painted?.instanceColor) model.painted.instanceColor.needsUpdate = true;
        }
      }
      shadowMesh.count = shadowCount;
      shadowMesh.instanceMatrix.needsUpdate = true;
      beamMesh.count = beamCount;
      beamMesh.instanceMatrix.needsUpdate = true;
      headLampMesh.count = headCount;
      headLampMesh.instanceMatrix.needsUpdate = true;
      tailLampMesh.count = tailCount;
      tailLampMesh.instanceMatrix.needsUpdate = true;
      if (tailLampMesh.instanceColor) tailLampMesh.instanceColor.needsUpdate = true;
      strobeMesh.count = strobeCount;
      strobeMesh.instanceMatrix.needsUpdate = true;
      if (strobeMesh.instanceColor) strobeMesh.instanceColor.needsUpdate = true;
    },
  };
}
