import { sinkTexts } from '../../../../test/announcements.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-document-library.js';
import type {
  DocumentLibraryCursorSource,
  LyraDocumentLibrary,
  LibraryDocument,
} from '../../lr-document-library.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";

const docs: LibraryDocument[] = [
  {
    id: "d2",
    name: "Zeta Runbook.pdf",
    mimeType: "application/pdf",
    version: "v2",
    owner: "Priya",
    tags: ["ops", "runbook"],
    freshness: "stale",
    updatedAt: "2024-01-05T00:00:00.000Z",
  },
  {
    id: "d1",
    name: "Alpha Overview.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    version: "v10",
    owner: "Jordan",
    tags: ["onboarding"],
    freshness: "fresh",
    updatedAt: "2024-06-01T00:00:00.000Z",
  },
  {
    id: "d3",
    name: "Mid Spec.md",
    version: "v1",
    owner: "Alex",
    freshness: "aging",
    updatedAt: "2024-03-15T00:00:00.000Z",
  },
];

function sinkElement(doc: Document = document): HTMLElement | null {
  return doc.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  );
}

function findCheckbox(table: HTMLElement, rowIndex: number): HTMLElement {
  const rows = table.shadowRoot!.querySelectorAll("[data-row-key]");
  return rows[rowIndex]!.querySelector(
    "lr-checkbox"
  )!.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
}

expectLocaleFallback('de-DE', ['documentLibraryClearSelection', 'documentLibraryFreshnessColumn', 'documentLibraryLabel', 'documentLibraryNameColumn', 'documentLibraryNoMatchesHeading', 'documentLibraryOwnerColumn', 'documentLibrarySearchPlaceholder', 'documentLibrarySelectAll', 'documentLibrarySelectColumn', 'documentLibrarySelectDocument', 'documentLibrarySelectedCount', 'documentLibraryTagsColumn', 'documentLibraryTypeColumn', 'documentLibraryUpdatedColumn', 'documentLibraryVersionColumn', 'fieldRequired', 'fileTypeFile', 'next', 'paginationLabel', 'paginationPage', 'previous', 'tableFilterLabel', 'tableFilterPlaceholder']);

it("renders every document as a grid row, sorted by name ascending by default (unsorted input)", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const names = [
    ...table.shadowRoot!.querySelectorAll('[part="document-name"]'),
  ].map((btn) => btn.textContent!.trim());
  // Input order is d2 (Zeta), d1 (Alpha), d3 (Mid) -- deliberately unsorted, so this only
  // passes if the component actually sorts rather than merely preserving input order.
  expect(names).to.deep.equal([
    "Alpha Overview.docx",
    "Mid Spec.md",
    "Zeta Runbook.pdf",
  ]);
});

it('rejects accessor-backed documents without invoking them while retaining later safe records', async () => {
  let idReads = 0;
  const source: Record<string, unknown> = {};
  Object.defineProperties(source, {
    id: {
      enumerable: true,
      get(): never {
        idReads += 1;
        throw new Error('do not invoke document accessors');
      },
    },
    name: { enumerable: true, value: 'One-read document' },
    owner: { enumerable: true, value: 'Avery' },
    tags: { enumerable: true, value: ['safe'] },
  });
  const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library></lr-document-library>`);
  el.documents = [
    source as unknown as LibraryDocument,
    { id: 'safe', name: 'Safe document', owner: 'Avery', tags: ['safe'] },
  ];
  await el.updateComplete;

  expect(idReads).to.equal(0);
  expect(el.documents.map((document) => document.id)).to.deep.equal(['safe']);
  expect(el.documents[0]!.name).to.equal('Safe document');
});

it("keeps the first unique nonempty document id before filtering, selection, rows, counts, and open events", async () => {
  const first: LibraryDocument = { id: "shared", name: "First document", tags: ["first"] };
  const duplicate: LibraryDocument = { id: "shared", name: "Later duplicate", tags: ["duplicate"] };
  const el = (await fixture(
    html`<lr-document-library
      .documents=${[
        { id: "", name: "Blank document" },
        { id: "   ", name: "Whitespace document" },
        first,
        duplicate,
        { id: "other", name: "Other document" },
      ]}
      .selectedDocumentIds=${["", "   ", "shared", "missing"]}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;

  expect(el.documents.map((document) => [document.id, document.name])).to.deep.equal([
    ["shared", "First document"],
    ["other", "Other document"],
  ]);
  expect(el.selectedDocumentIds).to.deep.equal(["shared"]);
  const table = el.shadowRoot!.querySelector("lr-table")!;
  await waitUntil(() => table.shadowRoot!.querySelectorAll('[part="row"]').length === 2);
  expect(table.shadowRoot!.textContent).to.contain("First document");
  expect(table.shadowRoot!.textContent).not.to.contain("Later duplicate");

  const input = el.shadowRoot!.querySelector("lr-input")!;
  const filterEvent = oneEvent(el, "lr-filter-change");
  input.dispatchEvent(new CustomEvent("lr-input", {
    detail: { value: "duplicate" },
    bubbles: true,
    composed: true,
  }));
  expect((await filterEvent as CustomEvent).detail.matchCount).to.equal(0);

  input.dispatchEvent(new CustomEvent("lr-input", {
    detail: { value: "" },
    bubbles: true,
    composed: true,
  }));
  await waitUntil(() => table.shadowRoot!.querySelectorAll('[part="document-name"]').length === 2);
  const openEvent = oneEvent(el, "lr-open");
  (table.shadowRoot!.querySelector('[part="document-name"]') as HTMLButtonElement).click();
  expect((await openEvent as CustomEvent).detail).to.deep.equal({ documentId: "shared" });
});

it('omits documents with a missing name or non-string tags without reserving their ids', async () => {
  const el = await fixture<LyraDocumentLibrary>(html`
    <lr-document-library></lr-document-library>
  `);
  el.documents = [
    { id: 'shared' },
    { id: 'bad-tags', name: 'Bad tags', tags: [null] },
    { id: 'shared', name: 'Retained', tags: ['stable'] },
    { id: 'neighbor', name: 'Neighbor' },
  ] as unknown as LibraryDocument[];
  await el.updateComplete;

  expect(el.documents.map((document) => document.id)).to.deep.equal(['shared', 'neighbor']);
  const filterEvent = oneEvent(el, 'lr-filter-change');
  el.shadowRoot!.querySelector('lr-input')!.dispatchEvent(new CustomEvent('lr-input', {
    detail: { value: 'neighbor' },
    bubbles: true,
    composed: true,
  }));
  expect((await filterEvent as CustomEvent).detail.matchCount).to.equal(1);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('lr-table')).to.exist;
});

it("is accessible with no documents", async () => {
  const el = await fixture(html`<lr-document-library></lr-document-library>`);
  await expect(el).to.be.accessible();
});

it("is accessible with populated, tagged, selected, sorted rows", async () => {
  const el = (await fixture(
    html`<lr-document-library
      .documents=${docs}
      .selectedDocumentIds=${["d1"]}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  expect(table.shadowRoot!.querySelectorAll("[data-row-key]")).to.have.length(
    3
  );
  expect(el.shadowRoot!.querySelector('[part="selection-bar"]')).to.exist;
  await expect(el).to.be.accessible();
});

it("announces each user selection change once while the visible bar stays non-live", async () => {
  const el = (await fixture(
    html`<lr-document-library
      .documents=${docs}
      .selectedDocumentIds=${["d1"]}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  const bar = el.shadowRoot!.querySelector(
    '[part="selection-bar"]'
  ) as HTMLElement;
  expect(sinkTexts(), "preselection on mount must stay silent").to.deep.equal(
    []
  );
  expect(bar.getAttribute("role")).to.equal(null);
  expect(bar.getAttribute("aria-live")).to.equal(null);

  el.addEventListener("lr-selection-change", (event) => {
    el.selectedDocumentIds = (event as CustomEvent<{ documentIds: readonly string[] }>).detail.documentIds;
  });
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  findCheckbox(table, 1).click();
  await el.updateComplete;
  el.selectedDocumentIds = [...el.selectedDocumentIds];
  await el.updateComplete;
  el.selectedDocumentIds = [];
  await el.updateComplete;
  expect(sinkTexts()).to.deep.equal(["2 selected"]);

  el.remove();
  expect(sinkElement() === null).to.be.true;
});

it("re-targets selection announcements after cross-document adoption", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const iframe = document.createElement("iframe");
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  try {
    frameDocument.body.append(el);
    await el.updateComplete;
    findCheckbox(el.shadowRoot!.querySelector("lr-table") as HTMLElement, 0).click();
    await el.updateComplete;
    expect(
      sinkElement() === null,
      "the original document releases the adopted library"
    ).to.be.true;
    expect(sinkTexts('polite', frameDocument)).to.deep.equal(["1 selected"]);
  } finally {
    el.remove();
    iframe.remove();
  }
});

it("filters by search text (name/owner/tag substring) and emits lr-filter-change with matchCount", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const input = el.shadowRoot!.querySelector("lr-input")!;
  const listener = oneEvent(el, "lr-filter-change");
  (input as unknown as { value: string }).value = "priya";
  input.dispatchEvent(
    new CustomEvent("lr-input", {
      detail: { value: "priya" },
      bubbles: true,
      composed: true,
    })
  );
  const event = await listener;
  expect((event as CustomEvent).detail).to.deep.equal({
    searchTerm: "priya",
    tags: [],
    matchCount: 1,
  });
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  await waitUntil(
    () => table.shadowRoot!.querySelectorAll("[data-row-key]").length === 1
  );
});

it("translates child filter and selection events without leaking any native or prefixed aliases", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const rawCounts = { input: 0, change: 0, lrInput: 0, lrChange: 0 };
  let filterCount = 0;
  let selectionCount = 0;
  el.addEventListener("input", () => rawCounts.input++);
  el.addEventListener("change", () => rawCounts.change++);
  el.addEventListener("lr-input", () => rawCounts.lrInput++);
  el.addEventListener("lr-change", () => rawCounts.lrChange++);
  el.addEventListener("lr-filter-change", () => filterCount++);
  el.addEventListener("lr-selection-change", () => selectionCount++);

  const input = el.shadowRoot!.querySelector("lr-input") as HTMLElement & {
    value: string;
  };
  input.value = "priya";
  input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
  input.dispatchEvent(
    new CustomEvent("lr-input", {
      detail: { value: "priya" },
      bubbles: true,
      composed: true,
    })
  );
  input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  input.dispatchEvent(new CustomEvent("lr-change", { bubbles: true, composed: true }));
  await el.updateComplete;

  const combobox = el.shadowRoot!.querySelector(
    "lr-combobox"
  ) as HTMLElement & { value: string[] };
  combobox.value = ["ops"];
  combobox.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
  combobox.dispatchEvent(new CustomEvent("lr-input", { bubbles: true, composed: true }));
  combobox.dispatchEvent(
    new Event("change", { bubbles: true, composed: true })
  );
  combobox.dispatchEvent(new CustomEvent("lr-change", { bubbles: true, composed: true }));
  await el.updateComplete;

  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const checkbox = table.shadowRoot!.querySelector(
    "tbody lr-checkbox"
  ) as HTMLElement;
  checkbox.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
  checkbox.dispatchEvent(new CustomEvent("lr-input", { bubbles: true, composed: true }));
  checkbox.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  checkbox.dispatchEvent(
    new CustomEvent("lr-change", {
      detail: { checked: true },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;

  expect(filterCount).to.equal(2);
  expect(selectionCount).to.equal(1);
  expect(rawCounts).to.deep.equal({ input: 0, change: 0, lrInput: 0, lrChange: 0 });
});

it("filters by tag facet with AND semantics across multiple selected tags", async () => {
  const el = (await fixture(
    html`<lr-document-library
      .documents=${docs}
      .tagFilter=${["ops", "runbook"]}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const names = [
    ...table.shadowRoot!.querySelectorAll('[part="document-name"]'),
  ].map((btn) => btn.textContent!.trim());
  expect(names).to.deep.equal(["Zeta Runbook.pdf"]);
});

it('contains every undocumented tag-filter and table event at the composition boundary', async () => {
  const el = await fixture<LyraDocumentLibrary>(html`
    <lr-document-library .documents=${docs}></lr-document-library>
  `);
  const leaked: string[] = [];
  const comboboxEvents = [
    'lr-activate',
    'lr-show',
    'lr-after-show',
    'lr-hide',
    'lr-after-hide',
    'lr-filter',
    'lr-clear',
    'lr-invalid',
    'lr-change-request',
  ];
  const tableEvents = ['lr-priority-columns-visibility-change', 'lr-before-page-change'];
  for (const name of [...comboboxEvents, ...tableEvents]) {
    el.addEventListener(name, () => leaked.push(name));
  }
  const combobox = el.shadowRoot!.querySelector('lr-combobox')!;
  for (const name of comboboxEvents) {
    combobox.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
  }
  const table = el.shadowRoot!.querySelector('lr-table')!;
  for (const name of tableEvents) {
    table.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
  }
  expect(leaked).to.deep.equal([]);
});

it("does not render the tag filter combobox when no document declares a tag", async () => {
  const untagged: LibraryDocument[] = [{ id: "x", name: "Plain.txt" }];
  const el = await fixture(
    html`<lr-document-library .documents=${untagged}></lr-document-library>`
  );
  expect((el.shadowRoot!.querySelector("lr-combobox")) == null).to.be.true;
});

it("prunes a self-managed tag filter when its tag disappears so results remain clearable", async () => {
  const el = (await fixture(
    html`<lr-document-library
      .documents=${docs}
      .tagFilter=${["ops"]}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  expect(el.tagFilter).to.deep.equal(["ops"]);

  el.documents = [{ id: "plain", name: "Plain.txt" }];
  await el.updateComplete;

  expect(el.tagFilter).to.deep.equal([]);
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  expect(table.shadowRoot!.querySelectorAll("[data-row-key]").length).to.equal(
    1
  );
});

it("toggles sort direction on a repeated header activation and re-sorts rows (unsorted input)", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const nameHeader = table.shadowRoot!.querySelector(
    'th[data-col-key="name"]'
  ) as HTMLElement;

  const sortListener = oneEvent(el, "lr-sort");
  nameHeader.click();
  const sortEvent = await sortListener;
  expect((sortEvent as CustomEvent).detail).to.deep.equal({
    phase: "commit",
    sortKey: "name",
    sortDir: "desc",
  });
  await el.updateComplete;
  let names = [
    ...table.shadowRoot!.querySelectorAll('[part="document-name"]'),
  ].map((btn) => btn.textContent!.trim());
  expect(names).to.deep.equal([
    "Zeta Runbook.pdf",
    "Mid Spec.md",
    "Alpha Overview.docx",
  ]);

  const secondListener = oneEvent(el, "lr-sort");
  nameHeader.click();
  const secondEvent = await secondListener;
  expect((secondEvent as CustomEvent).detail).to.deep.equal({
    phase: "commit",
    sortKey: "name",
    sortDir: "asc",
  });
  await el.updateComplete;
  names = [...table.shadowRoot!.querySelectorAll('[part="document-name"]')].map(
    (btn) => btn.textContent!.trim()
  );
  expect(names).to.deep.equal([
    "Alpha Overview.docx",
    "Mid Spec.md",
    "Zeta Runbook.pdf",
  ]);
});

it("emits one host lr-sort event for one bubbling table lr-sort event", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  let count = 0;
  el.addEventListener("lr-sort", () => count++);

  table.dispatchEvent(
    new CustomEvent("lr-sort", {
      detail: { phase: "commit", sortKey: "name", sortDir: "desc" },
      bubbles: true,
      composed: true,
    })
  );
  await el.updateComplete;

  expect(count).to.equal(1);
});

it("does not leak the composed lr-table row events past the host under their own names", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  let count = 0;
  el.addEventListener("lr-row-activate", () => count++);
  el.addEventListener("lr-row-click", () => count++);

  for (const type of ["lr-row-activate", "lr-row-click"]) {
    table.dispatchEvent(
      new CustomEvent(type, {
        detail: { row: docs[0] },
        bubbles: true,
        composed: true,
      })
    );
  }
  await el.updateComplete;

  expect(count).to.equal(0);
});

it("sorts numerically-aware by version (v2 before v10)", async () => {
  const el = (await fixture(
    html`<lr-document-library
      .documents=${docs}
      sort-key="version"
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const names = [
    ...table.shadowRoot!.querySelectorAll('[part="document-name"]'),
  ].map((btn) => btn.textContent!.trim());
  expect(names).to.deep.equal([
    "Mid Spec.md",
    "Zeta Runbook.pdf",
    "Alpha Overview.docx",
  ]);
});

it("toggles a row selection via its checkbox and emits lr-selection-change", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const listener = oneEvent(el, "lr-selection-change");
  findCheckbox(table, 0).click(); // sorted order: row 0 is Alpha (d1)
  const event = await listener;
  const { documentIds, selectedRowKeys } = (event as CustomEvent<{ documentIds: readonly string[]; selectedRowKeys: readonly string[] }>).detail;
  expect(selectedRowKeys).to.equal(documentIds);
  expect(Object.isFrozen(selectedRowKeys)).to.equal(true);
  expect((event as CustomEvent).detail).to.deep.equal({ documentIds: ["d1"], selectedRowKeys: ["d1"] });
  expect(el.selectedDocumentIds).to.deep.equal(["d1"]);
});

it("select-all header checkbox selects/deselects every currently visible row and reflects indeterminate state", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const headerCheckboxBase = () =>
    (
      table.shadowRoot!.querySelector("thead lr-checkbox") as HTMLElement
    ).shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

  const listener = oneEvent(el, "lr-selection-change");
  headerCheckboxBase().click();
  const event = await listener;
  expect((event as CustomEvent).detail.documentIds).to.have.members(["d1", "d2", "d3"]);
  // The checkbox `.checked` property is set synchronously as part of this update, but reflecting
  // it into `aria-checked` requires `<lr-checkbox>`'s own nested update cycle to also complete --
  // a second, independent async cycle `el.updateComplete` (the outer element's own) does not wait
  // on. Poll instead of assuming one `await el.updateComplete` drains every nested level.
  await waitUntil(
    () => headerCheckboxBase().getAttribute("aria-checked") === "true"
  );

  // Deselect one row -- the header checkbox should now read indeterminate, not checked.
  const secondListener = oneEvent(el, "lr-selection-change");
  findCheckbox(table, 0).click(); // sorted order: row 0 is Alpha (d1)
  const secondEvent = await secondListener;
  expect((secondEvent as CustomEvent).detail.documentIds).to.have.members(["d2", "d3"]);
  await waitUntil(
    () => headerCheckboxBase().getAttribute("aria-checked") === "mixed"
  );
});

it('"Clear selection" empties selectedDocumentIds and emits lr-selection-change with an empty array', async () => {
  const el = (await fixture(
    html`<lr-document-library
      .documents=${docs}
      .selectedDocumentIds=${["d1", "d2"]}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  const clearButton = el.shadowRoot!.querySelector(
    '[part="clear-selection"]'
  ) as HTMLElement;
  const listener = oneEvent(el, "lr-selection-change");
  clearButton.click();
  const event = await listener;
  expect((event as CustomEvent).detail).to.deep.equal({ documentIds: [], selectedRowKeys: [] });
  expect(el.selectedDocumentIds).to.deep.equal([]);
  await el.updateComplete;
  expect((el.shadowRoot!.querySelector('[part="selection-bar"]')) == null).to.be.true;
});

it("declares a non-zero transition on the clear-selection link colour so press paint eases like lr-button", async () => {
  const el = (await fixture(
    html`<lr-document-library
      .documents=${docs}
      .selectedDocumentIds=${["d1"]}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  const clearButton = el.shadowRoot!.querySelector(
    '[part="clear-selection"]'
  ) as HTMLElement;
  const computed = getComputedStyle(clearButton);
  expect(computed.transitionDuration).to.not.equal("0s");
  expect(computed.transitionProperty).to.include("color");
});

it("leaves the resting clear-selection link colour unchanged (unset-regression)", async () => {
  const el = (await fixture(
    html`<lr-document-library
      .documents=${docs}
      .selectedDocumentIds=${["d1"]}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  const clearButton = el.shadowRoot!.querySelector(
    '[part="clear-selection"]'
  ) as HTMLElement;
  const sharedBrand = getComputedStyle(el).getPropertyValue("--lr-color-brand").trim();
  const probe = document.createElement("div");
  probe.style.color = sharedBrand;
  el.shadowRoot!.appendChild(probe);
  const resolvedBrand = getComputedStyle(probe).color;
  probe.remove();
  expect(getComputedStyle(clearButton).color).to.equal(resolvedBrand);
});

it("prunes a selected id that no longer exists in documents, without firing lr-selection-change", async () => {
  const el = (await fixture(
    html`<lr-document-library
      .documents=${docs}
      .selectedDocumentIds=${["d1", "ghost-id"]}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  expect(el.selectedDocumentIds).to.deep.equal(["d1"]);

  let fired = false;
  el.addEventListener("lr-selection-change", () => {
    fired = true;
  });
  el.documents = docs.filter((d) => d.id !== "d1");
  await el.updateComplete;
  expect(el.selectedDocumentIds).to.deep.equal([]);
  expect(fired).to.be.false;
});

it("normalizes stale and duplicate selectedDocumentIds assigned after mount", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  el.selectedDocumentIds = ["ghost-id", "d1", "d1"];
  await el.updateComplete;
  expect(el.selectedDocumentIds).to.deep.equal(["d1"]);
  expect(
    el
      .shadowRoot!.querySelector('[part="selection-count"]')!
      .textContent!.trim()
  ).to.equal("1 selected");
});

it("formats the selected count with the effective locale", async function () {
  // Rendering 1000 rows is inherently more expensive than the framework's default budget assumes,
  // especially on non-Chromium engines and under CI/full-suite contention -- give this one test a
  // margined threshold instead of the shared 6000ms default (see web-test-runner.config.js).
  this.timeout(20_000);
  const many = Array.from({ length: 1000 }, (_, index) => ({
    id: `d${index}`,
    name: `Document ${index}`,
  }));
  const el = (await fixture(
    html`<lr-document-library
      locale="de-DE"
      .documents=${many}
      .selectedDocumentIds=${many.map((document) => document.id)}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  expect(
    el
      .shadowRoot!.querySelector('[part="selection-count"]')!
      .textContent!.trim()
  ).to.equal("1.000 selected");
});

it("opens a document via its name button, firing lr-open with the document id", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const nameButton = table.shadowRoot!.querySelectorAll(
    '[part="document-name"]'
  )[0] as HTMLElement; // Alpha (d1)
  const listener = oneEvent(el, "lr-open");
  nameButton.click();
  const event = await listener;
  expect((event as CustomEvent).detail).to.deep.equal({ documentId: "d1" });
});

it("opens a document by activating its row elsewhere (non-interactive area), via lr-table lr-row-activate", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const row = table.shadowRoot!.querySelectorAll(
    "[data-row-key]"
  )[0] as HTMLElement; // Alpha (d1)
  const listener = oneEvent(el, "lr-open");
  row.click();
  const event = await listener;
  expect((event as CustomEvent).detail).to.deep.equal({ documentId: "d1" });
});

it("opens a document exactly once per row activation, even though lr-table also fires its deprecated alias", async () => {
  const el = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const row = table.shadowRoot!.querySelectorAll("[data-row-key]")[0] as HTMLElement;
  const opened: unknown[] = [];
  el.addEventListener("lr-open", (event) => opened.push((event as CustomEvent).detail));
  row.click();
  await el.updateComplete;
  expect(opened).to.deep.equal([{ documentId: "d1" }]);
});

it("renders the built-in English fallback with no locale/strings registered", async () => {
  const el = await fixture(html`<lr-document-library></lr-document-library>`);
  const input = el.shadowRoot!.querySelector("lr-input")!;
  expect(input.getAttribute("placeholder")).to.equal("Search documents");
});

it("reaches the DOM with a .strings override for the region label and search placeholder", async () => {
  const el = (await fixture(
    html`<lr-document-library
      .strings=${{
        documentLibraryLabel: "Bibliothèque de documents",
        documentLibrarySearchPlaceholder: "Rechercher",
      }}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
  ).to.equal("Bibliothèque de documents");
  expect(
    el.shadowRoot!.querySelector("lr-input")!.getAttribute("placeholder")
  ).to.equal("Rechercher");
});

it("treats an explicitly empty label as a real override, distinct from an omitted one", async () => {
  const explicit = (await fixture(
    html`<lr-document-library label="" .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  await explicit.updateComplete;
  expect(
    explicit.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
  ).to.equal("");

  const omitted = (await fixture(
    html`<lr-document-library .documents=${docs}></lr-document-library>`
  )) as LyraDocumentLibrary;
  await omitted.updateComplete;
  expect(
    omitted.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
  ).to.equal("Document library");
});

it("lets a host aria-label override label on the region and table, including late changes", async () => {
  const el = (await fixture(
    html`<lr-document-library
      label="Library"
      aria-label="Deployment documents"
      .documents=${docs}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  const table = el.shadowRoot!.querySelector("lr-table")!;
  expect(base.getAttribute("aria-label")).to.equal("Deployment documents");
  expect(table.getAttribute("aria-label")).to.equal("Deployment documents");

  el.setAttribute("aria-label", "Runtime documents");
  await el.updateComplete;
  expect(base.getAttribute("aria-label")).to.equal("Runtime documents");
  expect(table.getAttribute("aria-label")).to.equal("Runtime documents");

  el.removeAttribute("aria-label");
  await el.updateComplete;
  expect(base.getAttribute("aria-label")).to.equal("Library");
  expect(table.getAttribute("aria-label")).to.equal("Library");
});

it('renders under dir="rtl" and keeps document-open interaction working', async () => {
  const el = (await fixture(
    html`<lr-document-library
      dir="rtl"
      .documents=${docs}
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const nameButton = table.shadowRoot!.querySelectorAll(
    '[part="document-name"]'
  )[0] as HTMLElement;
  const listener = oneEvent(el, "lr-open");
  nameButton.click();
  const event = await listener;
  expect((event as CustomEvent).detail).to.deep.equal({ documentId: "d1" });
});

it("scrolls a 320px allocation horizontally rather than overflowing, hiding low-priority columns", async () => {
  const container = document.createElement("div");
  container.style.inlineSize = "320px";
  const el = (await fixture(
    html`<lr-document-library
      style="display:block"
      .documents=${docs}
    ></lr-document-library>`,
    { parentNode: container }
  )) as LyraDocumentLibrary;
  await el.updateComplete;
  expect((el as HTMLElement).getBoundingClientRect().width).to.be.at.most(320);

  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  await waitUntil(() => {
    const tagsHeader = table.shadowRoot!.querySelector(
      '[part="header-cell"][data-col-key="tags"]'
    );
    return (
      tagsHeader !== null && getComputedStyle(tagsHeader).display === "none"
    );
  });
  const nameHeader = table.shadowRoot!.querySelector(
    '[part="header-cell"][data-col-key="name"]'
  ) as HTMLElement;
  expect(getComputedStyle(nameHeader).display).to.not.equal("none");
});

it("sorts the Updated column chronologically, not alphabetically by its formatted date", async () => {
  // This component already orders `visibleDocuments` itself, comparing real timestamps. It then
  // handed `<lr-table>` both those ordered rows *and* a `sortKey`, without `sortMode="server"` --
  // so the table re-sorted them in client mode. With no `sortValue` on the column, client mode
  // falls back to `String(cell(row))`, and this column's `cell()` returns a *formatted* date, so
  // the order became alphabetical by month name and overrode the correct chronological one.
  const dated = [
    { id: "a", name: "Ancient.md", updatedAt: "2019-03-02T00:00:00Z" },
    { id: "b", name: "Recent.md", updatedAt: "2026-01-05T00:00:00Z" },
    { id: "c", name: "Middle.md", updatedAt: "2020-02-03T00:00:00Z" },
  ];
  const el = (await fixture(
    html`<lr-document-library
      .documents=${dated}
      sort-key="updatedAt"
      sort-dir="asc"
    ></lr-document-library>`
  )) as LyraDocumentLibrary;
  await el.updateComplete;

  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  const names = [
    ...table.shadowRoot!.querySelectorAll('[part="document-name"]'),
  ].map((btn) => btn.textContent!.trim());
  // Chronological. The alphabetical-by-formatted-date order would be
  // "Feb 3, 2020" < "Jan 5, 2026" < "Mar 2, 2019" -- i.e. Middle, Recent, Ancient.
  expect(names).to.deep.equal(["Ancient.md", "Middle.md", "Recent.md"]);
});

describe("v9 controlled and immutable contracts", () => {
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

  it("exposes controlled searchTerm and emits an isolated readonly filter snapshot", async () => {
    const el = (await fixture(
      html`<lr-document-library .documents=${docs}></lr-document-library>`
    )) as LyraDocumentLibrary;
    (el as unknown as { searchTerm: string }).searchTerm = "alpha";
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

    expect(detail).to.deep.equal({ searchTerm: "zeta", tags: [], matchCount: 1 });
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
      selectedRowKeys: ReadonlySet<string | number>;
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

describe("explicitly empty host aria-label", () => {
  it("keeps the region explicitly unnamed instead of falling back to the label property", async () => {
    const explicit = (await fixture(
      html`<lr-document-library
        label="Library"
        aria-label=""
        .documents=${docs}
      ></lr-document-library>`
    )) as LyraDocumentLibrary;
    await explicit.updateComplete;
    const base = explicit.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute("aria-label")).to.equal(true);
    expect(base.getAttribute("aria-label")).to.equal("");

    const omitted = (await fixture(
      html`<lr-document-library label="Library" .documents=${docs}></lr-document-library>`
    )) as LyraDocumentLibrary;
    await omitted.updateComplete;
    expect(
      omitted.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
    ).to.equal("Library");
  });
});

describe("lr-document-library contains the composed lr-combobox's lr-activate", () => {
  it("swallows it on a real tag pick, like the nine other child events it already contains", async () => {
    const el = await fixture<LyraDocumentLibrary>(html`
      <lr-document-library .documents=${docs}></lr-document-library>
    `);
    await el.updateComplete;
    const combobox = el.shadowRoot!.querySelector("lr-combobox") as HTMLElement & {
      open: boolean;
      readonly updateComplete: Promise<boolean>;
    };
    combobox.open = true;
    await combobox.updateComplete;
    await waitUntil(
      () => combobox.shadowRoot!.querySelectorAll('[part="option"]').length > 0,
      "expected the tag filter to render its rows"
    );
    const row = combobox.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!;

    let escaped = 0;
    let onChild = 0;
    const escapedListener = (): void => {
      escaped += 1;
    };
    // Added AFTER the template's own `@lr-activate` binding, on the same node: `stopPropagation()`
    // does not silence a same-node listener, so this proves the child really emitted rather than
    // the assertion passing because nothing fired at all.
    const childListener = (): void => {
      onChild += 1;
    };
    document.addEventListener("lr-activate", escapedListener);
    combobox.addEventListener("lr-activate", childListener);
    try {
      row.click();
      await el.updateComplete;
    } finally {
      document.removeEventListener("lr-activate", escapedListener);
      combobox.removeEventListener("lr-activate", childListener);
    }

    expect(onChild, "the composed tag filter did report the pick").to.equal(1);
    expect(
      escaped,
      "this library's documented surface is lr-library-filter; the child's raw event never escapes"
    ).to.equal(0);
  });
});

describe("error state", () => {
  it("forwards error/error-heading/error-description to the nested table, keeping the toolbar mounted", async () => {
    const el = (await fixture(
      html`<lr-document-library
        error
        error-heading="Inventory service unavailable"
        error-description="Retry the connection."
        .documents=${docs}
      ></lr-document-library>`
    )) as LyraDocumentLibrary;
    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement & {
      error: boolean;
    };
    await (table as unknown as { updateComplete: Promise<unknown> }).updateComplete;

    expect(el.shadowRoot!.querySelector('[part="toolbar"]')).to.exist;
    expect(table.error).to.equal(true);
    const failed = table.shadowRoot!.querySelector('lr-empty[part="error"]');
    expect(failed != null).to.equal(true);
    expect(failed!.getAttribute("heading")).to.equal("Inventory service unavailable");
    expect(failed!.getAttribute("description")).to.equal("Retry the connection.");
    expect(table.shadowRoot!.querySelector('[part="retry-button"]')).to.exist;
  });

  it("lets error take precedence over the nested table's empty state", async () => {
    const el = (await fixture(
      html`<lr-document-library error .documents=${[]}></lr-document-library>`
    )) as LyraDocumentLibrary;
    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
    await (table as unknown as { updateComplete: Promise<unknown> }).updateComplete;

    expect(table.shadowRoot!.querySelector('[part="error-row"]')).to.exist;
    expect(
      table.shadowRoot!.querySelector('lr-empty[part="empty"]') === null
    ).to.equal(true);
  });

  it("re-proposes its own cancelable lr-retry-request, clearing error only when the default action runs", async () => {
    const el = (await fixture(
      html`<lr-document-library error .documents=${docs}></lr-document-library>`
    )) as LyraDocumentLibrary;
    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement & {
      error: boolean;
    };
    await (table as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    const retryButton = table.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part="retry-button"]'
    )!;

    let received: CustomEvent | undefined;
    const vetoListener = (event: Event): void => {
      received = event as CustomEvent;
      event.preventDefault();
    };
    el.addEventListener("lr-retry-request", vetoListener);
    retryButton.click();
    expect(received?.cancelable).to.equal(true);
    expect(received?.defaultPrevented).to.equal(true);
    expect(el.error, "a vetoed retry must not clear error").to.equal(true);
    expect(
      table.error,
      "a vetoed retry must not clear the nested table error either"
    ).to.equal(true);
    el.removeEventListener("lr-retry-request", vetoListener);

    retryButton.click();
    await el.updateComplete;
    expect(el.error, "the default action clears the outer error").to.equal(false);
    expect(
      table.error,
      "the outer property re-syncs the nested table on the next render"
    ).to.equal(false);
  });

  it("emits one owned retry request without leaking the nested table request or retired alias", async () => {
    const el = (await fixture(
      html`<lr-document-library error .documents=${docs}></lr-document-library>`
    )) as LyraDocumentLibrary;
    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
    await (table as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    const retryButton = table.shadowRoot!.querySelector<HTMLButtonElement>(
      '[part="retry-button"]'
    )!;

    const events: string[] = [];
    el.addEventListener("lr-retry-request", (event) =>
      events.push(event.target === el ? 'owner' : 'child')
    );
    el.addEventListener("lr-retry", () => events.push('retired'));
    retryButton.click();
    expect(events).to.deep.equal(['owner']);
  });

  it("lets the error slot override the nested table's built-in failed-load content without hiding it when unused", async () => {
    const withoutSlot = (await fixture(
      html`<lr-document-library error .documents=${docs}></lr-document-library>`
    )) as LyraDocumentLibrary;
    const withoutTable = withoutSlot.shadowRoot!.querySelector("lr-table") as HTMLElement;
    await (withoutTable as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    expect(withoutTable.shadowRoot!.querySelector('lr-empty[part="error"]')).to.exist;

    const withSlot = (await fixture(
      html`<lr-document-library error .documents=${docs}
        ><div slot="error">Custom failure UI</div></lr-document-library
      >`
    )) as LyraDocumentLibrary;
    const withTable = withSlot.shadowRoot!.querySelector("lr-table") as HTMLElement;
    await (withTable as unknown as { updateComplete: Promise<unknown> }).updateComplete;

    const builtIn = withTable.shadowRoot!.querySelector('[part~="error"]') as HTMLElement;
    expect(builtIn.getClientRects().length).to.equal(0);

    const ownSlot = withSlot.shadowRoot!.querySelector(
      'slot[name="error"]'
    ) as HTMLSlotElement;
    expect(ownSlot != null).to.equal(true);
    expect(
      ownSlot.assignedElements({ flatten: true }).map((n) => n.textContent)
    ).to.deep.equal(["Custom failure UI"]);
  });

  it("is accessible in the error state", async () => {
    const el = (await fixture(
      html`<lr-document-library error .documents=${docs}></lr-document-library>`
    )) as LyraDocumentLibrary;
    const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
    await (table as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe("lr-document-library contains the composed lr-checkbox's lr-checkbox-toggle-request", () => {
  const CHECKBOX_EVENTS = ['lr-checkbox-toggle-request', 'input', 'change', 'lr-input', 'lr-change'];

  type ToggleProposal = CustomEvent<{ checked: boolean }>;
  type CheckboxEl = HTMLElement & {
    checked: boolean;
    readonly updateComplete: Promise<boolean>;
  };

  async function libraryWithCheckboxes(): Promise<{
    el: LyraDocumentLibrary;
    rowCheckbox: CheckboxEl;
    headerCheckbox: CheckboxEl;
  }> {
    const el = await fixture<LyraDocumentLibrary>(
      html`<lr-document-library .documents=${docs}></lr-document-library>`
    );
    const table = el.shadowRoot!.querySelector('lr-table') as HTMLElement & {
      readonly updateComplete: Promise<boolean>;
    };
    await table.updateComplete;
    // Sorted order: the first body row is Alpha (d1).
    const rowCheckbox = table.shadowRoot!.querySelector('tbody lr-checkbox') as CheckboxEl;
    const headerCheckbox = table.shadowRoot!.querySelector('thead lr-checkbox') as CheckboxEl;
    await rowCheckbox.updateComplete;
    await headerCheckbox.updateComplete;
    return { el, rowCheckbox, headerCheckbox };
  }

  function trackLeaks(el: HTMLElement): { leaked: string[]; stop: () => void } {
    const leaked: string[] = [];
    const onHost = (event: Event): void => {
      leaked.push(`host:${event.type}`);
    };
    const onDocument = (event: Event): void => {
      leaked.push(`document:${event.type}`);
    };
    for (const name of CHECKBOX_EVENTS) {
      el.addEventListener(name, onHost);
      document.addEventListener(name, onDocument);
    }
    return {
      leaked,
      stop: () => {
        for (const name of CHECKBOX_EVENTS) {
          el.removeEventListener(name, onHost);
          document.removeEventListener(name, onDocument);
        }
      },
    };
  }

  it('keeps row and select-all toggle proposals inside for native pointer and keyboard activation while lr-selection-change still reports', async () => {
    const { el, rowCheckbox, headerCheckbox } = await libraryWithCheckboxes();
    const proposals: ToggleProposal[] = [];
    const onProposal = (event: Event): void => {
      proposals.push(event as ToggleProposal);
    };
    const selections: string[][] = [];
    const onSelection = (event: Event): void => {
      selections.push([...(event as CustomEvent<{ documentIds: string[] }>).detail.documentIds]);
    };
    rowCheckbox.addEventListener('lr-checkbox-toggle-request', onProposal);
    headerCheckbox.addEventListener('lr-checkbox-toggle-request', onProposal);
    el.addEventListener('lr-selection-change', onSelection);
    const { leaked, stop } = trackLeaks(el);
    try {
      await resetMouse();
      rowCheckbox.scrollIntoView({ block: 'center', inline: 'center' });
      const rect = rowCheckbox.getBoundingClientRect();
      await sendMouse({
        type: 'click',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(() => selections.length === 1, 'native pointer activation did not select a row');

      headerCheckbox.focus();
      await sendKeys({ press: 'Space' });
      await waitUntil(() => selections.length === 2, 'keyboard activation did not select every row');
    } finally {
      await resetMouse();
      stop();
      rowCheckbox.removeEventListener('lr-checkbox-toggle-request', onProposal);
      headerCheckbox.removeEventListener('lr-checkbox-toggle-request', onProposal);
      el.removeEventListener('lr-selection-change', onSelection);
    }

    expect(leaked).to.deep.equal([]);
    expect(proposals.map((event) => event.detail.checked)).to.deep.equal([true, true]);
    expect(
      proposals.map((event) => event.defaultPrevented),
      'containment never cancels the child proposal'
    ).to.deep.equal([false, false]);
    expect(selections[0]).to.deep.equal(['d1']);
    expect([...selections[1]!].sort()).to.deep.equal(['d1', 'd2', 'd3']);
  });

  it('keeps a checkbox-level veto authoritative while containing the proposal', async () => {
    const { el, rowCheckbox } = await libraryWithCheckboxes();
    const vetoes: boolean[] = [];
    const onProposal = (event: Event): void => {
      event.preventDefault();
      vetoes.push(event.defaultPrevented);
    };
    let selectionChanges = 0;
    const onSelection = (): void => {
      selectionChanges += 1;
    };
    rowCheckbox.addEventListener('lr-checkbox-toggle-request', onProposal);
    el.addEventListener('lr-selection-change', onSelection);
    const { leaked, stop } = trackLeaks(el);
    try {
      rowCheckbox.focus();
      await sendKeys({ press: 'Space' });
      await waitUntil(() => vetoes.length === 1, 'keyboard activation did not propose a toggle');
      await rowCheckbox.updateComplete;
      await el.updateComplete;
    } finally {
      stop();
      rowCheckbox.removeEventListener('lr-checkbox-toggle-request', onProposal);
      el.removeEventListener('lr-selection-change', onSelection);
    }

    expect(vetoes).to.deep.equal([true]);
    expect(leaked).to.deep.equal([]);
    expect(selectionChanges).to.equal(0);
    expect(el.selectedDocumentIds).to.deep.equal([]);
    expect(rowCheckbox.checked).to.equal(false);
  });
});

describe('document-library retry request boundary', () => {
  it('forwards only the cancelable canonical request and preserves nested event ordering', async () => {
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library error></lr-document-library>`);
    const table = el.shadowRoot!.querySelector('lr-table') as HTMLElement & {
      error: boolean;
      updateComplete: Promise<unknown>;
    };
    await table.updateComplete;
    const events: string[] = [];
    const childRequests: Event[] = [];
    const childAliases: Event[] = [];
    table.addEventListener('lr-retry-request', event => childRequests.push(event));
    table.addEventListener('lr-retry', event => childAliases.push(event));
    el.addEventListener('lr-retry', event => events.push(event.type));
    el.addEventListener('lr-retry-request', event => {
      events.push(event.type);
      expect(event.cancelable).to.equal(true);
      expect((event as CustomEvent).detail).to.equal(null);
      expect(el.error, 'dispatch precedes the outer commit').to.equal(true);
      expect(table.error, 'dispatch precedes the nested commit').to.equal(true);
      event.preventDefault();
    });
    table.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!.click();
    await el.updateComplete;
    await table.updateComplete;
    expect(events).to.deep.equal(['lr-retry-request']);
    expect(childRequests).to.have.length(1);
    expect(childAliases).to.have.length(0);
    expect(el.error).to.equal(true);
    expect(table.error).to.equal(true);
  });
});

describe('document-library retry reentry', () => {
  it('cancels a nested child retry before an outer veto and releases the guard for the next attempt', async () => {
    const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library error></lr-document-library>`);
    const table = el.shadowRoot!.querySelector('lr-table') as HTMLElement & {
      error: boolean;
      updateComplete: Promise<unknown>;
    };
    await table.updateComplete;
    const button = table.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
    const events: string[] = [];
    const childRequests: Event[] = [];
    table.addEventListener('lr-retry-request', event => childRequests.push(event));
    el.addEventListener('lr-retry-request', () => events.push('request'));
    el.addEventListener('lr-retry-request', event => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      event.preventDefault();
    }, { once: true });
    button.click();
    await el.updateComplete;
    await table.updateComplete;
    expect(events).to.deep.equal(['request']);
    expect(childRequests).to.have.length(2);
    expect(childRequests.every(event => event.defaultPrevented)).to.equal(true);
    expect(el.error).to.equal(true);
    expect(table.error).to.equal(true);
    button.click();
    await el.updateComplete;
    await table.updateComplete;
    expect(events).to.deep.equal(['request', 'request']);
    expect(el.error).to.equal(false);
    expect(table.error).to.equal(false);
  });
});

it('reports omitted documents, respects the configured input limit and clears the notice on replacement', async () => {
  const library = await fixture<LyraDocumentLibrary>(html`<lr-document-library max-documents="2" .documents=${docs}></lr-document-library>`);
  expect(library.documents.map(doc => doc.id)).to.deep.equal(['d2', 'd1']);
  expect(library.documentsTruncated).to.equal(1);
  expect(library.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.contain('1');
  library.maxDocuments = 3;
  await library.updateComplete;
  expect(library.documentsTruncated).to.equal(0);
  expect(library.documents.length).to.equal(3);
  expect(library.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  library.documents = [docs[0]!, docs[0]!];
  expect(library.documentsTruncated).to.equal(1);
});

it('matches unaccented search, announces the result and preserves a localized blank-name fallback', async () => {
  const library = await fixture<LyraDocumentLibrary>(html`<lr-document-library label="   "
    .documents=${[{ id: '1', name: 'Café' }, { id: '2', name: 'Water' }]}
    .strings=${{ documentLibraryLabel: 'Inventory', viewerSearchMatchCount: { one: 'One matching document', other: '{count} matches' } }}>
    </lr-document-library>`);
  expect(library.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Inventory');
  library.shadowRoot!.querySelector('[part="search"]')!.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'cafe' } }));
  await library.updateComplete;
  expect(library.shadowRoot!.querySelector('lr-table')!.shadowRoot!.querySelectorAll('[data-row-key]').length).to.equal(1);
  await waitUntil(() => sinkTexts().includes('One matching document'), 'filtered document count');
});

it('selects the plural category from the numeric selection count and sizes its clear button', async () => {
  const library = await fixture<LyraDocumentLibrary>(html`<lr-document-library .documents=${docs}
    .selectedDocumentIds=${['d1']} .strings=${{ documentLibrarySelectedCount: { one: 'Single selection', other: 'Many selections' } }}></lr-document-library>`);
  expect(library.shadowRoot!.querySelector('[part="selection-count"]')!.textContent!.trim()).to.equal('Single selection');
  const rect = library.shadowRoot!.querySelector('[part="clear-selection"]')!.getBoundingClientRect();
  expect(Math.min(rect.width, rect.height)).to.be.at.least(24);
});

it('sorts a missing document owner as empty text in both directions', async () => {
  const library = await fixture<LyraDocumentLibrary>(html`<lr-document-library sort-key="owner"
    .documents=${[{ id: 'a', name: 'Missing' }, { id: 'b', name: 'Known', owner: 'Z' }]}></lr-document-library>`);
  for (const direction of ['asc', 'desc'] as const) {
    library.sortDir = direction;
    await library.updateComplete;
    const names = [...library.shadowRoot!.querySelector('lr-table')!.shadowRoot!.querySelectorAll('[part="document-name"]')];
    expect(names.map(name => name.textContent!.trim())).to.deep.equal(direction === 'asc' ? ['Missing', 'Known'] : ['Known', 'Missing']);
  }
});

it('lets a newer document assignment win during descriptor inspection', async () => {
  const library = await fixture<LyraDocumentLibrary>(html`<lr-document-library></lr-document-library>`);
  const replacement = [{ id: 'new', name: 'Replacement' }];
  const original = new Proxy([{ id: 'old', name: 'Old' }], {
    getOwnPropertyDescriptor(target, key) {
      if (key === '0') library.documents = replacement;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  library.documents = original;
  expect(library.documents.map(item => item.id)).to.deep.equal(['new']);
  library.maxDocuments = 0;
  expect(library.documentsTruncated).to.equal(1);
  library.maxDocuments = Number.MAX_SAFE_INTEGER;
  expect(library.maxDocuments).to.equal(100_000);
  expect(library.documents[0]!.id).to.equal('new');
});

it('reports malformed tag arrays and tolerates an unreadable inventory length', async () => {
  const library = await fixture<LyraDocumentLibrary>(html`<lr-document-library></lr-document-library>`);
  function unreadable<T>(list: T[]): T[] {
    return new Proxy(list, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('Unavailable length');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
  }
  library.maxDocuments = library.maxDocuments;
  library.documents = [{ id: 'bad', name: 'Invalid tags', tags: unreadable(['tag']) }];
  expect(library.documentsTruncated).to.equal(1);
  expect(library.documents.length).to.equal(0);
  library.documents = unreadable([{ id: 'bad', name: 'Unknown inventory' }]);
  expect(library.documents.length).to.equal(0);
  expect(library.documentsTruncated).to.equal(0);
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
      expect(el.searchTerm).to.equal('Alpha');
      expect(search.value).to.equal('Alpha');

      await sendKeys({ type: '!' });
      search.shadowRoot!.querySelector('input')!.blur();
      await el.updateComplete;
      await search.updateComplete;
      expect(childRequests).to.include('Alpha!');
      expect(leaked).to.deep.equal([]);
      expect(el.searchTerm).to.equal('Alpha!');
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
      el.searchTerm = '';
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
      expect(el.searchTerm).to.equal('');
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
      expect(el.searchTerm).to.equal('');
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
