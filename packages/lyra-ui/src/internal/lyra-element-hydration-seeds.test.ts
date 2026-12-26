import { expect, waitUntil } from '@open-wc/testing';
import { html, type PropertyValues } from 'lit';
import { LyraElement } from './lyra-element.js';
import { defineElement, tag } from './prefix.js';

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

  it('buffers pre-load serverless writes, recovers mismatched hydration via retry, and survives hydration/control loader failures', async () => {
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
      const result = new Promise<{
        recoveredText: string;
        preLoadLocale: string;
        detachedUpdated: boolean;
        loaderRetried: boolean;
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
          const { LyraElement, registerServerControlLoader, registerServerControlSupport } = await import(${JSON.stringify(lyraUrl)});

          let loaderAttempts = 0;
          registerServerControlLoader(() => {
            loaderAttempts += 1;
            return Promise.reject(new Error('controls loader failed'));
          });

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

          // Register server control support and verify heldServerControls releases when shouldUpdate is false.
          let releasedWith;
          registerServerControlSupport(() => ({
            release(rendered) { releasedWith = rendered; },
          }));
          class SkipUpdateProbe extends LyraElement {
            shouldUpdate() { return false; }
            render() { return 'skipped'; }
          }
          customElements.define('lr-skip-update-probe', SkipUpdateProbe);
          const skipEl = document.createElement('lr-skip-update-probe');
          skipEl.attachShadow({ mode: 'open' });
          document.body.append(skipEl);
          await skipEl.updateComplete;

          window.postMessage({
            recoveredText,
            preLoadLocale,
            detachedUpdated: detached.hasUpdated === true,
            loaderRetried: loaderAttempts >= 1,
            heldReleased: releasedWith === false,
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
        loaderRetried: true,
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
});
