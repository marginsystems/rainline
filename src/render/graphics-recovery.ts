import { readStorage, writeStorage } from '../page.ts';

export const RECOVERY = { key: 'rainline.graphics-restart', apart: 120_000, patienceMs: 5000, rememberedMs: 900_000, askMs: 4000 } as const;

export class NoGraphicsError extends Error {}

export function openGraphics<T>(open: () => T): T {
  try {
    return open();
  } catch (cause) {
    throw new NoGraphicsError('The browser gives this page no 3D graphics.', { cause });
  }
}

export interface RecoveryPage {
  readonly now: () => number;
  readonly age: () => number;
  readonly read: (key: string) => string | null;
  readonly write: (key: string, value: string) => boolean;
  readonly reload: () => void;
  readonly later: (run: () => void, ms: number) => void;
}

const ownPage: RecoveryPage = { now: () => Date.now(), age: () => performance.now(), read: readStorage, write: writeStorage, reload: () => window.location.reload(), later: (run, ms) => void setTimeout(run, ms) };

const lastRestart = (page: Pick<RecoveryPage, 'read'>): number => Number(page.read(RECOVERY.key));

export function crashedLately(page: Pick<RecoveryPage, 'now' | 'read'> = ownPage): boolean {
  const before = lastRestart(page);
  return before > 0 && page.now() - before < RECOVERY.rememberedMs;
}

export function recoverGraphics(canvas: EventTarget, stuck: () => void = () => undefined, page: RecoveryPage = ownPage): void {
  let gone = false;
  const restart = (): void => {
    if (!gone) return;
    gone = false;
    const now = page.now(), before = lastRestart(page), again = before > 0 && now - before < RECOVERY.apart;
    if (!again && (page.write(RECOVERY.key, String(now)) || page.age() >= RECOVERY.apart)) page.reload();
    else stuck();
  };
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    gone = true;
    page.later(restart, RECOVERY.patienceMs);
  });
  canvas.addEventListener('webglcontextrestored', restart);
}

function graphicsReturned(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return gl !== null;
}

export function whenGraphicsReturn(run: () => void, returned: () => boolean = graphicsReturned, later: RecoveryPage['later'] = ownPage.later): void {
  later(() => {
    if (returned()) run();
    else whenGraphicsReturn(run, returned, later);
  }, RECOVERY.askMs);
}
