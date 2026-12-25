import type { CarInput } from '../sim/car.ts';

const INPUT = {
  deadzone: 0.12,
  steeringCurve: 0.3,
  lookBackButton: 2,
  lookBackKey: 'KeyC',
  controlKeys: ['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as readonly string[],
  controls: 'button, a, input',
  buttonThreshold: 0.5,
  throttleButton: 7,
  brakeButton: 6,
  handbrakeButton: 0,
  boostButtonPrimary: 1,
  boostButtonSecondary: 2,
  lookBackPadButton: 11,
  menuLeftButton: 14,
  menuRightButton: 15,
  menuStick: 0.5,
} as const;

export interface LookInput {
  readonly pixelsX: number;
  readonly pixelsY: number;
  readonly back: boolean;
  readonly backKey: boolean;
}

export interface MenuPad {
  readonly across: -1 | 0 | 1;
  readonly press: boolean;
}

export interface Controls {
  read(): CarInput;
  menu(): MenuPad;
  look(): LookInput;
  consume(code: string): boolean;
  discard(): void;
  hold(code: string): void;
  release(code: string): void;
  tap(code: string): void;
}

function stickSteer(value: number): number {
  if (Math.abs(value) <= INPUT.deadzone) return 0;
  const travel = Math.min(1, (Math.abs(value) - INPUT.deadzone) / (1 - INPUT.deadzone));
  return -Math.sign(value) * travel * (1 - INPUT.steeringCurve * (1 - travel * travel));
}

function heldSteer(held: ReadonlySet<string>): number {
  let steer = 0;
  for (const code of held) {
    if (code === 'KeyA' || code === 'ArrowLeft') steer = 1;
    if (code === 'KeyD' || code === 'ArrowRight') steer = -1;
  }
  return steer;
}

const PAD_KEYS: readonly (readonly [number, string])[] = [
  [9, 'Enter'],
  [8, 'Escape'],
  [3, 'KeyR'],
  [4, 'KeyH'],
  [5, 'KeyV'],
  [15, 'KeyQ'],
  [14, 'KeyE'],
];

export function keyBelongsToControl(code: string, target: EventTarget | null | undefined): boolean {
  if (!INPUT.controlKeys.includes(code) || typeof Element === 'undefined' || !(target instanceof Element)) return false;
  return target.closest(INPUT.controls) !== null;
}

export function createControls(target: Window): Controls {
  const held = new Set<string>();
  const pressed = new Set<string>();
  const padHeld = new Set<number>();
  target.addEventListener('keydown', (event) => {
    if (keyBelongsToControl(event.code, event.target)) return;
    if (event.code === 'Space' || event.code === 'Enter' || event.code.startsWith('Arrow')) event.preventDefault();
    if (!event.repeat) pressed.add(event.code);
    held.add(event.code);
  });
  target.addEventListener('keyup', (event) => held.delete(event.code));
  let lookX = 0, lookY = 0, lookBack = false, padLookBack = false;
  const onGame = (event: Event): boolean => typeof HTMLCanvasElement !== 'undefined' && event.target instanceof HTMLCanvasElement;
  target.addEventListener('mousemove', (event) => {
    if (!onGame(event)) return;
    lookX += event.movementX;
    lookY += event.movementY;
  });
  target.addEventListener('mousedown', (event) => {
    if (event.button === INPUT.lookBackButton && onGame(event)) lookBack = true;
  });
  target.addEventListener('mouseup', (event) => {
    if (event.button === INPUT.lookBackButton) lookBack = false;
  });
  target.addEventListener('contextmenu', (event) => {
    if (onGame(event)) event.preventDefault();
  });
  target.addEventListener('blur', () => {
    held.clear();
    pressed.clear();
    padHeld.clear();
    lookBack = false;
    padLookBack = false;
  });
  const down = (...codes: string[]): boolean => codes.some((code) => held.has(code));

  function pad(): Gamepad | null {
    let pads: readonly (Gamepad | null)[] = [];
    try {
      pads = navigator.getGamepads?.() ?? [];
    } catch {
      return null;
    }
    for (const candidate of pads) if (candidate && candidate.connected) return candidate;
    return null;
  }

  return {
    read() {
      const gamepad = pad();
      const button = (index: number): number => gamepad?.buttons[index]?.value ?? 0;
      padLookBack = gamepad !== null && button(INPUT.lookBackPadButton) > INPUT.buttonThreshold;
      if (gamepad) {
        for (const [index, code] of PAD_KEYS) {
          const isDown = button(index) > INPUT.buttonThreshold;
          if (isDown && !padHeld.has(index)) pressed.add(code);
          if (isDown) padHeld.add(index);
          else padHeld.delete(index);
        }
      } else {
        padHeld.clear();
      }
      return {
        throttle: Math.max(down('KeyW', 'ArrowUp') ? 1 : 0, button(INPUT.throttleButton)),
        brake: Math.max(down('KeyS', 'ArrowDown') ? 1 : 0, button(INPUT.brakeButton)),
        steer: heldSteer(held) || stickSteer(gamepad?.axes[0] ?? 0),
        handbrake: down('Space') || button(INPUT.handbrakeButton) > INPUT.buttonThreshold,
        boost: down('ShiftLeft', 'ShiftRight') || button(INPUT.boostButtonPrimary) > INPUT.buttonThreshold || button(INPUT.boostButtonSecondary) > INPUT.buttonThreshold,
      };
    },
    menu() {
      const gamepad = pad(), stick = gamepad?.axes[0] ?? 0, on = (index: number): boolean => (gamepad?.buttons[index]?.value ?? 0) > INPUT.buttonThreshold;
      return { across: on(INPUT.menuRightButton) || stick > INPUT.menuStick ? 1 : on(INPUT.menuLeftButton) || stick < -INPUT.menuStick ? -1 : 0, press: on(INPUT.handbrakeButton) };
    },
    look() {
      const turned = { pixelsX: lookX, pixelsY: lookY, back: lookBack || padLookBack, backKey: held.has(INPUT.lookBackKey) };
      lookX = 0;
      lookY = 0;
      return turned;
    },
    consume(code) {
      return pressed.delete(code);
    },
    discard() {
      pressed.clear();
    },
    hold(code) {
      if (!held.has(code)) pressed.add(code);
      held.add(code);
    },
    release(code) {
      held.delete(code);
    },
    tap(code) {
      pressed.add(code);
    },
  };
}
