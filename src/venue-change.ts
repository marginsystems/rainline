import type { VenueId } from './world/venue.ts';

export interface VenueChangeSteps {
  current(): VenueId;
  begin(): Promise<void>;
  load(id: VenueId): Promise<void>;
  warm(): Promise<void>;
  end(landed: boolean): void;
}

export interface VenueChange {
  readonly busy: boolean;
  to(id: VenueId): Promise<boolean>;
}

export function createVenueChange(steps: VenueChangeSteps): VenueChange {
  let busy = false;
  return {
    get busy() { return busy; },
    async to(id) {
      if (busy || id === steps.current()) return false;
      busy = true;
      let landed = false;
      try {
        await steps.begin();
        await steps.load(id);
        landed = true;
        await steps.warm();
      } catch (error) {
        console.error(error);
      } finally {
        busy = false;
        steps.end(landed);
      }
      return landed;
    },
  };
}
