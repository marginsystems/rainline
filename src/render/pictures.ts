import * as THREE from 'three';
import { createSharpener, mipBlur, type Sharpener } from './sharpen.ts';
import { fetchFile, isEarly } from './early-files.ts';
import type { Rest } from './gpu-rest.ts';
import { rightSize } from './small-pictures.ts';

export const PICTURES = { atOnce: 3, batchRest: 8 } as const;

export type Unpack = (packed: Blob, flipped: boolean) => Promise<ImageBitmap>;
export type Send = (texture: THREE.Texture) => void;
export type Fallback = () => Promise<unknown>;

export interface PictureDesk {
  send(packed: Blob, texture: THREE.Texture, others?: readonly THREE.Texture[], fallback?: Fallback): Promise<void>;
  settled(): Promise<void>;
}

export interface Places {
  take(late: boolean): Promise<void>;
  free(): void;
}

export interface BatchedRest {
  step(): Promise<void>;
  flush(): Promise<void>;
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

export function createRestBatch(rest: Rest, live: () => boolean, every: number = PICTURES.batchRest): BatchedRest {
  let pending = 0;
  return {
    async step() {
      if (live()) {
        pending = 0;
        await rest();
        return;
      }
      if (++pending >= every) {
        pending = 0;
        await rest();
      }
    },
    async flush() {
      if (pending === 0) return;
      pending = 0;
      await rest();
    },
  };
}

export function createPictureDesk(unpack: Unpack, upload: Send, places: Places = createPlaces(), clear?: Send, rest?: Rest, late: boolean = clear !== undefined): PictureDesk {
  const open = new Set<Promise<void>>();
  const deliver = async (packed: Blob, texture: THREE.Texture, others: readonly THREE.Texture[], fallback?: Fallback): Promise<void> => {
    await places.take(late);
    const { source } = texture, before: unknown = source.data;
    try {
      let uploaded = false;
      try {
        const bitmap = await unpack(packed, texture.flipY);
        try {
          source.data = bitmap;
          if (!clear) for (const each of [texture, ...others]) if (each.version === 0) each.needsUpdate = true;
          handOver([texture, ...others], upload, clear);
          uploaded = true;
        } finally {
          source.data = uploaded ? { width: bitmap.width, height: bitmap.height } : before;
          bitmap.close();
        }
      } catch (error) {
        console.warn('A picture is unpacked while drawing instead of ahead of it.', error);
        if (!fallback) return;
        const image = await fallback();
        source.data = image;
        if (clear) handOver([texture, ...others], upload, clear);
        else for (const each of [texture, ...others]) each.needsUpdate = true;
      }
      if (uploaded) await rest?.();
    } finally {
      places.free();
    }
  };
  return {
    send(packed, texture, others = [], fallback) {
      const sending = deliver(packed, texture, others, fallback);
      const done = sending.catch(() => undefined).finally(() => { open.delete(done); });
      open.add(done);
      return sending;
    },
    async settled() { while (open.size > 0) await Promise.all(open); },
  };
}

const images = new THREE.ImageLoader();
let desk: PictureDesk | null = null, lateDesk: PictureDesk | null = null, restBatch: BatchedRest | null = null;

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
    const places = createPlaces(), batch = createRestBatch(rest, onScreen);
    restBatch = batch;
    desk = createPictureDesk(unpackAside, (texture) => renderer.initTexture(texture), places, undefined, batch.step, false);
    lateDesk = createPictureDesk(unpackAside, arrive, places, takeOff, batch.step, true);
  }
  return sharpener;
}

export async function picturesSettled(): Promise<void> {
  await Promise.all([desk?.settled(), lateDesk?.settled()]);
  await restBatch?.flush();
}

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
  const file = rightSize(url), active = desk;
  if (active) {
    const loaded = fetchPacked(file).then((packed) => active.send(packed, texture, others, () => imageOf(packed)));
    return { loaded, sent: loaded.catch(() => undefined) };
  }
  const packed = isEarly(file) ? fetchPacked(file) : null;
  const loaded = (packed ? packed.then(imageOf) : images.loadAsync(file)).then((image) => {
    texture.source.data = image;
    for (const each of [texture, ...others]) each.needsUpdate = true;
  });
  return { loaded, sent: loaded.catch(() => undefined) };
}

async function replace(texture: THREE.Texture, url: string, others: readonly THREE.Texture[]): Promise<void> {
  const file = rightSize(url);
  if (lateDesk) {
    const packed = await fetchPacked(file);
    await lateDesk.send(packed, texture, others, () => imageOf(packed));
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
