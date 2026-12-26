import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-chat-viewport.js';
import type { LyraChatViewport } from '../../lr-chat-viewport.js';
import { twoFrames } from '../../../../test/frames.js';

const scrollOf = (el: LyraChatViewport) => el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
const hasPill = (el: LyraChatViewport) => el.shadowRoot!.querySelector('[part="jump-pill"]') !== null;

async function mount(): Promise<LyraChatViewport> {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:300px"
    >${Array.from({ length: 30 }, (_, index) => html`<div style="block-size:40px">Row ${index}</div>`)}</lr-chat-viewport>`);
  for (let i = 0; i < 4; i++) await twoFrames();
  return el;
}

type Step = 'read' | 'style' | 'scroll' | 'render';

/**
 * Records, in order, the component's geometry reads, its style writes on the scroller, its programmatic
 * scrolls, and the moment the jump button enters or leaves the shadow tree. A read after a write of
 * another kind forces a layout, so the number of write-to-read changes is the number of forced layouts.
 */
function traceLayout(el: LyraChatViewport, onRead = (): void => {}): { steps: Step[]; stop: () => void } {
  const scroll = scrollOf(el);
  const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
  const steps: Step[] = [];
  let pill = hasPill(el);
  const add = (step: Step): void => {
    const now = hasPill(el);
    if (now !== pill) steps.push('render');
    pill = now;
    steps.push(step);
    if (step === 'read') onRead();
  };
  const spied: [HTMLElement | CSSStyleDeclaration, string][] = [];
  const own = (target: HTMLElement | CSSStyleDeclaration, key: string, descriptor: PropertyDescriptor): void => {
    Object.defineProperty(target, key, { configurable: true, ...descriptor });
    spied.push([target, key]);
  };
  const reads = (target: HTMLElement, key: string, proto: object): void => {
    const native = Object.getOwnPropertyDescriptor(proto, key)!;
    own(target, key, {
      get() { add('read'); return native.get!.call(target); },
      ...(native.set ? { set(value: unknown) { add('scroll'); native.set!.call(target, value); } } : {}),
    });
  };
  for (const key of ['scrollTop', 'scrollHeight', 'clientHeight']) reads(scroll, key, Element.prototype);
  reads(content, 'offsetHeight', HTMLElement.prototype);
  for (const target of [scroll, ...Array.from(el.children) as HTMLElement[]]) {
    own(target, 'getBoundingClientRect', { value: () => {
      add('read');
      return Element.prototype.getBoundingClientRect.call(target);
    } });
  }
  own(scroll, 'scrollTo', { value: (options: ScrollToOptions) => {
    add('scroll');
    Reflect.apply(Element.prototype.scrollTo, scroll, [options]);
  } });
  const { style } = scroll;
  own(style, 'setProperty', { value: (name: string, value: string) => {
    add('style');
    CSSStyleDeclaration.prototype.setProperty.call(style, name, value);
  } });
  return {
    steps,
    stop: () => { for (const [target, key] of spied) Reflect.deleteProperty(target, key); },
  };
}

/** Reads that follow a render or a style write, which is where the browser has to lay out again. */
const forcedLayouts = (steps: readonly Step[]): number => {
  let dirty = false;
  let forced = 0;
  for (const step of steps) {
    if (step === 'style' || step === 'render') dirty = true;
    else if (dirty) { forced++; dirty = false; }
  }
  return forced;
};

describe('forced layouts of a follow switch', () => {
  it('reads the reading position before the release writes anything', async () => {
    const el = await mount();
    // At the very start the component owns the anchor and writes `overflow-anchor`.
    scrollOf(el).scrollTop = 0;
    el.follow = true;
    const trace = traceLayout(el);
    try {
      el.follow = false;
      await el.updateComplete;
    } finally {
      trace.stop();
    }
    expect(hasPill(el)).to.equal(true);
    expect(trace.steps.includes('read')).to.equal(true);
    expect(forcedLayouts(trace.steps)).to.equal(0);
  });

  it('forces at most one layout when following again', async () => {
    const el = await mount();
    el.follow = false;
    await el.updateComplete;
    scrollOf(el).scrollTop = 0;
    for (let i = 0; i < 2; i++) await twoFrames();
    const trace = traceLayout(el);
    try {
      el.follow = true;
      await el.updateComplete;
    } finally {
      trace.stop();
    }
    expect(hasPill(el)).to.equal(false);
    expect(forcedLayouts(trace.steps)).to.equal(1);
    // Following again scrolls smoothly, so the end is reached a little later.
    await waitUntil(() => {
      const { scrollTop, scrollHeight, clientHeight } = scrollOf(el);
      return scrollHeight - scrollTop - clientHeight <= 1;
    }, 'the transcript arrives at the end', { timeout: 4000 });
  });

  it('keeps the released message in place when history is prepended in the same task', async () => {
    const el = await mount();
    const scroll = scrollOf(el);
    const first = el.children[Math.floor(scroll.scrollTop / 40) + 1] as HTMLElement;
    const offset = () => first.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
    const before = offset();
    el.follow = false;
    await el.updateComplete;
    const history = document.createElement('div');
    history.style.blockSize = '200px';
    el.prepend(history);
    for (let i = 0; i < 4; i++) await twoFrames();
    expect(offset()).to.be.closeTo(before, 1);
  });
});

describe('following a stream', () => {
  it('reads the layout only where it is clean and scrolls once for each frame of growth', async () => {
    const growing = document.createElement('div');
    growing.style.blockSize = '40px';
    // Created first, so it reports a finished layout before the component's own observers do.
    let dirty = false;
    const layout = new ResizeObserver(() => { dirty = false; });
    layout.observe(growing);
    const el = await mount();
    el.append(growing);
    for (let i = 0; i < 4; i++) await twoFrames();
    let forced = 0;
    const trace = traceLayout(el, () => { if (dirty) forced++; });
    try {
      for (let frame = 1; frame <= 8; frame++) {
        await new Promise<void>((resolve) => { requestAnimationFrame(() => {
          dirty = true;
          growing.style.blockSize = `${40 + frame * 20}px`;
          resolve();
        }); });
        // wait-reason: a task after the frame, when its layout and its observers are done
        await new Promise((resolve) => { setTimeout(resolve); });
      }
      expect(forced, 'reads outside a finished layout').to.equal(0);
      expect(trace.steps.filter((step) => step === 'scroll').length).to.equal(8);
      const scroll = scrollOf(el);
      expect(scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop).to.be.at.most(1);
    } finally {
      trace.stop();
      layout.disconnect();
    }
  });
});

it('reads no geometry for the reading position of an empty transcript', async () => {
  const el = await fixture<LyraChatViewport>(html`<lr-chat-viewport style="block-size:300px"></lr-chat-viewport>`);
  await twoFrames();
  const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
  const { get } = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
  let reads = 0;
  Object.defineProperty(content, 'offsetHeight', { configurable: true, get() { reads += 1; return get!.call(content) as number; } });
  el.follow = false;
  await el.updateComplete;
  expect(reads).to.equal(0);
});

it('skips host updates and reading-row walks while following a growing stream with no unread boundary', async () => {
  const el = await mount();
  const growing = document.createElement('div');
  growing.style.blockSize = '40px';
  el.append(growing);
  for (let i = 0; i < 4; i += 1) await twoFrames();

  let updates = 0;
  const origRequestUpdate = el.requestUpdate.bind(el);
  el.requestUpdate = ((...args: Parameters<typeof el.requestUpdate>) => {
    updates += 1;
    return origRequestUpdate(...args);
  }) as typeof el.requestUpdate;
  let childRectReads = 0;
  const origRect = Element.prototype.getBoundingClientRect;
  const children = new Set<Element>(Array.from(el.children));
  Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
    if (children.has(this)) childRectReads += 1;
    return origRect.call(this);
  };
  try {
    for (let frame = 1; frame <= 5; frame += 1) {
      growing.style.blockSize = `${40 + frame * 24}px`;
      await twoFrames();
    }
    expect(updates, 'steady follow streaming triggers no Lit host updates').to.equal(0);
    expect(childRectReads, 'steady follow streaming at bottom does not walk message rows').to.equal(0);
  } finally {
    el.requestUpdate = origRequestUpdate;
    Element.prototype.getBoundingClientRect = origRect;
  }
});

it('reads all unread-divider geometry before writing the unread boundary attribute', async () => {
  const el = await mount();
  el.unreadStartIndex = 10;
  await el.updateComplete;
  await twoFrames();

  const msgs = Array.from(el.children).filter(
    (child) => !child.hasAttribute('data-lr-chat-viewport-unread-boundary'),
  ) as HTMLElement[];
  const target = msgs[11]!;
  const previous = msgs[10]!;
  const content = el.shadowRoot!.querySelector<HTMLElement>('[part="content"]')!;
  const order: Array<'read' | 'write'> = [];

  const origTargetRect = target.getBoundingClientRect.bind(target);
  const origPrevRect = previous.getBoundingClientRect.bind(previous);
  const origContentRect = content.getBoundingClientRect.bind(content);
  const origInsertBefore = el.insertBefore.bind(el);
  target.getBoundingClientRect = () => { order.push('read'); return origTargetRect(); };
  previous.getBoundingClientRect = () => { order.push('read'); return origPrevRect(); };
  content.getBoundingClientRect = () => { order.push('read'); return origContentRect(); };
  el.insertBefore = (<T extends Node>(node: T, child: Node | null): T => {
    if (node instanceof HTMLElement && node.hasAttribute('data-lr-chat-viewport-unread-boundary')) {
      order.push('write');
    }
    return origInsertBefore(node, child);
  }) as typeof el.insertBefore;
  try {
    el.unreadStartIndex = 11;
    await el.updateComplete;
    expect(order.filter((step) => step === 'read').length).to.be.at.least(3);
    expect(order.filter((step) => step === 'write').length).to.be.at.least(1);
    expect(order.lastIndexOf('read'), 'all unread-divider geometry reads precede boundary DOM mutation').to.be.lessThan(order.indexOf('write'));
  } finally {
    delete (target as Partial<Record<string, unknown>>)['getBoundingClientRect'];
    delete (previous as Partial<Record<string, unknown>>)['getBoundingClientRect'];
    delete (content as Partial<Record<string, unknown>>)['getBoundingClientRect'];
    el.insertBefore = origInsertBefore;
  }
});
