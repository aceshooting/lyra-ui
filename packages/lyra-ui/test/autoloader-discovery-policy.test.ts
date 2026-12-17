import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { AUTOLOADER_PENDING_ATTRIBUTE, discover, start, type AutoloadableTagName } from '../src/autoloader.js';
import { constructorForTag, createScopedRegistry, override } from './autoloader-fixtures.js';

export function registerAutoloaderDiscoveryPolicyTests(): void {
  it('loads peer-free phone input and fixed-glyph composites with the default policy', async () => {
    const tags = ['lr-phone-input', 'lr-command-palette', 'lr-condition-builder'] as const;
    const calls = new Map<AutoloadableTagName, number>();
    for (const tag of tags) {
      override(tag, async () => {
        calls.set(tag, (calls.get(tag) ?? 0) + 1);
        return constructorForTag();
      });
    }
    const root = await fixture<HTMLElement>(html`
      <div>
        <lr-phone-input></lr-phone-input>
        <lr-command-palette></lr-command-palette>
        <lr-condition-builder></lr-condition-builder>
      </div>
    `);

    expect((await discover(root)).join(',')).to.equal(tags.join(','));
    for (const tag of tags) {
      expect(calls.get(tag)).to.equal(1);
      expect(customElements.get(tag)).to.be.a('function');
    }
  });

  it('loads the base flag without requiring its separately registered asset peer', async () => {
    const tag = 'lr-flag';
    let calls = 0;
    override(tag, async () => {
      calls += 1;
      return constructorForTag();
    });
    const root = await fixture<HTMLElement>(html`<div><lr-flag></lr-flag></div>`);

    expect((await discover(root)).join(',')).to.equal(tag);
    expect(calls).to.equal(1);
    expect(customElements.get(tag)).to.be.a('function');
  });

  it('requires every peer for a multi-peer tag and accepts the explicit all policy', async () => {
    const tag = 'lr-email-viewer';
    let calls = 0;
    override(tag, async () => {
      calls += 1;
      return constructorForTag();
    });
    const root = await fixture<HTMLElement>(html`<div><lr-email-viewer></lr-email-viewer></div>`);

    expect(await discover(root, { optionalPeers: ['dompurify'] })).to.deep.equal([]);
    expect(calls).to.equal(0);
    await discover(root, { optionalPeers: 'all' });
    expect(calls).to.equal(1);
    expect(customElements.get(tag)).to.be.a('function');
  });

  it('loads a tag whose optional peers only add to it, and needs just the minimum of the others', async () => {
    const probe = async (tag: AutoloadableTagName, optionalPeers?: readonly string[]): Promise<boolean> => {
      override(tag, async () => constructorForTag());
      const host = await fixture<HTMLElement>(html`<section></section>`);
      const shadow = host.attachShadow({ mode: 'open' });
      const registry = createScopedRegistry();
      Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: registry });
      shadow.append(document.createElement(tag));
      try {
        await discover(host, optionalPeers === undefined ? undefined : { optionalPeers });
        return typeof registry.get(tag) === 'function';
      } finally {
        delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
      }
    };

    for (const tag of [
      'lr-icon', 'lr-icon-button', 'lr-combobox', 'lr-description-list', 'lr-help', 'lr-image-viewer',
      'lr-video', 'lr-video-playlist', 'lr-data-view', 'lr-code-block', 'lr-dashboard-grid',
    ] as const) {
      expect(await probe(tag), `${tag} with the default policy`).to.equal(true);
    }
    for (const [tag, partial, minimum] of [
      ['lr-map', ['dompurify'], ['@aceshooting/lyra-map']],
      ['lr-map', [], ['maplibre-gl']],
      ['lr-geojson-viewer', ['@aceshooting/lyra-map'], ['maplibre-gl']],
      ['lr-line-chart', ['chartjs-plugin-zoom'], ['chart.js']],
      ['lr-markdown-core', ['marked'], ['marked', 'dompurify']],
    ] as const) {
      expect(await probe(tag), `${tag} with the default policy`).to.equal(false);
      expect(await probe(tag, partial), `${tag} with ${partial.join(', ')}`).to.equal(false);
      expect(await probe(tag, minimum), `${tag} with ${minimum.join(', ')}`).to.equal(true);
    }
  });

  it('accepts any one whole interchangeable peer group for the spreadsheet viewer', async () => {
    const tag = 'lr-spreadsheet-viewer';
    let calls = 0;
    override(tag, async () => {
      calls += 1;
      return constructorForTag();
    });
    const loads = async (optionalPeers?: readonly string[] | ReadonlySet<string>): Promise<boolean> => {
      const host = await fixture<HTMLElement>(html`<section></section>`);
      const shadow = host.attachShadow({ mode: 'open' });
      const registry = createScopedRegistry();
      Object.defineProperty(shadow, 'customElementRegistry', { configurable: true, value: registry });
      shadow.append(document.createElement(tag));
      try {
        const discovered = await discover(host, optionalPeers === undefined ? undefined : { optionalPeers });
        expect(discovered.length).to.equal(typeof registry.get(tag) === 'function' ? 1 : 0);
        return typeof registry.get(tag) === 'function';
      } finally {
        delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
      }
    };

    expect(await loads(), 'default policy').to.equal(false);
    expect(await loads(['fflate']), 'half of the built-in reader group').to.equal(false);
    expect(await loads(['saxes', 'dompurify']), 'the other half beside an unrelated peer').to.equal(false);
    expect(calls).to.equal(0);
    expect(await loads(['xlsx']), 'SheetJS alone').to.equal(true);
    expect(await loads(['fflate', 'saxes']), 'the built-in reader group').to.equal(true);
    expect(await loads(new Set(['saxes', 'fflate', 'xlsx'])), 'both groups').to.equal(true);
    // The constructor module loads once and is then reused for every registry that qualifies.
    expect(calls).to.equal(1);
    expect(customElements.get(tag)).to.equal(undefined);
  });

  it('rejects malformed optional-peer policies before observing or loading', async () => {
    const root = await fixture<HTMLElement>(html`<div></div>`);
    const missingIterator = { has: () => true };
    for (const optionalPeers of [[''], [' dompurify'], [123], missingIterator, 1] as unknown[]) {
      let message = '';
      try {
        await discover(root, { optionalPeers: optionalPeers as never });
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message).to.include('optionalPeers');
    }
  });

  it('rejects a deeply nested open-shadow tree at the configured iterative depth ceiling', async () => {
    const root = document.createDocumentFragment();
    let parent: DocumentFragment | ShadowRoot = root;
    for (let depth = 0; depth < 300; depth += 1) {
      const host = document.createElement('div');
      parent.append(host);
      parent = host.attachShadow({ mode: 'open' });
    }

    let error: unknown;
    try {
      await discover(root, { maxDepth: 64 });
    } catch (caught) {
      error = caught;
    }
    expect(error instanceof Error).to.equal(true);
    expect(error instanceof RangeError, 'not recursive stack exhaustion').to.equal(false);
    expect((error as Error).message).to.include('maxDepth');
  });

  it('caps concurrent first-update discovery work', async () => {
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    registry.define('lr-tag', constructorForTag());
    let active = 0;
    let maximum = 0;
    try {
      for (let index = 0; index < 24; index += 1) {
        const element = document.createElement('lr-tag');
        Object.defineProperty(element, 'updateComplete', {
          configurable: true,
          get() {
            active += 1;
            maximum = Math.max(maximum, active);
            return new Promise<void>((resolve) => {
              setTimeout(() => {
                active -= 1;
                resolve();
              }, 5);
            });
          },
        });
        shadow.append(element);
      }

      await discover(host, { maxConcurrency: 4 });
      expect(maximum).to.be.at.most(4);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('reports an observer-driven traversal ceiling without launching partial discovery', async () => {
    const tag = 'lr-badge';
    let loads = 0;
    override(tag, async () => {
      loads += 1;
      return constructorForTag();
    });
    const root = await fixture<HTMLElement>(html`<div></div>`);
    const shadow = root.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });
    let detail: { limit?: string; maximum?: number } | undefined;
    root.addEventListener('lr-autoload-traversal-error', (event) => {
      detail = (event as CustomEvent<{ limit: string; maximum: number }>).detail;
    });
    try {
      await start(root, { events: true, maxElements: 3 });

      const subtree = document.createElement('section');
      subtree.append(document.createElement(tag), ...Array.from({ length: 4 }, () => document.createElement('span')));
      shadow.append(subtree);
      await waitUntil(() => detail !== undefined, 'limit event dispatched');

      expect(detail?.limit).to.equal('maxElements');
      expect(detail?.maximum).to.equal(3);
      expect(loads).to.equal(0);
      expect(registry.get(tag)).to.equal(undefined);
      expect(subtree.querySelector(tag)!.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('charges observer ancestry work to maxWork and emits the traversal failure', async () => {
    const tag = 'lr-rating';
    let loads = 0;
    override(tag, async () => {
      loads += 1;
      return constructorForTag();
    });
    const host = await fixture<HTMLElement>(html`<section></section>`);
    const shadow = host.attachShadow({ mode: 'open' });
    const registry = createScopedRegistry();
    Object.defineProperty(shadow, 'customElementRegistry', {
      configurable: true,
      value: registry,
    });

    try {
      await start(shadow, { events: true, maxWork: 1 });
      const traversalError = oneEvent(shadow, 'lr-autoload-traversal-error');
      const element = document.createElement(tag);
      shadow.append(element);
      const event = (await traversalError) as CustomEvent<{ limit: string; maximum: number }>;

      expect(event.detail.limit).to.equal('maxWork');
      expect(event.detail.maximum).to.equal(1);
      expect(loads).to.equal(0);
      expect(registry.get(tag)).to.equal(undefined);
      expect(element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE)).to.equal(false);
    } finally {
      delete (shadow as unknown as Record<string, unknown>)['customElementRegistry'];
    }
  });

  it('rejects invalid traversal and concurrency ceilings before walking the tree', async () => {
    for (const options of [
      { maxElements: -1 },
      { maxRoots: Number.NaN },
      { maxDepth: Number.POSITIVE_INFINITY },
      { maxWork: 1.5 },
      { maxConcurrency: 0 },
      { maxConcurrency: 1.5 },
      { maxConcurrency: Number.NaN },
    ]) {
      let error: unknown;
      try {
        await discover(document.createDocumentFragment(), options);
      } catch (caught) {
        error = caught;
      }
      expect(error instanceof RangeError).to.equal(true);
    }
  });

  it('accepts a structural ReadonlySet from outside the ambient Set realm', async () => {
    const tag = 'lr-emoji-picker';
    let calls = 0;
    override(tag, async () => {
      calls += 1;
      return constructorForTag();
    });
    const root = await fixture<HTMLElement>(html`<div><lr-emoji-picker></lr-emoji-picker></div>`);
    class StructuralPeers implements ReadonlySet<string> {
      readonly size = 1;

      has(peer: string): boolean {
        return peer === 'emoji-picker-element-data';
      }

      forEach(
        callback: (value: string, key: string, set: ReadonlySet<string>) => void,
        thisArg?: unknown,
      ): void {
        callback.call(thisArg, 'emoji-picker-element-data', 'emoji-picker-element-data', this);
      }

      *entries() {
        yield ['emoji-picker-element-data', 'emoji-picker-element-data'] as [string, string];
        return undefined;
      }

      *keys() {
        yield 'emoji-picker-element-data';
        return undefined;
      }

      values() {
        return this.keys();
      }

      [Symbol.iterator]() {
        return this.values();
      }
    }
    const peers = new StructuralPeers();

    await discover(root, { optionalPeers: peers });
    expect(calls).to.equal(1);
    expect(customElements.get(tag)).to.be.a('function');
  });
}
