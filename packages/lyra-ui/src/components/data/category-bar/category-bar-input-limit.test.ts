import { expect, fixture, html } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import '../../lr-bar-list.js';
import '../../lr-category-bar.js';
import type { LyraElement } from '../../../internal/lyra-element.js';

type Host = LyraElement & Record<string, unknown>;
const bar = (value: number) => ({ label: `Row ${value}`, value });
const cases: [string, string, unknown[], (index: number) => unknown][] = [
  // One drawn entry each: ten thousand marks would only slow the test down.
  ['lr-bar-list', 'items', [bar(3)], index => index ? null : bar(1)],
  ['lr-bar-list', 'items', [], () => null],
  ['lr-category-bar', 'values', [3], index => index ? 0 : 1],
  ['lr-category-bar', 'values', [], () => 0],
  ['lr-category-bar', 'variants', [], () => 'neutral'],
  ['lr-category-bar', 'markers', [], index => index ? null : { value: 1, label: 'Goal' }],
];
for (const [tag, property, complete, entry] of cases) {
  it(`${tag} says that ${property} beyond the limit are missing`, async () => {
    expectDevWarning(`lyra-collection-truncated:${tag}:${property}`);
    const wrapper = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement(tag) as unknown as Host;
    const text = `Left out of ${property}`;
    el.strings = { chartInputLimit: text };
    if (property === 'markers') el['values'] = [1];
    el[property] = complete;
    wrapper.append(el);
    await el.updateComplete;
    const notice = () => el.shadowRoot!.querySelector('[part="limit"]')?.textContent;
    expect(notice()).to.equal(undefined);
    el[property] = Array.from({ length: 10_001 }, (_, index) => entry(index));
    await el.updateComplete;
    expect(notice()).to.equal(text);
    expect(sinkTexts().includes(text)).to.equal(true);
    el[property] = complete;
    await el.updateComplete;
    expect(notice()).to.equal(undefined);
  });
}
