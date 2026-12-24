export const REST = { pollMs: 4, longestMs: 20_000 } as const;

export type Fences = Pick<WebGL2RenderingContext, 'fenceSync' | 'flush' | 'finish' | 'getSyncParameter' | 'deleteSync' | 'isContextLost' | 'SYNC_GPU_COMMANDS_COMPLETE' | 'SYNC_STATUS' | 'SIGNALED'>;
export type Rest = () => Promise<void>;

export interface Tab {
  hidden(): boolean;
  yield(): Promise<void>;
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

const ownTab: Tab = {
  hidden: () => typeof document !== 'undefined' && document.visibilityState === 'hidden',
  yield: () => new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  }),
};

export function createRest(gl: Fences, wait: (ms: number) => Promise<void> = pause, now: () => number = () => performance.now(), tab: Tab = ownTab): Rest {
  return async () => {
    if (tab.hidden()) {
      gl.finish();
      return tab.yield();
    }
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), from = now();
    if (!fence) return;
    gl.flush();
    do await wait(REST.pollMs); while (!tab.hidden() && !gl.isContextLost() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && now() - from < REST.longestMs);
    gl.deleteSync(fence);
  };
}
