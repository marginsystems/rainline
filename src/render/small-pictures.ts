export const SMALL = {
  folder: 'small/',
  pictures: /^(mirage\/(?!first\/).+\.webp|cabin\/.+\.webp|textures\/(field_soil|hill_grass|grass|sidewalk)_(diff|nor_gl)\.(jpg|webp)|hdr\/malibu-clear-sky\.webp)$/,
  models: /^models\/(strada|helicopter|traffic\/[^/]+)\.glb$/,
  pixelRatio: 2,
  shadowMapSize: 2048,
  startLevel: 1,
} as const;

export interface Device {
  readonly touch: boolean;
}

export const NO_DEVICE: Device = { touch: false };

export const readDevice = (win: Pick<Window, 'matchMedia'>): Device => ({ touch: win.matchMedia('(pointer: coarse)').matches });

let device: Device | null = null;

export function ownDevice(): Device {
  device ??= typeof window === 'undefined' ? NO_DEVICE : readDevice(window);
  return device;
}

export const holdsLess = ({ touch }: Device): boolean => touch;

export const hasSmall = (url: string): boolean => SMALL.pictures.test(url) || SMALL.models.test(url);

export const rightSize = (url: string, on: Device = ownDevice()): string => (holdsLess(on) && hasSmall(url) ? SMALL.folder + url : url);
