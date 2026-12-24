import { readStorage, writeStorage } from '../page.ts';

export const RECOVERY = { key: 'rainline.graphics-restart', apart: 120_000 } as const;

export interface RecoveryPage {
  readonly now: () => number;
  readonly age: () => number;
  readonly read: (key: string) => string | null;
  readonly write: (key: string, value: string) => boolean;
  readonly reload: () => void;
}

const ownPage: RecoveryPage = { now: () => Date.now(), age: () => performance.now(), read: readStorage, write: writeStorage, reload: () => window.location.reload() };

export function recoverGraphics(canvas: EventTarget, page: RecoveryPage = ownPage): void {
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    const now = page.now(), before = Number(page.read(RECOVERY.key));
    if (before > 0 && now - before < RECOVERY.apart) return;
    if (page.write(RECOVERY.key, String(now)) || page.age() >= RECOVERY.apart) page.reload();
  });
}
