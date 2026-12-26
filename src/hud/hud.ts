import { createCraftCalls, forkSide, headedFor } from '../../sim/mirage/craft-calls.ts';
import type { TrackLayout } from '../../sim/track.ts';
import type { ChaseView } from '../camera/chase-camera.ts';
import { springEasing, springSeconds, UI_SPRINGS } from '../ui-spring.ts';
import { QUALITY_TIERS } from '../render/quality.ts';
import { UNITS } from '../units.ts';
import type { VenueId } from '../world/venue.ts';
import { createAccountMenu } from './account-menu.ts';
import type { AudioSetting } from './audio-control.ts';
import { createCallOrder } from './call-order.ts';
import { createCallouts, type DriftView, type ToastTone } from './callouts.ts';
import { courseShape, createCourseMap, type CourseShape, type MapRival } from './course-map.ts';
import { make } from './dom.ts';
import { createFrameRate } from './frame-rate.ts';
import { createJumpGuide } from './jump-guide.ts';
import { createLobby } from './lobby.ts';
import type { PaintOption } from './paint-picker.ts';
import { createPauseMenu, type PauseChoice } from './pause-menu.ts';
import type { QualityChoice } from './quality-control.ts';
import { createResultsPanel, type ResultsPanel } from './results-panel.ts';
import type { Run } from './run-picker.ts';
import { clockText, createLapReadout, createScoreReadout, lapCount, lapNow, type LapView, type ScoreView } from './race-readout.ts';
import { createRivalGap } from './rival-gap.ts';
import { createRadioToast } from './radio-toast.ts';
import { createSettingsPanel } from './settings-panel.ts';
import { createSpeedCluster, type ClusterView } from './speed-cluster.ts';
import type { Route } from '../road-route.ts';
import type { TrackOption } from './track-picker.ts';
import { createWayHints } from './way-hints.ts';

export type { ToastTone } from './callouts.ts';
export type { PauseChoice } from './pause-menu.ts';
export type GameMode = 'boot' | 'lobby' | 'countdown' | 'racing' | 'paused' | 'finished' | 'results' | 'leaving';

export interface CourseOption extends TrackOption {
  readonly layout?: TrackLayout;
}

export interface HudTracks {
  readonly current: VenueId;
  readonly options: readonly CourseOption[];
  readonly tagline: string;
  readonly kicks: boolean;
  readonly paints?: readonly PaintOption[];
  readonly currentPaint?: string;
  readonly run?: Run | null;
}

export interface HudView extends ClusterView, LapView, ScoreView, DriftView {
  readonly courseShare?: number;
  readonly route?: Route | undefined;
  readonly rivals: readonly MapRival[];
  readonly distance: number;
  readonly jumpStation: number | null;
}

export interface HudVenueUpdate {
  readonly current: VenueId;
  readonly tagline: string;
  readonly kicks?: boolean;
  readonly paints?: readonly PaintOption[];
  readonly currentPaint?: string;
}

export interface Hud {
  setMode(mode: GameMode): void;
  showMenu(): void;
  setReady(): void;
  setShare(share: number): void;
  setLoading(loading: boolean): void;
  setVenue(venue: HudVenueUpdate): void;
  onStart(handler: () => void): void;
  onHover(handler: () => void): void;
  onPaint(handler: (id: string) => void): void;
  setRun(run: Run | null): void;
  onRun(handler: (run: Run) => void): void;
  behindVeil(change: () => void): void;
  setVeil(on: boolean): void;
  onTrack(handler: (id: string) => void): void;
  onPause(handler: (choice: Exclude<PauseChoice, 'settings'>) => void): void;
  readonly settingsOpen: boolean;
  closeSettings(): boolean;
  onRadioStation(handler: () => void): void;
  onRadioNext(handler: () => void): void;
  setRadio(station: string, track: string, hasNext: boolean, announce?: boolean): void;
  setCamera(view: ChaseView): void;
  onCamera(handler: (view: ChaseView) => void): void;
  setWeather(wet: boolean | null): void;
  onWeather(handler: (wet: boolean) => void): void;
  update(view: HudView, dt: number): void;
  countdown(text: string, seconds?: number): void;
  announce(text: string): void;
  readonly results: ResultsPanel;
  toast(text: string, tone: ToastTone): void;
  driftBanked(): void;
  driftFailed(): void;
  readonly audio: AudioSetting;
  onAudio(handler: (setting: AudioSetting) => void): void;
  toggleMute(): AudioSetting;
  readonly quality: QualityChoice;
  onQuality(handler: (choice: QualityChoice) => void): void;
  setQuality(choice: QualityChoice): void;
  perf(fps: number, quality: string, width: number, height: number): void;
}

const HUD = {
  textSeconds: 1 / 30,
  swipeMs: 420,
  swipe: [{ opacity: 0, transform: 'translateX(-10%)' }, { opacity: 0.52, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(10%)' }],
  banked: [{ transform: 'scale(1.3)', color: 'var(--accent)' }, { transform: 'scale(1)' }],
  failed: [{ transform: 'translateX(-10px)' }, { transform: 'translateX(0)' }],
} as const;

const scoreLabel = (kicks: boolean): string => (kicks ? 'Bumps' : 'Best drift');

export function pauseDetail(course: string, view: LapView | null): string {
  return view ? `${course}  ·  Lap ${lapNow(view)}${lapCount(view)}  ·  ${clockText(view.lapSeconds)}` : course;
}

export const pageTitle = (tagline: string): string => `Rainline · ${tagline}`;

function localStorageOrNull(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function corner(name: string, ...children: HTMLElement[]): HTMLElement {
  const element = make('div', `corner ${name}`);
  element.append(...children);
  return element;
}

export function createHud(root: HTMLElement, tracks: HudTracks): Hud {
  const touch = window.matchMedia('(pointer: coarse)').matches;
  document.title = pageTitle(tracks.tagline);
  root.className = 'hud';
  Object.assign(root.dataset, { mode: 'boot', loading: 'on', course: tracks.current });
  const courses = new Map<string, CourseShape>();
  for (const { id, layout } of tracks.options) if (layout) courses.set(id, courseShape(layout));
  const courseOf = (id: string): CourseShape | null => courses.get(id) ?? null;
  const flies = (id: string): boolean => courseOf(id)?.branch !== undefined;
  const nameOf = (id: string): string => tracks.options.find((option) => option.id === id)?.name ?? '';

  const lobby = createLobby({ tracks: tracks.options, current: tracks.current, tagline: tracks.tagline, courseOf, run: tracks.run ?? null });
  lobby.paints.fill(tracks.paints ?? [], tracks.currentPaint);
  const pause = createPauseMenu(), results = createResultsPanel();
  const settings = createSettingsPanel({ storage: localStorageOrNull(), tiers: QUALITY_TIERS.map((tier) => tier.name), touch, moves: { kicks: tracks.kicks, flies: flies(tracks.current) } });
  const cluster = createSpeedCluster(), map = createCourseMap(), lap = createLapReadout(), score = createScoreReadout(scoreLabel(tracks.kicks));
  const jump = createJumpGuide(), gap = createRivalGap();
  const hints = createWayHints(touch), callouts = createCallouts(touch, hints.element), craftCalls = createCraftCalls(), radio = createRadioToast(), frameRate = createFrameRate(settings.frameRate);
  const order = createCallOrder(({ text, tone }) => callouts.toast(text, tone)), toast = (text: string, tone: ToastTone): void => order.offer('race', { text, tone });
  const swipe = make('div', 'venue-swipe');
  let veilTimer = 0;
  map.setCourse(courseOf(tracks.current));
  settings.onFrameRate((on) => frameRate.show(on));
  const accountMenu = createAccountMenu(toast);
  root.append(
    make('div', 'shade'), make('div', 'veil'), make('div', 'corner-shade'), swipe, root.querySelector<HTMLElement>('.boot-loader') ?? make('div', 'boot-loader', 'Loading'),
    corner('top-left', lap.element, frameRate.element), corner('top-right', score.element), corner('bottom-left', radio.element, gap.element, map.element), corner('bottom-right', jump.element, cluster.damage, cluster.element),
    callouts.element, callouts.countdownElement, callouts.announceElement, lobby.element, pause.element, results.element, settings.element, make('div', 'curtain'), ...accountMenu ? [accountMenu.element] : [],
  );

  let mode: GameMode = 'boot', course: string = tracks.current;
  let readyShown = false, settingsOpen = false, byKeyboard = false, backToButton = false, textDue = 0;
  let last: HudView | null = null, elapsed = 0, branches = flies(tracks.current);

  const inMenu = (): boolean => mode === 'boot' || mode === 'lobby';
  const arrange = (): void => {
    lobby.element.inert = !inMenu() || settingsOpen;
    pause.element.inert = mode !== 'paused' || settingsOpen;
    settings.element.inert = !settingsOpen;
    if (mode !== 'results') results.arm(false);
    if (settingsOpen) root.dataset['panel'] = 'settings';
    else delete root.dataset['panel'];
  };
  const openSettings = (open: boolean): void => {
    settingsOpen = open;
    arrange();
    if (open) {
      backToButton = byKeyboard;
      settings.focus();
    } else if (mode === 'paused') pause.focus(backToButton ? 'settings' : 'resume');
    else if (inMenu() && backToButton) lobby.focusSettings();
  };
  lobby.onSettings(() => openSettings(true));
  pause.onPick((choice) => { if (choice === 'settings') openSettings(true); });
  settings.onClose(() => openSettings(false));
  window.addEventListener('keydown', () => { byKeyboard = true; }, true);
  window.addEventListener('pointerdown', () => { byKeyboard = false; }, true);
  arrange();

  const pulse = (element: HTMLElement, frames: readonly Keyframe[]): void => {
    element.animate([...frames], { duration: springSeconds(UI_SPRINGS.bouncy) * 1000, easing: springEasing(UI_SPRINGS.bouncy) });
  };

  return {
    setMode(next) {
      const before = mode;
      mode = next;
      settingsOpen = settingsOpen && (inMenu() || mode === 'paused');
      root.dataset['mode'] = next;
      arrange();
      if (!inMenu()) accountMenu?.close();
      if (next === 'paused' || next === 'results') {
        order.clear();
        callouts.clear();
      }
      if (next !== 'racing') hints.write(null, false);
      if (next === 'paused') {
        pause.describe(pauseDetail(nameOf(course), last));
        pause.focus('resume');
      }
      if (before !== 'paused' && (next === 'countdown' || (next === 'racing' && before !== 'countdown'))) radio.show();
    },
    showMenu() {
      if (readyShown) return;
      void lobby.element.offsetWidth;
      root.dataset['loading'] = 'world';
      lobby.setBusy(true);
    },
    setReady() {
      readyShown = true;
      delete root.dataset['loading'];
      lobby.setBusy(false);
      lobby.setReady(true);
    },
    setShare: lobby.setShare,
    setLoading(loading) {
      if (loading) root.dataset['loading'] = 'world';
      else delete root.dataset['loading'];
      lobby.setBusy(loading);
      lobby.setReady(!loading);
    },
    setVenue(venue) {
      const kicks = Boolean(venue.kicks);
      course = venue.current;
      root.dataset['course'] = course;
      lobby.picker.setCurrent(course);
      lobby.setTagline(venue.tagline);
      document.title = pageTitle(venue.tagline);
      lobby.paints.fill(venue.paints ?? [], venue.currentPaint);
      score.setLabel(scoreLabel(kicks));
      map.setCourse(courseOf(course));
      branches = flies(course);
      settings.setMoves({ kicks, flies: branches });
      if (readyShown) swipe.animate([...HUD.swipe], { duration: HUD.swipeMs, easing: springEasing(UI_SPRINGS.smooth) });
    },
    onStart: lobby.onStart,
    onHover: lobby.onHover,
    onPaint: lobby.paints.onPick,
    setRun: lobby.setRun,
    onRun: lobby.runs.onPick,
    behindVeil(change) {
      root.dataset['veil'] = 'on';
      window.clearTimeout(veilTimer);
      veilTimer = window.setTimeout(() => {
        change();
        delete root.dataset['veil'];
      }, springSeconds(UI_SPRINGS.smooth) * 1000);
    },
    setVeil(on) {
      window.clearTimeout(veilTimer);
      if (on) root.dataset['veil'] = 'on';
      else delete root.dataset['veil'];
    },
    onTrack: lobby.picker.onChange,
    onPause(handler) { pause.onPick((choice) => { if (choice !== 'settings') handler(choice); }); },
    get settingsOpen() { return settingsOpen; },
    closeSettings() {
      if (!settingsOpen) return false;
      openSettings(false);
      return true;
    },
    onRadioStation: settings.onStation,
    onRadioNext: settings.onNextSong,
    setRadio(station, track, hasNext, announce = false) {
      settings.setSong(station, track, hasNext);
      radio.setSong(station, track);
      if (announce) radio.show();
    },
    setCamera: settings.showCamera,
    onCamera: settings.onCamera,
    setWeather: settings.showWeather,
    onWeather: settings.onWeather,
    update(view, dt) {
      last = view;
      cluster.sweep(view, dt);
      map.update(view.courseShare ?? 0, dt, view.lap > 0, view.rivals, view.route);
      score.roll(view, dt);
      elapsed += dt;
      const call = view.route && craftCalls.step(view.route);
      if (call && mode === 'racing') order.offer('craft', call);
      order.step(dt);
      textDue -= dt;
      if (textDue > 0) return;
      textDue = HUD.textSeconds;
      jump.update(view.route && headedFor(view.route) === 'left' ? null : view.jumpStation, view.speedKmh, UNITS.current, elapsed);
      elapsed = 0;
      gap.write(view.rivals, view.place?.now ?? 1, view.distance, UNITS.current);
      cluster.write(view);
      lap.write(view);
      score.write(view);
      callouts.write(view, mode === 'racing');
      const place = mode === 'racing' && branches ? view.route : undefined;
      hints.write(place ? forkSide(place, view.lap) : null, place !== undefined && craftCalls.tips(place));
    },
    countdown: callouts.countdown,
    announce: callouts.announce,
    results,
    toast,
    driftBanked() { pulse(score.total, HUD.banked); },
    driftFailed() { pulse(score.element, HUD.failed); },
    get audio() { return settings.audio.setting; },
    onAudio: settings.audio.onChange,
    toggleMute: settings.audio.toggleMute,
    get quality() { return settings.quality.choice; },
    onQuality: settings.quality.onChange,
    setQuality: settings.quality.set,
    perf: frameRate.write,
  };
}
