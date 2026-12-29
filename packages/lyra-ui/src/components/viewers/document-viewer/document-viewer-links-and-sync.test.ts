import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import '../../lr-document-viewer.js';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import type { LyraDocumentViewer, LyraViewerLinks } from '../../lr-document-viewer.js';
import { clearDocumentRenderers, createDocumentRendererRegistry } from './registry.js';

let syncTagSeq = 0;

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

describe('lr-document-viewer renderer prop sync, raw link interception, and stale resolution guards', () => {
  it('restores a renderer original links policy and clears synced strings when cleared on the viewer', async () => {
    const tagWithDefault = 'x-dv-sync-links-default';
    if (!customElements.get(tagWithDefault)) {
      customElements.define(tagWithDefault, class extends HTMLElement {
        links: LyraViewerLinks = 'off';
        strings: Record<string, string> | undefined = undefined;
      });
    }
    const tagWithoutDefault = 'x-dv-sync-links-undef';
    if (!customElements.get(tagWithoutDefault)) {
      customElements.define(tagWithoutDefault, class extends HTMLElement {
        links: LyraViewerLinks | undefined = undefined;
      });
    }

    const registry = createDocumentRendererRegistry([
      ['text/x-default-links', { render: () => html`<x-dv-sync-links-default></x-dv-sync-links-default>` }],
      ['text/x-undef-links', { render: () => html`<x-dv-sync-links-undef></x-dv-sync-links-undef>` }],
    ]);

    const viewer = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        inline
        links="native"
        name="a.txt"
        mime-type="text/x-default-links"
        src="https://example.test/a.txt"
        .strings=${{ download: 'Grab' }}
        .registry=${registry}
      ></lr-document-viewer>
    `);
    await viewer.updateComplete;

    const child = viewer.shadowRoot!.querySelector(tagWithDefault) as HTMLElement & {
      links?: LyraViewerLinks;
      strings?: Record<string, string>;
    };
    expect(child.links).to.equal('native');
    expect(child.strings?.['download']).to.equal('Grab');

    // Clearing links restores the child's saved original policy; clearing strings clears the override.
    viewer.links = undefined;
    (viewer as unknown as { strings?: Record<string, string> }).strings = undefined;
    await viewer.updateComplete;
    expect(child.links).to.equal('off');
    expect(child.strings?.['download']).to.equal(undefined);
    viewer.setAttribute('links', 'native');
    await viewer.updateComplete;
    expect(child.links).to.equal('native');
    viewer.removeAttribute('links');
    await viewer.updateComplete;
    expect(viewer.links).to.equal(undefined);
    expect(child.links).to.equal('off');

    // A child that started without a mode gets that back, through the property and the attribute.
    viewer.mimeType = 'text/x-undef-links';
    viewer.links = 'event';
    await viewer.updateComplete;
    const undefChild = viewer.shadowRoot!.querySelector(tagWithoutDefault) as HTMLElement & {
      links?: LyraViewerLinks;
    };
    expect(undefChild.links).to.equal('event');
    viewer.links = undefined;
    await viewer.updateComplete;
    expect(undefChild.links).to.equal(undefined);
    viewer.setAttribute('links', 'native');
    await viewer.updateComplete;
    expect(undefChild.links).to.equal('native');
    viewer.removeAttribute('links');
    await viewer.updateComplete;
    expect(undefChild.links).to.equal(undefined);
  });

  it('synchronizes strings and links after a lazily registered custom renderer element upgrades', async () => {
    const seq = ++syncTagSeq;
    const tagActive = `x-dv-deferred-upgrade-active-${seq}`;
    const tagDetached = `x-dv-deferred-upgrade-detached-${seq}`;
    const registry = createDocumentRendererRegistry([
      ['text/x-deferred-a', { render: () => staticHtml`<${unsafeStatic(tagActive)}></${unsafeStatic(tagActive)}>` }],
      ['text/x-deferred-b', { render: () => staticHtml`<${unsafeStatic(tagDetached)}></${unsafeStatic(tagDetached)}>` }],
    ]);

    const viewer = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        inline
        links="event"
        name="deferred.txt"
        mime-type="text/x-deferred-a"
        src="https://example.test/deferred.txt"
        .strings=${{ download: 'Fetch' }}
        .registry=${registry}
      ></lr-document-viewer>
    `);
    await viewer.updateComplete;

    // A second update before customElements.define hits the awaitedUpgradeElements guard without re-subscribing.
    viewer.name = 'deferred-renamed.txt';
    await viewer.updateComplete;

    customElements.define(tagActive, class extends HTMLElement {
      links: LyraViewerLinks = 'off';
      strings: Record<string, string> | undefined = undefined;
    });

    const upgraded = viewer.shadowRoot!.querySelector(tagActive) as HTMLElement & {
      links?: LyraViewerLinks;
      strings?: Record<string, string>;
    };
    await waitUntil(() => upgraded.links === 'event' && upgraded.strings?.['download'] === 'Fetch', 'post-upgrade sync');
    expect(upgraded.links).to.equal('event');
    expect(upgraded.strings?.['download']).to.equal('Fetch');

    // If the viewer disconnects before upgrade completes, the resolved callback becomes a safe no-op.
    viewer.mimeType = 'text/x-deferred-b';
    await viewer.updateComplete;
    const detachedChild = viewer.shadowRoot!.querySelector(tagDetached) as HTMLElement & { links?: LyraViewerLinks };
    viewer.remove();
    customElements.define(tagDetached, class extends HTMLElement {
      links: LyraViewerLinks = 'off';
    });
    customElements.upgrade(detachedChild);
    await new Promise((r) => setTimeout(r, 15));
    expect(detachedChild.links).to.equal('off');
  });

  it('enforces native, off, cancelable, re-entrant, auxclick, area/xlink, and passive URL link policies in body', async () => {
    const credentialUrl = ['https://', 'user', ':', 'pass', '@example.org/private'].join('');
    const registry = createDocumentRendererRegistry([
      ['text/x-all-links', {
        render: () => html`
          <div>
            <a id="https" href="https://example.org/doc">HTTPS</a>
            <a id="http" href="http://example.org/plain">HTTP</a>
            <a id="blank" href="   ">Blank</a>
            <a id="js" href="javascript:alert(1)">JS</a>
            <a id="mailto" href="mailto:reader@example.org">Mail</a>
            <a id="creds" href=${credentialUrl}>Creds</a>
            <button id="btn" type="button">Plain button</button>
            <map name="m"><area id="area" href="https://example.org/area-target" alt="Area" /></map>
            <svg width="20" height="20"><a id="svglink" xlink:href="https://example.org/svg-target"><rect width="20" height="20" /></a></svg>
            <math><mtext id="formula" href="https://example.org/formula">x</mtext></math>
          </div>
        `,
      }],
    ]);

    const viewer = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        inline
        links="native"
        name="links.html"
        mime-type="text/x-all-links"
        src="https://example.test/links.html"
        .registry=${registry}
      ></lr-document-viewer>
    `);
    await viewer.updateComplete;

    const opened: Array<[string | URL | undefined, string | undefined, string | undefined]> = [];
    const originalOpen = window.open;
    window.open = ((url?: string | URL, target?: string, features?: string) => {
      opened.push([url, target, features]);
      return null;
    }) as typeof window.open;

    try {
      const activated: string[] = [];
      let cancelNext = false;
      let onActivateHook: (() => void) | undefined;
      viewer.addEventListener('lr-link-activate', (event) => {
        activated.push(event.detail.href);
        if (cancelNext) event.preventDefault();
        onActivateHook?.();
      });

      const httpsLink = viewer.shadowRoot!.querySelector<HTMLAnchorElement>('#https')!;
      const httpLink = viewer.shadowRoot!.querySelector<HTMLAnchorElement>('#http')!;
      const area = viewer.shadowRoot!.querySelector<HTMLAreaElement>('#area')!;
      const svgLink = viewer.shadowRoot!.querySelector<Element>('#svglink')!;

      // 1. Native mode uncanceled opens in a new browsing context with noopener,noreferrer.
      httpsLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      expect(activated).to.deep.equal(['https://example.org/doc']);
      expect(opened).to.deep.equal([['https://example.org/doc', '_blank', 'noopener,noreferrer']]);

      // 2. Native mode canceled vetoes window.open.
      cancelNext = true;
      httpLink.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
      cancelNext = false;
      expect(activated.at(-1)).to.equal('http://example.org/plain');
      expect(opened.length).to.equal(1);

      const formula = viewer.shadowRoot!.querySelector('#formula')!;
      cancelNext = true;
      expect(formula.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))).to.equal(false);
      cancelNext = false;
      expect(activated.at(-1)).to.equal('https://example.org/formula');

      // 3. Re-entrant click during lr-link-activate does not double-activate; mutating links/inline/generation suppresses window.open.
      onActivateHook = () => {
        httpsLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
        viewer.links = 'event';
      };
      area.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      onActivateHook = undefined;
      expect(activated.at(-1)).to.equal('https://example.org/area-target');
      expect(opened.length).to.equal(1);

      // 4. SVG xlink:href link works; hiding the document inside the handler suppresses native window.open.
      viewer.links = 'native';
      await viewer.updateComplete;
      onActivateHook = () => {
        viewer.inline = false;
      };
      svgLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      onActivateHook = undefined;
      expect(activated.at(-1)).to.equal('https://example.org/svg-target');
      expect(opened.length).to.equal(1);

      // Restore inline view for remaining checks.
      viewer.inline = true;
      await viewer.updateComplete;
      let liveHttps = viewer.shadowRoot!.querySelector<HTMLAnchorElement>('#https')!;

      // A replaced document retires the link at once, before the update that loads the new one.
      const replacements: (() => void)[] = [
        () => { viewer.src = 'https://example.test/links-v2.html'; },
        () => { viewer.data = new Blob(['next'], { type: 'text/x-all-links' }); },
      ];
      for (const replace of replacements) {
        onActivateHook = replace;
        const before = activated.length;
        liveHttps.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
        onActivateHook = undefined;
        expect(activated.length).to.equal(before + 1);
        expect(opened.length).to.equal(1);
        await viewer.updateComplete;
        await waitUntil(() => viewer.shadowRoot!.querySelector('#https'), 'the new document is rendered');
        liveHttps = viewer.shadowRoot!.querySelector<HTMLAnchorElement>('#https')!;
      }

      // 5. Ignored events: non-Enter keydown, right-click, right-auxclick, already-prevented click, non-anchor click.
      const beforeIgnored = activated.length;
      liveHttps.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
      liveHttps.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 2 }));
      liveHttps.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 2 }));
      const prevented = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      prevented.preventDefault();
      liveHttps.dispatchEvent(prevented);
      viewer.shadowRoot!.querySelector<HTMLButtonElement>('#btn')!.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }),
      );

      // 6. Passive/unsafe URLs (blank, javascript:, mailto:, credentialed) do not emit lr-link-activate.
      for (const selector of ['#blank', '#js', '#mailto', '#creds']) {
        const node = viewer.shadowRoot!.querySelector<HTMLAnchorElement>(selector)!;
        const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
        node.addEventListener('click', (e) => e.preventDefault(), { once: true });
        node.dispatchEvent(click);
      }
      expect(activated.length).to.equal(beforeIgnored);

      // 7. links="off" prevents navigation and emits nothing.
      viewer.links = 'off';
      await viewer.updateComplete;
      const offClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      liveHttps.dispatchEvent(offClick);
      expect(offClick.defaultPrevented).to.equal(true);
      expect(activated.length).to.equal(beforeIgnored);

      // 8. Relative href inside an iframe with an about:blank base throws in new URL(safe, baseURI) and stays passive.
      const iframe = await fixture<HTMLIFrameElement>(html`<iframe srcdoc="<!doctype html><head><base href='about:blank'></head><body></body>"></iframe>`);
      await waitUntil(() => iframe.contentDocument?.baseURI === 'about:blank' && iframe.contentDocument?.body !== null, 'iframe ready');
      const iframeDoc = iframe.contentDocument!;
      const framedViewer = document.createElement('lr-document-viewer') as LyraDocumentViewer;
      iframeDoc.adoptNode(framedViewer);
      framedViewer.inline = true;
      framedViewer.mimeType = 'text/x-rel';
      framedViewer.registry = createDocumentRendererRegistry([
        ['text/x-rel', { render: () => html`<a id="rel" href="chapter-2.html">Chapter 2</a>` }],
      ]);
      const framedActivated: string[] = [];
      framedViewer.addEventListener('lr-link-activate', (e) => framedActivated.push(e.detail.href));
      iframeDoc.body.append(framedViewer);
      await framedViewer.updateComplete;
      const relLink = framedViewer.shadowRoot!.querySelector<HTMLAnchorElement>('#rel')!;
      relLink.addEventListener('click', (e) => e.preventDefault(), { once: true });
      relLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      expect(framedActivated).to.deep.equal([]);
    } finally {
      window.open = originalOpen;
    }
  });

  it('contains throwing-descriptor anchor proxies, stale anchor/scroll generations, data clearing, and highlights no-op writes', async () => {
    // 1. Proxy whose getOwnPropertyDescriptor trap throws hits isAnchorCapable's catch block.
    const throwingProxy = new Proxy({ kind: 'page', page: 1 }, {
      getOwnPropertyDescriptor() {
        throw new Error('hostile descriptor');
      },
    });
    const viewer = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        inline
        mime-type="application/x-capable"
        src="https://example.test/doc"
        .registry=${createDocumentRendererRegistry([
          ['application/x-capable', {
            capabilities: { anchors: ['page'] as const },
            render: () => html`<p>ready</p>`,
          }],
        ])}
      ></lr-document-viewer>
    `);
    const proxyResult = nextAnchorResult(viewer);
    viewer.anchor = throwingProxy as never;
    expect(await proxyResult).to.equal(false);

    // 2. Clearing data to null and re-assigning identical highlights array reference.
    viewer.data = new Uint8Array([1, 2, 3]).buffer;
    await viewer.updateComplete;
    expect(viewer.data !== null).to.equal(true);
    viewer.data = null;
    await viewer.updateComplete;
    expect(viewer.data).to.equal(null);

    const hl = [{ id: 'h1', anchor: { kind: 'page' as const, page: 1 } }];
    viewer.highlights = hl;
    const snapped = viewer.highlights;
    viewer.highlights = hl;
    expect(viewer.highlights === snapped).to.equal(true);

    // 3. Stale post-update anchor suppression when viewer closes before scheduleAfterUpdate fires
    // for throwing renderers, incapable renderers, and fallback previews.
    let staleAnchorCount = 0;
    const countAnchors = (): void => { staleAnchorCount += 1; };
    viewer.addEventListener('lr-anchor-result', countAnchors);
    let renderErrors = 0;
    const onRenderError = (): void => {
      renderErrors += 1;
      // Close immediately inside lr-render-error so failResolution's post-update anchor result is suppressed.
      viewer.inline = false;
    };
    viewer.addEventListener('lr-render-error', onRenderError);

    viewer.registry = createDocumentRendererRegistry([
      ['application/x-throws', { render: () => { throw new Error('boom'); } }],
      ['application/x-incapable', {
        render: () => {
          queueMicrotask(() => { viewer.inline = false; });
          return html`<p>plain</p>`;
        },
      }],
    ]);
    viewer.anchor = { kind: 'page', page: 2 };
    viewer.mimeType = 'application/x-throws';
    await viewer.updateComplete;
    expect(renderErrors).to.equal(1);

    viewer.inline = true;
    viewer.mimeType = 'application/x-incapable';
    await viewer.updateComplete;

    viewer.inline = true;
    viewer.mimeType = 'application/x-unmatched';
    await Promise.resolve();
    viewer.inline = false;
    await viewer.updateComplete;
    await new Promise((r) => setTimeout(r, 25));
    expect(staleAnchorCount).to.equal(0);
    viewer.removeEventListener('lr-render-error', onRenderError);

    // 4. scrollToAnchor while a lazy renderer is loading returns false when superseded by another document.
    let releaseLazy!: () => void;
    const lazyGate = new Promise<void>((resolve) => { releaseLazy = resolve; });
    viewer.anchor = null;
    viewer.registry = createDocumentRendererRegistry([
      ['application/x-lazy-jump', {
        capabilities: { anchors: ['page'] as const },
        load: async () => {
          await lazyGate;
          return { render: () => html`<p>lazy</p>` };
        },
      }],
      ['application/x-sync-jump', { render: () => html`<p>sync</p>` }],
    ]);
    viewer.mimeType = 'application/x-lazy-jump';
    viewer.inline = true;
    await viewer.updateComplete;
    const pendingScroll = viewer.scrollToAnchor({ kind: 'page', page: 1 });
    await new Promise((r) => setTimeout(r, 10));
    viewer.mimeType = 'application/x-sync-jump';
    await viewer.updateComplete;
    releaseLazy();
    expect(await pendingScroll).to.equal(false);
    viewer.removeEventListener('lr-anchor-result', countAnchors);
  });
});

it('forwards strings and links when the renderer upgrades in its own scope', async function () {
  if (!supportsScopedRegistries()) this.skip();
  const scope = createScopedRegistry({});
  const root = scope.attachShadow(document.createElement('div'));
  root.innerHTML = '<scoped-preview></scoped-preview>';
  const preview = root.firstElementChild!;
  const registry = createDocumentRendererRegistry([['text/x-scoped', { render: () => html`${preview}` }]]);
  const viewer = await fixture<LyraDocumentViewer>(html`<lr-document-viewer inline links="event" name="sample.txt"
    mime-type="text/x-scoped" src="https://example.test/sample.txt" .registry=${registry}
    .strings=${{ download: 'Fetch' }}></lr-document-viewer>`);
  await waitUntil(() => viewer.shadowRoot!.contains(preview), 'the renderer is mounted');
  class Preview extends HTMLElement {
    links: LyraViewerLinks = 'off';
    strings: Record<string, string> | undefined = undefined;
  }
  scope.registry.define('scoped-preview', Preview);
  await waitUntil(() => preview instanceof Preview && preview.links === 'event', 'the scoped renderer receives links');
  expect((preview as Preview).strings?.['download']).to.equal('Fetch');
});
