import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { STATION } from '../../../sim/mirage/course.ts';
import { HUMP_DONE, HUMP_WAVE, humpFull, humpPhase, humpRise, humpSeconds, humpShare, humpSurge, humpSwing } from '../../../sim/mirage/hump.ts';
import { sampleAt } from '../../../sim/track.ts';
import type { FarVoice } from '../../audio/far-voices.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { castSkin, forkClock } from './deck-skin.ts';
import { planHumpDust } from './hump-dust.ts';
import { planHump } from './hump-plan.ts';
import type { Landmark, LandmarkSite, LandmarkView } from './landmarks.ts';
import type { LiftStep } from './lifting.ts';
import { showDust } from './rise-dust.ts';
import { rackSkin } from './swell-skin.ts';

export const HUMP_SHOW = {
  voice: { sound: 'far-rise', loud: 1, rate: 1.1, near: 55, reach: 420 },
  heard: 66,
  shake: { holds: 2.4, grows: 0.85, over: 0.9 },
  tilt: { probe: 1.4, follows: 0.76 },
  lean: { most: 0.055, turns: 2.4 },
  waits: { sunk: 0.05, until: 0.16 },
  walls: [0.3, 0.9],
  settles: 5,
} as const;

interface Rising extends FarVoice {
  takes: number;
}

export function humpPose(station: number, seconds: number, into: LiftStep): void {
  const { waits, walls, tilt: { probe, follows }, lean } = HUMP_SHOW, phase = humpPhase(station, seconds), share = humpShare(phase);
  into.share = share;
  into.swing = humpSurge(station) * humpSwing(phase) - waits.sunk * (1 - smoothstep(0, waits.until, phase));
  into.out = smoothstep(walls[0], walls[1], phase);
  into.tilt = follows * (humpRise(station + probe, seconds) - humpRise(station - probe, seconds) - share * (humpFull(station + probe) - humpFull(station - probe))) / (probe * 2);
  into.lean = lean.most * Math.sin(station * lean.turns) * humpSwing(phase);
}

export function buildHump({ track, shared }: Pick<LandmarkSite, 'track' | 'shared'>): Landmark {
  const group = new THREE.Group(), { blocks, parts, paint } = planHump(track, { cast: castSkin(shared, forkClock(shared), 'fork-wall'), steel: rackSkin(shared) }, STATION.shoreFrom - track.length);
  const dust = showDust('hump', planHumpDust(track), shared), { x, z } = sampleAt(track, Math.round(HUMP_SHOW.heard / track.spacing)), slabs = new THREE.Group();
  const voice: Rising = { ...HUMP_SHOW.voice, place: new THREE.Vector3(x, track.relief?.height(HUMP_SHOW.heard, 0, 0) ?? 0, z), takes: 0 };
  for (const { mesh } of parts) {
    if (mesh.castShadow) {
      mesh.layers.set(UNREFLECTED_LAYER);
      mesh.layers.enable(WATER_LAYER);
    }
    slabs.add(mesh);
  }
  const { shake } = HUMP_SHOW;
  let moving = false, shaken = 0;
  slabs.visible = false;
  group.name = 'hump';
  group.add(slabs, dust.group);
  return {
    group, overlays: [...(paint ? [paint] : []), dust.group], voices: [voice],
    get jolt() { return shaken; },
    update({ dt, night }: LandmarkView) {
      const seconds = humpSeconds(), stands = seconds > HUMP_WAVE.wakes, moves = stands && seconds < HUMP_DONE;
      slabs.visible = stands;
      if (stands) for (const { lifting } of parts) lifting.update((block, into) => humpPose(blocks[block]?.middle ?? 0, seconds, into));
      dust.update(stands && seconds < HUMP_DONE + HUMP_SHOW.settles ? seconds - HUMP_WAVE.wakes : null, night);
      if (moves && !moving) voice.takes += 1;
      moving = moves;
      shaken = moves ? (shake.holds + shake.grows * (1 - smoothstep(0, shake.over, seconds - HUMP_WAVE.wakes))) * dt : 0;
    },
  };
}
