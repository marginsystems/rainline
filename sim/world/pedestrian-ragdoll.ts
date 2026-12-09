import { lerp, wrapAngle } from '../math.ts';

export const PEDESTRIAN_RIG = {
  hipHeight: 0.875,
  shoulderHeight: 0.443,
  headHeight: 0.727,
  femur: 0.427,
  shin: 0.418,
  upperArm: 0.296,
  forearm: 0.272,
} as const;

const RAGDOLL = {
  gravity: 9.81,
  stepSeconds: 1 / 120,
  iterations: 8,
  airDrag: 0.64,
  groundDrag: 16,
  rebound: 0.07,
  stayBent: 0.012,
  separationEpsilon: 1e-7,
  impulseHeight: 0.4,
  launchScale: 0.26,
  offsets: {
    pelvis: [0, 0, 0.14, 0.5, 0.6],
    shoulder: [PEDESTRIAN_RIG.shoulderHeight, -0.012, 0.15, 0.46, 0.35],
    head: [PEDESTRIAN_RIG.headHeight, -0.035, 0.11, 0.8, 0.3],
    leftKnee: [-PEDESTRIAN_RIG.femur, 0.043, 0.07, 1, 0.88],
    leftHeel: [-PEDESTRIAN_RIG.femur - PEDESTRIAN_RIG.shin, -0.039, 0.066, 1, 1.17],
    rightKnee: [-PEDESTRIAN_RIG.femur, -0.019, 0.074, 1, 0.93],
    rightHeel: [-PEDESTRIAN_RIG.femur - PEDESTRIAN_RIG.shin, -0.124, 0.066, 1, 1.35],
    leftElbow: [PEDESTRIAN_RIG.shoulderHeight - PEDESTRIAN_RIG.upperArm, -0.1, 0.05, 1, 0.39],
    leftHand: [PEDESTRIAN_RIG.shoulderHeight - PEDESTRIAN_RIG.upperArm - PEDESTRIAN_RIG.forearm, 0.059, 0.048, 1.2, 0.03],
    rightElbow: [PEDESTRIAN_RIG.shoulderHeight - PEDESTRIAN_RIG.upperArm, -0.061, 0.051, 1, 0.19],
    rightHand: [PEDESTRIAN_RIG.shoulderHeight - PEDESTRIAN_RIG.upperArm - PEDESTRIAN_RIG.forearm, 0.022, 0.05, 1.2, 0.28],
  },
} as const;

type Joint = keyof typeof RAGDOLL.offsets;
interface Point {
  y: number; z: number; vy: number; vz: number;
  readonly radius: number; readonly inverseMass: number;
}

export interface PedestrianRagdoll {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly joints: Record<Joint, Point>;
}

export type RagdollAngles = readonly [number, number, number, number];
export interface RagdollPose { readonly y: number; readonly pitch: number; readonly legs: RagdollAngles; readonly arms: RagdollAngles }

const bones: readonly (readonly [Joint, Joint, number])[] = [
  ['pelvis', 'shoulder', PEDESTRIAN_RIG.shoulderHeight],
  ['shoulder', 'head', PEDESTRIAN_RIG.headHeight - PEDESTRIAN_RIG.shoulderHeight],
  ['pelvis', 'leftKnee', PEDESTRIAN_RIG.femur], ['leftKnee', 'leftHeel', PEDESTRIAN_RIG.shin],
  ['pelvis', 'rightKnee', PEDESTRIAN_RIG.femur], ['rightKnee', 'rightHeel', PEDESTRIAN_RIG.shin],
  ['shoulder', 'leftElbow', PEDESTRIAN_RIG.upperArm], ['leftElbow', 'leftHand', PEDESTRIAN_RIG.forearm],
  ['shoulder', 'rightElbow', PEDESTRIAN_RIG.upperArm], ['rightElbow', 'rightHand', PEDESTRIAN_RIG.forearm],
];
const hinges: readonly (readonly [Joint, Joint, Joint, -1 | 1])[] = [
  ['pelvis', 'leftKnee', 'leftHeel', -1], ['pelvis', 'rightKnee', 'rightHeel', -1],
  ['shoulder', 'leftElbow', 'leftHand', -1], ['shoulder', 'rightElbow', 'rightHand', -1],
];

export function createPedestrianRagdoll(x: number, y: number, z: number, vx: number, vz: number): PedestrianRagdoll {
  const impulse = Math.hypot(vx, vz);
  const joints = {} as Record<Joint, Point>;
  for (const key of Object.keys(RAGDOLL.offsets) as Joint[]) {
    const [vertical, ahead, radius, inverseMass, momentum] = RAGDOLL.offsets[key];
    joints[key] = {
      y: y + PEDESTRIAN_RIG.hipHeight + vertical,
      z: ahead,
      vy: impulse * (RAGDOLL.impulseHeight + vertical * RAGDOLL.launchScale),
      vz: impulse * momentum,
      radius, inverseMass,
    };
  }
  return { x, z, yaw: Math.atan2(vx, vz), joints };
}

function keepBone(a: Point, b: Point, length: number): void {
  const dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dy, dz);
  if (d < RAGDOLL.separationEpsilon) return;
  const correction = (d - length) / (d * (a.inverseMass + b.inverseMass));
  a.y += dy * correction * a.inverseMass;
  a.z += dz * correction * a.inverseMass;
  b.y -= dy * correction * b.inverseMass;
  b.z -= dz * correction * b.inverseMass;
}

function keepHinge(a: Point, middle: Point, b: Point, side: -1 | 1): void {
  const dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dy, dz);
  if (d < RAGDOLL.separationEpsilon) return;
  const ny = -dz / d * side, nz = dy / d * side;
  const bend = (middle.y - a.y) * ny + (middle.z - a.z) * nz;
  const correction = Math.max(0, RAGDOLL.stayBent - bend);
  middle.y += ny * correction;
  middle.z += nz * correction;
}

export function ragdollOrigin(rag: PedestrianRagdoll): { x: number; z: number } {
  return { x: rag.x + Math.sin(rag.yaw) * rag.joints.pelvis.z, z: rag.z + Math.cos(rag.yaw) * rag.joints.pelvis.z };
}

export function stepPedestrianRagdoll(rag: PedestrianRagdoll, dt: number, groundAt: (x: number, z: number) => number): void {
  const points = Object.values(rag.joints);
  const sine = Math.sin(rag.yaw), cosine = Math.cos(rag.yaw);
  const count = Math.max(1, Math.ceil(dt / RAGDOLL.stepSeconds));
  const step = dt / count;
  if (step <= 0) return;
  const drag = Math.exp(-RAGDOLL.airDrag * step), groundDrag = Math.exp(-RAGDOLL.groundDrag * step);
  for (let i = 0; i < count; i++) {
    const before = points.map((p) => ({ y: p.y, z: p.z }));
    for (const p of points) {
      p.vy = (p.vy - RAGDOLL.gravity * step) * drag;
      p.vz *= drag;
      p.y += p.vy * step;
      p.z += p.vz * step;
    }
    const contacted = new Set<Point>();
    for (let j = 0; j < RAGDOLL.iterations; j++) {
      for (const [a, middle, b, direction] of hinges) keepHinge(rag.joints[a], rag.joints[middle], rag.joints[b], direction);
      for (const [a, b, length] of bones) keepBone(rag.joints[a], rag.joints[b], length);
      for (const p of points) {
        const floor = groundAt(rag.x + p.z * sine, rag.z + p.z * cosine) + p.radius;
        if (p.y > floor) continue;
        p.y = floor;
        contacted.add(p);
      }
    }
    points.forEach((p, index) => {
      const previous = before[index];
      if (!previous) return;
      p.vy = (p.y - previous.y) / step;
      p.vz = (p.z - previous.z) / step;
      if (!contacted.has(p)) return;
      p.vy = Math.max(0, p.vy, -p.vy * RAGDOLL.rebound);
      p.vz *= groundDrag;
    });
  }
}

export function ragdollPose(rag: PedestrianRagdoll): RagdollPose {
  const { joints } = rag;
  const pitch = Math.atan2(joints.shoulder.z - joints.pelvis.z, joints.shoulder.y - joints.pelvis.y);
  const angle = (a: Joint, b: Joint): number => wrapAngle(Math.atan2(joints[a].z - joints[b].z, joints[a].y - joints[b].y) - pitch);
  return {
    y: joints.pelvis.y, pitch,
    legs: [angle('pelvis', 'leftKnee'), angle('leftKnee', 'leftHeel'), angle('pelvis', 'rightKnee'), angle('rightKnee', 'rightHeel')],
    arms: [angle('shoulder', 'leftElbow'), angle('leftElbow', 'leftHand'), angle('shoulder', 'rightElbow'), angle('rightElbow', 'rightHand')],
  };
}

export function blendRagdollAngles(from: RagdollAngles, to: RagdollAngles, share: number): RagdollAngles {
  const mix = (a: number, b: number): number => lerp(a, a + wrapAngle(b - a), share);
  return [mix(from[0], to[0]), mix(from[1], to[1]), mix(from[2], to[2]), mix(from[3], to[3])];
}
