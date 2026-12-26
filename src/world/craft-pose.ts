import { clamp, lerp } from '../../sim/math.ts';
import type { CraftParts } from '../../sim/mirage/craft.ts';

export type Point = readonly [number, number, number];
export type Beat = readonly [number, number];

export const CRAFT = {
  wing: {
    stations: [[0.86, 0.247, 0.56, -0.46, 0.104], [1.03, 0.253, 0.71, -0.85, 0.116], [2.7, 0.317, 0.1, -0.8, 0.076], [4.26, 0.482, -0.3, -0.86, 0.034]],
    camber: 0.012,
    nose: 0.085,
    tail: 0.74,
    hinge: [2.7, 0.395, -0.21],
    lugs: [0.0, -0.22, -0.46],
    fold: 175.4,
    pivot: [1.3, 0.25, -0.55],
    swing: { angle: 90, slide: 0.8, cam: 0.075 },
    drum: { radius: 0.094, low: 0.187, high: 0.325 },
    yoke: { radius: 0.112, top: [0.327, 0.339], bottom: [0.171, 0.185], reach: [0.3, 0.68] },
    flap: { span: [1.5, 2.58], droop: 27 },
    aileron: { span: [2.96, 4.02], check: 10, steer: 17 },
    winglet: { hinge: [4.245, 0.52, -0.6], cant: 68, fold: 118, height: 0.42, root: [-0.34, -0.86], tip: [-0.66, -0.92], thick: [0.026, 0.012] },
    rail: { ahead: 0.16, behind: -0.6, radius: 0.026 },
    rams: { x: [2.08, 2.85], up: 0.034, z: { Front: -0.11, Rear: -0.34 } },
  },
  fin: {
    base: [0.66, 0.86],
    cant: 18,
    lead: [-1.1, -1.71],
    trail: [-1.75, -1.98],
    height: 0.8,
    thick: [0.054, 0.022],
    foot: [0.12, -0.02],
    down: [-0.2307, -0.71, 0.3],
    tuck: 0.18,
    rake: 9,
    rudder: { share: 0.68, from: 0.14, to: 0.7, steer: 13 },
  },
  canard: { at: [1.02, 0.745, 1.36], root: 0.9, tip: 1.62, rise: 0.105, lead: [1.62, 1.31], trail: [1.12, 1.07], thick: [0.034, 0.014], slide: 0.66, sink: 0.02, stowed: 11, climb: 11, check: 8 },
  jet: {
    at: [0, 0.46],
    collar: { radius: [0.262, 0.306], from: -1.9, to: -2.12, back: 1 },
    tube: { radius: 0.25, from: -1.98, to: -2.2 },
    floor: -2.092,
    petals: { count: 12, hinge: [0.246, -2.19], length: 0.34, thick: 0.008, drawn: 7, shut: 15, idle: 11, open: -1 },
    rods: { from: [0.284, -2.125], to: [0.268, -2.35] },
    slide: 1.15,
  },
  intake: { hinge: [1.05, 0.63, -1.02], back: 0.3, shut: 9 },
  arch: { ahead: 1.325, behind: -1.325, inside: 0.55, outside: [1.03, 1.05], half: 0.375, level: [0.132, 0.15], back: 0.53, tuck: 0.08 },
  keel: {
    half: 0.55,
    chine: 0.05,
    deck: 0.129,
    deep: -0.24,
    sections: { Aft: [-1.7, -0.62], Mid: [-0.6, 0.5], Fore: [0.52, 1.5] },
    lift: 0.4,
    tilt: 3,
    ahead: { Aft: 0.3, Mid: 0.12, Fore: 0 },
  },
  bow: { from: 1.42, to: 2.96, back: 1.32, up: 0.31 },
  transom: { at: [0, 0.02, -1.72], back: 0.4, up: 0.4, jets: { x: 0.25, y: 0.055, radius: 0.092, from: -1.82, to: -2.16 }, push: 0.2, steer: 17 },
  sponson: {
    at: [1.29, 0.01, 0],
    half: [0.13, 0.145],
    main: [-0.92, 0.92],
    nose: 1.74,
    tail: -1.98,
    path: [[-0.68, 0.33], [-0.5, -0.31], [-0.09, -0.33], [0, 0]],
    roll: 62,
    low: 0.075,
    under: [0, 0.3],
    ends: { nose: 0.84, tail: 1.08 },
    arms: { Front: { body: [0.93, 0.145, 0.56], rod: [1.185, 0.045, 0.56] }, Rear: { body: [0.93, 0.145, -0.56], rod: [1.185, 0.045, -0.56] } },
  },
  wheel: { turn: 90, inward: 0.226, up: 0.04, swell: 0.05 },
  lamps: { wing: { at: [4.264, 0.494, -0.932], radius: 0.019, long: 0.044 }, tail: { at: [0.9072, 1.6209, -1.998], radius: 0.016, long: 0.036 } },
} as const;

export const CRAFT_BEATS = {
  lag: 0.03,
  settle: { from: 0.62, reached: 0.8 },
  wings: { slide: [0.1, 0.4], swing: [0.12, 0.5], outer: [0.36, 0.78], winglet: [0.68, 0.9], flapsDown: [0.68, 0.8], flapsUp: [0.84, 1], check: [0.8, 1] },
  tail: { rise: [0.045, 0.27], lean: [0.045, 0.16], level: [0.16, 0.29], canard: [0.24, 0.6], check: [0.64, 1] },
  jet: { collar: [0.09, 0.39], slide: [0.07, 0.74], petals: [0.6, 1], intake: [0.5, 0.9] },
  wheels: { fold: [0, 0.74], front: [0.6, 0.96], rear: [0.64, 1] },
  hull: { Aft: [0, 0.44], Mid: [0.07, 0.51], Fore: [0.14, 0.58], bowDown: [0.22, 0.54], bowOut: [0.42, 0.92], transomDown: [0.03, 0.42], transomBack: [0.3, 0.72], jets: [0.6, 0.96], swing: [0.08, 0.72], ends: [0.62, 1] },
} as const;

const OVER = { slide: 0.012, sweep: 0.034, fold: 0.018, winglet: 0.035, fin: 0.02, canard: 0.02, nozzle: 0.018, keel: 0.02, swing: 0.012, wheel: 0.03 } as const;

const PAIRS = {
  WingYoke: 'wings', WingInner: 'wings', Flap: 'wings', WingOuter: 'wings', Aileron: 'wings', Winglet: 'wings', FoldRamFront: 'wings', FoldRodFront: 'wings', FoldRamRear: 'wings', FoldRodRear: 'wings', LampWing: 'wings',
  Fin: 'tail', Rudder: 'tail', Canard: 'tail', LampTail: 'tail',
  Intake: 'jet',
  ArchDoorFront: 'wheels', ArchDoorRear: 'wheels',
  Sponson: 'hull', SponsonNose: 'hull', SponsonTail: 'hull', ArmFront: 'hull', ArmRodFront: 'hull', ArmRear: 'hull', ArmRodRear: 'hull', WaterJet: 'hull',
} as const satisfies Readonly<Record<string, keyof CraftParts>>;

type Pair = keyof typeof PAIRS;

const { wing, fin, canard, jet, intake, arch, keel, bow, transom, sponson, lamps } = CRAFT;
const radians = (degrees: number): number => degrees * Math.PI / 180;
const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const UP = [Math.sin(radians(fin.cant)), Math.cos(radians(fin.cant))] as const;

const wingRow = (x: number): readonly [number, number, number, number] => {
  const [root, wide, fold, tip] = wing.stations, [a, b] = x <= wide[0] ? [root, wide] : x <= fold[0] ? [wide, fold] : [fold, tip], share = (x - a[0]) / (b[0] - a[0]);
  return [lerp(a[1], b[1], share), lerp(a[2], b[2], share), lerp(a[3], b[3], share), lerp(a[4], b[4], share)];
};

export function onWing(x: number, z: number, side: -1 | 0 | 1 = 0): Point {
  const [y, lead, trail, thick] = wingRow(x), chord = lead - trail, c = clamp((lead - z) / chord, 0, 1), { camber } = wing;
  const bow = c < 0.4 ? camber / 0.16 * (0.8 * c - c * c) : camber / 0.36 * (0.2 + 0.8 * c - c * c);
  return [x, y + bow * chord + side * 5 * thick * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c ** 2 + 0.2843 * c ** 3 - 0.1036 * c ** 4), z];
}

const hingeOn = (x: number): Point => {
  const [, lead, trail] = wingRow(x);
  return onWing(x, lerp(lead, trail, wing.tail));
};
const spanOf = ([from, to]: readonly [number, number]): readonly [Point, Point] => [hingeOn(from), hingeOn(to)];
const pinOn = (x: number, z: number): Point => {
  const [, y] = onWing(x, z, 1);
  return [x, y + wing.rams.up, z];
};
const ramAt = (z: number): { readonly body: Point; readonly rod: Point } => ({ body: pinOn(wing.rams.x[0], z), rod: pinOn(wing.rams.x[1], z) });

export const WING_LINES = { flap: spanOf(wing.flap.span), aileron: spanOf(wing.aileron.span), rams: { Front: ramAt(wing.rams.z.Front), Rear: ramAt(wing.rams.z.Rear) } } as const;

export const onFin = (height: number, z: number): Point => [fin.base[0] + UP[0] * height, fin.base[1] + UP[1] * height, z];
const finEdge = ([low, high]: readonly [number, number], height: number): number => lerp(low, high, height / fin.height);
export const rudderAt = (height: number): Point => onFin(height, lerp(finEdge(fin.lead, height), finEdge(fin.trail, height), fin.rudder.share));

const RUDDER = [rudderAt(fin.rudder.from), rudderAt(fin.rudder.to)] as const;

const PIVOTS: Readonly<Record<Pair, Point>> = {
  WingYoke: wing.pivot, WingInner: wing.pivot, Flap: middle(...WING_LINES.flap), WingOuter: wing.hinge, Aileron: middle(...WING_LINES.aileron), Winglet: wing.winglet.hinge,
  FoldRamFront: WING_LINES.rams.Front.body, FoldRodFront: WING_LINES.rams.Front.rod, FoldRamRear: WING_LINES.rams.Rear.body, FoldRodRear: WING_LINES.rams.Rear.rod, LampWing: lamps.wing.at,
  Fin: onFin(0, fin.trail[0]), Rudder: middle(...RUDDER), Canard: canard.at, LampTail: lamps.tail.at,
  Intake: intake.hinge,
  ArchDoorFront: [arch.inside, arch.level[0], arch.ahead], ArchDoorRear: [arch.inside, arch.level[0], arch.behind],
  Sponson: sponson.at, SponsonNose: [sponson.at[0], sponson.at[1], sponson.main[1]], SponsonTail: [sponson.at[0], sponson.at[1], sponson.main[0]],
  ArmFront: sponson.arms.Front.body, ArmRodFront: sponson.arms.Front.rod, ArmRear: sponson.arms.Rear.body, ArmRodRear: sponson.arms.Rear.rod,
  WaterJet: [transom.jets.x, transom.jets.y, transom.jets.from],
};

const roundJet = (turn: number, [radius, z]: readonly [number, number]): Point => [jet.at[0] + Math.sin(turn) * radius, jet.at[1] + Math.cos(turn) * radius, z];

interface Petal {
  readonly hinge: Point;
  readonly axis: Point;
  readonly rodFrom: Point;
  readonly rodTo: Point;
}

const petalsAt = (offset: number): readonly Petal[] => Array.from({ length: jet.petals.count }, (_, i) => {
  const way = Math.PI * 2 * (i + offset) / jet.petals.count;
  return { hinge: roundJet(way, jet.petals.hinge), axis: [-Math.cos(way), Math.sin(way), 0], rodFrom: roundJet(way, jet.rods.from), rodTo: roundJet(way, jet.rods.to) };
});

const PETALS = petalsAt(0), SEALS = petalsAt(0.5);

interface Single {
  readonly name: string;
  readonly part: keyof CraftParts;
  readonly pivot: Point;
}

const SINGLES: readonly Single[] = [
  { name: 'Collar', part: 'jet', pivot: [...jet.at, jet.collar.to] },
  { name: 'Nozzle', part: 'jet', pivot: [...jet.at, jet.tube.to] },
  ...PETALS.map(({ hinge }, i): Single => ({ name: `Petal${i}`, part: 'jet', pivot: hinge })),
  ...SEALS.map(({ hinge }, i): Single => ({ name: `Seal${i}`, part: 'jet', pivot: hinge })),
  ...PETALS.map(({ rodFrom }, i): Single => ({ name: `PetalRod${i}`, part: 'jet', pivot: rodFrom })),
  { name: 'KeelAft', part: 'hull', pivot: [0, keel.deck, keel.sections.Aft[1]] },
  { name: 'KeelMid', part: 'hull', pivot: [0, keel.deck, keel.sections.Mid[1]] },
  { name: 'KeelFore', part: 'hull', pivot: [0, keel.deck, keel.sections.Fore[1]] },
  { name: 'Bow', part: 'hull', pivot: [0, keel.deck, bow.from] },
  { name: 'Transom', part: 'hull', pivot: transom.at },
];

export interface CraftNode {
  readonly name: string;
  readonly part: keyof CraftParts;
  readonly pivot: Point;
  readonly side: -1 | 0 | 1;
}

const NAMES = Object.keys(PAIRS) as Pair[];

export const CRAFT_NODES: readonly CraftNode[] = [
  ...NAMES.flatMap((name): CraftNode[] => {
    const [x, y, z] = PIVOTS[name], part = PAIRS[name];
    return [{ name: `${name}L`, part, pivot: [x, y, z], side: 1 }, { name: `${name}R`, part, pivot: [-x, y, z], side: -1 }];
  }),
  ...SINGLES.map((single): CraftNode => ({ ...single, side: 0 })),
];

export const MATRIX = 16;
export const freshPose = (): Float32Array => new Float32Array(CRAFT_NODES.length * MATRIX);

export interface CraftTrim {
  readonly steer: number;
  readonly climb: number;
}

export const LEVEL: CraftTrim = { steer: 0, climb: 0 };

export interface Rigid {
  xx: number;
  xy: number;
  xz: number;
  yx: number;
  yy: number;
  yz: number;
  zx: number;
  zy: number;
  zz: number;
  x: number;
  y: number;
  z: number;
}

export const fresh = (): Rigid => ({ xx: 1, xy: 0, xz: 0, yx: 0, yy: 1, yz: 0, zx: 0, zy: 0, zz: 1, x: 0, y: 0, z: 0 });

export function still(m: Rigid): Rigid {
  m.xx = m.yy = m.zz = 1;
  m.xy = m.xz = m.yx = m.yz = m.zx = m.zy = m.x = m.y = m.z = 0;
  return m;
}

export function shift(m: Rigid, x: number, y: number, z: number): Rigid {
  m.x += x;
  m.y += y;
  m.z += z;
  return m;
}

function carry(m: Rigid, by: Rigid): Rigid {
  const { xx, xy, xz, yx, yy, yz, zx, zy, zz, x, y, z } = m;
  m.xx = by.xx * xx + by.xy * yx + by.xz * zx;
  m.xy = by.xx * xy + by.xy * yy + by.xz * zy;
  m.xz = by.xx * xz + by.xy * yz + by.xz * zz;
  m.yx = by.yx * xx + by.yy * yx + by.yz * zx;
  m.yy = by.yx * xy + by.yy * yy + by.yz * zy;
  m.yz = by.yx * xz + by.yy * yz + by.yz * zz;
  m.zx = by.zx * xx + by.zy * yx + by.zz * zx;
  m.zy = by.zx * xy + by.zy * yy + by.zz * zy;
  m.zz = by.zx * xz + by.zy * yz + by.zz * zz;
  m.x = by.xx * x + by.xy * y + by.xz * z + by.x;
  m.y = by.yx * x + by.yy * y + by.yz * z + by.y;
  m.z = by.zx * x + by.zy * y + by.zz * z + by.z;
  return m;
}

const turned = fresh();

export function turn(m: Rigid, [px, py, pz]: Point, [ax, ay, az]: Point, angle: number): Rigid {
  const c = Math.cos(angle), s = Math.sin(angle), d = 1 - c, r = turned;
  r.xx = c + ax * ax * d;
  r.xy = ax * ay * d - az * s;
  r.xz = ax * az * d + ay * s;
  r.yx = ay * ax * d + az * s;
  r.yy = c + ay * ay * d;
  r.yz = ay * az * d - ax * s;
  r.zx = az * ax * d - ay * s;
  r.zy = az * ay * d + ax * s;
  r.zz = c + az * az * d;
  r.x = px - r.xx * px - r.xy * py - r.xz * pz;
  r.y = py - r.yx * px - r.yy * py - r.yz * pz;
  r.z = pz - r.zx * px - r.zy * py - r.zz * pz;
  return carry(m, r);
}

function shrink(m: Rigid, [px, py, pz]: Point, [ax, ay, az]: Point, by: number): Rigid {
  m.xx -= ax * ax * by;
  m.xy = m.yx = -ax * ay * by;
  m.xz = m.zx = -ax * az * by;
  m.yy -= ay * ay * by;
  m.yz = m.zy = -ay * az * by;
  m.zz -= az * az * by;
  const held = (ax * px + ay * py + az * pz) * by;
  m.x = ax * held;
  m.y = ay * held;
  m.z = az * held;
  return m;
}

const along = (a: Point, b: Point): Point => {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], size = Math.hypot(x, y, z);
  return [x / size, y / size, z / size];
};

const FLAP_LINE = along(...WING_LINES.flap), AILERON_LINE = along(...WING_LINES.aileron), RUDDER_LINE = along(...RUDDER), CANARD_LINE = along([0, 0, 0], [1, canard.rise, 0]);
const ACROSS: Point = [1, 0, 0], UPWARD: Point = [0, 1, 0], AHEAD: Point = [0, 0, 1], FIN_FACE: Point = [UP[1], -UP[0], 0];
const FIN_UP: Point = [UP[0], UP[1], 0], FIN_TIP = onFin(fin.height, fin.trail[1]);
const PLACES = ['Front', 'Rear'] as const, KEELS = ['Aft', 'Mid', 'Fore'] as const, SIDES = [1, -1] as const;

const OPPOSITE = -0.999, near = { x: 0, y: 0, z: 0 }, far = { x: 0, y: 0, z: 0 };

function follow(into: { x: number; y: number; z: number }, m: Rigid, [x, y, z]: Point): void {
  into.x = m.xx * x + m.xy * y + m.xz * z + m.x;
  into.y = m.yx * x + m.yy * y + m.yz * z + m.y;
  into.z = m.zx * x + m.zy * y + m.zz * z + m.z;
}

function aim(m: Rigid, from: Point, to: Point, fromOn: Rigid, toOn: Rigid, hold: 'from' | 'to'): Rigid {
  follow(near, fromOn, from);
  follow(far, toOn, to);
  const ox = to[0] - from[0], oy = to[1] - from[1], oz = to[2] - from[2], was = Math.hypot(ox, oy, oz);
  const nx = far.x - near.x, ny = far.y - near.y, nz = far.z - near.z, now = Math.max(Math.hypot(nx, ny, nz), 1e-6), scale = 1 / (was * now);
  const cx = (oy * nz - oz * ny) * scale, cy = (oz * nx - ox * nz) * scale, cz = (ox * ny - oy * nx) * scale, c = (ox * nx + oy * ny + oz * nz) * scale, k = 1 / Math.max(1 + c, 1e-6);
  if (c < OPPOSITE) {
    still(m);
    m.xx = m.yy = c;
    m.yx = cz;
    m.xy = -cz;
  } else {
    m.xx = c + cx * cx * k;
    m.xy = cx * cy * k - cz;
    m.xz = cx * cz * k + cy;
    m.yx = cy * cx * k + cz;
    m.yy = c + cy * cy * k;
    m.yz = cy * cz * k - cx;
    m.zx = cz * cx * k - cy;
    m.zy = cz * cy * k + cx;
    m.zz = c + cz * cz * k;
  }
  const [px, py, pz] = hold === 'from' ? from : to, at = hold === 'from' ? near : far;
  m.x = at.x - m.xx * px - m.xy * py - m.xz * pz;
  m.y = at.y - m.yx * px - m.yy * py - m.yz * pz;
  m.z = at.z - m.zx * px - m.zy * py - m.zz * pz;
  return m;
}

export const inside = (value: number, [from, to]: Beat): number => clamp((value - from) / (to - from), 0, 1);
const glide = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
export const ease = (value: number, beat: Beat): number => glide(inside(value, beat));

export function settled(value: number, beat: Beat, over: number): number {
  const t = inside(value, beat), { from, reached } = CRAFT_BEATS.settle, hump = Math.sin(Math.PI * clamp((t - from) / (1 - from), 0, 1));
  return glide(Math.min(t / reached, 1)) + over * hump * hump;
}

const bump = (value: number, up: Beat, down: Beat): number => ease(value, up) * (1 - ease(value, down));
const wiggle = (value: number, beat: Beat): number => {
  const t = inside(value, beat);
  return Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI);
};

export const ownShare = (part: number, side: -1 | 0 | 1): number => clamp(part * (1 + CRAFT_BEATS.lag) - (side < 0 ? CRAFT_BEATS.lag : 0), 0, 1);

export interface WheelFold {
  turn: number;
  inward: number;
  up: number;
}

export function foldWheel(wheels: number, side: -1 | 1, into: WheelFold): WheelFold {
  const { wheel } = CRAFT, share = settled(ownShare(wheels, side), CRAFT_BEATS.wheels.fold, OVER.wheel), held = Math.min(share, 1);
  into.turn = -side * radians(wheel.turn) * share;
  into.inward = wheel.inward * held;
  into.up = wheel.up * held + wheel.swell * Math.sin(Math.PI * held);
  return into;
}

const LEFT = Object.fromEntries(NAMES.map((name) => [name, fresh()])) as Record<Pair, Rigid>;
const STILL = fresh(), lone = fresh(), petal = fresh(), nozzle = fresh(), stern = fresh();

function poseWings(share: number, steer: number): void {
  const { wings: beat } = CRAFT_BEATS, { pivot, swing, winglet } = wing, moved = settled(share, beat.slide, OVER.slide), out = swing.slide * (moved - 1), cam = -swing.cam * Math.sin(Math.PI * clamp(moved, 0, 1));
  shift(still(LEFT.WingYoke), out, 0, cam);
  const inner = shift(turn(still(LEFT.WingInner), pivot, UPWARD, -radians(swing.angle) * (1 - settled(share, beat.swing, OVER.sweep))), out, 0, cam);
  const droop = -radians(wing.flap.droop) * bump(share, beat.flapsDown, beat.flapsUp);
  carry(turn(still(LEFT.Flap), WING_LINES.flap[0], FLAP_LINE, droop), inner);
  const outer = carry(turn(still(LEFT.WingOuter), wing.hinge, AHEAD, radians(wing.fold) * (1 - settled(share, beat.outer, OVER.fold))), inner);
  carry(still(LEFT.LampWing), outer);
  const roll = radians(wing.aileron.check) * wiggle(share, beat.check) + radians(wing.aileron.steer) * steer * ease(share, beat.check);
  carry(turn(still(LEFT.Aileron), WING_LINES.aileron[0], AILERON_LINE, roll), outer);
  carry(turn(still(LEFT.Winglet), winglet.hinge, AHEAD, radians(winglet.fold) * (1 - settled(share, beat.winglet, OVER.winglet))), outer);
  for (const place of PLACES) {
    const { body: from, rod: to } = WING_LINES.rams[place];
    aim(LEFT[`FoldRam${place}`], from, to, inner, outer, 'from');
    aim(LEFT[`FoldRod${place}`], from, to, inner, outer, 'to');
  }
}

function poseTail(share: number, steer: number, climb: number): void {
  const { tail: beat } = CRAFT_BEATS, [dx, dy, dz] = fin.down, left = 1 - settled(share, beat.rise, OVER.fin);
  const lean = radians(fin.rake) * bump(share, beat.lean, beat.level), stood = shift(turn(shrink(still(LEFT.Fin), FIN_TIP, FIN_UP, fin.tuck * Math.max(left, 0)), PIVOTS.Fin, FIN_FACE, lean), dx * left, dy * left, dz * left);
  carry(still(LEFT.LampTail), stood);
  const rudder = radians(fin.rudder.steer) * (wiggle(share, beat.check) - steer * ease(share, beat.check));
  carry(turn(still(LEFT.Rudder), RUDDER[0], RUDDER_LINE, rudder), stood);
  const slid = settled(share, beat.canard, OVER.canard), back = canard.slide * (slid - 1), level = Math.min(slid, 1) - 1;
  const pitch = radians(canard.check) * wiggle(share, beat.check) - radians(canard.climb) * climb * ease(share, beat.check) - radians(canard.stowed) * level;
  shift(turn(still(LEFT.Canard), canard.at, CANARD_LINE, pitch), back, back * canard.rise + canard.sink * level, 0);
}

function poseBesideHull(share: number, wings: number, steer: number): void {
  const { hull: beat } = CRAFT_BEATS, q = settled(share, beat.swing, OVER.swing), t = Math.min(q, 1), s = 1 - t, [a, b, c, d] = sponson.path;
  const ends = ease(share, beat.ends), first = s * s * s, second = 3 * s * s * t, third = 3 * s * t * t, last = t * t * t;
  const x = first * a[0] + second * b[0] + third * c[0] + last * d[0], y = first * a[1] + second * b[1] + third * c[1] + last * d[1];
  const main = shift(turn(still(LEFT.Sponson), sponson.at, AHEAD, -radians(sponson.roll) * (1 - q)), x, y - sponson.low * ease(wings, sponson.under), 0);
  carry(shift(still(LEFT.SponsonNose), 0, 0, -sponson.ends.nose * (1 - ends)), main);
  carry(shift(still(LEFT.SponsonTail), 0, 0, sponson.ends.tail * (1 - ends)), main);
  for (const place of PLACES) {
    const { body: from, rod: to } = sponson.arms[place];
    aim(LEFT[`Arm${place}`], from, to, STILL, main, 'from');
    aim(LEFT[`ArmRod${place}`], from, to, STILL, main, 'to');
  }
  carry(shift(turn(still(LEFT.WaterJet), PIVOTS.WaterJet, UPWARD, -radians(transom.steer) * steer * ease(share, beat.jets)), 0, 0, transom.push * (1 - ease(share, beat.jets))), stern);
}

export function write(into: Float32Array, slot: number, m: Rigid, mirrored: boolean): void {
  const at = slot * MATRIX, hand = mirrored ? -1 : 1;
  into[at] = m.xx;
  into[at + 1] = m.yx * hand;
  into[at + 2] = m.zx * hand;
  into[at + 3] = 0;
  into[at + 4] = m.xy * hand;
  into[at + 5] = m.yy;
  into[at + 6] = m.zy;
  into[at + 7] = 0;
  into[at + 8] = m.xz * hand;
  into[at + 9] = m.yz;
  into[at + 10] = m.zz;
  into[at + 11] = 0;
  into[at + 12] = m.x * hand;
  into[at + 13] = m.y;
  into[at + 14] = m.z;
  into[at + 15] = 1;
}

const FIRST_SINGLE = NAMES.length * 2, SLOTS_JET = FIRST_SINGLE, SLOTS_HULL = FIRST_SINGLE + 2 + jet.petals.count * 3;
const keelHinge = (place: keyof typeof keel.sections): Point => [0, keel.deck, keel.sections[place][1]];
const KEEL_HINGES = { Aft: keelHinge('Aft'), Mid: keelHinge('Mid'), Fore: keelHinge('Fore') };

function poseJet(share: number, thrust: number, into: Float32Array, slot: number): void {
  const { jet: beat } = CRAFT_BEATS, { petals, collar } = jet;
  write(into, slot, shift(still(lone), 0, 0, collar.back * (1 - ease(share, beat.collar))), false);
  write(into, slot + 1, shift(still(nozzle), 0, 0, jet.slide * (1 - settled(share, beat.slide, OVER.nozzle))), false);
  const cone = radians(lerp(petals.shut, lerp(petals.idle, petals.open, clamp(thrust, 0, 1)), ease(share, beat.petals)) - petals.drawn);
  for (let i = 0; i < petals.count; i++) {
    const main = PETALS[i], seal = SEALS[i];
    if (!main || !seal) continue;
    carry(turn(still(petal), main.hinge, main.axis, cone), nozzle);
    write(into, slot + 2 + i, petal, false);
    write(into, slot + 2 + petals.count + i, carry(turn(still(lone), seal.hinge, seal.axis, cone), nozzle), false);
    write(into, slot + 2 + petals.count * 2 + i, aim(lone, main.rodFrom, main.rodTo, nozzle, petal, 'from'), false);
  }
}

function poseHull(share: number, into: Float32Array, slot: number): void {
  const { hull: beat } = CRAFT_BEATS;
  for (let i = 0; i < KEELS.length; i++) {
    const place = KEELS[i] ?? 'Mid', left = 1 - settled(share, beat[place], OVER.keel);
    write(into, slot + i, shift(turn(still(lone), KEEL_HINGES[place], ACROSS, radians(keel.tilt) * left), 0, keel.lift * left, keel.ahead[place] * left), false);
  }
  write(into, slot + 3, shift(still(lone), 0, bow.up * (1 - ease(share, beat.bowDown)), bow.back * (settled(share, beat.bowOut, OVER.slide) - 1)), false);
  shift(still(stern), 0, transom.up * (1 - settled(share, beat.transomDown, OVER.keel)), transom.back * (1 - settled(share, beat.transomBack, OVER.keel)));
  write(into, slot + 4, stern, false);
}

export function poseCraft(parts: CraftParts, thrust: number, { steer, climb }: CraftTrim, into: Float32Array): void {
  into.fill(0);
  if (parts.jet > 0) poseJet(parts.jet, thrust, into, SLOTS_JET);
  if (parts.hull > 0) poseHull(parts.hull, into, SLOTS_HULL);
  for (const side of SIDES) {
    const lean = steer * side, wheels = ownShare(parts.wheels, side), left = 1 - settled(ownShare(parts.jet, side), CRAFT_BEATS.jet.intake, OVER.canard);
    if (parts.wings > 0) poseWings(ownShare(parts.wings, side), lean);
    if (parts.tail > 0) poseTail(ownShare(parts.tail, side), lean, climb);
    if (parts.hull > 0) poseBesideHull(ownShare(parts.hull, side), parts.wings, lean);
    shift(turn(still(LEFT.Intake), intake.hinge, UPWARD, -radians(intake.shut) * left), -intake.back * left, 0, 0);
    const front = 1 - ease(wheels, CRAFT_BEATS.wheels.front), rear = 1 - ease(wheels, CRAFT_BEATS.wheels.rear);
    shift(still(LEFT.ArchDoorFront), -arch.back * front, arch.tuck * front, 0);
    shift(still(LEFT.ArchDoorRear), -arch.back * rear, arch.tuck * rear, 0);
    for (let i = 0; i < NAMES.length; i++) {
      const name = NAMES[i];
      if (name && parts[PAIRS[name]] > 0) write(into, i * 2 + (side < 0 ? 1 : 0), LEFT[name], side < 0);
    }
  }
}

export const craftFolded = ({ wheels, tail, wings, jet: nozzles, hull }: CraftParts): boolean => wheels === 0 && tail === 0 && wings === 0 && nozzles === 0 && hull === 0;

export const CRAFT_PLACES = {
  nozzle: [jet.at[0], jet.at[1], jet.petals.hinge[1] - jet.petals.length],
  burner: [jet.at[0], jet.at[1], jet.floor],
  nozzleRadius: [0.16, 0.24],
  wingTip: [4.42, 0.88, -0.86],
  sponsonStern: [sponson.at[0], sponson.at[1], sponson.tail],
  sponsonNose: [sponson.at[0], sponson.at[1], sponson.nose],
  waterJet: [transom.jets.x, transom.jets.y, transom.jets.to],
  bow: [0, 0.24, bow.to],
  keel: [0, keel.deep, keel.sections.Mid[0]],
} as const;
