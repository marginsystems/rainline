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
  behind: { roof: [0.25, 0.2], shelf: [0, 0.62], half: [0.76, 0.66], graze: [0.12, 0.3], head: { at: [0.03, 0.015, 0.06], radius: 0.104 }, seats: { deep: 0.23, round: 0.05, backs: [[0.01, 0.23, -0.13], [0.68, 0.24, -0.1]], rest: [0.68, 0.115, 0.085] } },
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

const seatEdge = (x: number, y: number, [middle, half, top]: readonly [number, number, number]): number => {
  const { round } = OPENINGS.behind.seats, aside = Math.abs(x - middle) - half + round, above = y - top + round;
  return Math.hypot(Math.max(aside, 0), Math.max(above, 0)) + Math.min(Math.max(aside, above), 0) - round;
};

export function fromBehind(at: THREE.Vector3, way: THREE.Vector3, soft: number): number {
  const { roof, shelf, half, graze, head, seats } = OPENINGS.behind;
  if (way.z <= graze[0]) return 0;
  const reach = (deep: number): number => Math.max(deep - at.z, 0) / way.z, blurred = (far: number): number => OPENINGS.blur + soft * far;
  const under = reach(roof[1]), over = reach(shelf[1]), seat = reach(seats.deep), x = at.x + way.x * seat, y = at.y + way.y * seat;
  const open = Math.min(roof[0] - at.y - way.y * under, at.y + way.y * over - shelf[0], half[0] - Math.abs(at.x + way.x * under - OPENINGS.middle), half[1] - Math.abs(at.x + way.x * over - OPENINGS.middle));
  const [hx, hy, hz] = head.at, to = new THREE.Vector3(hx, hy, hz).sub(at), near = Math.max(to.dot(way), 0), past = to.addScaledVector(way, -near).length() - head.radius;
  const clear = Math.min(past, ...seats.backs.map((back) => seatEdge(x, y, back)), seatEdge(x, y, seats.rest));
  const wide = blurred(over), tight = blurred(seat);
  return smoothstep(-wide, wide, open) * smoothstep(-tight, tight, clear) * smoothstep(...graze, way.z);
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
  const { rim, dash, least, behind: { roof, shelf, half, graze, head, seats } } = OPENINGS, away = `(climb < 0.0 ? min(climb, -${glsl(least)}) : max(climb, ${glsl(least)}))`;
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
float cabinSeat(vec2 at, vec3 seat){
  vec2 past = vec2(abs(at.x - seat.x) - seat.y, at.y - seat.z) + ${glsl(seats.round)};
  return length(max(past, 0.0)) + min(max(past.x, past.y), 0.0) - ${glsl(seats.round)};
}
float cabinBehind(vec3 at, vec3 way, float soft){
  if (way.z <= ${glsl(graze[0])}) return 0.0;
  vec3 reach = max(vec3(${glsl(roof[1])}, ${glsl(shelf[1])}, ${glsl(seats.deep)}) - at.z, 0.0) / way.z;
  vec2 under = at.xy + way.xy * reach.x, over = at.xy + way.xy * reach.y, seat = at.xy + way.xy * reach.z, blur = ${glsl(OPENINGS.blur)} + soft * reach.yz;
  float open = min(min(${glsl(roof[0])} - under.y, over.y - ${glsl(shelf[0])}), min(${glsl(half[0])} - abs(under.x - ${glsl(OPENINGS.middle)}), ${glsl(half[1])} - abs(over.x - ${glsl(OPENINGS.middle)})));
  vec3 head = ${vector(head.at)} - at;
  float clear = length(head - way * max(dot(head, way), 0.0)) - ${glsl(head.radius)};
  clear = min(clear, min(min(${seats.backs.map((back) => `cabinSeat(seat, ${vector(back)})`).join(', ')}), cabinSeat(seat, ${vector(seats.rest)})));
  return smoothstep(-blur.x, blur.x, open) * smoothstep(-blur.y, blur.y, clear) * smoothstep(${pair(graze)}, way.z);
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
