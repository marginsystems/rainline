import * as THREE from 'three';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { surfaceMaps } from '../surfaces.ts';
import { BROOM, broomColour, broomMaps } from './broom.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { BLAZE, finish, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { steelShader } from './steel-skin.ts';

export const DECK_LOOK = {
  lines: { inside: 0.6, wide: 0.1, centre: 0.085, dash: 2.25, every: 12, paint: [0.62, 0.6, 0.545], rough: 0.5, night: 0.42 },
  lamps: { warm: [1, 0.74, 0.44], floor: 0.45, pool: 1.5, along: 5.2, across: 3.4, wakes: 9, every: 4.7 },
  held: 0.45,
  weed: { colour: [0.05, 0.062, 0.028], to: [0.2, 1.5] },
  steel: { scan: 2.6, rough: 0.6, metal: 0.12, glow: [0.06, 0.17], fall: 7 },
  cast: { scan: 2.6, rough: 0.88, albedo: [0.205, 0.206, 0.19], calm: 0.45, form: [1.22, 2.44, 0.008], shade: 0.4, broad: { scale: 0.21, gain: 0.5 }, run: { scale: [0.061, 0.017], blur: 1.5, gain: 1.7, from: [0.08, 0.55], share: 0.55, colour: [0.6, 0.56, 0.5] }, glow: [0.09, 0.25], soaked: { dries: [10, 190], uneven: 70, dark: 0.46, rough: 0.42 } },
  lens: { off: [0.05, 0.045, 0.036], day: 0.6, ribs: 7, deep: 0.42, heart: { gain: 0.9, fall: 16 }, rim: 0.62 },
  paint: { colour: [0.64, 0.62, 0.56], night: 0.5, rough: 0.5, worn: [0.205, 0.255], comes: 21, offset: -4 },
} as const;

export interface DeckClock {
  readonly uStation: THREE.IUniform<number>;
}

export const deckClock = (): DeckClock => ({ uStation: { value: 0 } });

const forks = new WeakMap<MirageUniforms, DeckClock>();

export function forkClock(shared: MirageUniforms): DeckClock {
  const clock = forks.get(shared) ?? deckClock();
  forks.set(shared, clock);
  return clock;
}

export const DECK_LOCK = { declare: 'attribute float aLock;\nvarying float vLock;\nvarying vec3 vRest;', body: 'vLock = aLock;\nvRest = position;' } as const;
export const DECK_LOCKED = 'varying float vLock;\nvarying vec3 vRest;\nuniform float uStation;';

export const DECK_BANDS = `float deckOff(float at, float every){ return (fract(at / every + 0.5) - 0.5) * every; }
float deckBand(float away, float reach, float soft){ return clamp((min(away + soft * 0.5, reach) - max(away - soft * 0.5, -reach)) / soft, 0.0, 1.0); }`;

const { lamps, weed } = DECK_LOOK;
export const deckLit = `float deckLit = smoothstep(vLock, vLock + ${n(lamps.wakes)}, uStation);`;

const HELD = `reflectedLight.directDiffuse *= mix(1.0, ${n(DECK_LOOK.held)}, uTurn);`;

const tideMark = (broad: string): string => `float restTide = vRest.y - (${n(SEA_LEVEL)}) + (${broad} - 0.5) * 0.9;
diffuseColor.rgb = mix(${v(weed.colour)} * (0.6 + ${broad}), diffuseColor.rgb, smoothstep(${weed.to.map(n).join(', ')}, restTide));`;

const nightGlow = ([floor, lit]: readonly [number, number], fall: number): string => `${deckLit}
totalEmissiveRadiance += diffuseColor.rgb * ${v(lamps.warm)} * (${n(floor)} + ${n(lit)} * deckLit * exp(-max(-vRest.y, 0.0) / ${n(fall)})) * uTurn;`;

export function steelSkin(shared: MirageUniforms, clock: DeckClock, name: string): THREE.MeshStandardMaterial {
  const { scan, rough, metal, glow, fall } = DECK_LOOK.steel, steel = steelShader(BLAZE.reach);
  return finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / scan), vertexColors: true, roughness: rough, metalness: metal }), shared, name, {
    probes: true, uniforms: { ...clock },
    vertex: { declare: `${steel.vertex.declare}\n${DECK_LOCK.declare}`, body: `${steel.vertex.body}\n${DECK_LOCK.body}` },
    declare: `${steel.declare}\n${DECK_LOCKED}`,
    normal: steel.normal,
    fragment: `${steel.fragment}\ndiffuseColor.rgb *= vColor.rgb;\n${tideMark('steelBroad')}\n${nightGlow(glow, fall)}\n${DAY_FILL_GLSL}`,
    lit: HELD,
  });
}

export function castSkin(shared: MirageUniforms, clock: DeckClock, name: string, soaks = 0): THREE.MeshStandardMaterial {
  const { scan, albedo, calm, form, shade, broad, run, glow, soaked } = DECK_LOOK.cast, grey = n(BROOM.mean[1]);
  return finish(new THREE.MeshStandardMaterial({ ...broomMaps(scan), vertexColors: true, color: broomColour(albedo), roughness: 1 }), shared, name, {
    probes: true, uniforms: { ...clock, uSoaks: { value: soaks } },
    vertex: { declare: `attribute vec3 aPlate;\nvarying vec3 vPlate;\n${DECK_LOCK.declare}`, body: `vPlate = aPlate;\n${DECK_LOCK.body}` },
    declare: `varying vec3 vPlate;\n${DECK_LOCKED}\nuniform float uSoaks;\n${DECK_BANDS}`,
    fragment: `vec2 castSoft = max(fwidth(vPlate.xy), vec2(0.0005));
float castBroad = texture2D(map, vMapUv * ${n(broad.scale)} + 0.4).g / ${grey} - 1.0, castRun = (texture2D(map, vec2(dot(vMirage.xz, vec2(${n(run.scale[0])})), vRest.y * ${n(run.scale[1])}), ${n(run.blur)}).g / ${grey} - 1.0) * ${n(run.gain)};
diffuseColor.rgb *= (1.0 + ${n(broad.gain)} * castBroad) * (1.0 - ${n(calm)} * clamp(sampledDiffuseColor.g / ${grey} - 1.0, -1.0, 1.0)) * (1.0 - ${n(shade)} * max(deckBand(deckOff(vPlate.y, ${n(form[1])}), ${n(form[2])}, castSoft.y), deckBand(deckOff(vPlate.x, ${n(form[0])}), ${n(form[2])}, castSoft.x)));
diffuseColor.rgb *= mix(vec3(1.0), ${v(run.colour)}, smoothstep(${run.from.map(n).join(', ')}, castRun) * ${n(run.share)});
${tideMark('(0.5 + castBroad)')}
float castSoaked = uSoaks * (1.0 - smoothstep(${soaked.dries.map(n).join(', ')}, uStation - vLock + castRun * ${n(soaked.uneven)}));
diffuseColor.rgb *= 1.0 - ${n(soaked.dark)} * castSoaked;
roughnessFactor = mix(${n(DECK_LOOK.cast.rough)}, ${n(soaked.rough)}, castSoaked);
${nightGlow(glow, DECK_LOOK.steel.fall)}
${DAY_FILL_GLSL}`,
    lit: HELD,
  });
}

export function lensSkin(shared: MirageUniforms, clock: DeckClock, name: string): THREE.MeshStandardMaterial {
  const { off, day, ribs, deep, heart, rim } = DECK_LOOK.lens;
  return finish(new THREE.MeshStandardMaterial({ color: 0x000000, vertexColors: true, roughness: 0.3 }), shared, name, {
    uniforms: { ...clock }, vertex: { declare: `${DECK_LOCK.declare}\nvarying vec2 vLens;`, body: `${DECK_LOCK.body}\nvLens = uv;` }, declare: `${DECK_LOCKED}\nvarying vec2 vLens;`,
    fragment: `${deckLit}
vec2 lensAt = vLens - 0.5;
float lensSoft = fwidth(vLens.x) * ${n(ribs)}, lensRib = 0.5 + 0.5 * cos(lensAt.x * ${n(Number((ribs * Math.PI * 2).toFixed(3)))}) * (1.0 - smoothstep(0.25, 0.75, lensSoft));
float lensGlow = (1.0 - ${n(deep)} * (1.0 - lensRib)) * mix(1.0, ${n(rim)}, smoothstep(0.3, 0.5, max(abs(lensAt.x), abs(lensAt.y)))) + ${n(heart.gain)} * exp(-dot(lensAt, lensAt) * ${n(heart.fall)});
diffuseColor.rgb = mix(${v(off)}, vColor.rgb * 0.1, 0.5) * (0.7 + 0.3 * lensRib);
totalEmissiveRadiance += vColor.rgb * lensGlow * deckLit * mix(${n(day)}, 1.0, uTurn);`,
  });
}

export function markSkin(shared: MirageUniforms, clock: DeckClock, name: string): THREE.MeshStandardMaterial {
  const { colour, night, rough, worn, comes, offset } = DECK_LOOK.paint;
  return finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('asphalt', 1), color: new THREE.Color().setRGB(...colour), roughness: rough, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset }), shared, name, {
    uniforms: { ...clock }, vertex: DECK_LOCK, declare: DECK_LOCKED,
    fragment: `float markFine = texture2D(map, vMirage.xz * 0.41).g, markBroad = texture2D(map, vMirage.xz * 0.09).g;
diffuseColor.rgb = diffuse * (0.8 + 2.0 * markFine) * mix(1.0, ${n(night)}, uTurn);
diffuseColor.a *= smoothstep(vLock - ${n(comes)}, vLock, uStation) * mix(1.0, 0.62, smoothstep(${n(worn[0])}, ${n(worn[1])}, markFine * 0.6 + markBroad * 0.4));
totalEmissiveRadiance += diffuseColor.rgb * ${v(lamps.warm)} * ${n(0.34)} * uTurn;
roughnessFactor = roughness;`,
  });
}
