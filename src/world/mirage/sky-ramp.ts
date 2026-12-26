import { clamp } from '../../../sim/math.ts';
import { SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import { holdsLess, ownDevice } from '../../render/small-pictures.ts';
import { deckFrame, deckPiles, deckRams, deckTop, FRAME, guardRail, lensBoxes, mergeAll, pilesUnder, tinted, type DeckEnds, type Edges, type Lens } from './deck-build.ts';
import type { DeckLamp } from './deck-lamps.ts';
import { DECK_JOINT } from './deck-joint.ts';
import { deckClock, lensSkin, steelSkin } from './deck-skin.ts';
import { HEAVE, settledAt, SWING, type ArmPoint } from './heave.ts';
import type { HeavingSpec } from './heaving.ts';
import type { Landmark, LandmarkSite } from './landmarks.ts';
import { lampGrows, RAMP_SKIN, rampSkin } from './ramp-skin.ts';
import { pourCurtain } from './pour.ts';
import type { Triple } from './solid.ts';
import { Steelwork } from './steelwork.ts';
import { glowing, highUp, raiseWave, solidly } from './wave-rise.ts';
import { acrossOn, alongOn, DECK, edgeOn, railOn, rampSections, spotOn, waysOf, type DeckRow } from './way-deck.ts';

export const SKY_RAMP_LOOK = {
  wave: HEAVE.waves.deck,
  under: 1.9,
  over: 0.4,
  barrels: 0.62,
  tones: { frame: [0.2, 0.205, 0.215], rail: [0.5, 0.505, 0.51], kerb: [0.3, 0.3, 0.3], barrel: [0.44, 0.3, 0.075], rod: [0.62, 0.635, 0.65], lamp: [0.06, 0.06, 0.064] },
  rail: { short: 6.5, first: SKY.nose + 1.5 },
  lamp: { off: 0.095, base: [0.16, 0.25, 0.035], collar: [0.13, 0.17, 0.02], lens: [0.11, 0.08, 0.15], colour: [1.35, 1.02, 0.62], glow: [0.3, 0.222, 0.13], metres: [0.95, 1.5], beam: 2.8 },
  tip: { back: 0.15, foot: [0.13, 0.13, 0.06], colour: [1.7, 0.075, 0.045], glow: [0.46, 0.022, 0.013], metres: 1.7, beam: 2.4 },
} as const;

const freeSides = ({ along }: DeckRow): Edges => ({ left: true, right: along > SKY.nose + DECK.metres });
const scaled = ([red, green, blue]: Triple, share: number): Triple => [red * share, green * share, blue * share];

export function buildSkyRamp({ track, shared, stage }: LandmarkSite): Landmark {
  const clock = deckClock(), { track: sky } = waysOf(track).sky, sections = rampSections(track), first = sections[0]?.from ?? SKY.parts, ends: DeckEnds = [first, SKY.leaps - DECK.short], long = (SKY.leaps - first) / Math.max(1, sections.length);
  const { wave, under, over, barrels: slower, tones, rail, lamp, tip } = SKY_RAMP_LOOK, { every, last } = RAMP_SKIN.glow, lamps: DeckLamp[] = [], shore = waysOf(track).sky.fromMain(DECK.street.until);
  const spots = Array.from({ length: Math.ceil((last - first) / every) }, (_, k) => last - k * every);
  const hinge = sections.findIndex(({ to }) => to > SKY.climbs), base = sections[hinge]?.from ?? SKY.climbs, armAt = (along: number): ArmPoint => ({ high: spotOn(sky, along, 0)[1], share: clamp((along - base) / (SKY.leaps - base), 0, 1) });
  const specs = sections.map(({ from, to, main }, i): HeavingSpec => {
    const whole = { pivot: spotOn(sky, from, 0), across: acrossOn(sky, from), drop: spotOn(sky, to, 0)[1] - SEA_LEVEL + under, over };
    if (i < hinge) return { ...whole, lock: settledAt(wave, main) };
    const near = armAt(from), far = armAt(to), [begins, spreads] = SWING.wakes;
    return { ...whole, lock: SWING.wave.trigger + begins + spreads * near.share, arm: { near, far, metres: to - from, deep: SEA_LEVEL - under, carries: 1 } };
  });
  const parts = sections.map((section, i) => {
    const frame = new Steelwork(), rails = new Steelwork(), kerbs = new Steelwork(), barrels = new Steelwork(), rods = new Steelwork(), boxes = new Steelwork(), lenses: Lens[] = [], along = (section.from + section.to) / 2, lock = specs[i]?.lock ?? 0;
    deckFrame(sky, section, freeSides, frame);
    deckPiles(sky, { along, laterals: pilesUnder(section) }, frame);
    deckRams(sky, along, barrels, rods);
    const stop = Math.min(section.to, SKY.leaps - rail.short), start = Math.max(section.from, rail.first);
    guardRail(sky, section.from, stop, (at) => railOn(track, at, 1), 1, kerbs, rails);
    if (stop > start) guardRail(sky, start, stop, (at) => railOn(track, at, -1), -1, kerbs, rails);
    for (const at of spots) for (const side of [1, -1] as const) {
      if (at < section.from || at >= section.to || (side < 0 && at < rail.first)) continue;
      const lateral = side * (railOn(track, at, side) + FRAME.rail.face + lamp.off), foot = at > stop ? 0 : FRAME.rail.kerb[1], share = lampGrows(at), [wide, deep, tall] = lamp.base, [inner, short, neck] = lamp.collar, head = spotOn(sky, at, lateral, foot + tall + neck + lamp.lens[1] / 2);
      boxes.member(spotOn(sky, at, lateral, foot), spotOn(sky, at, lateral, foot + tall), { wide, deep, up: alongOn(sky, at) });
      boxes.member(spotOn(sky, at, lateral, foot + tall), spotOn(sky, at, lateral, foot + tall + neck), { wide: inner, deep: short, up: alongOn(sky, at) });
      lenses.push({ at: head, colour: scaled(lamp.colour, share), across: acrossOn(sky, at) });
      lamps.push({ at: head, colour: scaled(lamp.glow, share), metres: lamp.metres[0] + (lamp.metres[1] - lamp.metres[0]) * share / lampGrows(last), lock, section: i, beam: lamp.beam });
    }
    const end = SKY.leaps - rail.short - tip.back, [wide, deep, tall] = tip.foot, stands = FRAME.rail.post[1];
    if (end >= section.from && end < section.to) for (const side of [1, -1] as const) {
      const lateral = side * (railOn(track, end, side) + FRAME.rail.face + FRAME.rail.ledge + FRAME.rail.beam / 2), at = spotOn(sky, end, lateral, stands + tall + lamp.lens[1] / 2);
      boxes.member(spotOn(sky, end, lateral, stands - FRAME.rail.beam / 2), spotOn(sky, end, lateral, stands + tall), { wide, deep, up: alongOn(sky, end) });
      lenses.push({ at, colour: tip.colour, across: acrossOn(sky, end) });
      lamps.push({ at, colour: tip.glow, metres: tip.metres, lock: SWING.wave.trigger + SWING.wakes[0], section: i, beam: tip.beam });
    }
    return {
      top: deckTop(sky, section, ends), lens: lensBoxes(lenses, lamp.lens), barrels: tinted(barrels, tones.barrel),
      steel: mergeAll([tinted(frame, tones.frame), tinted(rails, tones.rail), tinted(kerbs, tones.kerb), tinted(rods, tones.rod), tinted(boxes, tones.lamp)]),
    };
  });
  const steel = steelSkin(shared, clock, 'ramp-steel'), step = { along: shore + DECK.short, until: (edgeOn(track, shore, DECK.street.kerb)?.lateral ?? 0) + DECK_JOINT.wide };
  const top = rampSkin(shared, clock, { from: first, long, step, mirror: stage.reflection, probes: stage.renderer?.capabilities.getMaxAnisotropy(), light: holdsLess(ownDevice()) });
  return raiseWave({
    shared, clock, wave, stations: sections.map(({ main }) => main), specs, lamps, arm: { from: hinge, wave: SWING.wave }, pours: { parts: sections.map((section) => pourCurtain(sky, section, freeSides)), shown: () => stage.reflection?.strength.value !== 0 },
    layers: [
      { name: 'ramp-deck', material: top, parts: parts.map(({ top }) => top), dress: highUp },
      { name: 'ramp-steel', material: steel, parts: parts.map(({ steel: made }) => made), dress: solidly },
      { name: 'ramp-lenses', material: lensSkin(shared, clock, 'ramp-lenses'), parts: parts.map(({ lens }) => lens), dress: glowing },
    ],
    followers: [{ share: slower, layers: [{ name: 'ramp-rams', material: steel, parts: parts.map(({ barrels }) => barrels), dress: solidly }] }],
  });
}
