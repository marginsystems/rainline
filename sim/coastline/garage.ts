import type { CarHandling, VehicleGrip } from './drive.ts';
import type { CarTune } from './tuning.ts';

export interface Garage {
  readonly tune: CarTune;
  readonly handling: CarHandling;
  readonly road: VehicleGrip;
  readonly grass: VehicleGrip;
}

export const profile = {
  tune: {
    id: "street",
    name: "Street",
    accelScale: 1.24,
    gripScale: 1.24,
    slideGripScale: 0.76,
    lateralLimitScale: 1.16,
    driftYawScale: 1.12,
    brakeScale: 1.08,
    boostScale: 1.18
  },
  handling: {
    handbrakeDecel: 18,
    handbrakeGrip: 1.35,
    powerSlideGrip: 2.9,
    slideSpeedKeep: 0.88,
    driftYawRate: 2.75,
    driftLateralLimit: 66,
    carveYawRate: 0.2,
    handbrakeYawRate: 3.6,
    handbrakeYawLimit: 88,
    steerInRate: 15,
    steerHighSpeedRate: 12,
    steerOutRate: 18,
    yawResponse: 18.5,
    driftYawResponse: 12,
    handbrakeYawResponse: 12.5,
    maxYawRate: 3.25,
    driftEnterSlip: 0.36,
    gripLossRate: 18,
    gripRecoveryRate: 1.25,
    slideCatchRate: 3.8,
    selfAlign: 0.22,
    driftThrust: 0.56,
    loadShiftYawGain: 0.72,
    kickThrottle: 0.92,
    kickSteer: 0.92,
    kickSeconds: 1.45
  },
  road: {
    slideCorneringScale: 2.4,
    tyreAcceleration: 11.9682,
    rollingAcceleration: 0.11772,
    dragFactor: 0.00026976534296028885,
    wheelbase: 2.65,
    steerAngle: 0.63,
    topSpeed: 62,
    boostTopSpeed: 78
  },
  grass: {
    slideCorneringScale: 2.4,
    tyreAcceleration: 8.258057999999998,
    rollingAcceleration: 0.282528,
    dragFactor: 0.00026976534296028885,
    wheelbase: 2.65,
    steerAngle: 0.63,
    topSpeed: 62,
    boostTopSpeed: 78
  }
} as const;

export const STRADA: Garage = {
  ...profile,
  tune: { ...profile.tune, brakeScale: 1.35 },
  handling: {
    ...profile.handling,
    planted: {
      hold: 1.4,
      turnIn: 1.3,
      freeSlip: 0.07,
      settle: 2.2,
      trail: { onRate: 7, offRate: 6, steerRange: [0.1, 0.8], speedRange: [9, 24], turnIn: 0.34, brakeEase: 0.62, tailEase: 0.42, liftShare: 0.2 },
    },
  },
};
