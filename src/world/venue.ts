import type { Fixtures } from '../../sim/coastline/fixtures.ts';
import type * as THREE from 'three';
import type { Terrain } from '../../sim/body.ts';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import type { Track, TrackLayout } from '../../sim/track.ts';
import type { Sky } from '../render/sky.ts';
import type { FarVoice } from '../audio/far-voices.ts';
import type { Route } from '../road-route.ts';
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
}

export const VENUES: readonly VenueInfo[] = [
  { id: 'mirage', name: 'Mirage Coast', tagline: 'Strada V10 · Mirage Coast', layout: MIRAGE_COAST, traffic: 'none', paint: 'faultline', view: 'chase' },
];

export const DEFAULT_VENUE: VenueId = 'mirage';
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
  readonly dt?: number;
  readonly lap?: number;
  readonly speed?: number;
  readonly route?: Route | undefined;
  readonly brakeLevel?: number;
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
  readonly storm: number;
  readonly terrain: Terrain;
  readonly voices?: readonly FarVoice[];
  readonly jolt?: number;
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
