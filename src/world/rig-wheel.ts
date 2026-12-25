import * as THREE from 'three';
import type { RigName } from './rig-dress.ts';

export const RIG_WHEEL = {
  hubs: { truck: [0.364, 1.79, -1.554], van: [0.356, 1.775, -1.36], bus: [0.465, 2.805, -2.06] },
  kinds: {
    truck: { holes: 8, nuts: 8, cap: 0.17, bolts: 0.265, slots: 0.425, front: 0.42, rear: -0.6, tone: 1 },
    van: { holes: 10, nuts: 5, cap: 0.16, bolts: 0.25, slots: 0.44, front: -0.3, rear: -0.3, tone: 1 },
    bus: { holes: 8, nuts: 10, cap: 0.2, bolts: 0.295, slots: 0.44, front: 0.36, rear: -0.55, tone: 0.95 },
  },
  steps: 32,
  rim: 0.615,
  least: 0.006,
  melt: [0.035, 0.1],
  side: [0.1, 0.35],
  hole: [0.062, 0.042],
  nut: [0.028, 0.028],
  seat: 1.75,
  flange: { at: 0.345, wide: 0.011, dark: 0.34 },
  gutter: { at: 0.545, wide: 0.022, dark: 0.78 },
  bead: { at: 0.632, wide: 0.014, dark: 0.7 },
  ribs: { at: [0.71, 0.9], wide: 0.009, dark: 0.4 },
  lip: { from: 0.558, to: 0.575, inner: -0.5, outer: 0.9 },
  steel: [0.37, 0.362, 0.344],
  bolt: [0.17, 0.142, 0.11],
  cap: [0.15, 0.146, 0.138],
  grit: { colour: [0.115, 0.085, 0.06], least: 0.12, most: 0.5 },
  hollow: [0.008, 0.008, 0.008],
  rubber: [0.0165, 0.016, 0.0155],
  dust: { colour: [0.13, 0.115, 0.094], wall: 0.03, shoulder: 0.13, tread: 0.1 },
  tread: { share: 0.4, lift: 0.006, most: 0.04 },
  rough: { steel: 0.38, rubber: 0.95 },
  metal: 0.5,
  matt: { steel: 0.8, rubber: 0.3 },
  room: { steel: 0.96, rubber: 0.44 },
  recess: { low: -0.3, high: 0.55, flat: 0.2, deep: 0.4 },
  arch: { from: 0.1, to: 1, most: 0.34, reach: [1.5, 1.72], outward: [0.3, 0.6], toward: [-0.5, 0.2], inner: [0.76, 0.86], broader: 0.12, tone: 0.16, room: 0.2 },
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const vec3 = (value: readonly number[]): string => `vec3(${value.map(glsl).join(', ')})`;
const range = (value: readonly number[]): string => value.map(glsl).join(', ');
const TURN = glsl(Math.PI * 2);

export function rigWheelRows(name: RigName): THREE.Vector4[] {
  const { holes, nuts, cap, bolts, slots, front, rear, tone } = RIG_WHEEL.kinds[name];
  return [new THREE.Vector4(holes, nuts, cap, bolts), new THREE.Vector4(slots, front, rear, tone)];
}

export function roundShare(q: number, many: number, at: number, [wide, high]: readonly [number, number]): number {
  const up = (q - at) / high;
  return Math.min(Math.sqrt(Math.max(1 - up * up, 0)) * wide * 2 * many / (Math.PI * 2 * Math.max(q, 0.05)), 1);
}

const { rim, hole, nut, seat, flange, gutter, bead, ribs, lip, grit, dust, tread, rough, matt, room, recess, arch, melt, side } = RIG_WHEEL;

export const RIG_WHEEL_GLSL = `
uniform vec4 uWheel[2];
float rigMatt = 1.0;
vec2 rigTurned(vec2 way, float turn){ return vec2(way.x * cos(turn) - way.y * sin(turn), way.x * sin(turn) + way.y * cos(turn)); }
float rigRound(float turn, float many, float q, float at, vec2 size, float soft, float blur){
  float arc = (fract(turn * many + 0.5) - 0.5) * ${TURN} / many * q, high = (q - at) / size.y, edge = soft / min(size.x, size.y);
  float crisp = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, length(vec2(arc / size.x, high)));
  return mix(crisp, min(sqrt(max(1.0 - high * high, 0.0)) * size.x * 2.0 * many / (${TURN} * max(q, 0.05)), 1.0), blur);
}
float rigBand(float q, float at, float wide, float soft){
  float reach = max(wide, soft), off = (q - at) / reach;
  return exp(-off * off) * wide / reach;
}
float rigWell(vec3 rest, vec3 way){
  vec2 front = rest.yz - uHubs.xy, rear = rest.yz - uHubs.xz, near = dot(front, front) < dot(rear, rear) ? front : rear;
  float outward = way.x * (rest.x < 0.0 ? -1.0 : 1.0), broader = abs(uRig.x - 1.0) < 0.5 ? 0.0 : ${glsl(arch.broader)};
  float away = max(length(near), 0.001), toward = -dot(way.yz, near) / away;
  return (1.0 - smoothstep(${range(arch.reach)}, away / max(uHubs.x, 0.01))) * max((1.0 - smoothstep(${range(arch.outward)}, outward)) * smoothstep(${range(arch.toward)}, toward), 1.0 - smoothstep(${range(arch.inner)}, abs(rest.x) - broader));
}
void rigWheel(vec3 rest, vec3 way, vec4 cloud, inout vec3 base, inout float rough, inout float metal, inout vec3 facing){
  float outward = rest.x < 0.0 ? -1.0 : 1.0, ahead = rest.z > 0.5 * (uHubs.y + uHubs.z) ? 1.0 : 0.0, wide = max(uHubs.x, 0.01);
  vec2 spot = rest.yz - vec2(uHubs.x, mix(uHubs.z, uHubs.y, ahead)), stand = rigTurned(spot, vRig.w);
  float q = length(spot) / wide, turn = atan(spot.y, spot.x + 0.00001) / ${TURN}, soft = max(max(length(dFdx(rest)), length(dFdy(rest))) / wide, ${glsl(RIG_WHEEL.least)});
  float spun = min(floor(vRig.w / ${TURN}) / ${glsl(RIG_WHEEL.steps)}, 1.0) * uRig.z, blur = max(spun, smoothstep(${range(melt)}, soft)), upper = stand.x / wide;
  float side = smoothstep(${range(side)}, way.x * outward), disc = 1.0 - smoothstep(${glsl(rim)} - soft, ${glsl(rim)} + soft, q), grime = mix(cloud.r, 0.5, blur), deep = mix(uWheel[1].z, uWheel[1].y, ahead);
  float hole = rigRound(turn, uWheel[0].x, q, uWheel[1].x, vec2(${range(hole)}), soft, blur);
  float bolt = rigRound(turn + 0.5 / uWheel[0].y, uWheel[0].y, q, uWheel[0].w, vec2(${range(nut)}), soft, blur), seat = rigRound(turn + 0.5 / uWheel[0].y, uWheel[0].y, q, uWheel[0].w, vec2(${range(nut.map((size) => size * seat))}), soft, blur);
  float cap = 1.0 - smoothstep(uWheel[0].z - soft, uWheel[0].z + soft, q), wall = clamp((q - ${glsl(rim)}) / ${glsl(1 - rim)}, 0.0, 1.0);
  float gutter = rigBand(q, ${glsl(gutter.at)}, ${glsl(gutter.wide)}, soft), flange = rigBand(q, ${glsl(flange.at)}, ${glsl(flange.wide)}, soft) + rigBand(q, uWheel[0].z, ${glsl(flange.wide)}, soft);
  vec3 steel = mix(${vec3(RIG_WHEEL.steel)} * uWheel[1].w, ${vec3(RIG_WHEEL.cap)}, cap);
  steel = mix(steel, ${vec3(grit.colour)}, mix(${glsl(grit.least)}, ${glsl(grit.most)}, grime) * (1.0 + 0.5 * seat));
  steel = mix(steel * (1.0 - 0.5 * seat), ${vec3(RIG_WHEEL.bolt)}, bolt * 0.85);
  steel *= (1.0 - ${glsl(gutter.dark)} * gutter) * (1.0 - ${glsl(flange.dark)} * min(flange, 1.0));
  steel = mix(steel, ${vec3(RIG_WHEEL.hollow)}, hole * 0.95);
  float grooves = rigBand(q, ${glsl(ribs.at[0])}, ${glsl(ribs.wide)}, soft) + rigBand(q, ${glsl(ribs.at[1])}, ${glsl(ribs.wide)}, soft);
  vec3 rubber = ${vec3(RIG_WHEEL.rubber)} * (1.0 - ${glsl(ribs.dark)} * min(grooves, 1.0)) * (1.0 - ${glsl(bead.dark)} * rigBand(q, ${glsl(bead.at)}, ${glsl(bead.wide)}, soft));
  rubber = mix(rubber, ${vec3(dust.colour)}, ${glsl(dust.wall)} + ${glsl(dust.shoulder)} * grime * smoothstep(0.3, 1.0, wall));
  vec3 tread = mix(min(base * ${glsl(tread.share)} + ${glsl(tread.lift)}, vec3(${glsl(tread.most)})), ${vec3(dust.colour)}, ${glsl(dust.tread)} * (0.4 + grime));
  float metalShare = disc * side, dish = smoothstep(${glsl(flange.at)}, ${glsl(flange.at + 0.05)}, q) * (1.0 - smoothstep(0.5, 0.53, q)), well = smoothstep(0.5, 0.53, q) * (1.0 - smoothstep(${glsl(lip.from)}, ${glsl(lip.to)}, q));
  float lean = cap * 1.1 * q / max(uWheel[0].z, 0.01) + dish * deep - 0.9 * well + disc * smoothstep(${glsl(lip.from)}, ${glsl(lip.to)}, q) * mix(${glsl(lip.inner)}, ${glsl(lip.outer)}, clamp((q - ${glsl(lip.from)}) / ${glsl(rim - lip.from)}, 0.0, 1.0)) + (1.0 - disc) * mix(-0.35, 0.75, wall);
  vec3 axle = cross(vRigUp, vRigAhead) * outward, radial = (vRigUp * stand.x + vRigAhead * stand.y) / max(length(stand), 0.001);
  facing = normalize(mix(facing, normalize(axle + radial * lean), side * mix(0.5, 0.92, disc)) + axle * 0.001);
  base = mix(mix(mix(tread, rubber, side), ${vec3(RIG_WHEEL.hollow)}, disc * (1.0 - side)), steel, metalShare);
  rough = mix(${glsl(rough.rubber)}, ${glsl(rough.steel)} + 0.2 * grime, metalShare);
  metal = ${glsl(RIG_WHEEL.metal)} * metalShare * (1.0 - hole);
  rigMatt = mix(${glsl(matt.rubber)}, ${glsl(matt.steel)} * (1.0 - hole), metalShare);
  rigShade = mix(0.8, (1.0 - 0.85 * hole) * (1.0 - 0.6 * gutter), metalShare);
  rigRoom = mix(${glsl(room.rubber)}, ${glsl(room.steel)}, metalShare) * (1.0 - ${glsl(arch.most)} * smoothstep(${glsl(arch.from)}, ${glsl(arch.to)}, upper)) * (1.0 - (deep < 0.0 ? ${glsl(recess.deep)} : ${glsl(recess.flat)}) * metalShare * (1.0 - smoothstep(0.53, 0.58, q)) * smoothstep(${glsl(recess.low)}, ${glsl(recess.high)}, upper));
}`;
