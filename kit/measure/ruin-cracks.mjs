import { readFileSync, writeFileSync } from 'node:fs';
const root = process.argv[2], out = process.argv[3], at = (f) => import(`${root}/${f}`);
const { openPack } = await at('src/world/mirage/pack.ts'), { MeshoptDecoder } = await at('node_modules/three/examples/jsm/libs/meshopt_decoder.module.js'), THREE = await at('node_modules/three/build/three.module.js');
await MeshoptDecoder.ready;
const file = readFileSync(`${root}/public/mirage/aqueduct/aqueduct.bin`), pack = openPack(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder), note = JSON.parse(readFileSync(`${root}/public/mirage/aqueduct/aqueduct.json`, 'utf8'));
const { readKit } = await at('src/world/mirage/kit.ts').catch(() => ({}));
const tris = [];
pack.note.pieces.forEach((piece, i) => {
  if (piece.name !== 'near') return;
  const p = pack.part(`${i}p`), idx = pack.part(`${i}i`), { low, high } = piece, pos = (c) => [0, 1, 2].map((a) => low[a] + (high[a] - low[a]) * p[c * 4 + a] / 65535);
  for (let t = 0; t < idx.length; t += 3) tris.push([1, pos(idx[t]), pos(idx[t + 1]), pos(idx[t + 2])]);
});
for (const panel of note.core ?? []) { const c = [0, 1, 2, 3].map((k) => panel.slice(k * 3, k * 3 + 3)); tris.push([2, c[0], c[1], c[2]], [2, c[0], c[2], c[3]]); }
console.log('triangles', tris.length);
const W = 1920, H = 1080;
function shoot(metres, side, withCore) {
  const cam = new THREE.PerspectiveCamera(60, W / H, 0.1, 1000); cam.position.set(side, 2.3, metres); cam.lookAt(side * 0.5, 3.2, 0); cam.updateMatrixWorld(true);
  const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), depth = new Float32Array(W * H).fill(Infinity), kind = new Uint8Array(W * H), v = new THREE.Vector4();
  for (const mirror of [1, -1]) for (const [what, a, b, c] of tris) {
    if (what === 2 && !withCore) continue;
    const q = [a, b, c].map(([x, y, z]) => { v.set(x, y, z * mirror, 1).applyMatrix4(vp); return [(v.x / v.w + 1) * W / 2, (1 - v.y / v.w) * H / 2, v.z / v.w, v.w]; });
    if (q.some((p) => p[3] < 0.1)) continue;
    const area = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]);
    if (area * mirror >= 0) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(q[0][0], q[1][0], q[2][0]) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(q[0][0], q[1][0], q[2][0]) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(q[0][1], q[1][1], q[2][1]) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(q[0][1], q[1][1], q[2][1]) - 0.5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, w0 = ((q[1][0] - px) * (q[2][1] - py) - (q[1][1] - py) * (q[2][0] - px)) / area, w1 = ((q[2][0] - px) * (q[0][1] - py) - (q[2][1] - py) * (q[0][0] - px)) / area, w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * q[0][2] + w1 * q[1][2] + w2 * q[2][2], i = y * W + x;
      if (z < depth[i]) { depth[i] = z; kind[i] = what; }
    }
  }
  return kind;
}
const near = (kind, x, y, dx, dy, reach) => { for (let k = 1; k <= reach; k++) { const X = x + dx * k, Y = y + dy * k; if (X < 0 || Y < 0 || X >= W || Y >= H) return false; if (kind[Y * W + X] === 1) return true; } return false; };
for (const [metres, side] of [[90, -1.5], [60, -1.5], [40, -1.5], [28, 2], [-60, 1.5]]) {
  const row = [];
  for (const core of [false, true]) {
    const kind = shoot(metres, side, core); let cracks = 0, shown = 0; const marks = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = kind[y * W + x]; if (k === 1) continue; if (k === 2) { shown++; continue; } if ((near(kind, x, y, 1, 0, 9) && near(kind, x, y, -1, 0, 9)) || (near(kind, x, y, 0, 1, 9) && near(kind, x, y, 0, -1, 9))) { cracks++; if (marks.length < 400) marks.push([x, y]); } }
    row.push(`${core ? 'with' : 'without'} core: ${cracks} px of sky in gaps${core ? `, core seen on ${shown} px` : ''}`);
    if (out) { const pix = Buffer.alloc(W * H * 3); for (let i = 0; i < W * H; i++) { const c = kind[i] === 1 ? [190, 160, 110] : kind[i] === 2 ? [40, 20, 200] : [235, 245, 255]; pix.set(c, i * 3); } for (const [x, y] of marks) pix.set([255, 0, 0], (y * W + x) * 3); writeFileSync(`${out}/${metres}-${core ? 'with' : 'without'}.ppm`, Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), pix])); }
  }
  console.log(`${metres} m before it: ${row.join(' | ')}`);
}
