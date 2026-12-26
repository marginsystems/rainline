import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { frameAlong } from '../../../sim/track.ts';
import { finish } from './finish.ts';
import { festivalClock } from './festival-clock.ts';
import type { LandmarkMaker } from './landmarks.ts';

export const GULLS = {
  station: 86, offshore: 41, altitude: 19,
  radius: 15, turn: 0.54, gravity: 9.81, phase: 2.55,
  swell: 1.55, liftRate: 0.84, beatRate: 3.05, burst: 1.43, effort: [0.22, 0.84],
  fade: [98, 154], roughness: 0.86, sides: 8,
  birds: [
    [0, 0, 0, 0], [-0.28, 1.8, 1.6, 2.4], [-0.5, -1.4, -1.2, 4.7],
    [-0.87, 0.8, 0.6, 1.2], [-1.12, -2.6, 2.3, 3.4], [0.38, -1.8, -2, 5.3],
    [0.68, 1.6, 0.8, 0.7],
  ],
  white: 0xeeeae0, mantle: 0xb7c3c9, tip: 0x32363c, beak: 0xe5a03c,
  body: [
    [-0.34, 0.032, 0.105, 0.012], [-0.19, 0.01, 0.057, 0.031],
    [-0.025, 0, 0.094, 0.085], [0.095, 0, 0.083, 0.082],
    [0.17, 0.023, 0.052, 0.052], [0.222, 0.043, 0.059, 0.06],
    [0.27, 0.04, 0.029, 0.027], [0.278, 0.04, 0.026, 0.023], [0.345, 0.032, 0.005, 0.006],
  ],
  billFrom: 0.278,
  wing: [
    [0.04, 0.018, -0.135, 0.103, 0.02], [0.21, 0.062, -0.127, 0.106, 0.45],
    [0.395, 0.094, -0.06, 0.165, 0.69], [0.52, 0.055, -0.071, 0.12, 0.8],
    [0.626, 0.019, -0.109, 0.049, 0.86], [0.67, 0.009, -0.127, 0.004, 0.87],
    [0.79, -0.02, -0.155, -0.134, 0.88],
  ],
  camber: 0.021, darkFrom: 0.67,
} as const;

const { white, mantle, tip, beak, sides, body, wing, birds } = GULLS;

function plumage(stroke: number): THREE.BufferGeometry {
  const positions: number[] = [], colours: number[] = [], indices: number[] = [];
  const point = (x: number, y: number, z: number, paint: number): void => {
    positions.push(x, y, z);
    new THREE.Color(paint).toArray(colours, colours.length);
  };
  for (const [z, centre, wide, high] of body) {
    const start = positions.length / 3;
    for (let i = 0; i < sides; i++) {
      const angle = i * Math.PI * 2 / sides;
      point(wide * Math.cos(angle), centre + high * Math.sin(angle), z, z >= GULLS.billFrom ? beak : white);
      if (!start) continue;
      const a = start + i, b = start + (i + 1) % sides;
      indices.push(a - sides, b - sides, a, a, b - sides, b);
    }
  }
  for (const side of [-1, 1]) {
    const start = positions.length / 3;
    for (const [span, arch, back, front, bend] of wing) {
      const x = side * span * Math.cos(bend * stroke), y = arch + span * Math.sin(bend * stroke), dark = span >= GULLS.darkFrom;
      const row = positions.length / 3;
      point(x, y, back, dark ? tip : white);
      point(x, y + GULLS.camber, (front + back) / 2, dark ? tip : mantle);
      point(x, y, front, dark ? tip : mantle);
      if (row === start) continue;
      for (const a of [row, row + 1]) {
        if (side > 0) indices.push(a - 3, a - 2, a, a, a - 2, a + 1);
        else indices.push(a - 3, a, a - 2, a, a + 1, a - 2);
      }
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  shape.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  return shape;
}

export const buildGulls: LandmarkMaker = ({ track, shared }) => {
  const at = frameAlong(track, GULLS.station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  const group = new THREE.Group(), shape = plumage(0), poses = [plumage(1), plumage(-1)];
  shape.morphAttributes.position = poses.map((pose) => pose.getAttribute('position'));
  shape.morphAttributes.normal = poses.map((pose) => pose.getAttribute('normal'));
  const plumageMaterial = finish(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: GULLS.roughness, side: THREE.DoubleSide, transparent: true, depthWrite: false }), shared, 'coastal-gulls', { probes: true, open: 1 });
  plumageMaterial.forceSinglePass = true;
  const flock = new THREE.InstancedMesh(shape, plumageMaterial, birds.length), bird = new THREE.Mesh(shape, plumageMaterial);
  flock.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  birds.forEach((_, i) => flock.setMorphAt(i, bird));
  const reach = Math.max(...birds.map(([, shift, height]) => Math.hypot(GULLS.radius + shift, Math.abs(height) + GULLS.swell)));
  shape.computeBoundingSphere();
  flock.boundingSphere = new THREE.Sphere(new THREE.Vector3(), reach + (shape.boundingSphere?.radius ?? 1));
  shape.addEventListener('dispose', () => flock.dispose());
  group.visible = false;
  group.position.set(at.x - at.nx * GULLS.offshore, GULLS.altitude, at.z - at.nz * GULLS.offshore);
  group.add(flock);
  const flight = festivalClock();
  return {
    group, overlays: [flock],
    update(view) {
      const strength = (1 - smoothstep(...GULLS.fade, view.eye.distanceTo(group.position))) * (1 - view.night) * (1 - view.shelter);
      plumageMaterial.opacity = flight.advance(view, strength);
      const seconds = flight.seconds;
      group.visible = plumageMaterial.opacity > 0;
      if (!group.visible) return;
      birds.forEach(([offset, shift, height, seed], i) => {
        const radius = GULLS.radius + shift, angle = GULLS.phase + offset + GULLS.turn * seconds;
        const rise = GULLS.liftRate * seconds + seed, speed = GULLS.turn * radius;
        const side = Math.cos(angle), along = Math.sin(angle);
        bird.position.set(radius * (at.tx * along - at.nx * side), height + GULLS.swell * Math.sin(rise), radius * (at.tz * along - at.nz * side));
        const yaw = Math.atan2(at.tx * side + at.nx * along, at.tz * side + at.nz * along);
        bird.rotation.set(-Math.atan2(GULLS.swell * GULLS.liftRate * Math.cos(rise), speed), yaw, -Math.atan2(speed * GULLS.turn, GULLS.gravity), 'YXZ');
        bird.updateMatrix();
        flock.setMatrixAt(i, bird.matrix);
        const stroke = Math.sin(seconds * GULLS.beatRate * Math.PI * 2 + seed) * smoothstep(...GULLS.effort, Math.sin(seconds * GULLS.burst + seed));
        const flex = bird.morphTargetInfluences;
        if (flex) {
          flex[0] = Math.max(0, stroke);
          flex[1] = Math.max(0, -stroke);
          flock.setMorphAt(i, bird);
        }
      });
      flock.instanceMatrix.needsUpdate = true;
      if (flock.morphTexture) flock.morphTexture.needsUpdate = true;
    },
  };
};
