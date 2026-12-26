import * as THREE from 'three';
import { STATION } from '../../../sim/mirage/course.ts';
import { SWELL } from '../../../sim/mirage/swell.ts';
import { surfaceMaps } from '../surfaces.ts';
import { BROOM_PARS, broomBody, broomColour, broomMaps } from './broom.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { BLAZE, finish, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { GROUND } from './ground.ts';
import { chevronTexture } from './murals.ts';
import { steelShader } from './steel-skin.ts';
import { SWELL_CURL, SWELL_DECK } from './swell-plan.ts';

export const SWELL_LOOK = {
  albedo: [0.13, 0.132, 0.123],
  relief: 1.25,
  rough: [0.93, 0.8],
  joint: { along: 0.026, across: 0.013, dark: 0.7, least: 0.5, run: 2.3, tone: [0.05, 0.049, 0.046], stain: { along: 0.1, across: 0.09, dark: 0.14, run: 1.7 } },
  groove: { lateral: -2.2, wide: 2, dark: 0.15 },
  skids: { dark: 0.5, sets: [{ lateral: -0.6, metres: 71, seed: 11 }, { lateral: 1.8, metres: 97, seed: 23 }] },
  dust: { from: [7.1, 9.2], stray: 2.4, colour: [0.172, 0.161, 0.136], share: 0.34 },
  paint: { colour: [0.62, 0.61, 0.57], rough: 0.55, worn: [0.06, 0.42], kept: 0.6, track: 0.3 },
  kerb: { from: 9.36, to: 9.94, block: 1.38, red: [0.36, 0.03, 0.02], white: [0.6, 0.59, 0.555], worn: [0.08, 0.5], kept: 0.6 },
  steel: { scan: 2.6, colour: [0.3, 0.305, 0.3], rough: 0.58, metal: 0.24 },
  board: { rough: 0.55, tint: 0xd8d4c8 },
} as const;

const SLAB = [SWELL_CURL.wide, SWELL_DECK.metres] as const, LANE = (GROUND.laneLateral + GROUND.lineLateral) / 2;

export function slabBody(): string {
  const { rough, joint, groove, skids, dust, paint, kerb } = SWELL_LOOK, { stain } = joint, [wide, metres] = SLAB, { dash: [painted, every], laneLateral, lineLateral, lineWidth } = GROUND;
  const marks = skids.sets.map(({ lateral, metres: long, seed }) => `broomSkid(vec2(swellAt.x - ${n(lateral)}, swellAt.y), ${n(long)}, ${n(seed)}, swellSoft.x)`).join(', ');
  return `vec2 swellAt = vSwell, swellSoft = max(fwidth(vSwell), vec2(0.0005)), swellIn = swellAt - ${v([SWELL.hinge, SWELL.from])};
${broomBody({ at: 'swellAt', soft: 'swellSoft', inside: 'swellIn', slab: SLAB, lanes: [0, LANE] })}
vec2 swellGap = abs(vec2(broomOff(swellIn.x, ${n(wide)}), broomOff(swellIn.y, ${n(metres)})));
float swellJoint = max(broomLine(swellGap.x, ${n(joint.across)}, swellSoft.x), broomLine(swellGap.y, ${n(joint.along)}, swellSoft.y)) * mix(${n(joint.least)}, 1.0, broomEven((swellAt.x + swellAt.y) / ${n(joint.run)}, 47.0, (swellSoft.x + swellSoft.y) / ${n(joint.run)}));
float swellStain = max(broomStain(swellGap.x, ${n(stain.across)}, swellSoft.x) * broomEven(swellAt.y / ${n(stain.run)}, 71.0, swellSoft.y / ${n(stain.run)}), broomStain(swellGap.y, ${n(stain.along)}, swellSoft.y) * broomEven(swellAt.x / ${n(stain.run)}, 83.0, swellSoft.x / ${n(stain.run)}));
float swellUsed = (swellAt.x - ${n(groove.lateral)}) / ${n(groove.wide)}, swellGroove = exp(-swellUsed * swellUsed) * clamp(1.0 + broomBand * 2.0, 0.0, 1.6);
float swellSkids = max(${marks});
diffuseColor.rgb *= broomTone * (1.0 - ${n(stain.dark)} * swellStain) * (1.0 - ${n(groove.dark)} * swellGroove) * (1.0 - ${n(skids.dark)} * swellSkids * clamp(0.85 - broomNear * 0.4, 0.4, 1.0));
float swellDust = smoothstep(${dust.from.map(n).join(', ')}, swellAt.x + broomBand * ${n(dust.stray)}) * ${n(dust.share)};
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(dust.colour)} * (1.0 + broomCoarse * 0.4), swellDust);
float swellThin = broomNear * 0.4 + broomCoarse * 0.6 + broomBand * 0.5;
float swellDash = broomLine(broomOff(swellAt.y - ${n(STATION.shoreFrom + painted / 2)}, ${n(every)}), ${n(painted / 2)}, swellSoft.y);
float swellMark = max(broomLine(swellAt.x - ${n(lineLateral)}, ${n(lineWidth / 2)}, swellSoft.x), broomLine(abs(swellAt.x) - ${n(laneLateral)}, ${n(lineWidth / 2)}, swellSoft.x) * swellDash) * mix(1.0, ${n(paint.kept)}, smoothstep(${paint.worn.map(n).join(', ')}, swellThin + broomLane * ${n(paint.track)})) * (1.0 - 0.5 * swellSkids);
float swellKerb = broomLine(swellAt.x - ${n((kerb.from + kerb.to) / 2)}, ${n((kerb.to - kerb.from) / 2)}, swellSoft.x) * mix(1.0, ${n(kerb.kept)}, smoothstep(${kerb.worn.map(n).join(', ')}, swellThin));
float swellRed = broomLine(broomOff(swellIn.y, ${n(kerb.block * 2)}), ${n(kerb.block / 2)}, swellSoft.y);
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(paint.colour)} * (1.0 + broomCoarse * 0.25), swellMark);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(${v(kerb.white)}, ${v(kerb.red)}, swellRed) * (1.0 + broomCoarse * 0.25), swellKerb);
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(joint.tone)}, swellJoint * ${n(joint.dark)});
roughnessFactor = mix(mix(${n(rough[0])}, ${n(rough[1])}, clamp(broomLane + swellSkids + swellGroove * 0.5, 0.0, 1.0)), ${n(paint.rough)}, max(swellMark, swellKerb));
${DAY_FILL_GLSL}`;
}

export function slabSkin(shared: MirageUniforms): THREE.MeshStandardMaterial {
  const { albedo, relief } = SWELL_LOOK;
  return finish(new THREE.MeshStandardMaterial({ ...broomMaps(), color: broomColour(albedo), roughness: 1, normalScale: new THREE.Vector2(relief, relief), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), shared, 'swell-slab', {
    probes: true,
    vertex: { declare: 'varying vec2 vSwell;', body: 'vSwell = uv;' },
    declare: `varying vec2 vSwell;\n${BROOM_PARS}`,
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
