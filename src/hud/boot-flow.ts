export const BOOT = {
  readyHoldMs: 4000,
  paintMs: 400,
} as const;

export interface BootWindow {
  readonly parent: unknown;
  addEventListener(type: string, listener: () => void, options?: { once?: boolean; passive?: boolean }): void;
}

export interface BootHud {
  setReady(): void;
}

export interface MenuHud {
  showMenu(): void;
}

export interface ReadyPortal {
  ready(): Promise<void>;
}

export type Wait = (ms: number) => Promise<void>;
export type NextFrame = (then: () => void) => void;

export async function menuFirst(hud: MenuHud, nextFrame: NextFrame, wait: Wait): Promise<void> {
  hud.showMenu();
  const painted = new Promise<void>((done) => { nextFrame(() => { nextFrame(done); }); });
  await Promise.race([painted, wait(BOOT.paintMs)]);
}

export async function openMenu(hud: MenuHud, portal: Promise<ReadyPortal>, wait: Wait): Promise<void> {
  hud.showMenu();
  const delivered = portal.then((started) => started.ready(), () => undefined);
  await Promise.race([delivered, wait(BOOT.readyHoldMs)]);
}

export interface SceneHost {
  readonly dataset: DOMStringMap;
}

export function sceneRevealer(host: SceneHost, nextFrame: NextFrame): () => void {
  let asked = false;
  return () => {
    if (asked) return;
    asked = true;
    nextFrame(() => {
      host.dataset['scene'] = 'shown';
    });
  };
}

export interface Opening {
  place(): void;
  prepare(): Promise<void>;
  arrived(): Promise<void>;
  passes(): Promise<void>;
  draw(): Promise<void>;
}

export async function openScene({ place, prepare, arrived, passes, draw }: Opening): Promise<void> {
  place();
  const world = prepare();
  await arrived();
  place();
  await Promise.all([world, prepare()]);
  await passes().catch((error: unknown) => console.error(error));
  await draw();
}

export interface BootAudio {
  unlock(): void;
}

export function isEmbeddedFrame(win: BootWindow): boolean {
  try {
    return win.parent !== win;
  } catch {
    return true;
  }
}

export function finishBoot(
  win: BootWindow,
  hud: BootHud,
  audio: BootAudio,
  enterLobby: () => void,
  captureActive: boolean,
): void {
  hud.setReady();
  if (captureActive || !isEmbeddedFrame(win)) return;
  let unlocked = false;
  const unlockOnce = (): void => {
    if (unlocked) return;
    unlocked = true;
    audio.unlock();
  };
  win.addEventListener('pointerdown', unlockOnce, { once: true, passive: true });
  win.addEventListener('keydown', unlockOnce, { once: true, passive: true });
  enterLobby();
}
