export type VehicleKind = 'car' | 'van' | 'truck' | 'bus';

export interface VehicleShape {
  readonly length: number;
  readonly width: number;
  readonly height: number;
  readonly mass: number;
  readonly points: number;
  readonly share: number;
}

export interface ModelBox {
  readonly width: number;
  readonly height: number;
  readonly length: number;
}

export const VEHICLES: Record<VehicleKind, VehicleShape> = {
  car: { length: 4.9, width: 1.9, height: 1.5, mass: 1.4, points: 100, share: 0.56 },
  van: { length: 5, width: 2.3, height: 2.1, mass: 2.3, points: 150, share: 0.2 },
  truck: { length: 6, width: 2.6, height: 2.85, mass: 6, points: 300, share: 0.14 },
  bus: { length: 10.5, width: 2.56, height: 2.6, mass: 11, points: 500, share: 0.1 },
};

export const VEHICLE_MODELS: Record<VehicleKind, readonly ModelBox[]> = {
  car: [
    { width: 1.83, height: 1.35, length: 5.0 },
    { width: 1.85, height: 1.4, length: 5.02 },
    { width: 1.76, height: 1.32, length: 4.31 },
    { width: 1.74, height: 1.39, length: 4.7 },
    { width: 2.13, height: 1.83, length: 5.3 },
    { width: 1.83, height: 1.57, length: 5.08 },
    { width: 2.06, height: 1.54, length: 4.43 },
  ],
  van: [
    { width: 2.35, height: 1.93, length: 4.9 },
    { width: 2.35, height: 2.26, length: 5.02 },
  ],
  truck: [{ width: 2.6, height: 2.85, length: 6.02 }],
  bus: [{ width: 2.55, height: 2.6, length: 10.54 }],
};
