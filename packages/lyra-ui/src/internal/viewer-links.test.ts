import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { createScopedRegistry, supportsScopedRegistries } from '../utilities/scoped-registry.js';
import { disableThumbnailLinks, ViewerLinks, type LyraViewerLinks } from './viewer-links.js';

let vlTagSeq = 0;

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

  it('follows delayed shadow roots, updateComplete promises, light-DOM upgrades, and late shadow attachment on markdown surfaces', async () => {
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

    try {
      const seq = ++vlTagSeq;
      // 1. Element upgrades without immediate shadowRoot, then attaches shadowRoot in a microtask.
      const microTag = `test-vl-md-micro-shadow-${seq}`;
      // 2. Element upgrades with updateComplete that resolves after attaching shadowRoot.
      const updateShadowTag = `test-vl-md-update-shadow-${seq}`;
      // 3. Element upgrades with updateComplete (light DOM only, no shadowRoot) and another with rejected updateComplete.
      const updateLightTag = `test-vl-md-update-light-${seq}`;
      const updateRejectTag = `test-vl-md-update-reject-${seq}`;
      // 4. Element upgrades as light-DOM-only without updateComplete.
      const plainLightTag = `test-vl-md-plain-light-${seq}`;
      // 5. Element disposed before microtask resolves.
      const disposedTag = `test-vl-md-disposed-${seq}`;

      const paintAll = (): void => {
        render(
          staticHtml`
            <${unsafeStatic(microTag)} ${gate.surface('markdown')}></${unsafeStatic(microTag)}>
            <${unsafeStatic(updateShadowTag)} ${gate.surface('markdown')}></${unsafeStatic(updateShadowTag)}>
            <${unsafeStatic(updateLightTag)} ${gate.surface('markdown')}><a href="https://example.com/light-u">LU</a></${unsafeStatic(updateLightTag)}>
            <${unsafeStatic(updateRejectTag)} ${gate.surface('markdown')}></${unsafeStatic(updateRejectTag)}>
            <${unsafeStatic(plainLightTag)} ${gate.surface('markdown')}></${unsafeStatic(plainLightTag)}>
          `,
          mount,
        );
      };
      paintAll();

      let resolveShadowUpdate!: () => void;
      const shadowUpdatePromise = new Promise<void>((resolve) => { resolveShadowUpdate = resolve; });
      let resolveLightUpdate!: () => void;
      const lightUpdatePromise = new Promise<void>((resolve) => { resolveLightUpdate = resolve; });
      let rejectBrokenUpdate!: (err: Error) => void;
      const brokenUpdatePromise = new Promise<void>((_resolve, reject) => { rejectBrokenUpdate = reject; });

      customElements.define(microTag, class extends HTMLElement {
        connectedCallback() {
          queueMicrotask(() => {
            if (!this.shadowRoot) {
              this.attachShadow({ mode: 'open' }).innerHTML = '<a href="https://example.com/micro">M</a>';
            }
          });
        }
      });
      customElements.define(updateShadowTag, class extends HTMLElement {
        updateComplete = shadowUpdatePromise;
      });
      customElements.define(updateLightTag, class extends HTMLElement {
        updateComplete = lightUpdatePromise;
      });
      customElements.define(updateRejectTag, class extends HTMLElement {
        updateComplete = brokenUpdatePromise;
      });
      customElements.define(plainLightTag, class extends HTMLElement {});

      // Wait a tick so resolveUpgradedRoot attaches its rejection handler before rejecting.
      await new Promise((r) => setTimeout(r, 10));
      rejectBrokenUpdate(new Error('render failed'));

      const microEl = mount.querySelector(microTag)!;
      await waitUntil(
        () => microEl.shadowRoot?.querySelector('a')?.hasAttribute('href') === false,
        'microtask-attached shadowRoot neutralized',
      );

      // Attach shadowRoot right before updateComplete resolves.
      const updateShadowEl = mount.querySelector(updateShadowTag)!;
      updateShadowEl.attachShadow({ mode: 'open' }).innerHTML = '<a href="https://example.com/update-shadow">US</a>';
      resolveShadowUpdate();
      await waitUntil(
        () => updateShadowEl.shadowRoot?.querySelector('a')?.hasAttribute('href') === false,
        'updateComplete shadowRoot neutralized',
      );

      // Resolve light-DOM updateComplete and verify subsequent light-DOM mutations are observed.
      const updateLightEl = mount.querySelector(updateLightTag)!;
      resolveLightUpdate();
      await new Promise((r) => setTimeout(r, 15));
      const lateLight = document.createElement('a');
      lateLight.setAttribute('href', 'https://example.com/late-light-u');
      lateLight.textContent = 'Late LU';
      updateLightEl.append(lateLight);
      await waitUntil(() => !lateLight.hasAttribute('href'), 'light-DOM updateComplete element observed');

      // Plain light-DOM upgrade observes subsequent mutations, and late shadow attachment rebinds observer on refresh.
      const plainLightEl = mount.querySelector(plainLightTag)!;
      const latePlain = document.createElement('a');
      latePlain.setAttribute('href', 'https://example.com/plain-light');
      latePlain.textContent = 'PL';
      plainLightEl.append(latePlain);
      await waitUntil(() => !latePlain.hasAttribute('href'), 'plain light-DOM upgrade observed');

      // Attach a shadowRoot AFTER light-DOM observation is active, then trigger refresh via re-render.
      plainLightEl.attachShadow({ mode: 'open' }).innerHTML = '<a href="https://example.com/late-shadow">LS</a>';
      host.links = 'native';
      paintAll();
      expect(plainLightEl.shadowRoot!.querySelector('a')!.hasAttribute('href')).to.equal(false);
      expect(plainLightEl.shadowRoot!.querySelector('a')!.getAttribute('role')).to.equal('link');

      // Unmount immediately after defining a delayed element so resolveUpgradedRoot sees disposed=true.
      const tempMount = document.createElement('div');
      host.append(tempMount);
      render(staticHtml`<${unsafeStatic(disposedTag)} ${gate.surface('markdown')}></${unsafeStatic(disposedTag)}>`, tempMount);
      customElements.define(disposedTag, class extends HTMLElement {});
      render(html``, tempMount);
      await new Promise((r) => setTimeout(r, 15));
      tempMount.remove();

      render(html``, mount);
    } finally {
      host.remove();
    }
  });

  it('guards PPTX shape clicks, handles surface switches, cross-realm adoption, windowless/srcdoc links, Space key, and disableThumbnailLinks', async () => {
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

    try {
      // 1. guardPresentation with incompatible frozen peer fails closed.
      const frozenPeer = Object.freeze({ handleNavigate: () => {} });
      gate.guardPresentation(frozenPeer, () => {});

      const navigated: number[] = [];
      let nextTarget: { slideIndex?: number; url?: string } = { slideIndex: 2 };
      const peer = {
        handleNavigate(_target: { slideIndex?: number; url?: string }): void {},
      };
      gate.guardPresentation(peer, (idx) => navigated.push(idx));

      render(
        html`
          <div class="slide" ${gate.surface('slides', 'Slide shape link')}>
            <a id="slide-a" href="https://example.com/a">A</a>
            <div id="passive-tip" title="Tooltip only">Tip</div>
          </div>
        `,
        mount,
      );

      // Insert a peer-styled shape with pointer cursor and title (triggers MutationObserver refresh).
      const slideRoot = mount.querySelector<HTMLDivElement>('.slide')!;
      const shape = document.createElement('div');
      shape.id = 'shape-btn';
      shape.setAttribute('title', 'Go');
      shape.style.cursor = 'pointer';
      slideRoot.append(shape);
      const passiveTip = mount.querySelector<HTMLDivElement>('#passive-tip')!;
      await waitUntil(() => shape.getAttribute('role') === 'link', 'shape promoted to link');
      expect(shape.getAttribute('role')).to.equal('link');
      expect(shape.getAttribute('aria-label')).to.equal('Slide shape link');
      expect(passiveTip.hasAttribute('role')).to.equal(false);

      // Out-of-band handleNavigate without a live click is ignored.
      peer.handleNavigate({ slideIndex: 9, url: 'https://example.com/spoof' });
      expect(navigated).to.deep.equal([]);
      expect(activated).to.deep.equal([]);

      // Wire shape click to invoke the peer's guarded handleNavigate synchronously during click.
      shape.addEventListener('click', () => { peer.handleNavigate(nextTarget); });
      shape.click();
      expect(navigated).to.deep.equal([2]);

      // Shape navigating to safe URL activates via Space key and middle-click auxclick.
      nextTarget = { url: 'https://example.com/shape-url' };
      shape.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
      expect(activated).to.deep.equal(['https://example.com/shape-url']);

      // Shape navigating to unsafe URL gets rejected and loses affordance.
      nextTarget = { url: 'javascript:alert(1)' };
      shape.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
      expect(shape.hasAttribute('role')).to.equal(false);
      expect(activated).to.deep.equal(['https://example.com/shape-url']);

      // Space key on a regular link is ignored (only Enter activates links).
      const slideLink = mount.querySelector<HTMLAnchorElement>('#slide-a')!;
      const spaceEvent = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
      slideLink.dispatchEvent(spaceEvent);
      expect(spaceEvent.defaultPrevented).to.equal(false);
      expect(activated).to.deep.equal(['https://example.com/shape-url']);

      // Switching host.links to 'off' mid-click prevents handleNavigate from running.
      const shape2 = document.createElement('div');
      shape2.setAttribute('title', 'Second');
      shape2.style.cursor = 'pointer';
      mount.querySelector('.slide')!.append(shape2);
      await waitUntil(() => shape2.getAttribute('role') === 'link', 'shape2 promoted');
      shape2.addEventListener('click', () => {
        host.links = 'off';
        peer.handleNavigate({ slideIndex: 5 });
      });
      shape2.click();
      expect(navigated).to.deep.equal([2]);
      host.links = 'event';

      // resetPresentation disables shape affordances.
      gate.resetPresentation();
      expect(shape2.hasAttribute('role')).to.equal(false);

      // 2. Switching surface kind on the same element disposes the prior binding cleanly.
      const switchMount = document.createElement('div');
      host.append(switchMount);
      const paintSwitch = (surface: 'output' | 'markdown'): void => {
        render(
          html`<div id="sw" ${gate.surface(surface)}><a data-viewer-href="https://example.com/sw" href="https://example.com/sw">SW</a></div>`,
          switchMount,
        );
      };
      paintSwitch('output');
      await Promise.resolve();
      const swDiv = switchMount.querySelector('#sw')!;
      expect(switchMount.querySelector('a')!.getAttribute('role')).to.equal('link');
      paintSwitch('markdown');
      expect(switchMount.querySelector('#sw') === swDiv).to.equal(true);
      expect(switchMount.querySelector('a')!.getAttribute('role')).to.equal('link');

      // 3. Cross-realm adoption into an iframe with about:blank base rebinds observer on sync.
      const iframe = await fixture<HTMLIFrameElement>(html`<iframe srcdoc="<!doctype html><head><base href='about:blank'></head><body></body>"></iframe>`);
      // The initial about:blank document has a body too; wait for the srcdoc one.
      await waitUntil(() => iframe.contentDocument?.querySelector('base') != null, 'iframe ready');
      const iframeDoc = iframe.contentDocument!;
      iframeDoc.body.append(iframeDoc.adoptNode(host));
      const relAnchor = iframeDoc.createElement('a');
      relAnchor.setAttribute('href', 'relative-bad.html');
      relAnchor.textContent = 'Rel';
      swDiv.append(relAnchor);
      paintSwitch('markdown');
      // Relative link inside about:blank base throws in new URL(safe, baseURI) -> passive (no role=link).
      expect(relAnchor.hasAttribute('role')).to.equal(false);

      // 4. Windowless document (defaultView === null) falls back to global URL and skips MutationObserver.
      const detachedDoc = document.implementation.createHTMLDocument('windowless');
      const detachedHost = makeHost(detachedDoc, 'event');
      detachedDoc.body.append(detachedHost);
      const detachedGate = new ViewerLinks(detachedHost, () => source, () => true);
      const detachedMount = detachedDoc.createElement('div');
      detachedHost.append(detachedMount);
      render(
        html`<div ${detachedGate.surface('output')}><a data-viewer-href="https://example.com/detached">Detached</a></div>`,
        detachedMount,
        { creationScope: detachedDoc },
      );
      await Promise.resolve();
      expect(detachedMount.querySelector('a')!.getAttribute('role')).to.equal('link');
      render(html``, detachedMount);

      // 5. disableThumbnailLinks marks container inert and strips links & titled shapes.
      const thumb = document.createElement('div');
      thumb.innerHTML = '<a href="https://example.com/t">T</a><div title="Shape"></div>';
      disableThumbnailLinks(thumb);
      expect(thumb.inert).to.equal(true);
      expect(thumb.querySelector('a')!.hasAttribute('href')).to.equal(false);
      expect(thumb.querySelector('div')!.hasAttribute('title')).to.equal(false);

      render(html``, switchMount);
      render(html``, mount);
    } finally {
      host.remove();
    }
  });
});

describe('ViewerLinks retired bindings', () => {
  it('replaces a binding whose surface kind changed and ignores the retired one and an unpatchable peer', async () => {
    const host = await fixture<HTMLElement>(html`<div><div><a href="https://example.com">x</a></div></div>`);
    const links = host as unknown as TestHost;
    links.links = 'event';
    const source = {};
    const gate = new ViewerLinks(links, () => source, () => false);
    const element = host.firstElementChild!;
    const retired = gate.attachSurface(element, 'output', 'Shape');
    const current = gate.attachSurface(element, 'markdown', 'Shape');
    expect(current === retired).to.equal(false);
    expect(gate.attachSurface(element, 'markdown', 'Shape') === current).to.equal(true);
    retired.dispose();
    retired.refresh();
    retired.sync(source, 'off', 'Shape', undefined);
    gate.guardPresentation(Object.defineProperty({}, 'handleNavigate', { get: () => { throw new Error('opaque'); } }), () => {});
    current.dispose();
    current.dispose();
    host.remove();
  });
});

it('applies the link policy when Markdown upgrades in its own scope', async function () {
  if (!supportsScopedRegistries()) this.skip();
  const scope = createScopedRegistry({});
  const host = await fixture<TestHost>(html`<div></div>`);
  host.links = 'event';
  const root = scope.attachShadow(host);
  root.innerHTML = '<scoped-markdown></scoped-markdown>';
  const markdown = root.firstElementChild!;
  const gate = new ViewerLinks(host, () => host, () => false);
  const binding = gate.attachSurface(markdown, 'markdown', '');
  try {
    scope.registry.define('scoped-markdown', class extends HTMLElement {
      connectedCallback() { this.attachShadow({ mode: 'open' }).innerHTML = '<a href="https://example.test/">Visit</a>'; }
    });
    const link = markdown.shadowRoot!.querySelector('a')!;
    await waitUntil(() => !link.hasAttribute('href'), 'the scoped Markdown link is neutralized');
    expect(link.part.contains('link')).to.equal(true);
  } finally { binding.dispose(); }
});
