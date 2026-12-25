import type * as THREE from 'three';
import { withPart, type Dressing } from './car-coat.ts';
import { glsl, list } from './car-seams.ts';

export const DRY: THREE.IUniform<number> = { value: 0 };

export const WEAR = {
  dust: {
    colour: [0.29, 0.25, 0.2],
    most: 0.48,
    low: { height: [0.14, 0.46], share: 0.8 },
    thrown: { front: [0.74, 0.3], rear: [-1.86, 0.3], size: [0.46, 0.34], share: 0.75 },
    back: { height: [0.14, 0.56], share: 0.76 },
    side: [0.3, 0.75],
    behind: [0.25, 0.7],
    patch: { pitch: [0.11, 0.09, 0.24], finer: 3.1, share: 0.34, uneven: 0.4, edge: [0.16, 0.95], fade: [0.012, 0.028] },
    speck: { pitch: 0.0034, share: 0.3, fade: [0.35, 0.8] },
    rough: 0.92,
    coat: 0.9,
  },
  film: {
    dull: 0.05,
    wave: { pitch: [0.17, 0.13, 0.31], tilt: 0.004, fade: [0.02, 0.06] },
    bead: { pitch: 0.021, size: [0.1, 0.3], share: 0.46, tilt: 0.36, pixels: [1.4, 2.8] },
    run: { pitch: 0.052, long: 0.34, half: 0.0034, bend: 0.004, lean: 0.35, share: 0.55, tilt: 0.3, fade: [0.0022, 0.0055], upright: [0.35, 0.75] },
    lens: 0.42,
  },
  grounded: { from: 0.1, to: 0.68, least: 0.42, raised: 0.35 },
} as const;

const { dust, film, grounded } = WEAR, { patch, speck, thrown } = dust, { wave, bead, run } = film;
const NORMAL_MATRIX = 'uniform mat3 normalMatrix;', LETTERING = 'float markClear', TURN = Number((Math.PI * 2).toFixed(5));
const neat = (value: number): string => glsl(Number(value.toFixed(5)));
const vec3 = (values: readonly number[]): string => `vec3(${list(values)})`;
const gone = (fade: readonly number[], size: string): string => `(1.0 - smoothstep(${list(fade)}, ${size}))`;

const DECLARE = `
uniform float uCarWet;
float wearLens = 0.0;
float wearDust = 0.0;
float wearHash(vec3 p){
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float wearNoise(vec3 p){
  vec3 low = floor(p), part = fract(p);
  part *= part * (3.0 - 2.0 * part);
  vec4 under = vec4(wearHash(low), wearHash(low + vec3(1.0, 0.0, 0.0)), wearHash(low + vec3(0.0, 1.0, 0.0)), wearHash(low + vec3(1.0, 1.0, 0.0)));
  vec4 over = vec4(wearHash(low + vec3(0.0, 0.0, 1.0)), wearHash(low + vec3(1.0, 0.0, 1.0)), wearHash(low + vec3(0.0, 1.0, 1.0)), wearHash(low + 1.0));
  vec4 near = mix(under, over, part.z);
  return mix(mix(near.x, near.y, part.x), mix(near.z, near.w, part.x), part.y);
}
float wearThrown(vec3 p, vec2 from){
  vec2 away = (p.zy - from) / vec2(${list(thrown.size)});
  return exp(-dot(away, away));
}
float roadDust(vec3 p, vec3 way, float pixel){
  float beside = smoothstep(${list(dust.side)}, abs(way.x)) * max(${glsl(dust.low.share)} * (1.0 - smoothstep(${list(dust.low.height)}, p.y)), ${glsl(thrown.share)} * max(wearThrown(p, vec2(${list(thrown.front)})), wearThrown(p, vec2(${list(thrown.rear)}))));
  float behind = smoothstep(${list(dust.behind)}, -way.z) * step(p.z, 0.0) * ${glsl(dust.back.share)} * (1.0 - smoothstep(${list(dust.back.height)}, p.y));
  float lies = max(beside, behind);
  if (lies < 0.01) return 0.0;
  vec3 place = p / ${vec3(patch.pitch)};
  float uneven = mix(wearNoise(place), wearNoise(place * ${glsl(patch.finer)}), ${glsl(patch.share)} * ${gone(patch.fade, 'pixel')});
  float grit = 1.0 + ${glsl(speck.share)} * (2.0 * wearHash(floor(p / ${glsl(speck.pitch)})) - 1.0) * ${gone(speck.fade, `pixel / ${glsl(speck.pitch)}`)};
  return ${glsl(dust.most)} * smoothstep(${list(patch.edge)}, lies + (uneven - 0.5) * ${glsl(patch.uneven)} * min(lies * 4.0, 1.0)) * grit;
}
vec3 rainFilm(vec3 p, vec3 way, float pixel){
  vec3 face = abs(way), turn = p / ${vec3(wave.pitch)} * ${glsl(TURN)};
  vec3 tilt = vec3(sin(turn.y + 2.0 * sin(turn.z)), sin(turn.z + 2.0 * sin(turn.x)), sin(turn.x + 2.0 * sin(turn.y))) * ${glsl(wave.tilt)} * ${gone(wave.fade, 'pixel')};
  bool over = face.y > max(face.x, face.z), beside = !over && face.x > face.z;
  vec2 place = over ? p.xz : beside ? p.zy : p.xy, lean = vec2(0.0);
  float runs = ${gone(run.fade, 'pixel')} * (1.0 - smoothstep(${list(run.upright)}, face.y));
  if (pixel < ${neat(2 * bead.pitch * bead.size[1] / bead.pixels[0])}) {
    vec3 cell = vec3(floor(place / ${glsl(bead.pitch)}), over ? 3.0 : beside ? 5.0 : 7.0);
    float pick = wearHash(cell + 23.0) / ${glsl(bead.share)};
    if (pick < 1.0) {
      float size = mix(${list(bead.size)}, pick * pick), wide = size * ${neat(2 * bead.pitch)} / max(pixel, 0.00001);
      vec2 away = (fract(place / ${glsl(bead.pitch)}) - 0.5 - (vec2(wearHash(cell), wearHash(cell + 11.0)) - 0.5) * (1.0 - 2.0 * size)) / size;
      float drop = (1.0 - smoothstep(0.75, 1.0, length(away))) * smoothstep(${list(bead.pixels)}, wide);
      lean += away * ${glsl(bead.tilt)} * drop;
      wearLens = drop * min(2.0 / wide, 1.0);
    }
  }
  if (runs > 0.0) {
    float across = (place.x - (beside ? ${glsl(run.lean)} * place.y : 0.0) + ${glsl(run.bend)} * sin(place.y * 47.0 + place.x * 9.0)) / ${glsl(run.pitch)}, row = floor(across);
    float along = place.y / ${glsl(run.long)} + wearHash(vec3(row, 1.0, 2.0)), pick = wearHash(vec3(row, floor(along), 4.0)), there = fract(along);
    float off = (fract(across) - 0.5 - (pick - 0.25) * 0.8) * ${glsl(Number((run.pitch / run.half).toFixed(3)))};
    float drop = (1.0 - smoothstep(0.6, 1.0, abs(off))) * step(pick, ${glsl(run.share)}) * smoothstep(0.0, 0.12, there) * (1.0 - smoothstep(0.55, 0.95, there)) * runs;
    lean.x += clamp(off, -1.0, 1.0) * ${glsl(run.tilt)} * drop;
    wearLens = max(wearLens, drop * min(pixel / ${glsl(run.half)}, 1.0));
  }
  return tilt + (over ? vec3(lean.x, 0.0, lean.y) : beside ? vec3(0.0, lean.y, lean.x) : vec3(lean, 0.0));
}`;

const surface = (share: string): string => `
vec3 wearWay = normalize(vRestNormal);
float wearPixel = max(length(dFdx(vRest)), length(dFdy(vRest)));
if (uCarWet < 1.0) wearDust = roadDust(vRest, wearWay, wearPixel) * (1.0 - uCarWet) * ${share};
diffuseColor.rgb = mix(diffuseColor.rgb, ${vec3(dust.colour)}, wearDust);
metalnessFactor *= 1.0 - wearDust;
roughnessFactor = mix(roughnessFactor, ${glsl(dust.rough)}, wearDust);
#ifdef USE_CLEARCOAT
  if (uCarWet > 0.0) clearcoatNormal = normalize(clearcoatNormal + normalMatrix * rainFilm(vRest, wearWay, wearPixel) * uCarWet);
  coatDull = uCarWet * ${glsl(film.dull)};
#endif
coatShade *= mix(${glsl(grounded.least)}, 1.0, smoothstep(${glsl(grounded.from)}, ${glsl(grounded.to)}, vRest.y + max(wearWay.y, 0.0) * ${glsl(grounded.raised)}));`;

const SETTLED = `
#ifdef USE_CLEARCOAT
  material.clearcoat *= 1.0 - wearDust * ${glsl(dust.coat)};
  material.clearcoatRoughness = max(material.clearcoatRoughness, wearLens * uCarWet * ${glsl(film.lens)});
#endif`;

export const worn = (base: Dressing, wet: THREE.IUniform<number>, share = 1): Dressing => ({
  ...base,
  ...withPart(base, `worn-${share}`),
  key: `${base.key}-worn-${share}`,
  declare: `${base.declare}\n${base.declare.includes(NORMAL_MATRIX) ? '' : NORMAL_MATRIX}${DECLARE}`,
  surface: `${base.surface}${surface(base.declare.includes(LETTERING) ? `${glsl(share)} * (1.0 - markClear)` : glsl(share))}`,
  settled: `${base.settled ?? ''}${SETTLED}`,
  uniforms: { ...base.uniforms, uCarWet: wet },
});

export const deeper = (base: Dressing, share: number): Dressing => ({
  ...base,
  dark: (base.dark ?? 1) * share,
  key: `${base.key}-${share}`,
  surface: `${base.surface}\ndiffuseColor.rgb *= ${glsl(share)};`,
});
