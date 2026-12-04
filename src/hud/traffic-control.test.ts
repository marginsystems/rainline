import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TRAFFIC } from '../../sim/traffic.ts';
import { DEFAULT_TRAFFIC_DENSITY, parseTrafficDensity, TRAFFIC_DENSITIES, trafficCountFor, trafficDensityLabel } from './traffic-control.ts';

test('traffic density defaults to medium and rejects unknown values', () => {
  assert.equal(DEFAULT_TRAFFIC_DENSITY, 'medium');
  assert.equal(parseTrafficDensity(null), 'medium');
  assert.equal(parseTrafficDensity(''), 'medium');
  assert.equal(parseTrafficDensity('extreme'), 'medium');
  for (const density of TRAFFIC_DENSITIES) assert.equal(parseTrafficDensity(density), density);
});

test('traffic counts rise monotonically from off to high and stay within the instanced mesh capacity', () => {
  for (const venue of ['coast', 'city', 'beaver'] as const) {
    const counts = TRAFFIC_DENSITIES.map((density) => trafficCountFor(venue, density));
    assert.equal(counts[0], 0);
    for (let i = 1; i < counts.length; i++) {
      assert.ok((counts[i] ?? 0) > (counts[i - 1] ?? 0));
      assert.ok((counts[i] ?? 0) <= TRAFFIC.count);
    }
  }
  assert.equal(trafficDensityLabel('off'), 'Off');
  assert.equal(trafficDensityLabel('high'), 'High');
});
