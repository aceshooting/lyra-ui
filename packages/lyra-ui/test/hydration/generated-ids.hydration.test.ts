import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import { nextId } from '../../src/internal/a11y.js';

type Host = HTMLElement & Record<string, unknown> & { updateComplete: Promise<unknown> };

const references = ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-activedescendant'];

/** Every reference in the shadow root to an id that no element there has. */
function danglingReferences(root: ShadowRoot): string[] {
  return [...root.querySelectorAll('*')].flatMap((element) => references.flatMap((name) =>
    (element.getAttribute(name) ?? '').split(/\s+/)
      .filter((id) => id !== '' && root.getElementById(id) === null)
      .map((id) => `${element.localName} ${name}=${id}`)));
}

const options = html`<lr-option value="a">A</lr-option><lr-option value="b">B</lr-option>`;

describe('ids after hydration, when the server generated a different number of ids', () => {
  for (const [name, template] of [
    ['lr-checkbox-group', html`<lr-checkbox-group required></lr-checkbox-group>`],
    ['lr-color-picker', html`<lr-color-picker required value="#ff0000"></lr-color-picker>`],
    ['lr-emoji-picker', html`<lr-emoji-picker></lr-emoji-picker>`],
    ['lr-graph-query-builder', html`<lr-graph-query-builder></lr-graph-query-builder>`],
    ['lr-key-value-input', html`<lr-key-value-input></lr-key-value-input>`],
    ['lr-known-date', html`<lr-known-date></lr-known-date>`],
    ['lr-message-feedback', html`<lr-message-feedback></lr-message-feedback>`],
    ['lr-otp-input', html`<lr-otp-input></lr-otp-input>`],
    ['lr-phone-input', html`<lr-phone-input></lr-phone-input>`],
    ['lr-radio-group', html`<lr-radio-group></lr-radio-group>`],
    ['lr-rubric-form', html`<lr-rubric-form></lr-rubric-form>`],
    ['lr-search-query-input', html`<lr-search-query-input></lr-search-query-input>`],
    ['lr-select', html`<lr-select required multiple>${options}</lr-select>`],
    ['lr-stat', html`<lr-stat value="4"></lr-stat>`],
    ['lr-time-input', html`<lr-time-input required></lr-time-input>`],
    ['lr-token-input', html`<lr-token-input></lr-token-input>`],
    ['lr-transfer-list', html`<lr-transfer-list></lr-transfer-list>`],
    ['lr-tree-select', html`<lr-tree-select></lr-tree-select>`],
  ] as const) {
    it(`${name} refers only to ids it renders`, async () => {
      for (let skew = 0; skew < 500; skew++) nextId('skew');
      const host = await ssrFixture<Host>(template);
      const dangling = new Set(danglingReferences(host.shadowRoot!));
      for (const [property, value] of [['label', 'Name'], ['hint', 'Hint'], ['errorText', 'Wrong'], ['value', ['a']]] as const) {
        if (!(property in host) || (property === 'value' && name !== 'lr-select')) continue;
        host[property] = value;
        await host.updateComplete;
        for (const entry of danglingReferences(host.shadowRoot!)) dangling.add(`${entry} (after ${property})`);
      }
      expect([...dangling]).to.deep.equal([]);
    });
  }
});
