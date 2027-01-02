import { assetUrl } from './asset-url.ts';
import { fetchAgain, settled, type Load } from './fetch-again.ts';
import { rightSize } from './small-pictures.ts';

export const EARLY = { silentMs: 20_000, lookMs: 4000 } as const;

export type EarlyFile = readonly [url: string, kilobytes: number];
export type FileReport = (share: number) => void;

export interface Watch {
  now(): number;
  every(look: () => void, ms: number): () => void;
}

const clock: Watch = {
  now: () => performance.now(),
  every(look, ms) {
    const timer = setInterval(look, ms);
    return () => { clearInterval(timer); };
  },
};

const KILOBYTE = 1024;

interface Arrived {
  readonly answer: Response;
  readonly packed: Blob | null;
}

const arrivals = new Map<string, Promise<Arrived>>();
let stopWatching = (): void => undefined;

async function receive(answer: Response, expected: number, moved: FileReport): Promise<Arrived> {
  if (!answer.ok || !answer.body) return { answer, packed: null };
  const { headers } = answer, total = headers.has('content-encoding') ? expected : Number(headers.get('content-length')) || expected, reader = answer.body.getReader(), parts: BlobPart[] = [];
  try {
    for (let got = 0; ;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.byteLength;
      moved(Math.min(1, got / total));
    }
  } finally {
    reader.releaseLock();
  }
  return { answer, packed: new Blob(parts, { type: headers.get('content-type') ?? '' }) };
}

export const LOW_PRIORITY_FILES: ReadonlySet<string> = new Set(['mirage/light.bin', 'mirage/coast/probes.bin']);

export function startPriority(file: string): RequestPriority {
  if (LOW_PRIORITY_FILES.has(file)) return 'low';
  if (/\.(?:glb|bin)$/.test(file) || /^(?:small\/)?(?:hdr|mirage\/sky)\//.test(file)) return 'auto';
  return 'low';
}

const startFetch: Load = (file, signal) => fetch(assetUrl(file), { signal: signal ?? null, priority: startPriority(file) });

export function openEarly(files: readonly EarlyFile[], report: FileReport = () => undefined, load: Load = startFetch, watch: Watch = clock): void {
  const got = files.map(() => 0), silence = new AbortController(), all = files.reduce((sum, [, size]) => sum + size, 0);
  let sum = 0, heard = watch.now(), coming = files.length;
  const moved = (index: number, size: number, share: number): void => {
    const before = got[index] ?? 0;
    heard = watch.now();
    if (share <= before) return;
    got[index] = share;
    sum += (share - before) * size;
    report(Math.min(1, sum / all));
  };
  stopWatching();
  stopWatching = watch.every(() => {
    if (coming > 0 && watch.now() - heard < EARLY.silentMs) return;
    stopWatching();
    silence.abort();
  }, EARLY.lookMs);
  files.forEach(([url, size], index) => {
    const file = rightSize(url), arriving = load(file, silence.signal).then((answer) => receive(answer, size * KILOBYTE, (share) => { moved(index, size, share); }));
    arrivals.set(file, arriving);
    void arriving.catch(() => undefined).then(() => {
      coming--;
      moved(index, size, 1);
    });
  });
}

export const closeEarly = (): void => {
  stopWatching();
  arrivals.clear();
};

export const isEarly = (url: string): boolean => arrivals.has(url);

export async function fetchFile(url: string, load: Load = (file) => fetchAgain(assetUrl(file))): Promise<Response> {
  const arrived = await arrivals.get(url)?.catch(() => null);
  if (!arrived || !settled(arrived.answer)) return load(url);
  return arrived.packed ? new Response(arrived.packed) : arrived.answer.clone();
}
