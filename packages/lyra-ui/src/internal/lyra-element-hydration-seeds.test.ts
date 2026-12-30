import { expect, waitUntil } from '@open-wc/testing';
import { html, type PropertyValues } from 'lit';
import { captureDevWarnings } from '../../test/expected-dev-warnings.js';
import { bindHydrationForTest } from '../../test/lazy-runtime-bindings.js';
import { LyraElement } from './lyra-element.js';
import { discardServerMarkup, reportSeedError } from './lyra-element-chunk-fallback.js';
import {
  beginHydratingUpdate,
  cancelHydrationDrain,
  endHydratingUpdate,
  handleFirstUpdatedHydration,
  hasPrecedingLitNodeMarker,
  hasServerlessDataValue,
  isEmptySetOrMap,
  noteServerlessDataWrite,
  queueHydrationSeed,
  recoverHydratingUpdateError,
  refocusReplacedServerNode,
  runPostUpdateRefocus,
  scheduleHydrationDrain,
  type HydrationHost,
} from './lyra-element-hydration.js';
import { defineElement, tag } from './prefix.js';

bindHydrationForTest();

class HydrationSeedProbe extends LyraElement {
  ran: string[] = [];
  seeds: ReadonlyArray<readonly [string, (() => void)?]> = [['only']];
  onRender?: () => void;
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    for (const [name, run] of this.seeds) this.seedFirstRenderState(() => { this.ran.push(name); run?.(); });
  }
  override render() { this.onRender?.(); return html`<span>${this.renderSlotPresence(false) ? 'server' : 'browser'}</span>`; }
}
defineElement('hydration-seed-probe', HydrationSeedProbe);

/** A shadow root that exists before the first connection is what a server-rendered element has. */
function serverRendered(): HydrationSeedProbe {
  const el = document.createElement(tag('hydration-seed-probe')) as HydrationSeedProbe;
  el.attachShadow({ mode: 'open' });
  return el;
}
const text = (el: HydrationSeedProbe): string => el.shadowRoot!.querySelector('span')!.textContent!;

describe('seeds deferred past a hydrating first render', () => {
  it('reports a throwing seed and still runs the next one and the corrective render', async () => {
    const original = window.reportError;
    const reported: unknown[] = [];
    window.reportError = error => { reported.push(error); };
    const failure = new Error('seed failure');
    const el = serverRendered();
    try {
      el.seeds = [['first', () => { throw failure; }], ['second']];
      document.body.append(el);
      await waitUntil(() => el.ran.length === 2);
      await waitUntil(() => text(el) === 'browser');
      expect(el.ran).to.deep.equal(['first', 'second']);
      expect(reported.length === 1 && reported[0] === failure).to.equal(true);
    } finally {
      el.remove();
      window.reportError = original;
    }
  });

  it('holds the seeds of an element removed before its first render until it returns', async () => {
    const el = serverRendered();
    document.body.append(el);
    el.remove();
    await el.updateComplete;
    await new Promise<void>(resolve => { setTimeout(resolve); });
    expect(el.ran).to.deep.equal([]);
    document.body.append(el);
    try {
      await waitUntil(() => el.ran.length === 1, 'the seed runs after the reconnect');
      await waitUntil(() => text(el) === 'browser');
    } finally {
      el.remove();
    }
  });

  it('corrects an element that hydrates in a document without a window', async () => {
    const el = serverRendered();
    const inert = document.implementation.createHTMLDocument('inert');
    inert.body.append(el);
    try {
      await waitUntil(() => el.ran.length === 1);
      await waitUntil(() => text(el) === 'browser');
    } finally {
      el.remove();
    }
  });

  it('rejects its first update without running seeds when rendering removes the element and fails', async () => {
    const el = serverRendered();
    el.onRender = () => { el.remove(); throw new Error('render failure'); };
    const outcome = el.updateComplete.then(() => 'resolved', (error: Error) => error.message);
    document.body.append(el);
    expect(await outcome).to.equal('render failure');
    await new Promise<void>(resolve => { setTimeout(resolve); });
    expect([el.ran.length, el.isConnected]).to.deep.equal([0, false]);
  });

  it('buffers pre-load serverless writes, recovers mismatched hydration via retry, releases held controls, and survives a failed hydration chunk', async () => {
    // 1. Real Lit hydration support in an isolated iframe: buffer pre-load object writes (both
    //    inside a hydrated ancestor and without one), read hydrating locale before chunk load,
    //    flush buffered writes, and recover from a hydration mismatch error cleanly.
    const frame1 = document.createElement('iframe');
    document.body.append(frame1);
    try {
      const doc = frame1.contentDocument!;
      const view = frame1.contentWindow!;
      const hydrationUrl = new URL('../hydration.ts', import.meta.url).href;
      const lyraUrl = new URL('./lyra-element.ts', import.meta.url).href;
      const gateUrl = new URL('./server-control-gate.ts', import.meta.url).href;
      const result = new Promise<{
        recoveredText: string;
        preLoadLocale: string;
        detachedUpdated: boolean;
        heldReleased: boolean;
      }>((resolve, reject) => {
        view.addEventListener('message', (event) => resolve(event.data), { once: true });
        setTimeout(() => reject(new Error('hydration recovery iframe timed out')), 5000);
      });
      const script = doc.createElement('script');
      script.type = 'module';
      script.textContent = `
        try {
          await import(${JSON.stringify(hydrationUrl)});
          const { LyraElement } = await import(${JSON.stringify(lyraUrl)});
          const { installServerControlSupport } = await import(${JSON.stringify(gateUrl)});
          installServerControlSupport();

          class HydrateDataProbe extends LyraElement {
            static properties = { items: { attribute: false } };
            constructor() {
              super();
              this.items = [];
            }
            readLocale() { return this.effectiveLocale; }
            render() { return this.items.join(','); }
          }
          customElements.define('lr-hydrate-data-probe', HydrateDataProbe);

          // Pre-connect detached element with server shadow root inside an ancestor with _$litPart$.
          const litParent = document.createElement('div');
          litParent._$litPart$ = {};
          const el = document.createElement('lr-hydrate-data-probe');
          el.attachShadow({ mode: 'open' });
          el.shadowRoot.innerHTML = '<!--lit-part A--><span>stale</span><!--/lit-part-->';
          litParent.append(el);
          el.items = ['fresh'];
          // Detached element with shadowRoot inside a non-hydrated parent covers hasHydratedAncestorNode false
          // and scheduleUpdate while hydratingServerShadow === undefined && shadowRoot !== null.
          const plainParent = document.createElement('div');
          const detached = document.createElement('lr-hydrate-data-probe');
          detached.attachShadow({ mode: 'open' });
          plainParent.append(detached);
          detached.items = ['detached'];
          detached.scheduleUpdate();
          document.body.append(litParent);
          const preLoadLocale = el.readLocale();
          await el.updateComplete;
          const recoveredText = (el.shadowRoot.textContent ?? '').trim();

          // A native field is held during the first update and released even when shouldUpdate is false.
          let heldDuringUpdate;
          class SkipUpdateProbe extends LyraElement {
            shouldUpdate() {
              heldDuringUpdate = Object.hasOwn(this.shadowRoot.querySelector('input'), 'value');
              return false;
            }
            render() { return 'skipped'; }
          }
          customElements.define('lr-skip-update-probe', SkipUpdateProbe);
          const skipEl = document.createElement('lr-skip-update-probe');
          skipEl.attachShadow({ mode: 'open' }).innerHTML = '<input>';
          const skippedInput = skipEl.shadowRoot.querySelector('input');
          skippedInput.value = 'typed';
          document.body.append(skipEl);
          await skipEl.updateComplete;

          window.postMessage({
            recoveredText,
            preLoadLocale,
            detachedUpdated: detached.hasUpdated === true,
            heldReleased: heldDuringUpdate && !Object.hasOwn(skippedInput, 'value') && skippedInput.value === 'typed',
          });
        } catch (error) {
          window.postMessage({ error: String(error?.stack ?? error) });
        }
      `;
      doc.head.append(script);
      expect(await result).to.deep.equal({
        recoveredText: 'fresh',
        preLoadLocale: 'en',
        detachedUpdated: true,
        heldReleased: true,
      });
    } finally {
      frame1.remove();
    }

    // 2. Hydration chunk import failure settles cleanly without throwing or running queued seeds.
    const frame2 = document.createElement('iframe');
    document.body.append(frame2);
    try {
      const doc = frame2.contentDocument!;
      const view = frame2.contentWindow!;
      const lyraUrl = new URL('./lyra-element.ts', import.meta.url).href;
      const hydTsUrl = new URL('./lyra-element-hydration.ts', import.meta.url).href;
      const hydJsUrl = new URL('./lyra-element-hydration.js', import.meta.url).href;
      const importMap = doc.createElement('script');
      importMap.type = 'importmap';
      importMap.textContent = JSON.stringify({
        imports: {
          [hydTsUrl]: 'data:text/javascript,throw new Error("hydration chunk unavailable")',
          [hydJsUrl]: 'data:text/javascript,throw new Error("hydration chunk unavailable")',
        },
      });
      doc.head.append(importMap);
      const result = new Promise<{ updated: boolean }>((resolve, reject) => {
        view.addEventListener('message', (event) => resolve(event.data), { once: true });
        setTimeout(() => reject(new Error('hydration failure iframe timed out')), 5000);
      });
      const script = doc.createElement('script');
      script.type = 'module';
      script.textContent = `
        import { LyraElement } from ${JSON.stringify(lyraUrl)};
        class FailHydrationProbe extends LyraElement {
          willUpdate() {
            this.seedFirstRenderState(() => undefined);
          }
        }
        customElements.define('lr-fail-hydration-probe', FailHydrationProbe);
        const el = document.createElement('lr-fail-hydration-probe');
        el.attachShadow({ mode: 'open' });
        document.body.append(el);
        await el.updateComplete;
        window.postMessage({ updated: el.hasUpdated });
      `;
      doc.head.append(script);
      expect(await result).to.deep.equal({ updated: true });
    } finally {
      frame2.remove();
    }
  });

  it('detects cross-realm empty collections, fallback seed error reporting, preceding lit-node markers, and focus preservation', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const win = frame.contentWindow as Window & { Set: typeof Set; Map: typeof Map };
      const emptyCrossSet = new win.Set();
      const filledCrossSet = new win.Set([1]);
      const emptyCrossMap = new win.Map();
      const filledCrossMap = new win.Map([['a', 1]]);
      expect(isEmptySetOrMap(emptyCrossSet)).to.equal(true);
      expect(isEmptySetOrMap(filledCrossSet)).to.equal(false);
      expect(isEmptySetOrMap(emptyCrossMap)).to.equal(true);
      expect(isEmptySetOrMap(filledCrossMap)).to.equal(false);
      expect(isEmptySetOrMap({})).to.equal(false);
      expect(hasServerlessDataValue(() => emptyCrossSet)).to.equal(false);
      expect(hasServerlessDataValue(() => filledCrossSet)).to.equal(true);
      expect(hasServerlessDataValue(() => emptyCrossMap)).to.equal(false);
      expect(hasServerlessDataValue(() => filledCrossMap)).to.equal(true);
      expect(hasServerlessDataValue(() => { throw new Error('revoked'); })).to.equal(false);
    } finally {
      frame.remove();
    }

    // Fallback when globalThis.reportError is unavailable schedules an asynchronous throw.
    const reportErrorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'reportError');
    const origSetTimeout = globalThis.setTimeout;
    let scheduledThrow: (() => void) | undefined;
    const expectedFailure = new Error('fallback seed error');
    try {
      Object.defineProperty(globalThis, 'reportError', { configurable: true, writable: true, value: undefined });
      globalThis.setTimeout = ((fn: () => void) => {
        scheduledThrow = fn;
        return 0 as unknown as ReturnType<typeof setTimeout>;
      }) as typeof setTimeout;
      reportSeedError(expectedFailure);
    } finally {
      globalThis.setTimeout = origSetTimeout;
      if (reportErrorDescriptor) Object.defineProperty(globalThis, 'reportError', reportErrorDescriptor);
      else Reflect.deleteProperty(globalThis, 'reportError');
    }
    expect(typeof scheduledThrow).to.equal('function');
    expect(() => scheduledThrow!()).to.throw(expectedFailure);

    // hasPrecedingLitNodeMarker skips whitespace and non-lit comments, stops on text/elements.
    const container = document.createElement('div');
    document.body.append(container);
    try {
      const litComment = document.createComment('lit-node 1');
      const otherComment = document.createComment('plain');
      const wsText = document.createTextNode('   \n  ');
      const target1 = document.createElement('span');
      container.append(litComment, otherComment, wsText, target1);
      expect(hasPrecedingLitNodeMarker(target1)).to.equal(true);

      container.replaceChildren(
        document.createComment('lit-node 2'),
        document.createTextNode('non-empty'),
        target1,
      );
      expect(hasPrecedingLitNodeMarker(target1)).to.equal(false);

      container.replaceChildren(
        document.createComment('lit-node 3'),
        document.createElement('b'),
        target1,
      );
      expect(hasPrecedingLitNodeMarker(target1)).to.equal(false);

      // Scanning only whitespace/non-lit comments all the way to the start returns false.
      container.replaceChildren(
        document.createComment('plain'),
        document.createTextNode('  \t '),
        target1,
      );
      expect(hasPrecedingLitNodeMarker(target1)).to.equal(false);

      // refocusReplacedServerNode is a no-op when focus is already inside the shadow root.
      const focusHost = document.createElement('div');
      const focusRoot = focusHost.attachShadow({ mode: 'open' });
      const btnA = document.createElement('button');
      btnA.id = 'a';
      const btnB = document.createElement('button');
      btnB.id = 'b';
      focusRoot.append(btnA, btnB);
      container.append(focusHost);
      btnB.focus();
      expect(focusRoot.activeElement === btnB).to.equal(true);
      refocusReplacedServerNode(focusRoot, btnA);
      expect(focusRoot.activeElement === btnB).to.equal(true);

      // discardServerMarkup preserves a leading <style> and clears trailing server DOM.
      const styleHost = document.createElement('div');
      const styleRoot = styleHost.attachShadow({ mode: 'open' });
      styleRoot.innerHTML = '<style>:host{display:block}</style><span>old</span>';
      discardServerMarkup(styleRoot);
      expect(styleRoot.childNodes.length).to.equal(1);
      expect(styleRoot.firstElementChild?.localName).to.equal('style');
    } finally {
      container.remove();
    }
  });

  it('handles pending lit-node writes, mismatch abandonment with refocus, pending-render errors, and disconnected drains', async () => {
    class HydrationUnitProbe extends LyraElement {
      static override properties = {
        items: { attribute: false },
      };
      items: string[] = [];
    }
    const probeTag = tag('hydration-unit-probe');
    if (!customElements.get(probeTag)) customElements.define(probeTag, HydrationUnitProbe);

    const makeHost = (parent: Element, withMarker: boolean): HydrationHost & HydrationUnitProbe => {
      if (withMarker) parent.append(document.createComment('lit-node 0'));
      const host = document.createElement(probeTag) as HydrationHost & HydrationUnitProbe;
      parent.append(host);
      if (!host.shadowRoot) host.attachShadow({ mode: 'open' });
      host.shadowRoot!.innerHTML = '<button id="act" part="action" name="go">Go</button>';
      return host;
    };

    const wrapper = document.createElement('div');
    document.body.append(wrapper);
    try {
      // 1. Connected host next to <!--lit-node--> without hydrated ancestor sets pendingLitNodeDataWrite,
      //    then promotes to assignedServerlessData on beginHydratingUpdate when ancestor never hydrated.
      const unhydratedParent = document.createElement('div');
      wrapper.append(unhydratedParent);
      const pendingHost = makeHost(unhydratedParent, true);
      pendingHost.items = ['server-missed'];
      noteServerlessDataWrite(pendingHost, undefined);
      noteServerlessDataWrite(pendingHost, 'items');
      const ctx1 = beginHydratingUpdate(pendingHost, true)!;
      expect(ctx1 !== undefined).to.equal(true);
      // Nested write while hydratingParentDepth > 0 is ignored.
      const siblingHost = makeHost(unhydratedParent, true);
      siblingHost.items = ['nested'];
      noteServerlessDataWrite(siblingHost, 'items');
      expect(pendingHost.shadowRoot!.lastChild?.nodeType).to.equal(8);
      endHydratingUpdate(ctx1);
      // Calling endHydratingUpdate twice is an idempotent no-op.
      endHydratingUpdate(ctx1);

      // 2. Same pendingLitNodeDataWrite does NOT discard server markup once an ancestor hydrates.
      const hydratingParent = document.createElement('div') as HTMLDivElement & { _$litPart$?: object };
      wrapper.append(hydratingParent);
      const adoptedHost = makeHost(hydratingParent, true);
      adoptedHost.items = ['from-template'];
      noteServerlessDataWrite(adoptedHost, 'items');
      hydratingParent._$litPart$ = {};
      const ctx2 = beginHydratingUpdate(adoptedHost, true)!;
      expect(adoptedHost.shadowRoot!.querySelector('button')?.id).to.equal('act');
      // Pending render error (isUpdatePending === true) is not treated as a hydration mismatch.
      Object.defineProperty(adoptedHost, 'isUpdatePending', { configurable: true, get: () => true });
      expect(recoverHydratingUpdateError(adoptedHost, ctx2, new Error('render boom'))).to.equal(false);
      Reflect.deleteProperty(adoptedHost, 'isUpdatePending');

      // 3. Mismatch error while an inner button holds focus warns once, discards markup, and refocuses counterpart.
      const mismatchParent = document.createElement('div');
      wrapper.append(mismatchParent);
      const mismatchHost = makeHost(mismatchParent, false);
      await mismatchHost.updateComplete;
      mismatchHost.shadowRoot!.innerHTML = '<button id="act" part="action" name="go">Go</button>';
      const serverBtn = mismatchHost.shadowRoot!.querySelector('button')!;
      serverBtn.focus();
      expect(mismatchHost.shadowRoot!.activeElement === serverBtn).to.equal(true);
      const ctx3 = beginHydratingUpdate(mismatchHost, true)!;
      Object.defineProperty(mismatchHost, 'isUpdatePending', { configurable: true, get: () => false });
      const warnings = await captureDevWarnings(() => {
        expect(recoverHydratingUpdateError(mismatchHost, ctx3, new Error('marker mismatch'))).to.equal(true);
      }, [`lyra-hydration:mismatch:${probeTag}`]);
      Reflect.deleteProperty(mismatchHost, 'isUpdatePending');
      expect(warnings.length).to.equal(1);
      expect(mismatchHost.shadowRoot!.childNodes.length).to.equal(0);
      const clientBtn = document.createElement('button');
      clientBtn.id = 'act';
      clientBtn.setAttribute('part', 'action');
      clientBtn.name = 'go';
      mismatchHost.shadowRoot!.append(clientBtn);
      runPostUpdateRefocus(mismatchHost);
      expect(mismatchHost.shadowRoot!.activeElement === clientBtn).to.equal(true);

      // 4. Connected writes with defer-hydration or hydrated ancestor or no marker go directly to assignedServerlessData.
      const directParent = document.createElement('div') as HTMLDivElement & { _$litPart$?: object };
      directParent._$litPart$ = {};
      wrapper.append(directParent);
      const directHost1 = makeHost(directParent, true);
      directHost1.items = ['hydrated-ancestor'];
      noteServerlessDataWrite(directHost1, 'items');
      const directHost2 = makeHost(mismatchParent, true);
      directHost2.setAttribute('defer-hydration', '');
      directHost2.items = ['deferred'];
      noteServerlessDataWrite(directHost2, 'items');
      const directHost3 = makeHost(mismatchParent, false);
      directHost3.items = ['no-marker'];
      noteServerlessDataWrite(directHost3, 'items');

      // 5. scheduleHydrationDrain aborts cleanly if host disconnects before its zero-delay task fires.
      let connected = true;
      let drained = false;
      const stubHost = {
        get isConnected() { return connected; },
        ownerDocument: document,
        hasUpdated: true,
        isUpdatePending: false,
        renderRoot: document.createElement('div'),
        renderOptions: {},
        updateComplete: Promise.resolve(true),
        constructor: HydrationUnitProbe,
        hydratingServerShadow: true,
        requestUpdate() { drained = true; },
      } as unknown as HydrationHost;
      scheduleHydrationDrain(stubHost);
      await Promise.resolve();
      connected = false;
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect([drained, stubHost.hydratingServerShadow]).to.deep.equal([false, true]);

      // Cancelling the drain before updateComplete resolves invalidates the completion callback.
      let resolveComplete!: (v: boolean) => void;
      const canceledStub = {
        isConnected: true,
        ownerDocument: document,
        hasUpdated: true,
        isUpdatePending: false,
        renderRoot: document.createElement('div'),
        renderOptions: {},
        updateComplete: new Promise<boolean>((resolve) => { resolveComplete = resolve; }),
        constructor: HydrationUnitProbe,
        hydratingServerShadow: true,
        requestUpdate() {},
      } as unknown as HydrationHost;
      scheduleHydrationDrain(canceledStub);
      cancelHydrationDrain(canceledStub);
      resolveComplete(true);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(canceledStub.hydratingServerShadow).to.equal(true);
    } finally {
      wrapper.remove();
    }
  });

  it('does not drain seeds or clear hydratingServerShadow while hydration is deferred before first update', async () => {
    let hasUpdated = false;
    let isUpdatePending = false;
    let seedRuns = 0;
    let updateRequests = 0;
    const host = {
      isConnected: true,
      ownerDocument: document,
      get hasUpdated() { return hasUpdated; },
      get isUpdatePending() { return isUpdatePending; },
      renderRoot: document.createElement('div'),
      renderOptions: {},
      updateComplete: Promise.resolve(true),
      constructor: HydrationSeedProbe,
      hydratingServerShadow: true,
      requestUpdate() { updateRequests += 1; },
    } as unknown as HydrationHost;

    const flushDrain = async (): Promise<void> => {
      await Promise.resolve();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    };

    queueHydrationSeed(host, () => { seedRuns += 1; });
    scheduleHydrationDrain(host);
    await flushDrain();
    expect([seedRuns, updateRequests, host.hydratingServerShadow]).to.deep.equal([0, 0, true]);

    // Settling updateComplete while hasUpdated is still false must also keep seeds and flag intact.
    isUpdatePending = true;
    scheduleHydrationDrain(host);
    await flushDrain();
    expect([seedRuns, updateRequests, host.hydratingServerShadow]).to.deep.equal([0, 0, true]);

    // Once firstUpdated runs with hasUpdated true, handleFirstUpdatedHydration drains the queued seed.
    hasUpdated = true;
    isUpdatePending = false;
    handleFirstUpdatedHydration(host);
    await flushDrain();
    expect([seedRuns, updateRequests, host.hydratingServerShadow]).to.deep.equal([1, 1, false]);
  });
});
