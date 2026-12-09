import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';

const YACHT = {
  url: 'models/scenery/coastal-yacht.glb',
  transmissionRoughness: 0.42,
  unrigged: ['mainsail_furled', 'genoa_furled'],
} as const;

interface YachtBatch {
  readonly mesh: THREE.InstancedMesh;
  readonly local: THREE.Matrix4;
}

export function coastalYachts(renderer: THREE.WebGLRenderer, group: THREE.Group, count: number) {
  const batches: YachtBatch[] = [];
  const instance = new THREE.Matrix4();
  let release: (() => void) | undefined, disposed = false;

  void import('three/examples/jsm/loaders/KTX2Loader.js').then(async ({ KTX2Loader }) => {
    if (disposed) return;
    const decoder = new KTX2Loader().detectSupport(renderer).setWorkerLimit(1);
    try {
      const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(decoder).loadAsync(YACHT.url);
      release = () => {
        const textures = new Set<THREE.Texture>(), materials = new Set<THREE.Material>(), geometries = new Set<THREE.BufferGeometry>();
        scene.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          geometries.add(node.geometry);
          const parts = Array.isArray(node.material) ? node.material : [node.material];
          for (const finish of parts) {
            materials.add(finish);
            for (const value of Object.values(finish)) if (value instanceof THREE.Texture) textures.add(value);
          }
        });
        for (const texture of textures) texture.dispose();
        for (const finish of materials) finish.dispose();
        for (const geometry of geometries) geometry.dispose();
      };
      if (disposed) {
        release();
        return;
      }
      scene.updateMatrixWorld(true);
      scene.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        for (let parent = node.parent; parent; parent = parent.parent) {
          if (YACHT.unrigged.some((name) => parent?.name === name)) return;
        }
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (const finish of materials) if (finish instanceof THREE.MeshPhysicalMaterial && finish.transmission > 0) {
          finish.transmission = 0;
          finish.roughness = Math.max(finish.roughness, YACHT.transmissionRoughness);
        }
        const mesh = new THREE.InstancedMesh(node.geometry, node.material, count);
        mesh.name = 'Offshore yacht ' + node.name;
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.layers.set(UNREFLECTED_LAYER);
        batches.push({ mesh, local: node.matrixWorld.clone() });
        group.add(mesh);
      });
    } finally {
      decoder.dispose();
    }
  }).catch((error: unknown) => {
    console.warn('Could not load the offshore yacht.', error);
  });

  return {
    reset() {
      for (const { mesh } of batches) mesh.count = 0;
    },
    add(world: THREE.Matrix4): boolean {
      for (const { mesh, local } of batches) mesh.setMatrixAt(mesh.count++, instance.multiplyMatrices(world, local));
      return batches.length > 0;
    },
    finish() {
      for (const { mesh } of batches) {
        mesh.visible = mesh.count > 0;
        if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      disposed = true;
      for (const { mesh } of batches) {
        group.remove(mesh);
        mesh.dispose();
      }
      release?.();
    },
  };
}
