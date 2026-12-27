import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { nothing } from 'lit';
import { sinkTexts } from '../../../../test/announcements.js';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer } from '../../lr-openapi-viewer.js';
import { createViewContext } from './openapi-context.js';
import {
  OpenapiDetailBridge,
  OpenapiNavigationBridge,
  OpenapiTryItBridge,
  setOpenapiLazyBridgeLoadersForTest,
} from './openapi-lazy-bridges.js';
import { readReference } from './openapi-reference.js';
import { resolveOperationDetail } from './openapi-operation.js';

const SAMPLE_SPEC = {
  openapi: '3.1.0',
  paths: {
    '/pets': {
      post: {
        tags: ['Pets'],
        operationId: 'createPet',
        summary: 'Create pet',
        requestBody: {
          content: {
            'application/json': {
              schema: { type: 'object', properties: { name: { type: 'string' } } },
            },
          },
        },
        responses: { '200': { description: 'OK' } },
      },
    },
  },
};

function createTestContext() {
  return createViewContext({
    localize: (key) => String(key),
    strings: {},
    locale: 'en',
    markdownLinks: () => nothing,
  });
}

describe('OpenAPI lazy bridges', () => {
  afterEach(() => {
    setOpenapiLazyBridgeLoadersForTest();
  });

  it('recovers from navigation load failure, replays queued pins when connected, and skips detached hosts', async () => {
    setOpenapiLazyBridgeLoadersForTest({
      navigation: () => Promise.reject(new Error('nav offline')),
    });
    const host = await fixture<HTMLElement>(html`<div><section class="entry">Pets</section></div>`);
    const entry = host.querySelector<HTMLElement>('.entry')!;
    let loadedCount = 0;
    const bridge = new OpenapiNavigationBridge(host, () => {}, () => { loadedCount++; });

    // Pre-load calls before module is available.
    bridge.resume();
    bridge.revealCurrentEntry(host);
    bridge.observe([]);
    bridge.pin(entry);
    expect(bridge.ensureLoaded()).to.equal(false);
    // Wait for rejected load to settle and clear pending state.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadedCount).to.equal(0);

    // Restore loader: queued connected pin is replayed once loaded.
    setOpenapiLazyBridgeLoadersForTest();
    expect(bridge.ensureLoaded()).to.equal(false);
    await waitUntil(() => loadedCount === 1);
    expect(bridge.ensureLoaded()).to.equal(true);
    bridge.pin(entry);
    bridge.resume();
    bridge.disconnect();

    // Disconnected pinned target is ignored after load; detached host skips onLoaded.
    let releaseNav!: (mod: typeof import('./openapi-navigation.js')) => void;
    setOpenapiLazyBridgeLoadersForTest({
      navigation: () => new Promise((resolve) => { releaseNav = resolve; }),
    });
    const host2 = await fixture<HTMLElement>(html`<div></div>`);
    let loaded2 = 0;
    const bridge2 = new OpenapiNavigationBridge(host2, () => {}, () => { loaded2++; });
    const detachedEntry = document.createElement('div');
    bridge2.pin(detachedEntry);
    bridge2.ensureLoaded();
    releaseNav(await import('./openapi-navigation.js'));
    await waitUntil(() => loaded2 === 1);
    bridge2.disconnect();

    let releaseDetached!: (mod: typeof import('./openapi-navigation.js')) => void;
    setOpenapiLazyBridgeLoadersForTest({
      navigation: () => new Promise((resolve) => { releaseDetached = resolve; }),
    });
    const host3 = await fixture<HTMLElement>(html`<div></div>`);
    let loaded3 = 0;
    const bridge3 = new OpenapiNavigationBridge(host3, () => {}, () => { loaded3++; });
    bridge3.ensureLoaded();
    host3.remove();
    releaseDetached(await import('./openapi-navigation.js'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loaded3).to.equal(0);
  });

  it('shows its navigation when it loaded while the viewer was out of the page, and names a failed part', async () => {
    let release!: (mod: typeof import('./openapi-navigation.js')) => void;
    setOpenapiLazyBridgeLoadersForTest({
      navigation: () => new Promise((resolve) => { release = resolve; }),
      detail: () => Promise.reject(new Error('offline')),
    });
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const viewer = document.createElement('lr-openapi-viewer') as LyraOpenapiViewer;
    viewer.withNavigation = true;
    viewer.spec = SAMPLE_SPEC;
    wrapper.append(viewer);
    await waitUntil(() => viewer.shadowRoot?.querySelector('[part="content"]'));
    expect(viewer.shadowRoot!.querySelector('[part="navigation"]') === null).to.equal(true);
    viewer.remove();
    release(await import('./openapi-navigation.js'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    wrapper.append(viewer);
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="navigation"]') !== null, 'navigation');

    viewer.shadowRoot!.querySelector<HTMLButtonElement>('[part="content"] button')!.click();
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="error"]') !== null, 'the notice');
    expect(viewer.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('This component could not be loaded.');
    setOpenapiLazyBridgeLoadersForTest();
    viewer.requestUpdate();
    await waitUntil(() => viewer.shadowRoot!.querySelector('[part="error"]') === null, 'the operation arrives');
  });

  it('shows and announces nothing for a part that is no longer wanted when its code fails to load', async () => {
    let fail!: (error: Error) => void;
    setOpenapiLazyBridgeLoadersForTest({ navigation: () => new Promise((_resolve, reject) => { fail = reject; }) });
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const viewer = document.createElement('lr-openapi-viewer') as LyraOpenapiViewer;
    viewer.withNavigation = true;
    viewer.spec = SAMPLE_SPEC;
    // updateComplete waits for the navigation, so these waits look at the element instead.
    wrapper.append(viewer);
    await waitUntil(() => fail !== undefined);
    viewer.withNavigation = false;
    await waitUntil(() => !viewer.isUpdatePending);
    fail(new Error('offline'));
    // wait-reason: an unwanted notice or announcement would arrive late, on a timer.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(viewer.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(sinkTexts('assertive').filter((text) => text.includes('could not be loaded'))).to.deep.equal([]);
  });

  it('recovers from detail module failure and skips detached hosts when detail load completes', async () => {
    setOpenapiLazyBridgeLoadersForTest({
      detail: () => Promise.reject(new Error('detail offline')),
    });
    const host = await fixture<HTMLElement>(html`<div></div>`);
    let loadedCount = 0;
    const bridge = new OpenapiDetailBridge(host, () => { loadedCount++; });
    expect(bridge.ensureLoaded()).to.equal(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadedCount).to.equal(0);

    // Deferred load where host disconnects before settlement skips onLoaded.
    let releaseDetail!: (mod: typeof import('./openapi-detail.js')) => void;
    setOpenapiLazyBridgeLoadersForTest({
      detail: () => new Promise((resolve) => { releaseDetail = resolve; }),
    });
    const detachedHost = await fixture<HTMLElement>(html`<div></div>`);
    let detachedLoaded = 0;
    const detachedBridge = new OpenapiDetailBridge(detachedHost, () => { detachedLoaded++; });
    detachedBridge.ensureLoaded();
    detachedHost.remove();
    releaseDetail(await import('./openapi-detail.js'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(detachedLoaded).to.equal(0);
    expect(detachedBridge.ensureLoaded()).to.equal(true);
    detachedBridge.clearCaches();
  });

  it('handles Try-It pre-load fallbacks, load failures, detached hosts, lazy submit, and re-entrant submission', async () => {
    setOpenapiLazyBridgeLoadersForTest({
      tryIt: () => Promise.reject(new Error('try-it offline')),
    });
    const host = await fixture<HTMLElement>(html`<div></div>`);
    let loadedCount = 0;
    let changedCount = 0;
    const bridge = new OpenapiTryItBridge(host, () => { changedCount++; }, () => { loadedCount++; });

    expect(bridge.outcome).to.equal(undefined);
    expect(bridge.attempt).to.equal(0);
    expect(bridge.running).to.equal(false);
    expect(bridge.formatHttpStatus(201, 'en')).to.equal('201');
    expect(bridge.serverTextareaText()).to.equal('');
    bridge.cancel();
    bridge.stop();
    expect(bridge.ensureLoaded()).to.equal(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadedCount).to.equal(0);

    // Deferred load where host disconnects skips onLoaded.
    let releaseTryIt!: (mod: typeof import('./openapi-try-it.js')) => void;
    setOpenapiLazyBridgeLoadersForTest({
      tryIt: () => new Promise((resolve) => { releaseTryIt = resolve; }),
    });
    const detachedHost = await fixture<HTMLElement>(html`<div></div>`);
    let detachedLoaded = 0;
    const detachedBridge = new OpenapiTryItBridge(detachedHost, () => {}, () => { detachedLoaded++; });
    detachedBridge.ensureLoaded();
    detachedHost.remove();
    releaseTryIt(await import('./openapi-try-it.js'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(detachedLoaded).to.equal(0);

    // Submit while tryItModule is still unloaded loads lazily and honors isCurrent() and running guards.
    setOpenapiLazyBridgeLoadersForTest();
    const reference = readReference(SAMPLE_SPEC);
    const item = reference.operations[0]!;
    const detail = resolveOperationDetail(reference.doc, item);
    const form = await fixture<HTMLFormElement>(html`<form><textarea name="body" data-json>{"name":"Ada"}</textarea></form>`);

    const freshBridge = new OpenapiTryItBridge(host, () => { changedCount++; }, () => { loadedCount++; });
    let handlerCalls = 0;
    await freshBridge.submit({
      form,
      handler: async () => { handlerCalls++; return new Response('ok'); },
      item,
      operationId: 'createPet',
      detail,
      mediaType: 'application/json',
      maxBodyLength: 1024,
      maxResponseBytes: 1024,
      invalidJsonMessage: 'Invalid JSON',
      view: window,
      onFocusInForm: () => {},
      isCurrent: () => false,
    });
    expect(handlerCalls).to.equal(0);

    // While one submission is running, a concurrent submit() returns immediately without invoking handler twice.
    let finishFetch!: (response: Response) => void;
    const pendingSubmit = freshBridge.submit({
      form,
      handler: () => {
        handlerCalls++;
        return new Promise<Response>((resolve) => { finishFetch = resolve; });
      },
      item,
      operationId: 'createPet',
      detail,
      mediaType: 'application/json',
      maxBodyLength: 1024,
      maxResponseBytes: 1024,
      invalidJsonMessage: 'Invalid JSON',
      view: window,
      onFocusInForm: () => {},
      isCurrent: () => true,
    });
    await waitUntil(() => freshBridge.running);
    await freshBridge.submit({
      form,
      handler: async () => { handlerCalls++; return new Response('dup'); },
      item,
      operationId: 'createPet',
      detail,
      mediaType: 'application/json',
      maxBodyLength: 1024,
      maxResponseBytes: 1024,
      invalidJsonMessage: 'Invalid JSON',
      view: window,
      onFocusInForm: () => {},
      isCurrent: () => true,
    });
    expect(handlerCalls).to.equal(1);
    finishFetch(new Response('{"ok":true}', { status: 200 }));
    await pendingSubmit;
    expect(changedCount).to.be.greaterThan(0);
    expect(freshBridge.formatHttpStatus(200, 'en')).to.equal('200');

    // Render populates serverTextareaText; clearing resets it to empty string.
    const rendered = freshBridge.render(createTestContext(), {
      detail,
      mediaType: 'application/json',
      maxBodyLength: 1024,
      indentJson: false,
      outcome: undefined,
      onSubmit: () => {},
      onMediaType: () => {},
      onCancel: () => {},
      onSave: () => {},
    });
    expect(rendered !== nothing).to.equal(true);
    expect(typeof freshBridge.serverTextareaText()).to.equal('string');
    freshBridge.clearServerTextareaTexts();
    expect(freshBridge.serverTextareaText()).to.equal('');
  });
});
