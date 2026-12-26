import * as THREE from 'three';
import { SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import { BROOM, BROOM_PARS, broomBody, broomColour, broomMaps } from './broom.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { DECK_NOISE, JOINT_GLOW, JOINT_STEEL, jointWear } from './deck-joint.ts';
import { DECK_BANDS, DECK_LOCK, DECK_LOCKED, DECK_LOOK, deckLit, type DeckClock } from './deck-skin.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

export const SLIP_SKIN = {
  albedo: [0.127, 0.131, 0.124],
  relief: 1.4,
  rough: [0.94, 0.4],
  seam: { joint: 0.022, across: 2.93, wide: 0.011, dark: 0.66, least: 0.5, sway: 2.3, stain: { reach: 0.14, dark: 0.13, run: 2.1 } },
  paint: [0.8, 0.79, 0.755],
  centre: 0.12,
  weed: {
    top: 3.4, ends: 1.9, sway: [0.37, 0.19, 0.9], broad: [0.83, 0.1], tongue: [2.7, 0.3], fine: [1.5, 1.1], share: [0.42, 0.34, 0.24],
    wall: [0.6, 0.42], seam: [0.18, 0.24], joint: [0.24, 0.27], need: [0.04, 0.63, 0.42, 0.3], low: [0.05, 1.05], high: [0.9, 3], soft: [0.04, 0.11, 0.08, 0.34, 0.27],
    run: { scale: [3.3, 0.15], from: [0.68, 0.88], clean: 0.7, clear: [1.2, 2.1] },
    track: { lateral: 0.88, sway: [0.11, 0.3], half: [0.15, 0.32], ragged: [5.3, 0.9, 0.18], clean: 0.84, from: [-0.1, 0.35] },
    slime: [0.6, 0.62, 0.5], thin: [0.033, 0.038, 0.022], thick: [0.0155, 0.016, 0.0098], grain: [0.55, 0.5], cover: 0.93, rough: [0.72, 0.84],
  },
  wet: { to: [2.4, 5.4], dark: 0.5, dries: [8, 210], ragged: 0.8, soft: 0.2, fresh: 0.7, runs: [[1.1, 9.5], [3.4, 23]] },
  bleach: { from: [6, 13.6], gain: 1.12 },
  ragged: { cells: [1.9, 4.7], high: 1.3, grain: 0.35 },
  ends: { centre: [SKY.closes - 22, SKY.closes - 14], left: [SKY.closes - 8, SKY.closes - 2], right: [SKY.merges - 26, SKY.merges - 14] },
  glow: { floor: 0.45, warm: [1, 0.74, 0.44] },
  runs: {
    lasts: 58, begins: -30, pace: 5.2, bends: [0.31, 0.029, 1.1], frays: [1.9, 0.083, 0.34], need: [0.76, 0.33], soft: 0.3, dries: 0.22, patch: [0.55, 0.047], braid: [1.6, 0.11],
    vein: { scale: [1.7, 0.043], wide: [0.03, 0.15] }, thread: { scale: [5.3, 0.13], wide: [0.04, 0.2] }, fleck: { scale: [0.61, 0.052], from: [0.8, 1.2] }, share: [0.62, 0.42, 0.22], colour: [0.6, 0.64, 0.645], most: 0.62, rough: 0.55,
    sheet: { rough: 0.3, dark: 0.82, waves: [1.1, 2.3], tilt: 0.11 },
  },
  film: {
    mean: 0.15, swash: [0.13, 0.05, 0.09], pace: [0.9, 2.3, 0.35], edge: [0.02, 0.015], line: 0.012, contact: 0.085, colour: [0.0095, 0.044, 0.054], share: 0.74, rough: 0.2, foam: [0.62, 0.66, 0.665],
    lace: { first: [2.7, 0.5], second: [4.9, -0.7], warp: [2.1, 0.34], wide: [0.008, 0.1], mean: 0.3, fades: [0.3, 1.1], patch: [0.47, 0.83], from: [0.4, 0.78], fleck: 13 }, shares: [0.6, 0.58, 0.58], ripple: 0.13,
    shine: { least: 0.13, crest: 0.34, scale: [0.42, 2.1], from: [0.52, 0.86] },
  },
  ledge: { shine: 0.24, dark: 0.55 },
} as const;

const { albedo, relief, rough, seam, paint, centre, weed, wet, bleach, ragged, ends, glow, runs, film, ledge } = SLIP_SKIN, { lines } = DECK_LOOK;

const turned = (scale: number, turn: number): string => `mat2(${[Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn)].map((part) => n(Number((part * scale).toFixed(4)))).join(', ')})`;
const above = `(vMirage.y - (${n(SEA_LEVEL)}))`;

const growth = (from: number, long: number, light: boolean): string => {
  const { sway, broad, tongue, fine, share, wall, seam: along, joint, need, low, high, soft, run, track } = weed, { across } = seam;
  return `float weedHigh = vRest.y - (${n(SEA_LEVEL)}), deckWeed = 0.0, weedDeep = 0.0, weedSlime = 0.0;
if (weedHigh < ${n(weed.top)}) {
  vec2 weedAt = vec2(vDeck.x${light ? '' : ` + (deckNoise(vDeck * ${v([sway[0], sway[1]])} + 31.0) - 0.5) * ${n(sway[2])}`}, vDeck.y);
  float weedBody = deckNoise(weedAt * ${v(broad)} + 3.0) * ${n(share[0])} + deckNoise(weedAt * ${v(tongue)} + 17.0) * ${n(share[1])} + clamp(0.5 - broomNear * ${n(fine[0])} - broomCoarse * ${n(fine[1])}, 0.0, 1.0) * ${n(share[2])};
  float weedHold = max(exp(-max(deckNear, 0.0) / ${n(wall[0])}) * ${n(wall[1])}, max(exp(-abs(deckOff(vDeck.x - ${n(across)}, ${n(across * 2)})) / ${n(along[0])}) * ${n(along[1])}, exp(-abs(deckOff(vDeck.y - ${n(from)}, ${n(long)})) / ${n(joint[0])}) * ${n(joint[1])}));
  float weedEnds = smoothstep(${n(weed.ends)}, ${n(weed.top)}, weedHigh), weedNeed = mix(${n(need[0])}, ${n(need[1])}, smoothstep(${low.map(n).join(', ')}, weedHigh)) + ${n(need[2])} * smoothstep(${high.map(n).join(', ')}, weedHigh) + ${n(need[3])} * weedEnds - weedHold * (1.0 - weedEnds);
  float weedRun = ${light ? '0.0' : `smoothstep(${run.from.map(n).join(', ')}, deckNoise(weedAt * ${v(run.scale)} + 57.0)) * ${n(run.clean)} * smoothstep(${run.clear.map(n).join(', ')}, abs(vDeck.x))`};
  float weedLane = abs(abs(vDeck.x + (deckNoise(vec2(vDeck.y * ${n(track.sway[0])}, 5.0)) - 0.5) * ${n(track.sway[1])}) - ${n(track.lateral)}) + (deckNoise(vDeck * ${v([track.ragged[0], track.ragged[1]])}) - 0.5) * ${n(track.ragged[2])};
  float weedKept = 1.0 - max(weedRun, (1.0 - smoothstep(${track.half.map(n).join(', ')}, weedLane)) * ${n(track.clean)}) * smoothstep(${track.from.map(n).join(', ')}, weedHigh);
  deckWeed = smoothstep(weedNeed - ${n(soft[0])}, weedNeed + ${n(soft[1])}, weedBody) * weedKept;
  weedDeep = smoothstep(weedNeed + ${n(soft[2])}, weedNeed + ${n(soft[3])}, weedBody) * weedKept;
  weedSlime = smoothstep(weedNeed - ${n(soft[4])}, weedNeed + 0.02, weedBody);
}`;
};

const surface = (from: number, long: number, light: boolean): string => `vec2 deckSoft = max(fwidth(vDeck), vec2(0.0005)), deckIn = vDeck - ${v([-seam.across, from])};
float deckNear = min(vRails.x - vDeck.x, vRails.y + vDeck.x);
${deckLit}
${broomBody({ at: 'vDeck', soft: 'deckSoft', inside: 'deckIn', slab: [seam.across * 2, long], lanes: [0], light })}
float deckFine = 1.0 + broomCoarse;
float deckTide = vRest.y - (${n(SEA_LEVEL)}) + (deckNoise(vDeck / ${v(ragged.cells)} + 61.0) - 0.5) * ${n(ragged.high)} + broomCoarse * ${n(ragged.grain)};
${growth(from, long, light)}
float deckDries = clamp((uStation - vLock - ${n(wet.dries[0])}) / ${n(wet.dries[1] - wet.dries[0])}, 0.0, 1.0), deckDamp = deckNoise(vDeck / ${v(wet.runs[0])}) * 0.55 + deckNoise(vDeck / ${v(wet.runs[1])} + 13.0) * 0.45;
float deckFresh = 1.0 - smoothstep(${n(-wet.soft)}, ${n(wet.soft)}, deckDries * ${n(Number((1 + wet.soft * 2 + wet.ragged).toFixed(4)))} - ${n(wet.soft)} - deckDamp * ${n(wet.ragged)});
float deckWet = 1.0 - smoothstep(${wet.to.map(n).join(', ')}, deckTide);
float deckJointAway = abs(deckOff(deckIn.y, ${n(long)})), deckSeamAway = abs(deckOff(deckIn.x, ${n(seam.across * 2)}));
float deckGap = max(deckBand(deckJointAway, ${n(seam.joint)}, deckSoft.y), deckBand(deckSeamAway, ${n(seam.wide)}, deckSoft.x)) * mix(${n(seam.least)}, 1.0, broomEven((vDeck.x + vDeck.y) / ${n(seam.sway)}, 47.0, (deckSoft.x + deckSoft.y) / ${n(seam.sway)}));
float deckStain = max(broomStain(deckJointAway, ${n(seam.stain.reach)}, deckSoft.y), broomStain(deckSeamAway, ${n(seam.stain.reach)}, deckSoft.x)) * broomEven((vDeck.x + vDeck.y) / ${n(seam.stain.run)}, 71.0, (deckSoft.x + deckSoft.y) / ${n(seam.stain.run)});
diffuseColor.rgb *= broomTone * mix(1.0, ${n(bleach.gain)}, smoothstep(${bleach.from.map(n).join(', ')}, deckTide)) * (1.0 - ${n(seam.dark)} * deckGap) * (1.0 - ${n(seam.stain.dark)} * deckStain) * min(mix(1.0, ${n(wet.dark)}, deckWet), mix(1.0, ${n(wet.fresh)}, deckFresh));
deckWet = max(deckWet, deckFresh);
roughnessFactor = mix(${n(rough[0])}, ${n(rough[1])}, deckWet);
${jointWear(null)}`;

const PAINT = `float deckDash = deckBand(deckOff(vDeck.y, ${n(lines.every)}), ${n(lines.dash)}, deckSoft.y) * (1.0 - smoothstep(${ends.centre.map(n).join(', ')}, vDeck.y));
float deckSide = vDeck.x > 0.0 ? 1.0 - smoothstep(${ends.left.map(n).join(', ')}, vDeck.y) : 1.0 - smoothstep(${ends.right.map(n).join(', ')}, vDeck.y);
float deckMark = max(deckBand(deckNear - ${n(lines.inside)}, ${n(lines.wide)}, deckSoft.x) * deckSide, deckBand(vDeck.x, ${n(centre)}, deckSoft.x) * deckDash) * (1.0 - 0.8 * deckWeed) * mix(1.0, 0.7, smoothstep(1.02, 1.32, deckFine)) * (1.0 - joinOn) * (1.0 - 0.35 * deckRubber);
diffuseColor.rgb = mix(diffuseColor.rgb, ${v(paint)} * (0.8 + 0.2 * deckFine) * mix(1.0, 0.6, deckWet), deckMark * (1.0 - deckGap));
diffuseColor.rgb *= mix(vec3(1.0), ${v(weed.slime)}, weedSlime);
diffuseColor.rgb = mix(diffuseColor.rgb, mix(${v(weed.thin)}, ${v(weed.thick)}, weedDeep) * (${n(weed.grain[0])} + ${n(weed.grain[1])} * deckFine), deckWeed * ${n(weed.cover)});
roughnessFactor = mix(roughnessFactor, mix(${weed.rough.map(n).join(', ')}, weedDeep), deckWeed);`;

const runsOff = (light: boolean): string => `float runLeft = 1.0 - smoothstep(${n(runs.begins)}, ${n(runs.lasts)}, uStation - vLock), deckTilt = 0.0;
if (runLeft > 0.0) {
  vec2 runAt = vec2(vDeck.x + (deckNoise(vDeck * ${v([runs.bends[0], runs.bends[1]])} + 3.0) - 0.5) * ${n(runs.bends[2])}${light ? '' : ` + (deckNoise(vDeck * ${v([runs.frays[0], runs.frays[1]])} + 21.0) - 0.5) * ${n(runs.frays[2])}`}, vDeck.y + uTime * ${n(runs.pace)});
  float runNeed = mix(${runs.need.map(n).join(', ')}, runLeft), runPatch = smoothstep(runNeed, runNeed + ${n(runs.soft)}, deckNoise(runAt * ${v(runs.patch)} + 40.0) * 0.64 + deckNoise(runAt * ${v(runs.braid)} + 71.0) * 0.36);
  float runVein = 1.0 - smoothstep(${n(runs.vein.wide[0])}, ${n(runs.vein.wide[1])} + deckSoft.x * ${n(runs.vein.scale[0])}, abs(deckNoise(runAt * ${v(runs.vein.scale)}) - 0.5));
  float runThread = (1.0 - smoothstep(${runs.thread.wide.map(n).join(', ')}, abs(deckNoise(runAt * ${v(runs.thread.scale)} + 9.0) - 0.5))) * (1.0 - smoothstep(0.35, 1.1, deckSoft.x * ${n(runs.thread.scale[0])}));
  float runFoam = clamp(runVein * ${n(runs.share[0])} + runThread * ${n(runs.share[1])}, 0.0, 1.0) * runPatch * (${n(runs.share[2])} + ${n(Number((1 - runs.share[2]).toFixed(4)))} * ${light ? '0.5' : `smoothstep(${runs.fleck.from.map(n).join(', ')}, texture2D(map, runAt * ${v(runs.fleck.scale)}).g / ${n(BROOM.mean[1])})`}) * ${n(runs.most)} * smoothstep(0.0, ${n(runs.dries)}, runLeft);
  diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, ${n(runs.sheet.dark)}, runLeft), ${v(runs.colour)}, runFoam);
  roughnessFactor = mix(mix(roughnessFactor, ${n(runs.sheet.rough)}, runLeft * 0.7), ${n(runs.rough)}, runFoam);
  deckTilt = (deckCloud(runAt * ${v(runs.sheet.waves)} + 5.0, deckSoft * ${v(runs.sheet.waves)}) - 0.5) * ${n(runs.sheet.tilt)} * runLeft;
}`;

const FILM = `float filmHigh = ${above}, filmSoft = max(fwidth(filmHigh), 0.0005), filmed = 0.0, deckLedge = 1.0 - smoothstep(-0.12, -0.02, deckNear), deckShine = mix(1.0, ${n(ledge.shine)}, deckLedge);
diffuseColor.rgb *= mix(1.0, ${n(ledge.dark)}, deckLedge);
if (filmHigh < 1.0) {
  float filmTop = ${n(film.mean)} + ${n(film.swash[0])} * sin(uTime * ${n(film.pace[0])} + (deckNoise(vec2(vDeck.x * 0.17, 2.0)) - 0.5) * 4.0) + ${n(film.swash[1])} * sin(uTime * ${n(film.pace[1])} + vDeck.x * 0.7) + (deckNoise(vec2(vDeck.x * 1.3, uTime * ${n(film.pace[2])})) - 0.5) * ${n(film.swash[2])};
  filmed = 1.0 - smoothstep(filmTop - ${n(film.edge[0])} - filmSoft, filmTop + ${n(film.edge[1])}, filmHigh);
  float filmDeep = clamp((filmTop - filmHigh) / 0.3, 0.0, 1.0);
  vec2 webAt = vDeck + (vec2(deckNoise(vDeck * ${n(film.lace.warp[0])} + vec2(0.0, uTime * 0.21)), deckNoise(vDeck * ${n(film.lace.warp[0])} + vec2(17.0, -uTime * 0.17))) - 0.5) * ${n(film.lace.warp[1])} + vec2(0.0, uTime * 0.31);
  float web = min(abs(deckNoise(${turned(film.lace.first[0], film.lace.first[1])} * webAt) - 0.5), abs(deckNoise(${turned(film.lace.second[0], film.lace.second[1])} * webAt + 11.0) - 0.5) * 1.3), webSoft = max(deckSoft.x, deckSoft.y) * ${n(film.lace.first[0])};
  float lace = mix(1.0 - smoothstep(${n(film.lace.wide[0])}, ${n(film.lace.wide[1])} + webSoft * 0.3, web), ${n(film.lace.mean)}, smoothstep(${film.lace.fades.map(n).join(', ')}, webSoft)) * (0.3 + 0.7 * smoothstep(0.22, 0.72, deckCloud(webAt * ${n(film.lace.fleck)}, deckSoft * ${n(film.lace.fleck)})));
  float filmPatch = smoothstep(${film.lace.from.map(n).join(', ')}, deckNoise(vDeck * ${v(film.lace.patch)} + vec2(uTime * 0.13, uTime * 0.23)));
  float filmLine = exp(-abs(filmHigh - filmTop) / max(${n(film.line)}, filmSoft)) * min(1.0, ${n(film.line * 2)} / filmSoft) * (0.3 + 0.7 * lace) * smoothstep(0.2, 0.7, deckNoise(vDeck * vec2(2.9, 1.7) + vec2(uTime * 0.3, 0.0)));
  float filmContact = (1.0 - smoothstep(0.0, ${n(film.contact)}, abs(filmHigh))) * (0.22 + 0.78 * lace) * smoothstep(0.25, 0.75, deckNoise(vDeck * vec2(0.8, 1.9) - uTime * 0.27));
  float filmFoam = clamp(filmLine * ${n(film.shares[0])} + lace * filmPatch * filmed * ${n(film.shares[1])} + filmContact * ${n(film.shares[2])}, 0.0, 0.85);
  float filmCrest = smoothstep(${film.shine.from.map(n).join(', ')}, deckCloud(vDeck * ${v(film.shine.scale)} + vec2(uTime * 0.2, uTime * 0.9), deckSoft * ${v(film.shine.scale)}));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${v(film.colour)}, filmed * ${n(film.share)} * (0.35 + 0.65 * filmDeep));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${v(film.foam)}, filmFoam);
  roughnessFactor = mix(mix(roughnessFactor, ${n(film.rough)}, filmed), 0.7, filmFoam);
  deckShine = mix(deckShine, ${n(film.shine.least)} + ${n(film.shine.crest)} * filmCrest, filmed);
  normal = normalize(mix(normal, nonPerturbedNormal, filmed * 0.9) + vec3(deckNoise(webAt * 3.1) - 0.5, deckNoise(webAt * 3.1 + 7.0) - 0.5, 0.0) * ${n(film.ripple)} * filmed);
}
normal = normalize(normal + vec3(0.0, deckTilt, 0.0));`;

export function slipSkin(shared: MirageUniforms, clock: DeckClock, from: number, long: number, light = false): THREE.MeshStandardMaterial {
  return finish(new THREE.MeshStandardMaterial({ ...broomMaps(), color: broomColour(albedo), roughness: 1, normalScale: new THREE.Vector2(relief, relief) }), shared, 'slip-deck', {
    probes: true, uniforms: { ...clock },
    vertex: { declare: `${DECK_LOCK.declare}\nattribute vec2 aRails;\nattribute float aEdge;\nvarying vec2 vDeck;\nvarying vec2 vRails;\nvarying float vEdge;`, body: `${DECK_LOCK.body}\nvDeck = uv;\nvRails = aRails;\nvEdge = aEdge;` },
    declare: `${DECK_LOCKED}\nvarying vec2 vDeck;\nvarying vec2 vRails;\nvarying float vEdge;\n${DECK_BANDS}\n${DECK_NOISE}\n${BROOM_PARS}`,
    fragment: `${surface(from, long, light)}\n${PAINT}\n${runsOff(light)}\n${JOINT_STEEL}\n${FILM}
totalEmissiveRadiance += diffuseColor.rgb * ${v(glow.warm)} * ${n(glow.floor)} * ${JOINT_GLOW} * uTurn;
${DAY_FILL_GLSL}`,
    occluded: 'reflectedLight.indirectSpecular *= deckShine;',
  });
}
