import type * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import type { Track } from '../../../sim/track.ts';
import { onMain } from './divider.ts';
import { HEAVE, risen } from './heave.ts';
import { OPENINGS } from './openings.ts';
import { edgeCorners, roadOf, roadPatch, ROAD_PATCH, type EdgeCorner, type PatchCorner } from './road-patch.ts';
import { STREET } from './street.ts';
import { acrossTo, besideMain, DECK, spotOn, waysOf } from './way-deck.ts';

export const FORK_APRON = {
  laterals: [12.42, DECK.road, 13.1, 13.9, 14.7, DECK.street.kerb, 15.58],
  before: 0.12,
  under: 0.008,
  beneath: 0.08,
  settles: 3.4,
  apart: 0.5,
  light: 0.74,
  waits: 0.05,
} as const;

export function laneHeight(lateral: number): number {
  const points = [{ lateral: DECK.road, y: 0 }, ...STREET.parking], next = points.findIndex((point) => point.lateral >= lateral), high = points[next], low = points[next - 1];
  if (!high) return points.at(-1)?.y ?? 0;
  return low ? lerp(low.y, high.y, (lateral - low.lateral) / (high.lateral - low.lateral)) : high.y;
}

export const apronLies = (station: number, ahead: number): number => -FORK_APRON.waits * (1 - risen(HEAVE.waves.opens, station, ahead, OPENINGS.lane.until));

export const shoreOf = (track: Track): number => waysOf(track).sky.fromMain(DECK.street.until);

export function onAsphalt(track: Track, along: number, lateral: number, room: number): boolean {
  const beside = besideMain(track, along, lateral).lateral + room;
  return beside < DECK.road || (along < shoreOf(track) - room && beside < DECK.street.kerb);
}

export function apronRows(track: Track, edge: readonly EdgeCorner[]): PatchCorner[][] {
  const { laterals, before, under, beneath, settles, apart, light } = FORK_APRON, { lane } = OPENINGS, { track: sky } = waysOf(track).sky, shore = shoreOf(track), last = laterals.length - 1;
  const dim = (lateral: number): number => lerp(1, light, Math.min(1, Math.max(0, (lateral - DECK.road) / (DECK.street.kerb - DECK.road))));
  const outer = (k: number): boolean => k === 0 || k === last;
  const across = (station: number, sunk = 0): PatchCorner[] => laterals.map((lateral, k) => {
    const y = laneHeight(lateral) * (1 - smoothstep(lane.from, lane.from + settles, station));
    return { station, lateral, at: onMain(track, station, lateral, y - (outer(k) ? under : sunk)), light: dim(lateral) };
  });
  const along = (past: number, sunk: number): PatchCorner[] => laterals.map((lateral, k) => {
    const place = acrossTo(track, shore, lateral), [x, , z] = spotOn(sky, shore + past, place);
    return { station: besideMain(track, shore + past, place).station, lateral, at: [x, outer(k) ? -under : sunk, z], light: dim(lateral) };
  });
  const ends = along(0, 0), first = Math.min(...ends.map(({ station }) => station)) - apart;
  return [across(lane.from - before, under), ...edge.filter(({ station }) => station > lane.from && station < first).map(({ station }) => across(station)), ends, along(beneath, -under)];
}

export function buildApron(track: Track): THREE.Mesh | null {
  const road = roadOf(track), { lane } = OPENINGS;
  if (!road) return null;
  const edge = edgeCorners(track, road, lane.from - ROAD_PATCH.reach, lane.until + ROAD_PATCH.reach), apron = roadPatch(track, road, apronRows(track, edge), edge);
  apron.name = 'fork-apron';
  return apron;
}
