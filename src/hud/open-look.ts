import { clamp } from '../../sim/math.ts';
import { stepSpring, UI_SPRINGS, type SpringState } from '../ui-spring.ts';

export const OPEN_LOOK = {
  ticks: 41,
  sweep: [-104, 104],
  radius: 58,
  tickLength: [8, 13],
  tallEvery: 5,
  dialBox: [148, 78],
  redFrom: 0.86,
  mapSize: 118,
  mapInset: 9,
  mapPoints: 160,
} as const;

export interface MapPoint {
  readonly x: number;
  readonly y: number;
}

export interface CoursePoint {
  readonly x: number;
  readonly z: number;
}

export interface OpenLook {
  readonly dial: SVGSVGElement;
  readonly map: HTMLDivElement;
  setCourse(points: readonly CoursePoint[] | null): void;
  update(rpm: number, share: number, dt: number): void;
}

export function tickAngle(index: number): number {
  const [from, to] = OPEN_LOOK.sweep;
  return from + (to - from) * index / (OPEN_LOOK.ticks - 1);
}

export function litTicks(rpm: number): number {
  return Math.round(clamp(rpm, 0, 1) * OPEN_LOOK.ticks);
}

export function fitCourse(points: readonly CoursePoint[], size: number, inset: number): MapPoint[] {
  const xs = points.map((point) => point.x), zs = points.map((point) => point.z);
  const left = Math.min(...xs), top = Math.min(...zs), wide = Math.max(...xs) - left, tall = Math.max(...zs) - top;
  const scale = (size - inset * 2) / Math.max(wide, tall, 1), padX = (size - wide * scale) / 2, padY = (size - tall * scale) / 2;
  return points.map((point) => ({ x: padX + (point.x - left) * scale, y: padY + (point.z - top) * scale }));
}

export function pointOnCourse(points: readonly MapPoint[], share: number): MapPoint {
  const count = points.length, at = ((share % 1) + 1) % 1 * count, from = Math.floor(at) % count, a = points[from], b = points[(from + 1) % count], part = at - Math.floor(at);
  if (!a || !b) return { x: 0, y: 0 };
  return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
}

export function courseOutline(samples: readonly CoursePoint[]): CoursePoint[] {
  const every = Math.max(1, Math.floor(samples.length / OPEN_LOOK.mapPoints));
  return samples.filter((_, i) => i % every === 0);
}

const SVG = 'http://www.w3.org/2000/svg';

function shape<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Readonly<Record<string, string | number>>): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  return element;
}

export function createOpenLook(): OpenLook {
  const [wide, tall] = OPEN_LOOK.dialBox, dial = shape('svg', { class: 'open-dial', viewBox: `0 0 ${wide} ${tall}`, 'aria-hidden': 'true' }), ticks: SVGLineElement[] = [];
  for (let i = 0; i < OPEN_LOOK.ticks; i++) {
    const angle = tickAngle(i) * Math.PI / 180, length = OPEN_LOOK.tickLength[i % OPEN_LOOK.tallEvery === 0 ? 1 : 0], across = Math.sin(angle), up = -Math.cos(angle), x = wide / 2, y = OPEN_LOOK.radius + 14;
    const tick = shape('line', { x1: x + across * OPEN_LOOK.radius, y1: y + up * OPEN_LOOK.radius, x2: x + across * (OPEN_LOOK.radius + length), y2: y + up * (OPEN_LOOK.radius + length) });
    if (i / (OPEN_LOOK.ticks - 1) >= OPEN_LOOK.redFrom) tick.classList.add('red');
    ticks.push(tick);
  }
  dial.append(...ticks);
  const map = document.createElement('div'), size = OPEN_LOOK.mapSize, sheet = shape('svg', { viewBox: `0 0 ${size} ${size}`, 'aria-hidden': 'true' });
  map.className = 'open-map';
  const whole = shape('path', { class: 'whole' }), done = shape('path', { class: 'done', pathLength: 1 }), dot = shape('circle', { class: 'dot', r: 4.2 }), gate = shape('circle', { class: 'gate', r: 2 });
  sheet.append(whole, done, gate, dot);
  map.append(sheet);
  const place: SpringState = { x: 0, v: 0 };
  let course: MapPoint[] = [], shown = -1, drawn = -1;
  return {
    dial, map,
    setCourse(points) {
      course = points && points.length > 2 ? fitCourse(points, size, OPEN_LOOK.mapInset) : [];
      map.hidden = course.length === 0;
      const path = course.map((point, i) => `${i === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join('') + 'Z', first = course[0];
      whole.setAttribute('d', path);
      done.setAttribute('d', path);
      if (first) {
        gate.setAttribute('cx', first.x.toFixed(1));
        gate.setAttribute('cy', first.y.toFixed(1));
      }
      place.x = 0;
      place.v = 0;
      drawn = -1;
    },
    update(rpm, share, dt) {
      const lit = litTicks(rpm);
      if (lit !== shown) {
        ticks.forEach((tick, i) => tick.classList.toggle('lit', i < lit));
        shown = lit;
      }
      if (course.length === 0) return;
      if (Math.abs(share - place.x) > 0.5) {
        place.x = share;
        place.v = 0;
      }
      stepSpring(place, share, UI_SPRINGS.snappy, dt);
      const now = clamp(place.x, 0, 1);
      if (Math.abs(now - drawn) < 0.0004) return;
      drawn = now;
      const at = pointOnCourse(course, now);
      dot.setAttribute('cx', at.x.toFixed(2));
      dot.setAttribute('cy', at.y.toFixed(2));
      done.setAttribute('stroke-dasharray', `${now.toFixed(4)} 1`);
    },
  };
}
