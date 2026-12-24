import * as THREE from 'three';
import { fillTexture } from '../render/pictures.ts';

export const PUFF_SHEETS = {
  pictures: { light: 'mirage/launch/puff-light.webp', shade: 'mirage/launch/puff-shade.webp', softLight: 'mirage/launch/soft-light.webp', softShade: 'mirage/launch/soft-shade.webp' },
  anisotropy: 8,
} as const;

export interface PuffSheets {
  readonly light: THREE.Texture;
  readonly shade: THREE.Texture;
  readonly softLight: THREE.Texture;
  readonly softShade: THREE.Texture;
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
  const { pictures } = PUFF_SHEETS, sheets = { light: sheet(), shade: sheet(), softLight: sheet(), softShade: sheet() };
  let coming: Promise<void> | null = null;
  const bring = async (): Promise<void> => {
    const filled = [fill(sheets.light, pictures.light), fill(sheets.shade, pictures.shade), fill(sheets.softLight, pictures.softLight), fill(sheets.softShade, pictures.softShade)];
    await Promise.all(filled.map(({ loaded }) => loaded));
    await Promise.all(filled.map(({ sent }) => sent));
  };
  return {
    ...sheets,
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
