import * as THREE from 'three';
import { createSharpener, mipBlur, type Sharpener } from './sharpen.ts';
import { fetchFile, isEarly } from './early-files.ts';
import type { Rest } from './gpu-rest.ts';
import { rightSize } from './small-pictures.ts';

export const PICTURES = { atOnce: 3 } as const;

export type Unpack = (packed: Blob, flipped: boolean) => Promise<ImageBitmap>;
export type Send = (texture: THREE.Texture) => void;

export interface PictureDesk {
  send(packed: Blob, texture: THREE.Texture, others?: readonly THREE.Texture[], held?: unknown): Promise<void>;
  settled(): Promise<void>;
}

export interface Places {
  take(late: boolean): Promise<void>;
  free(): void;
}

export interface Picture {
  readonly loaded: Promise<void>;
  readonly sent: Promise<void>;
}

export const unpacksAside = (agent: string): boolean => /\bChrome\/\d/.test(agent);

export function handOver(textures: readonly THREE.Texture[], upload: Send, clear?: Send): void {
  if (clear) for (const each of textures) clear(each);
  for (const each of textures) upload(each);
}

export function createPlaces(): Places {
  const first: (() => void)[] = [], after: (() => void)[] = [];
  let busy = 0;
  return {
    take(late) {
      if (busy < PICTURES.atOnce) { busy++; return Promise.resolve(); }
      return new Promise<void>((resolve) => (late ? after : first).push(resolve));
    },
    free() {
      const next = first.shift() ?? after.shift();
      if (next) next();
      else busy--;
    },
  };
}

export function createPictureDesk(unpack: Unpack, upload: Send, places: Places = createPlaces(), clear?: Send, rest?: Rest): PictureDesk {
  const open = new Set<Promise<void>>();
  const deliver = async (packed: Blob, texture: THREE.Texture, others: readonly THREE.Texture[], held?: unknown): Promise<void> => {
    await places.take(held !== undefined);
    const { source } = texture;
    try {
      const bitmap = await unpack(packed, texture.flipY), image: unknown = held ?? source.data;
      try {
        source.data = bitmap;
        handOver([texture, ...others], upload, clear);
      } finally {
        source.data = image;
        bitmap.close();
      }
      await rest?.();
    } catch (error) {
      console.warn('A picture is unpacked while drawing instead of ahead of it.', error);
      if (held === undefined) return;
      source.data = held;
      handOver([texture, ...others], upload, clear);
    } finally {
      places.free();
    }
  };
  return {
    send(packed, texture, others = [], held) {
      const sending: Promise<void> = deliver(packed, texture, others, held).finally(() => { open.delete(sending); });
      open.add(sending);
      return sending;
    },
    async settled() { while (open.size > 0) await Promise.all(open); },
  };
}

const images = new THREE.ImageLoader();
let desk: PictureDesk | null = null, lateDesk: PictureDesk | null = null;

const takeOff: Send = (texture) => {
  texture.dispose();
  texture.needsUpdate = true;
};

let arrive: Send = () => undefined;

const unpackAside: Unpack = (packed, flipped) => createImageBitmap(packed, { imageOrientation: flipped ? 'flipY' : 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

export function openPictureDesk(renderer: Pick<THREE.WebGLRenderer, 'initTexture' | 'getContext' | 'properties' | 'state'>, onScreen: () => boolean, rest: Rest): Sharpener {
  const sharpener = createSharpener(mipBlur(renderer));
  arrive = (texture) => {
    renderer.initTexture(texture);
    if (onScreen()) sharpener.begin(texture, Math.max(texture.width, texture.height));
  };
  if (unpacksAside(navigator.userAgent)) {
    const places = createPlaces();
    desk = createPictureDesk(unpackAside, (texture) => renderer.initTexture(texture), places, undefined, rest);
    lateDesk = createPictureDesk(unpackAside, arrive, places, takeOff, rest);
  }
  return sharpener;
}

export async function picturesSettled(): Promise<void> { await Promise.all([desk?.settled(), lateDesk?.settled()]); }

async function fetchPacked(url: string): Promise<Blob> {
  const answer = await fetchFile(url);
  if (!answer.ok) throw new Error(`Could not load ${url}: ${answer.status}`);
  return answer.blob();
}

async function imageOf(packed: Blob): Promise<HTMLImageElement> {
  const address = URL.createObjectURL(packed);
  try { return await images.loadAsync(address); } finally { URL.revokeObjectURL(address); }
}

export function fillTexture(texture: THREE.Texture, url: string, others: readonly THREE.Texture[] = []): Picture {
  const file = rightSize(url), packed = desk || isEarly(file) ? fetchPacked(file) : null;
  const loaded = (packed ? packed.then(imageOf) : images.loadAsync(file)).then((image) => {
    texture.source.data = image;
    for (const each of [texture, ...others]) each.needsUpdate = true;
  });
  const sent = loaded.then(async () => { if (packed) await desk?.send(await packed, texture, others); }, () => undefined);
  return { loaded, sent };
}

async function replace(texture: THREE.Texture, url: string, others: readonly THREE.Texture[]): Promise<void> {
  const file = rightSize(url);
  if (lateDesk) {
    const packed = await fetchPacked(file);
    await lateDesk.send(packed, texture, others, await imageOf(packed));
    return;
  }
  texture.source.data = isEarly(file) ? await imageOf(await fetchPacked(file)) : await images.loadAsync(file);
  handOver([texture, ...others], arrive, takeOff);
}

export function fillLater(texture: THREE.Texture, url: string, tone: number, others: readonly THREE.Texture[] = []): void {
  if (typeof ImageData !== 'undefined') {
    texture.source.data = new ImageData(Uint8ClampedArray.of(tone >> 16 & 255, tone >> 8 & 255, tone & 255, 255), 1, 1);
    texture.needsUpdate = true;
  }
  void replace(texture, url, others).catch((error: unknown) => console.warn(`Could not load ${url}.`, error));
}
