import { createHudIcon, type HudIconName } from './icons.ts';

export type TouchAction = 'hold' | 'tap';
export type TouchCluster = 'steer' | 'drive' | 'kick' | 'system';

export interface TouchButton {
  readonly label: string;
  readonly code: string;
  readonly action: TouchAction;
  readonly cluster: TouchCluster;
  readonly size: 'big' | 'small';
  readonly icon?: HudIconName;
}

export interface TouchTarget {
  hold(code: string): void;
  release(code: string): void;
  tap(code: string): void;
}

const DRIVING: readonly TouchButton[] = [
  { label: 'Steer left', code: 'ArrowLeft', action: 'hold', cluster: 'steer', size: 'big', icon: 'left' },
  { label: 'Steer right', code: 'ArrowRight', action: 'hold', cluster: 'steer', size: 'big', icon: 'right' },
  { label: 'Nitro', code: 'ShiftLeft', action: 'hold', cluster: 'drive', size: 'small' },
  { label: 'Drift', code: 'Space', action: 'hold', cluster: 'drive', size: 'small' },
  { label: 'Brake', code: 'ArrowDown', action: 'hold', cluster: 'drive', size: 'small' },
  { label: 'Gas', code: 'ArrowUp', action: 'hold', cluster: 'drive', size: 'big' },
  { label: 'Reset the car', code: 'KeyR', action: 'tap', cluster: 'system', size: 'small', icon: 'reset' },
  { label: 'Camera', code: 'KeyV', action: 'tap', cluster: 'system', size: 'small', icon: 'camera' },
  { label: 'Pause', code: 'Escape', action: 'tap', cluster: 'system', size: 'small', icon: 'pause' },
];

const KICKS: readonly TouchButton[] = [
  { label: 'Bump left', code: 'KeyZ', action: 'tap', cluster: 'kick', size: 'small' },
  { label: 'Bump right', code: 'KeyC', action: 'tap', cluster: 'kick', size: 'small' },
];

export const touchLayout = (kicks: boolean): readonly TouchButton[] => (kicks ? [...DRIVING, ...KICKS] : DRIVING);

export const TOUCH_CLUSTERS: readonly TouchCluster[] = ['steer', 'drive', 'kick', 'system'];

interface TouchPad {
  readonly spec: TouchButton;
  readonly button: HTMLButtonElement;
  readonly pointers: Set<number>;
}

export function createTouchControls(target: TouchTarget, kicks: boolean): HTMLElement {
  const root = document.createElement('div');
  root.className = 'touch';
  const clusters = new Map<TouchCluster, HTMLElement>();
  for (const name of TOUCH_CLUSTERS) {
    const cluster = document.createElement('div');
    cluster.className = `touch-cluster ${name}`;
    clusters.set(name, cluster);
    root.append(cluster);
  }
  const steering = new Map<HTMLButtonElement, TouchPad>(), active = new Map<number, TouchPad>();
  function movePointer(id: number, next?: TouchPad): void {
    const prior = active.get(id);
    if (prior === next) return;
    if (prior) {
      active.delete(id);
      prior.pointers.delete(id);
      if (prior.pointers.size === 0) {
        if (prior.spec.action === 'hold') target.release(prior.spec.code);
        prior.button.classList.remove('down');
      }
    }
    if (!next) return;
    active.set(id, next);
    if (next.pointers.size === 0) {
      if (next.spec.action === 'hold') target.hold(next.spec.code);
      else target.tap(next.spec.code);
      next.button.classList.add('down');
    }
    next.pointers.add(id);
  }
  for (const spec of touchLayout(kicks)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `touch-button ${spec.size}`;
    if (spec.icon) button.append(createHudIcon(spec.icon));
    else button.textContent = spec.label;
    button.setAttribute('aria-label', spec.label);
    const pad: TouchPad = { spec, button, pointers: new Set() };
    const press = (event: PointerEvent): void => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      movePointer(event.pointerId, pad);
    };
    const lift = (event: PointerEvent): void => movePointer(event.pointerId);
    if (spec.cluster === 'steer') {
      steering.set(button, pad);
      button.addEventListener('pointermove', (event) => {
        if (!active.has(event.pointerId)) return;
        const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest('button');
        const next = hit && steering.get(hit);
        if (next) movePointer(event.pointerId, next);
      });
    }
    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', lift);
    button.addEventListener('pointercancel', lift);
    button.addEventListener('lostpointercapture', lift);
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    clusters.get(spec.cluster)?.append(button);
  }
  return root;
}
