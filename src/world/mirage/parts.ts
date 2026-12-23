import * as THREE from 'three';
import { SIDE_FACES, takesLight } from './baked.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber, glslVector } from './glsl.ts';
import type { Triple } from './solid.ts';

export const PARTS = {
  near: 100,
  spread: 50,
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
  readonly pitch?: number;
  readonly lean?: number;
}

const VERTEX = { declare: 'varying vec2 vPart;', body: 'vPart = aStation;' } as const;

const FRAGMENT = `totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(PARTS.glow)} * vPart.y;
totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(PARTS.wash)} * step(${glslNumber(PARTS.near)}, vPart.x) * exp(-max(vMirage.y - 2.0, 0.0) * 0.13) * (1.0 - uBaked);`;

export const boxShape = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1);
export const roundShape = (): THREE.BufferGeometry => new THREE.CylinderGeometry(0.5, 0.5, 1, PARTS.round);

export function partMaterial(shared: MirageUniforms, key: string, base: THREE.MeshStandardMaterialParameters, near: boolean): THREE.MeshStandardMaterial {
  return finish(new THREE.MeshStandardMaterial(base), shared, key, { world: 'night', near, baked: true, boxed: true, slim: true, vertex: VERTEX, declare: VERTEX.declare, fragment: FRAGMENT });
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
    marks.set([(i * 7.31) % PARTS.spread + (part.near ? PARTS.near : 0), part.glow ?? 0], i * 2);
  });
  geometry.setAttribute('aStation', new THREE.InstancedBufferAttribute(marks, 2));
  mesh.frustumCulled = false;
  return takesLight(mesh, { key, faces: SIDE_FACES });
}
