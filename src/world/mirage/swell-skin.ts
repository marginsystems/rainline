import * as THREE from 'three';
import { STATION } from '../../../sim/mirage/course.ts';
import { SWELL } from '../../../sim/mirage/swell.ts';
import { surfaceMaps } from '../surfaces.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { BLAZE, finish, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { GROUND } from './ground.ts';
import { chevronTexture } from './murals.ts';
import { steelShader } from './steel-skin.ts';
import { SWELL_CURL, SWELL_DECK } from './swell-plan.ts';

export const SWELL_LOOK = {
  scan: 2.7, mean: 0.22, tint: [1.3, 1.24, 1.13],
  grain: [0.56, 0.44], tone: 0.2, rough: [0.94, 0.62],
  joint: { along: 0.03, across: 0.02, tar: 0.075, dark: 0.82, tone: [0.024, 0.024, 0.026] },
  runs: { along: 0.33, across: 0.026, from: [1.02, 1.5], share: 0.5, colour: [0.52, 0.45, 0.36] },
  rubber: { laterals: [-1.1, 0.75, 4.1, 5.95], wide: 0.32, strong: 0.34 },
  paint: { colour: [0.66, 0.64, 0.58], rough: 0.55, worn: [1.05, 1.5], kept: 0.62 },
  kerb: { from: 9.36, to: 9.94, block: 1.38, red: [0.44, 0.045, 0.028], white: [0.68, 0.66, 0.61], worn: [1.1, 1.6], kept: 0.55 },
  steel: { scan: 2.6, colour: [0.3, 0.305, 0.3], rough: 0.58, metal: 0.24 },
  board: { rough: 0.55, tint: 0xd8d4c8 },
} as const;

const BANDS = `float swellOff(float at, float every){ return (fract(at / every + 0.5) - 0.5) * every; }
float swellBand(float away, float reach, float soft){ return clamp((min(away + soft * 0.5, reach) - max(away - soft * 0.5, -reach)) / soft, 0.0, 1.0); }
float swellHash(vec2 cell){ return fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453); }`;

function slabBody(): string {
  const { mean, grain, tone, rough, joint, runs, rubber, paint, kerb } = SWELL_LOOK, { wide } = SWELL_CURL, { metres } = SWELL_DECK, { dash: [painted, every], laneLateral, lineLateral, lineWidth } = GROUND;
  const treads = rubber.laterals.map((lateral) => `exp(-pow(max(abs(swellAt.x - ${n(lateral)}) / ${n(rubber.wide)}, 0.0), 2.0))`).join(' + ');
  return `vec2 swellAt = vSwell, swellSoft = max(fwidth(vSwell), vec2(0.0005));
float swellFine = texture2D(map, vMapUv * 0.43 + 0.2).g / ${n(mean)}, swellBroad = texture2D(map, vMapUv * 0.067 + 0.5).g / ${n(mean)}, swellRun = texture2D(map, vec2(swellAt.y * ${n(runs.along)}, swellAt.x * ${n(runs.across)})).g / ${n(mean)};
vec2 swellCell = vec2(floor((swellAt.x - ${n(SWELL.hinge)}) / ${n(wide)}), floor((swellAt.y - ${n(SWELL.from)}) / ${n(metres)}));
vec2 swellGap = vec2(abs(swellOff(swellAt.x - ${n(SWELL.hinge)}, ${n(wide)})), abs(swellOff(swellAt.y - ${n(SWELL.from)}, ${n(metres)})));
float swellJoint = max(swellBand(swellGap.x, ${n(joint.across)}, swellSoft.x), swellBand(swellGap.y, ${n(joint.along)}, swellSoft.y));
float swellTar = max(swellBand(swellGap.x, ${n(joint.across + joint.tar)}, swellSoft.x), swellBand(swellGap.y, ${n(joint.along + joint.tar)}, swellSoft.y)) * smoothstep(0.85, 1.25, swellBroad * 0.5 + swellFine * 0.5);
diffuseColor.rgb *= (${n(grain[0])} + ${n(grain[1])} * swellBroad) * (1.0 + ${n(tone)} * (swellHash(swellCell) - 0.5) * 2.0);
diffuseColor.rgb *= mix(vec3(1.0), ${v(runs.colour)}, smoothstep(${n(runs.from[0])}, ${n(runs.from[1])}, swellRun) * ${n(runs.share)});
diffuseColor.rgb *= 1.0 - ${n(rubber.strong)} * min(${treads}, 1.0) * (0.7 + 0.3 * swellFine);
float swellDash = swellBand(swellOff(swellAt.y - ${n(STATION.shoreFrom + painted / 2)}, ${n(every)}), ${n(painted / 2)}, swellSoft.y);
float swellMark = max(swellBand(swellAt.x - ${n(lineLateral)}, ${n(lineWidth / 2)}, swellSoft.x), swellBand(abs(swellAt.x) - ${n(laneLateral)}, ${n(lineWidth / 2)}, swellSoft.x) * swellDash) * mix(1.0, ${n(paint.kept)}, smoothstep(${n(paint.worn[0])}, ${n(paint.worn[1])}, swellFine));
float swellKerb = swellBand(swellAt.x - ${n((kerb.from + kerb.to) / 2)}, ${n((kerb.to - kerb.from) / 2)}, swellSoft.x) * mix(1.0, ${n(kerb.kept)}, smoothstep(${n(kerb.worn[0])}, ${n(kerb.worn[1])}, swellFine));
float swellRed = swellBand(swellOff(swellAt.y - ${n(SWELL.from)}, ${n(kerb.block * 2)}), ${n(kerb.block / 2)}, swellSoft.y);
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(paint.colour)} * (0.84 + 0.16 * swellFine), swellMark);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(${v(kerb.white)}, ${v(kerb.red)}, swellRed) * (0.84 + 0.16 * swellFine), swellKerb);
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(joint.tone)}, max(swellJoint * ${n(joint.dark)}, swellTar * 0.55));
roughnessFactor = mix(mix(${n(rough[0])}, ${n(rough[1])}, swellTar), ${n(paint.rough)}, max(swellMark, swellKerb));
${DAY_FILL_GLSL}`;
}

export function slabSkin(shared: MirageUniforms): THREE.MeshStandardMaterial {
  const { scan, tint } = SWELL_LOOK;
  return finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / scan), color: new THREE.Color().setRGB(...tint), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), shared, 'swell-slab', {
    probes: true,
    vertex: { declare: 'varying vec2 vSwell;', body: 'vSwell = uv;' },
    declare: `varying vec2 vSwell;\n${BANDS}`,
    fragment: slabBody(),
  });
}

export function rackSkin(shared: MirageUniforms): THREE.MeshStandardMaterial {
  const { scan, colour, rough, metal } = SWELL_LOOK.steel, steel = steelShader(BLAZE.reach);
  return finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / scan), color: new THREE.Color().setRGB(...colour), roughness: rough, metalness: metal }), shared, 'swell-steel', {
    probes: true, vertex: steel.vertex, declare: steel.declare, normal: steel.normal, fragment: `${steel.fragment}\n${DAY_FILL_GLSL}`,
  });
}

export function boardSkin(shared: MirageUniforms): THREE.MeshStandardMaterial {
  const { rough, tint } = SWELL_LOOK.board;
  return finish(new THREE.MeshStandardMaterial({ map: chevronTexture(), color: tint, roughness: rough, side: THREE.DoubleSide }), shared, 'swell-board', { probes: true, fragment: DAY_FILL_GLSL });
}
