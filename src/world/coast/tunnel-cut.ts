import * as THREE from 'three';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { surfaceMaps, surfaceUrl, tiledTexture } from '../surfaces.ts';

const CUT = {
  model: 'models/coast-tunnel-cut.glb',
  stone: 0xcfd6d4,
  ledge: 0xe6e9df,
  meadow: 0x879479,
  vault: 0xa8aba8,
  rim: 0xd8d8cd,
  steel: 0x555e61,
  lamp: [1.5, 1.33, 1.06],
} as const;

export async function loadTunnelCut(): Promise<THREE.Group> {
  const { scene } = await new GLTFLoader().loadAsync(CUT.model);
  const concrete = surfaceMaps('concrete');
  const fir = (index: number): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({
    map: tiledTexture(`textures/coast-fir-${index}.webp`, true, 1, 1),
    color: 0xbac9b6, roughness: 1, alphaTest: 0.29, alphaToCoverage: true, side: THREE.DoubleSide,
  });
  const materials: Record<string, THREE.Material> = {
    HeadlandSlope: new THREE.MeshStandardMaterial({ ...surfaceMaps('cut-rock'), color: CUT.stone, side: THREE.DoubleSide }),
    ExposedLedges: new THREE.MeshStandardMaterial({ ...surfaceMaps('cut-ledge'), color: CUT.ledge, side: THREE.DoubleSide }),
    RidgeMeadow: new THREE.MeshStandardMaterial({ map: tiledTexture(surfaceUrl('grass', 'diff'), true, 1, 1), normalMap: tiledTexture(surfaceUrl('grass', 'nor_gl'), false, 1, 1), color: CUT.meadow, side: THREE.DoubleSide }),
    ArchRim: new THREE.MeshStandardMaterial({ ...concrete, color: CUT.rim, side: THREE.DoubleSide }),
    RidgeFir0: fir(0),
    RidgeFir1: fir(1),
    Vault: new THREE.MeshStandardMaterial({ ...concrete, color: CUT.vault, side: THREE.DoubleSide }),
    WeatheredSteel: new THREE.MeshStandardMaterial({ color: CUT.steel, metalness: 0.55, roughness: 0.76 }),
    PracticalLamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(...CUT.lamp) }),
  };
  scene.updateMatrixWorld(true);
  const result = new THREE.Group();
  scene.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const material = materials[part.name];
    if (!material) throw new Error(`Unexpected tunnel mesh ${part.name}`);
    const geometry = part.geometry.applyMatrix4(part.matrixWorld);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = part.name;
    if (material.alphaTest > 0) mesh.layers.set(UNREFLECTED_LAYER);
    mesh.castShadow = mesh.receiveShadow = material instanceof THREE.MeshStandardMaterial;
    result.add(mesh);
  });
  return result;
}
