import type { ChaseView } from '../camera/chase-camera.ts';
import { UNIT_CHOICES, UNITS, speedUnit, type Units } from '../units.ts';
import { createAudioControl, type AudioControl } from './audio-control.ts';
import { controlLines, drawControls, type CourseMoves } from './controls-list.ts';
import { make, makeButton } from './dom.ts';
import { FRAME_RATE_STORAGE_KEY, frameRateWanted } from './frame-rate.ts';
import { createQualityControl, defaultQuality, type QualityControl } from './quality-control.ts';
import { createSegmented, type SegmentOption } from './segmented.ts';
import { createSwapText } from './swap-text.ts';

type Page = 'game' | 'controls';

const PAGES: readonly SegmentOption<Page>[] = [{ value: 'game', label: 'Game' }, { value: 'controls', label: 'Controls' }];
const CAMERAS: readonly SegmentOption<ChaseView>[] = [{ value: 'chase', label: 'Chase' }, { value: 'far', label: 'Far' }, { value: 'hood', label: 'Hood' }, { value: 'cockpit', label: 'Cockpit' }];
const SWITCH: readonly SegmentOption<boolean>[] = [{ value: false, label: 'Off' }, { value: true, label: 'On' }];

export interface SettingsOptions {
  readonly storage: Storage | null;
  readonly tiers: readonly string[];
  readonly touch: boolean;
  readonly moves: CourseMoves;
}

export interface SettingsPanel {
  readonly element: HTMLElement;
  readonly audio: AudioControl;
  readonly quality: QualityControl;
  readonly frameRate: boolean;
  setMoves(moves: CourseMoves): void;
  setSong(station: string, track: string, hasNext: boolean): void;
  showCamera(view: ChaseView): void;
  showWeather(wet: boolean | null): void;
  focus(): void;
  onClose(handler: () => void): void;
  onFrameRate(handler: (on: boolean) => void): void;
  onCamera(handler: (view: ChaseView) => void): void;
  onWeather(handler: (wet: boolean) => void): void;
  onStation(handler: () => void): void;
  onNextSong(handler: () => void): void;
}

function readFrameRate(storage: Storage | null): boolean {
  try {
    return frameRateWanted(storage?.getItem(FRAME_RATE_STORAGE_KEY) ?? null);
  } catch {
    return false;
  }
}

function saveFrameRate(storage: Storage | null, on: boolean): void {
  try {
    storage?.setItem(FRAME_RATE_STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    return;
  }
}

function row(label: string, control: HTMLElement): HTMLElement {
  const element = make('div', 'setting');
  element.append(make('span', 'setting-label', label), control);
  return element;
}

export function createSettingsPanel({ storage, tiers, touch, moves }: SettingsOptions): SettingsPanel {
  const element = make('section', 'menu settings');
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-label', 'Settings');
  const closeHandlers: (() => void)[] = [], stationHandlers: (() => void)[] = [], songHandlers: (() => void)[] = [];

  const back = makeButton({ className: 'icon-button', label: 'Back', icon: 'back' }, () => { for (const handler of closeHandlers) handler(); });
  const head = make('header', 'settings-head');
  const tabs = createSegmented(PAGES, 'game', { label: 'Settings pages', tabs: true });
  head.append(back, make('h2', 'menu-title', 'Settings'), tabs.element);

  const units = createSegmented<Units>(UNIT_CHOICES.map((value) => ({ value, label: speedUnit(value) })), UNITS.current, { label: 'Units' });
  units.onPick((value) => UNITS.set(value));
  UNITS.onChange((value) => units.show(value));
  const audio = createAudioControl(storage);
  const quality = createQualityControl(storage, tiers, defaultQuality(touch));
  const camera = createSegmented(CAMERAS, null, { label: 'Camera' });
  const weather = createSegmented(SWITCH, null, { label: 'Rain' });
  let frameRate = readFrameRate(storage);
  const frames = createSegmented(SWITCH, frameRate, { label: 'Frame rate' });
  frames.onPick((on) => {
    frameRate = on;
    saveFrameRate(storage, on);
  });
  const stationName = createSwapText('field-text'), songName = createSwapText('field-text');
  const station = makeButton({ className: 'field', label: 'Change station', icon: 'swap', text: stationName.element, keepFocus: true }, () => { for (const handler of stationHandlers) handler(); });
  const song = makeButton({ className: 'field', label: 'Next song', icon: 'skip', text: songName.element, keepFocus: true }, () => { for (const handler of songHandlers) handler(); });

  const game = make('div', 'settings-page');
  game.append(
    row('Units', units.element), row('Camera', camera.element), row('Rain', weather.element), row('Volume', audio.element),
    row('Radio', station), row('Song', song), row('Graphics', quality.element), row('Frame rate', frames.element),
  );
  const controls = make('div', 'settings-page');
  let list = drawControls('controls-list', controlLines(moves));
  controls.append(list);
  const pages = make('div', 'settings-pages');
  pages.append(game, controls);
  element.append(head, pages);

  const turnTo = (page: Page): void => {
    element.dataset['page'] = page;
    game.inert = page !== 'game';
    controls.inert = page !== 'controls';
  };
  tabs.onPick(turnTo);
  turnTo('game');

  return {
    element, audio, quality,
    get frameRate() { return frameRate; },
    setMoves(next) {
      const fresh = drawControls('controls-list', controlLines(next));
      list.remove();
      list = fresh;
      controls.append(fresh);
    },
    setSong(stationText, trackText, hasNext) {
      stationName.set(stationText);
      songName.set(trackText || 'No song');
      station.setAttribute('aria-label', `Change station. Now ${stationText}`);
      song.setAttribute('aria-label', trackText ? `Next song. Now ${trackText}` : 'Next song');
      song.disabled = !hasNext;
    },
    showCamera(view) { camera.show(view); },
    showWeather(wet) { weather.show(wet); },
    focus() { back.focus(); },
    onClose(handler) { closeHandlers.push(handler); },
    onFrameRate(handler) { frames.onPick(handler); },
    onCamera(handler) { camera.onPick(handler); },
    onWeather(handler) { weather.onPick(handler); },
    onStation(handler) { stationHandlers.push(handler); },
    onNextSong(handler) { songHandlers.push(handler); },
  };
}
