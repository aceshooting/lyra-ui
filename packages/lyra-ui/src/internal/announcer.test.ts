import { sinkTexts } from '../../test/announcements.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { getActiveNativeModal } from './native-modal-context.js';
import {
  ANNOUNCEMENT_SINK_ATTRIBUTE,
  AnnouncementSinkController,
  Announcer,
  acquireAnnouncementSink,
  type AnnouncementPoliteness,
} from './announcer.js';

it('keeps announcement channels silent on mount and releases them on disconnect', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const controller = new AnnouncementSinkController(host, { register: false, eager: ['polite'] });
  try {
    controller.connect();
    controller.transition('load', 'loading', 'Initial loading');
    expect(sinkTexts('polite')).to.deep.equal([]);
    controller.transition('load', 'ready');
    controller.transition('load', 'loading', 'Later loading');
    expect(sinkTexts('polite')).to.deep.equal(['Later loading']);
    controller.disconnect();
    expect(sinkElement('polite') === null).to.equal(true);
  } finally {
    controller.disconnect();
    host.remove();
  }
});

it('keeps the first observation after forget() silent', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const controller = new AnnouncementSinkController(host, { register: false, eager: ['polite'] });
  try {
    controller.connect();
    controller.transition('summary', 'one', 'One', 'polite');
    controller.transition('summary', 'two', 'Two', 'polite');
    expect(sinkTexts('polite')).to.deep.equal(['Two']);
    controller.forget('summary');
    controller.transition('summary', 'three', 'Three', 'polite');
    expect(sinkTexts('polite')).to.deep.equal(['Two']);
    controller.transition('summary', 'four', 'Four', 'polite');
    expect(sinkTexts('polite')).to.deep.equal(['Two', 'Four']);
  } finally {
    controller.disconnect();
    host.remove();
  }
});

it('switches a dynamic channel without retaining the previous sink', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const controller = new AnnouncementSinkController(host, { register: false });
  try {
    controller.setExclusiveChannel('polite');
    expect(controller.current('polite')?.politeness).to.equal('polite');
    controller.setExclusiveChannel('assertive');
    expect(sinkElement('polite') === null).to.equal(true);
    controller.announceAssertive('Changed urgency');
    expect(sinkTexts('assertive')).to.deep.equal(['Changed urgency']);
  } finally {
    controller.disconnect();
    host.remove();
  }
});

function sinkElement(politeness: AnnouncementPoliteness, doc: Document = document): HTMLElement | null {
  return doc.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`);
}

/** Real-timer throttle window used across these tests -- generous enough that
 *  normal CI scheduling jitter never flips a pass/fail outcome. */
const THROTTLE_MS = 60;

it('defaults throttleMs to 500 when not provided', () => {
  const a = new Announcer({ onFlush: () => {} });
  expect(a.throttleMs).to.equal(500);
});

it('sanitizes a non-finite throttleMs passed to the constructor to the 500ms default', () => {
  expect(new Announcer({ throttleMs: NaN, onFlush: () => {} }).throttleMs).to.equal(500);
  expect(new Announcer({ throttleMs: Infinity, onFlush: () => {} }).throttleMs).to.equal(500);
  expect(new Announcer({ throttleMs: -Infinity, onFlush: () => {} }).throttleMs).to.equal(500);
});

it('sanitizes a negative finite throttleMs passed to the constructor by clamping to 0', () => {
  expect(new Announcer({ throttleMs: -100, onFlush: () => {} }).throttleMs).to.equal(0);
});

it('sanitizes a non-finite/negative throttleMs assigned after construction the same way', () => {
  const a = new Announcer({ throttleMs: THROTTLE_MS, onFlush: () => {} });

  a.throttleMs = NaN;
  expect(a.throttleMs).to.equal(500);

  a.throttleMs = Infinity;
  expect(a.throttleMs).to.equal(500);

  a.throttleMs = -100;
  expect(a.throttleMs).to.equal(0);
});

it('flushes a single announce() call after the throttle window elapses', async () => {
  const flushes: string[] = [];
  const a = new Announcer({
    throttleMs: THROTTLE_MS,
    onFlush: (text) => flushes.push(text),
  });

  a.announce('hello');
  expect(flushes, 'must not flush synchronously').to.deep.equal([]);

  await waitUntil(() => flushes.length === 1, 'expected one flush', {
    timeout: 2000,
  });
  expect(flushes).to.deep.equal(['hello']);
});

it('collapses repeated calls within a window to only the latest text', async () => {
  const flushes: string[] = [];
  const a = new Announcer({
    throttleMs: THROTTLE_MS,
    onFlush: (text) => flushes.push(text),
  });

  a.announce('a');
  a.announce('b');
  a.announce('c');

  await waitUntil(() => flushes.length === 1, 'expected exactly one flush', {
    timeout: 2000,
  });
  expect(flushes, 'superseded text must be dropped, not queued or concatenated').to.deep.equal(['c']);
});

it('anchors the flush deadline to the first call in a burst, not later calls', async () => {
  const flushes: string[] = [];
  let flushElapsed: number | undefined;
  const start = performance.now();
  const a = new Announcer({
    throttleMs: THROTTLE_MS,
    onFlush: (text) => {
      flushElapsed ??= performance.now() - start;
      flushes.push(text);
    },
  });

  a.announce('a');
  // wait-reason: a second announce must land inside the first call's throttle window
  await new Promise((resolve) => setTimeout(resolve, THROTTLE_MS / 2));
  a.announce('b'); // still inside the first call's window

  await waitUntil(() => flushes.length === 1, 'expected exactly one flush', {
    timeout: 2000,
  });

  // Timestamp is captured inside onFlush itself, not after waitUntil
  // resolves -- waitUntil's own poll `interval` (50ms by default) can add
  // slack on top of the real flush time, which previously made this
  // assertion measure polling granularity instead of the timer's actual
  // deadline. A (wrong) sliding-window reset would push the deadline out to
  // ~1.5x THROTTLE_MS from `start`; trailing-edge-from-first-call lands
  // close to 1x. Assert well below the reset case's deadline.
  expect(flushElapsed).to.be.below(THROTTLE_MS * 1.4);
  expect(flushes).to.deep.equal(['b']);
});

it('force: true flushes immediately, synchronously, regardless of any pending window', () => {
  const flushes: string[] = [];
  const a = new Announcer({
    throttleMs: 5000,
    onFlush: (text) => flushes.push(text),
  });

  a.announce('queued');
  a.announce('final', { force: true });

  expect(flushes, 'force must not wait for the 5s window').to.deep.equal(['final']);
});

it('force: true with nothing already pending still flushes its own text', () => {
  const flushes: string[] = [];
  const a = new Announcer({
    throttleMs: 5000,
    onFlush: (text) => flushes.push(text),
  });

  a.announce('only', { force: true });

  expect(flushes).to.deep.equal(['only']);
});

it('a forced flush cancels the scheduled trailing-edge flush so it never double-fires', async () => {
  const flushes: string[] = [];
  const a = new Announcer({
    throttleMs: THROTTLE_MS,
    onFlush: (text) => flushes.push(text),
  });

  a.announce('a');
  a.announce('b', { force: true });

  // Wait well past the original window; if the timer weren't cancelled,
  // a second (stale) flush of 'a' would land here.
  // wait-reason: asserting no stale flush lands after the original window
  await new Promise((resolve) => setTimeout(resolve, THROTTLE_MS * 2));
  expect(flushes).to.deep.equal(['b']);
});

it('cancel() drops a pending announcement without flushing it', async () => {
  const flushes: string[] = [];
  const a = new Announcer({
    throttleMs: THROTTLE_MS,
    onFlush: (text) => flushes.push(text),
  });

  a.announce('a');
  a.cancel();

  // wait-reason: asserting a cancelled announcement never flushes
  await new Promise((resolve) => setTimeout(resolve, THROTTLE_MS * 2));
  expect(flushes).to.deep.equal([]);
});

it('cancel() is a no-op when nothing is pending', () => {
  const a = new Announcer({ throttleMs: THROTTLE_MS, onFlush: () => {} });
  expect(() => a.cancel()).to.not.throw();
});

it('exposes isPending/pendingText while a burst is in progress, and clears them after flush', async () => {
  const a = new Announcer({ throttleMs: THROTTLE_MS, onFlush: () => {} });

  expect(a.isPending).to.be.false;
  expect(a.pendingText).to.be.undefined;

  a.announce('a');
  expect(a.isPending).to.be.true;
  expect(a.pendingText).to.equal('a');

  await waitUntil(() => !a.isPending, 'expected the burst to flush', {
    timeout: 2000,
  });
  expect(a.pendingText).to.be.undefined;
});

it('separate, non-overlapping bursts each flush independently', async () => {
  const flushes: string[] = [];
  const a = new Announcer({
    throttleMs: THROTTLE_MS,
    onFlush: (text) => flushes.push(text),
  });

  a.announce('a');
  await waitUntil(() => flushes.length === 1, 'expected the first burst to flush', {
    timeout: 2000,
  });

  a.announce('b');
  await waitUntil(() => flushes.length === 2, 'expected the second burst to flush', {
    timeout: 2000,
  });

  expect(flushes).to.deep.equal(['a', 'b']);
});

it('changing throttleMs between bursts affects the next burst, not one already scheduled', async () => {
  const flushes: string[] = [];
  const a = new Announcer({
    throttleMs: THROTTLE_MS,
    onFlush: (text) => flushes.push(text),
  });

  a.announce('a');
  a.throttleMs = 5; // must not retroactively reschedule the in-flight timer
  // wait-reason: asserting the in-flight timer is not rescheduled
  await new Promise((resolve) => setTimeout(resolve, 15));
  expect(flushes, 'the in-flight burst should still be waiting out its original window').to.deep.equal([]);

  await waitUntil(() => flushes.length === 1, 'expected the first burst to flush eventually', {
    timeout: 2000,
  });
  expect(flushes).to.deep.equal(['a']);
});

it('uses an injected timer host and rebinds a pending burst without retaining the old host', () => {
  const firstCallbacks = new Map<number, () => void>();
  const secondCallbacks = new Map<number, () => void>();
  const firstClears: number[] = [];
  const makeTimerHost = (callbacks: Map<number, () => void>, clears: number[], handle: number) => ({
    setTimeout(callback: () => void): number {
      callbacks.set(handle, callback);
      return handle;
    },
    clearTimeout(timer: number): void {
      clears.push(timer);
      callbacks.delete(timer);
    },
  });
  const first = makeTimerHost(firstCallbacks, firstClears, 41);
  const secondClears: number[] = [];
  const second = makeTimerHost(secondCallbacks, secondClears, 73);
  const flushes: string[] = [];
  const announcer = new Announcer({
    throttleMs: 500,
    timerHost: first,
    onFlush: (text) => flushes.push(text),
  });

  announcer.announce('adopt me');
  expect(firstCallbacks.has(41)).to.be.true;
  announcer.setTimerHost(second);
  expect(firstClears).to.deep.equal([41]);
  expect(firstCallbacks.size).to.equal(0);
  expect(secondCallbacks.has(73)).to.be.true;

  secondCallbacks.get(73)!();
  expect(flushes).to.deep.equal(['adopt me']);
  expect(secondClears).to.deep.equal([73]);
});

it('creates the announcement sink in the document light DOM, not in any shadow root', () => {
  const sink = acquireAnnouncementSink('polite');
  try {
    const element = sinkElement('polite');
    // Node identity is compared as a boolean on purpose: a failing chai assertion carrying a DOM
    // node as actual/expected hangs the whole test file.
    expect(element === sink.element, 'the sink must be a light-DOM element').to.be.true;
    expect(element!.parentElement === document.body, 'the sink must hang off document.body').to.be.true;
    expect(element!.getRootNode() === document, 'the sink must not live inside a shadow root').to.be.true;
    expect(element!.getAttribute('role')).to.equal('status');
    expect(element!.getAttribute('aria-live')).to.equal('polite');
    expect(element!.getAttribute('aria-relevant')).to.equal('additions');
    expect(element!.getAttribute('aria-atomic')).to.equal('false');
  } finally {
    sink.release();
  }
});

it('renders the sink visually hidden but present in the accessibility tree', () => {
  const sink = acquireAnnouncementSink('polite');
  try {
    sink.announce('measurable');
    const rect = sink.element.getBoundingClientRect();
    expect(rect.width).to.be.at.most(1);
    expect(rect.height).to.be.at.most(1);
    expect(getComputedStyle(sink.element).position).to.equal('absolute');
  } finally {
    sink.release();
  }
});

it('clips the sink with clip-path, not the deprecated clip shorthand', () => {
  const sink = acquireAnnouncementSink('polite');
  try {
    expect(getComputedStyle(sink.element).clipPath).to.equal('inset(50%)');
    expect(
      (sink.element.getAttribute('style') ?? '').includes('clip:'),
      'the deprecated `clip` declaration must be gone, not merely supplemented',
    ).to.equal(false);
  } finally {
    sink.release();
  }
});

it('announces by appending a child node rather than rewriting one text node', () => {
  const sink = acquireAnnouncementSink('polite');
  try {
    sink.announce('first');
    sink.announce('second');
    expect(sinkTexts('polite')).to.deep.equal(['first', 'second']);
  } finally {
    sink.release();
  }
});

it('announces an identical repeat again instead of silently rewriting the same string', () => {
  const sink = acquireAnnouncementSink('polite');
  try {
    sink.announce('same');
    sink.announce('same');
    expect(sinkTexts('polite'), 'a repeat must be a second addition, so assistive tech reads it twice').to.deep.equal([
      'same',
      'same',
    ]);
  } finally {
    sink.release();
  }
});

it('gates writes on an optional source element accessibility visibility', async () => {
  const ancestor = await fixture<HTMLElement>(html`<div><span>Source</span></div>`);
  const source = ancestor.querySelector('span')!;
  const sink = acquireAnnouncementSink('polite', { source });
  try {
    source.hidden = true;
    sink.announce('hidden source');
    source.hidden = false;

    ancestor.setAttribute('aria-hidden', ' TRUE ');
    sink.announce('hidden ancestor');
    ancestor.removeAttribute('aria-hidden');

    ancestor.style.display = 'none';
    sink.announce('css-hidden ancestor');
    ancestor.style.removeProperty('display');
    expect(sinkTexts('polite'), 'excluded source states never reach the document sink').to.deep.equal([]);

    sink.announce('visible source');
    expect(sinkTexts('polite')).to.deep.equal(['visible source']);
  } finally {
    sink.release();
  }
});

it('silences an ownerless source but announces for the same source in an attached iframe', async () => {
  const ownerlessDocument = document.implementation.createHTMLDocument('ownerless source');
  const ownerlessSource = ownerlessDocument.createElement('div');
  ownerlessDocument.body.append(ownerlessSource);
  const ownerlessSink = acquireAnnouncementSink('polite', {
    document: ownerlessDocument,
    source: ownerlessSource,
  });

  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = iframe.contentDocument!;
  const frameSource = frameDocument.createElement('div');
  frameDocument.body.append(frameSource);
  const frameSink = acquireAnnouncementSink('polite', {
    document: frameDocument,
    source: frameSource,
  });

  try {
    ownerlessSink.announce('ownerless source');
    frameSink.announce('rendered source');

    expect(sinkTexts('polite', ownerlessDocument)).to.deep.equal([]);
    expect(sinkTexts('polite', frameDocument)).to.deep.equal(['rendered source']);
  } finally {
    ownerlessSink.release();
    frameSink.release();
    ownerlessSource.remove();
    frameSource.remove();
    iframe.remove();
  }
});

it('fails closed when a source is adopted away from the acquired sink document', async () => {
  const source = await fixture<HTMLElement>(html`<div>Source</div>`);
  const sink = acquireAnnouncementSink('polite', { source });
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  try {
    iframe.contentDocument!.body.append(iframe.contentDocument!.adoptNode(source));
    sink.announce('wrong document');
    expect(sinkTexts('polite')).to.deep.equal([]);
    expect(sinkTexts('polite', iframe.contentDocument!)).to.deep.equal([]);
  } finally {
    sink.release();
    source.remove();
    iframe.remove();
  }
});

it('removes an announced node once its ttl elapses so stale text is never re-read', async () => {
  const sink = acquireAnnouncementSink('polite', { messageTtlMs: 40 });
  try {
    sink.announce('transient');
    expect(sinkTexts('polite')).to.deep.equal(['transient']);
    await waitUntil(() => sinkTexts('polite').length === 0, 'expected the node to be swept', {
      timeout: 2000,
    });
  } finally {
    sink.release();
  }
});

it('bounds a hostile single-handle burst to the latest pending announcements', () => {
  const sink = acquireAnnouncementSink('polite', { messageTtlMs: 5000 });
  try {
    for (let index = 0; index < 50_000; index += 1) {
      sink.announce(`message ${index}`);
    }

    const texts = sinkTexts('polite');
    expect(texts.length).to.equal(32);
    expect(texts[0]).to.equal('message 49968');
    expect(texts.at(-1)).to.equal('message 49999');
  } finally {
    sink.release();
  }
});

it('bounds the shared sink and batches every handle onto one pending sweep timer', async () => {
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const ownerDocument = iframe.contentDocument!;
  const ownerWindow = iframe.contentWindow!;
  const originalSetTimeout = ownerWindow.setTimeout;
  const originalClearTimeout = ownerWindow.clearTimeout;
  const callbacks = new Map<number, () => void>();
  let nextHandle = 400;
  ownerWindow.setTimeout = ((handler: TimerHandler) => {
    const handle = ++nextHandle;
    if (typeof handler === 'function') callbacks.set(handle, () => handler());
    return handle;
  }) as typeof ownerWindow.setTimeout;
  ownerWindow.clearTimeout = ((handle?: number) => {
    if (handle !== undefined) callbacks.delete(handle);
  }) as typeof ownerWindow.clearTimeout;

  const sinks = Array.from({ length: 5 }, () =>
    acquireAnnouncementSink('polite', {
      document: ownerDocument,
      messageTtlMs: 5000,
    }),
  );
  try {
    for (const [owner, sink] of sinks.entries()) {
      for (let index = 0; index < 32; index += 1) {
        sink.announce(`owner ${owner} message ${index}`);
      }
    }

    expect(sinkTexts('polite', ownerDocument).length).to.equal(128);
    expect(callbacks.size, 'one shared timer sweeps every pending node').to.equal(1);
    expect(sinkTexts('polite', ownerDocument).at(-1)).to.equal('owner 4 message 31');
  } finally {
    for (const sink of sinks) sink.release();
    ownerWindow.setTimeout = originalSetTimeout;
    ownerWindow.clearTimeout = originalClearTimeout;
    iframe.remove();
  }
});

it('shares one sink per politeness and ref-counts it away when the last consumer releases', () => {
  const first = acquireAnnouncementSink('polite');
  const second = acquireAnnouncementSink('polite');
  expect(second.element === first.element, 'both consumers must share one region').to.be.true;

  first.release();
  expect(sinkElement('polite') !== null, 'a still-held sink must stay mounted').to.be.true;

  second.release();
  expect(sinkElement('polite') === null, 'the last release must unmount the sink').to.be.true;
});

it('remounts an externally detached shared sink for held and newly acquired handles', () => {
  const first = acquireAnnouncementSink('polite');
  let second: ReturnType<typeof acquireAnnouncementSink> | undefined;
  try {
    first.element.remove();
    expect(sinkElement('polite') === null).to.be.true;

    first.announce('from held handle');
    expect(first.element.parentElement === document.body).to.be.true;
    expect(sinkTexts('polite')).to.deep.equal(['from held handle']);

    first.element.remove();
    second = acquireAnnouncementSink('polite');
    expect(second.element === first.element, 'reacquisition remounts the same shared record').to.be.true;
    expect(second.element.parentElement === document.body).to.be.true;
    second.announce('after reacquire');
    expect(sinkTexts('polite')).to.deep.equal(['from held handle', 'after reacquire']);
  } finally {
    second?.release();
    first.release();
  }
});

it('release() is idempotent and never over-decrements the shared ref count', () => {
  const first = acquireAnnouncementSink('polite');
  const second = acquireAnnouncementSink('polite');
  first.release();
  first.release();
  expect(sinkElement('polite') !== null, 'a double release must not unmount a held sink').to.be.true;
  second.release();
  expect(sinkElement('polite') === null).to.be.true;
});

it('release() drops the releasing consumer own pending nodes and their sweep timers', async () => {
  const first = acquireAnnouncementSink('polite', { messageTtlMs: 5000 });
  const second = acquireAnnouncementSink('polite', { messageTtlMs: 5000 });
  try {
    first.announce('from first');
    second.announce('from second');
    expect(sinkTexts('polite')).to.deep.equal(['from first', 'from second']);

    first.release();
    expect(sinkTexts('polite'), 'only the releasing consumer nodes go').to.deep.equal(['from second']);
    first.announce('after release');
    expect(sinkTexts('polite'), 'a released sink must not announce again').to.deep.equal(['from second']);
  } finally {
    second.release();
  }
});

it('keeps polite and assertive sinks separate', () => {
  const polite = acquireAnnouncementSink('polite');
  const assertive = acquireAnnouncementSink('assertive');
  try {
    polite.announce('calm');
    assertive.announce('urgent');
    expect(sinkTexts('polite')).to.deep.equal(['calm']);
    expect(sinkTexts('assertive')).to.deep.equal(['urgent']);
    expect(assertive.element.getAttribute('role')).to.equal('alert');
    expect(assertive.element.getAttribute('aria-live')).to.equal('assertive');
  } finally {
    polite.release();
    assertive.release();
  }
});

it('keys the sink by document so an adopted consumer announces in its own document', async () => {
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const ownerDocument = iframe.contentDocument!;
  const sink = acquireAnnouncementSink('polite', { document: ownerDocument });
  try {
    sink.announce('inside the frame');
    expect(sinkTexts('polite', ownerDocument)).to.deep.equal(['inside the frame']);
    expect(sinkElement('polite') === null, 'the host document must be untouched').to.be.true;
  } finally {
    sink.release();
    expect(sinkElement('polite', ownerDocument) === null).to.be.true;
  }
});

it('schedules and cancels message sweeps with the sink document timer realm', async () => {
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const ownerDocument = iframe.contentDocument!;
  const ownerWindow = iframe.contentWindow!;
  const originalSetTimeout = ownerWindow.setTimeout;
  const originalClearTimeout = ownerWindow.clearTimeout;
  const callbacks = new Map<number, () => void>();
  const clears: number[] = [];
  let nextHandle = 90;
  ownerWindow.setTimeout = ((handler: TimerHandler) => {
    const handle = ++nextHandle;
    if (typeof handler === 'function') callbacks.set(handle, () => handler());
    return handle;
  }) as typeof ownerWindow.setTimeout;
  ownerWindow.clearTimeout = ((handle?: number) => {
    if (handle !== undefined) {
      clears.push(handle);
      callbacks.delete(handle);
    }
  }) as typeof ownerWindow.clearTimeout;

  let sink: ReturnType<typeof acquireAnnouncementSink> | undefined;
  try {
    sink = acquireAnnouncementSink('polite', {
      document: ownerDocument,
      messageTtlMs: 500,
    });
    sink.announce('sweep in frame');
    expect(callbacks.has(91), 'the frame window scheduled the sweep').to.be.true;
    const sweep = callbacks.get(91)!;
    callbacks.delete(91); // a real timer queue drops a fired callback before invoking it
    sweep();
    expect(sinkTexts('polite', ownerDocument)).to.deep.equal([]);

    sink.announce('cancel in frame');
    expect(callbacks.has(92)).to.be.true;
    sink.release();
    sink = undefined;
    expect(clears).to.include(92);
    expect(callbacks.size).to.equal(0);
  } finally {
    sink?.release();
    ownerWindow.setTimeout = originalSetTimeout;
    ownerWindow.clearTimeout = originalClearTimeout;
  }
});

it('reschedules a shared sweep when a newly announced message expires sooner', async () => {
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const ownerDocument = iframe.contentDocument!;
  const ownerWindow = iframe.contentWindow!;
  const originalSetTimeout = ownerWindow.setTimeout;
  const originalClearTimeout = ownerWindow.clearTimeout;
  const callbacks = new Map<number, () => void>();
  const clears: number[] = [];
  let nextHandle = 200;
  ownerWindow.setTimeout = ((handler: TimerHandler) => {
    const handle = ++nextHandle;
    if (typeof handler === 'function') callbacks.set(handle, () => handler());
    return handle;
  }) as typeof ownerWindow.setTimeout;
  ownerWindow.clearTimeout = ((handle?: number) => {
    if (handle !== undefined) {
      clears.push(handle);
      callbacks.delete(handle);
    }
  }) as typeof ownerWindow.clearTimeout;

  let sink: ReturnType<typeof acquireAnnouncementSink> | undefined;
  try {
    sink = acquireAnnouncementSink('polite', {
      document: ownerDocument,
      messageTtlMs: 5_000,
    });
    sink.announce('later');
    expect(callbacks.has(201)).to.be.true;

    sink.messageTtlMs = 100;
    sink.announce('sooner');

    expect(clears).to.deep.equal([201]);
    expect(callbacks.has(202)).to.be.true;
  } finally {
    sink?.release();
    ownerWindow.setTimeout = originalSetTimeout;
    ownerWindow.clearTimeout = originalClearTimeout;
    iframe.remove();
  }
});

it('ignores an empty announcement instead of appending a silent node', () => {
  const sink = acquireAnnouncementSink('polite');
  try {
    sink.announce('');
    expect(sinkTexts('polite')).to.deep.equal([]);
  } finally {
    sink.release();
  }
});

it('falls back to the default ttl for a NaN/negative messageTtlMs instead of sweeping instantly', async () => {
  const sink = acquireAnnouncementSink('polite', { messageTtlMs: NaN });
  try {
    sink.announce('sticky');
    // wait-reason: asserting the message is not swept
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(sinkTexts('polite'), 'a NaN ttl must not clamp to a ~0ms sweep').to.deep.equal(['sticky']);
  } finally {
    sink.release();
  }
});

it('routes modal announcements inside the native modal and suppresses native-inert background sources', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><button>Background</button><dialog><button>Modal</button></dialog></div>`);
  const dialog = wrapper.querySelector('dialog')!;
  const background = acquireAnnouncementSink('polite', { source: wrapper.querySelector('button')! });
  const foreground = acquireAnnouncementSink('polite', { source: dialog.querySelector('button')! });
  try {
    dialog.showModal();
    background.announce('Must remain silent');
    foreground.announce('Modal status');
    await waitUntil(() => dialog.querySelector('[data-lr-live-region]')?.textContent === 'Modal status');
    expect(document.body.textContent?.includes('Must remain silent')).to.equal(false);
    dialog.close();
    background.announce('Page status');
    await waitUntil(() => background.element.textContent?.includes('Page status') === true);
    expect(background.element.parentElement === document.body).to.equal(true);
  } finally {
    foreground.release();
    background.release();
    dialog.close();
  }
});

it('detects the topmost native modal by backdrop hit testing when focus is cleared', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div><dialog><button>Later opened</button></dialog><dialog><button>Earlier opened</button></dialog></div>`);
  const [later, earlier] = wrapper.querySelectorAll('dialog');
  try {
    earlier!.showModal();
    later!.showModal();
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement === document.body).to.equal(true);
    expect(getActiveNativeModal(document) === later).to.equal(true);
  } finally {
    later!.close();
    earlier!.close();
  }
});

for (const [name, tagName, before] of [
  ['a new shadow root after a search without a result', 'div', 'none'],
  ['a new shadow root above an earlier modal', 'div', 'modal'],
  ['the shadow root of a library element', 'lr-probe-host', 'none'],
  ['the shadow root of a library element above an earlier modal', 'lr-probe-host', 'modal'],
] as const) {
  it(`announces inside an unfocused modal opened in the same task in ${name}`, async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const doc = frame.contentDocument!;
    const page = doc.createElement('lr-probe-page');
    page.attachShadow({ mode: 'open' });
    const host = doc.createElement(tagName);
    const earlier = doc.createElement('dialog');
    doc.body.append(page, host, earlier);
    if (before === 'modal') earlier.showModal();
    expect(getActiveNativeModal(doc) === (before === 'modal' ? earlier : null), 'the first answer').to.equal(true);

    const dialog = doc.createElement('dialog');
    const button = doc.createElement('button');
    button.textContent = 'Inside';
    dialog.append(button);
    host.attachShadow({ mode: 'open' }).append(dialog);
    dialog.inert = true;
    dialog.showModal();
    dialog.inert = false;
    const sink = acquireAnnouncementSink('polite', { document: doc, source: button });
    try {
      expect(dialog.contains(sink.element), 'the region is in the modal').to.equal(true);
      expect(sink.announce('Saved')).to.equal(true);
      expect(sink.element.textContent).to.equal('Saved');
    } finally {
      sink.release();
      dialog.close();
      if (earlier.open) earlier.close();
    }
  });
}

it('asks for no hit test when elements connect and announce on a page of library elements without a modal', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const doc = frame.contentDocument!;
  const host = doc.createElement('lr-probe-host');
  host.attachShadow({ mode: 'open' });
  doc.body.append(host);
  let hits = 0;
  doc.elementFromPoint = () => { hits += 1; return null; };
  const sinks = [host, undefined].map((source) => acquireAnnouncementSink('polite', { document: doc, source }));
  try {
    for (const sink of sinks) expect(sink.announce('Saved')).to.equal(true);
    expect(hits).to.equal(0);
  } finally {
    for (const sink of sinks) sink.release();
  }
});

it('moves an eager channel into the new document when its host is adopted by an iframe', async () => {
  const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = iframe.contentDocument!;
  const host = document.createElement('div');
  document.body.append(host);
  const controller = new AnnouncementSinkController(host, { register: false, eager: ['polite'] });
  try {
    controller.connect();
    expect(document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`).length).to.be.greaterThan(0);
    expect(frameDocument.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`).length).to.equal(0);
    frameDocument.body.append(frameDocument.adoptNode(host));
    controller.adopted();
    expect(frameDocument.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`).length).to.equal(1);
    controller.announce('in the frame');
    await waitUntil(() => sinkTexts('polite', frameDocument).includes('in the frame'), 'frame announcement missing');
    expect(sinkTexts('polite')).to.not.include('in the frame');
    controller.disconnect();
    expect(frameDocument.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`).length).to.equal(0);
  } finally {
    controller.disconnect();
    host.remove();
    iframe.remove();
  }
});

it('releases a lazily mounted channel on request and remounts it on the next announcement', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const controller = new AnnouncementSinkController(host, { register: false });
  try {
    controller.connect();
    expect(sinkElement('assertive') === null).to.equal(true);
    controller.announceAssertive('first');
    expect(sinkElement('assertive') === null).to.equal(false);
    controller.releaseChannel('assertive');
    expect(sinkElement('assertive') === null).to.equal(true);
    controller.releaseChannel('assertive');
    controller.announceAssertive('second');
    expect(sinkElement('assertive') === null).to.equal(false);
    expect(sinkTexts('assertive')).to.deep.equal(['second']);
  } finally {
    controller.disconnect();
    host.remove();
  }
});

it('hands back an inert channel for a document with nowhere to mount a region', () => {
  const empty = document.implementation.createHTMLDocument('empty');
  empty.documentElement.remove();
  const sink = acquireAnnouncementSink('polite', { document: empty });
  expect(() => sink.announce('Nowhere')).to.not.throw();
  sink.release();
});

it('cancels pending bursts and resets to the ambient timer host when setTimerHost(undefined) is called', async () => {
  const flushed: string[] = [];
  let scheduled = 0;
  let cleared = 0;
  const customHost = {
    setTimeout: () => ++scheduled,
    clearTimeout: () => { cleared++; },
  };
  const announcer = new Announcer({
    throttleMs: 10,
    onFlush: (text) => flushed.push(text),
    timerHost: customHost,
  });
  announcer.announce('dropped');
  expect(announcer.isPending).to.equal(true);
  expect(scheduled).to.equal(1);

  announcer.setTimerHost(undefined);
  expect(cleared).to.equal(1);
  expect(announcer.isPending).to.equal(false);
  expect(announcer.pendingText).to.equal(undefined);

  // Subsequent announcements use the ambient timer host, not the released custom host.
  announcer.announce('ambient');
  expect(scheduled).to.equal(1);
  await waitUntil(() => flushed.includes('ambient'));
  expect(flushed).to.deep.equal(['ambient']);
});

it('reports whether an announcement sink or controller accepted or dropped a message', async () => {
  const wrapper = await fixture<HTMLDivElement>(
    html`<div><button id="bg">Background</button><dialog><button id="fg">Modal</button></dialog></div>`,
  );
  const bg = wrapper.querySelector<HTMLButtonElement>('#bg')!;
  const dialog = wrapper.querySelector('dialog')!;
  const fg = wrapper.querySelector<HTMLButtonElement>('#fg')!;
  const bgSink = acquireAnnouncementSink('polite', { source: bg });
  const fgSink = acquireAnnouncementSink('polite', { source: fg });
  const host = document.createElement('div');
  const controller = new AnnouncementSinkController(host, { register: false, eager: ['polite'] });
  const emptyDoc = document.implementation.createHTMLDocument('empty');
  emptyDoc.documentElement.remove();
  const inert = acquireAnnouncementSink('polite', { document: emptyDoc });
  try {
    expect(inert.announce('Nowhere')).to.equal(false);
    expect(bgSink.announce('')).to.equal(false);
    bg.hidden = true;
    expect(bgSink.announce('Hidden')).to.equal(false);
    bg.hidden = false;
    expect(bgSink.announce('Visible')).to.equal(true);

    dialog.showModal();
    expect(bgSink.announce('Suppressed behind modal')).to.equal(false);
    expect(fgSink.announce('Modal queued')).to.equal(true);
    await waitUntil(() => dialog.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)?.textContent === 'Modal queued');
    dialog.close();

    bgSink.release();
    expect(bgSink.announce('After release')).to.equal(false);

    expect(controller.announce('Detached')).to.equal(false);
    expect(controller.announcePolite('Detached')).to.equal(false);
    expect(controller.announceAssertive('Detached')).to.equal(false);
    wrapper.append(host);
    controller.connect();
    expect(controller.announce('')).to.equal(false);
    host.hidden = true;
    expect(controller.announcePolite('Hidden host')).to.equal(false);
    expect(controller.announceAssertive('Hidden host')).to.equal(false);
    host.hidden = false;
    expect(controller.announcePolite('Polite ready')).to.equal(true);
    expect(controller.announceAssertive('Assertive ready')).to.equal(true);
  } finally {
    inert.release();
    fgSink.release();
    bgSink.release();
    controller.disconnect();
    host.remove();
    dialog.close();
  }
});

it('fast-paths authored exclusions with zero getComputedStyle calls and skips ancestor style walks for visible sources', async () => {
  const outer = await fixture<HTMLDivElement>(html`<div><div><span id="src">Status</span></div></div>`);
  const source = outer.querySelector<HTMLSpanElement>('#src')!;
  const sink = acquireAnnouncementSink('polite', { source });
  const originalGetComputedStyle = window.getComputedStyle;
  const styledElements: Element[] = [];
  (window as unknown as { getComputedStyle: typeof window.getComputedStyle }).getComputedStyle = ((
    element: Element,
    pseudo?: string | null,
  ) => {
    styledElements.push(element);
    return originalGetComputedStyle.call(window, element, pseudo);
  }) as typeof window.getComputedStyle;

  try {
    expect(sink.element.style.contain).to.equal('strict');

    // Authored hidden / inert / aria-hidden reject without calling getComputedStyle.
    source.hidden = true;
    expect(sink.announce('Hidden')).to.equal(false);
    source.hidden = false;

    outer.setAttribute('inert', '');
    expect(sink.announce('Inert')).to.equal(false);
    outer.removeAttribute('inert');

    outer.setAttribute('aria-hidden', 'true');
    expect(sink.announce('Aria hidden')).to.equal(false);
    outer.removeAttribute('aria-hidden');
    expect(styledElements.length, 'authored exclusions must skip getComputedStyle').to.equal(0);

    // Normal visible source checks only itself (never walking ancestors with getComputedStyle).
    expect(sink.announce('Visible fast path')).to.equal(true);
    expect(styledElements.every((el) => el === source), 'visible fast path avoids ancestor getComputedStyle walks').to.equal(true);
    expect(sinkTexts('polite')).to.deep.equal(['Visible fast path']);

    // display: contents falls back to the full visibility walk for both visible and hidden cases.
    source.style.display = 'contents';
    expect(sink.announce('Display contents')).to.equal(true);
    outer.style.visibility = 'hidden';
    expect(sink.announce('Hidden display contents')).to.equal(false);
    outer.style.removeProperty('visibility');
    expect(sinkTexts('polite')).to.deep.equal(['Visible fast path', 'Display contents']);
    source.style.removeProperty('display');

    // Missing or throwing checkVisibility() falls back safely to the full accessibility walk.
    const checkVisDesc = Object.getOwnPropertyDescriptor(source, 'checkVisibility');
    try {
      Object.defineProperty(source, 'checkVisibility', { configurable: true, value: undefined });
      expect(sink.announce('No checkVisibility')).to.equal(true);
      Object.defineProperty(source, 'checkVisibility', {
        configurable: true,
        value: () => {
          throw new Error('unsupported');
        },
      });
      expect(sink.announce('Throwing checkVisibility')).to.equal(false);
    } finally {
      if (checkVisDesc) Object.defineProperty(source, 'checkVisibility', checkVisDesc);
      else Reflect.deleteProperty(source, 'checkVisibility');
    }

    // content-visibility: hidden on the source itself stays silenced.
    source.style.setProperty('content-visibility', 'hidden');
    expect(sink.announce('Skipped content')).to.equal(false);
    source.style.removeProperty('content-visibility');

    // Closed <details> falls back to the full check: non-summary children stay silent while its
    // summary and an open <details> child still announce.
    const closedDetails = await fixture<HTMLDetailsElement>(
      html`<details><summary>Toggle</summary><p>Hidden detail</p></details>`,
    );
    const openDetails = await fixture<HTMLDetailsElement>(
      html`<details open><summary>Open toggle</summary><p>Open detail</p></details>`,
    );
    const closedChildSink = acquireAnnouncementSink('polite', { source: closedDetails.querySelector('p')! });
    const closedSummarySink = acquireAnnouncementSink('polite', { source: closedDetails.querySelector('summary')! });
    const openChildSink = acquireAnnouncementSink('polite', { source: openDetails.querySelector('p')! });
    try {
      expect(closedChildSink.announce('Closed detail')).to.equal(false);
      expect(closedSummarySink.announce('Closed summary')).to.equal(true);
      expect(openChildSink.announce('Open detail')).to.equal(true);
    } finally {
      closedChildSink.release();
      closedSummarySink.release();
      openChildSink.release();
    }
  } finally {
    window.getComputedStyle = originalGetComputedStyle;
    sink.release();
  }
});

it('batches announceBatched visibility checks ahead of live-region DOM appends and respects cancellation', async () => {
  const details = await fixture<HTMLDetailsElement>(html`
    <details open>
      <summary>Live batch</summary>
      <div class="source">One</div>
      <div class="source">Two</div>
      <div class="source">Three</div>
      <div class="source">Cancelled</div>
    </details>
  `);
  const sources = Array.from(details.querySelectorAll<HTMLElement>('.source'));
  const controllers = sources.map((source) => new AnnouncementSinkController(source, { register: false }));
  const order: Array<'read' | 'write'> = [];
  const results: boolean[] = [];
  const origGetComputedStyle = window.getComputedStyle;
  const origAppendChild = Node.prototype.appendChild;
  try {
    for (const controller of controllers) controller.connect();
    window.getComputedStyle = ((el: Element, pseudo?: string | null) => {
      if (sources.includes(el as HTMLElement)) order.push('read');
      return origGetComputedStyle.call(window, el, pseudo);
    }) as typeof window.getComputedStyle;
    Node.prototype.appendChild = function <T extends Node>(this: Node, child: T): T {
      if (this instanceof HTMLElement && this.hasAttribute(ANNOUNCEMENT_SINK_ATTRIBUTE)) {
        order.push('write');
      }
      return origAppendChild.call(this, child) as T;
    };
    controllers[0]!.announceBatched('Batch one', 'polite', (ok) => results.push(ok));
    controllers[1]!.announceBatched('Batch two', 'polite', (ok) => results.push(ok));
    controllers[2]!.announceBatched('Batch three', 'polite', (ok) => results.push(ok));
    controllers[3]!.announceBatched('Cancelled', 'polite', (ok) => results.push(ok), () => false);
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(results).to.deep.equal([true, true, true, false]);
    expect(sinkTexts('polite').slice(-3)).to.deep.equal(['Batch one', 'Batch two', 'Batch three']);
    expect(sinkTexts('polite')).to.not.include('Cancelled');
    expect(order.filter((step) => step === 'read').length).to.be.at.least(3);
    expect(order.filter((step) => step === 'write').length).to.be.at.least(3);
    expect(order.lastIndexOf('read')).to.be.lessThan(order.indexOf('write'));
  } finally {
    window.getComputedStyle = origGetComputedStyle;
    Node.prototype.appendChild = origAppendChild;
    for (const controller of controllers) controller.disconnect();
  }
});

it('drops a superseded batched message while its modal sink is mounting', async () => {
  const dialog = await fixture<HTMLDialogElement>(html`<dialog><button>Source</button></dialog>`);
  const controller = new AnnouncementSinkController(dialog.querySelector('button')!, {
    register: false,
    eager: ['polite'],
  });
  let isCurrent = true;
  try {
    controller.connect();
    expect(controller.current('polite')?.element.parentElement === document.body).to.equal(true);
    dialog.showModal();
    controller.announceBatched('Previous status', 'polite', undefined, () => isCurrent);
    await new Promise<void>((resolve) => queueMicrotask(resolve));

    const region = dialog.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}]`)!;
    expect(region?.textContent).to.equal('');
    isCurrent = false;
    controller.announceBatched('Current status', 'polite', undefined, () => !isCurrent);

    await waitUntil(() => region.textContent?.includes('Current status') === true);
    expect(region.textContent).to.equal('Current status');
  } finally {
    controller.disconnect();
    dialog.close();
  }
});

it('gives every batched caller its result when the callback of one throws', async () => {
  const host = await fixture<HTMLElement>(html`<div>Source</div>`);
  const controller = new AnnouncementSinkController(host, { register: false });
  const reported: unknown[] = [];
  const results: boolean[] = [];
  const originalReport = window.reportError;
  try {
    window.reportError = (error) => { reported.push(error); };
    controller.connect();
    controller.announceBatched('First', 'polite', () => { throw new Error('callback failed'); });
    controller.announceBatched('Second', 'polite', (accepted) => results.push(accepted));
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(results).to.deep.equal([true]);
    expect(reported.map(String)).to.deep.equal(['Error: callback failed']);
  } finally {
    window.reportError = originalReport;
    controller.disconnect();
  }
});

it('flushes a pending batch ahead of a direct announce without duplicating it or stealing the next batch', async () => {
  const host = await fixture<HTMLElement>(html`<div>Source</div>`);
  const controller = new AnnouncementSinkController(host, { register: false });
  const direct = acquireAnnouncementSink('polite');
  const results: boolean[] = [];
  let textsAfterFirstMicrotask: string[] | undefined;
  try {
    controller.connect();
    controller.announceBatched('First', 'polite', (accepted) => results.push(accepted));
    controller.announceBatched('Second', 'polite', (accepted) => results.push(accepted));
    queueMicrotask(() => {
      textsAfterFirstMicrotask = sinkTexts('polite');
    });
    expect(direct.announce('Direct')).to.equal(true);
    expect(results).to.deep.equal([true, true]);
    expect(sinkTexts('polite')).to.deep.equal(['First', 'Second', 'Direct']);

    controller.announceBatched('Next', 'polite', (accepted) => results.push(accepted));
    expect(sinkTexts('polite'), 'the next batch still defers past synchronous execution').to.deep.equal([
      'First',
      'Second',
      'Direct',
    ]);

    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(textsAfterFirstMicrotask, 'the superseded microtask neither duplicates nor steals the next batch').to.deep.equal([
      'First',
      'Second',
      'Direct',
    ]);
    expect(results).to.deep.equal([true, true, true]);
    expect(sinkTexts('polite')).to.deep.equal(['First', 'Second', 'Direct', 'Next']);
  } finally {
    direct.release();
    controller.disconnect();
  }
});

it('allows a direct announce from inside a batched onResult callback without recursion or reordering', async () => {
  const host = await fixture<HTMLElement>(html`<div>Source</div>`);
  const controller = new AnnouncementSinkController(host, { register: false });
  const direct = acquireAnnouncementSink('polite');
  const results: boolean[] = [];
  try {
    controller.connect();
    controller.announceBatched('First', 'polite', (accepted) => {
      results.push(accepted);
      expect(direct.announce('From callback')).to.equal(true);
    });
    controller.announceBatched('Second', 'polite', (accepted) => results.push(accepted));
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(results).to.deep.equal([true, true]);
    expect(sinkTexts('polite')).to.deep.equal(['First', 'Second', 'From callback']);

    controller.announceBatched('Third', 'polite', (accepted) => {
      results.push(accepted);
      expect(direct.announce('Nested direct')).to.equal(true);
      controller.announceBatched('Requeued', 'polite', (ok) => results.push(ok));
    });
    expect(direct.announce('Outer direct')).to.equal(true);
    expect(results).to.deep.equal([true, true, true, true]);
    expect(sinkTexts('polite')).to.deep.equal([
      'First',
      'Second',
      'From callback',
      'Third',
      'Nested direct',
      'Requeued',
      'Outer direct',
    ]);
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(sinkTexts('polite')).to.deep.equal([
      'First',
      'Second',
      'From callback',
      'Third',
      'Nested direct',
      'Requeued',
      'Outer direct',
    ]);
  } finally {
    direct.release();
    controller.disconnect();
  }
});
