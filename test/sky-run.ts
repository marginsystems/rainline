import * as THREE from 'three';
import { createCar, moveAlongTrack, resetToTrack, type CarInput, type CarState } from '../sim/car.ts';
import { createKeyboardDriver } from '../sim/circuit-driver.ts';
import { createCourseDrive } from '../sim/mirage/course-drive.ts';
import { MIRAGE_COAST } from '../sim/mirage/course.ts';
import { buildTrack, type Track } from '../sim/track.ts';
import { ChaseCamera } from '../src/camera/chase-camera.ts';
import { createRidePose } from '../src/ride-pose.ts';
import { confineToRoad, floorUnder, routeOf, type Route } from '../src/road-route.ts';

export interface SkyFrame {
  readonly car: CarState;
  readonly route: Route;
  readonly rig: ChaseCamera;
  readonly camera: THREE.PerspectiveCamera;
  readonly body: THREE.Object3D;
  readonly throttle: number;
  readonly cut: boolean;
}

export interface SkyFlight {
  readonly view?: string;
  readonly fps?: number;
  readonly aspect?: number;
  readonly from?: number;
  readonly until?: number;
  readonly speed?: number;
  readonly rollAt?: number;
  readonly resets?: readonly number[];
  readonly thumbs?: boolean;
}

const STEP = 1 / 120;
let seed = 7;
const steady = (): number => (seed = (seed * 16807 + 11) % 2147483647) / 2147483647;

export async function flySky({ view = 'chase', fps = 60, aspect = 16 / 9, from = 1150, until = 2330, speed = 55, rollAt = 0, resets = [], thumbs = false }: SkyFlight, seen: (frame: SkyFrame) => void): Promise<void> {
  const track = buildTrack(MIRAGE_COAST), drive = await createCourseDrive(track, true), car = createCar(track), pose = createRidePose(), rig = new ChaseCamera(), camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 2000), body = new THREE.Object3D();
  moveAlongTrack(car, track, from);
  drive.enter(car, 'bridge');
  car.x += 3 * Math.cos(car.yaw);
  car.z -= 3 * Math.sin(car.yaw);
  car.vx = Math.sin(car.yaw) * speed;
  car.vz = Math.cos(car.yaw) * speed;
  car.speed = car.forwardSpeed = speed;
  drive.reset(car);
  pose.reset(drive.ride);
  rig.floats = true;
  rig.cabin = body;
  rig.ride = drive.ride;
  rig.confine = (place) => confineToRoad(place, drive, car);
  rig.floor = (x, z) => floorUnder(x, z, drive, car);
  rig.film(`?view=${view}`, thumbs);
  rig.setMode('chase', car);
  const waiting = [...resets], pilots = new Map<Track, (car: CarState, dt: number) => CarInput>();
  for (let frames = 0, owed = 0; drive.stationOf(car) < until && frames < fps * 60; frames++) {
    const dt = Math.min(1 / fps, 0.1) * rig.pace;
    let throttle = 0;
    for (owed += dt; owed >= STEP - 1e-9; owed -= STEP) {
      const pilot = pilots.get(drive.circuit) ?? createKeyboardDriver(drive.circuit, { reactionSeconds: 0.1, pace: 1, drifts: false, tapSeconds: 0.1, tapPastMetres: 0, random: steady });
      pilots.set(drive.circuit, pilot);
      const steered = pilot(car, STEP), rolling = rollAt > 0 && car.progress > rollAt && car.progress < rollAt + 20;
      throttle = steered.throttle;
      pose.settle(drive.ride);
      drive.step(car, rolling ? { ...steered, handbrake: true, steer: 1 } : steered, track, STEP, 0);
    }
    const cut = car.progress >= (waiting[0] ?? Infinity);
    if (cut) {
      waiting.shift();
      resetToTrack(car, drive.circuit);
      drive.reset(car);
      pose.reset(drive.ride);
      rig.snapAfterRespawn(car);
    }
    body.position.set(car.x, 0, car.z);
    body.rotation.set(0, car.yaw, 0, 'YXZ');
    pose.pose(body, drive.circuit, car.trackIndex, drive.ride, car.speed, 1, dt);
    body.updateMatrixWorld(true);
    const route = routeOf(drive, car, car.x, car.z);
    rig.ride = drive.ride;
    rig.route = route;
    rig.update(camera, car, car.x, car.z, car.yaw, dt, body.position.y, pose.grade);
    camera.updateMatrixWorld(true);
    seen({ car, route, rig, camera, body, throttle, cut });
  }
  drive.dispose();
}
