import type { VenueId } from './world/venue.ts';

export interface VenueSwitcher<T extends { dispose(): void }> {
  readonly current: T | null;
  switchTo(id: VenueId): Promise<T | null>;
}

export function createVenueSwitcher<T extends { dispose(): void }, P>(
  prepare: (id: VenueId) => Promise<P>,
  mount: (id: VenueId, prepared: P) => T,
  onReady?: (active: T) => void,
): VenueSwitcher<T> {
  let active: T | null = null;
  let token = 0;
  return {
    get current() { return active; },
    async switchTo(id) {
      const myToken = ++token;
      const prepared = await prepare(id);
      if (myToken !== token) return null;
      active?.dispose();
      active = mount(id, prepared);
      onReady?.(active);
      return active;
    },
  };
}
