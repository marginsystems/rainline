import * as THREE from 'three';
import { rightSize } from './small-pictures.ts';

export const PICTURES = { atOnce: 3 } as const;

export type Unpack = (packed: Blob, flipped: boolean) => Promise<ImageBitmap>;
export type Send = (texture: THREE.Texture) => void;

export interface PictureDesk {
  send(packed: Blob, texture: THREE.Texture, others?: readonly THREE.Texture[]): Promise<void>;
  settled(): Promise<void>;
}

export interface Picture {
  readonly loaded: Promise<void>;
  readonly sent: Promise<void>;
}

export const unpacksAside = (agent: string): boolean => /\bChrome\/\d/.test(agent);

export function createPictureDesk(unpack: Unpack, upload: Send): PictureDesk {
  const waiting: (() => void)[] = [], open = new Set<Promise<void>>();
  let busy = 0;
  const turn = (): Promise<void> => {
    if (busy < PICTURES.atOnce) { busy++; return Promise.resolve(); }
    return new Promise((resolve) => waiting.push(resolve));
  };
  const done = (): void => {
    const next = waiting.shift();
    if (next) next();
    else busy--;
  };
  const deliver = async (packed: Blob, texture: THREE.Texture, others: readonly THREE.Texture[]): Promise<void> => {
    await turn();
    try {
      const bitmap = await unpack(packed, texture.flipY), { source } = texture, image: unknown = source.data;
      try {
        source.data = bitmap;
        for (const each of [texture, ...others]) upload(each);
      } finally {
        source.data = image;
        bitmap.close();
      }
    } catch (error) {
      console.warn('A picture is unpacked while drawing instead of ahead of it.', error);
    } finally {
      done();
    }
  };
  return {
    send(packed, texture, others = []) {
      const sending: Promise<void> = deliver(packed, texture, others).finally(() => { open.delete(sending); });
      open.add(sending);
      return sending;
    },
    async settled() { while (open.size > 0) await Promise.all(open); },
  };
}

const images = new THREE.ImageLoader();
let desk: PictureDesk | null = null;

export function openPictureDesk(renderer: Pick<THREE.WebGLRenderer, 'initTexture'>): void {
  if (!unpacksAside(navigator.userAgent)) return;
  desk = createPictureDesk(
    (packed, flipped) => createImageBitmap(packed, { imageOrientation: flipped ? 'flipY' : 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }),
    (texture) => renderer.initTexture(texture),
  );
}

export const picturesSettled = (): Promise<void> => desk?.settled() ?? Promise.resolve();

async function fetchPacked(url: string): Promise<Blob> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`Could not load ${url}: ${answer.status}`);
  return answer.blob();
}

async function imageOf(packed: Blob): Promise<HTMLImageElement> {
  const address = URL.createObjectURL(packed);
  try { return await images.loadAsync(address); } finally { URL.revokeObjectURL(address); }
}

export function fillTexture(texture: THREE.Texture, url: string, others: readonly THREE.Texture[] = []): Picture {
  const file = rightSize(url), packed = desk ? fetchPacked(file) : null;
  const loaded = (packed ? packed.then(imageOf) : images.loadAsync(file)).then((image) => {
    texture.source.data = image;
    for (const each of [texture, ...others]) each.needsUpdate = true;
  });
  const sent = loaded.then(async () => { if (packed) await desk?.send(await packed, texture, others); }, () => undefined);
  return { loaded, sent };
}

export function fillLater(texture: THREE.Texture, url: string, others?: readonly THREE.Texture[]): void {
  void fillTexture(texture, url, others).loaded.catch((error: unknown) => console.warn(`Could not load ${url}.`, error));
}
