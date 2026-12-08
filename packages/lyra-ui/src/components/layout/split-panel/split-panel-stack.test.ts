import { expect, fixture, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-split-panel.js';
import type { LyraSplitPanel, LyraSplitPanelStackChangeDetail } from '../../lr-split-panel.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const part = (el: LyraSplitPanel, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

/** `:state()` is optional styling sugar; an engine without CustomStateSet reports "absent". */
function matchesState(el: Element, name: string): boolean | undefined {
  try {
    return el.matches(`:state(${name})`);
  } catch {
    return undefined;
  }
}

async function mount(
  width: string,
  attrs: string,
  start = '<p style="margin: 0; block-size: 40px">Start content</p>',
  end = '<p style="margin: 0; block-size: 60px">End content</p>'
): Promise<{ wrapper: HTMLDivElement; el: LyraSplitPanel }> {
  const wrapper = await fixture<HTMLDivElement>(
    `<div style="inline-size: ${width}; block-size: 300px"><lr-split-panel ${attrs}><div slot="start">${start}</div><div slot="end">${end}</div></lr-split-panel></div>`
  );
  const el = wrapper.querySelector<LyraSplitPanel>('lr-split-panel')!;
  await el.updateComplete;
  await nextFrame();
  return { wrapper, el };
}

describe('lr-split-panel stacked mode', () => {
  it('never stacks or announces anything when stack-breakpoint is unset', async () => {
    const { wrapper, el } = await mount('300px', 'position="40"');
    let changes = 0;
    el.addEventListener('lr-split-panel-stack-change', () => changes++);
    expect(el.stackBreakpoint).to.equal(undefined);
    expect(el.stackBreakpointBasis).to.equal('container');
    expect(el.stacked).to.equal(false);
    expect(el.hasAttribute('stacked')).to.equal(false);
    expect(el.hasAttribute('stack-breakpoint-basis'), 'the basis default is not reflected').to.equal(false);
    expect(getComputedStyle(part(el, 'divider')).display).to.not.equal('none');
    wrapper.style.inlineSize = '120px';
    await nextFrame();
    await nextFrame();
    expect(el.stacked).to.equal(false);
    expect(changes).to.equal(0);
  });

  it('stacks on first render below the breakpoint, at natural block size with the divider gone', async () => {
    const { el } = await mount('400px', 'stack-breakpoint="600px"');
    expect(el.stacked).to.equal(true);
    expect(el.hasAttribute('stacked')).to.equal(true);
    const state = matchesState(el, 'stacked');
    if (state !== undefined) expect(state, ':state(stacked)').to.equal(true);
    const divider = part(el, 'divider');
    expect(getComputedStyle(divider).display).to.equal('none');
    expect(divider.hasAttribute('inert'), 'the separator leaves the tab order and the tree').to.equal(true);
    const start = part(el, 'start').getBoundingClientRect();
    const end = part(el, 'end').getBoundingClientRect();
    expect(Math.round(start.width)).to.equal(400);
    expect(Math.round(end.width)).to.equal(400);
    expect(end.top).to.be.at.least(start.bottom - 0.5);
    expect(Math.round(start.height), 'start keeps its natural block size').to.equal(40);
    expect(Math.round(end.height), 'end keeps its natural block size').to.equal(60);
    expect(Math.round(el.getBoundingClientRect().height), 'the host follows its content').to.equal(100);
  });

  it('announces each crossing with a bubbling, composed lr-split-panel-stack-change and restores the split', async () => {
    const { wrapper, el } = await mount('800px', 'stack-breakpoint="600px" position="30"');
    expect(el.stacked).to.equal(false);
    expect(Math.round(part(el, 'start').getBoundingClientRect().width)).to.equal(240);

    const stacked = oneEvent(wrapper, 'lr-split-panel-stack-change');
    wrapper.style.inlineSize = '500px';
    const event = (await stacked) as CustomEvent<LyraSplitPanelStackChangeDetail>;
    expect(event.detail.stacked).to.equal(true);
    expect(event.bubbles).to.equal(true);
    expect(event.composed).to.equal(true);
    await el.updateComplete;
    expect(el.stacked).to.equal(true);
    expect(el.hasAttribute('stacked')).to.equal(true);

    const unstacked = oneEvent(wrapper, 'lr-split-panel-stack-change');
    wrapper.style.inlineSize = '1000px';
    expect(((await unstacked) as CustomEvent<LyraSplitPanelStackChangeDetail>).detail.stacked).to.equal(false);
    await el.updateComplete;
    await nextFrame();
    expect(el.hasAttribute('stacked')).to.equal(false);
    const state = matchesState(el, 'stacked');
    if (state !== undefined) expect(state).to.equal(false);
    expect(el.position).to.be.closeTo(30, 0.01);
    await waitUntil(() => Math.round(part(el, 'start').getBoundingClientRect().width) === 300, 'the split is restored');
    const divider = part(el, 'divider');
    expect(divider.hasAttribute('inert')).to.equal(false);
    expect(divider.getAttribute('tabindex')).to.equal('0');
    await focusByKeyboard(divider);
    expect(el.shadowRoot!.activeElement === divider).to.equal(true);
  });

  it('ignores keyboard and pointer resizing while stacked and keeps a position assigned meanwhile', async () => {
    const { wrapper, el } = await mount('400px', 'stack-breakpoint="600px" position="50"');
    let requests = 0;
    el.addEventListener('lr-resize-request', () => requests++);
    part(el, 'divider').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    part(el, 'divider').dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(requests).to.equal(0);
    expect(el.position).to.equal(50);
    el.position = 25;
    await el.updateComplete;
    expect(el.position).to.equal(25);
    wrapper.style.inlineSize = '800px';
    await waitUntil(() => !el.stacked, 'unstacks');
    await waitUntil(() => Math.round(part(el, 'start').getBoundingClientRect().width) === 200, 'assigned position applies');
  });

  it('resolves rem against the root font size and accepts a bare pixel number', async () => {
    const remPanel = await mount('700px', 'stack-breakpoint="48rem"');
    expect(remPanel.el.stacked, '700px < 48rem (768px)').to.equal(true);
    const numberPanel = await mount('700px', 'stack-breakpoint="650"');
    expect(numberPanel.el.stacked).to.equal(false);
    numberPanel.el.stackBreakpoint = 720;
    await waitUntil(() => numberPanel.el.stacked, 'a property change re-evaluates');
    numberPanel.el.stackBreakpoint = 'garbage';
    await waitUntil(() => !numberPanel.el.stacked, 'an unusable length turns the feature off');
  });

  it('measures the viewport instead under stack-breakpoint-basis="viewport"', async () => {
    const { el } = await mount('900px', 'stack-breakpoint="100000px" stack-breakpoint-basis="viewport"');
    expect(el.stacked).to.equal(true);
    el.stackBreakpoint = '1px';
    await waitUntil(() => !el.stacked, 'a viewport wider than the breakpoint unstacks');
  });

  it('keeps logical order under RTL: start above end when stacked, start on the right when split', async () => {
    const { wrapper, el } = await mount('800px', 'dir="rtl" stack-breakpoint="600px"');
    expect(part(el, 'start').getBoundingClientRect().left).to.be.greaterThan(part(el, 'end').getBoundingClientRect().left);
    wrapper.style.inlineSize = '400px';
    await waitUntil(() => el.stacked, 'stacks under RTL');
    await el.updateComplete;
    expect(part(el, 'end').getBoundingClientRect().top).to.be.at.least(part(el, 'start').getBoundingClientRect().bottom - 0.5);
  });

  it('stacks a vertical split the same way', async () => {
    const { el } = await mount('400px', 'orientation="vertical" stack-breakpoint="600px"');
    expect(el.stacked).to.equal(true);
    expect(Math.round(part(el, 'start').getBoundingClientRect().height)).to.equal(40);
    expect(getComputedStyle(part(el, 'divider')).display).to.equal('none');
  });

  it('exposes --lr-split-panel-panel-overflow, defaulting to auto', async () => {
    const { el } = await mount('800px', '');
    expect(getComputedStyle(part(el, 'start')).overflowY).to.equal('auto');
    el.style.setProperty('--lr-split-panel-panel-overflow', 'visible');
    expect(getComputedStyle(part(el, 'start')).overflowY).to.equal('visible');
    expect(getComputedStyle(part(el, 'end')).overflowX).to.equal('visible');
  });

  it('is accessible while stacked', async () => {
    const { el } = await mount('400px', 'stack-breakpoint="600px"');
    await expect(el).to.be.accessible();
  });
});

describe('lr-split-panel stacked mode while unmeasurable', () => {
  for (const startWidth of ['400px', '800px'] as const) {
    it(`keeps its ${startWidth === '400px' ? 'stacked' : 'split'} layout while hidden and re-evaluates once shown`, async () => {
      const { wrapper, el } = await mount(startWidth, 'stack-breakpoint="600px"');
      const initiallyStacked = startWidth === '400px';
      await waitUntil(() => el.stacked === initiallyStacked);
      let changes = 0;
      el.addEventListener('lr-split-panel-stack-change', () => changes++);
      // A zero-size (display: none) allocation is unmeasurable, not narrow.
      wrapper.style.display = 'none';
      await nextFrame();
      await nextFrame();
      expect(el.stacked, 'hiding the host changed its layout').to.equal(initiallyStacked);
      expect(changes).to.equal(0);
      wrapper.style.inlineSize = initiallyStacked ? '800px' : '400px';
      wrapper.style.display = '';
      await waitUntil(() => el.stacked !== initiallyStacked, 'showing the host at a new width re-evaluates the layout');
      expect(changes).to.equal(1);
    });
  }
});

describe('lr-split-panel stacking focus and reconnect', () => {
  it('moves keyboard focus off the divider into the panes when they stack', async () => {
    const { wrapper, el } = await mount('800px', 'stack-breakpoint="600px"', '<button id="stack-start-action" type="button">Start action</button>');
    await focusByKeyboard(part(el, 'divider'));
    wrapper.style.inlineSize = '400px';
    await waitUntil(() => el.stacked, 'stacks');
    await el.updateComplete;
    await waitUntil(() => document.activeElement?.id === 'stack-start-action', 'focus stays inside the split');
  });

  it('re-evaluates stacking on reconnect without ResizeObserver', async () => {
    const OriginalResizeObserver = window.ResizeObserver;
    // @ts-expect-error -- simulating a platform without ResizeObserver support
    delete window.ResizeObserver;
    try {
      const { wrapper, el } = await mount('800px', 'stack-breakpoint="600px"');
      expect(el.stacked).to.equal(false);
      el.remove();
      wrapper.style.inlineSize = '400px';
      wrapper.append(el);
      await waitUntil(() => el.stacked, 'reconnecting into a narrow container stacks the panes');
    } finally {
      window.ResizeObserver = OriginalResizeObserver;
    }
  });
});
