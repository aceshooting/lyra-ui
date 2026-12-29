import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { LyraKeyValueInput, type LyraKeyValueEntry } from './key-value-input.class.js';
import {
  compileKeyPattern,
  editShownValue,
  parseEnvText,
  parseSerializedValue,
  reorderKeyValueRows,
  serializeKeyValueEntries,
  snapshotKeyValueEntries,
} from './key-value-model.js';
import '../../lr-key-value-input.js';

function createPasteEvent(text: string): ClipboardEvent {
  const event = new Event('paste', {
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      getData: (type: string) => (type === 'text/plain' || type === 'text' ? text : ''),
    },
  });
  return event as ClipboardEvent;
}

describe('<lr-key-value-input>', () => {
  for (const type of ['paste', 'keydown'] as const) {
    it(`keeps rows in place when the host cancels ${type}`, async () => {
      const el = await fixture<LyraKeyValueInput>(html`
        <lr-key-value-input reorderable .entries=${[{ key: '', value: '' }, { key: 'A', value: '1' }]}></lr-key-value-input>
      `);
      const events: string[] = [];
      for (const name of ['lr-entry-add', 'lr-input', 'lr-change']) el.addEventListener(name, () => events.push(name));
      el.addEventListener(type, event => event.preventDefault(), true);
      const event = type === 'paste'
        ? createPasteEvent('B=2\nC=3')
        : new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, composed: true, cancelable: true });
      el.shadowRoot!.querySelector('[part="key-input"]')!.dispatchEvent(event);
      await el.updateComplete;
      expect(el.entries.map(row => row.key)).to.deep.equal(['', 'A']);
      expect(events).to.deep.equal([]);
    });
  }

  it('reserves supplied row ids across replacement, reveal, addition and paste', async () => {
    const el = await fixture<LyraKeyValueInput>(html`<lr-key-value-input allow-secret></lr-key-value-input>`);
    el.entries = [
      { id: 'kv-row-1', key: 'A', value: 'a', secret: true },
      { key: 'B', value: 'b', secret: true },
      { id: 'kv-row-2', key: 'C', value: 'c', secret: true },
      { id: 'kv-row-4', key: 'D', value: 'd' },
      { id: 'kv-row-6', key: 'E', value: 'e' },
    ];
    await el.updateComplete;
    const root = el.shadowRoot!;
    root.querySelector<HTMLButtonElement>('[part="secret-button"]')!.click();
    await el.updateComplete;
    expect([...root.querySelectorAll<HTMLInputElement>('[part="value-input"]')].map(input => input.type))
      .to.deep.equal(['text', 'password', 'password', 'text', 'text']);
    expect(el.entries[2]?.id).to.equal('kv-row-2');
    root.querySelector<HTMLButtonElement>('[part="add-button"]')!.click();
    await el.updateComplete;
    root.querySelectorAll('[part="key-input"]')[5]!.dispatchEvent(createPasteEvent('F=f\nG=g'));
    expect(new Set(el.entries.map(entry => entry.id)).size).to.equal(7);
  });

  it('round-trips the full entry shape through the maximum row count without cutting form data', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-key-value-input name="settings" max-entries="10000"></lr-key-value-input></form>`);
    const el = form.querySelector('lr-key-value-input')!;
    try {
      el.entries = Array.from({ length: 10_000 }, (_, i) => ({ key: `k${i}`, value: 'x' }));
      el.entries = el.entries.map(row => ({ ...row, description: 'item', readonly: true }));
      expect(el.entries.length).to.equal(10_000);
      expect(String(new FormData(form).get('settings'))).to.include('"k9999":"x"');
    } finally {
      // The assignment and submission are synchronous. Avoid rendering thousands of input pairs.
      el.entries = [];
    }
  });

  it('reports a truncated assignment, blocking submission until the entries are replaced', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-key-value-input name="settings"></lr-key-value-input></form>`);
    const el = form.querySelector('lr-key-value-input')!;
    el.strings = { envListLimit: 'Kept {count}, omitted {omitted}' };
    const extra = Array.from({ length: 1_001 }, () => 'x');
    el.entries = [{ key: 'A', value: '1' }, { key: 'B', value: '2', extra } as LyraKeyValueEntry];
    await el.updateComplete;
    expect(form.checkValidity()).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Kept 1, omitted 1');
    el.entries = [{ key: 'B', value: '2' }];
    await el.updateComplete;
    expect(form.checkValidity()).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  });

  it('accepts the kept entries with the first edit and keeps the note until the entries are replaced or reset', async () => {
    const entries = [{ key: 'A', value: '1' }, { key: 'B', value: '2', extra: Array.from({ length: 1_001 }, () => 'x') } as LyraKeyValueEntry];
    const edits: ReadonlyArray<readonly [string, (root: ShadowRoot) => void]> = [
      ['typing', (root) => {
        const input = root.querySelector<HTMLInputElement>('[part="value-input"]')!;
        input.value = '3';
        input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
      }],
      // Neither changes the submitted value.
      ['adding a row', (root) => root.querySelector<HTMLButtonElement>('[part="add-button"]')!.click()],
      ['hiding a value', (root) => root.querySelector<HTMLButtonElement>('[part="secret-button"]')!.click()],
    ];
    for (const [name, edit] of edits) {
      const form = await fixture<HTMLFormElement>(html`<form><lr-key-value-input name="settings" allow-secret .entries=${entries}></lr-key-value-input></form>`);
      const el = form.querySelector('lr-key-value-input')!;
      const note = () => el.shadowRoot!.querySelector('[part="limit"]') !== null;
      const state = () => [form.checkValidity(), note()];
      expect(state(), `${name}: assigned`).to.deep.equal([false, true]);
      el.valueFormat = 'env';
      await el.updateComplete;
      expect(state(), `${name}: no edit yet`).to.deep.equal([false, true]);
      edit(el.shadowRoot!);
      expect(form.checkValidity(), `${name}: at once`).to.equal(true);
      await el.updateComplete;
      expect(state(), `${name}: edited`).to.deep.equal([true, true]);
      form.reset();
      await el.updateComplete;
      expect(state(), `${name}: reset to the cut default`).to.deep.equal([false, true]);
      edit(el.shadowRoot!);
      el.entries = entries;
      await el.updateComplete;
      expect(state(), `${name}: cut again`).to.deep.equal([false, true]);
      el.value = 'A=1';
      await el.updateComplete;
      expect(state(), `${name}: value assigned`).to.deep.equal([true, false]);
    }
  });

  it('forwards the editing hints to both inputs and leaves them unset by default', async () => {
    const el = await fixture<LyraKeyValueInput>(html`<lr-key-value-input value='{"A":"1"}'></lr-key-value-input>`);
    const hints = () => [...el.shadowRoot!.querySelectorAll('[part="key-input"], [part="value-input"]')]
      .map((input) => ['spellcheck', 'autocapitalize', 'autocorrect'].map((name) => input.getAttribute(name)));
    expect(hints()).to.deep.equal([[null, null, null], [null, null, null]]);
    el.setAttribute('spellcheck', 'false');
    el.setAttribute('autocapitalize', 'off');
    el.setAttribute('autocorrect', 'off');
    await el.updateComplete;
    expect([el.spellcheck, el.autocapitalize, el.autocorrect]).to.deep.equal([false, 'off', false]);
    expect(hints()).to.deep.equal([['false', 'off', 'off'], ['false', 'off', 'off']]);
    el.removeAttribute('spellcheck');
    el.autocorrect = true;
    el.autocapitalize = '';
    await el.updateComplete;
    expect(hints()).to.deep.equal([[null, null, 'on'], [null, null, 'on']]);
  });

  it('renders default empty state with accessible group semantics and static validators', async () => {
    const el = await fixture<LyraKeyValueInput>(html`<lr-key-value-input></lr-key-value-input>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]');
    const addButton = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-button"]');

    expect(base !== null).to.equal(true);
    expect(base?.getAttribute('role')).to.equal('group');
    expect(base?.getAttribute('aria-label')).to.equal('Key-value pairs');
    expect(addButton !== null).to.equal(true);
    expect(addButton?.textContent?.trim()).to.equal('Add entry');
    expect(el.entries.length).to.equal(0);
    expect(el.value).to.equal('');
    expect(el.valueFormat).to.equal('json');
    expect(LyraKeyValueInput.validators.length).to.equal(1);
    await expect(el).to.be.accessible();
  });

  it('renders populated entries with descriptions, secrets, disable checkboxes, and reorder controls accessibly', async () => {
    const entries: LyraKeyValueEntry[] = [
      { id: 'r1', key: 'API_URL', value: 'https://api.example.com', description: 'Base endpoint' },
      { id: 'r2', key: 'API_KEY', value: 'secret-token', secret: true },
      { id: 'r3', key: 'DEBUG', value: 'true', enabled: false, readonly: true },
    ];
    const el = await fixture<LyraKeyValueInput>(html`
      <lr-key-value-input
        label="Environment variables"
        hint="Configure runtime settings"
        allow-disable
        allow-secret
        reorderable
        .entries=${entries}
      ></lr-key-value-input>
    `);

    const rows = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]');
    expect(rows.length).to.equal(3);
    expect(el.shadowRoot!.querySelector('[part="description"]')?.textContent).to.equal('Base endpoint');
    expect(rows[1]?.querySelector<HTMLInputElement>('[part="value-input"]')?.type).to.equal('password');
    expect(rows[2]?.hasAttribute('data-disabled')).to.equal(true);
    expect(rows[2]?.hasAttribute('data-readonly')).to.equal(true);
    expect(el.value).to.equal(JSON.stringify({ API_URL: 'https://api.example.com', API_KEY: 'secret-token' }));

    // Snapshot isolation: mutating caller array or reading frozen entries never mutates internal state.
    entries.push({ key: 'MUTATED', value: 'nope' });
    expect(el.entries.length).to.equal(3);
    expect(Object.isFrozen(el.entries)).to.equal(true);
    expect(Object.isFrozen(el.entries[0])).to.equal(true);

    await expect(el).to.be.accessible();
  });

  it('submits FormData in json and env formats and supports attribute-order-independent parsing', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-key-value-input
          name="env"
          value="HOST=localhost&#10;PORT=8080"
          value-format="env"
        ></lr-key-value-input>
      </form>
    `);
    const el = form.querySelector<LyraKeyValueInput>('lr-key-value-input')!;
    expect(el.valueFormat).to.equal('env');
    expect(el.entries.length).to.equal(2);
    expect(el.value).to.equal('HOST=localhost\nPORT=8080');
    expect(new FormData(form).get('env')).to.equal('HOST=localhost\nPORT=8080');

    // Switching format updates serialized value & FormData synchronously.
    el.valueFormat = 'json';
    await el.updateComplete;
    expect(el.value).to.equal('{"HOST":"localhost","PORT":"8080"}');
    expect(new FormData(form).get('env')).to.equal('{"HOST":"localhost","PORT":"8080"}');

    // Values with special characters round-trip through .env format.
    el.entries = [
      { key: 'EMPTY', value: '' },
      { key: 'QUOTED', value: 'hello "world"\nline2\t\\end' },
      { key: 'SKIPPED', value: 'off', enabled: false },
      { key: '   ', value: 'blank-key' },
    ];
    el.valueFormat = 'env';
    await el.updateComplete;
    expect(el.value).to.equal('EMPTY=\nQUOTED="hello \\"world\\"\\nline2\\t\\\\end"');
    const parsedBack = parseEnvText(el.value);
    expect(parsedBack.length).to.equal(2);
    expect(parsedBack[0]?.value).to.equal('');
    expect(parsedBack[1]?.value).to.equal('hello "world"\nline2\t\\end');
  });

  it('parses JSON entry arrays, primitive JSON values, and restores session state via formStateRestoreCallback', async () => {
    const el = await fixture<LyraKeyValueInput>(html`<lr-key-value-input></lr-key-value-input>`);
    el.value = JSON.stringify([
      { key: 'A', value: '1', secret: true },
      { key: 'B', value: '2', enabled: false },
    ]);
    await el.updateComplete;
    expect(el.entries.length).to.equal(2);
    expect(el.entries[0]?.secret).to.equal(true);
    expect(el.entries[1]?.enabled).to.equal(false);
    expect(el.value).to.equal('{"A":"1"}');

    el.value = JSON.stringify({ NUM: 42, FLAG: true, IGNORED_OBJ: { nested: 1 }, IGNORED_NULL: null });
    await el.updateComplete;
    expect(el.entries.map((entry) => `${entry.key}=${entry.value}`)).to.deep.equal(['NUM=42', 'FLAG=true']);

    el.formStateRestoreCallback('{"RESTORED":"yes"}', 'restore');
    await el.updateComplete;
    expect(el.entries.length).to.equal(1);
    expect(el.entries[0]?.key).to.equal('RESTORED');
    expect(el.value).to.equal('{"RESTORED":"yes"}');

    // Non-object JSON primitives and null value clear rows safely.
    el.value = '12345';
    await el.updateComplete;
    expect(el.entries.length).to.equal(0);
    expect(el.value).to.equal('');

    el.entries = [{ key: 'TEMP', value: '1' }];
    await el.updateComplete;
    el.value = null as unknown as string;
    await el.updateComplete;
    expect(el.entries.length).to.equal(0);
    expect(el.value).to.equal('');
  });

  it('validates required, duplicate keys, keyPattern, maxEntries, and customError cleanly', async () => {
    const el = await fixture<LyraKeyValueInput>(html`
      <lr-key-value-input required label="Env"></lr-key-value-input>
    `);

    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.validationMessage).to.equal('This field is required.');

    let invalidCanceled = false;
    el.addEventListener('lr-invalid', (event) => {
      invalidCanceled = event.cancelable;
      event.preventDefault();
    });
    expect(el.reportValidity()).to.equal(false);
    expect(invalidCanceled).to.equal(true);
    await el.updateComplete;
    expect(el.hasAttribute('data-invalid')).to.equal(true);

    // Duplicate keys fail validation with inline row errors (and coexist with description) when allowDuplicates is false.
    el.entries = [
      { key: 'PORT', value: '8080', description: 'Primary port' },
      { key: 'PORT', value: '3000' },
    ];
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.badInput).to.equal(true);
    expect(el.validationMessage).to.equal('Duplicate key "PORT".');
    const rowErrors = el.shadowRoot!.querySelectorAll('[part="row-error"]');
    expect(rowErrors.length).to.equal(2);
    const firstKeyInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')!;
    expect(firstKeyInput.getAttribute('aria-invalid')).to.equal('true');
    expect((firstKeyInput.getAttribute('aria-describedby') ?? '').split(' ').length).to.equal(2);

    // Disabling one duplicate resolves the conflict.
    el.allowDisable = true;
    el.entries = [
      { key: 'PORT', value: '8080', enabled: true },
      { key: 'PORT', value: '3000', enabled: false },
    ];
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="row-error"]').length).to.equal(0);

    // allowDuplicates permits active duplicates.
    el.allowDuplicates = true;
    el.entries = [
      { key: 'PORT', value: '8080' },
      { key: 'PORT', value: '3000' },
    ];
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);

    // keyPattern validates keys safely and ignores malformed or refused patterns.
    el.allowDuplicates = false;
    el.keyPattern = '[A-Z_]+';
    el.entries = [{ key: 'bad-key', value: '1' }];
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.patternMismatch).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="row-error"]')?.textContent).to.equal('Use the requested format.');

    el.keyPattern = '[unclosed';
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);

    // Nested repetition is checked in linear time; a backreference cannot be, so it is refused.
    el.keyPattern = '(a+)+$';
    await el.updateComplete;
    expect(el.validity.patternMismatch).to.equal(true);
    el.keyPattern = '(a+)\\1$';
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);

    el.keyPattern = 'a'.repeat(600);
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);

    // maxEntries triggers rangeOverflow when programmatic entries exceed the limit (plural & singular).
    el.removeAttribute('key-pattern');
    el.maxEntries = 1;
    el.entries = [
      { key: 'A', value: '1' },
      { key: 'B', value: '2' },
    ];
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.rangeOverflow).to.equal(true);
    expect(el.validationMessage).to.equal('Enter no more than 1 entry.');

    el.maxEntries = 2;
    el.entries = [
      { key: 'A', value: '1' },
      { key: 'B', value: '2' },
      { key: 'C', value: '3' },
    ];
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.rangeOverflow).to.equal(true);
    expect(el.validationMessage).to.equal('Enter no more than 2 entries.');
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Maximum number of entries reached: 2.');

    // Custom error layers on top of intrinsic errors and clears via resetValidity().
    el.setCustomValidity('Server rejected config');
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.customError).to.equal(true);
    expect(el.validationMessage).to.equal('Server rejected config');
    el.resetValidity();
    expect(el.validity.customError).to.equal(false);
    expect(el.validity.rangeOverflow).to.equal(true);

    // Blank max-entries attribute preserves the default of 100.
    el.setAttribute('max-entries', '   ');
    await el.updateComplete;
    expect(el.maxEntries).to.equal(100);
    expect(el.checkValidity()).to.equal(true);
  });

  it('restores default value or initial entries on formResetCallback while preserving setCustomValidity', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-key-value-input
          id="attr-default"
          name="attr"
          value='{"INITIAL":"yes"}'
        ></lr-key-value-input>
        <lr-key-value-input
          id="prop-default"
          name="prop"
          allow-secret
          .entries=${[{ key: 'TOKEN', value: 'abc', secret: true }]}
        ></lr-key-value-input>
      </form>
    `);

    const attrEl = form.querySelector<LyraKeyValueInput>('#attr-default')!;
    const propEl = form.querySelector<LyraKeyValueInput>('#prop-default')!;

    // Reveal secret, mutate both, set custom validity on both.
    propEl.shadowRoot!.querySelector<HTMLButtonElement>('[part="secret-button"]')!.click();
    await propEl.updateComplete;
    expect(propEl.shadowRoot!.querySelector<HTMLInputElement>('[part="value-input"]')?.type).to.equal('text');

    attrEl.entries = [{ key: 'CHANGED', value: 'no' }];
    propEl.entries = [{ key: 'OTHER', value: 'zzz' }];
    attrEl.setCustomValidity('Keep attr custom error');
    propEl.setCustomValidity('Keep prop custom error');
    await attrEl.updateComplete;
    await propEl.updateComplete;

    form.reset();
    await attrEl.updateComplete;
    await propEl.updateComplete;

    expect(attrEl.value).to.equal('{"INITIAL":"yes"}');
    expect(attrEl.entries.map((entry) => entry.key)).to.deep.equal(['INITIAL']);
    expect(attrEl.validity.customError).to.equal(true);
    expect(attrEl.validationMessage).to.equal('Keep attr custom error');

    expect(propEl.value).to.equal('{"TOKEN":"abc"}');
    expect(propEl.entries[0]?.secret).to.equal(true);
    expect(propEl.shadowRoot!.querySelector<HTMLInputElement>('[part="value-input"]')?.type).to.equal('password');
    expect(propEl.validity.customError).to.equal(true);
    expect(propEl.validationMessage).to.equal('Keep prop custom error');
  });

  it('supports .env bulk paste into an empty key input bounded by maxEntries and announces count', async () => {
    const el = await fixture<LyraKeyValueInput>(html`
      <lr-key-value-input max-entries="3"></lr-key-value-input>
    `);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-button"]')!.click();
    await el.updateComplete;

    const addedKeys: string[] = [];
    let lrChangeCount = 0;
    el.addEventListener('lr-entry-add', (event) => addedKeys.push(event.detail.entry.key));
    el.addEventListener('lr-change', () => {
      lrChangeCount += 1;
    });

    const keyInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')!;
    const envPayload = [
      '# Database settings',
      '',
      'export DB_HOST=localhost # inline comment',
      'DB_PASS="p@ss\\n\\"word\\"\\t\\r\\\\\\x" # trailing comment',
      "SINGLE='verbatim\\nvalue' # trailing",
      'INVALID_LINE_WITHOUT_EQUALS',
      'FOURTH_OVER_LIMIT=ignored',
    ].join('\n');

    const pasteEvent = createPasteEvent(envPayload);
    keyInput.dispatchEvent(pasteEvent);
    await el.updateComplete;

    expect(pasteEvent.defaultPrevented).to.equal(true);
    expect(el.entries.length).to.equal(3);
    expect(el.entries[0]?.key).to.equal('DB_HOST');
    expect(el.entries[0]?.value).to.equal('localhost');
    expect(el.entries[1]?.key).to.equal('DB_PASS');
    expect(el.entries[1]?.value).to.equal('p@ss\n"word"\t\r\\\\x');
    expect(el.entries[2]?.key).to.equal('SINGLE');
    expect(el.entries[2]?.value).to.equal('verbatim\\nvalue');
    expect(addedKeys).to.deep.equal(['DB_HOST', 'DB_PASS', 'SINGLE']);
    expect(lrChangeCount).to.equal(1);

    const sink = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`);
    expect(sink?.textContent?.includes('Added 3 entries.')).to.equal(true);

    // Pasting a single valid entry alongside a comment exercises singular plural form.
    el.maxEntries = 10;
    el.entries = [{ key: '', value: '' }];
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')!.dispatchEvent(createPasteEvent('# header\nSOLO=1'));
    await el.updateComplete;
    expect(el.entries.map((entry) => `${entry.key}=${entry.value}`)).to.deep.equal(['SOLO=1']);
    expect(sink?.textContent?.includes('Added 1 entry.')).to.equal(true);

    // Pasting when target row has a value preserves that row and inserts after it.
    el.entries = [{ key: '', value: 'keep-me' }];
    await el.updateComplete;
    const keyInput2 = el.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')!;
    keyInput2.dispatchEvent(createPasteEvent('A=1\nB=2'));
    await el.updateComplete;
    expect(el.entries.map((entry) => `${entry.key}=${entry.value}`)).to.deep.equal(['=keep-me', 'A=1', 'B=2']);

    // Single-line paste, comments-only paste, non-empty key, or at-limit paste do not intercept.
    el.entries = [{ key: 'EXISTING', value: '1' }, { key: '', value: '' }];
    await el.updateComplete;
    const inputs = el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="key-input"]');
    const nonEmptyPaste = createPasteEvent('X=1\nY=2');
    inputs[0]!.dispatchEvent(nonEmptyPaste);
    expect(nonEmptyPaste.defaultPrevented).to.equal(false);

    const singleLinePaste = createPasteEvent('ONLY=one');
    inputs[1]!.dispatchEvent(singleLinePaste);
    expect(singleLinePaste.defaultPrevented).to.equal(false);

    const commentOnlyPaste = createPasteEvent('# only comments\n# second line');
    inputs[1]!.dispatchEvent(commentOnlyPaste);
    expect(commentOnlyPaste.defaultPrevented).to.equal(false);

    el.maxEntries = 1;
    el.entries = [{ key: 'ONE', value: '1' }, { key: '', value: 'existing-val' }];
    await el.updateComplete;
    const atLimitInput = el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="key-input"]')[1]!;
    const atLimitPaste = createPasteEvent('Z=9\nW=8');
    atLimitInput.dispatchEvent(atLimitPaste);
    expect(atLimitPaste.defaultPrevented).to.equal(false);

    // Missing clipboardData, readonly row, and readonly host do not intercept paste.
    el.maxEntries = 10;
    el.entries = [{ key: '', value: '', readonly: true }, { key: '', value: '' }];
    await el.updateComplete;
    const roAndWritable = el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="key-input"]');
    const roRowPaste = createPasteEvent('R=1\nS=2');
    roAndWritable[0]!.dispatchEvent(roRowPaste);
    expect(roRowPaste.defaultPrevented).to.equal(false);

    const noClipEvent = new Event('paste', { bubbles: true, cancelable: true, composed: true });
    roAndWritable[1]!.dispatchEvent(noClipEvent);
    expect(noClipEvent.defaultPrevented).to.equal(false);

    el.readonly = true;
    await el.updateComplete;
    const roHostPaste = createPasteEvent('R=1\nS=2');
    roAndWritable[1]!.dispatchEvent(roHostPaste);
    expect(roHostPaste.defaultPrevented).to.equal(false);
  });

  it('survives removeAttribute() on every string attribute and normalizes invalid closed-set values', async () => {
    const el = await fixture<LyraKeyValueInput>(html`
      <lr-key-value-input
        label="Vars"
        hint="Help"
        error-text="Err"
        key-placeholder="K"
        value-placeholder="V"
        key-pattern="[A-Z]+"
        aria-label="Custom"
        name="vars"
        value='{"A":"1"}'
        value-format="env"
        size="l"
        appearance="filled"
        label-display="hidden"
        label-placement="start"
        max-entries="10"
      ></lr-key-value-input>
    `);

    for (const attr of [
      'label',
      'hint',
      'error-text',
      'key-placeholder',
      'value-placeholder',
      'key-pattern',
      'aria-label',
      'name',
      'value',
      'value-format',
      'size',
      'appearance',
      'label-display',
      'label-placement',
      'max-entries',
    ]) {
      el.removeAttribute(attr);
      await el.updateComplete;
    }

    expect(el.valueFormat).to.equal('json');
    expect(el.size).to.equal('m');
    expect(el.appearance).to.equal('outlined');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.maxEntries).to.equal(100);

    // Invalid closed-set attributes and direct untyped property writes normalize and repair DOM attributes.
    el.setAttribute('value-format', 'yaml');
    el.setAttribute('size', 'enormous');
    el.setAttribute('appearance', 'neon');
    el.setAttribute('label-display', 'gone');
    el.setAttribute('label-placement', 'bottom');
    await el.updateComplete;
    expect(el.valueFormat).to.equal('json');
    expect(el.getAttribute('value-format')).to.equal('json');
    expect(el.size).to.equal('m');
    expect(el.appearance).to.equal('outlined');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');

    // Explicit empty string placeholders and aria-label opt-out stay empty without throwing.
    el.setAttribute('aria-label', '');
    el.setAttribute('key-placeholder', '');
    el.setAttribute('value-placeholder', '');
    el.entries = [{ key: '', value: '' }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('');
    expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')?.placeholder).to.equal('');
    expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="value-input"]')?.placeholder).to.equal('');
  });

  it('guards against hostile inputs: revoked proxy, throwing getters, sparse Array(1e7), cycles, and __proto__', async () => {
    const el = await fixture<LyraKeyValueInput>(html`<lr-key-value-input></lr-key-value-input>`);

    // Revoked proxy
    const revoked = Proxy.revocable([{ key: 'A', value: '1' }], {});
    revoked.revoke();
    el.entries = revoked.proxy as unknown as readonly LyraKeyValueEntry[];
    await el.updateComplete;
    expect(el.entries.length).to.equal(0);

    // Throwing getters inside array and record are skipped without ever invoking the getter
    let getterCalls = 0;
    const throwingRecord: Record<string, unknown> = { key: 'OK' };
    Object.defineProperty(throwingRecord, 'value', {
      enumerable: true,
      get() {
        getterCalls += 1;
        throw new Error('boom');
      },
    });
    const throwingArray: unknown[] = [{ key: 'GOOD', value: '1' }, throwingRecord, { key: 123, value: 'bad' }, { key: 'NOVAL', value: 42 }, { key: 'OMITVAL' }];
    el.entries = throwingArray as unknown as readonly LyraKeyValueEntry[];
    await el.updateComplete;
    expect(getterCalls).to.equal(0);
    expect(el.entries.map((entry) => `${entry.key}=${entry.value}`)).to.deep.equal(['GOOD=1', 'OK=', 'OMITVAL=']);

    // Sparse Array(1e7)
    const sparse = new Array<LyraKeyValueEntry>(1e7);
    sparse[0] = { key: 'FIRST', value: 'yes' };
    el.entries = sparse;
    await el.updateComplete;
    expect(el.entries.length).to.equal(1);
    expect(el.entries[0]?.key).to.equal('FIRST');

    // Cyclic object and __proto__ payload
    const cyclic: Record<string, unknown> = { key: 'CYC', value: 'ok' };
    cyclic['self'] = cyclic;
    el.entries = [cyclic as unknown as LyraKeyValueEntry];
    await el.updateComplete;
    expect(el.entries.length).to.equal(1);

    el.value = '{"__proto__":{"polluted":true},"SAFE":"ok"}';
    await el.updateComplete;
    expect(({} as Record<string, unknown>)['polluted']).to.equal(undefined);
    expect(el.entries.map((entry) => entry.key)).to.deep.equal(['SAFE']);

    // String value keyed by __proto__ serializes safely via null-prototype record without pollution.
    el.entries = [{ key: '__proto__', value: 'harmless' }];
    await el.updateComplete;
    expect(({} as Record<string, unknown>)['harmless']).to.equal(undefined);
    expect(el.value).to.equal('{"__proto__":"harmless"}');

    // Duplicate IDs in caller entries get deduplicated automatically.
    el.entries = [
      { id: 'dup', key: 'A', value: '1' },
      { id: 'dup', key: 'B', value: '2' },
    ];
    await el.updateComplete;
    expect(el.entries[0]?.id).to.equal('dup');
    expect(el.entries[1]?.id).to.not.equal('dup');
  });

  it('supports label/hint/error slots, RTL direction, reduced motion, 320px stacking, and hit areas', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 320px; max-inline-size: 100%;" dir="rtl">
        <lr-key-value-input
          data-lr-motion="reduce"
          allow-disable
          allow-secret
          reorderable
          .entries=${[{ key: 'VERY_LONG_UNBROKEN_ENVIRONMENT_KEY_NAME_FOR_NARROW_VIEWPORT', value: 'value-with-long-unbroken-token-string-1234567890', secret: true }]}
        >
          <span slot="label">Slotted label</span>
          <span slot="hint">Slotted hint</span>
          <span slot="error">Slotted error</span>
        </lr-key-value-input>
      </div>
    `);
    const el = container.querySelector<LyraKeyValueInput>('lr-key-value-input')!;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="form-control-label"]')?.hasAttribute('hidden')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="hint"]')?.hasAttribute('hidden')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="error"]')?.hasAttribute('hidden')).to.equal(false);
    expect(getComputedStyle(el).direction).to.equal('rtl');

    // 320px container query stacks key and value inputs vertically with zero horizontal overflow.
    const keyInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="key-input"]')!;
    const valueInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="value-input"]')!;
    const keyRect = keyInput.getBoundingClientRect();
    const valueRect = valueInput.getBoundingClientRect();
    expect(valueRect.top).to.be.at.least(keyRect.bottom - 1);
    expect(el.scrollWidth).to.be.at.most(el.clientWidth + 1);

    // Hit-area floor on every interactive button part (>= 36px).
    for (const part of ['secret-button', 'move-up-button', 'move-down-button', 'remove-button', 'add-button']) {
      const btn = el.shadowRoot!.querySelector<HTMLElement>(`[part="${part}"]`)!;
      const rect = btn.getBoundingClientRect();
      expect(rect.width, `${part} width`).to.be.at.least(35.5);
      expect(rect.height, `${part} height`).to.be.at.least(35.5);
    }

    // Reduced motion zeroes transition on inputs.
    expect(getComputedStyle(keyInput).transitionDuration).to.equal('0s');

    // Disconnect re-masks revealed secrets and adoptedCallback runs cleanly.
    const secretBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="secret-button"]')!;
    secretBtn.click();
    await el.updateComplete;
    expect(valueInput.type).to.equal('text');
    el.remove();
    container.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="value-input"]')?.type).to.equal('password');
    el.adoptedCallback();
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('covers model edge cases: pattern cache eviction, non-array snapshots, truncation, and reorder bounds', () => {
    let seq = 0;
    const next = () => `id-${++seq}`;
    expect(snapshotKeyValueEntries('not-an-array', next).length).to.equal(0);
    expect(snapshotKeyValueEntries([], next).length).to.equal(0);
    expect(snapshotKeyValueEntries([null, 42, { key: 99 }], next).length).to.equal(0);
    expect(parseSerializedValue(null, 'json', next).length).to.equal(0);
    expect(parseSerializedValue('{}', 'json', next).length).to.equal(0);
    expect(parseSerializedValue('{"A":"1","B":"2"}', 'json', next, 1).length).to.equal(1);
    expect(parseSerializedValue('not-json-no-equals', 'json', next).length).to.equal(0);
    expect(parseSerializedValue('   ', 'env', next).length).to.equal(0);
    expect(parseSerializedValue('A=1\n' + 'x'.repeat(600_000), 'env', next).length).to.equal(1);
    expect(parseEnvText('').length).to.equal(0);
    expect(parseEnvText('A=1\nB=2', 1).length).to.equal(1);
    expect(parseEnvText('A="unterminated').length).to.equal(1);
    expect(parseEnvText('A="unterminated')[0]?.value).to.equal('unterminated');
    expect(parseEnvText('=missing-key\n   =spaces\nVALID=ok#hash').map((p) => `${p.key}=${p.value}`)).to.deep.equal(['VALID=ok#hash']);
    expect(parseEnvText('K=' + 'v'.repeat(600_000)).length).to.equal(1);
    for (const [text, expected] of [
      ['TLS_KEY="-----BEGIN-----\r\nabc\r\nZg==\r\n-----END-----" # key\r\nPORT=80', [['TLS_KEY', '-----BEGIN-----\nabc\nZg==\n-----END-----'], ['PORT', '80']]],
      ["A='one\ntwo'\nB=2", [['A', 'one\ntwo'], ['B', '2']]],
      // Without a closing quote that ends its line, the value ends with the line.
      ['A="one\nB=2', [['A', 'one'], ['B', '2']]],
      ['A="one\nB="2"\nC=3', [['A', 'one'], ['B', '2'], ['C', '3']]],
    ] as const) expect(parseEnvText(text).map(({ key, value }) => [key, value]), text).to.deep.equal(expected);
    expect(serializeKeyValueEntries([], 'json')).to.equal('');

    const rows = snapshotKeyValueEntries([{ key: 'A', value: '1' }, { key: 'B', value: '2' }], next);
    expect(reorderKeyValueRows(rows, -1, 0)).to.equal(rows);
    expect(reorderKeyValueRows(rows, 0, 0)).to.equal(rows);
    expect(reorderKeyValueRows(rows, 0, 5)).to.equal(rows);
    expect(reorderKeyValueRows(rows, 0, 1).map((r) => r.key)).to.deep.equal(['B', 'A']);

    // Exercise pattern cache eviction (> 128 distinct patterns).
    for (let index = 0; index < 132; index += 1) {
      expect(compileKeyPattern(`^KEY_${index}$`) !== null).to.equal(true);
    }
    expect(compileKeyPattern('')).to.equal(null);
    expect(compileKeyPattern('(a)\\1')).to.equal(null);

    // A nested or ambiguous repeat still answers at once for a long key that fails at its end.
    for (const pattern of ['((a)+)+', '(a{1,2})+', '(a|aa)+', `${'a?'.repeat(28)}a{28}`]) {
      const compiled = compileKeyPattern(pattern)!;
      const start = performance.now();
      expect(compiled.test(`${'a'.repeat(2_000)}!`), pattern).to.equal(false);
      expect(compiled.test('a'.repeat(28)), pattern).to.equal(true);
      expect(performance.now() - start, pattern).to.be.lessThan(1_000);
    }
  });

  it('uses an interactive label for .enable-cell, exposes required description, and restores JSON defaults in env format', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-key-value-input
          name="cfg"
          label="Config"
          required
          allow-disable
          value='{"FOO":"bar","URL":"https://a?x=1"}'
          value-format="env"
        ></lr-key-value-input>
      </form>
    `);
    const el = form.querySelector<LyraKeyValueInput>('lr-key-value-input')!;
    await el.updateComplete;

    // Interactive label wrapper around enable-checkbox meets >= 36px hit area and toggles checkbox on click.
    const enableCell = el.shadowRoot!.querySelector<HTMLElement>('.enable-cell')!;
    expect(enableCell.localName).to.equal('label');
    const cellRect = enableCell.getBoundingClientRect();
    expect(cellRect.width).to.be.at.least(35.5);
    expect(cellRect.height).to.be.at.least(35.5);
    const checkbox = enableCell.querySelector<HTMLInputElement>('[part="enable-checkbox"]')!;
    expect(checkbox.checked).to.equal(true);
    enableCell.click();
    await el.updateComplete;
    expect(el.entries[0]?.enabled).to.equal(false);

    // form.reset() restores JSON default attribute cleanly even when value-format="env".
    el.entries = [];
    await el.updateComplete;
    expect(el.entries.length).to.equal(0);
    form.reset();
    await el.updateComplete;
    expect(el.entries.map((entry) => `${entry.key}=${entry.value}`)).to.deep.equal([
      'FOO=bar',
      'URL=https://a?x=1',
    ]);

    // Unexposed required description is attached to [part="base"] and deduplicates against matching error-text.
    el.entries = [];
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.getAttribute('aria-describedby')).to.include('kv-required');
    expect(el.shadowRoot!.querySelector('#kv-required')?.textContent?.trim()).to.equal(
      el.validationMessage,
    );
    el.errorText = el.validationMessage;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('#kv-required') === null).to.equal(true);
    el.errorText = 'Server error';
    await el.updateComplete;
    expect(base.getAttribute('aria-describedby')).to.include('kv-required');
    expect(base.getAttribute('aria-describedby')).to.include('kv-error');
  });

  it('supports canonical reorderable without legacy reflection and keeps deprecated allow-reorder working', async () => {
    const ALLOW_REORDER = { tag: 'lr-key-value-input', kind: 'property', name: 'allowReorder' } as const;
    const cleanWarnings = await captureDeprecationWarnings([ALLOW_REORDER], async () => {
      const el = await fixture<LyraKeyValueInput>(html`
        <lr-key-value-input reorderable .entries=${[{ key: 'A', value: '1' }, { key: 'B', value: '2' }]}></lr-key-value-input>
      `);
      expect([el.reorderable, el.allowReorder]).to.deep.equal([true, true]);
      expect(el.hasAttribute('reorderable')).to.equal(true);
      expect(el.hasAttribute('allow-reorder')).to.equal(false);
      expect(el.shadowRoot!.querySelectorAll('[part="move-up-button"]').length).to.equal(2);
      el.reorderable = false;
      await el.updateComplete;
      expect([el.hasAttribute('reorderable'), el.hasAttribute('allow-reorder')]).to.deep.equal([false, false]);
    });
    expect(cleanWarnings).to.have.length(0);

    const aliasWarnings = await captureDeprecationWarnings([ALLOW_REORDER], async () => {
      const el = await fixture<LyraKeyValueInput>(html`
        <lr-key-value-input allow-reorder .entries=${[{ key: 'A', value: '1' }, { key: 'B', value: '2' }]}></lr-key-value-input>
      `);
      expect([el.reorderable, el.allowReorder]).to.deep.equal([true, true]);
      expect(el.shadowRoot!.querySelectorAll('[part="move-up-button"]').length).to.equal(2);
      el.allowReorder = false;
      await el.updateComplete;
      expect(el.reorderable).to.equal(false);
    });
    expect(aliasWarnings.map((warning) => warning.key)).to.deep.equal(['lyra-deprecated:lr-key-value-input:property:allowReorder']);
  });

  it('keeps cross-realm iframe focus, blur, reorder repair, and enable-checkbox attributes safe', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const frameDoc = iframe.contentDocument!;
      const el = document.createElement('lr-key-value-input') as LyraKeyValueInput;
      el.allowDisable = true;
      el.reorderable = true;
      el.entries = [
        { key: 'FIRST', value: '1', enabled: false },
        { key: 'SECOND', value: '2', enabled: true },
      ];
      frameDoc.body.append(frameDoc.adoptNode(el));
      await el.updateComplete;

      // Disabled row checkbox does not serialize a literal checked="false" attribute.
      const checkboxes = el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="enable-checkbox"]');
      expect(checkboxes[0]?.checked).to.equal(false);
      expect(checkboxes[0]?.getAttribute('checked')).to.equal(null);
      expect(checkboxes[1]?.checked).to.equal(true);

      let hostFocus = 0;
      let hostBlur = 0;
      el.addEventListener('focus', () => { hostFocus += 1; });
      el.addEventListener('blur', () => { hostBlur += 1; });

      const keyInputs = () => el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="key-input"]');
      const valueInputs = () => el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="value-input"]');

      keyInputs()[0]!.focus();
      expect(hostFocus).to.equal(1);
      expect(hostBlur).to.equal(0);

      // Internal focus moves across iframe controls suppress duplicate host blur/focus.
      valueInputs()[0]!.focus();
      expect(hostFocus).to.equal(1);
      expect(hostBlur).to.equal(0);

      // Keyboard reorder inside iframe preserves focus on the moved row's value-input via cross-realm focusedRowPosition().
      valueInputs()[0]!.dispatchEvent(
        new frameDoc.defaultView!.KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true }),
      );
      await el.updateComplete;
      expect(el.entries.map((entry) => entry.key)).to.deep.equal(['SECOND', 'FIRST']);
      expect(shadowFocusTarget(el) === valueInputs()[1]).to.equal(true);

      // Host blur() works across iframe realm.
      hostBlur = 0;
      el.blur();
      expect(shadowFocusTarget(el) === null).to.equal(true);
      expect(hostBlur).to.equal(1);
    } finally {
      iframe.remove();
    }
  });
});

it('reports entries cut from a JSON object or .env text given as value', async () => {
  const count = 1_002;
  const object = JSON.stringify(Object.fromEntries(Array.from({ length: count }, (_, i) => [`K${i}`, String(i)])));
  const env = ['# note', ...Array.from({ length: count }, (_, i) => `export K${i}=${i}`), '', '# end = x'].join('\n');
  const model = (text: string, limit?: number) => {
    let loss: unknown;
    let id = 0;
    const rows = parseSerializedValue(text, 'json', () => `r${id++}`, limit, null, (report) => { loss = report; });
    return [rows.length, loss];
  };
  for (const text of [object, env]) {
    expect(model(text, 1_000)).to.deep.equal([1_000, { kept: 'oldest', retained: 1_000, source: count }]);
    expect(model(text)).to.deep.equal([count, undefined]);
  }
  // An omitted quoted value over several lines is one entry, whatever its lines look like.
  expect(model('A=1\nTEXT="one\nB=2\nC=3" # note\nD=4', 1)).to.deep.equal([1, { kept: 'oldest', retained: 1, source: 3 }]);
  const form = await fixture<HTMLFormElement>(html`<form><lr-key-value-input name="settings"
    .strings=${{ envListLimit: 'Kept {count}, omitted {omitted}' }}></lr-key-value-input></form>`);
  const el = form.querySelector('lr-key-value-input')!;
  const note = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent;
  el.value = '{"A":"1","B":null}';
  await el.updateComplete;
  expect([form.checkValidity(), note()]).to.deep.equal([false, 'Kept 1, omitted 1']);
  el.value = '{"A":"1","B":2,"C":true}';
  await el.updateComplete;
  expect([form.checkValidity(), note()]).to.deep.equal([true, undefined]);
});

it('keeps the line breaks of a value when its one-line field is edited', async () => {
  for (const [value, typed, expected] of [
    ['one\ntwo', 'onetwo!', 'one\ntwo!'],
    ['one\ntwo', 'ontwo', 'on\ntwo'],
    ['a\r\nb\nc', 'abXc', 'a\r\nb\nXc'],
    ['one\ntwo\n', 'xyz', 'xyz'],
    ['one\ntwo\n', '', ''],
    ['one\ntwo', 'onetwo', 'one\ntwo'],
    ['plain', 'plan', 'plan'],
  ] as const) expect(editShownValue(value, typed), typed).to.equal(expected);

  const el = await fixture<LyraKeyValueInput>(html`<lr-key-value-input .entries=${[{ key: 'PEM', value: 'one\ntwo' }]}></lr-key-value-input>`);
  const field = el.shadowRoot!.querySelector<HTMLInputElement>('[part="value-input"]')!;
  field.focus();
  field.setSelectionRange(3, 3);
  await sendKeys({ type: 'X' });
  await el.updateComplete;
  expect([field.value, field.selectionStart, el.entries[0]!.value]).to.deep.equal(['oneXtwo', 4, 'one\nXtwo']);
  field.blur();
  expect(JSON.parse(el.value)).to.deep.equal({ PEM: 'one\nXtwo' });
  // Text that replaces the whole value is taken as typed, also where it begins like the old one.
  field.focus();
  field.select();
  await sendKeys({ type: 'one!' });
  await el.updateComplete;
  field.blur();
  expect(JSON.parse(el.value)).to.deep.equal({ PEM: 'one!' });
});

it('tells how many entries of a value or a paste were cut', async () => {
  const el = await fixture<LyraKeyValueInput>(html`<lr-key-value-input value-format="env" max-entries="2"
    .strings=${{ envListLimit: 'Kept {count}, omitted {omitted}' }}></lr-key-value-input>`);
  const note = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent;
  el.value = `A=1\nB="${'x'.repeat(600_000)}"`;
  await el.updateComplete;
  expect([note(), el.checkValidity()]).to.deep.equal(['Kept 2, omitted 1', false]);
  el.entries = [{ key: '', value: '' }];
  await el.updateComplete;
  expect(note()).to.equal(undefined);
  el.shadowRoot!.querySelector('[part="key-input"]')!.dispatchEvent(createPasteEvent('A=1\nB=2\nC=3\nD=4'));
  await el.updateComplete;
  expect([note(), el.entries.length]).to.deep.equal(['Kept 2, omitted 2', 2]);
});
