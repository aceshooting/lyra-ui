import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import type { LyraWaterfallChart } from './waterfall-chart.class.js';
import type {
  LyraWaterfallHoverEventDetail,
  LyraWaterfallStep,
  LyraWaterfallStepEventDetail,
} from './waterfall-chart-model.js';
import '../../lr-waterfall-chart.js';

const STEPS: readonly LyraWaterfallStep[] = [
  { id: 'base', label: 'Base revenue', value: 1000, kind: 'total', note: 'Starting baseline' },
  { id: 'growth', label: 'Product growth', value: 350, note: 'New tier launches' },
  { id: 'churn', label: 'Customer churn', value: -180 },
  { id: 'subtotal', label: 'Gross margin', value: 1170, kind: 'subtotal' },
  { id: 'ops', label: 'Infrastructure', value: -220 },
  { id: 'net', label: 'Net contribution', value: 950, kind: 'total' },
];

describe('<lr-waterfall-chart> interactions, keyboard, RTL, responsive, motion, and lifecycle', () => {
  it('emits frozen lr-step-select on click, updates selectedKey/readout, and announces politely', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart label="Revenue waterfall" .steps=${STEPS}></lr-waterfall-chart>
    `);

    const events: LyraWaterfallStepEventDetail[] = [];
    el.addEventListener('lr-step-select', (event) => {
      events.push(event.detail);
    });

    const bars = el.shadowRoot!.querySelectorAll<SVGGElement>('[part~="bar"]');
    bars[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(events.length).to.equal(1);
    expect(events[0]?.id).to.equal('growth');
    expect(events[0]?.index).to.equal(1);
    expect(events[0]?.start).to.equal(1000);
    expect(events[0]?.end).to.equal(1350);
    expect(events[0]?.delta).to.equal(350);
    expect(events[0]?.runningTotal).to.equal(1350);
    expect(Object.isFrozen(events[0])).to.equal(true);
    expect(Object.isFrozen(events[0]?.step)).to.equal(true);
    expect(el.selectedKey).to.equal('growth');
    expect(el.selectedId).to.equal('growth');

    const selected = el.shadowRoot!.querySelector<SVGGElement>('[part~="bar-selected"]');
    expect(selected?.dataset['stepId']).to.equal('growth');
    expect(selected?.getAttribute('aria-pressed')).to.equal('true');

    const readout = el.shadowRoot!.querySelector<HTMLElement>('[part="readout"]');
    expect(readout?.textContent?.includes('Product growth')).to.equal(true);
    expect(readout?.textContent?.includes('New tier launches')).to.equal(true);
    expect(readout?.textContent?.includes('+350')).to.equal(true);

    const liveSink = document.querySelector('[data-lr-live-region="polite"]');
    expect(liveSink !== null).to.equal(true);
    expect(liveSink?.textContent?.includes('Product growth')).to.equal(true);
  });

  it('emits lr-step-hover on pointer enter/leave, ignores touch hover, and clears on Escape', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart label="Hover test" .steps=${STEPS}></lr-waterfall-chart>
    `);

    const hovers: LyraWaterfallHoverEventDetail[] = [];
    el.addEventListener('lr-step-hover', (event) => {
      hovers.push(event.detail);
    });

    const bars = el.shadowRoot!.querySelectorAll<SVGGElement>('[part~="bar"]');

    // Touch pointerenter is ignored so mobile taps do not pin sticky hover state.
    bars[1]!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }));
    await el.updateComplete;
    expect(hovers.length).to.equal(0);

    // Mouse pointerenter activates hover and updates readout.
    bars[1]!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await el.updateComplete;
    expect(hovers.length).to.equal(1);
    expect(hovers[0]?.id).to.equal('growth');
    expect(Object.isFrozen(hovers[0])).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="readout"]')?.textContent?.includes('Product growth')).to.equal(true);

    // Duplicate pointerenter on same bar does not re-emit.
    bars[1]!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    expect(hovers.length).to.equal(1);

    // Pointerleave clears hover to all-null detail.
    bars[1]!.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    await el.updateComplete;
    expect(hovers.length).to.equal(2);
    expect(hovers[1]?.id).to.equal(null);
    expect(hovers[1]?.step).to.equal(null);

    // Pointerleave on an unhovered bar is a safe no-op.
    bars[0]!.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    expect(hovers.length).to.equal(2);

    // Focusing a bar while another bar is hovered preserves hover priority.
    bars[1]!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    bars[2]!.focus();
    await el.updateComplete;
    expect(hovers[hovers.length - 1]?.id).to.equal('growth');
    bars[1]!.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
    await el.updateComplete;
    expect(hovers[hovers.length - 1]?.id).to.equal('churn');

    // Escape clears active keyboard/pointer inspection; subsequent blur is a safe no-op.
    bars[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(hovers[hovers.length - 1]?.id).to.equal(null);
    bars[2]!.blur();

    // Second Escape when nothing is inspected is a no-op.
    const countBeforeExtraEsc = hovers.length;
    bars[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(hovers.length).to.equal(countBeforeExtraEsc);

    // Focus then blur clears inspectedId cleanly.
    bars[0]!.focus();
    await el.updateComplete;
    expect(hovers[hovers.length - 1]?.id).to.equal('base');
    bars[0]!.blur();
    await el.updateComplete;
    expect(hovers[hovers.length - 1]?.id).to.equal(null);
  });

  it('supports roving tabindex keyboard navigation in LTR and mirrors horizontal arrows in RTL', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart label="Keyboard waterfall" .steps=${STEPS}></lr-waterfall-chart>
    `);

    const bars = (): NodeListOf<SVGGElement> => el.shadowRoot!.querySelectorAll('g[part~="bar"]');
    expect(bars()[0]?.getAttribute('tabindex')).to.equal('0');
    expect(bars()[1]?.getAttribute('tabindex')).to.equal('-1');

    bars()[0]!.focus();
    await el.updateComplete;

    // ArrowRight moves forward in LTR.
    bars()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === bars()[1]).to.equal(true);
    expect(bars()[1]?.getAttribute('tabindex')).to.equal('0');

    // ArrowDown also moves forward.
    bars()[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === bars()[2]).to.equal(true);

    // ArrowLeft moves backward in LTR.
    bars()[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === bars()[1]).to.equal(true);

    // End jumps to last bar; Home jumps to first bar.
    bars()[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === bars()[5]).to.equal(true);

    bars()[5]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === bars()[0]).to.equal(true);

    // Enter and Space select; repeated keydown does not double-select; modified/unknown keys are ignored.
    const selectedIds: string[] = [];
    el.addEventListener('lr-step-select', (event) => selectedIds.push(event.detail.id));

    bars()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }));
    expect(selectedIds.length).to.equal(0);

    bars()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    bars()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect(selectedIds).to.deep.equal(['base', 'base']);

    bars()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true, cancelable: true }));
    expect(el.shadowRoot!.activeElement === bars()[0]).to.equal(true);

    bars()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true }));
    expect(el.shadowRoot!.activeElement === bars()[0]).to.equal(true);

    // RTL direction swaps ArrowLeft (forward) and ArrowRight (backward) and mirrors SVG bar x order.
    el.setAttribute('dir', 'rtl');
    await el.updateComplete;

    const rtlRect0 = Number(bars()[0]?.querySelector<SVGRectElement>('.bar-fill')?.getAttribute('x'));
    const rtlRect5 = Number(bars()[5]?.querySelector<SVGRectElement>('.bar-fill')?.getAttribute('x'));
    expect(rtlRect0 > rtlRect5).to.equal(true);

    bars()[0]!.focus();
    await el.updateComplete;
    bars()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === bars()[1]).to.equal(true);

    bars()[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === bars()[0]).to.equal(true);
  });

  it('restores focus and clears hovered state when active bars are removed from steps', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart label="Focus rescue" selected-key="nonexistent" .steps=${STEPS}></lr-waterfall-chart>
    `);

    expect(el.shadowRoot!.querySelector('[part~="bar-selected"]') === null).to.equal(true);
    const bars = el.shadowRoot!.querySelectorAll<SVGGElement>('g[part~="bar"]');
    bars[5]!.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    bars[5]!.focus();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === bars[5]).to.equal(true);

    // Replace steps without 'net'; focus goes to the nearest bar left and stale hoveredId clears cleanly.
    el.steps = STEPS.slice(0, 3);
    await el.updateComplete;
    await Promise.resolve();
    await nextFrame();

    const remaining = el.shadowRoot!.querySelectorAll<SVGGElement>('g[part~="bar"]');
    expect(remaining.length).to.equal(3);
    expect(remaining[2]?.getAttribute('tabindex')).to.equal('0');
    expect(el.shadowRoot!.activeElement === remaining[2]).to.equal(true);
    el.steps = STEPS.slice(0, 2);
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelectorAll('g[part~="bar"]')[1], 'after the last bar').to.equal(true);

    // Removing a remembered focusedId when focus is outside the chart does not steal focus.
    remaining[1]!.focus();
    remaining[1]!.blur();
    el.steps = STEPS.slice(0, 1);
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('toggles accessible data table via the header button and syncs with-data-table attribute', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart label="Toggle table" .steps=${STEPS}></lr-waterfall-chart>
    `);

    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="table-toggle"]')!;
    const tableWrap = el.shadowRoot!.querySelector<HTMLElement>('[part="table-wrap"]')!;
    const table = el.shadowRoot!.querySelector<HTMLTableElement>('[part="table"]')!;

    expect(toggle.getAttribute('aria-expanded')).to.equal('false');
    expect(toggle.getAttribute('aria-controls')).to.equal(table.id);
    expect(tableWrap.classList.contains('sr-only')).to.equal(true);

    toggle.click();
    await el.updateComplete;

    expect(el.withDataTable).to.equal(true);
    expect(el.hasAttribute('with-data-table')).to.equal(true);
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
    expect(tableWrap.classList.contains('sr-only')).to.equal(false);

    // Verify table contents: Step, Delta, Running Total.
    const rows = Array.from(table.querySelectorAll('tbody tr'));
    expect(rows[0]?.querySelector('th')?.textContent?.trim()).to.equal('Base revenue');
    expect(rows[0]?.querySelectorAll('td')[0]?.textContent?.trim()).to.equal('—');
    expect(rows[0]?.querySelectorAll('td')[1]?.textContent?.trim()).to.equal('1,000');
    expect(rows[1]?.querySelectorAll('td')[0]?.textContent?.trim()).to.equal('+350');
    expect(rows[1]?.querySelectorAll('td')[1]?.textContent?.trim()).to.equal('1,350');

    toggle.click();
    await el.updateComplete;
    expect(el.withDataTable).to.equal(false);
    expect(el.hasAttribute('with-data-table')).to.equal(false);
    expect(tableWrap.classList.contains('sr-only')).to.equal(true);
  });

  it('maintains zero horizontal overflow at 320px in vertical, horizontal, and table-open layouts and responds to resize', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 320px; max-inline-size: 320px;">
        <lr-waterfall-chart
          label="320px layout test"
          with-data-table
          .steps=${[
            { id: 'a', label: 'UnbreakableSuperLongEnterpriseCategoryNameOne', value: 1200, kind: 'total' },
            { id: 'b', label: 'UnbreakableSuperLongEnterpriseCategoryNameTwo', value: -450 },
            { id: 'c', label: 'UnbreakableSuperLongEnterpriseCategoryNameThree', value: 300 },
            { id: 'd', label: 'EndingConsolidatedNetResult', value: 1050, kind: 'total' },
          ]}
        ></lr-waterfall-chart>
      </div>
    `);

    const el = container.querySelector<LyraWaterfallChart>('lr-waterfall-chart')!;
    await nextFrame();
    await nextFrame();
    await el.updateComplete;

    expect(el.scrollWidth <= el.clientWidth + 1).to.equal(true);
    const verticalViewBox = el.shadowRoot!.querySelector('svg[part="plot"]')?.getAttribute('viewBox') ?? '';
    expect(verticalViewBox.startsWith('0 0 ')).to.equal(true);

    // Switch to horizontal orientation and resize container to trigger ResizeObserver.
    el.orientation = 'horizontal';
    await el.updateComplete;
    await nextFrame();
    expect(el.scrollWidth <= el.clientWidth + 1).to.equal(true);

    container.style.inlineSize = '540px';
    container.style.maxInlineSize = '540px';
    await nextFrame();
    await nextFrame();
    await el.updateComplete;
    const resizedViewBox = el.shadowRoot!.querySelector('svg[part="plot"]')?.getAttribute('viewBox') ?? '';
    const resizedWidth = Number(resizedViewBox.split(' ')[2]);
    expect(resizedWidth > 400).to.equal(true);
  });

  it('compacts the base and header gaps together with its own width, not an ancestor container', async () => {
    const outer = await fixture<HTMLDivElement>(html`
      <div style="container-type: inline-size; inline-size: 800px">
        <lr-waterfall-chart style="inline-size: 280px; max-inline-size: none" label="Cash" .steps=${STEPS}></lr-waterfall-chart>
      </div>
    `);
    const el = outer.querySelector<LyraWaterfallChart>('lr-waterfall-chart')!;
    const gap = (part: string): string =>
      getComputedStyle(el.shadowRoot!.querySelector(`[part="${part}"]`)!).rowGap;
    const narrow = [gap('base'), gap('header')];
    outer.style.inlineSize = '280px';
    el.style.inlineSize = '800px';
    const broad = [gap('base'), gap('header')];
    expect(parseFloat(narrow[0]!)).to.be.lessThan(parseFloat(broad[0]!));
    expect(narrow[0]).to.equal(narrow[1]);
  });

  it('activates full-contrast pattern overlays and system-color fills under forced-colors: active', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart with-data-table selected-key="growth" .steps=${STEPS}></lr-waterfall-chart>
    `);
    const patternRect = el.shadowRoot!.querySelector<SVGRectElement>('.bar-pattern')!;
    const totalFill = el.shadowRoot!.querySelector<SVGRectElement>('.bar-fill-total')!;
    const selectedRow = el.shadowRoot!.querySelector<HTMLTableRowElement>('[part="table"] tbody tr[data-selected]')!;
    expect(Number(getComputedStyle(patternRect).opacity) < 0.5).to.equal(true);

    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      await nextFrame();
      expect(getComputedStyle(patternRect).opacity).to.equal('1');
      expect(getComputedStyle(totalFill).strokeWidth).to.equal('1px');
      expect(getComputedStyle(selectedRow).backgroundColor !== 'rgba(0, 0, 0, 0)').to.equal(true);
    } finally {
      await setForcedColors('none');
    }
  });

  it('stops transitions under data-lr-motion="reduce" and honors reduced motion cleanly', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart data-lr-motion="reduce" .steps=${STEPS}></lr-waterfall-chart>
    `);

    const toggle = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="table-toggle"]')!;
    const barFill = el.shadowRoot!.querySelector<SVGRectElement>('.bar-fill')!;
    const toggleStyle = getComputedStyle(toggle);
    const barStyle = getComputedStyle(barFill);

    expect(toggleStyle.transitionProperty === 'none' || toggleStyle.transitionDuration === '0s').to.equal(true);
    expect(barStyle.transitionProperty === 'none' || barStyle.transitionDuration === '0s').to.equal(true);
  });

  it('cleans up transient hover state on disconnect, ignores detached clicks, and resumes cleanly on reconnect', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-waterfall-chart label="Lifecycle" .steps=${STEPS}></lr-waterfall-chart>
      </div>
    `);
    const el = wrapper.querySelector<LyraWaterfallChart>('lr-waterfall-chart')!;
    const bar = el.shadowRoot!.querySelector<SVGGElement>('g[part~="bar"]')!;

    bar.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="readout"]')?.textContent?.includes('Base revenue')).to.equal(true);

    let detachedSelects = 0;
    el.addEventListener('lr-step-select', () => {
      detachedSelects += 1;
    });

    // Disconnect clears transient hover and stops detached clicks from emitting.
    el.remove();
    bar.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(detachedSelects).to.equal(0);

    // Reconnect renders cleanly without stale hover state.
    wrapper.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="readout"]')?.textContent?.includes('6 steps')).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('emits an empty lr-step-hover leave event when steps remove the hovered bar and re-emits when re-added', async () => {
    const el = await fixture<LyraWaterfallChart>(html`
      <lr-waterfall-chart .steps=${STEPS}></lr-waterfall-chart>
    `);
    const hoverIds: Array<string | null> = [];
    el.addEventListener('lr-step-hover', (event) => hoverIds.push(event.detail.id));

    const firstBar = el.shadowRoot!.querySelector<SVGGElement>('g[data-step-id="base"]')!;
    firstBar.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await el.updateComplete;
    expect(hoverIds).to.deep.equal(['base']);

    // Removing the hovered step must publish a cleared hover leave event.
    el.steps = STEPS.filter((step) => step.id !== 'base');
    await el.updateComplete;
    expect(hoverIds).to.deep.equal(['base', null]);

    // Re-adding the same step ID and hovering it again must emit cleanly rather than being dropped.
    el.steps = STEPS;
    await el.updateComplete;
    const restoredBar = el.shadowRoot!.querySelector<SVGGElement>('g[data-step-id="base"]')!;
    restoredBar.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
    await el.updateComplete;
    expect(hoverIds).to.deep.equal(['base', null, 'base']);
  });
});

describe('<lr-waterfall-chart> readout wording', () => {
  for (const [pattern, running] of [
    ['{value} ({label})', '1,350 (Running total)'],
    ['{label} – {value} USD', 'Running total – 1,350 USD'],
    ['{label}', 'Running total'],
  ] as const) it(`follows the word order of "${pattern}"`, async () => {
    const el = await fixture<LyraWaterfallChart>(html`<lr-waterfall-chart label="Revenue" .steps=${STEPS} selected-key="growth"
      .strings=${{ chartValueLabel: pattern, waterfallColumnRunningTotal: 'Running total' }}></lr-waterfall-chart>`);
    await el.updateComplete;
    const text = el.shadowRoot!.querySelector('[part="readout"]')!.textContent!.replace(/\s+/g, ' ');
    expect(text).to.contain(running);
    expect(text.includes('1,350'), 'the value appears only where the pattern asks for it').to.equal(pattern.includes('{value}'));
  });
});
