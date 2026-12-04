import { createSwapText } from './swap-text.ts';

export interface RadioControl {
  readonly element: HTMLElement;
  setDisplay(station: string, track: string, hasNext: boolean): void;
  onStation(handler: () => void): void;
  onNext(handler: () => void): void;
}

function button(className: string, text: string, title: string): HTMLButtonElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = className;
  element.textContent = text;
  element.title = title;
  element.setAttribute('aria-label', title);
  return element;
}

export function createRadioControl(): RadioControl {
  const element = document.createElement('div');
  element.className = 'panel radio';

  const meta = document.createElement('div');
  meta.className = 'radio-meta';
  const station = createSwapText('radio-station', '');
  const track = createSwapText('radio-track', '');
  meta.append(station.element, track.element);

  const actions = document.createElement('div');
  actions.className = 'radio-actions';
  const tuneButton = button('radio-btn', 'FM', 'Next station (Q)');
  const nextButton = button('radio-btn', '››', 'Next track (E)');
  actions.append(tuneButton, nextButton);

  element.append(meta, actions);

  const stationHandlers: (() => void)[] = [];
  const nextHandlers: (() => void)[] = [];

  tuneButton.addEventListener('click', () => {
    tuneButton.blur();
    for (const handler of stationHandlers) handler();
  });
  nextButton.addEventListener('click', () => {
    nextButton.blur();
    for (const handler of nextHandlers) handler();
  });

  return {
    element,
    setDisplay(stationLabel, trackLabel, hasNext) {
      station.set(stationLabel);
      track.set(trackLabel);
      nextButton.disabled = !hasNext;
      element.classList.toggle('off', trackLabel.length === 0);
    },
    onStation(handler) { stationHandlers.push(handler); },
    onNext(handler) { nextHandlers.push(handler); },
  };
}
