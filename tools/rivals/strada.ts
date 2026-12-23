import type { RivalSource } from '../rival.ts';

const FRONT: readonly string[] = ['BrakeRotor', 'Forging.001', 'Forging.005', 'Forging.009', 'Rim', 'Trim', 'Tyre'];
const REAR: readonly string[] = ['BrakeRotor.001', 'Forging', 'Forging.004', 'Forging.008', 'Rim.001', 'Trim.001', 'Tyre.001'];
const OTHER_WHEELS = /^(Caliper|BrakeRotor|Forging|Rim|Trim|Tyre)(\.\d+)?$/;

export const SOURCE: RivalSource = {
  from: 'public/models/strada.glb',
  to: 'public/models/rival.bin',
  hubs: { front: [-0.896, 0.34, 1.325], rear: [-0.929, 0.362, -1.325] },
  errors: { Paint: 0.0007, Glass: 0.0009, Rim: 0.0032, Titanium: 0.006, Ceramic: 0.006, Brass: 0.006, Mesh: 0.004, TipMetal: 0.003, Tyre: 0.0016, Bay: 0.003, BayGlass: 0 },
  merged: { Trim: 'Rim', BrakeRotor: 'Rim', Titanium: 'Rim' },
  partOf: (name) => FRONT.includes(name) ? 'front' : REAR.includes(name) ? 'rear' : OTHER_WHEELS.test(name) ? null : 'body',
};
