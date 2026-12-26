import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const here = process.argv[2], port = 9700 + Math.floor(Math.random() * 90), profile = mkdtempSync(join(tmpdir(), 'rainline-card-'));
const chrome = spawn(process.env.CHROME, ['--headless=new', '--no-sandbox', '--allow-file-access-from-files', '--no-first-run', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore' });
process.on('exit', () => chrome.kill('SIGKILL'));
const sleep = (ms) => new Promise((d) => setTimeout(d, ms));
let target; for (let i = 0; i < 150 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((d) => { socket.onopen = d; });
let id = 0; const waiting = new Map(); socket.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)?.(m.result); waiting.delete(m.id); } };
const send = (method, params = {}) => new Promise((d) => { const n = ++id; waiting.set(n, d); socket.send(JSON.stringify({ id: n, method, params })); });
await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 2, mobile: false });
await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
await send('Page.navigate', { url: `file://${here}/cards.html` }); await sleep(1500);
for (const card of ['end', 'built', 'hook', 'second', 'claim', 'made', 'tab']) {
  await send('Runtime.evaluate', { expression: `document.body.dataset.card = '${card}'; document.fonts.ready.then(() => 1)`, awaitPromise: true }); await sleep(300);
  const { data } = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(here, `${card}.png`), Buffer.from(data, 'base64'));
}
const notes = JSON.parse(readFileSync(process.argv[3], 'utf8')).captions ?? [];
for (const [i, { text }] of notes.entries()) {
  if (!text) continue;
  await send('Runtime.evaluate', { expression: `document.body.dataset.card = 'note'; document.querySelector('.note p').textContent = ${JSON.stringify(text)}; document.fonts.ready.then(() => 1)`, awaitPromise: true }); await sleep(300);
  const { data } = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(here, `note-${i}.png`), Buffer.from(data, 'base64'));
}
process.exit(0);
