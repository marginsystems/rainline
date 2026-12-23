import type { CourseShape } from './course-map.ts';
import { drawControls, LOBBY_HINTS } from './controls-list.ts';
import { make, makeButton } from './dom.ts';
import { createPaintPicker, type PaintPicker } from './paint-picker.ts';
import { createRunPicker, startText, type Run, type RunPicker } from './run-picker.ts';
import { createSwapText } from './swap-text.ts';
import { createTrackPicker, type TrackOption, type TrackPicker } from './track-picker.ts';

export interface LobbyOptions {
  readonly tracks: readonly TrackOption[];
  readonly current: string;
  readonly tagline: string;
  readonly courseOf: (id: string) => CourseShape | null;
}

export interface Lobby {
  readonly element: HTMLElement;
  readonly picker: TrackPicker;
  readonly paints: PaintPicker;
  readonly runs: Pick<RunPicker, 'onPick'>;
  setRun(run: Run | null): void;
  setTagline(text: string): void;
  setBusy(busy: boolean): void;
  setReady(ready: boolean): void;
  focusSettings(): void;
  onStart(handler: () => void): void;
  onHover(handler: () => void): void;
  onSettings(handler: () => void): void;
}

export function createLobby({ tracks, current, tagline, courseOf }: LobbyOptions): Lobby {
  const element = make('section', 'menu lobby'), line = createSwapText('tagline', tagline);
  const picker = createTrackPicker(tracks, current, courseOf), paints = createPaintPicker(), runs = createRunPicker();
  picker.element.hidden = tracks.length < 2;
  const startHandlers: (() => void)[] = [], settingsHandlers: (() => void)[] = [];
  const startLabel = createSwapText('start-label', 'Loading');
  const start = makeButton({ className: 'primary start', label: 'Race', text: startLabel.element }, () => { for (const handler of startHandlers) handler(); });
  start.disabled = true;
  let run: Run | null = null, ready = false;
  const nameStart = (): void => {
    const text = ready ? startText(run) : 'Loading';
    startLabel.set(text);
    start.setAttribute('aria-label', text);
  };
  const settings = makeButton({ className: 'secondary', label: 'Settings', icon: 'settings', text: 'Settings' }, () => { for (const handler of settingsHandlers) handler(); });
  const actions = make('div', 'menu-actions');
  actions.append(start, settings);
  element.append(make('h1', 'title', 'RAINLINE'), line.element, picker.element, paints.element, runs.element, actions, drawControls('keys', LOBBY_HINTS));
  return {
    element, picker, paints, runs,
    setRun(next) {
      run = next;
      runs.show(next);
      nameStart();
    },
    setTagline(text) { line.set(text); },
    setBusy(busy) { paints.element.inert = picker.element.inert = busy; },
    setReady(next) {
      ready = next;
      start.disabled = !next;
      nameStart();
    },
    focusSettings() { settings.focus(); },
    onStart(handler) { startHandlers.push(handler); },
    onHover(handler) { start.addEventListener('pointerenter', handler); },
    onSettings(handler) { settingsHandlers.push(handler); },
  };
}
