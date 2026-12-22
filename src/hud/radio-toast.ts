import { make } from './dom.ts';
import { createHudIcon } from './icons.ts';
import { createSwapText } from './swap-text.ts';

export const RADIO_TOAST = {
  seconds: 4.5,
} as const;

export interface RadioToast {
  readonly element: HTMLElement;
  setSong(station: string, track: string): void;
  show(): void;
}

export function createRadioToast(): RadioToast {
  const element = make('div', 'radio'), words = make('div', 'radio-words');
  const track = createSwapText('radio-track'), station = createSwapText('radio-station');
  words.append(track.element, station.element);
  element.append(createHudIcon('radio'), words);
  let timer = 0;
  return {
    element,
    setSong(stationName, trackName) {
      track.set(trackName || stationName);
      station.set(trackName ? stationName : '');
    },
    show() {
      element.classList.add('on');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => element.classList.remove('on'), RADIO_TOAST.seconds * 1000);
    },
  };
}
