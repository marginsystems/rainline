import * as THREE from 'three';

export const SHOWN_FIRST = { batch: 3 } as const;

export type Compile = (selection: THREE.Object3D) => Promise<void>;
type Visit = (object: THREE.Object3D) => void;
type Drawn = THREE.Mesh | THREE.Points | THREE.Line | THREE.Sprite;

const isDrawn = (object: THREE.Object3D): object is Drawn =>
  object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line || object instanceof THREE.Sprite;

const materialKey = ({ material }: Drawn): string => (Array.isArray(material) ? material : [material]).map(({ uuid }) => uuid).join('|');

export class Selection extends THREE.Object3D {
  readonly parts: readonly Drawn[];

  constructor(parts: readonly Drawn[]) {
    super();
    this.parts = parts;
  }

  override traverse(visit: Visit): void { this.parts.forEach(visit); }
}

export function createShownFirst(compile: Compile) {
  const queue: Selection[] = [], known = new WeakSet<Drawn>();
  let busy = false;
  return {
    async prepare(root: THREE.Object3D): Promise<void> {
      const shown: Drawn[] = [], hidden = new Map<string, Drawn[]>();
      root.traverseVisible((object) => {
        if (!isDrawn(object)) return;
        known.add(object);
        shown.push(object);
      });
      root.traverse((object) => {
        if (!isDrawn(object) || known.has(object)) return;
        known.add(object);
        const key = materialKey(object);
        hidden.set(key, [...hidden.get(key) ?? [], object]);
      });
      const groups = [...hidden.values()], batches: Selection[] = [];
      for (let at = 0; at < groups.length; at += SHOWN_FIRST.batch) batches.push(new Selection(groups.slice(at, at + SHOWN_FIRST.batch).flat()));
      queue.unshift(...batches);
      await compile(new Selection(shown));
    },
    step(): void {
      const next = busy ? undefined : queue.shift();
      if (!next) return;
      busy = true;
      void compile(next).catch((error: unknown) => console.error(error)).finally(() => { busy = false; });
    },
  };
}
