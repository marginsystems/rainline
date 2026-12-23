import { writeFileSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const [, , root, out, lifted = '1', only = ''] = process.argv, load = (f) => import(`${root}/${f}`);
process.chdir(root);
const { FLEET } = await load('src/world/rival-fleet.ts'), { liftFins, FINS } = await load('src/world/rival-fins.ts'), { openPack } = await load('src/world/mirage/pack.ts'), { MeshoptDecoder } = await load('node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');
await MeshoptDecoder.ready;
const TINT = { Paint: [150, 30, 30], Undertray: [10, 10, 12], Bumper: [28, 28, 32], LampHousing: [50, 50, 60], BrakeLens: [220, 40, 40], TailCore: [255, 90, 70], Taillight: [200, 40, 40], TipMetal: [190, 160, 90], Shell: [40, 44, 50], Tyre: [22, 22, 22], Rim: [90, 90, 95] };
const W = 760, H = 300, rows = [];
for (const { id, file, fins } of FLEET) {
  if (only && only !== id) continue;
  const raw = readFileSync(`public/${file}`), bytes = Uint8Array.from(raw[0] === 0x1f ? gunzipSync(raw) : raw), pack = openPack(bytes.buffer, MeshoptDecoder), bodies = [];
  for (const { name, part, material } of pack.note.pieces) {
    const p = pack.part(`${name}-place`), hub = part === 'body' ? null : pack.note.hubs[part];
    for (const side of hub ? [-1, 1] : [0]) {
      const place = new Float32Array(p.length / 4 * 3);
      for (let i = 0; i < p.length / 4; i++) for (let k = 0; k < 3; k++) place[i * 3 + k] = p[i * 4 + k] / 10000 + (hub ? (k === 0 ? Math.abs(hub[0]) * side : hub[k]) : 0);
      if (!hub && fins && lifted === '1' && material === FINS.material) liftFins(place, fins);
      bodies.push({ tint: TINT[material] ?? [80, 80, 85], place, index: pack.part(`${name}-index`) });
    }
  }
  const view = (eye) => {
    const depth = new Float32Array(W * H).fill(1e9), pic = new Uint8Array(W * H * 3), aim = [0, 0.33, -2.1], f = aim.map((v, k) => v - eye[k]), fl = Math.hypot(...f), fw = f.map((v) => v / fl), rl = Math.hypot(fw[2], fw[0]), rt = [-fw[2] / rl, 0, fw[0] / rl], up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]], zoom = fl * 300;
    for (let i = 0; i < W * H; i++) { pic[i * 3] = 176; pic[i * 3 + 1] = 168; pic[i * 3 + 2] = 158; }
    for (const { tint, place, index } of bodies) {
      const v = []; for (let i = 0; i < place.length; i += 3) { const d = [place[i] - eye[0], place[i + 1] - eye[1], place[i + 2] - eye[2]], dz = d[0] * fw[0] + d[1] * fw[1] + d[2] * fw[2]; v.push([W / 2 + (d[0] * rt[0] + d[2] * rt[2]) / dz * zoom, H / 2 - (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / dz * zoom, dz, place[i], place[i + 1], place[i + 2]]); }
      for (let i = 0; i < index.length; i += 3) {
        const a = v[index[i]], b = v[index[i + 1]], c = v[index[i + 2]], area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(area) < 1e-9) continue;
        const e = [b[3] - a[3], b[4] - a[4], b[5] - a[5]], g = [c[3] - a[3], c[4] - a[4], c[5] - a[5]], n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], nl = Math.hypot(...n) || 1, lit = 0.35 + 0.65 * Math.abs((n[0] * 0.3 + n[1] * 0.8 - n[2] * 0.5) / nl);
        const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = ((x + .5 - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y + .5 - a[1])) / area, w = ((b[0] - a[0]) * (y + .5 - a[1]) - (x + .5 - a[0]) * (b[1] - a[1])) / area; if (u < 0 || w < 0 || u + w > 1) continue; const z = 1 / ((1 - u - w) / a[2] + u / b[2] + w / c[2]), at = y * W + x; if (z < depth[at]) { depth[at] = z; for (let k = 0; k < 3; k++) pic[at * 3 + k] = tint[k] * lit; } }
      }
    }
    return pic;
  };
  rows.push([[0, 1.45, -7.2], [2.3, 1.45, -7.2]].map(view), [[-2.3, 1.2, -5.9], [3.4, 0.9, -5.0]].map(view));
}
const all = Buffer.alloc(rows.length * 2 * W * H * 3); let at = 0;
for (const [l, r] of rows) for (let y = 0; y < H; y++) { Buffer.from(l.buffer, y * W * 3, W * 3).copy(all, at); at += W * 3; Buffer.from(r.buffer, y * W * 3, W * 3).copy(all, at); at += W * 3; }
writeFileSync(out, Buffer.concat([Buffer.from(`P6 ${W * 2} ${H * rows.length} 255\n`), all]));
