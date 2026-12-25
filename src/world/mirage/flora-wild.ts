import { glslNumber, glslVector } from './glsl.ts';

type Pair = readonly [number, number];

export const WILD = {
  hash: { step: 0.1031, stir: 33.33 },
  own: [3.7, 5.3],
  skew: [0.8, 0.6],
  vine: {
    patch: [[0.42, 0.17], [-0.21, 0.55]],
    row: [1.9, 0.07],
    shares: [0.4, 0.3, 0.3],
    spread: [0.3, 0.7],
    foot: 0.55,
    stem: [0.5, 0.75],
    tall: [0.46, 0.84],
    wide: [0.94, 1.36],
    bare: { share: 0.17, size: 0.46 },
    hole: { cell: 0.3, gone: [0.52, 0.24], soft: 0.14, far: [70, 170], thin: 0.88 },
    post: { from: 0.64, to: 0.766, tall: 1.6, every: 3.6, share: 0.34, metres: [1.5, 1.85], low: 0.6, radius: 0.05, pixels: 1.3, far: [110, 190] },
    side: { middle: 0.75, reach: 0.55, light: [0.6, 1.08] },
    tone: { dark: [0.5, 0.54, 0.5], light: [1.16, 1.1, 1], own: 0.5, leaf: 0.5 },
    dry: { share: 0.2, most: 0.5, colour: [1.12, 1.06, 0.36] },
  },
  flowers: {
    missing: 0.3,
    small: 0.62,
    sizes: { small: [0.45, 0.7], full: [0.8, 1.12] },
    lump: { cell: 0.6, reach: [0.74, 1.3] },
    hang: { from: 0.15, to: -0.45, metres: [0, 0.6], strand: 0.5, close: 0.75, broad: 1.4 },
    hole: { cell: 0.26, gone: 0.3, soft: 0.12, far: [90, 220] },
    bloom: { cell: 0.34, from: 0.5, to: 0.66, outer: 0.3 },
    petal: { over: 1.5, sharp: 3 },
    green: [0.6, 0.72, 0.36],
    petals: { deep: [1, 0.15, 0.4], wine: [0.92, 0.13, 0.24], from: 0.35, to: 0.65, dim: 0.42, bright: 0.79 },
    side: { middle: 0.3, reach: 1, light: [0.45, 0.95] },
  },
} as const;

export type WildName = 'vine' | 'flowers';
export type WildPart = 'leaf' | 'wood';

const step = ([from, to]: Pair, value: string): string => `smoothstep(${glslNumber(from)}, ${glslNumber(to)}, ${value})`;
const fall = ([from, to]: Pair, value: string): string => `(1.0 - ${step([from, to], value)})`;
const between = ([from, to]: Pair, share: string): string => `mix(${glslNumber(from)}, ${glslNumber(to)}, ${share})`;

export const WILD_NOISE = `float wildHash(vec2 p){
  vec3 q = fract(p.xyx * ${glslNumber(WILD.hash.step)});
  q += dot(q, q.yzx + ${glslNumber(WILD.hash.stir)});
  return fract((q.x + q.y) * q.z);
}
float wildNoise(vec2 p){
  vec2 cell = floor(p), t = fract(p);
  t *= t * (3.0 - 2.0 * t);
  return mix(mix(wildHash(cell), wildHash(cell + vec2(1.0, 0.0)), t.x), mix(wildHash(cell + vec2(0.0, 1.0)), wildHash(cell + 1.0), t.x), t.y);
}`;

const DECLARE = `varying vec4 vWild;
uniform vec3 uSunWay;
${WILD_NOISE}`;

const START = `vec3 wildSpot = instanceMatrix[3].xyz;
float wildAway = distance(uWatch.xy, wildSpot.xz), wildOwn = wildHash(wildSpot.xz * ${glslNumber(WILD.own[0])}), wildOther = wildHash(wildSpot.zx * ${glslNumber(WILD.own[1])});`;

const skewed = (cell: number): string => `vec2(wildAt.x + wildAt.y * ${glslNumber(WILD.skew[0])}, wildAt.z - wildAt.y * ${glslNumber(WILD.skew[1])}) / ${glslNumber(cell)}`;

const sideOf = ({ middle, reach }: { readonly middle: number; readonly reach: number }): string => `vec3 wildOut = mat3(instanceMatrix) * (transformed - vec3(0.0, ${glslNumber(middle)}, 0.0));
float wildSide = clamp(dot(wildOut, uSunWay) / (length(instanceMatrix[1].xyz) * ${glslNumber(reach)}), -1.0, 1.0) * 0.5 + 0.5;`;

const { vine, flowers } = WILD;

const VINE_BODY = `${START}
float wildStrength = ${step(vine.spread, `${glslNumber(vine.shares[0])} * (0.5 + 0.25 * (${vine.patch.map((way) => `sin(dot(wildSpot.xz, ${glslVector(way)}))`).join(' + ')})) + ${glslNumber(vine.shares[1])} * (0.5 + 0.5 * sin(dot(wildSpot.yx, ${glslVector(vine.row)}))) + ${glslNumber(vine.shares[2])} * wildOwn`)};
float wildBare = step(wildOther, ${glslNumber(vine.bare.share)}), wildHeld = mix(1.0, ${glslNumber(vine.bare.size)}, wildBare), wildFar = ${step(vine.hole.far, 'wildAway')};
transformed.xz *= ${between(vine.wide, 'wildOther')} * wildHeld * mix(1.0, ${glslNumber(vine.hole.thin)}, wildFar);
transformed.y = min(transformed.y, ${glslNumber(vine.foot)}) * ${between(vine.stem, 'wildOwn')} + max(transformed.y - ${glslNumber(vine.foot)}, 0.0) * ${between(vine.tall, 'wildStrength')} * wildHeld;`;

const VINE_POST = `float wildPost = step(${glslNumber(vine.post.from)}, uv.x) * step(uv.x, ${glslNumber(vine.post.to)});
float wildMark = step(fract(wildSpot.x / ${glslNumber(vine.post.every)}), ${glslNumber(vine.post.share)}) * ${fall(vine.post.far, 'wildAway')};
transformed = mix(transformed, vec3(position.x, position.y / ${glslNumber(vine.post.tall)} * mix(${glslNumber(vine.post.low)}, ${between(vine.post.metres, 'wildOther')}, wildMark) / length(instanceMatrix[1].xyz), position.z), wildPost);`;

const VINE_THICK = `transformed += objectNormal * wildPost * max(${glslNumber(vine.post.pixels)} * wildAway / max(projectionMatrix[1][1] * uTall * length(instanceMatrix[0].xyz), 0.001) - ${glslNumber(vine.post.radius)}, 0.0) * step(0.001, wildMark);`;

const VINE_SENT = `vec3 wildAt = (instanceMatrix * vec4(transformed, 1.0)).xyz;
float wildHole = wildNoise(${skewed(vine.hole.cell)});
${sideOf(vine.side)}
vWild = vec4(mix(wildHole - ${between(vine.hole.gone, 'wildStrength * (1.0 - wildBare)')}, 1.0, wildFar), clamp(wildStrength * (1.0 - ${glslNumber(vine.tone.own)}) + wildOwn * ${glslNumber(vine.tone.own)} + (wildHole - 0.5) * ${glslNumber(vine.tone.leaf)} * (1.0 - wildFar), 0.0, 1.0), step(1.0 - ${glslNumber(vine.dry.share)}, wildOwn) * ${glslNumber(vine.dry.most)}, wildSide);`;

const FLOWER_BODY = `${START}
float wildSize = wildOwn < ${glslNumber(flowers.missing)} ? 0.0 : wildOwn < ${glslNumber(flowers.small)} ? ${between(flowers.sizes.small, 'wildOther')} : ${between(flowers.sizes.full, 'wildOther')};
float wildDrop = ${step([-flowers.hang.from, -flowers.hang.to], '-position.y')}, wildLump = wildNoise(position.xy / ${glslNumber(flowers.lump.cell)} + wildOwn * 37.0);
transformed *= ${between(flowers.lump.reach, 'wildLump')};
transformed.xz *= mix(vec2(1.0), ${glslVector([flowers.hang.broad, flowers.hang.close])}, wildDrop);
transformed.y -= wildDrop * ${between(flowers.hang.metres, `wildNoise(vec2(position.x / ${glslNumber(flowers.hang.strand)} + wildOwn * 19.0, wildOther * 7.0))`)};
transformed *= wildSize;`;

const FLOWER_SENT = `vec3 wildAt = (instanceMatrix * vec4(transformed, 1.0)).xyz;
float wildFar = ${step(flowers.hole.far, 'wildAway')}, wildBloom = wildNoise(${skewed(flowers.bloom.cell)} + 11.0);
${sideOf(flowers.side)}
vWild = vec4(mix(wildNoise(${skewed(flowers.hole.cell)}) - ${glslNumber(flowers.hole.gone)}, 1.0, wildFar), mix(wildBloom * ${glslNumber(1 - flowers.bloom.outer)} + color.r * ${glslNumber(flowers.bloom.outer)}, ${glslNumber((flowers.bloom.from + flowers.bloom.to) / 2)}, wildFar), wildOther, wildSide);`;

const cutBy = (soft: number): string => `diffuseColor.a *= smoothstep(${glslNumber(-soft)}, ${glslNumber(soft)}, vWild.x);`;
const litBy = ({ light }: { readonly light: Pair }): string => `reflectedLight.directDiffuse *= mix(${between(light, 'clamp(vWild.w, 0.0, 1.0)')}, 1.0, uTurn);`;

export interface WildGlsl {
  readonly wide: number;
  readonly tall: number;
  readonly declare: string;
  readonly body: (part: WildPart, seen: boolean) => string;
  readonly pars: string;
  readonly cut: string;
  readonly tone: string;
  readonly lit: string;
}

export const WILD_GLSL: Readonly<Record<WildName, WildGlsl>> = {
  vine: {
    wide: vine.wide[1],
    tall: vine.post.metres[1],
    declare: DECLARE,
    body: (part, seen) => part === 'leaf' ? `${VINE_BODY}\n${VINE_SENT}` : `${VINE_BODY}\n${VINE_POST}${seen ? `\n${VINE_THICK}` : ''}`,
    pars: 'varying vec4 vWild;',
    cut: cutBy(vine.hole.soft),
    tone: `diffuseColor.rgb *= mix(${glslVector(vine.tone.dark)}, ${glslVector(vine.tone.light)}, clamp(vWild.y, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * ${glslVector(vine.dry.colour)}, clamp(vWild.z, 0.0, 1.0));`,
    lit: litBy(vine.side),
  },
  flowers: {
    wide: flowers.lump.reach[1] * flowers.sizes.full[1] * flowers.hang.broad,
    tall: 0,
    declare: DECLARE,
    body: (part) => part === 'leaf' ? `${FLOWER_BODY}\n${FLOWER_SENT}` : FLOWER_BODY,
    pars: 'varying vec4 vWild;',
    cut: cutBy(flowers.hole.soft),
    tone: `float wildPetal = clamp((diffuseColor.r / max(diffuseColor.g, 0.001) - ${glslNumber(flowers.petal.over)}) * ${glslNumber(flowers.petal.sharp)}, 0.0, 1.0), wildLeaf = 1.0 - ${step([flowers.bloom.from, flowers.bloom.to], 'vWild.y')};
diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.r * mix(${glslVector(flowers.petals.wine)}, ${glslVector(flowers.petals.deep)}, ${step([flowers.petals.from, flowers.petals.to], 'fract(vWild.z * 7.0)')}) * ${between([flowers.petals.dim, flowers.petals.bright], 'vWild.z')}, dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * ${glslVector(flowers.green)}, wildLeaf), wildPetal);`,
    lit: litBy(flowers.side),
  },
};
