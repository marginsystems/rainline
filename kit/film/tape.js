(() => {
  const F = window.__film, P = WebGL2RenderingContext.prototype, sources = new WeakMap(), parts = new WeakMap(), ids = new WeakMap(), SKIP = /^(get|is|check|create|delete|fenceSync|clientWaitSync|waitSync|finish|flush|readPixels)/, DRAW = /^(multiDraw|draw(Arrays|Elements|RangeElements))/;
  const real = Performance.prototype.now.bind(performance), copy = (a) => (ArrayBuffer.isView(a) && !(a instanceof DataView) ? a.slice() : Array.isArray(a) ? [...a] : a);
  let on = false, gl = null; F.tape = [];
  const wrap = (owner, key) => {
    const was = owner[key];
    const next = function (...a) { if (on && !SKIP.test(key)) { gl ??= this instanceof WebGL2RenderingContext ? this : gl; F.tape.push([was, this, key, a.map(copy)]); } return was.apply(this, a); };
    Object.defineProperty(owner, key, { value: next, configurable: true, writable: true });
  };
  for (const key of Object.getOwnPropertyNames(P)) { const d = Object.getOwnPropertyDescriptor(P, key); if (typeof d.value === 'function' && key !== 'constructor') wrap(P, key); }
  const source = P.shaderSource, attach = P.attachShader, extension = P.getExtension;
  P.shaderSource = function (shader, text) { sources.set(shader, text); return source.call(this, shader, text); };
  P.attachShader = function (program, shader) { parts.set(program, [...(parts.get(program) ?? []), sources.get(shader) ?? '']); return attach.call(this, program, shader); };
  const seen = new WeakSet();
  P.getExtension = function (name) { const e = extension.call(this, name); if (e && name === 'WEBGL_multi_draw' && !seen.has(e)) { seen.add(e); for (const key of ['multiDrawArraysWEBGL', 'multiDrawElementsWEBGL', 'multiDrawArraysInstancedWEBGL', 'multiDrawElementsInstancedWEBGL']) if (e[key]) wrap(e, key); } return e; };
  F.tapeOn = () => { F.tape = []; on = true; };
  F.tapeOff = () => { on = false; };
  const names = (program) => { const text = (parts.get(program) ?? []).join('\n'); return { type: /SHADER_TYPE (\S+)/.exec(text)?.[1] ?? '', name: /SHADER_NAME ([^\n]*)/.exec(text)?.[1] ?? '', uniforms: [...new Set([...text.matchAll(/uniform\s+(?:(?:low|medium|high)p\s+)?\w+\s+([^;]+);/g)].flatMap((m) => m[1].split(',').map((s) => s.trim().replace(/\[.*$/, ''))))] }; };
  let where = [];
  F.groups = () => {
    const programs = new Map(), draws = [];
    let program = null, view = '', target = null, next = 0;
    F.tape.forEach(([, , key, a], i) => {
      if (key === 'useProgram') program = a[0];
      else if (key === 'viewport') view = `${a[2]}x${a[3]}`;
      else if (key === 'bindFramebuffer' && a[0] !== 0x8ca8) target = a[1];
      else if (DRAW.test(key)) {
        if (program && !programs.has(program)) programs.set(program, names(program));
        if (target && !ids.has(target)) ids.set(target, ++next);
        const count = key === 'drawElementsInstanced' ? a[1] * a[4] : key === 'drawArraysInstanced' ? a[2] * a[3] : key === 'drawElements' ? a[1] : key === 'drawArrays' ? a[2] : key === 'drawRangeElements' ? a[3] : key === 'multiDrawElementsWEBGL' ? [...a[1]].reduce((s, n) => s + n, 0) : 0;
        draws.push({ i, program, pass: `${target ? `target ${ids.get(target)}` : 'screen'} ${view}`, triangles: count / 3 });
      }
    });
    const often = new Map(); for (const { uniforms } of programs.values()) for (const u of uniforms) often.set(u, (often.get(u) ?? 0) + 1);
    const label = (p) => { const { type, name, uniforms } = programs.get(p) ?? { type: '?', name: '', uniforms: [] }, own = uniforms.filter((u) => often.get(u) < programs.size * 0.3).sort((a, b) => often.get(a) - often.get(b)).slice(0, 7); return `${type} ${name} [${own.join(' ')}]`; };
    const groups = new Map(); where = [];
    for (const { i, program: p, pass, triangles } of draws) for (const key of [`PASS ${pass}`, label(p)]) {
      if (!groups.has(key)) groups.set(key, { key, draws: 0, triangles: 0 });
      const g = groups.get(key); g.draws++; g.triangles += triangles; (where[i] ??= new Set()).add(key);
    }
    return [...groups.values()];
  };
  const pixel = new Uint8Array(4);
  F.replay = (skip) => {
    const from = real();
    for (let i = 0; i < F.tape.length; i++) { if (skip && where[i]?.has(skip)) continue; const [fn, self, , a] = F.tape[i]; try { fn.apply(self, a); } catch {} }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    return real() - from;
  };
  F.measure = (list) => list.map((key) => F.replay(key));
})();
