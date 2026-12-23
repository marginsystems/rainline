import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const root = process.argv[2], { openPack } = await import(`${root}/src/world/mirage/pack.ts`), { MeshoptDecoder } = await import(`${root}/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js`);
await MeshoptDecoder.ready;
for (const f of readdirSync(`${root}/public/models`).filter((n) => /^rival.*\.bin$/.test(n))) {
  const raw = readFileSync(`${root}/public/models/${f}`), bytes = Uint8Array.from(raw[0] === 0x1f ? gunzipSync(raw) : raw), pack = openPack(bytes.buffer, MeshoptDecoder), by = {};
  let all = 0, draws = 0;
  for (const { name, part, material } of pack.note.pieces) { const n = pack.part(`${name}-index`).length / 3, times = part === 'body' ? 1 : 2; all += n * times; draws += times; by[material] = (by[material] ?? 0) + n * times; }
  console.log(f, 'triangles', all, 'draws', draws, Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, n]) => `${k} ${n}`).join(', '));
}
