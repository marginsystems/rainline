import * as THREE from 'three';
import { clamp, damp } from '../../sim/math.ts';
import { drawnOutside } from '../world/cabin/dry.ts';
import { buildThreads, CONTRAIL } from './contrail.ts';
import { craftUniforms } from './craft-light.ts';
import { createCraftTrail, TRAIL, type CraftBody } from './craft-trail.ts';
import { buildJets, JET } from './jet-flame.ts';
import { seaTextures, type SeaTextures } from './sea-textures.ts';
import { buildRings } from './splash-ring.ts';
import { buildSprays, SPRAY_LASTS } from './spray.ts';
import { THROW } from './spray-shape.ts';
import { buildSheets } from './spray-sheet.ts';
import { buildWakes } from './wake.ts';

export type { CraftBody } from './craft-trail.ts';

export const CRAFT_FX = {
  name: 'craft-fx',
  lasts: { wake: 9, ring: TRAIL.burst.lasts, spray: SPRAY_LASTS.run, burst: SPRAY_LASTS.burst, crown: THROW.crown.lasts + THROW.crown.over, vapour: CONTRAIL.tips.lasts, track: CONTRAIL.tracks.lasts },
  eye: { jump: 9, rate: 26 },
  backwards: 0.5,
} as const;

export interface CraftFrame {
  readonly dt: number;
  readonly seconds: number;
  readonly daylight: number;
  readonly eye: THREE.Vector3;
  readonly view?: string | undefined;
  readonly share?: number | undefined;
}

export interface CraftFx {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Mesh[];
  update(bodies: readonly (CraftBody | null | undefined)[], frame: CraftFrame): void;
  clear(): void;
}

export function createCraftFx(textures: SeaTextures = seaTextures()): CraftFx {
  const trail = createCraftTrail(), uniforms = craftUniforms(trail, textures), group = new THREE.Group(), { lasts, eye: gaze } = CRAFT_FX;
  const wakes = buildWakes(uniforms), rings = buildRings(uniforms), sprays = buildSprays(uniforms), sheets = buildSheets(uniforms), jets = buildJets(uniforms), { tips, tracks } = buildThreads(uniforms);
  const overlays = [...wakes, ...rings, ...sheets.running, ...sheets.crowns, ...sprays.running.flat(), ...sprays.bursts.flat(), ...jets, ...tips, ...tracks], last = new THREE.Vector3(), moved = new THREE.Vector3();
  const full = new Map([...sprays.running, ...sprays.bursts].flat().flatMap(({ geometry }) => (geometry instanceof THREE.InstancedBufferGeometry ? [[geometry, geometry.instanceCount] as const] : [])));
  let clock = 0, seconds = 0, seen = false, asked = false, thinned = 1;
  group.name = CRAFT_FX.name;
  group.visible = false;
  group.add(...overlays);
  for (const { material } of overlays) drawnOutside(material);

  const show = (mesh: THREE.Mesh | undefined, shown: boolean): void => { if (mesh) mesh.visible = shown; };
  const clear = (): void => {
    for (let body = 0; body < TRAIL.bodies; body++) trail.clear(body);
    group.visible = false;
  };

  function thin(share: number): void {
    if (share === thinned) return;
    thinned = share;
    for (const [geometry, count] of full) geometry.instanceCount = Math.round(count * clamp(share, 0, 1));
  }

  function watch(eye: THREE.Vector3, dt: number): void {
    const speed = uniforms.uEyeSpeed.value;
    if (dt > 0 && seen) {
      moved.subVectors(eye, last);
      if (moved.length() > gaze.jump) speed.set(0, 0, 0);
      else speed.set(damp(speed.x, moved.x / dt, gaze.rate, dt), damp(speed.y, moved.y / dt, gaze.rate, dt), damp(speed.z, moved.z / dt, gaze.rate, dt));
    }
    if (dt > 0 || !seen) last.copy(eye);
    seen = true;
  }

  return {
    group, overlays, clear,
    update(bodies, frame) {
      if (!asked) {
        asked = true;
        textures.load().catch((error: unknown) => console.warn('The sea keeps its spray and foam to itself.', error));
      }
      if (frame.seconds < seconds - CRAFT_FX.backwards) clear();
      seconds = frame.seconds;
      thin(frame.share ?? 1);
      clock = group.visible ? clock + frame.dt : 0;
      let alive = false;
      for (let body = 0; body < TRAIL.bodies; body++) {
        trail.record(body, bodies[body], clock, frame.dt);
        alive ||= (trail.states[body]?.count ?? 0) > 0;
      }
      watch(frame.eye, frame.dt);
      group.visible = alive;
      if (!alive) return;
      uniforms.uClock.value = clock;
      uniforms.uDaylight.value = frame.daylight;
      for (let body = 0; body < TRAIL.bodies; body++) {
        const state = trail.states[body], burst = trail.bursts[body];
        if (!state || !burst) continue;
        const live = state.count > 0, hit = clock - burst.w;
        show(wakes[body], live && clock - state.wakeAt < lasts.wake);
        show(rings[body], live && hit < lasts.ring);
        show(sheets.running[body], live && clock - state.wakeAt < lasts.spray);
        show(sheets.crowns[body], live && hit < lasts.crown);
        for (const mesh of sprays.running[body] ?? []) mesh.visible = live && clock - state.sprayAt < lasts.spray;
        for (const mesh of sprays.bursts[body] ?? []) mesh.visible = live && hit < lasts.burst;
        show(jets[body], live && state.quiet === 0 && state.flame > JET.least);
        show(tips[body], live && clock - state.vapourAt < lasts.vapour);
        show(tracks[body], live && clock - state.trackAt < lasts.track);
      }
    },
  };
}
