import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readGlb, writeKit } from './kit.ts';
import { raiseRoofs } from './town-roofs.ts';

interface GlbImages {
  readonly images: readonly { readonly bufferView: number }[];
  readonly bufferViews: readonly { readonly byteOffset?: number; readonly byteLength: number }[];
}

const SHEETS = ['house-colour', 'house-normal', 'house-surface', 'far-colour', 'far-normal'] as const;
const [, , from, to] = process.argv;
if (!from || !to) throw new Error('Pass the kit folder and the public folder');
const file = readFileSync(join(from, 'plain.glb')), length = file.readUInt32LE(12), head = JSON.parse(file.toString('utf8', 20, 20 + length)) as GlbImages, body = 28 + length;
head.images.forEach(({ bufferView }, i) => {
  const view = head.bufferViews[bufferView], name = SHEETS[i];
  if (view && name) writeFileSync(join(to, `${name}.webp`), file.subarray(body + (view.byteOffset ?? 0), body + (view.byteOffset ?? 0) + view.byteLength));
});
if (from !== to) copyFileSync(join(from, 'far-mask.webp'), join(to, 'far-mask.webp'));
console.log(JSON.stringify(await writeKit(readGlb(join(from, 'plain.glb')).map(raiseRoofs), join(to, 'houses.bin'))));
