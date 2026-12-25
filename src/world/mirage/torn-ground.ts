import { glslNumber, glslVector } from './glsl.ts';
import { RISING } from './rise-plan.ts';

export const TORN = {
  opens: [0.06, 0.3],
  closes: [0.86, 1],
  apron: { metres: 17, lobes: [3, 5], uneven: 0.42, soft: 0.45, share: 0.9 },
  cracks: { count: 11, wide: 2.2, long: [13, 38], aside: 0.56, bends: [1.2, 0.11], straight: 9, soft: 0.3, inner: 0.62 },
  ring: { out: 0.6, wide: 1.5, wave: [0.9, 4] },
  earth: { tint: [0.03, 0.026, 0.0225], gain: 0.34 },
  deep: [0.0075, 0.007, 0.0066],
  crest: { metres: 1.6, lean: 0.62 },
} as const;

const { apron, cracks, crest, earth, ring } = TORN, TURN_ROUND = 6.28319;
const REACH = Math.max(apron.metres * (1 + apron.uneven), cracks.long[1]);

export const FEET: readonly (readonly [x: number, z: number, half: number, turn: number])[] = RISING.map(({ stand: [x, z], ledges }, i) => {
  const [across, along] = ledges[0] ?? [16, 16];
  return [x, z, +((across + along) / 4).toFixed(2), +((i * 0.618) % 1).toFixed(3)];
});

const edge = (axis: 0 | 1, side: 1 | -1): number => Math.round(Math.max(...FEET.map((foot) => side * foot[axis] + foot[2] + REACH))) * side;

export const TORN_BOX = { x: [edge(0, -1), edge(0, 1)], z: [edge(1, -1), edge(1, 1)] } as const;

const { x: boxX, z: boxZ } = TORN_BOX, glsl = glslNumber;

export const TORN_GLSL = `const vec4 TORN_FEET[${FEET.length}] = vec4[${FEET.length}](${FEET.map(glslVector).join(', ')});
void tearGround(inout vec3 colour, inout vec3 up, vec3 place, float print){
  float torn = smoothstep(${TORN.opens.map(glsl).join(', ')}, uTurn) * (1.0 - smoothstep(${TORN.closes.map(glsl).join(', ')}, uTurn));
  if (torn <= 0.0 || place.x < ${glsl(boxX[0])} || place.x > ${glsl(boxX[1])} || place.z < ${glsl(boxZ[0])} || place.z > ${glsl(boxZ[1])}) return;
  float raw = 0.0, deep = 0.0, soft = max(print, ${glsl(cracks.soft)});
  vec2 heave = vec2(0.0);
  int feet = uTurn < 1.0 ? ${FEET.length} : 0;
  for (int i = 0; i < feet; i++) {
    vec4 foot = TORN_FEET[i];
    vec2 off = place.xz - foot.xy;
    float metres = length(off), past = metres - foot.z;
    if (past > ${glsl(REACH)} || metres < 0.5) continue;
    float bearing = atan(off.y, off.x), turns = (bearing / ${TURN_ROUND} + 0.5) * ${glsl(cracks.count)}, cell = mod(floor(turns), ${glsl(cracks.count)});
    float chance = shardHash(vec2(cell, foot.w)), other = shardHash(vec2(foot.w + 3.7, cell));
    float bend = sin(metres * ${glsl(+(cracks.bends[1] * TURN_ROUND).toFixed(4))} + chance * ${TURN_ROUND}) * ${glsl(cracks.bends[0])} * smoothstep(0.0, ${glsl(cracks.straight)}, past);
    float across = (fract(turns) - 0.5 - (chance - 0.5) * ${glsl(cracks.aside)}) * ${glsl(+(TURN_ROUND / cracks.count).toFixed(5))} * metres + bend;
    float wide = ${glsl(cracks.wide)} * 0.5 * torn * clamp(1.0 - past / (mix(${cracks.long.map(glsl).join(', ')}, other) * torn), 0.0, 1.0), seen = clamp(wide / soft, 0.0, 1.0) * smoothstep(foot.z * ${glsl(cracks.inner)}, foot.z, metres);
    deep = max(deep, (1.0 - smoothstep(wide - soft * 0.5, wide + soft * 0.5, abs(across))) * seen);
    float around = abs(past - ${glsl(ring.out)} + sin(bearing * ${glsl(ring.wave[1])} + foot.w * 31.0) * ${glsl(ring.wave[0])}), gap = ${glsl(ring.wide * 0.5)} * torn;
    deep = max(deep, (1.0 - smoothstep(gap - soft * 0.5, gap + soft * 0.5, around)) * clamp(gap / soft, 0.0, 1.0));
    float rim = seen * (1.0 - smoothstep(wide, wide + ${glsl(crest.metres)}, abs(across))) * step(wide, abs(across));
    heave += vec2(-off.y, off.x) / metres * (across > 0.0 ? rim : -rim);
    float lobes = 1.0 + ${glsl(apron.uneven)} * sin(bearing * ${glsl(apron.lobes[0])} + foot.w * 40.0) * cos(bearing * ${glsl(apron.lobes[1])} + foot.w * 23.0);
    raw = max(raw, 1.0 - smoothstep(1.0 - ${glsl(apron.soft)}, 1.0, past / (${glsl(apron.metres)} * lobes * torn)));
  }
  float stony = dot(colour, vec3(0.2126, 0.7152, 0.0722));
  raw = clamp(raw + clamp(length(heave), 0.0, 1.0) * 0.6, 0.0, 1.0) * clamp(0.72 + stony * 2.4, 0.0, 1.0);
  colour = mix(colour, ${glslVector(earth.tint)} + colour * ${glsl(earth.gain)} * ${glslVector(earth.tint.map((part) => +(part / earth.tint[0]).toFixed(3)))}, raw * ${glsl(apron.share)} * torn);
  colour = mix(colour, ${glslVector(TORN.deep)}, deep * torn);
  up = normalize(up + vec3(heave.x, 0.0, heave.y) * ${glsl(crest.lean)} * torn);
}`;
