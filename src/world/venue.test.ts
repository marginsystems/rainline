import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseVenue, coolAccentAt, DEFAULT_VENUE, venueAddress, venueInfo, VENUES } from './venue.ts';

test('with nothing saved the game opens in the Midnight Loop', () => {
  assert.equal(DEFAULT_VENUE, 'city');
  assert.equal(chooseVenue('', null), 'city');
  assert.equal(chooseVenue('', 'somewhere'), 'city');
});

test('Midnight Loop stays the default and retired links and saved choices fall back to it', () => {
  assert.equal(venueInfo('city').traffic, 'none');
  assert.deepEqual(VENUES.map(({ id }) => id), ['city', 'mirage']);
  assert.equal(chooseVenue('', null), 'city');
  assert.equal(chooseVenue('?track=mirage', null), 'mirage');
  assert.equal(chooseVenue('', 'mirage'), 'mirage');
  for (const id of ['coast', 'world', 'beaver'] as const) {
    assert.equal(chooseVenue('?track=' + id, id, id), 'city');
  }
});

test('venueAddress always carries the picked track in the URL and preserves other query parameters', () => {
  const plain = venueAddress('/', 'city');
  assert.equal(plain, '/?track=city');
  assert.equal(chooseVenue(plain.slice(plain.indexOf('?')), null), 'city');
  const switched = venueAddress('/b/abc/', 'beaver', '?mp=ws%3A%2F%2Flocalhost%3A8798&track=world');
  const params = new URLSearchParams(switched.slice(switched.indexOf('?')));
  assert.equal(params.get('track'), 'beaver');
  assert.equal(params.get('mp'), 'ws://localhost:8798');
  assert.equal(chooseVenue(switched.slice(switched.indexOf('?')), null), 'city');
});

test('every track has its own name, tagline and layout', () => {
  assert.equal(new Set(VENUES.map((venue) => venue.name)).size, VENUES.length);
  for (const venue of VENUES) {
    assert.equal(venueInfo(venue.id), venue);
    assert.ok(venue.tagline.length > 0 && venue.layout.points.length > 8);
  }
});

test('Mirage Coast turns its HUD teal between the tunnel and the ramp only', () => {
  const mirage = venueInfo('mirage');
  assert.deepEqual([100, 600, 1200, 1400].map((station) => coolAccentAt(mirage, station)), [false, true, true, false]);
  assert.equal(coolAccentAt(venueInfo('city'), 600), false);
});
