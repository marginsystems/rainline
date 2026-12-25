(() => {
  const RATE = 48000, FPS = 60;
  const F = window.__film = { on: false, now: 1000, queue: [], timers: [], frame: 0, decoding: 0, decoded: 0, seconds: SECONDS, seed: 7 };
  const realRaf = window.requestAnimationFrame.bind(window), realTimeout = window.setTimeout.bind(window), realClear = window.clearTimeout.bind(window);
  performance.now = () => F.now;
  let handle = 1;
  window.requestAnimationFrame = (cb) => { F.queue.push([handle, cb]); return handle++; };
  window.cancelAnimationFrame = (id) => { F.queue = F.queue.filter((q) => q[0] !== id); };
  const run = () => { const q = F.queue; F.queue = []; for (const [, cb] of q) { try { cb(F.now); } catch (e) { console.error(e); } } };
  window.setTimeout = (fn, ms = 0, ...args) => { if (!F.on || typeof fn !== 'function') return realTimeout(fn, ms, ...args); const id = 1e9 + handle++; F.timers.push({ id, at: F.now + ms, fn: () => fn(...args) }); return id; };
  window.clearTimeout = (id) => { if (id >= 1e9) F.timers = F.timers.filter((t) => t.id !== id); else realClear(id); };
  const pump = () => { if (F.on) return; F.now += 0.01; run(); realRaf(pump); };
  realRaf(pump);
  const Off = window.OfflineAudioContext, resume = Off.prototype.resume, suspend = Off.prototype.suspend, decode = window.BaseAudioContext.prototype.decodeAudioData;
  window.AudioContext = function () {
    const off = new Off(2, Math.ceil(F.seconds * RATE), RATE);
    off.createMediaElementSource = () => off.createGain();
    off.resume = async () => {}; off.suspend = async () => {}; off.close = async () => {};
    off.decodeAudioData = async (data) => { F.decoding++; try { return await decode.call(off, data); } finally { F.decoding--; F.decoded++; } };
    F.audio = off; return off;
  };
  F.count = { draws: 0, corners: 0, switches: 0, programs: new Set(), built: 0 };
  for (const [key, corners] of [['drawElements', (a) => a[1]], ['drawArrays', (a) => a[2]], ['drawElementsInstanced', (a) => a[1] * a[4]], ['drawArraysInstanced', (a) => a[2] * a[3]]]) { const was = WebGL2RenderingContext.prototype[key]; WebGL2RenderingContext.prototype[key] = function (...a) { if (!F.blind) { F.count.draws++; F.count.corners += corners(a); F.count.programs.add(F.program); } return was.apply(this, a); }; }
  { const was = WebGL2RenderingContext.prototype.useProgram; WebGL2RenderingContext.prototype.useProgram = function (p) { F.program = p; F.count.switches++; return was.call(this, p); }; const link = WebGL2RenderingContext.prototype.linkProgram; WebGL2RenderingContext.prototype.linkProgram = function (p) { F.count.built++; return link.call(this, p); }; }
  for (const key of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'blitFramebuffer']) { const was = WebGL2RenderingContext.prototype[key]; WebGL2RenderingContext.prototype[key] = function (...a) { if (!F.blind) return was.apply(this, a); }; }
  F.wake = () => { if (!F.audio) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F13', key: 'F13' })); };
  F.begin = async () => {
    let s = F.seed; Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    F.on = true;
    if (F.audio) { const p = suspend.call(F.audio, 0); F.rendered = F.audio.startRendering(); await p; }
    return true;
  };
  const known = new WeakMap();
  const animate = (ms) => {
    for (const a of document.getAnimations()) {
      if (!known.has(a)) { known.set(a, 0); a.pause(); a.currentTime = 0; continue; }
      const t = known.get(a) + ms, end = a.effect?.getComputedTiming().endTime ?? Infinity; known.set(a, t);
      if (t >= end) { try { a.finish(); } catch { a.currentTime = end; } } else a.currentTime = t;
    }
  };
  const canvas = () => document.querySelector('#game');
  F.send = ([kind, a, b]) => {
    if (kind === 'down' || kind === 'up') window.dispatchEvent(new KeyboardEvent(kind === 'down' ? 'keydown' : 'keyup', { code: a, key: a, bubbles: true }));
    else if (kind === 'tap') { window.dispatchEvent(new KeyboardEvent('keydown', { code: a, key: a })); F.lift = a; }
    else if (kind === 'look') canvas().dispatchEvent(new MouseEvent('mousemove', { movementX: a, movementY: b, bubbles: true }));
    else if (kind === 'css') { const el = document.createElement('style'); el.textContent = a; document.head.append(el); }
  };
  F.step = async (events, rate = 1) => {
    if (F.lift) { window.dispatchEvent(new KeyboardEvent('keyup', { code: F.lift, key: F.lift })); F.lift = null; }
    for (const e of events) F.send(e);
    F.now += 1000 / FPS * rate; F.frame++; F.count.draws = F.count.corners = F.count.switches = 0; F.count.programs.clear();
    const due = F.timers.filter((t) => t.at <= F.now); F.timers = F.timers.filter((t) => t.at > F.now); for (const t of due.sort((x, y) => x.at - y.at)) t.fn();
    await new Promise((done) => realRaf(() => { run(); animate(1000 / FPS * rate); done(); }));
    if (F.audio && F.rendered) {
      const next = F.frame / FPS;
      if (next < F.seconds - 0.02) { const p = suspend.call(F.audio, next); await resume.call(F.audio); await p; }
    }
    return F.frame;
  };
  F.finish = async () => {
    if (!F.rendered) return '';
    await resume.call(F.audio); const buffer = await F.rendered, l = buffer.getChannelData(0), r = buffer.getChannelData(1), n = l.length, bytes = new Uint8Array(n * 8), view = new DataView(bytes.buffer);
    for (let i = 0; i < n; i++) { view.setFloat32(i * 8, l[i], true); view.setFloat32(i * 8 + 4, r[i], true); }
    F.bytes = bytes; return bytes.length;
  };
  F.part = (from, size) => { let s = ''; const b = F.bytes.subarray(from, from + size); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
})();
