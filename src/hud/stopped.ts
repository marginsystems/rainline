import { crashedLately, NoGraphicsError, whenGraphicsReturn } from '../render/graphics-recovery.ts';
import { make, makeButton } from './dom.ts';

export const STOPPED = {
  loading: { title: 'Loading stopped', detail: 'The game did not finish loading. Check your connection, then try again.', button: 'Try again' },
  broken: { title: 'The game stopped', detail: 'Something in the game broke. A restart brings you back.', button: 'Restart' },
  graphics: { title: 'The graphics stopped', detail: 'Your graphics card dropped the picture. A restart brings it back.', button: 'Restart' },
  paused: { title: 'The graphics stopped', detail: 'The browser gives your graphics card a short rest. The game starts again by itself.', button: 'Try now' },
  missing: { title: 'No 3D graphics', detail: 'Turn on graphics acceleration in the settings of this browser, then try again.', button: 'Try again' },
} as const;

export function showStopped(root: HTMLElement, why: keyof typeof STOPPED, restart: () => void = () => window.location.reload(), nextFrame: (show: () => void) => void = (show) => void requestAnimationFrame(show)): void {
  if (root.dataset['stopped']) return;
  const { title, detail, button } = STOPPED[why], sheet = make('div', 'stopped'), again = makeButton({ className: 'primary', label: button, text: button }, restart);
  sheet.setAttribute('role', 'alertdialog');
  sheet.setAttribute('aria-label', title);
  sheet.append(make('h2', 'menu-title', title), make('p', 'stopped-detail', detail), again);
  root.append(sheet);
  root.dataset['stopped'] = 'soon';
  nextFrame(() => {
    root.dataset['stopped'] = 'on';
    again.focus();
  });
}

export function whyStopped(error: unknown, crashed: boolean): keyof typeof STOPPED {
  if (!(error instanceof NoGraphicsError)) return 'loading';
  return crashed ? 'paused' : 'missing';
}

export function explainStop(root: HTMLElement, error: unknown): void {
  console.error(error);
  const why = whyStopped(error, crashedLately());
  showStopped(root, why);
  if (why === 'paused') whenGraphicsReturn(() => window.location.reload());
}
