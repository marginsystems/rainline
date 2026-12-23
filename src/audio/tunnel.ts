import { seededRandom } from '../world/random.ts';

export const TUNNEL_SOUND = {
  seconds: 2.6,
  decay: 0.62,
  dullness: { start: 0.32, end: 0.9 },
  slaps: [[0.019, 0.62], [0.033, 0.48], [0.052, 0.36], [0.081, 0.26], [0.127, 0.17]],
  slapSeconds: 0.004,
  build: 0.012,
  seeds: [1907, 4421],
  sendHighpassHz: 130,
  wetGain: 0.62,
  dryKeep: 0.8,
  bodyHz: 135,
  bodyDb: 5,
  boxHz: 640,
  boxDb: 3.2,
  muffleOpenHz: 20000,
  muffleHz: 5200,
  smoothing: 0.11,
} as const;

export interface TunnelMix {
  readonly send: number;
  readonly dry: number;
  readonly bodyDb: number;
  readonly boxDb: number;
  readonly muffleHz: number;
}

export function tunnelMix(shelter: number): TunnelMix {
  const inside = Math.min(1, Math.max(0, shelter)), { dryKeep, bodyDb, boxDb, muffleHz, muffleOpenHz } = TUNNEL_SOUND;
  return {
    send: Math.sin(inside * Math.PI / 2),
    dry: 1 - (1 - dryKeep) * inside,
    bodyDb: bodyDb * inside,
    boxDb: boxDb * inside,
    muffleHz: muffleOpenHz * (muffleHz / muffleOpenHz) ** inside,
  };
}

export function tunnelEcho(sampleRate: number, seed: number): Float32Array<ArrayBuffer> {
  const { seconds, decay, dullness, slaps, slapSeconds, build } = TUNNEL_SOUND, length = Math.round(sampleRate * seconds), echo = new Float32Array(length), random = seededRandom(seed);
  let low = 0, lower = 0;
  for (let i = 0; i < length; i++) {
    const at = i / sampleRate, dull = dullness.start + (dullness.end - dullness.start) * Math.min(1, at / (seconds * 0.6));
    low += (random() * 2 - 1 - low) * (1 - dull);
    lower += (low - lower) * (1 - dull * 0.6);
    echo[i] = lower * Math.exp(-at / decay) * Math.min(1, at / build);
  }
  for (const [at, loud] of slaps) {
    const from = Math.round((at + (random() - 0.5) * 0.004) * sampleRate), wide = Math.max(1, Math.round(slapSeconds * sampleRate));
    for (let i = 0; i < wide && from + i < length; i++) echo[from + i] = (echo[from + i] ?? 0) + (random() * 2 - 1) * loud * (1 - i / wide);
  }
  return echo;
}

export interface TunnelRoom {
  readonly input: GainNode;
  set(shelter: number): void;
}

export function buildTunnelRoom(context: AudioContext, out: AudioNode): TunnelRoom {
  const input = context.createGain(), dry = context.createGain(), send = context.createGain(), wet = context.createGain();
  const body = context.createBiquadFilter(), box = context.createBiquadFilter(), muffle = context.createBiquadFilter(), highpass = context.createBiquadFilter(), echo = context.createConvolver();
  body.type = 'lowshelf';
  body.frequency.value = TUNNEL_SOUND.bodyHz;
  box.type = 'peaking';
  box.frequency.value = TUNNEL_SOUND.boxHz;
  box.Q.value = 0.9;
  muffle.type = 'lowpass';
  muffle.frequency.value = TUNNEL_SOUND.muffleOpenHz;
  highpass.type = 'highpass';
  highpass.frequency.value = TUNNEL_SOUND.sendHighpassHz;
  send.gain.value = 0;
  wet.gain.value = TUNNEL_SOUND.wetGain;
  const heard = context.createBuffer(TUNNEL_SOUND.seeds.length, Math.round(context.sampleRate * TUNNEL_SOUND.seconds), context.sampleRate);
  TUNNEL_SOUND.seeds.forEach((seed, side) => heard.copyToChannel(tunnelEcho(context.sampleRate, seed), side));
  echo.buffer = heard;
  input.connect(body).connect(box).connect(muffle).connect(dry).connect(out);
  input.connect(send).connect(highpass).connect(echo).connect(wet).connect(out);
  return {
    input,
    set(shelter) {
      const now = context.currentTime, mix = tunnelMix(shelter), ease = TUNNEL_SOUND.smoothing;
      send.gain.setTargetAtTime(mix.send, now, ease);
      dry.gain.setTargetAtTime(mix.dry, now, ease);
      body.gain.setTargetAtTime(mix.bodyDb, now, ease);
      box.gain.setTargetAtTime(mix.boxDb, now, ease);
      muffle.frequency.setTargetAtTime(mix.muffleHz, now, ease);
    },
  };
}
