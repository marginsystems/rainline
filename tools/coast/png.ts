import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const COLOUR_KIND = { 1: 0, 2: 4, 3: 2, 4: 6 } as const;

function chunk(name: string, body: Uint8Array): Buffer {
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0);
  out.write(name, 4, 'latin1');
  out.set(body, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

export function writePng(path: string, pixels: Uint8Array, width: number, height: number, channels: 1 | 2 | 3 | 4): void {
  const head = Buffer.alloc(13), row = width * channels, raw = Buffer.alloc((row + 1) * height);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, COLOUR_KIND[channels], 0, 0, 0], 8);
  for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * row, (y + 1) * row), y * (row + 1) + 1);
  writeFileSync(path, Buffer.concat([SIGNATURE, chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 4 })), chunk('IEND', new Uint8Array())]));
}
