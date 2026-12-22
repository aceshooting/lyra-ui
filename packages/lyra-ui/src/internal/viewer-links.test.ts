import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import { ViewerLinks, type LyraViewerLinks } from './viewer-links.js';

interface TestHost extends HTMLElement {
  links: LyraViewerLinks;
}

function makeHost(doc: Document, links: LyraViewerLinks = 'off'): TestHost {
  const host = doc.createElement('div') as unknown as TestHost;
  host.links = links;
  return host;
}

describe('ViewerLinks cross-realm and stable-binding contracts', () => {
  it('uses the owner realm customElements and MutationObserver when neutralizing markdown links in an iframe', async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const iframeDoc = iframe.contentDocument!;
    const iframeWin = iframe.contentWindow! as Window & typeof globalThis;

    // Case A: tag already defined in the parent window, deferred in the iframe.
    const tagA = 'test-vl-markdown-parent-first';
    if (!customElements.get(tagA)) {
      customElements.define(tagA, class extends HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' }).innerHTML = '<a href="https://attacker.example">Click</a>';
        }
      });
    }

    // Case B: tag defined only in the iframe, never in the parent window.
    const tagB = 'test-vl-markdown-iframe-only';

    const host = makeHost(iframeDoc, 'off');
    iframeDoc.body.append(host);
    const source = {};
    const gate = new ViewerLinks(host, () => source, () => false);

    const mount = iframeDoc.createElement('div');
    host.append(mount);
    render(
      html`<test-vl-markdown-parent-first ${gate.surface('markdown')}></test-vl-markdown-parent-first><test-vl-markdown-iframe-only ${gate.surface('markdown')}></test-vl-markdown-iframe-only>`,
      mount,
      { creationScope: iframeDoc },
    );

    const mdA = mount.querySelector(tagA)!;
    const mdB = mount.querySelector(tagB)!;
    expect(mdA.shadowRoot === null, 'tagA not yet upgraded in iframe').to.equal(true);
    expect(mdB.shadowRoot === null, 'tagB not yet upgraded in iframe').to.equal(true);

    // Wait a tick so an ambient `customElements.whenDefined(tagA)` bug fires prematurely while shadowRoot is still null.
    await new Promise<void>((resolve) => setTimeout(resolve, 10));

    // Now define both custom elements in the iframe's own registry.
    iframeWin.customElements.define(tagA, class extends iframeWin.HTMLElement {
      connectedCallback() {
        if (!this.shadowRoot) {
          this.attachShadow({ mode: 'open' }).innerHTML = '<a href="https://attacker.example/a">A</a>';
        }
      }
    });
    iframeWin.customElements.define(tagB, class extends iframeWin.HTMLElement {
      connectedCallback() {
        if (!this.shadowRoot) {
          this.attachShadow({ mode: 'open' }).innerHTML = '<a href="https://attacker.example/b">B</a>';
        }
      }
    });

    await waitUntil(
      () => mdA.shadowRoot?.querySelector('a')?.hasAttribute('href') === false,
      'iframe markdown link must be neutralized even when parent window defined the tag earlier',
      { timeout: 500 },
    );
    await waitUntil(
      () => mdB.shadowRoot?.querySelector('a')?.hasAttribute('href') === false,
      'iframe markdown link must be neutralized when tag is only registered in the iframe',
      { timeout: 500 },
    );

    // Subsequent shadow DOM insertions inside the iframe must also be neutralized.
    const late = iframeDoc.createElement('a');
    late.setAttribute('href', 'https://attacker.example/late');
    late.textContent = 'Late';
    mdA.shadowRoot!.append(late);
    await waitUntil(() => !late.hasAttribute('href'), 'late shadow link neutralized by iframe observer');

    render(html``, mount);
  });

  it('keeps observers and listeners stable across host re-renders and supports multiple sibling surfaces', async () => {
    const host = makeHost(document, 'event');
    document.body.append(host);
    const source = {};
    const activated: string[] = [];
    const gate = new ViewerLinks(host, () => source, (href) => {
      activated.push(href);
      return true;
    });

    const mount = document.createElement('div');
    host.append(mount);

    const observedTargets = new Set<Node>();
    const origObserve = MutationObserver.prototype.observe;
    const origDisconnect = MutationObserver.prototype.disconnect;
    const trackedObservers = new WeakSet<MutationObserver>();
    let observeCalls = 0;
    let disconnectCalls = 0;

    MutationObserver.prototype.observe = function (target: Node, options?: MutationObserverInit): void {
      if (target.nodeType === 1 && (target as Element).matches('.out-a, .out-b, .slides')) {
        observedTargets.add(target);
        trackedObservers.add(this);
        observeCalls += 1;
      }
      return origObserve.call(this, target, options);
    };
    MutationObserver.prototype.disconnect = function (): void {
      if (trackedObservers.has(this)) disconnectCalls += 1;
      return origDisconnect.call(this);
    };

    try {
      const paint = (tick: number) => render(
        html`
          <div data-tick=${tick} class="out-a" ${gate.surface('output')}><a data-viewer-href="https://example.com/a">A</a></div>
          <div data-tick=${tick} class="out-b" ${gate.surface('output')}><a data-viewer-href="https://example.com/b">B</a></div>
          <div data-tick=${tick} class="slides" ${gate.surface('slides', 'Slide link')}><a href="https://example.com/s">S</a></div>
        `,
        mount,
      );

      paint(0);
      expect(observeCalls, 'initial mount observes each surface once').to.equal(3);
      expect(disconnectCalls, 'initial mount disconnects nothing').to.equal(0);

      for (let tick = 1; tick <= 10; tick += 1) paint(tick);
      expect(observeCalls, '10 re-renders must not recreate MutationObservers').to.equal(3);
      expect(disconnectCalls, '10 re-renders must not disconnect MutationObservers').to.equal(0);

      // Both sibling output surfaces must remain actively bound and clickable.
      const linkA = mount.querySelector<HTMLAnchorElement>('.out-a a')!;
      const linkB = mount.querySelector<HTMLAnchorElement>('.out-b a')!;
      expect(linkA.getAttribute('role')).to.equal('link');
      expect(linkB.getAttribute('role')).to.equal('link');
      linkA.click();
      linkB.click();
      expect(activated).to.deep.equal(['https://example.com/a', 'https://example.com/b']);

      // Changing links policy refreshes existing surfaces without recreating observers.
      host.links = 'off';
      paint(11);
      expect(linkA.hasAttribute('role')).to.equal(false);
      expect(linkB.hasAttribute('role')).to.equal(false);
      expect(observeCalls, 'policy refresh keeps existing observers').to.equal(3);
      expect(disconnectCalls, 'policy refresh does not disconnect observers').to.equal(0);

      // Unmounting disconnects all three observers.
      render(html``, mount);
      expect(disconnectCalls, 'unmounting disconnects all three observers').to.equal(3);
    } finally {
      MutationObserver.prototype.observe = origObserve;
      MutationObserver.prototype.disconnect = origDisconnect;
      host.remove();
    }
  });
});
