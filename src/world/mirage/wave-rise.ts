import * as THREE from 'three';
import { frontPhase, type Wave } from '../../../sim/mirage/world.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { buildDeckLamps, type DeckLamp } from './deck-lamps.ts';
import type { DeckClock } from './deck-skin.ts';
import type { MirageUniforms } from './finish.ts';
import { goneShare, HEAVE, lateBy, leadStation } from './heave.ts';
import { buildHeaving, type HeavingLayer, type HeavingSpec } from './heaving.ts';
import type { Landmark, LandmarkView } from './landmarks.ts';
import { POUR, pourSkin } from './pour.ts';

export interface Follower {
  readonly share: number;
  readonly layers: readonly HeavingLayer[];
}

export interface WaveRise {
  readonly shared: MirageUniforms;
  readonly clock: DeckClock;
  readonly wave: Wave;
  readonly stations: readonly number[];
  readonly specs: readonly HeavingSpec[];
  readonly layers: readonly HeavingLayer[];
  readonly arm?: { readonly from: number; readonly wave: Wave };
  readonly followers?: readonly Follower[];
  readonly lamps?: readonly DeckLamp[];
  readonly pours?: Pours;
}

export interface Pours {
  readonly parts: readonly (THREE.BufferGeometry | null)[];
  readonly shown: () => boolean;
}

export function solidly(mesh: THREE.Mesh): void {
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.layers.enable(WATER_LAYER);
}

export function highUp(mesh: THREE.Mesh): void {
  mesh.receiveShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
}

export function flatly(mesh: THREE.Mesh): void {
  highUp(mesh);
  mesh.layers.enable(WATER_LAYER);
}

export function glowing(mesh: THREE.Mesh): void {
  mesh.layers.set(UNREFLECTED_LAYER);
  mesh.layers.enable(WATER_LAYER);
}

export function raiseWave({ shared, clock, wave, stations, specs, layers, arm, followers = [], lamps = [], pours }: WaveRise): Landmark & { readonly follow: (view: LandmarkView) => void } {
  const group = new THREE.Group(), deck = buildHeaving(specs, layers), rises = [deck, ...followers.map(({ share, layers: own }) => buildHeaving(specs.map((spec) => ({ ...spec, drop: spec.drop * share, ...(spec.arm && { arm: { ...spec.arm, carries: share } }) })), own))], glow = lamps.length > 0 ? buildDeckLamps(lamps, clock) : null;
  const water = pours ? pourSkin(shared, 'pour') : null, falls = pours && water ? buildHeaving(specs, [{ name: 'pour', material: water.material, parts: pours.parts, dress: glowing, lasts: POUR.lasts }]) : null;
  if (falls) rises.push(falls);
  for (const rise of rises) group.add(rise.group);
  if (glow) group.add(glow.points);
  const follow = ({ station, route, night }: LandmarkView): void => {
    const ahead = route?.split ?? 0, sunk = HEAVE.goes.drop * goneShare(wave, station), phaseOf = (i: number): number => {
      const at = stations[i] ?? 0;
      if (arm && i >= arm.from) return frontPhase(arm.wave, station, ahead, arm.wave.from);
      return frontPhase(wave, station, ahead, at, lateBy(wave, at));
    };
    clock.uStation.value = leadStation(wave, station, ahead);
    for (const rise of rises) {
      rise.update(phaseOf, station + ahead);
      rise.group.position.y = -sunk;
    }
    if (falls) falls.group.visible = pours?.shown() ?? false;
    water?.update(station + ahead, night);
    glow?.update(night, shared.uTime.value, shared.uTall.value);
    glow?.carry(deck.carry);
  };
  return { group, overlays: [...(glow ? [glow.points] : []), ...(falls ? [falls.group] : [])], update: follow, follow };
}
