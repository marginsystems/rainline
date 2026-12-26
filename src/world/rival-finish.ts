import * as THREE from 'three';
import { bayDressing, createBayUniforms, paneDressing } from './car-bay.ts';
import { BARE, COAT, createCoatUniforms, withPart, type CoatUniforms, type Dressing, type Gloss, type Metal } from './car-coat.ts';
import { createWrapUniforms, loadWrap, WRAP, type Ink, type PlacedMark } from './car-livery.ts';
import { createMarkUniforms, MARKS_GLSL, placeMarks } from './car-marks.ts';
import { CARBON, CLEAR, HOUSING, LENS, roadLit, SLAT, UNDERTRAY } from './car-rear.ts';
import { CAR_SEAMS, glsl, lineDark, lineShow, list, seamCut, SEAM_FIND, SEAM_ROOM, SEAM_SHADE, seamed, seamPoints, type Place } from './car-seams.ts';
import { WEAR } from './car-wear.ts';
import type { RivalFinish } from './rival-pack.ts';
import { rotor, rubber } from './wheel-spin.ts';

export const RIVAL_FINISH = {
  seams: { most: 44, facing: [0.2, 0.42], resolved: [0.012, 0.0225] },
  marks: { most: 2, half: 0.0015, recess: 0.55 },
  gap: { open: [0.3, 0.75], least: 0.05, deep: 1.12 },
  skirt: { from: 0.08, to: 0.72, least: 0.5, raised: 0.3 },
  hem: { least: 0.72, facing: [0.55, 0.8], height: [0.36, 0.52] },
  crease: { shade: 0.42, wide: 0.032 },
  grime: { most: 0.4, limit: 0.85, low: { height: [0.12, 0.5], share: 0.85 }, uneven: { tall: 0.07, along: [6.3, 2.9], lean: 2.2 }, back: 0.75, streaks: { broad: [3, 30], fine: [11, 90], share: 0.45, sharp: [0.25, 0.75], range: [0.35, 1.65], fade: [0.004, 0.011] }, onLight: { dark: 0.45, from: 0.12, to: 0.35 } },
  road: 0.45,
  well: { from: 0.04, to: 0.32, dark: 0.74, deep: [0.02, 0.13], open: 0.4 },
  bar: { pitch: 0.05, gap: [0.72, 0.88], floor: 0.1, fade: [0.3, 0.7], tint: 0.3 },
  red: { core: [0.045, 0.028], lens: [0.08, 0.05] },
  pane: { most: 0.96 },
  lacquer: { Paint: { roughness: 0.22, coat: 0.09 }, Graphite: { roughness: 0.2, coat: 0.14 }, Glass: { roughness: 0.1, coat: 0.12 } },
} as const;

type Point = readonly [number, number];
type Tint = readonly [number, number, number];
export type RivalCut = readonly Point[];

export interface SideMark {
  readonly at: Point;
  readonly half: Point;
  readonly soft: number;
  readonly side: -1 | 0 | 1;
  readonly ring: number;
  readonly fill: { readonly colour: Tint; readonly metal: number };
}

export interface Lettering {
  readonly on: string;
  readonly ink: Ink;
  readonly marks: readonly PlacedMark[];
}

export interface RivalPart {
  readonly under: number;
  readonly gloss?: Gloss;
}

export interface RivalStyle {
  readonly gloss: Gloss;
  readonly metal: Metal;
  readonly parts: Readonly<Record<string, RivalPart>>;
  readonly flop: number;
  readonly tint: { readonly edge: Tint; readonly night: Tint };
  readonly stripes: readonly [Point, Point];
  readonly grime: number;
  readonly skirt: number;
  readonly lettering?: Lettering;
  readonly lamp: number;
  readonly pane: number;
  readonly finishes: Readonly<Record<string, RivalFinish>>;
  readonly dressings: Readonly<Record<string, Dressing>>;
  readonly side: readonly RivalCut[];
  readonly top: readonly RivalCut[];
  readonly marks: readonly SideMark[];
  readonly drawn: readonly string[];
}

const { seams, marks: marked, gap, skirt, hem, crease, grime, well, bar, red, pane } = RIVAL_FINISH, { streaks, onLight } = grime, { dust } = WEAR;
const LACQUERS: Readonly<Record<string, { readonly roughness: number; readonly coat: number }>> = RIVAL_FINISH.lacquer;

export function lacquer(material: THREE.MeshStandardMaterial, style: Pick<RivalStyle, 'pane' | 'parts'>): boolean {
  const own = LACQUERS[material.name];
  if (!own) return false;
  material.roughness = own.roughness;
  if (material instanceof THREE.MeshPhysicalMaterial) {
    material.clearcoatRoughness = own.coat;
    material.specularIntensity = style.parts[material.name]?.under ?? 1;
  }
  if (material.name === 'Glass') {
    material.opacity = style.pane;
    material.depthWrite = true;
  }
  return true;
}

export function coatsFor(coats: CoatUniforms, { parts }: Pick<RivalStyle, 'parts'>): (material: string) => CoatUniforms {
  return (material) => {
    const gloss = parts[material]?.gloss;
    return gloss ? { ...coats, uCarGloss: createCoatUniforms(undefined, gloss).uCarGloss } : coats;
  };
}

const PAINT_DECLARE = `
uniform vec4 uPaintwork;
uniform vec3 uFlakes;
uniform float uSkirt;
uniform vec3 uTintEdge;
uniform vec3 uTintNight;
uniform vec4 uStripes;
uniform vec4 uOutlines[${marked.most}];
uniform vec3 uOutlineForm[${marked.most}];
uniform vec4 uOutlineFill[${marked.most}];
float finishOpen = 1.0;
float finishGrime = 0.0;
float bandCover(float at, float pixel, vec2 band){ return (clamp(at + pixel * 0.5, band.x, band.y) - clamp(at - pixel * 0.5, band.x, band.y)) / pixel; }
float grimeCell(vec2 p){
  vec2 cell = floor(p), t = fract(p);
  t *= t * (3.0 - 2.0 * t);
  return 0.5 + mix(mix(flakeHash(vec3(cell, 7.0)).x, flakeHash(vec3(cell + vec2(1.0, 0.0), 7.0)).x, t.x), mix(flakeHash(vec3(cell + vec2(0.0, 1.0), 7.0)).x, flakeHash(vec3(cell + 1.0, 7.0)).x, t.x), t.y);
}
vec3 outlineNear(vec3 p, float pixel, out vec4 fill){
  vec3 near = vec3(1.0, 0.0, 0.0);
  fill = vec4(0.0);
  for (int i = 0; i < ${marked.most}; i++) {
    if (uOutlineForm[i].x <= 0.0 || p.x * uOutlineForm[i].y < 0.0) continue;
    vec2 off = p.zy - uOutlines[i].xy, gap = abs(off) - uOutlines[i].zw + uOutlineForm[i].x;
    float away = length(max(gap, 0.0)) + min(max(gap.x, gap.y), 0.0) - uOutlineForm[i].x, within = clamp(0.5 - away / pixel, 0.0, 1.0);
    near.x = min(near.x, min(abs(away), abs(away + uOutlineForm[i].z)));
    if (within > near.y) { near.yz = vec2(within, off.y / uOutlines[i].w); fill = uOutlineFill[i]; }
  }
  return near;
}`;

const PAINT_SURFACE = `
if (abs(seamWay.y) > max(abs(seamWay.x), vRest.z < 0.0 ? abs(seamWay.z) : 0.0)) {
  seamPlace = vec3(abs(vRest.x), 0.0, vRest.z);
  seamFrom = int(uPaintwork.x);
  seamTo = int(uPaintwork.y);
} else {
  seamPlace.x = 0.0;
  seamTo = int(uPaintwork.x);
}
${SEAM_FIND}
coatClear = uFlakes.x;
coatHue = uFlakes.y;
coatLift = uFlakes.z;
vec3 finishFace = abs(seamWay);
float finishBeside = max(finishFace.x, vRest.z < 0.0 ? finishFace.z : 0.0), seamPixel = max(length(restAcross), length(restDown));
float seamShow = ${lineShow('seamPixel')} * smoothstep(${list(seams.facing)}, max(finishBeside, finishFace.y));
float stripeAt = abs(vRest.x), stripePixel = max(length(vec2(restAcross.x, restDown.x)), 0.0001), finishStripe = bandCover(stripeAt, stripePixel, uStripes.xy) + bandCover(stripeAt, stripePixel, uStripes.zw);
diffuseColor.rgb = mix(diffuseColor.rgb, uInk[1].rgb, finishStripe);
metalnessFactor = mix(metalnessFactor, uInkSheen[1].x, finishStripe);
finishOpen = smoothstep(${list(gap.open)}, vShade);
diffuseColor.rgb *= mix(${glsl(gap.least)}, 1.0, finishOpen);
${seamCut(`${glsl(gap.deep)} * sqrt(${glsl(CAR_SEAMS.half)} / seamHalf)`, `seamShow * (1.0 - smoothstep(${list(seams.resolved)}, seamPixel))`)}
float outlineHalf = max(${glsl(marked.half)}, seamPixel * ${glsl(CAR_SEAMS.pixels)});
if (finishFace.x > max(finishFace.y, finishFace.z)) {
  vec4 outlineFill;
  vec3 outline = outlineNear(vRest, max(seamPixel, 0.0001), outlineFill);
  seamDark = max(seamDark, seamShow * ${lineDark(`${glsl(marked.half)} / outlineHalf`, 'outlineHalf', 'outline.x')});
  diffuseColor.rgb = mix(diffuseColor.rgb, outlineFill.rgb, outline.y);
  metalnessFactor = mix(metalnessFactor, outlineFill.a, outline.y);
  coatShade *= 1.0 - ${glsl(marked.recess)} * outline.y * smoothstep(-1.0, 1.0, outline.z);
}
diffuseColor.rgb *= mix(uTintEdge * uPaintwork.z, vec3(1.0), clamp(dot(normalize(vRestView), seamWay), 0.0, 1.0)) * mix(vec3(1.0), uTintNight, uCarNight);
coatShade = max(coatShade, ${glsl(hem.least)} * smoothstep(${list(hem.facing)}, finishFace.x) * (1.0 - smoothstep(${list(hem.height)}, vRest.y)));
${SEAM_SHADE}
coatShade *= mix(mix(uSkirt, ${glsl(skirt.least)}, uCarNight), 1.0, smoothstep(${glsl(skirt.from)}, ${glsl(skirt.to)}, vRest.y + max(seamWay.y, 0.0) * ${glsl(skirt.raised)}));
if (uCarNight < 1.0) {
  vec2 grimeFront = (vRest.zy - vec2(${list(dust.thrown.front)})) / vec2(${list(dust.thrown.size)}), grimeRear = (vRest.zy - vec2(${list(dust.thrown.rear)})) / vec2(${list(dust.thrown.size)});
  float grimeEdge = vRest.y + ${glsl(grime.uneven.tall)} * sin(vRest.z * ${glsl(grime.uneven.along[0])} + ${glsl(grime.uneven.lean)} * sin(vRest.z * ${glsl(grime.uneven.along[1])} + vRest.x));
  float grimeBeside = smoothstep(${list(dust.side)}, finishFace.x) * max(${glsl(grime.low.share)} * (1.0 - smoothstep(${list(grime.low.height)}, grimeEdge)), ${glsl(dust.thrown.share)} * max(exp(-dot(grimeFront, grimeFront)), exp(-dot(grimeRear, grimeRear))));
  float grimeBehind = smoothstep(${list(dust.behind)}, -seamWay.z) * step(vRest.z, 0.0) * ${glsl(grime.back)} * (1.0 - smoothstep(${list(dust.back.height)}, grimeEdge));
  float grimeLies = max(grimeBeside, grimeBehind);
  if (grimeLies > 0.01) {
    vec2 grimeAt = vec2(vRest.z + vRest.x, vRest.y);
    float grimeStreak = 0.5;
    if (seamPixel < ${glsl(streaks.fade[1])}) grimeStreak = mix(smoothstep(${list(streaks.sharp)}, mix(grimeCell(grimeAt * vec2(${list(streaks.broad)})), grimeCell(grimeAt * vec2(${list(streaks.fine)})), ${glsl(streaks.share)})), 0.5, smoothstep(${list(streaks.fade)}, seamPixel));
    finishGrime = min(${glsl(grime.most)} * uPaintwork.w * grimeLies * mix(${list(streaks.range)}, grimeStreak), ${glsl(grime.limit)}) * (1.0 - uCarNight);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${list(dust.colour)}) * mix(1.0, ${glsl(onLight.dark)}, smoothstep(${glsl(onLight.from)}, ${glsl(onLight.to)}, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)))), finishGrime);
    metalnessFactor *= 1.0 - finishGrime;
    roughnessFactor = mix(roughnessFactor, ${glsl(dust.rough)}, finishGrime);
  }
  coatShade *= 1.0 - ${glsl(crease.shade)} * (1.0 - uCarNight) * seamShow * exp(-seamAt.w / ${glsl(crease.wide)});
}`;

const PAINT_SETTLED = `
#ifdef USE_CLEARCOAT
  material.clearcoat *= finishOpen * (1.0 - finishGrime * ${glsl(dust.coat)});
#endif`;

export const WELL: Dressing = {
  ...BARE,
  key: 'well',
  parts: ['well'],
  declare: 'varying float vLift;',
  vertex: { declare: 'varying float vLift;', body: 'vLift = (mat3(modelMatrix) * position).y;' },
  surface: `coatShade *= 1.0 - ${glsl(well.dark)} * smoothstep(${glsl(well.from)}, ${glsl(well.to)}, vLift) * mix(1.0, ${glsl(well.open)}, smoothstep(${list(well.deep)}, -vRest.x));`,
};

export const STAYS_RED: Dressing = {
  ...CLEAR,
  key: 'stays-red',
  parts: ['stays-red'],
  declare: 'uniform vec2 uReddest;',
  uniforms: { uReddest: { value: new THREE.Vector2(...red.lens) } },
  finish: `
gl_FragColor.gb = min(gl_FragColor.gb, gl_FragColor.r * uReddest);`,
};

const redLamp = (base: Dressing, most: readonly [number, number]): Dressing => ({
  ...base,
  ...withPart(base, 'stays-red'),
  key: `${base.key}-stays-red`,
  declare: `${base.declare}\n${STAYS_RED.declare}`,
  uniforms: { ...base.uniforms, uReddest: { value: new THREE.Vector2(...most) } },
  finish: `${base.finish ?? ''}${STAYS_RED.finish ?? ''}`,
});

const lightBar = (cuts: number): Dressing => ({
  ...CLEAR,
  key: 'light-bar',
  parts: ['light-bar'],
  declare: 'uniform float uBarCuts;',
  uniforms: { uBarCuts: { value: cuts } },
  surface: `
float barPlace = abs(vRest.x) / ${glsl(bar.pitch)};
float barLit = mix(${glsl(bar.floor)}, 1.0, 1.0 - smoothstep(${list(bar.gap)}, abs(fract(barPlace) - 0.5) * 2.0));
diffuseColor.rgb *= ${glsl(bar.tint)};
totalEmissiveRadiance *= mix(1.0, mix(barLit, ${glsl(Number((bar.floor + (1 - bar.floor) * (bar.gap[0] + bar.gap[1]) / 2).toFixed(3)))}, smoothstep(${list(bar.fade)}, fwidth(barPlace))), uBarCuts);`,
});

export const LIGHT_BAR = lightBar(1);
export const RED_BAR = redLamp(LIGHT_BAR, red.core);
export const RED_RING = redLamp(lightBar(0), red.core);
export const RED_LENS = redLamp(LENS, red.lens);

export const PANE: Dressing = {
  ...BARE,
  key: 'pane',
  parts: ['pane'],
  finish: `
float paneThrough = 1.0 - diffuseColor.a;
#ifdef USE_CLEARCOAT
  paneThrough *= 1.0 - clamp(material.clearcoat * Fcc.g, 0.0, 1.0);
#endif
paneThrough = min(paneThrough, ${glsl(pane.most)});
gl_FragColor = vec4(gl_FragColor.rgb / (1.0 - paneThrough), 1.0 - paneThrough);`,
};

const COLD_BAY = createBayUniforms();

const DRESSINGS: Readonly<Record<string, Dressing>> = {
  Bay: bayDressing(COLD_BAY), BayGlass: paneDressing(COLD_BAY),
  Accent: CARBON, Taillight: RED_LENS, BrakeLens: RED_LENS, TailCore: RED_BAR, ReverseLight: CLEAR, Optic: CLEAR, Headlight: CLEAR,
  Caliper: CLEAR, Bumper: CLEAR, TipHousing: HOUSING, TipMetal: HOUSING, Soot: CLEAR, Slat: SLAT, Undertray: UNDERTRAY,
  Glass: PANE, Tyre: rubber(WELL), Rim: WELL, Lip: WELL, BrakeRotor: rotor(WELL),
};

const PLAIN: RivalStyle = { gloss: COAT.gloss, metal: { clear: 0, hue: 0, lift: 0 }, parts: {}, flop: 1, tint: { edge: [1, 1, 1], night: [1, 1, 1] }, stripes: [[0, 0], [0, 0]], grime: 1, skirt: skirt.least, lamp: 1, pane: 0.76, finishes: {}, dressings: {}, side: [], top: [], marks: [], drawn: [] };

const PONENTE: RivalStyle = {
  gloss: { face: 0.16, graze: 1, blaze: 1.3, spill: 0.16 },
  metal: { clear: 0.35, hue: 0, lift: 0.8 },
  parts: {
    Graphite: { under: 0.3, gloss: { face: 0.05, graze: 0.62, blaze: 0, spill: 0.16 } },
    Glass: { under: 0.4, gloss: { face: 0.06, graze: 0.75, blaze: 0.1, spill: 0.16 } },
  },
  flop: 0.68,
  tint: { edge: [0.97, 1, 1.04], night: [0.84, 0.94, 1.05] },
  stripes: [[0.055, 0.245], [0.268, 0.282]],
  grime: 1.4,
  skirt: 0.85,
  lettering: { on: 'Graphite', ink: { colour: 0xc6c7c8, metalness: 0.12, roughness: 0.3, tone: 0 }, marks: [{ mark: 'number', face: 'side', centre: [-0.8, 0.945], width: 0.19, turn: 0, ink: 0 }] },
  lamp: 0.62,
  pane: 0.52,
  finishes: {
    Graphite: { colour: 0x0d0e11, metalness: 0, roughness: 0.2, clearcoat: 0.75 },
    Rim: { colour: 0xb6babf, metalness: 0.6, roughness: 0.27, clearcoat: 0.5 },
    BrakeRotor: { colour: 0x9b9b9e, metalness: 0.75, roughness: 0.34 },
  },
  dressings: {},
  side: [
    [[-0.127, 0.2], [-0.195, 0.28], [-0.263, 0.36], [-0.327, 0.44], [-0.386, 0.52], [-0.441, 0.6], [-0.493, 0.68], [-0.541, 0.76], [-0.584, 0.84], [-0.602, 0.88]],
    [[0.722, 0.215], [0.757, 0.3], [0.793, 0.4], [0.822, 0.5], [0.85, 0.6], [0.861, 0.66], [0.868, 0.76]],
    [[0.85, 0.602], [1.076, 0.601]],
    [[-1.742, 0.452], [-1.95, 0.464], [-2.26, 0.47]],
    [[-0.25, 0.335], [-0.6, 0.34], [-0.985, 0.352]],
  ],
  top: [
    [[0.763, -0.602], [0.808, -0.562], [0.881, -0.522], [0.945, -0.478]],
    [[0.742, 0.8], [0.894, 0.87], [0.985, 0.864]],
    [[0.655, 0.93], [0.615, 1.407], [0.55, 1.713], [0.486, 1.883], [0.439, 1.961], [0.395, 2.009], [0.337, 2.052], [0.252, 2.093], [0.148, 2.121], [0, 2.133]],
    [[0.655, -1.69], [0.662, -2.055]],
  ],
  marks: [
    { at: [-0.36, 0.694], half: [0.074, 0.0115], soft: 0.0095, side: 0, ring: 0, fill: { colour: [0.01, 0.0105, 0.011], metal: 0 } },
    { at: [-0.905, 0.742], half: [0.06, 0.06], soft: 0.044, side: -1, ring: 0.013, fill: { colour: [0.42, 0.42, 0.41], metal: 0.85 } },
  ],
  drawn: ['Seam'],
};

const COLOURED: Pick<RivalStyle, 'gloss' | 'metal' | 'parts' | 'flop'> = { gloss: { face: 0.07, graze: 0.5, blaze: 0, spill: 0.5 }, metal: { clear: 0.5, hue: 0.4, lift: 1.5 }, parts: { Paint: { under: 0.1 } }, flop: 0.9 };

const LIBECCIO: RivalStyle = {
  ...PLAIN,
  ...COLOURED,
  lamp: 0.75,
  pane: 0.56,
  finishes: { Rim: { colour: 0x98734f, metalness: 0.68, roughness: 0.3, clearcoat: 0.4 } },
  dressings: { TailCore: RED_RING },
};

const OSTRO: RivalStyle = {
  ...PLAIN,
  ...COLOURED,
  lamp: 0.75,
  pane: 0.56,
  finishes: { Rim: { colour: 0xac8864, metalness: 0.68, roughness: 0.3 } },
};

const STYLES: Readonly<Record<string, RivalStyle>> = { ponente: PONENTE, libeccio: LIBECCIO, ostro: OSTRO };

export const styleOf = (id: string): RivalStyle => STYLES[id] ?? PLAIN;

const NO_MARK: SideMark = { at: [0, 0], half: [0, 0], soft: 0, side: 0, ring: 0, fill: { colour: [0, 0, 0], metal: 0 } };

const cuts = (lines: readonly RivalCut[], place: (point: Point) => Place): THREE.Vector4[] => seamPoints(lines.map((line) => line.map(place)));

export function rivalPaint(paint: Dressing, { side, top, metal: { clear, hue, lift }, flop, tint, stripes, grime: dirt, skirt: least, marks }: Pick<RivalStyle, 'side' | 'top' | 'metal' | 'flop' | 'tint' | 'stripes' | 'grime' | 'skirt' | 'marks'>): Dressing {
  const beside = cuts(side, ([z, y]) => [0, y, z]), all = [...beside, ...cuts(top, ([x, z]) => [x, 0, z])], placed = Array.from({ length: marked.most }, (_, i) => marks[i] ?? NO_MARK);
  if (all.length > seams.most) throw new Error(`a rival has ${all.length} points on its cuts, the paint draws ${seams.most}`);
  if (marks.length > marked.most) throw new Error(`a rival has ${marks.length} marks, the paint draws ${marked.most}`);
  return {
    ...paint,
    ...withPart(paint, 'rival-paint'),
    key: 'rival-paint',
    declare: `${seamed(paint).declare}\n${PAINT_DECLARE}`,
    surface: `${seamed(paint).surface}\n${PAINT_SURFACE}`,
    settled: `${paint.settled ?? ''}${PAINT_SETTLED}`,
    uniforms: {
      ...paint.uniforms,
      uSeams: { value: Array.from({ length: SEAM_ROOM }, (_, i) => all[i] ?? new THREE.Vector4()) },
      uPaintwork: { value: new THREE.Vector4(beside.length, all.length, flop, dirt) },
      uFlakes: { value: new THREE.Vector3(clear, hue, lift) },
      uSkirt: { value: least },
      uTintEdge: { value: new THREE.Vector3(...tint.edge) },
      uTintNight: { value: new THREE.Vector3(...tint.night) },
      uStripes: { value: new THREE.Vector4(...stripes[0], ...stripes[1]) },
      uOutlines: { value: placed.map(({ at, half }) => new THREE.Vector4(...at, ...half)) },
      uOutlineForm: { value: placed.map(({ soft, side: shown, ring }) => new THREE.Vector3(soft, shown, ring)) },
      uOutlineFill: { value: placed.map(({ fill }) => new THREE.Vector4(...fill.colour, fill.metal)) },
    },
  };
}

export function lettered(base: Dressing, { uniforms: { tMarks } }: Dressing, { ink, marks }: Pick<Lettering, 'ink' | 'marks'>): Dressing {
  const stamps = createMarkUniforms(null), { uInk, uInkSheen, ...wrap } = createWrapUniforms();
  loadWrap({ uInk, uInkSheen, ...wrap }, null, ink);
  placeMarks(stamps, marks);
  return {
    ...base,
    ...withPart(base, 'lettered'),
    key: `${base.key}-lettered`,
    declare: `${base.declare}\nuniform vec4 uInk[${WRAP.inks}];\nuniform vec2 uInkSheen[${WRAP.inks}];\n${MARKS_GLSL}`,
    surface: `${base.surface}
vec3 letterInk = diffuseColor.rgb;
vec2 letterSheen = vec2(metalnessFactor, roughnessFactor);
stampMarks(vRest, dFdx(vRest), dFdy(vRest), normalize(vRestNormal), letterInk, letterSheen);
diffuseColor.rgb = letterInk;
metalnessFactor = letterSheen.x;
roughnessFactor = letterSheen.y;`,
    uniforms: { ...base.uniforms, ...stamps, uInk, uInkSheen, ...(tMarks ? { tMarks } : {}) },
  };
}

export function dressingsFor(style: RivalStyle, paint: Dressing): (material: string) => Dressing {
  const { lettering } = style, own: Record<string, Dressing> = { ...DRESSINGS, ...style.dressings, Paint: rivalPaint(paint, style) };
  if (lettering) own[lettering.on] = lettered(own[lettering.on] ?? BARE, paint, lettering);
  return (material) => roadLit(material, own[material] ?? BARE, RIVAL_FINISH.road);
}
