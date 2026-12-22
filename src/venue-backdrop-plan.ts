import type { VenueId } from './world/venue.ts';

export type BackdropKey = 'world' | 'coast' | 'city' | 'mirage';

const BACKDROP_ORDER: readonly BackdropKey[] = ['coast', 'city', 'world', 'mirage'];

export function backdropKeyFor(id: VenueId): BackdropKey {
  if (id === 'world') return 'world';
  if (id === 'city') return 'city';
  if (id === 'mirage') return 'mirage';
  return 'coast';
}

export function usesCarVehicle(id: VenueId): boolean {
  return id !== 'beaver';
}

export function usesCoastReflections(id: VenueId): boolean {
  return id !== 'city' && id !== 'mirage';
}

export function prewarmBackdropOrder(current: VenueId): BackdropKey[] {
  const active = backdropKeyFor(current);
  return BACKDROP_ORDER.filter((key) => key !== active);
}

export interface ShowablePart {
  visible: boolean;
}

export function compileWhileShown<T extends ShowablePart>(parts: readonly T[], compile: (part: T) => void): void {
  const shown = parts.map((part) => part.visible);
  for (const part of parts) part.visible = true;
  for (const part of parts) compile(part);
  parts.forEach((part, i) => { part.visible = shown[i] ?? false; });
}
