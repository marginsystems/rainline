export const FETCH = { pausesMs: [600, 2000, 5000], busy: [408, 425, 429], broken: 500 } as const;

export type Load = (url: string, signal?: AbortSignal) => Promise<Response>;

const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });
export const settled = ({ status }: Response): boolean => status < FETCH.broken && !FETCH.busy.some((code) => code === status);

export async function fetchAgain(url: string, load: Load = (file) => fetch(file), wait: (ms: number) => Promise<void> = pause): Promise<Response> {
  for (const ms of FETCH.pausesMs) {
    try {
      const answer = await load(url);
      if (settled(answer)) return answer;
    } catch (error) {
      console.warn(`Asking for ${url} again.`, error);
    }
    await wait(ms);
  }
  return load(url);
}
