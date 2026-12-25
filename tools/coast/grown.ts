import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer';
import { withCushions } from './cushions.ts';
import { readGlb, writeKit } from './kit.ts';

export const GROWN = { umbrella: 'ab', cypress: 'ab', vine: 'ab', bougain: 'ab', agave: 'ab', olive: 'ab', grass: 'abc', scrub: 'ab' } as const;
export const GROWN_SHEETS = ['leaf-colour', 'leaf-normal', 'wood-colour', 'wood-normal'] as const;

const [, script, from] = process.argv;
if (script?.endsWith('coast/grown.ts') && from) {
  const to = 'public/mirage/flora';
  await MeshoptDecoder.ready;
  const parts = withCushions(readGlb(join(from, 'flora.glb')));
  for (const name of Object.keys(GROWN)) console.log(name, JSON.stringify(await writeKit(parts.filter((part) => part.name.startsWith(`${name}-`)), join(to, `${name}.bin`))));
  if (from !== to) for (const sheet of GROWN_SHEETS) copyFileSync(join(from, `${sheet}.webp`), join(to, `${sheet}.webp`));
}
