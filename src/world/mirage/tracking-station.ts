import * as THREE from 'three';
import { clamp, lerp, mod, smoothstep, wrapAngle } from '../../../sim/math.ts';
import { COURSE_METRES, STATION } from '../../../sim/mirage/course.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { mirageAssets } from './assets.ts';
import type { MirageUniforms } from './finish.ts';
import { buildLampPoints, type LampSpot } from './lamp-points.ts';
import { landmarkSkin, shapeOf, type LandmarkModel, type SunShade } from './landmark-skin.ts';
import type { LandmarkMaker } from './landmarks.ts';
import { STATION_GROUND } from './station-ground.ts';

export const TRACKING_STATION = {
  name: 'tracking-station',
  turret: 19.75,
  dish: 11,
  rise: { lowest: 0.384, highest: 1.536 },
  bowl: { radius: 27, focus: 21.6, vertex: 6.6, soft: 0.9, skin: 0.7 },
  reach: 42,
  hiddenFrom: STATION.tunnelFrom + 40,
  hiddenTo: STATION.tunnelTo - 60,
  red: [2.4, 0.12, 0.06],
  warm: [1.9, 1.3, 0.72],
  lamps: { out: 0.06, above: 0.2, eaves: 3.16, metres: 3.4 },
} as const;

export const DISH_AIM = {
  pad: [-440, 600],
  padRise: 0.43,
  wake: { yaw: -0.9, rise: 0.2, from: -60, to: 430 },
  scan: { yaw: 0.13, rise: 0.045, pace: [0.16, 0.23] },
  swap: 520,
  gridFrom: 2400,
  climb: [[0, 0, 0.43], [130, 0, 0.44], [250, -0.04, 0.6], [420, -0.5, 0.76], [800, -1.05, 0.68], [1220, -1.4, 0.54], [1700, -1.51, 0.44]],
  fall: { from: 1180, to: 1440 },
  pace: { yaw: 0.07, rise: 0.06, ease: 0.8 },
  jumpMetres: 60,
} as const;

export interface DishPose {
  readonly yaw: number;
  readonly rise: number;
}

export interface DishState extends DishPose {
  readonly lap: number;
  readonly station: number;
}

const { bowl, lamps: FITTING, rise: LIMIT } = TRACKING_STATION, site = STATION_GROUND;
export const PAD_YAW = Math.atan2(DISH_AIM.pad[0] - site.x, DISH_AIM.pad[1] - site.z);

export function flightOf(lap: number, station: number): number {
  if (station < DISH_AIM.swap) return Math.max(0, lap - 1);
  return lap === 0 && station > DISH_AIM.gridFrom ? 0 : Math.max(1, lap);
}

function climbing(metres: number): DishPose {
  const { climb } = DISH_AIM;
  for (let i = 1; i < climb.length; i++) {
    const a = climb[i - 1], b = climb[i];
    if (!a || !b || metres > b[0]) continue;
    const share = smoothstep(a[0], b[0], metres);
    return { yaw: PAD_YAW + lerp(a[1], b[1], share), rise: lerp(a[2], b[2], share) };
  }
  const last = climb[climb.length - 1] ?? [0, 0, DISH_AIM.padRise];
  return { yaw: PAD_YAW + last[1], rise: last[2] };
}

export function dishGoal(lap: number, station: number, seconds: number): DishPose {
  const { scan, wake, padRise, swap, fall, climb } = DISH_AIM, flight = flightOf(lap, station), far = climb[climb.length - 1] ?? [0, 0, padRise];
  const sway: DishPose = { yaw: Math.sin(seconds * scan.pace[0]) * scan.yaw, rise: Math.sin(seconds * scan.pace[1]) * scan.rise };
  if (flight > 0 && flight % 2 === 1) {
    const { yaw, rise } = climbing(Math.max(0, (station < swap ? station + COURSE_METRES : station) - STATION.rampTo));
    return { yaw: yaw + sway.yaw * 0.5, rise: rise + sway.rise };
  }
  const down = flight === 0 || station < swap ? 1 : smoothstep(fall.from, fall.to, station);
  const early = flight === 0 ? 1 - smoothstep(wake.from, wake.to, station > swap ? station - COURSE_METRES : station) : 0;
  return { yaw: PAD_YAW + lerp(far[1], 0, down) + early * wake.yaw + sway.yaw, rise: lerp(far[2] + 0.5 * Math.sin(down * Math.PI), padRise, down) + early * wake.rise + sway.rise };
}

const eased = (now: number, away: number, pace: number, dt: number): number => now + clamp(away * (1 - Math.exp(-dt * DISH_AIM.pace.ease)), -pace * dt, pace * dt);

export function stepDish(before: DishState | null, lap: number, station: number, seconds: number, dt: number): DishState {
  const goal = dishGoal(lap, station, seconds), { pace, jumpMetres } = DISH_AIM;
  const moved = before ? Math.min(mod(station - before.station, COURSE_METRES), mod(before.station - station, COURSE_METRES)) : Infinity;
  if (!before || lap < before.lap || moved > jumpMetres) return { yaw: goal.yaw, rise: clamp(goal.rise, LIMIT.lowest, LIMIT.highest), lap, station };
  return { yaw: eased(before.yaw, wrapAngle(goal.yaw - before.yaw), pace.yaw, dt), rise: clamp(eased(before.rise, goal.rise - before.rise, pace.rise, dt), LIMIT.lowest, LIMIT.highest), lap, station };
}

const float = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export const BOWL_GLSL = `uniform mat4 uDish;
float bowlEdge(vec3 at, vec3 way, float far){
  vec2 over = at.xz + way.xz * far;
  return far > ${float(bowl.skin)} ? smoothstep(-${float(bowl.soft)}, ${float(bowl.soft)}, ${float(bowl.radius)} - length(over)) : 0.0;
}
float bowlShade(vec3 place){
  vec3 at = (uDish * vec4(place, 1.0)).xyz - vec3(0.0, ${float(bowl.vertex)}, 0.0), way = normalize(mat3(uDish) * uSunWay);
  float a = max(dot(way.xz, way.xz), 0.0001), b = 2.0 * dot(at.xz, way.xz) - ${float(bowl.focus * 4)} * way.y, c = dot(at.xz, at.xz) - ${float(bowl.focus * 4)} * at.y, inside = b * b - 4.0 * a * c;
  if (inside <= 0.0) return 1.0;
  float root = sqrt(inside);
  return 1.0 - max(bowlEdge(at, way, (-b - root) / (2.0 * a)), bowlEdge(at, way, (-b + root) / (2.0 * a)));
}`;

export function dishMatrix({ yaw, rise }: DishPose, into = new THREE.Matrix4()): THREE.Matrix4 {
  const spin = new THREE.Matrix4().makeRotationY(yaw), lift = new THREE.Matrix4().makeRotationX(Math.PI / 2 - rise);
  return into.makeTranslation(site.x, site.y + TRACKING_STATION.turret, site.z).multiply(spin).multiply(new THREE.Matrix4().makeTranslation(0, TRACKING_STATION.dish, 0)).multiply(lift);
}

export type StationPart = 'station' | 'turret' | 'dish';

const RIM = bowl.vertex + bowl.radius ** 2 / (4 * bowl.focus);

export const STATION_LAMPS: readonly (LampSpot & { readonly part: StationPart })[] = [
  { part: 'dish', at: [0.55, 28.35, 0], colour: TRACKING_STATION.red, metres: 5, pulse: 0 },
  ...[0, 1, 2, 3].map((quarter) => ({ part: 'dish', at: [Math.cos((quarter + 0.5) * Math.PI / 2) * (bowl.radius + FITTING.out), RIM + FITTING.above, Math.sin((quarter + 0.5) * Math.PI / 2) * (bowl.radius + FITTING.out)], colour: TRACKING_STATION.red, metres: FITTING.metres, pulse: 0.5 } as const)),
  { part: 'station', at: [-35, 15.55, -10.5], colour: TRACKING_STATION.red, metres: 3.2, pulse: 0.25 },
  ...([[-31, -9.85], [-26.5, -9.85], [-22, -9.85], [-31, -18.2], [-22, -18.2]] as const).map(([x, z]) => ({ part: 'station', at: [x, FITTING.eaves, z], colour: TRACKING_STATION.warm, metres: FITTING.metres } as const)),
  { part: 'turret', at: [0, 5.1, -12.3], colour: TRACKING_STATION.warm, metres: 3 },
];

interface Built {
  readonly root: THREE.Group;
  readonly turret: THREE.Object3D;
  readonly dish: THREE.Object3D;
}

function assemble(model: LandmarkModel, shared: MirageUniforms, shade: SunShade): Built {
  const root = new THREE.Group(), turret = new THREE.Group(), dish = new THREE.Group(), whole = landmarkSkin(model, shared, { name: 'tracking-station', shade }), thin = landmarkSkin(model, shared, { name: 'tracking-station-bars', bars: true, shade });
  root.position.set(site.x, site.y, site.z);
  turret.position.y = TRACKING_STATION.turret;
  dish.position.y = TRACKING_STATION.dish;
  turret.add(dish);
  root.add(turret);
  for (const [part, name] of [[root, 'station'], [turret, 'turret'], [dish, 'dish']] as const) {
    const solid = new THREE.Mesh(shapeOf(model, `${name}-solid`), whole), bars = new THREE.Mesh(shapeOf(model, `${name}-lattice`), thin);
    solid.castShadow = solid.receiveShadow = true;
    solid.name = name;
    bars.name = `${name}-bars`;
    for (const mesh of [solid, bars]) mesh.layers.set(UNREFLECTED_LAYER);
    solid.layers.enable(WATER_LAYER);
    part.add(solid, bars);
  }
  return { root, turret, dish };
}

export const buildTrackingStation: LandmarkMaker = ({ shared, stage }) => {
  const group = new THREE.Group(), uDish = { value: new THREE.Matrix4() }, { root, turret, dish } = assemble(mirageAssets().station, shared, { name: 'bowl', declare: BOWL_GLSL, share: 'bowlShade(vMirage)', uniforms: { uDish } });
  const lamps = buildLampPoints(STATION_LAMPS), parts: Readonly<Record<StationPart, THREE.Object3D>> = { station: root, turret, dish }, place = new THREE.Vector3();
  let state: DishState | null = null, seconds = 0;
  group.name = TRACKING_STATION.name;
  group.add(root, lamps.points);
  const turn = (lap: number, station: number, dt: number): void => {
    seconds += dt;
    state = stepDish(state, lap, station, seconds, dt);
    turret.rotation.y = state.yaw;
    dish.rotation.x = Math.PI / 2 - state.rise;
    root.updateMatrixWorld(true);
    uDish.value.copy(dish.matrixWorld).invert();
  };
  turn(0, 0, 0);
  return {
    group,
    overlays: [group],
    update({ dt, lap, station, night }) {
      turn(lap, station, dt);
      root.visible = station < TRACKING_STATION.hiddenFrom || station > TRACKING_STATION.hiddenTo;
      lamps.update(root.visible ? night : 0, seconds, stage.drawnSize().height);
      if (!lamps.points.visible) return;
      STATION_LAMPS.forEach(({ part, at }, index) => lamps.move(index, place.set(...at).applyMatrix4(parts[part].matrixWorld)));
    },
  };
};
