import { fetchFile } from './early-files.ts';

export const PARCEL = { marks: [0x1f, 0x8b], format: 'gzip' } as const;

export function isParcel(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer);
  return PARCEL.marks.every((mark, i) => bytes[i] === mark);
}

export async function openParcel(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  if (!isParcel(buffer)) return buffer;
  if (typeof DecompressionStream === 'undefined') {
    const { gunzipSync } = await import('three/examples/jsm/libs/fflate.module.js');
    return new Uint8Array(gunzipSync(new Uint8Array(buffer))).buffer;
  }
  return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream(PARCEL.format))).arrayBuffer();
}

export async function fetchParcel(url: string): Promise<ArrayBuffer> {
  const response = await fetchFile(url);
  if (!response.ok) throw new Error(`Missing ${url}`);
  return openParcel(await response.arrayBuffer());
}
