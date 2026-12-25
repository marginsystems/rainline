import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { MeshoptDecoder } from 'meshoptimizer';
import { FLORA_LEVELS, LEVEL_NAMES } from '../../src/world/mirage/flora-levels.ts';
import { FLORA } from '../../src/world/mirage/flora.ts';
import { asStored, cushionsOf, CUSHIONS, FORMS, grownNames, growCrown, openTo, readKit, STEPS, withCushions } from './cushions.ts';

const BEFORE = { umbrella: { near: 4060, mid: 2895, far: 755, speck: 94 }, olive: { near: 3700, mid: 1188, far: 282, speck: 37 } } as const;
const LARGEST = { umbrella: 7, olive: 3 } as const;

test('a crown never has more leaf cards than the one it replaced, and fewer the farther it stands', () => {
  assert.deepEqual([...STEPS], [...LEVEL_NAMES]);
  for (const species of grownNames()) for (const name of FORMS) for (const step of STEPS) {
    const { index, position, name: called } = growCrown(species, name, step), cards = index.length / 6;
    assert.equal(called, `${species}-${name}-${step}`);
    assert.ok(cards <= BEFORE[species][step] && cards > BEFORE[species][step] * 0.9, `${called} ${cards}`);
    assert.equal(position.length / 3, cards * 4);
  }
});

test('the heights are stored so that the stretch at drawing gives the shape that was grown', () => {
  const { base, sink, thick } = CUSHIONS.grown.umbrella.drawn, { crown } = FLORA.species.umbrella, drawn = (y: number): number => (y > base ? base * (1 - sink) + (y - base) * (1 + thick) : y * (1 - sink));
  assert.deepEqual([crown.base, crown.sink[0], crown.thick[0]], [base, sink, thick]);
  for (const height of [0, 2, 5.6, 7, 12]) assert.ok(Math.abs(drawn(asStored('umbrella', height)) - height) < 1e-9 && asStored('olive', height) === height, String(height));
  assert.ok(!('crown' in FLORA.species.olive));
});

test('every version of a tree has the same cushions, so one hands over to the next without a jump', () => {
  for (const species of grownNames()) for (const name of FORMS) {
    const middle = (step: typeof STEPS[number]): number[] => {
      const { position } = growCrown(species, name, step), sums = [0, 0, 0];
      position.forEach((value, i) => { sums[i % 3] = (sums[i % 3] ?? 0) + value; });
      return sums.map((sum) => sum / (position.length / 3));
    };
    const near = middle('near');
    for (const step of ['mid', 'far'] as const) middle(step).forEach((value, axis) => assert.ok(Math.abs(value - (near[axis] ?? 0)) < CUSHIONS.grown[species].forms[name].radius * 0.08, `${species}-${name}-${step} ${axis}`));
  }
});

test('far away a crown is closed: small cards that are cut late and no stray twigs, so it cannot shimmer', () => {
  for (const species of grownNames()) {
    const { near, far, speck } = CUSHIONS.grown[species].steps, [, , away, last] = FLORA_LEVELS[species];
    assert.ok(far.stray < near.stray * 0.5 && speck.stray === 0);
    for (const look of [away, last]) assert.ok(look && look.cut[0] < 0.36 && look.cut[1] <= look.cut[0] && look.cut[0] - look.cut[1] < 0.1, species);
  }
});

test('a crown stands over its trunk and no leaf strays far from it', () => {
  for (const species of grownNames()) for (const name of FORMS) {
    const { position } = growCrown(species, name, 'near');
    for (let i = 0; i < position.length; i += 3) assert.ok(Math.hypot(position[i] ?? 0, position[i + 2] ?? 0) < LARGEST[species]);
  }
});

test('leaves are lit as one soft body: every normal has the length one and most of a crown looks at the sky', () => {
  for (const species of grownNames()) {
    const { normal } = growCrown(species, 'a', 'near');
    let up = 0;
    for (let i = 0; i < normal.length; i += 3) {
      assert.ok(Math.abs(Math.hypot(normal[i] ?? 0, normal[i + 1] ?? 0, normal[i + 2] ?? 0) - 1) < 1e-5);
      if ((normal[i + 1] ?? 0) > 0) up++;
    }
    assert.ok(up / (normal.length / 3) > 0.6, `${species} ${up / (normal.length / 3)}`);
  }
});

test('a crown is dark inside and below, light on top, and never black', () => {
  for (const species of grownNames()) {
    const cushions = cushionsOf(CUSHIONS.grown[species].forms.a), { colour, position } = growCrown(species, 'a', 'near'), [first] = cushions;
    assert.ok(first && colour);
    assert.ok(openTo(first.at, -1, cushions) < openTo([first.at[0], first.at[1] + 4, first.at[2]], -1, cushions) * 0.7);
    const shades = Array.from({ length: position.length / 3 }, (_, i) => colour[i * 4] ?? 0).sort((a, b) => a - b), at = (share: number): number => shades[Math.floor(share * (shades.length - 1))] ?? 0;
    assert.ok(at(0) >= CUSHIONS.shade.dark && at(1) <= 1 && at(0.9) > at(0.1) * 2, species);
  }
});

test('the trees in the game are the ones this tool grows, on the trunks from Blender', async () => {
  await MeshoptDecoder.ready;
  for (const species of grownNames()) {
    const kit = readKit(join(CUSHIONS.folder, `${species}.bin`)), grown = withCushions(kit);
    assert.equal(kit.length, FORMS.length * STEPS.length * 2);
    kit.forEach((part, i) => {
      const made = grown[i];
      assert.ok(made && made.index.length === part.index.length, part.name);
      if (part.material === 'wood') assert.equal(made, part);
      else for (const at of [0, 30, 300]) assert.ok(part.position.length <= at || Math.abs((made.position[at] ?? 0) - (part.position[at] ?? 0)) < 0.002, `${part.name} is out of date: run tools/coast/cushions.ts`);
    });
  }
});
