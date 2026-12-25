import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { AUTOLOADER_PENDING_ATTRIBUTE, discover, start, stop, type AutoloadableTagName } from './autoloader.js';
import { setAutoloaderDefinitionChildrenForTesting, setAutoloaderLoaderForTesting } from './internal/autoloader-loaders.js';
import { resetNativeGetterCache } from './internal/rendered-tree-traversal.js';

const overriddenTags = new Set<AutoloadableTagName>();
function override(tag: AutoloadableTagName, loader: () => Promise<CustomElementConstructor>): void {
  overriddenTags.add(tag);
  setAutoloaderLoaderForTesting(tag, loader);
}

beforeEach(() => setAutoloaderDefinitionChildrenForTesting(false));
afterEach(() => {
  stop();
  setAutoloaderDefinitionChildrenForTesting(true);
  for (const tag of overriddenTags) setAutoloaderLoaderForTesting(tag, undefined);
  overriddenTags.clear();
});

type Realm = { doc: Document; win: Window & typeof globalThis };
async function realm(title: string): Promise<Realm> {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title=${title}></iframe>`);
  const doc = frame.contentDocument!;
  const win = doc.defaultView as Window & typeof globalThis;
  override('lr-badge', async () => class extends win.HTMLElement {});
  return { doc, win };
}

/** An element whose own `method` refuses the loader's pending marker, as application code may. */
function refusing(doc: Document, method: 'setAttribute' | 'removeAttribute', error: Error): HTMLElement {
  const element = doc.createElement('lr-badge');
  const native = (element[method] as (...args: string[]) => void).bind(element);
  Object.defineProperty(element, method, { configurable: true, value: (...args: string[]) => {
    if (args[0] === AUTOLOADER_PENDING_ATTRIBUTE) throw error;
    native(...args);
  } });
  return element;
}

const marked = (element: Element): boolean => element.hasAttribute(AUTOLOADER_PENDING_ATTRIBUTE);
const settle = async (promise: Promise<unknown>): Promise<unknown> => promise.then(() => undefined, (error: unknown) => error);

describe('autoloader failure boundaries', () => {
  it('reports the marking failure, not a later cleanup failure, and releases every other marker', async () => {
    const { doc } = await realm('Marking failure');
    const setFailure = new Error('set blocked');
    const healthy = doc.createElement('lr-badge');
    doc.body.append(healthy, refusing(doc, 'removeAttribute', new Error('remove blocked')), refusing(doc, 'setAttribute', setFailure));
    expect(await settle(discover(doc))).to.equal(setFailure);
    expect(marked(healthy)).to.equal(false);
  });

  it('drops an insertion it cannot mark and still loads the next one', async () => {
    const { doc, win } = await realm('Observed marking failure');
    await start(doc);
    const healthy = doc.createElement('lr-badge');
    doc.body.append(healthy, refusing(doc, 'removeAttribute', new Error('remove blocked')), refusing(doc, 'setAttribute', new Error('set blocked')));
    await aTimeout(0);
    expect(marked(healthy)).to.equal(false);
    expect(win.customElements.get('lr-badge')).to.equal(undefined);
    doc.body.append(doc.createElement('lr-badge'));
    await win.customElements.whenDefined('lr-badge');
    await waitUntil(() => !marked(healthy));
  });

  it('reports a traversal ceiling met by an insertion whose marker cannot be removed', async () => {
    const { doc, win } = await realm('Observed traversal failure');
    const tree = doc.createElement('section');
    doc.body.append(tree);
    await start(doc, { events: true, maxDepth: 4 });
    const stubborn = refusing(doc, 'removeAttribute', new Error('remove blocked'));
    const healthy = doc.createElement('lr-badge');
    let deepest: Element = healthy;
    for (let depth = 0; depth < 8; depth += 1) {
      const next = doc.createElement('div');
      deepest.append(next);
      deepest = next;
    }
    const reported = oneEvent(doc, 'lr-autoload-traversal-error');
    tree.append(stubborn, healthy);
    expect((await reported as CustomEvent<{ limit: string }>).detail.limit).to.equal('maxDepth');
    await waitUntil(() => !marked(healthy));
    expect(win.customElements.get('lr-badge')).to.equal(undefined);
  });

  it('ignores additions to a subtree that left the watched tree in the same task', async () => {
    const { doc, win } = await realm('Detached addition');
    const section = doc.createElement('section');
    doc.body.append(section);
    await start(doc);
    section.remove();
    const orphan = doc.createElement('lr-badge');
    section.append(orphan);
    await aTimeout(0);
    expect(marked(orphan)).to.equal(false);
    expect(win.customElements.get('lr-badge')).to.equal(undefined);
    doc.body.append(section);
    await win.customElements.whenDefined('lr-badge');
  });

  it('treats an unreadable parent chain as outside the tree and recovers', async () => {
    const { doc, win } = await realm('Hostile parent getter');
    await start(doc);
    const descriptor = Object.getOwnPropertyDescriptor(win.Node.prototype, 'parentNode')!;
    const skipped = doc.createElement('lr-badge');
    const host = doc.createElement('section');
    try {
      Object.defineProperty(win.Node.prototype, 'parentNode', { configurable: true, get() { throw new Error('hostile parent'); } });
      resetNativeGetterCache();
      doc.body.append(host);
      host.append(skipped);
      await Promise.resolve();
      await Promise.resolve();
    } finally {
      Object.defineProperty(win.Node.prototype, 'parentNode', descriptor);
      resetNativeGetterCache();
    }
    await aTimeout(0);
    expect(win.customElements.get('lr-badge')).to.equal(undefined);
    doc.body.append(doc.createElement('lr-badge'));
    await win.customElements.whenDefined('lr-badge');
    expect(marked(skipped)).to.equal(false);
  });

  it('keeps the original error when a failed start cannot release a queued marker', async () => {
    const { doc, win } = await realm('Failed start');
    const importFailure = new Error('offline');
    let fail!: () => void;
    override('lr-badge', () => new Promise((_resolve, reject) => { fail = () => reject(importFailure); }));
    doc.body.append(doc.createElement('lr-badge'));
    const started = settle(start(doc));
    await waitUntil(() => fail !== undefined);
    const queued = doc.createElement('lr-badge');
    doc.body.append(refusing(doc, 'removeAttribute', new Error('remove blocked')), queued);
    await waitUntil(() => marked(queued));
    fail();
    expect(await started).to.equal(importFailure);
    expect(marked(queued)).to.equal(false);
    expect(win.customElements.get('lr-badge')).to.equal(undefined);
  });

  it('releases healthy markers when elements that left for another document cannot give theirs back', async () => {
    const { doc, win } = await realm('Adopted insertion');
    await start(doc);
    const adopted = refusing(doc, 'removeAttribute', new Error('adopted'));
    const stubborn = refusing(doc, 'removeAttribute', new Error('stubborn'));
    const healthy = doc.createElement('lr-badge');
    const inert = doc.implementation.createHTMLDocument('');
    // Runs after the loader queued the insertion and before it reads the queued elements.
    const observer = new win.MutationObserver(() => { observer.disconnect(); inert.body.append(adopted); });
    observer.observe(doc.body, { childList: true });
    doc.body.append(adopted, stubborn, healthy);
    await aTimeout(0);
    expect(marked(healthy)).to.equal(false);
    expect(win.customElements.get('lr-badge')).to.equal(undefined);
    doc.body.append(doc.createElement('lr-badge'));
    await win.customElements.whenDefined('lr-badge');
  });
});
