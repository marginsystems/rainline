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

test('one course needs no picker', () => {
  withFakeDom(() => {
    const lobby = createLobby({ tracks: [{ id: 'city', name: 'Midnight Loop' }], current: 'city', tagline: '', courseOf: () => null });
    assert.equal(fake(lobby.picker.element).hidden, true);
  });
});
