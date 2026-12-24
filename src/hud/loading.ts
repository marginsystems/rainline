export const LOADING = { files: 0.42, world: 0.12, graphics: 0.37, passes: 0.05, picture: 0.04 } as const;

export type LoadingPart = keyof typeof LOADING;
const PARTS: readonly LoadingPart[] = ['files', 'world', 'graphics', 'passes', 'picture'];
export type Loading = (part: LoadingPart, share: number) => void;

export function createLoading(show: (share: number) => void): Loading {
  const done: Record<LoadingPart, number> = { files: 0, world: 0, graphics: 0, passes: 0, picture: 0 };
  let shown = 0;
  return (part, share) => {
    done[part] = Math.min(1, share);
    const all = PARTS.reduce((sum, each) => sum + LOADING[each] * done[each], 0);
    if (all <= shown) return;
    shown = all;
    show(all);
  };
}
