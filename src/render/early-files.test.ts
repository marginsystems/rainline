import assert from 'node:assert/strict';
import { test } from 'node:test';
import { closeEarly, EARLY, fetchFile, isEarly, openEarly, startPriority, type Watch } from './early-files.ts';

test('the scene, skies and starting grid can arrive ahead of the pictures and late lighting filled in during preparation', () => {
  for (const url of ['models/strada.glb', 'small/models/helicopter.glb', 'mirage/coast/land.bin', 'hdr/malibu-clear-sky.webp', 'mirage/sky/breaking.webp', 'models/rival-ostro.bin']) {
    assert.equal(startPriority(url), 'auto');
  }
  for (const url of ['mirage/light.bin', 'mirage/coast/probes.bin', 'textures/hill_grass_diff.jpg', 'small/mirage/houses/house-normal.webp']) assert.equal(startPriority(url), 'low');
});

const turn = (): Promise<void> => new Promise((resolve) => { setImmediate(resolve); });

function slowFile(size: number, type = 'image/webp') {
  let push: (bytes: number) => void = () => undefined, close: () => void = () => undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      push = (bytes) => { controller.enqueue(new Uint8Array(bytes)); };
      close = () => { controller.close(); };
    },
  });
  return { answer: new Response(body, { headers: { 'content-length': String(size), 'content-type': type } }), push: (bytes: number) => { push(bytes); }, close: () => { close(); } };
}

test('all files of the start are asked for at once, and the bar follows what has arrived by size', async () => {
  const car = slowFile(3000), road = slowFile(1000), asked: string[] = [], shares: number[] = [];
  openEarly([['car.glb', 3], ['road.webp', 1]], (share) => { shares.push(share); }, (url) => { asked.push(url); return Promise.resolve(url === 'car.glb' ? car.answer : road.answer); });
  assert.deepEqual(asked, ['car.glb', 'road.webp']);
  car.push(1500);
  await turn();
  assert.equal(shares.at(-1), 0.375);
  road.push(1000);
  road.close();
  await turn();
  assert.equal(shares.at(-1), 0.625);
  car.push(1500);
  car.close();
  await turn();
  assert.equal(shares.at(-1), 1);
  assert.ok(shares.every((share, i) => share >= (shares[i - 1] ?? 0)));
});

test('every loader of a file gets the one that is already on its way, with its type, until the start is over', async () => {
  const picture = slowFile(4), again: string[] = [], load = (url: string): Promise<Response> => { again.push(url); return Promise.resolve(new Response('later')); };
  openEarly([['wall.webp', 1]], undefined, () => Promise.resolve(picture.answer));
  assert.equal(isEarly('wall.webp'), true);
  const taken = [fetchFile('wall.webp', load), fetchFile('wall.webp', load)];
  picture.push(4);
  picture.close();
  for (const answer of taken) {
    const blob = await (await answer).blob();
    assert.deepEqual([blob.size, blob.type, again.length], [4, 'image/webp', 0]);
  }
  closeEarly();
  assert.equal(isEarly('wall.webp'), false);
  assert.equal(await (await fetchFile('wall.webp', load)).text(), 'later');
});

test('a file that arrives packed is measured by its size on disk, not by the packed one', async () => {
  const packed = slowFile(100), shares: number[] = [];
  packed.answer.headers.set('content-encoding', 'br');
  openEarly([['car.glb', 1]], (share) => { shares.push(share); }, () => Promise.resolve(packed.answer));
  packed.push(512);
  await turn();
  assert.equal(shares.at(-1), 0.5);
  packed.close();
});

test('a file that failed early is asked for again, and the bar does not wait for it', async () => {
  const shares: number[] = [];
  openEarly([['lost.bin', 2]], (share) => { shares.push(share); }, () => Promise.reject(new Error('offline')));
  await turn();
  assert.equal(shares.at(-1), 1);
  assert.equal(await (await fetchFile('lost.bin', () => Promise.resolve(new Response('found')))).text(), 'found');
});

test('a server that was too busy at the start is asked again', async () => {
  openEarly([['road.bin', 2]], undefined, () => Promise.resolve(new Response('later, please', { status: 503 })));
  assert.equal(await (await fetchFile('road.bin', () => Promise.resolve(new Response('road')))).text(), 'road');
  closeEarly();
});

test('an answer that is not the file goes to the loader as it is', async () => {
  openEarly([['gone.bin', 2]], undefined, () => Promise.resolve(new Response('no such file', { status: 404 })));
  assert.equal((await fetchFile('gone.bin')).status, 404);
});

function watched() {
  const state = { clock: 0, watching: 0, look: (): void => undefined };
  const watch: Watch = {
    now: () => state.clock,
    every(look) {
      state.watching++;
      state.look = look;
      return () => { state.watching--; };
    },
  };
  return { state, watch };
}

test('a connection that has gone silent is given up and the missing files are asked for again, a slow one is left alone', async () => {
  const { state, watch } = watched(), road = slowFile(1000), signals: (AbortSignal | undefined)[] = [];
  openEarly([['road.bin', 1]], undefined, (_url, signal) => { signals.push(signal); return Promise.resolve(road.answer); }, watch);
  for (let i = 0; i < 4; i++) {
    state.clock += EARLY.silentMs - 1;
    state.look();
    road.push(100);
    await turn();
  }
  assert.equal(signals[0]?.aborted, false);
  state.clock += EARLY.silentMs;
  state.look();
  assert.deepEqual([signals[0]?.aborted, state.watching], [true, 0]);
});

test('once every file is there nobody listens any more', async () => {
  const { state, watch } = watched();
  openEarly([['road.bin', 1]], undefined, () => Promise.resolve(new Response('road')), watch);
  await turn();
  await turn();
  state.look();
  assert.equal(state.watching, 0);
  closeEarly();
});
