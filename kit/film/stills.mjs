import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [, , base, shotsFile, only = '', out = 'out'] = process.argv, mac = process.platform === 'darwin';
const W = Number(process.env.W ?? 1280), H = Number(process.env.H ?? 720), scale = Number(process.env.SCALE ?? 1), FPS = 60, warm = Number(process.env.WARM ?? (mac ? 50 : 14));
const shots = JSON.parse(readFileSync(shotsFile, 'utf8')).filter((s) => !only || only.split(',').includes(s.name)), inject = readFileSync(join(process.cwd(), 'film', 'inject.js'), 'utf8');
const port = 9900 + Math.floor(Math.random() * 90), profile = mkdtempSync(join(tmpdir(), 'rainline-stills-'));
mkdirSync(out, { recursive: true });
const flags = mac ? ['--use-angle=metal', '--enable-gpu'] : [`--use-angle=${process.env.ANGLE ?? 'swiftshader'}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'];
const chrome = spawn(process.env.CHROME ?? (mac ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome'), ['--headless=new', '--mute-audio', ...flags, '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--enable-logging=stderr', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--force-color-profile=srgb', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let told = 0;
chrome.stderr.setEncoding('utf8').on('data', (text) => { for (const line of text.split('\n')) if (told < 24 && /Assertion|Paravirt|GPU process|gpu_process_host|exit_code|kIOGPU|GPU Timeout|OutOfMemory|out of memory|CONTEXT_LOST/i.test(line)) { told++; console.log('CHROME', line.slice(0, 420)); } });
process.on('exit', () => chrome.kill('SIGKILL'));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let target;
for (let i = 0; i < 150 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((done) => { socket.onopen = done; });
let id = 0; const waiting = new Map(), errors = new Set();
socket.onmessage = (event) => { const m = JSON.parse(event.data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.add(m.params.exceptionDetails.exception?.description?.slice(0, 300)); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.add(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)); };
const send = (method, params = {}) => new Promise((done) => { const n = ++id; waiting.set(n, done); socket.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => { const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (m.error || m.result?.exceptionDetails) throw new Error(JSON.stringify(m.error ?? m.result.exceptionDetails).slice(0, 500)); return m.result.result.value; };
await send('Page.enable'); await send('Runtime.enable'); await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }); await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: scale, mobile: false });
const TURN = 0.0045 * 180 / Math.PI;
const aimed = (shot) => {
  const keys = shot.aim; if (!keys) return () => [];
  let sentX = 0, sentY = 0;
  const value = (t, k) => { if (t <= keys[0][0]) return keys[0][k]; for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) { const a = keys[i - 1], b = keys[i], s = (t - a[0]) / (b[0] - a[0]), e = s * s * (3 - 2 * s); return a[k] + (b[k] - a[k]) * e; } return keys.at(-1)[k] + (t - keys.at(-1)[0]) * 0.6 * (k === 1 ? 1 : 0); };
  return (t) => { const dx = Math.round(-value(t, 1) / TURN - sentX), dy = Math.round(value(t, 2) / TURN - sentY); sentX += dx; sentY += dy; return dx || dy ? [['look', dx, dy]] : []; };
};
const memory = (name, when) => {
  try {
    const sums = { gpu: 0, page: 0, main: 0 };
    for (const line of execFileSync('ps', ['-axww', '-o', 'rss=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')) {
      if (!line.includes('Chrome')) continue;
      const kind = line.includes('--type=gpu-process') ? 'gpu' : line.includes('--type=renderer') ? 'page' : line.includes('--type=') ? '' : 'main';
      if (kind) sums[kind] += Number(line.trim().split(' ')[0]) / 1024;
    }
    console.log(name, 'MEMORY', when, Object.entries(sums).map(([k, v]) => `${k} ${Math.round(v)} MB`).join(', '));
  } catch (wrong) { console.log(name, 'MEMORY unknown', String(wrong).slice(0, 120)); }
};
let script;
const take = async (shot) => {
  errors.clear();
  const takes = [...shot.at].sort((a, b) => a - b).map((t) => Math.round(t * FPS)), last = takes.at(-1), storage = { 'rainline.quality': process.env.QUALITY ?? shot.quality ?? 'ultra', 'rainline.audio': JSON.stringify({ volume: 1, muted: false }), 'rainline.radio': 'off', ...(shot.storage ?? {}) };
  if (script) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
  script = (await send('Page.addScriptToEvaluateOnNewDocument', { source: `for (const [k, v] of Object.entries(${JSON.stringify(storage)})) localStorage.setItem(k, v);\n${process.env.MEMORY ? `Object.defineProperty(navigator, 'deviceMemory', { get: () => ${process.env.MEMORY} });` : ''}\n${inject.replace('SECONDS', String((last + 2) / FPS))}` })).result.identifier;
  const [wide, high, dense] = shot.size ?? [W, H, scale];
  await send('Emulation.setDeviceMetricsOverride', { width: wide, height: high, deviceScaleFactor: dense ?? scale, mobile: false });
  const began = Date.now();
  await send('Page.navigate', { url: `${base}?${shot.query}` });
  let ready = false;
  while (!ready && Date.now() - began < 420000) { await sleep(400); ready = await evaluate(`(() => { const F = window.__film; if (!F) return false; if (document.body?.dataset.scene !== 'shown') { F.seen = (F.seen ?? 0) + 1; return false; } F.wake(); F.blind = true; return !!F.audio && F.decoding === 0 && F.decoded > 20; })()`).catch(() => false); }
  if (!ready) { console.log(shot.name, 'did not load', JSON.stringify(await evaluate(`({ scene: document.body?.dataset.scene, audio: !!window.__film?.audio, decoded: window.__film?.decoded })`).catch(String))); for (const e of errors) console.log('ERR', e); return; }
  await sleep(shot.settle ?? 2500);
  if (shot.css) await evaluate(`window.__film.send(['css', ${JSON.stringify(shot.css)}])`);
  await evaluate('window.__film.begin()');
  memory(shot.name, 'after loading');
  const loaded = Date.now(); let drawn = 0, drawing = 0; const aim = aimed(shot);
  for (let i = 0; i <= last; i++) {
    const seen = takes.some((t) => i >= t - warm && i <= t), from = Date.now(), events = [...(shot.events ?? []).filter(([at]) => Math.round(at * FPS) === i).map(([, kind, a, b]) => [kind, a, b]), ...aim(i / FPS)];
    await evaluate(`window.__film.blind = ${!seen}; window.__film.step(${JSON.stringify(events)})`);
    if (seen) { drawn++; drawing += Date.now() - from; }
    if (!takes.includes(i)) continue;
    const { result } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 93 });
    writeFileSync(join(out, `${shot.name}-${(i / FPS).toFixed(1)}.jpg`), Buffer.from(result.data, 'base64'));
    if (shot.report) console.log(shot.name, (i / FPS).toFixed(1), JSON.stringify(await evaluate(shot.report)));
  }
  console.log(shot.name, `loaded in ${((loaded - began) / 1000).toFixed(1)} s, ${last + 1} steps in ${((Date.now() - loaded) / 1000).toFixed(1)} s, ${drawn} drawn at ${(drawing / Math.max(1, drawn) / 1000).toFixed(2)} s each`);
  memory(shot.name, 'after the last picture');
  const restarted = await evaluate(`localStorage.getItem('rainline.graphics-restart')`).catch(String);
  if (restarted) console.log(shot.name, 'GRAPHICS LOST, page restarted', ((Number(restarted) - loaded) / 1000).toFixed(1), 's after the start');
  await evaluate(`localStorage.removeItem('rainline.graphics-restart')`).catch(() => null);
  for (const e of [...errors].slice(0, 6)) console.log('ERR', e);
};
const list = [...shots], lost = new Map();
for (const shot of list) {
  try { await take(shot); } catch (wrong) {
    const times = (lost.get(shot.name) ?? 0) + 1;
    if (!/navigated or closed/.test(String(wrong)) || times > 2) throw wrong;
    lost.set(shot.name, times); list.push(shot);
    memory(shot.name, 'after the loss');
    console.log(shot.name, `GRAPHICS LOST during the shot, page restarted, taken again (${times})`);
    await sleep(3000);
  }
}
process.exit(0);
