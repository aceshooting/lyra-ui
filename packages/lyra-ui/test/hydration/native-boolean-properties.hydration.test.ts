import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

// Lit SSR serializes a property binding on a native element as its content attribute, so a
// `false` boolean (`.selected`, `.checked`, `.open`, `.readOnly`, `.muted`) used to be served as
// `selected="false"`: a present boolean attribute, which turns the state on before hydration and
// leaves an attribute behind that a client render never writes.
const BOOLEAN_ATTRIBUTES = ['checked', 'selected', 'muted', 'open', 'readonly'];

function deepElements(root: Document | ShadowRoot | Element): Element[] {
  const found: Element[] = [];
  for (const element of root.querySelectorAll('*')) {
    found.push(element);
    if (element.shadowRoot) found.push(...deepElements(element.shadowRoot));
  }
  return found;
}

/** `<tag attr="value">` for every native boolean attribute served with a literal true/false value. */
function stringifiedBooleans(root: Document | ShadowRoot | Element): string[] {
  return deepElements(root).flatMap((element) =>
    BOOLEAN_ATTRIBUTES.filter((name) => /^(true|false)$/u.test(element.getAttribute(name) ?? ''))
      .map((name) => `<${element.localName} ${name}="${element.getAttribute(name)}">`));
}

function shadowOf(document: Document, tagName: string): ShadowRoot {
  return document.querySelector(tagName)!.shadowRoot!;
}

describe('native boolean property bindings under SSR', () => {
  // The files of these components, and the engine that the map leaves loading, can take longer than one
  // test may last; here they have a budget of their own and no test waits for them.
  before(async function loadRegistrations(this: Mocha.Context) {
    this.timeout(60_000);
    const names = ['details', 'sequence-playback', 'map', 'recurrence-input', 'permission-rules', 'prompt-studio',
      'date-picker', 'pagination', 'data-grid', 'model-select', 'voice-picker', 'key-value-input', 'transfer-list'];
    await Promise.all(names.map((name) => import(`/dist/components/lr-${name}.js`)));
  });

  it('lr-details serves a closed native details element closed', async () => {
    const template = html`<lr-details summary="Shipping">Ships in two days</lr-details>`;
    const served = await ssrStaticDocument(template);
    const details = shadowOf(served, 'lr-details').querySelector('details')!;
    expect(details.hasAttribute('open')).to.equal(false);
    expect(stringifiedBooleans(served)).to.deep.equal([]);
    const host = await ssrFixture<HTMLElement & { open: boolean }>(template);
    expect(host.open).to.equal(false);
    expect(host.shadowRoot!.querySelector('details')!.open).to.equal(false);
  });

  it('lr-details still serves an open native details element open', async () => {
    const template = html`<lr-details open summary="Shipping">Ships in two days</lr-details>`;
    const served = await ssrStaticDocument(template);
    expect(shadowOf(served, 'lr-details').querySelector('details')!.open).to.equal(true);
    const host = await ssrFixture<HTMLElement>(template);
    expect(host.shadowRoot!.querySelector('details')!.open).to.equal(true);
  });

  it('lr-sequence-playback serves only the current rate option as selected', async () => {
    const template = html`<lr-sequence-playback item-count="3" with-rate></lr-sequence-playback>`;
    const served = await ssrStaticDocument(template);
    expect(shadowOf(served, 'lr-sequence-playback').querySelector<HTMLSelectElement>('[part="rate"]')!.value).to.equal('1');
    expect(stringifiedBooleans(served)).to.deep.equal([]);
    const player = await ssrFixture<HTMLElement & { playbackRate: number; updateComplete: Promise<boolean> }>(template);
    const select = player.shadowRoot!.querySelector<HTMLSelectElement>('[part="rate"]')!;
    expect(select.value).to.equal('1');
    player.playbackRate = 2;
    await player.updateComplete;
    expect(select.value).to.equal('2');
  });

  it('lr-map serves only the current playback rate option as selected', async () => {
    const template = html`<lr-map label="Route" playback-controls></lr-map>`;
    const served = await ssrStaticDocument(template);
    expect(shadowOf(served, 'lr-map').querySelector<HTMLSelectElement>('[part="playback-rate"]')!.value).to.equal('1');
    expect(stringifiedBooleans(served)).to.deep.equal([]);
    const map = await ssrFixture<HTMLElement>(template, {
      skipClientRenderComparison: 'the map engine loads asynchronously, so its busy state differs between two renders taken moments apart',
    });
    expect(map.shadowRoot!.querySelector<HTMLSelectElement>('[part="playback-rate"]')!.value).to.equal('1');
  });

  for (const [value, expected] of [['0 0 * * MON', '0 0 * * MON'], ['0 9 * * TUE', '']] as const) {
    it(`lr-recurrence-input serves the ${expected ? 'matching preset' : 'placeholder'} as selected`, async () => {
      const template = html`<lr-recurrence-input locale="en" label="Schedule" with-presets preview-count="0"
        time-zone="Europe/Paris" value=${value}></lr-recurrence-input>`;
      const served = await ssrStaticDocument(template);
      expect(shadowOf(served, 'lr-recurrence-input').querySelector<HTMLSelectElement>('[part="presets"]')!.value).to.equal(expected);
      expect(stringifiedBooleans(served)).to.deep.equal([]);
      const field = await ssrFixture<HTMLElement>(template);
      expect(field.shadowRoot!.querySelector<HTMLSelectElement>('[part="presets"]')!.value).to.equal(expected);
    });
  }

  it('lr-permission-rules serves each rule decision as the selected option', async () => {
    const template = html`<lr-permission-rules
      .rules=${[{ id: 'read', label: 'Read files', scope: 'fs', decision: 'deny' }]}></lr-permission-rules>`;
    const served = await ssrStaticDocument(template);
    expect(shadowOf(served, 'lr-permission-rules').querySelector<HTMLSelectElement>('[part="decision"]')!.value).to.equal('deny');
    expect(stringifiedBooleans(served)).to.deep.equal([]);
    const rules = await ssrFixture<HTMLElement>(template);
    expect(rules.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!.value).to.equal('deny');
  });

  it('lr-prompt-studio serves each message role as the selected option', async () => {
    const template = html`<lr-prompt-studio
      .messages=${[{ id: 'm1', role: 'assistant', content: 'Hello' }]}></lr-prompt-studio>`;
    const served = await ssrStaticDocument(template);
    expect(shadowOf(served, 'lr-prompt-studio').querySelector<HTMLSelectElement>('[part="message-role"]')!.value).to.equal('assistant');
    expect(stringifiedBooleans(served)).to.deep.equal([]);
    const studio = await ssrFixture<HTMLElement>(template);
    expect(studio.shadowRoot!.querySelector<HTMLSelectElement>('[part="message-role"]')!.value).to.equal('assistant');
  });

  it('lr-date-picker serves the shown month and year as the selected caption options', async () => {
    const template = html`<lr-date-picker caption-layout="dropdown" today="2026-03-16" value="2026-03-16"></lr-date-picker>`;
    const served = shadowOf(await ssrStaticDocument(template), 'lr-date-picker');
    expect(served.querySelector<HTMLSelectElement>('[part="month-select"]')!.value).to.equal('2');
    expect(served.querySelector<HTMLSelectElement>('[part="year-select"]')!.value).to.equal('2026');
    expect(stringifiedBooleans(served)).to.deep.equal([]);
    const picker = await ssrFixture<HTMLElement>(template);
    expect(picker.shadowRoot!.querySelector<HTMLSelectElement>('[part="month-select"]')!.value).to.equal('2');
  });

  it('lr-pagination serves the applied page size as the selected option', async () => {
    const template = html`<lr-pagination page-size="20" .total=${95} .pageSizeOptions=${[10, 20, 50]}></lr-pagination>`;
    const served = await ssrStaticDocument(template);
    expect(shadowOf(served, 'lr-pagination').querySelector<HTMLSelectElement>('[part="page-size"]')!.value).to.equal('20');
    expect(stringifiedBooleans(served)).to.deep.equal([]);
    const pagination = await ssrFixture<HTMLElement>(template);
    expect(pagination.shadowRoot!.querySelector<HTMLSelectElement>('[part="page-size"]')!.value).to.equal('20');
  });

  it('lr-data-grid serves unselected row checkboxes unchecked and the applied page size selected', async () => {
    const template = html`<lr-data-grid label="Stations" selection-mode="multiple" paginate page-size="10" .rowKey=${'id'}
      .columns=${[{ field: 'name', label: 'Name' }]} .data=${[{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }]}></lr-data-grid>`;
    const served = shadowOf(await ssrStaticDocument(template), 'lr-data-grid');
    const boxes = Array.from(served.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    expect(boxes.length).to.be.greaterThan(0);
    expect(boxes.map((box) => box.checked)).to.deep.equal(boxes.map(() => false));
    expect(served.querySelector<HTMLSelectElement>('[part="page-size"]')!.value).to.equal('10');
    expect(stringifiedBooleans(served)).to.deep.equal([]);
    const grid = await ssrFixture<HTMLElement>(template);
    const hydrated = Array.from(grid.shadowRoot!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
    expect(hydrated.map((box) => box.checked)).to.deep.equal(hydrated.map(() => false));
  });

  for (const [name, template, expected] of [
    ['lr-key-value-input', html`<lr-key-value-input allow-disable label="Settings"
      .entries=${[{ key: 'A', value: '1' }, { key: 'B', value: '2', enabled: false }]}></lr-key-value-input>`, [true, false]],
    ['lr-transfer-list', html`<lr-transfer-list label="Roles"
      .items=${[{ value: 'viewer', label: 'Viewer' }, { value: 'editor', label: 'Editor' }]}></lr-transfer-list>`, [false, false]],
  ] as const) {
    it(`${name} serves and hydrates the checked state of each checkbox`, async () => {
      const checked = (root: ShadowRoot) => Array.from(root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'), box => box.checked);
      const served = shadowOf(await ssrStaticDocument(template), name);
      expect(stringifiedBooleans(served)).to.deep.equal([]);
      expect(checked(served)).to.deep.equal(expected);
      const host = await ssrFixture<HTMLElement>(template);
      expect(checked(host.shadowRoot!)).to.deep.equal(expected);
    });
  }

  for (const tagName of ['lr-model-select', 'lr-voice-picker'] as const) {
    it(`${tagName} serves its free-text input editable`, async () => {
      const template = tagName === 'lr-model-select'
        ? html`<lr-model-select allow-custom label="Model"></lr-model-select>`
        : html`<lr-voice-picker allow-custom label="Voice"></lr-voice-picker>`;
      const served = await ssrStaticDocument(template);
      expect(shadowOf(served, tagName).querySelector<HTMLInputElement>('[part="combobox-input"]')!.readOnly).to.equal(false);
      expect(stringifiedBooleans(served)).to.deep.equal([]);
      const picker = await ssrFixture<HTMLElement>(template);
      expect(picker.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!.readOnly).to.equal(false);
    });
  }
});
