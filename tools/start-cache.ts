import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { hasSmall, SMALL } from '../src/render/small-pictures.ts';
import { START_FILES } from '../src/start-files.ts';

const CACHE = { folder: 'assets/', hashLength: 24, seconds: 31_536_000 } as const;
const scans = ['asphalt', 'concrete'].flatMap((name) => ['diff', 'nor_gl', 'rough'].map((kind) => `textures/${name}_${kind}.ktx2`));
const pictures = ['mirage/first/upright.webp', 'mirage/first/wide.webp'];
const files = START_FILES.flatMap(([file]) => hasSmall(file) ? [file, SMALL.folder + file] : [file]);

export function cacheStart(folder: string, names: readonly string[] = [...files, ...scans, ...pictures]): void {
  const index = join(folder, 'index.html'), versions: Record<string, string> = {};
  let html = readFileSync(index, 'utf8');
  mkdirSync(join(folder, CACHE.folder), { recursive: true });
  for (const file of names) {
    const bytes = readFileSync(join(folder, file)), hash = createHash('sha256').update(bytes).digest('hex').slice(0, CACHE.hashLength);
    const ext = extname(file), url = `${CACHE.folder}${basename(file, ext)}-${hash}${ext}`;
    writeFileSync(join(folder, url), bytes);
    if (pictures.includes(file)) html = html.replaceAll(file, url);
    else versions[file] = url;
  }
  const manifest = `<script type="application/json" id="start-files">${JSON.stringify(versions)}</script>`;
  writeFileSync(index, html.replace('</head>', manifest + '\n  </head>'));
  writeFileSync(join(folder, '_headers'), `/${CACHE.folder}*\n  Cache-Control: public, max-age=${CACHE.seconds}, immutable\n`);
}
