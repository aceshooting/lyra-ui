import { expect, fixture, html } from '@open-wc/testing';
import { LyraSegmented } from '../components/lr-segmented.js';
import '../components/lr-tab-group.js';
import '../components/lr-stepper.js';
import '../components/lr-virtual-list.js';
import '../components/lr-timeline.js';

interface ResizeRecord {
  observed: Element[];
  borderBoxes: Element[];
  disconnectCalls: number;
}

function installResizeObserverStub(owner: Window): { records: ResizeRecord[]; restore(): void } {
  const original = owner.ResizeObserver;
  const records: ResizeRecord[] = [];
  class StubResizeObserver implements ResizeObserver {
    private readonly record: ResizeRecord = { observed: [], borderBoxes: [], disconnectCalls: 0 };

    constructor(_callback: ResizeObserverCallback) {
      records.push(this.record);
    }

    observe(target: Element, options?: ResizeObserverOptions): void {
      if (options?.box === 'border-box') this.record.borderBoxes.push(target);
      else this.record.observed.push(target);
    }

    unobserve(): void {}

    disconnect(): void {
      this.record.disconnectCalls += 1;
    }
  }
  (owner as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = StubResizeObserver;
  return {
    records,
    restore(): void {
      (owner as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver = original;
    },
  };
}

it('rebinds each scroll-overflow consumer to its destination owner after adoption', async () => {
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow) throw new Error('The iframe realm was unavailable.');
  const ambient = installResizeObserverStub(window);
  const destination = installResizeObserverStub(frameWindow);
  const tags = ['lr-segmented', 'lr-tab-group', 'lr-stepper', 'lr-timeline'] as const;
  const elements: Array<HTMLElement & { updateComplete: Promise<unknown> }> = [];

  const checkTargets = (records: ResizeRecord[]): void => {
    for (const element of elements) {
      const part = element.localName === 'lr-tab-group' ? 'tablist' : 'base';
      const track = element.shadowRoot!.querySelector('[part~="' + part + '"]');
      const record = records.find(({ observed }) => observed[0] === track);
      if (!track || !record) throw new Error(element.localName + ' is missing its track observer');
      expect(record.observed.length).to.equal(1);
      expect(record.borderBoxes.length).to.equal(element instanceof LyraSegmented ? 1 : 0);
      if (element instanceof LyraSegmented) {
        expect(record.borderBoxes[0] === track.querySelector('[part="segment"]')).to.be.true;
      }
    }
  };

  try {
    for (const tagName of tags) {
      const element = document.createElement(tagName) as HTMLElement & {
        updateComplete: Promise<unknown>;
      };
      if (element instanceof LyraSegmented) element.items = [{ value: 'one', label: 'One' }];
      elements.push(element);
      document.body.append(element);
      await element.updateComplete;
    }
    expect(ambient.records.length).to.equal(tags.length);
    checkTargets(ambient.records);
    expect(ambient.records.every(({ observed }) => observed.length === 1)).to.be.true;

    for (const element of elements) {
      frameDocument.adoptNode(element);
      frameDocument.body.append(element);
      await element.updateComplete;
    }
    expect(ambient.records.every(({ disconnectCalls }) => disconnectCalls > 0)).to.be.true;
    expect(destination.records.length).to.equal(tags.length);
    checkTargets(destination.records);
    expect(
      destination.records.every(({ observed }) =>
        observed.every((target) => target.ownerDocument === frameDocument),
      ),
    ).to.be.true;
  } finally {
    for (const element of elements) element.remove();
    destination.restore();
    ambient.restore();
    frame.remove();
  }
});

function installMotionStub(owner: Window, reduced: boolean): { restore(): void } {
  const original = owner.matchMedia;
  owner.matchMedia = ((query: string) =>
    ({
      media: query,
      matches: reduced && query === '(prefers-reduced-motion: reduce)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList) as typeof owner.matchMedia;
  return {
    restore(): void {
      owner.matchMedia = original;
    },
  };
}

it('reads reduced-motion preference from each adopted component owner window', async () => {
  const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
  const frameDocument = frame.contentDocument;
  const frameWindow = frame.contentWindow;
  if (!frameDocument || !frameWindow) throw new Error('The iframe realm was unavailable.');
  const ambient = installMotionStub(window, false);
  const destination = installMotionStub(frameWindow, true);
  const elements: Array<HTMLElement & { updateComplete: Promise<unknown> }> = [];

  try {
    const segmented = document.createElement('lr-segmented');
    segmented.items = [{ value: 'one', label: 'One' }];
    elements.push(segmented);
    document.body.append(segmented);
    await segmented.updateComplete;
    frameDocument.adoptNode(segmented);
    frameDocument.body.append(segmented);
    await segmented.updateComplete;
    let segmentedBehavior: ScrollBehavior | undefined;
    const track = segmented.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const segment = segmented.shadowRoot!.querySelector('[part="segment"]') as HTMLElement;
    // The segment sits past the track's end, so revealing it scrolls the track and nothing else.
    track.getBoundingClientRect = () => new DOMRect(0, 0, 100, 20);
    segment.getBoundingClientRect = () => new DOMRect(150, 0, 50, 20);
    track.scrollBy = (options?: ScrollToOptions | number) => {
      if (typeof options === 'object') segmentedBehavior = options.behavior;
    };
    segmented.scrollToValue('one');
    expect(segmentedBehavior).to.equal('instant');

    const tabGroup = document.createElement('lr-tab-group') as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    elements.push(tabGroup);
    document.body.append(tabGroup);
    await tabGroup.updateComplete;
    frameDocument.adoptNode(tabGroup);
    frameDocument.body.append(tabGroup);
    await tabGroup.updateComplete;
    let tabBehavior: ScrollBehavior | undefined;
    const tablist = tabGroup.shadowRoot!.querySelector('[part~="tablist"]') as HTMLElement;
    tablist.scrollBy = (options?: ScrollToOptions | number) => {
      if (typeof options === 'object') tabBehavior = options.behavior;
    };
    (tabGroup as unknown as { scrollTabs(edge: 'start' | 'end'): void }).scrollTabs('end');
    expect(tabBehavior).to.equal('instant');

    const virtualList = document.createElement('lr-virtual-list');
    virtualList.items = [1];
    virtualList.rowHeight = 40;
    virtualList.renderItem = (item) => String(item);
    virtualList.keyFunction = (item) => Number(item);
    elements.push(virtualList);
    document.body.append(virtualList);
    await virtualList.updateComplete;
    frameDocument.adoptNode(virtualList);
    frameDocument.body.append(virtualList);
    await virtualList.updateComplete;
    let listBehavior: ScrollBehavior | undefined;
    const listBase = virtualList.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    listBase.scrollTo = (options?: ScrollToOptions | number) => {
      if (typeof options === 'object') listBehavior = options.behavior;
    };
    virtualList.scrollToIndex(0, { align: 'start', behavior: 'smooth' });
    expect(listBehavior).to.equal('instant');
  } finally {
    for (const element of elements) element.remove();
    destination.restore();
    ambient.restore();
    frame.remove();
  }
});
