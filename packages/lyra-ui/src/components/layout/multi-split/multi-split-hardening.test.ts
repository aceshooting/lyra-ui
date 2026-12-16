import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-multi-split.js';
import '../../lr-split-panel.js';
import type { LyraMultiSplit } from './multi-split.class.js';
import type { LyraSplitPanel } from '../../lr-split-panel.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import { trackRenderedStateWatches } from '../../../../test/rendered-state-watches.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

const dividersOf = (split: LyraMultiSplit): HTMLElement[] => [
  ...split.shadowRoot!.querySelectorAll<HTMLElement>('[part="divider"]'),
];

function pointer(target: EventTarget, type: string, pointerId: number, x: number): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, button: 0, clientX: x, clientY: 0, pointerId }));
}

function systemColor(keyword: string): string {
  const probe = document.createElement('span');
  probe.style.backgroundColor = keyword;
  document.body.append(probe);
  try {
    return getComputedStyle(probe).backgroundColor;
  } finally {
    probe.remove();
  }
}

/** Where focus is, as a string, so a failing assertion never carries a DOM node. */
function focusDescription(split: LyraMultiSplit): string {
  const active = document.activeElement;
  if (active === split) {
    const inner = split.shadowRoot!.activeElement;
    return inner ? `shadow:${inner.getAttribute('part')}` : 'host';
  }
  return active?.id ? `#${active.id}` : active?.localName ?? 'none';
}

describe('lr-multi-split hardening', () => {
  it('drags the divider with the pointer under an ancestor transform scale', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="transform: scale(0.5); transform-origin: 0 0">
      <lr-multi-split style="inline-size:400px;block-size:100px" .sizes=${[50, 50]}>
        <div>A</div><div>B</div>
      </lr-multi-split>
    </div>`);
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    await split.updateComplete;
    const divider = dividersOf(split)[0]!;
    divider.setPointerCapture = () => {};
    divider.releasePointerCapture = () => {};
    const rect = divider.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    pointer(divider, 'pointerdown', 81, x);
    // 25 visual pixels at half scale are 50 layout pixels of the split's own layout width.
    pointer(window, 'pointermove', 81, x + 25);
    pointer(window, 'pointerup', 81, x + 25);
    await split.updateComplete;
    const base = split.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(split.sizes[0]).to.be.closeTo(50 + (50 / base.clientWidth) * 100, 0.01);
  });

  it('seeds the first collapse band from layout pixels under an ancestor transform scale', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="transform: scale(0.5); transform-origin: 0 0"></div>`);
    const split = document.createElement('lr-multi-split');
    split.collapse = 'start';
    split.railBreakpoint = 300;
    split.floatBreakpoint = 100;
    split.style.cssText = 'inline-size:400px;block-size:100px';
    split.innerHTML = '<div>A</div><div>B</div>';
    const transitions: string[] = [];
    split.addEventListener('lr-multi-split-collapse-change', (event) => {
      transitions.push((event as CustomEvent<{ state: string }>).detail.state);
    });
    wrapper.append(split);
    await split.updateComplete;
    expect(split.collapseState).to.equal('wide');
    await twoFrames();
    expect([split.collapseState, transitions]).to.deep.equal(['wide', []]);
  });

  for (const property of ['sizes', 'defaultSizes', 'panelConstraints', 'collapsedPanels'] as const) {
    for (const [name, value] of [['null', null], ['undefined', undefined], ['a record', {}], ['a Set', new Set([1])]] as const) {
      it(`keeps rendering when ${property} is assigned ${name}`, async () => {
        const split = await fixture<LyraMultiSplit>(html`<lr-multi-split style="inline-size:300px;block-size:80px">
          <div panel-id="a">A</div><div panel-id="b">B</div>
        </lr-multi-split>`);
        (split as unknown as Record<string, unknown>)[property] = value;
        await split.updateComplete;
        expect(Array.isArray(split[property])).to.equal(true);
        expect(split.sizes).to.have.lengthOf(2);
        expect(split.collapsePanel('a')).to.be.a('boolean');
      });
    }
  }

  it('falls back from a defaultSizes entry that is neither a number nor a string', async () => {
    const split = document.createElement('lr-multi-split');
    split.style.cssText = 'inline-size:400px;block-size:80px';
    split.innerHTML = '<div>A</div><div>B</div>';
    (split as unknown as { defaultSizes: unknown[] }).defaultSizes = ['200px', true];
    document.body.append(split);
    try {
      await split.updateComplete;
      expect(split.sizes).to.deep.equal([50, 50]);
    } finally {
      split.remove();
    }
  });

  it('normalizes closed-set JS writes and repairs unsupported reflected attributes', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split orientation="diagonal" collapse="middle"
      narrow-orientation="sideways" orientation-breakpoint-basis="page" collapse-breakpoint-basis="page"
      style="inline-size:300px;block-size:80px"><div>A</div><div>B</div></lr-multi-split>`);
    const attributes = (): (string | null)[] => ['orientation', 'collapse', 'narrow-orientation',
      'orientation-breakpoint-basis', 'collapse-breakpoint-basis'].map((name) => split.getAttribute(name));
    expect(attributes()).to.deep.equal(['horizontal', 'none', 'vertical', 'container', 'container']);
    const writable = split as unknown as Record<string, string>;
    writable['orientation'] = 'diagonal';
    writable['collapse'] = 'middle';
    writable['narrowOrientation'] = 'sideways';
    writable['orientationBreakpointBasis'] = 'page';
    writable['collapseBreakpointBasis'] = 'page';
    expect([split.orientation, split.collapse, split.narrowOrientation, split.orientationBreakpointBasis,
      split.collapseBreakpointBasis]).to.deep.equal(['horizontal', 'none', 'vertical', 'container', 'container']);
    await split.updateComplete;
    expect(attributes()).to.deep.equal(['horizontal', 'none', 'vertical', 'container', 'container']);
    expect(split.collapseState).to.equal('wide');
  });

  it('restores the default rail width when the rail-width attribute is removed', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split collapse="start" rail-width="5rem"
      style="inline-size:300px;block-size:80px"><div>A</div><div>B</div></lr-multi-split>`);
    split.removeAttribute('rail-width');
    split.collapseState = 'rail';
    await split.updateComplete;
    expect(split.railWidth).to.equal('3.5rem');
    expect((split.children[0] as HTMLElement).style.flex).to.equal('0 0 3.5rem');
  });

  it('releases a panel moved from a later split into an earlier one with its author styles intact', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-multi-split id="first" style="inline-size:300px;block-size:80px"><div>A1</div><div>A2</div></lr-multi-split>
      <lr-multi-split id="second" style="inline-size:300px;block-size:80px"><div>B1</div><div>B2</div><div id="moved" style="flex: 1 1 10px">B3</div></lr-multi-split>
    </div>`);
    const [first, second] = [...wrapper.querySelectorAll<LyraMultiSplit>('lr-multi-split')];
    await Promise.all([first!.updateComplete, second!.updateComplete]);
    const moved = wrapper.querySelector<HTMLElement>('#moved')!;
    expect(moved.style.flex).to.not.equal('1 1 10px');
    first!.append(moved);
    await twoFrames();
    await Promise.all([first!.updateComplete, second!.updateComplete]);
    expect(moved.style.order, 'the earlier split projects its own order').to.equal('4');
    moved.remove();
    await twoFrames();
    expect([moved.style.flex, moved.style.order]).to.deep.equal(['1 1 10px', '']);
  });

  it('releases a divider source moved from a later split panel into an earlier one without inert', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-split-panel style="inline-size:300px;block-size:80px"></lr-split-panel>
      <lr-split-panel style="inline-size:300px;block-size:80px"><span slot="divider" id="grip">||</span></lr-split-panel>
    </div>`);
    const [first, second] = [...wrapper.querySelectorAll<LyraSplitPanel>('lr-split-panel')];
    await Promise.all([first!.updateComplete, second!.updateComplete]);
    const grip = wrapper.querySelector<HTMLElement>('#grip')!;
    expect(grip.hasAttribute('inert')).to.equal(true);
    first!.append(grip);
    await twoFrames();
    grip.remove();
    await twoFrames();
    expect(grip.hasAttribute('inert')).to.equal(false);
  });

  it('moves focus into a surviving pane descendant on a rail to floating transition', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split collapse="start"
      style="inline-size:800px;block-size:120px">
      <div><button id="inside">Inside</button></div>
      <div><button id="survivor">Survivor</button></div>
    </lr-multi-split>`);
    split.collapseState = 'rail';
    await split.updateComplete;
    await focusByKeyboard(split.querySelector<HTMLElement>('#inside')!);
    split.collapseState = 'floating';
    await split.updateComplete;
    expect(focusDescription(split)).to.equal('#survivor');
  });

  it('keeps focus inside the split on a rail to floating transition without other focus targets', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split collapse="start"
      style="inline-size:800px;block-size:120px">
      <div><button id="inside">Inside</button></div>
      <div>Plain survivor</div>
    </lr-multi-split>`);
    split.collapseState = 'rail';
    await split.updateComplete;
    await focusByKeyboard(split.querySelector<HTMLElement>('#inside')!);
    split.collapseState = 'floating';
    await split.updateComplete;
    expect(focusDescription(split)).to.equal('shadow:divider');
  });

  it('re-resolves the native modal carrier when an open drawer is reparented out of a modal dialog', async () => {
    const dialog = document.createElement('dialog');
    document.body.append(dialog);
    const outside = document.createElement('div');
    document.body.append(outside);
    const split = document.createElement('lr-multi-split');
    split.collapse = 'start';
    split.style.cssText = 'inline-size:300px;block-size:200px';
    split.innerHTML = '<div><button>Drawer</button></div><div>Content</div>';
    dialog.append(split);
    dialog.showModal();
    try {
      await waitUntil(() => split.collapseState === 'floating');
      split.open = true;
      await split.updateComplete;
      expect(split.shadowRoot!.querySelector('[data-native-modal-carrier]') === null).to.equal(true);
      outside.append(split);
      await split.updateComplete;
      await twoFrames();
      expect(split.shadowRoot!.querySelector('[data-native-modal-carrier]') !== null).to.equal(true);
    } finally {
      split.open = false;
      await split.updateComplete;
      dialog.close();
      dialog.remove();
      outside.remove();
    }
  });

  it('does not rewrite the closed drawer hidden flag on every redecoration', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split collapse="start"
      style="inline-size:300px;block-size:80px"><div>Drawer</div><div>A</div><div>B</div></lr-multi-split>`);
    await waitUntil(() => split.collapseState === 'floating' && (split.children[0] as HTMLElement).hidden);
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((list) => records.push(...list));
    for (const panel of split.children) observer.observe(panel, { attributes: true });
    try {
      split.sizes = [20, 40, 40];
      await split.updateComplete;
      records.push(...observer.takeRecords());
      const touched = records.map((record) => `${[...split.children].indexOf(record.target as Element)}:${record.attributeName}`);
      expect(touched.filter((entry) => entry.startsWith('0:'))).to.deep.equal([]);
    } finally {
      observer.disconnect();
    }
  });

  it('drops an author !important priority when it projects an owned panel style', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split style="inline-size:300px;block-size:80px"
      .panelConstraints=${[{ minPx: 40 }, null]}><div>A</div><div>B</div></lr-multi-split>`);
    const panel = split.children[0] as HTMLElement;
    panel.style.setProperty('--_lr-multi-split-panel-min', '1px', 'important');
    panel.style.setProperty('order', '9', 'important');
    await waitUntil(() => panel.style.getPropertyValue('order') === '0', 'projection never reapplied');
    expect([panel.style.getPropertyPriority('order'), panel.style.getPropertyPriority('--_lr-multi-split-panel-min')])
      .to.deep.equal(['', '']);
  });

  it('does not tint a focused disabled divider with the engaged fill', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split disabled
      style="inline-size:300px;block-size:80px;--lr-multi-split-divider-hover-color: rgb(1, 2, 3)"><div>A</div><div>B</div></lr-multi-split>`);
    split.collapse = 'start';
    split.collapseState = 'rail';
    await split.updateComplete;
    const divider = dividersOf(split)[0]!;
    expect(divider.getAttribute('aria-disabled')).to.equal('true');
    await focusByKeyboard(divider);
    expect([split.shadowRoot!.activeElement === divider, divider.matches(':focus-visible')]).to.deep.equal([true, true]);
    expect(getComputedStyle(divider, '::before').backgroundColor).to.not.equal('rgb(1, 2, 3)');
  });

  it('paints a disabled divider GrayText under forced colors', async function () {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split collapse="start"
      style="inline-size:800px;block-size:80px"><div>A</div><div>B</div></lr-multi-split>`);
    split.collapseState = 'rail';
    await split.updateComplete;
    try {
      await setForcedColors('active');
    } catch {
      this.skip();
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      // The hairline transitions between palettes, so wait for the settled paint.
      await waitUntil(
        () => getComputedStyle(dividersOf(split)[0]!, '::before').backgroundColor === systemColor('GrayText'),
        'disabled divider never painted GrayText',
      );
    } finally {
      await setForcedColors('none');
    }
  });

  it('renders no template whitespace under white-space: pre-wrap', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"><lr-multi-split
      style="inline-size:300px;block-size:80px"><div>A</div><div>B</div></lr-multi-split></div>`);
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    await split.updateComplete;
    expect(renderedTemplateWhitespace(split.shadowRoot!)).to.deep.equal([]);
  });
});

describe('lr-multi-split initial reflection', () => {
  it('reflects every closed-set default on first render', async () => {
    const split = await fixture<LyraMultiSplit>(html`<lr-multi-split><div>A</div><div>B</div></lr-multi-split>`);
    expect(['orientation', 'orientation-breakpoint-basis', 'narrow-orientation', 'collapse', 'collapse-breakpoint-basis']
      .map((name) => split.getAttribute(name))).to.deep.equal(['horizontal', 'container', 'vertical', 'none', 'container']);
  });
});

describe('lr-multi-split panel transfers', () => {
  const authored = (panel: HTMLElement): unknown[] => [
    panel.style.flex, panel.style.order, panel.hidden, panel.hasAttribute('inert'), panel.getAttribute('data-collapse-state'),
  ];
  const AUTHORED = ['1 1 10px', '7', false, false, null];

  /** Two splits; the second owns `moved`, an authored-style panel that its collapse hides. */
  async function pair(): Promise<{ wrapper: HTMLElement; first: LyraMultiSplit; second: LyraMultiSplit; moved: HTMLElement }> {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-multi-split style="inline-size:300px;block-size:80px"><div>A1</div><div>A2</div></lr-multi-split>
      <lr-multi-split collapse="start" style="inline-size:300px;block-size:80px"><div id="moved" style="flex: 1 1 10px; order: 7">B1</div><div>B2</div></lr-multi-split>
    </div>`);
    const [first, second] = [...wrapper.querySelectorAll<LyraMultiSplit>('lr-multi-split')];
    await Promise.all([first!.updateComplete, second!.updateComplete]);
    second!.collapseState = 'floating';
    await second!.updateComplete;
    const moved = wrapper.querySelector<HTMLElement>('#moved')!;
    expect(moved.hidden, 'the owning split hides its collapsed panel').to.equal(true);
    return { wrapper, first: first!, second: second!, moved };
  }

  async function releaseAndRead(moved: HTMLElement): Promise<unknown[]> {
    await twoFrames();
    const index = [...moved.parentElement!.children].indexOf(moved);
    expect([moved.hidden, moved.style.order], 'the new split projects its own order').to.deep.equal([false, String(index * 2)]);
    moved.remove();
    await twoFrames();
    return authored(moved);
  }

  it('restores a panel taken over by a split that reconnects with an update already pending', async () => {
    const { wrapper, first, moved } = await pair();
    first.requestUpdate();
    first.remove();
    first.append(moved);
    wrapper.prepend(first);
    expect(await releaseAndRead(moved)).to.deep.equal(AUTHORED);
  });

  it('restores a panel taken over by a split that connects for the first time', async () => {
    const { wrapper, moved } = await pair();
    const fresh = document.createElement('lr-multi-split');
    fresh.style.cssText = 'inline-size:300px;block-size:80px';
    wrapper.prepend(fresh);
    fresh.append(document.createElement('div'), moved);
    expect(await releaseAndRead(moved)).to.deep.equal(AUTHORED);
  });

  it('restores a panel taken over by a split whose slot already changed in the same turn', async () => {
    const { first, moved } = await pair();
    first.append(document.createElement('div'));
    first.append(moved);
    expect(await releaseAndRead(moved)).to.deep.equal(AUTHORED);
  });

  it('keeps projecting a panel that visits another split and returns in one turn', async () => {
    const { wrapper, first, second, moved } = await pair();
    first.remove();
    first.append(moved);
    wrapper.prepend(first);
    second.prepend(moved);
    await twoFrames();
    expect(moved.hidden, 'the owning split hides it again').to.equal(true);
    moved.remove();
    await twoFrames();
    expect(authored(moved)).to.deep.equal(AUTHORED);
  });
});

describe('lr-multi-split moved while its drawer is open', () => {
  it('forgets openers from the previous document on adoption', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><button id="opener">Open</button><lr-multi-split collapse="start"
      style="inline-size:500px;block-size:200px"><div><button>Inside</button></div><div>Main</div></lr-multi-split></div>`);
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    const state = split as unknown as { overlayOpener: HTMLElement | null; overlayReturnTarget: HTMLElement | null };
    split.collapseState = 'floating';
    await split.updateComplete;
    wrapper.querySelector<HTMLElement>('#opener')!.focus();
    split.open = true;
    await split.updateComplete;
    expect([state.overlayOpener?.id, state.overlayReturnTarget?.id]).to.deep.equal(['opener', 'opener']);
    document.implementation.createHTMLDocument('other').body.append(split);
    expect([state.overlayOpener === null, state.overlayReturnTarget === null]).to.deep.equal([true, true]);
  });

  it('keeps owning its panels after a move within the document', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><section></section><lr-multi-split collapse="start"
      style="inline-size:500px;block-size:200px"><div><button>Inside</button></div><div>Main</div></lr-multi-split></div>`);
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    split.collapseState = 'floating';
    split.open = true;
    await split.updateComplete;
    wrapper.querySelector('section')!.append(split);
    await split.updateComplete;
    await twoFrames();
    const panel = split.children[0]!;
    expect([panel.getAttribute('role'), panel.getAttribute('data-collapse-state'), (split.children[1] as HTMLElement).style.order])
      .to.deep.equal(['dialog', 'floating', '2']);
  });

  for (const move of ['detached first', 'in one step']) it(`leaves nothing watching the old document and still closes in the new one, ${move}`, async () => {
    const frames = [...(await fixture<HTMLElement>(html`<div>
      <iframe style="inline-size:600px;block-size:300px" srcdoc="<!doctype html><body></body>"></iframe>
      <iframe style="inline-size:600px;block-size:300px" srcdoc="<!doctype html><body></body>"></iframe>
    </div>`)).querySelectorAll('iframe')];
    await waitUntil(() => frames.every((frame) =>
      frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL === 'about:srcdoc'));
    const [source, target] = frames.map((frame) => frame.contentDocument!) as [Document, Document];
    const left = trackRenderedStateWatches(source.defaultView!);
    const entered = trackRenderedStateWatches(target.defaultView!);
    const split = document.createElement('lr-multi-split');
    split.collapse = 'start';
    split.style.cssText = 'inline-size:500px;block-size:200px';
    split.innerHTML = '<div><button>Inside</button></div><div>Main</div>';
    try {
      source.body.append(split);
      await split.updateComplete;
      split.collapseState = 'floating';
      await split.updateComplete;
      split.open = true;
      await split.updateComplete;
      await waitUntil(() => left.active() > 0, 'the open drawer watches whether it is rendered');
      if (move === 'detached first') {
        split.remove();
        target.adoptNode(split);
        await twoFrames();
        expect([left.active(), entered.active()], 'a detached drawer watches nothing').to.deep.equal([0, 0]);
      }
      target.body.append(split);
      await split.updateComplete;
      expect(split.open).to.equal(true);
      await waitUntil(() => entered.active() > 0, 'the reconnected drawer watches again');
      expect(left.active()).to.equal(0);
      // The drawer answers once its panel has a layout box in the new document.
      await waitUntil(() => {
        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        return !split.open;
      }, 'Escape closes the drawer in its new document');
    } finally {
      split.remove();
      left.restore();
      entered.restore();
    }
  });
});
