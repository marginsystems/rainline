import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { sampleAt, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { hillHeight, shoreHeight, stations, type Span } from './plan.ts';
import { beside, boxes, type BoxPlacement } from './ribbon.ts';

const ROADSIDE = {
  rockUrl: 'models/coast-rocks.glb',
  rockSpacing: 14,
  rockCluster: [2, 5],
  rockOffset: [2, 8],
  rockSize: [0.45, 2.35],
  rockTilt: 0.24,
  rockSinkShare: 0.19,
  rockRefresh: 7,
  rockViewPadding: 24,
  rockMinView: 62,
  rockInstancesPerMesh: 32,
  markerEvery: 32,
  markerFrom: 7,
  markerBeyondWall: 0.42,
  markerSize: [0.112, 1.03, 0.065],
  markerColour: 0xacaea4,
  markerBandDepth: 0.075,
  markerBandHeight: 0.29,
  markerBandColour: 0x353633,
  markerLensSize: [0.086, 0.083, 0.103],
  markerLensColour: 0xc3b78d,
} as const;

interface RockPlacement {
  readonly x: number;
  readonly z: number;
  readonly matrix: THREE.Matrix4;
}

interface RockBatch {
  readonly mesh: THREE.InstancedMesh;
  readonly placements: readonly RockPlacement[];
}

export interface CoastRocks {
  readonly group: THREE.Group;
  update(x: number, z: number, detailMetres: number): void;
}

function rockPlacements(track: Track, coast: Span): RockPlacement[] {
  const random = seededRandom(217);
  const positions: RockPlacement[] = [];
  const position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
  const angles = new THREE.Euler();
  for (const index of stations(track, coast, ROADSIDE.rockSpacing, ROADSIDE.rockSpacing / 2)) {
    const side = random() < 0.24 ? -1 : 1;
    const count = Math.floor(between(random, ...ROADSIDE.rockCluster));
    const grade = side > 0 ? hillHeight : shoreHeight;
    for (let i = 0; i < count; i++) {
      const sample = sampleAt(track, index + i);
      const outside = between(random, ...ROADSIDE.rockOffset);
      const lateral = side * (track.wallOffset + outside);
      const x = sample.x + sample.nx * lateral, z = sample.z + sample.nz * lateral;
      const size = between(random, ...ROADSIDE.rockSize);
      rotation.setFromEuler(angles.set(between(random, -ROADSIDE.rockTilt, ROADSIDE.rockTilt), random() * Math.PI * 2, between(random, -ROADSIDE.rockTilt, ROADSIDE.rockTilt)));
      position.set(x, grade(outside) - size * ROADSIDE.rockSinkShare, z);
      positions.push({ x, z, matrix: new THREE.Matrix4().compose(position, rotation, scale.setScalar(size)) });
    }
  }
  return positions;
}

export function buildCoastRocks(track: Track, coast: Span): CoastRocks {
  const group = new THREE.Group();
  const placements = rockPlacements(track, coast);
  const batches: RockBatch[] = [];
  let lastX = Infinity, lastZ = Infinity, lastRange = -1;

  function update(x: number, z: number, detailMetres: number): void {
    if (batches.length === 0) return;
    const range = Math.max(ROADSIDE.rockMinView, detailMetres + ROADSIDE.rockViewPadding);
    if (range === lastRange && (x - lastX) ** 2 + (z - lastZ) ** 2 < ROADSIDE.rockRefresh ** 2) return;
    lastX = x;
    lastZ = z;
    lastRange = range;
    for (const { mesh, placements: mine } of batches) {
      mesh.count = 0;
      for (const rock of mine) {
        if ((rock.x - x) ** 2 + (rock.z - z) ** 2 < range ** 2) {
          mesh.setMatrixAt(mesh.count, rock.matrix);
          mesh.count++;
          if (mesh.count === mesh.instanceMatrix.count) break;
        }
      }
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  void new GLTFLoader().loadAsync(ROADSIDE.rockUrl).then(({ scene }) => {
    const models: THREE.Mesh[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((object) => { if (object instanceof THREE.Mesh) models.push(object); });
    models.forEach((model, index) => {
      const mine = placements.filter((_, i) => i % models.length === index);
      const geometry = model.geometry.clone().applyMatrix4(model.matrixWorld);
      const mesh = new THREE.InstancedMesh(geometry, model.material, Math.min(mine.length, ROADSIDE.rockInstancesPerMesh));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.layers.set(UNREFLECTED_LAYER);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.count = 0;
      group.add(mesh);
      batches.push({ mesh, placements: mine });
    });
  }).catch((error: unknown) => console.warn('Could not load coastal rock models.', error));
  return { group, update };
}

export function buildShoulderMarkers(track: Track, coast: Span): THREE.Group {
  const bodies: BoxPlacement[] = [], bands: BoxPlacement[] = [], lenses: BoxPlacement[] = [];
  for (const [i, index] of stations(track, coast, ROADSIDE.markerEvery, ROADSIDE.markerFrom).entries()) {
    const side = i % 2 === 0 ? -1 : 1;
    const sample = sampleAt(track, index);
    const lateral = side * (track.wallOffset + ROADSIDE.markerBeyondWall);
    const head = ROADSIDE.markerSize[1] - ROADSIDE.markerBandHeight / 2;
    bodies.push(beside(sample, lateral, ROADSIDE.markerSize[1] / 2, ROADSIDE.markerSize));
    bands.push(beside(sample, lateral, head, [ROADSIDE.markerSize[0], ROADSIDE.markerBandHeight, ROADSIDE.markerBandDepth]));
    lenses.push(beside(sample, lateral, head, ROADSIDE.markerLensSize));
  }
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: ROADSIDE.markerColour, roughness: 0.7 });
  const rubber = new THREE.MeshStandardMaterial({ color: ROADSIDE.markerBandColour, roughness: 0.88 });
  const lens = new THREE.MeshPhysicalMaterial({ color: ROADSIDE.markerLensColour, roughness: 0.39, clearcoat: 0.55 });
  group.add(boxes(bodies, paint), boxes(bands, rubber), boxes(lenses, lens));
  return group;
}
