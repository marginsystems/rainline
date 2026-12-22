import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import { createRadio, currentStation, currentTrack, nextStation, nextTrack, stationDisplay, syncPlayer } from './radio.ts';

test('new and retired presets tune to Pothole FM', () => {
  for (const preset of [null, 'rainline-fm', 'night-drive', 'pothole-fm']) {
    const radio = createRadio(preset);
    assert.equal(stationDisplay(currentStation(radio)), '98.7 · Pothole FM');
    assert.equal(currentTrack(radio)?.title, 'RetroFuture Dirty');
  }
});

test('saved radio off remains silent until explicitly tuned back in', () => {
  const radio = createRadio('off');
  assert.equal(currentTrack(radio), null);
  assert.equal(nextTrack(radio), null);
  assert.equal(nextStation(radio).id, 'pothole-fm');
  assert.equal(nextStation(radio).id, 'off');
  assert.equal(currentTrack(radio), null);
});

test('the three programme segments loop and account for the complete radio folder', () => {
  const radio = createRadio();
  const urls = currentStation(radio).tracks.map(track => track.url);
  assert.deepEqual(urls.sort(), readdirSync('public/audio/radio').map(file => 'audio/radio/' + file).sort());
  assert.equal(nextTrack(radio)?.title, 'District Four');
  assert.equal(nextTrack(radio)?.title, 'Cut and Run');
  assert.equal(nextTrack(radio)?.title, 'RetroFuture Dirty');
});

test('a held stream resumes in place and a skip starts the new file even at natural end', () => {
  const radio = createRadio();
  const played: string[] = [];
  const player = {
    src: '', paused: true, ended: false,
    getAttribute() { return this.src || null; },
    removeAttribute() { this.src = ''; },
    load() { assert.equal(this.src, ''); },
    pause() { this.paused = true; },
    async play() { this.paused = false; played.push(this.src); },
  };
  syncPlayer(player, null, false);
  syncPlayer(player, currentTrack(radio), false);
  syncPlayer(player, currentTrack(radio), false);
  syncPlayer(player, currentTrack(radio), true);
  assert.equal(player.paused, true);
  syncPlayer(player, currentTrack(radio), false);
  player.ended = true;
  player.paused = true;
  syncPlayer(player, nextTrack(radio), false);
  syncPlayer(player, null, false);
  assert.equal(player.paused, true);
  assert.equal(player.src, '');
  assert.deepEqual(played, ['audio/radio/retrofuture-dirty.mp3', 'audio/radio/retrofuture-dirty.mp3', 'audio/radio/district-four.mp3']);
});
