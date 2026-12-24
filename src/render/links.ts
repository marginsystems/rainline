export const LINKS = { pollMs: 8, longestMs: 60_000 } as const;

interface Linked {
  isReady(): boolean;
  getUniforms(): unknown;
}

export interface Links {
  linked(): Promise<void>;
  read(): void;
}

const isLinked = (program: object): program is Linked => 'isReady' in program && 'getUniforms' in program;
const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

export function createLinks(programs: () => readonly object[] | null, wait: (ms: number) => Promise<void> = pause, now: () => number = () => performance.now()): Links {
  const known = new WeakSet<object>(), made = (): Linked[] => (programs() ?? []).filter(isLinked);
  return {
    async linked() {
      const asked = made(), from = now();
      while (!asked.every((program) => program.isReady()) && now() - from < LINKS.longestMs) await wait(LINKS.pollMs);
    },
    read() {
      for (const program of made()) {
        if (known.has(program) || !program.isReady()) continue;
        known.add(program);
        program.getUniforms();
      }
    },
  };
}
