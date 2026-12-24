import * as THREE from 'three';
import { bayDressing, createBayUniforms, paneDressing } from './car-bay.ts';
import { BARE, COAT, createCoatUniforms, type CoatUniforms, type Dressing, type Gloss } from './car-coat.ts';
import { CARBON, CLEAR, HOUSING, LENS, roadLit, SLAT, UNDERTRAY } from './car-rear.ts';
import { CAR_SEAMS, glsl, lineDark, lineShow, list, seamCut, SEAM_SHADE, seamDeclare, seamPoints, type Place } from './car-seams.ts';
import { WEAR } from './car-wear.ts';
import type { RivalFinish } from './rival-pack.ts';
import { rotor, rubber } from './wheel-spin.ts';

export const RIVAL_FINISH = {
  seams: { most: 44, facing: [0.2, 0.42], resolved: [0.012, 0.0225] },
  marks: { most: 2, half: 0.0015 },
  skirt: { from: 0.08, to: 0.72, least: 0.5, raised: 0.3 },
  hem: { least: 0.72, facing: [0.55, 0.8], height: [0.36, 0.52] },
  crease: { shade: 0.42, wide: 0.032 },
  grime: { most: 0.4, low: { height: [0.12, 0.5], share: 0.85 }, uneven: { tall: 0.07, along: [6.3, 2.9], lean: 2.2 }, back: 0.75 },
  road: 0.45,
  well: { from: 0.04, to: 0.32, dark: 0.74, deep: [0.02, 0.13], open: 0.4 },
  bar: { pitch: 0.05, gap: [0.72, 0.88], floor: 0.1, fade: [0.3, 0.7] },
  pane: { most: 0.96 },
  lacquer: { Paint: { roughness: 0.2, coat: 0.2 }, Graphite: { roughness: 0.2, coat: 0.2 }, Glass: { roughness: 0.1, coat: 0.12 } },
} as const;

type Point = readonly [number, number];
type Tint = readonly [number, number, number];
export type RivalCut = readonly Point[];

export interface SideMark {
  readonly at: Point;
  readonly half: Point;
  readonly soft: number;
  readonly side: -1 | 0 | 1;
}

export interface RivalPart {
  readonly under: number;
  readonly gloss?: Gloss;
}

export interface RivalStyle {
  readonly gloss: Gloss;
  readonly parts: Readonly<Record<string, RivalPart>>;
  readonly flop: number;
  readonly pearl: { readonly edge: Tint; readonly night: Tint };
  readonly lamp: number;
  readonly pane: number;
  readonly finishes: Readonly<Record<string, RivalFinish>>;
  readonly dressings: Readonly<Record<string, Dressing>>;
  readonly side: readonly RivalCut[];
  readonly top: readonly RivalCut[];
  readonly marks: readonly SideMark[];
  readonly drawn: readonly string[];
}

const { seams, marks: marked, skirt, hem, crease, grime, well, bar, pane } = RIVAL_FINISH, { dust } = WEAR;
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

const PAINT_DECLARE = `${seamDeclare(seams.most)}
uniform vec3 uPaintwork;
uniform vec3 uPearlEdge;
uniform vec3 uPearlNight;
uniform vec4 uOutlines[${marked.most}];
uniform vec2 uOutlineForm[${marked.most}];
float outlineNear(vec3 p){
  float near = 1.0;
  for (int i = 0; i < ${marked.most}; i++) {
    if (uOutlineForm[i].x <= 0.0 || p.x * uOutlineForm[i].y < 0.0) continue;
    vec2 gap = abs(p.zy - uOutlines[i].xy) - uOutlines[i].zw + uOutlineForm[i].x;
    near = min(near, abs(length(max(gap, 0.0)) + min(max(gap.x, gap.y), 0.0) - uOutlineForm[i].x));
  }
  return near;
}`;

const PAINT_SURFACE = `
vec3 finishWay = normalize(vRestNormal), finishFace = abs(finishWay), seamRun;
float finishBeside = max(finishFace.x, vRest.z < 0.0 ? finishFace.z : 0.0), seamPixel = max(length(restAcross), length(restDown));
bool finishOver = finishFace.y > finishBeside;
int finishCuts = int(uPaintwork.x);
vec4 seamAt = finishOver ? seamNear(vec3(abs(vRest.x), 0.0, vRest.z), finishCuts, int(uPaintwork.y), seamRun) : seamNear(vec3(0.0, vRest.yz), 0, finishCuts, seamRun);
float seamShow = ${lineShow('seamPixel')} * smoothstep(${list(seams.facing)}, max(finishBeside, finishFace.y));
${seamCut(`${glsl(CAR_SEAMS.half)} / seamHalf`, `seamShow * (1.0 - smoothstep(${list(seams.resolved)}, seamPixel))`)}
float outlineHalf = max(${glsl(marked.half)}, seamPixel * ${glsl(CAR_SEAMS.pixels)});
if (finishFace.x > max(finishFace.y, finishFace.z)) seamDark = max(seamDark, seamShow * ${lineDark(`${glsl(marked.half)} / outlineHalf`, 'outlineHalf', 'outlineNear(vRest)')});
diffuseColor.rgb *= mix(uPearlEdge * uPaintwork.z, vec3(1.0), clamp(dot(normalize(vRestView), finishWay), 0.0, 1.0)) * mix(vec3(1.0), uPearlNight, uCarNight);
coatShade = max(coatShade, ${glsl(hem.least)} * smoothstep(${list(hem.facing)}, finishFace.x) * (1.0 - smoothstep(${list(hem.height)}, vRest.y)));
${SEAM_SHADE}
coatShade *= mix(${glsl(skirt.least)}, 1.0, smoothstep(${glsl(skirt.from)}, ${glsl(skirt.to)}, vRest.y + max(finishWay.y, 0.0) * ${glsl(skirt.raised)}));
float finishGrime = 0.0;
if (uCarNight < 1.0) {
  vec2 grimeFront = (vRest.zy - vec2(${list(dust.thrown.front)})) / vec2(${list(dust.thrown.size)}), grimeRear = (vRest.zy - vec2(${list(dust.thrown.rear)})) / vec2(${list(dust.thrown.size)});
  float grimeEdge = vRest.y + ${glsl(grime.uneven.tall)} * sin(vRest.z * ${glsl(grime.uneven.along[0])} + ${glsl(grime.uneven.lean)} * sin(vRest.z * ${glsl(grime.uneven.along[1])} + vRest.x));
  float grimeBeside = smoothstep(${list(dust.side)}, finishFace.x) * max(${glsl(grime.low.share)} * (1.0 - smoothstep(${list(grime.low.height)}, grimeEdge)), ${glsl(dust.thrown.share)} * max(exp(-dot(grimeFront, grimeFront)), exp(-dot(grimeRear, grimeRear))));
  float grimeBehind = smoothstep(${list(dust.behind)}, -finishWay.z) * step(vRest.z, 0.0) * ${glsl(grime.back)} * (1.0 - smoothstep(${list(dust.back.height)}, grimeEdge));
  finishGrime = ${glsl(grime.most)} * (1.0 - uCarNight) * max(grimeBeside, grimeBehind);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${list(dust.colour)}), finishGrime);
  metalnessFactor *= 1.0 - finishGrime;
  roughnessFactor = mix(roughnessFactor, ${glsl(dust.rough)}, finishGrime);
  coatShade *= 1.0 - ${glsl(crease.shade)} * (1.0 - uCarNight) * seamShow * exp(-seamAt.w / ${glsl(crease.wide)});
}`;

const PAINT_SETTLED = `
#ifdef USE_CLEARCOAT
  material.clearcoat *= 1.0 - finishGrime * ${glsl(dust.coat)};
#endif`;

export const WELL: Dressing = {
  ...BARE,
  key: 'well',
  declare: 'varying float vLift;',
  vertex: { declare: 'varying float vLift;', body: 'vLift = (mat3(modelMatrix) * position).y;' },
  surface: `coatShade *= 1.0 - ${glsl(well.dark)} * smoothstep(${glsl(well.from)}, ${glsl(well.to)}, vLift) * mix(1.0, ${glsl(well.open)}, smoothstep(${list(well.deep)}, -vRest.x));`,
};

export const LIGHT_BAR: Dressing = {
  ...CLEAR,
  key: 'light-bar',
  surface: `
float barPlace = abs(vRest.x) / ${glsl(bar.pitch)};
float barLit = mix(${glsl(bar.floor)}, 1.0, 1.0 - smoothstep(${list(bar.gap)}, abs(fract(barPlace) - 0.5) * 2.0));
totalEmissiveRadiance *= mix(barLit, ${glsl(Number((bar.floor + (1 - bar.floor) * (bar.gap[0] + bar.gap[1]) / 2).toFixed(3)))}, smoothstep(${list(bar.fade)}, fwidth(barPlace)));`,
};

export const PANE: Dressing = {
  ...BARE,
  key: 'pane',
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
  Accent: CARBON, Taillight: LENS, BrakeLens: LENS, TailCore: CLEAR, ReverseLight: CLEAR, Optic: CLEAR, Headlight: CLEAR,
  Caliper: CLEAR, Bumper: CLEAR, TipHousing: HOUSING, TipMetal: HOUSING, Soot: CLEAR, Slat: SLAT, Undertray: UNDERTRAY,
  Glass: PANE, Tyre: rubber(WELL), Rim: WELL, Lip: WELL, BrakeRotor: rotor(WELL),
};

const PLAIN: RivalStyle = { gloss: COAT.gloss, parts: {}, flop: 1, pearl: { edge: [1, 1, 1], night: [1, 1, 1] }, lamp: 1, pane: 0.76, finishes: {}, dressings: {}, side: [], top: [], marks: [], drawn: [] };

const PONENTE: RivalStyle = {
  gloss: { face: 0.16, graze: 1, blaze: 1.3, spill: 0.16 },
  parts: {
    Graphite: { under: 0.3, gloss: { face: 0.05, graze: 0.62, blaze: 0, spill: 0.16 } },
    Glass: { under: 0.4, gloss: { face: 0.06, graze: 0.75, blaze: 0.1, spill: 0.16 } },
  },
  flop: 0.75,
  pearl: { edge: [0.84, 0.97, 1.16], night: [0.7, 0.86, 1.08] },
  lamp: 0.62,
  pane: 0.52,
  finishes: {
    Graphite: { colour: 0x0d0e11, metalness: 0, roughness: 0.2, clearcoat: 0.75 },
    Rim: { colour: 0xb6babf, metalness: 0.6, roughness: 0.27, clearcoat: 0.5 },
    BrakeRotor: { colour: 0x9b9b9e, metalness: 0.75, roughness: 0.34 },
  },
  dressings: { TailCore: LIGHT_BAR },
  side: [
    [[-0.127, 0.2], [-0.195, 0.28], [-0.263, 0.36], [-0.327, 0.44], [-0.386, 0.52], [-0.441, 0.6], [-0.493, 0.68], [-0.541, 0.76], [-0.584, 0.84], [-0.602, 0.88]],
    [[0.722, 0.215], [0.757, 0.3], [0.793, 0.4], [0.822, 0.5], [0.85, 0.6], [0.861, 0.66], [0.868, 0.76]],
    [[0.85, 0.602], [1.076, 0.601]],
    [[-1.742, 0.452], [-1.95, 0.464], [-2.26, 0.47]],
    [[-0.25, 0.335], [-0.6, 0.34], [-0.985, 0.352]],
  ],
  top: [
    [[0.763, -0.602], [0.808, -0.562], [0.881, -0.522], [0.945, -0.478]],
    [[0.742, 0.8], [0.803, 0.827], [0.894, 0.87], [0.985, 0.864]],
    [[0.655, 0.93], [0.64, 1.2], [0.6, 1.5], [0.53, 1.78], [0.42, 1.99], [0.24, 2.1], [0, 2.135]],
    [[0.655, -1.69], [0.662, -2.055]],
  ],
  marks: [
    { at: [-0.36, 0.694], half: [0.074, 0.0115], soft: 0.0095, side: 0 },
    { at: [-0.905, 0.742], half: [0.06, 0.06], soft: 0.044, side: -1 },
  ],
  drawn: ['Seam'],
};

const COLOURED: Pick<RivalStyle, 'gloss' | 'parts' | 'flop'> = { gloss: { face: 0.05, graze: 0.45, blaze: 0, spill: 0.5 }, parts: { Paint: { under: 0.1 } }, flop: 0.9 };

const LIBECCIO: RivalStyle = {
  ...PLAIN,
  ...COLOURED,
  lamp: 0.75,
  pane: 0.56,
  finishes: { Rim: { colour: 0x98734f, metalness: 0.68, roughness: 0.3, clearcoat: 0.4 } },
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

const NO_MARK: SideMark = { at: [0, 0], half: [0, 0], soft: 0, side: 0 };

const cuts = (lines: readonly RivalCut[], place: (point: Point) => Place): THREE.Vector4[] => seamPoints(lines.map((line) => line.map(place)));

export function rivalPaint(paint: Dressing, { side, top, flop, pearl, marks }: Pick<RivalStyle, 'side' | 'top' | 'flop' | 'pearl' | 'marks'>): Dressing {
  const beside = cuts(side, ([z, y]) => [0, y, z]), all = [...beside, ...cuts(top, ([x, z]) => [x, 0, z])], placed = Array.from({ length: marked.most }, (_, i) => marks[i] ?? NO_MARK);
  if (all.length > seams.most) throw new Error(`a rival has ${all.length} points on its cuts, the paint draws ${seams.most}`);
  if (marks.length > marked.most) throw new Error(`a rival has ${marks.length} marks, the paint draws ${marked.most}`);
  return {
    ...paint,
    key: 'rival-paint',
    declare: `${paint.declare}\n${PAINT_DECLARE}`,
    surface: `${paint.surface}\n${PAINT_SURFACE}`,
    settled: `${paint.settled ?? ''}${PAINT_SETTLED}`,
    uniforms: {
      ...paint.uniforms,
      uSeams: { value: Array.from({ length: seams.most }, (_, i) => all[i] ?? new THREE.Vector4()) },
      uPaintwork: { value: new THREE.Vector3(beside.length, all.length, flop) },
      uPearlEdge: { value: new THREE.Vector3(...pearl.edge) },
      uPearlNight: { value: new THREE.Vector3(...pearl.night) },
      uOutlines: { value: placed.map(({ at, half }) => new THREE.Vector4(...at, ...half)) },
      uOutlineForm: { value: placed.map(({ soft, side: shown }) => new THREE.Vector2(soft, shown)) },
    },
  };
}

export function dressingsFor(style: RivalStyle, paint: Dressing): (material: string) => Dressing {
  const own: Readonly<Record<string, Dressing>> = { ...DRESSINGS, ...style.dressings, Paint: rivalPaint(paint, style) };
  return (material) => roadLit(material, own[material] ?? BARE, RIVAL_FINISH.road);
}
