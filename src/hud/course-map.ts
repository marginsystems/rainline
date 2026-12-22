import { clamp } from '../../sim/math.ts';
import { buildTrack, type TrackLayout } from '../../sim/track.ts';
import { stepSpring, UI_SPRINGS, type SpringState } from '../ui-spring.ts';
import { make } from './dom.ts';
import { shape } from './svg.ts';

export const COURSE_MAP = {
  size: 150,
  inset: 4,
  points: 160,
  markRadius: 5.2,
  gateRadius: 2.4,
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

export interface CourseMap {
  readonly element: HTMLElement;
  setCourse(course: CourseShape | null): void;
  update(share: number, dt: number, started?: boolean): void;
}

export function courseOutline(samples: readonly CoursePoint[]): CoursePoint[] {
  const every = Math.max(1, Math.floor(samples.length / COURSE_MAP.points));
  return samples.filter((_, i) => i % every === 0).map(({ x, z }) => ({ x, z }));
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

export function createCourseMap(): CourseMap {
  const element = make('div', 'course-map'), sheet = shape('svg', { 'aria-hidden': 'true' });
  const under = shape('path', { class: 'under' }), whole = shape('path', { class: 'whole' }), past = shape('path', { class: 'past', opacity: 0 }), done = shape('path', { class: 'done', pathLength: 1 });
  const gate = shape('circle', { class: 'gate', r: COURSE_MAP.gateRadius }), mark = shape('circle', { class: 'mark', r: COURSE_MAP.markRadius });
  sheet.append(under, whole, past, done, gate, mark);
  element.append(sheet);
  element.hidden = true;
  const place: SpringState = { x: 0, v: 0 }, pastLap: SpringState = { x: 0, v: 0 };
  let points: readonly MapPoint[] = [], drawn = -1, driven = -1, faded = 0;
  return {
    element,
    setCourse(course) {
      const fitted = course && course.outline.length > 2 ? fitCourse(course.outline, COURSE_MAP.size, COURSE_MAP.inset) : null;
      points = fitted?.points ?? [];
      element.hidden = fitted === null;
      if (!fitted) return;
      sheet.setAttribute('viewBox', `0 0 ${fitted.width.toFixed(1)} ${fitted.height.toFixed(1)}`);
      for (const path of [under, whole, past, done]) path.setAttribute('d', coursePath(points));
      const start = pointOnCourse(points, 0);
      gate.setAttribute('cx', start.x.toFixed(1));
      gate.setAttribute('cy', start.y.toFixed(1));
      place.x = place.v = pastLap.x = pastLap.v = 0;
      drawn = driven = -1;
    },
    update(share, dt, started = true) {
      if (points.length === 0) return;
      if (Math.abs(share - place.x) > COURSE_MAP.wrapFrom) {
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
      if (Math.abs(line - driven) >= COURSE_MAP.redrawFrom) {
        driven = line;
        done.setAttribute('stroke-dasharray', `${line.toFixed(4)} 1`);
      }
      if (Math.abs(now - drawn) < COURSE_MAP.redrawFrom) return;
      drawn = now;
      const at = pointOnCourse(points, now);
      mark.setAttribute('cx', at.x.toFixed(2));
      mark.setAttribute('cy', at.y.toFixed(2));
    },
  };
}
