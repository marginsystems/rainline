import { wheelSurface, surfaceHeight } from '../track-surface.ts';
import { createChassis, stepChassis } from '../chassis.ts';
import type { Fixtures } from './fixtures.ts';
import { groundedDownforceImpulse, quatFromEulerYXZ, quatToEulerYXZ, rotateVecByQuat, VEHICLE_PHYS, vehicleBodySpec, wheelCompressionSpeed } from './spec.ts';
import { CAR, strikeCar, followTrack, type CarState, type CarInput } from '../car.ts';
import { clamp, damp, lerp, smoothstep } from '../math.ts';
import type { Track } from '../track.ts';
import { type CarHandling, COASTING, driveCar, finishCarStep } from './drive.ts';
import { profile } from './garage.ts';

const circuitHandling = {
  ...profile.handling,
  handbrakeYawRate: 2,
  handbrakeYawLimit: 50,
  driftYawRate: 1.9,
  driftLateralLimit: 46,
  handbrakeYawResponse: 5.5,
  driftYawResponse: 6.5,
  gripLossRate: 9,
  driftExitSlip: 0.035,
  slideControl: { cornerAssist: 0.24, recoverySlip: 0.2, selfAlign: 0.6, poweredDecel: 8, soften: [0.4, 0.65], catchRate: 13, holdGain: 1.5, maxCorrection: 0.6 },
} as const;

const RACE = { roughDrag: 0.22, wetGrip: 0.81 } as const;

export function raceDrive(car: CarState, input: CarInput, dt: number, wetness: number, offRoad: boolean, handling: CarHandling = circuitHandling) {
  const grip = offRoad ? profile.grass : profile.road;
  const pressure = input.throttle * smoothstep(...CAR.compressorBand, car.rpm);
  car.turbo = damp(car.turbo, pressure, pressure > car.turbo ? CAR.spoolRate : CAR.ventRate, dt);
  return driveCar(car, input, offRoad, dt, {
    tune: profile.tune, handling, roughDrag: RACE.roughDrag,
    vehicleGrip: { ...grip, tyreAcceleration: grip.tyreAcceleration * lerp(1, RACE.wetGrip, clamp(wetness, 0, 1)) },
  });
}

const RIG = { substeps: 2, wallHeight: 2, wallStep: 2, yawShare: 0.25, impactBias: 0.45, spinDelta: 1.2 } as const;
const spec = vehicleBodySpec('supercar');
const ready = import('@dimforge/rapier3d-deterministic-compat').then(async ({ default: api }) => {
  await api.init();
  return api;
});

export async function createCircuitDrive(track: Track, handling: CarHandling = circuitHandling) {
  const R = await ready;
  const world = new R.World({ x: 0, y: -VEHICLE_PHYS.earthGravity, z: 0 });
  const points: number[] = [], indices: number[] = [];
  for (const side of [-1, 1]) {
    const start = points.length / 3;
    for (let i = 0; i < track.samples.length; i += RIG.wallStep) {
      const sample = track.samples[i];
      if (!sample) continue;
      const x = sample.x + side * track.wallOffset * sample.nx;
      const z = sample.z + side * track.wallOffset * sample.nz;
      const a = points.length / 3;
      points.push(x, 0, z, x, RIG.wallHeight, z);
      const b = i + RIG.wallStep < track.samples.length ? a + 2 : start;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  world.createCollider(R.ColliderDesc.trimesh(new Float32Array(points), new Uint32Array(indices)));
  const body = world.createRigidBody(R.RigidBodyDesc.dynamic()
    .setGravityScale(VEHICLE_PHYS.gravityScale)
    .setLinearDamping(VEHICLE_PHYS.linearDamping)
    .setAngularDamping(VEHICLE_PHYS.angularDamping)
    .setCcdEnabled(true).setAdditionalSolverIterations(VEHICLE_PHYS.solverIterations));
  world.createCollider(R.ColliderDesc.cuboid(spec.halfWidth * VEHICLE_PHYS.hullWidthScale, spec.bodyHalfY, spec.halfLength * VEHICLE_PHYS.hullLengthScale)
    .setTranslation(0, spec.bodyCenterY, 0)
    .setMassProperties(spec.mass, { x: 0, y: spec.comY, z: 0 }, spec.inertia, { x: 0, y: 0, z: 0, w: 1 })
    .setFriction(VEHICLE_PHYS.hullFriction).setRestitution(VEHICLE_PHYS.hullRestitution), body);
  body.recomputeMassPropertiesFromColliders();
  const ride = { bodyY: 0, grounded: true, landingSpeed: 0, sport: true, gradient: new Float32Array(8), offsets: new Float32Array(4) };
  let spinHold = 0;
  function sampleRide(index: number, x: number, z: number, yaw: number) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [i, w] of spec.wheels.entries()) {
      const wx = x + w[0] * c + w[1] * s, wz = z - w[0] * s + w[1] * c;
      const ground = wheelSurface(track, index, wx, wz);
      const j = i ^ 1;
      ride.offsets[j] = ground;
      const slope = (dx: number, dz: number) => (wheelSurface(track,index,wx+dx,wz+dz)-wheelSurface(track,index,wx-dx,wz-dz))/0.24;
      ride.gradient[2*j] = slope(0.12*c,-0.12*s);
      ride.gradient[2*j+1] = slope(0.12*s,0.12*c);
    }
    return ride;
  }
  function reset(car: CarState): void {
    car.structure ??= createChassis('supercar');
    spinHold = 0;
    ride.bodyY = surfaceHeight(track, car.lateral);
    sampleRide(car.trackIndex, car.x, car.z, car.yaw);
    ride.grounded = true;
    body.setTranslation({ x: car.x, y: ride.bodyY, z: car.z }, true);
    body.setRotation(quatFromEulerYXZ(car.yaw, 0, 0), true);
    body.setLinvel({ x: car.vx, y: 0, z: car.vz }, true);
    body.setAngvel({ x: 0, y: car.yawRate, z: 0 }, true);
  }

  function step(car: CarState, input: CarInput, circuit: Track, dt: number, wetness: number, fixtures?: Fixtures): void {
    const frame = car.structure ??= createChassis('supercar');
    frame.speedBefore = car.wallContact ? Math.max(car.forwardSpeed, frame.speedBefore) : car.forwardSpeed;
    const vx = car.vx, vz = car.vz, rate = car.yawRate;
    stepChassis(frame, car.speed, dt, car, 0, true, body.translation().y);
    if (vx !== car.vx || vz !== car.vz) body.setLinvel({ x: car.vx, y: body.linvel().y, z: car.vz }, true);
    if (rate !== car.yawRate) {
      const av = body.angvel();
      body.setAngvel({ x: av.x, y: car.yawRate, z: av.z }, true);
    }
    car.wallContact = false;
    car.impact = car.wallNx = car.wallNz = 0;
    let impactX = 0, impactZ = 0, impactYaw = 0;
    const subDt = dt / RIG.substeps;
    world.timestep = subDt;
    let drive = COASTING;
    const offRoad = Math.abs(car.lateral) > circuit.halfWidth + circuit.kerbWidth;
    for (let tick = 0; tick < RIG.substeps; tick++) {
      const pos = body.translation(), rot = body.rotation(), lv = body.linvel(), av = body.angvel();
      const downW = rotateVecByQuat({ x: 0, y: -1, z: 0 }, rot);
      const upW = { x: -downW.x, y: -downW.y, z: -downW.z };
      const euler = quatToEulerYXZ(rot);
      let grounded = 0;
      const comps: [number, number, number, number] = [0, 0, 0, 0];
      const maxImpulse = spec.mass * VEHICLE_PHYS.maxSuspForcePerKg * subDt;

      for (let i = 0; i < 4; i++) {
        const w = spec.wheels[i];
        if (!w) continue;
        const mountRel = rotateVecByQuat({ x: w[0], y: spec.mountY, z: w[1] }, rot);
        const mx = pos.x + mountRel.x;
        const my = pos.y + mountRel.y;
        const mz = pos.z + mountRel.z;
        const nx = 0, ny = 1, nz = 0;
        const upSafe = Math.max(0.55, upW.y);
        const height = my - wheelSurface(circuit, car.trackIndex, mx, mz);
        const dist = height >= -0.12 && height <= spec.maxRay * upSafe ? height / upSafe : null;
        if (dist !== null) {
          const comp = clamp(spec.restLen - dist, 0, spec.maxComp);
          if (comp > 0) {
            grounded++;
            comps[i] = comp;
            const vComp = wheelCompressionSpeed(lv, av, mountRel, nx, ny, nz);
            const dampScale = vComp >= 0 ? VEHICLE_PHYS.bumpDampScale : VEHICLE_PHYS.reboundDampScale;
            const force = clamp(spec.springK * comp + spec.dampC * dampScale * vComp, 0, spec.mass * VEHICLE_PHYS.maxSuspForcePerKg);
            const imp = clamp(force * subDt, 0, maxImpulse);
            body.applyImpulseAtPoint({ x: nx * imp, y: ny * imp, z: nz * imp }, { x: mx, y: my, z: mz }, true);
          }
        }
      }

      if (grounded >= 2 && upW.y > 0.45) {
        const applyAntiRoll = (idxL: number, idxR: number) => {
          const diff = (comps[idxL] ?? 0) - (comps[idxR] ?? 0);
          if (Math.abs(diff) < 1e-4) return;
          const arImp = clamp(diff * spec.antiRollK * subDt, -maxImpulse * 0.45, maxImpulse * 0.45);
          const wL = spec.wheels[idxL];
          const wR = spec.wheels[idxR];
          if (!wL || !wR) return;
          const mL = rotateVecByQuat({ x: wL[0], y: spec.mountY, z: wL[1] }, rot);
          const mR = rotateVecByQuat({ x: wR[0], y: spec.mountY, z: wR[1] }, rot);
          body.applyImpulseAtPoint({ x: 0, y: arImp, z: 0 }, { x: pos.x + mL.x, y: pos.y + mL.y, z: pos.z + mL.z }, true);
          body.applyImpulseAtPoint({ x: 0, y: -arImp, z: 0 }, { x: pos.x + mR.x, y: pos.y + mR.y, z: pos.z + mR.z }, true);
        };
        applyAntiRoll(0, 1);
        applyAntiRoll(2, 3);
      }

      spinHold = Math.max(0, spinHold - subDt);
      const postSuspVel = body.linvel(), postSuspAng = body.angvel();
      let targetX = postSuspVel.x, targetZ = postSuspVel.z, targetYaw = postSuspAng.y;
      ride.grounded = grounded >= 2 && upW.y > 0.45;
      if (ride.grounded) {
        const dfImp = groundedDownforceImpulse(spec.mass, postSuspVel.x, postSuspVel.z, upW.y, subDt);
        if (dfImp < 0) body.applyImpulse({ x: 0, y: dfImp, z: 0 }, true);
        car.x = pos.x;
        car.z = pos.z;
        car.yaw = euler.yaw;
        car.vx = postSuspVel.x;
        car.vz = postSuspVel.z;
        car.yawRate = postSuspAng.y;
        drive = raceDrive(car, input, subDt, wetness, offRoad, handling);
        const gripShare = grounded / 4;
        const dvx = (car.vx - postSuspVel.x) * gripShare;
        const dvz = (car.vz - postSuspVel.z) * gripShare;
        const yawAuthority = spinHold > 0 ? gripShare * RIG.yawShare : gripShare;
        const dYaw = (car.yawRate - postSuspAng.y) * yawAuthority;
        body.applyImpulse({ x: dvx * spec.mass, y: 0, z: dvz * spec.mass }, true);
        body.applyTorqueImpulse({ x: 0, y: dYaw * spec.inertia.y, z: 0 }, true);
        targetX += dvx;
        targetZ += dvz;
        targetYaw += dYaw;
      }
      const bend = ride.grounded && spinHold <= 0 ? drive.pathTurn * (grounded / 4) : 0;
      if (bend !== 0) {
        const half = bend / 2, s = Math.sin(half), c = Math.cos(half);
        body.setRotation({ x: c * rot.x + s * rot.z, y: c * rot.y + s * rot.w,
          z: c * rot.z - s * rot.x, w: c * rot.w - s * rot.y }, true);
      }
      world.step();
      const vel = body.linvel();
      if (Math.hypot(vel.x - targetX, vel.z - targetZ) > VEHICLE_PHYS.substepImpactNoise) {
        impactX += vel.x - targetX;
        impactZ += vel.z - targetZ;
        impactYaw += body.angvel().y - targetYaw;
        if (Math.hypot(vel.x - targetX, vel.z - targetZ) > RIG.spinDelta) spinHold = VEHICLE_PHYS.spinHoldSeconds;
      }
    }
    const pose = body.translation(), velocity = body.linvel();
    ride.bodyY = pose.y;
    car.x = pose.x;
    car.z = pose.z;
    car.yaw = quatToEulerYXZ(body.rotation()).yaw;
    car.vx = velocity.x;
    car.vz = velocity.z;
    car.yawRate = body.angvel().y;
    const dv = Math.hypot(impactX, impactZ);
    if (dv > VEHICLE_PHYS.impactDetectDelta) {
      car.wallContact = true;
      car.wallNx = -impactX / dv;
      car.wallNz = -impactZ / dv;
      strikeCar(car, dv, car.wallNx, car.wallNz, clamp(impactYaw * RIG.impactBias, -1, 1));
      spinHold = VEHICLE_PHYS.spinHoldSeconds;
    }
    if (fixtures?.step(car, dt)) {
      body.setTranslation({ x: car.x, y: pose.y, z: car.z }, true);
      body.setLinvel({ x: car.vx, y: velocity.y, z: car.vz }, true);
    }
    if (pose.y < -spec.maxRay || !Number.isFinite(car.yaw)) {
      car.yaw = Number.isFinite(car.yaw) ? car.yaw : 0;
      reset(car);
    }
    followTrack(car, circuit, car.trackIndex);
    if (!ride.grounded) car.drifting = false;
    finishCarStep(car, input, offRoad, drive, dt, ride.grounded, profile.tune);
    car.onRoad = Math.abs(car.lateral) <= circuit.halfWidth + circuit.kerbWidth;
  }
  return { step, reset, ride, sampleRide, dispose: () => world.free() };
}
