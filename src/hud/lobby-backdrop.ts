import { usesCarVehicle } from '../venue-backdrop-plan.ts';
import { paintById } from '../world/car-model.ts';
import type { VenueId } from '../world/venue.ts';

export interface LobbyBackdrop {
  setVenue(venue: VenueId): void;
  setPaint(id: string): void;
}

export function createLobbyBackdrop(
  hud: HTMLElement,
  venue: VenueId,
  initialPaint: string | undefined,
  onPaintFallback: (paint: string) => void,
): LobbyBackdrop {
  const container = document.createElement('div');
  container.className = 'lobby-backdrop';
  container.setAttribute('aria-hidden', 'true');
  hud.prepend(container);

  let carVenue = usesCarVehicle(venue);
  let paint = paintById(initialPaint ?? null).id;
  let pending: HTMLImageElement | undefined;
  let shown: HTMLImageElement | undefined;
  let shownPaint: string | undefined;

  const sync = (): void => {
    hud.dataset.lobbyBackdrop = carVenue && shown ? 'ready' : '';
  };
  const load = (): void => {
    if (!carVenue || pending || shownPaint === paint) return;
    const id = paint;
    const image = new Image();
    pending = image;
    image.alt = '';
    image.decoding = 'async';
    image.fetchPriority = shown ? 'auto' : 'high';
    image.src = `lobby/${id}.webp`;
    void image.decode().then(() => {
      if (pending !== image) return;
      if (shown) {
        shown.classList.remove('lobby-backdrop-entering');
        image.classList.add('lobby-backdrop-entering');
        container.replaceChildren(shown, image);
      } else {
        container.replaceChildren(image);
      }
      shown = image;
      shownPaint = id;
      sync();
    }).catch(() => {
      if (pending !== image) return;
      paint = shownPaint ?? paint;
      onPaintFallback(paint);
      sync();
    }).finally(() => {
      if (pending === image) pending = undefined;
    });
  };
  load();
  return {
    setVenue(next) {
      carVenue = usesCarVehicle(next);
      if (!carVenue) pending = undefined;
      sync();
      load();
    },
    setPaint(id) {
      const next = paintById(id).id;
      if (next === paint) return;
      paint = next;
      pending = undefined;
      load();
    },
  };
}
