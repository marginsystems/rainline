import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseVenue, DEFAULT_VENUE, venueAddress, venueInfo, VENUES } from './venue.ts';

test('with nothing saved the game opens in the Malibu open world', () => {
  assert.equal(DEFAULT_VENUE, 'world');
  assert.equal(chooseVenue('', null), 'world');
  assert.equal(chooseVenue('', 'somewhere'), 'world');
});

test('a saved track is used, and the address bar wins over it', () => {
  assert.equal(chooseVenue('', 'city'), 'city');
  assert.equal(chooseVenue('?track=coast', 'city'), 'coast');
  assert.equal(chooseVenue('?capture=drive&track=city', null), 'city');
  assert.equal(chooseVenue('?track=moon', 'city'), 'city');
});

test('lighting trials select the coast while preserving an explicit track', () => {
  for (const value of ['0', '1', 'fixed']) assert.equal(chooseVenue(`?bake=${value}`, 'city'), 'coast');
  assert.equal(chooseVenue('?bake=unknown', 'city'), 'city');
  assert.equal(chooseVenue('?track=city&bake=1', null), 'city');
});

test('a build can open on another track when nothing is saved', () => {
  assert.equal(chooseVenue('', null, 'coast'), 'coast');
  assert.equal(chooseVenue('', 'city', 'coast'), 'city');
  assert.equal(chooseVenue('?track=beaver', null, 'coast'), 'beaver');
});

test('venueAddress always carries the picked track in the URL and preserves other query parameters', () => {
  const plain = venueAddress('/', 'city');
  assert.equal(plain, '/?track=city');
  assert.equal(chooseVenue(plain.slice(plain.indexOf('?')), null), 'city');
  const switched = venueAddress('/b/abc/', 'beaver', '?mp=ws%3A%2F%2Flocalhost%3A8798&track=world');
  const params = new URLSearchParams(switched.slice(switched.indexOf('?')));
  assert.equal(params.get('track'), 'beaver');
  assert.equal(params.get('mp'), 'ws://localhost:8798');
  assert.equal(chooseVenue(switched.slice(switched.indexOf('?')), null), 'beaver');
});

test('every track has its own name, tagline and layout', () => {
  assert.equal(new Set(VENUES.map((venue) => venue.name)).size, VENUES.length);
  for (const venue of VENUES) {
    assert.equal(venueInfo(venue.id), venue);
    assert.ok(venue.tagline.length > 0 && venue.layout.points.length > 8);
  }
});
