import { litVoyageCraft } from './voyage/field-light.ts';
import { FORMS_FILE, freeForm, mountForms, poseOf, withdraw, type Forms } from './voyage/forms.ts';
import { softenGlints } from './car-glint.ts';
import { CHASSIS, wheelAt } from '../../sim/chassis.ts';
import { articulateBody } from './crash-body.ts';
import { createCowl } from './cabin/hull.ts';
import { cockpit, corner } from './coupe.ts';
import * as THREE from 'three';
import type { CarInput, CarState } from '../../sim/car.ts';
import { freshParts, powerOf } from '../../sim/mirage/craft.ts';
import { voyageAlong } from '../../sim/mirage/voyage-path.ts';
import { freshKit } from '../../sim/mirage/voyage.ts';
import { createSuspension, resetSuspension, stepSuspension, type RideSample, type WheelFootprint } from '../../sim/suspension.ts';
import { carHull } from '../../sim/world/car-hull.ts';
import { clamp, damp, lerp, smoothstep } from '../../sim/math.ts';
import { createBoostFeel } from '../boost-feel.ts';
import { castClose } from '../render/close-shadow.ts';
import { loadCoastReflectionMap, vehicleReflections } from '../render/coast-reflections.ts';
import { HEADLIGHT_DAY, headlightShare } from '../render/headlight-daylight.ts';
import { loadModel } from '../render/models.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';
import { holdsLess, ownDevice } from '../render/small-pictures.ts';
import { fadeReflections, NO_TWIN } from '../render/vehicle-probe.ts';
import { chillBay, createBayUniforms, glaze, warmBay } from './car-bay.ts';
import { COAT, coat, createCoatUniforms, restBody } from './car-coat.ts';
import { CarDamage } from './car-damage.ts';
import { createHatchMotion, HATCH_MOTION } from './car-hatch.ts';
import { leanAboutTheDoors } from './car-lean.ts';
import type { LiveryId } from './car-livery.ts';
import { loadMarks } from './car-marks.ts';
import { createPaintShop, lacquerParts } from './car-paint.ts';
import { evenPanes } from './car-pane.ts';
import { TAIL_LAMP } from './car-rear.ts';
import { closeGaps } from './car-seams.ts';
import { carbonSpoilerFinish, CARBON_SPOILER_MATERIAL } from './car-spoiler.ts';
import { stradaWardrobe } from './car-wardrobe.ts';
import { CRAFT_KIT, loadCraftKits, ownCraft, pipesBehind, type CraftFinish, type OwnCloth, type OwnCraft } from './craft-kit.ts';
import { foldWheel } from './craft-pose.ts';
import { createExhaustBackfire, EXHAUST_OUTLET_NAMES } from './exhaust-backfire.ts';
import { createExhaustEmbers } from './exhaust-embers.ts';
import { coneOverRoad, lightConeGeometry, lightConeMaterial } from './light-cone.ts';
import { createOverrun, OVERRUN } from './overrun.ts';
import { UNHARMED, wear, wearKind } from './rival-damage.ts';
import { FOOT_SHADOW, footMaterial, footShadow, layFoot, sunShare } from './rival-shadow.ts';
import { aimBeam, layPool, poolShape, type BeamUniforms } from './road-pool.ts';
import { HEADLIGHT, headlightBeamTexture, radialGlowTexture, tailGlowTexture } from './textures.ts';
import { HEADLIGHT_ON_WATER, headlightOnRoad } from './road-water.ts';
import { roomPools } from './tunnel-room.ts';
import { createTyreLoads, pressTyre, softWheel, tyreSink, type TyreSkin } from './tyre-squash.ts';
import { shapeWheels } from './wheel-parts.ts';
import type { FittedKit } from './voyage/kit.ts';
import { SPIN, spinSpokes, SPOKES, spunShape, type PartedWheel, type SpunWheel, type WheelSpin } from './wheel-spin.ts';

export interface CarPaint {
  readonly id: string;
  readonly name: string;
  readonly swatch: string;
  readonly colour: number;
  readonly metalness: number;
  readonly roughness: number;
  readonly livery?: LiveryId;
}

export const CAR_PAINTS: readonly CarPaint[] = [
  { id: 'white', name: 'Pearl White', swatch: '#e2e6eb', colour: 0xd8dde3, metalness: 0.22, roughness: 0.22 },
  { id: 'silver', name: 'Midnight Silver', swatch: '#7d8896', colour: 0x7a8594, metalness: 0.56, roughness: 0.22 },
  { id: 'teal', name: 'Lagoon Teal', swatch: '#0f7680', colour: 0x0d737e, metalness: 0.42, roughness: 0.22 },
  { id: 'blue', name: 'Bayside Blue', swatch: '#1260c8', colour: 0x0c55b6, metalness: 0.62, roughness: 0.2 },
  { id: 'cream', name: 'Heritage Cream', swatch: '#c8bea4', colour: 0xc8bea4, metalness: 0.14, roughness: 0.26 },
  { id: 'black', name: 'Obsidian Black', swatch: '#1d222b', colour: 0x151920, metalness: 0.54, roughness: 0.2 },
  { id: 'faultline', name: 'Faultline', swatch: 'linear-gradient(135deg, #e25616 0 44%, #dedacd 44% 54%, #0c7f86 54% 100%)', colour: 0xe25616, metalness: 0.32, roughness: 0.28, livery: 'faultline' },
  { id: 'riptide', name: 'Riptide', swatch: 'linear-gradient(135deg, #0052c0 0 44%, #1b9ce0 44% 54%, #ece9e1 54% 100%)', colour: 0x0052c0, metalness: 0.5, roughness: 0.26, livery: 'riptide' },
  { id: 'afterdark', name: 'After Dark', swatch: 'linear-gradient(135deg, #0b0d11 0 44%, #dc1408 44% 62%, #39424e 62% 100%)', colour: 0x0b0d11, metalness: 0.35, roughness: 0.22, livery: 'afterdark' },
  { id: 'highnoon', name: 'High Noon', swatch: 'linear-gradient(135deg, #ffa400 0 50%, #ece9e1 50% 56%, #0b0d11 56% 100%)', colour: 0xffa400, metalness: 0.2, roughness: 0.3, livery: 'highnoon' },
];

export const PAINT_STORAGE_KEY = 'rainline.strada.paint';

export const paintById = (id: string | null): CarPaint => CAR_PAINTS.find((paint) => paint.id === id) ?? CAR_PAINTS[0] ?? {
  id: 'silver', name: 'Midnight Silver', swatch: '#7d8896', colour: 0x7a8594, metalness: 0.56, roughness: 0.22,
};

export const CAR_LOOK = {
  url: 'models/strada.glb',
  anisotropy: 16,
  steerAngle: 0.46,
  wheelspinSpeed: 15,
  environmentScale: 0.83,
  gloss: { face: 0.095, graze: 0.6, blaze: 0.34, spill: 0.5 },
  lacquer: { rough: 0.05, under: 0.3, parts: ['TailFrame'] },
  metal: { clear: 0.6, hue: 0.45, lift: 1.6 },
  glassReflection: { night: 1.18, day: 0.6 },
  blacks: {
    Graphite: { colour: [0.007, 0.0072, 0.0078], metalness: 0, roughness: 0.34, clearcoat: 0.9 },
    Trim: { colour: [0.008, 0.0082, 0.0088], metalness: 0, roughness: 0.42, clearcoat: 0.3 },
    Bumper: { colour: [0.0125, 0.013, 0.014], metalness: 0, roughness: 0.4, clearcoat: 0.6 },
    Slat: { colour: [0.018, 0.0185, 0.02], metalness: 0, roughness: 0.48, clearcoat: 0.5 },
  },
  carbon: { wing: 0.5, undertray: 0.95 },
  dusty: { paint: 0.6, blacks: 0.05 },
  rainRate: 1.2,
  bayTint: 0.22,
  panelGapPaintShare: 0.04,
  panelGapBase: 0x18191b,
  headlightEmissive: 2.2,
  tailEmissive: 0.57,
  brakeEmissive: 2.35,
  stopPedalThreshold: 0.05,
  reverseLampSpeed: 0.4,
  tailColour: [0.82, 0.018, 0.008],
  reverseEmissive: 3.4,
  reverseColour: [0.95, 0.98, 1],
  roughnessFloor: 0.22,
  glassRoughnessFloor: 0.08,
  coatRoughnessFloor: 0.24,
  sunRoughness: { paint: 0.3, glass: 0.1, coat: 0.05 },
  sunGlint: 3,
  headlampIntensity: 46,
  headlampReach: 90,
  headlampDecay: 1,
  headlampAngle: 0.26,
  headlampPenumbra: 0.82,
  headlampAim: [0.6, 0.5, 34],
  shellHalfLength: 2.25,
  headlampX: HEADLIGHT.lamp,
  headlampY: 0.59,
  headlampZ: 2.14,
  headlampNearWallMetres: 6,
  headlampNearWallShare: 0.12,
  headlampOnWall: { from: 22, least: 0.04 },
  offRoadLampShare: 0.58,
  wallContactLampShare: 0.35,
  offRoadBeamShare: 0.14,
  wallContactBeamShare: 0.04,
  beamMinScale: 0,
  coneMinScale: 0,
  beamHideThreshold: 0.01,
  beamDampRate: 12,
  beamConeLength: 16,
  beamConeRadius: 2.0,
  beamConeStrength: 0.13,
  overlayHeight: 0.006,
  shadowHeight: 0.004,
  shadowOpacity: 0.88,
  shadowGone: 2.6,
  aloftRate: 9,
  beamSize: HEADLIGHT.size,
  beamColour: [1, 0.94, 0.84],
  beamOpacity: 0.34,
  beamStartZ: 2.25,
  tailSplashSize: [3.7, 4.8],
  tailSplashZ: -4.33,
  poolFadeRate: 16,
  tailSplashIdleOpacity: 0.082,
  tailSplashBrakeOpacity: 0.19,
  tailSplashAtNight: 1.7,
  tailSplashByDay: 0.12,
  tailSplashInRain: 0.2,
  brakeGlowIntensity: 0.69,
  brakeGlowByDay: 0.03,
  brakeGlowColour: 0xff1408,
  brakeGlowReach: 8,
  tailSplashOffRoadShare: 0.52,
  brakeGlowHeight: 0.46,
  brakeGlowBehind: 3.9,
  nitroGlowIntensity: 0.36,
  nitroGlowByDay: 0.4,
  nitroGlowReach: 5,
  nitroGlowColour: 0xff9a58,
  nitroGlowPosition: [0, 0.34, -2.32],
  nitroSquat: { pitch: 0.011, kick: 0.007, drop: 0.008, deepest: -0.082 },
  fireWind: { slowest: 9, share: 0.6 },
  tipGlow: { colour: [1, 0.13, 0.012], gain: 0.34 },
  shiftSquatPitch: 0.016,
  shiftSquatRate: 10,
  craftTrim: { rate: 7, climb: 0.3 },
  underglow: [0.08, 1.1, 1.9],
  underglowSize: [3.6, 6],
  underglowOpacity: 0,
  fallbackWheelRadius: 0.325,
  fallbackPaint: 0x7a8594,
  hood: [0, 0.78, 1.38],
} as const;

interface Wheel {
  readonly pivot: THREE.Object3D;
  readonly spin: THREE.Object3D;
  readonly skin: TyreSkin | null;
  readonly spun: WheelSpin | null;
  readonly front: boolean;
  readonly restX: number;
  readonly restY: number;
}

export type WheelPoint = WheelFootprint;

export interface CarVisual {
  readonly root: THREE.Group;
  readonly overlays: THREE.Object3D[];
  readonly damage: CarDamage;
  readonly wheels: readonly WheelPoint[];
  readonly treads?: THREE.Vector4;
  readonly exhausts: readonly THREE.Vector3[];
  readonly backfires?: number;
  readonly brakeLevel?: number;
  readonly debrisColours: readonly THREE.Color[];
  update(car: CarState, input: CarInput, wallAheadMetres: number, dt: number, ride?: RideSample): void;
  resetRide?(): void;
  place(x: number, z: number, yaw: number): void;
  localToWorld(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3;
  setPaint?(id: string): void;
  setHatchOpen?(open: boolean): void;
  setCarbonSpoiler?(fitted: boolean): void;
  setEnvironmentLight?(intensity: number): void;
  setReflectionProbe?(texture: THREE.Texture | null): void;
  setCoastFallback?(enabled: boolean): void;
  setBeamReceiver?(receiver: BeamUniforms | undefined): void;
  setDaylight?(day: number): void;
  setGlintCeiling?(ceiling: number | null): void;
  fitCraft?(settleIn: (part: THREE.Object3D) => Promise<void>): Promise<void>;
  fitVoyage?(settleIn: (part: THREE.Object3D) => Promise<void>): Promise<void>;
}

const GLAZED: readonly string[] = ['Glass', 'EngineGlass', 'BayGlass', 'Optic'];
const OWN_SHADOW = 0;
const breath = (): Promise<void> => new Promise((resume) => { setTimeout(resume, 0); });

function standardMaterials(object: THREE.Object3D, glass: THREE.Object3D[]): THREE.MeshStandardMaterial[] {
  const found = new Set<THREE.MeshStandardMaterial>();
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const materials: THREE.Material[] = Array.isArray(child.material) ? child.material : [child.material];
    const glazed = materials.every((material) => GLAZED.includes(material.name) && material.transparent);
    child.castShadow = !glazed && child.parent?.name !== 'Inboard suspension';
    castClose(child, object, OWN_SHADOW);
    child.receiveShadow = !glazed;
    if (glazed) glass.push(child);
    for (const material of materials) if (material instanceof THREE.MeshStandardMaterial) found.add(material);
  });
  return [...found];
}

export async function loadCar(initialPaintId: string | null = null, coastReflections = false): Promise<CarVisual> {
  const coastEnvironment = coastReflections ? loadCoastReflectionMap() : null;
  const [gltf, axle, marks] = await Promise.all([loadModel(CAR_LOOK.url), loadModel('circuit/axle.glb').catch(() => ({ scene: new THREE.Group() })), loadMarks()]);
  const skins = new Map(gltf.scene.children.filter((node) => node.name.startsWith('Wheel')).map((node) => [node, softWheel(node)]));
  const forged = spunShape(SPOKES.strada), parts = new Map<THREE.BufferGeometry, PartedWheel>(), spun = new Map([...skins.keys()].flatMap((node): [THREE.Object3D, SpunWheel][] => {
    const wheel = spinSpokes(node, SPOKES.strada, forged, parts);
    return wheel ? [[node, wheel]] : [];
  })), spunFinishes = new Map([...spun.values()].flatMap(({ finishes }) => [...finishes]));
  closeGaps(gltf.scene);
  lacquerParts(gltf.scene, CAR_LOOK.lacquer.parts);
  shapeWheels(gltf.scene);
  evenPanes(gltf.scene, ['Glass']);
  const coated = restBody(gltf.scene), coatUniforms = createCoatUniforms(undefined, CAR_LOOK.gloss), paintShop = createPaintShop(marks);
  const root = new THREE.Group();
  const chassis = new THREE.Group(), veils = new THREE.Group();
  chassis.add(veils);
  root.add(chassis);
  const wheels: Wheel[] = [];
  for (const node of [...gltf.scene.children]) {
    if (node.name.startsWith('Wheel')) {
      const spin = node.children.find((child) => child.name.endsWith('_Spin')) ?? node;
      wheels.push({ pivot: node, spin, skin: skins.get(node) ?? null, spun: spun.get(node)?.spin ?? null, front: node.position.z > 0, restX: node.position.x, restY: node.position.y });
      root.add(node);
    } else chassis.add(node);
  }
  const outlets = EXHAUST_OUTLET_NAMES.flatMap((name) => {
    const outlet = chassis.children.find((node) => node.name === name);
    return outlet ? [outlet] : [];
  });
  const exhausts = outlets.map((outlet) => outlet.position.clone());
  wheels.sort((a, b) => Number(b.front) - Number(a.front) || a.pivot.position.x - b.pivot.position.x);
  const wheelPoints = wheels.map((wheel) => ({ x: wheel.pivot.position.x, z: wheel.pivot.position.z, rear: !wheel.front }));
  const suspension = createSuspension(wheelPoints);

  const hatch = createHatchMotion(chassis);
  const body = chassis.getObjectByName('Body');

  const damage = new CarDamage(body ?? chassis);
  const articulate = body ? articulateBody(body, true, CAR_LOOK.shellHalfLength) : undefined;
  let daylightFinish = 0;
  const pilot = cockpit(chassis, true);
  const corners = wheels.map(wheel => corner(root, axle.scene, wheel.pivot));
  const treads = new THREE.Vector4(0, 0, 0, 0);
  chassis.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    if (node.material.name === 'Optic') node.material.depthWrite = false;
    if (node.material.name === 'BayGlass') glaze(node.material);
    if (node.material.name !== 'EngineGlass') return;
    node.material.transparent = true;
    node.material.opacity = CAR_LOOK.bayTint;
    node.material.side = THREE.FrontSide;
    node.material.depthWrite = false;
  });
  const glass: THREE.Object3D[] = [];
  const materials = standardMaterials(root, glass), hazes = [...spun.values()].map(({ disc }) => disc);
  for (const haze of hazes) haze.castShadow = false;
  const named = (name: string): THREE.MeshStandardMaterial[] => materials.filter((material) => material.name === name);
  for (const [name, { colour, ...finish }] of Object.entries(CAR_LOOK.blacks)) for (const material of named(name)) {
    const [red = 0, green = 0, blue = 0] = colour;
    material.color.setRGB(red, green, blue);
    Object.assign(material, finish);
  }
  for (const material of materials) {
    for (const texture of [material.map, material.normalMap, material.roughnessMap]) {
      if (texture) texture.anisotropy = CAR_LOOK.anisotropy;
    }
    material.roughness = Math.max(material.roughness, material.name.endsWith('Glass') ? CAR_LOOK.glassRoughnessFloor : CAR_LOOK.roughnessFloor);
    if (!(material instanceof THREE.MeshPhysicalMaterial)) continue;
    material.clearcoatRoughness = material.name === 'Paint' ? CAR_LOOK.lacquer.rough : Math.max(material.clearcoatRoughness, CAR_LOOK.coatRoughnessFloor);
    if (material.name === 'Paint') material.specularIntensity = CAR_LOOK.lacquer.under;
  }
  const reflectiveFinishes = ['Paint', 'Glass', 'EngineGlass', 'BayGlass', 'Bay', 'Titanium', 'Brass', 'Ceramic', 'Chrome', 'Accent', 'Rim', 'Shell', 'LampHousing', 'Slat', 'Bumper', 'Undertray', 'TipHousing', 'TipMetal', 'Badge', 'Graphite', 'Trim', 'Mesh', 'Tyre', 'PanelGap', 'BrakeRotor', 'Caliper', CARBON_SPOILER_MATERIAL].flatMap(named).map((material) => ({
    material, strength: CAR_LOOK.environmentScale, ...(material.name === 'Glass' ? { share: () => lerp(CAR_LOOK.glassReflection.night, CAR_LOOK.glassReflection.day, daylightFinish) } : {}),
  }));
  const reflections = vehicleReflections(coastEnvironment, reflectiveFinishes);
  const rain: THREE.IUniform<number> = { value: 0 }, bay = createBayUniforms(), { dressing: dressed, suit } = stradaWardrobe(paintShop.dressing, rain, bay, CAR_LOOK), reflecting = new Set(reflectiveFinishes.map(({ material }) => material));
  for (const material of coated) {
    const plain = dressed(material.name), dressing = spunFinishes.get(material)?.(plain) ?? plain, fitted = suit(material)?.cut(dressing) ?? dressing;
    if (!reflecting.has(material)) fadeReflections(material, NO_TWIN);
    coat(material, coatUniforms, fitted);
    if (fitted.wears) wear(material, UNHARMED, wearKind(material.name), fitted.wears);
  }
  const softenSun = softenGlints(materials), stowed = freshParts(), unfitted = freshKit(), fold = { turn: 0, inward: 0, up: 0 }, trim = { steer: 0, climb: 0 };
  const craftCloth = (name: CraftFinish): OwnCloth => {
    const from = named(name).find(({ vertexColors }) => !vertexColors) ?? new THREE.MeshPhysicalMaterial(), plain = dressed(name);
    return { from, fitted: suit(from)?.cut(plain) ?? plain };
  };
  let craft: OwnCraft | null = null, craftFitting: Promise<void> | null = null, voyage: FittedKit | null = null, voyageFitting: Promise<void> | null = null;
  for (const material of named('Headlight')) {
    material.emissive.setRGB(1, 0.96, 0.88);
    material.emissiveIntensity = CAR_LOOK.headlightEmissive;
  }
  const tails = named('Taillight');
  for (const material of tails) {
    material.emissive.setRGB(1, 0.009, 0.003);
    material.emissiveIntensity = TAIL_LAMP.lens;
  }
  const tipMetals = named('TipMetal');
  for (const material of tipMetals) {
    material.emissive.setRGB(...CAR_LOOK.tipGlow.colour);
    material.emissiveIntensity = 0;
  }
  const tailCores = named('TailCore');
  const stops = named('BrakeLens');
  for (const material of stops) {
    material.emissive.setRGB(1, 0.009, 0.003);
    material.emissiveIntensity = 0;
  }
  const cargoLenses = named('CargoLampLens');
  for (const material of cargoLenses) {
    material.emissive.setHex(HATCH_MOTION.cargoLight.colour);
    material.emissiveIntensity = 0;
  }
  const reverses = named('ReverseLight');
  for (const material of reverses) {
    material.emissive.setRGB(...CAR_LOOK.reverseColour);
    material.emissiveIntensity = 0;
  }
  const paintMaterials = named('Paint');
  const glazedMaterials = named('Glass').map((material) => ({ material, roughness: material.roughness }));
  const clearcoat = [...paintMaterials, ...glazedMaterials.map(({ material }) => material)].flatMap(material =>
    material instanceof THREE.MeshPhysicalMaterial ? [{ material, roughness: material.clearcoatRoughness }] : []);
  let paintRoughness: number = CAR_LOOK.roughnessFloor;
  const tuneSunHighlights = (): void => {
    const sun = CAR_LOOK.sunRoughness;
    for (const material of paintMaterials) material.roughness = lerp(paintRoughness, Math.max(paintRoughness, sun.paint), daylightFinish);
    for (const { material, roughness } of glazedMaterials) material.roughness = lerp(roughness, Math.max(roughness, sun.glass), daylightFinish);
    for (const { material, roughness } of clearcoat) material.clearcoatRoughness = lerp(roughness, Math.max(roughness, sun.coat), daylightFinish);
    reflections.refresh();
  };
  const setCarbonSpoiler = carbonSpoilerFinish(hatch?.pivot, paintMaterials[0]);
  const panelGaps = named('PanelGap');
  const debrisPaint = new THREE.Color(CAR_LOOK.fallbackPaint);
  const applyPaint = (id: string | null): void => {
    const preset = paintById(id);
    debrisPaint.setHex(preset.colour);
    paintRoughness = Math.max(preset.roughness, CAR_LOOK.roughnessFloor);
    paintShop.spray(preset);
    tuneSunHighlights();
    for (const material of panelGaps) {
      material.color.setHex(CAR_LOOK.panelGapBase).lerp(debrisPaint, CAR_LOOK.panelGapPaintShare);
    }
  };
  applyPaint(initialPaintId);

  const stock = new THREE.Group(), gear = new THREE.Group(), form = freeForm();
  stock.name = 'Road body';
  gear.name = 'Road running gear';
  stock.add(...chassis.children.filter((node) => node !== veils), createCowl());
  gear.add(...root.children.filter((node) => node !== chassis));
  chassis.add(stock);
  root.add(gear);
  let forms: Forms | null = null;
  const lamps: THREE.SpotLight[] = [];
  const cones: THREE.Mesh[] = [];
  const coneGeometry = lightConeGeometry(CAR_LOOK.beamConeRadius, CAR_LOOK.beamConeLength).rotateX(-Math.PI / 2);
  const coneMaterial = lightConeMaterial(CAR_LOOK.beamColour, CAR_LOOK.beamConeStrength);
  coneOverRoad(coneMaterial);
  for (const side of [-1, 1]) {
    const lamp = new THREE.SpotLight(0xfff2dc, CAR_LOOK.headlampIntensity, CAR_LOOK.headlampReach, CAR_LOOK.headlampAngle, CAR_LOOK.headlampPenumbra, CAR_LOOK.headlampDecay);
    lamp.position.set(side * CAR_LOOK.headlampX, CAR_LOOK.headlampY, CAR_LOOK.headlampZ);
    lamp.target.position.set(side * CAR_LOOK.headlampAim[0], CAR_LOOK.headlampAim[1], CAR_LOOK.headlampAim[2]);
    chassis.add(lamp, lamp.target);
    lamps.push(lamp);
    const cone = new THREE.Mesh(coneGeometry, coneMaterial);
    cone.position.set(side * CAR_LOOK.headlampX, CAR_LOOK.headlampY, CAR_LOOK.headlampZ - 0.3);
    cone.rotation.x = 0.03;
    cone.layers.set(UNREFLECTED_LAYER);
    chassis.add(cone);
    cones.push(cone);
  }
  const brakeGlow = new THREE.PointLight(CAR_LOOK.brakeGlowColour, 0, CAR_LOOK.brakeGlowReach, 2);
  brakeGlow.position.set(0, CAR_LOOK.brakeGlowHeight, -CAR_LOOK.brakeGlowBehind);
  chassis.add(brakeGlow);

  const fitCraft = (settleIn: (part: THREE.Object3D) => Promise<void>): Promise<void> => craftFitting ??= Promise.all([
    loadCraftKits(holdsLess(ownDevice()) ? 'light' : 'full', [CRAFT_KIT.own]), loadModel(FORMS_FILE),
  ]).then(async ([models, hulls]) => {
    const model = models.get(CRAFT_KIT.own);
    if (!model) return;
    const kit = ownCraft(model, craftCloth, coatUniforms, { root, view: OWN_SHADOW });
    for (const material of kit.made.values()) litVoyageCraft(material);
    const fleet = mountForms(hulls.scene, root, OWN_SHADOW, debrisPaint, kit.made.get('Titanium'));
    chassis.add(kit.group, fleet.group);
    try {
      await settleIn(kit.group);
      await settleIn(fleet.group);
    } catch (error: unknown) {
      chassis.remove(kit.group, fleet.group);
      throw error;
    }
    craft = kit;
    forms = fleet;
  }).catch((error: unknown) => {
    craftFitting = null;
    throw error;
  });
  const nitroGlow = new THREE.PointLight(CAR_LOOK.nitroGlowColour, 0, CAR_LOOK.nitroGlowReach, 2);
  nitroGlow.position.set(...CAR_LOOK.nitroGlowPosition);
  chassis.add(nitroGlow);

  const backfire = createExhaustBackfire(outlets), embers = createExhaustEmbers(outlets), boost = createBoostFeel(), overrun = createOverrun(), loads = createTyreLoads();

  const hubOf = (front: boolean): readonly [number, number, number] => {
    const { x, y, z } = wheels.find((wheel) => wheel.front === front)?.pivot.position ?? root.position;
    return [x, y, z];
  };
  const foot = footMaterial(footShadow(carHull('strada'), { front: hubOf(true), rear: hubOf(false) }), CAR_LOOK.shadowOpacity);
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(...FOOT_SHADOW.size).rotateX(-Math.PI / 2),
    foot.material,
  );
  contactShadow.position.y = CAR_LOOK.shadowHeight;
  contactShadow.layers.set(UNREFLECTED_LAYER);

  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(...CAR_LOOK.underglowSize).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: radialGlowTexture(), color: new THREE.Color().setRGB(...CAR_LOOK.underglow), transparent: true, opacity: CAR_LOOK.underglowOpacity, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }),
  );
  glow.position.y = CAR_LOOK.overlayHeight;
  glow.layers.set(UNREFLECTED_LAYER);
  glow.visible = glow.material.opacity > 0;

  const beamMaterial = new THREE.MeshBasicMaterial({
    map: headlightBeamTexture(),
    color: new THREE.Color().setRGB(...CAR_LOOK.beamColour),
    transparent: true,
    opacity: CAR_LOOK.beamOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
  });
  const beam = new THREE.Mesh(
    poolShape(CAR_LOOK.beamSize),
    beamMaterial,
  );
  beam.position.set(0, CAR_LOOK.overlayHeight, CAR_LOOK.beamStartZ + CAR_LOOK.beamSize[1] / 2);
  beam.layers.set(UNREFLECTED_LAYER);

  const tailSplashMaterial = new THREE.MeshBasicMaterial({
    map: tailGlowTexture(),
    color: new THREE.Color().setRGB(...CAR_LOOK.tailColour),
    transparent: true,
    opacity: CAR_LOOK.tailSplashIdleOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
  });
  const tailSplash = new THREE.Mesh(
    new THREE.PlaneGeometry(...CAR_LOOK.tailSplashSize).rotateX(-Math.PI / 2),
    tailSplashMaterial,
  );
  tailSplash.position.set(0, CAR_LOOK.overlayHeight, CAR_LOOK.tailSplashZ);
  tailSplash.layers.set(UNREFLECTED_LAYER);

  root.add(contactShadow, glow, beam, tailSplash);

  let brakeLevel = 0, reverseLevel = 0, lightInCargo = false;
  let lampScale = 1, beamAlpha = 1, poolLevel = 1, beamLengthScale = 1, coneLengthScale = 1, daylightBeam = 1;
  let receiver: BeamUniforms | undefined;
  let lastGear = 0, shiftSquat = 0, aloft = 0, rained = false;

  return {
    root,
    overlays: [contactShadow, glow, beam, tailSplash, ...cones, ...glass, ...hazes, ...backfire.flames, ...embers.sparks, veils],
    damage,
    wheels: wheelPoints,
    treads,
    exhausts,
    get backfires() { return backfire.puffs; },
    get brakeLevel() {
      return root.visible && brakeGlow.visible && !lightInCargo && brakeGlow.intensity > 0 ? brakeLevel * poolLevel : 0;
    },
    debrisColours: [debrisPaint, debrisPaint, new THREE.Color(0x0b0b0e), new THREE.Color(0x2a2d33)],
    place(x, z, yaw) {
      root.position.set(x, 0, z);
      root.rotation.y = yaw;
    },
    setPaint(id) {
      applyPaint(id);
    },
    setBeamReceiver(next) {
      if (receiver) receiver.uBeamFrame.value.w = 0;
      receiver = next;
      coneOverRoad(coneMaterial, next);
    },
    setDaylight(day) {
      daylightBeam = headlightShare(day, HEADLIGHT_DAY.beamShare);
      coatUniforms.uCarNight.value = 1 - clamp(day, 0, 1);
      foot.setSun(sunShare(root));
      if (daylightFinish !== day) {
        daylightFinish = day;
        tuneSunHighlights();
        foot.setDay(clamp(day, 0, 1));
      }
    },
    setGlintCeiling(ceiling) {
      const lacquer = lerp(CAR_LOOK.sunGlint, 1, coatUniforms.uCarNight.value);
      softenSun(ceiling, lacquer);
      craft?.soften(ceiling, lacquer);
      forms?.soften(ceiling, lacquer);
    },
    fitCraft,
    fitVoyage(settleIn) {
      voyageFitting ??= Promise.all([import('./voyage/kit.ts'), fitCraft(settleIn)]).then(async ([{ buildVoyageKit, loadVoyageKit }]) => {
        const model = await loadVoyageKit(holdsLess(ownDevice()) ? 'light' : 'full');
        if (!craft) throw new Error('the voyage kit has no craft to go on');
        const steps = buildVoyageKit(model, { craft, coats: coatUniforms, root, view: OWN_SHADOW });
        let step = steps.next();
        while (!step.done) {
          await breath();
          step = steps.next();
        }
        const kit = step.value;
        chassis.add(kit.group);
        veils.add(kit.veils);
        try {
          await settleIn(kit.group);
          await settleIn(kit.veils);
        } catch (error: unknown) {
          chassis.remove(kit.group);
          veils.remove(kit.veils);
          throw error;
        }
        voyage = kit;
      }).catch((error: unknown) => {
        voyageFitting = null;
        throw error;
      });
      return voyageFitting;
    },
    setHatchOpen(open) {
      hatch?.setOpen(open);
    },
    setCarbonSpoiler,
    ...reflections,
    resetRide() {
      resetSuspension(suspension);
      backfire.reset();
      embers.reset();
      boost.reset();
      overrun.reset();
      loads.reset();
      chillBay(bay);
      shiftSquat = 0;
      aloft = 0;
    },
    update(car, input, wallAheadMetres, dt, ride) {
      const shape = ride?.craft, parts = shape?.parts ?? stowed, kit = shape?.kit ?? unfitted;
      if (forms) {
        poseOf(parts, kit, form);
        withdraw(stock, gear, form);
      }
      const open = clamp(wallAheadMetres / CAR_LOOK.headlampNearWallMetres, CAR_LOOK.headlampNearWallShare, 1);
      const lampSurface = car.wallContact ? CAR_LOOK.wallContactLampShare : car.onRoad ? 1 : CAR_LOOK.offRoadLampShare;
      const beamSurface = car.wallContact ? CAR_LOOK.wallContactBeamShare : car.onRoad ? 1 : CAR_LOOK.offRoadBeamShare;
      const targetLampScale = clamp(wallAheadMetres / CAR_LOOK.headlampOnWall.from, CAR_LOOK.headlampOnWall.least, 1) * lampSurface;
      lampScale = Math.min(damp(lampScale, targetLampScale, CAR_LOOK.beamDampRate, dt), targetLampScale);
      const targetBeamAlpha = open * beamSurface;
      beamAlpha = Math.min(damp(beamAlpha, targetBeamAlpha, CAR_LOOK.beamDampRate, dt), targetBeamAlpha);
      const targetBeamScale = clamp((wallAheadMetres - CAR_LOOK.beamStartZ) / CAR_LOOK.beamSize[1], CAR_LOOK.beamMinScale, 1);
      const targetConeScale = clamp((wallAheadMetres - CAR_LOOK.headlampZ) / CAR_LOOK.beamConeLength, CAR_LOOK.coneMinScale, 1);
      beamLengthScale = Math.min(damp(beamLengthScale, targetBeamScale, CAR_LOOK.beamDampRate, dt), targetBeamScale);
      coneLengthScale = Math.min(damp(coneLengthScale, targetConeScale, CAR_LOOK.beamDampRate, dt), targetConeScale);
      for (const lamp of lamps) lamp.intensity = CAR_LOOK.headlampIntensity * lampScale * daylightBeam * form.lamps;
      poolLevel = damp(poolLevel, ride?.grounded === false ? 0 : 1, CAR_LOOK.poolFadeRate, dt);
      beam.visible = !receiver && beamLengthScale > CAR_LOOK.beamHideThreshold;
      beam.scale.z = beamLengthScale;
      beam.position.z = CAR_LOOK.beamStartZ + (CAR_LOOK.beamSize[1] * beamLengthScale) / 2;
      beamMaterial.opacity = CAR_LOOK.beamOpacity * form.lamps * beamAlpha * daylightBeam * poolLevel * headlightOnRoad.share * roomPools() * smoothstep(0, CAR_LOOK.beamHideThreshold, beamLengthScale);
      if (receiver) aimBeam(receiver, root, beam, ride?.ahead);
      else if (ride?.ahead) layPool(beam, ride.ahead);
      const wet = clamp((1 - headlightOnRoad.share) / (1 - HEADLIGHT_ON_WATER.share), 0, 1);
      rain.value = rained ? damp(rain.value, wet, CAR_LOOK.rainRate, dt) : wet;
      rained = true;
      glow.material.opacity = CAR_LOOK.underglowOpacity * form.lamps;
      glow.visible = glow.material.opacity > 0;
      const showCones = form.lamps > 0 && coneLengthScale > CAR_LOOK.beamHideThreshold;
      for (const cone of cones) {
        cone.visible = showCones;
        cone.scale.z = coneLengthScale;
      }
      const coneStrength = coneMaterial.uniforms['uStrength'];
      if (coneStrength) coneStrength.value = CAR_LOOK.beamConeStrength * lampScale * daylightBeam * form.lamps;
      if (car.gear > lastGear && car.forwardSpeed > OVERRUN.minSpeed && input.throttle > OVERRUN.shiftThrottle) {
        shiftSquat = -CAR_LOOK.shiftSquatPitch;
      }
      boost.step(car.boosting, car.boost, dt);
      warmBay(bay, boost.burn, input.throttle, dt);
      const { fireWind } = CAR_LOOK, lateral = car.vx * Math.cos(car.yaw) - car.vz * Math.sin(car.yaw), sideways = lateral + car.yawRate * (exhausts[0]?.z ?? 0);
      const wind = { speed: car.speed, aside: -fireWind.share * sideways / Math.max(fireWind.slowest, car.forwardSpeed) };
      const pipes = pipesBehind(Math.max(1 - form.lamps, powerOf(parts)), boost), pop = overrun.step(car.gear, input.throttle, car.rpm, car.forwardSpeed, dt);
      backfire.update(pipes === boost ? pop : null, dt, pipes, wind);
      embers.update(pipes, backfire.started, car.forwardSpeed, dt);
      lastGear = car.gear;
      shiftSquat = damp(shiftSquat, 0, CAR_LOOK.shiftSquatRate, dt);
      loads.step({ longAccel: car.longAccel, latAccel: car.latAccel, sideways: lateral, push: boost.push, grounded: ride?.grounded ?? true, height: root.position.y + (ride?.bodyY ?? 0), landing: ride?.landingSpeed ?? 0 }, dt);
      stepSuspension(suspension, car, dt, ride && { ...ride, landingSpeed: loads.landed });
      layFoot(contactShadow, wheelPoints, ride?.bodyY === undefined ? [] : ride.offsets, CAR_LOOK.shadowHeight);
      aloft = damp(aloft, clamp(ride?.bodyY === undefined ? 0 : -Math.max(...ride.offsets), 0, COAT.aloft.most), CAR_LOOK.aloftRate, dt);
      coatUniforms.uCarAloft.value = aloft;
      foot.setDown((1 - smoothstep(0, CAR_LOOK.shadowGone, aloft)) * form.road);
      const { nitroSquat } = CAR_LOOK, nitroDrop = nitroSquat.drop * boost.push * poolLevel;
      const squat = suspension.pitch.x + shiftSquat - (nitroSquat.pitch * boost.push + nitroSquat.kick * boost.flash) * poolLevel;
      chassis.rotation.set(Math.max(squat, Math.min(suspension.pitch.x, nitroSquat.deepest)), 0, suspension.roll.x);
      const wheelsDown = car.structure?.wheels;
      const settled = wheelsDown?.reduce((sum, w) => sum + (1 - w.pressure), 0) ?? 0;
      const tilt = wheelsDown?.reduce((sum, w) => sum + (1 - w.pressure) * w.x, 0) ?? 0;
      chassis.position.y = suspension.heave.x - settled * CHASSIS.sink / 4 - nitroDrop;
      chassis.rotation.z -= tilt * CHASSIS.sink / 4;
      leanAboutTheDoors(chassis);
      hatch?.update(dt);
      damage.bind(car.structure);
      articulate?.(car.structure);
      chassis.updateMatrix();
      stock.updateMatrix();
      exhausts.forEach((point, index) => {
        const outlet = outlets[index];
        if (outlet) point.copy(outlet.position).applyMatrix4(stock.matrix).applyMatrix4(chassis.matrix);
      });
      pilot(car.wheelAngle, car.slip, car.latAccel);
      const { craftTrim } = CAR_LOOK, v = voyageAlong(car.progress), wheelsOut = 1 - parts.wheels;
      trim.steer = damp(trim.steer, shape ? clamp(input.steer, -1, 1) : 0, craftTrim.rate, dt);
      trim.climb = damp(trim.climb, shape ? clamp(-shape.pitch / craftTrim.climb, -1, 1) : 0, craftTrim.rate, dt);
      craft?.follow();
      craft?.pose(form.parts, shape?.thrust ?? 0, trim, car.distance);
      forms?.update(form, kit, v, car.speed, dt, trim.steer, trim.climb);
      voyage?.update({ kit, v, steer: trim.steer, pitch: trim.climb, dt });
      for (const [i, wheel] of wheels.entries()) {
        const radius = wheel.restY || CAR_LOOK.fallbackWheelRadius, travel = suspension.travel[i]?.x ?? 0;
        wheel.pivot.position.x = wheel.restX;
        const fault = car.structure && wheelAt(car.structure, wheel.pivot.position.x, wheel.pivot.position.z);
        const flat = (1 - (fault?.pressure ?? 1)) * CHASSIS.sink, loose = ride?.bodyY === undefined ? 0 : Math.max(0, travel - (ride.offsets[i] ?? 0));
        const sink = (wheel.skin ? Math.max(0, tyreSink(wheel.skin.shape, loads.share(wheel.front, wheel.pivot.position.x), flat) - loose) : flat) * wheelsOut;
        wheel.pivot.position.y = wheel.restY + travel - sink;
        treads.setComponent(i, travel);
        wheel.pivot.rotation.y = (wheel.front ? clamp(car.wheelAngle, -CAR_LOOK.steerAngle, CAR_LOOK.steerAngle) * wheelsOut : 0) + (fault?.toe ?? 0);
        wheel.pivot.rotation.z = (fault?.toe ?? 0) * 0.74;
        const steer = wheel.pivot.rotation.y;
        const rolling = (car.forwardSpeed - car.yawRate * wheel.pivot.position.x) * Math.cos(steer)
          + (lateral + car.yawRate * wheel.pivot.position.z) * Math.sin(steer);
        const spin = wheel.front ? 0 : car.wheelSpin * CAR_LOOK.wheelspinSpeed;
        const rate = (rolling + spin) * wheelsOut * (!wheel.front && input.handbrake ? SPIN.handbrake : 1) / (radius - sink);
        wheel.spin.rotation.x += rate * dt;
        wheel.spun?.turn(rate, dt);
        const mount = suspension.heave.x - nitroDrop + chassis.rotation.z * wheel.pivot.position.x - chassis.rotation.x * wheel.pivot.position.z;
        corners[i]?.(travel - sink - mount);
        if (parts.wheels > 0) {
          const side = wheel.restX > 0 ? 1 : -1, { turn, inward, up } = foldWheel(parts.wheels, side, fold, wheel.front);
          wheel.pivot.position.x -= side * inward;
          wheel.pivot.position.y += up;
          wheel.pivot.rotation.z += turn;
        }
        if (wheel.skin) pressTyre(wheel.skin, wheel.pivot, wheel.spin, sink, loads.drag, ride?.gradient?.[2 * i], ride?.gradient?.[2 * i + 1]);
      }
      const reversing = car.forwardSpeed < -CAR_LOOK.reverseLampSpeed;
      const braking = input.brake > CAR_LOOK.stopPedalThreshold && !reversing ? 1 : 0;
      brakeLevel = damp(brakeLevel, braking, 18, dt);
      coatUniforms.uCarBrake.value = brakeLevel * form.lamps;
      coatUniforms.uCarTravel.value = car.distance % COAT.street.spacing;
      if (stops.length === 0) {
        for (const material of tails) material.emissiveIntensity = (CAR_LOOK.tailEmissive + (CAR_LOOK.brakeEmissive - CAR_LOOK.tailEmissive) * brakeLevel) * form.lamps;
      }
      const lampGain = lerp(TAIL_LAMP.night, TAIL_LAMP.day, daylightFinish) * form.lamps;
      for (const material of tailCores) material.emissiveIntensity = (TAIL_LAMP.core + TAIL_LAMP.coreBrake * brakeLevel) * lampGain;
      if (stops.length > 0) for (const material of tails) material.emissiveIntensity = (TAIL_LAMP.lens + TAIL_LAMP.lensBrake * brakeLevel) * lampGain;
      for (const material of stops) material.emissiveIntensity = CAR_LOOK.brakeEmissive * brakeLevel * form.lamps;
      const cargoShare = (hatch?.pivot.rotation.x ?? 0) / HATCH_MOTION.openRadians;
      const cargoLight = HATCH_MOTION.cargoLight;
      for (const material of cargoLenses) material.emissiveIntensity = cargoLight.lensGlow * cargoShare;
      const lightCargo = cargoShare > 0;
      if (lightCargo !== lightInCargo) {
        lightInCargo = lightCargo;
        brakeGlow.color.setHex(lightCargo ? cargoLight.colour : CAR_LOOK.brakeGlowColour);
        brakeGlow.distance = lightCargo ? cargoLight.reach : CAR_LOOK.brakeGlowReach;
        if (lightCargo) brakeGlow.position.set(...cargoLight.position);
        else brakeGlow.position.set(0, CAR_LOOK.brakeGlowHeight, -CAR_LOOK.brakeGlowBehind);
      }
      brakeGlow.intensity = lightCargo ? cargoLight.intensity * cargoShare : CAR_LOOK.brakeGlowIntensity * lerp(1, CAR_LOOK.brakeGlowByDay, daylightFinish) * brakeLevel;
      brakeGlow.intensity *= form.lamps;
      tailSplashMaterial.opacity = form.lamps * (CAR_LOOK.tailSplashIdleOpacity + (CAR_LOOK.tailSplashBrakeOpacity - CAR_LOOK.tailSplashIdleOpacity) * brakeLevel)
        * (car.onRoad ? 1 : CAR_LOOK.tailSplashOffRoadShare) * poolLevel * lerp(CAR_LOOK.tailSplashAtNight, CAR_LOOK.tailSplashByDay, daylightFinish) * lerp(1, CAR_LOOK.tailSplashInRain, wet);

      reverseLevel = damp(reverseLevel, reversing ? 1 : 0, 16, dt);
      for (const material of reverses) material.emissiveIntensity = CAR_LOOK.reverseEmissive * reverseLevel * form.lamps;

      nitroGlow.intensity = CAR_LOOK.nitroGlowIntensity * lerp(1, CAR_LOOK.nitroGlowByDay, daylightFinish) * backfire.glow * form.lamps;
      voyage?.warm(nitroGlow, CAR_LOOK.nitroGlowPosition);
      for (const material of tipMetals) material.emissiveIntensity = CAR_LOOK.tipGlow.gain * backfire.heat ** 2;
    },
    localToWorld(x, y, z, out) {
      return root.localToWorld(out.set(x, y, z));
    },
  };
}
