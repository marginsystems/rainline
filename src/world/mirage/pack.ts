export type PackKind = 'f32' | 'u32' | 'u16' | 'i16' | 'u8' | 'i8';

export interface PackPart {
  readonly name: string;
  readonly kind: PackKind;
  readonly at: number;
  readonly bytes: number;
  readonly count: number;
  readonly stride?: number;
  readonly squeezed?: 'ATTRIBUTES' | 'TRIANGLES';
}

export interface PackHead<Note> {
  readonly note: Note;
  readonly parts: readonly PackPart[];
}

export type PackArray = Float32Array | Uint32Array | Uint16Array | Int16Array | Uint8Array | Int8Array;

export interface Pack<Note> {
  readonly note: Note;
  part(name: string): PackArray;
}

export interface Unsqueeze {
  decodeGltfBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array, mode: string): void;
}

const VIEWS = { f32: Float32Array, u32: Uint32Array, u16: Uint16Array, i16: Int16Array, u8: Uint8Array, i8: Int8Array } as const;

export const PACK = { mark: 0x434f4153, header: 8, align: 8 } as const;

export function openPack<Note>(buffer: ArrayBuffer, decoder: Unsqueeze): Pack<Note> {
  const view = new DataView(buffer);
  if (view.getUint32(0) !== PACK.mark) throw new Error('Not a coast pack');
  const length = view.getUint32(4), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, PACK.header, length))) as PackHead<Note>;
  const start = Math.ceil((PACK.header + length) / PACK.align) * PACK.align;
  return {
    note: head.note,
    part(name) {
      const part = head.parts.find((candidate) => candidate.name === name);
      if (!part) throw new Error(`The coast pack has no ${name}`);
      const View = VIEWS[part.kind];
      if (!part.squeezed) return new View(buffer.slice(start + part.at, start + part.at + part.bytes));
      const stride = part.stride ?? View.BYTES_PER_ELEMENT, bytes = new Uint8Array(part.count * stride);
      decoder.decodeGltfBuffer(bytes, part.count, stride, new Uint8Array(buffer, start + part.at, part.bytes), part.squeezed);
      return new View(bytes.buffer);
    },
  };
}
