import * as THREE from 'three';
import { SEA_LEVEL, SKY } from '../../../sim/mirage/sky-way.ts';
import { disc, lensBoxes, mergeAll, tinted, type Lens } from './deck-build.ts';
import type { DeckLamp } from './deck-lamps.ts';
import { castSkin, DECK_LOOK, forkClock, lensSkin, markSkin, steelSkin } from './deck-skin.ts';
import { acrossMain, DIVIDER, dividerSpots, onMain, wallOutline, type DividerSpot } from './divider.ts';
import { DRAW_ORDER } from './draw-order.ts';
import { apronLies, buildApron } from './fork-apron.ts';
import { forkMarks } from './fork-marks.ts';
import { goneShare, HEAVE, settledAt } from './heave.ts';
import type { HeavingSpec } from './heaving.ts';
import type { Landmark, LandmarkSite } from './landmarks.ts';
import { openWay } from './openings.ts';
import { loft, type LoftEnd } from './loft.ts';
import type { Triple } from './solid.ts';
import { Steelwork } from './steelwork.ts';
import { glowing, highUp, raiseWave, solidly } from './wave-rise.ts';
import { besideMain, DECK, railOn, rampRow, spotOn, waysOf } from './way-deck.ts';

export const FORK = {
  wave: HEAVE.waves.wall,
  under: 0.35,
  tones: { wall: [1, 1, 1], cap: [0.55, 0.555, 0.56], yellow: [0.5, 0.24, 0.012], black: [0.03, 0.03, 0.032], panel: [0.025, 0.026, 0.028], face: [0.2, 0.19, 0.175] },
  cap: { up: 0.13, wide: 0.12, deep: 0.1, post: 0.07 },
  lamp: { every: 2, size: [0.12, 0.09, 0.024], house: [0.17, 0.136, 0.075], foot: [0.06, 0.045], colour: [1.25, 0.2, 0.004], glow: [0.34, 0.055, 0.002], metres: 0.55 },
  board: { past: 2.2, foot: 0.56, wide: 2.05, tall: 1.05, deep: 0.1, legs: 0.3, leg: 0.09, columns: 15, rows: 7, lens: [0.085, 0.085, 0.05], metres: 0.34, glow: [0.13, 0.021, 0.001] },
  face: { lateral: 12.52, low: SEA_LEVEL - 2.2, step: 6 },
  apron: { from: 1268.9, kerb: 0.34, over: 0.145, deep: 0.6, wide: [[1281.05, 18.1], [1284, 20.1]], step: 1.5 },
  island: { from: 1316, to: 1327.4, deep: 0.5, over: 0.02 },
} as const;

const SHAPE = ['...#.......#...', '..##.......##..', '.###.......###.', '###############', '.###.......###.', '..##.......##..', '...#.......#...'] as const;

interface Piece {
  readonly spot: DividerSpot;
  readonly next: DividerSpot;
}

const lerped = (a: number, b: number, share: number): number => a + (b - a) * share;

export function buildFork({ track, shared }: LandmarkSite): Landmark {
  const clock = forkClock(shared), spots = dividerSpots(track), { cushion, metres } = DIVIDER, { wave, under, tones, cap, lamp, board } = FORK, ways = waysOf(track), lamps: DeckLamp[] = [];
  const pieces: Piece[] = spots.flatMap((spot, i) => {
    const next = spots[i + 1];
    return next ? [{ spot, next }] : [];
  });
  const front = ways.gore(DIVIDER.wall - cushion.long), nose: Piece = { spot: { station: front.station, lateral: front.at, half: front.half, tall: cushion.tall }, next: spots[0] ?? { station: front.station, lateral: front.at, half: front.half, tall: cushion.tall } };
  const all = [nose, ...pieces], stations = all.map(({ spot }) => spot.station);
  const specs = all.map(({ spot, next }): HeavingSpec => ({ pivot: onMain(track, spot.station, spot.lateral), across: acrossMain(track, spot.station), drop: Math.max(spot.tall, next.tall) + cap.up + under + (next === spots[1] ? board.foot + board.tall : 0), lock: settledAt(wave, spot.station) }));
  const parts = all.map(({ spot, next }, i) => {
    const steel = new Steelwork(), yellow = new Steelwork(), black = new Steelwork(), panel = new Steelwork(), lenses: Lens[] = [], lights: Lens[] = [], lock = specs[i]?.lock ?? 0, across = acrossMain(track, spot.station);
    const at = (share: number, out: number, y: number): Triple => {
      const [x, , z] = onMain(track, lerped(spot.station, next.station, share), lerped(spot.lateral, next.lateral, share));
      return [x + across[0] * out, y, z + across[2] * out];
    };
    if (i === 0) {
      for (let bay = 0; bay < cushion.bays; bay++) {
        const a = bay / cushion.bays, b = (bay + 0.93) / cushion.bays, wide = lerped(cushion.front, next.half * 2, a);
        (bay % 2 === 0 ? yellow : black).member(at(a, 0, cushion.tall / 2), at(b, 0, cushion.tall / 2), { wide, deep: cushion.tall, up: [0, 1, 0] });
        steel.member(at(a, 0, cushion.tall + 0.03), at(b, 0, cushion.tall + 0.03), { wide: wide + 0.05, deep: 0.06, up: [0, 1, 0] });
      }
      const [x, , z] = at(0, 0, 0);
      yellow.tube([[x, -DIVIDER.sunk, z], [x, cushion.tall / 2, z], [x, cushion.tall, z]], cushion.front / 2, 14);
      disc(steel, [x, cushion.tall + 0.03, z], cushion.front / 2 + 0.02, 14, 0.06);
      return { cast: null, steel: mergeAll([tinted(steel, tones.cap), tinted(yellow, tones.yellow), tinted(black, tones.black)]), lens: null };
    }
    const top = (share: number): number => lerped(spot.tall, next.tall, share) + cap.up, facing: Triple = [across[2], 0, -across[0]];
    const toward = ([x, y, z]: Triple, left: number, up: number, out: number): Triple => [x + across[0] * left + facing[0] * out, y + up, z + across[2] * left + facing[2] * out];
    steel.member(at(0, 0, top(0)), at(1, 0, top(1)), { wide: cap.wide, deep: cap.deep, up: [0, 1, 0] });
    for (const share of [0.2, 0.8]) steel.member(at(share, 0, top(share) - cap.up - 0.02), at(share, 0, top(share)), { wide: cap.post, deep: cap.post });
    if (i % lamp.every === 0) {
      const stands = at(0.5, 0, top(0.5) + cap.deep / 2), [wide, tall, deep] = lamp.house, middle = lamp.foot[1] + tall / 2, lens = toward(stands, 0, middle, deep / 2 + lamp.size[2] / 2 - 0.004);
      black.member(toward(stands, 0, -0.01, 0), toward(stands, 0, lamp.foot[1] + 0.01, 0), { wide: lamp.foot[0], deep: lamp.foot[0] });
      black.member(toward(stands, 0, middle, -deep / 2), toward(stands, 0, middle, deep / 2), { wide, deep: tall, up: [0, 1, 0] });
      lenses.push({ at: lens, colour: lamp.colour, across });
      lamps.push({ at: toward(lens, 0, 0, lamp.size[2]), colour: lamp.glow, metres: lamp.metres, lock });
    }
    if (i === 1) {
      const share = board.past / metres, centre = at(share, 0, top(share) + board.foot + board.tall / 2);
      panel.member(toward(centre, 0, -board.tall / 2, 0), toward(centre, 0, board.tall / 2, 0), { wide: board.wide, deep: board.deep, up: facing });
      for (const side of [-board.legs, board.legs]) steel.member(toward(centre, side * 0.3, -board.tall / 2 - board.foot - cap.up, 0), toward(centre, side, -board.tall / 2, 0), { wide: board.leg, deep: board.leg, up: facing });
      SHAPE.forEach((row, r) => [...row].forEach((cell, c) => {
        if (cell !== '#') return;
        const place = toward(centre, -(c - (board.columns - 1) / 2) * board.wide * 0.9 / board.columns, ((board.rows - 1) / 2 - r) * board.tall * 0.86 / board.rows, board.deep / 2 + board.lens[2] / 2);
        lights.push({ at: place, colour: lamp.colour, across });
        lamps.push({ at: place, colour: board.glow, metres: board.metres, lock });
      }));
    }
    const outline = { from: wallOutline(spot), to: wallOutline(next) };
    return {
      cast: loft({ at: at(0, 0, 0), across, outline: outline.from }, { at: at(1, 0, 0), across, outline: outline.to }, { colour: tones.wall, caps: [i === 1, i === all.length - 1], run: spot.station }),
      steel: mergeAll([tinted(steel, tones.cap), tinted(panel, tones.panel), tinted(black, tones.black)]), lens: mergeAll([lensBoxes(lenses, lamp.size), lensBoxes(lights, board.lens)]),
    };
  });
  const cast = castSkin(shared, clock, 'fork-wall'), opening = openWay(track, 'fork'), rise = raiseWave({
    shared, clock, wave, stations, specs, lamps,
    layers: [
      { name: 'fork-wall', material: cast, parts: parts.map((part) => part.cast), dress: solidly },
      { name: 'fork-steel', material: steelSkin(shared, clock, 'fork-steel'), parts: parts.map(({ steel }) => steel), dress: solidly },
      { name: 'fork-lenses', material: lensSkin(shared, clock, 'fork-lenses'), parts: parts.map(({ lens }) => lens), dress: glowing },
    ],
  });
  const painted = forkMarks(track), marks = new THREE.Mesh(painted, markSkin(shared, clock, 'fork-marks')), dries = Math.min(...painted.getAttribute('aLock').array) - DECK_LOOK.paint.comes;
  marks.name = 'fork-marks';
  marks.renderOrder = DRAW_ORDER.roadPaint;
  marks.visible = false;
  highUp(marks);
  const quay = new THREE.Mesh(quayWork(track), cast);
  quay.name = 'fork-quay';
  solidly(quay);
  const apron = buildApron(track), lane = apron && openWay(track, 'lane'), laid = [quay, ...(apron ? [apron] : [])];
  rise.group.add(marks, ...laid);
  return {
    group: rise.group, overlays: [...rise.overlays ?? [], marks],
    update(view) {
      opening.update(view);
      lane?.update(view);
      rise.follow(view);
      marks.visible = clock.uStation.value > dries;
      const gone = HEAVE.goes.drop * goneShare(wave, view.station);
      for (const ground of laid) {
        ground.visible = clock.uStation.value > wave.trigger;
        ground.position.y = (ground === apron ? apronLies(view.station, view.route?.split ?? 0) : 0) - gone;
      }
    },
  };
}

type Flank = { readonly near: Triple; readonly far: Triple };

function slab(rows: readonly Flank[], over: number, deep: number, colour: Triple): THREE.BufferGeometry[] {
  const end = ({ near, far }: Flank): LoftEnd => {
    const wide = Math.hypot(far[0] - near[0], far[2] - near[2]), across: Triple = wide > 0.001 ? [(far[0] - near[0]) / wide, 0, (far[2] - near[2]) / wide] : [1, 0, 0];
    return { at: [near[0], over, near[2]], across, outline: [[wide, -deep], [wide, 0], [0, 0], [0, -deep]] };
  };
  return rows.flatMap((row, k) => {
    const next = rows[k + 1];
    return next ? [loft(end(row), end(next), { colour, caps: [k === 0, k === rows.length - 2] })] : [];
  });
}

function quayWork(track: LandmarkSite['track']): THREE.BufferGeometry {
  const { tones, face, apron, island } = FORK, ways = waysOf(track), sky = ways.sky.track, pieces: THREE.BufferGeometry[] = [];
  const along = (from: number, to: number, step: number, at: (station: number) => Flank): Flank[] => Array.from({ length: Math.ceil((to - from) / step) + 1 }, (_, i) => at(Math.min(to, from + i * step)));
  for (let station: number = DECK.street.until; station < island.to; station += face.step) {
    const end = (at: number): LoftEnd => ({ at: onMain(track, at, face.lateral), across: acrossMain(track, at), outline: [[0, face.low], [0, -0.02], [-0.3, -0.02], [-0.3, face.low]] });
    pieces.push(loft(end(station), end(Math.min(island.to, station + face.step)), { colour: tones.face }));
  }
  let from: number = apron.from;
  for (const [until, lateral] of apron.wide) {
    pieces.push(...slab(along(from, until, apron.step, (station) => {
      const on = ways.sky.fromMain(station), inner = railOn(track, on, 1) + apron.kerb, near = besideMain(track, on, inner);
      return { near: onMain(track, near.station, Math.min(near.lateral, lateral)), far: onMain(track, near.station, lateral) };
    }), apron.over, apron.deep, tones.wall));
    from = until;
  }
  pieces.push(...slab(along(island.from, island.to, apron.step, (station) => {
    const row = rampRow(track, ways.sky.fromMain(station)), far = spotOn(sky, row.along, row.right - 0.02), edge = besideMain(track, row.along, row.right).station;
    return { near: onMain(track, edge, DECK.road + 0.01), far };
  }), island.over, island.deep, tones.wall));
  const whole = mergeAll(pieces) ?? new THREE.BufferGeometry();
  return whole.setAttribute('aLock', new THREE.BufferAttribute(new Float32Array(whole.getAttribute('position').count), 1));
}
