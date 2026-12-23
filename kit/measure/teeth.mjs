const root = process.argv[2], load = (f) => import(`${root}/${f}`);
process.chdir(root);
const { FLEET } = await load('src/world/rival-fleet.ts'), { finFloor, liftFins, FINS } = await load('src/world/rival-fins.ts'), { openPack } = await load('src/world/mirage/pack.ts'), { MeshoptDecoder } = await load('node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');
const { readFileSync } = await import('node:fs'), { gunzipSync } = await import('node:zlib');
await MeshoptDecoder.ready;
const EYE = { y: 1.5, z: -7.7 };
for (const { id, file, fins } of FLEET) {
  if (!fins) { console.log(id, 'has no fins'); continue; }
  const raw = readFileSync(`public/${file}`), bytes = Uint8Array.from(raw[0] === 0x1f ? gunzipSync(raw) : raw), pack = openPack(bytes.buffer, MeshoptDecoder), bodies = [], flat = [];
  for (const { name, part, material } of pack.note.pieces) {
    if (part !== 'body') continue;
    const p = pack.part(`${name}-place`), place = new Float32Array(p.length / 4 * 3);
    for (let i = 0; i < p.length / 4; i++) for (let k = 0; k < 3; k++) place[i * 3 + k] = p[i * 4 + k] / 10000;
    if (material === FINS.material) flat.push(...place);
    bodies.push({ material, place, index: pack.part(`${name}-index`) });
  }
  const hidden = EYE.y + (fins.low - EYE.y) * (EYE.z + 2.2) / (EYE.z - fins.front), teeth = (place) => { let low = Infinity; for (let i = 0; i < place.length; i += 3) { const [x, y, z] = place.subarray(i, i + 3); if (Math.abs(x) < fins.wide - 0.05 && z < fins.front - 0.05) low = Math.min(low, EYE.y + (y - EYE.y) * (EYE.z + 2.2) / (EYE.z - z) - Math.min(hidden, fins.lip[0] + fins.lip[1] * Math.abs(x))); } return low; };
  const under = new Float32Array(flat), was = teeth(under); liftFins(under, fins); console.log(id, 'teeth before', was.toFixed(3), 'after', teeth(under).toFixed(3));
  const wide = 900, tall = 420, shot = (eye) => {
    const depth = new Float32Array(wide * tall).fill(1e9), what = new Int16Array(wide * tall).fill(-1), aim = [0, 0.35, -2.2], f = aim.map((v, k) => v - eye[k]), fl = Math.hypot(...f), fw = f.map((v) => v / fl), r0 = [fw[2], 0, -fw[0]], rl = Math.hypot(...r0), rt = r0.map((v) => v / rl), up = [rt[1] * fw[2] - rt[2] * fw[1], rt[2] * fw[0] - rt[0] * fw[2], rt[0] * fw[1] - rt[1] * fw[0]].map((v) => -v), zoom = fl * 390;
    bodies.forEach(({ place, index }, m) => {
      const v = []; for (let i = 0; i < place.length; i += 3) { const d = [place[i] - eye[0], place[i + 1] - eye[1], place[i + 2] - eye[2]], dz = d[0] * fw[0] + d[1] * fw[1] + d[2] * fw[2]; v.push([wide / 2 + (d[0] * rt[0] + d[1] * rt[1] + d[2] * rt[2]) / dz * zoom, tall / 2 - (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / dz * zoom, dz]); }
      for (let i = 0; i < index.length; i += 3) {
        const a = v[index[i]], b = v[index[i + 1]], c = v[index[i + 2]], area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(area) < 1e-9) continue;
        const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(wide - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(tall - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = ((x + .5 - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y + .5 - a[1])) / area, w = ((b[0] - a[0]) * (y + .5 - a[1]) - (x + .5 - a[0]) * (b[1] - a[1])) / area; if (u < 0 || w < 0 || u + w > 1) continue; const z = 1 / ((1 - u - w) / a[2] + u / b[2] + w / c[2]), at = y * wide + x; if (z < depth[at]) { depth[at] = z; what[at] = m; } }
      }
    });
    return what;
  };
  const eyes = [[0, 1.5, -7.7], [2.4, 1.5, -7.7], [-2.4, 1.3, -6.2], [1, 2, -11], [3.5, 1.1, -5]], before = eyes.map(shot);
  for (const body of bodies) if (body.material === FINS.material) liftFins(body.place, fins);
  eyes.forEach((eye, i) => { const now = shot(eye), was = before[i], change = new Map(); for (let k = 0; k < now.length; k++) if (now[k] !== was[k]) { const name = `${was[k] < 0 ? 'road' : bodies[was[k]].material} -> ${now[k] < 0 ? 'road' : bodies[now[k]].material}`; change.set(name, (change.get(name) ?? 0) + 1); } console.log('  from', eye.join(', '), [...change].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([k, n]) => `${k}: ${n}`).join(' | ')); });
}
