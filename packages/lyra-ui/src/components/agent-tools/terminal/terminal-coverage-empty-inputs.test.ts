import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-terminal.js';
import type { LyraTerminal } from '../../lr-terminal.js';

type SearchDetail = { query: string; matchCount: number; activeIndex: number };

describe('<lr-terminal> empty search queries and file names', () => {
  it('treats an empty search query as clearing the previous matches', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
    el.write('build started\nerror: missing file\nerror: retry failed\n');
    const changes: SearchDetail[] = [];
    el.addEventListener('lr-search-change', (event) => changes.push((event as CustomEvent<SearchDetail>).detail));
    expect(await el.search('error')).to.equal(2);
    expect(await el.searchNext()).to.equal(true);
    expect(await el.search('')).to.equal(0);
    expect(await el.searchNext()).to.equal(false);
    expect(changes.map(({ query, matchCount, activeIndex }) => [query, matchCount, activeIndex])).to.deep.equal([
      ['error', 2, 0],
      ['error', 2, 1],
      ['', 0, -1],
    ]);
  });

  it('moves nowhere when a search listener clears the search', async () => {
    for (const move of ['searchNext', 'searchPrevious'] as const) {
      const el = await fixture<LyraTerminal>(html`<lr-terminal></lr-terminal>`);
      el.write('error: missing file\nerror: retry failed\n');
      await el.search('error');
      el.addEventListener('lr-search-change', () => el.clearSearch(), { once: true });
      expect(await el[move](), move).to.equal(true);
      expect(await el[move](), `${move} after the search was cleared`).to.equal(false);
    }
  });

  it('requests a terminal.log download when the file name is blank and the configured name otherwise', async () => {
    const el = await fixture<LyraTerminal>(html`<lr-terminal downloadable filename=""></lr-terminal>`);
    el.write('done\n');
    await el.updateComplete;
    const requested: string[] = [];
    el.addEventListener('lr-download-request', (event) => {
      // Keep the browser from saving a file; only the requested name matters here.
      event.preventDefault();
      requested.push((event as CustomEvent<{ filename: string }>).detail.filename);
    });
    const button = (): HTMLButtonElement => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="download-button"]')!;
    button().click();
    el.filename = 'deploy.log';
    await el.updateComplete;
    button().click();
    expect(requested).to.deep.equal(['terminal.log', 'deploy.log']);
  });
});

it('announces nothing for an empty write into an empty terminal', async () => {
  const el = await fixture<LyraTerminal>(html`<lr-terminal announce-output></lr-terminal>`);
  el.write('');
  await el.updateComplete;
  expect(el.getPlainText()).to.equal('');
  expect(el.shadowRoot!.querySelector('lr-live-region')?.shadowRoot?.textContent?.trim() ?? '').to.equal('');
});
