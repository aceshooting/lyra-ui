import { expect, fixture, html } from '@open-wc/testing';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { registerLyraLocale } from '../../../internal/localization-runtime.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import type { LyraKeyValueInput } from './key-value-input.class.js';
import '../../lr-key-value-input.js';

describe('<lr-key-value-input> interactions', () => {
  it('edits keys and values, relays focus/blur once, and emits frozen mutation events', async () => {
    const el = await fixture<LyraKeyValueInput>(html`
      <div>
        <lr-key-value-input
          label="Headers"
          .entries=${[{ key: 'Accept', value: 'text/plain' }]}
        ></lr-key-value-input>
        <button id="outside" type="button">Outside</button>
      </div>
    `);
    const field = el.querySelector<LyraKeyValueInput>('lr-key-value-input')!;
    const outside = el.querySelector<HTMLButtonElement>('#outside')!;

    let focusCount = 0;
    let blurCount = 0;
    let inputDetails: readonly { value: string; frozen: boolean }[] = [];
    let changeDetails: readonly { value: string; frozen: boolean }[] = [];

    field.addEventListener('focus', () => {
      focusCount += 1;
    });
    field.addEventListener('blur', () => {
      blurCount += 1;
    });
    field.addEventListener('lr-input', (event) => {
      inputDetails = [...inputDetails, { value: event.detail.value, frozen: Object.isFrozen(event.detail) && Object.isFrozen(event.detail.entries) }];
    });
    field.addEventListener('lr-change', (event) => {
      changeDetails = [...changeDetails, { value: event.detail.value, frozen: Object.isFrozen(event.detail) }];
    });

    const keyInput = field.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')!;
    const valueInput = field.shadowRoot!.querySelector<HTMLInputElement>('[part="value-input"]')!;

    // Label click focuses first control and relays one host focus.
    field.shadowRoot!.querySelector<HTMLElement>('[part="form-control-label"]')!.click();
    expect(deepActiveElementIn(document) === keyInput).to.equal(true);
    expect(focusCount).to.equal(1);

    // Moving focus between key and value inside the same control does not emit spurious blur/focus.
    valueInput.focus();
    expect(focusCount).to.equal(1);
    expect(blurCount).to.equal(0);

    // Edit key & value via input + change.
    keyInput.value = 'Content-Type';
    keyInput.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: 'Content-Type' }));
    await field.updateComplete;
    expect(field.value).to.equal('{"Content-Type":"text/plain"}');

    valueInput.value = 'application/json';
    valueInput.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: 'application/json' }));
    valueInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await field.updateComplete;
    expect(field.value).to.equal('{"Content-Type":"application/json"}');
    expect(inputDetails.length).to.equal(2);
    expect(inputDetails.every((item) => item.frozen)).to.equal(true);
    expect(changeDetails.length).to.equal(1);
    expect(changeDetails[0]?.value).to.equal('{"Content-Type":"application/json"}');

    // Direct change event without prior input still synchronizes both key and value.
    keyInput.value = 'X-Custom';
    keyInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await field.updateComplete;
    expect(field.value).to.equal('{"X-Custom":"application/json"}');

    valueInput.value = 'application/xml';
    valueInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await field.updateComplete;
    expect(field.value).to.equal('{"X-Custom":"application/xml"}');

    // Leaving the component emits one blur.
    outside.focus();
    expect(blurCount).to.equal(1);

    // Programmatic focus/blur/click forwarding.
    field.focus();
    expect(deepActiveElementIn(document) === keyInput).to.equal(true);
    field.blur();
    expect(deepActiveElementIn(document) === keyInput).to.equal(false);
    field.click();
  });

  it('adds and removes rows with focus repair and announcements', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-key-value-input
          .entries=${[
            { key: 'FIRST', value: '1' },
            { key: 'SECOND', value: '2' },
            { key: '', value: '3' },
          ]}
        ></lr-key-value-input>
        <button id="other" type="button">Other</button>
      </div>
    `);
    const el = wrapper.querySelector<LyraKeyValueInput>('lr-key-value-input')!;
    const removedKeys: string[] = [];
    el.addEventListener('lr-entry-remove', (event) => removedKeys.push(event.detail.entry.key));

    // Focus middle remove button and delete row 1 -> focus repairs to surviving row 1 remove button.
    const removeButtons = () => el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="remove-button"]');
    removeButtons()[1]!.focus();
    removeButtons()[1]!.click();
    await el.updateComplete;

    expect(removedKeys).to.deep.equal(['SECOND']);
    expect(el.entries.length).to.equal(2);
    expect(deepActiveElementIn(document) === removeButtons()[1]).to.equal(true);
    const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
    expect(sink?.textContent?.includes('Removed SECOND.')).to.equal(true);

    // Delete unnamed row (index 1, now last) -> focus repairs to surviving row 0 remove button.
    removeButtons()[1]!.click();
    await el.updateComplete;
    expect(el.entries.length).to.equal(1);
    expect(deepActiveElementIn(document) === removeButtons()[0]).to.equal(true);
    expect(sink?.textContent?.includes('Entry removed.')).to.equal(true);

    // Delete final row -> focus repairs to add-button.
    removeButtons()[0]!.click();
    await el.updateComplete;
    expect(el.entries.length).to.equal(0);
    const addBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-button"]')!;
    expect(deepActiveElementIn(document) === addBtn).to.equal(true);

    // Clicking add-button appends a row and focuses its key input.
    addBtn.click();
    await el.updateComplete;
    const newKeyInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')!;
    expect(el.entries.length).to.equal(1);
    expect(deepActiveElementIn(document) === newKeyInput).to.equal(true);

    // Programmatic shrink while focused inside a disappearing row repairs focus cleanly.
    el.entries = [
      { key: 'A', value: '1' },
      { key: 'B', value: '2' },
    ];
    await el.updateComplete;
    const valInputs = el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="value-input"]');
    valInputs[1]!.focus();
    el.entries = [{ key: 'A', value: '1' }];
    await el.updateComplete;
    expect(deepActiveElementIn(document) === el.shadowRoot!.querySelector('[part="value-input"]')).to.equal(true);

    // Programmatic value shrink also repairs focus to add-button when emptied.
    el.value = '';
    await el.updateComplete;
    expect(deepActiveElementIn(document) === addBtn).to.equal(true);
  });

  it('toggles secret mask/reveal and per-row enable/disable state', async () => {
    const el = await fixture<LyraKeyValueInput>(html`
      <lr-key-value-input
        allow-secret
        allow-disable
        .entries=${[
          { key: 'API_KEY', value: 'top-secret', secret: true },
          { key: 'PUBLIC', value: 'plain', secret: false },
          { key: '', value: 'anon', secret: true },
        ]}
      ></lr-key-value-input>
    `);

    const valueInputs = () => el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="value-input"]');
    const secretButtons = () => el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="secret-button"]');
    const checkboxes = () => el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="enable-checkbox"]');

    expect(valueInputs()[0]?.type).to.equal('password');
    expect(secretButtons()[0]?.getAttribute('aria-pressed')).to.equal('false');
    expect(secretButtons()[0]?.getAttribute('aria-label')).to.equal('Show value for API_KEY');
    expect(secretButtons()[2]?.getAttribute('aria-label')).to.equal('Show value');

    // Reveal row 0, then add another row -> revealed state survives on row 0 while remaining masked on new row.
    secretButtons()[0]!.click();
    await el.updateComplete;
    expect(valueInputs()[0]?.type).to.equal('text');
    expect(secretButtons()[0]?.getAttribute('aria-pressed')).to.equal('true');
    expect(secretButtons()[0]?.getAttribute('aria-label')).to.equal('Hide value for API_KEY');
    expect(el.entries[0]?.secret).to.equal(true);

    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-button"]')!.click();
    await el.updateComplete;
    expect(valueInputs()[0]?.type).to.equal('text');
    expect(checkboxes()[3]?.getAttribute('aria-label')).to.equal('Enable row 4');
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="remove-button"]')[3]!.click();
    await el.updateComplete;
    expect(valueInputs()[0]?.type).to.equal('text');

    secretButtons()[0]!.click();
    await el.updateComplete;
    expect(valueInputs()[0]?.type).to.equal('password');

    // Clicking secret button on an unmasked row masks it and marks entry.secret = true.
    expect(valueInputs()[1]?.type).to.equal('text');
    secretButtons()[1]!.click();
    await el.updateComplete;
    expect(el.entries[1]?.secret).to.equal(true);
    expect(valueInputs()[1]?.type).to.equal('password');

    // Turning allowSecret off re-masks any revealed rows.
    secretButtons()[2]!.click();
    await el.updateComplete;
    expect(secretButtons()[2]?.getAttribute('aria-label')).to.equal('Hide value');
    expect(valueInputs()[2]?.type).to.equal('text');
    el.allowSecret = false;
    await el.updateComplete;
    expect(valueInputs()[2]?.type).to.equal('password');

    // Disable row 0 via checkbox -> omitted from value.
    checkboxes()[0]!.checked = false;
    checkboxes()[0]!.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(el.entries[0]?.enabled).to.equal(false);
    expect(el.value).to.equal('{"PUBLIC":"plain"}');

    checkboxes()[0]!.checked = true;
    checkboxes()[0]!.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(el.entries[0]?.enabled).to.equal(true);
    expect(el.value).to.equal('{"API_KEY":"top-secret","PUBLIC":"plain"}');
  });

  it('reorders rows via buttons and Alt+ArrowUp/Alt+ArrowDown keyboard shortcuts with focus continuity', async () => {
    const el = await fixture<LyraKeyValueInput>(html`
      <lr-key-value-input
        allow-reorder
        .entries=${[
          { key: 'FIRST', value: '1' },
          { key: 'SECOND', value: '2' },
          { key: 'THIRD', value: '3' },
        ]}
      ></lr-key-value-input>
    `);

    const upButtons = () => el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-up-button"]');
    const downButtons = () => el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-down-button"]');
    const keyInputs = () => el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="key-input"]');

    expect(upButtons()[0]?.disabled).to.equal(true);
    expect(downButtons()[2]?.disabled).to.equal(true);
    expect(upButtons()[1]?.getAttribute('aria-label')).to.equal('Move SECOND up');
    expect(downButtons()[1]?.getAttribute('aria-label')).to.equal('Move SECOND down');

    // Clicking move-up on row 1 moves it to index 0, where move-up becomes disabled -> focus repairs to move-down!
    upButtons()[1]!.focus();
    upButtons()[1]!.click();
    await el.updateComplete;
    expect(el.entries.map((entry) => entry.key)).to.deep.equal(['SECOND', 'FIRST', 'THIRD']);
    expect(deepActiveElementIn(document) === downButtons()[0]).to.equal(true);
    const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
    expect(sink?.textContent?.includes('Moved to position 1 of 3')).to.equal(true);

    // Keyboard Alt+ArrowDown moves row 0 down to row 1 and keeps focus on its key input.
    keyInputs()[0]!.focus();
    keyInputs()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.entries.map((entry) => entry.key)).to.deep.equal(['FIRST', 'SECOND', 'THIRD']);
    expect(deepActiveElementIn(document) === keyInputs()[1]).to.equal(true);

    // Keyboard Alt+ArrowUp moves row 1 back up to row 0.
    keyInputs()[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.entries.map((entry) => entry.key)).to.deep.equal(['SECOND', 'FIRST', 'THIRD']);
    expect(deepActiveElementIn(document) === keyInputs()[0]).to.equal(true);

    // Edge Alt+ArrowUp on index 0, edge Alt+ArrowDown on last row, non-Arrow Alt, and Ctrl+Alt chords are ignored.
    const edgeUpEvent = new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true });
    keyInputs()[0]!.dispatchEvent(edgeUpEvent);
    expect(edgeUpEvent.defaultPrevented).to.equal(false);

    const edgeDownEvent = new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true });
    keyInputs()[2]!.dispatchEvent(edgeDownEvent);
    expect(edgeDownEvent.defaultPrevented).to.equal(false);

    const altEnterEvent = new KeyboardEvent('keydown', { key: 'Enter', altKey: true, bubbles: true, cancelable: true });
    keyInputs()[0]!.dispatchEvent(altEnterEvent);
    expect(altEnterEvent.defaultPrevented).to.equal(false);

    const ctrlEvent = new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, ctrlKey: true, bubbles: true, cancelable: true });
    keyInputs()[0]!.dispatchEvent(ctrlEvent);
    expect(ctrlEvent.defaultPrevented).to.equal(false);

    // Button move-down on row 1 -> index 2 (bottom edge) repairs focus to move-up.
    downButtons()[1]!.focus();
    downButtons()[1]!.click();
    await el.updateComplete;
    expect(el.entries.map((entry) => entry.key)).to.deep.equal(['SECOND', 'THIRD', 'FIRST']);
    expect(deepActiveElementIn(document) === upButtons()[2]).to.equal(true);

    // Reordering when focus is outside does not steal focus; clearing rows before render skips missing target cleanly.
    el.blur();
    downButtons()[0]!.click();
    await el.updateComplete;
    expect(el.entries.map((entry) => entry.key)).to.deep.equal(['THIRD', 'SECOND', 'FIRST']);

    downButtons()[0]!.focus();
    downButtons()[0]!.click();
    el.entries = [];
    await el.updateComplete;
    expect(el.entries.length).to.equal(0);
  });

  it('enforces same-task <fieldset disabled>, own disabled, and readonly semantics', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <fieldset id="fs">
          <lr-key-value-input
            name="cfg"
            allow-disable
            allow-secret
            allow-reorder
            .entries=${[
              { key: 'ONE', value: '1', secret: true },
              { key: 'TWO', value: '2' },
            ]}
          ></lr-key-value-input>
        </fieldset>
      </form>
    `);
    const fieldset = form.querySelector<HTMLFieldSetElement>('#fs')!;
    const el = form.querySelector<LyraKeyValueInput>('lr-key-value-input')!;

    const keyInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')!;
    const valueInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="value-input"]')!;
    const checkbox = el.shadowRoot!.querySelector<HTMLInputElement>('[part="enable-checkbox"]')!;
    const secretBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="secret-button"]')!;
    const moveDownBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="move-down-button"]')!;
    const removeBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    const addBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-button"]')!;

    // Same-task <fieldset disabled>: BEFORE updateComplete, all synchronous actions must refuse!
    fieldset.disabled = true;
    el.focus();
    expect(deepActiveElementIn(document) === keyInput).to.equal(false);
    el.click();

    let mutationCount = 0;
    el.addEventListener('lr-input', () => {
      mutationCount += 1;
    });

    keyInput.dispatchEvent(new FocusEvent('focus'));
    keyInput.value = 'BLOCKED';
    keyInput.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    valueInput.value = 'BLOCKED';
    valueInput.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    valueInput.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    secretBtn.click();
    moveDownBtn.click();
    removeBtn.click();
    addBtn.click();
    keyInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    el.shadowRoot!.querySelector<HTMLElement>('[part="form-control-label"]')!.click();

    expect(mutationCount).to.equal(0);
    expect(el.entries.length).to.equal(2);
    expect(el.entries[0]?.key).to.equal('ONE');

    await el.updateComplete;
    expect(el.effectiveDisabled).to.equal(true);
    expect(new FormData(form).get('cfg')).to.equal(null);

    // Re-enable and test readonly: focus & reveal on existing secrets work, mutations are blocked, FormData still submits.
    fieldset.disabled = false;
    await el.updateComplete;
    el.readonly = true;
    await el.updateComplete;

    expect(new FormData(form).get('cfg')).to.equal('{"ONE":"1","TWO":"2"}');
    el.focus();
    expect(deepActiveElementIn(document) === keyInput).to.equal(true);
    secretBtn.click();
    await el.updateComplete;
    expect(valueInput.type).to.equal('text');

    // Readonly blocks synthetic input/change/toggle/paste/add/remove/reorder too.
    keyInput.value = 'MUT';
    keyInput.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    valueInput.value = 'MUT';
    valueInput.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    keyInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    expect(el.entries[0]?.key).to.equal('ONE');
    expect(el.entries[0]?.value).to.equal('1');

    // Non-secret row's secret button is disabled in readonly mode.
    const secondSecretBtn = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="secret-button"]')[1]!;
    expect(secondSecretBtn.disabled).to.equal(true);
    expect(addBtn.disabled).to.equal(true);
    expect(removeBtn.disabled).to.equal(true);

    // Readonly bars constraint validation and focus() on empty readonly falls back cleanly.
    el.required = true;
    el.entries = [];
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);
    el.focus();

    // Empty writable control focuses add-button on el.focus(), and per-row readonly blocks edits.
    el.readonly = false;
    await el.updateComplete;
    el.focus();
    expect(deepActiveElementIn(document) === addBtn).to.equal(true);

    el.entries = [{ key: 'LOCKED', value: 'v', readonly: true }];
    await el.updateComplete;
    const roKey = el.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')!;
    const roVal = el.shadowRoot!.querySelector<HTMLInputElement>('[part="value-input"]')!;
    roKey.value = 'CHANGED';
    roKey.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    roKey.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    roVal.value = 'CHANGED';
    roVal.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    expect(el.entries[0]?.key).to.equal('LOCKED');
    expect(el.entries[0]?.value).to.equal('v');

    // Deferred focus on a newly connected element before first render works cleanly.
    const fresh = document.createElement('lr-key-value-input') as LyraKeyValueInput;
    fresh.entries = [{ key: 'INIT', value: '1' }];
    form.appendChild(fresh);
    fresh.focus();
    await fresh.updateComplete;
    expect(deepActiveElementIn(document) === fresh.shadowRoot!.querySelector('[part="key-input"]')).to.equal(true);
    fresh.setAttribute('value', '{"ATTR":"2"}');
    await fresh.updateComplete;
    expect(fresh.entries.map((entry) => entry.key)).to.deep.equal(['ATTR']);
    fresh.remove();
  });

  it('honors .strings overrides and registerLyraLocale() across DOM, validationMessage, and announcements', async () => {
    expectLocaleFallback('x-kv-test', [
      'keyValueInputLabel',
      'keyValueInputAdd',
      'keyValueInputKeyPlaceholder',
      'keyValueInputValuePlaceholder',
      'keyValueInputShowValue',
      'keyValueInputHideValue',
      'keyValueInputHideValueForKey',
      'keyValueInputEnableRow',
      'keyValueInputEnableKey',
      'keyValueInputKeyLabel',
      'keyValueInputValueLabel',
      'keyValueInputValueForKey',
      'keyValueInputMoveUpKey',
      'keyValueInputMoveDownKey',
    ]);
    registerLyraLocale('x-kv-test', {
      fieldRequired: 'Champ obligatoire',
      inputPatternMismatch: 'Format invalide',
      remove: 'Supprimer',
      removeWithContext: 'Supprimer {label}',
      moveUp: 'Monter',
      moveDown: 'Descendre',
      reorderItemMoved: 'Position {index} sur {total}',
    });

    const el = await fixture<LyraKeyValueInput>(html`
      <lr-key-value-input
        locale="x-kv-test"
        required
        allow-secret
        allow-reorder
        allow-disable
      ></lr-key-value-input>
    `);

    expect(el.checkValidity()).to.equal(false);
    expect(el.validationMessage).to.equal('Champ obligatoire');

    // Unnamed row picks up registered locale for moveUp/moveDown/remove.
    el.entries = [{ key: '', value: '' }, { key: '', value: '' }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="remove-button"]')?.getAttribute('aria-label')).to.equal('Supprimer');
    expect(el.shadowRoot!.querySelector('[part="move-up-button"]')?.getAttribute('aria-label')).to.equal('Monter');
    expect(el.shadowRoot!.querySelector('[part="move-down-button"]')?.getAttribute('aria-label')).to.equal('Descendre');

    // Per-instance .strings overrides component-specific keys (including plural objects & unknown placeholder preservation).
    el.strings = {
      keyValueInputLabel: 'Custom pairs label',
      keyValueInputAdd: 'New pair',
      keyValueInputKeyPlaceholder: 'Env name',
      keyValueInputValuePlaceholder: 'Env val',
      keyValueInputDuplicateKey: 'Already exists: {key} ({unknown})',
      keyValueInputShowValueForKey: 'Reveal secret {key}',
      keyValueInputLimitReached: 'Cap {max}',
      keyValueInputTooMany: { one: 'Max {count}', other: 'Max {count} pairs' },
    };
    el.maxEntries = 2;
    el.entries = [
      { key: 'DUP', value: '1', secret: true },
      { key: 'DUP', value: '2' },
    ];
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('Custom pairs label');
    expect(el.shadowRoot!.querySelector('[part="add-button"]')?.textContent?.trim()).to.equal('New pair');
    expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')?.placeholder).to.equal('Env name');
    expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="value-input"]')?.placeholder).to.equal('Env val');
    expect(el.shadowRoot!.querySelector('[part="row-error"]')?.textContent).to.equal('Already exists: DUP ({unknown})');
    expect(el.validationMessage).to.equal('Already exists: DUP ({unknown})');
    expect(el.shadowRoot!.querySelector('[part="secret-button"]')?.getAttribute('aria-label')).to.equal('Reveal secret DUP');
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Cap 2');

    el.entries = [{ key: 'A', value: '1' }, { key: 'B', value: '2' }, { key: 'C', value: '3' }];
    await el.updateComplete;
    expect(el.validationMessage).to.equal('Max 2 pairs');
  });

  it('preserves focus across .env paste, same-length row replacement, and sub-control removal', async () => {
    const el = await fixture<LyraKeyValueInput>(html`
      <lr-key-value-input
        label="Vars"
        allow-secret
        .entries=${[{ key: '', value: '' }]}
      ></lr-key-value-input>
    `);
    await el.updateComplete;

    // Pasting multi-line .env into an empty focused row reuses its row.id and keeps focus on key-input.
    const initialId = el.entries[0]!.id;
    const firstKey = el.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')!;
    firstKey.focus();
    const pasteEvent = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent;
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => 'HOST=localhost\nPORT=5432' },
    });
    firstKey.dispatchEvent(pasteEvent);
    await el.updateComplete;
    expect(el.entries[0]?.id).to.equal(initialId);
    expect(el.shadowRoot!.activeElement === firstKey).to.equal(true);

    // Same-length replacement with freshly allocated row IDs repairs focus inside the control.
    el.entries = [
      { key: 'NEXT_A', value: '1', secret: true },
      { key: 'NEXT_B', value: '2' },
    ];
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('key-input');

    // Turning off allowSecret while secret-button is focused repairs focus onto the row's key-input.
    const secretBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="secret-button"]')!;
    secretBtn.focus();
    expect(el.shadowRoot!.activeElement === secretBtn).to.equal(true);
    el.allowSecret = false;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('key-input');
  });
});
