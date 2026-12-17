import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, aTimeout, oneEvent, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-icon.js';
import { LyraIcon } from '../../lr-icon.js';
import { getIconLibrary, registerIconLibrary, subscribeIconLibrary, unregisterIconLibrary } from './icon-library.js';
import { clearDompurifyCache, loadDompurify } from '../../../internal/dompurify-loader.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import { __clearIconResourceCacheForTesting } from './icon-resource.js';
import { CIRCLE_SVG, RECT_SVG, svgResponse, stubFetch, partCount } from '../../../../test/icon-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-icon', 'fixed-width');

expectStaleAttribute('lr-icon', 'auto-width');

describe('lr-icon icon libraries', () => {
  afterEach(() => {
    __clearIconResourceCacheForTesting();
    unregisterIconLibrary('test-lib');
    unregisterIconLibrary('late-lib');
    unregisterIconLibrary('swap-lib');
    unregisterIconLibrary('mutator-lib');
    unregisterIconLibrary('revert-lib');
    unregisterIconLibrary('async-lib');
    unregisterIconLibrary('mutator-a');
    unregisterIconLibrary('mutator-b');
    unregisterIconLibrary('duotone-lib');
    unregisterIconLibrary('notify-lib');
    unregisterIconLibrary('invalid-resolver');
    unregisterIconLibrary('empty-resolver');
    unregisterIconLibrary('bundled-icons');
  });

  it('registers, looks up, and unregisters a library', () => {
    const resolver = (name: string) => `https://icons.test/${name}.svg`;
    registerIconLibrary('test-lib', { resolver });
    expect(getIconLibrary('test-lib')?.name).to.equal('test-lib');
    expect(getIconLibrary('test-lib')?.resolver('star', '', '')).to.equal('https://icons.test/star.svg');
    unregisterIconLibrary('test-lib');
    expect(getIconLibrary('test-lib')).to.equal(undefined);
  });

  it('continues notifying icon subscribers with one fixed dev diagnostic that omits listener failures', () => {
    let failure = new Error('subscriber failed; listener-secret');
    const notifications: string[] = [];
    const warnings: unknown[][] = [];
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const unsubscribeThrowing = subscribeIconLibrary(() => {
      throw failure;
    });
    const unsubscribeHealthy = subscribeIconLibrary((name) => notifications.push(name));
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args);
    runtime.litIssuedWarnings = new Set();
    try {
      registerIconLibrary('notify-lib', { resolver: () => '' });
      failure = new Error('second failure');
      registerIconLibrary('notify-lib', { resolver: () => '' });
    } finally {
      unsubscribeThrowing();
      unsubscribeHealthy();
      console.warn = originalWarn;
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
    }

    expect(notifications).to.deep.equal(['notify-lib', 'notify-lib']);
    expect(warnings).to.have.lengthOf(1);
    const message = warnings.flat().map(String).join(' ');
    expect(message).to.equal('<lr-icon> ignored a throwing icon library listener.');
    expect(message).to.not.contain('subscriber failed; listener-secret');
    expect(message).to.not.contain('second failure');
  });

  it('stays silent for throwing icon-library listeners when Lit development diagnostics are unavailable', () => {
    const warnings: unknown[][] = [];
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const unsubscribeThrowing = subscribeIconLibrary(() => {
      throw new Error('production secret');
    });
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args);
    delete runtime.litIssuedWarnings;
    try {
      registerIconLibrary('notify-lib', { resolver: () => '' });
    } finally {
      unsubscribeThrowing();
      console.warn = originalWarn;
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
    }

    expect(warnings).to.have.lengthOf(0);
  });

  it('fails closed when an icon-library resolver returns a non-string value', async () => {
    registerIconLibrary('invalid-resolver', {
      resolver: () => 42 as unknown as string,
    });
    const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
    const errored = oneEvent(el, 'lr-error');
    el.library = 'invalid-resolver';
    el.name = 'bad-icon';
    const event = await errored;

    expect((event.detail as { src: string }).src).to.equal('bad-icon');
    expect(partCount(el, '[part="error"]')).to.equal(1);
    expect(partCount(el, 'svg')).to.equal(0);
  });

  it('treats an empty icon-library resolution as idle input', async () => {
    registerIconLibrary('empty-resolver', { resolver: () => '' });
    const el = (await fixture(
      html`<lr-icon library="empty-resolver" name="missing"></lr-icon>`,
    )) as LyraIcon;
    const seam = el as unknown as { fetchState: { kind: string } };

    await waitUntil(() => seam.fetchState.kind === 'idle');
    expect(partCount(el, '[part="error"]')).to.equal(0);
    expect(partCount(el, '[part="empty"]')).to.equal(0);
  });

  it('resolves and sanitizes bundled geometry without fetching and mutates private copies', async () => {
    const raw = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
      '<rect x="2" y="2" width="20" height="20" fill="currentColor"/>' +
      '<circle cx="12" cy="12" r="4"/><image href="https://icons.test/external.png"/></svg>';
    let fetches = 0;
    let mutations = 0;
    let copiesStartedClean = true;
    const restore = stubFetch(() => {
      fetches++;
      return Promise.reject(new TypeError('bundled icons must not fetch'));
    });
    try {
      registerIconLibrary('bundled-icons', {
        inlineSvg: true,
        resolver: (name, family, variant) => name === 'status' && family === 'badge' && variant === 'solid' ? raw : '',
        mutator: node => {
          copiesStartedClean &&= !node.hasAttribute('data-instance') && !node.querySelector('[href]');
          node.setAttribute('data-instance', String(++mutations));
        },
      });
      const first = await fixture<LyraIcon>(html`<lr-icon library="bundled-icons" family="badge" variant="solid" label="Status"></lr-icon>`);
      const second = await fixture<LyraIcon>(html`<lr-icon library="bundled-icons" family="badge" variant="solid"></lr-icon>`);
      const loaded = oneEvent(first, 'lr-load');
      first.name = 'status';
      expect(((await loaded).detail as { src: string }).src).to.equal('status');
      const secondLoaded = oneEvent(second, 'lr-load');
      second.name = 'status';
      await secondLoaded;
      expect(mutations).to.equal(2);
      expect(fetches).to.equal(0);
      expect(copiesStartedClean).to.equal(true);
      expect(partCount(first, '[part="svg"] rect[fill="currentColor"]')).to.equal(1);
      expect(partCount(first, '[part="svg"] circle')).to.equal(1);
      expect(first.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('data-instance')).to.equal('1');
      expect(second.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('data-instance')).to.equal('2');
      await expect(first).to.be.accessible();
    } finally {
      restore();
    }
  });

  it('rejects bundled SVG over the UTF-8 byte limit before rendering or mutating it', async () => {
    const raw = '<svg xmlns="http://www.w3.org/2000/svg"><desc>' + 'é'.repeat(530_000) + '</desc></svg>';
    let mutations = 0;
    registerIconLibrary('bundled-icons', {
      inlineSvg: true,
      resolver: () => raw,
      mutator: () => { mutations++; },
    });
    const el = await fixture<LyraIcon>(html`<lr-icon library="bundled-icons"></lr-icon>`);
    const errored = oneEvent(el, 'lr-error');
    el.name = 'oversized';
    const { src, error } = (await errored).detail as { src: string; error: { reason: string } };
    expect(src).to.equal('oversized');
    expect(error.reason).to.equal('too-large');
    expect(mutations).to.equal(0);
    expect(partCount(el, '[part="svg"]')).to.equal(0);
  });

  it('ignores a bundled icon resolution superseded by a new name', async () => {
    let finishSlow: ((raw: string) => void) | undefined;
    let requestedSlow = false;
    const slow = new Promise<string>(resolve => { finishSlow = resolve; });
    registerIconLibrary('bundled-icons', {
      inlineSvg: true,
      resolver: name => {
        if (name !== 'slow') return RECT_SVG;
        requestedSlow = true;
        return slow;
      },
    });
    const el = await fixture<LyraIcon>(html`<lr-icon library="bundled-icons" name="slow"></lr-icon>`);
    await waitUntil(() => requestedSlow);
    const loaded = oneEvent(el, 'lr-load');
    el.name = 'current';
    expect(((await loaded).detail as { src: string }).src).to.equal('current');
    finishSlow?.(CIRCLE_SVG);
    await slow;
    await el.updateComplete;
    expect(partCount(el, '[part="svg"] rect')).to.equal(1);
    expect(partCount(el, '[part="svg"] circle')).to.equal(0);
  });

  it('resolves a library icon through the resolver and renders the sanitized SVG', async () => {
    const requested: string[] = [];
    const restore = stubFetch((url) => {
      requested.push(url);
      return Promise.resolve(svgResponse(CIRCLE_SVG));
    });
    try {
      registerIconLibrary('test-lib', {
        resolver: (name) => `https://icons.test/${name}.svg`,
      });
      const el = (await fixture(html`<lr-icon library="test-lib" name="star"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"] circle') === 1);
      expect(requested).to.deep.equal(['https://icons.test/star.svg']);
      expect(partCount(el, '[part="error"]')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('loads a direct `src` and emits lr-load once the icon is in the DOM', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://icons.test/star.svg';
      const event = await loaded;
      expect((event.detail as { src: string }).src).to.equal('https://icons.test/star.svg');
      expect(partCount(el, '[part="svg"] circle')).to.equal(1);
    } finally {
      restore();
    }
  });

  it('turns a rejected network request into the localized load fallback', async () => {
    const restore = stubFetch(() => Promise.reject(new TypeError('offline')));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/offline.svg';
      const event = await errored;

      expect((event.detail as { src: string }).src).to.equal('https://icons.test/offline.svg');
      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(el.shadowRoot!.textContent).to.not.include('offline');
    } finally {
      restore();
    }
  });

  it('turns a rejected response body into the localized load fallback', async () => {
    const restore = stubFetch(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: () => Promise.reject(new Error('stream failed')),
      } as Response),
    );
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/broken-stream.svg';
      await errored;

      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(el.shadowRoot!.textContent).to.not.include('stream failed');
    } finally {
      restore();
    }
  });

  it('imports a cached canonical SVG into the adopted owner realm before running a mutator', async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const frameView = frame.contentWindow!;
    const originalOwnerFetch = frameView.fetch;
    frameView.fetch = (() => Promise.resolve(svgResponse(CIRCLE_SVG))) as typeof frameView.fetch;
    try {
      const frameDocument = frame.contentDocument!;
      let mutatorDocument: Document | undefined;
      registerIconLibrary('owner-realm-lib', {
        resolver: () => 'https://icons.test/owner-realm.svg',
        mutator: (svg) => {
          mutatorDocument = svg.ownerDocument;
        },
      });
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      el.remove();
      el.library = 'owner-realm-lib';
      el.name = 'star';
      frameDocument.adoptNode(el);
      const loaded = oneEvent(el, 'lr-load');
      frameDocument.body.append(el);
      await loaded;

      expect(mutatorDocument === frameDocument).to.be.true;
      expect(el.shadowRoot!.querySelector('[part="svg"]')!.ownerDocument === frameDocument).to.be.true;
    } finally {
      unregisterIconLibrary('owner-realm-lib');
      __clearIconResourceCacheForTesting();
      frameView.fetch = originalOwnerFetch;
      frame.remove();
    }
  });

  it('resolves and fetches relative sources in each pre-connect adopted owner realm', async () => {
    const firstFrame = document.createElement('iframe');
    const secondFrame = document.createElement('iframe');
    document.body.append(firstFrame, secondFrame);
    const firstView = firstFrame.contentWindow!;
    const secondView = secondFrame.contentWindow!;
    const originalAmbientFetch = window.fetch;
    const originalFirstFetch = firstView.fetch;
    const originalSecondFetch = secondView.fetch;
    const firstRequests: string[] = [];
    const secondRequests: string[] = [];
    let ambientRequests = 0;
    try {
      const firstBase = firstFrame.contentDocument!.createElement('base');
      firstBase.href = 'https://first-owner.test/app/';
      firstFrame.contentDocument!.head.append(firstBase);
      const secondBase = secondFrame.contentDocument!.createElement('base');
      secondBase.href = 'https://second-owner.test/dashboard/';
      secondFrame.contentDocument!.head.append(secondBase);

      window.fetch = (() => {
        ambientRequests += 1;
        return Promise.reject(new Error('ambient fetch must not service an adopted icon'));
      }) as typeof window.fetch;
      firstView.fetch = ((input: RequestInfo | URL) => {
        firstRequests.push(String(input));
        return Promise.resolve(svgResponse(CIRCLE_SVG));
      }) as typeof firstView.fetch;
      secondView.fetch = ((input: RequestInfo | URL) => {
        secondRequests.push(String(input));
        return Promise.resolve(svgResponse(RECT_SVG));
      }) as typeof secondView.fetch;

      // Render once in the defining realm so Lit can install its shared constructed stylesheet;
      // the remote source itself is still configured and first loaded only after disconnected
      // adoption into the destination document.
      const first = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      first.remove();
      firstFrame.contentDocument!.adoptNode(first);
      first.src = 'icons/shared.svg';
      const firstLoaded = oneEvent(first, 'lr-load');
      firstFrame.contentDocument!.body.append(first);

      const second = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      second.remove();
      secondFrame.contentDocument!.adoptNode(second);
      second.src = 'icons/shared.svg';
      const secondLoaded = oneEvent(second, 'lr-load');
      secondFrame.contentDocument!.body.append(second);
      await Promise.all([firstLoaded, secondLoaded]);

      expect(ambientRequests).to.equal(0);
      expect(firstRequests).to.deep.equal(['https://first-owner.test/app/icons/shared.svg']);
      expect(secondRequests).to.deep.equal(['https://second-owner.test/dashboard/icons/shared.svg']);
      expect(first.shadowRoot!.querySelectorAll('[part="svg"] circle').length).to.equal(1);
      expect(second.shadowRoot!.querySelectorAll('[part="svg"] rect').length).to.equal(1);

      // An absolute URL can still produce different responses in different client contexts
      // (same-origin credentials, service workers, and policy all belong to the calling window),
      // so the canonical cache must not let one owner satisfy another owner's request.
      const firstShared = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      firstShared.remove();
      firstFrame.contentDocument!.adoptNode(firstShared);
      firstShared.src = 'https://shared-icons.test/icon.svg';
      const firstSharedLoaded = oneEvent(firstShared, 'lr-load');
      firstFrame.contentDocument!.body.append(firstShared);

      const secondShared = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      secondShared.remove();
      secondFrame.contentDocument!.adoptNode(secondShared);
      secondShared.src = 'https://shared-icons.test/icon.svg';
      const secondSharedLoaded = oneEvent(secondShared, 'lr-load');
      secondFrame.contentDocument!.body.append(secondShared);
      await Promise.all([firstSharedLoaded, secondSharedLoaded]);

      expect(firstRequests).to.deep.equal([
        'https://first-owner.test/app/icons/shared.svg',
        'https://shared-icons.test/icon.svg',
      ]);
      expect(secondRequests).to.deep.equal([
        'https://second-owner.test/dashboard/icons/shared.svg',
        'https://shared-icons.test/icon.svg',
      ]);
      expect(firstShared.shadowRoot!.querySelectorAll('[part="svg"] circle').length).to.equal(1);
      expect(secondShared.shadowRoot!.querySelectorAll('[part="svg"] rect').length).to.equal(1);
    } finally {
      window.fetch = originalAmbientFetch;
      firstView.fetch = originalFirstFetch;
      secondView.fetch = originalSecondFetch;
      __clearIconResourceCacheForTesting();
      firstFrame.remove();
      secondFrame.remove();
    }
  });

  it('strips scripting from fetched SVG markup before it reaches the DOM', async () => {
    const flag = window as unknown as Record<string, unknown>;
    delete flag['__lrIconXss'];
    const malicious =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
      '<script>window.__lrIconXss = "script";</script>' +
      '<circle cx="12" cy="12" r="5" onload="window.__lrIconXss = \'onload\'"></circle>' +
      '<a href="javascript:window.__lrIconXss = \'href\'"><rect width="4" height="4"></rect></a>' +
      '</svg>';
    const restore = stubFetch(() => Promise.resolve(svgResponse(malicious)));
    try {
      const el = (await fixture(html`<lr-icon src="https://icons.test/evil.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      // wait-reason: negative assertion, a sanitized payload must not execute scripts or handlers after it renders
      await aTimeout(20);
      expect(partCount(el, 'script')).to.equal(0);
      expect(el.shadowRoot!.querySelector('circle')!.hasAttribute('onload')).to.be.false;
      expect(el.shadowRoot!.innerHTML.includes('javascript:')).to.be.false;
      expect(flag['__lrIconXss']).to.equal(undefined);
    } finally {
      delete flag['__lrIconXss'];
      restore();
    }
  });

  it('strips every external SVG resource sink while retaining local fragment references', async () => {
    const remote =
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
      '<defs><path id="local" d="M0 0h1v1z"/></defs>' +
      '<use id="same" href="#local"/><use id="external" href="https://tracker.test/a.svg#x"/>' +
      '<image id="image" xlink:href="https://tracker.test/pixel.png"/>' +
      '<path id="paint" fill="url(https://tracker.test/paint.svg#x)" style="filter:url(https://tracker.test/f.svg#x)"/>' +
      '<path id="safe-paint" fill="currentColor"/>' +
      '<path id="escaped-paint" fill="u\\72l(https://tracker.test/escaped.svg#x)"/>' +
      '<style>@import url(https://tracker.test/icon.css); path{stroke:url(https://tracker.test/s.svg#x)}</style>' +
      '</svg>';
    const restore = stubFetch(() => Promise.resolve(svgResponse(remote)));
    try {
      const el = (await fixture(html`<lr-icon src="https://icons.test/resources.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      const same = el.shadowRoot!.querySelector('#same')!;
      const external = el.shadowRoot!.querySelector('#external')!;
      const image = el.shadowRoot!.querySelector('#image');
      const paint = el.shadowRoot!.querySelector('#paint')!;
      const safePaint = el.shadowRoot!.querySelector('#safe-paint')!;
      const escapedPaint = el.shadowRoot!.querySelector('#escaped-paint')!;
      expect(same.getAttribute('href')).to.equal('#local');
      expect(external.hasAttribute('href')).to.be.false;
      expect(image?.hasAttribute('href') ?? false).to.be.false;
      expect(image?.hasAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? false).to.be.false;
      expect(paint.hasAttribute('fill')).to.be.false;
      expect(paint.hasAttribute('style')).to.be.false;
      expect(safePaint.getAttribute('fill')).to.equal('currentColor');
      expect(escapedPaint.hasAttribute('fill')).to.be.false;
      expect(el.shadowRoot!.querySelectorAll('style').length).to.equal(0);
      expect(el.shadowRoot!.innerHTML.includes('tracker.test')).to.be.false;
    } finally {
      restore();
    }
  });

  it('keeps a local xlink:href use reference in a remote sprite', async () => {
    const remote =
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
      '<defs><path id="local" d="M0 0h1v1z"/></defs><use id="legacy" xlink:href="#local"/></svg>';
    const restore = stubFetch(() => Promise.resolve(svgResponse(remote)));
    try {
      const el = (await fixture(html`<lr-icon src="https://icons.test/legacy-sprite.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      const legacy = el.shadowRoot!.querySelector('#legacy')!;
      const reference = legacy.getAttribute('href') ?? legacy.getAttribute('xlink:href');
      expect(reference).to.equal('#local');
    } finally {
      restore();
    }
  });

  it('never fetches a URL the fetch allowlist rejects, and fails closed instead', async () => {
    let calls = 0;
    const restore = stubFetch(() => {
      calls += 1;
      return Promise.resolve(svgResponse(CIRCLE_SVG));
    });
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'javascript:alert(1)';
      await errored;
      expect(calls).to.equal(0);
      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(partCount(el, 'svg')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('announces a localized failure through light DOM, not a shadow live region', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('', false)));
    try {
      const el = (await fixture(html`<lr-icon label="Status"></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/missing.svg';
      await errored;
      const alert = el.shadowRoot!.querySelector('[part="error"]')!;
      expect(alert.getAttribute('role')).to.equal(null);
      expect(alert.getAttribute('aria-hidden')).to.equal('true');
      expect(alert.textContent!.trim().length > 0).to.be.true;
      expect(alert.textContent!.includes('404')).to.be.false;
      expect(alert.textContent!.includes('Not Found')).to.be.false;
      const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
      expect(sink.parentElement === document.body).to.be.true;
      expect(sink.childElementCount).to.equal(1);
      expect(sink.textContent).to.equal(alert.textContent);
      expect(partCount(el, 'svg')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('keeps a remote failure silent for a decorative icon but still emits lr-error', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('', false)));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/decorative-missing.svg';
      await errored;
      const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`);
      expect(sink?.textContent ?? '').to.equal('');
    } finally {
      restore();
    }
  });

  it('keeps a remote failure silent while the icon host is hidden', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('', false)));
    try {
      const el = (await fixture(html`<lr-icon hidden></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/hidden-missing.svg';
      await errored;
      const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;

      expect(sink.childElementCount).to.equal(0);
      expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
    } finally {
      restore();
    }
  });

  it('routes the failure message through .strings so it can be translated', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('', false)));
    try {
      const el = (await fixture(
        html`<lr-icon .strings=${{ iconLoadError: 'Icone indisponible' }}></lr-icon>`,
      )) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/missing.svg';
      await errored;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim()).to.equal('Icone indisponible');
    } finally {
      restore();
    }
  });

  it('treats an empty-but-valid response as its own state, not an error', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('')));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const loaded = oneEvent(el, 'lr-load');
      el.src = 'https://icons.test/blank.svg';
      await loaded;
      expect(partCount(el, '[part="empty"]')).to.equal(1);
      expect(partCount(el, '[part="error"]')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('fails closed when the dompurify peer cannot be loaded', async () => {
    const originalWarn = console.warn;
    console.warn = () => {};
    clearDompurifyCache();
    // The sanitizer is shared and a failed load is retried, so the missing peer is simulated at the
    // shared import itself; every consumer of the shared loader, the icon included, sees it fail.
    __setDompurifyImporterForTesting(() => Promise.reject(new Error('no dompurify')));
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      expect(await loadDompurify()).to.equal(null);
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/star.svg';
      await errored;
      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(partCount(el, 'circle')).to.equal(0);
    } finally {
      restore();
      __setDompurifyImporterForTesting(undefined);
      clearDompurifyCache();
      console.warn = originalWarn;
    }
  });

  it('re-resolves already-rendered icons when their library is registered late', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      const el = (await fixture(html`<lr-icon library="late-lib" name="search"></lr-icon>`)) as LyraIcon;
      expect(partCount(el, 'svg > path')).to.equal(1);
      const loaded = oneEvent(el, 'lr-load');
      registerIconLibrary('late-lib', {
        resolver: (name) => `https://icons.test/${name}.svg`,
      });
      await loaded;
      expect(partCount(el, '[part="svg"] circle')).to.equal(1);
    } finally {
      restore();
    }
  });

  it('re-resolves when a library is re-registered with a different resolver', async () => {
    const restore = stubFetch((url) => Promise.resolve(svgResponse(url.includes('/v2/') ? RECT_SVG : CIRCLE_SVG)));
    try {
      registerIconLibrary('swap-lib', {
        resolver: (name) => `https://icons.test/${name}.svg`,
      });
      const el = (await fixture(html`<lr-icon library="swap-lib" name="star"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"] circle') === 1);
      const loaded = oneEvent(el, 'lr-load');
      registerIconLibrary('swap-lib', {
        resolver: (name) => `https://icons.test/v2/${name}.svg`,
      });
      await loaded;
      expect(partCount(el, '[part="svg"] rect')).to.equal(1);
      expect(partCount(el, '[part="svg"] circle')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('falls back to the built-in glyph set when a library is unregistered', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      registerIconLibrary('revert-lib', {
        resolver: (name) => `https://icons.test/${name}.svg`,
      });
      const el = (await fixture(html`<lr-icon library="revert-lib" name="search"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"] circle') === 1);
      unregisterIconLibrary('revert-lib');
      await waitUntil(() => partCount(el, 'svg > path') === 1);
      expect(partCount(el, 'circle')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('runs a library mutator on the sanitized SVG', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      registerIconLibrary('mutator-lib', {
        resolver: (name) => `https://icons.test/${name}.svg`,
        mutator: (svg) => svg.setAttribute('data-mutated', 'yes'),
      });
      const el = (await fixture(html`<lr-icon library="mutator-lib" name="star"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      expect(el.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('data-mutated')).to.equal('yes');
    } finally {
      restore();
    }
  });

  it('keeps the built-in fallback when a mutator unregisters its own library', async () => {
    const library = 'self-unregistering-mutator';
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    let el: LyraIcon | undefined;
    let mutations = 0;
    try {
      registerIconLibrary(library, {
        resolver: () => 'https://icons.test/self-unregistering.svg',
        mutator: () => {
          mutations += 1;
          unregisterIconLibrary(library);
        },
      });
      el = await fixture<LyraIcon>(html`<lr-icon></lr-icon>`);
      const events: string[] = [];
      el.addEventListener('lr-load', () => events.push('load'));
      el.addEventListener('lr-error', () => events.push('error'));
      el.library = library;
      el.name = 'search';
      await waitUntil(() => mutations === 1, 'the library mutator unregisters itself');
      await el.updateComplete;
      await Promise.resolve();

      expect(getIconLibrary(library)).to.equal(undefined);
      expect(partCount(el, '[part="svg"] > path')).to.equal(1);
      expect(partCount(el, '[part="svg"] circle')).to.equal(0);
      expect(partCount(el, '[part="error"]')).to.equal(0);
      expect(events).to.deep.equal([]);
    } finally {
      el?.remove();
      unregisterIconLibrary(library);
      restore();
    }
  });

  it('retires a mutator that disconnects its icon and loads freshly after reconnect', async () => {
    const library = 'disconnecting-mutator';
    const source = 'https://icons.test/disconnecting-mutator.svg';
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    let el: LyraIcon | undefined;
    let resolutions = 0;
    let mutations = 0;
    try {
      registerIconLibrary(library, {
        resolver: () => {
          resolutions += 1;
          return source;
        },
        mutator: (svg) => {
          mutations += 1;
          svg.setAttribute('data-mutator-invocation', String(mutations));
          if (mutations === 1) el!.remove();
        },
      });
      const container = await fixture<HTMLDivElement>(html`<div><lr-icon></lr-icon></div>`);
      el = container.querySelector<LyraIcon>('lr-icon')!;
      const loads: string[] = [];
      let errors = 0;
      el.addEventListener('lr-load', (event) => loads.push(event.detail.src));
      el.addEventListener('lr-error', () => errors += 1);
      el.library = library;
      el.name = 'search';
      await waitUntil(() => mutations === 1, 'the first mutator invocation disconnects its icon');
      await el.updateComplete;
      await Promise.resolve();

      expect(el.isConnected).to.equal(false);
      expect(resolutions).to.equal(1);
      expect(partCount(el, '[part="svg"] > path')).to.equal(1);
      expect(partCount(el, '[part="svg"] circle')).to.equal(0);
      expect(partCount(el, '[data-mutator-invocation]')).to.equal(0);
      expect(partCount(el, '[part="error"]')).to.equal(0);
      expect(loads).to.deep.equal([]);
      expect(errors).to.equal(0);

      const loaded = oneEvent(el, 'lr-load');
      container.append(el);
      await loaded;
      expect(el.isConnected).to.equal(true);
      expect(resolutions).to.equal(2);
      expect(mutations).to.equal(2);
      expect(partCount(el, '[part="svg"] circle')).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="svg"]')!.getAttribute('data-mutator-invocation')).to.equal('2');
      expect(partCount(el, '[part="error"]')).to.equal(0);
      expect(loads).to.deep.equal([source]);
      expect(errors).to.equal(0);
    } finally {
      el?.remove();
      unregisterIconLibrary(library);
      restore();
    }
  });

  it('reports an active request AbortError and recovers when its source changes', async () => {
    const failedSource = 'https://icons.test/active-abort.svg';
    const recoveredSource = 'https://icons.test/after-active-abort.svg';
    const message = 'Remote glyph unavailable';
    const failure = new DOMException('transport ended unexpectedly', 'AbortError');
    let rejectFetch: ((reason: unknown) => void) | undefined;
    let requestSignal: AbortSignal | null | undefined;
    const requested: string[] = [];
    const restore = stubFetch((url, init) => {
      requested.push(url);
      if (url === failedSource) {
        requestSignal = init?.signal;
        return new Promise<Response>((_resolve, reject) => { rejectFetch = reject; });
      }
      return Promise.resolve(svgResponse(RECT_SVG));
    });
    let el: LyraIcon | undefined;
    try {
      el = await fixture<LyraIcon>(html`<lr-icon label="Glyph" .strings=${{ iconLoadError: message }}></lr-icon>`);
      const loads: string[] = [];
      const errors: Array<{ src: string; error: unknown }> = [];
      el.addEventListener('lr-load', (event) => loads.push(event.detail.src));
      el.addEventListener('lr-error', (event) => errors.push(event.detail));
      el.src = failedSource;
      await waitUntil(() => rejectFetch !== undefined, 'the current request starts');
      expect(el.isConnected).to.equal(true);
      expect(requestSignal?.aborted).to.equal(false);
      rejectFetch!(failure);
      await waitUntil(() => partCount(el!, '[part="error"]') === 1, 'an active transport abort receives an error fallback');

      expect(errors.length).to.equal(1);
      expect(errors[0]!.src).to.equal(failedSource);
      expect(errors[0]!.error === failure).to.equal(true);
      expect(loads).to.deep.equal([]);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(message);
      expect(el.shadowRoot!.textContent).not.to.include(failure.message);
      const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
      expect(sink.lastElementChild?.textContent).to.equal(message);

      const loaded = oneEvent(el, 'lr-load');
      el.src = recoveredSource;
      await loaded;
      expect(partCount(el, '[part="svg"] rect')).to.equal(1);
      expect(partCount(el, '[part="error"]')).to.equal(0);
      expect(errors.length).to.equal(1);
      expect(loads).to.deep.equal([recoveredSource]);
      expect(requested).to.deep.equal([failedSource, recoveredSource]);
    } finally {
      el?.remove();
      restore();
    }
  });

  for (const retirement of ['disconnect', 'replacement'] as const) {
    it(`keeps a retired request AbortError silent after ${retirement}`, async () => {
      const retiredSource = `https://icons.test/retired-${retirement}.svg`;
      const replacementSource = 'https://icons.test/abort-replacement.svg';
      let requestSignal: AbortSignal | null | undefined;
      let aborted = false;
      const restore = stubFetch((url, init) => {
        if (url !== retiredSource) return Promise.resolve(svgResponse(RECT_SVG));
        requestSignal = init?.signal;
        return new Promise<Response>((_resolve, reject) => {
          requestSignal?.addEventListener('abort', () => {
            aborted = true;
            reject(new DOMException('retired request', 'AbortError'));
          }, { once: true });
        });
      });
      let el: LyraIcon | undefined;
      try {
        el = await fixture<LyraIcon>(html`<lr-icon></lr-icon>`);
        const loads: string[] = [];
        let errors = 0;
        el.addEventListener('lr-load', (event) => loads.push(event.detail.src));
        el.addEventListener('lr-error', () => errors += 1);
        el.src = retiredSource;
        await waitUntil(() => requestSignal !== undefined, 'the pending request owns an abort signal');
        expect(requestSignal?.aborted).to.equal(false);

        if (retirement === 'disconnect') el.remove();
        else el.src = replacementSource;
        await waitUntil(() => aborted, 'retiring the last resource lease aborts its request');
        if (retirement === 'replacement') {
          await waitUntil(() => loads.length === 1, 'the replacement resource finishes loading');
          expect(loads).to.deep.equal([replacementSource]);
          expect(partCount(el, '[part="svg"] rect')).to.equal(1);
        }
        // wait-reason: negative assertion, the retired fetch rejection must settle without error feedback
        await aTimeout(0);
        expect(errors).to.equal(0);
        expect(partCount(el, '[part="error"]')).to.equal(0);
        if (retirement === 'disconnect') expect(loads).to.deep.equal([]);
      } finally {
        el?.remove();
        restore();
      }
    });
  }

  it('contains a throwing mutator without changing the cached canonical SVG', async () => {
    const library = 'throwing-cached-mutator';
    const source = 'https://icons.test/throwing-mutator.svg';
    const message = 'Custom glyph unavailable';
    const failure = new Error('mutator failed after changing its clone');
    let fetches = 0;
    let mutations = 0;
    const restore = stubFetch(() => {
      fetches += 1;
      return Promise.resolve(svgResponse(CIRCLE_SVG));
    });
    let failed: LyraIcon | undefined;
    let plain: LyraIcon | undefined;
    try {
      registerIconLibrary(library, {
        resolver: () => source,
        mutator: (svg) => {
          mutations += 1;
          svg.setAttribute('data-failed-mutator', 'true');
          svg.querySelector('circle')!.remove();
          throw failure;
        },
      });
      failed = await fixture<LyraIcon>(html`<lr-icon label="Glyph" .strings=${{ iconLoadError: message }}></lr-icon>`);
      let loads = 0;
      const errors: Array<{ src: string; error: unknown }> = [];
      failed.addEventListener('lr-load', () => loads += 1);
      failed.addEventListener('lr-error', (event) => errors.push(event.detail));
      const errored = oneEvent(failed, 'lr-error');
      failed.library = library;
      failed.name = 'search';
      await errored;

      expect(mutations).to.equal(1);
      expect(errors.length).to.equal(1);
      expect(errors[0]!.src).to.equal(source);
      expect(errors[0]!.error === failure).to.equal(true);
      expect(loads).to.equal(0);
      expect(partCount(failed, '[part="svg"]')).to.equal(0);
      expect(failed.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(message);
      expect(failed.shadowRoot!.textContent).not.to.include(failure.message);
      const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)!;
      expect(sink.lastElementChild?.textContent).to.equal(message);

      plain = await fixture<LyraIcon>(html`<lr-icon></lr-icon>`);
      const loaded = oneEvent(plain, 'lr-load');
      plain.src = source;
      const event = await loaded;
      expect((event.detail as { src: string }).src).to.equal(source);
      expect(partCount(plain, '[part="svg"] circle')).to.equal(1);
      expect(partCount(plain, '[data-failed-mutator]')).to.equal(0);
      expect(partCount(plain, '[part="error"]')).to.equal(0);
      expect(fetches).to.equal(1);
      expect(mutations).to.equal(1);
      expect(errors.length).to.equal(1);
      expect(loads).to.equal(0);
    } finally {
      failed?.remove();
      plain?.remove();
      unregisterIconLibrary(library);
      restore();
    }
  });

  it('awaits async resolvers with family and variant and drops a superseded result', async () => {
    const resolverCalls: Array<[string, string, string]> = [];
    const requested: string[] = [];
    let resolveClassic!: (url: string) => void;
    const restore = stubFetch((url) => {
      requested.push(url);
      return Promise.resolve(svgResponse(url.includes('sharp') ? RECT_SVG : CIRCLE_SVG));
    });
    try {
      registerIconLibrary('async-lib', {
        resolver: (name, family, variant) => {
          resolverCalls.push([name, family, variant]);
          if (family === 'classic') {
            return new Promise<string>((resolve) => {
              resolveClassic = resolve;
            });
          }
          return Promise.resolve(`https://icons.test/${family}/${variant}/${name}.svg`);
        },
      });
      const el = (await fixture(html`
        <lr-icon library="async-lib" name="star" family="classic" variant="regular"></lr-icon>
      `)) as LyraIcon;
      await waitUntil(() => resolverCalls.length === 1);
      el.family = 'sharp';
      el.variant = 'solid';
      await waitUntil(() => resolverCalls.length === 2);
      await waitUntil(() => partCount(el, '[part="svg"] rect') === 1);
      resolveClassic('https://icons.test/classic/regular/star.svg');
      // wait-reason: negative assertion, the superseded resolver result must not paint or fetch after it resolves
      await aTimeout(20);

      expect(resolverCalls).to.deep.equal([
        ['star', 'classic', 'regular'],
        ['star', 'sharp', 'solid'],
      ]);
      expect(requested).to.deep.equal(['https://icons.test/sharp/solid/star.svg']);
      expect(partCount(el, 'circle')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('deduplicates a remote SVG and does not abort another connected subscriber', async () => {
    let calls = 0;
    let signal: AbortSignal | null | undefined;
    let resolveFetch!: (response: Response) => void;
    const restore = stubFetch((_url, init) => {
      calls += 1;
      signal = init?.signal;
      return new Promise<Response>((resolve, reject) => {
        resolveFetch = resolve;
        init?.signal?.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    });
    try {
      const first = (await fixture(html`<lr-icon src="https://icons.test/shared.svg"></lr-icon>`)) as LyraIcon;
      const second = (await fixture(html`<lr-icon src="https://icons.test/shared.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => calls === 1);
      first.remove();
      expect(signal?.aborted).to.equal(false);

      resolveFetch(svgResponse(CIRCLE_SVG));
      await waitUntil(() => partCount(second, '[part="svg"] circle') === 1);
      expect(calls).to.equal(1);
    } finally {
      restore();
    }
  });

  it('caches a canonical sanitized SVG and clones it before each trusted mutator', async () => {
    let calls = 0;
    const restore = stubFetch(() => {
      calls += 1;
      return Promise.resolve(svgResponse(CIRCLE_SVG));
    });
    try {
      registerIconLibrary('mutator-a', {
        resolver: () => 'https://icons.test/canonical.svg',
        mutator: (svg) => svg.setAttribute('data-owner', 'a'),
      });
      registerIconLibrary('mutator-b', {
        resolver: () => 'https://icons.test/canonical.svg',
        mutator: (svg) => svg.setAttribute('data-owner', 'b'),
      });
      const first = (await fixture(html`<lr-icon library="mutator-a" name="star"></lr-icon>`)) as LyraIcon;
      const second = (await fixture(html`<lr-icon library="mutator-b" name="star"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(first, '[part="svg"]') === 1);
      await waitUntil(() => partCount(second, '[part="svg"]') === 1);

      const plain = (await fixture(html`<lr-icon src="https://icons.test/canonical.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(plain, '[part="svg"]') === 1);
      const firstSvg = first.shadowRoot!.querySelector('[part="svg"]')!;
      const secondSvg = second.shadowRoot!.querySelector('[part="svg"]')!;
      const plainSvg = plain.shadowRoot!.querySelector('[part="svg"]')!;
      expect(firstSvg.getAttribute('data-owner')).to.equal('a');
      expect(secondSvg.getAttribute('data-owner')).to.equal('b');
      expect(plainSvg.hasAttribute('data-owner')).to.equal(false);
      expect(firstSvg.isSameNode(secondSvg)).to.equal(false);
      expect(calls).to.equal(1);
    } finally {
      restore();
    }
  });

  it('evicts retryable remote failures instead of poisoning the icon cache', async () => {
    let calls = 0;
    const restore = stubFetch(() => {
      calls += 1;
      return Promise.resolve(calls === 1 ? svgResponse('', false) : svgResponse(RECT_SVG));
    });
    try {
      const failed = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(failed, 'lr-error');
      failed.src = 'https://icons.test/retry.svg';
      await errored;

      const retried = (await fixture(html`<lr-icon src="https://icons.test/retry.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(retried, '[part="svg"] rect') === 1);
      expect(calls).to.equal(2);
    } finally {
      restore();
    }
  });

  it('never lets a superseded load paint over a newer one', async () => {
    const restore = stubFetch((url) =>
      url.includes('slow')
        ? new Promise<Response>((resolve) => {
            setTimeout(() => resolve(svgResponse(CIRCLE_SVG)), 80);
          })
        : Promise.resolve(svgResponse(RECT_SVG)),
    );
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      el.src = 'https://icons.test/slow.svg';
      await aTimeout(0);
      el.src = 'https://icons.test/fast.svg';
      await waitUntil(() => partCount(el, '[part="svg"] rect') === 1);
      // wait-reason: negative assertion, the superseded slow load (80ms stub) must not paint over the newer one
      await aTimeout(200);
      expect(partCount(el, '[part="svg"] rect')).to.equal(1);
      expect(partCount(el, 'circle')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('names a fetched icon through label and stays hidden without one', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      const el = (await fixture(
        html`<lr-icon src="https://icons.test/star.svg" label="Favorite"></lr-icon>`,
      )) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      const svg = el.shadowRoot!.querySelector('[part="svg"]')!;
      const owner = el.shadowRoot!.querySelector('.semantic-owner')!;
      expect(owner.getAttribute('role')).to.equal('img');
      expect(owner.getAttribute('aria-label')).to.equal('Favorite');
      expect(svg.getAttribute('aria-hidden')).to.equal('true');
      await expect(el).to.be.accessible();

      el.label = '';
      await el.updateComplete;
      expect(owner.hasAttribute('aria-label')).to.be.false;
      expect(owner.getAttribute('aria-hidden')).to.equal('true');
    } finally {
      restore();
    }
  });

  it('keeps the same named semantic owner through loading, loaded, empty, and error states', async () => {
    let resolveSlow: ((response: Response) => void) | undefined;
    const slow = new Promise<Response>((resolve) => {
      resolveSlow = resolve;
    });
    const restore = stubFetch((url) => {
      if (url.endsWith('/slow.svg')) return slow;
      if (url.endsWith('/empty.svg')) return Promise.resolve(svgResponse('   '));
      return Promise.resolve(svgResponse('', false));
    });
    try {
      const el = (await fixture(
        html`<lr-icon src="https://icons.test/slow.svg" label="Remote status"></lr-icon>`,
      )) as LyraIcon;
      await aTimeout(0);
      const owner = el.shadowRoot!.querySelector('.semantic-owner')!;
      expect(owner.getAttribute('role')).to.equal('img');
      expect(owner.getAttribute('aria-label')).to.equal('Remote status');
      expect(el.shadowRoot!.querySelectorAll('[part="svg"]').length).to.equal(0);

      resolveSlow?.(svgResponse(CIRCLE_SVG));
      await waitUntil(() => partCount(el, '[part="svg"]') === 1);
      expect(el.shadowRoot!.querySelector('.semantic-owner') === owner).to.be.true;
      expect(owner.getAttribute('aria-label')).to.equal('Remote status');

      el.src = 'https://icons.test/empty.svg';
      await waitUntil(() => partCount(el, '[part="empty"]') === 1);
      expect(el.shadowRoot!.querySelector('.semantic-owner') === owner).to.be.true;
      expect(owner.getAttribute('aria-label')).to.equal('Remote status');

      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/error.svg';
      await errored;
      expect(el.shadowRoot!.querySelector('.semantic-owner') === owner).to.be.true;
      expect(owner.getAttribute('aria-label')).to.equal('Remote status');
    } finally {
      restore();
    }
  });

  it('exposes fetched use parts and applies independently themeable duotone layers', async () => {
    const duotone =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
      '<defs><path id="shape" d="M2 2h8v8H2z"></path></defs>' +
      '<path class="fa-secondary" d="M14 14h8v8h-8z"></path>' +
      '</svg>';
    const restore = stubFetch(() => Promise.resolve(svgResponse(duotone)));
    try {
      registerIconLibrary('duotone-lib', {
        resolver: () => 'https://icons.test/duotone.svg',
        mutator: (svg) => {
          const primary = document.createElementNS('http://www.w3.org/2000/svg', 'use');
          primary.setAttribute('class', 'fa-primary');
          primary.setAttribute('href', '#shape');
          svg.append(primary);
        },
      });
      const el = (await fixture(html`
        <lr-icon
          library="duotone-lib"
          name="shape"
          style="--primary-color: rgb(255 0 0); --primary-opacity: 0.8; --secondary-color: rgb(0 128 0); --secondary-opacity: 0.2"
        ></lr-icon>
      `)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part~="svg"]') === 1);
      const primary = el.shadowRoot!.querySelector<SVGElement>('.fa-primary')!;
      const secondary = el.shadowRoot!.querySelector<SVGElement>('.fa-secondary')!;
      expect(primary.getAttribute('part')?.split(/\s+/)).to.include('use');
      expect(getComputedStyle(primary).fill).to.equal('rgb(255, 0, 0)');
      expect(getComputedStyle(primary).opacity).to.equal('0.8');
      expect(getComputedStyle(secondary).fill).to.equal('rgb(0, 128, 0)');
      expect(getComputedStyle(secondary).opacity).to.equal('0.2');

      el.swapOpacity = true;
      await el.updateComplete;
      expect(getComputedStyle(primary).opacity).to.equal('0.2');
      expect(getComputedStyle(secondary).opacity).to.equal('0.8');
    } finally {
      restore();
    }
  });

  it('refuses an oversized icon document before it is parsed', async () => {
    const huge = `<svg xmlns="http://www.w3.org/2000/svg"><title>${'x'.repeat(1024 * 1024)}</title></svg>`;
    const restore = stubFetch(() => Promise.resolve(svgResponse(huge)));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/huge.svg';
      await errored;
      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(partCount(el, 'svg')).to.equal(0);
    } finally {
      restore();
    }
  });

  it('rejects a response that is not an SVG document', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse('<p>Not an icon</p>')));
    try {
      const el = (await fixture(html`<lr-icon></lr-icon>`)) as LyraIcon;
      const errored = oneEvent(el, 'lr-error');
      el.src = 'https://icons.test/page.html';
      await errored;
      expect(partCount(el, '[part="error"]')).to.equal(1);
      expect(el.shadowRoot!.textContent!.includes('Not an icon')).to.be.false;
    } finally {
      restore();
    }
  });

  it('re-resolves a remote icon after a disconnect and reconnect', async () => {
    const restore = stubFetch(() => Promise.resolve(svgResponse(CIRCLE_SVG)));
    try {
      const el = (await fixture(html`<lr-icon src="https://icons.test/star.svg"></lr-icon>`)) as LyraIcon;
      await waitUntil(() => partCount(el, '[part="svg"] circle') === 1);
      const parent = el.parentElement!;
      el.remove();
      await aTimeout(0);
      expect(partCount(el, 'circle')).to.equal(0);
      parent.append(el);
      await waitUntil(() => partCount(el, '[part="svg"] circle') === 1);
    } finally {
      restore();
    }
  });

  it('leaves the built-in glyph path untouched when no remote source is configured', async () => {
    let calls = 0;
    const events: string[] = [];
    const restore = stubFetch(() => {
      calls += 1;
      return Promise.resolve(svgResponse(CIRCLE_SVG));
    });
    try {
      const el = (await fixture(html`<lr-icon name="search"></lr-icon>`)) as LyraIcon;
      el.addEventListener('lr-load', () => events.push('load'));
      el.addEventListener('lr-error', () => events.push('error'));
      // wait-reason: negative assertion, a name-only icon must not fetch or emit lr-load/lr-error
      await aTimeout(30);
      expect(calls).to.equal(0);
      expect(events).to.deep.equal([]);
      expect(partCount(el, 'svg > path')).to.equal(1);
      expect(el.shadowRoot!.querySelector('svg')!.getAttribute('aria-hidden')).to.equal('true');
      expect(partCount(el, '[part="error"]')).to.equal(0);
      expect(partCount(el, '[part="empty"]')).to.equal(0);
      // The transform rule keys off these attributes, so an unrotated, unflipped icon must not
      // carry either one — otherwise every icon in the library would grow a stacking context.
      expect(el.hasAttribute('rotate')).to.be.false;
      expect(el.hasAttribute('flip')).to.be.false;
      expect(el.hasAttribute('fixed-width')).to.be.false;
      expect(el.hasAttribute('family')).to.be.false;
      expect(el.hasAttribute('variant')).to.be.false;
      expect(el.hasAttribute('canvas')).to.be.false;
      expect(el.hasAttribute('swap-opacity')).to.be.false;
      expect(el.hasAttribute('animation')).to.be.false;
    } finally {
      restore();
    }
  });
});
