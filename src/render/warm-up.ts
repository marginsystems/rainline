import * as THREE from 'three';
import { isDrawn, type Drawn } from './draw-alone.ts';
import type { Rest } from './gpu-rest.ts';
import { keepOut, letIn } from './layer-hold.ts';

export const WARM_UP = { materials: 3, atOnce: 8, quickMs: 30, slowMs: 90, mostBatches: 16, quietMs: 40, expectedSteps: 120 } as const;

type Visit = (object: THREE.Object3D) => void;
export type Report = (share: number) => void;

export interface WarmTools {
  readonly compile: (selection: THREE.Object3D) => Promise<void>;
  readonly prime: (parts: readonly Drawn[]) => void;
  readonly rest: Rest;
  readonly settled?: () => Promise<void>;
  readonly report?: Report;
  readonly now?: () => number;
  readonly pause?: (ms: number) => Promise<void>;
}

interface Batch {
  readonly parts: readonly Drawn[];
  readonly quiet: boolean;
  readonly done: () => void;
}

const nothing = (): void => undefined;
const materialKey = ({ material }: Drawn): string => (Array.isArray(material) ? material : [material]).map(({ uuid }) => uuid).join('|');

export class Selection extends THREE.Object3D {
  readonly parts: readonly Drawn[];

  constructor(parts: readonly Drawn[]) {
    super();
    this.parts = parts;
  }

  override traverse(visit: Visit): void { this.parts.forEach(visit); }
}

function byMaterial(parts: readonly Drawn[]): Drawn[][] {
  const groups = new Map<string, Drawn[]>();
  for (const part of parts) {
    const key = materialKey(part), group = groups.get(key);
    if (group) group.push(part);
    else groups.set(key, [part]);
  }
  return [...groups.values()];
}

function partsOf(root: THREE.Object3D, shown: boolean): Drawn[] {
  const parts: Drawn[] = [], visit: Visit = (object) => { if (isDrawn(object)) parts.push(object); };
  if (shown) root.traverseVisible(visit);
  else root.traverse(visit);
  return parts;
}

function onStage(part: THREE.Object3D): boolean {
  for (let at: THREE.Object3D | null = part; at; at = at.parent) if (!at.visible) return false;
  return true;
}

export function createWarmUp({ compile, prime, rest, settled = () => Promise.resolve(), report = nothing, now = () => performance.now(), pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }) }: WarmTools) {
  const queue: Batch[] = [], late: Batch[] = [], ready: Batch[] = [], met = new WeakSet<Drawn>(), held = new Set<Drawn>(), rounds = new Set<Promise<void>>();
  let waiting = new Set<Drawn>(), working: readonly Drawn[] = [], compiling = 0, priming = false, opened = false, awake = false, stride = 1, steps = 0, taken = 0;

  const hold = (part: Drawn): void => {
    if (held.has(part)) return;
    held.add(part);
    keepOut(part);
  };
  const release = (part: Drawn): void => { if (held.delete(part)) letIn(part); };
  const stepped = ({ quiet }: Batch): void => {
    if (quiet || awake) return;
    taken++;
    report(taken / Math.max(steps, WARM_UP.expectedSteps));
  };

  const nextQuiet = (): Batch | undefined => {
    if (!awake || compiling > 0 || priming || ready.length > 0) return undefined;
    const called = late.shift();
    if (called) return called;
    const [parts] = byMaterial([...waiting]);
    if (!parts) return undefined;
    for (const part of parts) waiting.delete(part);
    working = parts;
    return { parts, quiet: true, done: () => { parts.forEach(release); } };
  };

  const primeReady = async (): Promise<void> => {
    if (priming || !opened) return;
    priming = true;
    while (ready.length > 0) {
      await settled();
      const batches = ready.splice(0, stride), from = now();
      try {
        prime(batches.flatMap(({ parts }) => parts));
      } catch (error) {
        console.error(error);
      }
      await rest();
      const took = now() - from;
      if (took < WARM_UP.quickMs) stride = Math.min(stride * 2, WARM_UP.mostBatches);
      else if (took > WARM_UP.slowMs) stride = Math.max(1, stride >> 1);
      for (const batch of batches) {
        stepped(batch);
        batch.done();
      }
      if (batches.some(({ quiet }) => quiet)) await pause(WARM_UP.quietMs);
    }
    priming = false;
  };

  const pump = (): void => {
    while (compiling < WARM_UP.atOnce) {
      const batch = queue.shift() ?? nextQuiet();
      if (!batch) return;
      compiling++;
      void compile(new Selection(batch.parts)).catch((error: unknown) => console.error(error)).then(async () => {
        compiling--;
        stepped(batch);
        ready.push(batch);
        if (queue.length > 0) pump();
        await primeReady();
        pump();
      });
    }
  };

  const enter = (parts: readonly Drawn[], quiet: boolean, size: number = WARM_UP.materials): Promise<void> => {
    const groups = byMaterial(parts), batches: Drawn[][] = [];
    for (let at = 0; at < groups.length; at += size) batches.push(groups.slice(at, at + size).flat());
    if (batches.length === 0) return Promise.resolve();
    parts.forEach(hold);
    const round = new Promise<void>((finish) => {
      let left = batches.length;
      const done = (): void => {
        if (--left > 0) return;
        parts.forEach(release);
        finish();
      };
      (quiet ? late : queue).push(...batches.map((batch): Batch => ({ parts: batch, quiet, done })));
    });
    if (!quiet) steps += batches.length * 2;
    rounds.add(round);
    void round.then(() => { rounds.delete(round); });
    pump();
    return round;
  };
  const meet = (parts: readonly Drawn[]): Drawn[] => parts.filter((part) => {
    if (met.has(part)) return waiting.delete(part);
    met.add(part);
    return true;
  });

  return {
    get busy(): boolean { return queue.length > 0 || late.length > 0 || ready.length > 0 || compiling > 0 || priming || waiting.size > 0; },
    async prepare(root: THREE.Object3D): Promise<void> {
      const shown = meet(partsOf(root, true)), hidden = partsOf(root, false).filter((part) => !met.has(part));
      for (const part of hidden) {
        met.add(part);
        hold(part);
      }
      waiting = new Set([...hidden, ...waiting]);
      void enter(shown, false);
      await Promise.all(rounds);
    },
    settleIn(root: THREE.Object3D, priority: 'background' | 'grid' = 'background'): Promise<void> {
      const parts = meet(partsOf(root, false));
      if (!awake) return enter(parts, false);
      return priority === 'grid' ? enter(parts, false, WARM_UP.materials * WARM_UP.atOnce) : enter(parts, true, 1);
    },
    open(): void {
      if (opened) return;
      opened = true;
      void primeReady().then(pump);
    },
    wake(): void {
      awake = true;
      pump();
    },
    catchUp(): void {
      if (held.size === 0) return;
      for (const part of [...waiting, ...working]) {
        if (!held.has(part) || !onStage(part)) continue;
        waiting.delete(part);
        release(part);
      }
    },
  };
}
