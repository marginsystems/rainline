import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { worldAt } from '../../sim/mirage/world.ts';
import { CABIN, CABIN_FEEL, cabinShows } from '../camera/cabin-view.ts';
import { craftShown, shownRevs } from '../hud/speed-cluster.ts';
import type { Route } from '../road-route.ts';
import type { Rest } from '../render/gpu-rest.ts';
import type { InsideView } from '../render/inside-view.ts';
import { loadModel } from '../render/models.ts';
import { mirrorCoordinates, type RearView } from '../render/rear-view.ts';
import { MIRROR_LAYER } from '../render/reflection.ts';
import { Bonnet } from './cabin/bonnet.ts';
import { Driver } from './cabin/driver.ts';
import { keepDry } from './cabin/dry.ts';
import { Gauges } from './cabin/gauges.ts';
import { Bodywork, createHull, createLining } from './cabin/hull.ts';
import { CabinLight } from './cabin/light.ts';
import { panesOf } from './cabin/openings.ts';
import { lengthenPillars } from './cabin/pillar-foot.ts';
import { cabinPictures } from './cabin/pictures.ts';
import { ridePose, rideWith } from './cabin/ride.ts';
import { createCoats, sheetMarks } from './cabin/trim.ts';
import { veilShade } from './cabin/veil.ts';
import { Windscreen } from './cabin/windscreen.ts';
import { paintById } from './car-model.ts';

export const COCKPIT = {
  url: 'models/cockpit.glb',
  font: '700 100px "Barlow Condensed"',
  mirrorTint: 0.86,
  order: { solid: -20, glass: 50, print: 51 },
  near: [0.3, 0.9],
  pauseMs: 60,
  loopSeconds: Math.PI * 200,
} as const;

export interface CockpitState {
  readonly steer: number;
  readonly rpm: number;
  readonly speedKmh: number;
  readonly boost: number;
  readonly route?: Pick<Route, 'station' | 'craft'> | undefined;
}

export interface CabinStage {
  readonly renderer: Pick<THREE.WebGLRenderer, 'initTexture'>;
  readonly rest: Rest;
  readonly rearView: Pick<RearView, 'target'>;
  readonly inside: InsideView;
  settleIn(root: THREE.Object3D): Promise<void>;
}

export interface Cockpit {
  readonly root: THREE.Group;
  warm(): Promise<void>;
  update(state: CockpitState, dt: number): void;
  setNight(night: number): void;
  setPaint(id: string): void;
  frame(eye: THREE.Vector3, car: THREE.Object3D, boarding: boolean): void;
}

type Dressed = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;

export function meshesByLook(scene: THREE.Object3D): ReadonlyMap<string, readonly Dressed[]> {
  const found = new Map<string, Dressed[]>();
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.Material)) return;
    found.set(object.material.name, [...found.get(object.material.name) ?? [], object]);
  });
  return found;
}

function part(scene: THREE.Object3D, name: string): THREE.Object3D {
  const found = scene.getObjectByName(name);
  if (!found) throw new Error(`the cabin has no ${name}`);
  return found;
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

export async function loadCockpit(stage: CabinStage): Promise<Cockpit> {
  const pictures = cabinPictures(), [{ scene }] = await Promise.all([loadModel(COCKPIT.url), pictures.loaded, document.fonts.load(COCKPIT.font).catch(() => [])]);
  const looks = meshesByLook(scene), first = (name: string): Dressed => {
    const [mesh] = looks.get(name) ?? [];
    if (!mesh) throw new Error(`the cabin has no ${name}`);
    return mesh;
  };
  looks.get('Trim')?.forEach(({ parent, geometry }) => { if (parent?.name === 'Cabin') lengthenPillars(geometry.getAttribute('position')); });
  const wheel = part(scene, 'Wheel'), panes = panesOf(scene), marks = sheetMarks(first('Trim').material);
  const light = new CabinLight(panes, { at: wheel.position.clone(), axis: new THREE.Vector3(0, 0, 1).applyQuaternion(wheel.quaternion) });
  const driver = new Driver(scene), gauges = new Gauges(), bonnet = new Bonnet(), glass = new Windscreen(panes, light.uniforms), bodywork = new Bodywork(), hull = createHull();
  const coats = createCoats(light, marks, pictures, gauges.lamps, driver.hands), mirror = new THREE.MeshBasicMaterial({ name: 'MirrorGlass', map: stage.rearView.target.texture, color: new THREE.Color().setScalar(COCKPIT.mirrorTint), fog: false });
  light.uniforms.uCabinHands.value = driver.palms;
  light.coat(gauges.material, gauges.dress);
  const wear = (name: string, dress: (mesh: Dressed) => THREE.Material): void => looks.get(name)?.forEach((mesh) => { mesh.material = dress(mesh); });
  wear('Trim', () => coats.trim);
  wear('Stitch', () => coats.stitch);
  wear('Glove', (mesh) => mesh.parent?.name === 'HandRight' ? coats.right : coats.left);
  wear('Gauges', () => gauges.material);
  wear('Body', () => bonnet.material);
  wear('MirrorGlass', ({ geometry }) => {
    geometry.setAttribute('uv', mirrorCoordinates(geometry.getAttribute('position')));
    return mirror;
  });
  const prints = [...(looks.get('Windscreen') ?? []).map((mesh) => glass.fit(mesh, false)), ...(looks.get('SideWindow') ?? []).map((mesh) => glass.fit(mesh, true))];
  const meshes = [...looks.values()].flat();
  for (const mesh of meshes) {
    mesh.layers.set(MIRROR_LAYER);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = mesh.name.startsWith('Glass') ? COCKPIT.order.glass : COCKPIT.order.solid;
  }
  for (const print of prints) {
    print.layers.set(MIRROR_LAYER);
    print.frustumCulled = false;
    print.renderOrder = COCKPIT.order.print;
  }

  const root = new THREE.Group(), holder = new THREE.Group(), seat = new THREE.Vector3(...CABIN.seat), eye = new THREE.Vector3(...CABIN.eye), spot = new THREE.Vector3();
  holder.position.copy(seat);
  holder.rotation.y = Math.PI;
  holder.add(scene);
  root.name = 'Cockpit view';
  root.add(holder, hull, createLining());
  root.visible = false;
  const needles = [['NeedleMain', 'main'], ['NeedleLeft', 'boost'], ['NeedleRight', 'heat']] as const, turning = needles.map(([name, angle]) => {
    const needle = part(scene, name);
    return { needle, angle, rest: needle.quaternion.clone() };
  });
  const out = new THREE.Vector3(0, 0, 1), turn = new THREE.Quaternion(), { inside } = stage;
  let speedKmh = 0, seconds = 0, passed = 0, night = 0, route: CockpitState['route'];

  return {
    root,
    async warm() {
      for (const texture of [...Object.values(pictures.of), gauges.sheet, gauges.glyphs]) {
        stage.renderer.initTexture(texture);
        await stage.rest();
        await pause(COCKPIT.pauseMs);
      }
      await stage.settleIn(root);
    },
    update(state, dt) {
      speedKmh = state.speedKmh;
      route = state.route;
      passed = dt;
      seconds = (seconds + dt) % COCKPIT.loopSeconds;
      gauges.update({ rpm: shownRevs(state), speedKmh, boost: state.boost, kind: craftShown(state) }, dt);
      driver.update({ steer: state.steer, speedKmh, gear: gauges.gear, jolt: CABIN_FEEL.jolt }, dt);
      for (const { needle, angle, rest } of turning) needle.quaternion.copy(rest).multiply(turn.setFromAxisAngle(out, -gauges.angles[angle]));
    },
    setNight(next) {
      night = next;
      light.setNight(next);
      gauges.setNight(next);
    },
    setPaint(id) {
      bonnet.spray(paintById(id));
    },
    frame(camera, car, boarding) {
      const away = spot.copy(eye).applyMatrix4(car.matrixWorld).distanceTo(camera), shows = cabinShows(away, boarding);
      if (root.visible && !shows.cabin) light.rest();
      bodywork.show(car, root, shows.body);
      root.visible = shows.cabin;
      hull.visible = !shows.body;
      inside.share = shows.cabin ? 1 - smoothstep(...COCKPIT.near, away) : 0;
      inside.shade = veilShade(away, boarding);
      if (!shows.cabin) {
        keepDry(null);
        return;
      }
      for (const print of prints) print.visible = inside.blurs;
      const station = gauges.follow(car.matrixWorld.elements[12] ?? 0, car.matrixWorld.elements[14] ?? 0, passed, route?.station);
      rideWith(root, eye, ridePose(CABIN_FEEL, seconds, speedKmh));
      keepDry(car, root);
      light.follow(holder, car, station, 1 - (route?.craft?.lead ?? 0));
      const { dusk, shelter } = station === null ? { dusk: 0, shelter: 0 } : worldAt(station);
      glass.update({ rain: inside.rain, night, dusk, shelter, speedKmh }, passed);
      passed = 0;
    },
  };
}
