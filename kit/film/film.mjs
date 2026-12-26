import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [,, base, shotsFile, only = '', scale = '1', out = 'out'] = process.argv;
const here = join(process.cwd(), 'film'), W = Number(process.env.W ?? 1920), H = Number(process.env.H ?? 1080), FPS = 60, dpr = Number(scale);
const shots = JSON.parse(readFileSync(shotsFile, 'utf8')).filter((s) => !only || only.split(',').includes(s.name)), inject = readFileSync(join(here, 'inject.js'), 'utf8');
const every = Number(process.env.EVERY ?? 1), port = 9900 + Math.floor(Math.random() * 90), profile = mkdtempSync(join(tmpdir(), 'rainline-film-'));
const chrome = spawn('/usr/sbin/taskpolicy', ['-a', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '--headless=new', '--mute-audio', '--use-angle=metal', '--enable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--force-color-profile=srgb', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, `--window-size=${W},${H}`, '--enable-logging=stderr', 'about:blank'], { stdio: ['ignore', 'ignore', openSync(join(profile, 'chrome.log'), 'w')] });
const seen = [];
const why = () => { const log = join(profile, 'chrome.log'); for (const line of seen) console.log('SEEN', line); if (existsSync(log)) for (const line of readFileSync(log, 'utf8').split('\n').filter((l) => /assert|lost|crash|fatal|out of memory|paravirt|killed|exceeded/i.test(l)).slice(-14)) console.log('CHROME', line.slice(0, 300)); };
process.on('uncaughtException', (error) => { console.log('FAILED', String(error).slice(0, 300)); why(); process.exit(1); });
process.on('exit', () => chrome.kill('SIGKILL'));
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(signal, () => process.exit(1));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let target;
for (let i = 0; i < 150 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((done) => { socket.onopen = done; });
let id = 0; const waiting = new Map(), errors = new Set();
socket.onmessage = (event) => { const m = JSON.parse(event.data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Inspector.targetCrashed' || m.method === 'Inspector.detached') seen.push(`${m.method} ${JSON.stringify(m.params ?? {})}`); else if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) seen.push(`navigated ${m.params.frame.url.slice(0, 160)}`); else if (m.method === 'Runtime.exceptionThrown') errors.add(m.params.exceptionDetails.exception?.description?.slice(0, 300)); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.add(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)); };
const send = (method, params = {}) => new Promise((done) => { const n = ++id; waiting.set(n, done); socket.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => { const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (m.error || m.result?.exceptionDetails) throw new Error(JSON.stringify(m.error ?? m.result.exceptionDetails).slice(0, 500)); return m.result.result.value; };
const size = (width, height, deviceScaleFactor) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
await send('Page.enable'); await send('Runtime.enable'); await send('Inspector.enable');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }); await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: dpr, mobile: false });
const TURN = 0.0045 * 180 / Math.PI;
const aimed = (shot) => {
  const keys = shot.aim; if (!keys) return () => [];
  let sentX = 0, sentY = 0;
  const value = (t, k) => { if (t <= keys[0][0]) return keys[0][k]; for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) { const a = keys[i - 1], b = keys[i], s = (t - a[0]) / (b[0] - a[0]), e = s * s * (3 - 2 * s); return a[k] + (b[k] - a[k]) * e; } return keys.at(-1)[k] + (t - keys.at(-1)[0]) * 0.6 * (k === 1 ? 1 : 0); };
  return (t) => { const dx = Math.round(-value(t, 1) / TURN - sentX), dy = Math.round(value(t, 2) / TURN - sentY); sentX += dx; sentY += dy; return dx || dy ? [['look', dx, dy]] : []; };
};
const rated = ({ slow }) => (t) => {
  if (!slow || t < slow[0][0]) return 1;
  for (let i = 1; i < slow.length; i++) if (t < slow[i][0]) { const [a, from] = slow[i - 1], [b, to] = slow[i], s = (t - a) / (b - a); return from + (to - from) * s * s * (3 - 2 * s); }
  return slow.at(-1)[1];
};
let script;
for (const shot of shots) {
  errors.clear();
  const windows = shot.windows ?? [[shot.preroll ?? 0, (shot.preroll ?? 0) + shot.seconds]], pre = windows[0][0], frames = Math.round(windows.at(-1)[1] * FPS), first = Math.round(pre * FPS), storage = { 'rainline.quality': 'ultra', 'rainline.audio': JSON.stringify({ volume: 1, muted: false }), 'rainline.radio': 'off', ...(shot.storage ?? {}) };
  if (script) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
  script = (await send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const [k, v] of Object.entries(${JSON.stringify(storage)})) localStorage.setItem(k, v);\n${process.env.MEMORY ? `Object.defineProperty(navigator, 'deviceMemory', { get: () => ${process.env.MEMORY} });` : ''}\n${inject.replace('SECONDS', String(frames / FPS))}` })).result.identifier;
  const began = Date.now();
  await size(W, H, dpr);
  await send('Page.navigate', { url: `${base}?${shot.query}` });
  let ready = false;
  while (!ready && Date.now() - began < 240000) { await sleep(400); ready = await evaluate(`(() => { const F = window.__film; if (!F || document.body?.dataset.scene !== 'shown') return false; F.wake(); return !!F.audio && F.decoding === 0 && F.decoded > 20; })()`).catch(() => false); if (process.env.SPY && Date.now() - (globalThis.spied ?? 0) > 4000) { globalThis.spied = Date.now(); console.log(((Date.now() - began) / 1000).toFixed(0), JSON.stringify(await evaluate(`({ scene: document.body?.dataset.scene, state: document.readyState, now: window.__film?.now, queue: window.__film?.queue.length, audio: !!window.__film?.audio, decoding: window.__film?.decoding, decoded: window.__film?.decoded })`).catch(String))); } }
  if (!ready) { console.log(shot.name, 'did not load', JSON.stringify(await evaluate(`({ scene: document.body?.dataset.scene, audio: !!window.__film?.audio, decoding: window.__film?.decoding, decoded: window.__film?.decoded })`).catch(String))); for (const e of errors) console.log('ERR', e); continue; }
  await sleep(shot.settle ?? 2500);
  if (shot.css) await evaluate(`window.__film.send(['css', ${JSON.stringify(shot.css)}])`);
  await evaluate('window.__film.begin()');
  const file = join(out, `${shot.name}.mkv`), enc = spawn('/usr/sbin/taskpolicy', ['-a', 'ffmpeg', '-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS / every), '-i', '-', ...(process.env.FIT ? ['-vf', `scale=${process.env.FIT}:flags=lanczos`] : []), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', process.env.CRF ?? '11', '-threads', '3', '-pix_fmt', 'yuv444p', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const loaded = Date.now(), closed = new Promise((done) => enc.on('close', done));
  let large = true; const aim = aimed(shot), rate = rated(shot);
  for (let i = 0; i < frames; i++) {
    const near = !shot.soundOnly && windows.some(([from, to]) => i >= from * FPS - 50 && i < to * FPS), taken = windows.some(([from, to]) => i >= Math.round(from * FPS) && i < Math.round(to * FPS));
    if (near !== large) { large = near; await (large ? size(W, H, dpr) : size(480, 270, 0.5)); }
    if (process.env.SPY && i % 120 === 0) console.log('frame', i, ((Date.now() - loaded) / 1000).toFixed(1));
    const t = (i - first) / FPS, events = [];
    for (const e of shot.events ?? []) { const [at, kind, a, b] = e; if (kind === 'look') { if (t >= at && t < e[4]) events.push(['look', a, b]); } else if (Math.round((at + pre) * FPS) === i) events.push([kind, a, b]); }
    events.push(...aim(i / FPS));
    await evaluate(`window.__film.step(${JSON.stringify(events)}, ${rate(i / FPS)})`);
    if (!taken || (i - first) % every) continue;
    if (shot.soundOnly) continue;
    const { result } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 97, optimizeForSpeed: true });
    if (!enc.stdin.write(Buffer.from(result.data, 'base64'))) await new Promise((done) => enc.stdin.once('drain', done));
  }
  enc.stdin.end(); await closed;
  const bytes = await evaluate('window.__film.finish()'); const parts = [];
  for (let from = 0; from < bytes; from += 3_000_000) parts.push(Buffer.from(await evaluate(`window.__film.part(${from}, 3000000)`), 'base64'));
  const pcm = Buffer.concat(parts).subarray(first * (48000 / FPS) * 8), header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVEfmt ', 8); header.writeUInt32LE(16, 16); header.writeUInt16LE(3, 20); header.writeUInt16LE(2, 22); header.writeUInt32LE(48000, 24); header.writeUInt32LE(48000 * 8, 28); header.writeUInt16LE(8, 32); header.writeUInt16LE(32, 34); header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  writeFileSync(join(out, `${shot.name}.wav`), Buffer.concat([header, pcm]));
  console.log(shot.name, `loaded in ${((loaded - began) / 1000).toFixed(1)}s, ${frames} frames in ${((Date.now() - loaded) / 1000).toFixed(1)}s`);
  for (const e of [...errors].slice(0, 6)) console.log('ERR', e);
  if (!pcm.length || seen.length > 1) { console.log(shot.name, 'IS NOT WHOLE: the page started again while it was filmed'); why(); process.exitCode = 1; }
  seen.length = 0;
}
process.exit(process.exitCode ?? 0);
