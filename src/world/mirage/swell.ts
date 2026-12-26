import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { SWELL, SWELL_WAVE, swellPhase } from '../../../sim/mirage/swell.ts';
import { sampleAt } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import type { FarVoice } from '../../audio/far-voices.ts';
import type { Landmark, LandmarkSite, LandmarkView } from './landmarks.ts';
import { createDustClock, showDust } from './rise-dust.ts';
import { planSwellDust, SWELL_TAKES } from './swell-dust.ts';
import { planSwell, SWELL_DECK } from './swell-plan.ts';
import { boardSkin, rackSkin, slabSkin } from './swell-skin.ts';

export const SWELL_SHOW = {
  seenFrom: 1700,
  voice: { sound: 'far-rise', loud: 0.8, rate: 1.22, near: 60, reach: 420 },
  heard: 2360,
} as const;

interface Rising extends FarVoice {
  takes: number;
}

const { from, rate, trigger, flipMetres } = SWELL_WAVE;
export const swellGone = (station: number, ahead: number): number => (station < SWELL.stands ? 1 : clamp((station + ahead - trigger) * rate / (SWELL.to - from + flipMetres), 0, 1));

export function buildSwell({ track, shared }: Pick<LandmarkSite, 'track' | 'shared'>): Landmark {
  const group = new THREE.Group(), { sections, layers } = planSwell(track), middles = sections.map(({ from: start, to }) => (start + to) / 2), dust = showDust('swell', planSwellDust(track), shared), clock = createDustClock(SWELL_TAKES);
  const { x, z } = sampleAt(track, Math.round(SWELL_SHOW.heard / track.spacing)), voice: Rising = { ...SWELL_SHOW.voice, place: new THREE.Vector3(x, track.relief?.height(SWELL_SHOW.heard, 0, 0) ?? 0, z), takes: 0 };
  const meshes = [['slab', slabSkin(shared)], ['steel', rackSkin(shared)], ['board', boardSkin(shared)]] as const, panels = new THREE.Group();
  for (const [layer, material] of meshes) {
    const mesh = new THREE.Mesh(layers[layer].geometry, material);
    mesh.name = `swell-${layer}`;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    panels.add(mesh);
  }
  let rising = false;
  group.add(panels, dust.group);
  return {
    group, overlays: [dust.group], voices: [voice],
    update({ dt, station, route, night }: LandmarkView) {
      const ahead = route?.ahead ?? 0, gone = swellGone(station, ahead), now = gone > 0 && gone < 1;
      panels.visible = station < SWELL.stands || station > SWELL_SHOW.seenFrom;
      if (panels.visible) for (const layer of Object.values(layers)) layer.update((section, strip) => swellPhase(station, ahead, middles[section] ?? 0, strip * SWELL_DECK.later));
      dust.update(clock(gone, dt), night);
      if (now && !rising) voice.takes += 1;
      rising = now;
    },
  };
}
