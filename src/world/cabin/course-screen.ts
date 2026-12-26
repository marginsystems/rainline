import type { CoursePoint, MapPoint } from '../../hud/course-map.ts';
import { DIAL_FACE } from './dial-face.ts';

export const COURSE_SCREEN = {
  size: [1024, 336],
  map: { left: 34, top: 30, wide: 560, tall: 276 },
  gear: { at: [0.815, 0.53], tall: 0.66 },
  back: ['#0c0d0f', '#060708'],
  road: { wide: 11, edge: 17, colour: '#e9dfca', casing: '#4d4335' },
  branch: { wide: 5.5, edge: 10, colour: '#b9ad95' },
  gate: { colour: '#f7f2e4', wide: 7, half: 17 },
  text: { colour: '#bfb296', faint: '#7d735f', tall: 27, weight: 600 },
  label: { gear: 0.115, mode: 0.925, room: [0.05, 0.065] },
  line: { colour: '#2b2823', across: 0.63, from: 0.12, wide: 2, tall: 0.76 },
} as const;

export interface ScreenMap {
  readonly points: readonly MapPoint[];
  readonly branch: readonly MapPoint[];
  readonly place: readonly [x: number, y: number, scale: number];
}

export function screenMap(outline: readonly CoursePoint[], branch: readonly CoursePoint[] = []): ScreenMap {
  const all = [...outline, ...branch], xs = all.map(({ x }) => x), zs = all.map(({ z }) => z), left = Math.min(...xs), top = Math.min(...zs), wide = Math.max(...xs) - left, tall = Math.max(...zs) - top;
  const { map } = COURSE_SCREEN, scale = Math.min(map.wide / Math.max(wide, 1), map.tall / Math.max(tall, 1));
  const x = map.left + (map.wide - wide * scale) / 2 - left * scale, y = map.top + (map.tall - tall * scale) / 2 - top * scale;
  const drawn = (line: readonly CoursePoint[]): MapPoint[] => line.map((point) => ({ x: point.x * scale + x, y: point.z * scale + y }));
  return { points: drawn(outline), branch: drawn(branch), place: [x, y, scale] };
}

export function onScreen({ place: [x, y, scale] }: ScreenMap, point: CoursePoint): MapPoint {
  const [wide, tall] = COURSE_SCREEN.size;
  return { x: (point.x * scale + x) / wide, y: (point.z * scale + y) / tall };
}

export function paintScreen(context: CanvasRenderingContext2D, map: ScreenMap): void {
  const [wide, tall] = COURSE_SCREEN.size, { road, branch, gate, text, label, line, gear } = COURSE_SCREEN;
  const back = context.createLinearGradient(0, 0, 0, tall);
  back.addColorStop(0, COURSE_SCREEN.back[0]);
  back.addColorStop(1, COURSE_SCREEN.back[1]);
  context.fillStyle = back;
  context.fillRect(0, 0, wide, tall);
  const path = (points: readonly MapPoint[], width: number, colour: string): void => {
    context.strokeStyle = colour;
    context.lineWidth = width;
    context.lineJoin = 'round';
    context.beginPath();
    points.forEach(({ x, y }, i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
    if (points === map.points) context.closePath();
    context.stroke();
  };
  path(map.branch, branch.edge, road.casing);
  path(map.branch, branch.wide, branch.colour);
  path(map.points, road.edge, road.casing);
  path(map.points, road.wide, road.colour);
  const [first, second] = map.points;
  if (first && second) {
    const length = Math.max(Math.hypot(second.x - first.x, second.y - first.y), 1), across = [-(second.y - first.y) / length * gate.half, (second.x - first.x) / length * gate.half] as const;
    context.strokeStyle = gate.colour;
    context.lineWidth = gate.wide;
    context.beginPath();
    context.moveTo(first.x - across[0], first.y - across[1]);
    context.lineTo(first.x + across[0], first.y + across[1]);
    context.stroke();
  }
  context.fillStyle = line.colour;
  context.fillRect(wide * line.across, tall * line.from, line.wide, tall * line.tall);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `${text.weight} ${text.tall}px ${DIAL_FACE.font}`;
  context.fillStyle = text.faint;
  context.fillText('GEAR', wide * gear.at[0], tall * label.gear);
  context.fillStyle = text.colour;
  context.fillText('SPORT', wide * gear.at[0], tall * label.mode);
}
