import { M } from './dmath.ts';
import { wheelSurface, surfaceHeight } from '../track-surface.ts';
import { createChassis, stepChassis } from '../chassis.ts';
import type { Fixtures } from './fixtures.ts';
import { groundedDownforceImpulse, quatFromEulerYXZ, quatToEulerYXZ, rotateVecByQuat, VEHICLE_PHYS, vehicleBodySpec, wheelCompressionSpeed } from './spec.ts';
import { CAR, followTrack, moveAlongTrack, repairCar, type CarState, type CarInput } from '../car.ts';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../math.ts';
import type { Craft } from '../mirage/craft.ts';
import { deckStruck, guideAlongRails, guidedGently, launch, onTarmac, overGap, rescueAt, type Flight } from '../relief.ts';
import { locate, sampleAt, type Track } from '../track.ts';
import { COASTING, strikeCar, driveCar, finishCarStep } from './drive.ts';
import { STRADA, type Garage } from './garage.ts';

const DRIVE = { airSteerYawRate: 0.5, airDrag: 0.02, hardLanding: 7, roughDrag: 0.22, wetGrip: 0.81 } as const;

export function raceDrive(car: CarState, input: CarInput, dt: number, wetness: number, offRoad: boolean, garage: Garage = STRADA) {
  const grip = offRoad ? garage.grass : garage.road;
  const pressure = input.throttle * smoothstep(...CAR.compressorBand, car.rpm);
  car.turbo = damp(car.turbo, pressure, pressure > car.turbo ? CAR.spoolRate : CAR.ventRate, dt);
  return driveCar(car, input, offRoad, dt, {
    tune: garage.tune, handling: garage.handling, roughDrag: DRIVE.roughDrag,
    vehicleGrip: { ...grip, tyreAcceleration: grip.tyreAcceleration * lerp(1, DRIVE.wetGrip, clamp(wetness, 0, 1)) },
  });
}

const RIG = { maxTiltRate: 3.2, substeps: 2, wallHeight: 2, wallStep: 2, maxClimb: 24, flightSettle: 3.2, flightCentre: 0.5, reliefSink: -0.5, stops: [0.3, 1], railAlign: 9, railScrape: 1.8, railImpact: 0.7, deckTumble: 2.2, sinkRate: 7, yawShare: 0.25, impactBias: 0.45, spinDelta: 1.2, knockTurn: 0.12 } as const;
const spec = vehicleBodySpec('supercar');
const visualTrack = [0.896, 0.896, 0.929, 0.929] as const;
const ready = import('@dimforge/rapier3d-deterministic-compat').then(async ({ default: api }) => {
  await api.init();
  return api;
});

export type CircuitDrive = Awaited<ReturnType<typeof createCircuitDrive>>;

export async function createCircuitDrive(track: Track, garage: Garage = STRADA) {
  const R = await ready;
  const world = new R.World({ x: 0, y: -VEHICLE_PHYS.earthGravity, z: 0 });
  const points: number[] = [], indices: number[] = [];
  for (const side of track.relief ? [] : [-1, 1]) {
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
  if (points.length > 0) world.createCollider(R.ColliderDesc.trimesh(new Float32Array(points), new Uint32Array(indices)));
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
  const ride = { bodyY: 0, climb: 0, craft: null as Craft | null, grounded: true, landingSpeed: 0, sunk: 0, rescued: false, guided: 0, flight: null as Flight | null, sport: true, gradient: new Float32Array(8), offsets: new Float32Array(4) };
  let flippedSeconds = 0;
  let spinHold = 0;
  function sampleRide(index: number, x: number, z: number, yaw: number, circuit: Track = track) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (const [i, w] of spec.wheels.entries()) {
      const offset = Math.sign(w[0]) * (visualTrack[i] ?? Math.abs(w[0]));
      const wx = x + offset * c + w[1] * s, wz = z - offset * s + w[1] * c;
      const ground = wheelSurface(circuit, index, wx, wz);
      const j = i ^ 1;
      ride.offsets[j] = ground;
      const slope = (dx: number, dz: number) => (wheelSurface(circuit, index, wx + dx, wz + dz) - wheelSurface(circuit, index, wx - dx, wz - dz)) / 0.24;
      ride.gradient[2*j] = slope(0.12*c,-0.12*s);
      ride.gradient[2*j+1] = slope(0.12*s,0.12*c);
    }
    return ride;
  }
  function reset(car: CarState, circuit: Track = track): void {
    car.trail = 0;
    car.structure ??= createChassis('supercar');
    flippedSeconds = 0;
    ride.landingSpeed = 0;
    spinHold = 0;
    ride.bodyY = circuit.relief ? wheelSurface(circuit, car.trackIndex, car.x, car.z) : surfaceHeight(circuit, car.lateral);
    ride.climb = 0;
    sampleRide(car.trackIndex, car.x, car.z, car.yaw, circuit);
    ride.grounded = true;
    ride.guided = 0;
    ride.sunk = 0;
    ride.flight = null;
    body.setGravityScale(VEHICLE_PHYS.gravityScale, true);
    body.setTranslation({ x: car.x, y: ride.bodyY, z: car.z }, true);
    body.setRotation(quatFromEulerYXZ(car.yaw, 0, 0), true);
    body.setLinvel({ x: car.vx, y: 0, z: car.vz }, true);
    body.setAngvel({ x: 0, y: car.yawRate, z: 0 }, true);
  }

  function carry(car: CarState, circuit: Track, y: number, climb: number, pitch: number, roll: number): void {
    reset(car, circuit);
    ride.bodyY = y;
    ride.climb = climb;
    body.setTranslation({ x: car.x, y, z: car.z }, true);
    body.setRotation(quatFromEulerYXZ(car.yaw, pitch, roll), true);
    body.setLinvel({ x: car.vx, y: climb, z: car.vz }, true);
  }

  function bottomOut(circuit: Track, index: number, dt: number): void {
    const at = body.translation(), going = body.linvel(), road = wheelSurface(circuit, index, at.x, at.z), under = road - at.y;
    if (under <= RIG.stops[0] || under >= RIG.stops[1]) return;
    const climb = clamp((wheelSurface(circuit, index, at.x + going.x * dt, at.z + going.z * dt) - road) / dt, -RIG.maxClimb, RIG.maxClimb);
    body.setTranslation({ x: at.x, y: road - RIG.stops[0], z: at.z }, true);
    body.setLinvel({ x: going.x, y: Math.max(going.y, climb), z: going.z }, true);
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
    const wasAirborne = !ride.grounded;
    let minVy = body.linvel().y;
    const offRoad = !onTarmac(circuit, car.progress, car.lateral);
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
        const surface = wheelSurface(circuit, car.trackIndex, mx, mz);
        const height = my - surface;
        const climb = circuit.relief ? (wheelSurface(circuit, car.trackIndex, mx + lv.x * subDt, mz + lv.z * subDt) - surface) / subDt : 0;
        const dist = height >= (circuit.relief ? RIG.reliefSink : -0.12) && height <= spec.maxRay * upSafe ? height / upSafe : null;
        if (dist !== null) {
          const comp = clamp(spec.restLen - dist, 0, spec.maxComp);
          if (comp > 0) {
            grounded++;
            comps[i] = comp;
            const vComp = wheelCompressionSpeed(lv, av, mountRel, nx, ny, nz, climb);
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
      minVy = Math.min(minVy, postSuspVel.y);
      ride.grounded = grounded > 0;
      if (grounded >= 2 && upW.y > 0.45) {
        body.setAngularDamping(VEHICLE_PHYS.angularDamping);
        const dfImp = groundedDownforceImpulse(spec.mass, postSuspVel.x, postSuspVel.z, upW.y, subDt);
        if (dfImp < 0) body.applyImpulse({ x: 0, y: dfImp, z: 0 }, true);
        car.x = pos.x;
        car.z = pos.z;
        car.yaw = euler.yaw;
        car.vx = postSuspVel.x;
        car.vz = postSuspVel.z;
        car.yawRate = postSuspAng.y;
        drive = raceDrive(car, input, subDt, wetness, offRoad, garage);
        const gripShare = grounded / 4;
        const dvx = (car.vx - postSuspVel.x) * gripShare;
        const dvz = (car.vz - postSuspVel.z) * gripShare;
        const yawAuthority = spinHold > 0 ? gripShare * RIG.yawShare : gripShare;
        const dYaw = (car.yawRate - postSuspAng.y) * yawAuthority;
        body.applyImpulse({ x: dvx * spec.mass, y: 0, z: dvz * spec.mass }, true);
        body.applyTorqueImpulse({ x: 0, y: dYaw * spec.inertia.y, z: 0 }, true);
        const { maxTiltRate } = RIG;
        if (Math.abs(postSuspAng.x) > maxTiltRate || Math.abs(postSuspAng.z) > maxTiltRate) {
          body.setAngvel(
            {
              x: clamp(postSuspAng.x, -maxTiltRate, maxTiltRate),
              y: postSuspAng.y + dYaw,
              z: clamp(postSuspAng.z, -maxTiltRate, maxTiltRate),
            },
            true,
          );
        }
        targetX += dvx;
        targetZ += dvz;
        targetYaw += dYaw;
        flippedSeconds = 0;
      } else {
        body.setAngularDamping(VEHICLE_PHYS.airAngularDamping);
        drive = COASTING;
        if (grounded === 0) {
          const steerTorque = input.steer * DRIVE.airSteerYawRate * spec.inertia.y * subDt;
          body.applyTorqueImpulse({ x: 0, y: steerTorque, z: 0 }, true);
          const airKeep = M.exp(-DRIVE.airDrag * subDt);
          body.applyImpulse({ x: postSuspVel.x * (airKeep - 1) * spec.mass, y: 0, z: postSuspVel.z * (airKeep - 1) * spec.mass }, true);
          targetX = postSuspVel.x * airKeep;
          targetZ = postSuspVel.z * airKeep;
        }
        const horizSpeed = M.hypot(postSuspVel.x, postSuspVel.z);
        if (upW.y < VEHICLE_PHYS.selfRightUpY && horizSpeed < VEHICLE_PHYS.selfRightSpeedMax) {
          flippedSeconds += subDt;
          if (flippedSeconds > VEHICLE_PHYS.selfRightDelay) {
            const fwdW = rotateVecByQuat({ x: 0, y: 0, z: 1 }, rot);
            const rightSign = euler.roll >= 0 ? -1 : 1;
            const tMag = rightSign * spec.mass * VEHICLE_PHYS.selfRightTorquePerKg * subDt;
            body.applyTorqueImpulse({ x: fwdW.x * tMag, y: fwdW.y * tMag, z: fwdW.z * tMag }, true);
            body.applyImpulse({ x: 0, y: spec.mass * VEHICLE_PHYS.selfRightHopPerKg * subDt, z: 0 }, true);
          }
        } else {
          flippedSeconds = 0;
        }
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
    if (circuit.relief) {
      if (!overGap(circuit.relief, car.progress)) bottomOut(circuit, car.trackIndex, dt);
      const at = body.translation(), going = body.linvel();
      const flight = ride.grounded ? null : wasAirborne ? ride.flight : launch(circuit.relief, car.progress, car.speed, at.y, going.y, VEHICLE_PHYS.earthGravity);
      if (flight && !ride.flight) body.setLinvel({ x: going.x, y: flight.climb, z: going.z }, true);
      ride.flight = flight;
      body.setGravityScale(flight?.gravityScale ?? VEHICLE_PHYS.gravityScale, true);
      if (flight) {
        const sample = sampleAt(circuit, car.trackIndex), held = body.linvel(), lean = quatToEulerYXZ(body.rotation()), spin = body.angvel();
        const drift = held.x * sample.nx + held.z * sample.nz;
        const wanted = -((at.x - sample.x) * sample.nx + (at.z - sample.z) * sample.nz) * RIG.flightCentre;
        const shift = damp(drift, wanted, RIG.flightSettle, dt) - drift;
        body.setLinvel({ x: held.x + sample.nx * shift, y: held.y, z: held.z + sample.nz * shift }, true);
        const ahead = Math.atan2(sample.tx, sample.tz);
        body.setRotation(quatFromEulerYXZ(lean.yaw + damp(0, wrapAngle(ahead - lean.yaw), RIG.flightSettle, dt), lean.pitch, lean.roll), true);
        body.setAngvel({ x: spin.x, y: damp(spin.y, 0, RIG.flightSettle, dt), z: spin.z }, true);
      }
      const deck = ride.flight && deckStruck(circuit.relief, car.progress + spec.halfLength, locate(circuit, at.x, at.z, car.trackIndex).progress + spec.halfLength, at.y);
      if (deck && ride.flight) {
        const sample = sampleAt(circuit, car.trackIndex), held = body.linvel(), closing = held.x * sample.tx + held.z * sample.tz, tumble = body.angvel();
        body.setLinvel({ x: held.x - sample.tx * closing * (1 + deck.bounce), y: Math.min(held.y, 0), z: held.z - sample.tz * closing * (1 + deck.bounce) }, true);
        body.setAngvel({ x: tumble.x + sample.tz * RIG.deckTumble, y: tumble.y, z: tumble.z - sample.tx * RIG.deckTumble }, true);
        ride.flight = { climb: 0, gravityScale: deck.gravityScale[1] };
        strikeCar(car, closing, -sample.tx, -sample.tz);
      }
      const guided = guideAlongRails(circuit, circuit.relief, car.trackIndex, at.x, at.z, going.x, going.z, spec.halfWidth, { yaw: quatToEulerYXZ(body.rotation()).yaw, halfLength: spec.halfLength });
      if (guided) {
        body.setTranslation({ x: guided.x, y: at.y, z: guided.z }, true);
        body.setLinvel({ x: guided.vx, y: body.linvel().y, z: guided.vz }, true);
        const along = quatToEulerYXZ(body.rotation());
        body.setRotation(quatFromEulerYXZ(damp(along.yaw, along.yaw + wrapAngle(guided.yaw - along.yaw), RIG.railAlign, dt), along.pitch, along.roll), true);
      }
      ride.guided = guided ? guided.closing : 0;
    }
    const pose = body.translation(), velocity = body.linvel();
    ride.bodyY = pose.y;
    ride.climb = velocity.y;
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
    ride.landingSpeed = wasAirborne && ride.grounded ? Math.max(0, -minVy) : 0;
    if (ride.landingSpeed > (circuit.relief?.hardLanding ?? DRIVE.hardLanding)) strikeCar(car, ride.landingSpeed * 0.5, 0, 0);
    const { yaw: facing, yawRate: turning } = car;
    if (fixtures?.step(car, dt)) {
      ride.bodyY = fixtures.lift?.y ?? pose.y;
      body.setTranslation({ x: car.x, y: ride.bodyY, z: car.z }, true);
      body.setLinvel({ x: car.vx, y: fixtures.lift?.climb ?? velocity.y, z: car.vz }, true);
      if (car.yaw !== facing) {
        const lean = quatToEulerYXZ(body.rotation());
        body.setRotation(quatFromEulerYXZ(car.yaw, lean.pitch, lean.roll), true);
      }
      if (car.yawRate !== turning) {
        const spin = body.angvel();
        body.setAngvel({ x: spin.x, y: car.yawRate, z: spin.z }, true);
        if (Math.abs(car.yawRate - turning) > RIG.knockTurn) spinHold = VEHICLE_PHYS.spinHoldSeconds;
      }
    }
    const lowest = Math.min(0, circuit.relief?.base(car.progress) ?? 0) - spec.maxRay;
    if ((pose.y < lowest && !(circuit.relief && overGap(circuit.relief, car.progress))) || !Number.isFinite(car.yaw)) {
      car.yaw = Number.isFinite(car.yaw) ? car.yaw : 0;
      reset(car, circuit);
    }
    followTrack(car, circuit, car.trackIndex);
    if (ride.guided > 0) {
      const sample = sampleAt(circuit, car.trackIndex), side = Math.sign(car.lateral);
      car.wallContact = true;
      car.wallNx = sample.nx * side;
      car.wallNz = sample.nz * side;
      if (ride.guided > RIG.railScrape && !(circuit.relief && guidedGently(circuit.relief, car.progress))) strikeCar(car, ride.guided * RIG.railImpact, car.wallNx, car.wallNz);
    }
    ride.rescued = false;
    const rescue = circuit.relief ? rescueAt(circuit.relief, car.progress, pose.y, wheelSurface(circuit, car.trackIndex, car.x, car.z)) : null;
    ride.sunk = rescue ? ride.sunk + dt : 0;
    if (rescue) {
      const falling = body.linvel(), held = M.exp(-RIG.sinkRate * dt);
      ride.grounded = false;
      body.setLinvel({ x: falling.x * held, y: damp(falling.y, -rescue.sinking, RIG.sinkRate, dt), z: falling.z * held }, true);
    }
    if (rescue && ride.sunk >= rescue.seconds) {
      const travelled = car.distance - car.progress;
      moveAlongTrack(car, circuit, rescue.station);
      car.distance = travelled + car.progress;
      car.vx = Math.sin(car.yaw) * rescue.speed;
      car.vz = Math.cos(car.yaw) * rescue.speed;
      repairCar(car);
      reset(car, circuit);
      ride.rescued = true;
    }
    if (!ride.grounded) car.drifting = false;
    finishCarStep(car, input, offRoad, drive, dt, ride.grounded, garage.tune);
    car.onRoad = onTarmac(circuit, car.progress, car.lateral);
  }
  return { step, reset, carry, ride, sampleRide, dispose: () => world.free() };
}
