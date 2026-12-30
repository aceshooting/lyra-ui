import { collectionSupport, collectionTruncationWarningKey } from './collection-snapshot.js';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import { expectLocaleFallback } from '../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { observeInheritedContext, recordInheritedDirectionRead } from './inherited-context-observer.js';
import { bindInheritedContextForTest } from '../../test/lazy-runtime-bindings.js';
import { registerLyraLocale } from './localization-runtime.js';
import { LyraElement } from './lyra-element.js';
import { tag } from './prefix.js';
import '../components/lr-heatmap.js';
import '../components/lr-task-list.js';
import '../components/lr-highlight-layer.js';
import type { LyraHeatmap } from '../components/data/heatmap/heatmap.class.js';
import type { LyraTaskList } from '../components/agent-tools/task-list/task-list.class.js';
import type { LyraHighlightLayer } from '../components/viewers/highlight-layer/highlight-layer.class.js';
import {
  Demo,
  StyledDemo,
  WarnDemo,
  DemoOwnedCollection,
  DemoOwnedRecord,
  DemoIdentityCollection,
  DemoLocale,
  DemoHydration,
  DemoHydrationThrow,
  DemoDirection,
  DemoUpdatedDirection,
  DemoInheritedContext,
  DemoHostAria,
  DemoAfterUpdate,
} from '../../test/lyra-element-fixtures.js';

bindInheritedContextForTest();

customElements.define(tag("demo-base"), Demo);

customElements.define(tag('demo-styled'), StyledDemo);

customElements.define(tag('warn-demo'), WarnDemo);

customElements.define(tag("demo-owned-collection"), DemoOwnedCollection);

customElements.define(tag('demo-owned-record'), DemoOwnedRecord);

customElements.define(tag("demo-identity-collection"), DemoIdentityCollection);

customElements.define(tag("demo-locale"), DemoLocale);

expectLocaleFallback('x-memo', ['cancel']);

expectLocaleFallback('tr', ['cancel']);

expectLocaleFallback('lt', ['cancel']);

customElements.define(tag("demo-hydration"), DemoHydration);

customElements.define(tag("demo-hydration-throw"), DemoHydrationThrow);

customElements.define(tag("demo-direction"), DemoDirection);

customElements.define(tag("demo-updated-direction"), DemoUpdatedDirection);

customElements.define(tag("demo-inherited-context"), DemoInheritedContext);

customElements.define(tag("demo-host-aria"), DemoHostAria);

it("fails closed and retries when owner observation capability accessors are hostile", async () => {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const foreignDocument = frame.contentDocument!;
  const foreignWindow = frame.contentWindow!;
  const observerDescriptor = Object.getOwnPropertyDescriptor(
    foreignWindow,
    "MutationObserver"
  );
  const defaultViewDescriptor = Object.getOwnPropertyDescriptor(
    foreignDocument,
    "defaultView"
  );
  const host = foreignDocument.createElement("span") as HTMLSpanElement & {
    requestUpdate(): void;
  };
  let updateRequests = 0;
  host.requestUpdate = () => {
    updateRequests += 1;
  };
  foreignDocument.body.append(host);
  let stop: (() => void) | undefined;

  try {
    Object.defineProperty(foreignWindow, "MutationObserver", {
      configurable: true,
      get() {
        throw new Error("hostile MutationObserver getter");
      },
    });
    expect(() => {
      stop = observeInheritedContext(host);
    }).not.to.throw();
    expect(() => recordInheritedDirectionRead(host, "ltr")).not.to.throw();

    if (observerDescriptor) {
      Object.defineProperty(
        foreignWindow,
        "MutationObserver",
        observerDescriptor
      );
    } else {
      Reflect.deleteProperty(foreignWindow, "MutationObserver");
    }
    recordInheritedDirectionRead(host, "ltr");
    foreignDocument.body.dir = "rtl";
    await new Promise<void>((resolve) =>
      queueMicrotask(() => queueMicrotask(resolve))
    );
    expect(updateRequests).to.equal(1);
    stop?.();
    stop = undefined;
    foreignDocument.body.dir = "ltr";
    updateRequests = 0;

    Object.defineProperty(foreignDocument, "defaultView", {
      configurable: true,
      get() {
        throw new Error("hostile defaultView getter");
      },
    });
    expect(() => {
      stop = observeInheritedContext(host);
    }).not.to.throw();
    expect(() => recordInheritedDirectionRead(host, "ltr")).not.to.throw();
    if (defaultViewDescriptor) {
      Object.defineProperty(
        foreignDocument,
        "defaultView",
        defaultViewDescriptor
      );
    } else {
      Reflect.deleteProperty(foreignDocument, "defaultView");
    }
    recordInheritedDirectionRead(host, "ltr");
    await new Promise<void>((resolve) =>
      queueMicrotask(() => queueMicrotask(resolve))
    );
    updateRequests = 0;
    foreignDocument.body.dir = "rtl";
    await new Promise<void>((resolve) =>
      queueMicrotask(() => queueMicrotask(resolve))
    );
    expect(updateRequests).to.equal(1);
  } finally {
    stop?.();
    if (defaultViewDescriptor) {
      Object.defineProperty(
        foreignDocument,
        "defaultView",
        defaultViewDescriptor
      );
    } else {
      Reflect.deleteProperty(foreignDocument, "defaultView");
    }
    if (observerDescriptor) {
      Object.defineProperty(
        foreignWindow,
        "MutationObserver",
        observerDescriptor
      );
    } else {
      Reflect.deleteProperty(foreignWindow, "MutationObserver");
    }
    frame.remove();
  }
});

it("canonicalizes a synthetic message locale while exposing a safe effective locale", async () => {
  const locale = `x_synthetic_${Date.now().toString(36)}`;
  expectLocaleFallback(locale.replaceAll('_', '-'), ['cancel']);
  const el = await fixture<DemoLocale>(
    html`<lr-demo-locale locale=${locale}></lr-demo-locale>`
  );

  expect(el.exposedMessageLocale).to.equal(locale.replaceAll("_", "-"));
  expect(el.exposedLocale).to.equal("en");
});

it("inherits and reacts to locale context across a shadow-root host boundary", async () => {
  const host = await fixture<HTMLDivElement>(html`<div lang="tr"></div>`);
  const shadow = host.attachShadow({ mode: "open" });
  const el = document.createElement("lr-demo-locale") as DemoLocale;
  shadow.append(el);
  await el.updateComplete;
  expect(el.exposedLocale).to.equal("tr");

  // The first element with a locale loads the observer, which may not have arrived yet.
  host.setAttribute("lang", "lt");
  await waitUntil(() => el.exposedLocale === "lt", "the new language of the shadow host");
});

it("rebinds locale, direction and ancestor observation after adoption into an iframe realm", async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  // Upgrade and render in the defining realm first. This is the real adoption path for a custom
  // element; constructing a main-realm class for the first time in another document would ask Lit
  // to share a constructed stylesheet across documents, which the platform intentionally rejects.
  const el = await fixture<DemoInheritedContext>(
    html`<lr-demo-inherited-context></lr-demo-inherited-context>`
  );
  const foreignDocument = frame.contentDocument!;
  foreignDocument.documentElement.lang = "lt";
  const context = foreignDocument.createElement("section");
  context.lang = "tr";
  context.dir = "rtl";
  const shadow = context.attachShadow({ mode: "open" });
  el.remove();
  foreignDocument.adoptNode(el);
  shadow.append(el);
  foreignDocument.body.append(context);

  try {
    await new Promise<void>((resolve) =>
      queueMicrotask(() => queueMicrotask(resolve))
    );
    await el.updateComplete;
    expect(el.ownerDocument === foreignDocument).to.be.true;
    expect(el.shadowRoot?.textContent?.trim()).to.equal("rtl|tr");

    context.lang = "et";
    context.dir = "ltr";
    await new Promise<void>((resolve) =>
      queueMicrotask(() => queueMicrotask(resolve))
    );
    await el.updateComplete;
    expect(el.shadowRoot?.textContent?.trim()).to.equal("ltr|et");

    context.removeAttribute("lang");
    await new Promise<void>((resolve) =>
      queueMicrotask(() => queueMicrotask(resolve))
    );
    await el.updateComplete;
    expect(el.shadowRoot?.textContent?.trim()).to.equal("ltr|lt");
  } finally {
    frame.remove();
  }
});

it("makes notifications non-cancelable unless a caller opts into veto semantics", async () => {
  const el = await fixture<Demo>(`<lr-demo-base></lr-demo-base>`);
  const events: CustomEvent[] = [];
  el.addEventListener("lr-notification", (e) => events.push(e as CustomEvent));
  (
    el as unknown as {
      emit: (n: string, d?: unknown, o?: { cancelable?: boolean }) => void;
    }
  ).emit("lr-notification");
  (
    el as unknown as {
      emit: (n: string, d?: unknown, o?: { cancelable?: boolean }) => void;
    }
  ).emit("lr-notification", null, { cancelable: true });
  expect(events.map((event) => event.cancelable)).to.deep.equal([false, true]);
});

it("updates descendants that forward host aria-label and aria-describedby attributes", async () => {
  const el = await fixture<DemoHostAria>(
    `<lr-demo-host-aria></lr-demo-host-aria>`
  );
  const target = el.shadowRoot!.querySelector('[role="group"]') as HTMLElement;

  el.setAttribute("aria-label", "Current results");
  el.setAttribute("aria-describedby", "results-help");
  await el.updateComplete;
  expect(target.getAttribute("aria-label")).to.equal("Current results");
  expect(target.getAttribute("aria-describedby")).to.equal("results-help");

  el.removeAttribute("aria-label");
  el.removeAttribute("aria-describedby");
  await el.updateComplete;
  expect(target.hasAttribute("aria-label")).to.be.false;
  expect(target.hasAttribute("aria-describedby")).to.be.false;
});

customElements.define(tag("demo-after-update"), DemoAfterUpdate);

it("runs every distinctly-keyed scheduleAfterUpdate callback in one cycle", async () => {
  // The pending flag was a single boolean, so the SECOND caller in an update cycle early-returned
  // and its callback was silently dropped forever. Several viewers schedule a `load()` and a
  // locale-driven search recompute from the same `updated()` -- when both fired, the search
  // recompute never ran and results stayed in the previous locale's collation.
  const el = (await fixture(
    html`<lr-demo-after-update></lr-demo-after-update>`
  )) as DemoAfterUpdate;
  await el.updateComplete;
  el.ran = [];

  el.scheduleTwoDistinct();
  await new Promise<void>((r) =>
    queueMicrotask(() => queueMicrotask(() => r()))
  );

  expect(el.ran.slice().sort()).to.deep.equal(["load", "search"]);
});

it("still coalesces same-key scheduleAfterUpdate callbacks to one run", async () => {
  // Coalescing is the whole point for the `load` path: several property writes in one cycle must
  // produce ONE fetch, not one per write. Keying must not turn that into a double load.
  const el = (await fixture(
    html`<lr-demo-after-update></lr-demo-after-update>`
  )) as DemoAfterUpdate;
  await el.updateComplete;
  el.ran = [];

  el.scheduleTwoSameKey();
  await new Promise<void>((r) =>
    queueMicrotask(() => queueMicrotask(() => r()))
  );

  expect(el.ran).to.deep.equal(["first"]);
});

it('localize() prefers a per-instance strings override, then an explicit fallback, then the raw key', async () => {
  const el = await fixture<DemoLocale>(`<lr-demo-locale></lr-demo-locale>`);

  expect(el.exposeLocalize('lyra-element-test-key')).to.equal(
    'lyra-element-test-key'
  );
  expect(
    el.exposeLocalize('lyra-element-test-key', 'Hello {name}', {
      name: 'Ada',
    })
  ).to.equal('Hello Ada');

  el.strings = { 'lyra-element-test-key': 'Overridden {name}' };
  expect(
    el.exposeLocalize('lyra-element-test-key', 'Hello {name}', {
      name: 'Ada',
    })
  ).to.equal('Overridden Ada');
});

it('strings setter snapshots the assigned overrides and schedules a re-render', async () => {
  const el = await fixture<DemoLocale>(`<lr-demo-locale></lr-demo-locale>`);
  await el.updateComplete;
  const before = el.strings;

  el.strings = { cancel: 'Never mind' };
  expect(el.strings).to.not.equal(before);
  await el.updateComplete;
  expect(el.shadowRoot?.textContent?.trim()).to.equal('Never mind');
});

it('requests an update on reconnect when the locale catalog changed while disconnected', async () => {
  const locale = `x-catalog-${Date.now().toString(36)}`;
  expectLocaleFallback(locale, ['cancel']);
  const el = await fixture<DemoLocale>(
    html`<lr-demo-locale locale=${locale}></lr-demo-locale>`
  );
  await el.updateComplete;
  expect(el.shadowRoot?.textContent?.trim()).to.equal('cancel');

  el.remove();
  registerLyraLocale(locale, { cancel: 'Updated cancel text' });

  let updateRequests = 0;
  const requestUpdate = el.requestUpdate.bind(el);
  el.requestUpdate = (...args: Parameters<DemoLocale['requestUpdate']>) => {
    updateRequests += 1;
    requestUpdate(...args);
  };

  document.body.append(el);
  expect(
    updateRequests,
    'reconnect must detect the stale catalog version synchronously'
  ).to.be.greaterThan(0);
  await el.updateComplete;
  expect(el.shadowRoot?.textContent?.trim()).to.equal('Updated cancel text');

  el.remove();
});

it('seedFirstRenderState runs its seed synchronously before the first render of a browser-only mount', async () => {
  const el = await fixture<DemoHydration>(
    `<lr-demo-hydration></lr-demo-hydration>`
  );

  expect(el.seedCallsAtRender).to.deep.equal([0]);
  expect(el.secondSeedRan).to.be.true;
  expect(el.presenceAtRender).to.deep.equal([false]);
  expect(el.renderCalls).to.equal(1);
});

it('defers every seedFirstRenderState seed past a hydrating first render, then corrects exactly once', async () => {
  const el = document.createElement(tag('demo-hydration')) as DemoHydration;
  // Attaching a shadow root before the element ever connects reproduces what declarative
  // shadow DOM leaves behind for a server-rendered element: connectedCallback sees a
  // pre-existing shadow root on an element that has never updated.
  el.attachShadow({ mode: 'open' });
  document.body.append(el);
  await el.updateComplete;

  expect(
    el.seedCallsAtRender,
    'both seeds registered during the hydrating render must be deferred'
  ).to.deep.equal([]);
  expect(el.secondSeedRan).to.be.false;
  expect(
    el.presenceAtRender,
    'slot presence stays optimistic while hydration is unresolved'
  ).to.deep.equal([true]);
  expect(el.renderCalls).to.equal(1);

  // The corrective render is scheduled from a task queued after updateComplete resolves, not
  // another microtask -- give it a generously margined real timeout rather than reaching for
  // fake timers.
  await waitUntil(() => el.secondSeedRan, 'corrective render ran', { timeout: 2000 });
  await el.updateComplete;

  expect(
    el.seedCallsAtRender,
    'both seeds run exactly once, after the hydrating render'
  ).to.deep.equal([1]);
  expect(el.secondSeedRan).to.be.true;
  expect(
    el.renderCalls,
    'coalescing multiple seed registrations still produces exactly one corrective render'
  ).to.equal(2);
  expect(
    el.presenceAtRender.at(-1),
    'presence resolves normally once hydration is complete'
  ).to.equal(false);

  el.remove();
});

it('drops the hydrating flag after a failed first update so a subsequent seed runs normally', async () => {
  const el = document.createElement(
    tag('demo-hydration-throw')
  ) as DemoHydrationThrow;
  el.attachShadow({ mode: 'open' });
  const firstUpdate = el.updateComplete.then(
    () => undefined,
    (error: unknown) => error,
  );
  document.body.append(el);

  const rejected = await firstUpdate;
  expect(rejected instanceof Error).to.be.true;
  expect(
    el.seedRan,
    'a failed hydrating update must not have run the deferred seed'
  ).to.be.false;

  el.retrySeedForTest();

  expect(
    el.seedRan,
    'a later seed runs immediately once the hydration flag is cleared'
  ).to.be.true;

  el.remove();
});

it('holds a scheduleAfterUpdate callback that comes due while disconnected and replays it once reconnected', async () => {
  const el = (await fixture(
    html`<lr-demo-after-update></lr-demo-after-update>`
  )) as DemoAfterUpdate;
  await el.updateComplete;
  el.ran = [];

  el.remove();
  el.scheduleTwoDistinct();
  await new Promise<void>((r) =>
    queueMicrotask(() => queueMicrotask(() => r()))
  );
  expect(
    el.ran,
    'a callback due while disconnected must not run yet'
  ).to.deep.equal([]);

  document.body.append(el);
  await new Promise<void>((r) =>
    queueMicrotask(() => queueMicrotask(() => r()))
  );
  expect(
    el.ran.slice().sort(),
    'reconnecting replays every held callback exactly once'
  ).to.deep.equal(['load', 'search']);

  el.remove();
});

/**
 * The clone-owned collection boundary must not ride on `ReactiveElement.getPropertyDescriptor()`:
 * Lit deprecated that hook and does not call it under standard decorators, so an override there
 * would silently stop cloning/freezing the moment the compiler (here or in a consumer build)
 * switches decorator flavors. These tests pin both halves — the hook is gone, and the ownership
 * guarantee it used to carry still holds on real components.
 */
function lyraStaticChain(start: unknown): readonly { readonly name: string }[] {
  const chain: { readonly name: string }[] = [];
  let ctor = start as { readonly name: string } | null;
  while (ctor && ctor !== (LitElement as unknown as { readonly name: string })) {
    chain.push(ctor);
    ctor = Object.getPrototypeOf(ctor) as { readonly name: string } | null;
  }
  return chain;
}

it('overrides no deprecated ReactiveElement property hook anywhere in a component class chain', () => {
  const offenders: string[] = [];
  const inspected: string[] = [];
  for (const componentTag of ['heatmap', 'task-list', 'highlight-layer', 'demo-owned-collection'])
    for (const ctor of lyraStaticChain(customElements.get(tag(componentTag)))) {
      inspected.push(ctor.name);
      for (const hook of ['getPropertyDescriptor', 'createProperty'])
        if (Object.prototype.hasOwnProperty.call(ctor, hook))
          offenders.push(`${ctor.name}.${hook}`);
    }

  expect(
    inspected.filter((name) => name === 'LyraElement').length,
    'every walked chain must reach LyraElement, or this proves nothing'
  ).to.equal(4);
  expect(
    offenders,
    'a deprecated hook override stops being called under standard decorators'
  ).to.deep.equal([]);
});

it('emits no deprecated-hook warning while defining and finalizing components', () => {
  const issued = [
    ...((globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings ?? []),
  ];

  expect(
    issued.filter((warning) => warning.includes('no-override-get-property-descriptor')),
    'consumers must not see this warning on every dev-mode page load'
  ).to.deep.equal([]);
  expect(
    issued.filter((warning) => warning.includes('no-override-create-property'))
  ).to.deep.equal([]);
});

it('keeps lr-heatmap colorSteps and legendStops clone-owned, bounded and frozen', () => {
  const el = document.createElement(tag('heatmap')) as LyraHeatmap;

  const steps = ['red', 'blue'];
  el.colorSteps = steps;
  const ownedSteps = el.colorSteps!;
  expect(ownedSteps, 'read-back must not be the caller array').to.not.equal(steps);
  expect(Object.isFrozen(ownedSteps)).to.be.true;
  steps.push('green');
  steps[0] = 'black';
  expect([...el.colorSteps!]).to.deep.equal(['red', 'blue']);

  const stops = [{ value: 1, color: 'red', label: 'Low' }];
  el.legendStops = stops;
  const ownedStops = el.legendStops!;
  expect(ownedStops).to.not.equal(stops);
  expect(ownedStops[0]).to.not.equal(stops[0]);
  expect(Object.isFrozen(ownedStops)).to.be.true;
  expect(Object.isFrozen(ownedStops[0])).to.be.true;
  stops[0]!.label = 'changed';
  stops.push({ value: 2, color: 'blue', label: 'High' });
  expect(el.legendStops!.length).to.equal(1);
  expect(el.legendStops![0]!.label).to.equal('Low');

  const annotations = [{ row: 0, col: 0, label: 'Peak' }];
  el.annotations = annotations;
  const ownedAnnotations = el.annotations;
  expect(ownedAnnotations).to.not.equal(annotations);
  expect(Object.isFrozen(ownedAnnotations)).to.be.true;
  expect(Object.isFrozen(ownedAnnotations[0])).to.be.true;
  annotations[0]!.label = 'changed';
  annotations.push({ row: 1, col: 1, label: 'Later' });
  expect(el.annotations.length).to.equal(1);
  expect(el.annotations[0]!.label).to.equal('Peak');

  expectDevWarning(collectionTruncationWarningKey(el.localName, 'colorSteps'));
  el.colorSteps = Array.from({ length: 10_005 }, () => 'red');
  expect(el.colorSteps!.length).to.equal(10_000);
});

it('keeps the lr-heatmap data record an identity passthrough', () => {
  const el = document.createElement(tag('heatmap')) as LyraHeatmap;
  const data = {
    kind: 'matrix',
    rowLabels: ['r'],
    colLabels: ['c'],
    values: [[1]],
  } as const;

  el.data = data;

  expect(el.data, 'the enrolled identity-object exception must still pass by reference').to.equal(
    data
  );
});

it('keeps task records by identity while owning their rendered display fields', async () => {
  const el = await fixture<LyraTaskList>(`<${tag('task-list')}></${tag('task-list')}>`);
  const items = [{ id: 'a', label: 'First', status: 'pending' as const }];

  el.items = items;
  await el.updateComplete;
  const owned = el.items;
  items[0]!.label = 'changed';
  items.push({ id: 'b', label: 'Later', status: 'pending' as const });

  expect(owned).to.not.equal(items);
  expect(Object.isFrozen(owned)).to.be.true;
  expect(owned[0]).to.equal(items[0]);
  expect(Object.isFrozen(owned[0])).to.be.false;
  expect(el.items.map((item) => item.label)).to.deep.equal(['changed']);

  el.heading = 'Updated heading';
  await el.updateComplete;
  const labels = () => [...el.shadowRoot!.querySelectorAll('[part="item-label"]')]
    .map(label => label.textContent?.trim());
  expect(labels()).to.deep.equal(['First']);

  el.items = [...items];
  await el.updateComplete;
  expect(labels()).to.deep.equal(['changed', 'Later']);
});

it('keeps an accessor-backed enrolled collection clone-owned and frozen', () => {
  const el = document.createElement(tag('highlight-layer')) as LyraHighlightLayer;
  const rects = [{ x: 1, y: 2, width: 3, height: 4 }];
  const items = [{ id: 'a', rects, label: 'First' }];

  el.items = items;
  const owned = el.items;
  rects[0]!.x = 99;
  items[0]!.label = 'changed';
  items.push({ id: 'b', rects: [], label: 'Later' });

  expect(owned).to.not.equal(items);
  expect(Object.isFrozen(owned)).to.be.true;
  expect(Object.isFrozen(owned[0])).to.be.true;
  expect(el.items.map((item) => item.label)).to.deep.equal(['First']);
  expect(el.items[0]!.rects[0]!.x).to.equal(1);
});

it('installs the ownership boundary on subclasses defined after the base class finalized', async () => {
  class LateOwned extends LyraElement {
    protected static override collectionSupport = collectionSupport;
    protected static override readonly ownedCollectionProperties = Object.freeze([
      'rows',
    ]);

    @property({ attribute: false }) rows: readonly { readonly label: string }[] = [];
    /** Deliberately not enrolled: the boundary must leave it alone. */
    @property({ attribute: false }) passthrough: unknown = null;

    override render() {
      return html`<span>${this.rows.length}</span>`;
    }
  }
  customElements.define(tag('demo-late-owned'), LateOwned);
  class LateOwnedChild extends LateOwned {}
  customElements.define(tag('demo-late-owned-child'), LateOwnedChild);

  for (const componentTag of ['demo-late-owned', 'demo-late-owned-child']) {
    const el = (await fixture(`<${tag(componentTag)}></${tag(componentTag)}>`)) as LateOwned;
    const rows = [{ label: 'first' }];
    const passthrough = [{ label: 'raw' }];

    el.rows = rows;
    el.passthrough = passthrough;
    rows[0]!.label = 'changed';
    rows.push({ label: 'later' });

    expect(el.rows, componentTag).to.not.equal(rows);
    expect(Object.isFrozen(el.rows), componentTag).to.be.true;
    expect(el.rows.map((row) => row.label), componentTag).to.deep.equal(['first']);
    expect(
      el.passthrough,
      'a property outside ownedCollectionProperties keeps caller identity'
    ).to.equal(passthrough);
  }
});

it('owns a collection assigned before the element was upgraded', async () => {
  // The framework-integration path: markup (or a framework renderer) sets a property on an element
  // whose definition has not loaded yet, so the value lands as a plain own property and Lit replays
  // it through the accessor at upgrade time. That replay must still cross the ownership boundary.
  const el = document.createElement(tag('demo-pre-upgrade')) as HTMLElement & {
    rows: readonly { readonly label: string }[];
  };
  document.body.append(el);
  const rows = [{ label: 'first' }];
  el.rows = rows;
  expect(el.rows, 'no accessor exists before upgrade').to.equal(rows);

  class DemoPreUpgrade extends LyraElement {
    protected static override collectionSupport = collectionSupport;
    protected static override readonly ownedCollectionProperties = Object.freeze([
      'rows',
    ]);

    @property({ attribute: false }) rows: readonly { readonly label: string }[] = [];

    override render() {
      return html`<span>${this.rows.length}</span>`;
    }
  }
  customElements.define(tag('demo-pre-upgrade'), DemoPreUpgrade);
  await (el as unknown as DemoPreUpgrade).updateComplete;
  rows[0]!.label = 'changed';
  rows.push({ label: 'later' });

  expect(el.rows).to.not.equal(rows);
  expect(Object.isFrozen(el.rows)).to.be.true;
  expect(el.rows.map((row) => row.label)).to.deep.equal(['first']);
  el.remove();
});

it('installs no boundary for enrollments that never had one', async () => {
  class DemoInertEnrollment extends LyraElement {
    // `identityCollectionProperties` only refines an owned property; on its own it enrolls
    // nothing. `absent` is not a reactive property at all, and `manual` opts out of Lit's
    // accessor generation, so both keep the hand-written behavior they declare.
    protected static override collectionSupport = collectionSupport;
    protected static override readonly ownedCollectionProperties = Object.freeze([
      'absent',
      'manual',
    ]);
    protected static override readonly identityCollectionProperties = Object.freeze([
      'identityOnly',
    ]);

    static override properties = {
      manual: { attribute: false, noAccessor: true },
    };

    @property({ attribute: false }) identityOnly: readonly unknown[] = [];
    absent: readonly unknown[] = [];
    manualWrites: number = 0;
    private manualValue: readonly unknown[] = [];

    get manual(): readonly unknown[] {
      return this.manualValue;
    }
    set manual(value: readonly unknown[]) {
      this.manualWrites += 1;
      this.manualValue = value;
    }

    override render() {
      return html`<span>${this.identityOnly.length}</span>`;
    }
  }
  customElements.define(tag('demo-inert-enrollment'), DemoInertEnrollment);

  const el = (await fixture(
    `<${tag('demo-inert-enrollment')}></${tag('demo-inert-enrollment')}>`
  )) as DemoInertEnrollment;
  const identityOnly = [{ label: 'first' }];
  const absent = [{ label: 'first' }];
  const manual = [{ label: 'first' }];

  el.identityOnly = identityOnly;
  el.absent = absent;
  el.manual = manual;

  expect(el.identityOnly, 'an identity-only enrollment owns nothing').to.equal(identityOnly);
  expect(el.absent, 'a name that is not a reactive property gets no accessor').to.equal(absent);
  expect(el.manual, 'a noAccessor declaration keeps its hand-written setter').to.equal(manual);
  expect(el.manualWrites).to.equal(1);
});

it('applies each class its own policy when a subclass is registered before its base', async () => {
  class EarlyBase extends LyraElement {
    protected static override collectionSupport = collectionSupport;
    protected static override readonly ownedCollectionProperties = Object.freeze([
      'rows',
    ]);

    @property({ attribute: false }) rows: readonly { readonly label: string }[] = [];

    override render() {
      return html`<span>${this.rows.length}</span>`;
    }
  }
  class EarlySub extends EarlyBase {
    protected static override readonly identityCollectionProperties = Object.freeze([
      'rows',
    ]);
  }
  // Registration order is a consumer's choice; the derived class going first must not leave it
  // sharing the base's (stricter, deep-cloning) boundary, nor the base sharing the subclass's.
  customElements.define(tag('demo-early-sub'), EarlySub);
  customElements.define(tag('demo-early-base'), EarlyBase);

  const sub = (await fixture(`<${tag('demo-early-sub')}></${tag('demo-early-sub')}>`)) as EarlySub;
  const base = (await fixture(
    `<${tag('demo-early-base')}></${tag('demo-early-base')}>`
  )) as EarlyBase;
  const row = { label: 'first' };

  sub.rows = [row];
  base.rows = [row];

  expect(sub.rows[0], 'the subclass enrolled rows as an identity collection').to.equal(row);
  expect(Object.isFrozen(sub.rows)).to.be.true;
  expect(base.rows[0], 'the base still deep-clones the same rows').to.not.equal(row);
  expect(base.rows[0]!.label).to.equal('first');
  expect(Object.isFrozen(base.rows)).to.be.true;
  expect(Object.isFrozen(row), 'neither boundary may freeze the caller record').to.be.false;
});

it('cannot bypass event snapshots by shadowing the public constructor property', async () => {
  const el = await fixture<Demo>('<lr-demo-base></lr-demo-base>');
  Object.defineProperty(el, 'constructor', { value: class Fake {} });
  const source = { rows: [{ value: 'original' }] };
  const event = (el as unknown as { emit(name: string, detail: unknown): CustomEvent }).emit('lr-snapshot', source);
  source.rows[0]!.value = 'changed';
  expect(event.detail.rows[0].value).to.equal('original');
  expect(Object.isFrozen(event.detail.rows)).to.equal(true);
});
