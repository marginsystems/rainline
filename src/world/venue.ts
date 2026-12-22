import type { Fixtures } from '../../sim/coastline/fixtures.ts';
import type * as THREE from 'three';
import type { Terrain } from '../../sim/body.ts';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { MIDNIGHT_LOOP, type Track, type TrackLayout } from '../../sim/track.ts';
import type { Sky } from '../render/sky.ts';
import type { RoadSurface } from './road-material.ts';

export type VenueId = 'world' | 'coast' | 'city' | 'beaver' | 'mirage';

export type TrafficMode = 'none' | 'kicks' | 'ram';

export interface VenueInfo {
  readonly id: VenueId;
  readonly name: string;
  readonly tagline: string;
  readonly layout: TrackLayout;
  readonly traffic: TrafficMode;
  readonly paint?: string;
  readonly view?: 'chase' | 'far';
  readonly coolAccent?: readonly [number, number];
}

export const coolAccentAt = (info: VenueInfo, station: number): boolean => info.coolAccent !== undefined && station >= info.coolAccent[0] && station < info.coolAccent[1];

export const VENUES: readonly VenueInfo[] = [
  { id: 'city', name: 'Midnight Loop', tagline: 'Strada V10 · Midnight Loop', layout: MIDNIGHT_LOOP, traffic: 'none' },
  { id: 'mirage', name: 'Mirage Coast', tagline: 'Strada V10 · Mirage Coast', layout: MIRAGE_COAST, traffic: 'none', paint: 'faultline', view: 'chase', coolAccent: [470, 1290] },
];

export const DEFAULT_VENUE: VenueId = 'city';
export const VENUE_STORAGE_KEY = 'rainline.track';
export const VENUE_QUERY = 'track';

export interface VenueView {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly trackIndex: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly treeDetailMetres: number;
  readonly hillOakMetres: number;
  readonly hillCrownReach?: number;
  readonly townDetailMetres?: number;
  readonly grassDensity?: number;
}

export interface Venue {
  readonly fixtures?: Fixtures;
  readonly info: VenueInfo;
  readonly track: Track;
  readonly sky: Sky;
  readonly road: RoadSurface;
  readonly group: THREE.Group;
  readonly overlays: THREE.Object3D[];
  readonly rainColour: readonly [number, number, number];
  readonly rainAmount: number;
  readonly rainDensity: number;
  readonly terrain: Terrain;
  update(view: VenueView): number;
  dispose?(): void;
}

const isVenueId = (value: string | null): value is VenueId => VENUES.some((venue) => venue.id === value);

export function chooseVenue(search: string, stored: string | null, fallback: VenueId = DEFAULT_VENUE): VenueId {
  const asked = new URLSearchParams(search).get(VENUE_QUERY);
  if (isVenueId(asked)) return asked;
  return isVenueId(stored) ? stored : isVenueId(fallback) ? fallback : DEFAULT_VENUE;
}

export function venueAddress(path: string, id: string, search = ''): string {
  const params = new URLSearchParams(search);
  params.set(VENUE_QUERY, id);
  return `${path}?${params.toString()}`;
}

export function venueInfo(id: VenueId): VenueInfo {
  const found = VENUES.find((venue) => venue.id === id) ?? VENUES[0];
  if (!found) throw new Error('no venues are defined');
  return found;
}
