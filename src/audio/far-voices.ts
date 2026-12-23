import type * as THREE from 'three';
import { clamp, smoothstep } from '../../sim/math.ts';
import { SURROUND } from './surroundings.ts';
import type { SoundName } from './sounds.ts';

export const FAR = {
  mark: 'far-',
  soundSpeed: 343,
  openHz: 20000,
  airMetres: 130,
  fadeFrom: 0.7,
  pan: 0.85,
  panNear: 6,
  bend: [0.72, 1.4],
  jump: 160,
  smoothing: 0.08,
  tunnel: 0.88,
  silent: 0.0005,
} as const;

export interface FarVoice {
  readonly sound: SoundName;
  readonly place: THREE.Vector3;
  readonly loud: number;
  readonly rate: number;
  readonly near: number;
  readonly reach: number;
  readonly takes: number;
  readonly shelter?: number;
}

export interface Ear {
  readonly place: THREE.Vector3;
  readonly right: THREE.Vector3;
  readonly cabin: boolean;
  readonly shelter: number;
}

export interface FarMix {
  readonly metres: number;
  readonly gain: number;
  readonly hz: number;
  readonly pan: number;
}

export function farMix(voice: Pick<FarVoice, 'place' | 'loud' | 'near' | 'reach' | 'shelter'>, ear: Ear): FarMix {
  const metres = voice.place.distanceTo(ear.place), { cabin } = SURROUND, side = voice.place.clone().sub(ear.place).dot(ear.right) / Math.max(FAR.panNear, metres);
  return {
    metres,
    gain: voice.loud * voice.near / Math.max(voice.near, metres) * (1 - smoothstep(voice.reach * FAR.fadeFrom, voice.reach, metres)) * (ear.cabin ? cabin.outside : 1) * (1 - FAR.tunnel * Math.abs(clamp(ear.shelter, 0, 1) - clamp(voice.shelter ?? 0, 0, 1))),
    hz: Math.min(FAR.openHz / (1 + metres / FAR.airMetres), ear.cabin ? cabin.outsideHz : FAR.openHz),
    pan: clamp(side * FAR.pan, -1, 1),
  };
}

export function farBend(before: number, metres: number, dt: number): number {
  const away = dt > 0 && Number.isFinite(before) ? (metres - before) / dt : 0;
  return Math.abs(away) > FAR.jump ? 1 : clamp(FAR.soundSpeed / (FAR.soundSpeed + away), ...FAR.bend);
}

interface Playing {
  readonly source: AudioBufferSourceNode;
  readonly tone: BiquadFilterNode;
  readonly gain: GainNode;
  readonly pan: StereoPannerNode;
}

export interface FarVoices {
  frame(voices: readonly FarVoice[], ear: Ear): void;
}

export function createFarVoices(context: BaseAudioContext, out: AudioNode, bufferOf: (name: SoundName) => AudioBuffer | undefined): FarVoices {
  const playing = new Map<FarVoice, Playing>(), takes = new Map<FarVoice, number>(), metresOf = new Map<FarVoice, number>();
  let last = context.currentTime;
  const start = (voice: FarVoice, mix: FarMix, loop: boolean): Playing | null => {
    const buffer = bufferOf(voice.sound);
    if (!buffer) return null;
    const source = context.createBufferSource(), tone = context.createBiquadFilter(), gain = context.createGain(), pan = context.createStereoPanner();
    source.buffer = buffer;
    source.loop = loop;
    tone.type = 'lowpass';
    tone.frequency.value = mix.hz;
    gain.gain.value = loop ? 0 : mix.gain;
    pan.pan.value = mix.pan;
    source.connect(tone).connect(gain).connect(pan).connect(out);
    const nodes = { source, tone, gain, pan };
    source.onended = () => {
      pan.disconnect();
      if (playing.get(voice) === nodes) playing.delete(voice);
    };
    source.start(context.currentTime + (loop ? 0 : mix.metres / FAR.soundSpeed));
    playing.set(voice, nodes);
    return nodes;
  };
  return {
    frame(voices, ear) {
      const now = context.currentTime, dt = now - last;
      last = now;
      for (const [voice, { gain }] of playing) if (!voices.includes(voice)) gain.gain.setTargetAtTime(0, now, FAR.smoothing);
      for (const voice of voices) {
        const mix = farMix(voice, ear), loop = voice.sound.endsWith('-loop'), known = takes.get(voice) ?? 0, bend = farBend(metresOf.get(voice) ?? Number.NaN, mix.metres, dt);
        metresOf.set(voice, mix.metres);
        let nodes = playing.get(voice) ?? null;
        if (loop && !nodes && mix.gain > FAR.silent) nodes = start(voice, mix, true);
        if (!loop && voice.takes > known) {
          nodes?.source.stop();
          nodes = start(voice, mix, false);
          if (nodes) takes.set(voice, voice.takes);
        }
        if (!nodes) continue;
        nodes.gain.gain.setTargetAtTime(mix.gain, now, FAR.smoothing);
        nodes.tone.frequency.setTargetAtTime(mix.hz, now, FAR.smoothing);
        nodes.pan.pan.setTargetAtTime(mix.pan, now, FAR.smoothing);
        nodes.source.playbackRate.setTargetAtTime(voice.rate * bend, now, FAR.smoothing);
      }
    },
  };
}
