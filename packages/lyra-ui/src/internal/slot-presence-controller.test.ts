import { aTimeout, expect, fixtureCleanup, oneEvent, waitUntil } from '@open-wc/testing';
import { html, type ReactiveController, type TemplateResult } from 'lit';
import { LyraElement, SEED_FIRST_RENDER_STATE } from './lyra-element.js';
import { defineElement, tag } from './prefix.js';
import { SlotPresenceController } from './slot-presence-controller.js';

class SlotPresenceFixture extends LyraElement {
  readonly slots = new SlotPresenceController(this);

  override render(): TemplateResult {
    return html`
      <slot></slot>
      <slot name="label"></slot>
      <slot name="hint"><span>fallback is not consumer content</span></slot>
    `;
  }
}

const fixtureTag = tag('slot-presence-fixture');
defineElement('slot-presence-fixture', SlotPresenceFixture);

function createHost(...children: Node[]): SlotPresenceFixture {
  const host = document.createElement(fixtureTag) as SlotPresenceFixture;
  host.append(...children);
  document.body.append(host);
  return host;
}

afterEach(() => fixtureCleanup());

describe('SlotPresenceController', () => {
  it('seeds named and default light DOM synchronously before the first render', () => {
    const label = document.createElement('span');
    label.slot = 'label';
    const host = createHost(document.createTextNode('default text'), label);

    expect(host.slots.has()).to.equal(true);
    expect(host.slots.has('label')).to.equal(true);
    expect(host.slots.has('hint')).to.equal(false);
  });

  it('uses hasRealContent semantics and never counts slot fallback as consumer content', async () => {
    const host = createHost(document.createTextNode('  \n\t  '));
    await host.updateComplete;

    expect(host.slots.has()).to.equal(false);
    expect(host.slots.has('hint')).to.equal(false);

    const text = document.createTextNode('meaningful');
    const defaultSlot = host.renderRoot.querySelector('slot:not([name])') as HTMLSlotElement;
    const changed = oneEvent(defaultSlot, 'slotchange');
    host.append(text);
    await changed;
    await host.updateComplete;
    expect(host.slots.has()).to.equal(true);

    const changedAgain = oneEvent(defaultSlot, 'slotchange');
    text.remove();
    await changedAgain;
    await host.updateComplete;
    expect(host.slots.has()).to.equal(false);
  });

  it('updates named presence after dynamic assignment and removal', async () => {
    const host = createHost();
    await host.updateComplete;
    const labelSlot = host.renderRoot.querySelector('slot[name="label"]') as HTMLSlotElement;
    const label = document.createElement('span');
    label.slot = 'label';

    const added = oneEvent(labelSlot, 'slotchange');
    host.append(label);
    await added;
    await host.updateComplete;
    expect(host.slots.has('label')).to.equal(true);

    const removed = oneEvent(labelSlot, 'slotchange');
    label.remove();
    await removed;
    await host.updateComplete;
    expect(host.slots.has('label')).to.equal(false);
  });

  it('publishes one complete snapshot when slot names change between connections', () => {
    const snapshots: string[][] = [];
    const child = document.createElement('span');
    const host = Object.assign(document.createElement('div'), {
      addController(): void {},
      removeController(): void {},
      requestUpdate(): void {
        snapshots.push(['label', 'hint'].filter(name => slots.hasResolved(name)));
      },
      updateComplete: Promise.resolve(true),
    });
    const slots = new SlotPresenceController(host);
    const reconnect = (): void => {
      slots.hostConnected();
      slots.hostDisconnected();
    };
    host.append(child);
    for (let i = 0; i < 100; i++) {
      child.slot = `item-${i}`;
      reconnect();
    }
    expect(snapshots.length).to.equal(100);
    snapshots.length = 0;
    child.slot = 'label';
    reconnect();
    expect(slots.hasResolved('item-99')).to.equal(false);
    reconnect();
    const hint = document.createElement('span');
    hint.slot = 'hint';
    host.append(hint);
    reconnect();
    host.replaceChildren();
    reconnect();
    expect(snapshots).to.deep.equal([['label'], ['label', 'hint'], []]);
  });

  it('tells textless content apart and re-renders when an icon is swapped for text', async () => {
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('slot', 'label');
    const host = createHost(icon);
    await host.updateComplete;
    expect(host.slots.has('label')).to.equal(true);
    expect(host.slots.textless('label')).to.equal(true);
    expect(host.slots.textless('hint'), 'an empty slot carries no text').to.equal(true);

    const labelSlot = host.renderRoot.querySelector('slot[name="label"]') as HTMLSlotElement;
    const text = document.createElement('span');
    text.slot = 'label';
    text.textContent = 'kWh';
    const swapped = oneEvent(labelSlot, 'slotchange');
    icon.replaceWith(text);
    await swapped;
    let rendered = false;
    host.addController({ hostUpdated: () => { rendered = true; } } as ReactiveController);
    await host.updateComplete;
    await new Promise((resolve) => setTimeout(resolve));
    expect(host.slots.has('label')).to.equal(true);
    expect(host.slots.textless('label')).to.equal(false);
    expect(rendered, 'presence stayed true, but the content kind changed, so the host re-rendered').to.equal(true);
  });

  it('installs one delegated listener, removes it on disconnect, and reconnects cleanly', async () => {
    const originalAdd = ShadowRoot.prototype.addEventListener;
    const originalRemove = ShadowRoot.prototype.removeEventListener;
    let additions = 0;
    let removals = 0;
    ShadowRoot.prototype.addEventListener = function (
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ): void {
      if (type === 'slotchange') additions += 1;
      if (listener !== null) originalAdd.call(this, type, listener, options);
    };
    ShadowRoot.prototype.removeEventListener = function (
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | EventListenerOptions,
    ): void {
      if (type === 'slotchange') removals += 1;
      if (listener !== null) originalRemove.call(this, type, listener, options);
    };

    try {
      const host = createHost();
      await host.updateComplete;
      host.requestUpdate();
      await host.updateComplete;
      expect(additions).to.equal(1);

      host.remove();
      expect(removals).to.equal(1);

      document.body.append(host);
      await host.updateComplete;
      expect(additions).to.equal(2);
      host.remove();
      expect(removals).to.equal(2);
    } finally {
      ShadowRoot.prototype.addEventListener = originalAdd;
      ShadowRoot.prototype.removeEventListener = originalRemove;
    }
  });

  it('is inert when constructed by an SSR host without DOM surfaces', () => {
    let registered: ReactiveController | undefined;
    const host = {
      addController(controller: ReactiveController) {
        registered = controller;
      },
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    };
    const slots = new SlotPresenceController(host as never);

    expect(slots.has()).to.equal(false);
    expect(() => registered?.hostConnected?.()).to.not.throw();
    expect(() => registered?.hostUpdated?.()).to.not.throw();
    expect(() => registered?.hostDisconnected?.()).to.not.throw();
  });

  it('defers browser light-DOM presence until after a hydration first render', () => {
    let registered: ReactiveController | undefined;
    const deferredSeeds: Array<() => void> = [];
    let updates = 0;
    const child = document.createElement('span');
    child.slot = 'label';
    const host = Object.assign(document.createElement('div'), {
      hasUpdated: false,
      addController(controller: ReactiveController): void {
        registered = controller;
      },
      removeController(): void {},
      requestUpdate(): void {
        updates += 1;
      },
      updateComplete: Promise.resolve(true),
      [SEED_FIRST_RENDER_STATE](seed: () => void): void {
        deferredSeeds.push(seed);
      },
    });
    host.append(child);

    const slots = new SlotPresenceController(host);
    registered?.hostConnected?.();
    registered?.hostUpdate?.();

    expect(slots.has('label')).to.equal(false);
    expect(updates).to.equal(0);

    for (const seed of deferredSeeds) seed();
    expect(slots.has('label')).to.equal(true);
    expect(updates).to.equal(1);
    registered?.hostDisconnected?.();
  });

  it('reconciles rendered slots after hostUpdated without clearing an unseen conditional slot', async () => {
    let registered: ReactiveController | undefined;
    let updates = 0;
    const host = Object.assign(document.createElement('div'), {
      hasUpdated: false,
      addController(controller: ReactiveController): void {
        registered = controller;
      },
      removeController(): void {},
      requestUpdate(): void {
        updates += 1;
      },
      updateComplete: Promise.resolve(true),
    });

    const emptyForwardingSlot = document.createElement('slot');
    emptyForwardingSlot.slot = 'label';
    const conditionalContent = document.createElement('span');
    conditionalContent.slot = 'conditional';
    host.append(emptyForwardingSlot, conditionalContent);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<slot name="label"></slot>';
    Object.defineProperty(host, 'renderRoot', { value: root });
    document.body.append(host);

    const slots = new SlotPresenceController(host);
    try {
      registered?.hostConnected?.();
      expect(slots.has('label'), 'the pre-render light-DOM seed is progressive').to.equal(true);
      expect(slots.has('conditional')).to.equal(true);
      updates = 0;
      host.hasUpdated = true;

      registered?.hostUpdated?.();
      expect(updates, 'hostUpdated must not request a new update from the completed cycle').to.equal(0);
      expect(slots.has('label'), 'reconciliation is deferred past hostUpdated').to.equal(true);

      await Promise.resolve();
      expect(slots.has('label'), 'the rendered forwarding slot is authoritative once assigned').to.equal(false);
      expect(
        slots.has('conditional'),
        'a temporarily absent internal slot retains its real light-DOM content',
      ).to.equal(true);
      expect(updates, 'the deferred correction requests exactly one follow-up update').to.equal(1);

      conditionalContent.remove();
      updates = 0;
      registered?.hostUpdated?.();
      await Promise.resolve();
      expect(slots.has('conditional'), 'unseen presence follows light-DOM removal').to.equal(false);
      expect(updates, 'light-DOM removal requests exactly one corrective update').to.equal(1);
    } finally {
      registered?.hostDisconnected?.();
      host.remove();
    }
  });

  it('excludes fallback behind nested unassigned forwarding slots', async () => {
    let registered: ReactiveController | undefined;
    let updates = 0;
    const frame = document.createElement('div');
    const frameRoot = frame.attachShadow({ mode: 'open' });
    const middle = document.createElement('div');
    frameRoot.append(middle);

    const innerForwarder = document.createElement('slot');
    innerForwarder.name = 'source';
    innerForwarder.slot = 'label';
    innerForwarder.append(document.createTextNode('inner fallback'));
    middle.append(innerForwarder);

    const middleRoot = middle.attachShadow({ mode: 'open' });
    const host = Object.assign(document.createElement('div'), {
      hasUpdated: false,
      addController(controller: ReactiveController): void {
        registered = controller;
      },
      removeController(): void {},
      requestUpdate(): void {
        updates += 1;
      },
      updateComplete: Promise.resolve(true),
    });
    const outerForwarder = document.createElement('slot');
    outerForwarder.name = 'label';
    outerForwarder.slot = 'label';
    outerForwarder.append(document.createTextNode('outer fallback'));
    host.append(outerForwarder);
    middleRoot.append(host);

    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<slot name="label"></slot>';
    Object.defineProperty(host, 'renderRoot', { value: root });
    document.body.append(frame);

    const slots = new SlotPresenceController(host);
    try {
      registered?.hostConnected?.();
      expect(slots.has('label'), 'the progressive light-DOM seed sees the forwarding element').to.equal(true);
      updates = 0;
      host.hasUpdated = true;

      registered?.hostUpdated?.();
      expect(updates, 'nested reconciliation is deferred past hostUpdated').to.equal(0);
      await Promise.resolve();
      expect(slots.has('label'), 'unassigned forwarding fallbacks are not consumer content').to.equal(false);
      expect(updates, 'the nested fallback correction requests one update').to.equal(1);
    } finally {
      registered?.hostDisconnected?.();
      frame.remove();
    }
  });
  it('fails closed on a crafted assignment cycle between forwarding slots', async () => {
    let registered: ReactiveController | undefined;
    let updates = 0;
    const host = Object.assign(document.createElement('div'), {
      hasUpdated: false,
      addController(controller: ReactiveController): void {
        registered = controller;
      },
      removeController(): void {},
      requestUpdate(): void {
        updates += 1;
      },
      updateComplete: Promise.resolve(true),
    });
    const first = document.createElement('slot');
    first.slot = 'label';
    const second = document.createElement('slot');
    host.append(first);
    Object.defineProperty(first, 'assignedNodes', { value: () => [second] });
    Object.defineProperty(second, 'assignedNodes', { value: () => [first] });
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<slot name="label"></slot>';
    Object.defineProperty(host, 'renderRoot', { value: root });
    document.body.append(host);

    const slots = new SlotPresenceController(host);
    try {
      registered?.hostConnected?.();
      expect(slots.has('label'), 'the progressive light-DOM seed sees the forwarding element').to.equal(true);
      updates = 0;
      host.hasUpdated = true;
      registered?.hostUpdated?.();
      await Promise.resolve();
      expect(slots.has('label'), 'a cycle resolves to no consumer content').to.equal(false);
      expect(updates).to.equal(1);
    } finally {
      registered?.hostDisconnected?.();
      host.remove();
    }
  });

  it('ignores a non-HTML slot in the render root and reads light DOM when no render root exists', () => {
    let registered: ReactiveController | undefined;
    const host = Object.assign(document.createElement('div'), {
      hasUpdated: true,
      addController(controller: ReactiveController): void {
        registered = controller;
      },
      removeController(): void {},
      requestUpdate(): void {},
      updateComplete: Promise.resolve(true),
    });
    const label = document.createElement('span');
    label.slot = 'label';
    host.append(label);
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<svg><slot name="label"></slot></svg><slot name="hint"></slot>';
    expect(root.querySelector('svg slot')!.localName, 'the fixture really holds a foreign slot element').to.equal('slot');
    Object.defineProperty(host, 'renderRoot', { value: root, configurable: true });
    document.body.append(host);

    const slots = new SlotPresenceController(host);
    try {
      registered?.hostConnected?.();
      expect(slots.has('label'), 'the foreign slot does not stand in for the consumer content').to.equal(true);
      expect(slots.has('hint')).to.equal(false);
      registered?.hostDisconnected?.();
      Object.defineProperty(host, 'renderRoot', { value: undefined, configurable: true });
      label.remove();
      registered?.hostConnected?.();
      expect(slots.has('label'), 'without a render root the light DOM answers: the label is gone').to.equal(false);
      host.append(label);
      registered?.hostUpdate?.();
      expect(slots.has('label'), 'and it sees the label return').to.equal(true);
    } finally {
      registered?.hostDisconnected?.();
      host.remove();
    }
  });

  it('answers false for rendered slots of a host without DOM child surfaces', () => {
    let registered: ReactiveController | undefined;
    const host = {
      hasUpdated: true,
      renderRoot: {
        addEventListener(): void {},
        removeEventListener(): void {},
        querySelectorAll: () => [{ nodeType: 1, localName: 'slot', name: 'label', assignedNodes: () => [] }],
      },
      addController(controller: ReactiveController): void {
        registered = controller;
      },
      removeController(): void {},
      requestUpdate(): void {},
      updateComplete: Promise.resolve(true),
    };
    const slots = new SlotPresenceController(host as never);

    expect(() => registered?.hostConnected?.()).to.not.throw();
    expect(slots.has('label')).to.equal(false);
    expect(() => registered?.hostDisconnected?.()).to.not.throw();
  });

  it('groups host light DOM in a single pass without querying renderRoot slots and ignores comment nodes', async () => {
    let registered: ReactiveController | undefined;
    const host = Object.assign(document.createElement('div'), {
      hasUpdated: true,
      addController(controller: ReactiveController): void {
        registered = controller;
      },
      removeController(): void {},
      requestUpdate(): void {},
      updateComplete: Promise.resolve(true),
    });
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<slot></slot><slot name="start"></slot><slot name="end"></slot><slot name="hint"></slot>';
    let queryCalls = 0;
    const originalQuerySelectorAll = root.querySelectorAll.bind(root);
    Object.defineProperty(root, 'querySelectorAll', {
      configurable: true,
      value: (selector: string) => {
        queryCalls += 1;
        return originalQuerySelectorAll(selector);
      },
    });
    Object.defineProperty(host, 'renderRoot', { value: root });

    const comment = document.createComment('?lit$123$');
    const startIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    startIcon.setAttribute('slot', 'start');
    const endLabel = document.createElement('span');
    endLabel.slot = 'end';
    endLabel.textContent = 'Suffix';
    const emptyForwarder = document.createElement('slot');
    emptyForwarder.slot = 'hint';
    host.append(comment, startIcon, endLabel, emptyForwarder);
    document.body.append(host);

    const slots = new SlotPresenceController(host);
    try {
      registered?.hostConnected?.();
      expect(queryCalls, 'rendered slot seeding must not call renderRoot.querySelectorAll').to.equal(0);
      expect(slots.has(), 'comment-only default slot must stay empty').to.equal(false);
      expect(slots.has('start')).to.equal(true);
      expect(slots.textless('start')).to.equal(true);
      expect(slots.has('end')).to.equal(true);
      expect(slots.textless('end')).to.equal(false);
      expect(slots.has('hint'), 'unassigned forwarding slot expands to empty').to.equal(false);

      // Removing a previously seen named slot reconciles prior keys back to false.
      endLabel.remove();
      registered?.hostUpdated?.();
      await Promise.resolve();
      expect(queryCalls).to.equal(0);
      expect(slots.has('end')).to.equal(false);
      expect(slots.has('start')).to.equal(true);
    } finally {
      registered?.hostDisconnected?.();
      host.remove();
    }
  });
});

class ConditionalSlotPresenceFixture extends LyraElement {
  readonly slots = new SlotPresenceController(this, { observeLightDom: true });
  override render(): TemplateResult {
    return html`${this.slots.has('error') ? html`<slot name="error"></slot>` : html`<span>Default error</span>`}`;
  }
}
defineElement('conditional-slot-presence-fixture', ConditionalSlotPresenceFixture);

it('discovers conditional slot content added after the first render and on reconnect', async () => {
  const host = document.createElement(tag('conditional-slot-presence-fixture')) as ConditionalSlotPresenceFixture;
  document.body.append(host);
  try {
    await host.updateComplete;
    expect(host.slots.has('error')).to.equal(false);
    const error = document.createElement('span');
    error.slot = 'error';
    host.append(error);
    await Promise.resolve();
    await host.updateComplete;
    expect(host.slots.has('error')).to.equal(true);
    expect(host.shadowRoot!.querySelector('slot[name="error"]') !== null).to.equal(true);
    host.remove();
    error.remove();
    document.body.append(host);
    await host.updateComplete;
    expect(host.slots.has('error')).to.equal(false);
    expect(host.shadowRoot!.querySelector('slot[name="error"]') === null).to.equal(true);
  } finally {
    host.remove();
  }
});

it('skips re-scanning steady-state light DOM on subsequent host updates when no forwarding slot is present', async () => {
  const items = Array.from({ length: 20 }, (_, index) => {
    const option = document.createElement('span');
    option.textContent = `Item ${index}`;
    return option;
  });
  // The scan reads the value of a leading text directly from the node, so an own getter counts scans.
  const lead = document.createTextNode('Lead');
  const host = createHost(lead, ...items);
  await host.updateComplete;
  expect(host.slots.has()).to.equal(true);
  expect(host.slots.textless()).to.equal(false);
  // The first question about the default slot makes the next update scan once more, to observe its text.
  host.requestUpdate();
  await host.updateComplete;
  await aTimeout(0);

  let scans = 0;
  Object.defineProperty(lead, 'nodeValue', {
    configurable: true,
    get() {
      scans += 1;
      return 'Lead';
    },
  });
  host.requestUpdate();
  await host.updateComplete;
  await aTimeout(0);
  expect(scans, 'unchanged steady-state update should not rescan light DOM').to.equal(0);

  host.append(document.createElement('span'));
  await waitUntil(() => scans > 0, 'a new child is scanned');
});

class NamedOnlySlotPresenceFixture extends LyraElement {
  readonly slots = new SlotPresenceController(this, { namedOnly: true });

  override render(): TemplateResult {
    return html`
      <slot></slot>
      <slot name="start"></slot>
      <slot name="label"></slot>
    `;
  }
}
const namedOnlyTag = tag('named-only-slot-presence-fixture');
defineElement('named-only-slot-presence-fixture', NamedOnlySlotPresenceFixture);

it('ignores default-slot churn while tracking named slots accurately when namedOnly is enabled', async () => {
  const host = document.createElement(namedOnlyTag) as NamedOnlySlotPresenceFixture;
  const items = Array.from({ length: 12 }, (_, index) => {
    const item = document.createElement('span');
    item.textContent = `Option ${index}`;
    return item;
  });
  host.append(document.createTextNode('plain'), ...items);
  document.body.append(host);
  try {
    await host.updateComplete;
    expect(host.slots.has()).to.equal(false);
    expect(host.slots.has('start')).to.equal(false);
    expect(host.slots.has('label')).to.equal(false);

    const defaultSlot = host.renderRoot.querySelector('slot:not([name])') as HTMLSlotElement;
    const defaultChanged = oneEvent(defaultSlot, 'slotchange');
    const extra = document.createElement('span');
    extra.textContent = 'Added default';
    host.append(extra);
    await defaultChanged;
    await Promise.resolve();
    expect(host.slots.has()).to.equal(false);

    const startSlot = host.renderRoot.querySelector('slot[name="start"]') as HTMLSlotElement;
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('slot', 'start');
    const startAdded = oneEvent(startSlot, 'slotchange');
    host.append(icon);
    await startAdded;
    await host.updateComplete;
    expect(host.slots.has('start')).to.equal(true);
    expect(host.slots.textless('start')).to.equal(true);

    const labelSlot = host.renderRoot.querySelector('slot[name="label"]') as HTMLSlotElement;
    const label = document.createElement('span');
    label.slot = 'label';
    label.textContent = 'Choice';
    const labelAdded = oneEvent(labelSlot, 'slotchange');
    host.append(label);
    await labelAdded;
    await host.updateComplete;
    expect(host.slots.has('label')).to.equal(true);
    expect(host.slots.textless('label')).to.equal(false);

    const labelRemoved = oneEvent(labelSlot, 'slotchange');
    label.remove();
    await labelRemoved;
    await host.updateComplete;
    expect(host.slots.has('label')).to.equal(false);

    const emptyForwarder = document.createElement('slot');
    emptyForwarder.slot = 'label';
    const forwarderAdded = oneEvent(labelSlot, 'slotchange');
    host.append(emptyForwarder);
    await forwarderAdded;
    await host.updateComplete;
    expect(host.slots.has('label')).to.equal(false);
  } finally {
    host.remove();
  }
});

it('reads slot attributes via safe DOM getters when a child shadows getAttribute', async () => {
  const host = document.createElement(namedOnlyTag) as NamedOnlySlotPresenceFixture;
  const child = document.createElement('span');
  child.setAttribute('slot', 'label');
  child.textContent = 'Shadowed';
  Object.defineProperty(child, 'getAttribute', {
    configurable: true,
    value: () => {
      throw new Error('shadowed getAttribute');
    },
  });
  host.append(child);
  document.body.append(host);
  try {
    await host.updateComplete;
    expect(host.slots.has('label')).to.equal(true);
  } finally {
    host.remove();
  }
});

for (const forwarded of [false, true]) {
  it(`follows ${forwarded ? 'forwarded' : 'bare'} text that turns blank and back in place, also after a move`, async () => {
    const text = document.createTextNode(' ');
    let host: SlotPresenceFixture;
    if (forwarded) {
      const outer = document.createElement('div');
      outer.append(text);
      host = document.createElement(fixtureTag) as SlotPresenceFixture;
      host.append(document.createElement('slot'));
      outer.attachShadow({ mode: 'open' }).append(host);
      document.body.append(outer);
    } else host = createHost(text);
    try {
      host.slots.has();
      await host.updateComplete;
      for (const moved of [false, true]) {
        if (moved) {
          const parent = host.parentNode!;
          host.remove();
          parent.append(host);
          await host.updateComplete;
        }
        expect(host.slots.has()).to.equal(false);
        text.data = 'F5';
        await waitUntil(() => host.slots.has(), 'the text counts');
        text.data = ' ';
        await waitUntil(() => !host.slots.has(), 'blank text does not');
      }
    } finally {
      (forwarded ? (host.getRootNode() as ShadowRoot).host : host).remove();
    }
  });
}

it('follows the text inside a slotted element only for a slot whose text was asked about', async () => {
  const label = document.createElement('span');
  label.slot = 'label';
  label.append(document.createElement('img'));
  const hint = label.cloneNode(true) as HTMLElement;
  hint.slot = 'hint';
  const host = createHost(label, hint);
  await host.updateComplete;
  let updates = 0;
  const update = host.requestUpdate.bind(host);
  host.requestUpdate = (...args: Parameters<typeof update>) => { updates += 1; update(...args); };
  hint.replaceChildren('Long hint');
  await aTimeout(0);
  expect(updates, 'nobody asked about the text yet').to.equal(0);

  expect(host.slots.textless('label')).to.equal(true);
  update();
  await host.updateComplete;
  await aTimeout(0);
  updates = 0;
  label.replaceChildren('Long label');
  await waitUntil(() => !host.slots.textless('label'));
  expect(updates).to.equal(1);
  label.firstChild!.nodeValue = ' ';
  await waitUntil(() => host.slots.textless('label'));
});
