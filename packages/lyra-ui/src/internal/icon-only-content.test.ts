import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { hasIconOnlyDefaultContent, IconOnlyLabelObserver } from './icon-only-content.js';
import { tag } from './prefix.js';

it('IconOnlyLabelObserver follows a replaced label element', async () => {
  const stage = await fixture<HTMLDivElement>(html`<div><div><i></i></div><div></div></div>`);
  const [host, labels] = [...stage.children] as HTMLElement[];
  const makeLabel = (): HTMLElement => {
    const el = document.createElement('span');
    el.style.cssText = 'display: inline-block; inline-size: 10px; block-size: 10px';
    labels!.append(el);
    return el;
  };
  let label = makeLabel();
  const changes: boolean[] = [];
  const observer = new IconOnlyLabelObserver(host!, () => label, () => false, next => changes.push(next));
  observer.arm();
  await waitUntil(() => changes.length === 1);
  label = makeLabel();
  observer.arm();
  await waitUntil(() => changes.length === 2, 'the replacement label is observed');
  observer.disarm();
  expect(changes).to.deep.equal([true, true]);
});

it('leaves a detached label unobserved and resumes after each connection', async () => {
  const stage = await fixture<HTMLDivElement>(html`<div><div><i style="display: inline-block; inline-size: 10px; block-size: 10px"></i></div></div>`);
  const host = stage.firstElementChild as HTMLElement;
  const label = host.firstElementChild!;
  const Original = window.ResizeObserver;
  let observations = 0;
  window.ResizeObserver = class extends Original {
    override observe(target: Element, options?: ResizeObserverOptions): void {
      observations += 1;
      super.observe(target, options);
    }
  };
  const changes: boolean[] = [];
  const observer = new IconOnlyLabelObserver(host, () => label, () => false, next => changes.push(next));
  try {
    host.remove();
    observer.arm();
    expect(observations).to.equal(0);
    for (let connection = 1; connection <= 2; connection += 1) {
      stage.append(host);
      observer.arm();
      await waitUntil(() => changes.length === connection, 'the connected label is measured');
      expect(observations).to.equal(connection);
      observer.disarm();
      host.remove();
      observer.arm();
      expect(observations).to.equal(connection);
    }
    expect(changes).to.deep.equal([true, true]);
  } finally {
    observer.disarm();
    window.ResizeObserver = Original;
  }
});

describe('hasIconOnlyDefaultContent', () => {
  const hostOf = async (markup: ReturnType<typeof html>): Promise<HTMLElement> => fixture<HTMLElement>(markup);

  it('is true for exactly one visible textless element and false for every other shape', async () => {
    expect(hasIconOnlyDefaultContent(await hostOf(html`<div><i></i></div>`))).to.equal(true);
    expect(hasIconOnlyDefaultContent(await hostOf(html`<div></div>`)), 'no content at all').to.equal(false);
    expect(hasIconOnlyDefaultContent(await hostOf(html`<div><i></i><b></b></div>`)), 'two visible elements').to.equal(false);
    expect(hasIconOnlyDefaultContent(await hostOf(html`<div><i></i> label</div>`)), 'direct text').to.equal(false);
    expect(hasIconOnlyDefaultContent(await hostOf(html`<div><i>glyph</i></div>`)), 'text inside the element').to.equal(false);
  });

  it('does not count slotted, hidden, clipped or visually-hidden siblings as content', async () => {
    expect(hasIconOnlyDefaultContent(await hostOf(html`<div><i></i><span slot="end">Named</span></div>`))).to.equal(true);
    expect(hasIconOnlyDefaultContent(await hostOf(html`<div><i></i><span hidden>Name</span></div>`))).to.equal(true);
    expect(hasIconOnlyDefaultContent(await hostOf(html`<div><i></i><span style="visibility: hidden">Name</span></div>`))).to.equal(true);
    expect(hasIconOnlyDefaultContent(await hostOf(html`<div><i></i><span style="position: absolute; clip-path: inset(50%)">Name</span></div>`))).to.equal(true);
    const host = await hostOf(html`<div><i></i></div>`);
    host.append(document.createElement(tag('visually-hidden')));
    expect(hasIconOnlyDefaultContent(host), 'the visually-hidden element is recognised by tag').to.equal(true);
    expect(hasIconOnlyDefaultContent(await hostOf(html`<div><i></i><span style="position: absolute">Name</span></div>`)), 'absolute but not clipped is visible').to.equal(false);
  });

  it('treats elements of a document without a browsing context as visible', () => {
    const ownerless = document.implementation.createHTMLDocument('ownerless');
    const host = ownerless.body.appendChild(ownerless.createElement('div'));
    host.append(ownerless.createElement('i'));
    expect(hasIconOnlyDefaultContent(host)).to.equal(true);
    host.append(ownerless.createElement('b'));
    expect(hasIconOnlyDefaultContent(host)).to.equal(false);
  });

  it('answers from the children alone for a host without light-DOM node access', () => {
    const icon = document.createElement('i');
    expect(hasIconOnlyDefaultContent({ children: [icon] } as unknown as Element)).to.equal(true);
    expect(hasIconOnlyDefaultContent({} as unknown as Element)).to.equal(false);
  });

  it('does not arm a label observer in a document without a browsing context', () => {
    const ownerless = document.implementation.createHTMLDocument('ownerless');
    const host = ownerless.body.appendChild(ownerless.createElement('div'));
    const label = host.appendChild(ownerless.createElement('span'));
    const changes: boolean[] = [];
    const observer = new IconOnlyLabelObserver(host, () => label, () => false, next => changes.push(next));
    expect(() => observer.arm()).to.not.throw();
    observer.disarm();
    expect(changes).to.deep.equal([]);
  });
});

describe('IconOnlyLabelObserver shared pool and plain-text fast path', () => {
  it('skips ResizeObserver for plain-text hosts, re-arms on slotchange, and shares one ResizeObserver per Window', async () => {
    const Original = window.ResizeObserver;
    let created = 0;
    let observed = 0;
    window.ResizeObserver = class extends Original {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        created += 1;
      }
      override observe(target: Element, options?: ResizeObserverOptions): void {
        observed += 1;
        super.observe(target, options);
      }
    };
    const stage = await fixture<HTMLDivElement>(html`<div></div>`);
    const makeShadowHost = (withElement: boolean) => {
      const host = document.createElement('div');
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.innerHTML = '<span part="label" style="display:inline-block;inline-size:10px;block-size:10px"><slot></slot></span>';
      if (withElement) host.append(document.createElement('i'));
      else host.append('Plain text');
      stage.append(host);
      return { host, label: shadow.querySelector('span')! };
    };
    const plain = makeShadowHost(false);
    const iconA = makeShadowHost(true);
    const iconB = makeShadowHost(true);
    const plainChanges: boolean[] = [];
    const obsPlain = new IconOnlyLabelObserver(plain.host, () => plain.label, () => false, (next) => plainChanges.push(next));
    const obsA = new IconOnlyLabelObserver(iconA.host, () => iconA.label, () => false, () => {});
    const obsB = new IconOnlyLabelObserver(iconB.host, () => iconB.label, () => false, () => {});
    try {
      obsPlain.arm();
      expect(created, 'plain-text host creates no ResizeObserver').to.equal(0);
      expect(observed, 'plain-text host observes nothing').to.equal(0);

      obsA.arm();
      obsB.arm();
      expect(created, 'two icon hosts share one ResizeObserver').to.equal(1);
      expect(observed, 'each icon host observes its label once').to.equal(2);

      // Slotting an icon into the previously plain-text host re-arms automatically via slotchange.
      plain.host.replaceChildren(document.createElement('i'));
      await waitUntil(() => plainChanges.includes(true), 'plain-text host re-arms on slotchange');
      expect(created, 're-armed host joins the same shared ResizeObserver').to.equal(1);
    } finally {
      obsPlain.disarm();
      obsA.disarm();
      obsB.disarm();
      window.ResizeObserver = Original;
    }
  });
});

it('ignores stale resize deliveries, missing labels and replaced empty slots', async () => {
  const stage = await fixture<HTMLDivElement>(html`<div><div></div><div><span></span><span></span></div></div>`);
  const [host, labels] = [...stage.children] as HTMLElement[];
  const [first, second] = [...labels!.children];
  const Original = window.ResizeObserver;
  let deliver: ((target: Element) => void) | undefined;
  window.ResizeObserver = class extends Original {
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      deliver = (target) => callback([{ target } as ResizeObserverEntry], this);
    }
    override observe(): void {}
  };
  let label: Element | null = null;
  const changes: boolean[] = [];
  const observer = new IconOnlyLabelObserver(host!, () => label, () => false, next => changes.push(next));
  try {
    expect(hasIconOnlyDefaultContent({} as Element)).to.equal(false);
    observer.arm();
    label = first!;
    observer.arm();
    label = second!;
    observer.arm();
    second!.dispatchEvent(new Event('slotchange'));
    expect(deliver === undefined, 'an empty host registers no resize observation').to.equal(true);
    host!.append(document.createElement('i'));
    second!.dispatchEvent(new Event('slotchange'));
    deliver!(first!);
    deliver!(second!);
    host!.remove();
    await nextFrame();
    deliver!(second!);
    await nextFrame();
    expect(changes).to.deep.equal([]);
  } finally {
    observer.disarm();
    window.ResizeObserver = Original;
  }
});

it('counts what a forwarded slot shows', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div></div>`);
  wrapper.attachShadow({ mode: 'open' }).innerHTML = '<b><slot></slot></b><b><slot><i></i></slot></b>';
  const [host, fallback] = [...wrapper.shadowRoot!.children];
  const verdicts = (): boolean[] => [host!, fallback!].map((element) => hasIconOnlyDefaultContent(element));
  expect(verdicts(), 'nothing forwarded, a fallback icon').to.deep.equal([false, true]);
  for (const [content, expected] of [['<i></i>', true], ['Save', false], ['<i></i> Save', false], ['<i></i><i></i>', false]] as const) {
    wrapper.innerHTML = content;
    expect(verdicts()[0], content).to.equal(expected);
  }
});
