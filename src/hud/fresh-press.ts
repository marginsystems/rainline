export interface FreshPress {
  begin(): void;
  take(): boolean;
}

export function createFreshPress(page: Pick<Window, 'addEventListener'>): FreshPress {
  const down = new Set<number>();
  let early = new Set<number>(), fresh = true;
  page.addEventListener('pointerdown', ({ pointerId }) => {
    down.add(pointerId);
    early.delete(pointerId);
    fresh = true;
  }, true);
  page.addEventListener('pointerup', ({ pointerId }) => {
    down.delete(pointerId);
    fresh = !early.delete(pointerId);
  }, true);
  page.addEventListener('pointercancel', ({ pointerId }) => {
    down.delete(pointerId);
    early.delete(pointerId);
  }, true);
  return {
    begin() { early = new Set(down); },
    take() {
      const was = fresh;
      fresh = true;
      return was;
    },
  };
}
