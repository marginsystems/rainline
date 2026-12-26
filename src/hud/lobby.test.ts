import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { createLobby } from './lobby.ts';

test('the race button waits for the course, and the pickers lock while one loads', () => {
  withFakeDom(() => {
    const lobby = createLobby({ tracks: [{ id: 'city', name: 'Midnight Loop' }, { id: 'mirage', name: 'Mirage Coast' }], current: 'city', tagline: 'Strada V10', courseOf: () => null });
    const start = fake(lobby.element).byClass('start')[0];
    let races = 0, settings = 0;
    lobby.onStart(() => { races++; });
    lobby.onSettings(() => { settings++; });
    assert.equal(start?.disabled, true);
    lobby.setReady(true);
    assert.equal(start?.disabled, false);
    start?.fire('click');
    fake(lobby.element).byClass('secondary')[0]?.fire('click');
    assert.deepEqual([races, settings], [1, 1]);
    lobby.setBusy(true);
    assert.equal(fake(lobby.picker.element).inert, true);
    assert.equal(fake(lobby.paints.element).inert, true);
  });
});

test('the start button follows the selected run and waits for the race grid', () => {
  withFakeDom(() => {
    const lobby = createLobby({ tracks: [{ id: 'mirage', name: 'Mirage Coast' }], current: 'mirage', tagline: '', courseOf: () => null, run: 'trial' });
    const root = fake(lobby.element), runs = root.byClass('runs')[0], start = root.byClass('start')[0];
    lobby.setRun('trial');
    assert.equal(runs?.inert, true);
    lobby.setReady(true);
    assert.equal(start?.getAttribute('aria-label'), 'Drive');
    runs?.byClass('segment')[0]?.fire('click');
    lobby.setReady(false);
    assert.deepEqual([runs?.inert, start?.disabled], [true, true]);
    lobby.setReady(true);
    assert.deepEqual([runs?.inert, start?.getAttribute('aria-label')], [false, 'Race']);
    runs?.byClass('segment')[1]?.fire('click');
    assert.equal(start?.getAttribute('aria-label'), 'Drive');
  });
});

test('the menu has its full height before the course is there', () => {
  withFakeDom(() => {
    const options = { tracks: [{ id: 'mirage', name: 'Mirage Coast' }], current: 'mirage', tagline: '', courseOf: () => null };
    const folded = (lobby: ReturnType<typeof createLobby>): boolean | undefined => fake(lobby.element).byClass('runs')[0]?.classes.has('empty');
    assert.equal(folded(createLobby({ ...options, run: 'race' })), false);
    assert.equal(folded(createLobby(options)), true);
  });
});

test('one course needs no picker', () => {
  withFakeDom(() => {
    const lobby = createLobby({ tracks: [{ id: 'city', name: 'Midnight Loop' }], current: 'city', tagline: '', courseOf: () => null });
    assert.equal(fake(lobby.picker.element).hidden, true);
  });
});

test('the lobby says who built the game and links to them, after the start button', () => {
  withFakeDom(() => {
    const lobby = createLobby({ tracks: [{ id: 'city', name: 'Midnight Loop' }], current: 'city', tagline: '', courseOf: () => null });
    const lines = fake(lobby.element).children, credit = lines.find((line) => line.getAttribute('id') === 'maker');
    assert.equal(credit?.textContent, 'Built by Mergestorm');
    assert.equal(credit?.getAttribute('href'), 'https://mergestorm.ai/?utm_source=rainline&utm_medium=game&utm_campaign=built-by');
    assert.ok(credit && lines.indexOf(credit) > lines.findIndex((line) => line.classes.has('menu-actions')), 'Tab reaches Race and Settings first');
  });
});
