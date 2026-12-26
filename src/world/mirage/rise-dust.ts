import * as THREE from 'three';
import { puffSheets } from '../../fx/puff-sheets.ts';
import { seededRandom } from '../random.ts';
import { dustLumps } from './dust-lumps.ts';
import type { Landmark, LandmarkSite, LandmarkView } from './landmarks.ts';
import { CLOD_VERTEX, CLOTH_FRAGMENT, CLOTH_VERTEX, dustLightAt, PUFF_FRAGMENT, PUFF_VERTEX, ROCK_FRAGMENT, SLAB_VERTEX } from './rise-dust-skin.ts';
import { planRise, RISE, TAKES, type RisePlan } from './rise-plan.ts';
import { createQuakeWatch, RUMBLE } from './rumble.ts';

export const RISE_DUST = {
  idle: 0.3,
  order: { curtains: -5, puffs: -4 },
  cells: { count: 16, step: 7, shift: 0.618034 },
  rock: { seed: 9302, rough: [0.62, 1.12], clod: 0, slab: 1 },
} as const;

type Row = readonly number[];

export function createDustClock(takes: number = TAKES): (night: number, dt: number) => number | null {
  const watch = createQuakeWatch(), { begins, leap } = RUMBLE;
  let clock: number | null = null, last = Number.NaN;
  return (night, dt) => {
    if (watch(night) === 'rise' || !(Math.abs(night - last) < leap)) clock = night > begins && night < 1 ? night * takes : null;
    else if (night <= begins) clock = null;
    else if (clock !== null) clock += night < 1 ? Math.max((night - last) * takes, dt * RISE_DUST.idle) : dt;
    last = night;
    return clock;
  };
}

function rockGeometry(detail: number): THREE.BufferGeometry {
  const rock = new THREE.IcosahedronGeometry(1, detail), spots = rock.getAttribute('position'), random = seededRandom(RISE_DUST.rock.seed), [least, most] = RISE_DUST.rock.rough, reach = new Map<string, number>();
  for (let i = 0; i < spots.count; i++) {
    const [x, y, z] = [spots.getX(i), spots.getY(i), spots.getZ(i)], name = [x, y, z].map((part) => Math.round(part * 1000)).join(' '), long = reach.get(name) ?? least + (most - least) * random();
    reach.set(name, long);
    spots.setXYZ(i, x * long, y * long, z * long);
  }
  rock.deleteAttribute('uv');
  rock.computeVertexNormals();
  return rock;
}

function quad(): THREE.BufferGeometry {
  const sheet = new THREE.BufferGeometry();
  sheet.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  sheet.setIndex([0, 1, 2, 0, 2, 3]);
  return sheet;
}

function instanced<Item>(shape: THREE.BufferGeometry, items: readonly Item[], rows: Readonly<Record<string, (item: Item, index: number) => Row>>): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  for (const [name, attribute] of Object.entries(shape.attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(shape.index);
  for (const [name, row] of Object.entries(rows)) {
    const numbers = items.map(row);
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(numbers.flat()), numbers[0]?.length ?? 4));
  }
  geometry.instanceCount = items.length;
  return geometry;
}

export function dustShapes({ puffs, curtains, clods, slabs }: RisePlan) {
  const { cells, rock } = RISE_DUST;
  return {
    puffs: instanced(quad(), puffs, {
      aFrom: ({ from, born }) => [...from, born],
      aWay: ({ way, life }) => [...way, life],
      aMove: ({ drag, rise, wind, falls }) => [drag, rise, wind, falls],
      aSize: ({ size, grow, density }) => [...size, grow, density],
      aLook: ({ spin, thin, lit }, i) => [i * cells.step % cells.count + i * cells.shift % 1, spin, thin, lit],
      aShape: ({ wide, lead }) => [wide, lead],
    }),
    curtains: instanced(quad(), curtains, {
      aAt: ({ at, begins }) => [...at, begins],
      aCloth: ({ along, width, long }) => [...along, width, long],
      aFlow: ({ flows, speed, density, ground }) => [flows, speed, density, ground],
      aSoft: ({ soft }) => [soft],
    }),
    clods: instanced(rockGeometry(rock.clod), clods, {
      aAt: ({ at, released }) => [...at, released],
      aFly: ({ fly, spin }) => [...fly, spin[2]],
      aLump: ({ size, floor }) => [...size, floor],
      aSpin: ({ spin }, i) => [spin[0], i * cells.shift % 1],
    }),
    slabs: instanced(rockGeometry(rock.slab), slabs, {
      aAt: ({ at, breaks }) => [...at, breaks],
      aOut: ({ out, lean, high }) => [...out, lean, high],
      aBlock: ({ size }, i) => [...size, i * cells.shift % 1],
    }),
  };
}

type Span = readonly [from: number, until: number];
const spanOf = (spans: readonly Span[]): Span => [Math.min(...spans.map(([from]) => from)), Math.max(...spans.map(([, until]) => until))];

export function dustSpans({ puffs, curtains, clods, slabs }: RisePlan): Readonly<Record<'puffs' | 'curtains' | 'clods' | 'slabs', Span>> {
  const { falls } = RISE.clods, sunk = RISE.slabs.sinks[1];
  return {
    puffs: spanOf(puffs.map(({ born, life }) => [born, born + life])),
    curtains: spanOf(curtains.map(({ begins, flows, long, speed }) => [begins, begins + flows + long / speed])),
    clods: spanOf(clods.map(({ at, released, fly, floor }) => [released, released + (fly[1] + Math.sqrt(Math.max(fly[1] ** 2 + 2 * falls * (at[1] - floor), 0))) / falls])),
    slabs: spanOf(slabs.map(({ breaks }) => [breaks, breaks + sunk])),
  };
}

export interface DustShow {
  readonly group: THREE.Group;
  update(now: number | null, night: number): void;
}

export function showDust(title: string, plan: RisePlan, shared: LandmarkSite['shared']): DustShow {
  const group = new THREE.Group(), shapes = dustShapes(plan), spans = dustSpans(plan), { softLight } = puffSheets(), uClock = { value: 0 }, { order } = RISE_DUST;
  const glow = { uKey: { value: new THREE.Vector3() }, uAir: { value: new THREE.Vector3() }, uLamp: { value: new THREE.Vector3() } };
  const cloud = { transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true } as const;
  const add = (name: string, geometry: THREE.BufferGeometry, [from, until]: Span, look: THREE.ShaderMaterialParameters, renderOrder = 0) => {
    const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTurn: shared.uTurn, uShade: shared.uShade, uDayWay: shared.uDayWay, uClock, ...glow, tLight: { value: softLight }, tLumps: { value: dustLumps() } };
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ name, uniforms, fog: true, ...look }));
    mesh.name = name;
    mesh.frustumCulled = mesh.visible = false;
    mesh.renderOrder = renderOrder;
    group.add(mesh);
    return (now: number | null): void => { mesh.visible = now !== null && now > from && now < until; };
  };
  const show: ((now: number | null) => void)[] = [];
  if (plan.slabs.length > 0) show.push(add(`${title} slabs`, shapes.slabs, spans.slabs, { vertexShader: SLAB_VERTEX, fragmentShader: ROCK_FRAGMENT }));
  if (plan.clods.length > 0) show.push(add(`${title} clods`, shapes.clods, spans.clods, { vertexShader: CLOD_VERTEX, fragmentShader: ROCK_FRAGMENT }));
  if (plan.curtains.length > 0) show.push(add(`${title} curtains`, shapes.curtains, spans.curtains, { vertexShader: CLOTH_VERTEX, fragmentShader: CLOTH_FRAGMENT, ...cloud }, order.curtains));
  if (plan.puffs.length > 0) show.push(add(`${title} dust`, shapes.puffs, spans.puffs, { vertexShader: PUFF_VERTEX, fragmentShader: PUFF_FRAGMENT, ...cloud }, order.puffs));
  group.name = `${title} dust`;
  return {
    group,
    update(now, night) {
      const { key, air, lamp } = dustLightAt(night);
      uClock.value = now ?? 0;
      glow.uKey.value.set(...key);
      glow.uAir.value.set(...air);
      glow.uLamp.value.set(...lamp);
      for (const put of show) put(now);
    },
  };
}

export function buildRiseDust({ track, shared }: Pick<LandmarkSite, 'track' | 'shared'>): Landmark {
  const dust = showDust('rise', planRise(track), shared), clock = createDustClock();
  return {
    group: dust.group,
    overlays: [dust.group],
    update({ night, dt }: LandmarkView) { dust.update(clock(night, dt), night); },
  };
}
