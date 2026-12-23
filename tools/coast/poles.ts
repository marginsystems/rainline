import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { MeshoptSimplifier } from 'meshoptimizer';
import { readGlb, writeKit, type GlbPart } from './kit.ts';
import { joined, simplified } from './plants.ts';

export const POLES = {
  scan: 'modular_electricity_poles',
  presets: { a: { name: 'preset_02', middle: -4.5 }, b: { name: 'preset_03', middle: -6.75 } },
  skip: /bolt|nail|nut|fastener|small_0\d$/,
  budget: { near: [360, 9000], mid: [120, 1700], far: [40, 160] },
  error: { near: 0.01, mid: 0.08, far: 0.5 },
  sheets: { pole: 'modular_electricity_poles', fittings: 'modular_electricity_poles_pieces' },
  size: 1024,
} as const;

const [, script, scans] = process.argv;
if (script?.endsWith('coast/poles.ts') && scans) {
  await MeshoptSimplifier.ready;
  const from = join(scans, POLES.scan), to = 'public/mirage/poles', model = readGlb(join(from, `${POLES.scan}.gltf`), true), kit: GlbPart[] = [], levels = ['near', 'mid', 'far'] as const;
  mkdirSync(to, { recursive: true });
  for (const [variant, { name, middle }] of Object.entries(POLES.presets)) {
    const parts = model.filter((part) => part.name.startsWith(name) && !POLES.skip.test(part.name)).map((part) => ({ ...part, position: part.position.map((value, i) => i % 3 === 0 ? value - middle : value), colour: new Float32Array(part.position.length / 3 * 4).fill(1) }));
    for (const level of levels) for (const [sheet, material] of Object.entries(POLES.sheets)) {
      const own = parts.filter((part) => part.material === material), total = own.reduce((sum, part) => sum + part.index.length, 0), budget = POLES.budget[level][sheet === 'pole' ? 0 : 1];
      const made = joined(own.map((part) => simplified(part, Math.round(budget * part.index.length / Math.max(1, total)), POLES.error[level])).filter((part) => part.index.length > 0));
      if (made) kit.push({ ...made, name: `pole-${variant}-${level}`, material: sheet });
    }
  }
  for (const [sheet, name] of Object.entries(POLES.sheets)) for (const [suffix, kind, quality] of [['colour', 'diff', '86'], ['normal', 'nor_gl', '84'], ['surface', 'arm', '82']] as const) {
    const made = spawnSync('cwebp', ['-quiet', '-q', quality, '-sharp_yuv', '-resize', String(POLES.size), String(POLES.size), join(from, 'textures', `${name}_${kind}_2k.jpg`), '-o', `${to}/${sheet}-${suffix}.webp`]);
    if (made.status !== 0) throw new Error(made.stderr.toString());
  }
  console.log(JSON.stringify(await writeKit(kit, `${to}/poles.bin`)), kit.map((part) => `${part.name}:${part.material}:${part.index.length / 3}`).join(' '));
}
