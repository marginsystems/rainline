import { courseText, UNITS } from '../units.ts';
import { drawCourse, type CourseShape } from './course-map.ts';
import { make } from './dom.ts';
import { createSwapText } from './swap-text.ts';

export const TRACK_CARD = {
  outlineSize: 64,
  outlineInset: 3,
} as const;

export interface TrackOption {
  readonly id: string;
  readonly name: string;
}

export interface TrackPicker {
  readonly element: HTMLElement;
  setCurrent(id: string): void;
  onChange(handler: (id: string) => void): void;
}

export function createTrackPicker(options: readonly TrackOption[], current: string, courseOf: (id: string) => CourseShape | null): TrackPicker {
  const handlers: ((id: string) => void)[] = [];
  const element = make('div', 'tracks');
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', 'Course');
  let active = current;
  const cards = options.map((option) => {
    const card = make('div', 'track-card'), button = make('button', 'track-option', option.name), course = courseOf(option.id);
    button.type = 'button';
    button.addEventListener('click', () => {
      if (option.id === active) return;
      for (const handler of handlers) handler(option.id);
    });
    card.append(button);
    if (course) {
      const length = createSwapText('track-length', courseText(UNITS.current, course.metres));
      UNITS.onChange((units) => length.set(courseText(units, course.metres)));
      card.append(length.element, drawCourse(course, TRACK_CARD.outlineSize, TRACK_CARD.outlineInset));
    }
    element.append(card);
    return { id: option.id, card, button };
  });
  const setCurrent = (id: string): void => {
    active = id;
    for (const entry of cards) {
      entry.card.classList.toggle('active', entry.id === id);
      entry.button.setAttribute('aria-pressed', String(entry.id === id));
    }
  };
  setCurrent(current);
  return { element, setCurrent, onChange(handler) { handlers.push(handler); } };
}
