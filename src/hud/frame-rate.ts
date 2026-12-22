import { make } from './dom.ts';
import { createSwapText } from './swap-text.ts';

export const FRAME_RATE_STORAGE_KEY = 'rainline.fps';

export const frameRateWanted = (stored: string | null): boolean => stored === 'on';
export const formatPerfFps = (fps: number): string => (Number.isFinite(fps) && fps > 0 ? `${Math.round(fps)} fps` : '-- fps');

export interface FrameRate {
  readonly element: HTMLElement;
  show(on: boolean): void;
  write(fps: number, quality: string, width: number, height: number): void;
}

export function createFrameRate(on: boolean): FrameRate {
  const element = make('div', 'perf drive-block'), fps = make('span', '', formatPerfFps(0)), quality = createSwapText('quality'), size = make('span', '');
  element.append(fps, quality.element, size);
  element.classList.toggle('on', on);
  return {
    element,
    show(next) { element.classList.toggle('on', next); },
    write(rate, tier, width, height) {
      fps.textContent = formatPerfFps(rate);
      quality.set(tier);
      size.textContent = `${width}×${height}`;
    },
  };
}
