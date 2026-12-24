import { glslNumber as n, glslVector as v } from './glsl.ts';

export const SKIN = { plain: 0, plate: 1, laced: 2, girder: 3, cover: 4, tower: 5, gusset: 6, grid: 7 } as const;

export type Corner = readonly [number, number];

export const GUSSET = {
  thick: 0.03,
  large: [[1.38, -0.3], [1.38, 0.53], [1.06, 1.03], [0.3, 1.2]],
  small: [[0.46, -0.3], [0.46, 0.62], [0.3, 0.86]],
  rows: { rim: 0.075, chord: 0.2, web: 0.11, brace: 0.115, from: 0.42 },
  brace: [0.842, 0.539],
} as const satisfies { readonly large: readonly Corner[]; readonly small: readonly Corner[]; readonly [key: string]: unknown };

export const STEEL_SKIN = {
  scan: { dark: 0.15, spread: 0.15 },
  rivet: { radius: 0.025, every: 0.165, ring: 1.55, tilt: 0.95, close: [0.5, 1.3], apart: 9 },
  seam: { half: 0.006, crevice: 0.5, reach: 0.045 },
  plate: { flange: [0.2, 0.08, 0.15], web: 0.86, worn: [0.012, 0.16], splice: { wide: 0.6, half: 0.62, every: 0.15 } },
  laced: { flange: [0.22, 0.068, 0.2], solid: [0.55, 0.9], lean: 1.6, bar: [0.026, 0.05], crossed: 0.5, deep: 0.4, inner: [0.05, 0.2], day: 2.2, mean: [0.35, 0.9] },
  girder: { every: 1.2, half: 0.045, leg: 0.012, shade: 0.06, worn: 0.16 },
  cover: { rows: [0.065, 0.175], lip: 0.03, tone: 0.8 },
  tower: { flange: 0.26, rows: [0.075, 0.18], band: { every: 5.2, half: 0.4, rows: [0.09, 0.3] } },
  grid: 0.27,
  paint: { gain: [0.76, 0.785, 0.815], panel: 0.12, sheet: 3.1, head: 1.06, ring: 0.36, seam: 0.6, grime: [0.6, 0.575, 0.53], rust: [0.62, 0.4, 0.2], rusted: [0.78, 1.3], round: 0.2, most: 0.8 },
  weather: { run: [0.26, 0.021], along: 0.3, broad: 0.052, shift: 0.37, fine: 0.9, flat: 0.12, share: { run: 0.52, broad: 0.4, fine: 0.16, shade: 0.5, seam: 0.25, ring: 0.22 }, from: [0.24, 0.98], bare: 0.5 },
  rough: [0.46, 0.92],
  joint: { reach: [0.15, 1.5], shade: 0.5, chord: 0.8 },
  night: { lamp: 0.16, car: 0.1, held: 0.4, gap: 0.75, gloss: 0.4, fire: 0.95, most: 0.07, sheen: [0.03, 0.16], tight: 26, air: [0.5, 0.8, 1.38], sky: [0.011, 0.05] },
} as const;

export interface SteelShader {
  readonly vertex: { readonly declare: string; readonly body: string };
  readonly declare: string;
  readonly normal: string;
  readonly fragment: string;
  readonly lit: string;
}

export function rimPlanes(outline: readonly Corner[]): (readonly [number, number, number])[] {
  const centre: Corner = [0, 0], first = outline[0] ?? centre, last = outline.at(-1) ?? first, corners: readonly Corner[] = [[0, first[1]], ...outline, [0, last[1]]];
  return corners.slice(1).map(([x, y], i) => {
    const [fromX, fromY] = corners[i] ?? centre, long = Math.hypot(x - fromX, y - fromY), way = [(y - fromY) / long, (fromX - x) / long] as const;
    return [way[0], way[1], way[0] * x + way[1] * y] as const;
  });
}

const rims = (outline: readonly Corner[]): string => rimPlanes(outline).map((plane) => `steelRim(at, ${v(plane)}, rim, rimWay);`).join(' ');

function patterns(): string {
  const { rivet, seam, plate, laced, girder, cover, tower, grid } = STEEL_SKIN, { rows, brace } = GUSSET, reach = rivet.radius * Math.sqrt(Math.PI) / 2;
  return `float steelHead = 0.0, steelRing = 0.0, steelSeam = 0.0, steelGap = 0.0, steelInner = 0.0, steelShade = 1.0, steelBody = 1.0;
vec2 steelTilt = vec2(0.0);
float steelOff(float at, float every){ return (fract(at / every + 0.5) - 0.5) * every; }
float steelLine(float away, float reach, float soft){ return clamp((min(away + soft * 0.5, reach) - max(away - soft * 0.5, -reach)) / soft, 0.0, 1.0); }
void steelRivet(vec2 off, vec2 every, vec2 soft){
  float wide = max(soft.x, soft.y), close = 1.0 - smoothstep(${n(rivet.close[0])}, ${n(rivet.close[1])}, wide / ${n(rivet.radius)}), away = length(off);
  float mean = steelLine(off.x, ${n(reach)}, min(soft.x, every.x)) * steelLine(off.y, ${n(reach)}, min(soft.y, every.y));
  float head = clamp((${n(rivet.radius)} - away) / wide + 0.5, 0.0, 1.0), ring = clamp((${n(rivet.radius * rivet.ring)} - away) / wide + 0.5, 0.0, 1.0) - head;
  steelTilt += off * ${n(rivet.tilt / rivet.radius)} * head * close;
  steelHead = max(steelHead, mix(mean, head, close));
  steelRing = max(steelRing, mix(mean * ${n(rivet.ring ** 2 - 1)}, ring, close));
}
void steelStep(float away, float soft){
  steelSeam = max(steelSeam, steelLine(away - ${n(seam.half)}, ${n(seam.half)}, soft));
  steelShade *= 1.0 - ${n(seam.crevice)} * clamp(away / soft + 0.5, 0.0, 1.0) * exp(-max(away, 0.0) / ${n(seam.reach)});
}
float steelLace(vec2 at, float open, float pitch, float bar, float crossed, float soft){
  float wave = abs(fract(at.y / pitch) * 2.0 - 1.0), lean = 2.0 * open / pitch, turn = inversesqrt(1.0 + lean * lean), off = abs(at.x - wave * open);
  off = mix(off, min(off, abs(at.x - open + wave * open)), crossed) * turn;
  float mean = min(1.0, 4.0 * bar / (pitch * lean * turn));
  mean = mix(mean, 1.0 - (1.0 - mean) * (1.0 - mean), crossed);
  return mix(steelLine(off, bar, soft), mean, smoothstep(${n(laced.mean[0])}, ${n(laced.mean[1])}, soft * 2.0 / pitch));
}
void steelRim(vec2 at, vec3 plane, inout float rim, inout vec2 rimWay){
  float gap = plane.z - dot(at, plane.xy);
  if (gap < rim) { rim = gap; rimWay = plane.xy; }
}
void steelPlate(vec2 at, float wide, float span, vec2 soft, float side, float edge){
  float flange = clamp(wide * ${n(plate.flange[0])}, ${n(plate.flange[1])}, ${n(plate.flange[2])}), middle = abs(at.y - span * 0.5) - ${n(plate.splice.half)}, spliced = step(${n(plate.splice.wide)}, wide) * clamp(0.5 - middle / soft.y, 0.0, 1.0);
  steelRivet(vec2((edge - flange * 0.5) * side, steelOff(at.y, ${n(rivet.every)})), vec2(${n(rivet.apart)}, ${n(rivet.every)}), soft);
  float web = clamp((edge - flange) / soft.x + 0.5, 0.0, 1.0);
  steelStep(edge - flange, soft.x);
  steelBody *= mix(1.0, ${n(plate.web)}, web * (1.0 - spliced)) * (1.0 + ${n(plate.worn[1])} * steelLine(edge, ${n(plate.worn[0])}, soft.x));
  if (wide > ${n(plate.splice.wide)}) {
    steelStep(middle, soft.y);
    if (middle < 0.0 && edge > flange + ${n(rivet.radius)}) steelRivet(vec2(steelOff(at.x - wide * 0.5, ${n(plate.splice.every)}), steelOff(at.y - span * 0.5 - ${n(plate.splice.every / 2)}, ${n(plate.splice.every)})), vec2(${n(plate.splice.every)}), soft);
  }
}
void steelLaced(vec2 at, float wide, float span, vec2 soft, vec2 peek, float ends){
  float flange = clamp(wide * ${n(laced.flange[0])}, ${n(laced.flange[1])}, ${n(laced.flange[2])}), open = wide - flange * 2.0, crossed = step(${n(laced.crossed)}, open), pitch = open * ${n(laced.lean)}, bar = mix(${n(laced.bar[0])}, ${n(laced.bar[1])}, crossed), thin = max(soft.x, soft.y);
  float solid = max(${n(laced.solid[0])}, wide * ${n(laced.solid[1])}), edge = min(at.x, wide - at.x), inside = clamp((edge - flange) / soft.x + 0.5, 0.0, 1.0) * clamp((ends - solid) / soft.y + 0.5, 0.0, 1.0);
  float bars = steelLace(vec2(at.x - flange, at.y), open, pitch, bar, crossed, thin);
  steelGap = inside * (1.0 - bars);
  vec2 far = at + peek * ${n(laced.deep)};
  float wall = max(step(far.x, flange), step(wide - flange, far.x)), back = max(wall, steelLace(vec2(far.x - flange, far.y + pitch * 0.5), open, pitch, bar, crossed, thin * 1.5));
  steelInner = mix(${n(laced.inner[0])}, ${n(laced.inner[1])}, back);
  steelSeam = max(steelSeam, steelLine(edge - flange, ${n(seam.half)}, soft.x));
  steelShade *= 1.0 - ${n(seam.crevice * 0.6)} * inside * bars * (1.0 - smoothstep(0.0, bar * 3.0, edge - flange));
  steelRivet(vec2(at.x < wide * 0.5 ? at.x - flange * 0.5 : at.x - wide + flange * 0.5, steelOff(at.y - (at.x < wide * 0.5 ? pitch * 0.5 : 0.0), mix(pitch, pitch * 0.5, crossed))), vec2(${n(rivet.apart)}, mix(pitch, pitch * 0.5, crossed)), soft);
  if (ends < solid) steelRivet(vec2(steelOff(at.x - wide * 0.5, ${n(rivet.every)}), steelOff(ends - solid + ${n(rivet.every / 2)}, ${n(rivet.every)})), vec2(${n(rivet.every)}), soft);
}
void steelGirder(vec2 at, float span, vec2 soft){
  float post = steelOff(at.y - span * 0.5, ${n(girder.every)}), body = clamp((${n(girder.half)} - abs(post)) / soft.y + 0.5, 0.0, 1.0);
  steelBody *= 1.0 + ${n(girder.worn)} * steelLine(post, ${n(girder.leg)}, min(soft.y, ${n(girder.every)}));
  steelShade *= 1.0 - ${n(seam.crevice)} * steelLine(post - ${n(girder.half + girder.shade / 2)}, ${n(girder.shade / 2)}, min(soft.y, ${n(girder.every)}));
  steelRivet(vec2(steelOff(at.x, ${n(rivet.every)}), post - ${n(girder.half * 0.5)}), vec2(${n(rivet.every)}, ${n(girder.every)}), soft);
  steelSeam = max(steelSeam, body * steelLine(abs(post) - ${n(girder.half)}, ${n(seam.half)}, soft.y));
}
void steelCover(vec2 at, vec2 soft, float side, float edge){
  for (int row = 0; row < 2; row++) steelRivet(vec2((edge - (row == 0 ? ${n(cover.rows[0])} : ${n(cover.rows[1])})) * side, steelOff(at.y + float(row) * ${n(rivet.every / 2)}, ${n(rivet.every)})), vec2(${n(rivet.apart)}, ${n(rivet.every)}), soft);
  steelBody *= ${n(cover.tone)};
  steelSeam = max(steelSeam, steelLine(edge - ${n(cover.lip)}, ${n(seam.half)}, soft.x));
}
void steelTower(vec2 at, vec2 soft, float side, float edge){
  float band = steelOff(at.y - ${n(tower.band.every / 2)}, ${n(tower.band.every)}), along = abs(band) - ${n(tower.band.half)}, inBand = clamp(0.5 - along / soft.y, 0.0, 1.0);
  for (int row = 0; row < 2; row++) steelRivet(vec2((edge - (row == 0 ? ${n(tower.rows[0])} : ${n(tower.rows[1])})) * side, steelOff(at.y, ${n(rivet.every)})), vec2(${n(rivet.apart)}, ${n(rivet.every)}), soft);
  for (int row = 0; row < 2; row++) steelRivet(vec2(steelOff(at.x, ${n(rivet.every)}), (abs(band) - (row == 0 ? ${n(tower.band.rows[0])} : ${n(tower.band.rows[1])})) * sign(band)), vec2(${n(rivet.every)}, ${n(tower.band.every)}), soft);
  steelBody *= mix(1.0, ${n(plate.web)}, clamp((edge - ${n(tower.flange)}) / soft.x + 0.5, 0.0, 1.0) * (1.0 - inBand));
  steelStep(edge - ${n(tower.flange)}, soft.x);
  steelStep(along, soft.y);
}
void steelGusset(vec2 at, float large, vec2 soft){
  float side = at.x < 0.0 ? -1.0 : 1.0, rim = 9.0, thin = max(soft.x, soft.y);
  vec2 rimWay = vec2(1.0, 0.0);
  at.x = abs(at.x);
  if (large > 0.5) { ${rims(GUSSET.large)} } else { ${rims(GUSSET.small)} }
  vec2 off = vec2(${n(rows.rim)} - rim, steelOff(dot(at, vec2(-rimWay.y, rimWay.x)), ${n(rivet.every)})), square = vec2(${n(rivet.apart)}, ${n(rivet.every)});
  vec2 before = steelTilt;
  steelTilt = vec2(0.0);
  steelRivet(off, square, vec2(thin));
  steelTilt = (rimWay * steelTilt.x + vec2(-rimWay.y, rimWay.x) * steelTilt.y) * vec2(side, 1.0) + before;
  if (rim > ${n(rows.rim * 2)}) {
    steelRivet(vec2(steelOff(at.x, ${n(rivet.every)}) * side, abs(at.y) - ${n(rows.chord)}), square.yx, vec2(thin));
    if (at.y > ${n(rows.from)}) steelRivet(vec2((at.x - ${n(rows.web)}) * side, steelOff(at.y, ${n(rivet.every)})), square, vec2(thin));
    vec2 way = ${v(brace)}, lane = vec2(dot(at, vec2(-way.y, way.x)), dot(at, way));
    if (large > 0.5 && lane.y > ${n(rows.from)} && at.x > ${n(rows.web * 2)}) steelRivet(vec2(abs(lane.x) - ${n(rows.brace)}, steelOff(lane.y, ${n(rivet.every)})), square, vec2(thin));
  }
  steelSeam = max(steelSeam, steelLine(rim, ${n(seam.half * 2)}, thin));
}
void steelFace(vec2 at, float wide, vec2 member, vec2 soft, vec2 peek){
  float skin = member.y, side = at.x < wide * 0.5 ? 1.0 : -1.0, edge = min(at.x, wide - at.x), ends = min(at.y, member.x - at.y);
  if (skin < ${n(SKIN.plate + 0.5)}) steelPlate(at, wide, member.x, soft, side, edge);
  else if (skin < ${n(SKIN.laced + 0.5)}) steelLaced(at, wide, member.x, soft, peek, ends);
  else if (skin < ${n(SKIN.girder + 0.5)}) { steelPlate(at, wide, member.x, soft, side, edge); steelGirder(at, member.x, soft); }
  else if (skin < ${n(SKIN.cover + 0.5)}) steelCover(at, soft, side, edge);
  else if (skin < ${n(SKIN.tower + 0.5)}) steelTower(at, soft, side, edge);
  else if (skin < ${n(SKIN.gusset + 0.5)}) steelGusset(at, member.x, soft);
  else steelRivet(vec2(steelOff(at.x, ${n(grid)}), steelOff(at.y, ${n(grid)})), vec2(${n(grid)}), soft);
  if (skin > ${n(SKIN.plate - 0.5)} && skin < ${n(SKIN.laced + 0.5)}) steelShade *= mix(skin < ${n(SKIN.plate + 0.5)} && wide > ${n(plate.splice.wide)} ? ${n(STEEL_SKIN.joint.chord)} : ${n(STEEL_SKIN.joint.shade)}, 1.0, smoothstep(${n(STEEL_SKIN.joint.reach[0])}, ${n(STEEL_SKIN.joint.reach[1])}, ends));
}`;
}

const NORMAL = `vec2 steelU = dFdx(vPlate.xy), steelV = dFdy(vPlate.xy), steelSoft = max(vec2(length(vec2(steelU.x, steelV.x)), length(vec2(steelU.y, steelV.y))), vec2(0.0002));
float steelTurn = steelU.x * steelV.y - steelU.y * steelV.x;
if (vMember.y > 0.5 && abs(steelTurn) > 0.000000000001) {
  vec3 steelX = dFdx(-vViewPosition), steelY = dFdy(-vViewPosition), steelAcross = (steelX * steelV.y - steelY * steelU.y) / steelTurn, steelAlong = (steelY * steelU.x - steelX * steelV.x) / steelTurn, steelLook = normalize(vViewPosition);
  steelFace(vPlate.xy, vPlate.z, vMember, steelSoft, -vec2(dot(steelLook, steelAcross), dot(steelLook, steelAlong)) / max(dot(steelLook, nonPerturbedNormal), 0.2));
  normal = normalize(normal + (steelAcross * steelTilt.x + steelAlong * steelTilt.y) * (1.0 - steelGap));
}`;

function paintwork(): string {
  const { paint, weather, rough, laced } = STEEL_SKIN, { share } = weather;
  return `vec3 steelBare = max(diffuseColor.rgb, vec3(0.02)), steelWay = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
float steelLevel = step(0.7, abs(steelWay.y));
vec2 steelFlat = normalize(vec2(steelWay.z, -steelWay.x) + vec2(0.0001, 0.0)), steelSpot = vec2(dot(vMirage.xz, steelFlat), vMirage.y);
float steelMade = step(0.5, vMember.y);
float steelRun = steelScan(mix(vMapUv * ${n(weather.along)}, mix(steelSpot * ${v(weather.run)}, vMirage.xz * ${n(weather.flat)}, steelLevel), steelMade)), steelBroad = steelScan(mix(steelSpot, vMirage.xz, steelLevel) * ${n(weather.broad)} + ${n(weather.shift)}), steelFine = steelScan(vMapUv * ${n(weather.fine)});
float steelPanel = fract(sin(floor(vPlate.y / ${n(paint.sheet)} + 0.5) * 12.9898 + floor(vPlate.z * 37.0) + floor(vMember.x * 5.0)) * 43758.5453) - 0.5;
float steelDirt = (1.0 - steelRun) * ${n(share.run)} + (1.0 - steelBroad) * ${n(share.broad)} + (1.0 - steelFine) * ${n(share.fine)} + (1.0 - steelShade) * ${n(share.shade)} + steelSeam * ${n(share.seam)} + steelRing * ${n(share.ring)};
float steelGrime = smoothstep(${n(weather.from[0])}, ${n(weather.from[1])}, steelDirt) * mix(${n(weather.bare)}, 1.0, steelMade), steelRust = smoothstep(${n(paint.rusted[0])}, ${n(paint.rusted[1])}, steelDirt + steelRing * ${n(paint.round)}) * ${n(paint.most)} * steelMade;
vec3 steelCoat = diffuse * ${v(paint.gain)} * steelBody * (1.0 + steelPanel * ${n(paint.panel)}) * mix(1.0, ${n(paint.head)}, steelHead) * mix(vec3(1.0), ${v(paint.grime)}, steelGrime);
steelCoat *= mix(vec3(1.0), ${v(paint.rust)}, steelRust) * (1.0 - ${n(paint.seam)} * steelSeam) * (1.0 - ${n(paint.ring)} * steelRing);
diffuseColor.rgb = mix(steelCoat, diffuse * steelInner * mix(${n(laced.day)}, 1.0, uTurn), steelGap);
roughnessFactor = mix(${n(rough[0])}, ${n(rough[1])}, max(steelGrime, steelGap));
totalEmissiveRadiance *= diffuseColor.rgb / steelBare;`;
}

function lighting(fireReach: number): string {
  const { night } = STEEL_SKIN;
  return `float steelNight = uTurn * uBaked, steelOpen = steelShade * (1.0 - ${n(night.gap)} * steelGap), steelSky = dot(normal, vec3(viewMatrix[1].x, viewMatrix[1].y, viewMatrix[1].z)) * 0.5 + 0.5;
reflectedLight.directDiffuse *= mix(1.0, ${n(night.car)}, steelNight) * mix(steelOpen, 1.0, ${n(night.held)});
reflectedLight.directSpecular *= mix(1.0, ${n(night.gloss)}, steelNight) * steelOpen * (1.0 - steelGap);
#if defined( RE_IndirectDiffuse )
  irradiance = mix(irradiance, irradiance * ${n(night.lamp)} + ${v(night.air)} * (PI * mix(${n(night.sky[0])}, ${n(night.sky[1])}, steelSky)), steelNight) * steelOpen;
#endif
#if defined( RE_IndirectSpecular )
  radiance *= steelOpen * (1.0 - steelGap);
#endif
totalEmissiveRadiance *= ${n(night.fire)} * steelOpen;
totalEmissiveRadiance /= 1.0 + luminance(totalEmissiveRadiance) / ${n(night.most)};
if (uBlaze.r > 0.0) {
  vec3 steelFire = uBlazeAt - vMirage;
  float steelGlint = pow(max(dot(normal, normalize(normalize((viewMatrix * vec4(steelFire, 0.0)).xyz) + geometryViewDir)), 0.0), ${n(night.tight)});
  totalEmissiveRadiance += uBlaze * steelGlint * steelOpen * (1.0 - steelGap) * mix(${n(night.sheen[0])}, ${n(night.sheen[1])}, pow(max(1.0 - dot(normal, geometryViewDir), 0.0), 4.0)) / (1.0 + dot(steelFire, steelFire) / ${n(fireReach ** 2)});
}`;
}

export function steelShader(fireReach: number): SteelShader {
  const { scan } = STEEL_SKIN, sent = 'varying vec3 vPlate;\nvarying vec2 vMember;';
  return {
    vertex: { declare: `attribute vec3 aPlate;\nattribute vec2 aMember;\n${sent}`, body: 'vPlate = aPlate;\nvMember = aMember;' },
    declare: `${sent}\n#define steelScan(at) clamp((texture2D(map, at).g - ${n(scan.dark)}) / ${n(scan.spread)}, 0.0, 1.0)\n${patterns()}`,
    normal: NORMAL,
    fragment: paintwork(),
    lit: lighting(fireReach),
  };
}
