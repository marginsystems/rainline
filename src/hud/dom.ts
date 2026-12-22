import { createHudIcon, type HudIconName } from './icons.ts';

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

export interface ButtonLook {
  readonly className: string;
  readonly label: string;
  readonly icon?: HudIconName;
  readonly text?: HTMLElement | string;
  readonly keepFocus?: boolean;
}

export function makeButton({ className, label, icon, text, keepFocus }: ButtonLook, onPress: () => void): HTMLButtonElement {
  const button = make('button', className);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  if (text) button.append(text);
  if (icon) button.append(createHudIcon(icon));
  button.addEventListener('click', () => {
    if (!keepFocus) button.blur();
    onPress();
  });
  return button;
}

export type ListMove = 'next' | 'previous' | 'first' | 'last';

const MOVES: Readonly<Partial<Record<string, ListMove>>> = {
  ArrowRight: 'next', ArrowDown: 'next', ArrowLeft: 'previous', ArrowUp: 'previous', Home: 'first', End: 'last',
};

export function moveIndex(key: string, index: number, count: number): number | null {
  const move = MOVES[key];
  if (!move || count < 1) return null;
  if (move === 'first') return 0;
  if (move === 'last') return count - 1;
  return (index + (move === 'next' ? 1 : -1) + count) % count;
}
