import { clamp } from '../../sim/math.ts';
import { CRAFT } from '../world/craft-pose.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';

const { sponson, keel } = CRAFT;

export interface HullLine {
  readonly aside: number;
  readonly deep: number;
  readonly tail: number;
  readonly knee: number;
  readonly nose: number;
  readonly rise: number;
}

export const WATERLINE = {
  least: 0.03,
  piles: 0.045,
  lines: {
    sponson: { aside: sponson.at[0], deep: sponson.at[1] - sponson.half[1], tail: sponson.tail, knee: 1.1, nose: 1.66, rise: 0.16 },
    keel: { aside: 0, deep: keel.deep, tail: keel.sections.Aft[0], knee: 0.6, nose: 2.5, rise: 0.07 },
  },
} as const satisfies { readonly least: number; readonly piles: number; readonly lines: Readonly<Record<string, HullLine>> };

export type HullLineName = keyof typeof WATERLINE.lines;

const all = Object.values(WATERLINE.lines) as readonly HullLine[];

export const lineIndex = (name: HullLineName): number => Object.keys(WATERLINE.lines).indexOf(name);

export function cutsAt({ aside, deep, tail, knee, nose, rise }: HullLine, high: number, pitch: number, roll: number, side: number): number {
  const level = high - WATERLINE.piles + Math.cos(pitch) * (Math.sin(roll) * aside * side + Math.cos(roll) * deep), slope = Math.max(-Math.sin(pitch), WATERLINE.least), at = -level / slope;
  return clamp(at > knee ? knee + (at - knee) * slope / (slope + rise) : at, tail, nose);
}

export const WATERLINE_GLSL = `const vec4 HULL_LINE[${all.length}] = vec4[${all.length}](${all.map(({ aside, deep, tail, nose }) => vector([aside, deep, tail, nose])).join(', ')});
const vec2 HULL_BEND[${all.length}] = vec2[${all.length}](${all.map(({ knee, rise }) => `vec2(${number(knee)}, ${number(rise)})`).join(', ')});
float cutsAt(int line, mat3 pose, float high, float side){
  vec4 edge = HULL_LINE[line];
  vec2 bend = HULL_BEND[line];
  float slope = max(pose[2].y, ${number(WATERLINE.least)}), at = -(high - ${number(WATERLINE.piles)} + pose[0].y * edge.x * side + pose[1].y * edge.y) / slope;
  return clamp(at > bend.x ? bend.x + (at - bend.x) * slope / (slope + bend.y) : at, edge.z, edge.w);
}`;
