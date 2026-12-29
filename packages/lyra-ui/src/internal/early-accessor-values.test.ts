import { expect } from '@open-wc/testing';
import { inNewPage } from '../../test/new-page.js';

/** Upgrades `markup` after `early` ran on its element `el`, and returns `read` as JSON. */
const upgraded = (tags: string, markup: string, early: string, read: string): Promise<unknown> => inNewPage(`
  document.body.innerHTML = ${JSON.stringify(markup)};
  const el = document.querySelector('[data-el]');
  ${early};
  for (const tag of ${JSON.stringify(tags.split(' '))}) await load('components/lr-' + tag + '.ts');
  await settle(el);
  return JSON.parse(JSON.stringify(${read} ?? null));
`);

/** Attributes that the element rewrites while it is upgraded, and a property set before that. */
const REWRITTEN: [string, string, string, unknown][] = [
  ['input', 'name=""', 'name', 'email'],
  ['button', 'name=""', 'name', 'action'],
  ['radio', 'name=""', 'name', 'plan'],
  ['input', 'custom-error=""', 'customError', 'Taken'],
  ['radio', 'custom-error=""', 'customError', 'Taken'],
  ['slider', 'value="010"', 'defaultValue', 40],
  ['rating', 'default-value="03"', 'defaultValue', 4],
  ['token-input', 'value=" a , b "', 'defaultValue', ['x']],
  ['radio-group', 'default-value="a"', 'defaultValue', 'b'],
  ['badge', 'variant="primary" pill', 'variant', 'danger'],
  ['avatar', 'size="huge" label="A"', 'size', 'xl'],
  ['alert', 'variant="info"', 'variant', 'danger'],
  ['toggle-group', 'selection-mode="none" label="A"', 'selectionMode', 'multiple'],
  ['input', 'type="unknown" name="" value="a"', 'type', 'email'],
];

describe('a property set before the definition', () => {
  for (const [tag, attributes, property, early] of REWRITTEN) {
    it(`wins over ${attributes} on lr-${tag}`, async () => {
      const markup = `<lr-${tag} data-el ${attributes}></lr-${tag}>`;
      expect(await upgraded(tag, markup, `el.${property} = ${JSON.stringify(early)}`, `el.${property}`)).to.deep.equal(early);
    });
  }
});

const DAY = 'new Date(2026, 4, 15)';
const RANGE = `{ from: ${DAY}, to: new Date(2026, 4, 20) }`;
/** Component, attributes, content, accessor, value (source text), what to read (source text), expected. */
const VIEWS: [string, string, string, string, string, string, unknown][] = [
  ['input', 'type="date"', '', 'valueAsDate', 'new Date(Date.UTC(2026, 4, 15))', 'el.value', '2026-05-15'],
  ['input', 'type="date"', '', 'valueAsLocalDate', DAY, 'el.value', '2026-05-15'],
  ['input', '', '', 'valueAsNumber', '42; el.type = "number"', 'el.value', '42'],
  ['input', '', '', 'valueAsNumber', '42', '[el.value, !!el.input]', ['', true]],
  ['input', '', '', 'inputmode', '"numeric"', 'el.inputMode', 'numeric'],
  ['input', '', '', 'selectionStart', '1', 'el.selectionStart', 0],
  ['number-input', '', '', 'valueAsNumber', '42; el.type = "text"', '[el.value, el.type]', ['42', 'number']],
  ['date-input', '', '', 'valueAsDate', DAY, 'el.value', '2026-05-15'],
  ['date-input', '', '', 'valueAsRange', `${RANGE}; el.mode = "range"`, 'el.value', '2026-05-15/2026-05-20'],
  ['date-picker', '', '', 'valueAsDate', DAY, 'el.value', '2026-05-15'],
  ['date-picker', 'mode="range"', '', 'selection', RANGE, 'el.value', '2026-05-15/2026-05-20'],
  ['time-input', '', '', 'valueAsNumber', '3600000', 'el.value', '01:00'],
  ['period-picker', '', '', 'valueAsDate', DAY, 'el.value', 'day:2026-05-15'],
  ['known-date', '', '', 'valueAsDate', DAY, 'el.value', '2026-05-15'],
  ['slider', '', '', 'valueAsNumber', '40', 'el.value', 40],
  ['slider', '', '', 'valueAsString', '"40"', 'el.value', 40],
  ['phone-input', '', '', 'inputmode', '"numeric"', 'el.inputMode', 'numeric'],
  ['data-grid', '', '', 'selectedRows', '[{ id: 2 }]; el.selectedRows = [(el.data = [{ id: 1 }, { id: 2 }])[1]]; el.rowKey = "id"', 'el.selectedRowKeys', [2]],
  ['combobox option', 'label="A"', '<lr-option value="a">A</lr-option><lr-option value="b">B</lr-option>', 'selectedRows', '[{ value: "b", label: "B" }]', 'el.value', 'b'],
  ['combobox option', 'label="A"', '<lr-option value="a">A</lr-option>', 'inputValue', '"ab"', '[el.inputValue, el.input.value]', ['ab', 'ab']],
  ['select option', 'label="A"', '<lr-option value="a">A</lr-option><lr-option value="b">B</lr-option>', 'selectedOptions', '[el.children[1]]', 'el.value', 'b'],
  ['time-range', '', '', 'form', '"other"; document.body.append(Object.assign(document.createElement("form"), { id: "other" }))', 'el.form?.id', 'other'],
  ['page', '', '', 'disableSticky', '"header"', 'el.getAttribute("disable-sticky")', 'header'],
  ['av-player', 'src="/a.mp4" kind="video" label="A"', '', 'currentTime', '5', 'el.currentTime', 5],
  // As after the definition, a write before the submenu exists opens nothing.
  ['menu-item menu', '', 'A<lr-menu slot="submenu" label="Sub"><lr-menu-item>B</lr-menu-item></lr-menu>', 'submenuOpen', 'true', '[el.submenuOpen, (el.submenuOpen = true, el.submenuOpen)]', [false, true]],
];

describe('an accessor of other state set before the definition', () => {
  for (const [tags, attributes, content, accessor, value, read, expected] of VIEWS) {
    const [tag] = tags.split(' ');
    it(`lr-${tag} ${attributes} applies ${accessor} = ${value}`, async () => {
      expect(await upgraded(tags, `<lr-${tag} data-el ${attributes}>${content}</lr-${tag}>`,
        `el.${accessor} = ${value}`, `[Object.hasOwn(el, '${accessor}'), ${read}]`)).to.deep.equal([false, expected]);
    });
  }
});

for (const [name, early, shown] of [
  ['keypad', 'el.keypad = true', '!!el.shadowRoot.querySelector("[part=keypad]")'],
  ['mask', 'el.mask = "999-999"; el.value = "123456"', 'el.input.value === "123-456"'],
] as const) {
  it(`lr-input loads the code for a ${name} set before the definition`, async () => {
    expect(await upgraded('input', '<lr-input data-el></lr-input>', early, `await (async () => {
      for (let turn = 0; turn < 100 && !(${shown}); turn += 1) await new Promise((resolve) => setTimeout(resolve, 30));
      return ${shown};
    })()`)).to.equal(true);
  });
}
