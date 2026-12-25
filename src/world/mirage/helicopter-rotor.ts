import * as THREE from 'three';
import { clamp, lerp, mod, smoothstep } from '../../../sim/math.ts';
import { finish, type MirageUniforms } from './finish.ts';

type Pair = readonly [number, number];

export interface RotorLook {
  readonly blades: number;
  readonly first: number;
  readonly radius: Pair;
  readonly chord: Pair;
  readonly band: Pair;
  readonly depth: number;
  readonly cone: number;
  readonly pace: number;
}

export const ROTORS = {
  main: { blades: 5, first: 0.921, radius: [0.96, 5.25], chord: [0.29, 0.17], band: [4.78, 4.98], depth: 0.3, cone: 0.045, pace: 41.4 },
  tail: { blades: 9, first: 0, radius: [0.14, 0.462], chord: [0.075, 0.075], band: [9, 9.1], depth: 0.1, cone: 0, pace: 235 },
} as const satisfies Record<string, RotorLook>;

export const ROTOR_BLUR = {
  shutter: [1 / 150, 1 / 75],
  shimmer: [0.55, 0.18],
  metres: [32, 105],
  even: [0.25, 0.5],
  sides: 96,
  steepest: 0.04,
  deepest: 7,
  rim: [0.06, 0.08],
  dark: 0x26282b,
  tip: 0xd6a016,
  roughness: 0.42,
  order: 3,
} as const;

const spacing = ({ blades }: RotorLook): number => (Math.PI * 2) / blades;
const chordAt = ({ radius: [root, tip], chord }: RotorLook, metres: number): number => lerp(...chord, clamp((metres - root) / (tip - root), 0, 1));

export const evenCover = (look: RotorLook, metres: number): number => chordAt(look, metres) / (metres * spacing(look));

export function bladeCover(look: RotorLook, metres: number, angle: number, sweep: number): number {
  const half = chordAt(look, metres) / (2 * metres), each = spacing(look), off = Math.abs(mod(angle + each / 2, each) - each / 2);
  return clamp((Math.min(off + sweep, half) - Math.max(off - sweep, -half)) / (2 * sweep), 0, 1);
}

export function deepCover({ depth }: RotorLook, cover: number, slant: number): number {
  const steep = clamp(slant, ROTOR_BLUR.steepest, 1);
  return 1 - (1 - cover) ** Math.min(ROTOR_BLUR.deepest, 1 + depth * Math.sqrt(1 - steep * steep) / steep);
}

const float = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

const ROTOR_PARS = 'varying vec2 vDisc;\nuniform float uPhase; uniform float uSweep; uniform float uShimmer; uniform vec3 uTip;\nuniform vec4 uDisc; uniform vec4 uDiscBand;';

export const ROTOR_GLSL = `float discMetres = max(length(vDisc), 0.001), discPixel = max(length(fwidth(vDisc)), 0.0001), discEach = uDiscBand.w;
float discHalf = mix(uDisc.z, uDisc.w, clamp((discMetres - uDisc.x) / (uDisc.y - uDisc.x), 0.0, 1.0)) / (2.0 * discMetres);
float discSweep = clamp(max(uSweep, discPixel / discMetres), 0.001, discEach * 0.5);
float discOff = abs(fract((atan(-vDisc.y, vDisc.x) - uPhase) / discEach + 0.5) - 0.5) * discEach;
float discBlade = clamp((min(discOff + discSweep, discHalf) - max(discOff - discSweep, -discHalf)) / (2.0 * discSweep), 0.0, 1.0);
float discCover = mix(2.0 * discHalf / discEach, discBlade, uShimmer * (1.0 - smoothstep(${ROTOR_BLUR.even.map(float).join(', ')}, discSweep / discEach)));
float discSlant = clamp(abs(dot(normal, normalize(vViewPosition))), ${float(ROTOR_BLUR.steepest)}, 1.0);
discCover = 1.0 - pow(max(1.0 - discCover, 0.0), min(${float(ROTOR_BLUR.deepest)}, 1.0 + uDiscBand.z * sqrt(1.0 - discSlant * discSlant) / discSlant));
float discEdge = clamp((discMetres - uDisc.x) / discPixel + 0.5, 0.0, 1.0) * clamp((uDisc.y - discMetres) / discPixel + 0.5, 0.0, 1.0);
diffuseColor.a = discCover * discEdge;
diffuseColor.rgb = mix(diffuseColor.rgb, uTip, clamp((discMetres - uDiscBand.x) / discPixel + 0.5, 0.0, 1.0) * clamp((uDiscBand.y - discMetres) / discPixel + 0.5, 0.0, 1.0));`;

export const rotorUniforms = (look: RotorLook): { readonly uDisc: THREE.IUniform<THREE.Vector4>; readonly uDiscBand: THREE.IUniform<THREE.Vector4> } => ({
  uDisc: { value: new THREE.Vector4(...look.radius, ...look.chord) }, uDiscBand: { value: new THREE.Vector4(...look.band, look.depth, spacing(look)) },
});

export function discGeometry({ radius: [root, tip], cone }: RotorLook): THREE.BufferGeometry {
  const geometry = new THREE.RingGeometry(root - ROTOR_BLUR.rim[0], tip + ROTOR_BLUR.rim[1], ROTOR_BLUR.sides, 1).rotateX(-Math.PI / 2), place = geometry.getAttribute('position');
  for (let i = 0; i < place.count; i++) place.setY(i, Math.hypot(place.getX(i), place.getZ(i)) * cone);
  geometry.computeBoundingSphere();
  return geometry;
}

export interface RotorBlur {
  readonly disc: THREE.Mesh;
  readonly angle: number;
  update(dt: number, night: number, metres: number): void;
}

export function buildRotorBlur(look: RotorLook, shared: MirageUniforms): RotorBlur {
  const uniforms = { uPhase: { value: 0 }, uSweep: { value: 0.1 }, uShimmer: { value: 0 }, uTip: { value: new THREE.Color(ROTOR_BLUR.tip) }, ...rotorUniforms(look) };
  const material = finish(new THREE.MeshStandardMaterial({ color: ROTOR_BLUR.dark, roughness: ROTOR_BLUR.roughness, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), shared, 'RotorBlur', {
    vertex: { declare: 'varying vec2 vDisc;', body: 'vDisc = position.xz;' },
    declare: ROTOR_PARS,
    normal: ROTOR_GLSL,
    uniforms,
  });
  const disc = new THREE.Mesh(discGeometry(look), material);
  let angle = 0;
  disc.renderOrder = ROTOR_BLUR.order;
  return {
    disc,
    get angle() { return angle; },
    update(dt, night, metres) {
      angle = mod(angle + look.pace * dt, Math.PI * 2);
      uniforms.uPhase.value = mod(angle + look.first, Math.PI * 2);
      uniforms.uSweep.value = look.pace * lerp(...ROTOR_BLUR.shutter, night) / 2;
      uniforms.uShimmer.value = lerp(...ROTOR_BLUR.shimmer, smoothstep(...ROTOR_BLUR.metres, metres));
    },
  };
}
