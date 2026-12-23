import { bedNoise, deckHum, jointThump, landingThud, mouthPuff, NOISE, passingWhoosh, roofDrops, seaWash, type Samples } from './noise.ts';
import { NO_SURROUND, SURROUND, type PlannedShot, type RoadShot, type SurroundMix } from './surroundings.ts';

export const RIG = {
  smoothing: 0.07,
  shellSmoothing: 0.16,
  gustQ: 0.55,
  rushQ: 0.8,
  wetQ: 0.4,
  dryQ: 0.6,
  rushPan: 0.75,
  rushStarts: [2.3, 0.4],
  silent: 0.001,
  wetStart: 1.1,
  gustStart: 3.4,
  passSweep: 0.35,
} as const;

export interface RoadsideRig {
  readonly cabinEngine: BiquadFilterNode;
  readonly cabinWeather: BiquadFilterNode;
  set(mix: SurroundMix): void;
  shoot(shot: PlannedShot): void;
}

export interface RoadsideOuts {
  readonly car: AudioNode;
  readonly open: AudioNode;
}

export function buildRoadside(context: BaseAudioContext, outs: RoadsideOuts): RoadsideRig {
  const rate = context.sampleRate;
  const hold = (...sides: Samples[]): AudioBuffer => {
    const buffer = context.createBuffer(sides.length, sides[0]?.length ?? 1, rate);
    sides.forEach((side, i) => buffer.copyToChannel(side, i));
    return buffer;
  };
  const filter = (type: BiquadFilterType, hz: number, q = 0.707): BiquadFilterNode => {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    return node;
  };
  const shell = (out: AudioNode): BiquadFilterNode => {
    const node = filter('lowpass', SURROUND.cabin.openHz);
    node.connect(out);
    return node;
  };
  const carShell = shell(outs.car), openShell = shell(outs.open), cabinEngine = filter('lowpass', SURROUND.cabin.openHz), cabinWeather = filter('lowpass', SURROUND.cabin.openHz);
  const bed = hold(...NOISE.bed.seeds.map((seed) => bedNoise(rate, seed)));
  const shots: Record<RoadShot, AudioBuffer> = { joint: hold(jointThump(rate)), whoosh: hold(passingWhoosh(rate)), landing: hold(landingThud(rate)), mouth: hold(mouthPuff(rate)) };

  const loop = (buffer: AudioBuffer, start: number, tone: BiquadFilterNode | null, out: AudioNode, pan = 0): { source: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode } => {
    const source = context.createBufferSource(), gain = context.createGain(), panner = context.createStereoPanner();
    source.buffer = buffer;
    source.loop = true;
    gain.gain.value = 0;
    panner.pan.value = pan;
    (tone ? source.connect(tone) : source).connect(gain).connect(panner).connect(out);
    source.start(0, start);
    return { source, gain, pan: panner };
  };
  const dryTone = filter('lowpass', SURROUND.dry.hz[0], RIG.dryQ), wetTone = filter('highpass', SURROUND.wet.hz[0], RIG.wetQ), gustTone = filter('bandpass', SURROUND.gust.hz[0], RIG.gustQ), seaTone = filter('lowpass', SURROUND.sea.hz);
  const rushTones = [filter('bandpass', SURROUND.rush.hz[0], RIG.rushQ), filter('bandpass', SURROUND.rush.hz[0], RIG.rushQ)] as const;
  const dry = loop(bed, 0, dryTone, carShell), wet = loop(bed, RIG.wetStart, wetTone, carShell), hum = loop(hold(deckHum(rate)), 0, null, carShell);
  const gust = loop(bed, RIG.gustStart, gustTone, openShell), left = loop(bed, RIG.rushStarts[0], rushTones[0], carShell, -RIG.rushPan), right = loop(bed, RIG.rushStarts[1], rushTones[1], carShell, RIG.rushPan);
  const sea = loop(hold(...NOISE.sea.seeds.map((seed) => seaWash(rate, seed))), 0, seaTone, openShell, SURROUND.sea.pan), roof = loop(hold(...NOISE.roof.seeds.map((seed) => roofDrops(rate, seed))), 0, null, outs.open);

  const ease = (param: AudioParam, value: number, smoothing: number = RIG.smoothing): void => { param.setTargetAtTime(value, context.currentTime, smoothing); };
  const rig: RoadsideRig = {
    cabinEngine, cabinWeather,
    set(mix) {
      ease(dry.gain.gain, mix.dry);
      ease(dryTone.frequency, mix.dryHz);
      ease(wet.gain.gain, mix.wet);
      ease(wetTone.frequency, mix.wetHz);
      ease(hum.gain.gain, mix.hum);
      ease(hum.source.playbackRate, mix.humRate);
      ease(gust.gain.gain, mix.gust);
      ease(gustTone.frequency, mix.gustHz);
      ease(left.gain.gain, mix.rushLeft);
      ease(right.gain.gain, mix.rushRight);
      for (const tone of rushTones) ease(tone.frequency, mix.rushHz);
      ease(sea.gain.gain, mix.sea);
      ease(sea.pan.pan, mix.seaPan);
      ease(roof.gain.gain, mix.roof);
      for (const node of [carShell, openShell, cabinWeather]) ease(node.frequency, mix.outsideHz, RIG.shellSmoothing);
      ease(cabinEngine.frequency, mix.engineHz, RIG.shellSmoothing);
    },
    shoot({ shot, wait, gain, rate: speed, pan }) {
      if (gain <= RIG.silent) return;
      const source = context.createBufferSource(), level = context.createGain(), panner = context.createStereoPanner(), at = context.currentTime + wait;
      source.buffer = shots[shot];
      source.playbackRate.value = speed;
      level.gain.value = gain;
      panner.pan.setValueAtTime(pan * RIG.passSweep, at);
      panner.pan.linearRampToValueAtTime(pan, at + SURROUND.shots.passPeak * 2 / speed);
      source.connect(level).connect(panner).connect(shot === 'landing' ? outs.car : carShell);
      source.onended = () => { level.disconnect(); panner.disconnect(); };
      source.start(at);
    },
  };
  rig.set(NO_SURROUND);
  return rig;
}
