import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraCommandPalette } from './lr-command-palette.js';
import type { LyraFileInput } from './media/file-input/file-input.class.js';
import type { LyraRating } from './lr-rating.js';
import type { LyraSourceCard } from './retrieval/source-card/source-card.class.js';
import './lr-combobox.js';
import './lr-command-palette.js';
import './lr-file-input.js';
import './lr-flow-canvas.js';
import './lr-flow-minimap.js';
import './lr-option.js';
import './lr-rating.js';
import './lr-source-card.js';
import './lr-tool-param-form.js';

describe('barred controls keep a retained custom error to themselves', () => {
  it('lr-file-input', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset><lr-file-input label="Upload"></lr-file-input></fieldset>`);
    const el = fieldset.querySelector<LyraFileInput>('lr-file-input')!;
    await el.updateComplete;
    const control = () => el.shadowRoot!.querySelector('[part="file-input"]')!;
    const errorText = () => el.shadowRoot!.textContent!.includes('Pick another file');
    el.setCustomValidity('Pick another file');
    el.reportValidity();
    el.requestUpdate();
    await el.updateComplete;
    expect([control().getAttribute('aria-invalid'), errorText()], 'reported').to.deep.equal(['true', true]);
    for (const bar of [() => { el.disabled = true; }, () => { el.disabled = false; fieldset.disabled = true; }]) {
      bar();
      await el.updateComplete;
      expect([control().getAttribute('aria-invalid'), errorText()], 'barred').to.deep.equal(['false', false]);
    }
    fieldset.disabled = false;
    await waitUntil(() => control().getAttribute('aria-invalid') === 'true', 'the error did not come back once enabled');
  });

  it('lr-rating', async () => {
    const el = await fixture<LyraRating>(html`<lr-rating required aria-label="Score"></lr-rating>`);
    el.setCustomValidity('Rate it');
    el.reportValidity();
    await el.updateComplete;
    expect(el.getAttribute('aria-invalid')).to.equal('true');
    el.disabled = true;
    await el.updateComplete;
    expect(el.getAttribute('aria-invalid')).to.equal('false');
    el.disabled = false;
    await el.updateComplete;
    expect(el.getAttribute('aria-invalid')).to.equal('true');
  });
});

describe('lr-tool-param-form host name', () => {
  const schema = { type: 'object', properties: { query: { type: 'string' } } };
  it('names its group from a non-blank host aria-label and ignores a whitespace-only one', async () => {
    const el = await fixture<HTMLElement & { requestUpdate(): void; updateComplete: Promise<boolean> }>(
      html`<lr-tool-param-form aria-label="Search arguments" .schema=${schema}></lr-tool-param-form>`);
    const group = () => el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
    expect(group()).to.equal('Search arguments');
    await expect(el).to.be.accessible();
    el.setAttribute('aria-label', '   ');
    el.requestUpdate();
    await el.updateComplete;
    expect(group()).to.equal(null);
    await expect(el).to.be.accessible();
  });
});

describe('lr-source-card host methods', () => {
  it('focus(), blur() and click() reach the title, and a disabled card ignores them', async () => {
    const el = await fixture<LyraSourceCard>(html`<lr-source-card source-id="s1" heading="Doc"></lr-source-card>`);
    const title = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="title"]')!;
    let opens = 0;
    el.addEventListener('lr-open', () => { opens += 1; });
    el.focus();
    expect(el.shadowRoot!.activeElement === title()).to.equal(true);
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    el.click();
    expect(opens).to.equal(1);
    el.disabled = true;
    await el.updateComplete;
    el.focus();
    el.click();
    expect([el.shadowRoot!.activeElement === null, opens]).to.deep.equal([true, 1]);
  });

  it('focus() before the first render lands on the title once it renders', async () => {
    const el = document.createElement('lr-source-card') as LyraSourceCard;
    el.setAttribute("heading", "Doc");
    document.body.append(el);
    try {
      el.focus();
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="title"]'), 'focus never reached the title');
    } finally {
      el.remove();
    }
  });
});

describe('editing hints on machine-text fields', () => {
  it('lr-command-palette turns spelling, correction, capitalization and autocomplete off on its search field', async () => {
    const el = await fixture<LyraCommandPalette>(html`<lr-command-palette .commands=${[{ commandId: 'save', label: 'Save' }]}></lr-command-palette>`);
    el.openPalette();
    await el.updateComplete;
    const input = el.shadowRoot!.querySelector('[part="input"]')!;
    expect(['spellcheck', 'autocorrect', 'autocapitalize', 'autocomplete'].map((name) => input.getAttribute(name)))
      .to.deep.equal(['false', 'off', 'off', 'off']);
  });
});

describe('stateful ARIA values', () => {
  it('lr-combobox states aria-busy="false" on a listbox that is not loading', async () => {
    const el = await fixture<HTMLElement & { updateComplete: Promise<boolean> }>(html`<lr-combobox label="Fruit"><lr-option value="a">A</lr-option></lr-combobox>`);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="listbox"]')!.getAttribute('aria-busy')).to.equal('false');
  });

  it('lr-flow-minimap keeps its overview map out of the accessibility tree', async () => {
    const canvas = await fixture<HTMLElement & { nodes: unknown; updateComplete: Promise<boolean> }>(html`
      <lr-flow-canvas style="width:400px;height:300px"><lr-flow-minimap slot="bottom-end"></lr-flow-minimap></lr-flow-canvas>`);
    canvas.nodes = [{ id: 'a', position: { x: 0, y: 0 } }, { id: 'b', position: { x: 300, y: 200 } }];
    await canvas.updateComplete;
    const minimap = canvas.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-flow-minimap')!;
    await waitUntil(() => minimap.shadowRoot!.querySelector('[part="map"]') !== null, 'the map renders');
    expect(minimap.shadowRoot!.querySelector('[part="map"]')!.getAttribute('aria-hidden')).to.equal('true');
    await expect(minimap).to.be.accessible();
  });
});
