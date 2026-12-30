import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import type { LyraTimeZonePicker } from './time-zone-picker.class.js';
import type { LyraSelect } from '../select/select.class.js';
import type { LyraCombobox } from '../combobox/combobox.class.js';
import '../../lr-time-zone-picker.js';

const ZONES = ['UTC', 'Europe/Paris', 'America/New_York', 'Asia/Beirut'];

describe('<lr-time-zone-picker> compact icon-only expandable display-input mode', () => {
  it('keeps the compact trigger press outline visible in forced colors', async function () {
    if (!(await enterForcedColors())) this.skip();
    try {
      const el = await fixture<LyraTimeZonePicker>(html`
        <lr-time-zone-picker trigger-display="compact" .timeZones=${ZONES}></lr-time-zone-picker>
      `);
      const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
      button.style.transition = 'none';
      await hoverUntilMatched(button, 'button not hovered');
      await sendMouse({ type: 'down' });
      await waitUntil(() => getComputedStyle(button).outlineStyle === 'double');
      const style = getComputedStyle(button);
      expect(style.outlineColor).to.not.equal(style.backgroundColor);
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('defaults triggerDisplay to full with no compact trigger and normalizes invalid attributes', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`
      <lr-time-zone-picker trigger-display="bogus" label="Time zone" .timeZones=${ZONES}></lr-time-zone-picker>
    `);
    await el.updateComplete;
    expect(el.triggerDisplay).to.equal('full');
    expect(el.getAttribute('trigger-display')).to.equal('full');
    expect(el.shadowRoot!.querySelector('[part="compact-trigger"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-select') !== null).to.equal(true);
  });

  it('renders an accessible localized icon-only compact trigger with hit-area floor and custom icon slot', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap">
      <lr-time-zone-picker
        trigger-display="compact"
        value="America/New_York"
        .timeZones=${ZONES}
        .strings=${{ timeZonePickerLabel: 'Fuseau horaire' }}
      ></lr-time-zone-picker>
      <lr-time-zone-picker
        trigger-display="compact"
        aria-label="Meeting zone"
        value="UTC"
        .timeZones=${ZONES}
      ><span slot="compact-icon" id="custom-tz-icon">TZ</span></lr-time-zone-picker>
    </div>`);
    const [localizedEl, customEl] = Array.from(wrap.querySelectorAll<LyraTimeZonePicker>('lr-time-zone-picker'));
    await Promise.all([localizedEl!.updateComplete, customEl!.updateComplete]);

    const trigger = localizedEl!.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
    expect(trigger.getAttribute('aria-label')).to.equal('Fuseau horaire');
    expect(trigger.getAttribute('aria-expanded')).to.equal('false');
    expect(trigger.getAttribute('aria-haspopup')).to.equal('listbox');
    expect(trigger.title).to.equal('Fuseau horaire: America/New York');
    const describedId = trigger.getAttribute('aria-describedby')!;
    expect(localizedEl!.shadowRoot!.getElementById(describedId)?.textContent).to.equal('America/New York');
    expect(localizedEl!.shadowRoot!.querySelectorAll('lr-option').length).to.equal(0);
    expect(localizedEl!.matches(':state(expanded)')).to.equal(false);
    const rect = trigger.getBoundingClientRect();
    expect(rect.width).to.be.at.least(36);
    expect(rect.height).to.be.at.least(36);
    expect(renderedTemplateWhitespace(localizedEl!)).to.deep.equal([]);
    await expect(localizedEl!).to.be.accessible();

    const customTrigger = customEl!.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
    expect(customTrigger.getAttribute('aria-label')).to.equal('Meeting zone');
    const iconSlot = customEl!.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="compact-icon"]')!;
    expect(iconSlot.assignedElements()[0]?.id).to.equal('custom-tz-icon');

    // Built-in English fallback works without .strings override.
    const englishEl = await fixture<LyraTimeZonePicker>(html`
      <lr-time-zone-picker trigger-display="compact" .timeZones=${ZONES}></lr-time-zone-picker>
    `);
    await englishEl.updateComplete;
    expect(englishEl.shadowRoot!.querySelector('[part="compact-trigger"]')!.getAttribute('aria-label')).to.equal('Time zone');
    expect(getComputedStyle(englishEl.shadowRoot!.querySelector('[part="compact-trigger"]')!).borderTopLeftRadius).to.equal('8px');
  });

  it('uses the label, hint and error slots on the collapsed trigger', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`
      <lr-time-zone-picker trigger-display="compact" label="Zone" hint="Fallback hint"
        error-text="Fallback error" .timeZones=${ZONES}
      ><span slot="label">Meeting zone</span><span slot="hint">Used for scheduling</span
        ><span slot="error">Choose a working zone</span></lr-time-zone-picker>
    `);
    const root = el.shadowRoot!;
    const trigger = root.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
    const label = root.getElementById(trigger.getAttribute('aria-labelledby') ?? '');
    expect(label?.querySelector('slot')?.assignedElements()[0]?.textContent).to.equal('Meeting zone');

    const descriptions = (trigger.getAttribute('aria-describedby') ?? '').split(' ')
      .map((id) => root.getElementById(id));
    expect(descriptions.map((node) => node?.querySelector('slot')?.assignedElements()[0]?.textContent))
      .to.deep.equal(['Choose a working zone', 'Used for scheduling']);
    expect(descriptions.map((node) => node?.textContent?.trim())).to.deep.equal(['', '']);

    el.setAttribute('aria-label', 'Billing zone');
    await el.updateComplete;
    expect(trigger.getAttribute('aria-labelledby')).to.equal(null);
    expect(trigger.getAttribute('aria-label')).to.equal('Billing zone');
  });

  it('expands on click or keyboard activation, commits selection, and returns focus to compact-trigger', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <lr-time-zone-picker trigger-display="compact" name="zone" value="UTC" .timeZones=${ZONES}></lr-time-zone-picker>
    </form>`);
    const el = form.querySelector<LyraTimeZonePicker>('lr-time-zone-picker')!;
    const events: string[] = [];
    for (const name of ['input', 'lr-input', 'change', 'lr-change']) {
      el.addEventListener(name, () => events.push(`${name}:${el.value}`));
    }

    // Keyboard ArrowDown expands and opens the listbox.
    await focusByKeyboard(el);
    const compactBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
    expect(el.shadowRoot!.activeElement === compactBtn).to.equal(true);
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => el.matches(':state(expanded)') && Boolean(el.shadowRoot!.querySelector<LyraSelect>('lr-select')?.open));

    const select = el.shadowRoot!.querySelector<LyraSelect>('lr-select')!;
    const selectListbox = select.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    await waitUntil(() =>
      select.shadowRoot!.querySelectorAll('[part~="option"]').length === ZONES.length
      && getComputedStyle(selectListbox).opacity === '1',
    );
    await expect(el).to.be.accessible();

    // Selecting an option commits, collapses back to compact-trigger, and restores focus.
    const paris = Array.from(select.shadowRoot!.querySelectorAll<HTMLElement>('[part~="option"]'))
      .find(row => row.getAttribute('data-value') === 'Europe/Paris')!;
    paris.click();
    await waitUntil(() => !el.matches(':state(expanded)') && el.shadowRoot!.querySelector('[part="compact-trigger"]') !== null);
    expect(el.value).to.equal('Europe/Paris');
    expect(new FormData(form).get('zone')).to.equal('Europe/Paris');
    expect(events).to.deep.equal([
      'input:Europe/Paris',
      'lr-input:Europe/Paris',
      'change:Europe/Paris',
      'lr-change:Europe/Paris',
    ]);
    const restoredBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
    expect(el.shadowRoot!.activeElement === restoredBtn).to.equal(true);

    // Pressing Escape while open closes without changing value and returns focus to compact-trigger.
    el.click();
    await waitUntil(() => el.matches(':state(expanded)') && Boolean(el.shadowRoot!.querySelector<LyraSelect>('lr-select')?.open));
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !el.matches(':state(expanded)') && el.shadowRoot!.querySelector('[part="compact-trigger"]') !== null);
    expect(el.value).to.equal('Europe/Paris');
    expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="compact-trigger"]')).to.equal(true);
  });

  it('supports searchable compact expansion, filtering, Escape collapse, and outside dismissal without stealing focus', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px">
      <button id="after" type="button">After</button>
      <lr-time-zone-picker
        trigger-display="compact"
        searchable
        clearable
        label="Meeting zone"
        value="UTC"
        .timeZones=${ZONES}
      ></lr-time-zone-picker>
    </div>`);
    const after = wrap.querySelector<HTMLButtonElement>('#after')!;
    const el = wrap.querySelector<LyraTimeZonePicker>('lr-time-zone-picker')!;
    await el.updateComplete;

    // Activate via Enter key on compact-trigger.
    await focusByKeyboard(el);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => el.matches(':state(expanded)') && Boolean(el.shadowRoot!.querySelector<LyraCombobox>('lr-combobox')?.open));
    const combo = el.shadowRoot!.querySelector<LyraCombobox>('lr-combobox')!;
    const comboListbox = combo.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    await waitUntil(() =>
      combo.shadowRoot!.querySelectorAll('[part~="option"]').length === ZONES.length
      && getComputedStyle(comboListbox).opacity === '1',
    );
    expect(el.getBoundingClientRect().width).to.be.at.most(wrap.getBoundingClientRect().width + 1);
    await expect(el).to.be.accessible();

    // Filter and pick via click.
    el.input!.value = 'Beirut';
    el.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await waitUntil(() => combo.shadowRoot!.querySelectorAll('[part~="option"]').length === 1);
    combo.shadowRoot!.querySelector<HTMLElement>('[part~="option"]')!.click();
    await waitUntil(() => !el.matches(':state(expanded)') && el.shadowRoot!.querySelector('[part="compact-trigger"]') !== null);
    expect(el.value).to.equal('Asia/Beirut');
    expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="compact-trigger"]')).to.equal(true);

    // Outside click on a non-focusable region collapses without stealing focus; Tabbing out also collapses.
    const outsideBox = document.createElement('div');
    wrap.append(outsideBox);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!.click();
    await waitUntil(() => el.matches(':state(expanded)') && Boolean(el.shadowRoot!.querySelector<LyraCombobox>('lr-combobox')?.open));
    outsideBox.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await waitUntil(() => !el.matches(':state(expanded)'));

    // Focusing an external control collapses via focusout without stealing focus back.
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!.click();
    await waitUntil(() => el.matches(':state(expanded)') && Boolean(el.shadowRoot!.querySelector<LyraCombobox>('lr-combobox')?.open));
    after.focus();
    await waitUntil(() => !el.matches(':state(expanded)'));
    expect(document.activeElement === after).to.equal(true);

    // Pressing Escape while expanded with a closed listbox still collapses and restores compact-trigger focus.
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!.click();
    await waitUntil(() => el.matches(':state(expanded)') && Boolean(el.shadowRoot!.querySelector<LyraCombobox>('lr-combobox')?.open));
    const expandedCombo = el.shadowRoot!.querySelector<LyraCombobox>('lr-combobox')!;
    expandedCombo.addEventListener('lr-hide', event => event.stopPropagation(), { once: true });
    await expandedCombo.hide();
    expect(el.matches(':state(expanded)')).to.equal(true);
    expandedCombo.input!.focus();
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => !el.matches(':state(expanded)') && el.shadowRoot!.querySelector('[part="compact-trigger"]') !== null);
    expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="compact-trigger"]')).to.equal(true);
  });

  it('honors disabled, fieldset disablement, form reset, validity, RTL, and custom compact tokens', async () => {
    const form = await fixture<HTMLFormElement>(html`<form dir="rtl">
      <fieldset>
        <lr-time-zone-picker
          trigger-display="compact"
          name="zone"
          required
          allow-unknown-value
          style="
            --lr-time-zone-picker-compact-bg: rgb(20, 30, 40);
            --lr-time-zone-picker-compact-border-color: rgb(50, 60, 70);
            --lr-time-zone-picker-compact-color: rgb(210, 220, 230);
            --lr-time-zone-picker-compact-radius: 12px;
          "
          .timeZones=${ZONES}
        ></lr-time-zone-picker>
      </fieldset>
    </form>`);
    const fieldset = form.querySelector('fieldset')!;
    const el = form.querySelector<LyraTimeZonePicker>('lr-time-zone-picker')!;
    await el.updateComplete;

    const btn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
    expect(getComputedStyle(btn).backgroundColor).to.equal('rgb(20, 30, 40)');
    expect(getComputedStyle(btn).borderTopColor).to.equal('rgb(50, 60, 70)');
    expect(getComputedStyle(btn).color).to.equal('rgb(210, 220, 230)');
    expect(getComputedStyle(btn).borderTopLeftRadius).to.equal('12px');

    // Validity fails when required and empty; blur delegates cleanly.
    expect(el.checkValidity()).to.equal(false);
    el.focus();
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);

    // Unknown value displays raw value when allow-unknown-value is off and formatted when on.
    el.allowUnknownValue = false;
    el.value = 'Mars/Olympus';
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(false);
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!.title).to.include('Mars/Olympus');
    el.allowUnknownValue = true;
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!.title).to.include('Mars/Olympus');

    // Expand then disable via fieldset: collapses and disables compact-trigger.
    el.click();
    await waitUntil(() => el.matches(':state(expanded)'));
    fieldset.disabled = true;
    await el.updateComplete;
    expect(el.matches(':state(expanded)')).to.equal(false);
    expect(el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!.disabled).to.equal(true);
    el.click();
    expect(el.matches(':state(expanded)')).to.equal(false);

    // Re-enable, expand, then form reset collapses cleanly.
    fieldset.disabled = false;
    await el.updateComplete;
    el.click();
    await waitUntil(() => el.matches(':state(expanded)'));
    form.reset();
    await el.updateComplete;
    expect(el.matches(':state(expanded)')).to.equal(false);
    expect(el.value).to.equal('');

    // Cross-document adoption while expanded resets compact state cleanly.
    el.click();
    await waitUntil(() => el.matches(':state(expanded)'));
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const targetDoc = iframe.contentDocument!;
      targetDoc.body.append(targetDoc.adoptNode(el));
      await el.updateComplete;
      expect(el.matches(':state(expanded)')).to.equal(false);
    } finally {
      document.adoptNode(el);
      fieldset.append(el);
      iframe.remove();
    }

    // Switching back to full restores full mode cleanly.
    el.triggerDisplay = 'full';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="compact-trigger"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-select') !== null).to.equal(true);
  });
});

describe('<lr-time-zone-picker> compact collapse and deferred focus', () => {
  it('forwards focus() before the first render and ignores modified trigger keys', async () => {
    const el = document.createElement('lr-time-zone-picker') as LyraTimeZonePicker;
    el.triggerDisplay = 'compact';
    el.timeZones = ZONES;
    el.allowUnknownValue = false;
    document.body.append(el);
    try {
      el.focus();
      await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'compact-trigger');
      const trigger = el.shadowRoot!.querySelector<HTMLElement>('[part="compact-trigger"]')!;
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true }));
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('lr-select, lr-combobox') === null).to.equal(true);
    } finally {
      el.remove();
    }
  });

  for (const tag of ['lr-select', 'lr-combobox'] as const) {
    it(`keeps the compact ${tag} mounted when focus leaves and hide is vetoed`, async () => {
      const wrap = await fixture<HTMLDivElement>(html`<div>
        <lr-time-zone-picker trigger-display="compact" ?searchable=${tag === 'lr-combobox'}
          value="UTC" .timeZones=${ZONES}></lr-time-zone-picker>
        <button type="button">Next</button>
      </div>`);
      const el = wrap.querySelector('lr-time-zone-picker')!;
      await customElements.whenDefined(tag);
      const shown = oneEvent(el, 'lr-after-show');
      el.click();
      await shown;
      const control = el.shadowRoot!.querySelector(tag)!;
      expect(control.open).to.equal(true);
      let vetoed = false;
      const veto = (event: Event): void => {
        event.preventDefault();
        vetoed ||= event.defaultPrevented;
      };
      el.addEventListener('lr-hide', veto);
      const next = wrap.querySelector('button')!;
      for (const exit of ['Tab', 'script']) {
        if (exit === 'Tab') {
          await sendKeys({ press: 'Tab' });
        } else {
          await focusByKeyboard(control);
          vetoed = false;
          await focusByKeyboard(next);
        }
        await el.updateComplete;
        expect(vetoed, exit).to.equal(true);
        expect(control.isConnected && control.open && el.matches(':state(expanded)'), exit).to.equal(true);
        expect(document.activeElement === next, exit).to.equal(true);
      }

      el.removeEventListener('lr-hide', veto);
      if (tag === 'lr-combobox') {
        await focusByKeyboard(control);
        await sendKeys({ press: 'Escape' });
        await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'compact-trigger');
      } else {
        await control.hide();
        await waitUntil(() => !el.matches(':state(expanded)'));
        expect(document.activeElement === next).to.equal(true);
      }
    });
  }

  it('collapses on an outside press once its list is closed', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`
      <lr-time-zone-picker trigger-display="compact" .timeZones=${ZONES}></lr-time-zone-picker>`);
    el.shadowRoot!.querySelector<HTMLElement>('[part="compact-trigger"]')!.click();
    await waitUntil(() => !!el.shadowRoot!.querySelector<LyraSelect>('lr-select, lr-combobox')?.open);
    const control = el.shadowRoot!.querySelector<LyraSelect>('lr-select, lr-combobox')!;
    void control.hide();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part="compact-trigger"]'));
  });

  it('exposes required, error-text, hint and aria-invalid on the collapsed compact trigger', async () => {
    const el = await fixture<LyraTimeZonePicker>(html`
      <lr-time-zone-picker
        trigger-display="compact"
        label="Zone"
        hint="Used for schedules"
        required
        .timeZones=${ZONES}
      ></lr-time-zone-picker>
    `);
    await el.updateComplete;
    const trigger = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!;
    const describedText = (): string =>
      (trigger.getAttribute('aria-describedby')?.match(/\S+/g) ?? [])
        .map((id) => el.shadowRoot!.getElementById(id)?.textContent?.trim() ?? '')
        .join(' ');

    expect(trigger.getAttribute('aria-invalid')).to.equal('false');
    expect(describedText()).to.include('Used for schedules');
    expect(describedText()).to.include(el.validationMessage);

    el.reportValidity();
    await el.updateComplete;
    expect(trigger.getAttribute('aria-invalid')).to.equal('true');

    el.errorText = el.validationMessage;
    await el.updateComplete;
    expect(describedText().split(el.validationMessage).length - 1).to.equal(1);
    expect(renderedTemplateWhitespace(el)).to.deep.equal([]);
    await expect(el).to.be.accessible();
  });
});

it('keeps the expanded picker while its retry action is pressed, so the click reaches it', async () => {
  const el = await fixture<LyraTimeZonePicker>(html`<lr-time-zone-picker trigger-display="compact" .timeZones=${ZONES}></lr-time-zone-picker>`);
  let loads = 0;
  // Only this picker's own registry view reports the filter as missing, whatever ran before.
  Object.defineProperty(el, 'comboboxDefined', { get: () => false });
  Object.assign(el, { loadCombobox: () => { loads += 1; return Promise.reject(new Error('Unavailable module')); } });
  el.searchable = true;
  await waitUntil(() => loads === 1);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="compact-trigger"]')!.click();
  await waitUntil(() => el.shadowRoot!.querySelector<LyraSelect>('lr-select')?.open === true);
  const retry = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-retry"]')!;
  retry.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, button: 0 }));
  await waitUntil(() => el.shadowRoot!.querySelector<LyraSelect>('lr-select')?.open !== true);
  await el.updateComplete;
  expect(retry.isConnected).to.equal(true);
  retry.click();
  await waitUntil(() => loads === 2, 'the retry runs');
  document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, button: 0 }));
  await waitUntil(() => el.shadowRoot!.querySelector('[part="compact-trigger"]') !== null, 'an outside press collapses it');
});
