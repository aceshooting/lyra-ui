import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from "@open-wc/testing";
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-document-library.js';
import type {
  DocumentLibraryCursorSource,
  LyraDocumentLibrary,
  LibraryDocument,
} from '../../lr-document-library.js';
import type { LyraTable } from '../../lr-table.js';
import { docs, findCheckbox } from '../../../../test/document-library-fixtures.js';

expectLocaleFallback('de-DE', ['documentLibraryClearSelection', 'documentLibraryFreshnessColumn', 'documentLibraryLabel', 'documentLibraryNameColumn', 'documentLibraryNoMatchesHeading', 'documentLibraryOwnerColumn', 'documentLibrarySearchPlaceholder', 'documentLibrarySelectAll', 'documentLibrarySelectColumn', 'documentLibrarySelectDocument', 'documentLibrarySelectedCount', 'documentLibraryTagsColumn', 'documentLibraryTypeColumn', 'documentLibraryUpdatedColumn', 'documentLibraryVersionColumn', 'fieldRequired', 'fileTypeFile', 'next', 'paginationLabel', 'paginationPage', 'previous', 'tableFilterLabel', 'tableFilterPlaceholder']);

describe("v9 controlled and immutable contracts", () => {
  const pageResetCases: {
    name: string;
    update: (library: LyraDocumentLibrary) => void;
    firstId: string;
  }[] = [
    { name: 'search query', update: (library) => { library.query = 'included'; }, firstId: 'd0' },
    { name: 'tag filter', update: (library) => { library.tagFilter = ['included']; }, firstId: 'd0' },
    { name: 'custom filter', update: (library) => { library.filter = (doc) => doc.owner === 'Included'; }, firstId: 'd0' },
    { name: 'sort column', update: (library) => { library.sortKey = 'owner'; }, firstId: 'd110' },
    { name: 'sort direction', update: (library) => { library.sortDir = 'desc'; }, firstId: 'd119' },
  ];

  for (const { name, update, firstId } of pageResetCases) {
    it(`returns to the first local page when the ${name} changes`, async () => {
      const documents = Array.from({ length: 120 }, (_, index) => ({
        id: `d${index}`,
        name: `Document ${String(index).padStart(3, '0')}`,
        owner: index < 110 ? 'Included' : 'Excluded',
        tags: index < 110 ? ['included'] : [],
      }));
      const el = await fixture<LyraDocumentLibrary>(
        html`<lr-document-library query="document" .documents=${documents}></lr-document-library>`,
      );
      const table = el.shadowRoot!.querySelector<LyraTable<LibraryDocument>>('lr-table')!;
      await table.updateComplete;
      const pager = table.shadowRoot!.querySelector('lr-pagination')!;
      const jump = pager.shadowRoot!.querySelector<HTMLInputElement>('[part="page-input"]')!;
      jump.value = '2';
      jump.dispatchEvent(new Event('change'));
      await table.updateComplete;
      expect(table.page).to.equal(2);
      expect(table.pageRows[0]?.id).to.equal('d100');

      update(el);
      await el.updateComplete;
      await table.updateComplete;
      expect(table.page).to.equal(1);
      expect(table.pageRows[0]?.id).to.equal(firstId);
    });
  }

  it("snapshots readonly collection inputs at assignment time", async () => {
    const inputDate = new Date("2026-01-02T00:00:00.000Z");
    const inputDocumentTags = ["stable"];
    const inputDocuments: LibraryDocument[] = [
      { id: "owned", name: "Owned.md", tags: inputDocumentTags, updatedAt: inputDate },
    ];
    const inputSelected = ["owned"];
    const inputTags = ["stable"];
    const el = (await fixture(
      html`<lr-document-library></lr-document-library>`
    )) as LyraDocumentLibrary;
    el.documents = inputDocuments;
    el.selectedDocumentIds = inputSelected;
    el.tagFilter = inputTags;

    inputDocuments[0]!.name = "Mutated.md";
    inputDocumentTags.push("mutated");
    inputDocuments.length = 0;
    inputDate.setUTCFullYear(2030);
    inputSelected.length = 0;
    inputTags.length = 0;
    await el.updateComplete;

    expect(el.documents).to.have.lengthOf(1);
    expect(el.documents[0]!.name).to.equal("Owned.md");
    expect(el.documents[0]!.tags).to.deep.equal(["stable"]);
    expect((el.documents[0]!.updatedAt as Date).toISOString()).to.equal("2026-01-02T00:00:00.000Z");
    expect(el.selectedDocumentIds).to.deep.equal(["owned"]);
    expect(el.tagFilter).to.deep.equal(["stable"]);
    expect(Object.isFrozen(el.documents)).to.equal(true);
    expect(Object.isFrozen(el.documents[0])).to.equal(true);
    expect(Object.isFrozen(el.documents[0]!.tags)).to.equal(true);
    expect(Object.isFrozen(el.selectedDocumentIds)).to.equal(true);
    expect(Object.isFrozen(el.tagFilter)).to.equal(true);

    (el.documents[0]!.updatedAt as Date).setUTCFullYear(2040);
    el.requestUpdate();
    await el.updateComplete;
    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
    expect(table.shadowRoot!.querySelector("[data-row-key]")!.textContent).to.include("2026");
  });

  it("exposes a controlled query and emits an isolated readonly filter snapshot", async () => {
    const el = (await fixture(
      html`<lr-document-library .documents=${docs}></lr-document-library>`
    )) as LyraDocumentLibrary;
    (el as unknown as { query: string }).query = "alpha";
    await el.updateComplete;

    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
    expect(table.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(1);

    let detail: Record<string, unknown> | undefined;
    el.addEventListener("lr-filter-change", (event) => {
      detail = (event as CustomEvent).detail;
    });
    const search = el.shadowRoot!.querySelector("lr-input")! as unknown as HTMLElement & { value: string };
    search.value = "zeta";
    search.dispatchEvent(
      new CustomEvent("lr-input", { detail: { value: "zeta" }, bubbles: true, composed: true })
    );

    expect(detail).to.deep.equal({ query: "zeta", searchTerm: "zeta", tags: [], matchCount: 1 });
    expect(Object.isFrozen(detail)).to.equal(true);
    expect(Object.isFrozen(detail?.["tags"])).to.equal(true);
  });

  it("publishes fresh frozen selection snapshots that cannot mutate component state or prior events", async () => {
    const el = (await fixture(
      html`<lr-document-library .documents=${docs}></lr-document-library>`
    )) as LyraDocumentLibrary;
    const details: Array<{ documentIds: readonly string[] }> = [];
    el.addEventListener("lr-selection-change", (event) => details.push(event.detail));
    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;

    findCheckbox(table, 0).click();
    await el.updateComplete;
    findCheckbox(table, 1).click();
    await el.updateComplete;

    expect(details.length).to.equal(2);
    expect(Object.isFrozen(details[0])).to.equal(true);
    expect(Object.isFrozen(details[0]!.documentIds)).to.equal(true);
    expect(details[0]!.documentIds).to.deep.equal(["d1"]);
    expect(details[1]!.documentIds).to.deep.equal(["d1", "d3"]);
    expect(details[0]!.documentIds === details[1]!.documentIds).to.equal(false);
    expect([...el.selectedDocumentIds]).to.deep.equal(["d1", "d3"]);
  });

  it("puts the composed table in multiple selection mode so selected ids reach row semantics", async () => {
    const el = (await fixture(
      html`<lr-document-library .documents=${docs} .selectedDocumentIds=${["d1"]}></lr-document-library>`
    )) as LyraDocumentLibrary;
    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement & { selectionMode: string };
    expect(table.selectionMode).to.equal("multiple");
    const selectedRows = table.shadowRoot!.querySelectorAll('[part="row"][aria-selected="true"]');
    expect(selectedRows.length).to.equal(1);
  });

  it("contains the table selection event and keeps row activation from changing checkbox-owned selection", async () => {
    const el = (await fixture(
      html`<lr-document-library .documents=${docs} .selectedDocumentIds=${["d1"]}></lr-document-library>`
    )) as LyraDocumentLibrary;
    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement & {
      selectedRowKeys: readonly (string | number)[];
      updateComplete: Promise<unknown>;
    };
    let leakedTableSelections = 0;
    el.addEventListener("lr-selection-change", (event) => {
      if (event.composedPath()[0] === table) leakedTableSelections++;
    });

    const secondRow = table.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]')[1]!;
    secondRow.click();
    await table.updateComplete;

    expect(leakedTableSelections).to.equal(0);
    expect(el.selectedDocumentIds).to.deep.equal(["d1"]);
    expect([...table.selectedRowKeys]).to.deep.equal(['d1']);
  });

  it("translates canonical sort request/commit phases and honors a wrapper veto", async () => {
    const el = (await fixture(
      html`<lr-document-library .documents=${docs}></lr-document-library>`
    )) as LyraDocumentLibrary;
    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
    const headers = table.shadowRoot!.querySelectorAll('[part="header-cell"]');
    const details: Array<Record<string, unknown>> = [];
    el.addEventListener("lr-sort-request", (event) => details.push((event as CustomEvent).detail));
    el.addEventListener("lr-sort", (event) => details.push((event as CustomEvent).detail));
    (headers[3] as HTMLElement).click();

    expect(details).to.deep.equal([
      { phase: "request", sortKey: "version", sortDir: "asc" },
      { phase: "commit", sortKey: "version", sortDir: "asc" },
    ]);
    expect((el as unknown as { sortDir: string }).sortDir).to.equal("asc");

    el.addEventListener("lr-sort-request", (event) => event.preventDefault(), { once: true });
    (headers[4] as HTMLElement).click();
    expect((el as unknown as { sortKey: string }).sortKey).to.equal("version");
  });

  it("contains the composed table pagination event and inherits the bounded default projection", async () => {
    const many = Array.from({ length: 130 }, (_, index) => ({
      id: `d-${index}`,
      name: `Document ${String(index).padStart(3, "0")}`,
    }));
    const el = (await fixture(
      html`<lr-document-library .documents=${many}></lr-document-library>`
    )) as LyraDocumentLibrary;
    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
    expect(table.shadowRoot!.querySelectorAll('[part="row"]').length).to.equal(100);
    expect(table.shadowRoot!.querySelectorAll("lr-pagination").length).to.equal(1);

    let leaked = 0;
    el.addEventListener("lr-page-change", () => leaked++);
    table.dispatchEvent(
      new CustomEvent("lr-page-change", { detail: { page: 2 }, bubbles: true, composed: true })
    );
    expect(leaked).to.equal(0);
  });
});

describe('document-library containment, cursor recovery, rollback sync, descriptors, focus ring, and whitespace', () => {
  const createCursorSource = (scope = 'scope-a'): DocumentLibraryCursorSource => ({
    revision: 'r1',
    scope,
    query: async () => ({
      rows: [{ key: 'd1', value: { id: 'd1', name: 'Alpha Overview.docx', tags: ['ops'] } }],
      nextCursor: null,
    }),
  });

  it('contains lr-change-request on the composed search input and prevents ancestor vetoes from reverting it', async () => {
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${docs}></lr-document-library>`);
    const search = el.shadowRoot!.querySelector<HTMLElement & { value: string; updateComplete: Promise<boolean> }>('[part="search"]')!;
    await search.updateComplete;
    const childRequests: string[] = [];
    const leaked: string[] = [];
    const onChildRequest = (event: Event): void => {
      childRequests.push((event as CustomEvent<{ value: string }>).detail.value);
    };
    const onAncestorVeto = (event: Event): void => {
      leaked.push(event.type);
      event.preventDefault();
    };
    search.addEventListener('lr-change-request', onChildRequest);
    el.addEventListener('lr-change-request', onAncestorVeto);
    document.addEventListener('lr-change-request', onAncestorVeto);
    try {
      search.focus();
      await sendKeys({ type: 'Alpha' });
      await sendKeys({ press: 'Enter' });
      await el.updateComplete;
      await search.updateComplete;
      expect(childRequests).to.include('Alpha');
      expect(leaked).to.deep.equal([]);
      expect(el.query).to.equal('Alpha');
      expect(search.value).to.equal('Alpha');

      await sendKeys({ type: '!' });
      search.shadowRoot!.querySelector('input')!.blur();
      await el.updateComplete;
      await search.updateComplete;
      expect(childRequests).to.include('Alpha!');
      expect(leaked).to.deep.equal([]);
      expect(el.query).to.equal('Alpha!');
      expect(search.value).to.equal('Alpha!');
    } finally {
      search.removeEventListener('lr-change-request', onChildRequest);
      el.removeEventListener('lr-change-request', onAncestorVeto);
      document.removeEventListener('lr-change-request', onAncestorVeto);
    }
  });

  it('prunes off-inventory selection and tags on cursorSource exit and clears invalid cursor flags on exit and same-ref recovery', async () => {
    const el = await fixture<LyraDocumentLibrary>(
      html`<lr-document-library .documents=${docs} .cursorSource=${createCursorSource('scope-a')}></lr-document-library>`,
    );
    await waitUntil(() => el.cursorNavigation.status === 'ready', 'initial cursor load');
    el.selectedDocumentIds = ['d1', 'off-inventory'];
    el.tagFilter = ['ops', 'off-tag'];
    await waitUntil(() => el.cursorNavigation.status === 'ready', 'cursor query with selection and tags');

    el.cursorSource = undefined;
    await el.updateComplete;
    expect(el.selectedDocumentIds).to.deep.equal(['d1']);
    expect(el.tagFilter).to.deep.equal(['ops']);

    el.cursorSource = createCursorSource('scope-b');
    await waitUntil(() => el.cursorNavigation.status === 'ready', 're-entered cursor mode');
    el.selectedDocumentIds = ['d1'];
    el.tagFilter = ['ops'];
    await waitUntil(() => el.cursorNavigation.status === 'ready', 'cursor valid inputs');
    const validSelection = el.selectedDocumentIds;
    const validTags = el.tagFilter;

    el.selectedDocumentIds = [''];
    await waitUntil(() => el.cursorNavigation.status === 'error', 'invalid cursor selection');
    el.selectedDocumentIds = validSelection;
    await waitUntil(() => el.cursorNavigation.status === 'ready', 'same-ref selection recovery');

    el.tagFilter = [''];
    await waitUntil(() => el.cursorNavigation.status === 'error', 'invalid cursor tagFilter');
    el.tagFilter = validTags;
    await waitUntil(() => el.cursorNavigation.status === 'ready', 'same-ref tagFilter recovery');

    el.selectedDocumentIds = [''];
    el.tagFilter = [''];
    await waitUntil(() => el.cursorNavigation.status === 'error', 'both cursor inputs invalid');
    el.cursorSource = undefined;
    await el.updateComplete;
    el.cursorSource = createCursorSource('scope-c');
    await waitUntil(() => el.cursorNavigation.status === 'ready', 'flags cleared on cursor exit');

    el.tagFilter = [''];
    await waitUntil(() => el.cursorNavigation.status === 'error', 'invalid cursor tag before disconnect');
    const parent = el.parentElement!;
    el.remove();
    el.cursorSource = undefined;
    parent.append(el);
    await el.updateComplete;
    el.cursorSource = createCursorSource('scope-d');
    await waitUntil(() => el.cursorNavigation.status === 'ready', 'flags cleared on disconnected cursor exit');
  });

  it('re-syncs controlled search, checkbox, and tag-filter children on rollback and ignores non-target or malformed child events', async () => {
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${docs}></lr-document-library>`);
    const table = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-table')!;
    const search = el.shadowRoot!.querySelector<HTMLElement & { value: string; updateComplete: Promise<boolean> }>('[part="search"]')!;
    const combobox = el.shadowRoot!.querySelector<HTMLElement & { value: string[]; updateComplete: Promise<boolean> }>('[part="tag-filter"]')!;
    await Promise.all([table.updateComplete, search.updateComplete, combobox.updateComplete]);

    const rollbackFilter = (): void => {
      el.query = '';
      el.tagFilter = [];
    };
    const rollbackSelection = (): void => {
      el.selectedDocumentIds = [];
    };
    el.addEventListener('lr-filter-change', rollbackFilter);
    el.addEventListener('lr-selection-change', rollbackSelection);
    try {
      search.value = 'Alpha';
      search.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Alpha' }, bubbles: true, composed: true }));
      await el.updateComplete;
      await search.updateComplete;
      expect(el.query).to.equal('');
      expect(search.value).to.equal('');

      combobox.value = ['ops'];
      combobox.dispatchEvent(new Event('change', { bubbles: true }));
      await el.updateComplete;
      await combobox.updateComplete;
      expect(el.tagFilter).to.deep.equal([]);
      expect(combobox.value).to.deep.equal([]);

      const rowCheckbox = table.shadowRoot!.querySelector<HTMLElement & { checked: boolean; updateComplete: Promise<boolean> }>('tbody lr-checkbox')!;
      const headerCheckbox = table.shadowRoot!.querySelector<HTMLElement & { checked: boolean; indeterminate: boolean; updateComplete: Promise<boolean> }>('thead lr-checkbox')!;
      await Promise.all([rowCheckbox.updateComplete, headerCheckbox.updateComplete]);

      rowCheckbox.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.click();
      await el.updateComplete;
      await table.updateComplete;
      await Promise.all([rowCheckbox.updateComplete, headerCheckbox.updateComplete]);
      expect(el.selectedDocumentIds).to.deep.equal([]);
      expect(rowCheckbox.checked).to.equal(false);
      expect(headerCheckbox.checked).to.equal(false);
      expect(headerCheckbox.indeterminate).to.equal(false);

      headerCheckbox.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.click();
      await el.updateComplete;
      await table.updateComplete;
      await Promise.all([rowCheckbox.updateComplete, headerCheckbox.updateComplete]);
      expect(el.selectedDocumentIds).to.deep.equal([]);
      expect(headerCheckbox.checked).to.equal(false);
      expect(headerCheckbox.indeterminate).to.equal(false);
    } finally {
      el.removeEventListener('lr-filter-change', rollbackFilter);
      el.removeEventListener('lr-selection-change', rollbackSelection);
    }

    let filterEvents = 0;
    const countFilters = (): void => { filterEvents += 1; };
    el.addEventListener('lr-filter-change', countFilters);
    try {
      const searchChild = document.createElement('span');
      search.append(searchChild);
      searchChild.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'spoof' }, bubbles: true }));
      searchChild.remove();
      search.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 42 } }));
      const option = combobox.querySelector('lr-option')!;
      option.dispatchEvent(new Event('change', { bubbles: true }));
      await el.updateComplete;
      expect(filterEvents).to.equal(0);
      expect(el.query).to.equal('');
      expect(el.tagFilter).to.deep.equal([]);
    } finally {
      el.removeEventListener('lr-filter-change', countFilters);
    }
  });

  it('restores a partial select-all checkbox when a listener reverts the selection', async () => {
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${docs} .selectedDocumentIds=${['d1']}></lr-document-library>`);
    const table = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-table')!;
    await table.updateComplete;
    const header = table.shadowRoot!.querySelector<HTMLElement & { checked: boolean; indeterminate: boolean; updateComplete: Promise<boolean> }>('thead lr-checkbox')!;
    await header.updateComplete;
    const state = (): unknown[] => [header.checked, header.indeterminate,
      header.shadowRoot!.querySelector('[aria-checked]')?.getAttribute('aria-checked') ?? header.getAttribute('aria-checked')];
    const partial = state();
    expect(partial.slice(0, 2)).to.deep.equal([false, true]);
    let requests = 0;
    el.addEventListener('lr-selection-change', () => {
      requests += 1;
      el.selectedDocumentIds = ['d1'];
    });
    header.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.click();
    await el.updateComplete;
    await table.updateComplete;
    await header.updateComplete;
    expect(requests).to.equal(1);
    expect(el.selectedDocumentIds).to.deep.equal(['d1']);
    expect(state()).to.deep.equal(partial);
  });

  it('snapshots selectedDocumentIds and tagFilter via own data descriptors and lets newer reentrant writes win', async () => {
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${docs}></lr-document-library>`);
    let getterCalls = 0;
    let iteratorCalls = 0;
    const makeGuarded = (validValue: string): string[] => {
      const list = new Array<string>(3);
      Object.defineProperty(list, '0', {
        enumerable: true,
        get(): string {
          getterCalls += 1;
          return 'd1';
        },
      });
      list[2] = validValue;
      list[Symbol.iterator] = () => {
        iteratorCalls += 1;
        return [validValue].values();
      };
      return list;
    };

    el.selectedDocumentIds = makeGuarded('d2');
    el.tagFilter = makeGuarded('ops');
    await el.updateComplete;
    expect(getterCalls).to.equal(0);
    expect(iteratorCalls).to.equal(0);
    expect(el.selectedDocumentIds).to.deep.equal(['d2']);
    expect(el.tagFilter).to.deep.equal(['ops']);

    const reentrantSelection = new Proxy(['d1'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') el.selectedDocumentIds = ['d3'];
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    el.selectedDocumentIds = reentrantSelection;
    expect(el.selectedDocumentIds).to.deep.equal(['d3']);

    const reentrantTags = new Proxy(['ops'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') el.tagFilter = ['onboarding'];
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    el.tagFilter = reentrantTags;
    expect(el.tagFilter).to.deep.equal(['onboarding']);
  });

  it('renders the token focus ring on cursor-navigation when focused via keyboard modality', async () => {
    const el = await fixture<LyraDocumentLibrary>(
      html`<lr-document-library .cursorSource=${createCursorSource()}></lr-document-library>`,
    );
    await waitUntil(() => el.cursorNavigation.status === 'ready', 'cursor navigation rendered');
    el.style.setProperty('--lr-focus-ring-width', '3px');
    el.style.setProperty('--lr-focus-ring-color', 'rgb(1, 2, 3)');
    const nav = el.shadowRoot!.querySelector<HTMLElement>('[part="cursor-navigation"]')!;
    await focusByKeyboard(nav);
    expect(nav.matches(':focus-visible')).to.equal(true);
    const style = getComputedStyle(nav);
    expect(style.outlineStyle).to.equal('solid');
    expect(style.outlineWidth).to.equal('3px');
    expect(style.outlineColor).to.equal('rgb(1, 2, 3)');
  });

  it('renders no template whitespace inside document-library or its button parts under white-space: pre', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div><lr-document-library .documents=${docs} .selectedDocumentIds=${['d1']}></lr-document-library></div>`,
    );
    wrapper.style.whiteSpace = 'pre';
    const el = wrapper.querySelector<LyraDocumentLibrary>('lr-document-library')!;
    await el.updateComplete;
    const table = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-table')!;
    await table.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="clear-selection"]') !== null).to.equal(true);
    expect(
      renderedTemplateWhitespace(el.shadowRoot!, { allow: (text) => text.getRootNode() !== el.shadowRoot }),
    ).to.deep.equal([]);
    const nameButtons = [...table.shadowRoot!.querySelectorAll('[part="document-name"]')];
    expect(nameButtons.length).to.equal(3);
    for (const button of nameButtons) {
      expect(renderedTemplateWhitespace(button)).to.deep.equal([]);
    }
  });
});
