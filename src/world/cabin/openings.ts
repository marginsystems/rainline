import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { glsl, pair, vector } from './glsl.ts';

export const OPENINGS = {
  middle: 0.34,
  blur: 0.004,
  least: 0.0001,
  graze: 0.12,
  over: [0, 0.14],
  rim: { radius: 0.178, half: 0.015, hub: 0.062, clear: [0.02, 0.055], touch: 0.002 },
  dash: { hood: -0.187, bend: 2.9, pad: -0.226, back: -0.813, fall: 0.16, under: [0.006, 0.02] },
  soft: { sun: 0.01, lamp: 0.11, shine: 0.03, rough: 0.6 },
} as const;

export type PaneName = 'front' | 'left' | 'right';

export interface Pane {
  readonly name: PaneName;
  readonly outward: THREE.Vector3;
  readonly level: number;
  readonly middle: THREE.Vector3;
  readonly edges: readonly THREE.Vector4[];
}

type Corners = readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];

export function paneThrough(name: PaneName, corners: Corners, inside = new THREE.Vector3()): Pane {
  const [a, b, c, d] = corners, middle = new THREE.Vector3().add(a).add(b).add(c).add(d).multiplyScalar(1 / corners.length);
  const outward = new THREE.Vector3().crossVectors(c.clone().sub(a), d.clone().sub(b)).normalize();
  if (outward.dot(inside.clone().sub(middle)) > 0) outward.negate();
  const edge = (from: THREE.Vector3, to: THREE.Vector3): THREE.Vector4 => {
    const inward = new THREE.Vector3().crossVectors(outward, to.clone().sub(from)).normalize();
    if (inward.dot(middle.clone().sub(from)) < 0) inward.negate();
    return new THREE.Vector4(inward.x, inward.y, inward.z, -inward.dot(from));
  };
  return { name, outward, level: outward.dot(middle), middle, edges: [edge(a, b), edge(b, c), edge(c, d), edge(d, a)] };
}

export function throughPane(pane: Pane, at: THREE.Vector3, way: THREE.Vector3, soft: number): number {
  const high = pane.outward.dot(at) - pane.level, climb = pane.outward.dot(way);
  if (high * climb >= 0) return high > 0 ? 1 : 0;
  const reach = -high / climb, spot = at.clone().addScaledVector(way, reach), blur = OPENINGS.blur + soft * reach / Math.max(Math.abs(climb), OPENINGS.graze);
  const open = smoothstep(-blur, blur, Math.min(...pane.edges.map((edge) => edge.x * spot.x + edge.y * spot.y + edge.z * spot.z + edge.w)));
  return high > 0 ? (1 - open) * smoothstep(...OPENINGS.over, way.y) : open;
}

export function overDash(at: THREE.Vector3, way: THREE.Vector3, soft: number): number {
  const { hood, bend, pad, back, fall, under } = OPENINGS.dash, rise = Math.max(hood - bend * Math.abs(at.x) ** 3, pad) - at.y;
  if (rise <= 0) return 1;
  const reach = rise / Math.max(way.y, OPENINGS.least), blur = OPENINGS.blur + soft * reach;
  return 1 - smoothstep(...under, rise - fall * Math.max(back - at.z, 0)) * (1 - smoothstep(-blur, blur, at.z + way.z * reach - back));
}

export function throughGlass(panes: readonly Pane[], at: THREE.Vector3, way: THREE.Vector3, soft: number): number {
  return clamp(panes.reduce((sum, pane) => sum + throughPane(pane, at, way, soft), 0), 0, 1);
}

function cornersOf(mesh: THREE.Mesh, takes: (x: number) => boolean): Corners {
  const geometry: THREE.BufferGeometry = mesh.geometry, position = geometry.getAttribute('position'), uv = geometry.getAttribute('uv');
  const corner = (u: number, v: number): THREE.Vector3 => {
    let near = -1, least = Infinity;
    for (let i = 0; i < position.count; i++) {
      if (!takes(position.getX(i))) continue;
      const away = Math.hypot(uv.getX(i) - u, uv.getY(i) - v);
      if (away < least) [near, least] = [i, away];
    }
    if (near < 0) throw new Error(`${mesh.name} has no glass on one side of the cabin`);
    return new THREE.Vector3().fromBufferAttribute(position, near);
  };
  return [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
}

export function panesOf(scene: THREE.Object3D): readonly Pane[] {
  const front = scene.getObjectByName('GlassWindscreen'), side = scene.getObjectByName('GlassSideWindow');
  if (!(front instanceof THREE.Mesh) || !(side instanceof THREE.Mesh)) throw new Error('the cabin has no windows');
  return [
    paneThrough('front', cornersOf(front, () => true)),
    paneThrough('left', cornersOf(side, (x) => x < OPENINGS.middle)),
    paneThrough('right', cornersOf(side, (x) => x >= OPENINGS.middle)),
  ];
}

export function openingsGlsl(panes: readonly Pane[], wheel: { readonly at: THREE.Vector3; readonly axis: THREE.Vector3 }): string {
  const { rim, dash, least } = OPENINGS, away = `(climb < 0.0 ? min(climb, -${glsl(least)}) : max(climb, ${glsl(least)}))`;
  const call = ({ outward, level, edges }: Pane): string => `cabinPane(at, way, soft, ${vector(outward.toArray())}, ${glsl(level)}, ${edges.map((edge) => vector(edge.toArray())).join(', ')})`;
  return `
float cabinPane(vec3 at, vec3 way, float soft, vec3 outward, float level, vec4 a, vec4 b, vec4 c, vec4 d){
  float high = dot(outward, at) - level, climb = dot(outward, way);
  if (high * climb >= 0.0) return high > 0.0 ? 1.0 : 0.0;
  float reach = -high / ${away};
  vec4 spot = vec4(at + way * reach, 1.0);
  float blur = ${glsl(OPENINGS.blur)} + soft * reach / max(abs(climb), ${glsl(OPENINGS.graze)});
  float open = smoothstep(-blur, blur, min(min(dot(a, spot), dot(b, spot)), min(dot(c, spot), dot(d, spot))));
  return high > 0.0 ? (1.0 - open) * smoothstep(${pair(OPENINGS.over)}, way.y) : open;
}
vec3 cabinPanes(vec3 at, vec3 way, float soft, vec3 wanted){
  vec3 open = vec3(0.0);
${panes.map((pane, i) => `  if (wanted[ ${i} ] > 0.0) open[ ${i} ] = ${call(pane)};`).join('\n')}
  return open;
}
float cabinDash(vec3 at, vec3 way, float soft){
  float rise = max(${glsl(dash.hood)} - ${glsl(dash.bend)} * abs(at.x * at.x * at.x), ${glsl(dash.pad)}) - at.y;
  if (rise <= 0.0) return 1.0;
  float reach = rise / max(way.y, ${glsl(least)}), blur = ${glsl(OPENINGS.blur)} + soft * reach;
  return 1.0 - smoothstep(${pair(dash.under)}, rise - ${glsl(dash.fall)} * max(${glsl(dash.back)} - at.z, 0.0)) * (1.0 - smoothstep(-blur, blur, at.z + way.z * reach - ${glsl(dash.back)}));
}
float cabinRim(vec3 at, vec3 way, float soft){
  vec3 middle = ${vector(wheel.at.toArray())}, axis = ${vector(wheel.axis.toArray())};
  float high = dot(axis, at - middle), climb = dot(axis, way);
  if (high * climb >= 0.0) return 1.0;
  float reach = -high / ${away};
  float far = length(at + way * reach - middle), blur = ${glsl(rim.touch)} + soft * reach;
  float ring = (1.0 - smoothstep(-blur, blur, abs(far - ${glsl(rim.radius)}) - ${glsl(rim.half)})) * min(1.0, ${glsl(rim.half)} / blur);
  float hub = 1.0 - smoothstep(-blur, blur, far - ${glsl(rim.hub)});
  return 1.0 - max(ring, hub) * smoothstep(${pair(rim.clear)}, reach);
}`;
}
