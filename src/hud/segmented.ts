import { make, moveIndex } from './dom.ts';

export interface SegmentOption<T> {
  readonly value: T;
  readonly label: string;
  readonly title?: string;
}

export interface Segmented<T> {
  readonly element: HTMLElement;
  readonly value: T | null;
  show(value: T | null): void;
  onPick(handler: (value: T) => void): void;
}

export interface SegmentedLook {
  readonly label: string;
  readonly tabs?: boolean;
}

export function createSegmented<T>(options: readonly SegmentOption<T>[], first: T | null, { label, tabs = false }: SegmentedLook): Segmented<T> {
  const element = make('div', 'segmented');
  element.setAttribute('role', tabs ? 'tablist' : 'radiogroup');
  element.setAttribute('aria-label', label);
  element.style.setProperty('--count', String(options.length));
  const handlers: ((value: T) => void)[] = [];
  const marked = tabs ? 'aria-selected' : 'aria-checked';
  let at = -1;

  const pick = (index: number): void => {
    const option = options[index];
    if (!option || index === at) return;
    mark(index);
    for (const handler of handlers) handler(option.value);
  };
  const buttons = options.map((option, index) => {
    const button = make('button', 'segment', option.label);
    button.type = 'button';
    button.setAttribute('role', tabs ? 'tab' : 'radio');
    if (option.title) button.setAttribute('aria-label', option.title);
    button.addEventListener('click', () => pick(index));
    button.addEventListener('keydown', (event) => {
      const next = moveIndex(event.key, index, options.length);
      if (next === null) return;
      event.preventDefault();
      event.stopPropagation();
      buttons[next]?.focus();
      pick(next);
    });
    return button;
  });
  const mark = (index: number): void => {
    at = index;
    element.style.setProperty('--at', String(Math.max(0, index)));
    element.classList.toggle('unset', index < 0);
    buttons.forEach((button, i) => {
      button.setAttribute(marked, String(i === index));
      button.tabIndex = i === Math.max(0, index) ? 0 : -1;
    });
  };
  element.append(make('i', 'segmented-thumb'), ...buttons);
  mark(options.findIndex((option) => option.value === first));

  return {
    element,
    get value() { return options[at]?.value ?? null; },
    show(value) { mark(options.findIndex((option) => option.value === value)); },
    onPick(handler) { handlers.push(handler); },
  };
}
