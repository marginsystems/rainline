import type { RivalSource } from '../rival.ts';

const FRONT = /^Front(Tyre|Barrel|Spokes|Nut|Rotor)$/;
const REAR = /^Rear(Tyre|Barrel|Spokes|Nut|Rotor)$/;

export const SOURCE: RivalSource = {
  from: 'out/ponente.glb',
  to: 'public/models/rival-ponente.bin',
  hubs: { front: [-0.853, 0.35, 1.36], rear: [-0.846, 0.362, -1.36] },
  shape: { pipe: [0.16, 0.612, -2.33], pilot: [0, -0.065, 0.1], half: [1.12, 0.6, 2.42], middle: 0.7 },
  finishes: {
    Graphite: { colour: 0x15161a, metalness: 0, roughness: 0.15 },
    Rim: { colour: 0x6a6c70, metalness: 0.85, roughness: 0.3, clearcoat: 0.4 },
    BrakeRotor: { colour: 0x5b5b5e, metalness: 0.5, roughness: 0.38 },
    Caliper: { colour: 0x855f3c, metalness: 0.55, roughness: 0.34, clearcoat: 0.5 },
  },
  errors: { Paint: 0.00054, Graphite: 0.0007, Accent: 0.0007, Glass: 0.0009, Tyre: 0.0014, Rim: 0.0009, BrakeRotor: 0.002, Taillight: 0.0004, TailCore: 0.0004, LampHousing: 0.0009, TipMetal: 0.0004, TipHousing: 0.0006, Mesh: 0.0016, Headlight: 0.0005, BrakeLens: 0.0006, Chrome: 0.0012, Caliper: 0.0012, PanelGap: 0.0025, Seam: 0.0004 },
  merged: {},
  partOf: (name) => FRONT.test(name) ? 'front' : REAR.test(name) ? 'rear' : 'body',
};
