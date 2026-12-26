import { aTimeout, expect, fixture, fixtureCleanup, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { twoFrames } from '../frames.js';

export interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (error: unknown) => void;
}

/** Creates an externally settled promise for deterministic transport ordering tests. */
export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

export interface PendingBodyController {
  readonly stream: ReadableStream<Uint8Array>;
  readonly demanded: boolean;
  finish(text: string): void;
  fail(error: unknown): void;
}

/** Creates a demand-tracked response stream that can ignore cancellation to test late-body rejection. */
export function pendingBody(): PendingBodyController {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let demanded = false;
  let settled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(value) { controller = value; },
    pull() { demanded = true; },
    cancel() { settled = true; },
  }, { highWaterMark: 0 });
  return {
    stream,
    get demanded() { return demanded; },
    finish(text: string) {
      if (settled) return;
      settled = true;
      controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
    fail(error: unknown) {
      if (settled) return;
      settled = true;
      controller.error(error);
    },
  };
}

export interface TransportViewerElement extends HTMLElement {
  src: string;
  readonly updateComplete: Promise<boolean>;
}

export interface ViewerFetchAbortOwnershipOptions<_T extends TransportViewerElement = TransportViewerElement> {
  readonly tag: string;
  readonly extension: string;
  readonly documentText: string;
  readonly readySelector: string;
  readonly render: (strings?: Record<string, string>) => TemplateResult;
  readonly extraTests?: () => void;
}

/** Shared request-cancellation and same-task-move contract for text/XML/HTML/SVG remote viewers. */
export function describeViewerFetchAbortOwnership<T extends TransportViewerElement>(
  options: ViewerFetchAbortOwnershipOptions<T>,
): void {
  const { tag, extension, documentText, readySelector, render, extraTests } = options;

  describe(`${tag} request cancellation ownership`, () => {
    it('reports an active fetch AbortError through localized error chrome and clears loading', async () => {
      const originalFetch = window.fetch;
      const failure = new DOMException('Transport stopped unexpectedly', 'AbortError');
      const message = 'The remote document could not be loaded';
      let rejectFetch: ((reason: unknown) => void) | undefined;
      let signal: AbortSignal | null | undefined;
      let el: T | undefined;
      window.fetch = async (_input, init) => {
        signal = init?.signal;
        return new Promise<Response>((_resolve, reject) => { rejectFetch = reject; });
      };
      try {
        el = await fixture<T>(render({ documentPreviewFailedToLoad: message }));
        const errors: unknown[] = [];
        el.addEventListener('lr-render-error', event => { errors.push((event as CustomEvent<{ error: unknown }>).detail.error); });
        el.src = `https://example.test/active.${extension}`;
        await waitUntil(() => rejectFetch !== undefined, 'the active fetch starts');
        await el.updateComplete;
        expect(signal?.aborted).to.equal(false);
        expect(el.isConnected).to.equal(true);
        expect(el.shadowRoot!.querySelector('[part~="spinner"]') !== null).to.equal(true);
        expect(el.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-busy')).to.equal('true');

        rejectFetch!(failure);
        await waitUntil(() => el!.shadowRoot!.querySelector('[part~="error"]') !== null,
          'the active abort-shaped rejection receives visible failure feedback');
        await el.updateComplete;
        expect(errors.length).to.equal(1);
        expect(errors[0] === failure).to.equal(true);
        expect(signal?.aborted).to.equal(false);
        expect(el.shadowRoot!.querySelector('[part~="error"]')?.textContent).to.equal(message);
        expect(el.shadowRoot!.textContent).not.to.include(failure.message);
        expect(el.shadowRoot!.querySelector('[part~="spinner"]') === null).to.equal(true);
        expect(el.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-busy')).to.equal('false');
      } finally {
        el?.remove();
        window.fetch = originalFetch;
      }
    });

    it('finishes a pending document load after a same-task DOM move without changing src', async () => {
      const originalFetch = window.fetch;
      const source = `https://example.test/pending-move.${extension}`;
      let resolveFirst: ((response: Response) => void) | undefined;
      let firstSignal: AbortSignal | null | undefined;
      let el: T | undefined;
      window.fetch = async (_input, init) => {
        if (resolveFirst) return new Response(documentText);
        firstSignal = init?.signal;
        return new Promise<Response>((resolve, reject) => {
          resolveFirst = resolve;
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Owner retired the pending request', 'AbortError'));
          }, { once: true });
        });
      };
      try {
        el = await fixture<T>(render());
        const errors: unknown[] = [];
        el.addEventListener('lr-render-error', event => { errors.push((event as CustomEvent<{ error: unknown }>).detail.error); });
        el.src = source;
        await waitUntil(() => resolveFirst !== undefined, 'the pending document fetch starts');
        await el.updateComplete;
        expect(firstSignal?.aborted).to.equal(false);
        expect(el.shadowRoot!.querySelector('[part~="spinner"]') !== null).to.equal(true);
        const parent = el.parentNode!;
        el.remove();
        parent.appendChild(el);
        expect(el.isConnected).to.equal(true);
        resolveFirst!(new Response(documentText));

        await waitUntil(() => el!.shadowRoot!.querySelector(readySelector) !== null &&
          el!.shadowRoot!.textContent!.includes('Resumed document'),
        'the moved viewer eventually renders its unchanged source', { timeout: 5000 });
        await el.updateComplete;
        expect(el.src).to.equal(source);
        expect(el.shadowRoot!.querySelector('[part~="spinner"]') === null).to.equal(true);
        expect(el.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-busy')).to.equal('false');
        expect(el.shadowRoot!.querySelector('[part~="error"]') === null).to.equal(true);
        expect(errors).to.deep.equal([]);
      } finally {
        el?.remove();
        window.fetch = originalFetch;
      }
    });

    it('recovers from a same-task move during body reading and ignores the late retired body', async () => {
      const originalFetch = window.fetch;
      let bodyReadStarted = false;
      let bodyController!: ReadableStreamDefaultController<Uint8Array>;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) { bodyController = controller; },
        pull() { bodyReadStarted = true; },
      }, { highWaterMark: 0 });
      let firstSignal: AbortSignal | null | undefined;
      let fetched = false;
      let el: T | undefined;
      window.fetch = async (_input, init) => {
        if (fetched) return new Response(documentText);
        fetched = true;
        firstSignal = init?.signal;
        return new Response(stream);
      };
      try {
        el = await fixture<T>(render());
        const errors: unknown[] = [];
        el.addEventListener('lr-render-error', event => { errors.push((event as CustomEvent<{ error: unknown }>).detail.error); });
        el.src = `https://example.test/pending-body.${extension}`;
        await waitUntil(() => bodyReadStarted, 'the viewer has started reading the response body');
        await el.updateComplete;
        expect(firstSignal?.aborted).to.equal(false);
        expect(el.shadowRoot!.querySelector('[part~="spinner"]') !== null).to.equal(true);
        const parent = el.parentNode!;
        el.remove();
        parent.appendChild(el);
        await waitUntil(() => el!.shadowRoot!.querySelector(readySelector) !== null &&
          el!.shadowRoot!.textContent!.includes('Resumed document'),
        'the moved viewer renders the current response', { timeout: 5000 });
        expect(firstSignal?.aborted).to.equal(true);

        // A detached response stream may ignore transport cancellation and finish late.
        bodyController.enqueue(new TextEncoder().encode(documentText.replace('Resumed document', 'Retired document')));
        bodyController.close();
        // wait-reason: settle the retired body continuation before checking that it cannot replace current content
        await aTimeout(0);
        await el.updateComplete;
        expect(el.shadowRoot!.textContent).to.include('Resumed document');
        expect(el.shadowRoot!.textContent).not.to.include('Retired document');
        expect(el.shadowRoot!.querySelector('[part~="spinner"]') === null).to.equal(true);
        expect(el.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-busy')).to.equal('false');
        expect(el.shadowRoot!.querySelector('[part~="error"]') === null).to.equal(true);
        expect(errors).to.deep.equal([]);
      } finally {
        el?.remove();
        window.fetch = originalFetch;
        if (stream.locked) bodyController.error(new DOMException('Fixture cleanup', 'AbortError'));
      }
    });

    extraTests?.();

    for (const retirement of ['replacement', 'disconnect'] as const) {
      it(`keeps an owner-cancelled fetch silent after ${retirement}`, async () => {
        const originalFetch = window.fetch;
        const requests: Array<{ signal: AbortSignal | null | undefined; reject: (reason: unknown) => void }> = [];
        let el: T | undefined;
        window.fetch = async (_input, init) => new Promise<Response>((_resolve, reject) => {
          requests.push({ signal: init?.signal, reject });
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Owner retired the request', 'AbortError'));
          }, { once: true });
        });
        try {
          el = await fixture<T>(render());
          const errors: unknown[] = [];
          el.addEventListener('lr-render-error', event => { errors.push((event as CustomEvent<{ error: unknown }>).detail.error); });
          el.src = `https://example.test/retired.${extension}`;
          await waitUntil(() => requests.length === 1, 'the first request starts');
          expect(requests[0]!.signal?.aborted).to.equal(false);
          if (retirement === 'replacement') {
            el.src = `https://example.test/current.${extension}`;
            await waitUntil(() => requests.length === 2, 'the replacement request starts');
          } else {
            el.remove();
          }
          await waitUntil(() => requests[0]!.signal?.aborted === true, 'the owner aborts the retired request');
          // wait-reason: allow the retired fetch rejection to settle before checking silent cancellation
          await aTimeout(0);
          await el.updateComplete;
          expect(errors).to.deep.equal([]);
          expect(el.shadowRoot!.querySelector('[part~="error"]') === null).to.equal(true);
          if (retirement === 'replacement') {
            expect(requests[1]!.signal?.aborted).to.equal(false);
            expect(el.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-busy')).to.equal('true');
            const currentFailure = new Error('Current transport failed');
            requests[1]!.reject(currentFailure);
            await waitUntil(() => errors.length === 1, 'the current request still reports its own failure');
            await el.updateComplete;
            expect(errors[0] === currentFailure).to.equal(true);
            expect(el.shadowRoot!.querySelector('[part~="error"]') !== null).to.equal(true);
            expect(el.shadowRoot!.querySelector('[part~="spinner"]') === null).to.equal(true);
          }
        } finally {
          el?.remove();
          window.fetch = originalFetch;
        }
      });
    }
  });
}

export interface MountedTransportViewer<T extends TransportViewerElement> {
  readonly element: T;
  readonly errors: unknown[];
}

export interface ViewerByteTransportOwnershipOptions<T extends TransportViewerElement> {
  readonly tag: string;
  readonly mount: () => Promise<MountedTransportViewer<T>>;
  readonly bytes: (fresh: boolean) => Promise<ArrayBuffer>;
  readonly loaded: (element: T) => Promise<void>;
  readonly assertCurrent: (element: T) => void;
  readonly includeQueuedBeforeReplace?: boolean;
  readonly leadingTests?: () => void;
  readonly extraTests?: (mount: () => Promise<MountedTransportViewer<T>>) => void;
}

/** Shared transport-ownership contract for binary/archive remote viewers (`archive`, `docx`, `pdf`, `pptx`). */
export function describeViewerByteTransportOwnership<T extends TransportViewerElement>(
  options: ViewerByteTransportOwnershipOptions<T>,
): void {
  const { tag, mount, bytes, loaded, assertCurrent, includeQueuedBeforeReplace = false, leadingTests, extraTests } = options;

  describe(`${tag} transport ownership`, () => {
    const originalFetch = window.fetch;
    afterEach(() => { fixtureCleanup(); window.fetch = originalFetch; });

    leadingTests?.();

    it('reports an active AbortError with a live signal and recovers on a new source', async () => {
      const pending = deferred<Response>();
      let signal: AbortSignal | null | undefined;
      window.fetch = (_input, init) => { signal = init?.signal; return pending.promise; };
      const { element, errors } = await mount();
      element.src = 'https://example.test/active';
      await waitUntil(() => signal !== undefined);
      expect(signal?.aborted).to.equal(false);
      const failure = new DOMException('Transport unexpectedly stopped', 'AbortError');
      pending.reject(failure);
      await waitUntil(() => element.shadowRoot!.querySelector('[part~="error"]') !== null,
        'a live request failure produces localized feedback');
      expect(signal?.aborted).to.equal(false);
      expect(errors.length).to.equal(1);
      expect(errors[0] === failure).to.equal(true);
      expect(element.shadowRoot!.querySelector('[part~="error"]')!.textContent).to.equal('Document transport unavailable');
      expect(element.shadowRoot!.textContent).not.to.include(failure.message);
      expect(element.shadowRoot!.querySelector('[part~="spinner"]') === null).to.equal(true);
      expect(element.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-busy')).to.equal('false');
      const fresh = await bytes(true);
      window.fetch = async () => new Response(fresh.slice(0));
      element.src = 'https://example.test/recovered';
      await loaded(element);
      expect(element.shadowRoot!.querySelector('[part~="error"]') === null).to.equal(true);
      expect(errors.length).to.equal(1);
    });

    if (includeQueuedBeforeReplace) {
      for (const outcome of ['response', 'failure'] as const) {
        it(`ignores a fetch ${outcome} queued just before src is replaced`, async () => {
          const pending = deferred<Response>();
          const fresh = await bytes(true);
          let calls = 0;
          window.fetch = () => ++calls === 1
            ? pending.promise
            : Promise.resolve(new Response(fresh.slice(0)));
          const { element, errors } = await mount();
          element.src = 'https://example.test/retired';
          await waitUntil(() => calls === 1);
          let cancelled = false;
          if (outcome === 'response') {
            pending.resolve(new Response(new ReadableStream<Uint8Array>({
              cancel() { cancelled = true; },
            })));
          } else {
            pending.reject(new Error('Retired fetch failed'));
          }
          element.src = 'https://example.test/current';
          await loaded(element);
          expect(errors).to.deep.equal([]);
          if (outcome === 'response') expect(cancelled).to.equal(true);
        });
      }
    }

    for (const action of ['replace', 'disconnect'] as const) {
      it(`silences an owner-aborted fetch on ${action} while allowing the next load`, async () => {
        const pending = deferred<Response>();
        const fresh = await bytes(true);
        let signal: AbortSignal | null | undefined;
        let calls = 0;
        window.fetch = (_input, init) => {
          if (++calls > 1) return Promise.resolve(new Response(fresh.slice(0)));
          signal = init?.signal;
          signal?.addEventListener('abort', () => pending.reject(new DOMException('Canceled by owner', 'AbortError')), { once: true });
          return pending.promise;
        };
        const { element, errors } = await mount();
        element.src = 'https://example.test/retired';
        await waitUntil(() => calls === 1);
        const parent = element.parentNode!;
        if (action === 'replace') element.src = 'https://example.test/replacement';
        else { element.remove(); await twoFrames(); }
        await waitUntil(() => signal?.aborted === true, 'the owning viewer aborts its request');
        if (action === 'disconnect') parent.appendChild(element);
        await loaded(element);
        expect(calls).to.equal(2);
        expect(errors).to.deep.equal([]);
        assertCurrent(element);
      });
    }

    for (const stage of ['fetch', 'body'] as const) {
      it(`resumes a pending ${stage} after a same-task move and rejects its late retired bytes`, async () => {
        const pendingFetch = deferred<Response>();
        const fresh = await bytes(true);
        const stale = await bytes(false);
        let signal: AbortSignal | null | undefined;
        let calls = 0;
        let readingBody = false;
        let bodyController!: ReadableStreamDefaultController<Uint8Array>;
        let bodySettled = false;
        const stream = new ReadableStream<Uint8Array>({
          start(controller) { bodyController = controller; },
          pull() { readingBody = true; },
          cancel() { bodySettled = true; },
        }, { highWaterMark: 0 });
        window.fetch = (_input, init) => {
          if (++calls > 1) return Promise.resolve(new Response(fresh.slice(0)));
          signal = init?.signal;
          if (stage === 'fetch') return pendingFetch.promise;
          // The stream ignores transport cancellation so late bytes test request ownership.
          return Promise.resolve(new Response(stream));
        };
        const { element, errors } = await mount();
        try {
          element.src = 'https://example.test/moved';
          await waitUntil(() => calls === 1 && (stage === 'fetch' || readingBody),
            'the pending fetch starts or the response stream receives reader demand');
          const parent = element.parentNode!;
          element.remove();
          parent.appendChild(element);
          expect(signal?.aborted).to.equal(true);
          await loaded(element);
          expect(calls).to.equal(2);
          if (stage === 'fetch') pendingFetch.resolve(new Response(stale.slice(0)));
          else {
            bodyController.enqueue(new Uint8Array(stale));
            bodyController.close();
            bodySettled = true;
          }
          await twoFrames();
          assertCurrent(element);
          expect(errors).to.deep.equal([]);
        } finally {
          // Settle cancellation-insensitive fixtures even if the liveness assertion fails.
          element.remove();
          pendingFetch.resolve(new Response(stale.slice(0)));
          if (!bodySettled) {
            bodyController.error(new DOMException('Fixture cleanup', 'AbortError'));
            bodySettled = true;
          }
          await twoFrames();
        }
      });
    }

    extraTests?.(mount);
  });
}

export interface ViewerStreamTransportOwnershipOptions<T extends TransportViewerElement> {
  readonly tag: string;
  readonly mount: () => Promise<MountedTransportViewer<T>>;
  readonly documentText: (fresh: boolean) => string;
  readonly loaded: (element: T) => Promise<void>;
  readonly assertCurrent: (element: T) => void;
  readonly checkAriaBusy?: boolean;
  readonly beforeEach?: () => void;
  readonly afterEach?: () => void;
  readonly extraTests?: (mount: () => Promise<MountedTransportViewer<T>>) => void;
}

/** Shared transport-ownership contract for text-stream remote viewers (`document-preview`, `email`, `notebook`). */
export function describeViewerStreamTransportOwnership<T extends TransportViewerElement>(
  options: ViewerStreamTransportOwnershipOptions<T>,
): void {
  const { tag, mount, documentText, loaded, assertCurrent, checkAriaBusy = true, extraTests } = options;

  describe(`${tag} transport ownership`, () => {
    const originalFetch = window.fetch;
    if (options.beforeEach) beforeEach(options.beforeEach);
    afterEach(() => {
      fixtureCleanup();
      window.fetch = originalFetch;
      options.afterEach?.();
    });

    for (const stage of ['fetch', 'body'] as const) {
      it(`reports an active ${stage} AbortError with a live signal and recovers on a new source`, async () => {
        const pending = deferred<Response>();
        const body = pendingBody();
        let signal: AbortSignal | null | undefined;
        window.fetch = (_input, init) => {
          signal = init?.signal;
          return stage === 'fetch' ? pending.promise : Promise.resolve(new Response(body.stream));
        };
        const { element, errors } = await mount();
        try {
          element.src = 'https://example.test/active';
          await waitUntil(() => signal !== undefined && (stage === 'fetch' || body.demanded),
            'the request starts and any response body receives reader demand');
          expect(signal?.aborted).to.equal(false);
          const failure = new DOMException('Transport unexpectedly stopped', 'AbortError');
          if (stage === 'fetch') pending.reject(failure);
          else body.fail(failure);
          await waitUntil(() => element.shadowRoot!.querySelector('[part~="error"]') !== null,
            'an active transport failure produces localized feedback');
          expect(signal?.aborted).to.equal(false);
          expect(errors.length).to.equal(1);
          expect(errors[0] === failure).to.equal(true);
          expect(element.shadowRoot!.querySelector('[part~="error"]')!.textContent).to.equal('Document transport unavailable');
          expect(element.shadowRoot!.textContent).not.to.include(failure.message);
          expect(element.shadowRoot!.querySelector('[part~="spinner"]') === null).to.equal(true);
          if (checkAriaBusy) {
            expect(element.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-busy')).to.equal('false');
          }
          window.fetch = async () => new Response(documentText(true));
          element.src = 'https://example.test/recovered';
          await loaded(element);
          assertCurrent(element);
          expect(errors.length).to.equal(1);
        } finally {
          element.remove();
          pending.resolve(new Response(documentText(false)));
          body.fail(new DOMException('Fixture cleanup', 'AbortError'));
          await twoFrames();
        }
      });
    }

    for (const stage of ['fetch', 'body'] as const) {
      it(`resumes a pending ${stage} after a same-task move and rejects late retired content`, async () => {
        const pending = deferred<Response>();
        const body = pendingBody();
        let signal: AbortSignal | null | undefined;
        let calls = 0;
        window.fetch = (_input, init) => {
          if (++calls > 1) return Promise.resolve(new Response(documentText(true)));
          signal = init?.signal;
          // Deliberately ignore transport cancellation to exercise late completion ownership.
          return stage === 'fetch' ? pending.promise : Promise.resolve(new Response(body.stream));
        };
        const { element, errors } = await mount();
        try {
          element.src = 'https://example.test/moved';
          await waitUntil(() => calls === 1 && (stage === 'fetch' || body.demanded),
            'the first request starts and any response body receives reader demand');
          const parent = element.parentNode!;
          element.remove();
          parent.appendChild(element);
          expect(signal?.aborted).to.equal(true);
          await loaded(element);
          expect(calls).to.equal(2);
          if (stage === 'fetch') pending.resolve(new Response(documentText(false)));
          else body.finish(documentText(false));
          await twoFrames();
          assertCurrent(element);
          expect(errors).to.deep.equal([]);
        } finally {
          element.remove();
          pending.resolve(new Response(documentText(false)));
          body.fail(new DOMException('Fixture cleanup', 'AbortError'));
          await twoFrames();
        }
      });
    }

    extraTests?.(mount);

    it('keeps an owner-aborted response body silent on genuine disconnect and loads again on reconnect', async () => {
      const body = pendingBody();
      let signal: AbortSignal | null | undefined;
      let calls = 0;
      window.fetch = (_input, init) => {
        if (++calls > 1) return Promise.resolve(new Response(documentText(true)));
        signal = init?.signal;
        signal?.addEventListener('abort', () => body.fail(new DOMException('Canceled by owner', 'AbortError')), { once: true });
        return Promise.resolve(new Response(body.stream));
      };
      const { element, errors } = await mount();
      try {
        element.src = 'https://example.test/reconnected';
        await waitUntil(() => calls === 1 && body.demanded, 'the response body receives reader demand');
        expect(signal?.aborted).to.equal(false);
        const parent = element.parentNode!;
        element.remove();
        await twoFrames();
        expect(signal?.aborted).to.equal(true);
        expect(errors).to.deep.equal([]);
        expect(element.shadowRoot!.querySelector('[part~="error"]') === null).to.equal(true);
        parent.appendChild(element);
        await loaded(element);
        expect(calls).to.equal(2);
        assertCurrent(element);
        expect(errors).to.deep.equal([]);
      } finally {
        element.remove();
        body.fail(new DOMException('Fixture cleanup', 'AbortError'));
        await twoFrames();
      }
    });
  });
}
