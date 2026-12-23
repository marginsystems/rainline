import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createPictureDesk, PICTURES, unpacksAside, type Unpack } from './pictures.ts';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0';

const packed = new Blob(['picture']), later = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function sheet(): { readonly texture: THREE.Texture; readonly image: object } {
  const texture = new THREE.Texture(), image = { width: 8, height: 8 };
  texture.source.data = image;
  texture.needsUpdate = true;
  return { texture, image };
}

function bitmaps() {
  const opened: { readonly flipped: boolean; closed: boolean; ready: () => void; fail: (error: Error) => void }[] = [];
  const unpack: Unpack = (_, flipped) => new Promise((resolve, reject) => {
    const entry = { flipped, closed: false, ready: () => resolve({ width: 8, height: 8, close: () => { entry.closed = true; } }), fail: reject };
    opened.push(entry);
  });
  return { opened, unpack };
}

test('pictures are unpacked aside in Chromium only', () => {
  assert.ok(unpacksAside(CHROME) && unpacksAside(ANDROID));
  assert.ok(!unpacksAside(IPHONE) && !unpacksAside(IPHONE_CHROME) && !unpacksAside(FIREFOX));
});

test('a picture goes to the graphics card unpacked, then the packed one takes its place again', async () => {
  const { opened, unpack } = bitmaps(), { texture, image } = sheet(), version = texture.version, seen: unknown[] = [];
  texture.flipY = false;
  const desk = createPictureDesk(unpack, (sent) => seen.push(sent.source.data)), sending = desk.send(packed, texture);
  await later();
  assert.equal(texture.source.data, image);
  opened[0]?.ready();
  await sending;
  assert.equal(seen.length, 1);
  assert.notEqual(seen[0], image);
  assert.equal(texture.source.data, image);
  assert.equal(texture.version, version);
  assert.deepEqual(opened.map(({ flipped, closed }) => ({ flipped, closed })), [{ flipped: false, closed: true }]);
});

test('textures that share one picture are all sent from the same unpacked copy', async () => {
  const { opened, unpack } = bitmaps(), { texture } = sheet(), other = new THREE.Texture(), late = new THREE.Texture(), others = [other], sent: THREE.Texture[] = [];
  const desk = createPictureDesk(unpack, (one) => sent.push(one)), sending = desk.send(packed, texture, others);
  await later();
  others.push(late);
  opened[0]?.ready();
  await sending;
  assert.deepEqual(sent, [texture, other, late]);
  assert.equal(opened.length, 1);
});

test('only a few pictures lie unpacked at once', async () => {
  const { opened, unpack } = bitmaps(), desk = createPictureDesk(unpack, () => undefined), count = PICTURES.atOnce + 4;
  for (let i = 0; i < count; i++) void desk.send(packed, sheet().texture);
  const settled = desk.settled();
  for (let i = 0; i < count; i++) {
    await later();
    assert.ok(opened.filter(({ closed }) => !closed).length <= PICTURES.atOnce);
    opened[i]?.ready();
  }
  await settled;
  assert.equal(opened.length, count);
  assert.ok(opened.every(({ closed }) => closed));
});

test('a picture that cannot be unpacked aside is left for the renderer and holds nothing up', async (context) => {
  const warn = context.mock.method(console, 'warn', () => undefined), { opened, unpack } = bitmaps(), { texture, image } = sheet();
  const desk = createPictureDesk(unpack, () => assert.fail('nothing to send')), sending = desk.send(packed, texture);
  await later();
  opened[0]?.fail(new Error('too large'));
  await sending;
  await desk.settled();
  assert.equal(texture.source.data, image);
  assert.equal(warn.mock.callCount(), 1);
});
