import { getLyraLocale, setLyraLocale } from '../internal/localization-runtime.js';
import '../translations/fr/forms.js';
import '../translations/fr/shared.js';
import { setFlagUrlResolver } from '../components/media/flag/flag.class.js';
import { fixtureCleanup, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { nothing } from 'lit';
import { LyraElement } from '../internal/lyra-element.js';
import '../components/lr-combobox.js';
import '../components/lr-select.js';
import '../components/lr-locale-picker.js';
import '../components/lr-model-select.js';
import '../components/lr-voice-picker.js';
import '../components/lr-switch.js';
import '../components/lr-confirm-bar.js';
import '../components/lr-tool-approval-dialog.js';
import '../components/lr-stepper.js';
import '../components/lr-swatch-picker.js';
import '../components/lr-currency-picker.js';
import '../components/lr-popover.js';
import '../components/lr-button.js';
import type { LyraSwatchPicker } from '../components/lr-swatch-picker.js';
import type { LyraCurrencyPicker } from '../components/lr-currency-picker.js';
import type { LyraPopover } from '../components/overlays/overlay/popover.class.js';
import type { LyraCombobox } from '../components/lr-combobox.js';
import type { LyraSelect } from '../components/lr-select.js';
import type { LyraLocalePicker } from '../components/lr-locale-picker.js';
import type { LyraModelSelect } from '../components/lr-model-select.js';
import type { LyraVoicePicker } from '../components/lr-voice-picker.js';
import type { LyraSwitch } from '../components/lr-switch.js';
import type { LyraConfirmBar } from '../components/lr-confirm-bar.js';
import type { LyraToolApprovalDialog } from '../components/lr-tool-approval-dialog.js';
import type { LyraStepper } from '../components/lr-stepper.js';
import {
  activateStep,
  chooseCurrency,
  chooseOption,
  chooseSwatch,
  closePopover,
  openPopover,
  submitConfirmDecision,
  toggleSwitch,
} from './interaction-drivers.js';

const TEST_FLAG_SRC = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 2"%3E%3Cpath fill="%23005" d="M0 0h3v2H0z"/%3E%3Cpath fill="white" d="M1 0h1v2H1zM0 .5h3v1H0z"/%3E%3C/svg%3E';
before(() => setFlagUrlResolver(async () => TEST_FLAG_SRC));
after(() => {
  fixtureCleanup();
  setFlagUrlResolver(null);
});

let previousLocale: string;
beforeEach(() => { previousLocale = getLyraLocale(); });
afterEach(() => {
  fixtureCleanup();
  setLyraLocale(previousLocale);
});

const comboboxFixture = () => html`
  <lr-combobox>
    <lr-option value="a">Apple</lr-option>
    <lr-option value="b">Banana</lr-option>
    <lr-option value="c">Cherry</lr-option>
  </lr-combobox>
`;

const stepperSteps = () => [
  { stepId: 'basics', label: 'Basics', state: 'completed' as const },
  { stepId: 'inputs', label: 'Inputs', state: 'current' as const },
  { stepId: 'review', label: 'Review', state: 'pending' as const, disabled: true },
];

describe('chooseOption', () => {
  it("opens the listbox and clicks the real option row, firing the component's own change event (lr-combobox)", async () => {
    const el = (await fixture(comboboxFixture())) as LyraCombobox;
    const changed = oneEvent(el, 'lr-change');

    await chooseOption(el, 'b');

    // Single-select closes the listbox on pick (the component's own real behavior) -- the driver
    // only asserts it opened long enough to click the option, not that it stays open afterward.
    const detail = (await changed).detail as { value: unknown };
    expect(detail.value).to.equal('b');
    expect(el.value).to.equal('b');
  });

  it("opens the listbox and clicks the real option row, firing lr-change (lr-select, the same [part=\"option\"]/data-value pattern)", async () => {
    const el = (await fixture(html`
      <lr-select>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="b">Banana</lr-option>
      </lr-select>
    `)) as LyraSelect;
    const changed = oneEvent(el, 'lr-change');

    await chooseOption(el, 'b');

    expect((await changed).detail).to.deep.equal({ value: 'b', previousValue: '', data: [undefined] });
    expect(el.value).to.equal('b');
  });

  it('opens the listbox and clicks the real option row, firing lr-change (lr-model-select)', async () => {
    const el = (await fixture(
      html`<lr-model-select .catalog=${['llama3.1', 'mistral']}></lr-model-select>`,
    )) as LyraModelSelect;

    await chooseOption(el, 'mistral');

    expect(el.value).to.equal('mistral');
  });

  it('opens the popup and clicks the real option row, firing lr-change (lr-locale-picker)', async () => {
    const el = (await fixture(
      html`<lr-locale-picker .locales=${['fr', 'de']}></lr-locale-picker>`,
    )) as LyraLocalePicker;
    const changed = oneEvent(el, 'lr-change');

    await chooseOption(el, 'fr');

    const detail = (await changed).detail as { value: unknown };
    expect(detail.value).to.equal('fr');
    expect(el.value).to.equal('fr');
  });

  it(
    'opens the popup and clicks the real option row, firing lr-change (lr-voice-picker, the ' +
      'same [part="option"]/data-value pattern via the shared CatalogPickerController)',
    async () => {
      const el = (await fixture(
        html`<lr-voice-picker .catalog=${['alloy', 'verse']}></lr-voice-picker>`,
      )) as LyraVoicePicker;
      const changed = oneEvent(el, 'lr-change');

      await chooseOption(el, 'verse');

      const detail = (await changed).detail as { value: unknown };
      expect(detail.value).to.equal('verse');
      expect(el.value).to.equal('verse');
    },
  );

  it('throws rather than silently no-op when no rendered option carries the requested value', async () => {
    const el = (await fixture(comboboxFixture())) as LyraCombobox;
    let error: unknown;
    try {
      await chooseOption(el, 'does-not-exist');
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
    expect((error as Error).message).to.contain('does-not-exist');
  });

  it('throws rather than silently no-op on a disabled combobox', async () => {
    const el = (await fixture(html`<lr-combobox disabled><lr-option value="a">Apple</lr-option></lr-combobox>`)) as LyraCombobox;
    let error: unknown;
    try {
      await chooseOption(el, 'a');
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
    expect(el.open).to.be.false;
  });

  it('matches a value containing selector-special characters (no CSS-selector injection)', async () => {
    const el = (await fixture(html`
      <lr-combobox>
        <lr-option value='has"quote'>Quoted</lr-option>
        <lr-option value="plain">Plain</lr-option>
      </lr-combobox>
    `)) as LyraCombobox;

    await chooseOption(el, 'has"quote');

    expect(el.value).to.equal('has"quote');
  });

  it('rejects disconnected, read-only, vetoed, and aria-disabled targets without hanging', async () => {
    const detached = document.createElement('lr-combobox') as LyraCombobox;
    let error: unknown;
    try { await chooseOption(detached, 'a'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('must be mounted');

    const readonlyBox = (await fixture(html`
      <lr-combobox readonly><lr-option value="a">Apple</lr-option></lr-combobox>
    `)) as LyraCombobox;
    error = undefined;
    try { await chooseOption(readonlyBox, 'a'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('read-only');

    const vetoed = (await fixture(html`
      <lr-select><lr-option value="a">Apple</lr-option></lr-select>
    `)) as LyraSelect;
    vetoed.addEventListener('lr-show', (event) => event.preventDefault());
    error = undefined;
    try { await chooseOption(vetoed, 'a'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('did not open');
    expect(vetoed.value).to.equal('');

    const withDisabledOption = (await fixture(html`
      <lr-select>
        <lr-option value="a">Apple</lr-option>
        <lr-option value="locked" disabled>Locked</lr-option>
      </lr-select>
    `)) as LyraSelect;
    error = undefined;
    try { await chooseOption(withDisabledOption, 'locked'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('is disabled');
    expect(withDisabledOption.value).to.equal('');
  });
});

describe('submitConfirmDecision', () => {
  it("clicks the real approve button, firing the component's cancelable lr-approve-request and settling decision", async () => {
    const el = (await fixture(html`<lr-confirm-bar .args=${{ x: 1 }}></lr-confirm-bar>`)) as LyraConfirmBar;
    const approved = oneEvent(el, 'lr-approve-request');

    await submitConfirmDecision(el, 'approved');

    const event = await approved;
    expect(event.cancelable).to.equal(true);
    const detail = event.detail as { args: unknown; waitUntil: unknown };
    expect(detail.args).to.deep.equal({ x: 1 });
    expect(detail.waitUntil).to.be.a('function');
    expect(el.decision).to.equal('approved');
  });

  it("clicks the real deny button, firing the component's cancelable lr-deny-request and settling decision", async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    const denied = oneEvent(el, 'lr-deny-request');

    await submitConfirmDecision(el, 'denied');

    const event = await denied;
    expect(event.cancelable).to.equal(true);
    expect(Object.keys(event.detail as object)).to.deep.equal(['waitUntil']);
    expect(el.decision).to.equal('denied');
  });

  it('keeps the confirm bar pending when its approval request is vetoed', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    el.addEventListener('lr-approve-request', (event) => event.preventDefault(), { once: true });

    await submitConfirmDecision(el, 'approved');

    expect(el.decision).to.equal(null);
    expect(el.pendingAction).to.equal('approve');
  });

  it('throws rather than silently no-op once the bar is already decided', async () => {
    const el = (await fixture(html`<lr-confirm-bar></lr-confirm-bar>`)) as LyraConfirmBar;
    await submitConfirmDecision(el, 'approved');

    let error: unknown;
    try {
      await submitConfirmDecision(el, 'denied');
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
    expect(el.decision).to.equal('approved');
  });

  it('throws rather than silently no-op on a disabled confirm bar', async () => {
    const el = (await fixture(html`<lr-confirm-bar disabled></lr-confirm-bar>`)) as LyraConfirmBar;
    let error: unknown;
    try {
      await submitConfirmDecision(el, 'approved');
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
    expect(el.decision).to.equal(null);
  });

  it('clicks the real approve button on lr-tool-approval-dialog and fires its cancelable lr-approve-request', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="web_search"></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    const approved = oneEvent(el, 'lr-approve-request');

    await submitConfirmDecision(el, 'approved');

    const event = await approved;
    expect(event.cancelable).to.equal(true);
    const detail = event.detail as { args: unknown };
    expect(detail.args).to.deep.equal({});
  });

  it('keeps the approval dialog open when its approval request is vetoed', async () => {
    const el = (await fixture(
      html`<lr-tool-approval-dialog open tool-name="web_search"></lr-tool-approval-dialog>`,
    )) as LyraToolApprovalDialog;
    el.addEventListener('lr-approve-request', (event) => event.preventDefault(), { once: true });

    await submitConfirmDecision(el, 'approved');

    expect(el.open).to.equal(true);
    expect(el.pendingAction).to.equal('approve');
  });
});

describe('toggleSwitch', () => {
  it("calls the component's own click() activation path, firing input/lr-input/change/lr-change and flipping checked", async () => {
    const el = (await fixture(html`<lr-switch>Label</lr-switch>`)) as LyraSwitch;
    const seen: string[] = [];
    for (const type of ['input', 'lr-input', 'change', 'lr-change']) {
      el.addEventListener(type, () => seen.push(type));
    }

    await toggleSwitch(el);

    expect(el.checked).to.be.true;
    expect(seen).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
  });

  it('throws rather than silently no-op on a disabled switch, and leaves checked untouched', async () => {
    const el = (await fixture(html`<lr-switch disabled>Label</lr-switch>`)) as LyraSwitch;
    let error: unknown;
    try {
      await toggleSwitch(el);
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
    expect(el.checked).to.be.false;
  });

  it('rejects a never-mounted switch without hanging', async () => {
    const el = document.createElement('lr-switch') as LyraSwitch;
    let error: unknown;
    try {
      await toggleSwitch(el);
    } catch (caught) {
      error = caught;
    }
    expect(String(error)).to.include('must be mounted');
  });
});

describe('activateStep', () => {
  it('reports an unrendered step before mount and activates it after the first render', async () => {
    const el = document.createElement('lr-stepper') as LyraStepper;
    el.steps = stepperSteps();
    let selections = 0;
    el.addEventListener('lr-step-select', () => { selections++; });
    let error: unknown;
    try { await activateStep(el, 'inputs'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('is not currently rendered');
    expect(selections).to.equal(0);
    await fixture(el);
    await activateStep(el, 'inputs');
    expect(selections).to.equal(1);
  });

  it('clicks the real step button by index, firing lr-step-select with the correct detail', async () => {
    const el = (await fixture(html`<lr-stepper .steps=${stepperSteps()}></lr-stepper>`)) as LyraStepper;
    const selected = oneEvent(el, 'lr-step-select');

    await activateStep(el, 0);

    expect((await selected).detail).to.deep.equal({ stepId: 'basics', index: 0 });
  });

  it('resolves a stepId to its index and clicks the matching step button', async () => {
    const el = (await fixture(html`<lr-stepper .steps=${stepperSteps()}></lr-stepper>`)) as LyraStepper;
    const selected = oneEvent(el, 'lr-step-select');

    await activateStep(el, 'inputs');

    expect((await selected).detail).to.deep.equal({ stepId: 'inputs', index: 1 });
  });

  it('throws rather than silently no-op on a disabled step', async () => {
    const el = (await fixture(html`<lr-stepper .steps=${stepperSteps()}></lr-stepper>`)) as LyraStepper;
    let error: unknown;
    try {
      await activateStep(el, 'review');
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
  });

  it('throws rather than silently no-op while the stepper is read-only', async () => {
    const el = (await fixture(html`<lr-stepper readonly .steps=${stepperSteps()}></lr-stepper>`)) as LyraStepper;
    let error: unknown;
    try {
      await activateStep(el, 0);
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
  });

  it('throws rather than silently no-op for a target that does not resolve to any step', async () => {
    const el = (await fixture(html`<lr-stepper .steps=${stepperSteps()}></lr-stepper>`)) as LyraStepper;
    let error: unknown;
    try {
      await activateStep(el, 'not-a-real-step');
    } catch (caught) {
      error = caught;
    }
    expect(error).to.be.instanceOf(Error);
  });
});

const swatchItems = [
  { value: 'emerald', color: '#10b981', label: 'Emerald' },
  { value: 'ruby', color: '#e11d48', label: 'Ruby' },
  { value: 'topaz', color: '#f59e0b', label: 'Topaz', disabled: true },
];

/** Records host events in dispatch order; the listener is attached before the driver runs. */
function recordEvents(target: EventTarget, types: readonly string[]): string[] {
  const seen: string[] = [];
  for (const type of types) target.addEventListener(type, () => seen.push(type));
  return seen;
}

describe('chooseSwatch', () => {
  it('clicks the real swatch radio: lr-change then lr-activate have fired when it resolves', async () => {
    const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Accent" value="emerald" .items=${swatchItems}></lr-swatch-picker>`);
    const seen = recordEvents(el, ['lr-change', 'lr-activate']);
    const changed = oneEvent(el, 'lr-change');
    await chooseSwatch(el, 'ruby');
    expect((await changed).detail).to.deep.equal({ value: 'ruby', previousValue: 'emerald' });
    expect(seen).to.deep.equal(['lr-change', 'lr-activate']);
    expect(el.value).to.equal('ruby');
    const selected = el.shadowRoot!.querySelector<HTMLElement>('[part~="swatch-selected"]');
    expect(selected?.dataset['value']).to.equal('ruby');
    expect(selected?.getAttribute('aria-checked')).to.equal('true');
  });

  it('re-choosing the current value emits only lr-activate, like a real click', async () => {
    const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Accent" value="emerald" .items=${swatchItems}></lr-swatch-picker>`);
    const seen = recordEvents(el, ['lr-change', 'lr-activate']);
    await chooseSwatch(el, 'emerald');
    expect(seen).to.deep.equal(['lr-activate']);
  });

  it('throws for a disabled picker, a disabled swatch, or an unknown value without changing the value', async () => {
    const el = await fixture<LyraSwatchPicker>(html`<lr-swatch-picker aria-label="Accent" value="emerald" .items=${swatchItems}></lr-swatch-picker>`);
    const seen = recordEvents(el, ['lr-change', 'lr-activate']);
    let error: unknown;
    try { await chooseSwatch(el, 'topaz'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('is disabled');
    error = undefined;
    try { await chooseSwatch(el, 'sapphire'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('no rendered swatch');
    el.disabled = true;
    await el.updateComplete;
    error = undefined;
    try { await chooseSwatch(el, 'ruby'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('disabled');
    expect(el.value).to.equal('emerald');
    expect(seen).to.deep.equal([]);
  });
});

describe('chooseCurrency', () => {
  const currencies = [{ code: 'EUR' }, { code: 'USD' }, { code: 'GBP', disabled: true }];

  for (const replacement of ['removed', 'disabled'] as const) {
    it(`rejects a currency ${replacement} while the catalog opens and recovers after it is restored`, async () => {
      const el = await fixture<LyraCurrencyPicker>(html`<lr-currency-picker label="Currency" value="EUR" .currencies=${currencies}></lr-currency-picker>`);
      const seen = recordEvents(el, ['input', 'lr-input', 'change', 'lr-change']);
      el.addEventListener('lr-show', () => {
        el.currencies = replacement === 'removed' ? [{ code: 'EUR' }] : [{ code: 'EUR' }, { code: 'USD', disabled: true }];
      }, { once: true });
      let error: unknown;
      try { await chooseCurrency(el, 'USD'); } catch (caught) { error = caught; }
      expect(String(error)).to.include(replacement === 'removed' ? 'not in the picker' : 'is disabled');
      expect(el.value).to.equal('EUR');
      expect(seen).to.deep.equal([]);
      el.currencies = currencies;
      await chooseCurrency(el, 'USD');
      expect(el.value).to.equal('USD');
      expect(seen).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
    });
  }

  it('commits through the composed select: input, lr-input, change and lr-change have fired once when it resolves', async () => {
    const el = await fixture<LyraCurrencyPicker>(html`<lr-currency-picker label="Currency" value="EUR" .currencies=${currencies}></lr-currency-picker>`);
    expect(el.shadowRoot!.querySelector('lr-select')!.querySelectorAll('lr-option').length).to.equal(1);
    const seen = recordEvents(el, ['input', 'lr-input', 'change', 'lr-change']);
    const changed = oneEvent(el, 'lr-change');
    await chooseCurrency(el, 'USD');
    expect((await changed).detail).to.deep.equal({ value: 'USD', previousValue: 'EUR' });
    expect(seen).to.deep.equal(['input', 'lr-input', 'change', 'lr-change']);
    expect(el.value).to.equal('USD');
  });

  it('drives a searchable picker through its lazily loaded combobox', async () => {
    const el = await fixture<LyraCurrencyPicker>(html`<lr-currency-picker label="Currency" searchable .currencies=${currencies}></lr-currency-picker>`);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('lr-combobox')!.querySelectorAll('lr-option').length).to.equal(0);
    const changed = oneEvent(el, 'lr-change');
    await chooseCurrency(el, 'EUR');
    expect((await changed).detail.value).to.equal('EUR');
    expect(el.value).to.equal('EUR');
    expect(el.shadowRoot!.querySelector('lr-combobox'), 'the combobox took over').to.not.equal(null);
  });

  it('throws for a disabled picker, a disabled entry, or a code outside the catalog without committing', async () => {
    const el = await fixture<LyraCurrencyPicker>(html`<lr-currency-picker label="Currency" value="EUR" .currencies=${currencies}></lr-currency-picker>`);
    const control = el.shadowRoot!.querySelector<LyraSelect>('lr-select')!;
    const seen = recordEvents(el, ['input', 'lr-input', 'change', 'lr-change', 'lr-show']);
    let error: unknown;
    try { await chooseCurrency(el, 'GBP'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('is disabled');
    error = undefined;
    try { await chooseCurrency(el, 'JPY'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('not in the picker');
    error = undefined;
    try { await chooseCurrency(el, 'usd'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('not in the picker');
    expect(control.open).to.be.false;
    expect(control.querySelectorAll('lr-option').length).to.equal(1);
    el.disabled = true;
    await el.updateComplete;
    error = undefined;
    try { await chooseCurrency(el, 'USD'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('disabled');
    expect(el.value).to.equal('EUR');
    expect(control.open).to.be.false;
    expect(seen).to.deep.equal([]);
  });

  it('chooses an initially unmounted entry from the default catalog', async () => {
    const el = await fixture<LyraCurrencyPicker>(html`<lr-currency-picker value="USD"></lr-currency-picker>`);
    const changed = oneEvent(el, 'lr-change');
    await chooseCurrency(el, 'EUR');
    expect((await changed).detail).to.deep.equal({ value: 'EUR', previousValue: 'USD' });
    expect(el.value).to.equal('EUR');
  });
});

describe('openPopover / closePopover', () => {
  const popoverFixture = () => html`
    <lr-popover style="--show-duration: 0ms; --hide-duration: 0ms">
      <lr-button slot="trigger">Open details</lr-button>
      <p>Details</p>
    </lr-popover>
  `;

  it('opens through the slotted trigger and closes with Escape, resolving after each lifecycle pair', async () => {
    const el = await fixture<LyraPopover>(popoverFixture());
    const seen = recordEvents(el, ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']);
    await openPopover(el);
    expect(el.open).to.equal(true);
    expect(seen).to.deep.equal(['lr-show', 'lr-after-show']);
    await openPopover(el);
    expect(seen, 'opening an open popover is a no-op').to.deep.equal(['lr-show', 'lr-after-show']);
    await closePopover(el);
    expect(el.open).to.equal(false);
    expect(seen).to.deep.equal(['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']);
    await closePopover(el);
    expect(seen.length, 'closing a closed popover is a no-op').to.equal(4);
  });

  it('closes by clicking the trigger again with via: trigger, and opens a for-owned popover', async () => {
    const host = await fixture<HTMLElement>(html`
      <div>
        <button id="driver-popover-owner">Filters</button>
        <lr-popover for="driver-popover-owner" style="--show-duration: 0ms; --hide-duration: 0ms"><p>Filter list</p></lr-popover>
      </div>
    `);
    const el = host.querySelector('lr-popover') as LyraPopover;
    const owner = host.querySelector('button')!;
    await openPopover(el);
    expect(el.open).to.equal(true);
    expect(owner.getAttribute('aria-expanded')).to.equal('true');
    await closePopover(el, { via: 'trigger' });
    expect(el.open).to.equal(false);
    expect(owner.getAttribute('aria-expanded')).to.equal('false');
  });

  it('throws instead of hanging when lr-show or lr-hide is vetoed, and refuses manual or disabled popovers', async () => {
    const el = await fixture<LyraPopover>(popoverFixture());
    const veto = (event: Event): void => event.preventDefault();
    el.addEventListener('lr-show', veto);
    let error: unknown;
    try { await openPopover(el); } catch (caught) { error = caught; }
    expect(String(error)).to.include('did not open');
    el.removeEventListener('lr-show', veto);

    await openPopover(el);
    el.addEventListener('lr-hide', veto);
    error = undefined;
    try { await closePopover(el); } catch (caught) { error = caught; }
    expect(String(error)).to.include('did not close');
    expect(el.open).to.equal(true);
    el.removeEventListener('lr-hide', veto);
    await closePopover(el);

    el.trigger = 'manual';
    error = undefined;
    try { await openPopover(el); } catch (caught) { error = caught; }
    expect(String(error)).to.include('manual');
    el.trigger = 'click';
    el.disabled = true;
    error = undefined;
    try { await openPopover(el); } catch (caught) { error = caught; }
    expect(String(error)).to.include('disabled');
    expect(el.open).to.equal(false);
  });

  it('supports forElement triggers, rejects hover-card before clicking, validates timeoutMs, and guards disconnected popovers', async () => {
    const host = await fixture<HTMLElement>(html`
      <div>
        <button id="for-element-owner">Inspect</button>
        <lr-popover style="--show-duration: 0ms; --hide-duration: 0ms"><p>Details</p></lr-popover>
      </div>
    `);
    const owner = host.querySelector('button')!;
    const el = host.querySelector('lr-popover') as LyraPopover;
    el.forElement = owner;
    await el.updateComplete;

    await openPopover(el, { timeoutMs: Infinity });
    expect(el.open).to.equal(true);
    await closePopover(el, { via: 'trigger', timeoutMs: Infinity });
    expect(el.open).to.equal(false);

    el.trigger = 'hover-card';
    let clicks = 0;
    owner.addEventListener('click', () => { clicks += 1; });
    let error: unknown;
    try { await openPopover(el); } catch (caught) { error = caught; }
    expect(String(error)).to.include('hover-card');
    expect(clicks).to.equal(0);

    el.trigger = 'click';
    for (const invalid of [-1, Number.NaN, Number.NEGATIVE_INFINITY]) {
      error = undefined;
      try { await openPopover(el, { timeoutMs: invalid }); } catch (caught) { error = caught; }
      expect(error).to.be.instanceOf(RangeError);
      error = undefined;
      try { await closePopover(el, { timeoutMs: invalid }); } catch (caught) { error = caught; }
      expect(error).to.be.instanceOf(RangeError);
    }

    const detached = document.createElement('lr-popover') as LyraPopover;
    error = undefined;
    try { await openPopover(detached); } catch (caught) { error = caught; }
    expect(String(error)).to.include('must be mounted');

    const detachedSwatch = document.createElement('lr-swatch-picker') as LyraSwatchPicker;
    error = undefined;
    try { await chooseSwatch(detachedSwatch, 'emerald'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('must be mounted');

    const detachedCurrency = document.createElement('lr-currency-picker') as LyraCurrencyPicker;
    error = undefined;
    try { await chooseCurrency(detachedCurrency, 'EUR'); } catch (caught) { error = caught; }
    expect(String(error)).to.include('must be mounted');
  });

  it('presses Escape with a KeyboardEvent from the popover document realm', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Popover realm"></iframe>`);
    const frameDocument = frame.contentDocument!;
    const FrameKeyboardEvent = (frame.contentWindow as Window & typeof globalThis).KeyboardEvent;
    const el = document.createElement('lr-popover') as LyraPopover;
    el.style.setProperty('--show-duration', '0ms');
    el.style.setProperty('--hide-duration', '0ms');
    const trigger = frameDocument.createElement('button');
    trigger.slot = 'trigger';
    trigger.textContent = 'Open';
    el.append(trigger);
    frameDocument.body.append(el);
    try {
      await openPopover(el);
      const realms: boolean[] = [];
      frameDocument.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') realms.push(event instanceof FrameKeyboardEvent);
      }, { capture: true });
      await closePopover(el);
      expect(el.open).to.equal(false);
      expect(realms).to.deep.equal([true]);
    } finally {
      el.remove();
    }
  });

  it('waits for the popover itself when a nested overlay settles first', async () => {
    const el = await fixture<LyraPopover>(html`
      <lr-popover style="--show-duration: 120ms; --hide-duration: 120ms">
        <button slot="trigger">Open</button>
        <div id="nested">Nested</div>
      </lr-popover>
    `);
    const nested = el.querySelector('#nested')!;
    const own: string[] = [];
    for (const [start, settled] of [['lr-show', 'lr-after-show'], ['lr-hide', 'lr-after-hide']] as const) {
      el.addEventListener(start, () => {
        queueMicrotask(() => nested.dispatchEvent(new CustomEvent(settled, { bubbles: true, composed: true })));
      });
      el.addEventListener(settled, (event) => { if (event.target === el) own.push(settled); });
    }
    await openPopover(el);
    expect(own).to.deep.equal(['lr-after-show']);
    await closePopover(el);
    expect(own).to.deep.equal(['lr-after-show', 'lr-after-hide']);
  });

  it('guards a missing Escape target in closePopover without throwing a TypeError', async () => {
    const emptyDoc = document.implementation.createDocument(null, null);
    const fakePopover = {
      isConnected: true,
      open: true,
      ownerDocument: emptyDoc,
      updateComplete: Promise.resolve(true),
      addEventListener(): void {},
      removeEventListener(): void {},
    } as unknown as LyraPopover;
    let error: unknown;
    try { await closePopover(fakePopover); } catch (caught) { error = caught; }
    expect(error).to.be.instanceOf(Error);
    expect(String(error)).to.include('no document target');
  });
});


describe('popover driver failure recovery', () => {
  it('reports an unresolved for target and opens after that target is connected', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><lr-popover for="late-driver-owner" style="--show-duration: 0ms; --hide-duration: 0ms">Details</lr-popover></div>`);
    const el = host.querySelector<LyraPopover>('lr-popover')!;
    const seen = recordEvents(el, ['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']);
    let error: unknown;
    try { await openPopover(el); } catch (caught) { error = caught; }
    expect(String(error)).to.include('no slotted trigger or for target');
    expect(el.open).to.equal(false);
    expect(seen).to.deep.equal([]);
    const trigger = document.createElement('button');
    trigger.id = 'late-driver-owner'; trigger.textContent = 'Open details';
    host.prepend(trigger);
    await waitUntil(() => trigger.getAttribute('aria-expanded') === 'false');
    await openPopover(el);
    expect(el.open).to.equal(true);
    await closePopover(el, { via: 'trigger' });
    expect(el.open).to.equal(false);
    expect(seen).to.deep.equal(['lr-show', 'lr-after-show', 'lr-hide', 'lr-after-hide']);
  });

  it('rejects a missing interaction target and succeeds after a trigger is supplied', async () => {
    const el = await fixture<LyraPopover>(html`<lr-popover style="--show-duration: 0ms; --hide-duration: 0ms"><p>Details</p></lr-popover>`);
    let error: unknown;
    try { await openPopover(el); } catch (caught) { error = caught; }
    expect(error).to.be.instanceOf(Error);
    expect(String(error)).to.include('no slotted trigger or for target');
    expect(el.open).to.equal(false);

    const trigger = document.createElement('button');
    trigger.slot = 'trigger';
    trigger.textContent = 'Open details';
    el.append(trigger);
    await waitUntil(() => trigger.hasAttribute('aria-expanded'));
    await openPopover(el);
    expect(el.open).to.equal(true);
    await closePopover(el, { via: 'trigger' });
    expect(el.open).to.equal(false);
  });

  it('rejects trigger dismissal for a virtual anchor while Escape still closes it', async () => {
    const el = await fixture<LyraPopover>(html`<lr-popover style="--show-duration: 0ms; --hide-duration: 0ms"><p>Virtual details</p></lr-popover>`);
    const shown = oneEvent(el, 'lr-after-show');
    el.showAt({ x: 40, y: 40, width: 20, height: 20 });
    await shown;
    let error: unknown;
    try { await closePopover(el, { via: 'trigger' }); } catch (caught) { error = caught; }
    expect(error).to.be.instanceOf(Error);
    expect(String(error)).to.include('no slotted trigger or for target');
    expect(el.open).to.equal(true);
    await closePopover(el);
    expect(el.open).to.equal(false);
  });

  for (const phase of ['show', 'hide'] as const) {
    it(`times out when a consumer intercepts lr-after-${phase}, then supports another interaction`, async function () {
      this.timeout(10_000);
      const el = await fixture<LyraPopover>(html`
        <lr-popover style="--show-duration: 0ms; --hide-duration: 0ms">
          <button slot="trigger">Open details</button><p>Details</p>
        </lr-popover>
      `);
      if (phase === 'hide') await openPopover(el);
      let intercepted = 0;
      el.addEventListener(`lr-after-${phase}`, event => {
        intercepted++;
        event.stopImmediatePropagation();
      }, { capture: true, once: true });
      let error: unknown;
      try {
        if (phase === 'show') await openPopover(el, { timeoutMs: 1_000 });
        else await closePopover(el, { via: 'trigger', timeoutMs: 1_000 });
      } catch (caught) { error = caught; }
      expect(error).to.be.instanceOf(Error);
      expect(String(error)).to.include(`lr-after-${phase} did not fire within 1000ms`);
      expect(intercepted).to.equal(1);
      expect(el.open).to.equal(phase === 'show');

      if (el.open) await closePopover(el, { via: 'trigger' });
      await openPopover(el);
      expect(el.open).to.equal(true);
      await closePopover(el, { via: 'trigger' });
      expect(el.open).to.equal(false);
    });
  }
});

/** An application view that renders its approval chrome only while a request is pending. */
class ConditionalApprovalView extends LyraElement {
  pending = false;
  show(): Promise<boolean> {
    this.pending = true;
    this.requestUpdate();
    return this.updateComplete;
  }
  override render(): unknown {
    return this.pending
      ? html`<lr-confirm-bar></lr-confirm-bar><lr-switch>Remember</lr-switch><lr-stepper .steps=${stepperSteps()}></lr-stepper>`
      : nothing;
  }
}
customElements.define('lr-driver-conditional-view', ConditionalApprovalView);

/** Runs `owner`'s pending first render now, before its own children have rendered. */
function renderOwnerOnly(owner: Element): void {
  (owner as unknown as { performUpdate(): void }).performUpdate();
}

describe('drivers on a just-rendered owner', () => {
  it('submits a decision on a conditionally rendered confirm bar after only the parent update', async () => {
    const view = await fixture<ConditionalApprovalView>(html`<lr-driver-conditional-view></lr-driver-conditional-view>`);
    await view.show();
    const bar = view.renderRoot.querySelector('lr-confirm-bar') as LyraConfirmBar;
    let requests = 0;
    bar.addEventListener('lr-approve-request', () => { requests++; });
    await submitConfirmDecision(bar, 'approved');
    expect(requests).to.equal(1);
    expect(bar.decision).to.equal('approved');
  });

  it('waits for the confirm bar and its action buttons to render before clicking', async () => {
    const bar = document.createElement('lr-confirm-bar') as LyraConfirmBar;
    document.body.append(bar);
    try {
      renderOwnerOnly(bar);
      let requests = 0;
      bar.addEventListener('lr-deny-request', () => { requests++; });
      await submitConfirmDecision(bar, 'denied');
      expect(requests).to.equal(1);
      expect(bar.decision).to.equal('denied');
    } finally {
      bar.remove();
    }
  });

  it('waits for a confirm bar connected in the same task to render', async () => {
    const bar = document.createElement('lr-confirm-bar') as LyraConfirmBar;
    document.body.append(bar);
    try {
      const approved = oneEvent(bar, 'lr-approve-request');
      await submitConfirmDecision(bar, 'approved');
      await approved;
      expect(bar.decision).to.equal('approved');
    } finally {
      bar.remove();
    }
  });

  it('rejects instead of resolving silently when the click never reaches the action', async () => {
    const bar = await fixture<LyraConfirmBar>(html`<lr-confirm-bar></lr-confirm-bar>`);
    const button = bar.renderRoot.querySelector('[part="approve-button"]')!;
    let requests = 0;
    bar.addEventListener('lr-approve-request', () => { requests++; });
    const swallow = (event: Event): void => event.stopImmediatePropagation();
    button.shadowRoot!.addEventListener('click', swallow, { capture: true });
    let error: unknown;
    try { await submitConfirmDecision(bar, 'approved'); } catch (caught) { error = caught; }
    button.shadowRoot!.removeEventListener('click', swallow, { capture: true });
    expect(String(error)).to.include('did not reach');
    expect(requests).to.equal(0);
  });

  it('toggles a switch and activates a step connected in the same task', async () => {
    const view = await fixture<ConditionalApprovalView>(html`<lr-driver-conditional-view></lr-driver-conditional-view>`);
    view.pending = true;
    view.requestUpdate();
    renderOwnerOnly(view);
    const switchEl = view.renderRoot.querySelector('lr-switch') as LyraSwitch;
    const stepper = view.renderRoot.querySelector('lr-stepper') as LyraStepper;
    let changes = 0;
    switchEl.addEventListener('lr-change', () => { changes++; });
    await toggleSwitch(switchEl);
    expect(changes).to.equal(1);
    expect(switchEl.checked).to.equal(true);
    const selected = oneEvent(stepper, 'lr-step-select');
    await activateStep(stepper, 'inputs');
    expect((await selected).detail).to.deep.equal({ stepId: 'inputs', index: 1 });
  });

  it('opens a popover whose lr-button trigger was connected in the same task', async () => {
    const popover = document.createElement('lr-popover') as LyraPopover;
    popover.style.setProperty('--show-duration', '0ms');
    popover.style.setProperty('--hide-duration', '0ms');
    const trigger = document.createElement('lr-button');
    trigger.slot = 'trigger';
    trigger.textContent = 'Open details';
    popover.append(trigger);
    document.body.append(popover);
    try {
      await openPopover(popover);
      expect(popover.open).to.equal(true);
      await closePopover(popover, { via: 'trigger' });
      expect(popover.open).to.equal(false);
    } finally {
      popover.remove();
    }
  });
});
