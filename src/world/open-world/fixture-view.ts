import * as THREE from 'three';
import { attachFixturePart, fixtureBox, registerFixture, type Fixture, type FixturePart, type RoadsideFixtures } from '../../../sim/world/roadside-impacts.ts';
import { vec, type Vec3 } from '../../../sim/body.ts';

interface FixtureVisual {
  readonly part: FixturePart | null;
  readonly rest: THREE.Matrix4;
  readonly fromBody: THREE.Matrix4 | null;
  readonly apply: (matrix: THREE.Matrix4) => void;
  settled: boolean;
}

const SIGN_POST_MASS = 18;

const views = new WeakMap<Fixture, FixtureVisual[]>();
const collapsed = new THREE.Matrix4().makeScale(0, 0, 0);
const transform = new THREE.Matrix4();
const bodyTransform = new THREE.Matrix4();
const position = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const unit = new THREE.Vector3(1, 1, 1);

export function fixturePart(fixture: Fixture, centre: Vec3, half: Vec3, yaw: number, mass: number): FixturePart {
  return attachFixturePart(fixture, { centre, half, yaw, mass });
}

function track(fixture: Fixture, part: FixturePart | null, rest: THREE.Matrix4, apply: (matrix: THREE.Matrix4) => void): void {
  const origin = part?.centre;
  const fromBody = origin && part ? new THREE.Matrix4().makeRotationY(part.yaw).setPosition(origin.x, origin.y, origin.z).invert() : null;
  const visual = { part, rest, fromBody, apply, settled: false };
  const existing = views.get(fixture);
  if (existing) existing.push(visual);
  else views.set(fixture, [visual]);
}

export function bindFixtureInstance(fixture: Fixture, part: FixturePart | null, mesh: THREE.InstancedMesh, index: number): void {
  const rest = new THREE.Matrix4();
  mesh.getMatrixAt(index, rest);
  track(fixture, part, rest, (matrix) => {
    mesh.setMatrixAt(index, matrix);
    mesh.instanceMatrix.addUpdateRange(index * 16, 16);
    mesh.instanceMatrix.needsUpdate = true;
    if (part) mesh.frustumCulled = false;
  });
}

export function bindFixtureMesh(fixture: Fixture, part: FixturePart | null, mesh: THREE.Object3D): void {
  mesh.updateMatrix();
  track(fixture, part, mesh.matrix.clone(), (matrix) => {
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(matrix);
    mesh.matrixWorldNeedsUpdate = true;
  });
}

export function updateFixtureViews(broken: readonly Fixture[]): void {
  for (const fixture of broken) {
    for (const visual of views.get(fixture) ?? []) {
      if (visual.settled && (!visual.part || visual.part.body?.resting)) continue;
      if (!visual.part) {
        visual.apply(collapsed);
        visual.settled = true;
        continue;
      }
      const { body } = visual.part;
      if (!body || !visual.fromBody) continue;
      const q = body.rotation;
      position.set(body.position.x, body.position.y, body.position.z);
      rotation.set(q.x, q.y, q.z, q.w);
      bodyTransform.compose(position, rotation, unit);
      visual.apply(transform.multiplyMatrices(bodyTransform, visual.fromBody).multiply(visual.rest));
      visual.settled = body.resting;
    }
  }
}

export function localFixtureBox(pose: Vec3 & { readonly yaw: number }, x: number, y: number, z: number, width: number, height: number, length: number) {
  const sine = Math.sin(pose.yaw), cosine = Math.cos(pose.yaw);
  return fixtureBox(pose.x + x * cosine + z * sine, pose.y + y, pose.z - x * sine + z * cosine, pose.yaw, width, height, length);
}

export function breakawayPost(registry: RoadsideFixtures, pose: Vec3 & { readonly yaw: number }, width: number, height: number, panelWidth: number, panelHeight = panelWidth, panelBase = height - panelHeight) {
  const shaft = fixtureBox(pose.x, pose.y, pose.z, pose.yaw, width, height);
  const panel = fixtureBox(pose.x, pose.y + panelBase, pose.z, pose.yaw, panelWidth, panelHeight, width);
  const fixture = registerFixture(registry, 'sign', [shaft, panel]);
  const top = Math.max(height, panelBase + panelHeight);
  const centre = vec(pose.x, pose.y + top / 2, pose.z);
  const part = fixturePart(fixture, centre, vec(panelWidth / 2, top / 2, width / 2), pose.yaw, SIGN_POST_MASS);
  return { fixture, part };
}
