import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const [, , root, ...files] = process.argv;
const { wearKind } = await import(`${root}/src/world/rival-damage.ts`);
for (const file of files) {
  const raw = readFileSync(file), bytes = raw[0] === 0x1f ? gunzipSync(raw) : raw, view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const length = view.getUint32(4), head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length))), note = head.note;
  console.log(`\n${file.split('/').pop()}  hubs ${JSON.stringify(note.hubs)} shape ${JSON.stringify(note.shape)}`);
  const count = new Map(head.parts.map((p) => [p.name, p.count]));
  console.log([...new Set(note.pieces.map(({ material }) => material))].map((m) => `${m}:${wearKind(m)}${note.finishes?.[m] ? ' #' + note.finishes[m].colour.toString(16) : ''}`).join('  '));
}
