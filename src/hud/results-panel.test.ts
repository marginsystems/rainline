import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom, type FakeElement } from '../../test/fake-dom.ts';
import type { Standing } from '../../sim/mirage/race-end.ts';
import type { FreshPress } from './fresh-press.ts';
import { createResultsPanel, gapText, type Racer, type ResultsChoice } from './results-panel.ts';

const racer = (seat: number, name: string): Racer => ({ seat, name, swatch: '#aa2211', mine: seat < 0 });
const RACERS = [racer(-1, 'You'), racer(0, 'Ostro'), racer(1, 'Libeccio'), racer(2, 'Ponente')];
const standing = (seat: number, place: number, gap: number, crossed = true): Standing => ({ seat, place, seconds: 130 + gap, gap, crossed });
const FIRST = [standing(1, 1, 0), standing(-1, 2, 1.25), standing(0, 3, 3.44, false), standing(2, 4, 71, false)];

function bench(run: (panel: ReturnType<typeof createResultsPanel>, element: FakeElement, picked: ResultsChoice[], buttons: readonly FakeElement[]) => void, fresh?: FreshPress): void {
  withFakeDom(() => {
    const panel = createResultsPanel(fresh), element = fake(panel.element), picked: ResultsChoice[] = [];
    panel.onPick((choice) => picked.push(choice));
    panel.show({ place: 2, seconds: 131.25, bestLap: 42.1, bestDrift: 1240, racers: RACERS, standings: FIRST });
    run(panel, element, picked, element.all(({ tag }) => tag === 'button'));
  });
}

test('the gap is exact once a car is home and a rough one while it is still out', () => {
  assert.deepEqual(FIRST.map(gapText), ['2:10.000', '+1.250', '+3.4', '+1:11.000']);
});

test('the panel says place, times and drift, and lists every car in order with its gap', () => {
  bench((_panel, element) => {
    assert.equal(element.byClass('menu-title')[0]?.textContent, '2nd of 4');
    assert.deepEqual(element.all(({ tag }) => tag === 'dt').map(({ textContent }) => textContent), ['Total time', 'Best lap', 'Best drift']);
    assert.deepEqual(element.all(({ tag }) => tag === 'dd').map(({ textContent }) => textContent), ['2:11.250', '0:42.100', '1,240']);
    const rows = element.byClass('result-row');
    assert.deepEqual(rows.map((row) => row.getAttribute('aria-label')), ['2nd, You, +1.250', '3rd, Ostro, +3.4', '1st, Libeccio, 2:10.000', '4th, Ponente, +1:11.000']);
    assert.deepEqual(rows.map((row) => row.styles.get('--at')), ['1', '2', '0', '3']);
    assert.deepEqual(rows.map((row) => [row.classes.has('mine'), row.classes.has('due')]), [[true, false], [false, true], [false, false], [false, true]]);
  });
});

test('a rival that crosses later moves to its real place in the same row, nothing is drawn anew', () => {
  bench((panel, element) => {
    const rows = [...element.byClass('result-row')];
    panel.order([standing(1, 1, 0), standing(-1, 2, 1.25), standing(2, 3, 3.1), standing(0, 4, 3.62, false)]);
    assert.deepEqual([...element.byClass('result-row')], rows);
    assert.deepEqual(rows.map((row) => row.styles.get('--at')), ['1', '3', '0', '2']);
    assert.equal(rows[3]?.byClass('result-gap')[0]?.children.at(-1)?.textContent, '+3.100');
    assert.equal(rows[3]?.classes.has('due'), false);
  });
});

test('nothing can be pressed before the panel is armed', () => {
  bench((panel, element, picked, buttons) => {
    panel.arm(false);
    assert.equal(element.inert, true);
    for (const button of buttons) button.fire('click');
    buttons[0]?.fire('keydown', 'Enter');
    panel.press();
    assert.deepEqual(picked, []);
    panel.arm(true);
    assert.deepEqual([element.inert, buttons[0]?.focused], [false, true]);
    for (const button of buttons) button.fire('click');
    assert.deepEqual(picked, ['again', 'lobby']);
  });
});

test('a finger still down from driving presses nothing as it lifts from the glass', () => {
  const said: string[] = [];
  let mine = false;
  bench((panel, _element, picked, buttons) => {
    panel.arm(true);
    assert.deepEqual(said, ['begin']);
    const [again, lobby] = buttons;
    assert.ok(again && lobby);
    again.focused = false;
    lobby.fire('click');
    assert.deepEqual([picked, again.focused], [[], true]);
    mine = true;
    lobby.fire('click');
    assert.deepEqual(picked, ['lobby']);
  }, { begin: () => { said.push('begin'); }, take: () => mine });
});

test('arrows, Enter and Space work the buttons, and a key still held from driving does not', () => {
  bench((panel, _element, picked, buttons) => {
    panel.arm(true);
    const [again, lobby] = buttons;
    assert.ok(again && lobby);
    assert.equal(again.fire('keydown', 'Enter', again, true).prevented, true);
    assert.equal(again.fire('keydown', 'ArrowRight', again, true).prevented, true);
    assert.deepEqual([picked, lobby.focused], [[], false]);
    again.fire('keydown', 'ArrowRight');
    assert.equal(lobby.focused, true);
    assert.equal(lobby.fire('keydown', ' ').prevented, true);
    assert.equal(lobby.fire('keyup', ' ').prevented, true);
    again.fire('keydown', 'Enter');
    assert.deepEqual(picked, ['lobby', 'again']);
    assert.equal(again.fire('keydown', 'KeyW').prevented, false);
  });
});

test('a gamepad walks and presses the same buttons', () => {
  bench((panel, _element, picked, buttons) => {
    panel.arm(true);
    panel.move(1);
    buttons[1]?.fire('focus');
    panel.press();
    panel.move(1);
    assert.equal(buttons[0]?.focused, true);
    buttons[0]?.fire('focus');
    panel.press();
    assert.deepEqual(picked, ['lobby', 'again']);
  });
});
