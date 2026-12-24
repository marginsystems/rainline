import * as THREE from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { isDrawn, type Drawn } from './draw-alone.ts';
import { Selection } from './warm-up.ts';

const CAST_SIDE: Readonly<Record<THREE.Side, THREE.Side>> = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
const HALF = 0.5;

const wearing = (part: Drawn, material: THREE.Material): Drawn => Object.create(part, { material: { value: material } });
const materialsOf = ({ material }: Drawn): THREE.Material[] => (Array.isArray(material) ? material : [material]);
const pictureOf = (material: THREE.Material, slot: 'map' | 'alphaMap'): THREE.Texture | null => {
  const picture: unknown = Reflect.get(material, slot);
  return picture instanceof THREE.Texture ? picture : null;
};

export function partsIn(root: THREE.Object3D): Drawn[] {
  const parts: Drawn[] = [];
  root.traverse((object) => { if (isDrawn(object)) parts.push(object); });
  return parts;
}

export class LampsOf extends THREE.Scene {
  private readonly world: THREE.Object3D;

  constructor(world: THREE.Object3D) {
    super();
    this.world = world;
  }

  override traverseVisible(visit: (object: THREE.Object3D) => void): void {
    this.world.traverseVisible((object) => { if (object instanceof THREE.Light) visit(object); });
  }
}

export function createShadowTwins(): (parts: readonly Drawn[]) => Selection {
  const twins = new WeakMap<THREE.Material, THREE.MeshDepthMaterial>();
  const twinOf = (source: THREE.Material): THREE.MeshDepthMaterial => {
    const known = twins.get(source);
    if (known) return known;
    const twin = new THREE.MeshDepthMaterial();
    twins.set(source, twin);
    source.addEventListener('dispose', () => { twin.dispose(); });
    return twin;
  };
  const cast = (part: Drawn, source: THREE.Material): Drawn => {
    const depth = part.customDepthMaterial ?? twinOf(source);
    Object.assign(depth, { side: source.shadowSide ?? CAST_SIDE[source.side], map: pictureOf(source, 'map'), alphaMap: pictureOf(source, 'alphaMap'), alphaTest: source.alphaToCoverage ? HALF : source.alphaTest });
    return wearing(part, depth);
  };
  return (parts) => new Selection(parts.filter(({ castShadow }) => castShadow).flatMap((part) => materialsOf(part).map((source) => cast(part, source))));
}

export const wearingAll = (parts: readonly Drawn[], material: THREE.Material): Selection => new Selection(parts.filter((part) => part instanceof THREE.Mesh).map((part) => wearing(part, material)));

export function passMaterials(pass: object): THREE.ShaderMaterial[] {
  if (pass instanceof GTAOPass) return [pass.gtaoMaterial, pass.pdMaterial];
  const own: readonly unknown[] = Object.values(pass).flat();
  return own.filter((value): value is THREE.ShaderMaterial => value instanceof THREE.ShaderMaterial);
}

export function createSheets(): (materials: readonly THREE.Material[]) => Selection {
  const sheet = new THREE.BufferGeometry();
  sheet.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
  sheet.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
  return (materials) => new Selection(materials.map((material) => new THREE.Mesh(sheet, material)));
}
