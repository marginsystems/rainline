export interface BootWindow {
  readonly parent: unknown;
  addEventListener(type: string, listener: () => void, options?: { once?: boolean; passive?: boolean }): void;
}

export interface BootHud {
  setReady(): void;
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
