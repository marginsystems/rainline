import { createSegmented } from './segmented.ts';

export type QualityChoice = 'auto' | number;

export const QUALITY_STORAGE_KEY = 'rainline.quality';
export const DEFAULT_QUALITY: QualityChoice = 0;

export const defaultQuality = (touch: boolean): QualityChoice => (touch ? 'auto' : DEFAULT_QUALITY);

export function parseQualityChoice(stored: string | null, tiers: number, fallback: QualityChoice = DEFAULT_QUALITY): QualityChoice {
  if (stored === 'auto') return 'auto';
  const level = stored === null || stored === '' ? Number.NaN : Number(stored);
  return Number.isInteger(level) && level >= 0 && level < tiers ? level : fallback;
}

export function nextQualityChoice(choice: QualityChoice, tiers: number): QualityChoice {
  if (choice === 'auto') return 0;
  return choice + 1 < tiers ? choice + 1 : 'auto';
}

export const qualityLabel = (choice: QualityChoice, names: readonly string[]): string => (choice === 'auto' ? 'Auto' : names[choice] ?? 'Auto');

const SHORT_NAMES: Readonly<Partial<Record<string, string>>> = { Medium: 'Med', Minimum: 'Min' };

export const shortQualityLabel = (choice: QualityChoice, names: readonly string[]): string => {
  const label = qualityLabel(choice, names);
  return SHORT_NAMES[label] ?? label;
};

export interface QualityControl {
  readonly element: HTMLElement;
  readonly choice: QualityChoice;
  onChange(handler: (choice: QualityChoice) => void): void;
  set(choice: QualityChoice): void;
}

function readStored(storage: Storage | null, tiers: number, fallback: QualityChoice): QualityChoice {
  try {
    return parseQualityChoice(storage?.getItem(QUALITY_STORAGE_KEY) ?? null, tiers, fallback);
  } catch {
    return fallback;
  }
}

export function createQualityControl(storage: Storage | null, names: readonly string[], fallback: QualityChoice = DEFAULT_QUALITY): QualityControl {
  let choice = readStored(storage, names.length, fallback);
  const handlers: ((choice: QualityChoice) => void)[] = [];
  const choices: QualityChoice[] = ['auto', ...names.map((_name, level) => level)];
  const picker = createSegmented(choices.map((value) => ({ value, label: shortQualityLabel(value, names), title: qualityLabel(value, names) })), choice, { label: 'Graphics' });

  function commit(next: QualityChoice): void {
    choice = next;
    picker.show(next);
    for (const handler of handlers) handler(choice);
    try {
      storage?.setItem(QUALITY_STORAGE_KEY, String(next));
    } catch {
      return;
    }
  }
  picker.onPick(commit);

  return {
    element: picker.element,
    get choice() { return choice; },
    onChange(handler) { handlers.push(handler); },
    set: commit,
  };
}
