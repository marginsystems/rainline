import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import type { FarVoice } from '../../audio/far-voices.ts';
import type { Stage } from '../../render/stage.ts';
import type { Route } from '../../road-route.ts';
import { buildAqueduct } from './aqueduct.ts';
import { buildGate } from './arrivo.ts';
import { buildBalloons } from './balloons.ts';
import { buildCountdown } from './countdown.ts';
import { buildFestaFireworks } from './festa-fireworks.ts';
import { buildLaunchSigns } from './festa-signs.ts';
import type { MirageUniforms } from './finish.ts';
import { buildFleet } from './fleet.ts';
import { buildFork } from './fork.ts';
import { buildGulls } from './gulls.ts';
import { buildHelicopter } from './helicopter.ts';
import { buildHump } from './hump.ts';
import { launchDay } from './launch-site.ts';
import { buildLeafDrift } from './leaf-drift.ts';
import { buildNightMarks } from './night-marks.ts';
import { buildPort } from './port.ts';
import { buildRiseDust } from './rise-dust.ts';
import { buildRumble } from './rumble.ts';
import { buildSeaMarks } from './sea-marks.ts';
import { buildSkyRamp } from './sky-ramp.ts';
import { buildSlipway } from './slipway.ts';
import { buildSwell } from './swell.ts';
import { buildTrackingStation } from './tracking-station.ts';

export interface LandmarkView {
  readonly dt: number;
  readonly lap: number;
  readonly station: number;
  readonly speed: number;
  readonly night: number;
  readonly dusk: number;
  readonly shelter: number;
  readonly eye: THREE.Vector3;
  readonly car: THREE.Vector3;
  readonly yaw: number;
  readonly route?: Route | undefined;
}

export interface Landmark {
  readonly group: THREE.Group;
  readonly overlays?: readonly THREE.Object3D[];
  readonly voices?: readonly FarVoice[];
  readonly jolt?: number;
  update(view: LandmarkView): void;
}

export interface LandmarkSite {
  readonly track: Track;
  readonly shared: MirageUniforms;
  readonly stage: Stage;
}

export type LandmarkMaker = (site: LandmarkSite) => Landmark;

export interface Landmarks {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Object3D[];
  readonly voices: readonly FarVoice[];
  readonly jolt: number;
  update(view: LandmarkView): void;
}

export const LANDMARKS: readonly LandmarkMaker[] = [
  buildCountdown,
  buildAqueduct,
  buildHump,
  buildLaunchSigns,
  buildGate,
  launchDay,
  buildHelicopter,
  buildTrackingStation,
  buildNightMarks,
  buildPort,
  buildFleet,
  buildSeaMarks,
  buildRumble,
  buildRiseDust,
  buildFork,
  buildSkyRamp,
  buildSlipway,
  buildSwell,
  buildBalloons,
  buildGulls,
  buildFestaFireworks,
  buildLeafDrift,
];

export function buildLandmarks(site: LandmarkSite, makers: readonly LandmarkMaker[] = LANDMARKS): Landmarks {
  const group = new THREE.Group(), built = makers.map((make) => make(site));
  for (const landmark of built) group.add(landmark.group);
  return {
    group,
    overlays: built.flatMap(({ overlays = [] }) => overlays),
    voices: built.flatMap(({ voices = [] }) => voices),
    get jolt() { return built.reduce((most, { jolt = 0 }) => Math.max(most, jolt), 0); },
    update(view) {
      for (const landmark of built) landmark.update(view);
    },
  };
}
