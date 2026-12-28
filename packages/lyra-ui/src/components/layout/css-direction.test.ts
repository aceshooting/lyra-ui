import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { press, tabButtons } from '../../../test/tab-group-fixtures.js';
import { keydown } from '../../../test/split-panel-fixtures.js';
import '../lr-scroller.js';
import '../lr-split-panel.js';
import '../lr-stepper.js';
import '../lr-tab-group.js';
import '../lr-tab-panel.js';
import '../lr-tab.js';
import type { LyraScroller } from '../lr-scroller.js';
import type { LyraSplitPanel } from '../lr-split-panel.js';
import type { LyraStepper } from '../lr-stepper.js';
import type { LyraTabGroup } from '../lr-tab-group.js';

// The CSS direction property decides the layout, so keys and scrolling follow it, not only `dir`.
for (const [attribute, css] of [['rtl', 'ltr'], ['ltr', 'rtl']] as const) {
  describe(`dir="${attribute}" with direction: ${css}`, () => {
    const forward = css === 'rtl' ? 'ArrowLeft' : 'ArrowRight';

    it('scrolls lr-scroller towards its end', async () => {
      const wrapper = await fixture<HTMLElement>(html`<div dir=${attribute}><lr-scroller controls style="inline-size:120px;direction:${css}">
        <div style="inline-size:600px">Long content</div>
      </lr-scroller></div>`);
      const el = wrapper.querySelector<LyraScroller>('lr-scroller')!;
      await el.updateComplete;
      const next = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="next"]')!;
      const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
      await waitUntil(() => !next.disabled, 'measured');
      next.click();
      await waitUntil(() => Math.sign(viewport.scrollLeft) === (css === 'rtl' ? -1 : 1), 'next scrolled away from the end');
    });

    it('moves the divider of lr-split-panel with the key', async () => {
      const wrapper = await fixture<HTMLElement>(html`<div dir=${attribute}>
        <lr-split-panel style="inline-size:400px;block-size:100px;direction:${css}"></lr-split-panel></div>`);
      const el = wrapper.querySelector<LyraSplitPanel>('lr-split-panel')!;
      await el.updateComplete;
      const before = el.position;
      keydown(el, forward);
      await el.updateComplete;
      expect(el.position).to.be.greaterThan(before);
    });

    it('focuses the next step of lr-stepper', async () => {
      const wrapper = await fixture<HTMLElement>(html`<div dir=${attribute}><lr-stepper clickable label="Steps" style="direction:${css}"
        .steps=${[{ stepId: 'a', label: 'A', state: 'current' as const }, { stepId: 'b', label: 'B', state: 'pending' as const }]}></lr-stepper></div>`);
      const el = wrapper.querySelector<LyraStepper>('lr-stepper')!;
      await el.updateComplete;
      const buttons = [...el.shadowRoot!.querySelectorAll<HTMLElement>('button')];
      buttons[0]!.focus();
      press(buttons[0]!, forward);
      await el.updateComplete;
      await aTimeout(0);
      expect(buttons.indexOf(el.shadowRoot!.activeElement as HTMLElement)).to.equal(1);
    });

    it('selects the next tab of lr-tab-group', async () => {
      const wrapper = await fixture<HTMLElement>(html`<div dir=${attribute}><lr-tab-group style="direction:${css}">
        <lr-tab panel="a">A</lr-tab><lr-tab panel="b">B</lr-tab><lr-tab panel="c">C</lr-tab>
        <lr-tab-panel name="a">A</lr-tab-panel><lr-tab-panel name="b">B</lr-tab-panel><lr-tab-panel name="c">C</lr-tab-panel>
      </lr-tab-group></div>`);
      const el = wrapper.querySelector<LyraTabGroup>('lr-tab-group')!;
      await el.updateComplete;
      press(tabButtons(el)[0]!, forward);
      await el.updateComplete;
      expect(el.active).to.equal('b');
    });
  });
}
