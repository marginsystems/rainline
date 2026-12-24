import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { glsl, swap, vector } from './glsl.ts';
import { OPENINGS, openingsGlsl, type Pane } from './openings.ts';

export const CABIN_LIGHT = {
  fill: { night: 4.4, day: 5.2 },
  bounce: { night: 0.14, day: 0.15 },
  street: [0.122, 0.093, 0.064],
  inner: 0.12,
  shaded: [0.012, 0.075],
  relief: [0.3, 0.7],
  nap: 0.5,
  felt: { sun: 0.22, sky: 0.4 },
  glint: 0.55,
  aside: 2.8,
  unseen: 0.0005,
  dial: { at: [0, -0.312, -0.93], face: [0, 0.29, 0.957], soft: 0.03, wrap: 0.25, colour: [1, 0.78, 0.52], strength: 0.0062 },
  lamp: { share: 0.085, reach: 40, fade: 22, least: 1.5 },
} as const;

export interface CabinUniforms {
  readonly uCabinFrom: THREE.IUniform<THREE.Matrix4>;
  readonly uCabinTurn: THREE.IUniform<THREE.Matrix3>;
  readonly uCabinSky: THREE.IUniform<THREE.Vector3[]>;
  readonly uCabinGauge: THREE.IUniform<THREE.Vector3>;
  readonly uCabinFill: THREE.IUniform<THREE.Vector2>;
}

export interface Extra {
  readonly declare: string;
  readonly place: string;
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

const SUN = 'getDirectionalLightInfo( directionalLight, directLight );';
const LAMP = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
const BEAM = 'getSpotLightInfo( spotLight, geometryPosition, directLight );';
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
  if (hand) next = swap(swap(next, '#include <beginnormal_vertex>', HAND_NORMAL), '#include <begin_vertex>', HAND_PLACE);
  return swap(next, '#include <shadowmap_vertex>', `#include <shadowmap_vertex>${SHADOW_ASIDE}${VERTEX_PLACE}${vertex?.place ?? ''}`);
}

export function cabinLights(chunk: string): string {
  const through = (share: string): string => `{ float cabinOpen = ${share}; directLight.color *= cabinOpen; directLight.visible = cabinOpen > ${glsl(CABIN_LIGHT.unseen)}; }`;
  let next = swap(chunk, SUN, `${SUN}\n\t\t${through('cabinSun( directLight.direction )')}`);
  next = swap(next, LAMP, `${LAMP}\n\t\tif ( directLight.visible ) ${through('cabinLamp( directLight.direction )')}`);
  return swap(next, BEAM, `${BEAM}\n\t\tdirectLight.color = vec3( 0.0 );\n\t\tdirectLight.visible = false;`);
}

export const paneWay = ({ outward, middle }: Pane): THREE.Vector3 => outward.clone().add(middle.clone().normalize()).normalize();

function fillGlsl(panes: readonly Pane[], nap: string | undefined): string {
  const [flat, steep] = CABIN_LIGHT.relief, { dial, felt } = CABIN_LIGHT, { shine, rough } = OPENINGS.soft;
  const facing = (normal: string, way: string): string => `(${glsl(flat)} + ${glsl(steep)} * max(dot(${normal}, ${way}), 0.0))`;
  const fills = panes.map((pane, i) => {
    const way = vector(paneWay(pane).toArray());
    return `cabinFill += (cabinOutside(${way}) + uCabinSky[${i}]) * (vCabinShare[${i}] * ${facing('cabinNormal', way)} / ${facing('cabinFlat', way)});`;
  });
  return `
vec3 cabinNormal = cabinWay(geometryNormal), cabinFlat = cabinWay(nonPerturbedNormal), cabinFill = vec3(0.0);
${fills.join('\n')}
cabinFill += cabinOutside(vec3(0.0, 1.0, 0.0)) * uCabinFill.y + uCabinSky[0] * uCabinFill.y;
vec3 cabinDial = ${vector(dial.at)} - vCabinPlace;
float cabinNear = dot(cabinDial, cabinDial);
cabinDial /= sqrt(max(cabinNear, 0.000001));
cabinFill += uCabinGauge * (max(dot(cabinNormal, cabinDial) * ${glsl(1 - dial.wrap)} + ${glsl(dial.wrap)}, 0.0) * max(-dot(cabinDial, ${vector(dial.face)}), 0.0) / (cabinNear + ${glsl(dial.soft)}));
#if defined( RE_IndirectDiffuse )
  irradiance *= min(dot(vCabinShare, vec3(1.0)), 1.0);
  iblIrradiance += cabinFill * (PI * uCabinFill.x)${nap ? ` * (1.0 + ${glsl(CABIN_LIGHT.nap)} * (${nap}) * pow(max(1.0 - max(dot(geometryNormal, geometryViewDir), 0.0), 0.0), 3.0))` : ''};
#endif
#if defined( RE_IndirectSpecular )
  radiance += cabinFill * ${glsl(CABIN_LIGHT.inner)};
  #ifdef USE_ENVMAP
    vec3 cabinBounce = cabinWay(reflect(-geometryViewDir, geometryNormal));
    radiance = mix(radiance, getIBLRadiance(geometryViewDir, geometryNormal, material.roughness), cabinSeen(cabinBounce, ${glsl(shine)} + ${glsl(rough)} * material.roughness * material.roughness));
  #endif${nap ? `
  radiance *= mix(1.0, ${glsl(felt.sky)}, ${nap});` : ''}
#endif${nap ? `
reflectedLight.directSpecular *= mix(1.0, ${glsl(felt.sun)}, ${nap});` : ''}
reflectedLight.directSpecular /= 1.0 + dot(reflectedLight.directSpecular, ${LUMA}) / ${glsl(CABIN_LIGHT.glint)};`;
}

export function cabinDeclare(panes: readonly Pane[], wheel: Parameters<typeof openingsGlsl>[1]): string {
  const { sun, lamp } = OPENINGS.soft, [dark, open] = CABIN_LIGHT.shaded;
  return `
uniform mat3 uCabinTurn;
uniform vec3 uCabinSky[ 3 ];
uniform vec3 uCabinGauge;
uniform vec2 uCabinFill;
varying vec3 vCabinPlace;
varying vec3 vCabinShare;
${openingsGlsl(panes, wheel)}
vec3 cabinWay(vec3 way){ return uCabinTurn * transformDirectionByInverseViewMatrix(way, viewMatrix); }
float cabinSeen(vec3 way, float soft){
  vec3 panes = cabinPanes(vCabinPlace, way, soft);
  panes.x *= cabinDash(vCabinPlace, way, soft);
  return min(dot(panes, smoothstep(vec3(${glsl(dark)}), vec3(${glsl(open)}), vCabinShare)), 1.0);
}
float cabinSun(vec3 way){
  vec3 local = cabinWay(way);
  return cabinSeen(local, ${glsl(sun)}) * cabinRim(vCabinPlace, local, ${glsl(sun)});
}
float cabinLamp(vec3 way){ return cabinSeen(cabinWay(way), ${glsl(lamp)}); }
vec3 cabinOutside(vec3 way){
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    return textureLod(envMap, envMapRotation * (way * uCabinTurn), ENVMAP_MAX_LOD).rgb * envMapIntensity;
  #else
    return vec3(0.0);
  #endif
}`;
}

export interface CabinShaderParts {
  readonly panes: readonly Pane[];
  readonly declare: string;
  readonly chunk: string;
}

export function cabinFragment(source: string, { panes, declare, chunk }: CabinShaderParts, { declare: own = '', swaps = {}, surface, nap }: Dress): string {
  let next = swap(source, '#include <envmap_physical_pars_fragment>', `#include <envmap_physical_pars_fragment>\n${declare}\n${own}`);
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
  };
}

export class CabinLight {
  readonly uniforms: CabinUniforms = blankUniforms();
  private readonly panes: readonly Pane[];
  private readonly declare: string;
  private readonly way = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  private readonly street = new THREE.Vector3();
  private lamps: readonly THREE.PointLight[] | null = null;

  constructor(panes: readonly Pane[], wheel: Parameters<typeof openingsGlsl>[1]) {
    this.panes = panes;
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
    const { fill, bounce, street, dial: { colour, strength } } = CABIN_LIGHT;
    this.uniforms.uCabinFill.value.set(lerp(fill.day, fill.night, night), lerp(bounce.day, bounce.night, night));
    this.uniforms.uCabinGauge.value.set(...colour).multiplyScalar(strength * night);
    this.street.set(...street).multiplyScalar(night);
  }

  follow(holder: THREE.Object3D, car: THREE.Object3D): void {
    const { uCabinFrom, uCabinTurn, uCabinSky } = this.uniforms, { share, reach, fade, least } = CABIN_LIGHT.lamp;
    holder.updateWorldMatrix(true, false);
    uCabinFrom.value.copy(holder.matrixWorld).invert();
    uCabinTurn.value.setFromMatrix4(uCabinFrom.value);
    this.lamps ??= streetLamps(car);
    for (const sky of uCabinSky.value) sky.copy(this.street);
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
