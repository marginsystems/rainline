import { make } from './dom.ts';
import { createSegmented } from './segmented.ts';

export type Run = 'race' | 'trial';

export const RUNS: readonly { readonly value: Run; readonly label: string; readonly start: string }[] = [
  { value: 'race', label: 'Race', start: 'Race' },
  { value: 'trial', label: 'Time trial', start: 'Drive' },
];

export const runOf = (stored: string | null): Run => (stored === 'trial' ? 'trial' : 'race');

export const startText = (run: Run | null): string => RUNS.find(({ value }) => value === run)?.start ?? 'Race';

export interface RunPicker {
  readonly element: HTMLElement;
  show(run: Run | null): void;
  onPick(handler: (run: Run) => void): void;
}

export function createRunPicker(first: Run | null = null): RunPicker {
  const element = make('div', first === null ? 'runs empty' : 'runs'), choice = createSegmented<Run>(RUNS, first ?? 'race', { label: 'Kind of run' });
  element.inert = true;
  element.append(choice.element);
  return {
    element,
    show(run) {
      element.classList.toggle('empty', run === null);
      element.inert = run === null;
      if (run !== null) choice.show(run);
    },
    onPick: choice.onPick,
  };
}
