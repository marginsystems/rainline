import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createPictureDesk, createPlaces, createRestBatch, handOver, PICTURES, unpacksAside, type Unpack } from './pictures.ts';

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

function bitmaps(width = 8, height = 8) {
  const opened: { readonly flipped: boolean; closed: boolean; ready: () => void; fail: (error: Error) => void }[] = [];
  const unpack: Unpack = (_, flipped) => new Promise((resolve, reject) => {
    const entry = { flipped, closed: false, ready: () => resolve({ width, height, close: () => { entry.closed = true; } }), fail: reject };
    opened.push(entry);
  });
  return { opened, unpack };
}

test('pictures are unpacked aside in Chromium only', () => {
  assert.ok(unpacksAside(CHROME) && unpacksAside(ANDROID));
  assert.ok(!unpacksAside(IPHONE) && !unpacksAside(IPHONE_CHROME) && !unpacksAside(FIREFOX));
});

test('a picture goes to the graphics card unpacked once, leaves only its size behind, and skips the fallback decoder', async () => {
  const { opened, unpack } = bitmaps(64, 32), texture = new THREE.Texture(), seen: { readonly data: unknown; readonly version: number }[] = [];
  let decoded = 0;
  texture.flipY = false;
  const desk = createPictureDesk(unpack, (sent) => seen.push({ data: sent.source.data, version: sent.version }));
  const sending = desk.send(packed, texture, [], async () => { decoded++; return { width: 64, height: 32 }; });
  await later();
  assert.equal(texture.source.data, null);
  assert.equal(texture.version, 0);
  opened[0]?.ready();
  await sending;
  assert.equal(decoded, 0);
  assert.equal(seen.length, 1);
  assert.equal(seen[0]?.version, 1);
  assert.equal(texture.version, 1);
  assert.deepEqual(texture.source.data, { width: 64, height: 32 });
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
  assert.deepEqual(sent.map(({ version }) => version), [1, 1, 1]);
  assert.equal(opened.length, 1);
});

test('every copy lets go of the flat colour before the first one takes the picture', () => {
  const log: string[] = [], copies = ['a', 'b'].map((name) => Object.assign(new THREE.Texture(), { name }));
  handOver(copies, ({ name }) => log.push(`${name} in`), ({ name }) => log.push(`${name} out`));
  assert.deepEqual(log, ['a out', 'b out', 'a in', 'b in']);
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

test('first and late pictures share one limit, and the first ones go ahead of the late ones that wait', async () => {
  const { opened, unpack } = bitmaps(), places = createPlaces(), sent: string[] = [], late = PICTURES.atOnce + 3, first = 4;
  const lateDesk = createPictureDesk(unpack, () => sent.push('late'), places, () => undefined), desk = createPictureDesk(unpack, () => sent.push('first'), places);
  for (let i = 0; i < late; i++) void lateDesk.send(packed, sheet().texture, [], async () => ({ width: 8, height: 8 }));
  for (let i = 0; i < first; i++) void desk.send(packed, sheet().texture, [], async () => ({ width: 8, height: 8 }));
  const settled = Promise.all([desk.settled(), lateDesk.settled()]);
  for (let i = 0; i < late + first; i++) {
    await later();
    assert.equal(opened.filter(({ closed }) => !closed).length, Math.min(PICTURES.atOnce, late + first - i));
    opened[i]?.ready();
  }
  await settled;
  assert.equal(sent.join(''), 'late'.repeat(PICTURES.atOnce) + 'first'.repeat(first) + 'late'.repeat(late - PICTURES.atOnce));
});

test('a late picture decodes its fallback only when unpacking aside fails', async (context) => {
  context.mock.method(console, 'warn', () => undefined);
  for (const works of [true, false]) {
    const { opened, unpack } = bitmaps(16, 16), texture = new THREE.Texture(), flat = { width: 1, height: 1 }, image = { width: 16, height: 16 }, seen: unknown[] = [];
    let fallbacks = 0;
    texture.source.data = flat;
    const clear = (each: THREE.Texture): void => { each.needsUpdate = true; };
    const sending = createPictureDesk(unpack, (sent) => seen.push(sent.source.data), createPlaces(), clear).send(packed, texture, [], async () => { fallbacks++; return image; });
    await later();
    assert.equal(texture.source.data, flat);
    if (works) opened[0]?.ready();
    else opened[0]?.fail(new Error('too large'));
    await sending;
    assert.equal(seen.length, 1);
    assert.equal(fallbacks, works ? 0 : 1);
    assert.equal(seen[0] === image, !works);
    if (works) assert.deepEqual(texture.source.data, { width: 16, height: 16 });
    else assert.equal(texture.source.data, image);
  }
});

test('a picture that cannot be unpacked aside or uploaded falls back lazily for the renderer and holds nothing up', async (context) => {
  const warn = context.mock.method(console, 'warn', () => undefined);
  for (const failUpload of [false, true]) {
    const { opened, unpack } = bitmaps(12, 12), texture = new THREE.Texture(), image = { width: 12, height: 12 };
    let fallbacks = 0;
    const desk = createPictureDesk(unpack, () => { if (failUpload) throw new Error('gl busy'); else assert.fail('nothing to send'); });
    const sending = desk.send(packed, texture, [], async () => { fallbacks++; return image; });
    await later();
    if (failUpload) opened[0]?.ready();
    else opened[0]?.fail(new Error('too large'));
    await sending;
    await desk.settled();
    assert.equal(fallbacks, 1);
    assert.equal(texture.source.data, image);
    assert.ok(texture.version >= 1);
    if (failUpload) assert.equal(opened[0]?.closed, true);
  }
  assert.equal(warn.mock.callCount(), 2);
});

test('a failing fallback rejects the picture load without stalling settled', async (context) => {
  context.mock.method(console, 'warn', () => undefined);
  const { opened, unpack } = bitmaps(), desk = createPictureDesk(unpack, () => assert.fail('nothing to send'));
  const sending = desk.send(packed, new THREE.Texture(), [], async () => { throw new Error('broken image'); });
  await later();
  opened[0]?.fail(new Error('too large'));
  await assert.rejects(sending, /broken image/);
  await desk.settled();
});

test('rest pauses are batched during the loading screen and run after every upload once live', async () => {
  let rests = 0, live = false;
  const batch = createRestBatch(async () => { rests++; }, () => live, PICTURES.batchRest);
  for (let i = 0; i < PICTURES.batchRest - 1; i++) await batch.step();
  assert.equal(rests, 0);
  await batch.step();
  assert.equal(rests, 1);
  await batch.flush();
  assert.equal(rests, 1);
  await batch.step();
  await batch.step();
  assert.equal(rests, 1);
  await batch.flush();
  assert.equal(rests, 2);
  await batch.flush();
  assert.equal(rests, 2);
  live = true;
  for (let i = 0; i < 3; i++) await batch.step();
  assert.equal(rests, 5);
});
