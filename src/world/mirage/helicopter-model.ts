import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { loadModel } from '../../render/models.ts';
import { finish, type MirageUniforms } from './finish.ts';

export const HELICOPTER_MODEL = {
  url: 'models/helicopter.glb',
  sharp: 8,
  lenses: [0.5, 1.4],
  glass: { shine: 2.4, leastAlpha: 0.1 },
  drawnByBlur: ['Blades', 'Fan'],
  dayAir: { colour: 0.92, haze: 0.06 },
} as const;

export interface HelicopterBody {
  readonly hull: THREE.Object3D;
  readonly rotor: THREE.Object3D;
  readonly fan: THREE.Object3D;
  readonly camera: THREE.Object3D;
  readonly lamp: THREE.Object3D;
  readonly glowBelow: THREE.Color;
  setNight(night: number): void;
}

const LIT_FROM_BELOW = 'totalEmissiveRadiance += diffuseColor.rgb * uGlowBelow * (0.5 - 0.5 * transformNormalByInverseViewMatrix(normal, viewMatrix).y) * texelRoughness.r;';

const OPEN_COAT = `#if defined( USE_CLEARCOAT ) && defined( RE_IndirectSpecular )
  clearcoatRadiance *= uOutdoor;
#endif
#include <lights_fragment_end>`;

const DAY_AIR = `outgoingLight = mix(mix(vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))), outgoingLight, ${HELICOPTER_MODEL.dayAir.colour.toFixed(2)}), outgoingLight, uTurn);
#ifdef USE_FOG
  outgoingLight = mix(outgoingLight, fogColor, ${HELICOPTER_MODEL.dayAir.haze.toFixed(2)} * (1.0 - uTurn));
#endif`;

const MIRRORING = `float glassEdge = pow(max(1.0 - abs(dot(geometryNormal, geometryViewDir)), 0.0), 5.0);
diffuseColor.a = mix(diffuseColor.a, 1.0, glassEdge);
outgoingLight = totalDiffuse + (reflectedLight.directSpecular + reflectedLight.indirectSpecular * ${HELICOPTER_MODEL.glass.shine.toFixed(2)}) / max(diffuseColor.a, ${HELICOPTER_MODEL.glass.leastAlpha.toFixed(2)}) + totalEmissiveRadiance;
${DAY_AIR}
#include <opaque_fragment>`;

function amend(material: THREE.MeshStandardMaterial, key: string, place: string, code: string): THREE.MeshStandardMaterial {
  const before = material.onBeforeCompile, program = `${material.customProgramCacheKey()}-${key}`;
  material.customProgramCacheKey = () => program;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(place, code);
  };
  return material;
}

export async function loadHelicopter(): Promise<THREE.Object3D> {
  const { scene } = await loadModel(HELICOPTER_MODEL.url);
  return scene;
}

export function dressHelicopter(model: THREE.Object3D, shared: MirageUniforms): HelicopterBody {
  const hull = model.clone(true), glow = { value: new THREE.Color(0, 0, 0) }, worn = new Map<string, THREE.MeshStandardMaterial>(), lenses: THREE.MeshStandardMaterial[] = [];
  const part = (name: string): THREE.Object3D => {
    const found = hull.getObjectByName(name);
    if (!found) throw new Error(`The helicopter has no part ${name}`);
    return found;
  };
  const wear = (loaded: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    const known = worn.get(loaded.name);
    if (known) return known;
    const { name } = loaded, material = loaded.clone();
    for (const picture of [material.map, material.normalMap, material.roughnessMap]) if (picture) picture.anisotropy = HELICOPTER_MODEL.sharp;
    if (name === 'Glass') amend(finish(material, shared, name, {}), 'glass', '#include <opaque_fragment>', MIRRORING);
    else amend(finish(material, shared, name, { declare: 'uniform vec3 uGlowBelow;', normal: LIT_FROM_BELOW, shown: DAY_AIR, uniforms: { uGlowBelow: glow } }), 'coat', '#include <lights_fragment_end>', OPEN_COAT);
    if (name === 'Lit') lenses.push(material);
    worn.set(name, material);
    return material;
  };
  hull.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    object.material = wear(object.material);
    object.castShadow = object.receiveShadow = object.material.name !== 'Glass';
  });
  for (const name of HELICOPTER_MODEL.drawnByBlur) part(name).visible = false;
  return {
    hull, rotor: part('Rotor'), fan: part('TailRotor'), camera: part('Camera'), lamp: part('Lamp'), glowBelow: glow.value,
    setNight(night) {
      for (const lens of lenses) lens.emissiveIntensity = lerp(...HELICOPTER_MODEL.lenses, night);
    },
  };
}
