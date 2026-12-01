import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-command-palette.js';
import type { LyraCommandPalette } from '../../lr-command-palette.js';

it('applies public query writes silently and reports each distinct user edit across a shadow boundary', async () => {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const root = host.attachShadow({ mode: 'open' });
  const el = document.createElement('lr-command-palette') as LyraCommandPalette;
  root.append(el);
  await el.updateComplete;
  const queries: string[] = [];
  host.addEventListener('lr-query-change', event => {
    const { detail } = event;
    if (!('query' in detail) || typeof detail.query !== 'string') throw new Error('Expected the palette query');
    const { query } = detail;
    expect(el.query).to.equal(query);
    queries.push(query);
  });
  el.commands = [{ commandId: 'save', label: 'Save' }, { commandId: 'exit', label: 'Exit' }];
  el.query = 'save';
  el.show();
  await el.updateComplete;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
  expect(input.value).to.equal('save');
  expect(el.shadowRoot!.querySelectorAll('[role="option"]').length).to.equal(1);
  input.value = 'exit';
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!.click();
  await el.updateComplete;
  expect(queries).to.deep.equal(['exit', '']);
  expect(el.shadowRoot!.querySelectorAll('[role="option"]').length).to.equal(2);
});

it('preserves externally ranked rows through typing, skips disabled rows and updates the empty state', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open manual-filter></lr-command-palette>`);
  const selected = { commandId: 'second', label: 'Alpha' };
  el.commands = [{ commandId: 'first', label: 'Zulu', disabled: true }, selected];
  el.query = 'no literal match';
  await el.updateComplete;
  const root = el.shadowRoot!;
  const labels = () => [...root.querySelectorAll('[part="label"]')].map(node => node.textContent);
  expect(labels()).to.deep.equal(['Zulu', 'Alpha']);
  const input = root.querySelector<HTMLInputElement>('[part="input"]')!;
  expect(input.getAttribute('aria-activedescendant')).to.equal(root.querySelector('[aria-selected="true"]')?.id);
  expect(root.querySelector('[aria-selected="true"] [part="label"]')?.textContent).to.equal('Alpha');
  el.manualFilter = false;
  await el.updateComplete;
  expect(labels()).to.deep.equal([]);
  expect(!!root.querySelector('[part="empty"]')).to.equal(true);
  el.manualFilter = true;
  await el.updateComplete;
  let choice: unknown;
  el.addEventListener('lr-select', event => { choice = event.detail.command; });
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(choice).to.equal(selected);
});

it('ignores a rendered option replaced before its activation reaches the palette', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open manual-filter
    .commands=${[{ commandId: 'old', label: 'Old result' }]}></lr-command-palette>`);
  let selections = 0;
  el.addEventListener('lr-select', () => { selections++; });
  const row = el.shadowRoot!.querySelector<HTMLButtonElement>('[role="option"]')!;
  el.commands = [];
  row.click();
  expect(selections).to.equal(0);
  expect(el.open).to.equal(true);
  await el.updateComplete;
  expect(!!el.shadowRoot!.querySelector('[part="empty"]')).to.equal(true);
});
