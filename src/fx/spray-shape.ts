import { SEA_LEVEL } from '../../sim/mirage/sky-way.ts';
import { CRAFT_PLACES } from '../world/craft-pose.ts';
import { glslNumber as number, glslVector as vector, glslVectors } from '../world/mirage/glsl.ts';
import { CRAFT_GLSL, HASH_GLSL } from './craft-light.ts';
import { lineIndex, WATERLINE_GLSL, type HullLineName } from './waterline.ts';

type Point = readonly [number, number, number];
type Span = readonly [number, number];

export interface SpraySource {
  readonly from: Point;
  readonly to: Point;
  readonly out: Span;
  readonly up: Span;
  readonly carry: Span;
  readonly bend: number;
  readonly drag: number;
  readonly lasts: number;
  readonly metres: number;
  readonly opacity: number;
  readonly round: number;
  readonly line: HullLineName | null;
}

const { sponsonNose, sponsonStern, waterJet } = CRAFT_PLACES, OUTER = sponsonNose[0] + 0.13;

export const SPRAY_SOURCES = {
  tip: { from: [OUTER, 0.02, sponsonNose[2] - 0.08], to: [OUTER + 0.02, 0.02, -1.7], out: [8.4, 5], up: [9.8, 5.4], carry: [0.5, 0.48], bend: 0.8, drag: 4.6, lasts: 0.52, metres: 1.5, opacity: 0.97, round: 0, line: 'sponson' },
  edge: { from: [0.3, 0.02, 2.5], to: [0.7, 0.02, -1.5], out: [11.5, 6.5], up: [5, 2.6], carry: [0.36, 0.4], bend: 0.85, drag: 4.8, lasts: 0.44, metres: 1.5, opacity: 0.7, round: 0, line: 'keel' },
  skirt: { from: [OUTER, 0.02, 1.2], to: [OUTER, 0.02, sponsonStern[2]], out: [10.2, 6], up: [7.4, 4], carry: [0.4, 0.42], bend: 0.8, drag: 4.6, lasts: 0.42, metres: 1.5, opacity: 0.8, round: 0, line: 'sponson' },
  stern: { from: [waterJet[0] - 0.1, waterJet[1], waterJet[2]], to: [waterJet[0] + 0.1, waterJet[1], waterJet[2]], out: [-3.4, 4.6], up: [11.5, 9.5], carry: [0.02, 0.08], bend: 1, drag: 3, lasts: 0.4, metres: 1.3, opacity: 0.8, round: 0.3, line: null },
} as const satisfies Readonly<Record<string, SpraySource>>;

export const THROW = {
  gravity: 9.81,
  runs: [7, 40],
  soft: [0.34, 1],
  turn: { outside: 0.72, up: 0.6 },
  pulse: { metres: [2.7, 0.8], range: [0.56, 1.34], out: 0.5 },
  slam: { full: 7, up: 0.6, out: 0.35, more: 0.5 },
  rises: 0.04,
  wets: { full: 0.4, least: 0.5 },
  low: { half: [0.8, 3.6], along: [-5, 5.6], out: [2, 10], up: [1.6, 6.4], carry: [0.3, 0.74], drag: 2.2 },
  drips: { half: 1.05, high: [0.18, 0.82], along: 2.15, out: 1.3, up: [-0.4, 1.1], carry: [0.72, 0.94], share: 0.4, drag: 1.1 },
  crown: {
    bow: [0.35, 0.05, 2.3], side: [1.9, 0.05, 1.5], aft: [1.35, 0.05, -1.7],
    turn: [16, 118], over: 0.2, quick: 0.72, out: [4, 14], up: [1.8, 11], carry: [0.86, 0.36], carried: 0.72, drag: 1.45, lasts: 1.05,
    front: [0.5, 0.42], back: [0.72, 0.5], fingers: [[9, 0.2], [23, 0.16]], strength: [0.55, 0.45],
  },
} as const;

const { slam, low, drips, crown, pulse, turn, wets } = THROW, pair = (values: readonly number[]): string => values.map(number).join(', '), all = Object.values(SPRAY_SOURCES) as readonly SpraySource[];
const vectors4 = (name: string, values: readonly (readonly number[])[]): string => `const vec4 ${name}[${values.length}] = vec4[${values.length}](${values.map(vector).join(', ')});`;

export const SOURCE_COUNT = all.length;

export const THROW_GLSL = `${CRAFT_GLSL}
${HASH_GLSL}
${WATERLINE_GLSL}
const float SEA = ${number(SEA_LEVEL)};
${glslVectors('SOURCE_FROM', all.map(({ from }) => from))}
${glslVectors('SOURCE_TO', all.map(({ to }) => to))}
${vectors4('SOURCE_THROW', all.map(({ out, up }) => [...out, ...up]))}
${vectors4('SOURCE_HOLD', all.map(({ carry, bend, drag }) => [...carry, bend, drag]))}
${vectors4('SOURCE_LOOK', all.map(({ lasts, metres, opacity, round }) => [lasts, metres, opacity, round]))}
const int SOURCE_LINE[${all.length}] = int[${all.length}](${all.map(({ line }) => (line ? lineIndex(line) : -1)).join(', ')});
struct Strike { vec3 from; vec3 speed; vec3 ahead; vec3 beside; vec3 fans; float drag; float keep; float metre; float hard; };
vec3 flown(vec3 from, vec3 speed, float drag, float age, out vec3 now){
  float gone = exp(-drag * age);
  vec3 fall = vec3(0.0, -${number(THROW.gravity)} / drag, 0.0);
  now = (speed - fall) * gone + fall;
  return from + (speed - fall) * (1.0 - gone) / drag + fall * age;
}
Strike nothing(){ return Strike(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0), 1.0, 0.0, 0.0, 0.0); }
Strike struck(int source, float side, float v, float back){
  vec4 at = trailMix(0, back), run = trailMix(1, back), force = trailMix(2, back), more = trailMix(3, back), pushes = SOURCE_THROW[source], hold = SOURCE_HOLD[source];
  float pace = smoothstep(${pair(THROW.runs)}, run.z), hit = clamp(force.z / ${number(slam.full)}, 0.0, 1.0), outside = 1.0 - ${number(turn.outside)} * more.w * side;
  mat3 pose = poseOf(at.w, run.w, force.x), facing = poseOf(at.w, 0.0, 0.0);
  vec3 mirror = vec3(side, 1.0, 1.0), first = SOURCE_FROM[source], last = SOURCE_TO[source];
  int line = SOURCE_LINE[source];
  float wetted = 1.0;
  if (line >= 0) {
    float cut = cutsAt(line, pose, at.y - SEA, side);
    wetted = smoothstep(0.0, ${number(wets.full)}, cut - HULL_LINE[line].z);
    first.z = min(first.z, cut);
    last.z = min(last.z, first.z - ${number(wets.least)});
  }
  vec3 local = mix(first, last, v);
  float bent = pow(max(v, 0.0), hold.z), steep = hold.z * pow(max(v, 0.02), hold.z - 1.0), seed = float(source) * 31.0 + side * 7.0, metre = run.x + local.z;
  float beat = mix(${pair(pulse.range)}, wander(metre / ${number(pulse.metres[0])} + seed) * 0.62 + wander(metre / ${number(pulse.metres[1])} + seed * 1.7) * 0.38);
  vec3 gain = vec3(outside * mix(1.0, beat, ${number(pulse.out)}) * (1.0 + ${number(slam.out)} * hit), mix(1.0, outside, ${number(turn.up)}) * beat * (1.0 + ${number(slam.up)} * hit), 1.0) * vec3(mix(${pair(THROW.soft)}, pace), mix(${pair(THROW.soft)}, pace), run.z);
  vec3 push = vec3(mix(pushes.x, pushes.y, bent), mix(pushes.z, pushes.w, bent), mix(hold.x, hold.y, v)) * gain * mirror;
  Strike made;
  made.from = at.xyz + pose * (local * mirror);
  made.from.y = line < 0 ? max(made.from.y, SEA + 0.02) : SEA + 0.02;
  made.speed = facing * push;
  made.ahead = facing * vec3(0.0, 0.0, run.z);
  made.beside = facing * ((last - first) * mirror);
  made.fans = facing * (vec3((pushes.y - pushes.x) * steep, (pushes.w - pushes.z) * steep, hold.y - hold.x) * gain * mirror);
  made.drag = hold.w;
  made.keep = wetted * force.y * pace * (0.72 + ${number(slam.more)} * hit + 0.25 * abs(more.w));
  made.metre = metre;
  made.hard = 0.0;
  return made;
}
Strike torn(float side, vec4 luck, float back){
  vec4 at = trailMix(0, back), run = trailMix(1, back), force = trailMix(2, back), more = trailMix(3, back);
  mat3 pose = poseOf(at.w, run.w, force.x), facing = poseOf(at.w, 0.0, 0.0);
  vec3 local, push;
  Strike made = nothing();
  made.metre = run.x;
  if (more.x > 0.002) {
    local = vec3(side * mix(${pair(low.half)}, luck.x), 0.0, mix(${pair(low.along)}, luck.y));
    push = vec3(side * mix(${pair(low.out)}, luck.z), mix(${pair(low.up)}, luck.w), run.z * mix(${pair(low.carry)}, luck.y));
    made.keep = more.x;
    made.hard = -1.0;
    made.drag = ${number(low.drag)};
  } else if (more.z > 0.002) {
    local = vec3(side * ${number(drips.half)} * (0.35 + 0.65 * luck.x), mix(${pair(drips.high)}, luck.w), (luck.y * 2.0 - 1.0) * ${number(drips.along)});
    push = vec3(side * ${number(drips.out)} * luck.z, mix(${pair(drips.up)}, luck.z), run.z * mix(${pair(drips.carry)}, luck.x));
    made.keep = more.z * more.z * ${number(drips.share)};
    made.hard = 1.0;
    made.drag = ${number(drips.drag)};
  } else return made;
  made.from = at.xyz + pose * local;
  if (made.hard < 0.5) made.from.y = SEA + 0.05 + 0.12 * luck.w;
  made.speed = facing * push;
  return made;
}
float crownBorn(float u){ return uBurst[uBody].w + u * ${number(crown.over)}; }
Strike crowned(float side, float v, float u, vec4 luck){
  float born = min(crownBorn(u), uClock), back = trailSince(born), force = ${number(crown.strength[0])} + ${number(crown.strength[1])} * uBurstForce[uBody].x;
  vec4 at = trailMix(0, back);
  float speed = trailMix(1, back).z, quick = pow(max(1.0 - u, 0.0), ${number(crown.quick)}), angle = radians(mix(${pair(crown.turn)}, v)), seed = side * 41.0 + 100.0;
  float finger = 1.0 + (${crown.fingers.map(([count, share], i) => `(wander(v * ${number(count)} + seed + ${number(i * 13)}) - 0.5) * ${number(share * 2)}`).join(' + ')}) * quick;
  float tall = (1.0 - ${number(crown.front[0])} * (1.0 - smoothstep(0.0, ${number(crown.front[1])}, v))) * (1.0 - ${number(crown.back[0])} * smoothstep(${number(crown.back[1])}, 1.0, v));
  mat3 facing = poseOf(at.w, 0.0, 0.0);
  vec3 mirror = vec3(side, 1.0, 1.0), local = mix(mix(${vector(crown.bow)}, ${vector(crown.side)}, v), mix(${vector(crown.side)}, ${vector(crown.aft)}, v), v);
  float out2 = mix(${pair(crown.out)}, quick) * finger * force, up = mix(${pair(crown.up)}, quick) * tall * finger * force;
  Strike made = nothing();
  made.from = at.xyz + facing * (local * mirror);
  made.from.y = SEA + 0.02;
  made.speed = facing * (vec3(sin(angle) * out2, up, cos(angle) * out2 + speed * mix(${pair(crown.carry)}, v) * mix(${number(crown.carried)}, 1.0, quick)) * mirror);
  made.speed *= mix(vec3(1.0), vec3(0.86) + 0.28 * luck.xyz, luck.w);
  made.drag = ${number(crown.drag)};
  made.keep = 1.0;
  made.metre = v * 7.0 + side * 3.0;
  return made;
}`;
