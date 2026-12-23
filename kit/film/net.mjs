import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [url, name, width, height, ...at] = process.argv.slice(2), wide = Number(width), tall = Number(height), phone = wide < 800, port = 9400 + Math.floor(Math.random() * 300);
mkdirSync('out', { recursive: true });
const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--mute-audio', `--use-angle=${process.env.ANGLE ?? 'metal'}`, ...(process.env.ANGLE ? ['--enable-unsafe-swiftshader', '--no-sandbox', '--ignore-gpu-blocklist'] : []), '--no-first-run', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'look-'))}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target; for (let i = 0; i < 120 && !target; i++) { await sleep(250); target = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => undefined); }
const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => { socket.onopen = r; });
let id = 0; const waiting = new Map(), errors = [], cast = [];
socket.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m.result); waiting.delete(m.id); } if (m.method === 'Page.screencastFrame') { cast.push([m.params.metadata.timestamp, m.params.data]); if (cast.length > 90) cast.shift(); socket.send(JSON.stringify({ id: ++id, method: 'Page.screencastFrameAck', params: { sessionId: m.params.sessionId } })); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description ?? '')); if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(String(m.params.args[0]?.value ?? m.params.args[0]?.description ?? '')); };
const send = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); socket.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value;
const shoot = async (tag) => { for (let i = 0; i < 4; i++) { const got = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90 }); if (got?.data) { writeFileSync(`out/${name}-${tag}.jpg`, Buffer.from(got.data, 'base64')); return; } await sleep(300); } console.log(name, 'no picture at', tag); };
await send('Page.enable'); await send('Runtime.enable');
await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('rainline.audio', '{"volume":0.8,"muted":true}'); ${process.env.STORED ? `localStorage.setItem('rainline.track', '${process.env.STORED}');` : ''} } catch {}` });
await send('Emulation.setDeviceMetricsOverride', { width: wide, height: tall, deviceScaleFactor: phone ? 2 : 1, mobile: phone });
if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
const from = Date.now(); await send('Page.navigate', { url });
for (const s of (process.env.EARLY ?? '').split(',').filter(Boolean)) { await sleep(Math.max(0, Number(s) * 1000 - (Date.now() - from))); await shoot(`early${s}`); }
if (process.env.PRESS) { await sleep(Math.max(0, Number(process.env.PRESS) * 1000 - (Date.now() - from))); for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); console.log(name, 'pressed Enter after', ((Date.now() - from) / 1000).toFixed(1)); for (const s of [0.5, 2, 6]) { await sleep(s * 1000); await shoot(`pressed${s}`); } }
if (process.env.FADE) await send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
let shown = false; while (!shown && Date.now() - from < 240000) { await sleep(500); shown = (await evaluate("document.body?.dataset.scene === 'shown'")) === true; }
console.log(name, 'shown', shown, 'after', ((Date.now() - from) / 1000).toFixed(1), 's at', await evaluate('location.href'), '| title', await evaluate('document.title'), '| course', await evaluate("document.querySelector('.hud')?.dataset.course ?? document.querySelector('[data-course]')?.dataset.course"), '| cards hidden', await evaluate("document.querySelector('.tracks')?.hidden"), '| page scrolls sideways', await evaluate('document.documentElement.scrollWidth > innerWidth'));
if (process.env.FADE) { await sleep(2500); await send('Page.stopScreencast'); cast.forEach(([, data], i) => writeFileSync(`out/${name}-fade-${String(i).padStart(2, '0')}.jpg`, Buffer.from(data, 'base64'))); console.log(name, 'fade frames', cast.length, 'over', cast.length ? (cast.at(-1)[0] - cast[0][0]).toFixed(2) : 0, 's', JSON.stringify(cast.map(([t]) => Math.round((t - cast[0][0]) * 1000)))); }
const list = JSON.parse(await evaluate(`JSON.stringify(performance.getEntriesByType('resource').map((e) => [e.name.replace(location.origin, ''), e.encodedBodySize, Math.round(e.startTime), Math.round(e.responseStart), Math.round(e.responseEnd), e.initiatorType, e.nextHopProtocol]))`));
writeFileSync(`out/${name}-net.json`, JSON.stringify(list));
console.log(name, 'files', list.length, 'MB', (list.reduce((sum, e) => sum + e[1], 0) / 1e6).toFixed(1), 'first asked', Math.min(...list.map((e) => e[2])), 'last done', Math.max(...list.map((e) => e[4])));
const begin = Date.now();
for (const s of at.length ? at : ['3']) { await sleep(Math.max(0, Number(s) * 1000 - (Date.now() - begin))); await shoot(s); }
console.log(name, 'errors', JSON.stringify(errors.slice(0, 5)));
socket.close(); chrome.kill(); process.exit(shown ? 0 : 1);
