import * as THREE from 'three';
import { lerp, mod, smoothstep } from '../../../sim/math.ts';
import { STATION } from '../../../sim/mirage/course.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import type { MirageUniforms } from './finish.ts';
import { buildLampPoints, type LampPoints, type LampSpot } from './lamp-points.ts';
import { landmarkSkin, loadLandmark, shapeOf, type LandmarkModel } from './landmark-skin.ts';
import type { LandmarkMaker } from './landmarks.ts';

export const PORT = {
  name: 'port',
  site: { x: -110.8, y: -7, z: 554, alongX: -0.8957, alongZ: 0.4447 },
  trolley: { y: 47.1, limits: [-24, 45] },
  hoist: { limits: [0, 32], bottom: -9.91 },
  cranes: [{ x: 25, ship: 24.95, over: 19.35, begin: 8 }, { x: 91.1, ship: 14.79, over: 19.35, begin: 57 }],
  quay: { z: -15, over: 31.75 },
  cycle: { seconds: 98, raised: 1, lift: [4, 17], out: [15, 32], land: [30, 49], raise: [53, 70], back: [68, 85], lower: [83, 98] },
  waitFrames: 45,
  fadeSeconds: 1.8,
  hiddenFrom: STATION.tunnelFrom + 40,
  hiddenTo: STATION.tunnelTo + 60,
  reach: 420,
} as const;

export const PORT_LAMPS = {
  mast: { colour: [3.4, 2.05, 0.92], metres: 11 },
  crane: { colour: [2.7, 2.2, 1.56], metres: 7 },
  deck: { colour: [2.7, 2.15, 1.5], metres: 6.5 },
  wall: { colour: [1.7, 1.08, 0.5], metres: 3.6 },
  street: { colour: [2.2, 1.35, 0.6], metres: 5 },
  red: { colour: [2.1, 0.1, 0.05], metres: 3.4 },
  green: { colour: [0.14, 1.3, 0.5], metres: 3 },
  white: { colour: [2.2, 2, 1.7], metres: 3.4 },
} as const;

export type PortLamp = readonly [kind: keyof typeof PORT_LAMPS, x: number, y: number, z: number, share: number];

export interface CranePose {
  readonly z: number;
  readonly drop: number;
}

export type Crane = (typeof PORT.cranes)[number];

export function craneAt(crane: Crane, seconds: number): CranePose {
  const { cycle, quay } = PORT, t = mod(seconds + crane.begin, cycle.seconds), over = (span: readonly [number, number]): number => smoothstep(...span, t);
  const away = over(cycle.out) - over(cycle.back), ship = t < cycle.lift[1] ? 1 - over(cycle.lift) : over(cycle.lower), landed = over(cycle.land) - over(cycle.raise);
  return { z: lerp(crane.ship, quay.z, away), drop: cycle.raised + (crane.over - cycle.raised) * ship + (quay.over - cycle.raised) * landed };
}

export function portMatrix(into = new THREE.Matrix4()): THREE.Matrix4 {
  const { x, y, z, alongX, alongZ } = PORT.site;
  return into.makeBasis(new THREE.Vector3(alongX, 0, alongZ), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-alongZ, 0, alongX)).setPosition(x, y, z);
}

export function lampsOf({ root }: LandmarkModel): readonly PortLamp[] {
  let lamps: readonly PortLamp[] = [];
  root.traverse(({ userData }) => { if (Array.isArray(userData.lamps)) lamps = userData.lamps as readonly PortLamp[]; });
  return lamps;
}

export function portLamps(lamps: readonly PortLamp[]): LampSpot[] {
  return lamps.map(([kind, x, y, z, share], index) => {
    const { colour, metres } = PORT_LAMPS[kind], held = Math.min(1.2, Math.sqrt(share));
    return { at: [x, y, z], colour, metres: metres * held, ...(kind === 'red' ? { pulse: (index % 3) / 3 } : {}) };
  });
}

interface BuiltPort {
  readonly root: THREE.Group;
  readonly lamps: LampPoints;
  move(seconds: number): void;
}

function assemble(model: LandmarkModel, shared: MirageUniforms, shown: THREE.IUniform<number>): BuiltPort {
  const root = new THREE.Group(), { cranes, trolley, reach } = PORT, drops = new THREE.InstancedBufferAttribute(new Float32Array(cranes.length), 1).setUsage(THREE.DynamicDrawUsage), matrix = new THREE.Matrix4();
  root.applyMatrix4(portMatrix());
  const around = new THREE.Sphere(new THREE.Vector3(0, trolley.y / 2, 0), reach);
  const show = (mesh: THREE.Mesh, name: string): void => {
    mesh.name = name;
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    root.add(mesh);
  };
  show(new THREE.Mesh(shapeOf(model, 'port-solid'), landmarkSkin(model, shared, { name: 'port', shown })), 'port');
  show(new THREE.Mesh(shapeOf(model, 'port-lattice'), landmarkSkin(model, shared, { name: 'port-bars', bars: true, shown })), 'port-bars');
  const movers = ([['mover-solid', false], ['mover-lattice', true]] as const).map(([name, bars]) => {
    const geometry = shapeOf(model, name), mesh = new THREE.InstancedMesh(geometry, landmarkSkin(model, shared, { name: `port-${name}`, bars, hangs: true, shown }), cranes.length);
    geometry.setAttribute('aDrop', drops);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.boundingSphere = around;
    show(mesh, name);
    return mesh;
  });
  const lamps = buildLampPoints(portLamps(lampsOf(model)));
  root.add(lamps.points);
  root.updateMatrixWorld(true);
  return {
    root, lamps,
    move(seconds) {
      cranes.forEach((crane, index) => {
        const { z, drop } = craneAt(crane, seconds);
        matrix.makeTranslation(crane.x, trolley.y, z);
        drops.setX(index, drop);
        for (const mesh of movers) mesh.setMatrixAt(index, matrix);
      });
      drops.needsUpdate = true;
      for (const mesh of movers) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export const buildPort: LandmarkMaker = ({ shared, stage }) => {
  const group = new THREE.Group(), shown = { value: 0 };
  let frames = 0, seconds = 0, port: BuiltPort | null = null;
  const start = async (): Promise<void> => {
    const built = assemble(await loadLandmark(PORT.name, ['base', 'surface', 'night']), shared, shown);
    built.move(seconds);
    group.add(built.root);
    await stage.settleIn(built.root);
    port = built;
  };
  group.name = PORT.name;
  return {
    group,
    overlays: [group],
    update({ dt, night, station }) {
      frames++;
      seconds += dt;
      if (frames === PORT.waitFrames) void start().catch((error: unknown) => console.error(error));
      if (!port) return;
      port.root.visible = station < PORT.hiddenFrom || station > PORT.hiddenTo;
      if (!port.root.visible) return;
      shown.value = Math.min(1, shown.value + dt / PORT.fadeSeconds);
      port.move(seconds);
      port.lamps.update(night * shown.value, seconds, stage.drawnSize().height);
    },
  };
};
