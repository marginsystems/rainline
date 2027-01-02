import * as THREE from 'three';
import type { CraftParts } from '../../../sim/mirage/craft.ts';
import { freshFrame, type Half, type VoyageFrame, type VoyagePath } from '../../../sim/mirage/voyage-path.ts';
import type { VoyageKit } from '../../../sim/mirage/voyage.ts';
import { lerp } from '../../../sim/math.ts';
import { PROBE } from '../../render/vehicle-probe.ts';
import type { GradeLook } from '../../render/world-grade.ts';
import { skyCollection } from '../../render/sky-environment.ts';
import { plainTexture } from '../mirage/land.ts';
import { createSkyPainter, PAINTED, type Paint } from './painted-sky.ts';
import { GLOWS, type Glow, type VoyageUniforms } from './voyage-light.ts';

export interface RealmLight {
  readonly sun: THREE.Vector3;
  readonly sunColour: THREE.Color;
  sunIntensity: number;
  from: THREE.Texture | null;
  to: THREE.Texture | null;
  share: number;
  environment: number;
  readonly fog: THREE.Color;
  fogDensity: number;
  readonly background: THREE.Color;
  exposure: number;
  look: GradeLook;
  bloomCeiling: number;
  lampDay: number;
}

export interface RealmView {
  readonly v: number;
  readonly half: Half;
  readonly dt: number;
  readonly seconds: number;
  readonly speed: number;
  readonly eye: THREE.Vector3;
  readonly ahead: THREE.Vector3;
  readonly craft: THREE.Matrix4;
  readonly parts: CraftParts;
  readonly kit: VoyageKit;
}

export interface Realm {
  readonly group: THREE.Group;
  readonly light: RealmLight;
  readonly overlays?: readonly THREE.Object3D[];
  readonly shake?: number;
  update(view: RealmView): void;
  dispose(): void;
}

export interface PictureOptions {
  readonly colour?: boolean;
  readonly tiles?: boolean;
  readonly anisotropy?: number;
}

export interface RealmTools {
  readonly path: VoyagePath;
  readonly uniforms: VoyageUniforms;
  readonly light: boolean;
  picture(url: string, options?: PictureOptions): Promise<THREE.Texture>;
  environment(paint: Paint): THREE.Texture;
}

export interface OwnTools extends RealmTools {
  dispose(): void;
}

export type RealmMaker = (tools: RealmTools) => AsyncGenerator<void, Realm>;

export function createTools(renderer: THREE.WebGLRenderer, path: VoyagePath, uniforms: VoyageUniforms, light: boolean): OwnTools {
  const skies = skyCollection(renderer, light ? PAINTED.wide : undefined), painter = createSkyPainter(skies.capture);
  return {
    path, uniforms, light,
    async picture(url, { colour = false, tiles = true, anisotropy = 4 } = {}) {
      return plainTexture(url, colour, tiles, (texture) => { texture.anisotropy = light ? 1 : anisotropy; });
    },
    environment: painter.paint,
    dispose() {
      skies.dispose();
      painter.dispose();
    },
  };
}

export function mirrored<Part extends THREE.Object3D>(part: Part): Part {
  part.traverse((child) => { child.layers.enable(PROBE.layer); });
  return part;
}

export interface Basis {
  readonly point: THREE.Vector3;
  readonly left: THREE.Vector3;
  readonly up: THREE.Vector3;
  readonly forward: THREE.Vector3;
}

export const freshBasis = (): Basis => ({ point: new THREE.Vector3(), left: new THREE.Vector3(), up: new THREE.Vector3(), forward: new THREE.Vector3() });

const read: VoyageFrame = freshFrame();

export function basisAt(path: VoyagePath, v: number, half: Half, into: Basis): Basis {
  path.frame(v, half, read);
  into.point.fromArray(read.point);
  into.left.fromArray(read.left);
  into.up.fromArray(read.up);
  into.forward.fromArray(read.forward);
  return into;
}

export const besidePath = ({ point, left, up, forward }: Basis, across: number, high: number, along: number, into: THREE.Vector3): THREE.Vector3 =>
  into.copy(point).addScaledVector(left, across).addScaledVector(up, high).addScaledVector(forward, along);

export type RingRadius = (v: number, angle: number) => number;

export interface TubeOptions {
  readonly half: Half;
  readonly from: number;
  readonly to: number;
  readonly step: number;
  readonly around: number;
  readonly radius: RingRadius;
  readonly inside?: boolean;
}

export function tubeAlong(path: VoyagePath, { half, from, to, step, around, radius, inside = true }: TubeOptions): THREE.BufferGeometry {
  const rings = Math.max(1, Math.round((to - from) / step)), wide = around + 1, places = new Float32Array((rings + 1) * wide * 3), uvs = new Float32Array((rings + 1) * wide * 2), index: number[] = [];
  const basis = freshBasis(), spot = new THREE.Vector3();
  for (let ring = 0; ring <= rings; ring++) {
    const v = lerp(from, to, ring / rings);
    basisAt(path, v, half, basis);
    for (let i = 0; i <= around; i++) {
      const angle = i / around * Math.PI * 2, reach = radius(v, i === around ? 0 : angle), slot = ring * wide + i;
      besidePath(basis, Math.cos(angle) * reach, Math.sin(angle) * reach, 0, spot).toArray(places, slot * 3);
      uvs.set([i / around, v], slot * 2);
      if (ring === rings || i === around) continue;
      const a = slot, b = slot + 1, c = slot + wide, d = c + 1;
      if (inside) index.push(a, b, c, b, d, c);
      else index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return closeSeam(geometry, rings, wide);
}

function closeSeam(geometry: THREE.BufferGeometry, rings: number, wide: number): THREE.BufferGeometry {
  const normals = geometry.getAttribute('normal'), sum = new THREE.Vector3(), other = new THREE.Vector3();
  for (let ring = 0; ring <= rings; ring++) {
    const a = ring * wide, b = a + wide - 1;
    sum.fromBufferAttribute(normals, a).add(other.fromBufferAttribute(normals, b)).normalize();
    normals.setXYZ(a, sum.x, sum.y, sum.z);
    normals.setXYZ(b, sum.x, sum.y, sum.z);
  }
  return geometry;
}

export function showGlows({ uGlowAt, uGlowColour }: VoyageUniforms, glows: readonly Glow[], eye: THREE.Vector3): void {
  const near = [...glows].sort((a, b) => a.at.distanceTo(eye) - a.reach - (b.at.distanceTo(eye) - b.reach));
  for (let i = 0; i < GLOWS; i++) {
    const glow = near[i], at = uGlowAt.value[i], colour = uGlowColour.value[i];
    if (!at || !colour) continue;
    if (glow) at.set(glow.at.x, glow.at.y, glow.at.z, glow.reach);
    colour.set(glow?.colour.r ?? 0, glow?.colour.g ?? 0, glow?.colour.b ?? 0);
  }
}

export const freshLight = (look: GradeLook): RealmLight => ({
  sun: new THREE.Vector3(0, 1, 0), sunColour: new THREE.Color(1, 1, 1), sunIntensity: 0, from: null, to: null, share: 0, environment: 1,
  fog: new THREE.Color(0, 0, 0), fogDensity: 0, background: new THREE.Color(0, 0, 0), exposure: 1, look, bloomCeiling: 2, lampDay: 0,
});

export function disposeGroup(group: THREE.Object3D, extra: readonly THREE.Texture[] = []): void {
  const textures = new Set(extra);
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat()) {
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
      if (material instanceof THREE.ShaderMaterial) {
        for (const { value } of Object.values(material.uniforms)) if (value instanceof THREE.Texture) textures.add(value);
      }
      material.dispose();
    }
  });
  for (const texture of textures) texture.dispose();
}
