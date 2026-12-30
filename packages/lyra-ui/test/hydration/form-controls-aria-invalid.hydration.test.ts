import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import { nothing, type TemplateResult } from 'lit';
import type { LyraRichTextEditor } from '../../src/components/lr-rich-text-editor.js';

const VALID_GRAPH_VALUE = { startId: 'n1', direction: 'outbound', minHops: 1, maxHops: 2 } as const;
const TIME_ZONES = ['UTC', 'Europe/Paris'] as const;
const MESSAGE = 'Please check the entry';

interface Field {
  readonly id: string;
  readonly template: TemplateResult;
}

function fields(error: string | typeof nothing): readonly Field[] {
  return [
    { id: 'lr-checkbox', template: html`<lr-checkbox error-text=${error}>Accept</lr-checkbox>` },
    { id: 'lr-checkbox-group', template: html`<lr-checkbox-group label="Contact details" error-text=${error}></lr-checkbox-group>` },
    { id: 'lr-code-editor', template: html`<lr-code-editor label="Contact details" error-text=${error}></lr-code-editor>` },
    { id: 'lr-color-picker', template: html`<lr-color-picker label="Contact details" error-text=${error}></lr-color-picker>` },
    { id: 'lr-combobox', template: html`<lr-combobox label="Contact details" error-text=${error}></lr-combobox>` },
    { id: 'lr-country-picker', template: html`<lr-country-picker label="Contact details" hint="Hint text" error-text=${error}></lr-country-picker>` },
    { id: 'lr-currency-picker', template: html`<lr-currency-picker label="Contact details" hint="Hint text" error-text=${error}></lr-currency-picker>` },
    { id: 'lr-date-input', template: html`<lr-date-input label="Contact details" error-text=${error}></lr-date-input>` },
    { id: 'lr-date-time-input', template: html`<lr-date-time-input label="Contact details" error-text=${error}></lr-date-time-input>` },
    { id: 'lr-duration-input', template: html`<lr-duration-input label="Contact details" error-text=${error}></lr-duration-input>` },
    { id: 'lr-editable[editing]', template: html`<lr-editable editing label="Contact details" error-text=${error}></lr-editable>` },
    // Built-in data loads asynchronously. The cache and server-node adoption have their own fixture.
    { id: 'lr-emoji-picker', template: html`<lr-emoji-picker .groups=${[]} label="Contact details" error-text=${error}></lr-emoji-picker>` },
    { id: 'lr-file-input', template: html`<lr-file-input label="Contact details" error-text=${error}></lr-file-input>` },
    { id: 'lr-input', template: html`<lr-input label="Contact details" error-text=${error}></lr-input>` },
    { id: 'lr-known-date', template: html`<lr-known-date label="Contact details" error-text=${error}></lr-known-date>` },
    { id: 'lr-locale-picker', template: html`<lr-locale-picker without-flags label="Contact details" error-text=${error}></lr-locale-picker>` },
    { id: 'lr-markdown-editor', template: html`<lr-markdown-editor label="Contact details" error-text=${error}></lr-markdown-editor>` },
    { id: 'lr-model-select', template: html`<lr-model-select label="Contact details" error-text=${error}></lr-model-select>` },
    { id: 'lr-native-time-input', template: html`<lr-native-time-input label="Contact details" error-text=${error}></lr-native-time-input>` },
    { id: 'lr-number-input', template: html`<lr-number-input label="Contact details" error-text=${error}></lr-number-input>` },
    { id: 'lr-otp-input', template: html`<lr-otp-input label="Contact details" error-text=${error}></lr-otp-input>` },
    { id: 'lr-phone-input', template: html`<lr-phone-input label="Contact details" error-text=${error}></lr-phone-input>` },
    { id: 'lr-radio-group', template: html`<lr-radio-group label="Contact details" error-text=${error}></lr-radio-group>` },
    { id: 'lr-recurrence-input', template: html`<lr-recurrence-input locale="en" label="Contact details" preview-count="0" time-zone="Europe/Paris" error-text=${error}></lr-recurrence-input>` },
    { id: 'lr-rubric-form', template: html`<lr-rubric-form label="Contact details" error-text=${error}></lr-rubric-form>` },
    { id: 'lr-search-query-input', template: html`<lr-search-query-input label="Contact details" error-text=${error}></lr-search-query-input>` },
    { id: 'lr-select', template: html`<lr-select label="Contact details" error-text=${error}></lr-select>` },
    { id: 'lr-signature-pad', template: html`<lr-signature-pad label="Contact details" error-text=${error}></lr-signature-pad>` },
    { id: 'lr-slider', template: html`<lr-slider label="Contact details" error-text=${error}></lr-slider>` },
    { id: 'lr-switch', template: html`<lr-switch error-text=${error}>Alerts</lr-switch>` },
    { id: 'lr-textarea', template: html`<lr-textarea label="Contact details" error-text=${error}></lr-textarea>` },
    { id: 'lr-time-input', template: html`<lr-time-input label="Contact details" error-text=${error}></lr-time-input>` },
    { id: 'lr-time-zone-picker', template: html`<lr-time-zone-picker label="Contact details" hint="Hint text" error-text=${error} .timeZones=${TIME_ZONES}></lr-time-zone-picker>` },
    { id: 'lr-time-zone-picker[compact]', template: html`<lr-time-zone-picker trigger-display="compact" label="Contact details" hint="Hint text" error-text=${error} .timeZones=${TIME_ZONES}></lr-time-zone-picker>` },
    { id: 'lr-token-input', template: html`<lr-token-input label="Contact details" error-text=${error}></lr-token-input>` },
    { id: 'lr-transfer-list', template: html`<lr-transfer-list label="Contact details" error-text=${error}></lr-transfer-list>` },
    { id: 'lr-tree-select', template: html`<lr-tree-select label="Contact details" error-text=${error}></lr-tree-select>` },
    { id: 'lr-unit-picker', template: html`<lr-unit-picker label="Contact details" hint="Hint text" error-text=${error}></lr-unit-picker>` },
    { id: 'lr-voice-picker', template: html`<lr-voice-picker label="Contact details" error-text=${error}></lr-voice-picker>` },
  ];
}

// The full set of form-associated controls, including editing and compact variants.
const MESSAGE_FIELDS = fields(nothing);
const PRISTINE: readonly Field[] = [
  ...MESSAGE_FIELDS,
  { id: 'lr-button', template: html`<lr-button>Save</lr-button>` },
  { id: 'lr-chat-composer', template: html`<lr-chat-composer></lr-chat-composer>` },
  { id: 'lr-editable', template: html`<lr-editable label="Field"></lr-editable>` },
  { id: 'lr-graph-query-builder[valid]', template: html`<lr-graph-query-builder label="Field" .value=${VALID_GRAPH_VALUE}></lr-graph-query-builder>` },
  { id: 'lr-key-value-input', template: html`<lr-key-value-input label="Field"></lr-key-value-input>` },
  { id: 'lr-radio', template: html`<lr-radio value="a">A</lr-radio>` },
  { id: 'lr-radio-button', template: html`<lr-radio-button value="a">A</lr-radio-button>` },
  { id: 'lr-rating', template: html`<lr-rating label="Field"></lr-rating>` },
  { id: 'lr-rich-text-editor', template: html`<lr-rich-text-editor label="Field"></lr-rich-text-editor>` },
  { id: 'lr-time-range', template: html`<lr-time-range></lr-time-range>` },
  { id: 'lr-tool-param-form', template: html`<lr-tool-param-form></lr-tool-param-form>` },
];

const SLOTTED_ERROR_CASES: readonly {
  readonly id: string;
  readonly template: TemplateResult;
  readonly serverInvalid?: boolean;
  readonly suppressesFallback?: boolean;
}[] = [
  { id: 'lr-input', template: html`<lr-input label="Field"><span slot="error">Slotted error</span></lr-input>` },
  { id: 'lr-select', template: html`<lr-select label="Field"><span slot="error">Slotted error</span></lr-select>` },
  { id: 'lr-combobox', template: html`<lr-combobox label="Field"><span slot="error">Slotted error</span></lr-combobox>` },
  { id: 'lr-combobox[fallback]', template: html`<lr-combobox label="Field" error-text="Fallback error"><span slot="error">Slotted error</span></lr-combobox>`, serverInvalid: true, suppressesFallback: true },
  { id: 'lr-checkbox', template: html`<lr-checkbox>Accept<span slot="error">Slotted error</span></lr-checkbox>` },
  { id: 'lr-switch', template: html`<lr-switch>Alerts<span slot="error">Slotted error</span></lr-switch>` },
  { id: 'lr-switch[fallback]', template: html`<lr-switch error-text="Fallback error">Alerts<span slot="error">Slotted error</span></lr-switch>`, serverInvalid: true, suppressesFallback: true },
  { id: 'lr-slider', template: html`<lr-slider label="Field"><span slot="error">Slotted error</span></lr-slider>` },
  { id: 'lr-slider[fallback]', template: html`<lr-slider label="Field" error-text="Fallback error"><span slot="error">Slotted error</span></lr-slider>`, serverInvalid: true, suppressesFallback: true },
  { id: 'lr-textarea', template: html`<lr-textarea label="Field"><span slot="error">Slotted error</span></lr-textarea>` },
  { id: 'lr-color-picker', template: html`<lr-color-picker label="Field"><span slot="label">Custom label</span><span slot="error">Slotted error</span></lr-color-picker>` },
  { id: 'lr-currency-picker', template: html`<lr-currency-picker label="Field"><span slot="error">Slotted error</span></lr-currency-picker>` },
  { id: 'lr-currency-picker[fallback]', template: html`<lr-currency-picker label="Field" hint="Fallback hint" error-text="Fallback error"><span slot="error">Slotted error</span></lr-currency-picker>`, serverInvalid: true, suppressesFallback: true },
  { id: 'lr-time-zone-picker[compact]', template: html`<lr-time-zone-picker trigger-display="compact" label="Field" .timeZones=${TIME_ZONES}><span slot="error">Slotted error</span></lr-time-zone-picker>` },
  { id: 'lr-file-input', template: html`<lr-file-input label="Field"><span slot="error">Slotted error</span></lr-file-input>` },
  { id: 'lr-file-input[with-error]', template: html`<lr-file-input with-error label="Field"><span slot="error">Slotted error</span></lr-file-input>`, serverInvalid: true },
  { id: 'lr-date-time-input', template: html`<lr-date-time-input label="Field"><span slot="error">Slotted error</span></lr-date-time-input>` },
  { id: 'lr-duration-input', template: html`<lr-duration-input label="Field"><span slot="error">Slotted error</span></lr-duration-input>` },
  { id: 'lr-known-date', template: html`<lr-known-date label="Field"><span slot="error">Slotted error</span></lr-known-date>` },
];

function formOf(cases: readonly Field[]): TemplateResult {
  return html`<form>${cases.map(({ id, template }) => html`<div data-case=${id}>${template}</div>`)}</form>`;
}

function fieldIn(root: ParentNode, id: string): Element {
  const host = root.querySelector(`[data-case="${id}"] > :first-child`);
  if (!host?.shadowRoot) throw new Error(`${id} has no shadow root`);
  return host;
}

function elements(host: Element): Element[] {
  const result = [host, ...host.querySelectorAll('*')];
  for (const element of result) {
    if (element.shadowRoot) result.push(...element.shadowRoot.querySelectorAll('*'));
  }
  return result;
}

function expectPristine(host: Element, id: string): void {
  const claims = elements(host)
    .filter(el => el.matches('[aria-invalid="true"], [data-invalid], [data-user-invalid]'))
    .map(el => [el.localName, el.getAttribute('part')]);
  expect(claims, id).to.deep.equal([]);
}

// Catalog pickers forward their supporting text to a nested control. Other composites
// (such as date-time-input) own their group error independently of any child fields.
function fieldRoot(host: Element): ShadowRoot {
  const root = host.shadowRoot!;
  if (host.matches('lr-country-picker, lr-currency-picker, lr-unit-picker, lr-time-zone-picker:not([trigger-display="compact"])')) {
    return root.querySelector('lr-select, lr-combobox')!.shadowRoot!;
  }
  return root;
}

function expectInvalid(root: ShadowRoot, id: string, invalid: boolean): void {
  // A group and its fields can each expose validity. Dropping one attribute must not
  // make that target disappear from the assertion.
  const selector = root.host.localName === 'lr-time-input' ? '[part~="input"][role="group"], [role="spinbutton"]'
    : root.host.localName === 'lr-known-date' ? '[part~="field-input"]'
    : root.host.localName === 'lr-transfer-list' ? '[role="listbox"]'
    : '[aria-invalid]';
  const targets = [...root.querySelectorAll(selector)];
  expect(targets.length, `${id} has a validation target`).to.be.greaterThan(0);
  for (const target of targets) {
    expect(target.getAttribute('aria-invalid'), `${id} ${target.getAttribute('part')}`).to.equal(String(invalid));
  }
}

function expectMessage(root: ShadowRoot, selector: string, text: string, id: string): void {
  const region = root.querySelector(selector);
  expect(region?.textContent?.trim(), `${id} ${selector}`).to.include(text);
  expect(region?.closest('[hidden]') === null, `${id} ${selector} is exposed`).to.equal(true);
}

describe('server-rendered form control validity', function () {
  this.timeout(60_000);

  it('keeps pristine controls and their nested fields free of invalid markers', async () => {
    const template = formOf(PRISTINE);
    const served = await ssrStaticDocument(template);
    const hydrated = await ssrFixture(template);
    for (const { id } of PRISTINE) {
      const before = fieldIn(served, id);
      const host = fieldIn(hydrated, id);
      expectPristine(before, `${id} on the server`);
      if (MESSAGE_FIELDS.some(field => field.id === id) || host.matches('lr-time-range, lr-graph-query-builder')) {
        expectInvalid(fieldRoot(before), id, false);
        expectInvalid(fieldRoot(host), id, false);
      }
      if (host.localName === 'lr-rich-text-editor') {
        const editor = host as LyraRichTextEditor;
        expect(await editor.editorReady).to.equal(true);
        await editor.updateComplete;
        expectInvalid(editor.shadowRoot!, id, false);
      }
      expectPristine(host, `${id} after hydration`);
    }
  });

  it('distinguishes a missing graph start, a rejected range and an untouched required input', async () => {
    const template = html`<form>
      <lr-graph-query-builder label="Query"></lr-graph-query-builder>
      <lr-time-range custom-error="Rejected"></lr-time-range>
      <lr-time-range disabled custom-error="Rejected"></lr-time-range>
      <lr-input required label="Name"></lr-input>
    </form>`;
    const served = await ssrStaticDocument(template);
    const hydrated = await ssrFixture(template);
    for (const root of [served, hydrated]) {
      const graph = root.querySelector('lr-graph-query-builder')!.shadowRoot!;
      expect(graph.querySelector('[part="base"]')?.getAttribute('aria-invalid')).to.equal('true');
      const children = [...graph.querySelectorAll('lr-input, lr-select')];
      expect(children.length).to.be.greaterThan(0);
      for (const child of children) expectInvalid(child.shadowRoot!, child.localName, false);

      const ranges = root.querySelectorAll('lr-time-range');
      expect(ranges.length).to.equal(2);
      for (const range of ranges) {
        const handles = [...range.shadowRoot!.querySelectorAll('[role="slider"]')];
        const expected = range.hasAttribute('disabled') ? 'false' : 'true';
        expect(handles.map(handle => handle.getAttribute('aria-invalid'))).to.deep.equal([expected, expected]);
      }
      const input = root.querySelector('lr-input')!.shadowRoot!;
      expect(input.querySelector('input')?.getAttribute('aria-invalid')).to.equal('false');
      expect(input.querySelector('input')?.getAttribute('aria-describedby')).to.include('input-required');
    }
    expect(hydrated.querySelector('lr-input')!.validity.valueMissing).to.equal(true);
  });

  it('exposes authored error text with the invalid state on the field that owns it', async () => {
    const cases = fields(MESSAGE);
    const template = formOf(cases);
    const served = await ssrStaticDocument(template);
    const hydrated = await ssrFixture(template);
    for (const page of [served, hydrated]) {
      for (const { id } of cases) {
        const host = fieldIn(page, id);
        const root = fieldRoot(host);
        expectInvalid(root, id, true);
        expectMessage(root, '[part~="error"], #compact-error', MESSAGE, id);
        if (host.hasAttribute('label')) {
          if (host.getAttribute('trigger-display') === 'compact') {
            expect(root.querySelector('[part="compact-trigger"]')?.getAttribute('aria-label')).to.equal('Contact details');
          } else {
            expectMessage(root, '[part~="form-control-label"]', 'Contact details', id);
          }
        }
        if (host.hasAttribute('hint')) expectMessage(root, '[part~="hint"], #compact-hint', 'Hint text', id);
      }
    }
  });

  it('passes the error to the rich-text editor when its editing surface becomes ready', async () => {
    const template = html`<lr-rich-text-editor error-text=${MESSAGE}></lr-rich-text-editor>`;
    const served = await ssrStaticDocument(template);
    expectMessage(served.querySelector('lr-rich-text-editor')!.shadowRoot!, '[part~="error"]', MESSAGE, 'editor');
    const editor = await ssrFixture<LyraRichTextEditor>(template);
    expect(await editor.editorReady).to.equal(true);
    await editor.updateComplete;
    expect(editor.shadowRoot!.querySelector('[part="content"]')?.getAttribute('aria-invalid')).to.equal('true');
  });

  it('projects slotted errors on the server and reports them when slots resolve', async () => {
    const template = formOf(SLOTTED_ERROR_CASES);
    const served = await ssrStaticDocument(template);
    const hydrated = await ssrFixture(template);
    for (const { id, serverInvalid, suppressesFallback } of SLOTTED_ERROR_CASES) {
      for (const page of [served, hydrated]) {
        const root = fieldRoot(fieldIn(page, id));
        expectInvalid(root, id, page === hydrated || serverInvalid === true);
        const slot = root.querySelector<HTMLSlotElement>('slot[name="error"]')!;
        expect(slot.assignedElements({ flatten: true }).map(el => el.textContent), id).to.include('Slotted error');
        expect(slot.closest('[hidden]') === null, id).to.equal(true);
        if (page === hydrated && suppressesFallback) {
          expect(root.querySelector('[part~="error"]')?.textContent, id).not.to.include('Fallback error');
        }
      }
    }
  });
});
