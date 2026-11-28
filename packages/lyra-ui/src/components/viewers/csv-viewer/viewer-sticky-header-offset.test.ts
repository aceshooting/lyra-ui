import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import '../../lr-csv-viewer.js';
import '../../lr-dataset-viewer.js';
import '../../lr-spreadsheet-viewer.js';

// An app shell's own sticky top bar covers the page scrollport's top edge. In page mode each tabular
// viewer's header row pins below it through its own sticky-header-offset token; unset, it pins at
// the page top as before, and a self-scrolling viewer ignores the token.
const data = Array.from({ length: 80 }, (_, index) => [`Row ${index}`, `${index}`]);
const viewers: readonly (readonly [string, (mode: string) => TemplateResult])[] = [
  ['csv', (mode) => html`<lr-csv-viewer scroll-mode=${mode} max-height="160px" .rows=${[['Name', 'Value'], ...data]}></lr-csv-viewer>`],
  [
    'dataset',
    (mode) => html`<lr-dataset-viewer scroll-mode=${mode} max-height="160px"
      .table=${{ fields: ['Name', 'Value'], rows: data.map(([Name, Value]) => ({ Name, Value })) }}></lr-dataset-viewer>`,
  ],
  [
    'spreadsheet',
    (mode) => html`<lr-spreadsheet-viewer scroll-mode=${mode} max-height="160px"
      .workbook=${{ sheets: [{ name: 'People', rows: [['Name', 'Value'], ...data] }] }}></lr-spreadsheet-viewer>`,
  ],
];

for (const [name, render] of viewers) {
  describe(`lr-${name}-viewer sticky header offset`, () => {
    async function mount(mode: string, offset?: string): Promise<{ viewer: HTMLElement; header: HTMLElement; base: HTMLElement }> {
      const stage = await fixture<HTMLDivElement>(html`<div style="padding-block-start:120px;padding-block-end:120vh">${render(mode)}</div>`);
      const viewer = stage.firstElementChild as HTMLElement;
      if (offset) viewer.style.setProperty(`--lr-${name}-viewer-sticky-header-offset`, offset);
      await waitUntil(() => viewer.shadowRoot!.querySelector('[part="header-row"]') !== null, 'the header row never rendered');
      return {
        viewer,
        header: viewer.shadowRoot!.querySelector<HTMLElement>('[part="header-row"]')!,
        base: viewer.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!,
      };
    }

    async function scrollPast(base: HTMLElement): Promise<void> {
      const target = base.getBoundingClientRect().top + window.scrollY + 100;
      window.scrollTo({ top: target, behavior: 'instant' });
      await waitUntil(() => Math.abs(window.scrollY - target) < 1, 'the page never scrolled');
    }

    it('pins the page-mode header row the offset below the page top', async () => {
      const previous = window.scrollY;
      const { header, base } = await mount('page', '53px');
      try {
        await scrollPast(base);
        await waitUntil(
          () => Math.abs(header.getBoundingClientRect().top - 53) < 1.5,
          `the header did not pin 53px below the page top (top ${header.getBoundingClientRect().top})`
        );
      } finally {
        window.scrollTo({ top: previous, behavior: 'instant' });
      }
    });

    it('keeps pinning the page-mode header row at the page top with the offset unset', async () => {
      const previous = window.scrollY;
      const { header, base } = await mount('page');
      try {
        await scrollPast(base);
        await waitUntil(
          () => Math.abs(header.getBoundingClientRect().top) < 1.5,
          `the header did not pin at the page top (top ${header.getBoundingClientRect().top})`
        );
      } finally {
        window.scrollTo({ top: previous, behavior: 'instant' });
      }
    });

    it('ignores the offset in self mode', async () => {
      const { header } = await mount('self', '53px');
      expect(getComputedStyle(header).insetBlockStart).not.to.equal('53px');
    });
  });
}
