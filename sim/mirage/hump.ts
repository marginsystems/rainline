import { clamp, smoothstep } from '../math.ts';
import type { Track } from '../track.ts';
import { crestHeight } from './course.ts';

export const HUMP = { from: 28, crown: 82, flat: 100, to: 186, height: 9, until: 500 } as const;
export const HUMP_WAVE = {
  wakes: 1.45, go: 3.35, lasts: 1.25, nearer: 0.027, beyond: 0.012, arrives: 0.72, settles: 0.94,
  surge: { height: 6, grows: [30, 62], fades: [104, 150] },
} as const;

const UP = Number.POSITIVE_INFINITY;
const clock = { seconds: 0 };

export const humpSeconds = (): number => clock.seconds;

export function settleHump(distance: number): void {
  if (distance < HUMP.until) clock.seconds = distance > 0 ? UP : 0;
}

export function followHump(distance: number, step: 'waits' | 'counts' | 'races', dt: number, last = distance): void {
  if (distance >= HUMP.until && last >= HUMP.to) clock.seconds = 0;
  else if (step !== 'waits' && (distance < HUMP.until || clock.seconds > 0)) clock.seconds = (step === 'races' ? Math.max(clock.seconds, HUMP_WAVE.go) : clock.seconds) + dt;
}

const rounded = (share: number): number => (1 - Math.cos(Math.PI * clamp(share, 0, 1))) / 2;

export function humpHeight(station: number): number {
  const { from, crown, flat, to, height } = HUMP;
  if (station <= from || station >= to) return 0;
  return height * (station < flat ? rounded((station - from) / (crown - from)) : rounded((to - station) / (to - flat)));
}

export const humpFull = (station: number): number => (station <= HUMP.from || station >= HUMP.to ? 0 : humpHeight(station) - crestHeight(station));

export function humpBegins(station: number): number {
  const { crown, flat } = HUMP, { wakes, nearer, beyond } = HUMP_WAVE;
  return wakes + (station < crown ? (crown - station) * nearer : Math.max(0, station - flat) * beyond);
}

export const humpPhase = (station: number, seconds: number): number => clamp((seconds - humpBegins(station)) / HUMP_WAVE.lasts, 0, 1);

export function humpSurge(station: number): number {
  const { height, grows, fades } = HUMP_WAVE.surge;
  return height * smoothstep(grows[0], grows[1], station) * (1 - smoothstep(fades[0], fades[1], station));
}

export function humpShare(phase: number): number {
  const share = clamp(phase / HUMP_WAVE.arrives, 0, 1);
  return share * share * share * (share * (share * 6 - 15) + 10);
}

export const humpSwing = (phase: number): number => Math.sin(Math.PI * clamp(phase / HUMP_WAVE.settles, 0, 1)) ** 2;

export function humpRise(station: number, seconds: number): number {
  if (seconds <= HUMP_WAVE.wakes || station <= HUMP.from || station >= HUMP.to) return 0;
  const phase = humpPhase(station, seconds);
  return humpFull(station) * humpShare(phase) + humpSurge(station) * humpSwing(phase);
}

export const HUMP_DONE = Math.max(humpBegins(HUMP.from), humpBegins(HUMP.to)) + HUMP_WAVE.lasts;

export function humped(track: Track, seconds: () => number = humpSeconds): Track {
  const { relief } = track;
  if (!relief) return track;
  return { ...track, relief: { ...relief, height: (station, lateral, flat) => relief.height(station, lateral, flat) + humpRise(station, seconds()), passing: (station) => humpRise(station, seconds()) > 0 } };
}

export const fullyHumped = (track: Track): Track => humped(track, () => UP);
