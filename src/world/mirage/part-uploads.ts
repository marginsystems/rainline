import type { BufferAttribute } from 'three';

export interface PartUploads {
  moved(from: number, count: number): void;
}

export function partUploads(attributes: readonly BufferAttribute[]): PartUploads {
  const waiting = new Set<number>(), [first] = attributes;
  return {
    moved(from, count) {
      if (first?.updateRanges.length === 0) waiting.clear();
      if (waiting.has(from)) return;
      waiting.add(from);
      for (const attribute of attributes) attribute.addUpdateRange(from * attribute.itemSize, count * attribute.itemSize);
    },
  };
}
