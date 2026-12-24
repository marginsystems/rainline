import { clamp, smoothstep } from '../../../sim/math.ts';
import { glslNumber } from './glsl.ts';

export const TURNING = {
  rise: { metres: 160, waits: 0.35 },
  sink: { metres: 46, waits: 0.25, takes: 0.6 },
  farMetres: 900,
  sky: { lags: 0.5, high: 1.6 },
  streetLevel: -0.35,
} as const;

export type Belongs = 'day' | 'night' | 'both';

const { rise, sink, farMetres, sky } = TURNING;
const distant = (away: number): number => clamp(away / farMetres, 0, 1);

export function riseLift(turned: number, away: number): number {
  const rest = 1 - clamp((turned - rise.waits * distant(away)) / (1 - rise.waits), 0, 1);
  return -rise.metres * rest ** 3;
}

export function sinkLift(turned: number, away: number): number {
  return -sink.metres * clamp((turned - sink.waits * distant(away)) / sink.takes, 0, 1) ** 3;
}

export function nightAt(turned: number, up: number): number {
  return smoothstep(0, 1, turned * (1 + sky.lags) - sky.lags * (1 - clamp(up * sky.high, 0, 1)));
}

export const TURN_GLSL = `uniform float uTurn;
float shardHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float nightAt(vec3 dir){
  return smoothstep(0.0, 1.0, uTurn * ${glslNumber(1 + sky.lags)} - ${glslNumber(sky.lags)} * (1.0 - clamp(dir.y * ${glslNumber(sky.high)}, 0.0, 1.0)));
}`;

export const LIFT_GLSL = `float riseLift(float away){
  float rest = 1.0 - clamp((uTurn - ${glslNumber(rise.waits)} * clamp(away / ${glslNumber(farMetres)}, 0.0, 1.0)) / ${glslNumber(1 - rise.waits)}, 0.0, 1.0);
  return ${glslNumber(-rise.metres)} * rest * rest * rest;
}
float sinkLift(float away){
  float gone = clamp((uTurn - ${glslNumber(sink.waits)} * clamp(away / ${glslNumber(farMetres)}, 0.0, 1.0)) / ${glslNumber(sink.takes)}, 0.0, 1.0);
  return ${glslNumber(-sink.metres)} * gone * gone * gone;
}`;

const GONE = 'gl_Position = vec4(2.0, 2.0, 2.0, 1.0);';
const LEAVES: Readonly<Record<Belongs, string>> = { day: `if (uTurn >= 1.0) ${GONE}`, night: `if (uTurn <= 0.0) ${GONE}`, both: '' };

export function liftVertex(belongs: Belongs, cut: string, holds?: string): string {
  const lift = belongs === 'day' ? 'sinkLift(turnAway)' : belongs === 'night' ? 'riseLift(turnAway)' : `(${cut} > 0.5 ? sinkLift(turnAway) : ${cut} < -0.5 ? riseLift(turnAway) : 0.0)`;
  return `if (uTurn > 0.0 && uTurn < 1.0) {
  float turnAway = distance(vMirage.xz, cameraPosition.xz), turnLift = ${lift};
  ${holds ? `turnLift = max(turnLift, ${holds});` : ''}
  mvPosition.xyz += viewMatrix[1].xyz * turnLift;
  gl_Position = projectionMatrix * mvPosition;
}
${LEAVES[belongs]}`;
}

export const cutFragment = (cut: string): string => `if (uTurn >= 1.0 ? ${cut} > 0.5 : uTurn <= 0.0 && ${cut} < -0.5) discard;`;
