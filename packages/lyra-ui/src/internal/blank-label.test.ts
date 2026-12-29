import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-dialog.js';
import '../components/lr-emoji-picker.js';
import '../components/lr-known-date.js';
import '../components/lr-locale-picker.js';
import '../components/lr-search-query-input.js';
import '../components/lr-widget.js';
import { setFlagUrlResolver } from '../components/media/flag/flag.class.js';
import { TEST_FLAG_SRC } from '../../test/flag-fixtures.js';
import type { LyraElement } from './lyra-element.js';

setFlagUrlResolver(async () => TEST_FLAG_SRC);

const part = (el: LyraElement, name: string): HTMLElement | null => el.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`);

describe('a label of white space only', () => {
  for (const tag of ['lr-locale-picker', 'lr-emoji-picker', 'lr-search-query-input', 'lr-known-date', 'lr-widget']) {
    it(`${tag} renders and names itself as without a label`, async () => {
      const el = document.createElement(tag) as LyraElement & { label: string };
      const state = (): unknown => [
        part(el, tag === 'lr-widget' ? 'label' : 'form-control-label')!.checkVisibility(),
        ...[...el.shadowRoot!.querySelectorAll('[aria-label], [aria-labelledby]')].map((node) =>
          [node.getAttribute('aria-label'), node.hasAttribute('aria-labelledby')]),
      ];
      (await fixture(html`<div></div>`)).append(el);
      await el.updateComplete;
      const unnamed = state();
      el.label = '   ';
      await el.updateComplete;
      expect(state()).to.deep.equal(unnamed);
    });
  }

  it('lr-dialog shows no empty title and keeps its heading', async () => {
    const el = await fixture<LyraElement & { heading: string }>(html`<lr-dialog open label="   ">Text</lr-dialog>`);
    expect(part(el, 'heading') === null).to.equal(true);
    el.heading = 'Settings';
    await el.updateComplete;
    expect(part(el, 'heading')!.textContent).to.equal('Settings');
  });
});
