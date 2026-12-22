import { CAR_TUNE_IDS, carTuneFor, parseTuneId, TUNE_STORAGE_KEY, type CarTuneId } from '../../sim/tuning.ts';
import { createSegmented } from './segmented.ts';

export interface TuneControl {
  readonly element: HTMLElement;
  readonly tune: CarTuneId;
  onChange(handler: (tune: CarTuneId) => void): void;
  set(tune: CarTuneId): void;
}

function readStored(storage: Storage | null): CarTuneId {
  try {
    return parseTuneId(storage?.getItem(TUNE_STORAGE_KEY) ?? null);
  } catch {
    return parseTuneId(null);
  }
}

export function createTuneControl(storage: Storage | null, onPick?: () => void): TuneControl {
  let tune = readStored(storage);
  const handlers: ((tune: CarTuneId) => void)[] = [];
  const picker = createSegmented(CAR_TUNE_IDS.map((id) => ({ value: id, label: carTuneFor(id).name })), tune, { label: 'Handling' });
  picker.onPick((next) => {
    commit(next);
    onPick?.();
  });

  function commit(next: CarTuneId): void {
    tune = next;
    try {
      storage?.setItem(TUNE_STORAGE_KEY, next);
    } catch {
      picker.show(next);
    }
    picker.show(next);
    for (const handler of handlers) handler(tune);
  }

  return {
    element: picker.element,
    get tune() { return tune; },
    onChange(handler) { handlers.push(handler); },
    set: commit,
  };
}
