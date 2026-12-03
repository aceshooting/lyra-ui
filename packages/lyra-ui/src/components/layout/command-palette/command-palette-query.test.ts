import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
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

it('announces manual search status, suppresses stale commands, retries and restores results', async () => {
  const commands = [{ commandId: 'stale', label: 'Previous result' }];
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open manual-filter
    .commands=${commands} .strings=${{ loading: 'Searching now', tableLoadFailed: 'Search unavailable', retry: 'Try again' }}
  ></lr-command-palette>`);
  const root = el.shadowRoot!;
  const input = root.querySelector<HTMLInputElement>('[part="input"]')!;
  let selected = 0;
  let retries = 0;
  el.addEventListener('lr-select', () => { selected++; });
  el.addEventListener('lr-retry-request', () => { retries++; });
  el.loading = true;
  el.error = true;
  await el.updateComplete;
  expect(root.querySelector('[role="listbox"]')?.getAttribute('aria-busy')).to.equal('true');
  expect(root.querySelector('[part="status"]')?.textContent).to.include('Searching now');
  await waitUntil(() => sinkTexts().includes('Searching now'));
  expect(input.hasAttribute('aria-activedescendant')).to.equal(false);
  input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
  expect(selected).to.equal(0);
  el.loading = false;
  await el.updateComplete;
  expect(root.querySelector('[part="status"]')?.textContent).to.include('Search unavailable');
  await waitUntil(() => sinkTexts().includes('Search unavailable'));
  const retry = root.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
  expect(retry.textContent).to.equal('Try again');
  retry.click();
  expect(retries).to.equal(1);
  el.error = false;
  await el.updateComplete;
  expect(root.querySelectorAll('[role="option"]').length).to.equal(1);
  expect(root.querySelector('[part="status"]') === null).to.equal(true);
});

it('skips malformed server link fields without reading accessors or losing the next result', async () => {
  let reads = 0;
  const accessor = Object.defineProperty({ commandId: 'stale', label: 'Stale' }, 'href', {
    get() { reads++; return '/stale'; },
  });
  const commands = [accessor, { commandId: 'wrong', label: 'Malformed', href: 3 },
    { commandId: 'valid', label: 'Valid result', href: '#valid-result' }];
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open manual-filter
    .commands=${commands}></lr-command-palette>`);
  const root = el.shadowRoot!;
  const rows = [...root.querySelectorAll<HTMLAnchorElement>('[role="option"]')];
  expect(reads).to.equal(0);
  expect(rows.map(row => row.getAttribute('href'))).to.deep.equal(['#valid-result']);
  expect(root.querySelector('input')?.getAttribute('aria-activedescendant')).to.equal(rows[0]!.id);
});

it('renders native result and group links and leaves modified and auxiliary activation to the browser', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open manual-filter .commands=${[
    { commandId: 'one', group: 'Files', label: 'Report', href: '#file' },
    { commandId: 'all', group: 'Files', label: 'See all files', href: '#all', target: '_blank', rel: 'opener author' },
    { commandId: 'bad', label: 'Unsafe', href: 'javascript:void(0)' },
    { commandId: 'off', label: 'Disabled', href: '#disabled', disabled: true },
  ]}></lr-command-palette>`);
  const root = el.shadowRoot!;
  const anchors = root.querySelectorAll<HTMLAnchorElement>('a[role="option"]');
  expect(Array.from(anchors, a => a.getAttribute('href'))).to.deep.equal(['#file', '#all']);
  expect(anchors[1]!.rel).to.equal('author noopener noreferrer');
  const uncanceled: boolean[] = [];
  let selections = 0;
  el.addEventListener('lr-select', () => { selections++; });
  for (const type of ['click', 'auxclick']) root.addEventListener(type, event => {
    uncanceled.push(!event.defaultPrevented);
    event.preventDefault();
  });
  for (const init of [{ ctrlKey: true }, { metaKey: true }]) {
    anchors[1]!.dispatchEvent(new MouseEvent('click', { ...init, bubbles: true, cancelable: true }));
  }
  anchors[1]!.dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true }));
  expect(uncanceled).to.deep.equal([true, true, true]);
  expect(el.open).to.equal(true);
  expect(selections).to.equal(0);
  root.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(selections).to.equal(1);
  expect(el.open).to.equal(false);
});

it('renders a distinct pressed border on the hovered retry button', async () => {
  const el = await fixture<LyraCommandPalette>(html`<lr-command-palette open manual-filter error></lr-command-palette>`);
  el.style.setProperty('--lr-color-brand', 'rgb(20, 75, 120)');
  const retry = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
  try {
    const hoverBorder = 'rgb(20, 75, 120)';
    expect(getComputedStyle(retry).transitionProperty.split(', ')).to.include('border-color');
    await hoverUntilMatched(retry, 'the pointer must reach the retry button');
    await waitUntil(() => getComputedStyle(retry).borderTopColor === hoverBorder, 'the hover border transition settles');
    await sendMouse({ type: 'down' });
    await waitUntil(() => retry.matches(':active') && getComputedStyle(retry).borderTopColor !== hoverBorder);
  } finally {
    await resetMouse();
  }
});
