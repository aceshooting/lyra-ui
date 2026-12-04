import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-number-input.js';
import '../../../translations/fr/shared.js';
import '../../../translations/fr/forms.js';
import type { LyraNumberInput } from './number-input.class.js';

function nativeOf(el: LyraNumberInput): HTMLInputElement {
  return el.shadowRoot!.querySelector<HTMLInputElement>('input')!;
}

async function typeInto(el: LyraNumberInput, text: string): Promise<void> {
  await focusByKeyboard(nativeOf(el));
  nativeOf(el).select();
  await sendKeys({ type: text });
  await el.updateComplete;
}

async function commit(el: LyraNumberInput): Promise<void> {
  const changed = oneEvent(el, 'change');
  nativeOf(el).blur();
  nativeOf(el).dispatchEvent(new Event('change', { bubbles: true }));
  await changed;
  await el.updateComplete;
}

describe('lr-number-input decimal-separator="any"', () => {
  it('defaults to locale-strict parsing, with no attribute reflected', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="fr" localized label="Montant" step="any"></lr-number-input>`);
    expect(el.decimalSeparator).to.equal('locale');
    expect(el.hasAttribute('decimal-separator')).to.equal(false);
    await typeInto(el, '12.34');
    expect(el.validity.badInput).to.equal(true);
    expect(el.value).to.equal('');
  });

  it('keeps the native number field when unset and not localized', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input label="Amount"></lr-number-input>`);
    expect(nativeOf(el).type).to.equal('number');
  });

  for (const locale of ['en', 'fr'] as const) {
    it(`reads either a comma or a period as the decimal separator in ${locale}`, async () => {
      const form = await fixture<HTMLFormElement>(html`
        <form lang=${locale}><lr-number-input decimal-separator="any" name="amount" label="Amount" step="any"></lr-number-input></form>
      `);
      const el = form.querySelector<LyraNumberInput>('lr-number-input')!;
      expect(el.decimalSeparator).to.equal('any');
      expect(nativeOf(el).type).to.equal('text');
      expect(nativeOf(el).getAttribute('role')).to.equal('spinbutton');
      await typeInto(el, '12.34');
      expect(el.value).to.equal('12.34');
      expect(el.valueAsNumber).to.equal(12.34);
      expect(el.validity.valid).to.equal(true);
      await typeInto(el, '12,34');
      expect(el.value).to.equal('12.34');
      expect(new FormData(form).get('amount')).to.equal('12.34');
      expect(el.validity.valid).to.equal(true);
      await commit(el);
      expect(nativeOf(el).value, 'committed display').to.equal(locale === 'fr' ? '12,34' : '12.34');
    });
  }

  it('reports badInput for mixed, repeated and grouping separators, in the effective locale language', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="fr" decimal-separator="any" label="Montant" step="any"></lr-number-input>`);
    for (const text of ['1.234,5', '1,234.5', '1,2,3', '1..2', '1 234', '12a']) {
      await typeInto(el, text);
      expect(el.validity.badInput, text).to.equal(true);
      expect(el.value, text).to.equal('');
      expect(nativeOf(el).value, 'typed text kept').to.equal(text);
    }
    expect(el.validationMessage).to.equal('La valeur n’est pas valide.');
    await typeInto(el, '1234,5');
    expect(el.validity.valid).to.equal(true);
    expect(el.value).to.equal('1234.5');
  });

  it('displays assigned values ungrouped with the locale decimal symbol', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="fr" decimal-separator="any" label="Montant" value="1234567.5" step="any"></lr-number-input>`);
    expect(nativeOf(el).value).to.equal('1234567,5');
    el.lang = 'en';
    await el.updateComplete;
    expect(nativeOf(el).value).to.equal('1234567.5');
  });

  it('keeps range, step and required validity on the canonical value', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="fr" decimal-separator="any" label="Montant" min="0" max="100" step="0.5" required></lr-number-input>`);
    expect(el.validity.valueMissing).to.equal(true);
    await typeInto(el, '150,5');
    expect(el.validity.rangeOverflow).to.equal(true);
    await typeInto(el, '10.25');
    expect(el.validity.stepMismatch).to.equal(true);
    await typeInto(el, '10,5');
    expect(el.validity.valid).to.equal(true);
    expect(el.value).to.equal('10.5');
  });

  it('steps with ArrowUp from a comma entry', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input lang="en" decimal-separator="any" label="Amount" step="0.5"></lr-number-input>`);
    await typeInto(el, '1,5');
    await sendKeys({ press: 'ArrowUp' });
    await el.updateComplete;
    expect(el.value).to.equal('2');
  });

  it('normalizes an unsupported value to locale-strict parsing', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input decimal-separator="both" label="Amount"></lr-number-input>`);
    expect(el.decimalSeparator).to.equal('locale');
    expect(nativeOf(el).type).to.equal('number');
  });

  it('returns to the native number field when switched back to locale', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input decimal-separator="any" label="Amount" value="1.5" step="any"></lr-number-input>`);
    el.decimalSeparator = 'locale';
    await el.updateComplete;
    expect(nativeOf(el).type).to.equal('number');
    expect(nativeOf(el).hasAttribute('role')).to.equal(false);
    expect(el.value).to.equal('1.5');
  });
});
