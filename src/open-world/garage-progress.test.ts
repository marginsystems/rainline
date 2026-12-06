import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAR_TUNES } from '../../sim/tuning.ts';
import { createGarageLedger } from './garage-progress.ts';

test('the garage reads saved drift cash and upgrades before acting', () => {
  let stored: string | null = null;
  const storage = { read: () => stored, write: (_: string, value: string) => { stored = value; return true; } };
  const first = createGarageLedger(storage), second = createGarageLedger(storage);
  assert.equal(first.bank(480), 120);
  assert.equal(second.select('dampers').cash, 0);
  assert.equal(first.garage().cash, 0);
  assert.equal(first.sport(), true);
  assert.deepEqual(createGarageLedger(storage).garage().owned, ['dampers']);
});

test('a storage failure keeps cash, parts and cached tuning usable for the active session', () => {
  const ledger = createGarageLedger({ read: () => null, write: () => false });
  const tune = CAR_TUNES.street;
  assert.equal(ledger.tune(tune), tune);
  assert.equal(ledger.bank(1040), 260);
  assert.equal(ledger.select('ecu').cash, 0);
  const upgraded = ledger.tune(tune);
  assert.ok(upgraded.accelScale > tune.accelScale);
  assert.equal(ledger.tune(tune), upgraded);
  assert.deepEqual(ledger.garage().owned, ['ecu']);
  ledger.select('ecu');
  assert.equal(ledger.tune(tune), tune);
});
