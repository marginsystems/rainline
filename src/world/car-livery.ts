import * as THREE from 'three';

export const LIVERY_IDS = ['faultline', 'riptide', 'afterdark', 'highnoon'] as const;
export type LiveryId = (typeof LIVERY_IDS)[number];

export const WRAP = { inks: 5, layers: 8, marks: 10 } as const;

export interface Ink {
  readonly colour: number;
  readonly metalness: number;
  readonly roughness: number;
  readonly tone: number;
}

type Plane = readonly [number, number, number, number];

export interface WrapLayer {
  readonly ink: number;
  readonly from: Plane;
  readonly to: Plane;
  readonly spread: number;
  readonly share: number;
  readonly mirrored: boolean;
}

export type MarkFace = 'rear' | 'side' | 'deck';
export type MarkName = 'wordmark' | 'number' | 'radio' | 'olio' | 'course' | 'chevrons';

export interface PlacedMark {
  readonly mark: MarkName;
  readonly face: MarkFace;
  readonly centre: readonly [number, number];
  readonly width: number;
  readonly turn: number;
  readonly ink: number;
}

export const FACE_CODE: Readonly<Record<MarkFace, number>> = { rear: 0, side: 1, deck: 2 };

export interface Livery {
  readonly inks: readonly [Ink, Ink, Ink, Ink, Ink];
  readonly layers: readonly WrapLayer[];
  readonly marks: readonly PlacedMark[];
  readonly seed: number;
  readonly grain: number;
}

export const NEVER: Plane = [0, 0, 0, -1];
export const ALWAYS: Plane = [0, 0, 0, 1];

const CHALK: Ink = { colour: 0xece9e1, metalness: 0.06, roughness: 0.3, tone: 0.04 };
const JET: Ink = { colour: 0x0b0d11, metalness: 0.35, roughness: 0.22, tone: 0.06 };
const SIGNAL: Ink = { colour: 0xdc1408, metalness: 0.3, roughness: 0.3, tone: 0.08 };
const COBALT: Ink = { colour: 0x0052c0, metalness: 0.5, roughness: 0.26, tone: 0.04 };
const SKYLINE: Ink = { colour: 0x1b9ce0, metalness: 0.4, roughness: 0.28, tone: 0.04 };
const GRAPHITE: Ink = { colour: 0x39424e, metalness: 0.72, roughness: 0.3, tone: 0.08 };
const AMBER: Ink = { colour: 0xffa400, metalness: 0.2, roughness: 0.3, tone: 0.06 };
const EMBER: Ink = { colour: 0xe25616, metalness: 0.32, roughness: 0.28, tone: 0.05 };
const DEEP: Ink = { colour: 0x0c7f86, metalness: 0.44, roughness: 0.26, tone: 0.04 };
const BONE: Ink = { colour: 0xdedacd, metalness: 0.16, roughness: 0.3, tone: 0.04 };
const PITCH: Ink = { colour: 0x090a0c, metalness: 0.2, roughness: 0.22, tone: 0.05 };

const FAULT = [0.62, -0.42, -0.66] as const;
const SILL = [0, -1, -0.3] as const;
const TIDE = [0.1, -0.94, -0.34] as const;
const SLASH = [0.5, -0.5, -0.7] as const;
const beyond = ([x, y, z]: readonly [number, number, number], reach: number): Plane => [x, y, z, -reach];
const within = ([x, y, z]: readonly [number, number, number], reach: number): Plane => [-x, -y, -z, reach];
const PANEL: WrapLayer = { ink: 0, from: [-1, 0.9, 0, -0.13], to: [0, 0, -1, -1.9], spread: 0, share: 1, mirrored: true };
const CANOPY: WrapLayer = { ink: 3, from: [0, 1, 0.12, -1.0], to: ALWAYS, spread: 0, share: 1, mirrored: true };

export const LIVERIES: Readonly<Record<LiveryId, Livery>> = {
  faultline: {
    seed: 3.1,
    grain: 1.2,
    inks: [EMBER, DEEP, BONE, PITCH, AMBER],
    layers: [
      { ink: 2, from: beyond(SILL, -0.33), to: ALWAYS, spread: 0.02, share: 1, mirrored: true },
      { ink: 1, from: beyond(SILL, -0.22), to: ALWAYS, spread: 0.06, share: 1, mirrored: true },
      { ink: 2, from: beyond(FAULT, 1), to: ALWAYS, spread: 0.02, share: 1, mirrored: true },
      { ink: 1, from: beyond(FAULT, 1.16), to: ALWAYS, spread: 0.14, share: 1, mirrored: true },
      PANEL,
      CANOPY,
    ],
    marks: [
      { mark: 'wordmark', face: 'rear', centre: [0, 0.59], width: 0.54, turn: 0, ink: 2 },
      { mark: 'number', face: 'side', centre: [0.1, 0.63], width: 0.52, turn: 0, ink: 2 },
      { mark: 'olio', face: 'side', centre: [0.62, 0.47], width: 0.27, turn: 0, ink: 2 },
    ],
  },
  riptide: {
    seed: 8.6,
    grain: 1.15,
    inks: [COBALT, CHALK, SKYLINE, JET, AMBER],
    layers: [
      { ink: 2, from: beyond(TIDE, -0.18), to: ALWAYS, spread: 0.14, share: 0.85, mirrored: true },
      { ink: 1, from: beyond(TIDE, -0.07), to: ALWAYS, spread: 0.12, share: 1, mirrored: true },
      { ink: 4, from: beyond(TIDE, 0.06), to: ALWAYS, spread: 0.2, share: 0.16, mirrored: true },
      PANEL,
      CANOPY,
    ],
    marks: [
      { mark: 'wordmark', face: 'rear', centre: [0, 0.59], width: 0.54, turn: 0, ink: 1 },
      { mark: 'number', face: 'side', centre: [0.1, 0.65], width: 0.48, turn: 0, ink: 1 },
      { mark: 'course', face: 'side', centre: [0.56, 0.47], width: 0.34, turn: 0, ink: 0 },
    ],
  },
  afterdark: {
    seed: 5.4,
    grain: 1.3,
    inks: [SIGNAL, JET, GRAPHITE, JET, CHALK],
    layers: [
      { ink: 1, from: ALWAYS, to: ALWAYS, spread: 0, share: 1, mirrored: true },
      { ink: 2, from: ALWAYS, to: ALWAYS, spread: 0.01, share: 0.4, mirrored: true },
      { ink: 0, from: beyond(SLASH, 0.9), to: within(SLASH, 1.3), spread: 0.16, share: 1, mirrored: true },
      PANEL,
      CANOPY,
    ],
    marks: [
      { mark: 'wordmark', face: 'rear', centre: [0, 0.59], width: 0.54, turn: 0, ink: 4 },
      { mark: 'number', face: 'side', centre: [0.1, 0.63], width: 0.52, turn: 0, ink: 0 },
      { mark: 'radio', face: 'side', centre: [0.62, 0.47], width: 0.28, turn: 0, ink: 4 },
    ],
  },
  highnoon: {
    seed: 2.3,
    grain: 1.35,
    inks: [AMBER, JET, CHALK, JET, SIGNAL],
    layers: [
      { ink: 2, from: beyond(FAULT, 1.0), to: ALWAYS, spread: 0.1, share: 0.5, mirrored: true },
      { ink: 1, from: beyond(FAULT, 1.1), to: ALWAYS, spread: 0.2, share: 1, mirrored: true },
      { ink: 4, from: beyond(FAULT, 1.3), to: ALWAYS, spread: 0.2, share: 0.2, mirrored: true },
      PANEL,
      CANOPY,
    ],
    marks: [
      { mark: 'wordmark', face: 'rear', centre: [0, 0.59], width: 0.54, turn: 0, ink: 1 },
      { mark: 'number', face: 'side', centre: [0.1, 0.63], width: 0.52, turn: 0, ink: 1 },
      { mark: 'olio', face: 'side', centre: [0.62, 0.47], width: 0.27, turn: 0, ink: 1 },
    ],
  },
};

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export const FACET = {
  steps: [0.2, 0.27, 0.6],
  jitter: 0.6,
  splitShare: 0.46,
  splitScale: 0.5,
  splitSeed: 17.3,
  families: [[-0.42, 0.86, 0.29], [0.8, 0.45, -0.1], [0.45, 0.5, 0.74]],
} as const;

export function facetFrame(): { readonly rows: THREE.Matrix3; readonly back: THREE.Matrix3 } {
  const [a, b, c] = FACET.families.map((way) => new THREE.Vector3(...way).normalize());
  const rows = new THREE.Matrix3();
  if (a && b && c) rows.set(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  return { rows, back: rows.clone().invert() };
}

const matrix = (m: THREE.Matrix3): string => `mat3(${m.elements.map((value) => value.toFixed(6)).join(', ')})`;

export function wrapGlsl(): string {
  const { rows, back } = facetFrame();
  return `
uniform vec4 uInk[${WRAP.inks}];
uniform vec2 uInkSheen[${WRAP.inks}];
uniform vec4 uCutFrom[${WRAP.layers}];
uniform vec4 uCutTo[${WRAP.layers}];
uniform vec4 uCut[${WRAP.layers}];
uniform float uWrapSeed;
uniform float uWrapGrain;
uniform int uWrapLayers;
const mat3 FACET_ROWS = ${matrix(rows)};
const mat3 FACET_BACK = ${matrix(back)};
const vec3 FACET_STEPS = vec3(${FACET.steps.map(glsl).join(', ')});
vec3 facetHash(vec3 p){ return fract(sin(p * vec3(127.1, 311.7, 74.7) + p.yzx * vec3(269.5, 183.3, 246.1) + p.zxy * 113.5) * 43758.5453); }
vec3 facetShift(vec3 row, float seed){ return row + ${glsl(FACET.jitter)} * (fract(sin((row + seed) * vec3(127.1, 311.7, 74.7)) * 43758.5453) - 0.5); }
vec4 facetCut(vec3 p, float scale, float seed){
  vec3 steps = FACET_STEPS * scale;
  vec3 t = FACET_ROWS * p / steps;
  vec3 row = floor(t);
  row -= step(t, facetShift(row, seed));
  row += step(facetShift(row + 1.0, seed), t);
  vec3 low = facetShift(row, seed), high = facetShift(row + 1.0, seed);
  vec3 centre = FACET_BACK * ((low + high) * 0.5 * steps);
  return vec4(centre, facetHash(row + seed * 3.7).x);
}
vec4 facetAt(vec3 p){
  vec4 cut = facetCut(p, uWrapGrain, uWrapSeed);
  if (fract(cut.w * 7.31) < ${glsl(FACET.splitShare)}) cut = facetCut(p, uWrapGrain * ${glsl(FACET.splitScale)}, uWrapSeed + ${glsl(FACET.splitSeed)});
  return cut;
}
void wrapTap(vec3 p, inout vec3 colour, inout vec2 sheen){
  vec3 folded = vec3(abs(p.x), p.yz);
  vec4 near = facetAt(folded);
  int ink = 0;
  for (int i = 0; i < ${WRAP.layers}; i++) {
    if (i >= uWrapLayers) break;
    vec4 cut = uCut[i];
    bool broken = cut.y > 0.0 || cut.z < 1.0;
    vec3 place = broken ? near.xyz : folded;
    if (cut.w < 0.5) place.x = broken ? sign(p.x) * near.x : p.x;
    float stray = (fract(near.w * 13.7 + float(i) * 0.37) - 0.5) * cut.y;
    float keep = fract(near.w * 29.3 + float(i) * 0.61);
    if (keep < cut.z && dot(uCutFrom[i], vec4(place, 1.0)) + stray > 0.0 && dot(uCutTo[i], vec4(place, 1.0)) + stray > 0.0) ink = int(cut.x + 0.5);
  }
  vec4 pot = uInk[ink];
  colour += pot.rgb * (1.0 + pot.a * (fract(near.w * 5.3) * 2.0 - 1.0));
  sheen += uInkSheen[ink];
}
void wrapAt(vec3 p, vec3 across, vec3 down, out vec3 colour, out vec2 sheen){
  colour = vec3(0.0);
  sheen = vec2(0.0);
  wrapTap(p + across * 0.125 + down * 0.375, colour, sheen);
  wrapTap(p - across * 0.375 + down * 0.125, colour, sheen);
  wrapTap(p + across * 0.375 - down * 0.125, colour, sheen);
  wrapTap(p - across * 0.125 - down * 0.375, colour, sheen);
  colour *= 0.25;
  sheen *= 0.25;
}`;
}

export interface WrapUniforms {
  readonly uInk: THREE.IUniform<THREE.Vector4[]>;
  readonly uInkSheen: THREE.IUniform<THREE.Vector2[]>;
  readonly uCutFrom: THREE.IUniform<THREE.Vector4[]>;
  readonly uCutTo: THREE.IUniform<THREE.Vector4[]>;
  readonly uCut: THREE.IUniform<THREE.Vector4[]>;
  readonly uWrapSeed: THREE.IUniform<number>;
  readonly uWrapGrain: THREE.IUniform<number>;
  readonly uWrapLayers: THREE.IUniform<number>;
}

export function createWrapUniforms(): WrapUniforms {
  const rows = (count: number): THREE.Vector4[] => Array.from({ length: count }, () => new THREE.Vector4());
  return {
    uInk: { value: rows(WRAP.inks) },
    uInkSheen: { value: Array.from({ length: WRAP.inks }, () => new THREE.Vector2()) },
    uCutFrom: { value: rows(WRAP.layers) },
    uCutTo: { value: rows(WRAP.layers) },
    uCut: { value: rows(WRAP.layers) },
    uWrapSeed: { value: 0 },
    uWrapGrain: { value: 1 },
    uWrapLayers: { value: 0 },
  };
}

export function loadWrap(uniforms: WrapUniforms, livery: Livery | null, plain: Ink): void {
  const colour = new THREE.Color();
  uniforms.uInk.value.forEach((slot, index) => {
    const ink = livery?.inks[index] ?? plain;
    colour.setHex(ink.colour);
    slot.set(colour.r, colour.g, colour.b, livery ? ink.tone : 0);
    uniforms.uInkSheen.value[index]?.set(ink.metalness, ink.roughness);
  });
  const layers = livery?.layers ?? [];
  uniforms.uCutFrom.value.forEach((slot, index) => slot.set(...layers[index]?.from ?? NEVER));
  uniforms.uCutTo.value.forEach((slot, index) => slot.set(...layers[index]?.to ?? NEVER));
  uniforms.uCut.value.forEach((slot, index) => {
    const layer = layers[index];
    slot.set(layer?.ink ?? 0, layer?.spread ?? 0, layer?.share ?? 0, layer?.mirrored === false ? 0 : 1);
  });
  uniforms.uWrapSeed.value = livery?.seed ?? 0;
  uniforms.uWrapGrain.value = livery?.grain ?? 1;
  uniforms.uWrapLayers.value = layers.length;
}
