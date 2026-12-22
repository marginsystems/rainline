import { make, makeButton, moveIndex } from './dom.ts';
import { drawControls } from './controls-list.ts';
import { createSwapText } from './swap-text.ts';

export type PauseChoice = 'resume' | 'restart' | 'settings' | 'lobby';

const CHOICES: readonly (readonly [PauseChoice, string])[] = [['resume', 'Resume'], ['restart', 'Restart'], ['settings', 'Settings'], ['lobby', 'Back to lobby']];

export interface PauseMenu {
  readonly element: HTMLElement;
  describe(text: string): void;
  focus(choice: PauseChoice): void;
  onPick(handler: (choice: PauseChoice) => void): void;
}

export function createPauseMenu(): PauseMenu {
  const element = make('section', 'menu pause'), detail = createSwapText('menu-detail'), list = make('div', 'pause-list');
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Paused');
  const handlers: ((choice: PauseChoice) => void)[] = [];
  const buttons = CHOICES.map(([choice, label], index) => {
    const button = makeButton({ className: index === 0 ? 'primary' : 'secondary', label, text: label }, () => { for (const handler of handlers) handler(choice); });
    button.addEventListener('keydown', (event) => {
      const next = moveIndex(event.key, index, CHOICES.length);
      if (next === null) return;
      event.preventDefault();
      event.stopPropagation();
      buttons[next]?.focus();
    });
    return button;
  });
  list.append(...buttons);
  element.append(make('h2', 'menu-title', 'Paused'), detail.element, list, drawControls('keys', [{ keys: ['Esc'], action: 'Resume' }]));
  return {
    element,
    describe(text) { detail.set(text); },
    focus(choice) { buttons[CHOICES.findIndex(([name]) => name === choice)]?.focus(); },
    onPick(handler) { handlers.push(handler); },
  };
}
