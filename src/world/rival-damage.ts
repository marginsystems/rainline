import * as THREE from 'three';
import { damp } from '../../sim/math.ts';
import { HARM, type Harm } from '../../sim/mirage/rival-harm.ts';
import type { CarHull } from '../../sim/world/car-hull.ts';
import { DAMAGE } from './car-damage.ts';
import type { RivalNote } from './rival-pack.ts';

export const WEAR = {
  rate: 24,
  shut: 0.002,
  apart: 0.02,
  flat: 0.85,
  crumple: [0.45, 1.1],
  least: { radius: 0.01, reach: 0.02, slope: 0.35 },
  folds: [[DAMAGE.foldsPerMetre, 5.1, 7.3], [-4.1, 3.3, DAMAGE.foldsPerMetre * 1.3]],
  wheel: { clear: [0.36, 0.52], share: 0.3 },
  bumper: { reach: [0.14, 0.46], top: [0.5, 0.68], swing: [-0.9, 0.95], front: [0.03, -0.085, 0.06], rear: [0.035, -0.095, -0.085] },
  lid: { edge: [0.17, 0.25], hinge: 1.4, height: [0.8, 0.88], side: [0.7, 0.84], lift: 0.15, rattle: 2 },
  rattle: { perMetre: 1.9, first: 0.006, second: 0.004, ratio: 2.7, wrap: Math.PI * 200 },
  scuff: { along: 0.5, up: 1.3, deep: 1.5, least: 0.42, core: 0.3, gain: 0.5, shown: 0.001, primer: [0, 0.07], metal: [0.14, 0.24], merge: 0.22 },
  streaks: { broad: [1.3, 17], coarse: [4, 70], fine: [11, 190], share: [0.4, 0.35, 0.25], fade: [0.35, 1] },
  primer: [0.17, 0.168, 0.165],
  metal: [0.45, 0.455, 0.47],
  rough: { primer: 0.62, metal: 0.36, torn: 0.9, crack: 0.6 },
  shine: { primer: 0, metal: 0.88 },
  dark: { torn: 0.9, lamp: 0.45 },
  share: { paint: [1, 1], plain: [0.4, 0.45] },
  torn: [0.5, 0.95],
  crack: { lamp: 34, glass: 13, lean: [1.4, 0.3], width: 0.014, blur: 0.02, colour: [0.78, 0.8, 0.82, 0.88], broken: [0.05, 0.5], most: 0.8 },
  bend: { size: 0.8, apart: 31, first: [0.45, 1.6], second: [1.2, 0.55, 1.6], third: [0.65, 0.8] },
  glass: [0.12, 0.6],
  dead: [0.1, 0.75],
} as const;

export type WearKind = 'paint' | 'plain' | 'glass' | 'lamp';

const KINDS: Readonly<Record<string, WearKind>> = {
  Paint: 'paint', Glass: 'glass', EngineGlass: 'glass', Headlight: 'lamp', Optic: 'lamp', Taillight: 'lamp', BrakeLens: 'lamp', TailCore: 'lamp', ReverseLight: 'lamp',
};

export const wearKind = (material: string): WearKind => KINDS[material] ?? 'plain';

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const list = (values: readonly number[]): string => values.map(glsl).join(', ');
const vec3 = (values: readonly number[]): string => `vec3(${list(values)})`;

const UNIFORMS = `
uniform float uHarmed;
uniform vec4 uDentAt[${HARM.slots}];
uniform vec4 uDentWay[${HARM.slots}];
varying float vTorn;`;

const VERTEX_DECLARE = `${UNIFORMS}
uniform vec4 uHanging;
uniform vec4 uCarEnds;
uniform vec4 uCarWheels;
uniform float uRattle;
vec3 harmPush(vec3 p, inout vec3 way){
  vec3 shift = vec3(0.0), alongA = ${vec3(WEAR.folds[0])}, alongB = ${vec3(WEAR.folds[1])};
  float foldA = dot(p, alongA), foldB = dot(p, alongB), crease = 0.5 + 0.5 * sin(foldA) * sin(foldB), crumple = ${glsl(WEAR.crumple[0])} + ${glsl(WEAR.crumple[1])} * crease;
  vec3 creased = ${glsl(WEAR.crumple[1] / 2)} * (cos(foldA) * sin(foldB) * alongA + sin(foldA) * cos(foldB) * alongB), flatten = vec3(1.0, ${glsl(WEAR.flat)}, 1.0);
  vec2 hub = p.z > 0.0 ? uCarWheels.xy : uCarWheels.zw;
  float room = mix(${glsl(WEAR.wheel.share)}, 1.0, smoothstep(${list(WEAR.wheel.clear)}, length(p.zy - hub)));
  for (int i = 0; i < ${HARM.slots}; i++) {
    vec4 at = uDentAt[i];
    vec3 gap = (p - vec3(at.x, ${glsl(HARM.height)}, at.y)) * flatten;
    float reach = length(gap), left = 1.0 - reach / max(at.z, ${glsl(WEAR.least.radius)}), depth = at.w * room;
    if (depth <= 0.0 || left <= 0.0) continue;
    vec3 inward = vec3(uDentWay[i].x, ${glsl(-DAMAGE.sag)} * (1.0 - crease), uDentWay[i].y);
    vec3 slope = depth * left * (left * creased - 2.0 * crumple / (at.z * max(reach, ${glsl(WEAR.least.reach)})) * gap * flatten);
    shift += inward * depth * left * left * crumple;
    way -= slope * dot(inward, way) / max(1.0 + dot(inward, slope), ${glsl(WEAR.least.slope)});
  }
  float side = uHanging.z, low = 1.0 - smoothstep(${list(WEAR.bumper.top)}, p.y), swing = smoothstep(${list(WEAR.bumper.swing)}, p.x * side / uCarEnds.z);
  float shake = sin(uRattle) * ${glsl(WEAR.rattle.first)} + sin(uRattle * ${glsl(WEAR.rattle.ratio)}) * ${glsl(WEAR.rattle.second)}, fromRear = p.z - uCarEnds.y;
  float nose = low * (1.0 - smoothstep(${list(WEAR.bumper.reach)}, uCarEnds.x - p.z)), tail = low * (1.0 - smoothstep(${list(WEAR.bumper.reach)}, fromRear));
  shift += swing * (uHanging.x * nose * (vec3(side, 1.0, 1.0) * ${vec3(WEAR.bumper.front)} + vec3(0.0, shake, 0.0)) + uHanging.y * tail * (vec3(side, 1.0, 1.0) * ${vec3(WEAR.bumper.rear)} + vec3(0.0, shake, 0.0)));
  float lid = uHanging.w * smoothstep(${list(WEAR.lid.edge)}, fromRear) * smoothstep(${list(WEAR.lid.height)}, p.y) * (1.0 - smoothstep(${list(WEAR.lid.side)}, abs(p.x)));
  shift.y += lid * clamp((${glsl(WEAR.lid.hinge)} - fromRear) / ${glsl(WEAR.lid.hinge - WEAR.lid.edge[1])}, 0.0, 1.0) * (${glsl(WEAR.lid.lift)} + shake * ${glsl(WEAR.lid.rattle)});
  way.z += lid * step(fromRear, ${glsl(WEAR.lid.hinge)}) * ${glsl(WEAR.lid.lift / (WEAR.lid.hinge - WEAR.lid.edge[1]))} * way.y;
  vTorn = 4.0 * swing * max(uHanging.x * nose * (1.0 - nose), uHanging.y * tail * (1.0 - tail));
  way = normalize(way);
  return shift;
}`;

const FRAGMENT_DECLARE = `${UNIFORMS}
uniform vec4 uBroken;
uniform vec2 uWearShare;
float harmHash(vec2 p){
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float harmNoise(vec2 p){
  vec2 cell = floor(p), t = fract(p);
  t *= t * (3.0 - 2.0 * t);
  return mix(mix(harmHash(cell), harmHash(cell + vec2(1.0, 0.0)), t.x), mix(harmHash(cell + vec2(0.0, 1.0)), harmHash(cell + vec2(1.0)), t.x), t.y);
}
float harmFar(vec2 p){
  vec2 pixel = fwidth(p);
  return smoothstep(${list(WEAR.streaks.fade)}, max(pixel.x, pixel.y));
}
float harmStreak(vec2 p){ return mix(harmNoise(p), 0.5, harmFar(p)); }
float harmWorn(vec3 p){
  float worn = 0.0;
  for (int i = 0; i < ${HARM.slots}; i++) {
    vec4 at = uDentAt[i], way = uDentWay[i];
    if (way.z <= 0.0) continue;
    vec3 gap = p - vec3(at.x, ${glsl(HARM.height)}, at.y);
    vec3 turned = vec3(dot(gap.xz, vec2(-way.y, way.x)) * ${glsl(WEAR.scuff.along)}, gap.y * ${glsl(WEAR.scuff.up)}, dot(gap.xz, way.xy) * ${glsl(WEAR.scuff.deep)}) / max(at.z, ${glsl(WEAR.scuff.least)});
    worn = max(worn, way.z * (1.0 - smoothstep(${glsl(WEAR.scuff.core)}, 1.0, length(turned))));
  }
  return worn;
}
float harmCracks(vec2 p){
  vec2 bend = vec2(harmNoise(p * ${glsl(WEAR.bend.size)}), harmNoise(p * ${glsl(WEAR.bend.size)} + ${glsl(WEAR.bend.apart)})) - 0.5;
  vec3 lines = abs(fract(vec3(p.x + p.y * ${glsl(WEAR.bend.first[0])} + bend.x * ${glsl(WEAR.bend.first[1])}, p.y * ${glsl(WEAR.bend.second[0])} - p.x * ${glsl(WEAR.bend.second[1])} + bend.y * ${glsl(WEAR.bend.second[2])}, p.x * ${glsl(WEAR.bend.third[0])} - p.y * ${glsl(WEAR.bend.third[1])} + bend.x - bend.y)) - 0.5);
  float nearest = min(lines.x, min(lines.y, lines.z));
  return 1.0 - smoothstep(${glsl(WEAR.crack.width)}, ${glsl(WEAR.crack.width)} + max(fwidth(nearest), ${glsl(WEAR.crack.blur)}), nearest);
}`;

const CRACK = `vec4(${list(WEAR.crack.colour)})`;

const SCRAPED = `
  vec3 harmFacing = abs(vRestNormal);
  vec2 harmRun = vec2(harmFacing.x > harmFacing.z ? vRest.z : vRest.x, vRest.y);
  float harmStreaks = dot(vec3(harmStreak(harmRun * vec2(${list(WEAR.streaks.broad)})), harmStreak(harmRun * vec2(${list(WEAR.streaks.coarse)})), harmStreak(harmRun * vec2(${list(WEAR.streaks.fine)}))), ${vec3(WEAR.streaks.share)});
  float harmMerge = ${glsl(WEAR.scuff.merge)} * harmFar(harmRun * vec2(${list(WEAR.streaks.coarse)}));
  float harmLow = sqrt(harmWorn(vRest)), harmDeep = harmLow * ${glsl(WEAR.scuff.gain)} - 1.0 + harmStreaks, harmShown = step(${glsl(WEAR.scuff.shown)}, harmLow), harmTorn = smoothstep(${list(WEAR.torn)}, vTorn);
  float harmPrimer = harmShown * smoothstep(${glsl(WEAR.scuff.primer[0])} - harmMerge, ${glsl(WEAR.scuff.primer[1])} + harmMerge, harmDeep) * uWearShare.x, harmMetal = harmShown * smoothstep(${list(WEAR.scuff.metal)}, harmDeep) * uWearShare.y;
  diffuseColor.rgb = mix(mix(diffuseColor.rgb, ${vec3(WEAR.primer)}, harmPrimer), ${vec3(WEAR.metal)}, harmMetal) * (1.0 - ${glsl(WEAR.dark.torn)} * harmTorn);
  roughnessFactor = mix(mix(mix(roughnessFactor, ${glsl(WEAR.rough.primer)}, harmPrimer), ${glsl(WEAR.rough.metal)}, harmMetal), ${glsl(WEAR.rough.torn)}, harmTorn);
  metalnessFactor = mix(mix(metalnessFactor, ${glsl(WEAR.shine.primer)}, harmPrimer), ${glsl(WEAR.shine.metal)}, harmMetal) * (1.0 - harmTorn);
  harmBare = max(max(harmPrimer, harmMetal), harmTorn);`;

const SURFACES: Readonly<Record<WearKind, string>> = {
  paint: SCRAPED,
  plain: SCRAPED,
  glass: `
  float harmShare = harmCracks(vec2(vRest.x + vRest.z, vRest.y * ${glsl(WEAR.crack.lean[0])} + vRest.z * ${glsl(WEAR.crack.lean[1])}) * ${glsl(WEAR.crack.glass)}) * smoothstep(${list(WEAR.glass)}, harmWorn(vRest));
  diffuseColor = mix(diffuseColor, ${CRACK}, harmShare);
  roughnessFactor = mix(roughnessFactor, ${glsl(WEAR.rough.crack)}, harmShare);
  harmBare = harmShare;`,
  lamp: `
  float harmDead = vRest.z > 0.0 ? (vRest.x > 0.0 ? uBroken.x : uBroken.y) : (vRest.x > 0.0 ? uBroken.z : uBroken.w);
  float harmShare = harmCracks(vRest.xy * ${glsl(WEAR.crack.lamp)}) * smoothstep(${list(WEAR.crack.broken)}, harmDead) * ${glsl(WEAR.crack.most)};
  totalEmissiveRadiance *= 1.0 - smoothstep(${list(WEAR.dead)}, harmDead);
  diffuseColor = mix(vec4(diffuseColor.rgb * (1.0 - ${glsl(WEAR.dark.lamp)} * harmDead), diffuseColor.a), ${CRACK}, harmShare);
  roughnessFactor = mix(roughnessFactor, ${glsl(WEAR.rough.crack)}, harmShare);
  harmBare = harmShare;`,
};

function swap(source: string, target: string, next: string): string {
  if (!source.includes(target)) throw new Error(`the rival's shader has no ${target}`);
  return source.replace(target, next);
}

export function wearVertex(source: string): string {
  let next = swap(source, '#include <common>', `#include <common>\n${VERTEX_DECLARE}`);
  next = swap(next, '#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 harmShift = vec3(0.0);\nvTorn = 0.0;\nif (uHarmed > 0.5) harmShift = harmPush(aRest, objectNormal);');
  next = swap(next, '#include <begin_vertex>', '#include <begin_vertex>\ntransformed += harmShift;');
  return swap(next, 'vRestNormal = normal;', 'vRestNormal = objectNormal;');
}

const waysOf = (kinds: readonly WearKind[]): readonly string[] => [...new Set(kinds.map((kind) => SURFACES[kind]))];

const picked = (ways: readonly string[]): string => (ways.length > 1 ? `\n${ways.map((way, i) => `${i < ways.length - 1 ? `if (uWearKind < ${glsl(i + 0.5)}) ` : ''}{${way}\n}`).join(' else ')}` : ways.join(''));

export function wearFragment(source: string, ...kinds: readonly WearKind[]): string {
  const ways = waysOf(kinds), next = swap(source, '#include <common>', `#include <common>\n${FRAGMENT_DECLARE}${ways.length > 1 ? '\nuniform float uWearKind;' : ''}`);
  return swap(next, '#include <lights_physical_fragment>', `float harmBare = 0.0;
if (uHarmed > 0.5) {${picked(ways)}
}
#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat *= 1.0 - harmBare;
#endif`);
}

const slots = (): THREE.Vector4[] => Array.from({ length: HARM.slots }, () => new THREE.Vector4());

export interface WearUniforms extends Readonly<Record<string, THREE.IUniform>> {
  readonly uHarmed: THREE.IUniform<number>;
  readonly uDentAt: THREE.IUniform<THREE.Vector4[]>;
  readonly uDentWay: THREE.IUniform<THREE.Vector4[]>;
  readonly uBroken: THREE.IUniform<THREE.Vector4>;
  readonly uHanging: THREE.IUniform<THREE.Vector4>;
  readonly uCarEnds: THREE.IUniform<THREE.Vector4>;
  readonly uCarWheels: THREE.IUniform<THREE.Vector4>;
  readonly uRattle: THREE.IUniform<number>;
}

export const UNHARMED: WearUniforms = {
  uHarmed: { value: 0 }, uDentAt: { value: slots() }, uDentWay: { value: slots() }, uBroken: { value: new THREE.Vector4() }, uHanging: { value: new THREE.Vector4(0, 0, 1, 0) },
  uCarEnds: { value: new THREE.Vector4(1, -1, 1, 0) }, uCarWheels: { value: new THREE.Vector4() }, uRattle: { value: 0 },
};

export interface Wear {
  readonly uniforms: WearUniforms;
  readonly dark: { readonly front: number; readonly rear: number };
  follow(harm: Harm, pace: number, dt: number, fresh: boolean): void;
}

export function wear(material: THREE.MeshStandardMaterial, uniforms: WearUniforms, kind: WearKind, among: readonly WearKind[] = [kind]): void {
  const compile = material.onBeforeCompile.bind(material), key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    Object.assign(shader.uniforms, uniforms, { uWearKind: { value: waysOf(among).indexOf(SURFACES[kind]) }, uWearShare: { value: new THREE.Vector2(...(kind === 'paint' ? WEAR.share.paint : WEAR.share.plain)) } });
    shader.vertexShader = wearVertex(shader.vertexShader);
    shader.fragmentShader = wearFragment(shader.fragmentShader, ...among);
  };
  material.customProgramCacheKey = () => `${key()}|wear-${among.join('-')}`;
}

export function createWear({ front, rear, halfWidth }: Pick<CarHull, 'front' | 'rear' | 'halfWidth'>, { front: [, frontY, frontZ], rear: [, rearY, rearZ] }: RivalNote['hubs']): Wear {
  const at = slots(), way = slots(), broken = new THREE.Vector4(), hanging = new THREE.Vector4(0, 0, 1, 0), dark = { front: 0, rear: 0 };
  const uniforms: WearUniforms = {
    uHarmed: { value: 0 }, uDentAt: { value: at }, uDentWay: { value: way }, uBroken: { value: broken }, uHanging: { value: hanging },
    uCarEnds: { value: new THREE.Vector4(front, rear, halfWidth, 0) }, uCarWheels: { value: new THREE.Vector4(frontZ, frontY, rearZ, rearY) }, uRattle: { value: 0 },
  };
  return {
    uniforms,
    dark,
    follow(harm, pace, dt, fresh) {
      const ease = (from: number, to: number): number => {
        const next = fresh ? to : damp(from, to, WEAR.rate, dt);
        return to === 0 && next < WEAR.shut ? 0 : next;
      };
      let harmed = false;
      for (let i = 0; i < HARM.slots; i++) {
        const spot = at[i], line = way[i], dent = harm.dents[i];
        if (!spot || !line) continue;
        if (dent && (fresh || spot.w === 0 && line.z === 0)) {
          spot.set(dent.x, dent.z, dent.radius, spot.w);
          line.set(dent.nx, dent.nz, line.z, 0);
        }
        const shown = dent && Math.hypot(spot.x - dent.x, spot.y - dent.z) < WEAR.apart ? dent : null;
        if (shown) {
          spot.z = damp(spot.z, shown.radius, WEAR.rate, dt);
          line.set(damp(line.x, shown.nx, WEAR.rate, dt), damp(line.y, shown.nz, WEAR.rate, dt), line.z, 0);
        }
        spot.w = ease(spot.w, shown?.depth ?? 0);
        line.z = ease(line.z, shown?.scuff ?? 0);
        harmed ||= spot.w > 0 || line.z > 0;
      }
      const [headLeft, headRight, tailLeft, tailRight] = harm.lamps;
      broken.set(ease(broken.x, headLeft), ease(broken.y, headRight), ease(broken.z, tailLeft), ease(broken.w, tailRight));
      hanging.set(ease(hanging.x, harm.bumper.front), ease(hanging.y, harm.bumper.rear), fresh ? harm.bumper.side : damp(hanging.z, harm.bumper.side, WEAR.rate, dt), ease(hanging.w, harm.cover));
      dark.front = (broken.x + broken.y) / 2;
      dark.rear = (broken.z + broken.w) / 2;
      uniforms.uHarmed.value = harmed || dark.front + dark.rear + hanging.x + hanging.y + hanging.w > 0 ? 1 : 0;
      uniforms.uRattle.value = (uniforms.uRattle.value + Math.abs(pace) * dt * WEAR.rattle.perMetre) % WEAR.rattle.wrap;
    },
  };
}
