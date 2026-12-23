import { between, seededRandom, type Random } from '../world/random.ts';

export type Samples = Float32Array<ArrayBuffer>;

export const NOISE = {
  level: 0.1,
  pink: [[0.99765, 0.099046], [0.963, 0.2965164], [0.57, 1.0526913]],
  pinkRest: 0.1848,
  bed: { seconds: 5, fade: 0.6, seeds: [311, 947] },
  hum: { hz: 100, seconds: 1, partials: 26, loud: [0.45, 1], fall: 0.85, rough: [3, 7, 11], roughShare: 0.34, seed: 71 },
  sea: { seconds: 13, fade: 1.2, seeds: [5101, 8123], waves: [[0.6, 1], [4.9, 0.74], [8.8, 0.9]], rise: 1.5, fall: 2.6, rest: 0.3, fizz: 0.5, swellEvery: 32 },
  roof: { seconds: 3.4, perSecond: 62, seeds: [19, 733], hz: [620, 2700], decay: [0.0022, 0.0065], panelEvery: 9, panelHz: [170, 330], panelDecay: 0.016, panelShare: 0.8, attack: 6, tail: 7, quietest: 0.12, rare: 3, peak: 0.5 },
  joint: { seconds: 0.24, from: 92, to: 47, bend: 0.03, decay: 0.05, click: 0.004, clickLoud: 0.5, clank: [[412, 0.2, 0.035], [697, 0.16, 0.05], [1148, 0.1, 0.04], [1833, 0.06, 0.028]], peak: 0.8, seed: 5 },
  whoosh: { seconds: 0.56, peakAt: 0.22, wide: 0.075, from: 1250, to: 430, sweep: 1.4, near: 1.3, gone: 0.42, highestTune: 0.2, ring: 0.5, peak: 0.8, seed: 29 },
  landing: { seconds: 1.1, from: 96, to: 33, bend: 0.055, decay: 0.17, body: 1.3, attack: 0.002, soften: 0.12, crash: 0.06, crashShare: 0.75, damper: [0.075, 0.05, 0.3], damperRoll: [0.6, 0.4, 46], partAttack: 0.004, rebound: [0.24, 0.42, 0.09, 58], rattle: [0.02, 0.22, 0.12], rattleHz: [233, 31], peak: 0.95, seed: 88 },
  mouth: { seconds: 0.6, hz: 41, decay: 0.12, puff: 0.09, puffLoud: 1.6, soften: 0.05, attack: 0.012, peak: 0.8, seed: 402 },
} as const;

const make = (rate: number, seconds: number): Samples => new Float32Array(Math.max(1, Math.round(rate * seconds)));
const white = (random: Random): number => random() * 2 - 1;

export function loudness(samples: Samples): number {
  let sum = 0;
  for (const value of samples) sum += value * value;
  return Math.sqrt(sum / samples.length);
}

export const highest = (samples: Samples): number => samples.reduce((most, value) => Math.max(most, Math.abs(value)), 0);

function scaled(samples: Samples, gain: number): Samples {
  for (let i = 0; i < samples.length; i++) samples[i] = (samples[i] ?? 0) * gain;
  return samples;
}

const levelled = (samples: Samples): Samples => scaled(samples, NOISE.level / (loudness(samples) || 1));
const peaked = (samples: Samples, peak: number): Samples => scaled(samples, peak / (highest(samples) || 1));

function pinkSource(random: Random): () => number {
  const [slow, middle, quick] = NOISE.pink;
  let a = 0, b = 0, c = 0;
  return () => {
    const next = white(random);
    a = slow[0] * a + next * slow[1];
    b = middle[0] * b + next * middle[1];
    c = quick[0] * c + next * quick[1];
    return a + b + c + next * NOISE.pinkRest;
  };
}

export function seamless(raw: Samples, fade: number): Samples {
  const length = raw.length - fade, looped = raw.slice(0, length);
  for (let i = 0; i < fade; i++) looped[i] = (raw[i] ?? 0) * Math.sqrt(i / fade) + (raw[length + i] ?? 0) * Math.sqrt(1 - i / fade);
  return looped;
}

export function bedNoise(rate: number, seed: number): Samples {
  const { seconds, fade } = NOISE.bed, raw = make(rate, seconds + fade), pink = pinkSource(seededRandom(seed));
  for (let i = 0; i < raw.length; i++) raw[i] = pink();
  return levelled(seamless(raw, Math.round(rate * fade)));
}

export function deckHum(rate: number): Samples {
  const { hz, seconds, partials, loud: range, fall, rough, roughShare, seed } = NOISE.hum, out = make(rate, seconds), random = seededRandom(seed), turn = Math.PI * 2;
  for (let n = 1; n <= partials; n++) {
    const loud = between(random, ...range) / n ** fall, tones = [[0, loud], ...rough.flatMap((off) => [[off, loud * roughShare], [-off, loud * roughShare]])] as const;
    for (const [off = 0, gain = 0] of tones) {
      const step = turn * (hz * n + off) / rate, phase = random() * turn, cos = Math.cos(step), sin = Math.sin(step);
      let x = Math.cos(phase) * gain, y = Math.sin(phase) * gain;
      for (let i = 0; i < out.length; i++) {
        out[i] = (out[i] ?? 0) + y;
        const next = x * cos - y * sin;
        y = x * sin + y * cos;
        x = next;
      }
    }
  }
  return levelled(out);
}

export function seaWash(rate: number, seed: number): Samples {
  const { seconds, fade, waves, rise, fall, rest, fizz, swellEvery } = NOISE.sea, raw = make(rate, seconds + fade), random = seededRandom(seed), pink = pinkSource(random);
  let swell = 0;
  for (let i = 0; i < raw.length; i++) {
    if (i % swellEvery === 0) swell = waves.reduce((sum, [start, size]) => {
      const since = (i / rate - start + seconds) % seconds;
      return sum + size * (since < rise ? (since / rise) ** 2 : Math.exp(-(since - rise) / fall));
    }, 0);
    raw[i] = pink() * (rest + swell) + white(random) * swell * swell * fizz;
  }
  return levelled(seamless(raw, Math.round(rate * fade)));
}

export function roofDrops(rate: number, seed: number): Samples {
  const { seconds, perSecond, hz, decay, panelEvery, panelHz, panelDecay, panelShare, attack, tail, quietest, rare, peak } = NOISE.roof, out = make(rate, seconds), random = seededRandom(seed);
  const drop = (start: number, tone: number, fade: number, loud: number): void => {
    const phase = random() * Math.PI, long = Math.round(fade * tail * rate);
    for (let i = 0; i < long; i++) {
      const at = (start + i) % out.length, since = i / rate;
      out[at] = (out[at] ?? 0) + Math.sin(phase + since * tone * Math.PI * 2) * Math.exp(-since / fade) * Math.min(1, i / attack) * loud;
    }
  };
  for (let i = 0; i < seconds * perSecond; i++) {
    const start = Math.floor(random() * out.length), loud = quietest + (1 - quietest) * random() ** rare;
    drop(start, between(random, ...hz), between(random, ...decay), loud);
    if (i % panelEvery === 0) drop(start, between(random, ...panelHz), panelDecay, loud * panelShare);
  }
  return peaked(out, peak);
}

const sinking = (at: number, from: number, to: number, bend: number): number => Math.PI * 2 * (to * at + (from - to) * bend * (1 - Math.exp(-at / bend)));

export function jointThump(rate: number): Samples {
  const { seconds, from, to, bend, decay, click, clickLoud, clank, peak, seed } = NOISE.joint, out = make(rate, seconds), random = seededRandom(seed);
  for (let i = 0; i < out.length; i++) {
    const at = i / rate, steel = clank.reduce((sum, [hz, loud, fade]) => sum + Math.sin(at * hz * Math.PI * 2) * loud * Math.exp(-at / fade), 0);
    out[i] = Math.sin(sinking(at, from, to, bend)) * Math.exp(-at / decay) + steel + white(random) * clickLoud * Math.exp(-at / click);
  }
  return peaked(out, peak);
}

export function passingWhoosh(rate: number): Samples {
  const { seconds, peakAt, wide, from, to, sweep: bend, near, gone, highestTune, ring, peak, seed } = NOISE.whoosh, out = make(rate, seconds), pink = pinkSource(seededRandom(seed));
  let low = 0, band = 0;
  for (let i = 0; i < out.length; i++) {
    const at = i / rate, away = (at - peakAt) / wide, sweep = 1 / (1 + Math.exp(-away * bend)), tune = 2 * Math.sin(Math.PI * Math.min(highestTune, (from + (to - from) * sweep) / rate));
    low += tune * band;
    band += tune * (pink() - low - ring * band);
    out[i] = band * Math.exp(-away * away * (away < 0 ? near : gone));
  }
  return peaked(out, peak);
}

export function landingThud(rate: number): Samples {
  const { seconds, from, to, bend, decay, body, attack, soften, crash, crashShare, damper, damperRoll, partAttack, rebound, rattle, rattleHz, peak, seed } = NOISE.landing, out = make(rate, seconds), random = seededRandom(seed), pink = pinkSource(random);
  const [damperAt, damperFade, damperLoud] = damper, [backAt, backLoud, backFade, backHz] = rebound, [rattleAt, rattleLoud, rattleFade] = rattle, [still, roll, rollHz] = damperRoll, turn = Math.PI * 2;
  let dull = 0;
  for (let i = 0; i < out.length; i++) {
    const at = i / rate, rough = pink();
    dull += (rough - dull) * soften;
    const after = (start: number, fade: number): number => (at < start ? 0 : Math.min(1, (at - start) / partAttack) * Math.exp(-(at - start) / fade));
    out[i] = Math.sin(sinking(at, from, to, bend)) * Math.exp(-at / decay) * body * Math.min(1, at / attack)
      + dull * crashShare * Math.exp(-at / crash)
      + rough * damperLoud * after(damperAt, damperFade) * (still + roll * Math.sin(at * rollHz * turn))
      + Math.sin((at - backAt) * backHz * turn) * backLoud * after(backAt, backFade)
      + Math.sin(at * rattleHz[0] * turn) * Math.sin(at * rattleHz[1] * turn) * rattleLoud * after(rattleAt, rattleFade);
  }
  return peaked(out, peak);
}

export function mouthPuff(rate: number): Samples {
  const { seconds, hz, decay, puff, puffLoud, soften, attack, peak, seed } = NOISE.mouth, out = make(rate, seconds), pink = pinkSource(seededRandom(seed));
  let dull = 0;
  for (let i = 0; i < out.length; i++) {
    const at = i / rate;
    dull += (pink() - dull) * soften;
    out[i] = (Math.sin(at * hz * Math.PI * 2) * Math.exp(-at / decay) + dull * puffLoud * Math.exp(-at / puff)) * Math.min(1, at / attack);
  }
  return peaked(out, peak);
}
