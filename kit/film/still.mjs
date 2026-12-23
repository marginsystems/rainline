import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [url, name, width, height, ...at] = process.argv.slice(2), wide = Number(width), tall = Number(height), phone = wide < 800, port = 9400 + Math.floor(Math.random() * 300);
mkdirSync('out', { recursive: true });
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--mute-audio', '--use-angle=metal', '--no-first-run', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'look-'))}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target; for (let i = 0; i < 120 && !target; i++) { await sleep(250); target = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => undefined); }
const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => { socket.onopen = r; });
let id = 0; const waiting = new Map(), errors = [];
socket.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m.result); waiting.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description ?? '')); if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(String(m.params.args[0]?.value ?? m.params.args[0]?.description ?? '')); };
const send = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); socket.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value;
const shoot = async (tag) => { const { data } = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`out/${name}-${tag}.png`, Buffer.from(data, 'base64')); };
await send('Page.enable'); await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('rainline.audio', '{"volume":0.8,"muted":true}'); ${process.env.STORED ? `localStorage.setItem('rainline.track', '${process.env.STORED}');` : ''} } catch {}` });
await send('Page.addScriptToEvaluateOnNewDocument', { source: `const SECONDS = 5;\n${readFileSync('film/inject.js', 'utf8')}` });
await send('Emulation.setDeviceMetricsOverride', { width: wide, height: tall, deviceScaleFactor: 1, mobile: false });
const from = Date.now(); await send('Page.navigate', { url });
for (const s of (process.env.EARLY ?? '').split(',').filter(Boolean)) { await sleep(Math.max(0, Number(s) * 1000 - (Date.now() - from))); await shoot(`early${s}`); }
let shown = false; while (!shown && Date.now() - from < 240000) { await sleep(500); shown = (await evaluate("document.body?.dataset.scene === 'shown'")) === true; }
console.log(name, 'shown', shown, 'after', ((Date.now() - from) / 1000).toFixed(1), 's at', await evaluate('location.href'), '| title', await evaluate('document.title'), '| course', await evaluate("document.querySelector('.hud')?.dataset.course ?? document.querySelector('[data-course]')?.dataset.course"), '| cards hidden', await evaluate("document.querySelector('.tracks')?.hidden"), '| page scrolls sideways', await evaluate('document.documentElement.scrollWidth > innerWidth'));
await evaluate("document.querySelector('#hud').style.display = 'none'; document.querySelector('#game').style.transition = 'none'");
console.log('drawn at', await evaluate("document.querySelector('#game').width + 'x' + document.querySelector('#game').height"));
const begin = Date.now();
for (const s of at.length ? at : ['3']) { await sleep(Math.max(0, Number(s) * 1000 - (Date.now() - begin))); await shoot(s); }
console.log(name, 'errors', JSON.stringify(errors.slice(0, 5)));
socket.close(); chrome.kill(); process.exit(shown ? 0 : 1);
