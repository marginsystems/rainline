import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { fetchParcel, isParcel, openParcel, PARCEL } from './parcel.ts';

const plain = Uint8Array.from({ length: 5000 }, (_, i) => i * i % 251), loose = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;

test('a parcel opens to the bytes that went in, with or without the unpacker of the browser', async () => {
  const parcel = loose(gzipSync(plain));
  assert.ok(isParcel(parcel));
  assert.deepEqual(new Uint8Array(await openParcel(parcel)), plain);
  const own = Object.getOwnPropertyDescriptor(globalThis, 'DecompressionStream');
  assert.ok(own);
  Object.defineProperty(globalThis, 'DecompressionStream', { ...own, value: undefined });
  try {
    assert.deepEqual(new Uint8Array(await openParcel(parcel)), plain);
  } finally {
    Object.defineProperty(globalThis, 'DecompressionStream', own);
  }
});

test('a file that is not a parcel passes through, even an empty one', async () => {
  const file = loose(plain), empty = new ArrayBuffer(0);
  assert.equal(await openParcel(file), file);
  assert.equal(await openParcel(empty), empty);
});

test('a missing file names itself', async () => {
  const own = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(new Response(null, { status: 404 }));
  try {
    await assert.rejects(fetchParcel('mirage/none.bin'), /mirage\/none\.bin/);
  } finally {
    globalThis.fetch = own;
  }
});

test('no unpacked data file starts like a parcel', () => {
  for (const name of readdirSync('public', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.bin'))) {
    assert.ok(!PARCEL.marks.every((mark, i) => readFileSync(`public/${name}`)[i] === mark), name);
  }
});
