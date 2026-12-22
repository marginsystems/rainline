import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TUNNEL, vaultLean, vaultPoint } from './tunnel.ts';

test('a lamp on the vault lies flat against the panel behind it', () => {
  for (let angle = 0.2; angle < Math.PI - 0.2; angle += 0.1) {
    const at = vaultPoint(angle), near = vaultPoint(angle + 0.001), lean = vaultLean(at.lateral, at.y);
    const along = [near.lateral - at.lateral, near.y - at.y] as const, inward = [-Math.sin(lean), Math.cos(lean)] as const;
    assert.ok(Math.abs(along[0] * inward[0] + along[1] * inward[1]) / Math.hypot(...along) < 0.002, String(angle));
  }
  assert.equal(vaultLean(TUNNEL.wall, TUNNEL.bandTop), Math.PI / 2);
});
