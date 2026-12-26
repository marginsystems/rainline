import * as THREE from 'three';
import { SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import { holdsLess, ownDevice } from '../../render/small-pictures.ts';
import { deckFrame, deckPiles, deckRams, deckTop, FRAME, guardRail, lensBoxes, mergeAll, pilesUnder, tinted, type DeckEnds, type Edges, type Lens } from './deck-build.ts';
import type { DeckLamp } from './deck-lamps.ts';
import { DECK_JOINT } from './deck-joint.ts';
import { deckClock, lensSkin, steelSkin } from './deck-skin.ts';
import { buildFoot } from './draw-foot.ts';
import { DRAWBRIDGE, drawLit } from './draw-plan.ts';
import { buildTowers } from './draw-tower.ts';
import { buildTruss, DRAW_TRUSS } from './draw-truss.ts';
import { buildDrawbridge } from './drawbridge.ts';
import { HEAVE, settledAt } from './heave.ts';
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
  const clock = deckClock(), hung = deckClock(), { track: sky } = waysOf(track).sky, sections = rampSections(track), first = sections[0]?.from ?? SKY.parts, ends: DeckEnds = [first, SKY.leaps - DECK.short], long = (SKY.leaps - first) / Math.max(1, sections.length);
  const { wave, under, over, barrels: slower, tones, rail, lamp, tip } = SKY_RAMP_LOOK, { every, last } = RAMP_SKIN.glow, lamps: DeckLamp[] = [], raised: DeckLamp[] = [], shore = waysOf(track).sky.fromMain(DECK.street.until);
  const spots = Array.from({ length: Math.ceil((last - first) / every) }, (_, k) => last - k * every);
  const hinge = sections.findIndex(({ to }) => to > SKY.climbs), base = sections[hinge]?.from ?? SKY.climbs, reach = (along: number): number => (along - base) / (SKY.leaps - base), near = sections.slice(0, hinge);
  const specs = near.map(({ from, to, main }): HeavingSpec => ({ pivot: spotOn(sky, from, 0), across: acrossOn(sky, from), drop: spotOn(sky, to, 0)[1] - SEA_LEVEL + under, over, lock: settledAt(wave, main) }));
  const parts = sections.map((section, i) => {
    const frame = new Steelwork(), rails = new Steelwork(), kerbs = new Steelwork(), barrels = new Steelwork(), rods = new Steelwork(), boxes = new Steelwork(), rests = new Steelwork(), lenses: Lens[] = [], along = (section.from + section.to) / 2, own = i < hinge ? lamps : raised, piles = pilesUnder(section);
    const lockAt = (at: number): number => specs[i]?.lock ?? drawLit(reach(at)), lit = (at: number, colour: Triple, metres: number, beam: number, place: Triple): void => { own.push({ at: place, colour, metres, lock: lockAt(at), section: i, beam }); };
    deckFrame(sky, section, freeSides, frame);
    deckPiles(sky, { along, laterals: piles }, i < hinge ? frame : rests);
    if (i < hinge) deckRams(sky, along, barrels, rods);
    const stop = Math.min(section.to, SKY.leaps - rail.short), start = Math.max(section.from, rail.first);
    guardRail(sky, section.from, stop, (at) => railOn(track, at, 1), 1, kerbs, rails);
    if (stop > start) guardRail(sky, start, stop, (at) => railOn(track, at, -1), -1, kerbs, rails);
    for (const at of spots) for (const side of [1, -1] as const) {
      if (at < section.from || at >= section.to || (side < 0 && at < rail.first)) continue;
      const lateral = side * (railOn(track, at, side) + FRAME.rail.face + lamp.off), foot = at > stop ? 0 : FRAME.rail.kerb[1], share = lampGrows(at), [wide, deep, tall] = lamp.base, [inner, short, neck] = lamp.collar, head = spotOn(sky, at, lateral, foot + tall + neck + lamp.lens[1] / 2);
      boxes.member(spotOn(sky, at, lateral, foot), spotOn(sky, at, lateral, foot + tall), { wide, deep, up: alongOn(sky, at) });
      boxes.member(spotOn(sky, at, lateral, foot + tall), spotOn(sky, at, lateral, foot + tall + neck), { wide: inner, deep: short, up: alongOn(sky, at) });
      lenses.push({ at: head, colour: scaled(lamp.colour, share), across: acrossOn(sky, at) });
      lit(at, scaled(lamp.glow, share), lamp.metres[0] + (lamp.metres[1] - lamp.metres[0]) * share / lampGrows(last), lamp.beam, head);
    }
    const end = SKY.leaps - rail.short - tip.back, [wide, deep, tall] = tip.foot, stands = FRAME.rail.post[1];
    if (end >= section.from && end < section.to) for (const side of [1, -1] as const) {
      const lateral = side * (railOn(track, end, side) + FRAME.rail.face + FRAME.rail.ledge + FRAME.rail.beam / 2), at = spotOn(sky, end, lateral, stands + tall + lamp.lens[1] / 2);
      boxes.member(spotOn(sky, end, lateral, stands - FRAME.rail.beam / 2), spotOn(sky, end, lateral, stands + tall), { wide, deep, up: alongOn(sky, end) });
      lenses.push({ at, colour: tip.colour, across: acrossOn(sky, end) });
      lit(end, tip.glow, tip.metres, tip.beam, at);
    }
    return {
      top: deckTop(sky, section, ends), lens: lensBoxes(lenses, lamp.lens), barrels: tinted(barrels, tones.barrel), rests: tinted(rests, tones.frame), lock: lockAt(along),
      heads: i < hinge || piles.length === 0 ? [] : ([-1, 1] as const).map((side) => spotOn(sky, along, side * railOn(track, along, side))),
      steel: mergeAll([tinted(frame, tones.frame), tinted(rails, tones.rail), tinted(kerbs, tones.kerb), tinted(rods, tones.rod), tinted(boxes, tones.lamp)]),
    };
  });
  const steel = steelSkin(shared, clock, 'ramp-steel'), step = { along: shore + DECK.short, until: (edgeOn(track, shore, DECK.street.kerb)?.lateral ?? 0) + DECK_JOINT.wide }, truss = buildTruss(track, base), foot = buildFoot(track, base);
  const road = { from: first, long, step, probes: stage.renderer?.capabilities.getMaxAnisotropy(), light: holdsLess(ownDevice()) }, there = parts.slice(0, hinge), leaf = parts.slice(hinge), pivot = spotOn(sky, base, 0), { parts: houses, lamps: beacons } = buildTowers(track, base), { lamps: { from: wakes }, wave: { trigger } } = DRAWBRIDGE;
  const one = (name: string, material: THREE.Material, made: readonly { readonly geometry: THREE.BufferGeometry | null; readonly lock: number }[]): THREE.Mesh | null => {
    const whole = mergeAll(made.map(({ geometry, lock }) => geometry && geometry.setAttribute('aLock', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count).fill(lock), 1)))), mesh = whole && new THREE.Mesh(whole, material);
    if (mesh) mesh.name = name;
    return mesh;
  };
  const { colour, metres, beam } = DRAW_TRUSS.pearl, pearls = truss.flatMap(({ along, pearls: spots }) => spots.map((at): DeckLamp => ({ at, colour, metres, beam, lock: drawLit(reach(along)) })));
  const hungSteel = steelSkin(shared, hung, 'ramp-steel'), draw = buildDrawbridge({
    shared, clock: hung, pivot, across: acrossOn(sky, base), centre: spotOn(sky, (base + SKY.leaps) / 2, 0), rests: leaf.flatMap(({ heads }) => heads), lamps: [...raised, ...pearls], beacons,
    deck: one('draw-deck', rampSkin(shared, hung, road), leaf.map(({ top, lock }) => ({ geometry: top, lock }))),
    steel: one('draw-steel', hungSteel, [...leaf.map(({ steel: made, lock }) => ({ geometry: made, lock })), { geometry: foot.turns, lock: drawLit(0) }, ...truss.map(({ along, geometry }) => ({ geometry, lock: drawLit(reach(along)) }))]),
    lenses: one('draw-lenses', lensSkin(shared, hung, 'ramp-lenses'), leaf.map(({ lens, lock }) => ({ geometry: lens, lock }))),
    piers: one('draw-piers', hungSteel, [...leaf.map(({ rests }) => ({ geometry: rests, lock: wakes })), ...[foot.lies, ...houses].map((geometry) => ({ geometry, lock: trigger }))]),
  });
  const rise = raiseWave({
    shared, clock, wave, stations: near.map(({ main }) => main), specs, lamps, pours: { parts: near.map((section) => pourCurtain(sky, section, freeSides)), shown: () => stage.reflection?.strength.value !== 0 },
    layers: [
      { name: 'ramp-deck', material: rampSkin(shared, clock, { ...road, mirror: stage.reflection }), parts: there.map(({ top }) => top), dress: highUp },
      { name: 'ramp-steel', material: steel, parts: there.map(({ steel: made }) => made), dress: solidly },
      { name: 'ramp-lenses', material: lensSkin(shared, clock, 'ramp-lenses'), parts: there.map(({ lens }) => lens), dress: glowing },
    ],
    followers: [{ share: slower, layers: [{ name: 'ramp-rams', material: steel, parts: there.map(({ barrels }) => barrels), dress: solidly }] }],
  });
  rise.group.add(draw.group);
  return {
    group: rise.group, overlays: [...rise.overlays ?? [], ...draw.overlays ?? []], voices: draw.voices ?? [],
    get jolt() { return draw.jolt ?? 0; },
    update(view) {
      rise.follow(view);
      draw.update(view);
    },
  };
}
