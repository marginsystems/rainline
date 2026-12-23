import type { RivalSource } from '../rival.ts';

const WHEEL = /^(Front|Rear) (tyre|rim|brake)/;

export const SOURCE: RivalSource = {
  from: 'out/libeccio.glb',
  to: 'public/models/rival-libeccio.bin',
  hubs: { front: [-0.852, 0.345, 1.36], rear: [-0.868, 0.362, -1.36] },
  shape: { pipe: [0.64, 0.338, -2.145], pilot: [0, -0.035, -0.3], half: [1.14, 0.84, 2.44], middle: 0.94 },
  finishes: {
    Rim: { colour: 0x5a3d26, metalness: 0.88, roughness: 0.34, clearcoat: 0.35 },
    Lip: { colour: 0xb9b6b0, metalness: 0.94, roughness: 0.26 },
    Petal: { colour: 0x6b5d4f, metalness: 0.9, roughness: 0.4 },
    Caliper: { colour: 0xc8860f, metalness: 0.2, roughness: 0.32, clearcoat: 0.7 },
    TipMetal: { colour: 0xcecbc7, metalness: 0.95, roughness: 0.24 },
    TipTint: { colour: 0xb08a62, metalness: 0.95, roughness: 0.28 },
  },
  errors: { Paint: 0.00005, Glass: 0.0004, Tyre: 0.0012, Rim: 0.0016, Lip: 0.0012, Trim: 0.002, PanelGap: 0.0018, Shell: 0.0013, Accent: 0.0005, Bumper: 0.0003, Caliper: 0.0014, Undertray: 0.0014, TipHousing: 0.00025, TipMetal: 0.00004, TipTint: 0.00004, TailCore: 0.00004, BrakeLens: 0.0006, Petal: 0.0009, Slat: 0.0003, Soot: 0.0014, Optic: 0.001, Chrome: 0.0014, Headlight: 0.0008, LampHousing: 0.0012 },
  merged: {},
  partOf: (name) => {
    const [, place] = WHEEL.exec(name) ?? [];
    return place === 'Front' ? 'front' : place === 'Rear' ? 'rear' : 'body';
  },
};
