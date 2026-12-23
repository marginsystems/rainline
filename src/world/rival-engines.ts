import { gearFor, rpmFor } from '../../sim/coastline/drive.ts';
import { clamp, damp, lerp } from '../../sim/math.ts';
import type { Rival } from '../../sim/mirage/rivals.ts';
import type { RivalVoice } from './rival-voices.ts';

export const RIVAL_ENGINE = {
  loud: [0.08, 0.34],
  quietRevs: 0.55,
  rate: [0.52, 1.16],
  share: { gas: 1, brake: 0.25, slide: 0.5 },
  crawl: 2,
  revs: { up: 10, down: 15 },
  load: 9,
  drown: 7,
  wheelspin: 0.94,
  tail: 2,
  height: 0.5,
} as const;

export interface RivalEngine {
  run(rival: Pick<Rival, 'body' | 'height' | 'braking' | 'loose' | 'sunk'>, voice: RivalVoice, dt: number): void;
  stop(voice: RivalVoice): void;
}

export function createRivalEngine(): RivalEngine {
  let gear = 0, revs = 0, load = 0, air = 0;
  return {
    run({ body, height, braking, loose, sunk }, voice, dt) {
      const rules = RIVAL_ENGINE, sin = Math.sin(body.yaw), cos = Math.cos(body.yaw), speed = Math.abs(body.vx * sin + body.vz * cos), spinning = loose?.phase === 'gather';
      gear = gearFor(speed, gear);
      const wanted = spinning ? rules.wheelspin : rpmFor(speed, gear), share = spinning ? rules.share.gas : loose ? rules.share.slide : braking || speed < rules.crawl ? rules.share.brake : rules.share.gas;
      revs = damp(revs, wanted, wanted > revs ? rules.revs.up : rules.revs.down, dt);
      load = damp(load, sunk ? 0 : share, rules.load, dt);
      air = damp(air, sunk ? 0 : 1, rules.drown, dt);
      voice.place.set(body.x - sin * rules.tail, height + rules.height, body.z - cos * rules.tail);
      voice.loud = air * lerp(...rules.loud, load) * lerp(rules.quietRevs, 1, clamp(revs, 0, 1));
      voice.rate = lerp(...rules.rate, clamp(revs, 0, 1));
    },
    stop(voice) {
      voice.loud = load = air = 0;
    },
  };
}
