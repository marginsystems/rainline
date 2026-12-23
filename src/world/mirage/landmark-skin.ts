import * as THREE from 'three';
import { loadModel } from '../../render/models.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { finish, SLIM, type MirageUniforms } from './finish.ts';
import { plainTexture } from './land.ts';

export const LANDMARK_SKIN = {
  folder: 'mirage/landmarks',
  pictures: { base: true, surface: false, night: true },
  nightRange: 2.5,
  barRange: 4,
  duskShade: 0.45,
} as const;

export type LandmarkPicture = keyof typeof LANDMARK_SKIN.pictures;

export interface LandmarkModel {
  readonly root: THREE.Object3D;
  readonly pictures: Readonly<Partial<Record<LandmarkPicture, THREE.Texture>>>;
}

export interface SunShade {
  readonly name: string;
  readonly declare: string;
  readonly share: string;
  readonly uniforms: Readonly<Record<string, THREE.IUniform>>;
}

export interface LandmarkSkin {
  readonly name: string;
  readonly bars?: boolean;
  readonly hangs?: boolean;
  readonly shown?: THREE.IUniform<number>;
  readonly shade?: SunShade;
}

export async function loadLandmark(name: string, wanted: readonly LandmarkPicture[]): Promise<LandmarkModel> {
  const { folder, pictures } = LANDMARK_SKIN;
  const [{ scene }, ...found] = await Promise.all([loadModel(`${folder}/${name}.glb`), ...wanted.map(async (kind) => [kind, await plainTexture(`${folder}/${name}-${kind}.webp`, pictures[kind], false)] as const)]);
  return { root: scene, pictures: Object.fromEntries(found) };
}

export function shapeOf({ root }: LandmarkModel, name: string): THREE.BufferGeometry {
  const found = root.getObjectByName(name);
  if (!(found instanceof THREE.Mesh)) throw new Error(`The landmark has no part ${name}`);
  return found.geometry as THREE.BufferGeometry;
}

const float = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

const HANG = 'transformed.y -= _axis.w * aDrop;\nvMirage.y -= _axis.w * aDrop;';

const BARS = `vLight = _light;
float barHalf = max(length(_axis.xyz), 0.0001), barAway = max(-(viewMatrix * vec4(vMirage, 1.0)).z, 0.0);
float barGrow = max(1.0, ${float(SLIM.pixels)} * barAway / (max(projectionMatrix[1][1] * uTall, 0.001) * barHalf));
transformed += _axis.xyz * (barGrow - 1.0);
vCover = 1.0 / barGrow;`;

function vertexOf({ bars, hangs }: LandmarkSkin): { readonly declare: string; readonly body: string } {
  return {
    declare: [bars || hangs ? 'attribute vec4 _axis;' : '', bars ? 'attribute vec4 _light; varying vec4 vLight; varying float vCover; uniform float uTall;' : '', hangs ? 'attribute float aDrop;' : ''].filter(Boolean).join('\n'),
    body: [hangs ? HANG : '', bars ? BARS : ''].filter(Boolean).join('\n'),
  };
}

function fragmentOf({ bars, shown }: LandmarkSkin, dark: boolean): string {
  return [
    shown ? 'if (shardHash(floor(gl_FragCoord.xy) * 0.618 + 3.1) >= uShown) discard;' : '',
    dark ? `totalEmissiveRadiance += emissive * emissiveColor.rgb * (${bars ? `vLight.rgb * vLight.rgb * ${float(LANDMARK_SKIN.barRange)} * ` : ''}uTurn - 1.0);` : '',
    DAY_FILL_GLSL,
    bars ? 'diffuseColor.a *= vCover;' : '',
  ].filter(Boolean).join('\n');
}

export function sunGlsl({ bars, shade }: LandmarkSkin): string {
  return `#include <aomap_fragment>
float landmarkSun = mix(${bars ? '1.0' : `mix(texelRoughness.b, 1.0, uDusk * ${float(LANDMARK_SKIN.duskShade)})`}, 1.0, uTurn)${shade ? ` * mix(${shade.share}, 1.0, uTurn)` : ''};
reflectedLight.directDiffuse *= landmarkSun;
reflectedLight.directSpecular *= landmarkSun;
${bars ? 'reflectedLight.indirectDiffuse *= vLight.a;\nreflectedLight.indirectSpecular *= vLight.a;' : ''}`;
}

export function landmarkSkin({ pictures }: LandmarkModel, shared: MirageUniforms, skin: LandmarkSkin): THREE.MeshStandardMaterial {
  const { bars = false, shown, shade } = skin, base = pictures.base ?? null, surface = pictures.surface ?? null, night = pictures.night ?? null;
  const material = finish(new THREE.MeshStandardMaterial({
    map: base, roughnessMap: surface, roughness: 1, metalness: 0, transparent: bars, aoMap: bars ? null : surface,
    ...(night ? { emissiveMap: night, emissive: 0xffffff, emissiveIntensity: LANDMARK_SKIN.nightRange } : {}),
  }), shared, skin.name, {
    probes: true,
    open: 1,
    vertex: vertexOf(skin),
    declare: [bars ? 'varying vec4 vLight; varying float vCover;' : '', shown ? 'uniform float uShown;' : '', shade?.declare ?? ''].filter(Boolean).join('\n'),
    uniforms: { ...(shown ? { uShown: shown } : {}), ...shade?.uniforms },
    fragment: fragmentOf(skin, night !== null),
  });
  const before = material.onBeforeCompile, program = `${material.customProgramCacheKey()}-landmark-${shade?.name ?? 'open'}`;
  material.customProgramCacheKey = () => program;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', sunGlsl(skin));
  };
  return material;
}
