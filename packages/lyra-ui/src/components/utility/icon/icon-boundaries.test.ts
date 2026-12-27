import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { registerIconLibrary, unregisterIconLibrary } from './icon-library.js';
import type { IconRemoteHost } from './icon-remote-runtime.js';
import { __clearIconResourceCacheForTesting } from './icon-resource.js';
import { __setIconChunkLoadersForTesting, LyraIcon } from './icon.class.js';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-icon.js';

type RemoteRuntimeModule = typeof import('./icon-remote-runtime.js');

class ProbeIcon extends LyraIcon {
  setLoader(loader: (() => Promise<RemoteRuntimeModule>) | undefined): void {
    this.remoteRuntimeLoader = loader;
  }

  disconnectOnNextUpdateComplete = false;

  protected override async getUpdateComplete(): Promise<boolean> {
    const result = await super.getUpdateComplete();
    if (this.disconnectOnNextUpdateComplete) {
      this.disconnectOnNextUpdateComplete = false;
      this.remove();
    }
    return result;
  }
}

if (!customElements.get('lr-probe-icon-boundary')) {
  customElements.define('lr-probe-icon-boundary', ProbeIcon);
}

describe('lr-icon boundary guards and remote runtime failures', () => {
  afterEach(() => {
    __clearIconResourceCacheForTesting();
    unregisterIconLibrary('probe-chunk-fail');
  });

  it('re-homes its error announcement sink when adopted into another document', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response('', { status: 404 })) as typeof fetch;
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const el = await fixture<LyraIcon>(html`<lr-icon label="Alert" src="https://icons.test/missing.svg"></lr-icon>`);
      await oneEvent(el, 'lr-error');
      await el.updateComplete;
      const frameDoc = frame.contentDocument!;
      frameDoc.body.append(el);
      expect(el.ownerDocument === frameDoc).to.equal(true);
      el.remove();
    } finally {
      window.fetch = originalFetch;
      frame.remove();
    }
  });

  it('guards custom slotted SVG syncing when missing svg, disconnected, or inside a windowless document', async () => {
    const el = await fixture<LyraIcon>(html`
      <lr-icon><circle cx="12" cy="12" r="5"></circle></lr-icon>
    `);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[data-lr-custom-copy]').length).to.equal(1);

    // Disconnected custom sync skips MutationObserver setup cleanly.
    el.remove();
    el.path = 'M0 0';
    await el.updateComplete;
    el.path = '';
    await el.updateComplete;
    expect(el.isConnected).to.equal(false);

    // Windowless document has no defaultView MutationObserver constructor.
    const windowlessDoc = document.implementation.createHTMLDocument('windowless');
    const windowlessIcon = document.createElement('lr-icon') as LyraIcon;
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '4');
    windowlessIcon.append(circle);
    document.body.append(windowlessIcon);
    await windowlessIcon.updateComplete;
    windowlessDoc.body.append(windowlessIcon);
    windowlessIcon.name = 'unknown-glyph';
    await windowlessIcon.updateComplete;
    windowlessIcon.name = '';
    await windowlessIcon.updateComplete;
    expect(windowlessIcon.shadowRoot!.querySelectorAll('[data-lr-custom-copy]').length).to.equal(1);

    // Missing internal svg element exits syncCustomNodes safely.
    const missingSvgIcon = await fixture<LyraIcon>(html`<lr-icon></lr-icon>`);
    missingSvgIcon.shadowRoot!.querySelector('svg')!.remove();
    missingSvgIcon.name = 'unknown-glyph';
    await missingSvgIcon.updateComplete;
    expect(missingSvgIcon.shadowRoot!.querySelector('svg') === null).to.equal(true);
  });

  it('settles after a failed custom-SVG chunk load and draws the content once a later load succeeds', async () => {
    let loads = 0;
    __setIconChunkLoadersForTesting({ safeSvg: () => {
      loads += 1;
      return loads === 1 ? Promise.reject(new Error('chunk failed')) : import('../../../internal/safe-svg.js');
    } });
    const copies = (icon: LyraIcon): number => icon.shadowRoot!.querySelectorAll('[data-lr-custom-copy]').length;
    try {
      const first = await fixture<LyraIcon>(html`<lr-icon><circle cx="12" cy="12" r="5"></circle></lr-icon>`);
      await waitUntil(() => loads === 1, 'the chunk was never requested');
      await first.updateComplete;
      expect(copies(first)).to.equal(0);

      const second = await fixture<LyraIcon>(html`<lr-icon><circle cx="12" cy="12" r="5"></circle></lr-icon>`);
      await waitUntil(() => copies(second) === 1, 'a later icon never retried the chunk');
      expect(loads).to.equal(2);

      first.querySelector('circle')!.setAttribute('r', '6');
      await waitUntil(() => copies(first) === 1, 'the first icon never recovered');
    } finally {
      __setIconChunkLoadersForTesting();
    }
  });

  it('downloads the remote-icon chunk again after a failed load, for later icons and for a new src', async () => {
    let online = false;
    __setIconChunkLoadersForTesting({ remoteRuntime: () => online
      ? Promise.resolve({
        async runIconRemoteLoad(host: IconRemoteHost, generation: number) {
          await host.publishSpriteIcon('#loaded', generation);
        },
      } as RemoteRuntimeModule)
      : Promise.reject(new Error('chunk failed')) });
    const has = (icon: LyraIcon, name: string): boolean => icon.shadowRoot!.querySelector(`[part="${name}"]`) !== null;
    try {
      const first = await fixture<LyraIcon>(html`<lr-icon src="https://icons.test/first.svg"></lr-icon>`);
      await waitUntil(() => has(first, 'error'), 'the failed load was never reported');

      online = true;
      const second = await fixture<LyraIcon>(html`<lr-icon src="https://icons.test/second.svg"></lr-icon>`);
      await waitUntil(() => has(second, 'use'), 'a later icon never retried the chunk');
      first.src = 'https://icons.test/third.svg';
      await waitUntil(() => has(first, 'use'), 'the first icon never recovered');
    } finally {
      __setIconChunkLoadersForTesting();
    }
  });

  it('reports lr-error when remote runtime loading fails for src and library icons, and suppresses stale or disconnected failures', async () => {
    registerIconLibrary('probe-chunk-fail', { resolver: (name) => `https://icons.test/${name}.svg` });

    // 1. Rejection on src load emits lr-error with src.
    const srcIcon = document.createElement('lr-probe-icon-boundary') as ProbeIcon;
    srcIcon.setLoader(() => Promise.reject(new Error('chunk failed')));
    document.body.append(srcIcon);
    try {
      const errorPromise = oneEvent(srcIcon, 'lr-error');
      srcIcon.src = 'https://icons.test/chunk-fail.svg';
      const event = (await errorPromise) as CustomEvent<{ src: string }>;
      expect(event.detail.src).to.equal('https://icons.test/chunk-fail.svg');
      expect(srcIcon.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    } finally {
      srcIcon.remove();
    }

    // 2. Rejection on registered library load emits lr-error with icon name.
    const libIcon = document.createElement('lr-probe-icon-boundary') as ProbeIcon;
    libIcon.setLoader(() => Promise.reject(new Error('library chunk failed')));
    document.body.append(libIcon);
    try {
      const errorPromise = oneEvent(libIcon, 'lr-error');
      libIcon.library = 'probe-chunk-fail';
      libIcon.name = 'spark';
      const event = (await errorPromise) as CustomEvent<{ src: string }>;
      expect(event.detail.src).to.equal('spark');
    } finally {
      libIcon.remove();
    }

    // 3. Rejection settling after disconnect suppresses error state and events.
    let rejectDeferred!: (err: Error) => void;
    const detachedIcon = document.createElement('lr-probe-icon-boundary') as ProbeIcon;
    const deferred = new Promise<RemoteRuntimeModule>((_resolve, reject) => { rejectDeferred = reject; });
    detachedIcon.setLoader(() => deferred);
    document.body.append(detachedIcon);
    let detachedErrors = 0;
    detachedIcon.addEventListener('lr-error', () => { detachedErrors += 1; });
    detachedIcon.src = 'https://icons.test/detached-chunk.svg';
    await Promise.resolve();
    detachedIcon.remove();
    rejectDeferred(new Error('late chunk failure'));
    await aTimeout(10);
    expect(detachedErrors).to.equal(0);

    // 4. Connected icon whose earlier runtime-load promise rejects after src moved on suppresses stale error.
    let rejectFirst!: (err: Error) => void;
    let firstLoaderCalls = 0;
    const supersededIcon = document.createElement('lr-probe-icon-boundary') as ProbeIcon;
    const firstDeferred = new Promise<RemoteRuntimeModule>((_resolve, reject) => { rejectFirst = reject; });
    supersededIcon.setLoader(() => {
      firstLoaderCalls += 1;
      return firstDeferred;
    });
    document.body.append(supersededIcon);
    let supersededErrors = 0;
    supersededIcon.addEventListener('lr-error', () => { supersededErrors += 1; });
    try {
      await supersededIcon.updateComplete;
      supersededIcon.src = 'https://icons.test/superseded-first.svg';
      // Wait for both updated() and scheduleAfterUpdate(() => void this.load()) to invoke the loader.
      await aTimeout(0);
      expect(firstLoaderCalls).to.be.greaterThan(1);
      supersededIcon.setLoader(() => Promise.resolve({
        async runIconRemoteLoad() {},
      } as RemoteRuntimeModule));
      supersededIcon.src = 'https://icons.test/superseded-second.svg';
      await aTimeout(0);
      rejectFirst(new Error('stale chunk failure'));
      await aTimeout(15);
      expect(supersededErrors).to.equal(0);
    } finally {
      supersededIcon.remove();
    }

    // 5. Disconnecting while rendering the runtime-load error state suppresses lr-error.
    const midRenderIcon = document.createElement('lr-probe-icon-boundary') as ProbeIcon;
    midRenderIcon.setLoader(() => Promise.reject(new Error('mid-render chunk failure')));
    document.body.append(midRenderIcon);
    let midRenderErrors = 0;
    midRenderIcon.addEventListener('lr-error', () => { midRenderErrors += 1; });
    try {
      await midRenderIcon.updateComplete;
      midRenderIcon.disconnectOnNextUpdateComplete = true;
      midRenderIcon.src = 'https://icons.test/mid-render.svg';
      await aTimeout(20);
      expect(midRenderErrors).to.equal(0);
    } finally {
      midRenderIcon.remove();
    }
  });

  it('ignores stale-generation applyErrorState and publishSpriteIcon callbacks from remote runtime', async () => {
    const staleIcon = document.createElement('lr-probe-icon-boundary') as ProbeIcon;
    let callbacksRan = false;
    staleIcon.setLoader(() =>
      Promise.resolve({
        async runIconRemoteLoad(host: IconRemoteHost, generation: number) {
          await host.applyErrorState('load', generation + 1);
          await host.publishSpriteIcon('sprite.svg#stale', generation + 1);
          callbacksRan = true;
        },
      } as RemoteRuntimeModule),
    );
    document.body.append(staleIcon);
    try {
      staleIcon.src = 'https://icons.test/stale-callbacks.svg';
      await aTimeout(20);
      expect(callbacksRan).to.equal(true);
      expect(staleIcon.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
      expect(staleIcon.shadowRoot!.querySelector('use') === null).to.equal(true);
    } finally {
      staleIcon.remove();
    }
  });
});

it('announces a failed remote runtime once for a named visible icon only', async () => {
  const icons = ['Alert', '', 'Gone'].map((label) => {
    const icon = document.createElement('lr-probe-icon-boundary') as ProbeIcon;
    icon.setLoader(() => Promise.reject(new Error('chunk failed')));
    icon.strings = { iconLoadError: `Failed ${label || 'unnamed'}` };
    icon.label = label;
    icon.src = 'https://icons.test/runtime.svg';
    return icon;
  });
  document.body.append(...icons);
  const spoken = (): string[] => sinkTexts('assertive').filter((text) => text.startsWith('Failed '));
  try {
    await oneEvent(icons[2]!, 'lr-error');
    icons[2]!.remove();
    await waitUntil(() => spoken().length > 0, 'the failure is announced');
    // wait-reason: an announcement of the unnamed or removed icon would follow within 100 ms
    await aTimeout(200);
    expect(spoken()).to.deep.equal(['Failed Alert']);
  } finally {
    for (const icon of icons) icon.remove();
  }
});
