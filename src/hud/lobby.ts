import type { CourseShape } from './course-map.ts';
import { drawControls, LOBBY_HINTS } from './controls-list.ts';
import { make, makeButton } from './dom.ts';
import { createMakerCredit } from './maker-credit.ts';
import { createPaintPicker, type PaintPicker } from './paint-picker.ts';
import { createRunPicker, startText, type Run, type RunPicker } from './run-picker.ts';
import { createStartButton } from './start-button.ts';
import { createSwapText } from './swap-text.ts';
import { createTrackPicker, type TrackOption, type TrackPicker } from './track-picker.ts';

export interface LobbyOptions {
  readonly tracks: readonly TrackOption[];
  readonly current: string;
  readonly tagline: string;
  readonly courseOf: (id: string) => CourseShape | null;
  readonly run?: Run | null;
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
  setShare(share: number): void;
  focusSettings(): void;
  onStart(handler: () => void): void;
  onHover(handler: () => void): void;
  onSettings(handler: () => void): void;
}

export function createLobby({ tracks, current, tagline, courseOf, run: first = null }: LobbyOptions): Lobby {
  const element = make('section', 'menu lobby'), line = createSwapText('tagline', tagline);
  const picker = createTrackPicker(tracks, current, courseOf), paints = createPaintPicker(), runs = createRunPicker(first);
  picker.element.hidden = tracks.length < 2;
  const startHandlers: (() => void)[] = [], settingsHandlers: (() => void)[] = [];
  const start = createStartButton(() => { for (const handler of startHandlers) handler(); });
  let run: Run | null = first, ready = false;
  const settings = makeButton({ className: 'secondary', label: 'Settings', icon: 'settings', text: 'Settings' }, () => { for (const handler of settingsHandlers) handler(); });
  const actions = make('div', 'menu-actions');
  actions.append(start.element, settings);
  element.append(make('h1', 'title', 'RAINLINE'), line.element, picker.element, paints.element, runs.element, actions, drawControls('keys', LOBBY_HINTS), createMakerCredit());
  const setRun = (next: Run | null): void => {
    run = next;
    runs.show(next);
    runs.element.inert = !ready || run === null;
    if (ready) start.setReady(startText(run));
  };
  runs.onPick(setRun);
  return {
    element, picker, paints, runs, setRun,
    setTagline(text) { line.set(text); },
    setBusy(busy) { paints.element.inert = picker.element.inert = busy; },
    setReady(next) {
      ready = next;
      runs.element.inert = !ready || run === null;
      start.setReady(next ? startText(run) : null);
    },
    setShare: start.setShare,
    focusSettings() { settings.focus(); },
    onStart(handler) { startHandlers.push(handler); },
    onHover(handler) { start.element.addEventListener('pointerenter', handler); },
    onSettings(handler) { settingsHandlers.push(handler); },
  };
}
