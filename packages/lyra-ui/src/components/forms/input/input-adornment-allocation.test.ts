import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-input.js';
import '../../lr-button.js';
import type { LyraInput } from './input.class.js';

describe('lr-input', () => {

  describe('adornments and clearable input', () => {
    it('renders start/end adornment slots inside the input wrapper', async () => {
      const el = (await fixture(html`
        <lr-input aria-label="Search"><span slot="start">⌕</span><kbd slot="end">⌘K</kbd></lr-input>
      `)) as LyraInput;
      const start = el.shadowRoot!.querySelector('[part="start"]') as HTMLElement;
      const end = el.shadowRoot!.querySelector('[part="end"]') as HTMLElement;
      expect(start.hidden).to.be.false;
      expect(end.hidden).to.be.false;
      expect(start.querySelector('slot')!.assignedElements()).to.have.length(1);
      expect(end.querySelector('slot')!.assignedElements()).to.have.length(1);
    });

    it('clears text/search values with native and typed events, then restores input focus', async () => {
      for (const type of ['text', 'search'] as const) {
        const el = (await fixture(html`
          <lr-input type=${type} clearable value="query" aria-label="Search"></lr-input>
        `)) as LyraInput;
        const native = el.shadowRoot!.querySelector('input') as HTMLInputElement;
        const button = el.shadowRoot!.querySelector('[part="clear-button"]') as HTMLButtonElement;
        expect(el.clearable, type).to.be.true;
        expect(button.getAttribute('aria-label'), type).to.equal('Clear');
        const seen: string[] = [];
        for (const name of ['input', 'lr-input', 'change', 'lr-change', 'lr-clear']) {
          el.addEventListener(name, () => seen.push(name));
        }
        button.click();
        await el.updateComplete;
        expect(el.value, type).to.equal('');
        expect(native.value, type).to.equal('');
        expect(seen, type).to.deep.equal(['input', 'lr-input', 'change', 'lr-change', 'lr-clear']);
        expect(el.shadowRoot!.activeElement?.id, type).to.equal('input');
        expect((el.shadowRoot!.querySelector('[part="clear-button"]')) == null, type).to.be.true;
      }
    });

    it('keeps clear disabled for disabled/read-only inputs and limits it to text/search types', async () => {
      const disabled = (await fixture(html`
        <lr-input clearable disabled value="query"></lr-input>
      `)) as LyraInput;
      expect((disabled.shadowRoot!.querySelector('[part="clear-button"]') as HTMLButtonElement).disabled).to.be.true;

      const readonly = (await fixture(html`
        <lr-input clearable readonly value="query"></lr-input>
      `)) as LyraInput;
      expect(readonly.readonly).to.be.true;
      expect((readonly.shadowRoot!.querySelector('input') as HTMLInputElement).readOnly).to.be.true;
      expect((readonly.shadowRoot!.querySelector('[part="clear-button"]') as HTMLButtonElement).disabled).to.be.true;

      const email = (await fixture(html`
        <lr-input type="email" clearable value="user@example.com"></lr-input>
      `)) as LyraInput;
      expect((email.shadowRoot!.querySelector('[part="clear-button"]')) == null).to.be.true;
    });

    it('onClear() guard: no-ops when disabled, read-only, or the value is already empty', async () => {
      const el = (await fixture(html`<lr-input clearable value="query"></lr-input>`)) as LyraInput;
      const handlers = el as unknown as { onClear: () => void };
      let clearCount = 0;
      el.addEventListener('lr-clear', () => { clearCount += 1; });

      el.disabled = true;
      handlers.onClear();
      expect(el.value).to.equal('query');
      el.disabled = false;

      el.readonly = true;
      handlers.onClear();
      expect(el.value).to.equal('query');
      el.readonly = false;

      el.value = '';
      handlers.onClear();
      expect(clearCount).to.equal(0);
    });

    it('is accessible with populated adornments and a clear action', async () => {
      const el = await fixture(html`
        <lr-input clearable value="query" aria-label="Search">
          <span slot="start" aria-hidden="true">⌕</span>
          <span slot="end" aria-hidden="true">⌘K</span>
        </lr-input>
      `);
      expect(el.shadowRoot!.querySelector('[part="clear-button"]')).to.exist;
      await expect(el).to.be.accessible();
    });
  });

  it('contains long RTL action/adornment content in an exact 320px allocation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 320px; max-inline-size: 320px">
        <lr-input
          clearable
          value="content"
          label="InternationalizedUnbrokenFieldLabelThatMustRemainInsideTheAllocation"
          hint="Supporting copy wraps within the same narrow allocation."
        >
          <span slot="start">VeryLongLeadingAdornment</span>
          <span slot="end">VeryLongTrailingAdornment</span>
        </lr-input>
      </div>
    `);
    const el = wrapper.querySelector('lr-input') as LyraInput;
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
    expect(el.getBoundingClientRect().width).to.be.at.most(wrapper.getBoundingClientRect().width);
  });

  describe('adornment allocation in a constrained row', () => {
    const part = (el: LyraInput, name: string) =>
      el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;
    const inlinePadding = (node: Element) => {
      const style = getComputedStyle(node);
      return parseFloat(style.paddingInlineStart) + parseFloat(style.paddingInlineEnd);
    };
    // Rendered width of `text` in the native field's own font, measured on a light-DOM probe: the
    // field's scroll metrics alone cannot tell a fitting value from one scrolled out of view in
    // every engine.
    const textWidth = (reference: Element, text: string) => {
      const style = getComputedStyle(reference);
      const probe = document.createElement('span');
      probe.textContent = text;
      probe.style.cssText = 'position: absolute; visibility: hidden; white-space: pre';
      for (const property of ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing'] as const) {
        probe.style[property] = style[property];
      }
      document.body.append(probe);
      try {
        return probe.getBoundingClientRect().width;
      } finally {
        probe.remove();
      }
    };

    it('keeps a short end unit whole beside a narrow number value, mirrored under RTL', async () => {
      for (const direction of ['ltr', 'rtl'] as const) {
        const wrapper = await fixture<HTMLDivElement>(html`
          <div dir=${direction} style="inline-size: 210px">
            <lr-input type="number" value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
          </div>
        `);
        const el = wrapper.querySelector('lr-input') as LyraInput;
        await el.updateComplete;
        const unit = el.querySelector('span')!;
        const end = part(el, 'end');
        const native = part(el, 'input');
        const row = part(el, 'input-wrapper');
        expect(unit.scrollWidth, `${direction}: the unit text is clipped`).to.be.at.most(unit.clientWidth);
        expect(end.scrollWidth, `${direction}: the end part clips its unit`).to.be.at.most(end.clientWidth);
        expect(
          native.clientWidth - inlinePadding(native),
          `${direction}: the entered value no longer fits its field`,
        ).to.be.at.least(textWidth(native, '1650'));
        expect(row.scrollWidth, `${direction}: the row overflows`).to.be.at.most(row.clientWidth);
        const endBox = end.getBoundingClientRect();
        const inputBox = native.getBoundingClientRect();
        if (direction === 'ltr') {
          expect(endBox.left, 'ltr: the unit trails the value').to.be.at.least(inputBox.right - 0.5);
        } else {
          expect(endBox.right, 'rtl: the unit trails the value on the left').to.be.at.most(inputBox.left + 0.5);
        }
      }
    });

    it('keeps a short start adornment whole too', async () => {
      const el = await fixture<LyraInput>(html`
        <lr-input style="inline-size: 160px" clearable value="1650" aria-label="Price">
          <span slot="start">EUR</span>
        </lr-input>
      `);
      const prefix = el.querySelector('span')!;
      const native = part(el, 'input');
      expect(prefix.scrollWidth, 'the prefix text is clipped').to.be.at.most(prefix.clientWidth);
      expect(native.clientWidth - inlinePadding(native), 'the value no longer fits').to.be.at.least(
        textWidth(native, '1650'),
      );
    });

    it('still caps a genuinely long adornment at half the row and ellipsizes it', async () => {
      const el = await fixture<LyraInput>(html`
        <lr-input style="inline-size: 210px" value="1650" aria-label="Energy">
          <span slot="end">kilowatt-hours per billing period</span>
        </lr-input>
      `);
      const unit = el.querySelector('span')!;
      const end = part(el, 'end');
      const row = part(el, 'input-wrapper');
      expect(getComputedStyle(unit).textOverflow).to.equal('ellipsis');
      expect(unit.scrollWidth, 'the long adornment is not truncated').to.be.greaterThan(unit.clientWidth);
      expect(end.getBoundingClientRect().width).to.be.at.most((row.clientWidth - inlinePadding(row)) / 2 + 0.5);
      expect(row.scrollWidth).to.be.at.most(row.clientWidth);
    });

    it('keeps a four-character value floor between two long adornments', async () => {
      const el = await fixture<LyraInput>(html`
        <lr-input style="inline-size: 210px" value="1650" aria-label="Energy">
          <span slot="start">VeryLongLeadingAdornment</span>
          <span slot="end">VeryLongTrailingAdornment</span>
        </lr-input>
      `);
      const native = part(el, 'input');
      const row = part(el, 'input-wrapper');
      expect(native.getBoundingClientRect().width, 'the value field collapsed').to.be.at.least(
        textWidth(native, '0000') - 0.5,
      );
      for (const slot of ['start', 'end'] as const) {
        const adornment = el.querySelector<HTMLElement>(`[slot="${slot}"]`)!;
        expect(adornment.scrollWidth, `${slot} is not truncated`).to.be.greaterThan(adornment.clientWidth);
      }
      expect(row.scrollWidth).to.be.at.most(row.clientWidth);
    });

    it('never overflows a row narrower than the value floor', async () => {
      for (const width of [40, 90]) {
        const el = await fixture<LyraInput>(html`
          <lr-input style=${`inline-size: ${width}px`} value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
        `);
        const row = part(el, 'input-wrapper');
        expect(row.scrollWidth, `${width}px`).to.be.at.most(row.clientWidth);
        expect(el.getBoundingClientRect().width, `${width}px`).to.be.closeTo(width, 0.5);
      }
    });

    it('lets the field of a row without adornments yield to its fixed actions', async () => {
      // The value floor only protects the field against adornments. Without one the field is the
      // only item that can shrink, so a narrow row must still fit its clear and password buttons.
      for (const direction of ['ltr', 'rtl'] as const) {
        const wrapper = await fixture<HTMLDivElement>(html`
          <div dir=${direction}>
            <lr-input style="inline-size: 80px" clearable value="1650" aria-label="Code"></lr-input>
            <lr-input style="inline-size: 80px" type="password" password-toggle value="secret" aria-label="Secret"></lr-input>
          </div>
        `);
        for (const [host, action] of [
          [wrapper.querySelector<LyraInput>('[clearable]')!, 'clear-button'],
          [wrapper.querySelector<LyraInput>('[password-toggle]')!, 'password-toggle'],
        ] as const) {
          await host.updateComplete;
          const row = part(host, 'input-wrapper');
          const button = part(host, action);
          const rowBox = row.getBoundingClientRect();
          const buttonBox = button.getBoundingClientRect();
          expect(row.scrollWidth, `${direction} ${action}: the row overflows`).to.be.at.most(row.clientWidth);
          expect(buttonBox.left, `${direction} ${action}: the action leaves the row`).to.be.at.least(rowBox.left - 0.5);
          expect(buttonBox.right, `${direction} ${action}: the action leaves the row`).to.be.at.most(rowBox.right + 0.5);
        }
      }
    });

    it('keeps its intrinsic width in a shrink-to-fit container', async () => {
      // The row's small flex basis only governs how a constrained row is shared out: an inline
      // block, an auto grid track and a flex item still size the field to its native intrinsic
      // width, exactly as an explicit auto basis does.
      const wrapper = await fixture<HTMLDivElement>(html`
        <div>
          <style>
            .auto-basis::part(input) {
              flex-basis: auto;
            }
          </style>
          <div style="display: inline-block">
            <lr-input value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
          </div>
          <div style="display: inline-block">
            <lr-input class="auto-basis" value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
          </div>
          <div style="display: grid; grid-template-columns: auto 1fr">
            <lr-input value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
            <span></span>
          </div>
          <div style="display: flex">
            <lr-input value="1650" aria-label="Energy"><span slot="end">kWh</span></lr-input>
          </div>
        </div>
      `);
      const hosts = [...wrapper.querySelectorAll<LyraInput>('lr-input')];
      expect(hosts.length).to.equal(4);
      const [inlineBlock, reference, gridItem, flexItem] = hosts as [LyraInput, LyraInput, LyraInput, LyraInput];
      const expected = reference.getBoundingClientRect().width;
      for (const [label, host] of [['inline-block', inlineBlock], ['grid auto track', gridItem], ['flex item', flexItem]] as const) {
        expect(host.getBoundingClientRect().width, label).to.be.closeTo(expected, 1);
        const unit = host.querySelector('span')!;
        expect(unit.scrollWidth, `${label}: the unit text is clipped`).to.be.at.most(unit.clientWidth);
      }
    });
  });});
