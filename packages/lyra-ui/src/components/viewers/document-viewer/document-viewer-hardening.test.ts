import { expect, fixture, html, waitUntil } from '@open-wc/testing';
// Deliberately no static `lr-document-preview` import: the first test needs the fallback preview to
// register lazily, exactly as it does for an application that imports only the viewer.
import '../../lr-document-viewer.js';
import type { LyraDocumentViewer } from '../../lr-document-viewer.js';
import { LyraDocumentViewer as LyraDocumentViewerClass } from './document-viewer.class.js';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import {
  clearDocumentRenderers,
  createDocumentRendererAdapter,
  type LyraDocumentFile,
} from './registry.js';

afterEach(() => {
  clearDocumentRenderers();
});

function nextAnchorResult(el: HTMLElement, timeout = 3000): Promise<boolean | 'timeout'> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve('timeout'), timeout);
    el.addEventListener('lr-anchor-result', (event) => {
      clearTimeout(timer);
      resolve((event as CustomEvent<{ found: boolean }>).detail.found);
    }, { once: true });
  });
}

describe('lr-document-viewer hardening', () => {
  it('reports a fallback anchor result after the lazily registered preview upgrades', async () => {
    const el = document.createElement('lr-document-viewer') as LyraDocumentViewer;
    el.name = 'scan.png';
    el.mimeType = 'image/png';
    el.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    el.highlights = [{ id: 'region', anchor: { kind: 'region', rect: { x: 1, y: 1, width: 20, height: 20 } } }];
    el.anchor = 'region';
    el.inline = true;
    const result = nextAnchorResult(el);
    expect(customElements.get('lr-document-preview') === undefined, 'the preview is not registered yet').to.equal(true);
    document.body.append(el);
    try {
      // Asking before the preview upgrades would report `false` for a region it does contain.
      expect(await result).to.equal(true);
    } finally {
      el.remove();
    }
  });

  it('names the modal dialog with the file name as its visible heading', async () => {
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer open name="report.pdf" mime-type="application/x-none"></lr-document-viewer>
    `);
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector('lr-dialog')!;
    await (dialog as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    const heading = dialog.shadowRoot!.querySelector('[part~="heading"]');
    expect(heading?.textContent?.trim()).to.equal('report.pdf');
  });

  it('keeps the localized viewer label as the visible heading without a file name', async () => {
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer open mime-type="application/x-none"
        .strings=${{ documentViewerLabel: 'Localized viewer' }}></lr-document-viewer>
    `);
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector('lr-dialog')!;
    await (dialog as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    expect(dialog.shadowRoot!.querySelector('[part~="heading"]')?.textContent?.trim()).to.equal('Localized viewer');
  });

  it('forwards strings overrides to the composed dialog and fallback preview', async () => {
    const strings = { download: 'Fetch file', documentViewerLabel: 'Viewer' };
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer open mime-type="application/x-none" .strings=${strings}></lr-document-viewer>
    `);
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector('lr-dialog') as HTMLElement & { strings: Record<string, unknown> };
    const preview = el.shadowRoot!.querySelector('lr-document-preview') as HTMLElement & { strings: Record<string, unknown> };
    expect(dialog.strings['download']).to.equal('Fetch file');
    expect(preview.strings['download']).to.equal('Fetch file');
  });

  it('waits for a lazily loading renderer before searching', async () => {
    class SearchableRenderer extends HTMLElement {
      async search(): Promise<number> { return 3; }
      async searchNext(): Promise<boolean> { return true; }
      async searchPrevious(): Promise<boolean> { return true; }
      clearSearch(): void {}
    }
    if (!customElements.get('x-dv-hardening-searchable')) customElements.define('x-dv-hardening-searchable', SearchableRenderer);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const registry = new Map([
      ['application/x-lazy-search', {
        capabilities: { search: true },
        load: async () => {
          await gate;
          return { render: () => html`<x-dv-hardening-searchable></x-dv-hardening-searchable>` };
        },
      }],
    ]);
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer inline mime-type="application/x-lazy-search" src="https://example.test/a"
        .registry=${registry}></lr-document-viewer>
    `);
    const count = el.search('needle');
    setTimeout(release, 20);
    expect(await count).to.equal(3);
  });

  it('reads each renderer payload discriminator field once', async () => {
    const reads = { kind: 0, format: 0, camera: 0 };
    const payload = {
      get kind() { reads.kind++; return 'model' as const; },
      get format() { reads.format++; return 'glb' as const; },
      get camera() { reads.camera++; return undefined; },
      file: { name: 'm.glb', mimeType: 'model/gltf-binary', src: 'https://example.test/m.glb' },
    };
    const el = document.createElement('lr-document-viewer') as LyraDocumentViewer;
    el.payload = payload;
    expect(reads).to.deep.equal({ kind: 1, format: 1, camera: 1 });
    expect(el.payload?.kind).to.equal('model');
  });

  it('contains a hostile scalar anchor and still reports a definite result', async () => {
    const proxy = { get kind(): string { throw new Error('hostile anchor'); }, page: 1 };
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer inline mime-type="application/x-anchor-capable" src="https://example.test/a"
        .registry=${new Map([['application/x-anchor-capable', {
          capabilities: { anchors: ['page'] as const },
          render: () => html`<p>rendered</p>`,
        }]])}></lr-document-viewer>
    `);
    const result = nextAnchorResult(el);
    el.anchor = proxy as never;
    expect(await result).to.equal(false);
  });

  it('merges the host worker source into a URL-backed payload given to an adapted renderer', async () => {
    let received: string | undefined = 'unset';
    const adapter = createDocumentRendererAdapter({
      kind: 'document',
      adapt: (file, supplied) => supplied?.kind === 'document' ? supplied : { kind: 'document', file },
      capabilities: () => undefined,
      render: (payload) => {
        received = payload.file.workerSrc;
        return html`<p>adapted</p>`;
      },
    });
    await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer inline worker-src="https://example.test/pdf.worker.js"
        .registry=${new Map([['application/x-adapted', { adapter }]])}
        .payload=${{ kind: 'document', file: { name: 'a', mimeType: 'application/x-adapted', src: 'https://example.test/a' } }}
      ></lr-document-viewer>
    `);
    expect(received).to.equal('https://example.test/pdf.worker.js');
  });

  it('dispatches a native Map registry by normalized MIME essence', async () => {
    let rendered: LyraDocumentFile | undefined;
    const registry = new Map([
      ['Application/X-Mixed-Case', { render: (file: LyraDocumentFile) => { rendered = file; return html`<p id="mixed">ok</p>`; } }],
    ]);
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer inline mime-type="application/x-mixed-case; charset=utf-8" src="https://example.test/a"
        .registry=${registry}></lr-document-viewer>
    `);
    await waitUntil(() => el.shadowRoot!.querySelector('#mixed') !== null, 'mixed-case registry key did not dispatch');
    expect(rendered?.mimeType).to.equal('application/x-mixed-case; charset=utf-8');
  });

  it('does not run a search meant for a replaced document against its successor', async () => {
    const searched: string[] = [];
    class SwapRenderer extends HTMLElement {
      async search(query: string): Promise<number> { searched.push(query); return 5; }
      async searchNext(): Promise<boolean> { searched.push('next'); return true; }
      async searchPrevious(): Promise<boolean> { searched.push('previous'); return true; }
      clearSearch(): void {}
    }
    if (!customElements.get('x-dv-hardening-swap')) customElements.define('x-dv-hardening-swap', SwapRenderer);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const render = () => html`<x-dv-hardening-swap></x-dv-hardening-swap>`;
    const registry = new Map([
      ['application/x-swap-lazy', { capabilities: { search: true }, load: async () => { await gate; return { render }; } }],
      ['application/x-swap-sync', { capabilities: { search: true }, render }],
    ]);
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer inline mime-type="application/x-swap-lazy" src="https://example.test/a"
        .registry=${registry}></lr-document-viewer>
    `);
    const step = el.searchNext();
    const count = el.search('meant for a');
    // Both calls are now waiting for the first document's renderer.
    await new Promise((resolve) => setTimeout(resolve, 20));
    el.mimeType = 'application/x-swap-sync';
    el.src = 'https://example.test/b';
    await el.updateComplete;
    release();
    expect(await count).to.equal(0);
    expect(await step).to.equal(false);
    expect(searched).to.deep.equal([]);
    expect(await el.search('meant for b')).to.equal(5);
  });

  it('ignores same-reference highlight reassignments, clears synced strings on reset, and tolerates plain non-strings renderers', async () => {
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer inline mime-type="application/x-none" src="https://example.test/a"></lr-document-viewer>
    `);
    await el.updateComplete;
    const list = [{ id: 'h1', anchor: { kind: 'page' as const, page: 1 } }];
    el.highlights = list;
    const snapshot = el.highlights;
    el.highlights = list;
    expect(el.highlights).to.equal(snapshot);
    el.highlights = snapshot;
    expect(el.highlights).to.equal(snapshot);

    // Sync strings to fallback preview then reset strings back to empty overrides.
    el.strings = { download: 'Fetch now' };
    await el.updateComplete;
    const preview = el.shadowRoot!.querySelector('lr-document-preview') as HTMLElement & { strings?: Record<string, unknown> };
    expect(preview.strings?.['download']).to.equal('Fetch now');
    el.strings = {};
    await el.updateComplete;
    expect(preview.strings?.['download']).to.equal(undefined);

    // Custom renderer returning a plain HTML element without a `strings` property (!supportsStrings).
    el.registry = new Map([['application/x-plain-el', { render: () => html`<p id="plain-target">Plain</p>` }]]);
    el.mimeType = 'application/x-plain-el';
    await waitUntil(() => el.shadowRoot!.querySelector('#plain-target') !== null);
    expect(el.shadowRoot!.querySelector('#plain-target')!.textContent).to.equal('Plain');
  });

  it('suppresses resolution errors and anchor results when disconnected mid-failure and handles un-upgraded fallback previews', async () => {
    // 1. Throwing renderer that disconnects, closes, or supersedes before throwing exits failResolution() early (L694),
    //    while a normal throwing renderer still emits lr-render-error.
    const errors: unknown[] = [];
    const runFailCase = async (setup: (node: LyraDocumentViewer) => void): Promise<void> => {
      const node = document.createElement('lr-document-viewer') as LyraDocumentViewer;
      node.inline = true;
      node.mimeType = 'application/x-fail-case';
      node.src = 'https://example.test/fail';
      node.registry = new Map([
        ['application/x-fail-case', {
          render: () => {
            setup(node);
            throw new Error('render boom');
          },
        }],
      ]);
      node.addEventListener('lr-render-error', (event) => errors.push(event));
      document.body.append(node);
      await node.updateComplete;
      await Promise.resolve();
      node.remove();
    };
    await runFailCase((node) => { node.remove(); });
    expect(errors.length).to.equal(0);
    await runFailCase((node) => { node.inline = false; });
    expect(errors.length).to.equal(0);
    await runFailCase(() => {});
    expect(errors.length).to.equal(1);

    // 2. Rejecting lazy renderer with file.anchor set: disconnecting inside lr-render-error causes finishAnchorResult() to exit early (L717).
    const anchorEvents: unknown[] = [];
    let renderErrors = 0;
    const elLazyFail = document.createElement('lr-document-viewer') as LyraDocumentViewer;
    elLazyFail.inline = true;
    elLazyFail.mimeType = 'application/x-lazy-fail';
    elLazyFail.src = 'https://example.test/lazy';
    elLazyFail.anchor = 'region';
    elLazyFail.registry = new Map([['application/x-lazy-fail', {
      load: () => Promise.reject(new Error('lazy load failed')),
    }]]);
    elLazyFail.addEventListener('lr-render-error', () => {
      renderErrors += 1;
      elLazyFail.remove();
    });
    elLazyFail.addEventListener('lr-anchor-result', (event) => anchorEvents.push(event));
    document.body.append(elLazyFail);
    try {
      await waitUntil(() => renderErrors === 1, 'lazy render error did not fire');
      await Promise.resolve();
      expect(anchorEvents.length).to.equal(0);
    } finally {
      elLazyFail.remove();
    }

    // 3. Fallback preview without upgraded scrollToAnchor returns false cleanly (L757).
    if (supportsScopedRegistries()) {
      const scope = createScopedRegistry({ 'lr-document-viewer': LyraDocumentViewerClass });
      const scoped = scope.createElement('lr-document-viewer') as unknown as LyraDocumentViewer;
      scoped.inline = true;
      scoped.mimeType = 'application/x-none';
      scoped.src = 'https://example.test/unupgraded';
      document.body.append(scoped);
      try {
        await scoped.updateComplete;
        const preview = scoped.shadowRoot!.querySelector<HTMLElement & { scrollToAnchor?: unknown }>('lr-document-preview');
        expect(preview !== null).to.equal(true);
        expect(typeof preview!.scrollToAnchor).to.equal('undefined');
        expect(await scoped.scrollToAnchor({ kind: 'page', page: 1 })).to.equal(false);
      } finally {
        scoped.remove();
      }
    }
  });

  it('rejects malformed blob download URLs and blocks native link opening when lr-link-activate changes payload.data, payload.src, data, or src', async () => {
    const registry = new Map([
      ['application/x-link-body', {
        render: () => html`<div>
          <a id="bad-blob" href="blob://[invalid" download>Broken blob</a>
          <a id="ext-link" href="https://example.test/target">External</a>
        </div>`,
      }],
    ]);
    const origOpen = window.open;
    const opened: string[] = [];
    window.open = ((url?: string | URL) => {
      opened.push(String(url ?? ''));
      return null;
    }) as typeof window.open;
    try {
      const el = await fixture<LyraDocumentViewer>(html`
        <lr-document-viewer inline links="native" .registry=${registry}></lr-document-viewer>
      `);
      const activated: string[] = [];
      let mutateOnActivate: (() => void) | undefined;
      el.addEventListener('lr-link-activate', (event) => {
        activated.push((event as CustomEvent<{ href: string }>).detail.href);
        const mutate = mutateOnActivate;
        mutateOnActivate = undefined;
        mutate?.();
      });

      // 1. payload.file.data source: malformed blob://[invalid download is prevented, unchanged source opens natively,
      //    and mutating payload.file.data during lr-link-activate suppresses window.open.
      el.payload = {
        kind: 'document',
        file: { name: 'a.bin', mimeType: 'application/x-link-body', data: new Blob(['hello'], { type: 'application/x-link-body' }) },
      };
      await waitUntil(() => el.shadowRoot!.querySelector('#bad-blob') !== null);
      const badClick = new MouseEvent('click', { button: 0, bubbles: true, composed: true, cancelable: true });
      el.shadowRoot!.querySelector<HTMLAnchorElement>('#bad-blob')!.dispatchEvent(badClick);
      expect(badClick.defaultPrevented).to.equal(true);
      el.shadowRoot!.querySelector<HTMLAnchorElement>('#ext-link')!.click();
      expect(opened).to.deep.equal(['https://example.test/target']);

      mutateOnActivate = () => {
        el.payload = {
          kind: 'document',
          file: { name: 'a2.bin', mimeType: 'application/x-link-body', data: new Blob(['replaced'], { type: 'application/x-link-body' }) },
        };
      };
      el.shadowRoot!.querySelector<HTMLAnchorElement>('#ext-link')!.click();
      expect(opened.length).to.equal(1);

      // 2. payload.file.src source: mutating payload.file.src during lr-link-activate suppresses window.open.
      el.payload = {
        kind: 'document',
        file: { name: 'b.bin', mimeType: 'application/x-link-body', src: 'https://example.test/b1' },
      };
      await el.updateComplete;
      mutateOnActivate = () => {
        el.payload = {
          kind: 'document',
          file: { name: 'b2.bin', mimeType: 'application/x-link-body', src: 'https://example.test/b2' },
        };
      };
      el.shadowRoot!.querySelector<HTMLAnchorElement>('#ext-link')!.click();
      expect(opened.length).to.equal(1);

      // 3. local data source: mutating data during lr-link-activate suppresses window.open.
      el.payload = undefined;
      el.mimeType = 'application/x-link-body';
      el.data = new Blob(['local-1'], { type: 'application/x-link-body' });
      await el.updateComplete;
      mutateOnActivate = () => {
        el.data = new Blob(['local-2'], { type: 'application/x-link-body' });
      };
      el.shadowRoot!.querySelector<HTMLAnchorElement>('#ext-link')!.click();
      expect(opened.length).to.equal(1);

      // 4. plain src source: mutating src during lr-link-activate suppresses window.open, while unchanged opens natively.
      el.data = null;
      el.src = 'https://example.test/c1';
      await el.updateComplete;
      mutateOnActivate = () => {
        el.src = 'https://example.test/c2';
      };
      el.shadowRoot!.querySelector<HTMLAnchorElement>('#ext-link')!.click();
      expect(opened.length).to.equal(1);
      await el.updateComplete;
      el.shadowRoot!.querySelector<HTMLAnchorElement>('#ext-link')!.click();
      expect(opened).to.deep.equal(['https://example.test/target', 'https://example.test/target']);
      expect(activated.length).to.equal(6);
    } finally {
      window.open = origOpen;
    }
  });
});
