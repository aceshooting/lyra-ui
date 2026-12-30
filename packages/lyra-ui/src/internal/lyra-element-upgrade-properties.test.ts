import { expect, fixture, html } from '@open-wc/testing';
import { bindHydrationForTest } from '../../test/lazy-runtime-bindings.js';
import { html as litHtml, LitElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { blankNumberConverter } from './converters.js';
import {
  enrollDeferredLocaleHost,
  hasNonDefaultLocaleAncestor,
  removeDeferredLocaleHost,
} from './lyra-element-deferred-locale.js';
import { discardServerMarkup, hasHydratedLitAncestor } from './lyra-element-chunk-fallback.js';
import {
  hasPrecedingLitNodeMarker,
  hasServerlessDataValue,
  isEmptySetOrMap,
} from './lyra-element-hydration.js';
import { getLyraLocale, setLyraLocale } from './localization-runtime.js';
import { LyraElement } from './lyra-element.js';

bindHydrationForTest();

// Every case defines its own tag so the element is still undefined when the case first sees it.
let sequence = 0;
const nextTag = (): string => `lr-upgrade-probe-${++sequence}`;

function defineProbe(name: string, seen: number[] = [], ceiling = Infinity) {
  class Probe extends LyraElement {
    @property({ converter: blankNumberConverter(0) }) total = 0;
    @property() label = 'default';
    @property({ type: Boolean }) open = false;
    protected override willUpdate(changed: PropertyValues): void {
      super.willUpdate(changed);
      // A first-update normalization is an ordinary write, never mistaken for the replay.
      if (this.total > ceiling) this.total = ceiling;
      if (changed.has('total')) seen.push(this.total);
    }
    override render() {
      return litHtml`<output>${this.total}</output>`;
    }
  }
  customElements.define(name, Probe);
  return Probe;
}

type Probe = HTMLElement & { total: number; label: string; open: boolean; updateComplete: Promise<boolean> };

describe('LyraElement properties set before upgrade', () => {
  it('keeps values a not-yet-defined element received, over its own field initializers', async () => {
    const name = nextTag();
    const element = document.createElement(name) as Probe;
    element.total = 100;
    element.label = 'assigned';
    document.body.append(element);
    try {
      defineProbe(name);
      await element.updateComplete;
      expect(element.total).to.equal(100);
      expect(element.label).to.equal('assigned');
      expect(element.shadowRoot!.querySelector('output')!.textContent).to.equal('100');
      expect(Object.hasOwn(element, 'total')).to.equal(false);
    } finally {
      element.remove();
    }
  });

  it('lets an assignment made after the upgrade win over the stale pre-upgrade value', async () => {
    const name = nextTag();
    const element = document.createElement(name) as Probe;
    element.total = 0;
    element.label = 'stale';
    document.body.append(element);
    try {
      defineProbe(name);
      // Upgraded, first update still pending: these writes go through the reactive accessors.
      element.total = 100;
      element.label = 'fresh';
      await element.updateComplete;
      expect(element.total).to.equal(100);
      expect(element.label).to.equal('fresh');
      expect(element.shadowRoot!.querySelector('output')!.textContent).to.equal('100');
    } finally {
      element.remove();
    }
  });

  it('keeps a host binding that changed between the upgrade and the child first update', async () => {
    const name = nextTag();
    const seen: number[] = [];
    class Host extends LitElement {
      @property({ type: Number }) total = 0;
      override render() {
        return staticHtml`<${unsafeStatic(name)} .total=${this.total}></${unsafeStatic(name)}>`;
      }
    }
    const hostName = `${name}-host`;
    customElements.define(hostName, Host);
    const host = (await fixture(html`<div></div>`)).appendChild(document.createElement(hostName)) as Host;
    await host.updateComplete;
    const child = host.shadowRoot!.querySelector(name) as Probe;
    expect(Object.hasOwn(child, 'total')).to.equal(true);
    defineProbe(name, seen);
    // The host re-renders synchronously before the child has run its first update.
    host.total = 100;
    (host as unknown as { performUpdate(): void }).performUpdate();
    await child.updateComplete;
    expect(child.total).to.equal(100);
    expect(seen.at(-1)).to.equal(100);
  });

  it('keeps first-update writes of the component itself after guarding a newer assignment', async () => {
    const name = nextTag();
    const element = document.createElement(name) as Probe;
    element.total = 5;
    document.body.append(element);
    try {
      defineProbe(name, [], 50);
      element.total = 100;
      element.label = 'only after upgrade';
      await element.updateComplete;
      expect(element.total).to.equal(50);
      expect(element.label).to.equal('only after upgrade');
      element.total = 7;
      await element.updateComplete;
      expect(element.total).to.equal(7);
    } finally {
      element.remove();
    }
  });

  it('leaves an element whose properties were never assigned before upgrade on its defaults', async () => {
    const name = nextTag();
    const element = document.createElement(name) as Probe;
    document.body.append(element);
    try {
      defineProbe(name);
      await element.updateComplete;
      expect(element.total).to.equal(0);
      expect(element.label).to.equal('default');
      expect(element.open).to.equal(false);
    } finally {
      element.remove();
    }
  });

  it('replays both single-key and multi-key pre-update property writes accurately after upgrade', async () => {
    const singleTag = nextTag();
    const single = document.createElement(singleTag) as Probe;
    single.total = 1;
    document.body.append(single);
    try {
      defineProbe(singleTag);
      single.total = 42;
      await single.updateComplete;
      expect(single.total).to.equal(42);
    } finally {
      single.remove();
    }

    const multiTag = nextTag();
    const multi = document.createElement(multiTag) as Probe;
    multi.total = 1;
    multi.label = 'early';
    multi.open = false;
    document.body.append(multi);
    try {
      defineProbe(multiTag);
      multi.total = 99;
      multi.label = 'second-key';
      multi.open = true;
      await multi.updateComplete;
      expect([multi.total, multi.label, multi.open]).to.deep.equal([99, 'second-key', true]);
    } finally {
      multi.remove();
    }
  });
});

describe('LyraElement hydration and deferred-locale helpers', () => {
  it('classifies serverless data values safely including collections, DOM nodes and revoked proxies', () => {
    expect(isEmptySetOrMap(new Set())).to.equal(true);
    expect(isEmptySetOrMap(new Map())).to.equal(true);
    expect(isEmptySetOrMap(new Set([1]))).to.equal(false);
    expect(isEmptySetOrMap(new Map([['a', 1]]))).to.equal(false);
    expect(isEmptySetOrMap({})).to.equal(false);

    expect(hasServerlessDataValue(() => null)).to.equal(false);
    expect(hasServerlessDataValue(() => 'text')).to.equal(false);
    expect(hasServerlessDataValue(() => document.createElement('div'))).to.equal(false);
    expect(hasServerlessDataValue(() => [])).to.equal(false);
    expect(hasServerlessDataValue(() => new Set())).to.equal(false);
    expect(hasServerlessDataValue(() => new Map())).to.equal(false);
    expect(hasServerlessDataValue(() => ({ a: 1 }))).to.equal(true);
    expect(hasServerlessDataValue(() => [1])).to.equal(true);

    const revoked = Proxy.revocable({}, {});
    revoked.revoke();
    expect(hasServerlessDataValue(() => revoked.proxy)).to.equal(false);
    expect(hasServerlessDataValue(() => { throw new Error('boom'); })).to.equal(false);
  });

  it('discards server shadow markup while preserving a leading style element', () => {
    const frag = document.createDocumentFragment();
    const style = document.createElement('style');
    const div = document.createElement('div');
    frag.append(style, div, document.createTextNode('stale'));
    discardServerMarkup(frag);
    expect(frag.childNodes.length).to.equal(1);
    expect(frag.firstChild === style).to.equal(true);
  });

  it('detects preceding lit-node markers and hydrated Lit ancestors', () => {
    const root = document.createElement('div');
    const comment = document.createComment('lit-node 0');
    const target = document.createElement('span');
    root.append(comment, document.createTextNode('   '), target);
    expect(hasPrecedingLitNodeMarker(target)).to.equal(true);
    expect(hasHydratedLitAncestor(target)).to.equal(false);
    (root as unknown as { _$litPart$?: unknown })._$litPart$ = {};
    expect(hasHydratedLitAncestor(target)).to.equal(true);
    root.insertBefore(document.createElement('i'), target);
    expect(hasPrecedingLitNodeMarker(target)).to.equal(false);
  });

  it('detects non-default locale ancestors and upgrades deferred hosts on locale activation', () => {
    const outer = document.createElement('div');
    const child = document.createElement('span');
    outer.append(child);
    document.body.append(outer);
    try {
      expect(hasNonDefaultLocaleAncestor(child)).to.equal(false);
      outer.setAttribute('lang', 'en');
      expect(hasNonDefaultLocaleAncestor(child)).to.equal(false);
      outer.setAttribute('lang', '');
      expect(hasNonDefaultLocaleAncestor(child)).to.equal(false);
      outer.setAttribute('lang', 'fr');
      expect(hasNonDefaultLocaleAncestor(child)).to.equal(true);
      outer.removeAttribute('lang');
      outer.setAttribute('locale', 'de');
      expect(hasNonDefaultLocaleAncestor(child)).to.equal(true);
      const hostile = { getRootNode() { throw new Error('blocked'); } } as unknown as Element;
      expect(hasNonDefaultLocaleAncestor(hostile)).to.equal(true);
    } finally {
      outer.remove();
    }

    const previous = getLyraLocale();
    const upgraded: boolean[] = [];
    const probe = { ownerDocument: document, upgradeDeferredLocaleSubscription(fromActive: boolean) { upgraded.push(fromActive); } };
    const removed = { ownerDocument: document, upgradeDeferredLocaleSubscription() { upgraded.push(false); } };
    enrollDeferredLocaleHost(probe);
    enrollDeferredLocaleHost(removed);
    removeDeferredLocaleHost(removed);
    try {
      setLyraLocale(previous === 'en' ? 'en-US' : 'en');
      expect(upgraded).to.deep.equal([true]);
    } finally {
      setLyraLocale(previous);
    }
  });
});
