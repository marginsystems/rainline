import { make, makeButton } from './dom.ts';
import { createSwapText } from './swap-text.ts';

const WAITING = 'Loading';

export interface StartButton {
  readonly element: HTMLButtonElement;
  setShare(share: number): void;
  setReady(text: string | null): void;
}

function createFace() {
  const element = make('span', 'start-face'), label = createSwapText('start-label', WAITING), share = make('span', 'start-share', '0%');
  element.append(label.element, share);
  return { element, label, share };
}

export function createStartButton(onPress: () => void): StartButton {
  const under = createFace(), over = createFace(), fill = make('span', 'start-fill'), element = makeButton({ className: 'primary start', label: WAITING, text: under.element }, onPress);
  fill.setAttribute('aria-hidden', 'true');
  fill.append(over.element);
  element.append(fill);
  element.disabled = true;
  const fillTo = (share: number, text: string): void => {
    element.style.setProperty('--share', share.toFixed(3));
    for (const face of [under, over]) face.share.textContent = text;
  };
  const setShare = (share: number): void => fillTo(share, `${Math.floor(share * 100)}%`);
  return {
    element,
    setShare,
    setReady(text) {
      element.disabled = text === null;
      if (text === null) fillTo(0, '');
      else setShare(1);
      for (const { label } of [under, over]) label.set(text ?? WAITING);
      element.setAttribute('aria-label', text ?? WAITING);
    },
  };
}
