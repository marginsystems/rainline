import { CAR } from '../../sim/car.ts';
import { formatLapTime } from '../../sim/race.ts';
import type { CarTuneId } from '../../sim/tuning.ts';
import { springEasing, springSeconds, stepSpring, UI_SPRINGS, type SpringState } from '../ui-spring.ts';
import { QUALITY_TIERS } from '../render/quality.ts';
import type { VenueId } from '../world/venue.ts';
import { createAccountMenu } from './account-menu.ts';
import { createAudioControl, type AudioSetting } from './audio-control.ts';
import { createCoastlineLink, showsCoastlineLink } from './coastline-link.ts';
import { createHudIcon, type HudIconName } from './icons.ts';
import { createLobbyBackdrop } from './lobby-backdrop.ts';
import { createQualityControl, defaultQuality, type QualityChoice } from './quality-control.ts';
import { createRadioControl } from './radio-control.ts';
import { createSwapText } from './swap-text.ts';
import { createTrackPicker, type TrackOption } from './track-picker.ts';
import { createTrafficControl, type TrafficDensity } from './traffic-control.ts';
import { createTuneControl } from './tune-control.ts';

export type GameMode = 'boot' | 'lobby' | 'countdown' | 'racing' | 'leaving';

export interface PaintOption {
  readonly id: string;
  readonly name: string;
  readonly swatch: string;
}

export interface HudTracks {
  readonly options: readonly TrackOption[];
  readonly current: VenueId;
  readonly tagline: string;
  readonly kicks: boolean;
  readonly paints?: readonly PaintOption[];
  readonly currentPaint?: string;
  readonly showBackdrop?: boolean;
}
export type ToastTone = 'good' | 'best' | 'bad';

export interface HudView {
  readonly speedKmh: number;
  readonly gear: number;
  readonly reversing: boolean;
  readonly rpm: number;
  readonly boost: number;
  readonly boosting: boolean;
  readonly boostCooldown?: number;
  readonly damage: number;
  readonly lap: number;
  readonly lapSeconds: number;
  readonly lastLap: number | null;
  readonly bestLap: number | null;
  readonly driftPoints: number;
  readonly driftMultiplier: number;
  readonly driftActive: boolean;
  readonly total: number;
  readonly bestDrift: number;
  readonly wrongWay?: boolean;
  readonly drafting?: boolean;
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
  setVenue(venue: HudVenueUpdate): void;
  onStart(handler: () => void): void;
  onHover(handler: () => void): void;
  onTrack(handler: (id: string) => void): void;
  onPaint(handler: (id: string) => void): void;
  onRadioStation(handler: () => void): void;
  onRadioNext(handler: () => void): void;
  setRadio(station: string, track: string, hasNext: boolean): void;
  update(view: HudView, dt: number): void;
  countdown(text: string): void;
  toast(text: string, tone: ToastTone): void;
  driftBanked(): void;
  driftFailed(): void;
  readonly audio: AudioSetting;
  onAudio(handler: (setting: AudioSetting) => void): void;
  toggleMute(): AudioSetting;
  readonly quality: QualityChoice;
  onQuality(handler: (choice: QualityChoice) => void): void;
  setQuality(choice: QualityChoice): void;
  readonly traffic: TrafficDensity;
  onTraffic(handler: (density: TrafficDensity) => void): void;
  readonly tune: CarTuneId;
  onTune(handler: (tune: CarTuneId) => void): void;
  perf(fps: number, quality: string, width: number, height: number): void;
}

const KEYS: readonly (readonly [string, string])[] = [
  ['W / ↑', 'Throttle'], ['S / ↓', 'Brake'], ['A D / ← →', 'Steer'], ['Space', 'Handbrake'],
  ['Shift', 'Nitro'], ['V', 'Camera'], ['Q / E', 'Radio'], ['Mouse', 'Look around'], ['R', 'Reset'],
  ['T', 'Weather'], ['M', 'Mute'], ['H', 'Horn'], ['G', 'Graphics'], ['Esc / P', 'Lobby'],
];

const LOOK_BACK_KEYS: readonly (readonly [string, string])[] = [['Right click / C', 'Look back']];
const BUMP_KEYS: readonly (readonly [string, string])[] = [['Z', 'Bump left'], ['C', 'Bump right'], ['Right click', 'Look back']];

const HUD = {
  toastSeconds: 2.2,
  countdownSeconds: 0.9,
  textSeconds: 1 / 30,
  redlineRpm: 0.88,
  rpmIdleK: 0.9,
  rpmMaxK: 8.5,
  damageVisible: 0.01,
  damageWarn: 0.35,
  damageCritical: 0.7,
  boostFullMark: 0.985,
} as const;

export type NitroState = 'firing' | 'cooling' | 'refill' | 'ready';

const NITRO_LABELS: Record<NitroState, string> = {
  firing: 'BOOST',
  cooling: 'COOLING',
  refill: 'REFILL',
  ready: 'READY',
};

export function nitroStateOf(boost: number, boosting: boolean, cooldown: number): NitroState {
  if (boosting) return 'firing';
  if (cooldown > 0) return 'cooling';
  if (boost < CAR.boostMinToFire) return 'refill';
  return 'ready';
}

export function meterScaleText(value: number): string {
  const clamped = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  return `scaleX(${clamped.toFixed(3)})`;
}

export function formatPerfFps(fps: number): string {
  return Number.isFinite(fps) && fps > 0 ? `${Math.round(fps)} fps` : '-- fps';
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  if (text) element.textContent = text;
  return element;
}

function makeMeter(icon: HudIconName, title: string, barClass: string, initialStatus: string): {
  readonly root: HTMLDivElement;
  readonly bar: HTMLDivElement;
  readonly fill: HTMLElement;
  readonly status: HTMLSpanElement;
} {
  const root = make('div', `meter ${barClass}-meter`);
  const head = make('div', 'meter-head');
  const titleWrap = make('span', 'meter-title');
  titleWrap.append(createHudIcon(icon, 'hud-icon meter-icon'), make('span', 'label', title));
  const status = make('span', 'meter-status', initialStatus);
  head.append(titleWrap, status);
  const bar = make('div', `bar ${barClass}`);
  const fill = make('i', '');
  bar.append(fill);
  root.append(head, bar);
  return { root, bar, fill, status };
}

function localStorageOrNull(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function createHud(root: HTMLElement, tracks: HudTracks): Hud {
  root.className = 'hud';
  root.dataset['mode'] = 'boot';
  root.dataset['loading'] = 'on';
  const backdrop = tracks.showBackdrop
    ? createLobbyBackdrop(root, tracks.current, tracks.currentPaint, (id) => {
      markPaint(id);
      for (const handler of paintHandlers) handler(id);
    })
    : null;

  const shade = make('div', 'shade');
  const swipe = make('div', 'venue-swipe');
  const bootLoader = make('div', 'boot-loader', 'Loading…');
  const lobby = make('section', 'lobby');
  const start = make('button', 'start');
  start.type = 'button';
  start.disabled = true;
  const startLabel = createSwapText('start-label', 'Loading');
  start.append(startLabel.element);
  const keys = make('ul', 'keys');
  const fillKeys = (kicks: boolean): void => {
    keys.replaceChildren(...[...KEYS, ...(kicks ? BUMP_KEYS : LOOK_BACK_KEYS)].map(([key, action]) => {
      const item = document.createElement('li');
      item.append(make('b', '', key), action);
      return item;
    }));
  };
  fillKeys(Boolean(tracks.kicks));
  const picker = createTrackPicker(tracks.options, tracks.current);
  const paintHandlers: ((id: string) => void)[] = [];
  const paintRow = make('div', 'paints');
  const paintButtons: { id: string; button: HTMLButtonElement }[] = [];
  const markPaint = (id: string): void => {
    for (const entry of paintButtons) entry.button.classList.toggle('active', entry.id === id);
  };
  const fillPaints = (paints: readonly PaintOption[] | undefined, currentPaint: string | undefined): void => {
    paintButtons.length = 0;
    paintRow.replaceChildren();
    if (!paints || paints.length === 0) {
      paintRow.hidden = true;
      return;
    }
    paintRow.hidden = false;
    for (const paint of paints) {
      const button = make('button', 'paint-swatch');
      button.type = 'button';
      button.title = paint.name;
      button.setAttribute('aria-label', paint.name);
      button.style.setProperty('--swatch', paint.swatch);
      button.classList.toggle('active', paint.id === currentPaint);
      button.addEventListener('click', () => {
        button.blur();
        markPaint(paint.id);
        backdrop?.setPaint(paint.id);
        for (const handler of paintHandlers) handler(paint.id);
      });
      paintButtons.push({ id: paint.id, button });
      paintRow.append(button);
    }
  };
  fillPaints(tracks.paints, tracks.currentPaint);
  const tagline = createSwapText('tagline', tracks.tagline);
  lobby.append(make('h1', 'title', 'RAINLINE'), tagline.element, picker.element, paintRow, start);
  if (showsCoastlineLink(import.meta.env.MODE, window)) lobby.append(createCoastlineLink());
  lobby.append(keys);
  const curtain = make('div', 'curtain');

  const lap = make('div', 'panel lap');
  const lapNumber = createSwapText('lap-number', '1');
  const lapHead = make('div', 'label panel-head');
  lapHead.append(createHudIcon('lap', 'hud-icon panel-icon'), make('span', '', 'Lap '), lapNumber.element);
  const lapNow = make('div', 'now', formatLapTime(0));
  const lapRows = make('div', 'rows');
  const lapLast = createSwapText('lap-time', formatLapTime(null)), lapBest = createSwapText('lap-time', formatLapTime(null));
  lapRows.append(make('span', '', 'Last'), lapLast.element, make('span', '', 'Best'), lapBest.element);
  lap.append(lapHead, lapNow, lapRows);

  const score = make('div', 'panel score');
  const total = make('div', 'total', '0');
  let bestLabel = tracks.kicks ? 'Bumps' : 'Best drift';
  const bestDrift = createSwapText('best', `${bestLabel} 0`);
  if (tracks.kicks) root.dataset['meme'] = 'on';
  const scoreHead = make('div', 'label panel-head panel-head-right');
  scoreHead.append(make('span', '', 'Score'), createHudIcon('score', 'hud-icon panel-icon'));
  score.append(scoreHead, total, bestDrift.element);

  const drift = make('div', 'drift');
  const driftPoints = make('div', 'points', '0');
  const driftMulti = createSwapText('multi', '×1');
  drift.append(make('div', 'label', 'Drift'), driftPoints, driftMulti.element);

  const wrongWay = make('div', 'wrong-way', 'WRONG WAY  ·  R TO RESET');
  const toast = createSwapText('toast');
  const countdown = createSwapText('countdown');

  const speedo = make('div', 'panel speedo');
  const draftTag = make('div', 'draft-tag');
  draftTag.append(createHudIcon('slipstream', 'hud-icon draft-icon'), make('span', '', 'SLIPSTREAM'));
  const speedRow = make('div', 'telemetry-top');
  const gearBadge = make('div', 'gear-badge');
  const gear = createSwapText('gear', '1');
  gearBadge.append(make('span', 'gear-caption', 'GEAR'), gear.element);
  const speedReadout = make('div', 'speed-readout');
  const speed = make('div', 'speed', '0');
  speedReadout.append(speed, make('div', 'unit', 'KM/H'));
  speedRow.append(gearBadge, speedReadout);
  const rpmMeter = makeMeter('rpm', 'RPM', 'rpm', '1.0k');
  const nitroMeter = makeMeter('nitro', 'Nitro', 'boost', 'READY');
  const damageMeter = makeMeter('chassis', 'Chassis', 'damage', 'OK');
  speedo.append(draftTag, speedRow, rpmMeter.root, nitroMeter.root, damageMeter.root);

  const storage = localStorageOrNull();
  const audio = createAudioControl(storage);
  const quality = createQualityControl(storage, QUALITY_TIERS.map((tier) => tier.name), defaultQuality(window.matchMedia('(pointer: coarse)').matches));
  const traffic = createTrafficControl(storage, () => quality.close());
  const tune = createTuneControl(storage, () => quality.close());
  quality.panel.append(traffic.element, tune.element);
  audio.element.append(quality.element);
  const radio = createRadioControl();
  const perf = make('div', 'perf');
  const perfFps = make('span', 'fps', '-- fps');
  const perfQuality = createSwapText('quality', '');
  const perfSize = make('span', 'size', '');
  perf.append(perfFps, perfQuality.element, perfSize);

  const showToast = (text: string, tone: ToastTone): void => {
    toast.element.dataset['tone'] = tone;
    toast.set(text);
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.set(''), HUD.toastSeconds * 1000);
  };
  const accountMenu = createAccountMenu((text, tone) => showToast(text, tone));
  const hudItems: HTMLElement[] = [shade, swipe, bootLoader, lobby, lap, score, drift, wrongWay, toast.element, countdown.element, speedo, radio.element, audio.element, perf, curtain];
  if (accountMenu) hudItems.push(accountMenu.element);
  root.append(...hudItems);

  const totalSpring: SpringState = { x: 0, v: 0 };
  let toastTimer = 0, countdownTimer = 0, textDue = 0;
  let mode: GameMode = 'boot';
  let readyShown = false;
  let lastRpmFill = '', lastNitroFill = '', lastDamageFill = '';
  let lastSpeedText = '0', lastRpmText = '1.0k', lastNitroText = 'READY', lastDamageText = 'OK';
  let lastLapNowText = lapNow.textContent ?? '', lastTotalText = '0', lastDriftPointsText = '0';

  const pulse = (element: HTMLElement, frames: Keyframe[]): void => {
    element.animate(frames, { duration: springSeconds(UI_SPRINGS.bouncy) * 1000, easing: springEasing(UI_SPRINGS.bouncy) });
  };

  return {
    setMode(next) {
      mode = next;
      root.dataset['mode'] = next;
      if (next === 'lobby') startLabel.set('Drive');
      if (next !== 'boot' && next !== 'lobby') accountMenu?.close();
    },
    showMenu() {
      if (readyShown) return;
      root.dataset['loading'] = 'world';
      picker.element.inert = true;
      paintRow.inert = true;
    },
    setReady() {
      readyShown = true;
      delete root.dataset['loading'];
      picker.element.inert = false;
      paintRow.inert = false;
      start.disabled = false;
      startLabel.set('Enter');
    },
    setVenue(venue) {
      backdrop?.setVenue(venue.current);
      picker.setCurrent(venue.current);
      tagline.set(venue.tagline);
      fillPaints(venue.paints, venue.currentPaint);
      fillKeys(Boolean(venue.kicks));
      bestLabel = venue.kicks ? 'Bumps' : 'Best drift';
      bestDrift.set(`${bestLabel} 0`);
      if (venue.kicks) root.dataset['meme'] = 'on';
      else delete root.dataset['meme'];
      if (readyShown) {
        swipe.animate(
          [{ opacity: 0.52, transform: 'translateX(-10%)' }, { opacity: 0, transform: 'translateX(10%)' }],
          { duration: 220, easing: springEasing(UI_SPRINGS.snappy) },
        );
      }
    },
    onStart(handler) {
      start.addEventListener('click', () => {
        start.blur();
        handler();
      });
    },
    onHover(handler) {
      start.addEventListener('pointerenter', handler);
    },
    onTrack(handler) { picker.onChange(handler); },
    onPaint(handler) { paintHandlers.push(handler); },
    onRadioStation(handler) { radio?.onStation(handler); },
    onRadioNext(handler) { radio?.onNext(handler); },
    setRadio(station, track, hasNext) { radio?.setDisplay(station, track, hasNext); },
    update(view, dt) {
      stepSpring(totalSpring, view.total, UI_SPRINGS.smooth, dt);
      const rpmFill = meterScaleText(view.rpm);
      if (rpmFill !== lastRpmFill) {
        lastRpmFill = rpmFill;
        rpmMeter.fill.style.transform = rpmFill;
      }
      const nitroFill = meterScaleText(view.boost);
      if (nitroFill !== lastNitroFill) {
        lastNitroFill = nitroFill;
        nitroMeter.fill.style.transform = nitroFill;
      }
      const damageFill = meterScaleText(view.damage);
      if (damageFill !== lastDamageFill) {
        lastDamageFill = damageFill;
        damageMeter.fill.style.transform = damageFill;
      }
      textDue -= dt;
      if (textDue > 0) return;
      textDue = HUD.textSeconds;
      const speedText = String(Math.round(view.speedKmh));
      if (speedText !== lastSpeedText) {
        lastSpeedText = speedText;
        speed.textContent = speedText;
      }
      gear.set(view.reversing ? 'R' : String(view.gear + 1));
      const rpmK = HUD.rpmIdleK + view.rpm * (HUD.rpmMaxK - HUD.rpmIdleK);
      const rpmText = `${rpmK.toFixed(1)}k`;
      if (rpmText !== lastRpmText) {
        lastRpmText = rpmText;
        rpmMeter.status.textContent = rpmText;
      }
      const redline = view.rpm >= HUD.redlineRpm && !view.reversing;
      speedo.classList.toggle('redline', redline);
      speedo.classList.toggle('drafting', Boolean(view.drafting) && mode === 'racing');

      const cooldown = view.boostCooldown ?? 0;
      const nitroState = nitroStateOf(view.boost, view.boosting, cooldown);
      const refilling = nitroState === 'ready' && view.boost < HUD.boostFullMark;
      nitroMeter.root.dataset['state'] = nitroState;
      nitroMeter.root.classList.toggle('charging', refilling);
      nitroMeter.bar.classList.toggle('firing', view.boosting);
      const nitroText = nitroState === 'cooling'
        ? `${NITRO_LABELS.cooling} ${cooldown.toFixed(1)}s`
        : refilling
          ? `${Math.round(view.boost * 100)}%`
          : view.boost >= HUD.boostFullMark && !view.boosting
            ? 'FULL'
            : NITRO_LABELS[nitroState];
      if (nitroText !== lastNitroText) {
        lastNitroText = nitroText;
        nitroMeter.status.textContent = nitroText;
      }

      const damageSeverity = view.damage >= HUD.damageCritical ? 'critical' : view.damage >= HUD.damageWarn ? 'warn' : view.damage >= HUD.damageVisible ? 'scuffed' : 'clean';
      damageMeter.root.dataset['severity'] = damageSeverity;
      const damageText = damageSeverity === 'clean' ? 'OK' : `${Math.round(view.damage * 100)}%`;
      if (damageText !== lastDamageText) {
        lastDamageText = damageText;
        damageMeter.status.textContent = damageText;
      }

      wrongWay.classList.toggle('on', Boolean(view.wrongWay) && mode === 'racing');
      lapNumber.set(String(Math.max(1, view.lap)));
      const lapNowText = formatLapTime(view.lapSeconds);
      if (lapNowText !== lastLapNowText) {
        lastLapNowText = lapNowText;
        lapNow.textContent = lapNowText;
      }
      lapLast.set(formatLapTime(view.lastLap));
      lapBest.set(formatLapTime(view.bestLap));
      const totalText = Math.max(0, Math.round(totalSpring.x)).toLocaleString('en-US');
      if (totalText !== lastTotalText) {
        lastTotalText = totalText;
        total.textContent = totalText;
      }
      bestDrift.set(`${bestLabel} ${view.bestDrift.toLocaleString('en-US')}`);
      drift.classList.toggle('on', view.driftActive && mode === 'racing');
      if (view.driftActive) {
        const driftPointsText = Math.round(view.driftPoints).toLocaleString('en-US');
        if (driftPointsText !== lastDriftPointsText) {
          lastDriftPointsText = driftPointsText;
          driftPoints.textContent = driftPointsText;
        }
        driftMulti.set(`×${view.driftMultiplier}`);
      }
    },
    countdown(text) {
      countdown.set(text);
      window.clearTimeout(countdownTimer);
      countdownTimer = window.setTimeout(() => countdown.set(''), HUD.countdownSeconds * 1000);
    },
    toast(text, tone) {
      showToast(text, tone);
    },
    driftBanked() {
      pulse(total, [{ transform: 'scale(1.35)', color: '#7dffb0' }, { transform: 'scale(1)', color: '#f3f6fb' }]);
    },
    driftFailed() {
      pulse(score, [{ transform: 'translateX(-12px)' }, { transform: 'translateX(0)' }]);
    },
    get audio() { return audio.setting; },
    onAudio(handler) { audio.onChange(handler); },
    toggleMute() { return audio.toggleMute(); },
    get quality() { return quality.choice; },
    onQuality(handler) { quality.onChange(handler); },
    setQuality(choice) { quality.set(choice); },
    get traffic() { return traffic.density; },
    onTraffic(handler) { traffic.onChange(handler); },
    get tune() { return tune.tune; },
    onTune(handler) { tune.onChange(handler); },
    perf(fps, quality, width, height) {
      perfFps.textContent = formatPerfFps(fps);
      perfQuality.set(quality);
      perfSize.textContent = `${width}×${height}`;
    },
  };
}
