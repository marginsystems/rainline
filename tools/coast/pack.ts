import { writeFileSync } from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer';
import { PACK, type PackArray, type PackHead, type PackKind, type PackPart } from '../../src/world/mirage/pack.ts';

export interface PartSource {
  readonly name: string;
  readonly values: PackArray;
  readonly stride?: number;
  readonly squeeze?: 'ATTRIBUTES' | 'TRIANGLES';
}

const KINDS: readonly (readonly [new () => PackArray, PackKind])[] = [[Float32Array, 'f32'], [Uint32Array, 'u32'], [Uint16Array, 'u16'], [Int16Array, 'i16'], [Uint8Array, 'u8'], [Int8Array, 'i8']];

export async function writePack<Note>(path: string, note: Note, sources: readonly PartSource[]): Promise<number> {
  await MeshoptEncoder.ready;
  const parts: PackPart[] = [], bodies: Uint8Array[] = [];
  let at = 0;
  for (const { name, values, stride, squeeze } of sources) {
    const kind = KINDS.find(([View]) => values instanceof View)?.[1];
    if (!kind) throw new Error(`Unknown array for ${name}`);
    const raw = new Uint8Array(values.buffer, values.byteOffset, values.byteLength), size = stride ?? values.BYTES_PER_ELEMENT, count = values.byteLength / size;
    const body = squeeze ? MeshoptEncoder.encodeGltfBuffer(raw, count, size, squeeze) : raw;
    parts.push({ name, kind, at, bytes: body.length, count, stride: size, ...(squeeze ? { squeezed: squeeze } : {}) });
    bodies.push(body);
    at += Math.ceil(body.length / PACK.align) * PACK.align;
  }
  const head: PackHead<Note> = { note, parts }, text = Buffer.from(JSON.stringify(head)), start = Math.ceil((PACK.header + text.length) / PACK.align) * PACK.align, out = Buffer.alloc(start + at);
  out.writeUInt32BE(PACK.mark, 0);
  out.writeUInt32BE(text.length, 4);
  out.set(text, PACK.header);
  bodies.forEach((body, i) => out.set(body, start + (parts[i]?.at ?? 0)));
  writeFileSync(path, out);
  return out.length;
}
