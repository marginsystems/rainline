import type { VenueId } from '../world/venue.ts';
import { createSegmented } from './segmented.ts';

export type TrafficDensity = 'off' | 'low' | 'medium' | 'high';

export const TRAFFIC_STORAGE_KEY = 'rainline.traffic';
export const DEFAULT_TRAFFIC_DENSITY: TrafficDensity = 'medium';
export const TRAFFIC_DENSITIES: readonly TrafficDensity[] = ['off', 'low', 'medium', 'high'];

const LABELS: Record<TrafficDensity, string> = {
  off: 'Off',
  low: 'Low',
  medium: 'Med',
  high: 'High',
};

const COUNTS: Record<VenueId, Record<TrafficDensity, number>> = {
  world: { off: 0, low: 14, medium: 26, high: 38 },
  coast: { off: 0, low: 10, medium: 22, high: 36 },
  city: { off: 0, low: 6, medium: 12, high: 22 },
  beaver: { off: 0, low: 16, medium: 30, high: 38 },
  mirage: { off: 0, low: 0, medium: 0, high: 0 },
};

export function parseTrafficDensity(stored: string | null): TrafficDensity {
  return TRAFFIC_DENSITIES.find((option) => option === stored) ?? DEFAULT_TRAFFIC_DENSITY;
}

export const trafficDensityLabel = (density: TrafficDensity): string => LABELS[density];

export const trafficCountFor = (venue: VenueId, density: TrafficDensity): number => COUNTS[venue][density];

export interface TrafficControl {
  readonly element: HTMLElement;
  readonly density: TrafficDensity;
  onChange(handler: (density: TrafficDensity) => void): void;
  set(density: TrafficDensity): void;
}

function readStored(storage: Storage | null): TrafficDensity {
  try {
    return parseTrafficDensity(storage?.getItem(TRAFFIC_STORAGE_KEY) ?? null);
  } catch {
    return DEFAULT_TRAFFIC_DENSITY;
  }
}

export function createTrafficControl(storage: Storage | null, onPick?: () => void): TrafficControl {
  let density = readStored(storage);
  const handlers: ((density: TrafficDensity) => void)[] = [];
  const picker = createSegmented(TRAFFIC_DENSITIES.map((id) => ({ value: id, label: LABELS[id] })), density, { label: 'Traffic' });
  picker.onPick((next) => {
    commit(next);
    onPick?.();
  });

  function commit(next: TrafficDensity): void {
    density = next;
    try {
      storage?.setItem(TRAFFIC_STORAGE_KEY, next);
    } catch {
      picker.show(next);
    }
    picker.show(next);
    for (const handler of handlers) handler(density);
  }

  return {
    element: picker.element,
    get density() { return density; },
    onChange(handler) { handlers.push(handler); },
    set: commit,
  };
}
