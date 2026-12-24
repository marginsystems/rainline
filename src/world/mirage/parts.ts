import * as THREE from 'three';
import { SIDE_FACES, takesLight } from './baked.ts';
import { EVENING_WALL } from './facade-light.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber, glslVector } from './glsl.ts';
import type { Triple } from './solid.ts';

export const PARTS = {
  near: 100,
  spread: 50,
  courses: { from: 200, tint: [0.81, 0.775, 0.72], high: 0.47, joint: [0.9, 0.97], dark: 0.42, tone: [0.7, 0.42], top: [2.6, 8.4], dim: 0.42, foot: [0.1, 1.5], damp: 0.62 },
  wash: [0.33, 0.27, 0.2],
  glow: [1, 0.74, 0.48],
  metalRough: 0.42,
  metalness: 0.55,
  round: 12,
} as const;

export interface Part {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly size: Triple;
  readonly colour: Triple;
  readonly glow?: number;
  readonly near?: boolean;
  readonly courses?: boolean;
  readonly pitch?: number;
  readonly lean?: number;
}

const VERTEX = { declare: 'varying vec2 vPart;', body: 'vPart = aStation;' } as const;

const span = (values: readonly number[]): string => values.map(glslNumber).join(', ');

const COURSES = `if (vPart.x > ${glslNumber(PARTS.courses.from)}) {
  float courseAt = vMirage.y / ${glslNumber(PARTS.courses.high)}, courseSoft = fwidth(courseAt), courseJoint = abs(fract(courseAt) - 0.5) * 2.0;
  float courseTone = fract(sin(dot(vec2(floor(courseAt), floor(vPart.x)), vec2(12.9898, 78.233))) * 43758.5453);
  diffuseColor.rgb *= ${glslVector(PARTS.courses.tint)} * (${glslNumber(PARTS.courses.tone[0])} + ${glslNumber(PARTS.courses.tone[1])} * courseTone) * mix(1.0, ${glslNumber(PARTS.courses.dark)}, smoothstep(${glslNumber(PARTS.courses.joint[0])} - courseSoft, ${glslNumber(PARTS.courses.joint[1])}, courseJoint) * clamp(0.16 / max(courseSoft, 0.0001), 0.0, 1.0));
  diffuseColor.rgb *= mix(1.0, ${glslNumber(PARTS.courses.dim)}, smoothstep(${span(PARTS.courses.top)}, vMirage.y)) * mix(${glslNumber(PARTS.courses.damp)}, 1.0, smoothstep(${span(PARTS.courses.foot)}, vMirage.y));
}
`;

const FRAGMENT = `${COURSES}totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(PARTS.glow)} * vPart.y;
totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(PARTS.wash)} * step(${glslNumber(PARTS.near)}, vPart.x) * exp(-max(vMirage.y - 2.0, 0.0) * 0.13) * (1.0 - uBaked);`;

export const boxShape = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1);
export const roundShape = (): THREE.BufferGeometry => new THREE.CylinderGeometry(0.5, 0.5, 1, PARTS.round);

export function partMaterial(shared: MirageUniforms, key: string, base: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  return finish(new THREE.MeshStandardMaterial(base), shared, key, { world: 'night', baked: true, boxed: true, slim: true, vertex: VERTEX, declare: VERTEX.declare, fragment: FRAGMENT, lit: EVENING_WALL });
}

export function partMatrix(part: Part, into: THREE.Matrix4 = new THREE.Matrix4()): THREE.Matrix4 {
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(part.pitch ?? 0, part.yaw, part.lean ?? 0, 'YXZ'));
  return into.compose(new THREE.Vector3(part.x, part.y, part.z), turn, new THREE.Vector3(...part.size));
}

export function partField(parts: readonly Part[], material: THREE.Material, geometry: THREE.BufferGeometry, key: string): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, parts.length), marks = new Float32Array(parts.length * 2), matrix = new THREE.Matrix4(), paint = new THREE.Color();
  parts.forEach((part, i) => {
    mesh.setMatrixAt(i, partMatrix(part, matrix));
    mesh.setColorAt(i, paint.setRGB(...part.colour));
    marks.set([(i * 7.31) % PARTS.spread + (part.courses ? PARTS.courses.from : part.near ? PARTS.near : 0), part.glow ?? 0], i * 2);
  });
  geometry.setAttribute('aStation', new THREE.InstancedBufferAttribute(marks, 2));
  mesh.frustumCulled = false;
  return takesLight(mesh, { key, faces: SIDE_FACES });
}
