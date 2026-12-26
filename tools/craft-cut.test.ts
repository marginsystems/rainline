import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coverOf, CUT, curtainOf, cutSkin, envelope, frameOf, GRAINS, grown, knucklesOf, levelled, panelOf, ribsOf, rimOf, slabOf, throughOf, type Opening, type Sheet, type Skin } from './craft-cut.ts';

const PLAN: Opening = { face: 'rear', outline: [[-0.3, 0.7], [0.3, 0.7], [0.3, 0.4], [-0.3, 0.4]], depth: [1.5, 2.5], hinge: 'line', relief: 0.02, slack: 0.006 }, LEVEL = 2, GROOVE = { half: 0.05, deep: 0.1 };

function wall(finish: string, step: number, depth: (x: number, y: number) => number): Skin {
  const place: number[] = [], way: number[] = [], shade: number[] = [], index: number[] = [], across = Math.round(1.2 / step), up = Math.round(1 / step);
  for (let j = 0; j <= up; j++) for (let i = 0; i <= across; i++) {
    const x = -0.6 + i * step, y = j * step;
    place.push(x, y, -depth(x, y));
    way.push(0, 0, -1);
    shade.push(1);
  }
  for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) {
    const a = j * (across + 1) + i, b = a + 1, c = a + across + 1, d = c + 1;
    index.push(a, d, b, a, c, d);
  }
  return { finish, place, way, shade, index };
}

const FLAT = wall('Paint', 0.05, () => LEVEL), GROOVED = wall('Paint', 0.0125, (_, y) => (Math.abs(y - 0.55) < GROOVE.half ? LEVEL - GROOVE.deep : LEVEL));
const spots = ({ place, index }: Sheet): (readonly [number, number, number])[] => index.map((corner) => [place[corner * 3] ?? 0, place[corner * 3 + 1] ?? 0, place[corner * 3 + 2] ?? 0] as const);
const areas = (sheet: Sheet): { readonly whole: number; readonly outwards: number } => {
  const all = spots(sheet);
  let whole = 0, outwards = 0;
  for (let i = 0; i + 2 < all.length; i += 3) {
    const [a, b, c] = [all[i], all[i + 1], all[i + 2]];
    if (!a || !b || !c) continue;
    const z = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    whole += Math.abs(z) / 2;
    if (z < 0) outwards += -z / 2;
  }
  return { whole, outwards };
};
const only = (skin: Skin): { readonly sheet: Sheet; readonly top: ReturnType<typeof envelope>; readonly ground: ReturnType<typeof cutSkin>['ground'] } => {
  const { sheets, ground } = cutSkin([skin], PLAN), sheet = sheets.get('Paint');
  assert.ok(sheet && sheets.size === 1);
  return { sheet, top: envelope(ground, PLAN), ground };
};

test('a lid is cut out of the skin along its outline and keeps its way out', () => {
  const { sheet } = only(FLAT), { whole, outwards } = areas(sheet);
  assert.ok(Math.abs(whole - 0.18) < 1e-6 && Math.abs(outwards - whole) < 1e-9);
  for (const [x, y, z] of spots(sheet)) assert.ok(Math.abs(x) < 0.3 + 1e-6 && y > 0.4 - 1e-6 && y < 0.7 + 1e-6 && Math.abs(z + LEVEL) < 1e-6);
});

test('the lid follows the outermost skin and is only as deep as its relief', () => {
  const { sheet, top } = only(GROOVED);
  for (const [u, v] of [[0, 0.45], [0.2, 0.55], [-0.2, 0.68]] as const) assert.ok(Math.abs(top(u, v) - LEVEL) < 0.004, `${top(u, v)}`);
  for (const grain of Object.values(GRAINS)) {
    const front = levelled(sheet, PLAN, top, grain);
    assert.ok(Math.max(...spots(front).map(([, , z]) => z)) < -LEVEL + PLAN.relief + grain.under);
    assert.ok(Math.abs(areas(front).whole - 0.18) < 1e-6, 'nothing is missing from it');
    assert.ok(front.place.every((value, i) => i % 3 < 2 || value <= (sheet.place[i] ?? 0) + 1e-9), 'and it never lies behind the skin it comes from');
  }
});

test('what lies deeper than the relief is pressed flat in its own order', () => {
  const { sheet, top } = only(wall('Paint', 0.05, (x) => LEVEL - (x < -0.12 ? 0 : x < 0.03 ? 0.05 : 0.09))), { place } = levelled(sheet, PLAN, () => LEVEL, GRAINS.own), depthAt = (x: number): number => -(place[Math.max(0, ...sheet.shade.map((_, i) => i).filter((i) => Math.abs((place[i * 3] ?? 9) - x) < 1e-6)) * 3 + 2] ?? 0);
  assert.ok(Number.isFinite(top(0, 0.5)));
  const [front, middle, back] = [depthAt(-0.2), depthAt(0), depthAt(0.2)];
  assert.ok(front === LEVEL && middle < LEVEL - PLAN.relief && back < middle - 1e-4 && back > LEVEL - PLAN.relief - GRAINS.own.under, `${front} ${middle} ${back}`);
});

test('plate, ribs, rim and hinge of a lid lie behind its front and close it', () => {
  const { sheet, top, ground } = only(FLAT), frame = frameOf(PLAN, top);
  for (const grain of Object.values(GRAINS)) {
    const { front, back } = slabOf(panelOf(PLAN, top, grain), PLAN), ribs = ribsOf(PLAN, top, grain), rim = rimOf(sheet, PLAN, top, grain), knuckles = knucklesOf(PLAN, frame, grain);
    for (const [, , z] of [...spots(front), ...spots(back), ...spots(ribs)]) assert.ok(z > -LEVEL + PLAN.relief + grain.under - 1e-6 && z < -LEVEL + 0.06);
    assert.ok(Math.abs(areas(front).outwards - 0.18) < 1e-6 && Math.abs(areas(back).whole - 0.18) < 1e-6 && areas(back).outwards < 1e-9);
    const deep = spots(rim).map(([, , z]) => z);
    assert.ok(Math.abs(Math.min(...deep) + LEVEL) < 1e-6 && Math.abs(Math.max(...deep) + LEVEL - PLAN.relief - grain.under) < 1e-6);
    assert.ok(spots(rim).every(([x, y]) => Math.min(Math.abs(Math.abs(x) - 0.3), Math.abs(y - 0.4), Math.abs(y - 0.7)) < 1e-6));
    for (const [, y, z] of spots(knuckles)) assert.ok(Math.abs(y - 0.7) < 0.03 && Math.abs(z + LEVEL) < 0.03);
  }
  assert.ok(frame.y[2] < -0.99 && frame.z[1] < -0.99 && Math.abs(ground.at(0, 0.5) - LEVEL) < 1e-6);
});

test('a grille is covered as one sheet over all its gaps', () => {
  const leaning = (x: number): number => LEVEL - 0.05 + 0.2 * x, bars = wall('Mesh', 0.0125, leaning), across = 96, index = Array.from(bars.index).filter((_, i) => Math.floor(i / 6) % 2 === 0 && Math.floor(i / 6) % across < across / 2);
  const { sheets } = cutSkin([{ ...bars, index }, wall('Paint', 0.05, () => LEVEL)], { ...PLAN, depth: [1.5, LEVEL - 0.01] }), grille = sheets.get('Mesh');
  assert.ok(grille && !sheets.has('Paint'));
  const cover = coverOf(PLAN, grille), { whole, outwards } = areas(cover);
  assert.ok(areas(grille).whole < 0.05 && whole > 0.08 && Math.abs(outwards - whole) < 1e-9, `${whole}`);
  for (const [x, , z] of spots(cover)) assert.ok(x < 0.012 && Math.abs(z + leaning(x)) < 0.002, 'it ends with the bars and lies on them');
});

const RECESS = { u: 0.1, from: 0.46, to: 0.58, deep: 0.1 }, SLOT = { from: 0.64, to: 0.66 };
const inRecess = (x: number, y: number, by = 0): boolean => Math.abs(x) < RECESS.u + by && y > RECESS.from - by && y < RECESS.to + by;
const PIERCED = wall('Paint', 0.005, (x, y) => (inRecess(x, y) || (y > SLOT.from && y < SLOT.to) ? LEVEL - RECESS.deep : LEVEL));

test('only the wide recess around the pipes is open, never a slot and never without a pipe', () => {
  const { top, ground } = only(PIERCED), open = throughOf(ground, top, [[0.05, 0.52]]);
  assert.ok(open(0, 0.52) && open(-0.08, 0.48) && open(0.08, 0.56) && !open(0, 0.61) && !open(-0.2, 0.52) && !open(0, 0.65));
  for (const pipes of [[], [[0, 0.65]], [[-0.25, 0.5]]] as const) assert.ok(!throughOf(ground, top, pipes)(0, 0.52));
});

test('a lid with a recess is a frame around it, in front, in its plate and in its ribs', () => {
  const { sheet, top, ground } = only(PIERCED), open = throughOf(ground, top, [[0, 0.52]]);
  for (const grain of Object.values(GRAINS)) {
    const front = levelled(sheet, PLAN, top, grain, open), { front: face, back } = slabOf(panelOf(PLAN, top, grain, open), PLAN), ribs = ribsOf(PLAN, top, grain, open);
    for (const [x, y, z] of spots(front)) assert.ok(!inRecess(x, y, -0.012) && z < -LEVEL + PLAN.relief + grain.under, `${x} ${y} ${z}`);
    for (const [x, y] of [...spots(face), ...spots(back), ...spots(ribs)]) assert.ok(!inRecess(x, y, -0.015), `${x} ${y}`);
    assert.ok(areas(face).outwards < 0.18 - 0.2 * 0.12 * 0.8 && areas(face).outwards > 0.18 - 0.2 * 0.12 * 1.3, `${areas(face).outwards}`);
  }
});

test('long faces are bent until they follow a curved lid', () => {
  const bow = (x: number): number => LEVEL - x * x * 0.6, { sheet, top } = only(wall('Paint', 0.0125, bow)), deep = LEVEL - 0.2, strip: Sheet = { place: [-0.3, 0.45, -deep, 0.3, 0.45, -deep, 0.3, 0.65, -deep, -0.3, 0.65, -deep], way: [0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], shade: [1, 1, 1, 1], index: [0, 3, 1, 1, 3, 2] };
  assert.ok(areas(sheet).whole > 0.1);
  for (const grain of Object.values(GRAINS)) {
    const made = levelled(strip, PLAN, top, grain), all = spots(made);
    assert.ok(Math.abs(areas(made).whole - 0.12) < 1e-6);
    for (let i = 0; i + 2 < all.length; i += 3) for (const [a, b] of [[all[i], all[i + 1]], [all[i + 1], all[i + 2]], [all[i + 2], all[i]]]) {
      if (!a || !b) continue;
      const behind = top((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) + (a[2] + b[2]) / 2;
      assert.ok(behind > PLAN.relief - CUT.sunk.bend && behind < PLAN.relief + grain.under, `${behind}`);
    }
  }
});

test('the curtain of an opening closes every slot and follows the floor of a wide recess', () => {
  const blades = wall('Trim', 0.005, (x, y) => (inRecess(x, y) ? LEVEL - RECESS.deep : LEVEL)), index = Array.from(blades.index).filter((_, i) => {
    const row = Math.floor(Math.floor(i / 6) / 240) * 0.005;
    return !(row > 0.59 && row < 0.69 && Math.round(row / 0.005) % 6 < 4);
  });
  const wider = { ...PLAN, outline: grown(PLAN.outline, 0.003) }, { ground, sheets } = cutSkin([{ ...blades, index }], wider), curtain = curtainOf(wider, ground), { whole, outwards } = areas(curtain), slotted = sheets.get('Trim');
  assert.ok(slotted && areas(slotted).whole < 0.16 && Math.abs(whole - 0.606 * 0.306) < 1e-6 && Math.abs(outwards - whole) < 1e-9);
  for (const [x, y, z] of spots(curtain)) {
    if (!inRecess(x, y, 0.001)) assert.ok(Math.abs(z + LEVEL) < 0.002, `${x} ${y} ${z}`);
    if (inRecess(x, y, -0.02)) assert.ok(Math.abs(z + LEVEL - RECESS.deep) < 0.002, `${x} ${y} ${z}`);
  }
});
