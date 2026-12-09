import * as THREE from 'three';

export const SKY_PHOTO = {
  overcast: 'hdr/malibu-overcast-sky.webp',
  clear: 'hdr/malibu-clear-sky.webp',
  night: 'hdr/malibu-night-sky-4k.webp',
  encodeGain: 32,
  encodeStops: 19,
  nightExposure: 0.032,
  overcastNightPhotoShare: 0.42,
  cloudFade: [0.5, 0.93],
} as const;

export async function loadVisibleSkyPhoto(url: string): Promise<THREE.Texture | null> {
  try {
    const texture = await new THREE.TextureLoader().loadAsync(url);
    texture.flipY = true;
    texture.wrapS = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    return texture;
  } catch (error) {
    console.warn(`Could not load the photographed backdrop ${url}.`, error);
    return null;
  }
}
