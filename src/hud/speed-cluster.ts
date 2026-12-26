import { CAR } from '../../sim/car.ts';
import { clamp, lerp } from '../../sim/math.ts';
import { FLOAT, type Craft } from '../../sim/mirage/craft.ts';
import { stepSpring, UI_SPRINGS, type SpringState } from '../ui-spring.ts';
import { speedIn, speedUnit, UNITS } from '../units.ts';
import { make } from './dom.ts';
import { createHudIcon } from './icons.ts';
import { arcPath, shape } from './svg.ts';
import { createSwapText } from './swap-text.ts';

export const CLUSTER = {
  radius: 93,
  face: 87,
  tach: [-135, 135],
  segments: 8,
  segmentGap: 2.2,
  nitro: [218, 142],
  redFrom: 0.875,
  fillDigits: 3,
  damageFrom: 0.01,
  damageBadFrom: 0.5,
  carriedFrom: 0.5,
  plane: { idle: 0.28, thrust: 0.68 },
  boat: { idle: 0.2, speed: 0.5, thrust: 0.26 },
} as const;

export type NitroState = 'firing' | 'cooling' | 'refill' | 'ready';

export interface ClusterView {
  readonly speedKmh: number;
  readonly gear: number;
  readonly reversing: boolean;
  readonly rpm: number;
  readonly boost: number;
  readonly boosting: boolean;
  readonly boostCooldown?: number;
  readonly damage: number;
  readonly route?: { readonly craft: Craft | null } | undefined;
}

export interface SpeedCluster {
  readonly element: HTMLElement;
  readonly damage: HTMLElement;
  sweep(view: ClusterView, dt: number): void;
  write(view: ClusterView): void;
}

export function nitroStateOf(boost: number, boosting: boolean, cooldown: number): NitroState {
  if (boosting) return 'firing';
  if (cooldown > 0) return 'cooling';
  return boost < CAR.boostMinToFire ? 'refill' : 'ready';
}

export function craftRevs(craft: Pick<Craft, 'thrust' | 'afloat'>, speedKmh: number): number {
  const { plane, boat } = CLUSTER;
  return lerp(plane.idle + plane.thrust * craft.thrust, boat.idle + boat.speed * clamp(speedKmh / 3.6 / FLOAT.boost, 0, 1) + boat.thrust * craft.thrust, clamp(craft.afloat, 0, 1));
}

export function shownRevs({ rpm, speedKmh, route }: Pick<ClusterView, 'rpm' | 'speedKmh' | 'route'>): number {
  const craft = route?.craft;
  return craft ? lerp(rpm, craftRevs(craft, speedKmh), clamp(craft.lead, 0, 1)) : rpm;
}

export const craftShown = ({ route }: Pick<ClusterView, 'route'>): Craft['kind'] => {
  const craft = route?.craft;
  return craft && craft.lead >= CLUSTER.carriedFrom ? craft.kind : 'car';
};

export function segmentFill(rpm: number, index: number, segments: number): number {
  return Number.isFinite(rpm) ? clamp(clamp(rpm, 0, 1) * segments - index, 0, 1) : 0;
}

export const dash = (share: number): string => `${share.toFixed(CLUSTER.fillDigits)} 2`;

export const damageText = (damage: number): string => (damage < CLUSTER.damageFrom ? '' : `Damage ${Math.round(damage * 100)}%`);

function meterArc(from: number, to: number, className: string): { readonly rail: SVGPathElement; readonly fill: SVGPathElement; set(share: number): void } {
  const d = arcPath(from, to, CLUSTER.radius);
  const rail = shape('path', { class: `rail ${className}`, d }), fill = shape('path', { class: `fill ${className}`, d, pathLength: 1, 'stroke-dasharray': dash(0) });
  let shown = dash(0);
  return {
    rail, fill,
    set(share) {
      const next = dash(share);
      if (next === shown) return;
      shown = next;
      fill.setAttribute('stroke-dasharray', next);
      fill.classList.toggle('lit', share > 0);
    },
  };
}

export function createSpeedCluster(): SpeedCluster {
  const element = make('div', 'speedo drive-block');
  const dial = shape('svg', { class: 'dial', viewBox: '-100 -100 200 200', 'aria-hidden': 'true' });
  const [from, to] = CLUSTER.tach, span = (to - from) / CLUSTER.segments;
  const tach = Array.from({ length: CLUSTER.segments }, (_, i) => {
    const gapBefore = i === 0 ? 0 : CLUSTER.segmentGap / 2, gapAfter = i === CLUSTER.segments - 1 ? 0 : CLUSTER.segmentGap / 2;
    return meterArc(from + span * i + gapBefore, from + span * (i + 1) - gapAfter, i / CLUSTER.segments >= CLUSTER.redFrom ? 'tach red' : 'tach');
  });
  const nitro = meterArc(...CLUSTER.nitro, 'nitro');
  dial.append(shape('circle', { class: 'face', r: CLUSTER.face }), ...[...tach, nitro].flatMap((arc) => [arc.rail, arc.fill]));

  const speed = make('span', 'speed', '0'), unit = createSwapText('unit', speedUnit(UNITS.current)), gear = createSwapText('gear', '1');
  element.append(dial, speed, unit.element, gear.element, createHudIcon('plane', 'hud-icon craft-icon plane'), createHudIcon('boat', 'hud-icon craft-icon boat'), createHudIcon('nitro', 'hud-icon nitro-icon'));
  const damage = createSwapText('damage drive-block');
  const revs: SpringState = { x: 0, v: 0 }, charge: SpringState = { x: 0, v: 0 };
  let speedText = '0', lastKmh = 0;

  const writeSpeed = (): void => {
    const next = String(Math.round(speedIn(UNITS.current, lastKmh)));
    if (next === speedText) return;
    speedText = next;
    speed.textContent = next;
  };
  UNITS.onChange((units) => {
    unit.set(speedUnit(units));
    writeSpeed();
  });

  return {
    element,
    damage: damage.element,
    sweep(view, dt) {
      stepSpring(revs, shownRevs(view), UI_SPRINGS.snappy, dt);
      stepSpring(charge, view.boost, UI_SPRINGS.snappy, dt);
      tach.forEach((arc, i) => arc.set(segmentFill(revs.x, i, tach.length)));
      nitro.set(clamp(charge.x, 0, 1));
    },
    write(view) {
      lastKmh = view.speedKmh;
      writeSpeed();
      const shown = craftShown(view);
      if (shown === 'car') gear.set(view.reversing ? 'R' : String(view.gear + 1));
      if (element.dataset['craft'] !== shown) element.dataset['craft'] = shown;
      element.classList.toggle('redline', shown === 'car' && view.rpm >= CLUSTER.redFrom && !view.reversing);
      element.dataset['nitro'] = nitroStateOf(view.boost, view.boosting, view.boostCooldown ?? 0);
      damage.set(damageText(view.damage));
      damage.element.classList.toggle('bad', view.damage >= CLUSTER.damageBadFrom);
    },
  };
}
