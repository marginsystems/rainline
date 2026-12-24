type Listener = (event: FakeEvent) => void;

export interface FakeEvent {
  readonly type: string;
  readonly target: FakeElement;
  readonly key: string;
  readonly repeat: boolean;
  stopped: boolean;
  prevented: boolean;
  preventDefault(): void;
  stopPropagation(): void;
}

export class FakeElement {
  readonly children: FakeElement[] = [];
  readonly dataset: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  readonly classes = new Set<string>();
  readonly styles = new Map<string, string>();
  readonly style = { setProperty: (name: string, value: string): void => { this.styles.set(name, value); } };
  readonly classList = {
    add: (name: string): void => { this.classes.add(name); },
    remove: (name: string): void => { this.classes.delete(name); },
    contains: (name: string): boolean => this.classes.has(name),
    toggle: (name: string, on = !this.classes.has(name)): boolean => {
      if (on) this.classes.add(name);
      else this.classes.delete(name);
      return on;
    },
  };
  readonly offsetWidth = 10;
  readonly tag: string;
  parent: FakeElement | null = null;
  focused = false;
  inert = false;
  hidden = false;
  disabled = false;
  tabIndex = 0;
  private own = '';
  private readonly listeners = new Map<string, Listener[]>();

  constructor(tag: string) {
    this.tag = tag;
  }

  get className(): string { return [...this.classes].join(' '); }
  set className(names: string) {
    this.classes.clear();
    for (const name of names.split(' ').filter(Boolean)) this.classes.add(name);
  }
  get textContent(): string { return this.own + this.children.map((child) => child.textContent).join(''); }
  set textContent(text: string) {
    this.children.length = 0;
    this.own = text;
  }

  append(...nodes: (FakeElement | string)[]): void {
    for (const node of nodes) {
      const child = typeof node === 'string' ? new FakeElement('#text') : node;
      if (typeof node === 'string') child.textContent = node;
      child.parent = this;
      this.children.push(child);
    }
  }
  replaceChildren(...nodes: (FakeElement | string)[]): void {
    this.children.length = 0;
    this.own = '';
    this.append(...nodes);
  }
  remove(): void {
    const siblings = this.parent?.children;
    if (siblings) siblings.splice(siblings.indexOf(this), 1);
    this.parent = null;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
    if (name === 'class') this.className = value;
  }
  getAttribute(name: string): string | null { return this.attributes.get(name) ?? null; }
  removeAttribute(name: string): void { this.attributes.delete(name); }
  addEventListener(type: string, listener: Listener): void { this.listeners.set(type, [...this.listeners.get(type) ?? [], listener]); }
  focus(): void { this.focused = true; }
  blur(): void { this.focused = false; }

  fire(type: string, key = '', target: FakeElement = this, repeat = false): FakeEvent {
    const event: FakeEvent = {
      type, key, target, repeat, stopped: false, prevented: false,
      preventDefault() { event.prevented = true; },
      stopPropagation() { event.stopped = true; },
    };
    for (const listener of this.listeners.get(type) ?? []) listener(event);
    if (!event.stopped) this.parent?.bubble(type, event);
    return event;
  }
  private bubble(type: string, event: FakeEvent): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
    if (!event.stopped) this.parent?.bubble(type, event);
  }
  all(test: (element: FakeElement) => boolean): FakeElement[] {
    return this.children.flatMap((child) => [...test(child) ? [child] : [], ...child.all(test)]);
  }
  byClass(name: string): FakeElement[] { return this.all((element) => element.classes.has(name)); }
}

export function withFakeDom(run: () => void): void {
  const before = ['document', 'window'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
  const document = { createElement: (tag: string) => new FakeElement(tag), createElementNS: (_space: string, tag: string) => new FakeElement(tag), addEventListener: () => undefined };
  const window = { setTimeout: () => 0, clearTimeout: () => undefined, location: { search: '' }, addEventListener: () => undefined };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: window });
  try {
    run();
  } finally {
    for (const [name, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
}

export const fake = (element: unknown): FakeElement => {
  if (!(element instanceof FakeElement)) throw new Error('not a fake element');
  return element;
};
