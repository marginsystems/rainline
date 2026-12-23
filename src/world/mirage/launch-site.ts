import * as THREE from 'three';
import { clamp, lerp } from '../../../sim/math.ts';
import { captureModeOf } from '../../capture-mode.ts';
import { loadModel } from '../../render/models.ts';
import { fillTexture } from '../../render/pictures.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber as number } from './glsl.ts';
import { LAND } from './ground-plan.ts';
import type { Landmark, LandmarkSite } from './landmarks.ts';
import { buildFlame, flameLength } from './launch-flame.ts';
import { buildLaunchLamps, readLamps, type LampsView } from './launch-lamps.ts';
import { CLIMB, flightAt, LAUNCH_CLOCK, poseAt, stepLaunch, type LaunchPose, type LaunchState } from './launch-plan.ts';
import { PAD, planGround, planLanding, planTrail, planVapour } from './launch-puffs.ts';
import { buildSmoke, createSmokeLight, SMOKE } from './launch-smoke.ts';

export const LAUNCH_SITE = {
  folder: 'mirage/launch/',
  place: [-440, 600],
  toward: [0.887, -0.4625],
  waitFrames: 50,
  shown: [560, 2420],
  appear: [[560, 960], [1135, 1235], [1910, 2420]],
  culledFrom: 980,
  litRange: 4,
  flood: 58,
  under: { colour: [9, 4.4, 1.5], metres: 36, side: 0.4, soon: 9, least: 0.25, apart: 0.001 },
  fire: { bright: 15, least: 4, share: 0.7 },
  blaze: { colour: [5.2, 2.75, 1.02], day: 0.12, down: 34, share: 0.4, seen: 900 },
  flicker: [[31, 0.05], [47.3, 0.035], [12.7, 0.03]],
  leanIn: 0.22,
  anisotropy: 8,
  shipUp: 70,
  strutShare: 0.62,
  strutLeast: 0.05,
  legLong: 12.76,
  roar: { near: 620, reach: 2300, loud: 1, landing: 0.62, up: 20 },
  order: { trail: -9, back: -8, flame: -7, front: -6, lamps: -5 },
  query: 'mission',
} as const;

type SolidName = 'site' | 'arms' | 'walkway' | 'booster' | 'ship' | 'leg' | 'strut';
interface Pivot { readonly at: readonly [number, number, number]; readonly open: number }
export const PIVOTS: Readonly<Record<'arms' | 'walkway' | 'leg' | 'strut', Pivot>> = {
  arms: { at: [17.5, 0, -6], open: -1.55 }, walkway: { at: [17.5, 0, -6], open: -1.62 }, leg: { at: [5.5, 1.4, 0], open: -Math.PI * 0.7 }, strut: { at: [5.05, 8.4, 0], open: 0 },
};
export const LEG_TURNS = [45, 135, 225, 315] as const;

export const siteTurn = Math.atan2(LAUNCH_SITE.toward[0], LAUNCH_SITE.toward[1]);

export const flickerAt = (seconds: number): number => LAUNCH_SITE.flicker.reduce((sum, [pace, size]) => sum + Math.sin(seconds * pace) * size, 1);

export const mayAppear = (station: number): boolean => LAUNCH_SITE.appear.some(([from, to]) => station >= from && station <= to);

export const inShownRange = (station: number): boolean => station >= LAUNCH_SITE.shown[0] && station <= LAUNCH_SITE.shown[1];

export function missionAsked(search: string): number {
  const mission = Number(new URLSearchParams(search).get(LAUNCH_SITE.query));
  return Number.isInteger(mission) && mission > 0 ? mission : 0;
}

export function legMatrix(degrees: number, share: number): THREE.Matrix4 {
  const { at, open } = PIVOTS.leg;
  return new THREE.Matrix4().makeRotationY(degrees * Math.PI / 180).multiply(new THREE.Matrix4().makeTranslation(...at)).multiply(new THREE.Matrix4().makeRotationZ(open * share));
}

export function strutMatrix(degrees: number, share: number): THREE.Matrix4 {
  const leg = PIVOTS.leg, from = PIVOTS.strut.at, lean = -leg.open * share, along = LAUNCH_SITE.legLong * LAUNCH_SITE.strutShare;
  const x = leg.at[0] + Math.sin(lean) * along - from[0], y = leg.at[1] + Math.cos(lean) * along - from[1];
  return new THREE.Matrix4().makeRotationY(degrees * Math.PI / 180).multiply(new THREE.Matrix4().makeTranslation(...from)).multiply(new THREE.Matrix4().makeRotationZ(-Math.atan2(x, y))).multiply(new THREE.Matrix4().makeScale(1, Math.max(Math.hypot(x, y), LAUNCH_SITE.strutLeast), 1));
}

export interface StackPlace {
  readonly base: THREE.Vector3;
  readonly up: THREE.Vector3;
}

export function stackPlace({ climb, height, aside }: Pick<LaunchPose, 'climb' | 'height' | 'aside'>): StackPlace {
  const { x, y, z, lean, turn } = flightAt(climb), [px, pz] = LAUNCH_SITE.place, [tx, tz] = LAUNCH_SITE.toward, tilt = Math.min(1, aside / CLIMB.drift) * LAUNCH_SITE.leanIn;
  const up = new THREE.Vector3(-Math.sin(lean) * Math.cos(turn) - tz * tilt, Math.cos(lean), -Math.sin(lean) * Math.sin(turn) + tx * tilt).normalize();
  return { base: new THREE.Vector3(px + x - tz * aside, LAND.seaLevel + PAD.base + y + height, pz + z + tx * aside), up };
}

const DECLARE = 'uniform sampler2D tLit; uniform float uFlood; uniform vec3 uUnder; uniform vec3 uBase;';
const FRAGMENT = `vec3 launchLit = texture2D(tLit, vMapUv).rgb, launchUp = vMirage - uBase + vec3(0.0, ${number(LAUNCH_SITE.under.apart)}, 0.0);
totalEmissiveRadiance += launchLit * launchLit * ${number(LAUNCH_SITE.litRange)} * uFlood * shardAt(normalize(vMirage - cameraPosition)).x;
float launchHigh = length(launchUp);
totalEmissiveRadiance += diffuseColor.rgb * uUnder * exp(-launchHigh / ${number(LAUNCH_SITE.under.metres)}) * (${number(LAUNCH_SITE.under.side)} + ${number(1 - LAUNCH_SITE.under.side)} * max(-dot(normal, normalize((viewMatrix * vec4(launchUp, 0.0)).xyz)), 0.0));`;

interface Skin {
  readonly material: THREE.MeshStandardMaterial;
  readonly flood: THREE.IUniform<number>;
  readonly under: THREE.IUniform<THREE.Vector3>;
  readonly base: THREE.IUniform<THREE.Vector3>;
  readonly pictures: readonly (readonly [THREE.Texture, string])[];
}

const picture = (space: string): THREE.Texture => {
  const texture = new THREE.Texture();
  texture.flipY = false;
  texture.colorSpace = space;
  texture.anisotropy = LAUNCH_SITE.anisotropy;
  return texture;
};

function skin(name: 'site' | 'stack', shared: MirageUniforms): Skin {
  const map = picture(THREE.SRGBColorSpace), orm = picture(THREE.NoColorSpace), lit = picture(THREE.NoColorSpace), flood = { value: 1 }, under = { value: new THREE.Vector3() }, base = { value: new THREE.Vector3() };
  const material = new THREE.MeshStandardMaterial({ map, aoMap: orm, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 });
  return {
    material: finish(material, shared, `launch ${name}`, { declare: DECLARE, fragment: FRAGMENT, uniforms: { tLit: { value: lit }, uFlood: flood, uUnder: under, uBase: base } }), flood, under, base,
    pictures: [[map, `${name}-colour.webp`], [orm, `${name}-orm.webp`], [lit, `${name}-night.webp`]],
  };
}

interface Solids {
  readonly lamps: LampsView;
  readonly arms: THREE.Object3D;
  readonly walkway: THREE.Object3D;
  readonly booster: THREE.Object3D;
  readonly ship: THREE.Object3D;
  readonly legs: THREE.InstancedMesh;
  readonly struts: THREE.InstancedMesh;
  readonly meshes: readonly THREE.Mesh[];
}

export function launchDay({ shared, stage }: LandmarkSite): Landmark {
  const { folder, place: [px, pz], order } = LAUNCH_SITE, group = new THREE.Group(), solid = new THREE.Group(), stack = new THREE.Group(), air = new THREE.Group(), airPad = new THREE.Group();
  group.name = 'launch site';
  for (const pad of [solid, airPad]) {
    pad.position.set(px, LAND.seaLevel, pz);
    pad.rotation.y = siteTurn;
  }
  const skins = { site: skin('site', shared), stack: skin('stack', shared) }, light = picture(THREE.NoColorSpace), shade = picture(THREE.NoColorSpace), centre = new THREE.Vector3(px, LAND.seaLevel + PAD.base + LAUNCH_SITE.roar.up, pz);
  const smoke = createSmokeLight(light, shade, centre, LAND.seaLevel), ground = planGround(), flame = buildFlame(shared, LAND.seaLevel + PAD.table, order.flame);
  const behind = buildSmoke('launch steam behind', ground.filter(({ from, way }) => from[2] + way[2] < 0), smoke, shared, order.back), front = buildSmoke('launch steam in front', ground.filter(({ from, way }) => from[2] + way[2] >= 0), smoke, shared, order.front);
  const trail = buildSmoke('launch trail', planTrail(), smoke, shared, order.trail), landing = buildSmoke('landing steam', planLanding(), smoke, shared, order.front), vapour = buildSmoke('tank vapour', planVapour(), smoke, shared, order.front, true);
  trail.mesh.position.set(px, LAND.seaLevel, pz);
  airPad.add(behind.mesh, front.mesh, landing.mesh, vapour.mesh);
  air.add(airPad, trail.mesh, flame.mesh);
  group.add(solid, stack, air);
  solid.visible = stack.visible = false;

  const roar = { sound: 'far-launch' as const, place: centre, loud: LAUNCH_SITE.roar.loud as number, rate: 1, near: LAUNCH_SITE.roar.near, reach: LAUNCH_SITE.roar.reach, takes: 0 };
  const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), siteTurn), lean = new THREE.Quaternion(), sky = new THREE.Vector3(0, 1, 0), fromEye = new THREE.Vector3();
  const search = typeof window === 'undefined' ? '' : window.location.search, asked = missionAsked(search), filmed = captureModeOf(search) !== null;
  let frames = 0, seconds = 0, state: LaunchState | null = null, solids: Solids | null = null, shown = false, legShare = -1;

  const load = async (): Promise<void> => {
    const files = [...skins.site.pictures, ...skins.stack.pictures, [light, 'puff-light.webp'] as const, [shade, 'puff-shade.webp'] as const].map(([texture, file]) => fillTexture(texture, folder + file));
    const [model] = await Promise.all([loadModel(`${folder}launch.glb`), ...files.map(({ loaded }) => loaded)]);
    await Promise.all(files.map(({ sent }) => sent));
    const find = (name: SolidName): THREE.Mesh => {
      const mesh = model.scene.getObjectByName(name);
      if (!(mesh instanceof THREE.Mesh)) throw new Error(`The launch model has no ${name}`);
      return mesh;
    };
    const part = (name: SolidName, material: THREE.Material): THREE.Mesh => new THREE.Mesh(find(name).geometry, material), four = (name: SolidName): THREE.InstancedMesh => new THREE.InstancedMesh(find(name).geometry, skins.stack.material, LEG_TURNS.length);
    const site = part('site', skins.site.material), arms = part('arms', skins.site.material), walkway = part('walkway', skins.site.material), booster = part('booster', skins.stack.material), ship = part('ship', skins.stack.material), legs = four('leg'), struts = four('strut');
    const lamps = buildLaunchLamps(readLamps(find('site').userData.lamps), shared, order.lamps);
    arms.position.set(...PIVOTS.arms.at);
    walkway.position.set(...PIVOTS.walkway.at);
    ship.position.y = LAUNCH_SITE.shipUp;
    solid.add(site, arms, walkway);
    stack.add(booster, ship, legs, struts);
    airPad.add(lamps.mesh);
    lamps.mesh.visible = false;
    await stage.compile(group);
    solids = { lamps, arms, walkway, booster, ship, legs, struts, meshes: [site, arms, walkway, booster, ship, legs, struts] };
  };

  const openLegs = ({ legs, struts }: Solids, share: number): void => {
    if (share === legShare) return;
    legShare = share;
    LEG_TURNS.forEach((degrees, i) => {
      legs.setMatrixAt(i, legMatrix(degrees, share));
      struts.setMatrixAt(i, strutMatrix(degrees, share));
    });
    for (const mesh of [legs, struts]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  };

  const pose = (now: LaunchState, night: number, eye: THREE.Vector3, built: Solids): void => {
    const { under, fire, blaze } = LAUNCH_SITE, at = poseAt(now), { base, up } = stackPlace(at), full = at.act === 'land' ? 0 : 1, flicker = flickerAt(seconds), long = flameLength(at.thrust, full), near = clamp(1 - (base.y - LAND.seaLevel - PAD.base) / blaze.seen, 0, 1);
    built.arms.rotation.y = PIVOTS.arms.open * at.arms;
    built.walkway.rotation.y = PIVOTS.walkway.open * at.walkway;
    built.ship.visible = at.ship;
    openLegs(built, at.legs);
    stack.visible = at.booster;
    lean.setFromUnitVectors(sky, up);
    stack.quaternion.copy(lean).multiply(yaw);
    fromEye.copy(base).sub(eye);
    const pull = Math.min(1, SMOKE.far / Math.max(fromEye.length(), 1));
    stack.position.copy(eye).addScaledVector(fromEye, pull);
    stack.scale.setScalar(pull);
    skins.stack.flood.value = Math.exp(-(at.climb + at.height) / LAUNCH_SITE.flood);
    skins.stack.base.value.copy(stack.position);
    skins.stack.under.value.set(...under.colour).multiplyScalar(at.thrust * flicker * clamp((at.climb + at.height) / under.soon, under.least, 1));
    flame.from.copy(base);
    flame.along.copy(up).negate();
    flame.show({ thrust: at.thrust * flicker, full, clock: seconds, gap: base.y - LAND.seaLevel - PAD.table });
    smoke.uFire.value = at.thrust * flicker * fire.bright;
    smoke.uFireFrom.value.copy(base);
    smoke.uFireTo.value.copy(base).addScaledVector(flame.along, Math.max(fire.least, Math.min(long * fire.share, base.y - LAND.seaLevel - PAD.table + fire.least)));
    shared.uBlaze.value.setRGB(...blaze.colour).multiplyScalar(at.thrust * flicker * lerp(blaze.day, 1, night) * near);
    shared.uBlazeAt.value.copy(base).addScaledVector(flame.along, Math.min(blaze.down, long * blaze.share));
    const flying = at.act === 'launch', touching = at.act === 'land';
    for (const view of [behind, front, trail]) view.show(now.clock, flying ? 1 : 0);
    landing.show(now.clock, touching ? 1 : 0);
    vapour.show(seconds, touching ? 0 : at.vapour);
    built.lamps.update(seconds);
  };

  return {
    group, overlays: [air], voices: [roar],
    update({ dt, lap, station, speed, night, eye }) {
      if (++frames === LAUNCH_SITE.waitFrames) void load().catch((error: unknown) => console.warn('The launch platform is missing.', error));
      seconds += dt;
      const before = state;
      state = stepLaunch(state, { dt, lap: Math.max(lap, asked), station, speed });
      if (!solids) return;
      const wanted = inShownRange(station), changed = wanted && (shown || filmed || mayAppear(station));
      if (changed !== shown) {
        shown = changed;
        solid.visible = air.visible = shown;
        solids.lamps.mesh.visible = shown;
      }
      if (!shown) {
        stack.visible = false;
        shared.uBlaze.value.setScalar(0);
        return;
      }
      for (const mesh of solids.meshes) mesh.frustumCulled = station > LAUNCH_SITE.culledFrom;
      pose(state, night, eye, solids);
      const lights = poseAt(state).act === 'land' ? LAUNCH_CLOCK.landAt - LAUNCH_CLOCK.landBurn : LAUNCH_CLOCK.igniteAt;
      if (before && before.mission === state.mission && before.clock < lights && state.clock >= lights) {
        roar.loud = poseAt(state).act === 'land' ? LAUNCH_SITE.roar.landing : LAUNCH_SITE.roar.loud;
        roar.takes++;
      }
    },
  };
}
