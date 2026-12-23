import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseVenue, DEFAULT_VENUE, venueAddress, venueInfo, VENUES } from './venue.ts';

test('with nothing saved the game opens on Mirage Coast', () => {
  assert.equal(DEFAULT_VENUE, 'mirage');
  assert.equal(chooseVenue('', null), 'mirage');
  assert.equal(chooseVenue('', 'somewhere'), 'mirage');
});

test('Mirage Coast is the only course, and retired links and saved choices open it', () => {
  assert.deepEqual(VENUES.map(({ id }) => id), ['mirage']);
  assert.equal(chooseVenue('?track=mirage', null), 'mirage');
  assert.equal(chooseVenue('', 'mirage'), 'mirage');
  for (const id of ['city', 'coast', 'world', 'beaver'] as const) {
    assert.equal(chooseVenue('?track=' + id, id, id), 'mirage');
  }
});

test('venueAddress always carries the picked track in the URL and preserves other query parameters', () => {
  const plain = venueAddress('/', 'mirage');
  assert.equal(plain, '/?track=mirage');
  assert.equal(chooseVenue(plain.slice(plain.indexOf('?')), null), 'mirage');
  const switched = venueAddress('/b/abc/', 'beaver', '?mp=ws%3A%2F%2Flocalhost%3A8798&track=world');
  const params = new URLSearchParams(switched.slice(switched.indexOf('?')));
  assert.equal(params.get('track'), 'beaver');
  assert.equal(params.get('mp'), 'ws://localhost:8798');
  assert.equal(chooseVenue(switched.slice(switched.indexOf('?')), null), 'mirage');
});

test('every track has its own name, tagline and layout', () => {
  assert.equal(new Set(VENUES.map((venue) => venue.name)).size, VENUES.length);
  for (const venue of VENUES) {
    assert.equal(venueInfo(venue.id), venue);
    assert.ok(venue.tagline.length > 0 && venue.layout.points.length > 8);
  }
});
