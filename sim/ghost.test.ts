import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGhostRecorder, decodeGhost, encodeGhost, finishGhost, GHOST, ghostFlags, ghostSeconds, recordGhost, sampleGhost, type GhostRun } from './ghost.ts';

const STEP = 1 / 120;

function lap(seconds: number, at: (t: number) => { x: number; z: number; yaw: number }): GhostRun {
  const recorder = createGhostRecorder();
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i <= steps; i++) {
    const t = i * STEP;
    recordGhost(recorder, t, { ...at(t), flags: ghostFlags(t > seconds / 2, false) });
  }
  const run = finishGhost(recorder);
  assert.ok(run);
  return run;
}

const circle = (t: number): { x: number; z: number; yaw: number } => ({ x: 400 * Math.sin(t / 10), z: -1200 + 400 * Math.cos(t / 10), yaw: -t / 10 });

test('a lap is recorded at a steady rate whatever the sim step', () => {
  const run = lap(62.5, circle);
  assert.equal(run.hz, GHOST.hz);
  assert.equal(run.frames.length, 62.5 * GHOST.hz + 1);
  assert.equal(ghostSeconds(run), 62.5);
});

test('a run survives encoding to within a centimetre and a thousandth of a radian', () => {
  const run = lap(90, circle);
  const text = encodeGhost(run);
  assert.ok(text);
  assert.match(text, /^[A-Za-z0-9_-]+$/);
  assert.ok(text.length < 64 * 1024);
  const back = decodeGhost(text);
  assert.ok(back);
  assert.equal(back.frames.length, run.frames.length);
  run.frames.forEach((frame, i) => {
    const copy = back.frames[i];
    assert.ok(copy);
    assert.ok(Math.abs(copy.x - frame.x) <= 0.005);
    assert.ok(Math.abs(copy.z - frame.z) <= 0.005);
    assert.ok(Math.abs(Math.atan2(Math.sin(copy.yaw - frame.yaw), Math.cos(copy.yaw - frame.yaw))) < 0.001);
    assert.equal(copy.flags, frame.flags);
  });
});

test('the longest lap a ghost keeps still fits the arcade limit', () => {
  const run = lap(GHOST.maxSeconds, circle);
  const text = encodeGhost(run);
  assert.ok(text);
  assert.ok(text.length <= 65536);
});

test('a lap longer than the limit, or a jump too big for one frame, makes no ghost', () => {
  const recorder = createGhostRecorder();
  recordGhost(recorder, 0, { x: 0, z: 0, yaw: 0, flags: 0 });
  recordGhost(recorder, GHOST.maxSeconds + 1, { x: 0, z: 0, yaw: 0, flags: 0 });
  assert.equal(finishGhost(recorder), null);
  assert.equal(encodeGhost({ hz: GHOST.hz, frames: [{ x: 0, z: 0, yaw: 0, flags: 0 }, { x: 400, z: 0, yaw: 0, flags: 0 }] }), null);
});

test('broken or foreign text never decodes', () => {
  for (const bad of ['', 'A', 'not base64 ?', 'AAAAAAAAAAAAAAAA', 'AQIDBAUGBwgJCgsMDQ4PEA']) assert.equal(decodeGhost(bad), null, bad);
  const good = encodeGhost(lap(5, circle));
  assert.ok(good);
  assert.equal(decodeGhost(good.slice(0, -3)), null);
});

test('sampling blends between frames, turns the short way round, and holds the finish', () => {
  const run: GhostRun = { hz: 10, frames: [
    { x: 0, z: 0, yaw: 3.1, flags: 0 },
    { x: 2, z: -4, yaw: -3.1, flags: 1 },
  ] };
  const mid = sampleGhost(run, 0.05);
  assert.ok(mid);
  assert.ok(Math.abs(mid.x - 1) < 1e-9);
  assert.ok(Math.abs(mid.z + 2) < 1e-9);
  assert.ok(Math.abs(Math.abs(mid.yaw) - Math.PI) < 1e-6);
  assert.equal(mid.flags, 1);
  const held = sampleGhost(run, 9);
  assert.ok(held);
  assert.deepEqual([held.x, held.z, held.flags], [2, -4, 1]);
  assert.ok(Math.abs(held.yaw + 3.1) < 1e-9);
  assert.equal(sampleGhost(run, -1), null);
  assert.equal(sampleGhost({ hz: 10, frames: [] }, 0), null);
});
