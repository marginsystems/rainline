import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSwapText } from './swap-text.ts';

interface StubSpan {
  className: string;
  textContent: string | null;
  readonly children: StubSpan[];
  readonly classes: Set<string>;
  readonly classList: {
    add(name: string): void;
    remove(name: string): void;
    contains(name: string): boolean;
  };
  readonly offsetWidth: number;
  parent: StubSpan | null;
  append(...nodes: StubSpan[]): void;
  remove(): void;
}

function makeStubSpan(): StubSpan {
  const classes = new Set<string>();
  const children: StubSpan[] = [];
  const node: StubSpan = {
    className: '',
    textContent: '',
    children,
    classes,
    classList: {
      add(name: string) { classes.add(name); },
      remove(name: string) { classes.delete(name); },
      contains(name: string) { return classes.has(name); },
    },
    offsetWidth: 10,
    parent: null,
    append(...nodes: StubSpan[]) {
      for (const child of nodes) {
        child.parent = node;
        children.push(child);
      }
    },
    remove() {
      if (!node.parent) return;
      const index = node.parent.children.indexOf(node);
      if (index >= 0) node.parent.children.splice(index, 1);
      node.parent = null;
    },
  };
  return node;
}

function withStubPage(run: (scheduled: Map<number, () => void>) => void): void {
  const scheduled = new Map<number, () => void>();
  let nextId = 1;
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => makeStubSpan() },
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      setTimeout(fn: () => void) {
        const id = nextId++;
        scheduled.set(id, fn);
        return id;
      },
      clearTimeout(id: number) {
        scheduled.delete(id);
      },
    },
  });
  try {
    run(scheduled);
  } finally {
    Object.defineProperty(globalThis, 'document', { configurable: true, value: originalDocument });
    Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow });
  }
}

test('rapid createSwapText updates prune stale leaving spans instead of stacking them', () => {
  withStubPage((scheduled) => {
    const swap = createSwapText('toast', 'Initial');
    const root = swap.element as unknown as StubSpan;
    assert.equal(root.children.length, 1);

    swap.set('Camera Chase');
    assert.equal(root.children.length, 2);

    swap.set('Camera Hood');
    assert.equal(root.children.length, 2);
    assert.equal(root.children[0]?.textContent, 'Camera Chase');
    assert.equal(root.children[0]?.classList.contains('after'), true);
    assert.equal(root.children[1]?.textContent, 'Camera Hood');

    swap.set('Rain');
    assert.equal(root.children.length, 2);
    assert.equal(root.children[0]?.textContent, 'Camera Hood');
    assert.equal(root.children[1]?.textContent, 'Rain');
    assert.equal(scheduled.size, 1);

    for (const flush of [...scheduled.values()]) flush();
    assert.equal(root.children.length, 1);
    assert.equal(root.children[0]?.textContent, 'Rain');
  });
});

test('a text that is still fading out goes on fading when the next one follows an empty one', () => {
  withStubPage((scheduled) => {
    const swap = createSwapText('countdown'), root = swap.element as unknown as StubSpan;
    swap.set('3');
    assert.deepEqual(root.children.map((child) => child.textContent), ['3']);

    swap.set('');
    swap.set('2');
    assert.deepEqual(root.children.map((child) => [child.textContent, child.classList.contains('after')]), [['3', true], ['2', false]]);
    assert.equal(scheduled.size, 1);

    for (const flush of [...scheduled.values()]) flush();
    assert.deepEqual(root.children.map((child) => child.textContent), ['2']);
  });
});
