export interface TrackOption {
  readonly id: string;
  readonly name: string;
}

export interface TrackPicker {
  readonly element: HTMLElement;
  setCurrent(id: string): void;
  onChange(handler: (id: string) => void): void;
}

export function createTrackPicker(options: readonly TrackOption[], current: string): TrackPicker {
  const handlers: ((id: string) => void)[] = [];
  const element = document.createElement('div');
  element.className = 'tracks';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', 'Track');
  let active = current;
  const buttons: { readonly id: string; readonly button: HTMLButtonElement }[] = [];
  const syncActive = (id: string): void => {
    active = id;
    for (const entry of buttons) {
      entry.button.classList.toggle('active', entry.id === active);
      entry.button.setAttribute('aria-pressed', String(entry.id === active));
    }
  };
  for (const option of options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'track-option';
    button.textContent = option.name;
    button.addEventListener('click', () => {
      button.blur();
      if (option.id === active) return;
      for (const handler of handlers) handler(option.id);
    });
    buttons.push({ id: option.id, button });
    element.append(button);
  }
  syncActive(current);
  return {
    element,
    setCurrent: syncActive,
    onChange(handler) { handlers.push(handler); },
  };
}
