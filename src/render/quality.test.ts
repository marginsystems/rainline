import assert from 'node:assert/strict';
import { test } from 'node:test';
import { budgetedPixelRatio, createQualityGovernor, fitLevel, GOVERNOR, observeFrame, OPENING, openingLevel, QUALITY_TIERS, screenPixelRatio, setManualLevel, startLevel, tierAt } from './quality.ts';
import { msaaSamples } from './quality/msaa-samples.ts';
import { morphologicalAA } from './quality/morphological-aa.ts';
import { ambientOcclusion } from './quality/ambient-occlusion.ts';
import { reflectionScale } from './quality/reflection-scale.ts';
import { shadowMapSize } from './quality/shadow-map-size.ts';
import { hillCrownReach } from './quality/hill-crown-reach.ts';
import { NO_DEVICE } from './small-pictures.ts';

type Governor = ReturnType<typeof createQualityGovernor>;

function run(governor: Governor, frameMs: number | ((level: number, frame: number) => number), seconds: number): number {
  let changes = 0, frame = 0;
  for (let t = 0; t < seconds * 1000;) {
    const ms = typeof frameMs === 'number' ? frameMs : frameMs(governor.level, frame++);
    if (observeFrame(governor, ms)) changes++;
    t += ms;
  }
  return changes;
}

const gpuBound = (level: number): number => 34 - level * 6;

test('a phone starts one level down and draws at most two pixels for each point of its screen', () => {
  const phone = { touch: true };
  assert.deepEqual([startLevel(phone), startLevel(NO_DEVICE)], [1, 0]);
  assert.deepEqual([screenPixelRatio(3, phone), screenPixelRatio(1, phone), screenPixelRatio(3, NO_DEVICE)], [2, 1, 3]);
});

test('a computer gets the wide sun shadows, a phone the smaller map', () => {
  assert.deepEqual([shadowMapSize(tierAt(0), NO_DEVICE), shadowMapSize(tierAt(0), { touch: true }), shadowMapSize(tierAt(2), NO_DEVICE)], [4096, 2048, 1024]);
});

test('each tier costs no more than the one above it', () => {
  for (let i = 1; i < QUALITY_TIERS.length; i++) {
    const above = tierAt(i - 1), below = tierAt(i);
    assert.ok(hillCrownReach(below) <= hillCrownReach(above) && hillCrownReach(below) >= 1);
    assert.ok(below.pixelBudget <= above.pixelBudget && msaaSamples(below) <= msaaSamples(above) && reflectionScale(below) <= reflectionScale(above) && shadowMapSize(below) <= shadowMapSize(above));
    assert.ok(below.pixelBudget < above.pixelBudget || reflectionScale(below) < reflectionScale(above) || Number(ambientOcclusion(below)) < Number(ambientOcclusion(above)), `${below.name} lowers nothing`);
  }
});

test('the pixel budget caps the ratio on a large window and never passes the display', () => {
  const low = tierAt(3);
  const large = budgetedPixelRatio(low, 2, 2000, 1060);
  assert.ok(large < 2 && large * large * 2000 * 1060 <= low.pixelBudget);
  assert.equal(budgetedPixelRatio(low, 1, 800, 600), 1);
});

test('the top three tiers draw a full-screen Retina window at its native size', () => {
  for (const level of [0, 1, 2]) assert.equal(budgetedPixelRatio(tierAt(level), 2, 2000, 1060), 2, tierAt(level).name);
  assert.equal(budgetedPixelRatio(tierAt(0), 2, 1728, 1117), 2);
});

test('Ultra keeps fractional native ratios and caps extreme displays at 8K', () => {
  assert.equal(budgetedPixelRatio(tierAt(0), 2.7, 1280, 720), 2.7);
  assert.equal(budgetedPixelRatio(tierAt(0), 3, 3840, 2160), 2);
  assert.equal(budgetedPixelRatio(tierAt(0), 5, 480, 360), 4);
});

test('the two fallback tiers are much cheaper than native, in pixels and in samples', () => {
  const native = 2000 * 1060 * 4;
  for (const level of [3, 4]) {
    const tier = tierAt(level);
    const ratio = budgetedPixelRatio(tier, 2, 2000, 1060);
    assert.ok(2000 * 1060 * ratio * ratio <= native * 0.35, `${tier.name} draws ${Math.round(2000 * 1060 * ratio * ratio)} pixels`);
    assert.ok(msaaSamples(tier) <= 2);
  }
});

test('when a lower tier really is faster, slow frames step the quality down until it holds 60', () => {
  const governor = createQualityGovernor(0);
  run(governor, (level) => gpuBound(level), GOVERNOR.warmupMs / 1000 + 30);
  assert.equal(governor.level, 3);
  assert.ok(governor.fps > 55);
});

test('when dropping a tier does not make frames faster, the governor goes back up and stops dropping', () => {
  const governor = createQualityGovernor(0);
  run(governor, 30, GOVERNOR.warmupMs / 1000 + 40);
  assert.equal(governor.level, 0);
  assert.ok(governor.dropLockedWindows > 0);
  assert.equal(governor.noGainLock, GOVERNOR.firstNoGainLockWindows * 2);
});

test('a few long hitches in otherwise fast frames do not count as slow', () => {
  const governor = createQualityGovernor(0);
  const changes = run(governor, (_level, frame) => (frame % 4 === 0 ? 120 : 8.3), GOVERNOR.warmupMs / 1000 + 30);
  assert.equal(changes, 0);
  assert.equal(governor.level, 0);
  assert.ok(governor.fps < 80, `mean fps ${governor.fps}`);
});

test('frames well above the target raise the quality within a few seconds', () => {
  const governor = createQualityGovernor(3);
  run(governor, 10, GOVERNOR.warmupMs / 1000 + GOVERNOR.headroomWindowsToRaise + 1.5);
  assert.equal(governor.level, 2);
});

test('a manual level turns the governor off', () => {
  const governor = createQualityGovernor(1);
  setManualLevel(governor, 0);
  assert.equal(run(governor, 40, 20), 0);
  assert.equal(governor.level, 0);
  setManualLevel(governor, null);
  assert.ok(run(governor, (level) => gpuBound(level) + 10, 10) > 0);
});

test('only Ultra budgets the extra edge and weight buffers for morphological antialiasing', () => {
  assert.deepEqual(QUALITY_TIERS.filter(tier => morphologicalAA(tier)).map(tier => tier.name), ['Ultra']);
});

test('tiers carry only their name, level, pixel budget and pixel ratio cap, so each setting lives in its own file', () => {
  for (const [level, tier] of QUALITY_TIERS.entries()) {
    assert.deepEqual(Object.keys(tier).sort(), ['level', 'maxPixelRatio', 'name', 'pixelBudget']);
    assert.equal(tier.level, level);
  }
});

test('one long frame says nothing, but a machine that only makes long frames is not left at a standstill', () => {
  const governor = createQualityGovernor(0), long = GOVERNOR.ignoreFramesLongerThanMs * 8;
  for (let i = 0; i < 40; i++) {
    assert.equal(observeFrame(governor, long), false);
    observeFrame(governor, 16);
  }
  assert.equal(governor.level, 0);
  for (let i = 0; i < 16 && governor.level === 0; i++) observeFrame(governor, long);
  assert.equal(governor.level, 1);
});

test('the game opens at the quality the machine can draw, and a machine that can draw it all is asked only once', async () => {
  const opened = async (...took: number[]): Promise<readonly [number, number]> => {
    let asked = 0;
    const level = await openingLevel(0, () => Promise.resolve(took[Math.min(asked++, took.length - 1)] ?? 0));
    return [level, asked];
  };
  assert.deepEqual(await opened(30), [0, 1]);
  assert.deepEqual(await opened(200, 60), [0, 2]);
  assert.deepEqual(await opened(200), [2, OPENING.pictures]);
  assert.deepEqual(await opened(500, 400, 420), [3, OPENING.pictures]);
  assert.deepEqual(await opened(6000), [4, 1]);
  assert.equal(await openingLevel(3, () => Promise.resolve(10)), 3);
});

test('after a crash of the graphics the game starts easier on them, on a phone and on a computer', () => {
  assert.deepEqual([startLevel({ touch: false }, false), startLevel({ touch: false }, true)], [0, 2]);
  assert.deepEqual([startLevel({ touch: true }, false), startLevel({ touch: true }, true)], [1, 3]);
});

test('the fitting level is drawn once before the game is shown, and a level the player chose is left alone', async () => {
  const steps: string[] = [], slow = (): Promise<number> => { steps.push('picture'); return Promise.resolve(5000); };
  const governor = createQualityGovernor(0);
  await fitLevel(governor, slow, () => { steps.push(`level ${governor.level}`); });
  assert.deepEqual([governor.level, steps], [4, ['picture', 'level 4', 'picture']]);
  setManualLevel(governor, 0);
  steps.length = 0;
  await fitLevel(governor, slow, () => { steps.push('apply'); });
  assert.deepEqual([governor.level, steps], [0, []]);
});
