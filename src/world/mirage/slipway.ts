import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import type { Track } from '../../../sim/track.ts';
import { holdsLess, ownDevice } from '../../render/small-pictures.ts';
import { deckFrame, deckPiles, deckRams, deckTop, disc, FRAME, lensBoxes, mergeAll, pilesUnder, sideWall, tinted, type DeckEnds, type Edges, type Lens } from './deck-build.ts';
import type { DeckLamp } from './deck-lamps.ts';
import { castSkin, deckClock, lensSkin, steelSkin } from './deck-skin.ts';
import { HEAVE, settledAt } from './heave.ts';
import type { Landmark, LandmarkSite } from './landmarks.ts';
import { openWay } from './openings.ts';
import { pourCurtain } from './pour.ts';
import { slipSkin } from './slip-skin.ts';
import type { Triple } from './solid.ts';
import { SKIN } from './steel-skin.ts';
import { Steelwork } from './steelwork.ts';
import { flatly, glowing, raiseWave, solidly } from './wave-rise.ts';
import { acrossOn, DECK, railOn, slipSections, slipTo, spotOn, waysOf, type DeckRow } from './way-deck.ts';

export const SLIPWAY = {
  wave: HEAVE.waves.slip,
  under: 2.4,
  hidden: 0.9,
  barrels: 0.6,
  pour: { joint: 15, inside: 0.14 },
  tones: { frame: [0.27, 0.27, 0.265], slab: [0.125, 0.12, 0.108], wall: [1, 1, 1], pile: [0.5, 0.48, 0.435], barrel: [0.44, 0.3, 0.075], rod: [0.62, 0.635, 0.65], post: [0.4, 0.41, 0.42], band: [0.8, 0.4, 0.025], cap: [0.2, 0.2, 0.2], fender: [0.115, 0.098, 0.08], rubber: [0.042, 0.041, 0.04], gear: [0.27, 0.275, 0.27], bolt: [0.11, 0.06, 0.035] },
  wall: { from: SKY.slipFrom + 16, opens: SKY.closes - 6 },
  post: { tall: 1.05, wide: 0.15, band: [0.24, 0.19, 0.22], lens: [0.2, 0.14, 0.2], colour: [1.7, 0.31, 0.006], glow: [0.5, 0.09, 0.003], metres: 1 },
  fender: { lateral: 1.31, every: 3.1, radius: 0.22, sides: 10, above: 1.45, below: 4, waling: [0.2, 0.32], rows: [0.35, 0.95], until: 34 },
  mark: {
    along: [1.4, 8.6], lateral: 11.9, wide: 1.5, foot: 1.6, tall: 6.63, top: 9.15, pole: 0.34, colour: [1.9, 0.07, 0.03], glow: [0.9, 0.05, 0.02], metres: 2.6,
    plank: { tall: 0.19, gap: 0.04, thick: 0.05, out: 0.3, uneven: 0.018, bands: [6, 6, 5, 6, 6], step: 0.075, plain: 0.15 },
    bolt: { wide: 0.045, out: 0.016 },
    upright: { apart: 0.9, wide: 0.1, deep: 0.14, above: 0.14, bays: 3, spreader: 0.07, brace: [0.07, 0.022], stay: [0.62, 0.07] },
    deck: { top: 1.32, half: 0.87, front: 0.5, back: -0.88, thick: 0.05, beam: [0.08, 0.14], knee: [0.42, 0.05], collar: [0.41, 0.16, 0.74], rail: [0.52, 1.02], bar: 0.045 },
    ladder: { half: 0.2, rail: 0.05, rung: 0.035, every: 0.3, low: -0.9, front: 0.57, back: 0.02 },
    lantern: { beam: [0.12, 0.1], post: [0.06, 0.2], base: [0.21, 0.06], lens: [0.15, 0.3], cap: [0.21, 0.05], peak: [0.1, 0.07], guard: [0.185, 0.026], sides: 16 },
    paint: { red: [0.34, 0.05, 0.025], white: [0.55, 0.53, 0.47], tone: [0.76, 1.06], wood: [0.23, 0.2, 0.165], bare: { from: 0.52, most: 0.5, old: [0.84, 0.42], ends: [0.52, 0.76, 0.4] }, streak: 0.3, rust: { colour: [0.125, 0.045, 0.016], half: 0.06, share: [0.4, 0.95], over: 0.6 }, splash: { colour: [0.062, 0.063, 0.04], tall: 1.3, share: 0.55 } },
  },
} as const;

const chance = (a: number, b: number): number => {
  const wave = Math.sin(a * 127.1 + b * 311.7 + 0.5) * 43758.5453;
  return wave - Math.floor(wave);
};

const mixed = (from: Triple, to: Triple, share: number): Triple => [lerp(from[0], to[0], share), lerp(from[1], to[1], share), lerp(from[2], to[2], share)];

export const markPlanks = (): number => SLIPWAY.mark.plank.bands.reduce<number>((all, band) => all + band, 0);

export function plankPaint(aside: number, up: number, which: number): Triple {
  const { foot, plank, upright, paint } = SLIPWAY.mark, { bare, rust, splash } = paint, pitch = plank.tall + plank.gap, high = up - foot;
  const row = clamp(Math.floor((high + plank.gap / 2) / pitch), 0, markPlanks() - 1), upper = high - row * pitch > plank.tall / 2, column = Math.round(aside / plank.step) + which * 40, side = aside > 0 ? 1 : 0;
  let band = 0;
  for (let past: number = plank.bands[0]; past <= row; past += plank.bands[band] ?? 1) band++;
  const worn = smoothstep(bare.from, 1, chance(column, row)) * bare.most + smoothstep(bare.old[0], 1, chance(row, 7 + which)) * bare.old[1] + smoothstep(bare.ends[0], bare.ends[1], Math.abs(aside)) * bare.ends[2] * chance(row, column + 3);
  const runs = (of: number): number => lerp(rust.share[0], rust.share[1], chance(of * 2 + side, 41 + which)), off = (Math.abs(aside) - upright.apart / 2) / rust.half;
  const coat = mixed(band % 2 === 0 ? paint.red : paint.white, paint.wood, clamp(worn, 0, 0.85)), tone = lerp(paint.tone[0], paint.tone[1], chance(row, 3 + which)) * (1 - paint.streak * smoothstep(0.5, 1, chance(column, 19)));
  const wet = mixed([coat[0] * tone, coat[1] * tone, coat[2] * tone], splash.colour, (1 - smoothstep(0, splash.tall, high)) * splash.share);
  return mixed(wet, rust.colour, Math.exp(-off * off) * (upper ? runs(row + 1) * rust.over : runs(row)));
}

export interface LeadingMark {
  readonly planks: THREE.BufferGeometry | null;
  readonly lens: THREE.BufferGeometry;
  readonly head: Triple;
}

export interface MarkParts {
  readonly gear: Steelwork;
  readonly pole: Steelwork;
  readonly bolts: Steelwork;
}

export function leadingMark(track: Track, along: number, side: 1 | -1, plain: boolean, { gear, pole, bolts }: MarkParts): LeadingMark {
  const { mark } = SLIPWAY, { plank, upright, deck, ladder, lantern, bolt } = mark, which = side > 0 ? 0 : 1, [ax, , az] = acrossOn(track, along), [x, , z] = spotOn(track, along, side * mark.lateral), up: Triple = [0, 1, 0], ahead: Triple = [az, 0, -ax], aside: Triple = [ax, 0, az];
  const at = (across: number, high: number, out: number): Triple => [x + ax * across + az * out, SEA_LEVEL + high, z + az * across - ax * out], skins = [SKIN.plate, SKIN.plate, SKIN.plate] as const, tip = mark.foot + mark.tall, half = upright.apart / 2, behind = plank.out - plank.thick / 2 - upright.deep / 2;
  pole.tube([at(0, -6, 0), at(0, 0, 0), at(0, deck.top - deck.thick, 0)], mark.pole, 14);
  disc(pole, at(0, deck.collar[2], 0), deck.collar[0], 14, deck.collar[1]);
  gear.plate([at(-deck.half, deck.top, deck.back), at(deck.half, deck.top, deck.back), at(deck.half, deck.top, deck.front), at(-deck.half, deck.top, deck.front)], [0, deck.thick, 0]);
  const under = deck.top - deck.thick / 2 - deck.beam[1] / 2, middle = (deck.front + deck.back) / 2;
  for (const out of [deck.front - deck.beam[0] / 2, middle, deck.back + deck.beam[0] / 2]) gear.member(at(-deck.half, under, out), at(deck.half, under, out), { wide: deck.beam[0], deep: deck.beam[1], up, skins });
  for (const across of [-1, 1]) {
    const edge = across * (deck.half - deck.beam[0] / 2), leg = across * half, post = across * (deck.half - deck.bar), rung = across * ladder.half;
    gear.member(at(edge, under, deck.back), at(edge, under, deck.front), { wide: deck.beam[0], deep: deck.beam[1], up, skins });
    for (const out of [deck.front - deck.beam[0], deck.back + deck.beam[0]]) gear.tube([at(across * mark.pole * 0.7, deck.knee[0], Math.sign(out) * mark.pole * 0.7), at(edge, under - deck.beam[1] / 2, out)], deck.knee[1], 8);
    gear.member(at(leg, deck.top, behind), at(leg, tip + upright.above, behind), { wide: upright.wide, deep: upright.deep, up: ahead, skins, metres: 2.2 });
    gear.member(at(leg, mark.foot + mark.tall * upright.stay[0], behind - upright.deep / 2), at(leg, deck.top, deck.back + deck.beam[0]), { wide: upright.stay[1], deep: upright.stay[1], up: aside });
    for (const out of [deck.front - deck.bar, deck.back + deck.bar]) gear.member(at(post, deck.top, out), at(post, deck.top + deck.rail[1], out), { wide: deck.bar, deep: deck.bar, up: ahead });
    for (const high of deck.rail) gear.member(at(post, deck.top + high, deck.back + deck.bar), at(post, deck.top + high, deck.front - deck.bar), { wide: deck.bar, deep: deck.bar, up });
    gear.member(at(rung, ladder.low, ladder.front), at(rung, deck.top, ladder.front), { wide: ladder.rail, deep: ladder.rail, up: ahead });
    gear.member(at(rung, deck.top, ladder.back), at(rung, tip + upright.above, ladder.back), { wide: ladder.rail, deep: ladder.rail, up: ahead });
  }
  for (const high of deck.rail) gear.member(at(-deck.half + deck.bar, deck.top + high, deck.back + deck.bar), at(deck.half - deck.bar, deck.top + high, deck.back + deck.bar), { wide: deck.bar, deep: deck.bar, up });
  for (const [from, to, out] of [[ladder.low, deck.top, ladder.front], [deck.top, tip, ladder.back]] as const) for (let high = from + ladder.every; high < to - 0.05; high += ladder.every) gear.member(at(-ladder.half, high, out), at(ladder.half, high, out), { wide: ladder.rung, deep: ladder.rung, up, caps: false });
  for (let bay = 0; bay <= upright.bays; bay++) {
    const low = mark.foot + mark.tall * bay / upright.bays, next = low + mark.tall / upright.bays, back = behind - upright.deep / 2;
    gear.member(at(-half, low, behind), at(half, low, behind), { wide: upright.spreader, deep: upright.spreader, up, caps: false });
    if (bay < upright.bays) for (const [across, out] of [[1, back - upright.brace[1] / 2], [-1, back - upright.brace[1] * 1.5]] as const) gear.member(at(-across * half, low, out), at(across * half, next, out), { wide: upright.brace[0], deep: upright.brace[1], up: ahead });
  }
  const boards = new Steelwork(), pitch = plank.tall + plank.gap;
  for (let row = 0; row < markPlanks(); row++) {
    const uneven = (of: number): number => (chance(row + which * 60, of) * 2 - 1) * plank.uneven, middleUp = mark.foot + row * pitch + plank.tall / 2, out = plank.out + uneven(5) * 0.25;
    boards.member(at(-mark.wide / 2 + uneven(1), middleUp + uneven(2) * 0.4, out), at(mark.wide / 2 + uneven(3), middleUp + uneven(4) * 0.4, out), { wide: plank.thick, deep: plank.tall, up, metres: plain ? plank.plain : plank.step });
    if (!plain) for (const across of [-half, half]) bolts.member(at(across, middleUp, out + plank.thick / 2 - 0.01), at(across, middleUp, out + plank.thick / 2 + bolt.out), { wide: bolt.wide, deep: bolt.wide, up });
  }
  const planks = tinted(boards, [1, 1, 1]), spots = planks?.getAttribute('position'), tones = planks?.getAttribute('color');
  if (spots && tones) for (let i = 0; i < spots.count; i++) tones.setXYZ(i, ...plankPaint((spots.getX(i) - x) * ax + (spots.getZ(i) - z) * az, spots.getY(i) - SEA_LEVEL, which));
  const seat = tip + upright.above + lantern.beam[1], stand = seat + lantern.post[1], foot = stand + lantern.base[1], glass = foot + lantern.lens[1], head = at(0, (foot + glass) / 2, behind);
  gear.member(at(-half - upright.wide, seat - lantern.beam[1] / 2, behind), at(half + upright.wide, seat - lantern.beam[1] / 2, behind), { wide: lantern.beam[0], deep: lantern.beam[1], up, skins });
  gear.tube([at(0, seat - 0.02, behind), at(0, stand, behind)], lantern.post[0], 8);
  for (const [high, [radius, thick]] of [[stand + lantern.base[1] / 2, lantern.base], [glass + lantern.cap[1] / 2, lantern.cap], [glass + lantern.cap[1] + lantern.peak[1] / 2, lantern.peak]] as const) disc(gear, at(0, high, behind), radius, lantern.sides, thick);
  for (let k = 0; k < 4; k++) {
    const turn = Math.PI * (k / 2 + 0.25), [across, out] = [Math.cos(turn) * lantern.guard[0], behind + Math.sin(turn) * lantern.guard[0]];
    gear.member(at(across, foot, out), at(across, glass, out), { wide: lantern.guard[1], deep: lantern.guard[1], up: ahead, caps: false });
  }
  const lens = new THREE.CylinderGeometry(lantern.lens[0], lantern.lens[0], lantern.lens[1], lantern.sides, 1, true).rotateY(Math.atan2(-az, ax)).translate(...head), count = lens.getAttribute('position').count;
  lens.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, () => mark.colour).flat()), 3));
  return { planks, lens, head };
}

const freeSides = ({ along }: DeckRow): Edges => ({ left: along < SKY.closes, right: true });

export function buildSlipway({ track, shared, stage }: LandmarkSite): Landmark {
  const light = holdsLess(ownDevice()), clock = deckClock(), { track: sky } = waysOf(track).sky, sections = slipSections(track), last = slipTo(track), first = SKY.slipFrom + DECK.short, ends: DeckEnds = [first, last], long = (last - first) / Math.max(1, sections.length);
  const { wave, under, barrels: slower, pour, tones, wall, post, fender, mark } = SLIPWAY, lamps: DeckLamp[] = [];
  const specs = sections.map(({ from, to, main }, i) => ({ pivot: spotOn(sky, from, 0), across: acrossOn(sky, from), drop: Math.max(spotOn(sky, to, 0)[1] - SEA_LEVEL + under, i === 0 ? mark.top + SLIPWAY.hidden : 0), lock: settledAt(wave, main) }));
  const parts = sections.map((section, i) => {
    const frame = new Steelwork(), slabs = new Steelwork(), walls = new Steelwork(), barrels = new Steelwork(), rods = new Steelwork(), posts = new Steelwork(), bands = new Steelwork(), caps = new Steelwork(), piles = new Steelwork(), fenders = new Steelwork(), rubber = new Steelwork(), gear = new Steelwork(), bolts = new Steelwork(), marks: LeadingMark[] = [], lenses: Lens[] = [], along = (section.from + section.to) / 2, lock = specs[i]?.lock ?? 0;
    deckFrame(sky, section, freeSides, frame, slabs);
    deckPiles(sky, { along, laterals: pilesUnder(section) }, piles, frame);
    if (along < SKY.closes) deckRams(sky, along, barrels, rods);
    const start = Math.max(section.from, wall.from);
    if (section.to > start + 1) sideWall(sky, start, section.to, (at) => railOn(track, at, -1), -1, walls);
    if (Math.min(section.to, wall.opens) > start + 1) sideWall(sky, start, Math.min(section.to, wall.opens), (at) => railOn(track, at, 1), 1, walls);
    for (const side of [1, -1] as const) {
      if (start >= section.to || (side > 0 && section.to > wall.opens)) continue;
      const at = section.to - 0.6, lateral = side * (railOn(track, at, side) + FRAME.wall.face + FRAME.wall.thick / 2), foot = FRAME.wall.tall + FRAME.wall.coping[1], head = spotOn(sky, at, lateral, foot + post.tall + post.lens[1] / 2);
      posts.member(spotOn(sky, at, lateral, foot), spotOn(sky, at, lateral, foot + post.tall), { wide: post.wide, deep: post.wide });
      bands.member(spotOn(sky, at, lateral, foot + post.tall - post.band[2] - post.band[0]), spotOn(sky, at, lateral, foot + post.tall - post.band[2]), { wide: post.band[1], deep: post.band[1] });
      lenses.push({ at: head, colour: post.colour });
      lamps.push({ at: head, colour: post.glow, metres: post.metres, lock });
    }
    for (let at = section.from + fender.every / 2; at < Math.min(section.to, SKY.slipFrom + fender.until); at += fender.every) for (const side of [1, -1]) {
      const out = railOn(track, at, 1) + fender.lateral, [x, floor, z] = spotOn(sky, at, side * out), top = Math.max(floor, SEA_LEVEL) + fender.above, inside = side * (out - fender.radius - fender.waling[0] / 2);
      fenders.tube([[x, SEA_LEVEL - fender.below, z], [x, SEA_LEVEL, z], [x, top, z]], fender.radius, fender.sides);
      disc(bands, [x, top, z], fender.radius + 0.03, fender.sides, 0.1);
      for (const row of fender.rows) {
        const [ax, , az] = spotOn(sky, at - fender.every / 2, inside), [bx, , bz] = spotOn(sky, at + fender.every / 2, inside);
        rubber.member([ax, top - row, az], [bx, top - row, bz], { wide: fender.waling[0], deep: fender.waling[1], up: [0, 1, 0] });
      }
    }
    if (i === 0) mark.along.forEach((past, k) => {
      const made = leadingMark(sky, SKY.slipFrom + past, k === 0 ? 1 : -1, light, { gear, pole: caps, bolts });
      marks.push(made);
      lamps.push({ at: made.head, colour: mark.glow, metres: mark.metres, lock });
    });
    return {
      top: deckTop(sky, section, ends), lens: mergeAll([lensBoxes(lenses, post.lens), ...marks.map(({ lens }) => lens)]), barrels: tinted(barrels, tones.barrel), cast: mergeAll([tinted(walls, tones.wall), tinted(piles, tones.pile)]),
      steel: mergeAll([tinted(frame, tones.frame), tinted(slabs, tones.slab), tinted(rods, tones.rod), tinted(posts, tones.post), tinted(bands, tones.band), tinted(caps, tones.cap), tinted(fenders, tones.fender), tinted(rubber, tones.rubber), tinted(gear, tones.gear), tinted(bolts, tones.bolt), ...marks.map(({ planks }) => planks)]),
    };
  });
  const steel = steelSkin(shared, clock, 'slip-steel'), opening = openWay(track, 'coast'), rise = raiseWave({
    shared, clock, wave, stations: sections.map(({ main }) => main), specs, lamps, pours: { parts: sections.map((section) => pourCurtain(sky, section, freeSides, pour)), shown: () => stage.reflection?.strength.value !== 0 },
    layers: [
      { name: 'slip-deck', material: slipSkin(shared, clock, first, long, light), parts: parts.map(({ top }) => top), dress: flatly },
      { name: 'slip-steel', material: steel, parts: parts.map(({ steel: made }) => made), dress: solidly },
      { name: 'slip-walls', material: castSkin(shared, clock, 'slip-walls', 1), parts: parts.map(({ cast }) => cast), dress: solidly },
      { name: 'slip-lenses', material: lensSkin(shared, clock, 'slip-lenses'), parts: parts.map(({ lens }) => lens), dress: glowing },
    ],
    followers: [{ share: slower, layers: [{ name: 'slip-rams', material: steel, parts: parts.map(({ barrels }) => barrels), dress: solidly }] }],
  });
  return {
    group: rise.group, overlays: rise.overlays ?? [],
    update(view) {
      opening.update(view);
      rise.follow(view);
    },
  };
}
