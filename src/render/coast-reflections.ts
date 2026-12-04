import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

const COAST_PHOTO = 'hdr/autumn_road_1k.hdr';

interface ReflectiveFinish {
  readonly material: THREE.MeshStandardMaterial;
  readonly strength: number;
}

interface VehicleReflections {
  setEnvironmentLight(intensity: number): void;
  setReflectionProbe(texture: THREE.Texture | null): void;
}

let coastMap: Promise<THREE.Texture | null> | undefined;

export function loadCoastReflectionMap(): Promise<THREE.Texture | null> {
  coastMap ??= new HDRLoader().loadAsync(COAST_PHOTO).then((texture) => {
    texture.mapping = THREE.EquirectangularReflectionMapping;
    return texture;
  }).catch((error: unknown) => {
    console.warn('Could not load coastal vehicle reflections.', error);
    return null;
  });
  return coastMap;
}

export function vehicleReflections(map: Promise<THREE.Texture | null> | null, finishes: readonly ReflectiveFinish[]): VehicleReflections {
  let fallback: THREE.Texture | null = null;
  let probe: THREE.Texture | null = null;
  let sceneIntensity = 1;

  const refresh = (): void => {
    const texture = probe ?? fallback;
    const light = probe ? 1 : sceneIntensity;
    for (const { material, strength } of finishes) {
      if (material.envMap !== texture) {
        material.envMap = texture;
        material.needsUpdate = true;
      }
      material.envMapIntensity = light * strength;
    }
  };

  void map?.then((texture) => {
    fallback = texture;
    refresh();
  });
  return {
    setEnvironmentLight(intensity) {
      if (intensity === sceneIntensity) return;
      sceneIntensity = intensity;
      refresh();
    },
    setReflectionProbe(texture) {
      if (texture === probe) return;
      probe = texture;
      refresh();
    },
  };
}
