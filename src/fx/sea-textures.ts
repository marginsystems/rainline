import * as THREE from 'three';
import { fillTexture } from '../render/pictures.ts';

export const SEA_TEXTURES = {
  pictures: { foam: 'textures/sea-foam.webp', spray: 'textures/sea-spray.webp' },
  anisotropy: 8,
} as const;

export interface SeaTextures {
  readonly foam: THREE.Texture;
  readonly spray: THREE.Texture;
  load(): Promise<void>;
}

const tile = (): THREE.Texture => {
  const texture = new THREE.Texture();
  texture.flipY = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = SEA_TEXTURES.anisotropy;
  return texture;
};

export function createSeaTextures(fill: typeof fillTexture = fillTexture): SeaTextures {
  const { pictures } = SEA_TEXTURES, foam = tile(), spray = tile();
  let coming: Promise<void> | null = null;
  const bring = async (): Promise<void> => {
    const filled = [fill(foam, pictures.foam), fill(spray, pictures.spray)];
    await Promise.all(filled.map(({ loaded }) => loaded));
    await Promise.all(filled.map(({ sent }) => sent));
  };
  return {
    foam, spray,
    load() {
      coming ??= bring();
      return coming;
    },
  };
}

let shared: SeaTextures | null = null;

export function seaTextures(): SeaTextures {
  shared ??= createSeaTextures();
  return shared;
}
