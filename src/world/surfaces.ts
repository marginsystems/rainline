import * as THREE from 'three';

export const SURFACES = {
  anisotropy: 16,
  directory: 'textures',
} as const;

export type SurfaceName = 'asphalt' | 'beach_sand' | 'concrete' | 'gravel' | 'grass' | 'bark' | 'tiles' | 'rock' | 'guardrail' | 'facade' | 'cut-rock' | 'cut-ledge';

export interface SurfaceMaps {
  readonly map: THREE.Texture;
  readonly normalMap: THREE.Texture;
  readonly roughnessMap: THREE.Texture;
}

export const surfaceUrl = (name: SurfaceName, kind: 'diff' | 'nor_gl' | 'rough'): string => `${SURFACES.directory}/${name}_${kind}.jpg`;

const loader = new THREE.TextureLoader();

interface SharedImage {
  readonly first: THREE.Texture;
  readonly others: THREE.Texture[];
}

const sharing = new Map<string, SharedImage>();

function sharedImageTexture(url: string): THREE.Texture {
  const shared = sharing.get(url);
  if (shared === undefined) {
    const others: THREE.Texture[] = [];
    const first = loader.load(url, () => {
      for (const texture of others) texture.needsUpdate = true;
    });
    sharing.set(url, { first, others });
    return first;
  }
  const texture = new THREE.Texture();
  texture.source = shared.first.source;
  if (shared.first.version > 0) texture.needsUpdate = true;
  shared.others.push(texture);
  return texture;
}

export function tiledTexture(url: string, colour: boolean, repeatU: number, repeatV: number): THREE.Texture {
  const texture = sharedImageTexture(url);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatU, repeatV);
  texture.anisotropy = SURFACES.anisotropy;
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function surfaceMaps(name: SurfaceName, repeatU: number = 1, repeatV: number = repeatU): SurfaceMaps {
  return {
    map: tiledTexture(surfaceUrl(name, 'diff'), true, repeatU, repeatV),
    normalMap: tiledTexture(surfaceUrl(name, 'nor_gl'), false, repeatU, repeatV),
    roughnessMap: tiledTexture(surfaceUrl(name, 'rough'), false, repeatU, repeatV),
  };
}
