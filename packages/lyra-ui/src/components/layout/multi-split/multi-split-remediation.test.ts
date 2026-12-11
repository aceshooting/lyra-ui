import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-multi-split.js';
import type { LyraMultiSplit } from './multi-split.class.js';

for (const orientation of ['horizontal', 'vertical'] as const) {
  for (const dir of ['ltr', 'rtl']) {
    it(`honors feasible pixel floors with a physical gutter in ${orientation}/${dir}`, async () => {
      const element = await fixture<LyraMultiSplit>(html`<lr-multi-split orientation=${orientation} dir=${dir}
        style="inline-size:600px;block-size:600px;--lr-multi-split-divider-target-size:40px"
        .sizes=${[50, 50]} .panelConstraints=${[{ minPx: 300 }, { minPx: 260 }]}>
        <div>A</div><div>B</div></lr-multi-split>`);
      const panels = [...element.children] as HTMLElement[];
      const axis = (element: HTMLElement) => orientation === 'vertical' ? element.getBoundingClientRect().height : element.getBoundingClientRect().width;
      const base = element.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const divider = element.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
      await waitUntil(() => panels[0]!.style.flex !== '');
      expect(axis(divider)).to.be.closeTo(40, 0.1);
      expect(axis(panels[0]!)).to.be.at.least(299.9);
      expect(axis(panels[1]!)).to.be.at.least(259.9);
      expect(axis(panels[0]!) + axis(panels[1]!) + axis(divider)).to.be.at.most(axis(base) + 0.2);
      expect(element.sizes).to.deep.equal([50, 50]);
      element.style.setProperty(orientation === 'vertical' ? 'block-size' : 'inline-size', '700px');
      await waitUntil(() => axis(base) >= 699);
      expect(axis(panels[0]!)).to.be.at.least(299.9);
      expect(axis(panels[1]!)).to.be.at.least(259.9);
      expect(axis(panels[0]!) + axis(panels[1]!) + axis(divider)).to.be.at.most(axis(base) + 0.2);
      element.style.setProperty(orientation === 'vertical' ? 'block-size' : 'inline-size', '500px');
      await waitUntil(() => axis(base) <= 501);
      expect(axis(panels[0]!) + axis(panels[1]!) + axis(divider)).to.be.at.most(axis(base) + 0.2);
      element.style.setProperty(orientation === 'vertical' ? 'block-size' : 'inline-size', '600px');
      element.style.setProperty('--lr-multi-split-divider-target-size', '20px');
      await waitUntil(() => Math.abs(axis(divider) - 20) < 0.1);
      expect(axis(panels[0]!)).to.be.at.least(299.9);
      expect(axis(panels[1]!)).to.be.at.least(259.9);
      expect(axis(panels[0]!) + axis(panels[1]!) + axis(divider)).to.be.at.most(axis(base) + 0.2);
    });
  }
}

it('keeps nested unconstrained panel minimums independent and releases the outer constraint', async () => {
  const element = await fixture<LyraMultiSplit>(html`<lr-multi-split
    style="inline-size:600px;block-size:200px;--lr-multi-split-divider-target-size:40px"
    .panelConstraints=${[{ minPx: 300 }, null]}>
    <lr-multi-split><div>Inner A</div><div>Inner B</div></lr-multi-split><div>Outer B</div>
  </lr-multi-split>`);
  const nested = element.children[0] as LyraMultiSplit;
  await nested.updateComplete;
  const base = nested.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
  expect(nested.getBoundingClientRect().width).to.be.at.least(299.9);
  expect(base.scrollWidth).to.be.at.most(base.clientWidth + 1);
  for (const panel of [...nested.children] as HTMLElement[]) {
    expect(panel.getBoundingClientRect().width).to.be.lessThan(200);
  }
  element.panelConstraints = [];
  await element.updateComplete;
  expect(nested.style.getPropertyValue('--_lr-multi-split-panel-min')).to.equal('');
  expect(nested.getBoundingClientRect().width).to.be.closeTo(280, 0.1);
});

for (const orientation of ['horizontal', 'vertical'] as const) {
  it(`resolves live em gutters in the divider font context for ${orientation} pixel floors`, async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-multi-split orientation=${orientation}
      style="inline-size:600px;block-size:600px;font-size:16px;--lr-multi-split-divider-target-size:2em"
      .sizes=${[50, 50]} .panelConstraints=${[{ minPx: 300 }, { minPx: 268 }]}>
      <div style="font-size:32px">First</div><div>Second</div>
    </lr-multi-split></div>`);
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    await split.updateComplete;
    const panels = [...split.children] as HTMLElement[];
    const divider = split.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
    const base = split.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const axis = (element: HTMLElement) => orientation === 'vertical' ? element.getBoundingClientRect().height : element.getBoundingClientRect().width;
    const allocation = orientation === 'vertical' ? 'block-size' : 'inline-size';
    const contained = () => axis(panels[0]!) + axis(panels[1]!) + axis(divider) <= axis(base) + 0.2;
    const floors = () => axis(panels[0]!) >= 299.9 && axis(panels[1]!) >= 267.9 && contained();
    await waitUntil(floors, 'feasible floors use the 32px divider despite the larger panel font');
    expect(axis(divider)).to.be.closeTo(32, 0.1);
    panels[0]!.style.fontSize = '64px';
    await waitUntil(floors, 'panel font changes do not change the gutter budget');
    split.style.fontSize = '20px';
    await waitUntil(() => Math.abs(axis(divider) - 40) < 0.1 && contained(), 'a larger inherited divider font remains contained');
    split.style.setProperty(allocation, '608px');
    await waitUntil(floors, 'a larger allocation restores feasible pixel floors');
    divider.style.fontSize = '24px';
    await waitUntil(() => Math.abs(axis(divider) - 48) < 0.1 && contained(), 'the actual divider font owns em resolution');
    split.style.setProperty('--lr-multi-split-divider-target-size', '1em');
    await waitUntil(() => Math.abs(axis(divider) - 24) < 0.1 && floors(), 'live token changes restore feasible floors');
    split.style.setProperty('--lr-multi-split-divider-target-size', '32px');
    split.style.setProperty(allocation, '500px');
    await waitUntil(() => axis(base) <= 500.1 && contained(), 'an infeasible allocation remains contained');
    split.style.setProperty(allocation, '600px');
    await waitUntil(floors, 'growing from an infeasible allocation restores the floors');
    split.remove();
    split.style.setProperty('--lr-multi-split-divider-target-size', '2em');
    split.style.setProperty(allocation, '616px');
    wrapper.append(split);
    await waitUntil(() => Math.abs(axis(divider) - 48) < 0.1 && floors(), 'reconnect measures the current divider geometry');
    expect(split.sizes).to.deep.equal([50, 50]);
  });
}

it('releases gutter observation and ignores stale callbacks while detached or unconstrained', async () => {
  const OriginalObserver = window.ResizeObserver;
  const records: { observer: ResizeObserver; callback: ResizeObserverCallback; targets: Element[]; disconnected: boolean }[] = [];
  class TrackingObserver extends OriginalObserver {
    private record: typeof records[number];
    constructor(callback: ResizeObserverCallback) {
      super(callback);
      this.record = { observer: this, callback, targets: [], disconnected: false };
      records.push(this.record);
    }
    override observe(target: Element, options?: ResizeObserverOptions): void {
      this.record.targets.push(target);
      super.observe(target, options);
    }
    override disconnect(): void {
      this.record.disconnected = true;
      super.disconnect();
    }
  }
  window.ResizeObserver = TrackingObserver;
  try {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-multi-split
      style="inline-size:600px;block-size:100px"
      .panelConstraints=${[{ minPx: 300 }, null]}><div>A</div><div>B</div>
    </lr-multi-split></div>`);
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    await split.updateComplete;
    const divider = split.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
    const base = split.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    await waitUntil(() => records.some(record => record.targets.includes(divider)));
    const first = records.find(record => record.targets.includes(divider));
    expect(first !== undefined).to.equal(true);
    split.remove();
    expect(first!.disconnected).to.equal(true);
    first!.callback([], first!.observer);
    split.panelConstraints = [{ minPx: 320 }, null];
    await split.updateComplete;
    expect(base.style.getPropertyValue('--_lr-multi-split-gutters')).to.equal('');
    wrapper.append(split);
    await split.updateComplete;
    await waitUntil(() => records.some(record => !record.disconnected && record.targets.includes(divider)));
    const active = records.find(record => !record.disconnected && record.targets.includes(divider));
    expect(active !== undefined && active !== first).to.equal(true);
    split.panelConstraints = [];
    await split.updateComplete;
    expect(active!.disconnected).to.equal(true);
    active!.callback([], active!.observer);
    expect(base.style.getPropertyValue('--_lr-multi-split-gutters')).to.equal('');
  } finally {
    window.ResizeObserver = OriginalObserver;
  }
});

const completeResizeDelivery = (): Promise<void> => new Promise((resolve) => {
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
});

for (const collapse of ['start', 'end'] as const) {
  for (const orientation of ['horizontal', 'vertical'] as const) {
    it(`preserves native pixel bounds across responsive ${collapse}/${orientation} transitions`, async () => {
      const constraints = collapse === 'start'
        ? [null, { minPx: 40, maxPx: 120 }]
        : [{ minPx: 40, maxPx: 120 }, null];
      const split = await fixture<LyraMultiSplit>(html`<lr-multi-split
        collapse=${collapse} orientation=${orientation} dir=${collapse === 'end' ? 'rtl' : 'ltr'}
        style="inline-size:500px;block-size:300px" .panelConstraints=${constraints}>
        <div>A</div><div>B</div>
      </lr-multi-split>`);
      const panel = split.children[collapse === 'start' ? 1 : 0] as HTMLElement;
      for (const width of [500, 700, 300, 700, 500]) {
        split.style.inlineSize = `${width}px`;
        await waitUntil(() => split.collapseState === (width < 400 ? 'floating' : width < 640 ? 'rail' : 'wide'));
        await completeResizeDelivery();
        const rect = panel.getBoundingClientRect();
        const extent = orientation === 'horizontal' ? rect.width : rect.height;
        expect(extent).to.be.at.least(40);
        expect(extent).to.be.at.most(120);
        expect(split.shadowRoot!.querySelector('[part="base"]')!.getBoundingClientRect().width).to.equal(width);
      }
    });
  }

  it(`accepts pixel constraints assigned by a native ${collapse} collapse-change listener`, async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split
      collapse=${collapse} style="inline-size:500px;block-size:120px">
      <div>A</div><div>B</div>
    </lr-multi-split>`);
    await waitUntil(() => split.collapseState === 'rail');
    await completeResizeDelivery();
    split.addEventListener('lr-multi-split-collapse-change', () => {
      if (split.collapseState === 'wide') {
        split.panelConstraints = collapse === 'start'
          ? [null, { minPx: 40, maxPx: 120 }]
          : [{ minPx: 40, maxPx: 120 }, null];
      }
    });
    split.style.inlineSize = '700px';
    await waitUntil(() => split.collapseState === 'wide');
    await completeResizeDelivery();
    const panel = split.children[collapse === 'start' ? 1 : 0] as HTMLElement;
    expect(panel.getBoundingClientRect().width).to.be.at.least(40);
    expect(panel.getBoundingClientRect().width).to.be.at.most(120);
  });
}

it('cancels pending native gutter observation before disconnect and restores live gutters on reconnect', async () => {
  const split = document.createElement('lr-multi-split') as LyraMultiSplit;
  split.style.cssText = 'inline-size:600px;block-size:120px;--lr-multi-split-divider-target-size:40px';
  split.panelConstraints = [{ minPx: 300 }, { minPx: 260 }];
  split.append(document.createElement('div'), document.createElement('div'));
  document.body.append(split);
  try {
    await split.updateComplete;
    const base = split.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.style.getPropertyValue('--_lr-multi-split-gutters')).to.equal('40px');
    split.remove();
    await completeResizeDelivery();
    expect(base.style.getPropertyValue('--_lr-multi-split-gutters')).to.equal('');
    document.body.append(split);
    await waitUntil(() => base.style.getPropertyValue('--_lr-multi-split-gutters') === '40px');
    split.style.setProperty('--lr-multi-split-divider-target-size', '32px');
    await waitUntil(() => base.style.getPropertyValue('--_lr-multi-split-gutters') === '32px');
    expect((split.children[0] as HTMLElement).getBoundingClientRect().width).to.be.at.least(300);
    expect((split.children[1] as HTMLElement).getBoundingClientRect().width).to.be.at.least(260);
  } finally {
    split.remove();
  }
});

describe('multi-split divider contract', () => {
  const split = async (extra = ''): Promise<{ element: LyraMultiSplit; divider: HTMLElement }> => {
    const element = await fixture<LyraMultiSplit>(html`<lr-multi-split style="inline-size:600px;block-size:200px" .sizes=${[50, 50]}
      ${extra}><div>A</div><div>B</div></lr-multi-split>`);
    await element.updateComplete;
    return { element, divider: element.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')! };
  };

  it('leaves modified arrows to the browser', async () => {
    const { element, divider } = await split();
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true, ...init });
      divider.dispatchEvent(event);
      expect(event.defaultPrevented, JSON.stringify(init)).to.equal(false);
    }
    expect(element.sizes).to.deep.equal([50, 50]);
  });

  it('survives a pointerdown whose pointer cannot be captured', async () => {
    const { element, divider } = await split();
    const down = (pointerId: number): void => {
      divider.dispatchEvent(new PointerEvent('pointerdown', { pointerId, isPrimary: true, button: 0, clientX: 300, bubbles: true }));
    };
    down(99);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 99 }));
    down(100);
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 100, clientX: 360 }));
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 100 }));
    expect(element.sizes[0], 'a later drag still resizes').to.be.greaterThan(50);
  });

  it('settles a keyboard step and a drag release with lr-resize-change', async () => {
    const { element, divider } = await split();
    const settled: number[][] = [];
    element.addEventListener('lr-resize-change', (event) => settled.push([...(event as CustomEvent<{ sizes: number[] }>).detail.sizes]));
    divider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(settled.length).to.equal(1);
    divider.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, isPrimary: true, button: 0, clientX: 300, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: 340 }));
    window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: 380 }));
    expect(settled.length, 'no settle event while the drag is in flight').to.equal(1);
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));
    expect(settled.length).to.equal(2);
    expect(settled[1]).to.deep.equal([...element.sizes]);
  });

  it('names a divider with the localized default when dividerLabel returns a blank string or throws', async () => {
    const { element, divider } = await split();
    const defaultName = divider.getAttribute('aria-label');
    for (const label of [() => '', () => '   ', () => { throw new Error('label'); }]) {
      element.dividerLabel = label;
      await element.updateComplete;
      expect(element.shadowRoot!.querySelector('[part="divider"]')!.getAttribute('aria-label')).to.equal(defaultName);
    }
    element.dividerLabel = (index) => `Divider ${index}`;
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="divider"]')!.getAttribute('aria-label')).to.equal('Divider 0');
  });

  it('reports infeasible pixel constraints once per configuration, not once per container size', async () => {
    const element = await fixture<LyraMultiSplit>(html`<lr-multi-split style="inline-size:600px;block-size:200px"
      .panelConstraints=${[{ minPx: 400 }, { minPx: 400 }]}><div>A</div><div>B</div></lr-multi-split>`);
    let issues = 0;
    element.addEventListener('lr-multi-split-constraints-invalid', () => { issues += 1; });
    await element.updateComplete;
    for (const width of [550, 500, 450]) {
      element.style.inlineSize = `${width}px`;
      await waitUntil(() => element.getBoundingClientRect().width <= width + 1);
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    }
    expect(issues).to.be.at.most(1);
  });
});

it('restores declared enum defaults when an attribute is removed or invalid', async () => {
  const element = await fixture<LyraMultiSplit>(html`<lr-multi-split orientation="vertical" narrow-orientation="horizontal"
    collapse="start" orientation-breakpoint-basis="viewport" collapse-breakpoint-basis="viewport"><div></div><div></div></lr-multi-split>`);
  for (const name of ['orientation', 'narrow-orientation', 'collapse', 'orientation-breakpoint-basis', 'collapse-breakpoint-basis']) element.removeAttribute(name);
  await element.updateComplete;
  expect([element.orientation, element.effectiveOrientation, element.narrowOrientation, element.collapse,
    element.orientationBreakpointBasis, element.collapseBreakpointBasis]).to.deep.equal(['horizontal', 'horizontal', 'vertical', 'none', 'container', 'container']);
  element.setAttribute('orientation', 'diagonal');
  await element.updateComplete;
  expect(element.orientation).to.equal('horizontal');
});

describe('multi-split collapse and constraint contracts', () => {
  const stateEvents = (split: LyraMultiSplit): string[] => {
    const states: string[] = [];
    split.addEventListener('lr-multi-split-collapse-change', (event) =>
      states.push((event as CustomEvent<{ state: string }>).detail.state));
    return states;
  };

  it('treats a removed or unknown collapse-state like auto instead of an invalid pin', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split collapse="start"
      style="inline-size:800px;block-size:120px"><div></div><div></div></lr-multi-split>`);
    await waitUntil(() => split.collapseState === 'wide');
    const states = stateEvents(split);
    const divider = split.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
    for (const write of [
      () => split.removeAttribute('collapse-state'),
      () => split.setAttribute('collapse-state', 'sideways'),
      () => { (split as unknown as { collapseState: unknown }).collapseState = null; },
    ]) {
      split.collapseState = 'rail';
      await split.updateComplete;
      write();
      await split.updateComplete;
      expect([split.collapseState, split.getAttribute('data-collapse-state'), divider.getAttribute('aria-disabled')])
        .to.deep.equal(['wide', null, 'false']);
    }
    expect(states).to.deep.equal(['rail', 'wide', 'rail', 'wide', 'rail', 'wide']);
  });

  it('reads a pre-render band from the seeded allocation rather than an unrendered zero width', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size:900px"></div>`);
    const split = document.createElement('lr-multi-split') as LyraMultiSplit;
    split.collapse = 'start';
    split.append(document.createElement('div'), document.createElement('div'));
    const states = stateEvents(split);
    wrapper.append(split);
    const connected = split.collapseState;
    split.expandPane();
    split.collapseState = 'auto';
    await split.updateComplete;
    expect([connected, split.collapseState, states.length]).to.deep.equal(['wide', 'wide', 0]);
  });

  it('moves drawer semantics and modal inerting to the new floating pane when collapse switches edges', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-multi-split collapse="start"
      style="inline-size:300px;block-size:200px"><div role="region" aria-label="First"><button>First</button></div
      ><div><button>Last</button></div></lr-multi-split></div>`);
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    await waitUntil(() => split.collapseState === 'floating');
    split.open = true;
    await split.updateComplete;
    const [first, last] = [...split.children] as HTMLElement[];
    const semantics = (): (string | null)[] => [first!.getAttribute('role'), first!.getAttribute('aria-modal'),
      last!.getAttribute('role'), last!.getAttribute('aria-modal')];
    split.collapse = 'end';
    await split.updateComplete;
    await waitUntil(() => !last!.inert && first!.inert, 'the new drawer is interactive and the old pane is behind it');
    expect(semantics()).to.deep.equal(['region', null, 'dialog', 'true']);
    split.remove();
    expect(semantics(), 'a detached split releases the drawer semantics').to.deep.equal(['region', null, null, null]);
    wrapper.append(split);
    await split.updateComplete;
    await waitUntil(() => last!.getAttribute('role') === 'dialog', 'reconnecting restores the open drawer');
    split.open = false;
    await split.updateComplete;
    expect(semantics()).to.deep.equal(['region', null, null, null]);
  });

  it('accepts, renders and restores sizes at a panel minimum below the shared min', async () => {
    const storageKey = `multi-split-floor-${Math.random()}`;
    const mount = (): Promise<LyraMultiSplit> => fixture<LyraMultiSplit>(html`<lr-multi-split storage-key=${storageKey}
      style="inline-size:400px;block-size:100px;--lr-multi-split-divider-target-size:0px"
      .panelConstraints=${[{ minPx: 20, minPercent: 4 }, null]}><div panel-id="a"></div><div panel-id="b"></div></lr-multi-split>`);
    try {
      const split = await mount();
      await split.updateComplete;
      split.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
      await split.updateComplete;
      expect(split.sizes[0]).to.be.closeTo(5, 0.01);
      await waitUntil(() => Math.abs((split.children[0] as HTMLElement).getBoundingClientRect().width - 20) < 1,
        'the rendered basis honors the same 5% minimum as the drag bounds');
      split.remove();
      const restored = await mount();
      await restored.updateComplete;
      expect(restored.sizes[0]).to.be.closeTo(5, 0.01);
    } finally {
      localStorage.removeItem(`lr-multi-split:${storageKey}:panels`);
    }
  });

  it('resolves mixed default sizes against the block axis of a vertical split', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split orientation="vertical"
      style="inline-size:1000px;block-size:400px" .defaultSizes=${['100px', 75]}><div></div><div></div></lr-multi-split>`);
    await split.updateComplete;
    expect(split.sizes[0]).to.be.closeTo(25, 0.01);
  });

  it('paints the open drawer with the shared modal surface and a forced-colors edge', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div
      style="--lr-overlay-surface: rgb(1, 2, 3); --lr-overlay-shadow-modal: rgb(4, 5, 6) 0px 0px 0px 7px"><lr-multi-split
      collapse="start" open style="inline-size:300px;block-size:200px"><div>Drawer</div><div>Main</div></lr-multi-split></div>`);
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    await waitUntil(() => split.collapseState === 'floating');
    await split.updateComplete;
    const drawer = getComputedStyle(split.children[0]!);
    expect([drawer.backgroundColor, drawer.boxShadow]).to.deep.equal(['rgb(1, 2, 3)', 'rgb(4, 5, 6) 0px 0px 0px 7px']);
    try {
      await setForcedColors('active');
    } catch {
      return;
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      expect(getComputedStyle(split.children[0]!).outlineStyle).to.equal('solid');
    } finally {
      await setForcedColors('none');
    }
  });

  it('resets divider min-inline-size to 0 when effective orientation switches to horizontal', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split
      orientation="vertical"
      orientation-breakpoint="500px"
      narrow-orientation="horizontal"
      style="inline-size: 300px; block-size: 200px; --lr-multi-split-divider-target-size: 24px">
      <div>A</div><div>B</div>
    </lr-multi-split>`);
    await waitUntil(() => split.getAttribute('data-effective-orientation') === 'horizontal');
    const divider = split.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
    expect(getComputedStyle(divider).minInlineSize).to.equal('0px');
  });
});

it('reserves the actual gutter when a padded divider changes box sizing', async () => {
  const split = await fixture<LyraMultiSplit>(html`<lr-multi-split
    style="inline-size:608px;block-size:160px;--lr-multi-split-divider-target-size:40px"
    .sizes=${[50, 50]} .panelConstraints=${[{ minPx: 300 }, { minPx: 260 }]}>
    <div>Navigation</div><div>Content</div>
  </lr-multi-split>`);
  const divider = split.shadowRoot!.querySelector<HTMLElement>('[part="divider"]')!;
  const leadingPanel = split.children[0]!;
  const trailingPanel = split.children[1]!;
  divider.style.paddingInline = '4px';
  divider.style.borderInline = '2px solid currentColor';
  split.style.setProperty('--lr-multi-split-divider-target-size', '32px');
  for (const [boxSizing, extent] of [['content-box', 44], ['border-box', 32]] as const) {
    divider.style.boxSizing = boxSizing;
    await waitUntil(() => {
      const leading = leadingPanel.getBoundingClientRect().width;
      const trailing = trailingPanel.getBoundingClientRect().width;
      const gutter = divider.getBoundingClientRect().width;
      return Math.abs(gutter - extent) < 0.1 && leading >= 299.9 && trailing >= 259.9 &&
        Math.abs(leading + trailing + gutter - 608) < 0.2;
    });
    expect(split.sizes).to.deep.equal([50, 50]);
  }
});
