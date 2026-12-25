import type { AudioFrame } from './audio/audio.ts';
import type { GameMode, Hud } from './hud/hud.ts';
import type { Controls } from './input.ts';

export const RUN_PAUSE = {
  cameraSettleSeconds: 1.2,
} as const;

export const PAUSED_SOUND: AudioFrame = { racing: false, rpm: 0, throttle: 0, speed: 0, slip: 0, drifting: false, handbrake: false, onRoad: true, wallContact: false, boosting: false, rain: 0 };

export interface RunPauseHost {
  mode(): GameMode;
  restoreCountdown(): void;
  click(): void;
  fade(): Promise<void>;
  leave(restart: boolean): void;
}

export interface RunPause {
  readonly held: boolean;
  pause(): boolean;
  settleCamera(): void;
  step(dt: number): number;
}

export function createRunPause(hud: Pick<Hud, 'setMode' | 'closeSettings' | 'settingsOpen' | 'onPause'>, controls: Pick<Controls, 'read' | 'consume' | 'discard'>, host: RunPauseHost): RunPause {
  let from: 'countdown' | 'racing' | null = null, leaving = false, cameraSettles = 0;

  const resume = (): void => {
    if (from === null || leaving) return;
    hud.setMode(from);
    if (from === 'countdown') host.restoreCountdown();
    from = null;
  };
  const leave = async (restart: boolean): Promise<void> => {
    if (leaving) return;
    leaving = true;
    hud.setMode('leaving');
    await host.fade();
    leaving = false;
    from = null;
    host.leave(restart);
  };
  hud.onPause((choice) => {
    host.click();
    if (choice === 'resume') resume();
    else void leave(choice === 'restart');
  });

  return {
    get held() { return from !== null; },
    pause() {
      const mode = host.mode();
      if (from !== null || (mode !== 'racing' && mode !== 'countdown')) return false;
      host.click();
      from = mode;
      controls.discard();
      hud.setMode('paused');
      return true;
    },
    settleCamera() { cameraSettles = RUN_PAUSE.cameraSettleSeconds; },
    step(dt) {
      controls.read();
      const escape = controls.consume('Escape'), menu = controls.consume('KeyP'), enter = controls.consume('Enter');
      if (((escape || menu) && !hud.closeSettings()) || (enter && !hud.settingsOpen)) resume();
      const cameraDt = cameraSettles > 0 ? dt : 0;
      cameraSettles -= dt;
      return cameraDt;
    },
  };
}
