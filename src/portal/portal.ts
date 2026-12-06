export interface PortalSdk {
  ready(): Promise<void>;
  raceEnded(): void;
  paused(): boolean;
}

export const NO_PORTAL: PortalSdk = {
  ready: () => Promise.resolve(),
  raceEnded: () => undefined,
  paused: () => false,
};
