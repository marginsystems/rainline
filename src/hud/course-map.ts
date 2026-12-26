import { clamp, lerp } from '../../sim/math.ts';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { createWays, SKY_LINE, type WayName } from '../../sim/mirage/sky-way.ts';
import { buildTrack, frameAlong, type Track, type TrackLayout } from '../../sim/track.ts';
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
  branchMetres: 14,
  branchEdge: 0.02,
} as const;

export interface MapPoint {
  readonly x: number;
  readonly y: number;
}

export interface CoursePoint {
  readonly x: number;
  readonly z: number;
}

export interface CourseBranch {
  readonly outline: readonly CoursePoint[];
  readonly from: number;
  readonly to: number;
  readonly parts: number;
  readonly joins: number;
}

export interface CourseShape {
  readonly outline: readonly CoursePoint[];
  readonly metres: number;
  readonly branch?: CourseBranch;
}

export interface FittedCourse {
  readonly points: readonly MapPoint[];
  readonly branch: readonly MapPoint[];
  readonly width: number;
  readonly height: number;
  place(x: number, z: number): MapPoint;
}

export interface MapPlace {
  readonly way: WayName;
  readonly along: number;
}

export interface MapRival {
  readonly seat: number;
  readonly distance: number;
  readonly way?: WayName;
  readonly along?: number;
}

export interface CourseMap {
  readonly element: HTMLElement;
  setCourse(course: CourseShape | null): void;
  update(share: number, dt: number, started?: boolean, rivals?: readonly MapRival[], place?: MapPlace | undefined): void;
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

export function courseBranch(track: Track): CourseBranch {
  const { sky } = createWays(track), from = SKY_LINE.leaves, to = sky.fromMain(SKY_LINE.joins), count = Math.round((to - from) / COURSE_MAP.branchMetres), frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const outline = Array.from({ length: count + 1 }, (_, i) => {
    const { x, z } = frameAlong(sky.track, lerp(from, to, i / count), frame);
    return { x, z };
  });
  return { outline, from, to, parts: SKY_LINE.leaves / track.length, joins: SKY_LINE.joins / track.length };
}

export function courseShape(layout: TrackLayout): CourseShape {
  const track = buildTrack(layout), shown = { outline: courseOutline(track.samples), metres: track.length };
  return layout === MIRAGE_COAST ? { ...shown, branch: courseBranch(track) } : shown;
}

export function fitCourse(outline: readonly CoursePoint[], size: number, inset: number, branch: readonly CoursePoint[] = []): FittedCourse {
  const all = [...outline, ...branch], xs = all.map((point) => point.x), zs = all.map((point) => point.z);
  const left = Math.min(...xs), top = Math.min(...zs), wide = Math.max(...xs) - left, tall = Math.max(...zs) - top;
  const scale = (size - inset * 2) / Math.max(wide, tall, 1), place = (x: number, z: number): MapPoint => ({ x: inset + (x - left) * scale, y: inset + (z - top) * scale });
  return {
    points: outline.map(({ x, z }) => place(x, z)),
    branch: branch.map(({ x, z }) => place(x, z)),
    width: wide * scale + inset * 2,
    height: tall * scale + inset * 2,
    place,
  };
}

export const linePath = (points: readonly MapPoint[]): string => points.map((point, i) => `${i === 0 ? 'M' : 'L'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join('');

export const coursePath = (points: readonly MapPoint[]): string => `${linePath(points)}Z`;

export function pointOnLine(points: readonly MapPoint[], share: number): MapPoint {
  const at = clamp(share, 0, 1) * (points.length - 1), from = Math.min(Math.floor(at), points.length - 2), a = points[from], b = points[from + 1], part = at - from;
  return a && b ? { x: lerp(a.x, b.x, part), y: lerp(a.y, b.y, part) } : a ?? { x: 0, y: 0 };
}

export function courseSlice(points: readonly MapPoint[], from: number, to: number): MapPoint[] {
  const count = points.length, slice = [pointOnCourse(points, from)];
  for (let i = Math.floor(from * count) + 1; i < to * count; i++) {
    const point = points[i % count];
    if (point) slice.push(point);
  }
  return [...slice, pointOnCourse(points, to)];
}

export function doneDashes(share: number, taken: Pick<CourseBranch, 'parts' | 'joins'> | null): string {
  if (!taken) return `${share.toFixed(4)} 1`;
  const { parts, joins } = taken;
  return share > joins ? `${parts.toFixed(4)} ${(joins - parts).toFixed(4)} ${(share - joins).toFixed(4)} 1` : `${Math.min(share, parts).toFixed(4)} 1`;
}

export function pointOnCourse(points: readonly MapPoint[], share: number): MapPoint {
  const count = points.length, at = ((share % 1) + 1) % 1 * count, from = Math.floor(at) % count, a = points[from], b = points[(from + 1) % count], part = at - Math.floor(at);
  if (!a || !b) return { x: 0, y: 0 };
  return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
}

export function drawCourse(course: CourseShape, size: number, inset: number): SVGSVGElement {
  const fitted = fitCourse(course.outline, size, inset, course.branch?.outline);
  const sheet = shape('svg', { class: 'course-outline', viewBox: `0 0 ${fitted.width.toFixed(1)} ${fitted.height.toFixed(1)}`, 'aria-hidden': 'true' });
  sheet.append(shape('path', { d: coursePath(fitted.points) }));
  if (fitted.branch.length > 0) sheet.append(shape('path', { class: 'branch', d: linePath(fitted.branch) }));
  return sheet;
}

function placeMark(mark: SVGCircleElement, at: MapPoint): void {
  mark.setAttribute('cx', at.x.toFixed(2));
  mark.setAttribute('cy', at.y.toFixed(2));
}

interface Traveller {
  readonly main: SpringState;
  readonly side: SpringState;
  aside: boolean;
}

interface RivalMark extends Traveller {
  readonly stem: SVGLineElement;
  readonly dot: SVGCircleElement;
  readonly offset: SpringState;
  lane: number;
  foot: MapPoint | null;
  shifted: number;
}

const createTraveller = (share: number): Traveller => ({ main: { x: share, v: 0 }, side: { x: 0, v: 0 }, aside: false });

function createRivalMark(seat: number, share: number): RivalMark {
  const stem = shape('line', { class: 'map-stem' });
  const dot = shape('circle', { class: 'map-rival', r: COURSE_MAP.rivalRadius });
  dot.style.setProperty('--paint', rivalLabel(seat).swatch);
  return { ...createTraveller(share), stem, dot, offset: { x: 0, v: 0 }, lane: 0, foot: null, shifted: 0 };
}

export function createCourseMap(): CourseMap {
  const element = make('div', 'course-map'), sheet = shape('svg', { 'aria-hidden': 'true' });
  const under = shape('path', { class: 'under' }), whole = shape('path', { class: 'whole' }), past = shape('path', { class: 'past', pathLength: 1, opacity: 0 }), done = shape('path', { class: 'done', pathLength: 1 });
  const branchUnder = shape('path', { class: 'under branch' }), bridge = shape('path', { class: 'side' }), branch = shape('path', { class: 'side thin' }), branchPast = shape('path', { class: 'past', pathLength: 1, opacity: 0 }), branchDone = shape('path', { class: 'done', pathLength: 1, opacity: 0 });
  const gate = shape('g', { class: 'gate' }), stems = shape('g', {}), field = shape('g', { class: 'map-field' }), mark = shape('circle', { class: 'mark', r: COURSE_MAP.markRadius });
  gate.append(shape('rect', { x: -1, y: -2, width: 2, height: 4 }), shape('path', { d: 'M-1 -2h1v1h-1ZM0 -1h1v1H0ZM-1 0h1v1h-1ZM0 1h1v1H0Z' }));
  sheet.append(under, branchUnder, whole, bridge, branch, past, branchPast, done, branchDone, stems, gate, field, mark);
  element.append(sheet);
  element.hidden = true;
  const player = createTraveller(0), pastLap: SpringState = { x: 0, v: 0 }, dots = new Map<number, RivalMark>(), occupied: MapPoint[] = [];
  let fitted: FittedCourse | null = null, split: CourseBranch | null = null, metres = 1, drawn = -1, driven = -1, sailed = -1, faded = 0, taken = false, dashes = '';
  const setTaken = (now: boolean): void => {
    if (now === taken) return;
    taken = now;
    driven = -1;
    bridge.classList.toggle('thin', now);
    branch.classList.toggle('thin', !now);
  };
  const branchShare = ({ side }: Traveller): number => (split ? clamp((side.x - split.from) / (split.to - split.from), 0, 1) : 0);
  const spotOf = (traveller: Traveller, shift = 0): MapPoint => {
    if (!fitted) return { x: 0, y: 0 };
    const { points, branch: line } = fitted;
    return traveller.aside ? pointOnLine(line, branchShare(traveller) + shift / Math.max(1, line.length - 1)) : pointOnCourse(points, traveller.main.x + shift / points.length);
  };
  const travel = (traveller: Traveller, share: number, way: WayName | undefined, along: number | undefined, dt: number): void => {
    const { main, side } = traveller;
    if (Math.abs(share - main.x) > COURSE_MAP.wrapFrom) {
      main.x = share;
      main.v = 0;
    }
    stepSpring(main, share, UI_SPRINGS.snappy, dt);
    if (!split) return;
    const aside = way === 'sky' && along !== undefined;
    if (aside && !traveller.aside) {
      side.x = along + (main.x - share) * metres;
      side.v = main.v * metres;
    }
    traveller.aside = aside;
    stepSpring(side, aside ? along : split.to, UI_SPRINGS.snappy, dt);
  };
  const placeRival = (rival: RivalMark, dt: number): void => {
    const { dot, stem, offset } = rival, at = spotOf(rival), before = spotOf(rival, -1), after = spotOf(rival, 1);
    const dx = after.x - before.x, dy = after.y - before.y, length = Math.hypot(dx, dy) || 1;
    const across = (shift: number): MapPoint => ({ x: at.x - dy / length * shift, y: at.y + dx / length * shift });
    const clear = (shift: number, spacing: number): boolean => {
      const spot = across(shift);
      return occupied.every(({ x, y }) => Math.hypot(x - spot.x, y - spot.y) >= spacing);
    };
    const { rivalSpacing, returnSpacing, rivalOffsets, offsetStep } = COURSE_MAP;
    if (clear(0, rival.lane === 0 ? rivalSpacing : returnSpacing)) rival.lane = 0;
    else if (rival.lane === 0 || !clear(rival.lane, rivalSpacing)) rival.lane = rivalOffsets.find((shift) => clear(shift, rivalSpacing)) ?? 0;
    occupied.push(across(rival.lane));
    if (!rival.foot) offset.x = rival.lane;
    stepSpring(offset, rival.lane, UI_SPRINGS.snappy, dt);
    if (rival.foot && Math.hypot(at.x - rival.foot.x, at.y - rival.foot.y) < offsetStep && Math.abs(offset.x - rival.shifted) < offsetStep) return;
    rival.foot = at;
    rival.shifted = offset.x;
    const spot = across(offset.x);
    stem.setAttribute('x1', at.x.toFixed(2));
    stem.setAttribute('y1', at.y.toFixed(2));
    stem.setAttribute('x2', spot.x.toFixed(2));
    stem.setAttribute('y2', spot.y.toFixed(2));
    placeMark(dot, spot);
  };
  const follow = (rivals: readonly MapRival[], dt: number): void => {
    occupied.length = 0;
    occupied.push(spotOf(player));
    for (const [seat, { dot, stem }] of dots) {
      if (rivals.some((rival) => rival.seat === seat)) continue;
      dot.remove();
      stem.remove();
      dots.delete(seat);
    }
    for (const { seat, distance, way, along } of rivals) {
      const share = distance / metres;
      let rival = dots.get(seat);
      if (!rival) {
        rival = createRivalMark(seat, share);
        stems.append(rival.stem);
        field.append(rival.dot);
        dots.set(seat, rival);
      }
      travel(rival, share, way, along, dt);
      placeRival(rival, dt);
    }
  };
  const fade = (): void => {
    const now = Math.round(clamp(pastLap.x, 0, 1) * 100) / 100;
    if (now === faded) return;
    faded = now;
    past.setAttribute('opacity', String(now));
    branchPast.setAttribute('opacity', branchPast.dataset['drove'] === 'on' ? String(now) : '0');
  };
  const leaveLap = (): void => {
    pastLap.x = 1;
    past.setAttribute('stroke-dasharray', dashes);
    branchPast.dataset['drove'] = taken ? 'on' : 'off';
  };
  return {
    element,
    setCourse(course) {
      fitted = course && course.outline.length > 2 ? fitCourse(course.outline, COURSE_MAP.size, COURSE_MAP.inset, course.branch?.outline) : null;
      dots.clear();
      stems.replaceChildren();
      field.replaceChildren();
      element.hidden = fitted === null;
      if (!fitted) return;
      const { points, width, height } = fitted;
      split = course?.branch ?? null;
      metres = course?.metres ?? 1;
      sheet.setAttribute('viewBox', `0 0 ${width.toFixed(1)} ${height.toFixed(1)}`);
      for (const path of [under, past, done]) path.setAttribute('d', coursePath(points));
      whole.setAttribute('d', split ? linePath(courseSlice(points, split.joins, 1 + split.parts)) : coursePath(points));
      bridge.setAttribute('d', split ? linePath(courseSlice(points, split.parts, split.joins)) : '');
      for (const path of [branchUnder, branch, branchPast, branchDone]) path.setAttribute('d', linePath(fitted.branch));
      const start = pointOnCourse(points, 0), next = pointOnCourse(points, 1 / points.length), angle = Math.atan2(next.y - start.y, next.x - start.x) * 180 / Math.PI;
      gate.setAttribute('transform', `translate(${start.x.toFixed(2)} ${start.y.toFixed(2)}) rotate(${angle.toFixed(1)}) scale(${COURSE_MAP.checkSize})`);
      Object.assign(player, createTraveller(0));
      pastLap.x = pastLap.v = 0;
      drawn = driven = sailed = -1;
      setTaken(false);
    },
    update(share, dt, started = true, rivals = [], where) {
      if (!fitted) return;
      if (drawn < 0) player.main.x = share;
      else if (Math.abs(share - player.main.x) > COURSE_MAP.wrapFrom && started && driven > COURSE_MAP.wrapFrom) leaveLap();
      travel(player, share, where?.way, where?.along, dt);
      stepSpring(pastLap, 0, UI_SPRINGS.smooth, dt);
      if (player.aside) setTaken(true);
      else if (split && share < split.joins - COURSE_MAP.branchEdge) setTaken(false);
      fade();
      const now = clamp(player.main.x, 0, 1), line = started ? now : 0, along = taken ? branchShare(player) : 0;
      if (rivals.length || dots.size) follow(rivals, dt);
      if (Math.abs(line - driven) >= COURSE_MAP.redrawFrom) {
        driven = line;
        dashes = doneDashes(line, taken ? split : null);
        done.setAttribute('stroke-dasharray', dashes);
      }
      if (Math.abs(now - drawn) < COURSE_MAP.redrawFrom && Math.abs(along - sailed) < COURSE_MAP.redrawFrom) return;
      if (along !== sailed) {
        branchDone.setAttribute('stroke-dasharray', `${along.toFixed(4)} 1`);
        branchDone.setAttribute('opacity', started && along > 0 ? '1' : '0');
      }
      drawn = now;
      sailed = along;
      placeMark(mark, spotOf(player));
    },
  };
}
