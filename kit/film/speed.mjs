import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [rounds, ...sides] = process.argv.slice(2), mac = process.platform === 'darwin', win = process.platform === 'win32', phone = process.env.PHONE === '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync('out', { recursive: true });
async function run(name, url, round) {
  const port = 9400 + Math.floor(Math.random() * 500);
  const chrome = spawn(mac ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : win ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'google-chrome', ['--headless=new', '--mute-audio', mac ? '--use-angle=metal' : win ? '--use-angle=d3d11-warp' : '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-gpu', '--no-sandbox', '--no-first-run', '--no-default-browser-check', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'speed-'))}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
  let target; for (let i = 0; i < 160 && !target; i++) { await sleep(250); target = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => undefined); }
  const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((r) => { socket.onopen = r; });
  let id = 0; const waiting = new Map(), errors = [];
  socket.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m.result); waiting.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception?.description ?? '')); if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) errors.push(m.params.args.map((a) => String(a.value ?? a.description ?? '')).join(' ').slice(0, 260)); };
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; waiting.set(n, r); socket.send(JSON.stringify({ id: n, method, params })); });
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value;
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    try { localStorage.setItem('rainline.audio', '{"volume":0.8,"muted":true}'); } catch {}
    performance.setResourceTimingBufferSize(4000);
    const S = window.__speed = { shown: 0, links: [], beats: [], uploads: 0, uploadMs: 0 }, P = WebGL2RenderingContext.prototype, { linkProgram, texSubImage2D } = P;
    P.linkProgram = function (p) { S.links.push(Math.round(performance.now())); return linkProgram.call(this, p); };
    P.texSubImage2D = function (...a) { const t = performance.now(), r = texSubImage2D.apply(this, a); S.uploads++; S.uploadMs += performance.now() - t; return r; };
    const look = () => { if (!S.shown && document.body?.dataset.scene === 'shown') S.shown = performance.now(); };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-scene'] });
    let last = 0; const beat = () => { const now = performance.now(); if (last) S.beats.push([Math.round(now), Math.round(now - last)]); last = now; requestAnimationFrame(beat); }; requestAnimationFrame(beat);
  })()` });
  await send('Emulation.setDeviceMetricsOverride', phone ? { width: 393, height: 760, deviceScaleFactor: 2, mobile: true } : { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  if (phone) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (process.env.NET) { await send('Network.enable'); await send('Network.emulateNetworkConditions', { offline: false, latency: 30, downloadThroughput: Number(process.env.NET) * 125000, uploadThroughput: 1e7 }); }
  const from = Date.now(); await send('Page.navigate', { url });
  let shown = 0; while (!shown && Date.now() - from < 200000) { await sleep(400); shown = await evaluate('window.__speed?.shown') ?? 0; }
  const atShown = JSON.parse(await evaluate(`JSON.stringify({ programs: window.__speed.links.length, uploads: window.__speed.uploads, uploadMs: Math.round(window.__speed.uploadMs), files: performance.getEntriesByType('resource').length, megabytes: +(performance.getEntriesByType('resource').reduce((n, r) => n + (r.encodedBodySize || 0), 0) / 1e6).toFixed(1) })`) ?? '{}');
  await sleep(Number(process.env.LOBBY ?? 9000));
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); if (shot?.data) writeFileSync(`out/${name}-${round}-lobby.jpg`, Buffer.from(shot.data, 'base64'));
  const lobbyEnd = await evaluate('performance.now()');
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await sleep(1500); await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 });
  await sleep(Number(process.env.RACE ?? 16000));
  const raced = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); if (raced?.data) writeFileSync(`out/${name}-${round}-race.jpg`, Buffer.from(raced.data, 'base64'));
  const beats = JSON.parse(await evaluate('JSON.stringify(window.__speed.beats)') ?? '[]'), programs = await evaluate('window.__speed.links.length');
  const part = (a, b) => { const gaps = beats.filter(([t]) => t > a && t <= b).map(([, ms]) => ms).sort((x, y) => y - x); return { frames: gaps.length, worst: gaps.slice(0, 6), middle: gaps[Math.floor(gaps.length / 2)] ?? null }; };
  console.log(JSON.stringify({ name, round, shown: +(shown / 1000).toFixed(1), ...atShown, before: beats.filter(([t]) => t <= shown).map(([, ms]) => ms).sort((x, y) => y - x).slice(0, 5), lobby: part(shown + 50, lobbyEnd), race: part(lobbyEnd, 1e9), programsLater: programs, errors: [...new Set(errors)].slice(0, 4) }));
  socket.close(); chrome.kill(); await sleep(1500);
  return { name, shown: shown / 1000 };
}
const all = [];
for (let round = 0; round < Number(rounds); round++) for (const side of round % 2 ? [...sides].reverse() : sides) { const at = side.indexOf('='); all.push(await run(side.slice(0, at), side.slice(at + 1), round)); }
for (const side of sides) { const name = side.slice(0, side.indexOf('=')), times = all.filter((r) => r.name === name).map((r) => r.shown).sort((a, b) => a - b); console.log('SUMMARY', name, 'shown', times.map((t) => t.toFixed(1)).join(' '), 'middle', times[Math.floor(times.length / 2)]?.toFixed(1)); }
process.exit(0);
