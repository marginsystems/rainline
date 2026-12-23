import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { filesIn } from '../../tools/parcels.ts';
import { SHRINK } from '../../tools/small-pictures.ts';
import { surfaceUrl } from '../world/surfaces.ts';
import { hasSmall, holdsLess, NO_DEVICE, readDevice, rightSize, SMALL, type Device } from './small-pictures.ts';

const PHONE: Device = { touch: true, memoryGigabytes: Infinity };
const browser = (coarse: boolean, navigator: object): Parameters<typeof readDevice>[0] => ({ navigator, matchMedia: (query: string) => ({ matches: coarse && query === '(pointer: coarse)' }) as MediaQueryList });

test('a phone or a computer with little memory takes the small pictures, every other screen the full ones', () => {
  const cases: readonly [Parameters<typeof readDevice>[0], boolean][] = [[browser(true, {}), true], [browser(false, { deviceMemory: 4 }), true], [browser(false, { deviceMemory: 8 }), false], [browser(false, {}), false]];
  for (const [win, less] of cases) assert.equal(holdsLess(readDevice(win)), less);
  assert.equal(rightSize('mirage/rocks/long-colour.webp', PHONE), 'small/mirage/rocks/long-colour.webp');
  assert.equal(rightSize('models/strada.glb', PHONE), 'small/models/strada.glb');
  assert.equal(rightSize('mirage/rocks/long-colour.webp', NO_DEVICE), 'mirage/rocks/long-colour.webp');
  assert.equal(rightSize('mirage/light.bin', PHONE), 'mirage/light.bin');
  assert.equal(rightSize('mirage/first/upright.webp', PHONE), 'mirage/first/upright.webp');
});

test('every big picture of the coast has a small copy', async () => {
  const ground = ['field_soil', 'hill_grass', 'grass', 'sidewalk'] as const;
  for (const name of ground) assert.ok(hasSmall(surfaceUrl(name === 'field_soil' ? 'grass' : name, 'diff')) && hasSmall(`textures/${name}_diff.jpg`), name);
  const missing: string[] = [];
  for (const name of filesIn('public').filter((file) => /^mirage\/.+\.(webp|jpg|png)$/.test(file))) {
    const { width } = await sharp(`public/${name}`).metadata();
    if (width >= SHRINK.from.picture && !hasSmall(name) && !name.startsWith('mirage/first/')) missing.push(name);
  }
  assert.deepEqual(missing, []);
  assert.ok(!hasSmall(SMALL.folder + 'mirage/rocks/long-colour.webp'));
});
