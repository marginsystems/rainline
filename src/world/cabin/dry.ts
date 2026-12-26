import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { glsl, pair } from './glsl.ts';

const MAIN = /void\s+main\s*\(\s*(?:void)?\s*\)/g;

export const DRY = {
  belt: 0.85,
  rows: [
    [-2.26, 0.7, 0.6, 0.78], [-2, 0.92, 0.72, 0.98], [-1.3, 1, 0.74, 1.28], [-0.6, 1, 0.76, 1.35], [0.2, 1, 0.76, 1.35], [0.4, 1, 0.76, 1.32], [0.6, 1, 0.76, 1.2],
    [0.8, 1, 0.76, 1.1], [1, 1, 0.76, 1], [1.2, 1, 0.76, 0.91], [1.42, 0.98, 0.74, 0.85], [1.75, 0.94, 0.7, 0.74], [2.12, 0.8, 0.55, 0.57], [2.26, 0.55, 0.4, 0.43],
  ],
} as const satisfies { readonly belt: number; readonly rows: readonly (readonly [z: number, belt: number, roof: number, high: number])[] };

const { belt, rows } = DRY, count = rows.length;
const box = { wide: Math.max(...rows.map(([, wide]) => wide)), high: Math.max(...rows.map(([, , , high]) => high)), back: Math.min(...rows.map(([z]) => z)), front: Math.max(...rows.map(([z]) => z)) } as const;

const uniforms = { uDry: { value: 0 }, uDryFrom: { value: new THREE.Matrix4() } };

export function withinHull(x: number, y: number, z: number): boolean {
  const next = rows.findIndex(([at]) => z <= at), a = rows[next - 1], b = rows[next];
  if (!a || !b) return false;
  const t = (z - a[0]) / (b[0] - a[0]), wide = lerp(a[1], b[1], t), roof = lerp(a[2], b[2], t), high = lerp(a[3], b[3], t), side = Math.min(belt, high);
  return y < high && Math.abs(x) < (y < side ? wide : lerp(wide, roof, (y - side) / Math.max(high - side, 0.001)));
}

const VERTEX = `
uniform float uDry;
uniform mat4 uDryFrom;
varying vec3 vDry;
void main(){
  drawnAnywhere();
  vDry = vec3(0.0);
  if (uDry < 0.5) return;
  vec3 seen = vec3((gl_Position.xy + gl_Position.w * projectionMatrix[2].xy) / vec2(projectionMatrix[0][0], projectionMatrix[1][1]), -gl_Position.w);
  vDry = (uDryFrom * vec4((seen - viewMatrix[3].xyz) * mat3(viewMatrix), 1.0)).xyz;
}`;

const FRAGMENT = `
uniform float uDry;
varying vec3 vDry;
const vec4 DRY[${count}] = vec4[${count}](${rows.map((row) => `vec4(${pair(row)})`).join(', ')});
bool withinHull(vec3 at){
  float aside = abs(at.x);
  if (aside > ${glsl(box.wide)} || at.y > ${glsl(box.high)} || at.z <= ${glsl(box.back)} || at.z > ${glsl(box.front)}) return false;
  for (int i = 1; i < ${count}; i++) {
    if (at.z > DRY[i].x) continue;
    vec4 row = mix(DRY[i - 1], DRY[i], (at.z - DRY[i - 1].x) / (DRY[i].x - DRY[i - 1].x));
    float side = min(${glsl(belt)}, row.w);
    return at.y < row.w && aside < (at.y < side ? row.y : mix(row.y, row.z, (at.y - side) / max(row.w - side, 0.001)));
  }
  return false;
}
void main(){
  drawnAnywhere();
  if (uDry > 0.5 && withinHull(vDry)) discard;
}`;

function wrapped(source: string, end: string): string {
  if (source.match(MAIN)?.length !== 1) throw new Error('a shader outside the cabin no longer has one main function');
  return `${source.replace(MAIN, 'void drawnAnywhere()')}${end}`;
}

export function drawnOutside(material: THREE.Material | readonly THREE.Material[]): void {
  if (!(material instanceof THREE.ShaderMaterial) || 'uDry' in material.uniforms) return;
  Object.assign(material.uniforms, uniforms);
  material.vertexShader = wrapped(material.vertexShader, VERTEX);
  material.fragmentShader = wrapped(material.fragmentShader, FRAGMENT);
  material.needsUpdate = true;
}

export function keepDry(car: THREE.Object3D | null, cabin?: THREE.Object3D): void {
  uniforms.uDry.value = car ? 1 : 0;
  if (!car) return;
  const from = uniforms.uDryFrom.value.copy(car.matrixWorld);
  if (cabin) {
    cabin.updateMatrix();
    from.multiply(cabin.matrix);
  }
  from.invert();
}
