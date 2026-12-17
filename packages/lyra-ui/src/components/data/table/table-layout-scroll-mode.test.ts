import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-table.js';
import '../../lr-select.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../../translations/ar/data.js';
import { installTableTestHooks, type Row, columns, rows } from '../../../../test/table.js';

installTableTestHooks();

// A scroll container clips both axes, so an uncapped `overflow: auto` base is a sticky containing
// block that never scrolls -- the header then scrolls away with the page.
describe('scrollMode', () => {
  async function tableWith(mode?: string): Promise<LyraTable<Row>> {
    const el = (await fixture(html`<lr-table></lr-table>`)) as LyraTable<Row>;
    if (mode) el.setAttribute('scroll-mode', mode);
    el.columns = columns;
    el.rows = rows;
    await el.updateComplete;
    return el;
  }
  const base = (el: LyraTable<Row>) =>
    el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  it("defaults to 'self', keeping the base a scroll container", async () => {
    const el = await tableWith();
    expect(el.scrollMode).to.equal('self');
    expect(getComputedStyle(base(el)).overflowY).to.equal('auto');
  });

  it("scroll-mode='page' stops the base being a scroll container", async () => {
    const el = await tableWith('page');
    expect(el.scrollMode).to.equal('page');
    const style = getComputedStyle(base(el));
    expect(style.overflowY, 'fitting content clips without becoming a scroll container').to.equal('clip');
    expect(style.maxBlockSize).to.equal('none');
  });

  it("scroll-mode='page' stays visible when the table overflows its host", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 200px"><lr-table scroll-mode="page" aria-label="Accounts"></lr-table></div>
    `);
    const el = wrapper.querySelector('lr-table') as LyraTable<Row>;
    el.columns = [{ key: 'name', label: 'Name', width: '400px', cell: (r) => r.name }];
    el.rows = rows;
    await el.updateComplete;
    await waitUntil(() => getComputedStyle(base(el)).overflowX === 'visible', 'an overflowing page-mode table never became visible');
  });

  it("scroll-mode='page' ignores a height cap rather than half-applying it", async () => {
    const el = await tableWith('page');
    el.style.setProperty('--lr-table-max-height', '120px');
    await el.updateComplete;
    expect(getComputedStyle(base(el)).maxBlockSize).to.equal('none');
  });

  const responsiveColumns: TableColumn<Row>[] = [
    { key: 'name', label: 'Long localized account name', cell: (row) => row.name },
    { key: 'score', label: 'Current quality score', cell: (row) => row.score },
    { key: 'id', label: 'Persistent external identifier', cell: (row) => row.id },
  ];

  async function responsiveTable(width: number): Promise<{ wrapper: HTMLElement; el: LyraTable<Row> }> {
    const wrapper = await fixture<HTMLElement>(html`
      <div style=${`inline-size: ${width}px; max-inline-size: 100%;`}>
        <lr-table scroll-mode="auto" aria-label="Accounts"></lr-table>
      </div>
    `);
    const el = wrapper.querySelector('lr-table') as LyraTable<Row>;
    el.columns = responsiveColumns;
    el.rows = rows;
    await el.updateComplete;
    return { wrapper, el };
  }

  it("scroll-mode='auto' keeps page flow at desktop width when rendered content fits", async () => {
    const { wrapper, el } = await responsiveTable(960);
    const scrollport = base(el);
    await waitUntil(() => scrollport.scrollWidth <= scrollport.clientWidth + 1);

    const style = getComputedStyle(scrollport);
    expect(style.overflowX).to.equal('clip');
    expect(style.overflowY).to.equal('clip');
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth + 1);
  });

  it("scroll-mode='auto' clips to the radius token without a scroll container and keeps the header sticky", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 960px; --lr-table-radius: 21px;">
        <lr-table scroll-mode="auto" aria-label="Accounts"></lr-table>
        <div style="block-size: 3000px"></div>
      </div>
    `);
    const el = wrapper.querySelector('lr-table') as LyraTable<Row>;
    el.columns = columns;
    el.rows = [...rows, ...rows, ...rows, ...rows, ...rows, ...rows];
    await el.updateComplete;
    const frame = base(el);
    await waitUntil(() => frame.scrollWidth <= frame.clientWidth + 1);
    expect(getComputedStyle(frame).borderTopLeftRadius).to.equal('21px');
    expect(getComputedStyle(frame).overflowX).to.equal('clip');
    const header = el.shadowRoot!.querySelector('[part="header-cell"]') as HTMLElement;
    el.scrollIntoView({ block: 'start' });
    window.scrollBy(0, 40);
    await waitUntil(() => Math.abs(header.getBoundingClientRect().top) < 1.5, 'the header did not pin to the page');
    window.scrollTo(0, 0);
  });

  // An app shell's own sticky top bar covers the page scrollport's top edge; the header row pins
  // below it through --lr-table-sticky-header-offset, and the footer row clears a bottom bar the
  // same way. Long enough to outgrow the test viewport so both rows are pinned at once.
  async function pagedTable(mode: string, offsets?: { header?: string; footer?: string }) {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 960px">
        <lr-table aria-label="Accounts"></lr-table>
        <div style="block-size: 3000px"></div>
      </div>
    `);
    const el = wrapper.querySelector('lr-table') as LyraTable<Row>;
    el.setAttribute('scroll-mode', mode);
    if (offsets?.header) el.style.setProperty('--lr-table-sticky-header-offset', offsets.header);
    if (offsets?.footer) el.style.setProperty('--lr-table-sticky-footer-offset', offsets.footer);
    el.columns = [
      { key: 'name', label: 'Name', cell: (r) => r.name, footer: () => 'Total' },
      { key: 'score', label: 'Score', cell: (r) => r.score },
    ];
    el.rows = Array.from({ length: 80 }, (_, i) => ({ id: `r${i}`, name: `Row ${i}`, score: i }));
    await el.updateComplete;
    const frame = base(el);
    await waitUntil(() => frame.scrollWidth <= frame.clientWidth + 1);
    const header = el.shadowRoot!.querySelector('[part="header-cell"]') as HTMLElement;
    const footer = el.shadowRoot!.querySelector('[part="footer-cell"]') as HTMLElement;
    el.scrollIntoView({ block: 'start' });
    window.scrollBy(0, 200);
    return { el, header, footer };
  }
  const viewportBottom = () => document.documentElement.clientHeight;

  for (const mode of ['page', 'auto']) {
    it(`scroll-mode='${mode}' pins the header row and footer row inside the sticky offsets`, async () => {
      const { header, footer } = await pagedTable(mode, { header: '53px', footer: '31px' });
      try {
        await waitUntil(
          () => Math.abs(header.getBoundingClientRect().top - 53) < 1.5,
          `the header did not pin 53px below the page top (top ${header.getBoundingClientRect().top})`
        );
        await waitUntil(
          () => Math.abs(footer.getBoundingClientRect().bottom - (viewportBottom() - 31)) < 1.5,
          `the footer did not pin 31px above the page bottom (bottom ${footer.getBoundingClientRect().bottom})`
        );
      } finally {
        window.scrollTo(0, 0);
      }
    });
  }

  it("scroll-mode='page' keeps pinning the header and footer at the page edges with the offsets unset", async () => {
    const { header, footer } = await pagedTable('page');
    try {
      await waitUntil(
        () => Math.abs(header.getBoundingClientRect().top) < 1.5,
        `the unset header offset did not pin at the page top (top ${header.getBoundingClientRect().top})`
      );
      await waitUntil(
        () => Math.abs(footer.getBoundingClientRect().bottom - viewportBottom()) < 1.5,
        `the unset footer offset did not pin at the page bottom (bottom ${footer.getBoundingClientRect().bottom})`
      );
    } finally {
      window.scrollTo(0, 0);
    }
  });

  it("scroll-mode='self' ignores the sticky offsets and pins at its own scrollport's edges", async () => {
    const el = (await fixture(html`<lr-table aria-label="Accounts"></lr-table>`)) as LyraTable<Row>;
    el.style.setProperty('--lr-table-max-height', '200px');
    el.style.setProperty('--lr-table-sticky-header-offset', '53px');
    el.style.setProperty('--lr-table-sticky-footer-offset', '31px');
    el.columns = [
      { key: 'name', label: 'Name', cell: (r) => r.name, footer: () => 'Total' },
      { key: 'score', label: 'Score', cell: (r) => r.score },
    ];
    el.rows = Array.from({ length: 40 }, (_, i) => ({ id: `r${i}`, name: `Row ${i}`, score: i }));
    await el.updateComplete;
    const scrollport = base(el);
    const header = el.shadowRoot!.querySelector('[part="header-cell"]') as HTMLElement;
    const footer = el.shadowRoot!.querySelector('[part="footer-cell"]') as HTMLElement;
    scrollport.scrollTop = 120;
    await waitUntil(() => scrollport.scrollTop > 0, 'the table never scrolled itself');
    const port = scrollport.getBoundingClientRect();
    expect(Math.abs(header.getBoundingClientRect().top - (port.top + scrollport.clientTop))).to.be.below(1.5);
    expect(Math.abs(footer.getBoundingClientRect().bottom - (port.top + scrollport.clientTop + scrollport.clientHeight))).to.be.below(1.5);
  });

  it('defaults the frame radius to the container radius token', async () => {
    const el = await tableWith();
    const probe = document.createElement('div');
    probe.style.borderTopLeftRadius = 'var(--lr-radius-container)';
    // Inside the table's own tree, where the container-radius token resolves like it does for the frame.
    el.shadowRoot!.append(probe);
    const expected = getComputedStyle(probe).borderTopLeftRadius;
    probe.remove();
    expect(getComputedStyle(base(el)).borderTopLeftRadius).to.equal(expected);
  });

  it('paints the frame, resting, striped, hovered, selected rows and sticky cells from --lr-table-surface', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-table-surface: rgb(10, 20, 30)">
        <lr-table aria-label="Accounts"></lr-table>
      </div>
    `);
    const el = wrapper.querySelector('lr-table') as LyraTable<Row>;
    el.columns = [{ key: 'name', label: 'Name', sticky: 'start', cell: (r) => r.name }, ...columns.slice(1)];
    el.rows = rows;
    await el.updateComplete;
    const bg = (node: Element) => getComputedStyle(node).backgroundColor;
    const surface = 'rgb(10, 20, 30)';
    expect(bg(base(el))).to.equal(surface);
    expect(bg(el.shadowRoot!.querySelector('[part="header-cell"][data-sticky]')!)).to.equal(surface);
    const [striped, row] = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]')) as [HTMLElement, HTMLElement];
    expect(striped.hasAttribute('data-stripe') && !row.hasAttribute('data-stripe')).to.equal(true);
    const stripedSticky = striped.querySelector('[part="cell"][data-sticky]') as HTMLElement;
    const stickyCell = row.querySelector('[part="cell"][data-sticky]') as HTMLElement;
    expect(bg(stripedSticky), 'striped sticky cell').to.equal(surface);
    expect(bg(stickyCell), 'resting sticky cell').to.equal(surface);
    row.setAttribute('aria-selected', 'true');
    expect(bg(stickyCell), 'selected sticky cell paints its own fill').to.equal(bg(row));
    expect(bg(stickyCell)).to.not.equal(surface);
    row.removeAttribute('aria-selected');
    await hoverUntilMatched(row, 'the row never matched :hover');
    await waitUntil(() => bg(stickyCell) === bg(row) && bg(stickyCell) !== surface, 'hover fill never reached the sticky cell');
    await resetMouse();
  });

  it("scroll-mode='auto' contains actual horizontal overflow inside a 320px allocation", async () => {
    const { wrapper, el } = await responsiveTable(320);
    const scrollport = base(el);
    await waitUntil(
      () => scrollport.scrollWidth > scrollport.clientWidth && getComputedStyle(scrollport).overflowX === 'auto',
      'the narrow table never became its own horizontal scrollport'
    );

    expect(scrollport.scrollWidth).to.be.greaterThan(scrollport.clientWidth);
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth + 1);
  });

  it("scroll-mode='auto' re-evaluates when its allocation moves between desktop and 320px", async () => {
    const { wrapper, el } = await responsiveTable(960);
    const scrollport = base(el);
    await waitUntil(() => getComputedStyle(scrollport).overflowX === 'clip');

    wrapper.style.inlineSize = '320px';
    await waitUntil(
      () => scrollport.scrollWidth > scrollport.clientWidth && getComputedStyle(scrollport).overflowX === 'auto',
      'the resized table never contained its horizontal overflow'
    );
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth + 1);

    wrapper.style.inlineSize = '960px';
    await waitUntil(
      () => scrollport.scrollWidth <= scrollport.clientWidth + 1 && getComputedStyle(scrollport).overflowX === 'clip',
      'the table never returned to page flow after its content fit again'
    );
  });

  it("scroll-mode='auto' re-evaluates intrinsic table growth without a host update", async () => {
    const { wrapper, el } = await responsiveTable(960);
    const scrollport = base(el);
    const table = el.shadowRoot!.querySelector('[part="table"]') as HTMLTableElement;
    await waitUntil(() => getComputedStyle(scrollport).overflowX === 'clip');

    table.style.minInlineSize = '1200px';
    await waitUntil(
      () => scrollport.scrollWidth > scrollport.clientWidth && getComputedStyle(scrollport).overflowX === 'auto',
      'intrinsic table growth never activated contained scrolling'
    );
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth + 1);

    table.style.removeProperty('min-inline-size');
    await waitUntil(
      () => scrollport.scrollWidth <= scrollport.clientWidth + 1 && getComputedStyle(scrollport).overflowX === 'clip',
      'intrinsic table shrinkage never restored page flow'
    );
  });
});

describe('decorative edges versus control boundaries', () => {
  // Distinct sentinels on the host itself: an inline declaration beats the shadow :host token
  // defaults, so each assertion names which of the two border tokens a surface is wired to. The
  // theme input repeats the control sentinel because the retry button is slotted into a nested
  // lr-empty, whose own :host re-derives --lr-color-border from that input.
  const borderTokens =
    '--lr-theme-color-surface-border: rgb(4, 5, 6); --lr-color-border: rgb(4, 5, 6); --lr-color-border-subtle: rgb(1, 2, 3)';
  const subtle = 'rgb(1, 2, 3)';
  const control = 'rgb(4, 5, 6)';

  it('draws the frame, rules and sticky seams with --lr-color-border-subtle', async () => {
    const stickyColumns: TableColumn<Row>[] = [
      { key: 'name', label: 'Name', sticky: 'start', cell: (r) => r.name },
      { key: 'score', label: 'Score', align: 'end', cell: (r) => r.score },
    ];
    const el = (await fixture(html`<lr-table
      aria-label="People"
      filterable
      has-more
      data-lr-theme-scope style=${borderTokens}
    ></lr-table>`)) as LyraTable<Row>;
    el.columns = stickyColumns;
    el.rows = rows;
    await el.updateComplete;

    const part = (name: string): HTMLElement =>
      el.shadowRoot!.querySelector(`[part="${name}"]`) as HTMLElement;
    expect(getComputedStyle(part('base')).borderTopColor, 'frame').to.equal(subtle);
    expect(getComputedStyle(part('filter-label')).borderBottomColor, 'filter rule').to.equal(subtle);
    expect(getComputedStyle(part('header-cell')).borderBottomColor, 'header underline').to.equal(subtle);
    expect(getComputedStyle(part('cell')).borderBottomColor, 'row rule').to.equal(subtle);
    expect(getComputedStyle(part('cell')).boxShadow, 'sticky seam').to.include(subtle);
  });

  it('keeps the only drawn edge of the load-more button on --lr-color-border', async () => {
    const el = (await fixture(html`<lr-table
      aria-label="People"
      has-more
      data-lr-theme-scope style=${borderTokens}
      .columns=${columns}
      .rows=${rows}
    ></lr-table>`)) as LyraTable<Row>;
    await el.updateComplete;

    const more = el.shadowRoot!.querySelector('[part="more-button"]') as HTMLElement;
    expect(getComputedStyle(more).borderTopWidth, 'load-more edge width').to.not.equal('0px');
    expect(getComputedStyle(more).borderTopColor, 'load-more edge').to.equal(control);
  });

  it('keeps the filter field and retry button boundaries on --lr-color-border', async () => {
    const el = (await fixture(html`<lr-table
      aria-label="People"
      filterable
      error
      data-lr-theme-scope style=${borderTokens}
      .columns=${columns}
      .rows=${rows}
    ></lr-table>`)) as LyraTable<Row>;
    await el.updateComplete;

    const filter = el.shadowRoot!.querySelector('[part="filter"]') as HTMLElement;
    const retry = el.shadowRoot!.querySelector('[part="retry-button"]') as HTMLElement;
    const errorCell = el.shadowRoot!.querySelector('[part="error-cell"]') as HTMLElement;
    expect(getComputedStyle(filter).borderTopColor, 'filter field').to.equal(control);
    expect(getComputedStyle(retry).borderTopColor, 'retry button').to.equal(control);
    expect(getComputedStyle(errorCell).borderBottomColor, 'error row rule').to.equal(subtle);
  });
});
