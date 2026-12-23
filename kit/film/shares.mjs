import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [, , base, shotsFile, only = '', out = 'out'] = process.argv, mac = process.platform === 'darwin';
const W = Number(process.env.W ?? 1920), H = Number(process.env.H ?? 1080), FPS = 60, ROUNDS = Number(process.env.ROUNDS ?? 9);
const shots = JSON.parse(readFileSync(shotsFile, 'utf8')).filter((s) => !only || only.split(',').includes(s.name)), inject = readFileSync(join(process.cwd(), 'film', 'inject.js'), 'utf8'), tape = readFileSync(join(process.cwd(), 'film', 'tape.js'), 'utf8');
const port = 9900 + Math.floor(Math.random() * 90), profile = mkdtempSync(join(tmpdir(), 'rainline-shares-'));
mkdirSync(out, { recursive: true });
const flags = mac ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'];
const chrome = spawn(process.env.CHROME ?? (mac ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome'), ['--headless=new', '--mute-audio', ...flags, '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
process.on('exit', () => chrome.kill('SIGKILL'));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let target;
for (let i = 0; i < 150 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((done) => { socket.onopen = done; });
let id = 0; const waiting = new Map();
socket.onmessage = (event) => { const m = JSON.parse(event.data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } };
const send = (method, params = {}) => new Promise((done) => { const n = ++id; waiting.set(n, done); socket.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => { const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (m.error || m.result?.exceptionDetails) throw new Error(JSON.stringify(m.error ?? m.result.exceptionDetails).slice(0, 700)); return m.result.result.value; };
await send('Page.enable'); await send('Runtime.enable'); await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
let script;
for (const shot of shots) {
  const last = Math.round(Math.max(...shot.at) * FPS), storage = { 'rainline.quality': process.env.QUALITY ?? 'ultra', 'rainline.audio': JSON.stringify({ volume: 1, muted: false }), 'rainline.radio': 'off' };
  if (script) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
  script = (await send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const [k, v] of Object.entries(${JSON.stringify(storage)})) localStorage.setItem(k, v);\n${inject.replace('SECONDS', String((last + 8) / FPS))}\n${tape}` })).result.identifier;
  const began = Date.now();
  await send('Page.navigate', { url: `${base}?${shot.query}` });
  let ready = false;
  while (!ready && Date.now() - began < 420000) { await sleep(400); ready = await evaluate(`(() => { const F = window.__film; if (!F) return false; if (document.body?.dataset.scene !== 'shown') { F.seen = (F.seen ?? 0) + 1; return false; } F.wake(); F.blind = true; return !!F.audio && F.decoding === 0 && F.decoded > 20; })()`).catch(() => false); }
  if (!ready) { console.log(shot.name, 'did not load'); continue; }
  await sleep(3000);
  await evaluate('window.__film.begin()');
  for (let i = 0; i < last; i++) {
    const events = (shot.events ?? []).filter(([at]) => Math.round(at * FPS) === i).map(([, kind, a, b]) => [kind, a, b]);
    await evaluate(`window.__film.blind = ${i < last - 20}; window.__film.step(${JSON.stringify(events)})`);
  }
  await evaluate(`(async () => { const F = window.__film; F.blind = false; F.tapeOn(); await F.step([]); F.tapeOff(); return F.tape.length; })()`);
  const groups = await evaluate('window.__film.groups()');
  const sums = new Map(groups.map((g) => [g.key, []])); sums.set('', []);
  await evaluate('window.__film.replay("")'); await evaluate('window.__film.replay("")');
  for (let round = 0; round < ROUNDS; round++) {
    const order = [...sums.keys()].filter(Boolean).sort(() => Math.random() - 0.5), list = order.flatMap((key, i) => (i % 5 === 0 ? ['', key] : [key]));
    const times = await evaluate(`window.__film.measure(${JSON.stringify(list)})`);
    list.forEach((key, i) => sums.get(key).push(times[i]));
  }
  const median = (list) => { const s = [...list].sort((a, b) => a - b); return s[s.length >> 1]; }, whole = median(sums.get(''));
  const rows = groups.map((g) => ({ ...g, ms: +(whole - median(sums.get(g.key))).toFixed(2) })).sort((a, b) => b.ms - a.ms);
  console.log(`\n== ${shot.name}: whole frame ${whole.toFixed(1)} ms (${[...sums.get('')].sort((a, b) => a - b).map((t) => t.toFixed(0)).join(' ')})`);
  for (const r of rows) console.log(`${String(r.ms).padStart(7)} ms  ${String(r.draws).padStart(4)} draws ${(r.triangles / 1000).toFixed(0).padStart(7)} k  ${r.key}`);
  writeFileSync(join(out, `${shot.name}.json`), JSON.stringify({ whole, rows }, null, 1));
  const { result } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
  writeFileSync(join(out, `${shot.name}.jpg`), Buffer.from(result.data, 'base64'));
}
process.exit(0);
