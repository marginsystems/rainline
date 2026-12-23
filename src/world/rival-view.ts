import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clamp, damp, lerp, wrapAngle } from '../../sim/math.ts';
import { RIVALS, type Rival } from '../../sim/mirage/rivals.ts';
import { frameAlong, sampleAt, type Track, type TrackFrame } from '../../sim/track.ts';
import type { OfferExhaust } from '../fx/near-exhaust.ts';
import { SHUTTER, type Mover } from '../render/camera-shutter.ts';
import { HEADLIGHT_DAY, headlightShare } from '../render/headlight-daylight.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { BARE, COAT, coat, createCoatUniforms, type CoatUniforms, type Dressing } from './car-coat.ts';
import { softenGlints } from './car-glint.ts';
import { loadMarks, MARK_CELLS, MARKS } from './car-marks.ts';
import { CAR_LOOK, paintById } from './car-model.ts';
import { createPaintShop, type PaintShop } from './car-paint.ts';
import { CARBON, CLEAR, LENS, TAIL_LAMP, UNDERTRAY } from './car-rear.ts';
import { cockpit } from './coupe.ts';
import { openPack } from './mirage/pack.ts';
import { RIVAL_PACK, type RivalNote } from './rival-pack.ts';
import { contactShadowTexture, headlightBeamTexture, tailGlowTexture } from './textures.ts';
import { groundPitch, groundUnder } from './traffic-view.ts';

export const RIVAL_LOOK = {
  paints: ['afterdark', 'riptide', 'highnoon', 'faultline'],
  shadowed: ['Paint', 'Accent', 'Shell', 'Bumper', 'Trim', 'Graphite', 'Undertray', 'Tyre', 'Rim', 'LampHousing'],
  clear: ['Glass', 'EngineGlass', 'Optic'],
  wheelbase: 2.65,
  steerMax: 0.36,
  steerRate: 12,
  steerPerSwerve: 0.7,
  squatPerAccel: 0.0019,
  squatMax: 0.034,
  squatRate: 7,
  heaveSpring: 210,
  heaveDamping: 17,
  heavePerFall: 0.075,
  heaveMax: 0.055,
  droop: 0.06,
  droopRate: 9,
  poolFade: 0.7,
  splashDayShare: 0.3,
  brakeRate: 18,
  pipe: [0.091, 0.401, -2.024],
  plain: { color: 0x0b0c0e, roughness: 0.5 },
  shadowOrder: -4,
  lightOrder: -6,
  deckFloor: -1,
  accelRange: [-20, 14],
  steerSpeed: 8,
  steerPerSpin: 0.6,
  heaveKick: 1.3,
  longestBeat: 1 / 30,
} as const;

const DRESSINGS: Readonly<Record<string, Dressing>> = {
  Accent: CARBON, Taillight: LENS, BrakeLens: LENS, Undertray: UNDERTRAY, TailCore: CLEAR, ReverseLight: CLEAR, Optic: CLEAR, Headlight: CLEAR,
  Caliper: CLEAR, Bumper: CLEAR, TipHousing: CLEAR, TipMetal: CLEAR, Soot: CLEAR, Slat: CLEAR,
};

interface Pose {
  distance: number;
  lateral: number;
  height: number;
  yaw: number;
  pitch: number;
  roll: number;
}

interface RivalCar {
  readonly root: THREE.Group;
  readonly chassis: THREE.Group;
  readonly ground: THREE.Group;
  readonly pivots: readonly { readonly pivot: THREE.Group; readonly spin: THREE.Group; readonly side: number; readonly front: boolean; readonly rest: number }[];
  readonly lit: ReadonlyMap<string, THREE.MeshStandardMaterial>;
  readonly shop: PaintShop;
  readonly coats: CoatUniforms;
  readonly pools: readonly { readonly material: THREE.MeshBasicMaterial; readonly kind: 'shadow' | 'beam' | 'splash' }[];
  readonly before: Pose;
  speed: number;
  squat: number;
  steer: number;
  brake: number;
  droop: number;
  heave: number;
  heaveRate: number;
  falling: number;
  airborne: boolean;
}

export interface RivalFrame {
  readonly alpha: number;
  readonly dt: number;
  readonly daylight: number;
  readonly glint: number | null;
  readonly exhaust?: OfferExhaust | undefined;
}

export interface RivalView {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Object3D[];
  readonly movers: readonly Mover[];
  spray(playerPaint: string): void;
  settle(rivals: readonly Rival[]): void;
  update(rivals: readonly Rival[], track: Track, frame: RivalFrame): void;
}

async function loadShapes(): Promise<{ note: RivalNote; shapes: ReadonlyMap<string, THREE.BufferGeometry> }> {
  const response = await fetch(RIVAL_PACK.file);
  if (!response.ok) throw new Error(`Could not load ${RIVAL_PACK.file}`);
  await MeshoptDecoder.ready;
  const pack = openPack<RivalNote>(await response.arrayBuffer(), MeshoptDecoder), shapes = new Map<string, THREE.BufferGeometry>();
  for (const { name } of pack.note.pieces) {
    const place = pack.part(`${name}-place`), count = place.length / 4, position = new Float32Array(count * 3), shade = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) position[i * 3 + k] = (place[i * 4 + k] ?? 0) * RIVAL_PACK.metresPerUnit;
      shade[i] = Math.round((place[i * 4 + 3] ?? 32767) / 32767 * 255);
    }
    const shape = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(position, 3);
    shape.setAttribute('position', at);
    shape.setAttribute('aRest', at);
    shape.setAttribute('normal', new THREE.BufferAttribute(pack.part(`${name}-way`), 4, true));
    shape.setAttribute('uv', new THREE.BufferAttribute(pack.part(`${name}-uv`), 2));
    shape.setAttribute('_ao', new THREE.BufferAttribute(shade, 1, true));
    shape.setIndex(new THREE.BufferAttribute(pack.part(`${name}-index`), 1));
    shape.computeBoundingSphere();
    shapes.set(name, shape);
  }
  return { note: pack.note, shapes };
}

async function plainMarks(): Promise<THREE.DataTexture> {
  const marks = await loadMarks(), [left, top, width, height] = MARK_CELLS.number.box, { data } = marks.image;
  if (data) for (let row = top; row < top + height; row++) data.fill(0, row * MARKS.width + left, row * MARKS.width + left + width);
  marks.needsUpdate = true;
  return marks;
}

function materialsOf(source: THREE.Object3D): ReadonlyMap<string, THREE.MeshStandardMaterial> {
  const found = new Map<string, THREE.MeshStandardMaterial>();
  source.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    for (const material of [child.material].flat()) if (material instanceof THREE.MeshStandardMaterial && !found.has(material.name)) found.set(material.name, material);
  });
  return found;
}

function pool(map: THREE.Texture, size: readonly [number, number], z: number, order: number, colour?: readonly [number, number, number]): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: order, polygonOffsetUnits: order, ...(colour ? { color: new THREE.Color().setRGB(...colour), blending: THREE.AdditiveBlending } : {}) });
  const shape = new THREE.PlaneGeometry(...size).rotateX(-Math.PI / 2), mesh = new THREE.Mesh(z > 0 ? shape.rotateY(Math.PI) : shape, material);
  mesh.position.set(0, colour ? CAR_LOOK.overlayHeight : CAR_LOOK.shadowHeight, z);
  mesh.layers.set(UNREFLECTED_LAYER);
  return mesh;
}

export async function loadRivalView(source: THREE.Object3D): Promise<RivalView> {
  const [{ note, shapes }, marks] = await Promise.all([loadShapes(), plainMarks()]);
  const originals = materialsOf(source), group = new THREE.Group(), overlays: THREE.Object3D[] = [], pilot = new THREE.Group();
  const tracked: { readonly from: THREE.MeshStandardMaterial; readonly to: THREE.MeshStandardMaterial }[] = [];
  const shadowMap = contactShadowTexture(), beamMap = headlightBeamTexture(), splashMap = tailGlowTexture();
  cockpit(pilot);

  const build = (): RivalCar => {
    const root = new THREE.Group(), chassis = new THREE.Group(), ground = new THREE.Group(), coats = createCoatUniforms(), shop = createPaintShop(marks), lit = new Map<string, THREE.MeshStandardMaterial>();
    root.rotation.order = ground.rotation.order = 'YXZ';
    root.add(chassis);
    chassis.add(pilot.clone());
    const dress = (name: string): THREE.MeshStandardMaterial => {
      const ready = lit.get(name), from = originals.get(name);
      if (ready) return ready;
      const material = from ? from.clone() : new THREE.MeshStandardMaterial(RIVAL_LOOK.plain);
      material.name = name;
      coat(material, coats, name === 'Paint' ? shop.dressing : DRESSINGS[name] ?? BARE);
      if (from) tracked.push({ from, to: material });
      lit.set(name, material);
      return material;
    };
    const fit = (place: string, parent: THREE.Object3D): void => {
      for (const { name, part, material } of note.pieces) {
        const shape = shapes.get(name);
        if (part !== place || !shape) continue;
        const mesh = new THREE.Mesh(shape, dress(material)), clear = (RIVAL_LOOK.clear as readonly string[]).includes(material);
        mesh.castShadow = (RIVAL_LOOK.shadowed as readonly string[]).includes(material);
        mesh.receiveShadow = !clear;
        parent.add(mesh);
        if (clear) overlays.push(mesh);
      }
    };
    fit('body', chassis);
    const pivots = RIVAL_PACK.wheels.flatMap((place) => [-1, 1].map((side) => {
      const [x, y, z] = note.hubs[place], pivot = new THREE.Group(), spin = new THREE.Group();
      pivot.position.set(Math.abs(x) * side, y, z);
      pivot.add(spin);
      fit(place, spin);
      root.add(pivot);
      return { pivot, spin, side, front: place === 'front', rest: y };
    }));
    const shadow = pool(shadowMap, CAR_LOOK.shadowSize, 0, RIVAL_LOOK.shadowOrder), beam = pool(beamMap, CAR_LOOK.beamSize, CAR_LOOK.beamStartZ + CAR_LOOK.beamSize[1] / 2, RIVAL_LOOK.lightOrder, CAR_LOOK.beamColour), splash = pool(splashMap, CAR_LOOK.tailSplashSize, CAR_LOOK.tailSplashZ, RIVAL_LOOK.lightOrder, CAR_LOOK.tailColour);
    ground.add(shadow, beam, splash);
    overlays.push(shadow, beam, splash);
    group.add(root, ground);
    return {
      root, chassis, ground, pivots, lit, shop, coats, before: { distance: 0, lateral: 0, height: 0, yaw: 0, pitch: 0, roll: 0 },
      pools: [{ material: shadow.material, kind: 'shadow' }, { material: beam.material, kind: 'beam' }, { material: splash.material, kind: 'splash' }],
      speed: 0, squat: 0, steer: 0, brake: 0, droop: 0, heave: 0, heaveRate: 0, falling: 0, airborne: false,
    };
  };
  const cars = RIVALS.grid.map(build), setGlint = softenGlints(cars.flatMap(({ lit }) => [...lit.values()]));
  const frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };

  const glow = (car: RivalCar, daylight: number): void => {
    const gain = lerp(1, TAIL_LAMP.day, daylight), levels: Readonly<Record<string, number>> = {
      TailCore: (TAIL_LAMP.core + TAIL_LAMP.coreBrake * car.brake) * gain, Taillight: (TAIL_LAMP.lens + TAIL_LAMP.lensBrake * car.brake) * gain, BrakeLens: CAR_LOOK.brakeEmissive * car.brake, ReverseLight: 0,
    };
    for (const [name, level] of Object.entries(levels)) {
      const material = car.lit.get(name);
      if (material) material.emissiveIntensity = level;
    }
  };

  return {
    group,
    overlays,
    movers: cars.map((car) => ({ key: car, matrix: car.root.matrixWorld, half: SHUTTER.carHalfExtents, centreY: SHUTTER.carCentreY })),
    spray(playerPaint) {
      const free = RIVAL_LOOK.paints.filter((id) => id !== playerPaint);
      cars.forEach((car, seat) => car.shop.spray(paintById(free[seat] ?? null)));
    },
    settle(rivals) {
      rivals.forEach((rival, seat) => {
        const car = cars[seat];
        if (car) Object.assign(car.before, { distance: rival.distance, lateral: rival.lateral, height: rival.height, yaw: rival.yaw, pitch: rival.pitch, roll: rival.roll });
      });
    },
    update(rivals, track, { alpha, dt, daylight, glint, exhaust }) {
      setGlint(glint);
      for (const { from, to } of tracked) {
        to.envMap = from.envMap;
        to.envMapIntensity = from.envMapIntensity;
        to.roughness = from.roughness;
        if (to instanceof THREE.MeshPhysicalMaterial && from instanceof THREE.MeshPhysicalMaterial) to.clearcoatRoughness = from.clearcoatRoughness;
      }
      for (const [seat, rival] of rivals.entries()) {
        const car = cars[seat];
        if (!car) continue;
        const { root, chassis, ground, before } = car, look = RIVAL_LOOK;
        const distance = lerp(before.distance, rival.distance, alpha), lateral = lerp(before.lateral, rival.lateral, alpha), height = lerp(before.height, rival.height, alpha);
        frameAlong(track, distance, frame);
        const facing = Math.atan2(frame.tx, frame.tz), yaw = facing + before.yaw + wrapAngle(rival.yaw - before.yaw) * alpha, surface = groundUnder(track, distance, lateral);
        root.position.set(frame.x + frame.nx * lateral, height, frame.z + frame.nz * lateral);
        root.rotation.set(lerp(before.pitch, rival.pitch, alpha), yaw, 0);
        ground.visible = surface > look.deckFloor;
        ground.position.set(root.position.x, surface, root.position.z);
        ground.rotation.set(groundPitch(track, distance, lateral, 1), yaw, 0);
        if (dt > 0) {
          const accel = clamp((rival.speed - car.speed) / dt, ...look.accelRange), curvature = sampleAt(track, Math.round(distance / track.spacing)).curvature;
          car.squat = damp(car.squat, clamp(-accel * look.squatPerAccel, -look.squatMax, look.squatMax), look.squatRate, dt);
          car.steer = damp(car.steer, clamp(curvature * look.wheelbase + rival.latVel / Math.max(rival.speed, look.steerSpeed) * look.steerPerSwerve - rival.spin * look.steerPerSpin, -look.steerMax, look.steerMax), look.steerRate, dt);
          car.brake = damp(car.brake, rival.braking ? 1 : 0, look.brakeRate, dt);
          car.droop = damp(car.droop, rival.airborne ? look.droop : 0, look.droopRate, dt);
          if (car.airborne && !rival.airborne) car.heaveRate -= Math.min(look.heaveKick, car.falling * look.heavePerFall);
          car.airborne = rival.airborne;
          car.falling = Math.max(0, -rival.climb);
          const beat = Math.min(dt, look.longestBeat);
          car.heaveRate += (-car.heave * look.heaveSpring - car.heaveRate * look.heaveDamping) * beat;
          car.heave = clamp(car.heave + car.heaveRate * beat, -look.heaveMax, look.heaveMax);
          car.speed = rival.speed;
        }
        chassis.position.y = car.heave;
        chassis.rotation.set(car.squat, 0, lerp(before.roll, rival.roll, alpha));
        for (const { pivot, spin, side, front, rest } of car.pivots) {
          pivot.position.y = rest - car.droop;
          pivot.rotation.y = (front ? car.steer : 0) + (side > 0 ? Math.PI : 0);
          spin.rotation.x = (spin.rotation.x - side * rival.speed * dt / rest) % (Math.PI * 2);
        }
        const near = clamp(1 - (height - surface) / look.poolFade, 0, 1), beamShare = headlightShare(daylight, HEADLIGHT_DAY.beamShare);
        for (const { material, kind } of car.pools) {
          material.opacity = near * (kind === 'shadow' ? CAR_LOOK.shadowOpacity : kind === 'beam' ? CAR_LOOK.beamOpacity * beamShare : lerp(CAR_LOOK.tailSplashIdleOpacity, CAR_LOOK.tailSplashBrakeOpacity, car.brake) * lerp(1, look.splashDayShare, clamp(daylight, 0, 1)));
        }
        car.coats.uCarNight.value = 1 - clamp(daylight, 0, 1);
        car.coats.uCarBrake.value = car.brake;
        car.coats.uCarTravel.value = distance % COAT.street.spacing;
        glow(car, daylight);
        root.updateMatrixWorld();
        exhaust?.(rival, { x: root.position.x, y: root.position.y, z: root.position.z, yaw, pitch: root.rotation.x, speed: rival.speed }, look.pipe);
      }
    },
  };
}
