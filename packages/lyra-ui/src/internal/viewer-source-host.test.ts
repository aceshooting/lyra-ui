import { expect, fixture, html } from '@open-wc/testing';
import { LitElement } from 'lit';
import { sinkTexts } from '../../test/announcements.js';
import { LyraResourceLimitError, LyraUserFacingError } from './resource-loader.js';
import { ViewerSourceUrlNotAllowedError, type ViewerSourceToken } from './viewer-source-controller.js';
import {
  ViewerSourceHostController,
  type ViewerSourceErrorPayload,
} from './viewer-source-host.js';

class TestViewerSourceHostElement extends LitElement {
  src = '';
  superseded = false;
  maxBytesLimit = 16;
  detachedCount = 0;
  loads: string[] = [];
  bytes: number[] = [];
  errors: ViewerSourceErrorPayload[] = [];
  customOnDetached = true;
  useFunctionMaxBytes = false;
  keepSource = false;
  fallbackError = false;
  readAsBytes = false;
  lastMoved: boolean | undefined;
  hostController!: ViewerSourceHostController<string>;

  private createController(): ViewerSourceHostController<string> {
    return new ViewerSourceHostController<string>(this, {
      localize: (key) => `loc:${key}`,
      initialSource: '',
      currentSource: () => this.src,
      isSuperseded: () => this.superseded,
      keepSource: this.keepSource,
      fallbackErrorMessage: this.fallbackError ? () => 'custom-fallback' : undefined,
      maxBytes: this.useFunctionMaxBytes ? () => this.maxBytesLimit : this.maxBytesLimit,
      onDetached: this.customOnDetached ? () => { this.detachedCount += 1; } : undefined,
      load: async (response: Response, token: ViewerSourceToken) => {
        if (this.readAsBytes) {
          const buffer = await this.hostController.readArrayBuffer(response);
          if (!this.hostController.isSuperseded(token) && !this.hostController.isStale(token)) {
            this.bytes.push(buffer.byteLength);
          }
          return;
        }
        const text = await this.hostController.readText(response);
        if (!this.hostController.isSuperseded(token)) this.loads.push(text);
      },
      onError: (payload) => {
        this.errors.push(payload);
      },
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.hostController ??= this.createController();
    this.lastMoved = this.hostController.connect();
  }

  override disconnectedCallback(): void {
    this.hostController?.disconnect();
    super.disconnectedCallback();
    this.hostController?.scheduleDetach();
  }

  adoptedCallback(): void {
    this.hostController?.adopted();
  }
}

customElements.define('lr-test-viewer-source-host-controller', TestViewerSourceHostElement);

describe('ViewerSourceHostController', () => {
  const realFetch = window.fetch;

  afterEach(() => {
    window.fetch = realFetch;
  });

  async function mountHost(
    configure?: (el: TestViewerSourceHostElement) => void,
  ): Promise<TestViewerSourceHostElement> {
    const el = document.createElement('lr-test-viewer-source-host-controller') as TestViewerSourceHostElement;
    configure?.(el);
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    wrapper.append(el);
    await el.updateComplete;
    return el;
  }

  it('tracks loadedSource, loads text/bytes, reloads kept bytes, and supports dynamic maxBytes', async () => {
    let fetches = 0;
    window.fetch = () => {
      fetches += 1;
      return Promise.resolve(new Response('hello'));
    };

    const el = await mountHost((host) => {
      host.keepSource = true;
      host.useFunctionMaxBytes = true;
      host.maxBytesLimit = 10;
    });

    expect(el.hostController.loadedSource).to.equal('');
    expect(el.hostController.isSourceCurrent()).to.equal(true);
    const beforeGen = el.hostController.generation;

    el.src = 'https://example.test/doc.txt';
    await el.hostController.begin(el.src);
    expect(el.hostController.generation).to.be.greaterThan(beforeGen);
    expect(el.hostController.loadedSource).to.equal('https://example.test/doc.txt');
    expect(el.loads).to.deep.equal(['hello']);
    expect(fetches).to.equal(1);

    await el.hostController.reload(el.src);
    expect(el.loads).to.deep.equal(['hello', 'hello']);
    expect(fetches).to.equal(1);

    el.maxBytesLimit = 3;
    el.readAsBytes = true;
    await el.hostController.begin(el.src);
    expect(el.errors.length).to.equal(1);
    expect(el.errors[0]!.rawError).to.be.instanceOf(LyraResourceLimitError);
    expect(el.errors[0]!.message()).to.equal('loc:documentPreviewResourceTooLarge');

    el.maxBytesLimit = 10;
    await el.hostController.begin('', new Blob(['abcd']), el.src);
    expect(el.bytes).to.deep.equal([4]);

    const staticHost = await mountHost((host) => {
      host.useFunctionMaxBytes = false;
      host.maxBytesLimit = 16;
    });
    staticHost.src = 'https://example.test/static.txt';
    await staticHost.hostController.begin(staticHost.src);
    expect(staticHost.loads).to.deep.equal(['hello']);
  });

  it('normalizes URL-gate and generic errors, and suppresses errors for superseded sources', async () => {
    let rejectFetch!: (error: unknown) => void;
    window.fetch = () => new Promise<Response>((_resolve, reject) => {
      rejectFetch = reject;
    });

    const el = await mountHost((host) => {
      host.fallbackError = true;
    });

    el.src = 'javascript:alert(1)';
    await el.hostController.begin(el.src);
    expect(el.errors.length).to.equal(1);
    expect(el.errors[0]!.rawError).to.be.instanceOf(ViewerSourceUrlNotAllowedError);
    expect(el.errors[0]!.failure).to.be.instanceOf(LyraUserFacingError);
    expect(el.errors[0]!.message()).to.equal('loc:documentPreviewUrlNotAllowed');

    el.src = 'https://example.test/a.txt';
    const pending = el.hostController.begin(el.src);
    el.src = 'https://example.test/b.txt';
    expect(el.hostController.isSourceCurrent()).to.equal(false);
    rejectFetch(new Error('network boom'));
    await pending;
    expect(el.errors.length, 'superseded source failure must be dropped').to.equal(1);

    el.superseded = true;
    el.hostController.loadedSource = el.src;
    expect(el.hostController.isSourceCurrent()).to.equal(false);

    el.superseded = false;
    window.fetch = () => Promise.reject(new Error('boom'));
    await el.hostController.begin(el.src);
    expect(el.errors.length).to.equal(2);
    expect(el.errors[1]!.message()).to.equal('custom-fallback');
  });

  it('announces load state transitions and handles move vs genuine detach and adoption', async () => {
    const el = await mountHost();
    // The state a host starts in is not news.
    el.hostController.announceLoad({ kind: 'idle' });
    el.hostController.announceLoad({ kind: 'loading' });
    el.hostController.announceLoad({ kind: 'error', message: () => 'failed-now' });
    el.hostController.announceLoad({ kind: 'error' }, 'loading');
    el.hostController.announceLoad({ kind: 'loaded' });
    expect(sinkTexts('polite')).to.deep.equal(['loc:loadingDocument']);
    expect(sinkTexts('assertive')).to.deep.equal(['failed-now', 'loc:loading']);

    const parent = el.parentElement!;
    parent.append(el);
    expect(el.lastMoved, 'same-task DOM move cancels pending detach').to.equal(true);
    await Promise.resolve();
    expect(el.detachedCount).to.equal(0);

    el.remove();
    await Promise.resolve();
    expect(el.detachedCount).to.equal(1);

    // Reconnect and verify adopted() flushes scheduled teardown synchronously.
    parent.append(el);
    el.remove();
    el.adoptedCallback();
    expect(el.detachedCount).to.equal(2);
  });

  it('uses transport.cancel() as the default onDetached callback when none is supplied', async () => {
    let aborted = false;
    window.fetch = (_input, init) => new Promise<Response>(() => {
      init?.signal?.addEventListener('abort', () => { aborted = true; });
    });

    const el = await mountHost((host) => {
      host.customOnDetached = false;
    });

    el.src = 'https://example.test/slow.txt';
    void el.hostController.begin(el.src);
    await Promise.resolve();
    const genBefore = el.hostController.generation;
    el.hostController.cancel();
    expect(el.hostController.generation).to.be.greaterThan(genBefore);
    expect(aborted).to.equal(true);

    el.remove();
    await Promise.resolve();
    // cancel() above, the transport's own disconnect, then the default callback.
    expect(el.hostController.generation).to.equal(genBefore + 3);
  });
});
