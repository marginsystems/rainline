import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COASTLINE, showsCoastlineLink, type FrameLike } from './coastline-link.ts';

const topFrame = (): FrameLike => {
  const frame: { parent: unknown } = { parent: null };
  frame.parent = frame;
  return frame;
};

test('the site build shows the Coastline link in its own tab', () => {
  assert.ok(showsCoastlineLink('production', topFrame()));
});

test('portal builds never show the Coastline link', () => {
  assert.ok(!showsCoastlineLink('portal', topFrame()));
  assert.ok(!showsCoastlineLink('playgama', topFrame()));
});

test('a page embedded in another site does not show the Coastline link', () => {
  assert.ok(!showsCoastlineLink('production', { parent: topFrame() }));
});

test('the link opens the hosted Coastline over https', () => {
  const url = new URL(COASTLINE.href);
  assert.equal(url.protocol, 'https:');
  assert.equal(url.hostname, 'coastline.openwebarcade.com');
});
