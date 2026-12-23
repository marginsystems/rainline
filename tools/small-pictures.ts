import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { SMALL } from '../src/render/small-pictures.ts';
import { closeModel, filesIn, openModel, type ModelHead } from './parcels.ts';

export const SHRINK = {
  from: { picture: 1024, model: 512 },
  quality: 86,
  effort: 5,
  exact: /^hdr\//,
  colour: /colour|diff|-base|-night|\/sky\/|rooms/,
  tinted: /^(baseColor|emissive|specularColor|sheenColor|diffuse)Texture$/,
} as const;

const SHADES = 16384;
const TO_LIGHT = Float64Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const TO_SHADE = Uint8Array.from({ length: SHADES + 1 }, (_, i) => Math.round(255 * (i / SHADES <= 0.0031308 ? i / SHADES * 12.92 : 1.055 * (i / SHADES) ** (1 / 2.4) - 0.055)));

export function halve(pixels: Uint8Array, wide: number, tall: number, channels: number, colour: boolean): Uint8Array {
  const across = wide >> 1, down = tall >> 1, row = wide * channels, tones = channels % 2 === 0 ? channels - 1 : channels, shaded = colour ? tones : 0, out = new Uint8Array(across * down * channels);
  const light = (at: number): number => TO_LIGHT[pixels[at] ?? 0] ?? 0;
  let to = 0;
  for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) for (let c = 0; c < channels; c++) {
    const a = y * 2 * row + x * 2 * channels + c, b = a + channels, d = a + row, e = d + channels;
    out[to++] = c < shaded ? TO_SHADE[Math.round((light(a) + light(b) + light(d) + light(e)) / 4 * SHADES)] ?? 0 : ((pixels[a] ?? 0) + (pixels[b] ?? 0) + (pixels[d] ?? 0) + (pixels[e] ?? 0) + 2) >> 2;
  }
  return out;
}

export async function shrinkPicture(file: Uint8Array, name: string, from: number = SHRINK.from.picture, colour = SHRINK.colour.test(name)): Promise<Uint8Array> {
  const { format, width: wide, height: tall } = await sharp(file).metadata();
  if (wide < from) return file;
  const { data, info: { channels } } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const small = sharp(halve(data, wide, tall, channels, colour), { raw: { width: wide >> 1, height: tall >> 1, channels } });
  if (format === 'png') return small.png({ compressionLevel: 9 }).toBuffer();
  if (format === 'jpeg') return small.jpeg({ quality: SHRINK.quality, mozjpeg: true }).toBuffer();
  if (format !== 'webp') throw new Error(`${name} is a ${format} picture`);
  return small.webp(SHRINK.exact.test(name) ? { lossless: true, exact: true, effort: SHRINK.effort } : { quality: SHRINK.quality, alphaQuality: 100, exact: true, smartSubsample: true, effort: SHRINK.effort }).toBuffer();
}

function tintedViews(head: ModelHead): ReadonlySet<number> {
  const views = new Set<number>();
  const visit = (part: object): void => {
    for (const [slot, inner] of Object.entries(part) as [string, unknown][]) {
      if (typeof inner !== 'object' || !inner) continue;
      const source = SHRINK.tinted.test(slot) && 'index' in inner ? head.textures?.[Number(inner.index)]?.source : undefined, view = source === undefined ? undefined : head.images?.[source]?.bufferView;
      if (view !== undefined) views.add(view);
      visit(inner);
    }
  };
  head.materials?.forEach(visit);
  return views;
}

export async function shrinkModel(file: Uint8Array, name: string): Promise<Uint8Array> {
  const { head, body } = openModel(file), pictures = new Set(head.images?.map(({ bufferView }) => bufferView)), tinted = tintedViews(head), pieces: Uint8Array[] = [];
  let at = 0;
  const bufferViews = [];
  for (const [i, view] of head.bufferViews.entries()) {
    const from = view.byteOffset ?? 0, bytes = body.subarray(from, from + view.byteLength), piece = pictures.has(i) ? await shrinkPicture(bytes, `${name} ${i}`, SHRINK.from.model, tinted.has(i)) : bytes, room = Math.ceil(piece.length / 4) * 4;
    bufferViews.push({ ...view, byteOffset: at, byteLength: piece.length });
    pieces.push(piece, new Uint8Array(room - piece.length));
    at += room;
  }
  return closeModel({ head: { ...head, bufferViews, buffers: [{ byteLength: at }] }, body: Buffer.concat(pieces) });
}

export async function shrinkShipped(folder: string): Promise<{ readonly files: number; readonly before: number; readonly after: number }> {
  let files = 0, before = 0, after = 0;
  for (const name of filesIn(folder)) {
    const model = SMALL.models.test(name);
    if (!model && !SMALL.pictures.test(name)) continue;
    const bytes = readFileSync(join(folder, name)), small = model ? await shrinkModel(bytes, name) : await shrinkPicture(bytes, name), path = join(folder, SMALL.folder, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, small);
    files++;
    before += bytes.length;
    after += small.length;
  }
  return { files, before, after };
}
