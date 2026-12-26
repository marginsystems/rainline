import { pathToFileURL } from 'node:url';
const root = process.env.ROOT, load = (p) => import(pathToFileURL(`${root}/${p}`).href);
const { OpeningShot } = await load('src/camera/opening-shot.ts'), { humpRise, humpBegins, HUMP, HUMP_DONE, HUMP_WAVE } = await load('sim/mirage/hump.ts'), { humpBlocks } = await load('src/world/mirage/hump-plan.ts'), { humpPose } = await load('src/world/mirage/hump.ts');
const THREE = await import('three');
const pose = () => ({ position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 0 });
const chase = { position: new THREE.Vector3(0, 1.72, -4.55), target: new THREE.Vector3(0, 0.88 + 0.28, 3.4), fov: 54 };
const grid = -13; // player's station
for (const angle of [2.51, 0.4]) {
  const shot = new OpeningShot(), from = { position: new THREE.Vector3(Math.sin(angle) * 7.4, 1.55, Math.cos(angle) * 7.4), target: new THREE.Vector3(0, 0.68, 0), fov: 40 }, out = pose();
  shot.play(from); let t = 0, peak = 0, was = null;
  console.log('orbit angle', angle, 'done', HUMP_DONE.toFixed(2));
  while (t < 4.4) {
    if (shot.active) shot.step(chase, 0, 0, 0, 1 / 60, out); else { out.position.copy(chase.position); out.target.copy(chase.target); out.fov = chase.fov; }
    t += 1 / 60;
    if (was) peak = Math.max(peak, was.distanceTo(out.position) * 60); was = out.position.clone();
    if (Math.abs(t * 10 - Math.round(t * 10)) > 0.02 || Math.round(t * 10) % 2) continue;
    const cam = new THREE.PerspectiveCamera(out.fov, 16 / 9, 0.1, 5000); cam.position.copy(out.position); cam.lookAt(out.target); cam.updateMatrixWorld();
    const at = (s, h) => { const v = new THREE.Vector3(0, h, s - grid).project(cam); return Math.round((1 - v.y) * 50); };
    let top = [0, 100]; for (let s = 28; s < 120; s += 2) { const y = at(s, humpRise(s, t)); if (y < top[1]) top = [s, y]; }
    const base = at(28, 0), car = at(grid, 1.17);
    console.log(t.toFixed(1), 'cam', out.position.toArray().map((v) => v.toFixed(1)).join(' '), 'fov', out.fov.toFixed(0), '| wave top', top[1] + '% at', top[0], 'm', humpRise(top[0], t).toFixed(1), 'm high | foot', base + '% roof of our car', car + '%');
  }
  console.log('fastest camera', peak.toFixed(1), 'm/s');
}
let steep = 0, step = 0, high = 0; const a = { share: 0, swing: 0, out: 0, tilt: 0 }, b = { ...a }, blocks = humpBlocks();
for (let t = HUMP_WAVE.wakes; t < HUMP_DONE; t += 0.05) for (let i = 0; i + 1 < blocks.length; i++) {
  const l = blocks[i], r = blocks[i + 1]; humpPose(l.middle, t, a); humpPose(r.middle, t, b);
  const mid = (l.to), yl = humpRise(l.middle, t) + a.tilt * 2.19, yr = humpRise(r.middle, t) - b.tilt * 2.19;
  steep = Math.max(steep, Math.abs(a.tilt)); step = Math.max(step, Math.abs(yr - yl)); high = Math.max(high, humpRise(l.middle, t));
}
console.log('steepest tilt', steep.toFixed(2), 'highest step between slabs', step.toFixed(2), 'highest', high.toFixed(1));
