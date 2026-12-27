import { expect } from '@open-wc/testing';
import { hasRenderedLayoutBox, RenderedStateController } from './rendered-state.js';

function createRenderedHost(): { wrapper: HTMLDivElement; host: HTMLDivElement } {
  const wrapper = document.createElement('div');
  wrapper.dataset['renderedStateTest'] = '';
  const host = document.createElement('div');
  host.style.display = 'block';
  host.style.inlineSize = '10px';
  host.style.blockSize = '10px';
  wrapper.append(host);
  document.body.append(wrapper);
  return { wrapper, host };
}

async function waitForState(states: boolean[], expectedLength: number): Promise<void> {
  const started = performance.now();
  while (states.length < expectedLength) {
    if (performance.now() - started > 2000) {
      throw new Error(`Timed out waiting for ${expectedLength} rendered-state observations; received ${states}`);
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
}

afterEach(() => {
  document.querySelectorAll('[data-rendered-state-test]').forEach((element) => element.remove());
});

it('reports whether the host generates a layout box, including through a hidden ancestor', () => {
  const { wrapper, host } = createRenderedHost();
  expect(hasRenderedLayoutBox(host)).to.be.true;

  wrapper.style.display = 'none';
  expect(hasRenderedLayoutBox(host)).to.be.false;

  wrapper.style.display = '';
  host.style.display = 'none';
  expect(hasRenderedLayoutBox(host)).to.be.false;

  host.style.display = 'block';
  host.remove();
  expect(hasRenderedLayoutBox(host)).to.be.false;
});

it('reads the current target synchronously before observation starts', () => {
  const { host } = createRenderedHost();
  const direct = new RenderedStateController(host, () => undefined);
  expect(direct.rendered).to.equal(true);

  const missing = new RenderedStateController(host, () => null, () => undefined);
  expect(missing.rendered).to.equal(false);
});

it('reports initial, hidden, and restored rendered states exactly once per transition', async () => {
  const { wrapper, host } = createRenderedHost();
  const states: boolean[] = [];
  const controller = new RenderedStateController(host, (rendered) => states.push(rendered));
  controller.start();

  expect(states).to.deep.equal([true]);
  wrapper.style.display = 'none';
  await waitForState(states, 2);
  expect(states).to.deep.equal([true, false]);

  wrapper.style.display = '';
  await waitForState(states, 3);
  expect(states).to.deep.equal([true, false, true]);

  controller.stop();
});

it('tracks disconnect and reconnect without replacing the controller', async () => {
  const { wrapper, host } = createRenderedHost();
  const states: boolean[] = [];
  const controller = new RenderedStateController(host, (rendered) => states.push(rendered));
  controller.start();

  host.remove();
  await waitForState(states, 2);
  expect(states).to.deep.equal([true, false]);

  wrapper.append(host);
  await waitForState(states, 3);
  expect(states).to.deep.equal([true, false, true]);

  controller.stop();
});

it('falls back to animation-frame checks when observer constructors are unavailable', async () => {
  const resizeDescriptor = Object.getOwnPropertyDescriptor(window, 'ResizeObserver');
  const mutationDescriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
  Object.defineProperty(window, 'ResizeObserver', { configurable: true, writable: true, value: undefined });
  Object.defineProperty(window, 'MutationObserver', { configurable: true, writable: true, value: undefined });

  const { wrapper, host } = createRenderedHost();
  const states: boolean[] = [];
  const controller = new RenderedStateController(host, (rendered) => states.push(rendered));
  try {
    controller.start();
    expect(states).to.deep.equal([true]);

    wrapper.style.display = 'none';
    await waitForState(states, 2);
    wrapper.style.display = '';
    await waitForState(states, 3);

    expect(states).to.deep.equal([true, false, true]);
  } finally {
    controller.stop();
    if (resizeDescriptor) Object.defineProperty(window, 'ResizeObserver', resizeDescriptor);
    else delete (window as unknown as { ResizeObserver?: unknown }).ResizeObserver;
    if (mutationDescriptor) Object.defineProperty(window, 'MutationObserver', mutationDescriptor);
    else delete (window as unknown as { MutationObserver?: unknown }).MutationObserver;
  }
});

it('stops observing and can be restarted with a fresh current-state report', async () => {
  const { wrapper, host } = createRenderedHost();
  const states: boolean[] = [];
  const controller = new RenderedStateController(host, (rendered) => states.push(rendered));
  controller.start();
  controller.stop();

  wrapper.style.display = 'none';
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(states).to.deep.equal([true]);

  controller.start();
  expect(states).to.deep.equal([true, false]);
  controller.stop();
});

it('shares one document mutation observer across active controllers', () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
  const NativeMutationObserver = window.MutationObserver;
  let constructions = 0;
  class CountingMutationObserver implements MutationObserver {
    private readonly inner: MutationObserver;

    constructor(callback: MutationCallback) {
      constructions += 1;
      this.inner = new NativeMutationObserver(callback);
    }

    disconnect(): void {
      this.inner.disconnect();
    }

    observe(target: Node, options?: MutationObserverInit): void {
      this.inner.observe(target, options);
    }

    takeRecords(): MutationRecord[] {
      return this.inner.takeRecords();
    }
  }
  Object.defineProperty(window, 'MutationObserver', {
    configurable: true,
    writable: true,
    value: CountingMutationObserver,
  });

  const controllers: RenderedStateController[] = [];
  try {
    for (let index = 0; index < 5; index += 1) {
      const { host } = createRenderedHost();
      const controller = new RenderedStateController(host, () => undefined);
      controllers.push(controller);
      controller.start();
    }
    expect(constructions).to.equal(1);
  } finally {
    controllers.forEach((controller) => controller.stop());
    if (descriptor) Object.defineProperty(window, 'MutationObserver', descriptor);
  }
});

it('does not read layout for unrelated document mutations', async () => {
  const controllers: RenderedStateController[] = [];
  let layoutReads = 0;
  try {
    for (let index = 0; index < 5; index += 1) {
      const { host } = createRenderedHost();
      for (const name of ['getClientRects', 'checkVisibility'] as const) {
        const native = host[name].bind(host) as () => unknown;
        Object.defineProperty(host, name, {
          configurable: true,
          value: () => {
            layoutReads += 1;
            return native();
          },
        });
      }
      const controller = new RenderedStateController(host, () => undefined);
      controllers.push(controller);
      controller.start();
    }
    layoutReads = 0;

    const unrelated = document.createTextNode('0');
    document.body.append(unrelated);
    for (let index = 1; index <= 10; index += 1) {
      unrelated.data = String(index);
      await new Promise<void>((resolve) => queueMicrotask(resolve));
    }
    await new Promise<void>((resolve) => queueMicrotask(resolve));

    expect(layoutReads).to.equal(0);
    unrelated.remove();
  } finally {
    controllers.forEach((controller) => controller.stop());
  }
});

it('observes hidden-state changes on composed ancestors inside a shadow root', async () => {
  const outer = document.createElement('section');
  outer.dataset['renderedStateTest'] = '';
  const shadow = outer.attachShadow({ mode: 'open' });
  const wrapper = document.createElement('div');
  const host = document.createElement('div');
  host.style.inlineSize = '10px';
  host.style.blockSize = '10px';
  wrapper.append(host);
  shadow.append(wrapper);
  document.body.append(outer);
  const states: boolean[] = [];
  const controller = new RenderedStateController(host, (rendered) => states.push(rendered));

  try {
    controller.start();
    wrapper.hidden = true;
    await waitForState(states, 2);
    wrapper.hidden = false;
    await waitForState(states, 3);
    expect(states).to.deep.equal([true, false, true]);
  } finally {
    controller.stop();
  }
});

it('observes native dialog visibility in a shadow root before the next rendering opportunity', async () => {
  const { host } = createRenderedHost();
  const root = host.attachShadow({ mode: 'open' });
  const dialog = document.createElement('dialog');
  const panel = document.createElement('div');
  panel.textContent = 'Modal content';
  dialog.append(panel);
  root.append(dialog);
  const states: boolean[] = [];
  const controller = new RenderedStateController(host, panel, (rendered) => states.push(rendered));
  try {
    controller.start();
    expect(states).to.deep.equal([false]);

    dialog.showModal();
    await Promise.resolve();
    expect(states, 'opening registers the rendered panel at the mutation checkpoint').to.deep.equal([false, true]);

    dialog.close();
    await Promise.resolve();
    expect(states, 'closing suspends the hidden panel at the mutation checkpoint').to.deep.equal([false, true, false]);

    dialog.showModal();
    await Promise.resolve();
    expect(states, 'reopening restores the panel before another input task').to.deep.equal([false, true, false, true]);
  } finally {
    controller.stop();
    dialog.close();
  }
});

it('treats repeated start() and stop() calls, and stop() before start(), as no-ops', async () => {
  const { wrapper, host } = createRenderedHost();
  const states: boolean[] = [];
  const controller = new RenderedStateController(host, (rendered) => states.push(rendered));
  controller.stop();
  expect(states).to.deep.equal([]);
  controller.start();
  controller.start();
  expect(states).to.deep.equal([true]);
  controller.stop();
  controller.stop();
  wrapper.style.display = 'none';
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  expect(states, 'A stopped controller reports nothing').to.deep.equal([true]);
  controller.start();
  expect(states).to.deep.equal([true, false]);
  controller.stop();
});

it('still notifies a subscriber whose mutation was queued when another subscriber joined', async () => {
  const { host } = createRenderedHost();
  const states: boolean[] = [];
  const first = new RenderedStateController(host, (rendered) => states.push(rendered));
  const shell = document.createElement('div');
  shell.dataset['renderedStateTest'] = '';
  const joining = document.createElement('div');
  shell.attachShadow({ mode: 'open' }).append(joining);
  document.body.append(shell);
  const second = new RenderedStateController(joining, () => undefined);
  try {
    first.start();
    await waitForState(states, 1);
    host.style.display = 'none';
    second.start();
    // The mutation path reports within the current turn's microtasks, before any resize
    // observation can be delivered at the next rendering opportunity.
    for (let turn = 0; turn < 3; turn++) await Promise.resolve();
    expect(states).to.deep.equal([true, false]);
  } finally {
    first.stop();
    second.stop();
  }
});

it('refreshes cached composed ancestors when a slotted host moves to another slot', async () => {
  const outer = document.createElement('section');
  outer.dataset['renderedStateTest'] = '';
  const shadow = outer.attachShadow({ mode: 'open' });
  const visibleGroup = document.createElement('div');
  const slotA = document.createElement('slot');
  slotA.name = 'a';
  visibleGroup.append(slotA);
  const hiddenGroup = document.createElement('div');
  hiddenGroup.hidden = true;
  const slotB = document.createElement('slot');
  slotB.name = 'b';
  hiddenGroup.append(slotB);
  shadow.append(visibleGroup, hiddenGroup);
  const host = document.createElement('div');
  host.slot = 'a';
  host.style.inlineSize = '10px';
  host.style.blockSize = '10px';
  outer.append(host);
  document.body.append(outer);

  const states: boolean[] = [];
  const controller = new RenderedStateController(host, (rendered) => states.push(rendered));
  try {
    controller.start();
    expect(states).to.deep.equal([true]);
    // Move host to hidden slot via `slot` attribute mutation (marking ancestors dirty).
    host.slot = 'b';
    await waitForState(states, 2);
    expect(states).to.deep.equal([true, false]);
    // Unhide the new slot's wrapper — observed only because ancestors were refreshed.
    hiddenGroup.hidden = false;
    await waitForState(states, 3);
    expect(states).to.deep.equal([true, false, true]);
  } finally {
    controller.stop();
  }
});

it('cancels a pending animation frame on the old window and reschedules on the new document window on adoption', async () => {
  const { host } = createRenderedHost();
  const iframe = document.createElement('iframe');
  iframe.dataset['renderedStateTest'] = '';
  document.body.append(iframe);
  const iframeDoc = iframe.contentDocument!;
  const iframeWin = iframe.contentWindow!;

  const mainScheduled: number[] = [];
  const mainCancelled: number[] = [];
  const origMainRaf = window.requestAnimationFrame.bind(window);
  const origMainCancel = window.cancelAnimationFrame.bind(window);
  const origIframeRaf = iframeWin.requestAnimationFrame.bind(iframeWin);
  let iframeRafCalls = 0;

  window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    const id = origMainRaf(cb);
    mainScheduled.push(id);
    return id;
  }) as typeof window.requestAnimationFrame;
  window.cancelAnimationFrame = ((id: number) => {
    mainCancelled.push(id);
    origMainCancel(id);
  }) as typeof window.cancelAnimationFrame;
  iframeWin.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    iframeRafCalls += 1;
    return origIframeRaf(cb);
  }) as typeof iframeWin.requestAnimationFrame;

  const controller = new RenderedStateController(host, () => null, () => undefined);
  try {
    controller.start();
    expect(mainScheduled.length).to.equal(1);
    const firstMainFrame = mainScheduled[0]!;

    iframeDoc.body.append(iframeDoc.adoptNode(host));
    controller.check();

    expect(mainCancelled).to.include(firstMainFrame);
    expect(iframeRafCalls).to.equal(1);
  } finally {
    controller.stop();
    window.requestAnimationFrame = origMainRaf;
    window.cancelAnimationFrame = origMainCancel;
    iframeWin.requestAnimationFrame = origIframeRaf;
    iframe.remove();
  }
});

it('does not clobber frame polling scheduled by a reentrant check() inside onChange()', async () => {
  const { host } = createRenderedHost();
  let currentTarget: HTMLElement | null = host;
  const states: boolean[] = [];
  let switchedToLazy = false;

  const controller = new RenderedStateController(
    host,
    () => currentTarget,
    (rendered) => {
      states.push(rendered);
      if (rendered && !switchedToLazy) {
        switchedToLazy = true;
        currentTarget = null;
        controller.check();
      }
    },
  );
  try {
    controller.start();
    expect(states).to.deep.equal([true, false]);

    // Later the lazy target reappears without any DOM mutation on host: only a surviving RAF poll
    // from the inner check() can detect it.
    const lateTarget = document.createElement('div');
    lateTarget.dataset['renderedStateTest'] = '';
    lateTarget.style.inlineSize = '10px';
    lateTarget.style.blockSize = '10px';
    document.body.append(lateTarget);
    currentTarget = lateTarget;

    await waitForState(states, 3);
    expect(states).to.deep.equal([true, false, true]);
  } finally {
    controller.stop();
  }
});

it('skips a sibling subscription stopped during the same mutation batch', async () => {
  const { wrapper, host } = createRenderedHost();
  const secondHost = document.createElement('div');
  secondHost.style.inlineSize = '10px';
  secondHost.style.blockSize = '10px';
  wrapper.append(secondHost);

  const firstStates: boolean[] = [];
  const secondStates: boolean[] = [];
  const second = new RenderedStateController(secondHost, (rendered) => secondStates.push(rendered));
  const first = new RenderedStateController(host, (rendered) => {
    firstStates.push(rendered);
    if (!rendered) second.stop();
  });

  try {
    first.start();
    second.start();
    expect(firstStates).to.deep.equal([true]);
    expect(secondStates).to.deep.equal([true]);

    wrapper.style.display = 'none';
    await waitForState(firstStates, 2);
    // Flush microtasks/frames to ensure second never fires late.
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    expect(firstStates).to.deep.equal([true, false]);
    expect(secondStates, 'a stopped sibling subscription is never notified').to.deep.equal([true]);
  } finally {
    first.stop();
    second.stop();
  }
});

/** Counts how often a controller resolves its target, which it does once per reading. */
function countingController(host: HTMLElement): { controller: RenderedStateController; states: boolean[]; readings: () => number } {
  const states: boolean[] = [];
  let count = 0;
  const controller = new RenderedStateController(host, () => { count += 1; return host; }, (rendered) => states.push(rendered));
  return { controller, states, readings: () => { const read = count; count = 0; return read; } };
}

const turns = async (): Promise<void> => {
  for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
};

it('needs no client rects for a visible box and still confirms a negative answer with them', () => {
  const { host } = createRenderedHost();
  let rects = 0;
  const native = host.getClientRects.bind(host);
  Object.defineProperty(host, 'getClientRects', { configurable: true, value: () => { rects += 1; return native(); } });
  Object.defineProperty(host, 'checkVisibility', { configurable: true, writable: true, value: () => true });
  expect([hasRenderedLayoutBox(host), rects]).to.deep.equal([true, 0]);
  host.checkVisibility = () => false;
  expect([hasRenderedLayoutBox(host), rects], 'a skipped box is still a box').to.deep.equal([true, 1]);
  (host as { checkVisibility?: unknown }).checkVisibility = undefined;
  expect([hasRenderedLayoutBox(host), rects]).to.deep.equal([true, 2]);
});

it('does not read again for changes a synchronous check already covered', async () => {
  const { wrapper, host } = createRenderedHost();
  const { controller, states, readings } = countingController(host);
  try {
    controller.start();
    await turns();
    readings();

    host.style.zIndex = '5';
    wrapper.className = 'moved';
    expect(controller.check()).to.equal(true);
    await turns();
    expect(readings(), 'only the check itself').to.equal(1);

    controller.check();
    wrapper.style.display = 'none';
    await turns();
    expect(readings(), 'a change after the check is read').to.equal(2);
    expect(states).to.deep.equal([true, false]);

    // The check covers a hide and the later show it follows, without reporting a state nobody saw.
    wrapper.style.display = '';
    expect(controller.check()).to.equal(true);
    await turns();
    expect(states).to.deep.equal([true, false, true]);
  } finally {
    controller.stop();
  }
});

it('delivers records taken by several checks to another subscriber once', async () => {
  const { wrapper, host } = createRenderedHost();
  const other = document.createElement('div');
  other.style.blockSize = '10px';
  wrapper.append(other);
  const first = countingController(host);
  const second = countingController(other);
  try {
    first.controller.start();
    second.controller.start();
    await turns();
    second.readings();

    wrapper.style.zIndex = '1';
    first.controller.check();
    wrapper.style.zIndex = '2';
    first.controller.check();
    wrapper.style.display = 'none';
    first.controller.check();
    await turns();
    expect(second.readings()).to.equal(1);
    expect(second.states).to.deep.equal([true, false]);
    expect(first.states).to.deep.equal([true, false]);
  } finally {
    first.controller.stop();
    second.controller.stop();
  }
});

it('reuses its document mutation hub across same-turn stop/start churn and disposes once idle', async () => {
  const { host } = createRenderedHost();
  const NativeMutationObserver = window.MutationObserver;
  let constructed = 0;
  let disconnected = 0;
  class CountingMutationObserver extends NativeMutationObserver {
    constructor(callback: MutationCallback) {
      super(callback);
      constructed += 1;
    }
    override disconnect(): void {
      disconnected += 1;
      super.disconnect();
    }
  }
  window.MutationObserver = CountingMutationObserver;
  const controller = new RenderedStateController(host, () => undefined);
  try {
    controller.start();
    const afterFirst = constructed;
    for (let cycle = 0; cycle < 5; cycle += 1) {
      controller.stop();
      controller.start();
    }
    expect(constructed, 'same-turn restart reuses the document hub').to.equal(afterFirst);

    controller.stop();
    // wait-reason: wait for the hub idle macrotask timer to release its MutationObserver
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(disconnected).to.be.greaterThan(0);
  } finally {
    controller.stop();
    window.MutationObserver = NativeMutationObserver;
  }
});

it('keeps nothing of a document that its host left while it was stopped', async () => {
  const { wrapper, host } = createRenderedHost();
  const frame = document.createElement('iframe');
  wrapper.append(frame);
  const doc = frame.contentDocument!;
  doc.body.append(host);
  const controller = new RenderedStateController(host, () => undefined);
  controller.start();
  expect(controller.rendered).to.equal(true);
  controller.stop();
  wrapper.append(host);

  // Everything the stopped controller can reach through its own fields, without entering the page.
  const seen = new Set<unknown>();
  const visit = (value: unknown): void => {
    if (typeof value !== 'object' || value === null || seen.has(value)) return;
    seen.add(value);
    if (value instanceof Node) return;
    for (const key of Object.keys(value)) visit((value as Record<string, unknown>)[key]);
  };
  visit(controller);
  expect(seen.has(doc), 'the former document').to.equal(false);
  const FrameObserver = (frame.contentWindow as unknown as typeof globalThis).ResizeObserver;
  expect([...seen].some((value) => value instanceof FrameObserver), 'an observer of the former document').to.equal(false);

  const states: boolean[] = [];
  const again = new RenderedStateController(host, (rendered) => states.push(rendered));
  again.start();
  again.stop();
  expect(states).to.deep.equal([true]);
});
