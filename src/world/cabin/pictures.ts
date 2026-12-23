import * as THREE from 'three';
import { fillTexture } from '../../render/pictures.ts';

export const CABIN_PICTURES = { folder: 'cabin/', anisotropy: 8, names: ['sheet-normal', 'sheet-surface', 'glove-colour', 'glove-normal', 'glove-orm'], coloured: 'glove-colour' } as const;

export type CabinPictureName = (typeof CABIN_PICTURES.names)[number];

export interface CabinPictures {
  readonly of: Readonly<Record<CabinPictureName, THREE.Texture>>;
  readonly loaded: Promise<void>;
}

export const cabinPicture = (name: CabinPictureName): string => `${CABIN_PICTURES.folder}${name}.webp`;

function blank(name: CabinPictureName): THREE.Texture {
  const texture = new THREE.Texture();
  texture.name = name;
  texture.flipY = false;
  texture.wrapS = texture.wrapT = name.startsWith('glove') ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = CABIN_PICTURES.anisotropy;
  texture.colorSpace = name === CABIN_PICTURES.coloured ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return texture;
}

export function cabinPictures(fill: typeof fillTexture = fillTexture): CabinPictures {
  const of: Record<CabinPictureName, THREE.Texture> = { 'sheet-normal': blank('sheet-normal'), 'sheet-surface': blank('sheet-surface'), 'glove-colour': blank('glove-colour'), 'glove-normal': blank('glove-normal'), 'glove-orm': blank('glove-orm') };
  const loaded = Promise.all(CABIN_PICTURES.names.map((name) => fill(of[name], cabinPicture(name)).loaded)).then(() => undefined);
  return { of, loaded };
}
