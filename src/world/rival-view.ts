import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../../sim/math.ts';
import { VOID } from '../../sim/mirage/course.ts';
import { freshParts, type CraftParts } from '../../sim/mirage/craft.ts';
import { LOOSE, type Loose } from '../../sim/mirage/rival-loose.ts';
import { footingOf } from '../../sim/mirage/rival-way.ts';
import { RIVALS, type Rival } from '../../sim/mirage/rivals.ts';
import type { WayName, Ways } from '../../sim/mirage/sky-way.ts';
import { sampleAt, type Track } from '../../sim/track.ts';
import { carHull } from '../../sim/world/car-hull.ts';
import { craftTurn } from '../camera/craft-view.ts';
import type { OfferExhaust } from '../fx/near-exhaust.ts';
import { SHUTTER, type Mover, type Rolling } from '../render/camera-shutter.ts';
import { castClose } from '../render/close-shadow.ts';
import { HEADLIGHT_DAY, headlightShare } from '../render/headlight-daylight.ts';
import { fetchParcel } from '../render/parcel.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { fadeReflections } from '../render/vehicle-probe.ts';
import { BARE, COAT, coat, createCoatUniforms, type CoatUniforms, type Dressing } from './car-coat.ts';
import { softenGlints } from './car-glint.ts';
import { leanAboutTheDoors } from './car-lean.ts';
import { loadMarks } from './car-marks.ts';
import { CAR_LOOK, paintById } from './car-model.ts';
import { createPaintShop, type PaintShop } from './car-paint.ts';
import { TAIL_LAMP } from './car-rear.ts';
import { carSuits } from './car-suit.ts';
import { DRY, worn as dusty } from './car-wear.ts';
import { cockpit } from './coupe.ts';
import { createCraftKit, loadCraftKits, type CraftKit, type CraftModel } from './craft-kit.ts';
import { foldWheel, type WheelFold } from './craft-pose.ts';
import { openPack } from './mirage/pack.ts';
import { racePaint, stradaLacquer } from './race-paint.ts';
import { createWear, wear, wearKind, type Wear } from './rival-damage.ts';
import { coatsFor, dressingsFor, lacquer, styleOf, type RivalStyle } from './rival-finish.ts';
import { createRivalAir, type RivalAir } from './rival-air.ts';
import { FINS, liftFins, type FinCut } from './rival-fins.ts';
import { fleetCar, START_NUMBER, type FleetCar } from './rival-fleet.ts';
import type { WheelPlace } from './rival-fx.ts';
import { RIVAL_PACK, type RivalFinish, type RivalNote, type RivalShape } from './rival-pack.ts';
import { footMaterial, footShadow, FOOT_SHADOW, sunShare, type FootMaterial } from './rival-shadow.ts';
import { headlightBeamTexture, tailGlowTexture } from './textures.ts';
import { groundBank, groundPitch, groundUnder } from './traffic-view.ts';
import { createTyreLoads, pressTyre, softTyre, TYRE, tyreShapeOf, tyreSink, type TyreLoads, type TyreSkin } from './tyre-squash.ts';
import { createWheelSpin, discMesh, FORGED, meltable, partWheel, spokesOf, spunDisc, spunShape, spunSpokes, type PartedWheel, type WheelSpin } from './wheel-spin.ts';

export const RIVAL_LOOK = {
  paints: ['afterdark', 'riptide', 'highnoon', 'faultline'],
  shadowed: ['Paint', 'Accent', 'Shell', 'Bumper', 'Trim', 'Graphite', 'Undertray', 'Tyre', 'Rim', 'LampHousing'],
  clear: ['Glass', 'EngineGlass', 'BayGlass', 'Optic'],
  whole: ['Tyre', 'Rim'],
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
  droop: 0.1,
  droopRate: 9,
  poolFade: 0.7,
  shadowFade: [0.1, 3.4],
  splash: { size: [2.4, 4.2], back: -4.05, idle: 0.12, braked: 0.18, dayShare: 0.04, spill: { size: 128, centres: [0.24, 0.76], centreY: 0.66, reach: 0.5, stretch: 1.3, width: 0.42 } },
  beamWet: { share: 0.3, full: 0.3 },
  brakeRate: 18,
  plain: { color: 0x0b0c0e, roughness: 0.5 },
  finishes: { TipMetal: { colour: 0xcecbc7, metalness: 0.95, roughness: 0.24 } },
  lampByDay: 0.55,
  glint: 2,
  sunGlint: 1.5,
  shadowOrder: -4,
  lightOrder: -6,
  deckFloor: VOID / 2,
  accelRange: [-20, 14],
  steerSpeed: 8,
  steerPerSpin: 0.6,
  heaveKick: 1.3,
  longestBeat: 1 / 30,
  craftTrim: { drift: 14, climb: 0.3, rate: 7 },
} as const;

const STRADA_SHAPE: RivalShape = { pipe: [0.091, 0.401, -2.024], pilot: [0, 0, 0], half: SHUTTER.carHalfExtents, middle: SHUTTER.carCentreY };

export const finishesOf = ({ finishes }: Pick<RivalNote, 'finishes'>, style?: Pick<RivalStyle, 'finishes'>): Readonly<Record<string, RivalFinish>> => ({ ...RIVAL_LOOK.finishes, ...finishes, ...style?.finishes });

export const rollingOn = ({ front: [, frontRadius, frontAlong], rear: [, rearRadius, rearAlong] }: RivalNote['hubs']): Rolling => ({ wheels: new THREE.Vector4(frontAlong, frontRadius, rearAlong, rearRadius), rates: new THREE.Vector2() });

interface Pose {
  way: WayName;
  distance: number;
  metres: number;
  lateral: number;
  x: number;
  z: number;
  height: number;
  yaw: number;
  pitch: number;
  roll: number;
  bank: number;
  spun: number;
  returns: number;
}

const spunBy = (craft: Rival['craft']): number => craftTurn(craft) - craft.roll;

const poseOf = ({ way, along, distance, lateral, height, pitch, roll, bank, returns, craft, body: { x, z, yaw } }: Rival): Pose => (
  { way, distance, metres: way === 'sky' ? along : distance, lateral, x, z, height, yaw, pitch, roll, bank, spun: spunBy(craft), returns }
);

interface RivalModel {
  readonly note: RivalNote;
  readonly shapes: ReadonlyMap<string, THREE.BufferGeometry>;
}

interface RivalCar {
  readonly shape: RivalShape;
  readonly wheelbase: number;
  readonly root: THREE.Group;
  readonly chassis: THREE.Group;
  readonly ground: THREE.Group;
  readonly pivots: readonly { readonly pivot: THREE.Group; readonly spin: THREE.Group; readonly skin: TyreSkin | null; readonly side: number; readonly front: boolean; readonly rest: number; readonly beside: number }[];
  readonly loads: TyreLoads;
  readonly outfit: (models: ReadonlyMap<string, CraftModel>) => CraftKit | null;
  readonly trim: { steer: number; climb: number };
  readonly air: RivalAir;
  readonly lit: ReadonlyMap<string, THREE.MeshStandardMaterial>;
  readonly shop: PaintShop;
  readonly coats: CoatUniforms;
  readonly worn: Wear;
  readonly treads: THREE.Vector4;
  readonly parts: CraftParts;
  readonly rolling: Rolling;
  readonly spins: { readonly front: WheelSpin; readonly rear: WheelSpin };
  readonly lamp: number;
  readonly foot: FootMaterial;
  readonly pools: readonly { readonly material: THREE.MeshBasicMaterial; readonly kind: 'shadow' | 'beam' | 'splash' }[];
  before: Pose;
  returns: number;
  speed: number;
  squat: number;
  steer: number;
  brake: number;
  droop: number;
  aloft: number;
  craft: CraftKit | null;
  heave: number;
  heaveRate: number;
  falling: number;
  airborne: boolean;
}

export interface RivalFrame {
  readonly alpha: number;
  readonly dt: number;
  readonly daylight: number;
  readonly wet: number;
  readonly glint: number | null;
  readonly ways?: Ways | null | undefined;
  readonly exhaust?: OfferExhaust | undefined;
}

export interface RivalView {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Object3D[];
  readonly movers: readonly Mover[];
  readonly wheels: readonly (readonly WheelPlace[])[];
  spray(playerPaint: string): void;
  fitCraft(settleIn: (part: THREE.Object3D) => Promise<void>): Promise<void>;
  settle(rivals: readonly Rival[]): void;
  update(rivals: readonly Rival[], track: Track, frame: RivalFrame): void;
}

export const beamOnRoad = (daylight: number, wet: number): number =>
  headlightShare(daylight, HEADLIGHT_DAY.beamShare) * lerp(1, RIVAL_LOOK.beamWet.share, smoothstep(0, RIVAL_LOOK.beamWet.full, wet));

export function wheelPace(pace: number, front: boolean, loose: Pick<Loose, 'phase' | 'front' | 'rear'> | null): number {
  if (!loose) return pace;
  if (front) return pace * (1 - loose.front);
  return loose.phase === 'gather' ? pace + LOOSE.wheelspin * loose.rear : pace * (1 - loose.rear);
}

async function loadShapes(file: string, fins?: FinCut): Promise<RivalModel> {
  const [bytes] = await Promise.all([fetchParcel(file), MeshoptDecoder.ready]);
  const pack = openPack<RivalNote>(bytes, MeshoptDecoder), shapes = new Map<string, THREE.BufferGeometry>();
  for (const { name, material } of pack.note.pieces) {
    const place = pack.part(`${name}-place`), count = place.length / 4, position = new Float32Array(count * 3), shade = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++) position[i * 3 + k] = (place[i * 4 + k] ?? 0) * RIVAL_PACK.metresPerUnit;
      shade[i] = Math.round((place[i * 4 + 3] ?? 32767) / 32767 * 255);
    }
    if (fins && material === FINS.material) liftFins(position, fins);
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

function standardMaterials(source: THREE.Object3D): ReadonlySet<THREE.MeshStandardMaterial> {
  const found = new Set<THREE.MeshStandardMaterial>();
  source.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    for (const material of [child.material].flat()) if (material instanceof THREE.MeshStandardMaterial) found.add(material);
  });
  return found;
}

function materialsOf(source: THREE.Object3D): ReadonlyMap<string, THREE.MeshStandardMaterial> {
  const found = new Map<string, THREE.MeshStandardMaterial>();
  for (const material of standardMaterials(source)) if (!found.has(material.name)) found.set(material.name, material);
  return found;
}

const poolLight = (map: THREE.Texture, order: number, colour: readonly [number, number, number]): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: order, polygonOffsetUnits: order, color: new THREE.Color().setRGB(...colour), blending: THREE.AdditiveBlending });

function pool(material: THREE.MeshBasicMaterial, size: readonly [number, number], z: number, height: number): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const shape = new THREE.PlaneGeometry(...size).rotateX(-Math.PI / 2), mesh = new THREE.Mesh(z > 0 ? shape.rotateY(Math.PI) : shape, material);
  mesh.position.set(0, height, z);
  mesh.layers.set(UNREFLECTED_LAYER);
  return mesh;
}

export async function loadRivalView(source: THREE.Object3D): Promise<RivalView> {
  const seats = RIVALS.grid.map((_, seat) => fleetCar(seat)), files = [...new Set(seats.map(({ file }) => file))];
  const [marks, ...loaded] = await Promise.all([loadMarks(START_NUMBER), ...files.map((file) => loadShapes(file, seats.find((seat) => seat.file === file)?.fins))]);
  const originals = materialsOf(source), fold: WheelFold = { turn: 0, inward: 0, up: 0 }, group = new THREE.Group(), overlays: THREE.Object3D[] = [], pilot = new THREE.Group();
  const tracked: { readonly from: THREE.MeshStandardMaterial; readonly to: THREE.MeshStandardMaterial; readonly kept: boolean }[] = [], paint = originals.get('Paint');
  const beamMap = headlightBeamTexture(), splashMap = tailGlowTexture(RIVAL_LOOK.splash.spill);
  cockpit(pilot);
  softenGlints([...standardMaterials(pilot)]);

  const build = ({ note, shapes }: RivalModel, { id, tail, craft: fit }: FleetCar, seat: number): RivalCar => {
    const { shape: outline = STRADA_SHAPE, hubs } = note, style = styleOf(id), finishes = finishesOf(note, style), driver = pilot.clone(), skins = new Map<THREE.Object3D, TyreSkin>(), hull = carHull(id), worn = createWear(hull, hubs);
    const root = new THREE.Group(), chassis = new THREE.Group(), ground = new THREE.Group(), coats = createCoatUniforms(tail, style.gloss), coatOf = coatsFor(coats, style), shop = createPaintShop(marks), dressing = dressingsFor(style, shop.dressing), suits = carSuits(shop.dressing, racePaint(shop.dressing, stradaLacquer(shop.dressing, DRY, CAR_LOOK), dressing('Paint'), true), dusty(BARE, DRY, CAR_LOOK.dusty.blacks)), lit = new Map<string, THREE.MeshStandardMaterial>();
    root.rotation.order = ground.rotation.order = 'YXZ';
    root.add(chassis);
    driver.position.set(...outline.pilot);
    chassis.add(driver);
    const dress = (name: string, slot = name, soften?: (material: THREE.MeshStandardMaterial) => void, finish: (base: Dressing) => Dressing = (base) => base): THREE.MeshStandardMaterial => {
      const ready = lit.get(slot), from = originals.get(name);
      if (ready) return ready;
      const own = finishes[name], material = own ? new THREE.MeshPhysicalMaterial({ color: own.colour, metalness: own.metalness, roughness: own.roughness, clearcoat: own.clearcoat ?? 0, clearcoatRoughness: CAR_LOOK.coatRoughnessFloor }) : from ? from.clone() : new THREE.MeshStandardMaterial(RIVAL_LOOK.plain);
      material.name = name;
      const kept = lacquer(material, style);
      soften?.(material);
      const plain = finish(name === 'Paint' ? suits.paint : dressing(name)), fitted = suits.suit(material)?.cut(plain) ?? plain, like = from && !own ? { from, kept } : paint && { from: paint, kept: true };
      if (like) {
        fadeReflections(material);
        tracked.push({ ...like, to: material });
      }
      coat(material, coatOf(name), fitted);
      if (!(RIVAL_LOOK.whole as readonly string[]).includes(name)) wear(material, worn.uniforms, wearKind(name), fitted.wears);
      lit.set(slot, material);
      return material;
    };
    const put = (place: string, parent: THREE.Object3D): void => {
      for (const { name, part, material } of note.pieces) {
        const shape = shapes.get(name);
        if (part !== place || !shape || style.drawn.includes(material)) continue;
        const mesh = new THREE.Mesh(shape, material === TYRE.material ? dress(material, `${material}-${parent.id}`, (bare) => skins.set(parent, softTyre(bare, tyreShapeOf(shape)))) : dress(material)), clear = (RIVAL_LOOK.clear as readonly string[]).includes(material);
        mesh.castShadow = (RIVAL_LOOK.shadowed as readonly string[]).includes(material);
        castClose(mesh, root, seat + 1);
        mesh.receiveShadow = !clear;
        parent.add(mesh);
        if (clear) overlays.push(mesh);
      }
    };
    const spins = { front: createWheelSpin(), rear: createWheelSpin() }, discs = new Map<string, THREE.BufferGeometry>(), parts = new Map<THREE.BufferGeometry, PartedWheel>();
    const blur = (place: 'front' | 'rear', pivot: THREE.Object3D, spin: THREE.Object3D): void => {
      const spokes = spokesOf(`${id}-${place}`);
      if (!spokes) return;
      const shape = discs.get(place) ?? spunShape(spokes);
      discs.set(place, shape);
      for (const mesh of [...spin.children]) {
        if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.Material) || mesh.material.name !== FORGED.spokes || !(mesh.geometry instanceof THREE.BufferGeometry)) continue;
        const whole = mesh.geometry, parted = parts.get(whole) ?? partWheel(whole, spokes.open);
        parts.set(whole, parted);
        meltable(mesh, dress(FORGED.spokes, `${FORGED.spokes}-${place}`, undefined, (base) => spunSpokes(base, spins[place], spokes)), spins[place], parted);
      }
      const disc = discMesh(shape, dress(FORGED.spokes, `${FORGED.spokes}-${place}-spun`, undefined, (base) => spunDisc(base, spins[place], spokes)));
      pivot.add(disc);
      overlays.push(disc);
    };
    put('body', chassis);
    const outfit: RivalCar['outfit'] = (models) => {
      const model = models.get(id);
      if (!model) return null;
      const kit = createCraftKit(model, (name) => {
        const from = originals.get(name) ?? new THREE.MeshPhysicalMaterial(RIVAL_LOOK.plain), bare = from.clone(), kept = lacquer(bare, style), plain = name === 'Paint' ? suits.paint : dressing(name);
        tracked.push({ from, to: bare, kept });
        return { bare, fitted: suits.suit(bare)?.cut(plain) ?? plain, harm: worn.uniforms };
      }, coatOf, { root, view: seat + 1, ...(fit ? { fit } : {}) });
      chassis.add(kit.group);
      return kit;
    };
    const pivots = RIVAL_PACK.wheels.flatMap((place) => [-1, 1].map((side) => {
      const [x, y, z] = hubs[place], pivot = new THREE.Group(), spin = new THREE.Group();
      pivot.position.set(Math.abs(x) * side, y, z);
      pivot.add(spin);
      put(place, spin);
      blur(place, pivot, spin);
      root.add(pivot);
      return { pivot, spin, skin: skins.get(spin) ?? null, side, front: place === 'front', rest: y, beside: Math.abs(x) * side };
    }));
    const { overlayHeight, shadowHeight, shadowOpacity } = CAR_LOOK, foot = footMaterial(footShadow(hull, hubs), shadowOpacity, 1, RIVAL_LOOK.shadowOrder);
    const shadow = pool(foot.material, FOOT_SHADOW.size, 0, shadowHeight), beam = pool(poolLight(beamMap, RIVAL_LOOK.lightOrder, CAR_LOOK.beamColour), CAR_LOOK.beamSize, CAR_LOOK.beamStartZ + CAR_LOOK.beamSize[1] / 2, overlayHeight), splash = pool(poolLight(splashMap, RIVAL_LOOK.lightOrder, CAR_LOOK.tailColour), RIVAL_LOOK.splash.size, RIVAL_LOOK.splash.back, overlayHeight);
    ground.add(shadow, beam, splash);
    overlays.push(shadow, beam, splash);
    group.add(root, ground);
    return {
      shape: outline, wheelbase: hubs.front[2] - hubs.rear[2], root, chassis, ground, pivots, loads: createTyreLoads(), outfit, trim: { steer: 0, climb: 0 }, air: createRivalAir(seat), lit, shop, coats, worn, treads: new THREE.Vector4(0, 0, 0, 0), parts: freshParts(), rolling: rollingOn(hubs), spins, lamp: style.lamp, foot, before: { way: 'bridge', distance: 0, metres: 0, lateral: 0, x: 0, z: 0, height: 0, yaw: 0, pitch: 0, roll: 0, bank: 0, spun: 0, returns: -1 },
      pools: [{ material: shadow.material, kind: 'shadow' }, { material: beam.material, kind: 'beam' }, { material: splash.material, kind: 'splash' }],
      returns: -1, speed: 0, squat: 0, steer: 0, brake: 0, droop: 0, aloft: 0, craft: null, heave: 0, heaveRate: 0, falling: 0, airborne: false,
    };
  };
  const cars = seats.flatMap((seat, at) => {
    const model = loaded[files.indexOf(seat.file)];
    return model ? [build(model, seat, at)] : [];
  }), setGlint = softenGlints(cars.flatMap(({ lit }) => [...lit.values()]));
  let setCraftGlint: ReturnType<typeof softenGlints> | null = null, craftFitting: Promise<void> | null = null;

  const glow = (car: RivalCar, daylight: number): void => {
    const gain = lerp(TAIL_LAMP.night, TAIL_LAMP.day * RIVAL_LOOK.lampByDay, daylight) * car.lamp, levels: Readonly<Record<string, number>> = {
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
    movers: cars.map((car) => ({ key: car, matrix: car.root.matrixWorld, half: car.shape.half, centreY: car.shape.middle, treads: car.treads, rolling: car.rolling, craft: car.parts })),
    wheels: cars.map(({ pivots }) => pivots.map(({ pivot }): WheelPlace => [pivot.position.x, pivot.position.z])),
    spray(playerPaint) {
      const free = RIVAL_LOOK.paints.filter((id) => id !== playerPaint);
      cars.forEach((car, seat) => car.shop.spray(seats[seat]?.paint ?? paintById(free[seat] ?? null)));
    },
    fitCraft(settleIn) {
      craftFitting ??= loadCraftKits('light', seats.map(({ id }) => id)).then(async (models) => {
        const fitted = cars.flatMap((car) => {
          const kit = car.outfit(models);
          return kit ? [{ car, kit }] : [];
        });
        setCraftGlint = softenGlints(fitted.flatMap(({ kit }) => [...kit.made.values()]));
        await Promise.all(fitted.map(async ({ car, kit }) => {
          await settleIn(kit.group);
          car.craft = kit;
        }));
      });
      return craftFitting;
    },
    settle(rivals) {
      rivals.forEach((rival, seat) => {
        const car = cars[seat];
        if (car) car.before = poseOf(rival);
      });
    },
    update(rivals, track, { alpha, dt, daylight, wet, glint, ways, exhaust }) {
      const sun = sunShare(group);
      const glare = glint === null ? null : glint * RIVAL_LOOK.glint, lacquered = lerp(1, RIVAL_LOOK.sunGlint, clamp(daylight, 0, 1));
      setGlint(glare, lacquered);
      setCraftGlint?.(glare, lacquered);
      for (const { from, to, kept } of tracked) {
        to.envMap = from.envMap;
        to.envMapIntensity = from.envMapIntensity;
        if (kept) continue;
        to.roughness = from.roughness;
        if (to instanceof THREE.MeshPhysicalMaterial && from instanceof THREE.MeshPhysicalMaterial) to.clearcoatRoughness = from.clearcoatRoughness;
      }
      for (const [seat, rival] of rivals.entries()) {
        const car = cars[seat];
        if (!car) continue;
        const { root, chassis, ground, before, worn } = car, look = RIVAL_LOOK, { body, loose, craft } = rival, share = before.returns === rival.returns ? alpha : 1, driving = craft.kind === 'car';
        const { track: road, metres } = footingOf(rival, track, ways), kept = before.way === rival.way ? share : 1, along = lerp(before.metres, metres, kept);
        const distance = lerp(before.distance, rival.distance, share), lateral = lerp(before.lateral, rival.lateral, kept), height = lerp(before.height, rival.height, share);
        const yaw = before.yaw + wrapAngle(body.yaw - before.yaw) * share, surface = groundUnder(road, along, lateral), slope = groundPitch(road, along, lateral, 1), bank = groundBank(road, along, lateral, 1);
        const pace = body.vx * Math.sin(body.yaw) + body.vz * Math.cos(body.yaw), clear = rival.airborne ? Math.max(0, height - surface) : 0, pitch = lerp(before.pitch, rival.pitch, share);
        if (car.returns !== rival.returns) car.air.reset();
        if (dt > 0) car.air.step({ airborne: rival.airborne && !loose && driving, climb: rival.climb, speed: rival.speed, pitch, height, ground: surface, slope }, dt);
        root.position.set(lerp(before.x, body.x, share), height, lerp(before.z, body.z, share));
        root.rotation.set(pitch + car.air.pitch, yaw, lerp(before.bank, rival.bank, share) + before.spun + wrapAngle(spunBy(craft) - before.spun) * share + car.air.roll);
        ground.visible = surface > look.deckFloor;
        ground.position.set(root.position.x, surface, root.position.z);
        ground.rotation.set(slope * Math.cos(rival.yaw) - bank * Math.sin(rival.yaw), yaw, slope * Math.sin(rival.yaw) + bank * Math.cos(rival.yaw));
        worn.follow(rival.harm, pace, dt, car.returns !== rival.returns);
        car.returns = rival.returns;
        if (dt > 0) {
          const accel = clamp((pace - car.speed) / dt, ...look.accelRange), curvature = sampleAt(road, Math.round(along / road.spacing)).curvature;
          car.loads.step({ longAccel: accel, latAccel: curvature * pace * pace, sideways: 0, push: 0, grounded: !rival.airborne, height, landing: 0 }, dt);
          car.squat = damp(car.squat, clamp(-accel * look.squatPerAccel, -look.squatMax, look.squatMax), look.squatRate, dt);
          const wanted = loose ? loose.steer : curvature * car.wheelbase + rival.latVel / Math.max(rival.speed, look.steerSpeed) * look.steerPerSwerve - rival.spin * look.steerPerSpin;
          car.steer = damp(car.steer, clamp(wanted, -look.steerMax, look.steerMax), look.steerRate, dt);
          car.brake = damp(car.brake, rival.braking ? 1 : 0, look.brakeRate, dt);
          car.droop = damp(car.droop, rival.airborne ? look.droop : 0, look.droopRate, dt);
          car.aloft = damp(car.aloft, Math.min(clear, COAT.aloft.most), CAR_LOOK.aloftRate, dt);
          if (car.airborne && !rival.airborne) car.heaveRate -= Math.min(look.heaveKick, car.falling * look.heavePerFall);
          car.airborne = rival.airborne;
          car.falling = Math.max(0, -rival.climb);
          const beat = Math.min(dt, look.longestBeat);
          car.heaveRate += (-car.heave * look.heaveSpring - car.heaveRate * look.heaveDamping) * beat;
          car.heave = clamp(car.heave + car.heaveRate * beat, -look.heaveMax, look.heaveMax);
          car.speed = pace;
        }
        chassis.position.y = car.heave;
        chassis.rotation.set(car.squat, 0, -lerp(before.roll, rival.roll, share));
        leanAboutTheDoors(chassis);
        const { kind, parts, thrust, pitch: nose } = rival.craft, wheelsOut = 1 - parts.wheels, { craftTrim } = look;
        car.trim.steer = damp(car.trim.steer, kind === 'car' ? 0 : clamp(rival.latVel / craftTrim.drift, -1, 1), craftTrim.rate, dt);
        car.trim.climb = damp(car.trim.climb, kind === 'car' ? 0 : clamp(-nose / craftTrim.climb, -1, 1), craftTrim.rate, dt);
        car.craft?.pose(parts, thrust, car.trim, distance);
        if (car.craft) Object.assign(car.parts, parts);
        const hang = Math.min(car.droop, clear) * wheelsOut;
        car.treads.setScalar(-hang);
        car.rolling.rates.set(wheelPace(pace, true, loose) / car.rolling.wheels.y, wheelPace(pace, false, loose) / car.rolling.wheels.w);
        car.spins.front.turn(car.rolling.rates.x, dt);
        car.spins.rear.turn(car.rolling.rates.y, dt);
        for (const { pivot, spin, skin, side, front, rest, beside } of car.pivots) {
          const sink = skin ? Math.max(0, tyreSink(skin.shape, car.loads.share(front, side), 0) - clear) * wheelsOut : 0, { turn, inward, up } = foldWheel(parts.wheels, side > 0 ? 1 : -1, fold);
          pivot.position.x = beside - side * inward;
          pivot.position.y = rest - hang - sink + up;
          pivot.rotation.y = (front ? car.steer * wheelsOut : 0) + (side > 0 ? Math.PI : 0);
          pivot.rotation.z = side > 0 ? -turn : turn;
          spin.rotation.x = (spin.rotation.x - side * wheelPace(pace, front, loose) * wheelsOut * dt / rest) % (Math.PI * 2);
          if (skin) pressTyre(skin, pivot, spin, sink, car.loads.drag);
        }
        const near = clamp(1 - (height - surface) / look.poolFade, 0, 1), beamShare = beamOnRoad(daylight, wet) * (1 - worn.dark.front), splashShare = lerp(1, look.splash.dayShare, clamp(daylight, 0, 1)) * (1 - worn.dark.rear);
        for (const { material, kind } of car.pools) {
          material.opacity = kind === 'shadow' ? CAR_LOOK.shadowOpacity * (1 - smoothstep(...look.shadowFade, height - surface)) : near * (kind === 'beam' ? CAR_LOOK.beamOpacity * beamShare : lerp(look.splash.idle, look.splash.braked, car.brake) * splashShare);
        }
        car.foot.setDay(clamp(daylight, 0, 1));
        car.foot.setSun(sun);
        car.foot.setDown(1 - smoothstep(0, CAR_LOOK.shadowGone, car.aloft));
        car.coats.uCarNight.value = 1 - clamp(daylight, 0, 1);
        car.coats.uCarBrake.value = car.brake;
        car.coats.uCarAloft.value = car.aloft;
        car.coats.uCarTravel.value = distance % COAT.street.spacing;
        glow(car, daylight);
        root.updateMatrixWorld();
        if (!driving) continue;
        exhaust?.(rival, { x: root.position.x, y: root.position.y, z: root.position.z, yaw, pitch: root.rotation.x, speed: Math.max(0, pace) }, car.shape.pipe);
      }
    },
  };
}
