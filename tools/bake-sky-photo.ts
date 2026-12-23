import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { FloatType } from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { SKY_PHOTO } from '../src/render/sky-photo.ts';

const [source, target, targetWidth, byteBudget, gainText, stopsText] = process.argv.slice(2);
if (!source || !target) throw new Error('Usage: node tools/bake-sky-photo.ts source.hdr target.webp [width] [lossy byte budget] [gain] [stops]');
const gain = Number(gainText ?? SKY_PHOTO.encodeGain), stops = Number(stopsText ?? SKY_PHOTO.encodeStops);
let grain = 7;
const dither = (): number => {
  grain = grain * 16807 % 2147483647;
  return gainText ? grain / 2147483647 - 0.5 : 0;
};
const bytes = readFileSync(source);
const { data, width, height } = new HDRLoader().setDataType(FloatType).parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
if (!data || !width || !height) throw new Error(`Invalid Radiance sky photo ${source}`);
const pixels = Buffer.alloc(width * height * 3);
for (let texel = 0; texel < width * height; texel++) {
  for (let channel = 0; channel < 3; channel++) {
    const value = data[texel * 4 + channel] ?? 0;
    const encoded = Math.log2(1 + gain * Math.max(0, value)) / stops;
    pixels[texel * 3 + channel] = Math.round(Math.min(1, Math.max(0, encoded)) * 255 + dither());
  }
}
const header = Buffer.from(`P6\n${width} ${height}\n255\n`);
const resize = targetWidth ? ['-resize', targetWidth, '0'] : [];
const quality = byteBudget ? ['-q', '98', '-sharp_yuv', '-pass', '10', '-size', byteBudget] : ['-near_lossless', '90'];
const result = spawnSync('cwebp', ['-quiet', ...quality, '-m', '6', ...resize, '-o', target, '--', '-'], { input: Buffer.concat([header, pixels]), stdio: ['pipe', 'inherit', 'inherit'] });
if (result.error || result.status !== 0) throw result.error ?? new Error(`cwebp exited with status ${result.status}`);
