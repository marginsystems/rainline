import type { VenueId } from './world/venue.ts';

export type BackdropKey = 'world' | 'coast' | 'city';

const BACKDROP_ORDER: readonly BackdropKey[] = ['coast', 'city', 'world'];

export function backdropKeyFor(id: VenueId): BackdropKey {
  if (id === 'world') return 'world';
  if (id === 'city') return 'city';
  return 'coast';
}

export function usesCarVehicle(id: VenueId): boolean {
  return id !== 'beaver';
}

export function usesCoastReflections(id: VenueId): boolean {
  return id !== 'city';
}

export function prewarmBackdropOrder(current: VenueId): BackdropKey[] {
  const active = backdropKeyFor(current);
  return BACKDROP_ORDER.filter((key) => key !== active);
}
