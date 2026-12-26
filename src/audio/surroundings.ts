import { clamp, lerp, mod, smoothstep } from '../../sim/math.ts';
import { COURSE_METRES } from '../../sim/mirage/course.ts';
import type { Craft } from '../../sim/mirage/craft.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import type { AirTime } from '../camera/air-time.ts';
import { COURSE_FEEL, courseFeel, JOINTS, metresTo, MOUTHS, PASSES, travelled, type CourseFeel, type Mark } from '../course-feel.ts';

export const SURROUND = {
  topSpeed: 62,
  dry: { gain: 0.36, power: 1.25, hz: [380, 1650], wetLoss: 0.65, steelLoss: 0.55 },
  wet: { gain: 0.25, power: 1.1, hz: [2100, 3600] },
  hum: { gain: 0.22, from: [7, 26], perSpeed: 1 / 44, rate: [0.3, 1.9] },
  gust: { gain: 0.5, power: 2, hz: [240, 760], air: 2.2, airPitch: 0.5, bridge: 0.25, tunnel: 0.4 },
  slowPitch: 0.44,
  rush: { gain: 0.85, power: 1.7, hz: [420, 1350] },
  sea: { gain: 0.34, speedShare: 0.45, hz: 5200, pan: 0.45 },
  roof: { gain: 0.42 },
  cabin: { outsideHz: 1150, engineHz: 1700, openHz: 20000, outside: 0.74, wind: 0.5, sea: 0.4 },
  engine: { flare: 0.15, flareSeconds: 0.22, flareFade: [0.35, 0.9], flareKeep: 0.45, quiet: 0.5, quietSeconds: [0.16, 0.8], slowPitch: 0.3, slowQuiet: 0.4 },
  shots: { joint: 0.4, jointSpeed: [6, 46], jointAxle: { front: [0.85, 1.06], rear: [1, 0.96] }, pass: 0.62, passSpeed: [14, 58], passReach: 5.5, passNear: 1.6, passPitch: [1.1, 0.62], landingPitch: [1.25, 0.94], mouth: 0.7, landing: 1.15, horizon: 0.09, passPeak: 0.22, passRate: [0.75, 1.35], passPan: 0.8 },
  gulls: { every: [5, 12], volume: 0.5, rate: [0.9, 1.08], pan: [0.2, 0.75], from: 0.35 },
  sky: { highest: 30, highSea: 0.55 },
} as const;

export interface CourseSound {
  readonly station: number;
  readonly lateral: number;
  readonly air: Pick<AirTime, 'flying' | 'seconds' | 'share' | 'landed'>;
  readonly cabin: boolean;
  readonly pace: number;
  readonly craft?: Craft | null;
  readonly ahead?: number;
}

export interface SurroundMix {
  readonly dry: number;
  readonly dryHz: number;
  readonly wet: number;
  readonly wetHz: number;
  readonly hum: number;
  readonly humRate: number;
  readonly gust: number;
  readonly gustHz: number;
  readonly rushLeft: number;
  readonly rushRight: number;
  readonly rushHz: number;
  readonly sea: number;
  readonly seaPan: number;
  readonly roof: number;
  readonly outsideHz: number;
  readonly engineHz: number;
}

const { cabin: CABIN } = SURROUND;
export const NO_SURROUND: SurroundMix = {
  dry: 0, dryHz: SURROUND.dry.hz[0], wet: 0, wetHz: SURROUND.wet.hz[0], hum: 0, humRate: 1, gust: 0, gustHz: SURROUND.gust.hz[0],
  rushLeft: 0, rushRight: 0, rushHz: SURROUND.rush.hz[0], sea: 0, seaPan: SURROUND.sea.pan, roof: 0, outsideHz: CABIN.openHz, engineHz: CABIN.openHz,
};

export function heardAt({ station, lateral, craft }: Pick<CourseSound, 'station' | 'lateral' | 'craft'>): CourseFeel {
  const feel = courseFeel(station, lateral);
  if (!craft) return feel;
  const { highest, highSea } = SURROUND.sky, own = 1 - clamp(craft.lead, 0, 1), open = smoothstep(SKY.parts, SKY.climbs, station);
  return {
    wet: Math.max(feel.wet, smoothstep(SKY.splashes, SKY.wheels, station) * (1 - smoothstep(SKY.wheels, SKY.merges, station))),
    steel: feel.steel * (1 - open), sheltered: feel.sheltered,
    sea: Math.max(feel.sea, open * (1 - highSea * clamp(craft.y / highest, 0, 1))),
    left: feel.left * own, right: feel.right * own,
  };
}

export function surroundMix(course: CourseSound, speed: number, rain: number, onRoad: boolean): SurroundMix {
  const feel = heardAt(course), own = 1 - clamp(course.craft?.lead ?? 0, 0, 1), fast = clamp(speed / SURROUND.topSpeed, 0, 1.15), { dry, wet, hum, gust, rush, sea, roof } = SURROUND;
  const flying = course.air.flying ? course.air.share : 0, touching = course.air.seconds > 0 ? 0 : 1, rolling = onRoad ? touching * own : 0, wetness = Math.max(feel.wet, rain);
  const inside = course.cabin ? CABIN.outside : 1, slow = 1 - SURROUND.slowPitch * (1 - course.pace), tarmac = 1 - feel.steel * dry.steelLoss;
  const near = rush.gain * fast ** rush.power * inside;
  return {
    dry: dry.gain * fast ** dry.power * (1 - wetness * dry.wetLoss) * rolling * tarmac * inside,
    dryHz: lerp(...dry.hz, Math.min(1, fast)),
    wet: wet.gain * fast ** wet.power * wetness * rolling * inside,
    wetHz: lerp(...wet.hz, Math.min(1, fast)),
    hum: hum.gain * smoothstep(...hum.from, speed) * feel.steel * rolling * inside,
    humRate: clamp(speed * hum.perSpeed, ...hum.rate),
    gust: gust.gain * fast ** gust.power * (1 + flying * (gust.air - 1)) * (1 + feel.steel * gust.bridge) * lerp(1, gust.tunnel, feel.sheltered) * (course.cabin ? CABIN.wind : 1),
    gustHz: lerp(...gust.hz, Math.min(1, fast)) * (1 + flying * gust.airPitch) * slow,
    rushLeft: near * feel.left,
    rushRight: near * feel.right,
    rushHz: lerp(...rush.hz, Math.min(1, fast)) * slow,
    sea: sea.gain * feel.sea * (1 - sea.speedShare * Math.min(1, fast)) * (course.cabin ? CABIN.sea : 1),
    seaPan: sea.pan,
    roof: course.cabin ? roof.gain * clamp(rain, 0, 1) : 0,
    outsideHz: course.cabin ? CABIN.outsideHz : CABIN.openHz,
    engineHz: course.cabin ? CABIN.engineHz : CABIN.openHz,
  };
}

export interface EngineInAir {
  readonly revs: number;
  readonly loud: number;
  readonly pitch: number;
}

export function engineInAir(seconds: number, throttle: number, pace: number): EngineInAir {
  const { flare, flareSeconds, flareFade, flareKeep, quiet, quietSeconds, slowPitch, slowQuiet } = SURROUND.engine;
  const rise = clamp(seconds / flareSeconds, 0, 1), keep = lerp(1, flareKeep, smoothstep(flareFade[0], flareFade[0] + flareFade[1], seconds));
  return { revs: flare * clamp(throttle, 0, 1) * rise * keep, loud: (1 - quiet * smoothstep(...quietSeconds, seconds)) * (1 - slowQuiet * (1 - pace)), pitch: 1 - slowPitch * (1 - pace) };
}

export type RoadShot = 'joint' | 'whoosh' | 'landing' | 'mouth';

export interface PlannedShot {
  readonly shot: RoadShot;
  readonly wait: number;
  readonly gain: number;
  readonly rate: number;
  readonly pan: number;
}

export interface RoadEvents {
  forget(): void;
  step(course: CourseSound, speed: number, plan: (shot: PlannedShot) => void): void;
}

function reacher(): (to: number, marks: readonly number[], hit: (index: number, metres: number) => void) => void {
  let reached = Number.NaN;
  return (to, marks, hit) => {
    const at = mod(to, COURSE_METRES), away = mod(at - reached + COURSE_METRES / 2, COURSE_METRES) - COURSE_METRES / 2;
    if (!Number.isFinite(reached) || Math.abs(away) > COURSE_FEEL.longestStep) {
      reached = Number.isFinite(at) ? at : Number.NaN;
      return;
    }
    const metres = travelled(reached, at);
    if (metres <= 0) return;
    marks.forEach((mark, index) => {
      const gone = metresTo(reached, mark);
      if (gone > 0 && gone <= metres) hit(index, gone - metres);
    });
    reached = at;
  };
}

export function passGain(mark: Mark, lateral: number, speed: number): number {
  const { pass, passSpeed, passReach, passNear } = SURROUND.shots, gap = Math.max(0, Math.abs(mark.lateral - lateral) - COURSE_FEEL.carHalfWidth);
  return pass * mark.size * smoothstep(...passSpeed, speed) * (passReach / (passReach + gap)) * passNear;
}

export function createRoadEvents(): RoadEvents {
  const { shots } = SURROUND, passStations = PASSES.map(({ station }) => station);
  let front = reacher(), rear = reacher(), posts = reacher(), mouths = reacher();
  return {
    forget() {
      front = reacher();
      rear = reacher();
      posts = reacher();
      mouths = reacher();
    },
    step(course, speed, plan) {
      const { station, lateral, air, cabin } = course, inside = cabin ? CABIN.outside : 1, going = Math.max(speed, 1), rolling = air.seconds === 0, rate = lerp(...shots.passRate, clamp(speed / SURROUND.topSpeed, 0, 1));
      const joints = ([loud, pitch]: readonly [number, number]) => (_: number, metres: number): void => {
        if (rolling) plan({ shot: 'joint', wait: Math.max(0, shots.horizon + metres / going), gain: shots.joint * loud * smoothstep(...shots.jointSpeed, speed), rate: pitch, pan: 0 });
      };
      front(station + COURSE_FEEL.axle + going * shots.horizon, JOINTS, joints(shots.jointAxle.front));
      rear(station - COURSE_FEEL.axle + going * shots.horizon, JOINTS, joints(shots.jointAxle.rear));
      const early = shots.passPeak / rate;
      posts(station + going * early, passStations, (index, metres) => {
        const mark = PASSES[index];
        if (mark) plan({ shot: 'whoosh', wait: Math.max(0, metres / going), gain: passGain(mark, lateral, speed) * inside, rate: rate * lerp(...shots.passPitch, mark.size), pan: -Math.sign(mark.lateral) * shots.passPan });
      });
      mouths(station, MOUTHS, () => plan({ shot: 'mouth', wait: 0, gain: shots.mouth * smoothstep(...shots.passSpeed, speed), rate: 1, pan: 0 }));
      if (air.landed > 0) plan({ shot: 'landing', wait: 0, gain: shots.landing * air.landed, rate: lerp(...shots.landingPitch, air.landed), pan: 0 });
    },
  };
}
