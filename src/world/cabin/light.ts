import * as THREE from 'three';
import { changeDirectLights } from '../../render/direct-lights.ts';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { tunnelShelter } from '../../../sim/mirage/world.ts';
import { glsl, pair, swap, vector } from './glsl.ts';
import { OPENINGS, openingsGlsl, type Pane } from './openings.ts';
import { restingPalms, TOUCH_GLSL } from './touch.ts';

export const CABIN_LIGHT = {
  fill: { night: 1.05, day: 2.4 },
  bounce: { night: 0.7, day: 0.4 },
  gain: { sun: { night: 1, day: 2 }, lamp: { night: 8, day: 2 }, tame: 2, pale: { sun: 0.3, lamp: 0.5 } },
  street: { front: [0.128, 0.184, 0.233], side: [0.072, 0.067, 0.063], tunnel: [0.062, 0.048, 0.034] },
  passing: { deep: 0.47, metres: [31, 13.7], apart: 9 },
  spread: { at: [0.34, -0.23, -1.1], face: [0, 1, 0], most: 3, even: 0.34, lean: 0.4, from: [0, 0.55, 0.835], deep: 0.55, floor: -0.72, sill: -0.3 },
  depth: { least: 0.4, from: [0.1, 0.9] },
  falls: { ahead: [0.34, 0.66], above: [-0.08, 0.04], windows: 0.36, bounce: 0.42, sun: 0.4 },
  roof: { above: [0.1, 0.16], near: [0.3, 0.48] },
  calm: { share: 0.45, day: [1.07, 1, 0.88], night: [0.97, 1, 1.05] },
  inner: { low: 0.16, high: 0.9, way: [-0.45, 0.55] },
  chrome: { day: [1.05, 1.14], night: [1.18, 1.42] },
  shaded: [0.012, 0.075],
  relief: [0.16, 0.84],
  nap: 0.5,
  felt: { sun: 0.08, sky: 0.3 },
  glint: 0.55,
  aside: 2.8,
  unseen: 0.0002,
  glow: { soft: 0.03, wrap: 0.25 },
  dial: { at: [0, -0.312, -0.93], face: [0, 0.29, 0.957], colour: [1, 0.78, 0.52], strength: 0.62, below: [-0.42, -0.27] },
  screen: { at: [0.355, -0.298, -0.745], face: [-0.106, 0.292, 0.95], colour: [0.42, 0.46, 0.5] },
  lamp: { share: 0.16, reach: 40, fade: 22, least: 1.5 },
} as const;

export interface CabinUniforms {
  readonly uCabinFrom: THREE.IUniform<THREE.Matrix4>;
  readonly uCabinTurn: THREE.IUniform<THREE.Matrix3>;
  readonly uCabinSky: THREE.IUniform<THREE.Vector3[]>;
  readonly uCabinGauge: THREE.IUniform<THREE.Vector3>;
  readonly uCabinFill: THREE.IUniform<THREE.Vector2>;
  readonly uCabinGain: THREE.IUniform<THREE.Vector2>;
  readonly uCabinCalm: THREE.IUniform<THREE.Vector3>;
  readonly uCabinChrome: THREE.IUniform<THREE.Vector2>;
  readonly uCabinHands: THREE.IUniform<THREE.Vector3[]>;
}

export interface Extra {
  readonly declare: string;
  readonly place: string;
  readonly shape?: string;
}

export interface Dress {
  readonly key: string;
  readonly hand?: boolean;
  readonly nap?: string;
  readonly vertex?: Extra;
  readonly declare?: string;
  readonly swaps?: Readonly<Record<string, string>>;
  readonly surface?: string;
  readonly uniforms?: Readonly<Record<string, THREE.IUniform>>;
}

const LUMA = 'vec3(0.2126, 0.7152, 0.0722)';

const VERTEX_DECLARE = `
attribute vec4 _light;
uniform mat4 uCabinFrom;
varying vec3 vCabinPlace;
varying vec3 vCabinShare;`;

const HAND_DECLARE = `
attribute vec3 _open;
attribute vec3 _pull;
uniform float uOpen;
uniform float uPull;
uniform vec4 uBend;
uniform vec3 uWrist;
vec3 wristTurned(vec3 way) {
  float turned = uBend.w * _light.a;
  return mix(dot(uBend.xyz, way) * uBend.xyz, way, cos(turned)) + cross(uBend.xyz, way) * sin(turned);
}`;

const HAND_NORMAL = '#include <beginnormal_vertex>\nobjectNormal = wristTurned(objectNormal);';
const HAND_PLACE = '#include <begin_vertex>\ntransformed += _open * uOpen + _pull * uPull;\ntransformed = uWrist + wristTurned(transformed - uWrist);';

const VERTEX_PLACE = `
vCabinShare = _light.rgb * _light.rgb;
vCabinPlace = (uCabinFrom * (modelMatrix * vec4(transformed, 1.0))).xyz;`;

export const SHADOW_ASIDE = `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  vDirectionalShadowCoord[ 0 ].z -= ${glsl(CABIN_LIGHT.aside)} * length(vec3(directionalShadowMatrix[ 0 ][ 0 ][ 2 ], directionalShadowMatrix[ 0 ][ 1 ][ 2 ], directionalShadowMatrix[ 0 ][ 2 ][ 2 ]));
#endif`;

export function cabinVertex(source: string, { hand = false, vertex }: Pick<Dress, 'hand' | 'vertex'> = {}): string {
  let next = swap(source, '#include <common>', `#include <common>${VERTEX_DECLARE}${hand ? HAND_DECLARE : ''}${vertex?.declare ?? ''}`);
  if (vertex?.shape) next = swap(next, '#include <begin_vertex>', `#include <begin_vertex>${vertex.shape}`);
  if (hand) next = swap(swap(next, '#include <beginnormal_vertex>', HAND_NORMAL), '#include <begin_vertex>', HAND_PLACE);
  return swap(next, '#include <shadowmap_vertex>', `#include <shadowmap_vertex>${SHADOW_ASIDE}${VERTEX_PLACE}${vertex?.place ?? ''}`);
}

export function cabinLights(chunk: string): string {
  const { pale, tame } = CABIN_LIGHT.gain, paled = (share: number): string => `directLight.color = mix( directLight.color, vec3( dot( directLight.color, ${LUMA} ) ), ${glsl(share)} );`;
  const through = (share: string, gain: string): string => `{ float cabinOpen = ${share}; directLight.color *= cabinOpen * ${gain}; directLight.visible = cabinOpen > ${glsl(CABIN_LIGHT.unseen)}; }`;
  return changeDirectLights(chunk, {
    beams: false,
    sunApart: true,
    sun: `${paled(pale.sun)}\n\t\t${through('cabinSun( directLight.direction )', 'uCabinGain.x')}`,
    lamp: `${paled(pale.lamp)}\n\t\tif ( directLight.visible ) ${through('cabinLamp( directLight.direction )', `( uCabinGain.y / ( 1.0 + ${glsl(tame)} * max3( directLight.color ) ) )`)}`,
  });
}

export const paneWay = ({ outward, middle }: Pane): THREE.Vector3 => outward.clone().add(middle.clone().normalize()).normalize();

function fillGlsl(panes: readonly Pane[], nap: string | undefined): string {
  const [flat, steep] = CABIN_LIGHT.relief, { dial, screen, spread, falls, felt, inner, calm, roof } = CABIN_LIGHT, { shine, rough } = OPENINGS.soft;
  const facing = (normal: string, way: string): string => `(${glsl(flat)} + ${glsl(steep)} * max(dot(${normal}, ${way}), 0.0))`;
  const fills = panes.map((pane, i) => {
    const way = vector(paneWay(pane).toArray());
    return `cabinFill += (cabinOutside(${way}) + uCabinSky[${i}]) * (vCabinShare[${i}] * ${facing('cabinNormal', way)} / ${facing('cabinFlat', way)});`;
  });
  return `
vec3 cabinNormal = cabinWay(geometryNormal), cabinFlat = cabinWay(nonPerturbedNormal), cabinFill = vec3(0.0);
${fills.join('\n')}
cabinFill *= mix(${glsl(falls.windows)}, 1.0, cabinReach);
cabinFill += (cabinOutside(vec3(0.0, 1.0, 0.0)) * uCabinFill.y + uCabinSky[0] * uCabinFill.y) * ((${glsl(spread.even)} + ${glsl(spread.lean)} * dot(cabinNormal, ${vector(spread.from)})) * mix(${glsl(spread.deep)}, 1.0, smoothstep(${glsl(spread.floor)}, ${glsl(spread.sill)}, vCabinPlace.y)) * mix(${glsl(falls.bounce)}, 1.0, cabinReach) + ${glsl(spread.most)} * cabinGlow(cabinNormal, ${vector(spread.at)}, ${vector(spread.face)}));
cabinFill = mix(cabinFill, uCabinCalm * dot(cabinFill, ${LUMA}), ${glsl(calm.share)});
float cabinKept = cabinBesideHands(vCabinPlace, cabinNormal);
cabinFill *= cabinKept;
cabinFill *= mix(1.0, smoothstep(${pair(roof.near)}, vViewPosition.z), smoothstep(${pair(roof.above)}, vCabinPlace.y));
if (uCabinGauge.x > 0.0) cabinFill += uCabinGauge * cabinGlow(cabinNormal, ${vector(dial.at)}, ${vector(dial.face)}) * smoothstep(${pair(dial.below)}, vCabinPlace.y) + uCabinGauge.x * ${vector(screen.colour)} * cabinGlow(cabinNormal, ${vector(screen.at)}, ${vector(screen.face)});
#if defined( RE_IndirectDiffuse )
  irradiance *= min(dot(vCabinShare, vec3(1.0)), 1.0);
  iblIrradiance += cabinFill * (PI * uCabinFill.x)${nap ? ` * (1.0 + ${glsl(CABIN_LIGHT.nap)} * (${nap}) * pow(max(1.0 - max(dot(geometryNormal, geometryViewDir), 0.0), 0.0), 3.0))` : ''};
#endif
#if defined( RE_IndirectSpecular )
  vec3 cabinBounce = cabinWay(reflect(-geometryViewDir, geometryNormal));
  radiance += cabinFill * mix(${pair([inner.low, inner.high])}, smoothstep(${pair(inner.way)}, cabinBounce.y));
  #ifdef USE_ENVMAP
    radiance = mix(radiance, getIBLRadiance(geometryViewDir, geometryNormal, material.roughness), cabinKept * cabinSeen(cabinBounce, ${glsl(shine)} + ${glsl(rough)} * material.roughness * material.roughness));
  #endif
  radiance.gb = min(radiance.gb, radiance.r * uCabinChrome);${nap ? `
  radiance *= mix(1.0, ${glsl(felt.sky)}, ${nap});` : ''}
#endif${nap ? `
reflectedLight.directSpecular *= mix(1.0, ${glsl(felt.sun)}, ${nap});` : ''}
reflectedLight.directSpecular /= 1.0 + dot(reflectedLight.directSpecular, ${LUMA}) / ${glsl(CABIN_LIGHT.glint)};`;
}

export function cabinDeclare(panes: readonly Pane[], wheel: Parameters<typeof openingsGlsl>[1]): string {
  const { sun, lamp } = OPENINGS.soft, { soft, wrap } = CABIN_LIGHT.glow;
  return `
uniform mat3 uCabinTurn;
uniform vec3 uCabinSky[ 3 ];
uniform vec3 uCabinGauge;
uniform vec2 uCabinFill;
uniform vec2 uCabinGain;
uniform vec3 uCabinCalm;
uniform vec2 uCabinChrome;
varying vec3 vCabinPlace;
varying vec3 vCabinShare;
mat3 cabinFromView;
vec3 cabinWanted;
float cabinDepth;
float cabinReach;
${openingsGlsl(panes, wheel)}${TOUCH_GLSL}
vec3 cabinWay(vec3 way){ return cabinFromView * way; }
float cabinSeen(vec3 way, float soft){
  vec3 panes = cabinPanes(vCabinPlace, way, soft, cabinWanted);
  if (panes.x > 0.0) panes.x *= cabinDash(vCabinPlace, way, soft);
  return min(dot(panes, cabinWanted), 1.0);
}
float cabinSun(vec3 way){
  vec3 local = cabinWay(way);
  float seen = cabinSeen(local, ${glsl(sun)}), known = max3(cabinWanted);
  if (known > 0.0) seen = max(seen, known * cabinBehind(vCabinPlace, local, ${glsl(sun)}));
  if (seen > 0.0) seen *= mix(${glsl(CABIN_LIGHT.falls.sun)}, 1.0, cabinReach) * cabinRim(vCabinPlace, local, ${glsl(sun)}) * cabinPastHands(vCabinPlace, local, ${glsl(sun)});
  return seen;
}
float cabinLamp(vec3 way){ return cabinSeen(cabinWay(way), ${glsl(lamp)}) * cabinDepth; }
float cabinGlow(vec3 facing, vec3 from, vec3 face){
  vec3 way = from - vCabinPlace;
  float near = dot(way, way);
  way /= sqrt(max(near, 0.000001));
  return max(dot(facing, way) * ${glsl(1 - wrap)} + ${glsl(wrap)}, 0.0) * max(-dot(way, face), 0.0) / (near + ${glsl(soft)});
}
vec3 cabinOutside(vec3 way){
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    return textureLod(envMap, envMapRotation * (way * uCabinTurn), ENVMAP_MAX_LOD).rgb * envMapIntensity;
  #else
    return vec3(0.0);
  #endif
}`;
}

const [DARK, OPEN] = CABIN_LIGHT.shaded, { depth: DEPTH, falls: FALLS } = CABIN_LIGHT;

const BEGIN = `
cabinFromView = uCabinTurn * transpose(mat3(viewMatrix));
cabinWanted = smoothstep(vec3(${glsl(DARK)}), vec3(${glsl(OPEN)}), vCabinShare);
cabinDepth = mix(${glsl(DEPTH.least)}, 1.0, smoothstep(${pair(DEPTH.from)}, dot(vCabinShare, vec3(1.0))));
cabinReach = max(smoothstep(${pair(FALLS.ahead)}, -vCabinPlace.z), smoothstep(${pair(FALLS.above)}, vCabinPlace.y));`;

export interface CabinShaderParts {
  readonly panes: readonly Pane[];
  readonly declare: string;
  readonly chunk: string;
}

export function cabinFragment(source: string, { panes, declare, chunk }: CabinShaderParts, { declare: own = '', swaps = {}, surface, nap }: Dress): string {
  let next = swap(source, '#include <envmap_physical_pars_fragment>', `#include <envmap_physical_pars_fragment>\n${declare}\n${own}`);
  next = swap(next, '#include <logdepthbuf_fragment>', `#include <logdepthbuf_fragment>${BEGIN}`);
  for (const [place, text] of Object.entries(swaps)) next = swap(next, place, text);
  if (surface) next = swap(next, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${surface}`);
  next = swap(next, '#include <lights_fragment_begin>', cabinLights(chunk));
  return swap(next, '#include <lights_fragment_maps>', fillGlsl(panes, nap));
}

export function blankUniforms(): CabinUniforms {
  return {
    uCabinFrom: { value: new THREE.Matrix4() },
    uCabinTurn: { value: new THREE.Matrix3() },
    uCabinSky: { value: [0, 1, 2].map(() => new THREE.Vector3()) },
    uCabinGauge: { value: new THREE.Vector3() },
    uCabinFill: { value: new THREE.Vector2(CABIN_LIGHT.fill.night, CABIN_LIGHT.bounce.night) },
    uCabinGain: { value: new THREE.Vector2(CABIN_LIGHT.gain.sun.night, CABIN_LIGHT.gain.lamp.night) },
    uCabinCalm: { value: new THREE.Vector3(...CABIN_LIGHT.calm.night) },
    uCabinChrome: { value: new THREE.Vector2(...CABIN_LIGHT.chrome.night) },
    uCabinHands: { value: restingPalms() },
  };
}

export class CabinLight {
  readonly uniforms: CabinUniforms = blankUniforms();
  private readonly panes: readonly Pane[];
  private readonly declare: string;
  private readonly way = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  private readonly street: readonly THREE.Vector3[];
  private readonly tunnel = new THREE.Vector3();
  private lamps: readonly THREE.PointLight[] | null = null;

  constructor(panes: readonly Pane[], wheel: Parameters<typeof openingsGlsl>[1]) {
    this.panes = panes;
    this.street = panes.map(() => new THREE.Vector3());
    this.declare = cabinDeclare(panes, wheel);
  }

  coat(material: THREE.MeshStandardMaterial, dress: Dress): void {
    const { panes, declare, uniforms } = this;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, dress.uniforms);
      shader.vertexShader = cabinVertex(shader.vertexShader, dress);
      shader.fragmentShader = cabinFragment(shader.fragmentShader, { panes, declare, chunk: THREE.ShaderChunk.lights_fragment_begin }, dress);
    };
    material.customProgramCacheKey = () => `cabin-${dress.key}`;
  }

  rest(): void {
    this.lamps = null;
  }

  setNight(night: number): void {
    const { fill, bounce, gain: { sun, lamp }, street, calm, chrome, dial: { colour, strength } } = CABIN_LIGHT, { uCabinCalm, uCabinChrome } = this.uniforms;
    this.uniforms.uCabinFill.value.set(lerp(fill.day, fill.night, night), lerp(bounce.day, bounce.night, night));
    this.uniforms.uCabinGain.value.set(lerp(sun.day, sun.night, night), lerp(lamp.day, lamp.night, night));
    this.uniforms.uCabinGauge.value.set(...colour).multiplyScalar(strength * night);
    this.panes.forEach(({ name }, i) => this.street[i]?.fromArray(name === 'front' ? street.front : street.side).multiplyScalar(night));
    this.tunnel.set(...street.tunnel).multiplyScalar(night);
    uCabinCalm.value.set(...calm.day).lerp(this.way.set(...calm.night), night);
    uCabinChrome.value.set(lerp(chrome.day[0], chrome.night[0], night), lerp(chrome.day[1], chrome.night[1], night));
  }

  follow(holder: THREE.Object3D, car: THREE.Object3D, station: number | null = null, grounded = 1): void {
    const { uCabinFrom, uCabinTurn, uCabinSky } = this.uniforms, { share, reach, fade, least } = CABIN_LIGHT.lamp, shelter = station === null ? 0 : tunnelShelter(station);
    holder.updateWorldMatrix(true, false);
    uCabinFrom.value.copy(holder.matrixWorld).invert();
    uCabinTurn.value.setFromMatrix4(uCabinFrom.value);
    this.lamps ??= streetLamps(car);
    uCabinSky.value.forEach((sky, i) => sky.lerpVectors(this.street[i] ?? this.tunnel, this.tunnel, shelter).multiplyScalar(station === null ? 1 : lerp(1, lerp(i === 0 ? 1 : passing(station, i), passing(station, i), shelter), grounded)));
    for (const lamp of this.lamps) {
      if (lamp.intensity <= 0) continue;
      const away = this.way.setFromMatrixPosition(lamp.matrixWorld).applyMatrix4(uCabinFrom.value).length();
      if (away > reach) continue;
      const near = Math.max(away, least);
      this.way.divideScalar(near);
      const { r, g, b } = this.tint.copy(lamp.color).multiplyScalar(lamp.intensity * share * (1 - smoothstep(fade, reach, away)) / near ** lamp.decay);
      this.panes.forEach((pane, i) => {
        const through = Math.max(pane.outward.dot(this.way), 0), sky = uCabinSky.value[i];
        if (sky && through > 0) sky.set(sky.x + r * through, sky.y + g * through, sky.z + b * through);
      });
    }
  }
}

export function passing(station: number, window: number): number {
  const { deep, metres, apart } = CABIN_LIGHT.passing;
  return 1 + deep * metres.reduce((sum, long) => sum + Math.sin(Math.PI * 2 * (station + window * apart) / long), 0) / metres.length;
}

export function streetLamps(car: THREE.Object3D): readonly THREE.PointLight[] {
  const found: THREE.PointLight[] = [];
  let world: THREE.Object3D = car;
  while (world.parent) world = world.parent;
  const visit = (object: THREE.Object3D): void => {
    if (object === car) return;
    if (object instanceof THREE.PointLight) found.push(object);
    object.children.forEach(visit);
  };
  visit(world);
  return found;
}
