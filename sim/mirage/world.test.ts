import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STATION } from './course.ts';
import { duskShare, frontPhase, lateLamps, LEAD, leadAhead, nightPhase, nightShare, SKY_WAVES, tilePhase, tunnelShelter, worldAt, PLATE_WAVE, TURN, WAVES } from './world.ts';

test('the lap starts and ends in the same daylight', () => {
  assert.deepEqual(worldAt(0), { station: 0, night: 0, dusk: 0, shelter: 0 });
  assert.deepEqual({ ...worldAt(2590), station: 0 }, worldAt(0));
});

test('each wave runs ahead of the car and turns every tile exactly once', () => {
  for (const wave of Object.values(WAVES)) {
    for (const ahead of [10, 60, 110]) {
      let last = 0;
      for (let station = wave.trigger - 5; station < wave.until; station += 1) {
        const phase = tilePhase(wave, station, wave.from + ahead);
        assert.ok(phase >= last);
        last = phase;
      }
      assert.equal(last, 1);
      assert.equal(tilePhase(wave, wave.trigger - 1, wave.from + ahead), 0);
    }
  }
});

test('a tile is already moving when the car reaches it, and the farther one is still waiting', () => {
  const at = WAVES.tunnel.trigger + 30;
  assert.ok(tilePhase(WAVES.tunnel, at, at) > 0);
  assert.equal(tilePhase(WAVES.tunnel, at, at + 140), 0);
});

test('the world is day, then dusk behind the tunnel, then night, then day again', () => {
  assert.equal(nightShare(500), 0);
  assert.equal(duskShare(STATION.tunnelTo), 1);
  assert.ok(tunnelShelter(520) > 0.99 && tunnelShelter(300) === 0);
  assert.equal(nightShare(1000), 1);
  assert.equal(nightPhase(1000, 760), 1);
  assert.equal(nightShare(STATION.shoreFrom), 0);
  assert.equal(nightPhase(STATION.shoreFrom + 60, 1700), 0);
});

test('every road plate has folded away before the car reaches it', () => {
  for (let tile = STATION.plateFrom; tile < STATION.plateTo; tile += 1) assert.equal(tilePhase(PLATE_WAVE, tile - 5, tile, 20), 1);
});

test('dusk becomes day only while every tile and the sky are fully night', () => {
  for (let station = TURN.duskFadeFrom; station <= TURN.duskFadeTo; station += 2) {
    assert.equal(nightShare(station), 1);
    for (let tile = 0; tile < 2595; tile += 5) assert.equal(nightPhase(station, tile, 20), 1, `${station} ${tile}`);
  }
  assert.equal(duskShare(TURN.duskFadeTo), 0);
  assert.ok(TURN.duskFadeTo < WAVES.dissolve.trigger);
});

test('no part of the world jumps between two metres of road', () => {
  let last = worldAt(0);
  for (let station = 1; station < 2595; station += 1) {
    const now = worldAt(station);
    for (const part of ['night', 'dusk', 'shelter'] as const) assert.ok(Math.abs(now[part] - last[part]) < 0.05, `${part} at ${station}`);
    last = now;
  }
});

test('the wall lanterns and tower beacons warm up at full night and cool down before day', () => {
  assert.equal(lateLamps(TURN.nightTo), 0);
  assert.equal(lateLamps(1200), 1);
  assert.equal(lateLamps(TURN.dayTo), 0);
  for (let station = 0; station < 2595; station += 1) {
    assert.ok(Math.abs(lateLamps(station + 1) - lateLamps(station)) < 0.05, String(station));
    if (lateLamps(station) > 0) assert.ok(nightShare(station) > 0.5, String(station));
  }
});

test('the road opens in front of the leading car and stays open until the player has passed', () => {
  const { fork } = SKY_WAVES, ramp = 1400;
  assert.equal(leadAhead(1000, []), 0);
  assert.equal(leadAhead(1000, [{ distance: 960 }, { distance: 1090 }, { distance: 1040 }]), 90);
  assert.equal(leadAhead(1000, [{ distance: 1900 }]), LEAD.reach);
  for (const ahead of [0, 60, 150]) {
    for (let station = fork.trigger - 200; station + ahead < ramp - 30; station += 1) {
      assert.ok(frontPhase(fork, station, ahead, station + ahead + 30) === 1 || station + ahead + 30 < fork.from || station + ahead < fork.trigger, `${station} with ${ahead} ahead`);
    }
    assert.equal(frontPhase(fork, fork.until - 1, ahead, ramp), 1);
    assert.equal(frontPhase(fork, fork.until, ahead, ramp), 0);
  }
  assert.equal(frontPhase(fork, 1000, 0, ramp), 0);
});
