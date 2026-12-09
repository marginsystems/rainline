import { collide, createBody, setBodyYaw, settle, stepBody, touching, vec, type BoxBody, type Terrain, type Vec3 } from '../body.ts';
import { clamp } from '../math.ts';
import { sweepRailBarrier, type RailBarrier, type RailHit, type RailSweep } from './guardrails.ts';
import { obbOverlap, VEHICLES, type Footprint } from './vehicle-contact.ts';

const RESPONSE = {
  cell: 16,
  breakSpeed: { support: Infinity, streetlight: 12, sign: 3.8, signal: 9, shelter: 7.5, furniture: 4.8 },
  speedLoss: { support: 0, streetlight: 0, sign: 0.17, signal: 0.31, shelter: 0.35, furniture: 0.24 },
  minimumLoss: 1.7,
  minimumHalf: 0.04,
  shardSpeed: [1.5, 8.2],
  lateralScatter: 0.29,
  spin: [0.55, 4.2],
  spinSpeed: 0.21,
  scatterSpin: 0.62,
  debutGrace: 0.24,
  debrisReach: 8,
  minimumDebrisMass: 8,
} as const;

export type FixtureKind = keyof typeof RESPONSE.breakSpeed;

export interface FixturePartSpec {
  readonly centre: Vec3;
  readonly half: Vec3;
  readonly yaw: number;
  readonly mass: number;
}

export interface FixturePart extends FixturePartSpec {
  body: BoxBody | null;
}

export interface Fixture {
  readonly kind: FixtureKind;
  readonly parts: FixturePart[];
  broken: boolean;
}

interface Collider {
  readonly fixture: Fixture;
  readonly bounds: RailBarrier;
}

export interface RoadsideFixtures {
  readonly cells: Map<string, Collider[]>;
  readonly broken: Fixture[];
  readonly falling: Set<BoxBody>;
  readonly debris: Map<BoxBody, number>;
}

export interface FixtureHit extends RailHit {
  readonly fixture: Fixture;
}

export function createRoadsideFixtures(): RoadsideFixtures {
  return { cells: new Map(), broken: [], falling: new Set(), debris: new Map() };
}

export function fixtureBox(x: number, base: number, z: number, yaw: number, width: number, height: number, length = width): RailBarrier {
  const halfWidth = width / 2, halfLength = length / 2;
  const reachX = Math.abs(Math.cos(yaw)) * halfWidth + Math.abs(Math.sin(yaw)) * halfLength;
  const reachZ = Math.abs(Math.sin(yaw)) * halfWidth + Math.abs(Math.cos(yaw)) * halfLength;
  return {
    x, z, yaw, halfWidth, halfLength, minY: base, maxY: base + height,
    minX: x - reachX, maxX: x + reachX, minZ: z - reachZ, maxZ: z + reachZ,
  };
}

function visit<T>(cells: Map<string, T[]>, minX: number, maxX: number, minZ: number, maxZ: number, each: (cell: T[]) => void): void {
  for (let x = Math.floor(minX / RESPONSE.cell); x <= Math.floor(maxX / RESPONSE.cell); x++) {
    for (let z = Math.floor(minZ / RESPONSE.cell); z <= Math.floor(maxZ / RESPONSE.cell); z++) {
      const key = x + ',' + z;
      let cell = cells.get(key);
      if (!cell) {
        cell = [];
        cells.set(key, cell);
      }
      each(cell);
    }
  }
}

function forColliders(registry: RoadsideFixtures, minX: number, maxX: number, minZ: number, maxZ: number, each: (collider: Collider) => void): void {
  const seen = new Set<Collider>();
  for (let x = Math.floor(minX / RESPONSE.cell); x <= Math.floor(maxX / RESPONSE.cell); x++) {
    for (let z = Math.floor(minZ / RESPONSE.cell); z <= Math.floor(maxZ / RESPONSE.cell); z++) {
      for (const collider of registry.cells.get(x + ',' + z) ?? []) {
        if (seen.has(collider) || (collider.fixture.broken && collider.fixture.kind !== 'streetlight')) continue;
        seen.add(collider);
        each(collider);
      }
    }
  }
}

export function registerFixture(registry: RoadsideFixtures, kind: FixtureKind, shapes: readonly RailBarrier[]): Fixture {
  const fixture: Fixture = { kind, parts: [], broken: false };
  for (const bounds of shapes) {
    const collider = { fixture, bounds };
    visit(registry.cells, bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ, (cell) => cell.push(collider));
  }
  return fixture;
}

export function attachFixturePart(fixture: Fixture, spec: FixturePartSpec): FixturePart {
  const part: FixturePart = { ...spec, body: null };
  fixture.parts.push(part);
  return part;
}

export function firstFixtureHit(registry: RoadsideFixtures, sweep: RailSweep, body: Footprint, height: number): FixtureHit | null {
  const reach = Math.hypot(body.halfWidth, body.halfLength);
  let first: FixtureHit | null = null;
  forColliders(registry, Math.min(sweep.fromX, sweep.toX) - reach, Math.max(sweep.fromX, sweep.toX) + reach,
    Math.min(sweep.fromZ, sweep.toZ) - reach, Math.max(sweep.fromZ, sweep.toZ) + reach, ({ fixture, bounds }) => {
      const hit = sweepRailBarrier(bounds, sweep, body, height);
      if (hit && (!first || hit.time < first.time)) first = { ...hit, fixture };
    });
  return first;
}

export function fixtureOverlap(registry: RoadsideFixtures, x: number, z: number, base: number, body: Footprint, height: number): { x: number; z: number; nx: number; nz: number; depth: number } | null {
  const reach = Math.hypot(body.halfWidth, body.halfLength);
  let best: { x: number; z: number; nx: number; nz: number; depth: number } | null = null;
  forColliders(registry, x - reach, x + reach, z - reach, z + reach, ({ bounds }) => {
    if (base >= bounds.maxY || base + height <= bounds.minY) return;
    const hit = obbOverlap(x, z, body.yaw, body.halfWidth, body.halfLength, bounds.x, bounds.z, bounds.yaw, bounds.halfWidth, bounds.halfLength);
    if (hit && (!best || hit.overlap > best.depth)) best = { nx: hit.nx, nz: hit.nz, x: hit.nx * hit.overlap, z: hit.nz * hit.overlap, depth: hit.overlap };
  });
  return best;
}

export function breakFixture(registry: RoadsideFixtures, { fixture, nx, nz }: FixtureHit, speed: number): number | null {
  const kind = fixture.kind;
  if (fixture.broken || !fixture.parts.length || speed < RESPONSE.breakSpeed[kind]) return null;
  fixture.broken = true;
  registry.broken.push(fixture);
  fixture.parts.forEach((part, index) => {
    const half = vec(Math.max(RESPONSE.minimumHalf, part.half.x), Math.max(RESPONSE.minimumHalf, part.half.y), Math.max(RESPONSE.minimumHalf, part.half.z));
    const body = createBody(half, part.mass);
    Object.assign(body.position, part.centre);
    setBodyYaw(body, part.yaw);
    settle(body);
    const scatter = Math.sin(index * 2.39);
    const kick = clamp(speed * RESPONSE.speedLoss[kind] + RESPONSE.minimumLoss, ...RESPONSE.shardSpeed);
    body.velocity.x = (-nx + nz * scatter * RESPONSE.lateralScatter) * kick;
    body.velocity.z = (-nz - nx * scatter * RESPONSE.lateralScatter) * kick;
    const spin = clamp(speed * RESPONSE.spinSpeed, ...RESPONSE.spin);
    body.spin.x = -nz * spin;
    body.spin.y = scatter * RESPONSE.scatterSpin;
    body.spin.z = nx * spin;
    part.body = body;
    registry.falling.add(body);
    if (part.mass >= RESPONSE.minimumDebrisMass) registry.debris.set(body, RESPONSE.debutGrace);
  });
  return kind === 'streetlight' ? null : Math.min(speed, Math.max(RESPONSE.minimumLoss, speed * RESPONSE.speedLoss[kind]));
}

export function stepFixtureBodies(registry: RoadsideFixtures, terrain: Terrain, dt: number): void {
  for (const body of registry.falling) {
    stepBody(body, terrain, dt);
    const grace = registry.debris.get(body);
    if (grace && grace > 0) registry.debris.set(body, body.resting ? 0 : Math.max(0, grace - dt));
    if (body.resting) registry.falling.delete(body);
  }
}

export function hitFixtureDebris(
  registry: RoadsideFixtures,
  car: { x: number; z: number; yaw: number; vx: number; vz: number },
  bottom: number,
  onImpact: (loss: number, nx: number, nz: number) => void,
): void {
  let proxy: BoxBody | undefined;
  for (const [piece, grace] of registry.debris) {
    if (grace > 0 || Math.abs(car.x - piece.position.x) > RESPONSE.debrisReach || Math.abs(car.z - piece.position.z) > RESPONSE.debrisReach) continue;
    const hull = VEHICLES.coupe;
    proxy ??= createBody(vec(hull.halfWidth, hull.height / 2, hull.halfLength), hull.mass);
    Object.assign(proxy.position, { x: car.x, y: bottom + hull.height / 2, z: car.z });
    Object.assign(proxy.velocity, { x: car.vx, y: 0, z: car.vz });
    Object.assign(proxy.spin, { x: 0, y: 0, z: 0 });
    setBodyYaw(proxy, car.yaw);
    const hit = touching(proxy, piece);
    if (!hit) continue;
    const before = Math.hypot(car.vx, car.vz);
    const closing = collide(proxy, piece, hit);
    car.x = proxy.position.x;
    car.z = proxy.position.z;
    car.vx = proxy.velocity.x;
    car.vz = proxy.velocity.z;
    if (!piece.resting) registry.falling.add(piece);
    const loss = before - Math.hypot(car.vx, car.vz);
    if (closing > 0 && loss > 0) onImpact(loss, -hit.normal.x, -hit.normal.z);
  }
}
