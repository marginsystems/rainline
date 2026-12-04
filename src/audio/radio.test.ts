import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRadio, currentStation, currentTrack, nextStation, nextTrack, RADIO_STATIONS, radioTrackUrls, stationDisplay } from './radio.ts';

test('radio starts on Rainline FM with Labubu by default and honours a saved station', () => {
  const fresh = createRadio(null);
  assert.equal(currentStation(fresh).id, 'rainline-fm');
  assert.equal(currentTrack(fresh)?.title, 'Labubu');
  const saved = createRadio('night-drive');
  assert.equal(currentStation(saved).id, 'night-drive');
  assert.equal(currentTrack(saved)?.title, 'Midnight Run');
  const unknown = createRadio('missing-station');
  assert.equal(currentStation(unknown).id, 'rainline-fm');
});

test('switching stations cycles through all stations including Radio Off and resets the track index', () => {
  const radio = createRadio('night-drive');
  nextTrack(radio);
  assert.equal(radio.trackIndex, 1);
  const off = nextStation(radio);
  assert.equal(off.id, 'off');
  assert.equal(currentTrack(radio), null);
  assert.equal(nextTrack(radio), null);
  const wrapped = nextStation(radio);
  assert.equal(wrapped.id, RADIO_STATIONS[0]?.id);
  assert.equal(radio.trackIndex, 0);
});

test('advancing tracks wraps cleanly around the station playlist', () => {
  const radio = createRadio('night-drive');
  assert.equal(currentTrack(radio)?.id, 'midnight-run');
  assert.equal(nextTrack(radio)?.id, 'wet-asphalt');
  assert.equal(nextTrack(radio)?.id, 'rainline-theme');
  assert.equal(nextTrack(radio)?.id, 'midnight-run');
});

test('track urls resolve both direct audio files and local-override soundtrack names', () => {
  const fm = createRadio('rainline-fm');
  const labubu = currentTrack(fm);
  if (!labubu) throw new Error('expected labubu track');
  assert.deepEqual(radioTrackUrls(labubu, ['race-music-1']), ['audio/radio/labubu.ogg']);
  const drive = createRadio('night-drive');
  const first = currentTrack(drive);
  if (!first) throw new Error('expected night drive track');
  assert.deepEqual(radioTrackUrls(first, ['race-music-1']), ['local/audio/race-music-1.ogg', 'audio/race-music-1.ogg']);
  assert.equal(stationDisplay(currentStation(fm)), '98.7 FM · Rainline FM');
});
