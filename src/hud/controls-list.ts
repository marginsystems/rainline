import { make } from './dom.ts';

export interface ControlLine {
  readonly keys: readonly string[];
  readonly action: string;
}

export interface CourseMoves {
  readonly kicks: boolean;
  readonly flies: boolean;
}

const line = (action: string, ...keys: readonly string[]): ControlLine => ({ keys, action });

export const LOBBY_HINTS: readonly ControlLine[] = [line('Drive', 'WASD'), line('Drift', 'Space'), line('Nitro', 'Shift'), line('Pause', 'Esc')];

const DRIVING: readonly ControlLine[] = [
  line('Throttle', 'W', '↑'), line('Brake, reverse', 'S', '↓'), line('Steer', 'A', 'D', '←', '→'), line('Handbrake', 'Space'), line('Nitro', 'Shift'),
  line('Reset the car', 'R'), line('Horn', 'H'), line('Pause', 'Esc', 'P'),
];
const VIEWING: readonly ControlLine[] = [line('Camera', 'V'), line('Look around', 'Mouse'), line('Rain on or off', 'T'), line('Graphics', 'G'), line('Radio on or off', 'Q'), line('Next song', 'E'), line('Mute', 'M')];
const LOOK_BACK: readonly ControlLine[] = [line('Look back', 'C', 'Right click')];
const FLYING: readonly ControlLine[] = [line('Barrel roll in flight', 'Space + steer')];
const KICKS: readonly ControlLine[] = [line('Bump left', 'Z'), line('Bump right', 'C'), line('Look back', 'Right click')];

export const controlLines = ({ kicks, flies }: CourseMoves): readonly ControlLine[] => [...DRIVING, ...VIEWING, ...kicks ? KICKS : LOOK_BACK, ...flies ? FLYING : []];

export function drawControls(className: string, lines: readonly ControlLine[]): HTMLUListElement {
  const list = make('ul', className);
  list.append(...lines.map(({ keys, action }) => {
    const item = make('li', ''), chips = make('span', 'key-chips');
    chips.append(...keys.map((key) => make('kbd', 'key-chip', key)));
    item.append(chips, make('span', '', action));
    return item;
  }));
  return list;
}
