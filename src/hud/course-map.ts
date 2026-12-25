import { clamp, lerp } from '../../sim/math.ts';
import { buildTrack, type TrackLayout } from '../../sim/track.ts';
import { stepSpring, UI_SPRINGS, type SpringState } from '../ui-spring.ts';
import { rivalLabel } from '../world/rival-fleet.ts';
import { make } from './dom.ts';
import { shape } from './svg.ts';

export const COURSE_MAP = {
  size: 150,
  inset: 4,
  points: 160,
  markRadius: 5.2,
  rivalRadius: 3.8,
  rivalSpacing: 8.5,
  returnSpacing: 11,
  rivalOffsets: [10, -10, 19, -19],
  offsetStep: 0.05,
  checkSize: 3.8,
  redrawFrom: 0.0004,
  wrapFrom: 0.5,
} as const;

export interface MapPoint {
  readonly x: number;
  readonly y: number;
}

export interface CoursePoint {
  readonly x: number;
  readonly z: number;
}

export interface CourseShape {
  readonly outline: readonly CoursePoint[];
  readonly metres: number;
}

export interface FittedCourse {
  readonly points: readonly MapPoint[];
  readonly width: number;
  readonly height: number;
}

export interface MapRival {
  readonly seat: number;
  readonly distance: number;
}

export interface CourseMap {
  readonly element: HTMLElement;
  setCourse(course: CourseShape | null): void;
  update(share: number, dt: number, started?: boolean, rivals?: readonly MapRival[]): void;
}

export function courseOutline(samples: readonly CoursePoint[]): CoursePoint[] {
  const count = Math.min(samples.length, COURSE_MAP.points);
  return Array.from({ length: count }, (_, i) => {
    const at = i * samples.length / count, from = Math.floor(at), part = at - from;
    const a = samples[from], b = samples[(from + 1) % samples.length];
    if (!a || !b) throw new Error('missing course sample');
    return { x: lerp(a.x, b.x, part), z: lerp(a.z, b.z, part) };
  });
}

export function courseShape(layout: TrackLayout): CourseShape {
  const track = buildTrack(layout);
  return { outline: courseOutline(track.samples), metres: track.length };
}

export function fitCourse(outline: readonly CoursePoint[], size: number, inset: number): FittedCourse {
  const xs = outline.map((point) => point.x), zs = outline.map((point) => point.z);
  const left = Math.min(...xs), top = Math.min(...zs), wide = Math.max(...xs) - left, tall = Math.max(...zs) - top;
  const scale = (size - inset * 2) / Math.max(wide, tall, 1);
  return {
    points: outline.map((point) => ({ x: inset + (point.x - left) * scale, y: inset + (point.z - top) * scale })),
    width: wide * scale + inset * 2,
    height: tall * scale + inset * 2,
  };
}

export function coursePath(points: readonly MapPoint[]): string {
  return points.map((point, i) => `${i === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join('') + 'Z';
}

export function pointOnCourse(points: readonly MapPoint[], share: number): MapPoint {
  const count = points.length, at = ((share % 1) + 1) % 1 * count, from = Math.floor(at) % count, a = points[from], b = points[(from + 1) % count], part = at - Math.floor(at);
  if (!a || !b) return { x: 0, y: 0 };
  return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
}

export function drawCourse(course: CourseShape, size: number, inset: number): SVGSVGElement {
  const fitted = fitCourse(course.outline, size, inset);
  const sheet = shape('svg', { class: 'course-outline', viewBox: `0 0 ${fitted.width.toFixed(1)} ${fitted.height.toFixed(1)}`, 'aria-hidden': 'true' });
  sheet.append(shape('path', { d: coursePath(fitted.points) }));
  return sheet;
}

function placeMark(mark: SVGCircleElement, at: MapPoint): void {
  mark.setAttribute('cx', at.x.toFixed(2));
  mark.setAttribute('cy', at.y.toFixed(2));
}

interface RivalMark {
  readonly stem: SVGLineElement;
  readonly dot: SVGCircleElement;
  readonly place: SpringState;
  readonly offset: SpringState;
  lane: number;
  drawn: number;
  shifted: number;
}

function createRivalMark(seat: number, share: number): RivalMark {
  const stem = shape('line', { class: 'map-stem' });
  const dot = shape('circle', { class: 'map-rival', r: COURSE_MAP.rivalRadius });
  dot.style.setProperty('--paint', rivalLabel(seat).swatch);
  return { stem, dot, place: { x: share, v: 0 }, offset: { x: 0, v: 0 }, lane: 0, drawn: Number.NaN, shifted: 0 };
}

function placeRival(rival: RivalMark, points: readonly MapPoint[], occupied: MapPoint[], dt: number): void {
  const { dot, stem, place, offset } = rival;
  const at = pointOnCourse(points, place.x), before = pointOnCourse(points, place.x - 1 / points.length), after = pointOnCourse(points, place.x + 1 / points.length);
  const dx = after.x - before.x, dy = after.y - before.y, length = Math.hypot(dx, dy) || 1;
  const across = (shift: number): MapPoint => ({ x: at.x - dy / length * shift, y: at.y + dx / length * shift });
  const clear = (shift: number, spacing: number): boolean => {
    const spot = across(shift);
    return occupied.every(({ x, y }) => Math.hypot(x - spot.x, y - spot.y) >= spacing);
  };
  const { rivalSpacing, returnSpacing, rivalOffsets } = COURSE_MAP;
  if (clear(0, rival.lane === 0 ? rivalSpacing : returnSpacing)) rival.lane = 0;
  else if (rival.lane === 0 || !clear(rival.lane, rivalSpacing)) rival.lane = rivalOffsets.find((shift) => clear(shift, rivalSpacing)) ?? 0;
  occupied.push(across(rival.lane));
  if (!Number.isFinite(rival.drawn)) offset.x = rival.lane;
  stepSpring(offset, rival.lane, UI_SPRINGS.snappy, dt);
  if (Math.abs(place.x - rival.drawn) < COURSE_MAP.redrawFrom && Math.abs(offset.x - rival.shifted) < COURSE_MAP.offsetStep) return;
  rival.drawn = place.x;
  rival.shifted = offset.x;
  const spot = across(offset.x);
  stem.setAttribute('x1', at.x.toFixed(2));
  stem.setAttribute('y1', at.y.toFixed(2));
  stem.setAttribute('x2', spot.x.toFixed(2));
  stem.setAttribute('y2', spot.y.toFixed(2));
  placeMark(dot, spot);
}

export function createCourseMap(): CourseMap {
  const element = make('div', 'course-map'), sheet = shape('svg', { 'aria-hidden': 'true' });
  const under = shape('path', { class: 'under' }), whole = shape('path', { class: 'whole' }), past = shape('path', { class: 'past', opacity: 0 }), done = shape('path', { class: 'done', pathLength: 1 });
  const gate = shape('g', { class: 'gate' }), stems = shape('g', {}), field = shape('g', { class: 'map-field' }), mark = shape('circle', { class: 'mark', r: COURSE_MAP.markRadius });
  gate.append(shape('rect', { x: -1, y: -2, width: 2, height: 4 }), shape('path', { d: 'M-1 -2h1v1h-1ZM0 -1h1v1H0ZM-1 0h1v1h-1ZM0 1h1v1H0Z' }));
  sheet.append(under, whole, past, done, stems, gate, field, mark);
  element.append(sheet);
  element.hidden = true;
  const place: SpringState = { x: 0, v: 0 }, pastLap: SpringState = { x: 0, v: 0 };
  const dots = new Map<number, RivalMark>(), occupied: MapPoint[] = [];
  let points: readonly MapPoint[] = [], metres = 0, drawn = -1, driven = -1, faded = 0;
  function follow(rivals: readonly MapRival[], player: number, dt: number): void {
    occupied.length = 0;
    occupied.push(pointOnCourse(points, player));
    for (const [seat, { dot, stem }] of dots) {
      if (rivals.some((rival) => rival.seat === seat)) continue;
      dot.remove();
      stem.remove();
      dots.delete(seat);
    }
    for (const { seat, distance } of rivals) {
      const share = distance / metres;
      let rival = dots.get(seat);
      if (!rival) {
        rival = createRivalMark(seat, share);
        stems.append(rival.stem);
        field.append(rival.dot);
        dots.set(seat, rival);
      }
      const { place } = rival;
      if (Math.abs(share - place.x) > COURSE_MAP.wrapFrom) {
        place.x = share;
        place.v = 0;
      }
      stepSpring(place, share, UI_SPRINGS.snappy, dt);
      placeRival(rival, points, occupied, dt);
    }
  }
  return {
    element,
    setCourse(course) {
      const fitted = course && course.outline.length > 2 ? fitCourse(course.outline, COURSE_MAP.size, COURSE_MAP.inset) : null;
      points = fitted?.points ?? [];
      metres = course?.metres ?? 0;
      dots.clear();
      stems.replaceChildren();
      field.replaceChildren();
      element.hidden = fitted === null;
      if (!fitted) return;
      sheet.setAttribute('viewBox', `0 0 ${fitted.width.toFixed(1)} ${fitted.height.toFixed(1)}`);
      for (const path of [under, whole, past, done]) path.setAttribute('d', coursePath(points));
      const start = pointOnCourse(points, 0), next = pointOnCourse(points, 1 / points.length);
      const angle = Math.atan2(next.y - start.y, next.x - start.x) * 180 / Math.PI;
      gate.setAttribute('transform', `translate(${start.x.toFixed(2)} ${start.y.toFixed(2)}) rotate(${angle.toFixed(1)}) scale(${COURSE_MAP.checkSize})`);
      place.x = place.v = pastLap.x = pastLap.v = 0;
      drawn = driven = -1;
    },
    update(share, dt, started = true, rivals = []) {
      if (points.length === 0) return;
      if (drawn < 0 || Math.abs(share - place.x) > COURSE_MAP.wrapFrom) {
        if (started && driven > COURSE_MAP.wrapFrom) pastLap.x = 1;
        place.x = share;
        place.v = 0;
      }
      stepSpring(place, share, UI_SPRINGS.snappy, dt);
      stepSpring(pastLap, 0, UI_SPRINGS.smooth, dt);
      const fade = Math.round(clamp(pastLap.x, 0, 1) * 100) / 100;
      if (fade !== faded) {
        faded = fade;
        past.setAttribute('opacity', String(fade));
      }
      const now = clamp(place.x, 0, 1), line = started ? now : 0;
      if (metres > 0 && (rivals.length || dots.size)) follow(rivals, now, dt);
      if (Math.abs(line - driven) >= COURSE_MAP.redrawFrom) {
        driven = line;
        done.setAttribute('stroke-dasharray', `${line.toFixed(4)} 1`);
      }
      if (Math.abs(now - drawn) < COURSE_MAP.redrawFrom) return;
      drawn = now;
      placeMark(mark, pointOnCourse(points, now));
    },
  };
}
