import * as THREE from 'three';
import { SIDE_FACES, takesLight } from './baked.ts';
import { eveningWall } from './facade-light.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { glslNumber, glslVector } from './glsl.ts';
import type { Quad, Triple } from './solid.ts';
import { calmScan, WEATHERING } from './weathering.ts';

export const PARTS = {
  near: 100,
  spread: 50,
  courses: { from: 200, tint: [0.81, 0.775, 0.72], high: 0.47, joint: [0.9, 0.97], dark: 0.42, tone: [0.7, 0.42], top: [2.6, 8.4], dim: 0.42, foot: [0.1, 1.5], damp: 0.62 },
  louvre: { from: 300, lift: 1.75, faded: [0.05, 0.047, 0.041], slat: 0.075, shade: [0.5, 1.16], worn: [0.95, 0.3], melts: [0.22, 0.6] },
  unit: { from: 400, size: [0.84, 0.62], fan: [-0.1, 0], round: 0.235, ring: 0.028, shell: 0.55, guard: [0.12, 0.44], melts: [0.3, 0.9], rough: 0.62 },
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
  readonly louvre?: boolean;
  readonly unit?: boolean;
  readonly pitch?: number;
  readonly lean?: number;
}

const PASSED = 'varying vec2 vPart;\nvarying vec3 vSpot;\nvarying vec3 vSeat;', VERTEX = { declare: `attribute vec4 aSeat;\n${PASSED}`, body: 'vPart = aStation;\nvSpot = position;\nvSeat = vec3(aSeat.x + position.x * aSeat.y, aSeat.zw);' } as const;

const span = (values: readonly number[]): string => values.map(glslNumber).join(', ');

const { louvre: LOUVRE, unit: UNIT } = PARTS;
const COURSES = `if (vPart.x > ${glslNumber(PARTS.courses.from)} && vPart.x < ${glslNumber(PARTS.louvre.from)}) {
  float courseAt = vMirage.y / ${glslNumber(PARTS.courses.high)}, courseSoft = fwidth(courseAt), courseJoint = abs(fract(courseAt) - 0.5) * 2.0;
  float courseTone = fract(sin(dot(vec2(floor(courseAt), floor(vPart.x)), vec2(12.9898, 78.233))) * 43758.5453);
  diffuseColor.rgb *= ${glslVector(PARTS.courses.tint)} * (${glslNumber(PARTS.courses.tone[0])} + ${glslNumber(PARTS.courses.tone[1])} * courseTone) * mix(1.0, ${glslNumber(PARTS.courses.dark)}, smoothstep(${glslNumber(PARTS.courses.joint[0])} - courseSoft, ${glslNumber(PARTS.courses.joint[1])}, courseJoint) * clamp(0.16 / max(courseSoft, 0.0001), 0.0, 1.0));
  diffuseColor.rgb *= mix(1.0, ${glslNumber(PARTS.courses.dim)}, smoothstep(${span(PARTS.courses.top)}, vMirage.y)) * mix(${glslNumber(PARTS.courses.damp)}, 1.0, smoothstep(${span(PARTS.courses.foot)}, vMirage.y));
}
`;

const SLATS = `if (vPart.x > ${glslNumber(LOUVRE.from)} && vPart.x < ${glslNumber(UNIT.from)}) {
  float slatAt = vMirage.y / ${glslNumber(LOUVRE.slat)}, slatSoft = fwidth(slatAt);
  diffuseColor.rgb = (diffuseColor.rgb * ${glslNumber(LOUVRE.lift)} + ${glslVector(LOUVRE.faded)}) * (${glslNumber(LOUVRE.worn[0])} + ${glslNumber(LOUVRE.worn[1])} * sin(vPart.x * 2.4)) * mix(mix(${span(LOUVRE.shade)}, fract(slatAt)), ${glslNumber((LOUVRE.shade[0] + LOUVRE.shade[1]) / 2)}, smoothstep(${span(LOUVRE.melts)}, slatSoft));
}
`;

const UNITS = `if (vPart.x > ${glslNumber(UNIT.from)}) {
  vec2 unitAt = vSpot.xy * ${glslVector(UNIT.size)};
  float unitFan = length(unitAt - ${glslVector(UNIT.fan)}), unitSoft = max(max(fwidth(unitAt.x), fwidth(unitAt.y)), 0.0005), unitFront = step(0.49, vSpot.z) * (1.0 - smoothstep(${glslNumber(UNIT.round)} - unitSoft, ${glslNumber(UNIT.round)} + unitSoft, unitFan));
  float unitRings = mix(0.5 + 0.5 * sin(unitFan * ${glslNumber(Number((Math.PI * 2 / UNIT.ring).toFixed(2)))}), 0.5, smoothstep(${span(UNIT.melts)}, unitSoft / ${glslNumber(UNIT.ring)}));
  diffuseColor.rgb *= ${glslNumber(UNIT.shell)} * mix(1.0, mix(${span(UNIT.guard)}, unitRings), unitFront);
  metalnessFactor = 0.0;
  roughnessFactor = ${glslNumber(UNIT.rough)};
}
`;

const CALM = `#ifdef USE_MAP
  diffuseColor.rgb *= ${calmScan(WEATHERING.stone)};
#endif
`;

const FRAGMENT = `${CALM}${COURSES}${SLATS}${UNITS}totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(PARTS.glow)} * vPart.y;
totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(PARTS.wash)} * step(${glslNumber(PARTS.near)}, vPart.x) * exp(-max(vMirage.y - 2.0, 0.0) * 0.13) * (1.0 - uBaked);`;

export const boxShape = (): THREE.BufferGeometry => new THREE.BoxGeometry(1, 1, 1);
export const roundShape = (): THREE.BufferGeometry => new THREE.CylinderGeometry(0.5, 0.5, 1, PARTS.round);

export function partMaterial(shared: MirageUniforms, key: string, base: THREE.MeshStandardMaterialParameters, kin: Pick<FinishOptions, 'family'> = {}): THREE.MeshStandardMaterial {
  return finish(new THREE.MeshStandardMaterial(base), shared, key, { ...kin, world: 'night', baked: true, boxed: true, slim: true, vertex: VERTEX, declare: PASSED, fragment: FRAGMENT, lit: eveningWall(`step(${glslNumber(PARTS.near)}, vPart.x)`, 'vSeat') });
}

export function partMatrix(part: Part, into: THREE.Matrix4 = new THREE.Matrix4()): THREE.Matrix4 {
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(part.pitch ?? 0, part.yaw, part.lean ?? 0, 'YXZ'));
  return into.compose(new THREE.Vector3(part.x, part.y, part.z), turn, new THREE.Vector3(...part.size));
}

export const partMark = (part: Part, index: number): number => (index * 7.31) % PARTS.spread + (part.unit ? PARTS.unit.from : part.louvre ? PARTS.louvre.from : part.courses ? PARTS.courses.from : part.near ? PARTS.near : 0);

const UNSEATED: Quad = [0, 0, 0, 0];

export function partField(parts: readonly Part[], material: THREE.Material, geometry: THREE.BufferGeometry, key: string, seatOf: (part: Part) => Quad = () => UNSEATED): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, parts.length), marks = new Float32Array(parts.length * 2), seats = new Float32Array(parts.length * 4), matrix = new THREE.Matrix4(), paint = new THREE.Color();
  parts.forEach((part, i) => {
    mesh.setMatrixAt(i, partMatrix(part, matrix));
    mesh.setColorAt(i, paint.setRGB(...part.colour));
    marks.set([partMark(part, i), part.glow ?? 0], i * 2);
    seats.set(seatOf(part), i * 4);
  });
  geometry.setAttribute('aStation', new THREE.InstancedBufferAttribute(marks, 2));
  geometry.setAttribute('aSeat', new THREE.InstancedBufferAttribute(seats, 4));
  mesh.frustumCulled = false;
  return takesLight(mesh, { key, faces: SIDE_FACES });
}
