import * as THREE from 'three';
import { roadLift } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { mirageAssets } from './assets.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { buildFlora, type FloraAssets, type FloraView } from './flora.ts';
import { loadKit, type Kit } from './kit.ts';
import type { LandmarkMaker } from './landmarks.ts';
import { plainTexture } from './land.ts';

export const AQUEDUCT = {
  station: 2238,
  folder: 'mirage/aqueduct',
  waitFrames: 30,
  fadeSeconds: 1.6,
  detailedMetres: 280,
  grainLean: 0.85,
  tint: [1, 1, 1],
  core: { colour: 0x0c0a08, order: 1 },
  plants: { seed: 2238, lean: [0, 0.22], reach: 460 },
  clear: { wide: 12.9, tall: 8, low: -1, over: 8.5 },
} as const;

export type RuinPlant = readonly [x: number, y: number, z: number, name: string, scale: number];

export interface RuinNote {
  readonly grain: number;
  readonly plants: readonly RuinPlant[];
  readonly core: readonly (readonly number[])[];
}

interface RuinAssets {
  readonly kit: Kit;
  readonly note: RuinNote;
  readonly stone: { readonly map: THREE.Texture; readonly normalMap: THREE.Texture; readonly aoMap: THREE.Texture };
  readonly grain: THREE.Texture;
  readonly grainLean: THREE.Texture;
}

async function loadNote(): Promise<RuinNote> {
  const answer = await fetch(`${AQUEDUCT.folder}/aqueduct.json`);
  if (!answer.ok) throw new Error(`Could not load the plants of the aqueduct: ${answer.status}`);
  return await answer.json() as RuinNote;
}

async function loadRuin(): Promise<RuinAssets> {
  const picture = (name: string, colour: boolean, repeat: boolean): Promise<THREE.Texture> => plainTexture(`${AQUEDUCT.folder}/${name}.webp`, colour, repeat);
  const [kit, note, map, normalMap, aoMap, grain, grainLean] = await Promise.all([
    loadKit(`${AQUEDUCT.folder}/aqueduct.bin`), loadNote(), picture('stone-colour', true, false), picture('stone-normal', false, false), picture('stone-surface', false, false), picture('detail-colour', false, true), picture('detail-normal', false, true),
  ]);
  return { kit, note, stone: { map, normalMap, aoMap }, grain, grainLean };
}

export function ruinPlace(track: Track): THREE.Matrix4 {
  const at = frameAlong(track, AQUEDUCT.station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  return new THREE.Matrix4().makeBasis(new THREE.Vector3(-at.nx, 0, -at.nz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-at.tx, 0, -at.tz)).setPosition(at.x, roadLift(AQUEDUCT.station), at.z);
}

export function ruinPlants(plants: readonly RuinPlant[], place: THREE.Matrix4, dress: Dress): Dress {
  const names = [...new Set(plants.map(([, , , name]) => name))], wide = Object.keys(PLANT_ROW).length, rows = new Float32Array(plants.length * wide), spot = new THREE.Vector3(), random = seededRandom(AQUEDUCT.plants.seed);
  plants.forEach(([x, y, z, name, scale], row) => {
    spot.set(x, y, z).applyMatrix4(place);
    const at = row * wide;
    rows[at + PLANT_ROW.piece] = names.indexOf(name);
    rows[at + PLANT_ROW.x] = spot.x;
    rows[at + PLANT_ROW.y] = spot.y;
    rows[at + PLANT_ROW.z] = spot.z;
    rows[at + PLANT_ROW.yaw] = between(random, 0, Math.PI * 2);
    rows[at + PLANT_ROW.lean] = between(random, ...AQUEDUCT.plants.lean);
    rows[at + PLANT_ROW.scale] = scale;
    rows[at + PLANT_ROW.station] = AQUEDUCT.station;
    rows[at + PLANT_ROW.seed] = random();
  });
  return { ...dress, plants: rows, note: { ...dress.note, plants: names } };
}

const SHARED = ['position', 'normal', 'uv', 'color'] as const;

export function ownBeds({ kits, sheets }: FloraAssets): FloraAssets {
  const twin = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => {
    const made = new THREE.BufferGeometry();
    made.setIndex(geometry.getIndex());
    for (const name of SHARED) if (geometry.hasAttribute(name)) made.setAttribute(name, geometry.getAttribute(name));
    made.boundingSphere = geometry.boundingSphere?.clone() ?? null;
    return made;
  };
  return { sheets, kits: new Map([...kits].map(([name, kit]) => [name, new Map([...kit].map(([piece, meshes]) => [piece, meshes.map(({ material, geometry }) => ({ material, geometry: twin(geometry) }))] as const))] as const)) };
}

export function coreSheet(panels: RuinNote['core']): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry(), places = new Float32Array(panels.flat());
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(places.length).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  geometry.setIndex(panels.flatMap((_, panel) => [0, 1, 2, 0, 2, 3].map((corner) => panel * 4 + corner)));
  return geometry;
}

const SHOWN_GLSL = 'if (shardHash(floor(gl_FragCoord.xy) * 0.618 + 3.1) >= uShown) discard;';

const coreSkin = (shared: MirageUniforms, shown: THREE.IUniform<number>): THREE.MeshStandardMaterial =>
  finish(new THREE.MeshStandardMaterial({ color: AQUEDUCT.core.colour, roughness: 1, metalness: 0 }), shared, 'aqueduct-core', { uniforms: { uShown: shown }, declare: 'uniform float uShown;', fragment: SHOWN_GLSL });

function stoneSkin({ stone, note, grain, grainLean }: RuinAssets, shared: MirageUniforms, shown: THREE.IUniform<number>): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ ...stone, roughnessMap: stone.aoMap, color: new THREE.Color().setRGB(...AQUEDUCT.tint), roughness: 1, metalness: 0, normalScale: new THREE.Vector2(1, -1) });
  return finish(material, shared, 'aqueduct', {
    probes: true,
    open: 1,
    uniforms: { uShown: shown, uGrain: { value: note.grain }, tGrain: { value: grain }, tGrainLean: { value: grainLean } },
    declare: 'uniform float uShown; uniform float uGrain; uniform sampler2D tGrain; uniform sampler2D tGrainLean;',
    normal: `vec2 grainLean = texture2D(tGrainLean, vNormalMapUv * uGrain).xy * 2.0 - 1.0;
normal = normalize(normal + (tbn[0] * grainLean.x - tbn[1] * grainLean.y) * ${AQUEDUCT.grainLean});`,
    fragment: `${SHOWN_GLSL}
diffuseColor.rgb *= texture2D(tGrain, vMapUv * uGrain).rgb * 2.0;
${DAY_FILL_GLSL}`,
  });
}

interface Ruin {
  readonly root: THREE.Group;
  readonly near: THREE.Group;
  readonly far: THREE.Group;
  readonly plants: FloraView;
}

function buildRuin(assets: RuinAssets, track: Track, shared: MirageUniforms, shown: THREE.IUniform<number>): Ruin {
  const root = new THREE.Group(), near = new THREE.Group(), far = new THREE.Group(), stones = new THREE.Group(), skin = stoneSkin(assets, shared, shown), place = ruinPlace(track), { flora, dress } = mirageAssets();
  const put = (into: THREE.Group, name: string, geometry: THREE.BufferGeometry, material: THREE.Material, side: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `aqueduct-${name}`;
    mesh.scale.z = side;
    mesh.layers.set(UNREFLECTED_LAYER);
    into.add(mesh);
    return mesh;
  };
  const stand = (into: THREE.Group, name: string, mirrored: boolean): void => {
    for (const { geometry } of assets.kit.get(name) ?? []) for (const side of mirrored ? [1, -1] : [1]) {
      const mesh = put(into, name, geometry, skin, side);
      mesh.castShadow = mesh.receiveShadow = true;
      if (into === far) mesh.layers.enable(WATER_LAYER);
    }
  };
  stand(near, 'near', true);
  const core = coreSheet(assets.note.core), dark = coreSkin(shared, shown);
  for (const side of [1, -1]) put(near, 'core', core, dark, side).renderOrder = AQUEDUCT.core.order;
  stand(near, 'rubble', false);
  stand(far, 'far', true);
  stones.add(near, far);
  stones.applyMatrix4(place);
  const plants = buildFlora(ownBeds(flora), ruinPlants(assets.note.plants, place, dress), shared);
  root.add(stones, plants.group);
  root.updateMatrixWorld(true);
  return { root, near, far, plants };
}

export const buildAqueduct: LandmarkMaker = ({ track, shared, stage }) => {
  const group = new THREE.Group(), shown = { value: 0 }, middle = new THREE.Vector3().setFromMatrixPosition(ruinPlace(track)), ahead = new THREE.Vector3();
  let frames = 0, ruin: Ruin | null = null;
  const start = async (): Promise<void> => {
    const built = buildRuin(await loadRuin(), track, shared, shown);
    await stage.compile(built.root);
    group.add(built.root);
    ruin = built;
  };
  group.name = 'aqueduct';
  return {
    group,
    overlays: [group],
    update({ dt, eye }) {
      frames++;
      if (frames === AQUEDUCT.waitFrames) void start().catch((error: unknown) => console.error(error));
      if (!ruin) return;
      const away = Math.hypot(eye.x - middle.x, eye.z - middle.z);
      shown.value = Math.min(1, shown.value + dt / AQUEDUCT.fadeSeconds);
      ruin.near.visible = away < AQUEDUCT.detailedMetres;
      ruin.far.visible = !ruin.near.visible;
      ruin.plants.group.visible = away < AQUEDUCT.plants.reach;
      if (!ruin.plants.group.visible) return;
      stage.camera.getWorldDirection(ahead);
      ruin.plants.update({ x: eye.x, z: eye.z, yaw: Math.atan2(ahead.x, ahead.z), detail: 1 });
    },
  };
};
