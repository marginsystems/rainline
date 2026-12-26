import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [, , base, shotsFile, only = '', out = 'out'] = process.argv, mac = process.platform === 'darwin';
const W = Number(process.env.W ?? 1280), H = Number(process.env.H ?? 720), scale = Number(process.env.SCALE ?? 1), FPS = 60, warm = Number(process.env.WARM ?? (mac ? 50 : 14));
const shots = JSON.parse(readFileSync(shotsFile, 'utf8')).filter((s) => !only || only.split(',').includes(s.name)), inject = readFileSync(join(process.cwd(), 'film', 'inject.js'), 'utf8');
const port = 9900 + Math.floor(Math.random() * 90), profile = mkdtempSync(join(tmpdir(), 'rainline-stills-'));
mkdirSync(out, { recursive: true });
const flags = mac ? ['--use-angle=metal', '--enable-gpu'] : [`--use-angle=${process.env.ANGLE ?? 'swiftshader'}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'];
const chrome = spawn(process.env.CHROME ?? (mac ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome'), ['--headless=new', '--mute-audio', ...flags, '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--force-color-profile=srgb', `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: ['ignore', 'ignore', openSync(join(profile, 'chrome.log'), 'w')] });
process.on('exit', () => chrome.kill('SIGKILL'));
const why = (where) => { const log = join(profile, 'chrome.log'); console.log('BROKE', where); if (existsSync(log)) for (const line of readFileSync(log, 'utf8').split('\n').filter((l) => /Assertion|GPU process|gpu_process|context lost|CONTEXT_LOST|exit_code|Abort/i.test(l)).slice(-12)) console.log('CHROME', line.slice(0, 300)); };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let target;
for (let i = 0; i < 150 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
const socket = new WebSocket(target.webSocketDebuggerUrl); await new Promise((done) => { socket.onopen = done; });
let id = 0; const waiting = new Map(), errors = new Set();
socket.onmessage = (event) => { const m = JSON.parse(event.data); if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.add(m.params.exceptionDetails.exception?.description?.slice(0, 300)); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.add(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)); };
const send = (method, params = {}) => new Promise((done) => { const n = ++id; waiting.set(n, done); socket.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expression) => { const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (m.error || m.result?.exceptionDetails) throw new Error(JSON.stringify(m.error ?? m.result.exceptionDetails).slice(0, 500)); return m.result.result.value; };
await send('Page.enable'); await send('Runtime.enable'); await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }); await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: scale, mobile: false });

const watch = `window.__pops = (() => {
  const canvas = document.querySelector('#game'), w = 640, h = 360, t = 20, cols = w / t, rows = h / t, small = new OffscreenCanvas(w, h), ctx = small.getContext('2d', { willReadFrequently: true });
  const ring = Array.from({ length: 4 }, () => new OffscreenCanvas(canvas.width, canvas.height)), found = [];
  let n = 0, last = null, d1 = null, d2 = null, total = 0, fresh = null, light = 0, moved = 0;
  const text = async (c) => { const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.86 }), bytes = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return btoa(s); };
  return {
    found,
    grab() {
      ring[n % 4].getContext('2d').drawImage(canvas, 0, 0);
      ctx.drawImage(canvas, 0, 0, w, h);
      fresh = ctx.getImageData(0, 0, w, h).data;
    },
    proof: () => ({ light: +(light / Math.max(1, n)).toFixed(1), moved: +(moved / Math.max(1, n)).toFixed(2) }),
    async take(frame) {
      const data = fresh, now = new Float32Array(w * h), d = new Float32Array(cols * rows);
      if (!data) return -1;
      for (let i = 0; i < now.length; i++) now[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
      if (last) for (let y = 0; y < rows * t; y++) for (let x = 0; x < w; x++) { const i = y * w + x; d[((y / t) | 0) * cols + ((x / t) | 0)] += Math.abs(now[i] - last[i]) / (t * t); }
      if (d1 && d2) {
        const tiles = []; let score = 0, upper = 0;
        for (let k = 0; k < d.length; k++) { const rise = d1[k] - 1.5 * Math.max(d2[k], d[k]); if (rise > 3) { tiles.push([k % cols, (k / cols) | 0, +rise.toFixed(1)]); score += rise; if (((k / cols) | 0) < 8) upper += rise; } }
        if (score > 6) { total += score; found.push({ frame: frame - 1, score: +score.toFixed(1), upper: +upper.toFixed(1), tiles: tiles.sort((a, b) => b[2] - a[2]).slice(0, 12), count: tiles.length, before: await text(ring[(n + 2) % 4]), after: await text(ring[(n + 3) % 4]) });
          if (found.length > 16) { const least = found.reduce((a, b) => (a.upper < b.upper ? a : b)); least.before = least.after = null; const keep = found.filter((f) => f.before).length; if (keep > 16) for (const f of [...found].filter((f) => f.before).sort((a, b) => a.upper - b.upper).slice(0, keep - 16)) f.before = f.after = null; } }
      }
      light += now.reduce((a, b) => a + b, 0) / now.length; moved += d.reduce((a, b) => a + b, 0) / d.length;
      d2 = d1; d1 = d; last = now; n++;
      return total;
    },
  };
})(); true`;

const spy = `(() => {
  const P = WebGL2RenderingContext.prototype, names = new Map(), L = window.__gl = { frames: [], now: null, on: false };
  for (const k of Object.getOwnPropertyNames(WebGL2RenderingContext).concat(Object.getOwnPropertyNames(P))) { const v = WebGL2RenderingContext[k]; if (typeof v === 'number' && v > 1000 && !names.has(v)) names.set(v, k); }
  let ids = 0; const known = new WeakMap(), idOf = (o) => { if (!known.has(o)) known.set(o, ++ids); return known.get(o); };
  const say = (a) => a === null ? 'null' : a === undefined ? '-' : typeof a === 'number' ? (names.get(a) ?? String(Math.round(a * 1000) / 1000)) : typeof a === 'string' ? a.slice(0, 40) : typeof a === 'boolean' ? String(a) : ArrayBuffer.isView(a) ? a.constructor.name + '[' + a.length + ']' : a instanceof ArrayBuffer ? 'AB[' + a.byteLength + ']' : a.constructor.name.replace('WebGL', '') + '#' + idOf(a);
  const quiet = /^(uniform|getUniform|getParameter|getExtension|vertexAttrib|enableVertex|disableVertex|activeTexture|getError|depthFunc|blend|colorMask|cullFace|frontFace|stencil|polygonOffset|getShader|getProgram|getAttrib|getActive|depthMask|enable$|disable$|lineWidth|sampleCoverage|useProgram|bindTexture|bindBuffer|bindVertexArray|isContextLost|getContextAttributes|scissor|viewport|pixelStorei|texParameter|clearColor|clearDepth|clearStencil|bindRenderbuffer)/;
  for (const k of Object.getOwnPropertyNames(P)) {
    let d = Object.getOwnPropertyDescriptor(P, k); if (typeof d.value !== 'function' || k === 'constructor') continue; const was = d.value;
    P[k] = function (...a) { if (L.now) { L.now.calls++; if (!quiet.test(k)) L.now.list.push(k + '(' + a.map(say).join(',') + ')'); } return was.apply(this, a); };
  }
  L.next = (i) => { L.now = { frame: i, calls: 0, list: [] }; L.frames.push(L.now); if (L.frames.length > 4) L.frames.shift(); };
})();`;
let script, hooked = false;
for (const shot of shots) {
  errors.clear();
  const last = Math.round(shot.seconds * FPS), storage = { 'rainline.quality': process.env.QUALITY ?? shot.quality ?? 'ultra', 'rainline.audio': JSON.stringify({ volume: 1, muted: false }), 'rainline.radio': 'off' };
  if (script) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: script });
  script = (await send('Page.addScriptToEvaluateOnNewDocument', { source: `${spy}\nfor (const [k, v] of Object.entries(${JSON.stringify(storage)})) localStorage.setItem(k, v);\n${inject.replace('SECONDS', String((last + 2) / FPS)).replace(/(animate\(1000 \/ FPS[^;]*\);) done\(\);/, (all, run) => { hooked = true; return run + ' window.__pops?.grab(); done();'; })}` })).result.identifier;
  if (!hooked) { console.log('POPS', shot.name, 'NOT MEASURED: the picture hook did not fit inject.js'); process.exit(1); }
  const began = Date.now();
  await send('Page.navigate', { url: `${base}?${shot.query}` });
  let ready = false;
  while (!ready && Date.now() - began < 420000) { await sleep(400); ready = await evaluate(`(() => { const F = window.__film; if (!F) return false; if (document.body?.dataset.scene !== 'shown') { F.seen = (F.seen ?? 0) + 1; return false; } F.wake(); F.blind = true; return !!F.audio && F.decoding === 0 && F.decoded > 20; })()`).catch(() => false); }
  if (!ready) { console.log(shot.name, 'did not load'); for (const e of errors) console.log('ERR', e); continue; }
  await sleep(2500);
  await evaluate(watch);
  await evaluate('window.__film.begin()');
  const loaded = Date.now(), warmUp = 60, from = Number(process.env.FROM ?? 205);
  for (let i = 0; i <= last; i++) try { if (i >= from) await evaluate(`window.__gl.next(${i})`); await evaluate(`(async () => { window.__film.blind = false; await window.__film.step([]); if (${i} >= ${warmUp}) await window.__pops.take(${i}); })()`); } catch (error) {
    why(`${shot.name} frame ${i}`);
    const frames = await evaluate('window.__gl.frames').catch((e) => { console.log('no list', String(e).slice(0, 200)); return []; });
    writeFileSync(join(out, 'calls.json'), JSON.stringify(frames));
    const kinds = (f) => { const m = new Map(); for (const c of f.list) { const k = c.split('(')[0]; m.set(k, (m.get(k) ?? 0) + 1); } return [...m].map(([k, n]) => `${k} ${n}`).join(', '); };
    for (const f of frames) console.log('FRAME', f.frame, 'calls', f.calls, kinds(f));
    process.exit(0);
  }
  console.log('PROOF', shot.name, JSON.stringify(await evaluate('window.__pops.proof()')));
  const found = await evaluate('window.__pops.found'), sum = found.reduce((all, f) => all + f.score, 0);
  console.log('POPS', shot.name, `frames ${last + 1}, seconds per frame ${((Date.now() - loaded) / 1000 / (last + 1)).toFixed(3)}, jumps ${found.length}, over 20: ${found.filter((f) => f.score > 20).length}, over 60: ${found.filter((f) => f.score > 60).length}, sum ${sum.toFixed(0)}, background sum ${found.reduce((all, f) => all + f.upper, 0).toFixed(0)}, background over 10: ${found.filter((f) => f.upper > 10).length}, over 30: ${found.filter((f) => f.upper > 30).length}, over 100: ${found.filter((f) => f.upper > 100).length}`);
  for (const f of found.filter((f) => f.before).sort((a, b) => b.upper - a.upper)) {
    const name = `${shot.name}-${String(f.frame).padStart(5, '0')}`;
    writeFileSync(join(out, `${name}-a.jpg`), Buffer.from(f.before, 'base64')); writeFileSync(join(out, `${name}-b.jpg`), Buffer.from(f.after, 'base64'));
    console.log('JUMP', name, 'background', f.upper, 'score', f.score, 'tiles', f.count, JSON.stringify(f.tiles.slice(0, 6)));
  }
  for (const e of [...errors].slice(0, 6)) console.log('ERR', e);
}
process.exit(0);
