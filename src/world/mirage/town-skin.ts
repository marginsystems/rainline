import { fireOnTown } from './facade-fire.ts';
import { BAY_GLSL, BAY_PARS, TOWN_BAYS } from './town-bays.ts';
import { glslNumber as n, glslVector as v, glslVectors } from './glsl.ts';
import { DAY } from './sky.ts';
import { TOWN_SHADE } from './town-shade.ts';

export const TOWN_SKIN = {
  gain: { near: 0.955, far: 0.9 },
  pixel: 0.7,
  recess: 0.5,
  worn: [0.45, 1.5],
  beside: { from: 26, to: 130, kept: 0.22 },
  faint: { from: 45, to: 200, share: 0.55, wider: 3.5 },
  far: { from: 30, to: 270, share: 0.55, plain: 0.6, relief: 0.75, reliefFrom: 30, reliefTo: 220 },
  rows: { from: 60, to: 220, dark: [0.076, 0.077, 0.082], mirror: 0.05, share: 0.82, least: 0.012, eave: 0.9, under: 0.38 },
  mist: { from: 80, metres: 780, share: 0.33, climbs: [0, 15], high: 0.36, tint: [1.04, 1, 0.97], dusk: 0.5 },
  casing: { wide: 0.062, post: 0.044, rail: 0.021, cross: [0.68, 0.42], tall: 1.9, single: 0.24, strip: [0.9434, 0.9609], sorts: [0.58, 0.78, 0.9], paints: [[0.7, 0.675, 0.62], [0.5, 0.46, 0.39], [0.2, 0.13, 0.085], [0.105, 0.15, 0.115]], afar: 0.22 },
  reveal: { deep: 0.27, dark: 0.5, full: 0.3, aside: 0.25, sunk: [0.36, 0.62], side: 0.52 },
  stained: { cell: 0.3, lead: 0.02, black: 0.8, shine: 0.34, melt: [0.07, 0.17], tints: [[0.04, 0.066, 0.115], [0.14, 0.066, 0.028], [0.04, 0.088, 0.06], [0.115, 0.094, 0.055]], mean: [0.084, 0.0785, 0.0645] },
  ledge: { tall: 0.09, wider: 0.13, colour: [0.72, 0.69, 0.63], mixed: 0.82, under: 0.17, dark: 0.46, lowest: 0.35 },
  blind: { few: 0.06, many: 0.95, tone: [0.56, 0.55, 0.535], margin: 0.07 },
  luma: [0.2126, 0.7152, 0.0722],
  edge: { soft: 0.6, least: 0.004, thin: 0.001, wall: [0.3, 0.6], flat: 0.9 },
  dice: { window: [3.7, 17, 5.3, 41], home: [9, 7, 3.7, 53], lamp: [11, 97], sill: 9.7, stone: 23.7, belt: 37.9, shutter: 7.31, tile: 11.3, drape: 23.3, blind: 5.9, cloth: 61.3, lean: [13.1, 29.9, 47.7], gloss: 83.9, lantern: 7.7, living: 29.3, dim: 41.7, waking: 5.1, cool: 71.3, warm: 17.3, worn: 67.9, closed: 27.1, closes: 13.9, solid: 47.3, blank: [91.3, 0.377], leaf: [19.1, 3.9], frame: 53.9, pale: 29.9, casing: 61.7 },
  melt: { plaster: [0.22, 0.62], room: [0.14, 0.42], glow: [0.4, 0.95] },
  noise: { streak: [1.05, 0.12], patch: [0.2, 0.34], mottle: [0.85, 0.66], bare: [0.42, 0.36], chips: [2.1, 1.8], shares: [0.6, 0.4], shift: [31, 11], warp: 1.5, apart: [170, 60], face: 23 },
  plaster: { mottled: 0.15, bleach: [1.05, 1.045, 1.035], bleached: [0.4, 0.9], stain: [0.31, 0.275, 0.24], stained: 0.2, streaked: [0.42, 0.9], dry: [0.3, 0.75], bare: [0.52, 0.47, 0.42], bareTone: [0.8, 0.4], bared: [0.675, 0.72], barer: 0.05, sound: [1, 9], baring: 0.24, damp: [0.68, 0.665, 0.62], dampLow: 0.1, dampHigh: [1.7, 3.2], damped: 0.6 },
  age: {
    seen: [0.34, 1.1], eave: { band: [0.12, 0.95], dark: 0.42, full: 0.55, wide: [0.7, 3.4], dim: 0.11, lip: 0.06, least: 0.5 },
    runs: { size: [0.62, 0.075], fine: [2.3, 0.16], shares: [0.62, 0.38], shift: 9.7, from: [0.43, 0.68], long: [2.4, 8], share: 0.34, colour: [0.58, 0.545, 0.51], belt: 0.9, under: 0.3 },
    high: { from: [0.4, 1], pale: [1.08, 1.07, 1.06], grey: 0.16, share: 0.6 },
    layer: { size: [0.31, 0.27], shift: 5.3, torn: 0.16, faded: [0.5, 0.64], fades: [1.09, 1.08, 1.065], deep: [0.56, 0.74], deeper: [0.88, 0.865, 0.86] },
    mend: { plot: [4.7, 3.6], share: 0.22, least: [0.5, 0.4], most: [1.5, 1.15], loose: 0.4, soft: 0.1, colour: [0.92, 0.89, 0.88], tone: [0.82, 0.2], mixed: 0.26 },
    base: { from: [-0.5, 0.1], colour: [0.8, 0.785, 0.765], grey: 0.5, runs: 0.2 },
  },
  sill: { drip: 0.95, wider: 0.18, dirt: [0.66, 0.635, 0.6], least: 0.14, most: 0.62 },
  stone: { wide: [0.1, 0.24], colour: [0.62, 0.595, 0.56], pale: [0.82, 0.795, 0.745], palest: 0.6, share: 0.8, full: 0.27, mixed: 0.76 },
  belt: { wide: 0.23, under: 0.34, dark: 0.8, share: 0.62, mixed: 0.28, full: 0.2, from: 2.9, clear: 3 },
  eave: { near: [0.0044, 1.5, 0.2], far: [0.0092, 2.5, 0.13] },
  flaps: { share: 0.7, seed: 19.3, lost: 0.12, who: 31.7, gap: 0.05, widest: 0.62, lowest: 0.45, full: 0.3, slat: 0.085, slats: [0.86, 1.08], melt: [0.02, 0.06], tone: 1.05, edge: 0.05, rim: 0.78 },
  closed: { least: 0.06, most: 0.62, one: 0.34, tone: 0.96, glows: 0.1 },
  cloth: { from: 0.24, to: 0.42, share: 0.66, tone: 0.86 },
  boxes: { share: 0.13, who: 43.1, wider: 0.1, below: 0.3, above: 0.14, leaf: [[0.034, 0.05, 0.021], [0.1, 0.13, 0.052]], bloom: [0.3, 0.045, 0.05], blooms: 0.8, size: 5.5, full: 0.3, fine: 0.1 },
  ivy: { share: 0.13, seed: 57.3, beside: 1.2, tall: [3, 11], wide: [1.5, 3.4], size: [0.7, 0.55], ragged: 0.85, soft: 0.16, leaf: [[0.034, 0.05, 0.021], [0.098, 0.128, 0.05]], grain: 3.1, mixed: 0.94 },
  shutters: { steps: 16, colours: [[0.095, 0.125, 0.09], [0.175, 0.205, 0.155], [0.14, 0.17, 0.18], [0.17, 0.125, 0.09], [0.18, 0.1, 0.077], [0.31, 0.295, 0.265], [0.125, 0.155, 0.14]], share: 0.92, darkest: [0.15, 0.3], ruddy: [1.35, 1.7], lifted: [0.72, 2.8], brown: 1.7, varied: [0.8, 0.4] },
  roof: { grey: 0.2, old: [0.72, 0.6, 0.51], fresh: [1.18, 0.81, 0.62], mottled: 0.26, lichen: [0.22, 0.212, 0.196], lichenTone: [0.7, 1.2], grown: [0.52, 0.8], share: 0.34 },
  glass: { lane: 0.72, sheer: 0.52, rough: 0.4, narrowest: 0.05, dark: [0.04, 0.038, 0.036], cloth: [[0.66, 0.635, 0.57], [0.5, 0.44, 0.35]], behind: 0.38, drawn: 0.12, sorts: [0.1, 0.32, 0.46], sheen: [0.72, 1.22], ridge: { size: 7.5, high: 0.16 }, drape: [0.32, 0.5], blind: [0.35, 0.4], hem: 0.04, lean: 0.12, least: 0.11, most: 0.38, bright: [1.25, 1.1, 0.98], high: [0.62, 0.86, 1.22], climbs: [-0.02, 0.45], ground: 0.62, horizon: [-0.16, 0.02], bars: [0.12, 0.3] },
  light: { sun: [0.92, 0.9, 0.95], shade: [1.06, 1.05, 1.05], sunny: [0.03, 0.36], bounce: [1.5, 1.46, 1.44], sky: [1.32, 1.38, 1.5], given: { enough: 0.47, least: 0.04, open: [0.86, 0.98, 1.08] }, filled: { foot: [1.085, 0.985, 0.898], high: [1.02, 0.998, 0.961], share: 0.8, painted: 0.4 }, sides: { band: [-0.9, 0.05], dim: [0.87, 0.885, 0.94], bright: [1.14, 1.12, 1.07] }, climbs: [2, 15], low: 0.86, lowMetres: 8, side: 0.9, dusk: 0.5, street: { foot: [0.185, 0.16, 0.135], high: [0.09, 0.085, 0.079], roofs: 0.5, far: [60, 270], kept: 0.3 }, afar: 1.08, apart: 0.62, brim: { out: 0.9, least: 0.27, dark: 0.82, full: 0.7 } },
  night: {
    stone: [0.88, 0.84, 0.8], calm: 0.06, grey: [1.05, 1, 0.92], dusk: 0.55, waking: [0.6, 0.4],
    lamp: { colour: [1, 0.6, 0.28], every: 8.4, high: 3, higher: 0.8, share: 0.66, reach: 5.2, bright: 0.95, above: 0.42, shaded: [-0.3, 1.3], shift: [5, 0.37], dusk: 0.14, quay: [4, 30], inland: 0.68 },
    street: { bright: 0.27, metres: 3.8, below: 2 }, sky: { wall: [0.053, 0.053, 0.056], roof: [0.09, 0.118, 0.18], tilt: [0.1, 0.9] },
    room: { flat: 3.4, alive: [0.2, 0.86], dark: 0.16, least: 0.14, most: 1.5, bright: 1.55, warm: [1, 0.56, 0.22], pale: [1, 0.8, 0.54], cool: [0.78, 0.88, 1], cooled: 0.96, cloth: 0.5, floor: 0.45, ceiling: 1.3, tall: 0.3, bars: 0.8, mean: 0.47 },
    slit: { every: 0.105, open: [0.5, 0.72], mean: 0.33, melt: [0.02, 0.06], bright: 0.42 },
  },
} as const;

const { edge, dice, melt, noise, plaster, age, sill, stone, belt, eave, beside, far, rows, mist, casing, reveal, stained, ledge, blind, faint, flaps, closed, cloth, boxes, ivy, shutters, roof, glass, light, night } = TOWN_SKIN, sunLength = Math.hypot(DAY.sun[0], DAY.sun[2]), sunward = [DAY.sun[0] / sunLength, DAY.sun[2] / sunLength] as const, pair = (value: readonly [number, number]): string => value.map(n).join(', ');

export const TOWN_VERTEX = {
  declare: 'attribute vec4 aPaint;\nattribute vec4 color;\nattribute float aHouse;\nvarying vec4 vPaint;\nvarying vec4 vTone;\nvarying vec4 vTownSpot;\nvarying vec3 vTownWay;',
  body: 'vPaint = aPaint;\nvTone = color;\nvTownSpot = vec4(position, aHouse);\nvTownWay = normal;',
} as const;

export const TOWN_PARS = `varying vec4 vPaint;
varying vec4 vTone;
varying vec4 vTownSpot;
varying vec3 vTownWay;
uniform sampler2D tTownMask;
uniform sampler2D tTownSurface;
uniform vec3 uTownLevel;
${BAY_PARS}
${glslVectors('TOWN_SHUTTERS', shutters.colours)}
${glslVectors('TOWN_CASINGS', casing.paints)}
${glslVectors('TOWN_STAINS', stained.tints)}
float townCover(float off, float reach, float wide){
  return max(min(off + wide * 0.5, reach) - max(off - wide * 0.5, -reach), 0.0) / wide;
}
float townNoise(vec2 p){
  vec2 cell = floor(p), inside = fract(p);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(shardHash(cell), shardHash(cell + vec2(1.0, 0.0)), inside.x), mix(shardHash(cell + vec2(0.0, 1.0)), shardHash(cell + vec2(1.0, 1.0)), inside.x), inside.y);
}`;

const eaveShade = ([up, blur, deep]: readonly [number, number, number]): string => `(1.0 - texture2D(tTownMask, vMapUv - vec2(0.0, ${n(up)}), ${n(blur)}).r) * ${n(deep)}`;

const WALLS = `vec2 townAt = vec2(townU + townFace * ${n(noise.face)}, abs(vTownWay.y) > ${n(edge.flat)} ? vTownSpot.z : townY) + townSeed * ${v(noise.apart)};
float townPlain = 1.0 - smoothstep(${pair(melt.plaster)}, townPixel);
float townWorn = fract(townSeed * ${n(dice.worn)});
townWorn = mix(${pair(TOWN_SKIN.worn)}, townWorn * townWorn * townWorn) * mix(1.0, ${n(beside.kept)}, smoothstep(${n(beside.from)}, ${n(beside.to)}, length(vViewPosition)));
float townPatch = townNoise(townAt * ${v(noise.patch)}), townMottle = mix(0.5, townNoise(townAt * ${v(noise.mottle)}), townPlain);
vec3 townCoat = vPaint.rgb * (1.0 + ${n(plaster.mottled)} * (townMottle - 0.5));
townCoat = mix(townCoat, townCoat * ${v(plaster.bleach)}, smoothstep(${pair(plaster.bleached)}, townPatch));
float townSeen = 1.0 - smoothstep(${pair(age.seen)}, townPixel), townUpright = townWall * step(${n(-age.eave.lip)}, townDrop) * step(${n(age.eave.least)}, townTop);
float townLayer = townNoise(townAt * ${v(age.layer.size)} + ${n(age.layer.shift)}) + (townMottle - 0.5) * ${n(age.layer.torn)};
townCoat *= mix(vec3(1.0), ${v(age.layer.fades)}, smoothstep(${pair(age.layer.faded)}, townLayer) * townSeen) * mix(vec3(1.0), ${v(age.layer.deeper)}, smoothstep(${pair(age.layer.deep)}, 1.0 - townLayer) * townSeen);
townCoat = mix(townCoat, mix(townCoat, vec3(dot(townCoat, ${v(TOWN_SKIN.luma)})), ${n(age.high.grey)}) * ${v(age.high.pale)}, smoothstep(${pair(age.high.from)}, townY / max(townTop, 1.0)) * townUpright * ${n(age.high.share)});
vec2 townPlot = townAt / ${v(age.mend.plot)};
float townMend = shardHash(floor(townPlot) + 3.1);
vec2 townPiece = abs((fract(townPlot) - 0.5) * ${v(age.mend.plot)} + (vec2(townPatch, townMottle) - 0.5) * ${n(age.mend.loose)}) - mix(${v(age.mend.least)}, ${v(age.mend.most)}, fract(townMend * 7.7));
townCoat = mix(townCoat, dot(townCoat, ${v(TOWN_SKIN.luma)}) * ${v(age.mend.colour)} * (${n(age.mend.tone[0])} + ${n(age.mend.tone[1])} * townMottle), step(${n(1 - age.mend.share)}, townMend) * (1.0 - smoothstep(${n(-age.mend.soft)}, ${n(age.mend.soft)} + townPixel, max(townPiece.x, townPiece.y))) * ${n(age.mend.mixed)} * townSeen * townWall);
float townRuns = smoothstep(${pair(age.runs.from)}, townNoise(townAt * ${v(age.runs.size)}) * ${n(age.runs.shares[0])} + mix(0.5, townNoise(townAt * ${v(age.runs.fine)} + ${n(age.runs.shift)}), townPlain) * ${n(age.runs.shares[1])}) * townWall * townSeen * townWorn;
townCoat *= mix(vec3(1.0), ${v(age.runs.colour)}, townRuns * exp(-max(townDrop, 0.0) / mix(${pair(age.runs.long)}, townPatch)) * townUpright * ${n(age.runs.share)});
if (townPlain * townTone.r * townWall > 0.0) {
  float townStreak = smoothstep(${pair(plaster.streaked)}, townNoise(townAt * ${v(noise.streak)}));
  townCoat = mix(townCoat, ${v(plaster.stain)}, townStreak * (1.0 - smoothstep(${pair(plaster.dry)}, townPatch)) * townPlain * townWall * townWorn * ${n(plaster.stained)});
  vec2 townTorn = townAt + (vec2(townMottle, townPatch) - 0.5) * ${n(noise.warp)};
  float townFlake = townNoise(townTorn * ${v(noise.bare)} + ${n(noise.shift[0])}) * ${n(noise.shares[0])} + townNoise(townTorn * ${v(noise.chips)} + ${n(noise.shift[1])}) * ${n(noise.shares[1])} - ${n(plaster.barer)} * smoothstep(${pair(plaster.sound)}, townY);
  townCoat = mix(townCoat, ${v(plaster.bare)} * (${n(plaster.bareTone[0])} + ${n(plaster.bareTone[1])} * townMottle), smoothstep(${pair(plaster.bared)}, townFlake) * townPlain * townWall * townWorn * ${n(plaster.baring)});
}
townCoat *= mix(vec3(1.0), ${v(plaster.damp)}, (1.0 - smoothstep(${n(plaster.dampLow)}, ${n(plaster.dampHigh[0])} + ${n(plaster.dampHigh[1])} * townPatch, townY)) * townWall * ${n(plaster.damped)});
float townBeside = 1.0 - smoothstep(townHalf, townHalf + ${n(sill.wider)}, abs(townOff)), townUnder = max(townSill - townRise, 0.0);
townCoat *= mix(vec3(1.0), ${v(sill.dirt)}, townFound * townWall * townBeside * step(townRise, townSill) * exp(-townUnder * ${n(sill.drip)}) * mix(${n(sill.least)}, ${n(sill.most)}, fract(townWho * ${n(dice.sill)})) * townSeen);
float townFrame = mix(${pair(stone.wide)}, fract(townSeed * ${n(dice.frame)}));
townCoat = mix(townCoat, mix(${v(stone.colour)}, ${v(stone.pale)}, step(${n(1 - stone.palest)}, fract(townSeed * ${n(dice.pale)}))), townFound * townWall * (1.0 - smoothstep(townFrame - townFine, townFrame + townFine, townRing)) * clamp(${n(stone.full)} / max(townPixel, ${n(edge.thin)}), 0.0, 1.0) * step(${n(1 - stone.share)}, fract(townSeed * ${n(dice.stone)})) * townTone.r * townCrisp * ${n(stone.mixed)});
float townBelted = step(${n(1 - belt.share)}, fract(townSeed * ${n(dice.belt)})) * step(${n(belt.from)}, townY) * townFound * step(townHead, ${n(belt.clear)}) * townWall * townCrisp * clamp(${n(belt.full)} / max(townPixel, ${n(edge.thin)}), 0.0, 1.0);
townCoat = mix(townCoat, ${v(stone.colour)}, townBelted * (1.0 - smoothstep(${n(belt.wide)} - townFine, ${n(belt.wide)} + townFine, townRise)) * ${n(belt.mixed)});
townCoat *= mix(1.0, ${n(belt.dark)}, townBelted * smoothstep(${n(TOWN_BAYS.storey - belt.under)} - townFine, ${n(TOWN_BAYS.storey)}, townRise));
townCoat *= mix(vec3(1.0), ${v(age.runs.colour)}, townRuns * townBelted * exp((townRise - ${n(TOWN_BAYS.storey)}) / ${n(age.runs.belt)}) * ${n(age.runs.under)});
float townLedged = townFound * (1.0 - townSolid) * townWall * step(${n(ledge.lowest)}, townSill) * step(townHead, ${n(belt.clear)}) * townCover(townOff, townHalf + ${n(ledge.wider)}, townStride.x) * townCrisp, townBelow = townSill - townRise;
townCoat = mix(townCoat, ${v(ledge.colour)}, townLedged * townCover(townBelow - ${n(ledge.tall / 2)}, ${n(ledge.tall / 2)}, townStride.y) * ${n(ledge.mixed)});
townCoat *= 1.0 - townLedged * townCover(townBelow - ${n(+(ledge.tall + ledge.under / 2).toFixed(4))}, ${n(ledge.under / 2)}, townStride.y) * ${n(ledge.dark)};
vec3 townShutter = TOWN_SHUTTERS[int((vTownSpot.w - floor(vTownSpot.w + 0.5)) * ${n(shutters.steps)} + 0.5)] * (${n(shutters.varied[0])} + ${n(shutters.varied[1])} * townWho);
float townOpened = townFound * (1.0 - townSolid) * (1.0 - townShut) * townWall * step(${n(flaps.lowest)}, townSill) * step(townHead, ${n(belt.clear)}), townCloses = fract(townSeed * ${n(dice.closes)});
float townClosed = townOpened * step(fract(townWho * ${n(dice.closed)}), mix(${n(closed.least)}, ${n(closed.most)}, townCloses * townCloses)) * mix(1.0, step(0.0, townOff * (step(0.5, fract(townWho * ${n(dice.leaf[1])})) - 0.5)), step(${n(1 - closed.one)}, fract(townWho * ${n(dice.leaf[0])}))) * (1.0 - uTurn);
float townSlats = mix(mix(${pair(flaps.slats)}, fract(townRise / ${n(flaps.slat)})), 1.0, smoothstep(${pair(flaps.melt)}, townPixel));
float townFlapWide = min(townHalf, ${n(flaps.widest)}), townFlapAt = abs(townOff) - townHalf - ${n(flaps.gap)}, townFlapIn = max(max(-townFlapAt, townFlapAt - townFlapWide), max(townSill - townRise, townRise - townHead));
float townFlap = (1.0 - smoothstep(-townFine, townFine, townFlapIn)) * townOpened * (1.0 - townClosed) * step(${n(1 - flaps.share)}, fract(townSeed * ${n(flaps.seed)})) * step(${n(flaps.lost)}, fract(townWho * ${n(flaps.who)})) * townCrisp * clamp(${n(flaps.full)} / max(townPixel, ${n(edge.thin)}), 0.0, 1.0);
townCoat = mix(townCoat, townShutter * ${n(flaps.tone)} * townSlats * mix(${n(flaps.rim)}, 1.0, smoothstep(0.0, ${n(flaps.edge)} + townPixel, -townFlapIn)), townFlap);
float townBox = townFound * (1.0 - townSolid) * townWall * step(${n(flaps.lowest)}, townSill) * step(${n(1 - boxes.share)}, fract(townWho * ${n(boxes.who)})) * step(townHead, ${n(belt.clear)}) * clamp(${n(boxes.full)} / max(townPixel, ${n(edge.thin)}), 0.0, 1.0);
if (townBox > 0.0) {
  float townClear = clamp(${n(boxes.fine)} / max(townPixel, ${n(edge.thin)}), 0.0, 1.0), townLeafy = mix(0.5, townNoise(townAt * ${n(boxes.size)}), townClear);
  townBox *= 1.0 - smoothstep(-0.06, 0.06 + townFine, max(abs(townOff) - townHalf - ${n(boxes.wider)}, max(townSill - ${n(boxes.below)} - townRise, townRise - townSill - ${n(boxes.above)} * townLeafy * 2.0)));
  townCoat = mix(townCoat, mix(mix(${v(boxes.leaf[0])}, ${v(boxes.leaf[1])}, townLeafy), ${v(boxes.bloom)}, mix(${n(+(1 - boxes.blooms).toFixed(3))}, step(${n(boxes.blooms)}, shardHash(floor(townAt * ${n(boxes.size)}))), townClear)), townBox);
}
float townVine = fract(townSeed * ${n(ivy.seed)} + townFace * 0.37), townIvy = 0.0;
if (step(${n(1 - ivy.share)}, townVine) * townWall > 0.0) {
  float townReach = fract(townVine * 91.7), townSpread = mix(${pair(ivy.wide)}, townReach), townRoot = (step(0.5, fract(townVine * 37.1)) * 2.0 - 1.0) * (${n(ivy.beside)} + townSpread), townLeaves = mix(0.5, townNoise(townAt * ${n(ivy.grain)}), townPlain);
  float townGrow = 1.0 - abs(townU - townRoot) / townSpread - max(townY, 0.0) / mix(${pair(ivy.tall)}, townReach) + (townNoise(townAt * ${v(ivy.size)}) * 0.65 + townLeaves * 0.35 - 0.5) * ${n(ivy.ragged)};
  townIvy = smoothstep(0.0, ${n(ivy.soft)}, townGrow) * ${n(ivy.mixed)};
  townCoat = mix(townCoat, mix(${v(ivy.leaf[0])}, ${v(ivy.leaf[1])}, townLeaves), townIvy);
}
float townHang = 1.0 - townUpright * (${n(age.eave.dark)} * (1.0 - smoothstep(${pair(age.eave.band)}, townDrop)) * clamp(${n(age.eave.full)} / max(townPixel, ${n(edge.thin)}), 0.0, 1.0) + ${n(age.eave.dim)} * (1.0 - smoothstep(${pair(age.eave.wide)}, townDrop)));`;

const FITTINGS = `float townLeaf = uTownLevel.x > 0.5 ? step(vMapUv.x, ${n(TOWN_BAYS.shutters.u[1])}) * step(${n(TOWN_BAYS.shutters.v[0])}, vMapUv.y) * step(vMapUv.y, ${n(TOWN_BAYS.shutters.v[1])}) : townOpened * step(townFlapIn, 0.0);
vec3 townFitted = townRaw * mix(1.0, ${n(shutters.brown)}, townRuddy * townWall * (1.0 - townLeaf));
townFitted = mix(townFitted, townShutter * (${n(shutters.lifted[0])} + townLuma * ${n(shutters.lifted[1])}), townFit * townWall * mix(1.0 - townRuddy, 1.0, townLeaf) * (1.0 - smoothstep(${pair(shutters.darkest)}, townLuma)) * ${n(shutters.share)});
float townTiled = townFit * townRuddy * (1.0 - townWall);
townFitted = mix(townFitted, townCoat * ${n(cloth.tone)}, townFit * townWall * smoothstep(${n(cloth.from)}, ${n(cloth.to)}, townLuma) * ${n(cloth.share)});
townFitted = mix(townFitted, vec3(townLuma), townTiled * ${n(roof.grey)});
townFitted *= mix(vec3(1.0), mix(${v(roof.old)}, ${v(roof.fresh)}, fract(townSeed * ${n(dice.tile)})) * (1.0 + ${n(roof.mottled)} * (townMottle - 0.5)), townTiled);
townFitted = mix(townFitted, ${v(roof.lichen)} * (${n(roof.lichenTone[0])} + townLuma * ${n(roof.lichenTone[1])}), townTiled * smoothstep(${pair(roof.grown)}, townPatch) * ${n(roof.share)});`;

const PANES = `float townBars = smoothstep(${pair(glass.bars)}, townLuma), townPane = townTone.b * (1.0 - townBars) * (1.0 - townClosed), townRoom = 1.0 - smoothstep(${pair(melt.room)}, townPixel);
float townDrape = fract(townWho * ${n(dice.drape)}), townMid = mix(townSill, townHead, ${n(glass.blind[0])} + ${n(glass.blind[1])} * fract(townWho * ${n(dice.blind)})), townSpan = max(townHalf, ${n(glass.narrowest)});
float townDrawn = townDrape < ${n(glass.sorts[0])} ? 1.0 : townDrape < ${n(glass.sorts[1])} ? smoothstep(townSpan * ${n(glass.drape[0])}, townSpan * ${n(glass.drape[1])}, abs(townOff)) : townDrape < ${n(glass.sorts[2])} ? 1.0 - smoothstep(townMid - ${n(glass.hem)}, townMid + ${n(glass.hem)}, townRise) : 0.0;
townDrawn = mix(${n(glass.drawn)}, townDrawn, townRoom) * step(townHead, ${n(belt.clear)});
float townStrip = uTownLevel.x > 0.5 ? step(${n(casing.strip[0])}, vMapUv.y) * step(vMapUv.y, ${n(casing.strip[1])}) * townFit : 0.0;
diffuseColor.rgb = mix(diffuseColor.rgb, townShutter * townSlats * ${n(closed.tone)}, max(townTone.b, townStrip) * townClosed);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(${v(glass.dark)}, mix(${v(glass.cloth[0])}, ${v(glass.cloth[1])}, fract(townWho * ${n(dice.cloth)})) * ${n(glass.behind)}, townDrawn), townPane);
vec3 townRay = normalize(vMirage - cameraPosition), townOut = normalize(inverseTransformDirection(nonPerturbedNormal, viewMatrix) + (vec3(${dice.lean.map((by) => `fract(townWho * ${n(by)})`).join(', ')}) - 0.5) * ${n(glass.lean)} * townRoom), townBack = reflect(townRay, townOut);
float townGraze = 1.0 - clamp(dot(-townRay, townOut), 0.0, 1.0), townGloss = fract(townWho * ${n(dice.gloss)});
townGraze *= townGraze;
float townShine = mix(mix(${n(glass.least)}, ${n(glass.most)}, townGloss * townGloss * townGloss), ${n(glass.sheer)}, townGraze * townGraze) * mix(${n(glass.lane)}, 1.0, smoothstep(0.0, ${n(light.lowMetres)}, townY)) * mix(1.0, mix(${pair(glass.sheen)}, clamp((townRise - townSill) / max(townHead - townSill, ${n(night.room.tall)}), 0.0, 1.0)), townRoom);
float townOpening = townFound * (1.0 - townShut) * (1.0 - townSolid) * (1.0 - townClosed) * townWall * step(townHead, ${n(belt.clear)}), townUp = townRise - (townSill + townHead) * 0.5, townTall = max(townHead - townSill, 0.0) * 0.5;
float townWithin = townCover(townOff, townHalf, townStride.x) * townCover(townUp, townTall, townStride.y), townPost = townCover(townOff, ${n(casing.post)}, townStride.x) * step(${n(casing.single)}, townHalf), townRail = townCover(townRise - mix(townSill, townHead, townTall < ${n(casing.tall / 2)} ? ${n(casing.cross[0])} : ${n(casing.cross[1])}), ${n(casing.rail)}, townStride.y);
float townGlazed = townCover(townOff, max(townHalf - ${n(casing.wide)}, ${n(edge.thin)}), townStride.x) * townCover(townUp, max(townTall - ${n(casing.wide)}, ${n(edge.thin)}), townStride.y) * (1.0 - townPost) * (1.0 - townRail);
float townCasing = max(townWithin - townGlazed, 0.0) * townOpening * townCrisp * (uTownLevel.x > 0.5 ? max(townTone.b, townStrip) : 1.0);
float townSort = fract(townSeed * ${n(dice.casing)}), townNook = 1.0 - ${n(reveal.dark)} * (1.0 - smoothstep(0.0, ${n(reveal.deep)}, townHead - townRise)) * townWithin * townOpening * clamp(${n(reveal.full)} / max(townPixel, ${n(edge.thin)}), 0.0, 1.0);
vec3 townJoinery = TOWN_CASINGS[townSort < ${n(casing.sorts[0])} ? 0 : townSort < ${n(casing.sorts[1])} ? 1 : townSort < ${n(casing.sorts[2])} ? 2 : 3] * mix(${n(TOWN_SKIN.recess)}, 1.0, townTone.g) * townHang;
#ifdef USE_FOG
  vec3 townAir = fogColor;
#else
  vec3 townAir = vec3(0.5);
#endif
float townTallGlass = townTone.b * townWall * (1.0 - townFound * step(townHead, ${n(belt.clear)}));
if (townTallGlass > 0.0) {
  vec2 townLeadAt = vec2(townU, townY) / ${n(stained.cell)}, townLeadOff = (0.5 - abs(fract(townLeadAt) - 0.5)) * ${n(stained.cell)};
  vec3 townStain = mix(TOWN_STAINS[int(shardHash(floor(townLeadAt) + townSeed * ${n(noise.face)}) * ${n(stained.tints.length - 0.001)})], ${v(stained.mean)}, smoothstep(${pair(stained.melt)}, townPixel));
  diffuseColor.rgb = mix(diffuseColor.rgb, townStain * (1.0 - ${n(stained.black)} * max(townCover(townLeadOff.x, ${n(stained.lead)}, townStride.x), townCover(townLeadOff.y, ${n(stained.lead)}, townStride.y))), townTallGlass);
}
float townRidge = townBack.y - (townNoise(townBack.xz * ${n(glass.ridge.size)} + townWho * ${n(noise.face)}) - 0.5) * ${n(glass.ridge.high)} * townRoom;
vec3 townMirror = townAir * mix(${v(glass.bright)}, ${v(glass.high)}, smoothstep(${pair(glass.climbs)}, townBack.y)) * mix(${n(glass.ground)}, 1.0, smoothstep(${pair(glass.horizon)}, townRidge)) * townNook;
totalEmissiveRadiance += townMirror * townShine * townPane * mix(1.0, ${n(stained.shine)}, townTallGlass) * (1.0 - townCasing);
float townAfar = smoothstep(${n(rows.from)}, ${n(rows.to)}, length(vViewPosition)) * (1.0 - uTurn), townHole = townFound * (1.0 - townSolid) * townWall * step(townHead, ${n(belt.clear)}) * townCover(townOff, townHalf, townStride.x) * townCover(townRise - (townSill + townHead) * 0.5, (townHead - townSill) * 0.5, townStride.y);
float townAway = smoothstep(${n(far.from)}, ${n(far.to)}, length(vViewPosition)) * townWall * ${n(far.share)} * (1.0 - max(min(townHole + townFlap, 1.0), townTone.b)) * (1.0 - uTurn);
diffuseColor.rgb = mix(diffuseColor.rgb, vPaint.rgb * ${n(far.plain)}, townAway);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(${v(rows.dark)}, townShutter, max(townShut, townClosed)), townHole * townAfar * ${n(rows.share)});
diffuseColor.rgb *= 1.0 - townUpright * townCover(townDrop - ${n(rows.eave / 2)}, ${n(rows.eave / 2)}, townStride.y) * townAfar * ${n(rows.under)};
totalEmissiveRadiance = totalEmissiveRadiance * (1.0 - townAway) * (1.0 - townHole * townAfar) + townMirror * ${n(rows.mirror)} * townHole * townAfar * (1.0 - max(townShut, townClosed)) * (1.0 - townCasing);
diffuseColor.rgb = mix(diffuseColor.rgb * townNook, townJoinery * townNook, townCasing * mix(1.0, ${n(casing.afar)}, townAfar));
float townMist = (1.0 - exp(-max(length(vViewPosition) - ${n(mist.from)}, 0.0) / ${n(mist.metres)})) * mix(1.0, ${n(mist.high)}, smoothstep(${pair(mist.climbs)}, townY)) * ${n(mist.share)} * (1.0 - uTurn) * (1.0 - ${n(mist.dusk)} * uDusk);
diffuseColor.rgb *= 1.0 - townMist;
totalEmissiveRadiance = mix(totalEmissiveRadiance, townAir * ${v(mist.tint)}, townMist);`;

const { lamp, street, sky, room, slit, waking } = night;

const LIT = `float townLate = max(uTurn, uDusk * ${n(night.dusk)}), townLamps = max(uTurn, uDusk * ${n(lamp.dusk)});
if (townLate > 0.0) {
  diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, ${v(TOWN_SKIN.luma)}) * ${v(night.grey)}, ${n(night.calm)} * uTurn) * mix(vec3(1.0), ${v(night.stone)}, uTurn);
  float townCell = townU / ${n(lamp.every)} + townSeed * ${n(lamp.shift[0])} + townFace * ${n(lamp.shift[1])}, townLantern = shardHash(vec2(floor(townCell) + townFace * ${n(dice.lamp[0])}, townSeed * ${n(dice.lamp[1])}));
  vec2 townGap = vec2((fract(townCell) - 0.5) * ${n(lamp.every)}, townY - ${n(lamp.high)} - ${n(lamp.higher)} * fract(townLantern * ${n(dice.lantern)}));
  float townPool = 1.0 / (1.0 + dot(townGap, townGap) / ${n(lamp.reach)}), townStreet = townY < 0.0 ? exp(townY / ${n(street.below)}) : exp(-townY / ${n(street.metres)});
  float townQuay = mix(1.0, ${n(lamp.inland)}, smoothstep(${pair(lamp.quay)}, vMirage.y - townY));
  vec3 townLamp = ${v(lamp.colour)} * townQuay * (townPool * townPool * mix(1.0, ${n(lamp.above)}, smoothstep(${pair(lamp.shaded)}, townGap.y)) * step(${n(1 - lamp.share)}, townLantern) * ${n(lamp.bright)} + townStreet * ${n(street.bright)});
  vec3 townSky = mix(${v(sky.wall)}, ${v(sky.roof)}, smoothstep(${pair(sky.tilt)}, vTownWay.y));
  totalEmissiveRadiance += diffuseColor.rgb * (townLamp * townLamps + townSky * uTurn);
  float townLiving = fract(townSeed * ${n(dice.living)}), townAlive = mix(${pair(room.alive)}, townLiving * townLiving), townHome = shardHash(vec2(floor(townMiddle / ${n(room.flat)} + townSeed * ${n(dice.home[0])}) + townFace * ${n(dice.home[1])}, townStorey * ${n(dice.home[2])} + townSeed * ${n(dice.home[3])}));
  float townDim = fract(townWho * ${n(dice.dim)}), townLevel = ${n(room.least)} + ${n(room.most)} * townDim * townDim * townDim, townOn = step(townHome, townAlive) * step(${n(room.dark)}, townWho) * townFound, townWaking = ${n(waking[0])} * fract(townWho * ${n(dice.waking)}), townNow = smoothstep(townWaking, townWaking + ${n(waking[1])}, townLate);
  vec3 townTint = fract(townWho * ${n(dice.cool)}) > ${n(room.cooled)} ? ${v(room.cool)} : mix(${v(room.warm)}, ${v(room.pale)}, fract(townWho * ${n(dice.warm)}));
  float townInside = mix(1.0, mix(mix(${n(room.floor)}, ${n(room.ceiling)}, clamp((townRise - townSill) / max(townHead - townSill, ${n(room.tall)}), 0.0, 1.0)), ${n(room.cloth)}, townDrawn), townRoom);
  vec3 townGlow = mix(mix(${v(room.warm)}, ${v(room.pale)}, 0.5) * townAlive * ${n(room.mean)}, townTint * townLevel * townInside * townOn * townNow, 1.0 - smoothstep(${pair(melt.glow)}, townPixel));
  totalEmissiveRadiance += townGlow * townTone.b * (1.0 - townClosed * ${n(1 - closed.glows)}) * (1.0 - townBars * uTownLevel.z) * ${n(room.bright)} * townLate;
  float townSlit = mix(smoothstep(${pair(slit.open)}, fract(townRise / ${n(slit.every)})), ${n(slit.mean)}, smoothstep(${pair(slit.melt)}, townPixel)) * (1.0 - smoothstep(townHalf - townFine, townHalf + townFine, abs(townOff))) * step(townSill, townRise) * step(townRise, townHead);
  totalEmissiveRadiance += townTint * townLevel * townSlit * townShut * townFit * townWall * townOn * townNow * (1.0 - smoothstep(${pair(melt.glow)}, townPixel)) * ${n(slit.bright)} * townLate;
}`;

export const townLevel = (near: boolean): readonly [number, number, number] => [near ? 1 : 0, near ? TOWN_SKIN.gain.near : TOWN_SKIN.gain.far, near ? room.bars : 0];

const NEAR = 'if (uTownLevel.x > 0.5)', FAR = 'if (uTownLevel.x < 0.5)';

export const TOWN_FRAGMENT = `vec4 townTone, townSurface = vec4(1.0);
${NEAR} {
  townTone = vTone;
  townSurface = texture2D(tTownSurface, vMapUv);
  roughnessFactor *= townSurface.g;
  metalnessFactor *= townSurface.b;
} else townTone = vec4(texture2D(tTownMask, vMapUv).rgb, 1.0);
float townSeed = vPaint.a, townPixel = length(fwidth(vTownSpot.xyz)) * ${n(TOWN_SKIN.pixel)};
${BAY_GLSL}
float townWho = shardHash(vec2(townMiddle * ${n(dice.window[0])} + townFace * ${n(dice.window[1])}, townStorey * ${n(dice.window[2])} + townSeed * ${n(dice.window[3])}));
float townWall = 1.0 - smoothstep(${pair(edge.wall)}, abs(vTownWay.y)), townBlank = fract(townSeed * ${n(dice.blank[0])} + townFace * ${n(dice.blank[1])});
vec2 townStride = max(fwidth(vec2(townU, townY)), vec2(${n(rows.least)}));
float townSolid = townFound * (1.0 - townShut) * (1.0 - townLeaved) * townWall * step(townHead, ${n(belt.clear)}) * step(fract(townWho * ${n(dice.solid)}), mix(${n(blind.few)}, ${n(blind.many)}, townBlank * townBlank * townBlank));
float townRing = max(abs(townOff) - townHalf, max(townSill - townRise, townRise - townHead)), townFine = max(townPixel * ${n(edge.soft)}, ${n(edge.least)}), townBlind = townSolid * (1.0 - smoothstep(${n(blind.margin)} - townFine, ${n(blind.margin)} + townFine, townRing));
townTone = mix(townTone, vec4(1.0, townTone.g, 0.0, townTone.a), townBlind);
float townFaint = smoothstep(${n(faint.from)}, ${n(faint.to)}, length(vViewPosition)) * (1.0 - uTurn), townCrisp = 1.0 - ${n(faint.share)} * townFaint;
vec2 townAcrossX = dFdx(vMapUv) * ${n(faint.wider)}, townAcrossY = dFdy(vMapUv) * ${n(faint.wider)};
if (townFaint > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, texture2DGradEXT(map, vMapUv, townAcrossX, townAcrossY).rgb, townFaint);
vec3 townRaw = mix(diffuseColor.rgb, ${v(blind.tone)}, townBlind), townBlaze = totalEmissiveRadiance / max(townRaw, vec3(${n(edge.least)}));
${fireOnTown(TOWN_SHADE.low, TOWN_SHADE.tall)}
float townLuma = dot(townRaw, ${v(TOWN_SKIN.luma)}), townRuddy = smoothstep(${pair(shutters.ruddy)}, townRaw.r / max(townRaw.b, ${n(edge.least)}));
float townFit = clamp((1.0 - townTone.r) * (1.0 - townTone.b), 0.0, 1.0);
${WALLS}
${FAR} townCoat *= 1.0 - townWall * (${eaveShade(eave.near)} + ${eaveShade(eave.far)});
${FITTINGS}
vec3 townPlaster = mix(townFitted, townRaw * townCoat, townTone.r);
float townBase = (1.0 - smoothstep(${pair(age.base.from)}, townY)) * townWall * (1.0 - townIvy);
townPlaster = mix(townPlaster, mix(townPlaster, vec3(dot(townPlaster, ${v(TOWN_SKIN.luma)})), ${n(age.base.grey)}) * ${v(age.base.colour)} * (1.0 - ${n(age.base.runs)} * townRuns), townBase);
float townAside = min(abs(townPlane + ${n(TOWN_BAYS.half)} - townTops.g * ${n(TOWN_BAYS.half * 2)}), abs(townPlane + ${n(TOWN_BAYS.half)} - townTops.a * ${n(TOWN_BAYS.half * 2)}));
float townInset = step(${n(reveal.aside)}, townAside) * (1.0 - smoothstep(${pair(reveal.sunk)}, townTone.g)) * townWall * townTone.r * uTownLevel.x;
diffuseColor.rgb = townPlaster * mix(${n(TOWN_SKIN.recess)}, 1.0, townTone.g) * mix(1.0, ${n(reveal.side)}, townInset) * townHang * uTownLevel.y;
totalEmissiveRadiance = townBlaze * diffuseColor.rgb;
${PANES}
${FAR} roughnessFactor = mix(roughnessFactor, ${n(glass.rough)}, townTone.b);
${LIT}`;

export const TOWN_OCCLUDED = `${NEAR} {
  reflectedLight.indirectDiffuse *= townSurface.r;
  reflectedLight.indirectSpecular *= computeSpecularOcclusion(saturate(dot(geometryNormal, geometryViewDir)), townSurface.r, material.roughness);
}`;

export const TOWN_LIGHT = `float townOpen = 1.0 - uTurn, townFarther = smoothstep(${pair(light.street.far)}, length(vViewPosition)), townSunny = smoothstep(${pair(light.sunny)}, dot(reflectedLight.directDiffuse, ${v(TOWN_SKIN.luma)}) / max(dot(diffuseColor.rgb, ${v(TOWN_SKIN.luma)}), ${n(edge.thin)}));
reflectedLight.directDiffuse *= mix(vec3(1.0), ${v(light.sun)}, townOpen * (1.0 - ${n(light.dusk)} * uDusk)) * mix(1.0, ${n(light.afar)}, townOpen * (1.0 - uDusk) * smoothstep(${n(far.from)}, ${n(far.to)}, length(vViewPosition)));
float townBrim = ${n(+(light.brim.out * DAY.sun[1]).toFixed(4))} / max(dot(probeRise.xz, vec2(${n(DAY.sun[0])}, ${n(DAY.sun[2])})), ${n(light.brim.least)});
reflectedLight.directDiffuse *= 1.0 - ${n(light.brim.dark)} * townUpright * (1.0 - smoothstep(townBrim * ${n(light.brim.full)} - townStride.y * 0.5, townBrim + townStride.y * 0.5, townDrop)) * (1.0 - probeCast) * townOpen * (1.0 - uDusk);
#if defined( RE_IndirectDiffuse )
  float townGiven = ${n(light.given.enough)} / max(dot(irradiance, ${v(TOWN_SKIN.luma)}), ${n(light.given.least)}), townLift = clamp(townGiven - 1.0, 0.0, 1.0);
  vec3 townShade = mix(${v(light.given.open)} * sqrt(min(townGiven, 1.0)), mix(${v(light.bounce)}, ${v(light.sky)}, max(smoothstep(${pair(light.climbs)}, townY), 1.0 - townWall)), townLift);
  irradiance *= mix(vec3(1.0), ${v(light.shade)} * mix(townShade, vec3(1.0), max(townSunny, ${n(light.dusk)} * uDusk)) * mix(${n(light.low)}, 1.0, smoothstep(0.0, ${n(light.lowMetres)}, townY)) * mix(1.0, ${n(light.side)}, townWall * step(0.5, townFace)), townOpen);
  irradiance = mix(irradiance, dot(irradiance, ${v(TOWN_SKIN.luma)}) * mix(${v(light.filled.high)}, ${v(light.filled.foot)}, max(1.0 - smoothstep(${pair(light.climbs)}, townY), townLift)), townOpen * townWall * ${n(light.filled.share)} * (1.0 - max(townSunny, ${n(light.dusk)} * uDusk)));
  irradiance += mix(${v(light.street.foot)}, ${v(light.street.high)}, smoothstep(${pair(light.climbs)}, townY)) * mix(${n(light.street.roofs)}, 1.0, townWall) * mix(1.0, ${n(light.street.kept)}, townFarther) * townOpen * (1.0 - max(townSunny, ${n(light.dusk)} * uDusk));
  irradiance *= mix(vec3(1.0), vPaint.rgb / max(dot(vPaint.rgb, ${v(TOWN_SKIN.luma)}), ${n(edge.thin)}), ${n(light.filled.painted)} * townOpen * townWall * (1.0 - townSunny) * (1.0 - uDusk));
  irradiance *= 1.0 - ${n(TOWN_SHADE.around.dark)} * townHemmed;
  irradiance *= mix(vec3(1.0), mix(${v(light.sides.dim)} * mix(1.0, ${n(light.apart)}, townFarther), ${v(light.sides.bright)}, smoothstep(${pair(light.sides.band)}, dot(probeRise.xz, vec2(${sunward.map((part) => n(+part.toFixed(4))).join(', ')})))), townOpen * townWall * (1.0 - townSunny) * (1.0 - uDusk));
#endif`;

export const TOWN_NORMAL = `normal = normalize(mix(normal, nonPerturbedNormal, smoothstep(${n(far.reliefFrom)}, ${n(far.reliefTo)}, length(vViewPosition)) * ${n(far.relief)}));`;
