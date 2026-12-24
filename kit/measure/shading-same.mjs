import { readFileSync } from 'node:fs';
const root = process.argv[2], file = process.argv[3]; process.chdir(root);
const { MeshoptSimplifier } = await import(`${root}/node_modules/meshoptimizer/index.js`); await MeshoptSimplifier.ready;
const { readPieces, welded, lighter, STREET } = await import(`${root}/tools/street-cars.ts`), { shadingOf, unfolded, nearestOn, TRUE } = await import(`${root}/tools/street-normals.ts`);
const minus = (a, b) => a.map((v, k) => v - b[k]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, mix = (a, b, c, u, v, w) => a.map((x, k) => x * u + b[k] * v + c[k] * w), row = (r, i) => [r[i * 3], r[i * 3 + 1], r[i * 3 + 2]];
function boxed({ points, normals, index }) {
  const cells = new Map(), cell = (v) => Math.floor(v / TRUE.cell); let longest = 0, most = 0;
  for (let t = 0; t < index.length; t += 3) {
    const tri = [0, 1, 2].map((k) => row(points, index[t + k]));
    if (Math.hypot(...cross(minus(tri[1], tri[0]), minus(tri[2], tri[0]))) < TRUE.empty) continue;
    const low = [0, 1, 2].map((k) => cell(Math.min(...tri.map((p) => p[k])))), high = [0, 1, 2].map((k) => cell(Math.max(...tri.map((p) => p[k])))), middle = mix(...tri, 1 / 3, 1 / 3, 1 / 3);
    longest = Math.max(longest, ...tri.map((p) => Math.hypot(...minus(p, middle)))); if (Math.max(...tri.map((p) => Math.hypot(...minus(p, middle)))) > TRUE.cell) most++;
    for (let x = low[0]; x <= high[0]; x++) for (let y = low[1]; y <= high[1]; y++) for (let z = low[2]; z <= high[2]; z++) { const key = `${x},${y},${z}`; const held = cells.get(key); if (held) held.push(t); else cells.set(key, [t]); }
  }
  return { longest, most, find: (at, facing) => {
    const [cx, cy, cz] = at.map(cell); let best = Infinity, found = null, seen = new Set();
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) for (const t of cells.get(`${x},${y},${z}`) ?? []) {
      if (seen.has(t)) continue; seen.add(t);
      const ids = [index[t], index[t + 1], index[t + 2]], [a, b, c] = ids.map((i) => row(points, i)), share = nearestOn(at, a, b, c), gap = minus(at, mix(a, b, c, ...share)), far = dot(gap, gap);
      if (!(far < best)) continue;
      const normal = unit(mix(...ids.map((i) => row(normals, i)), ...share)); if (dot(normal, facing) < TRUE.facing) continue;
      best = far; found = normal;
    }
    return found;
  } };
}
for (const piece of readPieces(readFileSync(file))) {
  if (piece.name === 'Trim' || piece.name === 'Far') continue;
  const whole = welded(piece), thin = unfolded(lighter(whole, STREET.near[piece.name], STREET.error[piece.name])), now = shadingOf(whole), full = boxed(whole), rest = (1 - TRUE.inner) / 2;
  let asked = 0, none = 0, fullNone = 0, differ = 0, worst = 0, sum = 0, area = 0, areaOff = 0, turns = [0, 0, 0, 0];
  for (let t = 0; t < thin.index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => row(thin.points, thin.index[t + k])), face = cross(minus(b, a), minus(c, a)), facing = unit(face), size = Math.hypot(...face) / 2;
    for (const share of [[TRUE.inner, rest, rest], [rest, TRUE.inner, rest], [rest, rest, TRUE.inner]]) {
      const at = mix(a, b, c, ...share), p = now(at, facing), q = full.find(at, facing); asked++; area += size / 3;
      if (!p) none++; if (!q) { fullNone++; continue; }
      const own = p ?? unit(mix(...[0, 1, 2].map((k) => row(thin.normals, thin.index[t + k])), ...share)), turn = Math.acos(Math.min(1, dot(own, q))) * 180 / Math.PI;
      if (turn > 0.01) { differ++; areaOff += size / 3; } worst = Math.max(worst, turn); sum += turn; [0.1, 1, 5, 15].forEach((limit, k) => { if (turn > limit) turns[k]++; });
    }
  }
  console.log(piece.name, { triangles: whole.index.length / 3, longestFromMiddleMm: +(full.longest * 1000).toFixed(1), largerThanCell: full.most, asked, none, fullNone, differ, worst: +worst.toFixed(2), mean: +(sum / asked).toFixed(4), areaOffPercent: +(areaOff / area * 100).toFixed(2), over: { '0.1': turns[0], 1: turns[1], 5: turns[2], 15: turns[3] } });
}
