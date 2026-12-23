import { expect, fixture, nextFrame } from '@open-wc/testing';
import '../lr-button.js';
import '../lr-checkbox.js';
import '../lr-checkbox-group.js';
import '../lr-code-editor.js';
import '../lr-color-picker.js';
import '../lr-combobox.js';
import '../lr-currency-picker.js';
import '../lr-date-input.js';
import '../lr-date-picker.js';
import '../lr-date-time-input.js';
import '../lr-duration-input.js';
import '../lr-emoji-picker.js';
import '../lr-icon-button.js';
import '../lr-input.js';
import '../lr-key-value-input.js';
import '../lr-locale-picker.js';
import '../lr-markdown-editor.js';
import '../lr-number-input.js';
import '../lr-option.js';
import '../lr-otp-input.js';
import '../lr-period-picker.js';
import '../lr-phone-input.js';
import '../lr-radio.js';
import '../lr-radio-group.js';
import '../lr-recurrence-input.js';
import '../lr-rubric-form.js';
import '../lr-search-query-input.js';
import '../lr-select.js';
import '../lr-signature-pad.js';
import '../lr-slider.js';
import '../lr-swatch-picker.js';
import '../lr-switch.js';
import '../lr-textarea.js';
import '../lr-time-input.js';
import '../lr-time-range.js';
import '../lr-time-zone-picker.js';
import '../lr-toggle.js';
import '../lr-toggle-group.js';
import '../lr-token-input.js';
import '../lr-transfer-list.js';
import '../lr-tree-select.js';

type Control = HTMLElement & {
  updateComplete: Promise<unknown>;
  value?: unknown;
  checked?: boolean;
  disabled?: boolean;
  open?: boolean;
  show?: () => void;
};

const OPTIONS = '<lr-option value="a">Apple</lr-option><lr-option value="b">Banana</lr-option>';

/** Markup of a populated control, and the properties a plain attribute cannot carry. */
const CASES: ReadonlyArray<readonly [markup: string, properties?: Record<string, unknown>]> = [
  ['<lr-button value="go">Go</lr-button>'],
  ['<lr-checkbox checked>Terms</lr-checkbox>'],
  ['<lr-checkbox-group><lr-checkbox value="a" checked>A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox></lr-checkbox-group>'],
  ['<lr-code-editor value="const a = 1;"></lr-code-editor>'],
  ['<lr-color-picker value="#336699" opacity></lr-color-picker>'],
  [`<lr-combobox value="a" with-clear>${OPTIONS}</lr-combobox>`],
  [`<lr-combobox multiple allow-create>${OPTIONS}</lr-combobox>`, { value: ['a'] }],
  ['<lr-currency-picker value="EUR"></lr-currency-picker>'],
  ['<lr-date-input value="2026-03-04" with-clear></lr-date-input>'],
  ['<lr-date-picker value="2026-03-04"></lr-date-picker>'],
  ['<lr-date-time-input value="2026-03-04T10:30"></lr-date-time-input>'],
  ['<lr-duration-input value="90"></lr-duration-input>'],
  ['<lr-emoji-picker></lr-emoji-picker>', { groups: [{ key: 't', label: 'Test', emojis: [{ emoji: '😀', name: 'Smile' }, { emoji: '😁', name: 'Grin' }] }] }],
  ['<lr-icon-button label="Close" name="close"></lr-icon-button>'],
  ['<lr-input value="text" with-clear></lr-input>'],
  ['<lr-input type="password" value="secret" password-toggle></lr-input>'],
  ['<lr-key-value-input allow-reorder></lr-key-value-input>', { value: [{ key: 'a', value: '1' }, { key: 'b', value: '2' }] }],
  ['<lr-locale-picker value="en" searchable without-flags></lr-locale-picker>', { locales: ['en', 'fr', 'de'] }],
  ['<lr-markdown-editor value="# Title"></lr-markdown-editor>'],
  ['<lr-number-input value="4" min="0" max="10"></lr-number-input>'],
  ['<lr-otp-input value="12" length="4"></lr-otp-input>'],
  ['<lr-period-picker></lr-period-picker>', { value: { start: '2026-01-01', end: '2026-01-31', granularity: 'month' } }],
  ['<lr-phone-input value="+35220202020"></lr-phone-input>'],
  ['<lr-radio-group value="s"><lr-radio value="s">S</lr-radio><lr-radio value="m">M</lr-radio></lr-radio-group>'],
  ['<lr-recurrence-input value="0 9 * * 1"></lr-recurrence-input>'],
  ['<lr-rubric-form></lr-rubric-form>', { keys: [{ key: 'q', type: 'score', min: 1, max: 3 }, { key: 'c', type: 'category', options: [{ value: 'x' }, { value: 'y' }] }] }],
  ['<lr-search-query-input></lr-search-query-input>', { value: 'plain text' }],
  [`<lr-select value="a" with-clear>${OPTIONS}</lr-select>`],
  [`<lr-select multiple>${OPTIONS}</lr-select>`, { value: ['a'] }],
  ['<lr-signature-pad></lr-signature-pad>'],
  ['<lr-slider value="5" min="0" max="10"></lr-slider>'],
  ['<lr-swatch-picker value="#ff0000"></lr-swatch-picker>', { items: [{ value: '#ff0000', label: 'Red' }, { value: '#00ff00', label: 'Green' }] }],
  ['<lr-switch checked>Alerts</lr-switch>'],
  ['<lr-textarea value="notes" with-count maxlength="20"></lr-textarea>'],
  ['<lr-time-input value="10:30" with-clear></lr-time-input>'],
  ['<lr-time-range></lr-time-range>'],
  ['<lr-time-zone-picker value="Europe/Paris"></lr-time-zone-picker>'],
  ['<lr-time-zone-picker trigger-display="compact" value="Europe/Paris"></lr-time-zone-picker>'],
  ['<lr-toggle-group><lr-toggle value="a" pressed>A</lr-toggle><lr-toggle value="b">B</lr-toggle></lr-toggle-group>'],
  ['<lr-token-input></lr-token-input>', { value: ['one', 'two'] }],
  ['<lr-transfer-list allow-reorder></lr-transfer-list>', { items: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], value: ['a'] }],
  ['<lr-tree-select></lr-tree-select>', { nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', children: [{ id: 'c', label: 'C' }] }], value: 'a' }],
];

const settle = async (el: Control): Promise<void> => {
  await el.updateComplete;
  await nextFrame();
  await el.updateComplete;
};
const state = (el: Control): string => JSON.stringify([el.value ?? null, el.checked ?? null]);
const nameOf = (markup: string): string => markup.slice(0, markup.indexOf('>') + 1);

async function mount(markup: string, properties: Record<string, unknown> = {}): Promise<{ root: HTMLElement; fieldset: HTMLFieldSetElement; el: Control }> {
  const id = 'subject';
  const root = await fixture<HTMLElement>(
    `<div><label for="${id}">Field</label><p id="help">Help</p><fieldset>${markup.replace('>', ` id="${id}" aria-describedby="help">`)}</fieldset></div>`,
  );
  const el = root.querySelector<Control>(`#${id}`)!;
  Object.assign(el, properties);
  await settle(el);
  return { root, fieldset: root.querySelector('fieldset')!, el };
}

/** Everything a user can press or type into, in the control's own shadow tree and its light children's. */
function surfaces(el: Control): Element[] {
  const roots = [el, ...el.children].map((node) => node.shadowRoot).filter((root) => root !== null);
  return roots.flatMap((root) => [...root.querySelectorAll('button, input, textarea, select, [role], [part~="surface"]')]);
}

describe('form controls across a disabled fieldset and another document', () => {
  for (const [markup, properties] of CASES) {
    it(`${nameOf(markup)} ignores input that arrives in the task it is disabled`, async () => {
      const { fieldset, el } = await mount(markup, properties);
      const before = state(el);
      const targets = surfaces(el);
      const changes: string[] = [];
      for (const type of ['change', 'lr-change']) el.addEventListener(type, () => changes.push(type));
      // A fieldset disables only form-associated elements; the others have a `disabled` of their own.
      const barrier = (el.constructor as { formAssociated?: boolean }).formAssociated ? fieldset : el;
      barrier.disabled = true;
      for (const target of targets) {
        for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Backspace', 'Delete', 'PageUp', '5']) {
          target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
        }
        target.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, cancelable: true, isPrimary: true, pointerId: 77, button: 0 }));
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
        window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 77 }));
      }
      expect(state(el), 'value while disabled').to.equal(before);
      expect(changes).to.deep.equal([]);
      await settle(el);
      expect(Boolean(el.open), 'stays closed').to.equal(false);
      barrier.disabled = false;
      await settle(el);
      expect(state(el), 'value once enabled again').to.equal(before);
    });

    it(`${nameOf(markup)} keeps its value through another document, open or closed`, async () => {
      const { root, fieldset, el } = await mount(markup, properties);
      const frame = document.createElement('iframe');
      root.append(frame);
      const before = state(el);
      for (const open of [false, true]) {
        if (open && 'open' in el) {
          el.focus();
          if (el.show) el.show(); else el.open = true;
          await settle(el);
        }
        frame.contentDocument!.body.append(el);
        await Promise.resolve();
        fieldset.append(el);
        await settle(el);
        expect(state(el)).to.equal(before);
        expect(el.isConnected && el.ownerDocument === document).to.equal(true);
      }
      if ('open' in el) el.open = false;
      el.remove();
      await settle(el);
      expect(state(el)).to.equal(before);
    });
  }
});

it('empties a text value written as null', async () => {
  for (const markup of ['<lr-button value="go">Go</lr-button>', '<lr-otp-input value="12"></lr-otp-input>', '<lr-color-picker value="#336699"></lr-color-picker>']) {
    const { el } = await mount(markup);
    el.value = null;
    await settle(el);
    expect(el.value, nameOf(markup)).to.equal('');
  }
});

describe('form controls before their first render', () => {
  const METHODS = ['focus', 'blur', 'click', 'hide', 'stepUp', 'stepDown', 'checkValidity', 'reportValidity', 'formResetCallback'];
  for (const [markup, properties] of CASES) {
    it(`${nameOf(markup)} accepts its methods before it is first rendered`, async () => {
      const template = document.createElement('div');
      template.innerHTML = markup;
      const el = document.importNode(template.firstElementChild!, true) as Control & Record<string, unknown>;
      Object.assign(el, properties);
      for (const method of METHODS) {
        const call = el[method];
        if (typeof call === 'function') expect(() => { call.call(el); }, method).to.not.throw();
      }
      const root = await fixture<HTMLElement>('<div></div>');
      root.append(el);
      await settle(el);
      expect(Boolean(el.open)).to.equal(false);
      expect((el.shadowRoot?.childElementCount ?? 0) > 0, 'renders once connected').to.equal(true);
    });
  }
});
