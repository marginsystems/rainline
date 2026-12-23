export const SMALL = {
  folder: 'small/',
  pictures: /^(mirage\/(?!first\/).+\.webp|textures\/(field_soil|hill_grass|grass|sidewalk)_(diff|nor_gl)\.(jpg|webp)|hdr\/malibu-clear-sky\.webp)$/,
  models: /^models\/(strada|traffic\/[^/]+)\.glb$/,
  memoryGigabytes: 4,
  pixelRatio: 2,
  startLevel: 1,
} as const;

export interface Device {
  readonly touch: boolean;
  readonly memoryGigabytes: number;
}

export const NO_DEVICE: Device = { touch: false, memoryGigabytes: Infinity };

export function readDevice(win: Pick<Window, 'matchMedia'> & { readonly navigator: object }): Device {
  const { navigator } = win, memory: unknown = 'deviceMemory' in navigator ? navigator.deviceMemory : Infinity;
  return { touch: win.matchMedia('(pointer: coarse)').matches, memoryGigabytes: typeof memory === 'number' ? memory : Infinity };
}

let device: Device | null = null;

export function ownDevice(): Device {
  device ??= typeof window === 'undefined' ? NO_DEVICE : readDevice(window);
  return device;
}

export const holdsLess = ({ touch, memoryGigabytes }: Device): boolean => touch || memoryGigabytes <= SMALL.memoryGigabytes;

export const hasSmall = (url: string): boolean => SMALL.pictures.test(url) || SMALL.models.test(url);

export const rightSize = (url: string, on: Device = ownDevice()): string => (holdsLess(on) && hasSmall(url) ? SMALL.folder + url : url);
