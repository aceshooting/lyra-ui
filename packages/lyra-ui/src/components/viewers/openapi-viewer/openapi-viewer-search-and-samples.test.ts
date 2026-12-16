import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-openapi-viewer.js';
import type { LyraOpenapiViewer } from '../../lr-openapi-viewer.js';

const spec = { openapi: '3.1.0', paths: {
  '/books': { get: { summary: 'List books', description: 'Every title in the library' } },
  '/authors': { get: { summary: 'List authors' } },
} };

it('narrows and restores operations as the search text changes', async () => {
  const el = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer .spec=${spec}></lr-openapi-viewer>`);
  const root = el.shadowRoot!;
  const toggles = (): number => root.querySelectorAll('button[aria-expanded]').length;
  const search = async (text: string): Promise<void> => {
    const input = root.querySelector('input')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await el.updateComplete;
  };
  expect(toggles()).to.equal(2);
  await search('BOOKS');
  expect(toggles()).to.equal(1);
  await search('author');
  expect(toggles()).to.equal(1);
  await search('');
  expect(toggles()).to.equal(2);
  root.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
  await el.updateComplete;
  expect(root.querySelector('[part="operation"]')!.textContent).to.include('Every title in the library');
});

it('keeps a host name on the region while no operation is available', async () => {
  const el = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer aria-label="Library API" .spec=${{ openapi: '3.1.0', paths: {} }}></lr-openapi-viewer>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-busy') === 'false');
  expect(el.shadowRoot!.querySelector('[part="base"]')!.hasAttribute('aria-label')).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('button')).to.have.length(0);
});

it('drops an answer that arrives after the fetched document was replaced', async () => {
  const source = (title: string): string => `data:application/json,${encodeURIComponent(JSON.stringify({ ...spec, info: { title } }))}`;
  const el = await fixture<LyraOpenapiViewer>(html`<lr-openapi-viewer src=${source('First')}></lr-openapi-viewer>`);
  const root = el.shadowRoot!;
  await waitUntil(() => root.querySelector('button[aria-expanded]'), 'reference loaded');
  let answer!: (response: Response) => void;
  el.operationFetcher = () => new Promise<Response>((resolve) => { answer = resolve; });
  await el.updateComplete;
  root.querySelector<HTMLButtonElement>('button[aria-expanded]')!.click();
  await el.updateComplete;
  root.querySelector('form')!.requestSubmit();
  await waitUntil(() => answer !== undefined, 'request sent');
  el.src = source('Second');
  answer(new Response('late answer'));
  await el.updateComplete;
  await waitUntil(() => root.querySelector('button[aria-expanded]'), 'replacement loaded');
  expect(root.textContent).to.not.include('late answer');
});
