import assert from 'node:assert/strict';
import { test } from 'node:test';
import { devSession, pushSample, readServerMessage, readSessionReply, REALTIME, sampleAtTime, type StateSample } from './protocol.ts';

test('server messages are read defensively', () => {
  assert.deepEqual(readServerMessage('{"t":"leave","id":"a"}'), { t: 'leave', id: 'a' });
  assert.equal(readServerMessage('not json'), null);
  assert.equal(readServerMessage('{"t":"leave"}'), null);
  assert.equal(readServerMessage('{"t":"mystery"}'), null);
  const welcome = readServerMessage('{"t":"welcome","id":"me","room":"rainline/malibu","tickMs":100,"players":[{"id":"b","name":"Bo","profile":{"paint":"red","bad":{}},"state":[1,2,3]},{"name":"no id"}]}');
  assert.ok(welcome && welcome.t === 'welcome');
  assert.equal(welcome.players.length, 1);
  assert.deepEqual(welcome.players[0]?.profile, { paint: 'red' });
});

test('snaps drop rows with bad numbers and keep good ones', () => {
  const snap = readServerMessage('{"t":"snap","tick":4,"time":9,"players":[["a",1,2],["b",1,"x"],[3,1]]}');
  assert.ok(snap && snap.t === 'snap');
  assert.deepEqual(snap.players, [['a', 1, 2]]);
});

test('snaps drop rows with positions far outside any map', () => {
  const snap = readServerMessage('{"t":"snap","tick":4,"time":9,"players":[["a",1,2],["b",1e308,2]]}');
  assert.ok(snap && snap.t === 'snap');
  assert.deepEqual(snap.players, [['a', 1, 2]]);
});

test('remote state is interpolated between samples, angles the short way round', () => {
  const samples: StateSample[] = [];
  pushSample(samples, { at: 0, state: [0, 3] });
  pushSample(samples, { at: 100, state: [10, -3] });
  const mid = sampleAtTime(samples, 50, new Set([1]));
  assert.ok(mid);
  assert.equal(mid[0], 5);
  assert.ok(Math.abs(Math.abs(mid[1] ?? 0) - Math.PI) < 0.2, `angle ${mid[1]}`);
  assert.deepEqual(sampleAtTime(samples, 500, new Set()), [10, -3]);
  assert.deepEqual(sampleAtTime(samples, -5, new Set()), [0, 3]);
});

test('discrete state slots pick the nearest sample instead of interpolating bitmasks', () => {
  const samples: StateSample[] = [];
  pushSample(samples, { at: 0, state: [0, 0, 0] });
  pushSample(samples, { at: 100, state: [10, 2, 3] });
  const discrete = new Set([1, 2]);
  const early = sampleAtTime(samples, 40, new Set(), discrete);
  const mid = sampleAtTime(samples, 50, new Set(), discrete);
  assert.ok(early && mid);
  assert.equal(early[0], 4);
  assert.equal(early[1], 0);
  assert.equal(early[2], 0);
  assert.equal(mid[0], 5);
  assert.equal(mid[1], 2);
  assert.equal(mid[2], 3);
});

test('only a few samples are kept per player', () => {
  const samples: StateSample[] = [];
  for (let i = 0; i < 40; i++) pushSample(samples, { at: i, state: [i] });
  assert.equal(samples.length, REALTIME.keepSamples);
});

test('a dev server address in the page address makes a dev session', () => {
  assert.deepEqual(devSession('?mp=ws://localhost:8798/v1/rainline&name=Ada'), { server: 'ws://localhost:8798/v1/rainline', ticket: 'dev:Ada' });
  assert.equal(devSession('?mp=javascript:alert(1)'), null);
  assert.equal(devSession(''), null);
});

test('a ticket reply must match the request and name a secure socket', () => {
  assert.deepEqual(readSessionReply({ owa: 'realtime-ticket', id: 'x', ok: true, server: 'wss://rt.example/v1/rainline', ticket: 't' }, 'x'), { server: 'wss://rt.example/v1/rainline', ticket: 't' });
  assert.equal(readSessionReply({ owa: 'realtime-ticket', id: 'y', ok: true, server: 'wss://a', ticket: 't' }, 'x'), null);
  assert.equal(readSessionReply({ owa: 'realtime-ticket', id: 'x', ok: false }, 'x'), 'off');
  assert.equal(readSessionReply({ owa: 'realtime-ticket', id: 'x', ok: true, server: 'ws://insecure', ticket: 't' }, 'x'), 'off');
});
