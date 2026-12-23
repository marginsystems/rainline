import type { RivalSource } from '../rival.ts';

export const SOURCE: RivalSource = {
  from: 'out/ostro.glb',
  to: 'public/models/rival-ostro.bin',
  hubs: { front: [-0.8125, 0.35, 1.322], rear: [-0.8795, 0.368, -1.322] },
  shape: { pipe: [0.101, 0.488, -2.2], pilot: [0, -0.06, 0.26], half: [1.12, 0.84, 2.46], middle: 0.94 },
  finishes: {
    Rim: { colour: 0x86674a, metalness: 0.92, roughness: 0.33 },
    Caliper: { colour: 0xc48924, metalness: 0.4, roughness: 0.3, clearcoat: 0.6 },
  },
  errors: {
    Accent: 0.0002, Glass: 0.0004, Rim: 0.0006, BrakeRotor: 0.0008, Mesh: 0.0005, TipMetal: 0.0006, TipHousing: 0.0005, Tyre: 0.001, TailCore: 0.0003, Taillight: 0.0004, BrakeLens: 0.0005,
    Chrome: 0.0004, Shell: 0.0004, Headlight: 0.0003, Undertray: 0.0004, LampHousing: 0.0006, Bumper: 0.0007, Caliper: 0.0006, Optic: 0.0006, Trim: 0.0005,
  },
  whole: ['Paint'],
  merged: { Titanium: 'BrakeRotor', Graphite: 'Tyre', PanelGap: 'Tyre' },
  partOf: (name) => name.startsWith('Front-') ? 'front' : name.startsWith('Rear-') ? 'rear' : 'body',
};
