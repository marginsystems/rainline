import * as THREE from 'three';
import { fillTexture } from '../render/pictures.ts';

export const PUFF_SHEETS = { light: 'mirage/launch/puff-light.webp', shade: 'mirage/launch/puff-shade.webp', anisotropy: 8 } as const;

export interface PuffSheets {
  readonly light: THREE.Texture;
  readonly shade: THREE.Texture;
  load(): Promise<void>;
}

const sheet = (): THREE.Texture => {
  const texture = new THREE.Texture();
  texture.flipY = false;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = PUFF_SHEETS.anisotropy;
  return texture;
};

export function createPuffSheets(fill: typeof fillTexture = fillTexture): PuffSheets {
  const light = sheet(), shade = sheet();
  let coming: Promise<void> | null = null;
  const bring = async (): Promise<void> => {
    const pictures = [fill(light, PUFF_SHEETS.light), fill(shade, PUFF_SHEETS.shade)];
    await Promise.all(pictures.map(({ loaded }) => loaded));
    await Promise.all(pictures.map(({ sent }) => sent));
  };
  return {
    light, shade,
    load() {
      coming ??= bring();
      return coming;
    },
  };
}

let shared: PuffSheets | null = null;

export function puffSheets(): PuffSheets {
  shared ??= createPuffSheets();
  return shared;
}
