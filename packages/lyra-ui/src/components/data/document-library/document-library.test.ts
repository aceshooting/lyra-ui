import { sinkTexts } from '../../../../test/announcements.js';
import { LYRA_DEFAULT_STRINGS } from '../../../internal/localization.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent, waitUntil } from "@open-wc/testing";
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-document-library.js';
import type {
  LyraDocumentLibrary,
  LibraryDocument,
  DocumentLibrarySource,
  DocumentLibraryCursorSource,
} from '../../lr-document-library.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";
import { docs, findCheckbox } from '../../../../test/document-library-fixtures.js';

function sinkElement(doc: Document = document): HTMLElement | null {
  return doc.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`
  );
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
    query: "priya",
    searchTerm: "priya",
    tags: [],
    matchCount: 1,
  });
  const table = el.shadowRoot!.querySelector("lr-table") as HTMLElement;
  await waitUntil(
    () => table.shadowRoot!.querySelectorAll("[data-row-key]").length === 1
  );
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

describe('sort-key and sort-dir normalization', () => {
  it('restores default ascending name sorting when sort-key or sort-dir attributes are removed or invalid', async () => {
    const el = await fixture<LyraDocumentLibrary>(html`
      <lr-document-library sort-key="owner" sort-dir="desc" .documents=${docs}></lr-document-library>
    `);
    const names = () =>
      [...el.shadowRoot!.querySelector('lr-table')!.shadowRoot!.querySelectorAll('[part="document-name"]')]
        .map((button) => button.textContent!.trim());

    el.removeAttribute('sort-dir');
    el.removeAttribute('sort-key');
    await el.updateComplete;
    expect([el.sortKey, el.sortDir]).to.deep.equal(['name', 'asc']);
    expect(names()).to.deep.equal(['Alpha Overview.docx', 'Mid Spec.md', 'Zeta Runbook.pdf']);

    el.setAttribute('sort-key', 'bogus');
    el.setAttribute('sort-dir', 'sideways');
    await el.updateComplete;
    expect([el.sortKey, el.sortDir]).to.deep.equal(['name', 'asc']);

    (el as unknown as { sortKey: string }).sortKey = 'invalid';
    (el as unknown as { sortDir: string }).sortDir = 'invalid';
    await el.updateComplete;
    expect([el.sortKey, el.sortDir]).to.deep.equal(['name', 'asc']);
  });

  it('keeps cursorSource queries valid when sort-key or sort-dir attributes are removed or invalidated', async () => {
    const queries: Array<{ sortKey: string; sortDir: string }> = [];
    const source: DocumentLibraryCursorSource = {
      revision: 'r1',
      scope: 'docs',
      async query(request) {
        queries.push({ sortKey: request.query.sortKey, sortDir: request.query.sortDir });
        return {
          rows: [{ key: 'd1', order: 0, value: { id: 'd1', name: 'Alpha' } }],
          nextCursor: 'c2',
          atEnd: false,
        };
      },
    };
    const el = await fixture<LyraDocumentLibrary>(html`
      <lr-document-library sort-key="owner" sort-dir="desc" .cursorSource=${source}></lr-document-library>
    `);
    await waitUntil(() => el.cursorNavigation.status === 'ready');

    el.removeAttribute('sort-key');
    el.removeAttribute('sort-dir');
    await el.updateComplete;
    await waitUntil(() => el.cursorNavigation.status === 'ready');
    expect([el.sortKey, el.sortDir]).to.deep.equal(['name', 'asc']);
    expect(queries.at(-1)).to.deep.equal({ sortKey: 'name', sortDir: 'asc' });
  });

  it('paints Highlight hover and active states on enabled cursor buttons under forced colors', async function () {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const source: DocumentLibraryCursorSource = {
        revision: 'r1',
        scope: 'fc',
        async query() {
          return {
            rows: [{ key: 'd1', order: 0, value: { id: 'd1', name: 'Alpha' } }],
            nextCursor: 'c2',
            atEnd: false,
          };
        },
      };
      const el = await fixture<LyraDocumentLibrary>(html`
        <lr-document-library .cursorSource=${source}></lr-document-library>
      `);
      await waitUntil(() => el.cursorNavigation.status === 'ready');
      const nextBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="cursor-next"]')!;
      const probe = document.createElement('div');
      probe.style.background = 'Highlight';
      document.body.append(probe);
      const highlight = getComputedStyle(probe).backgroundColor;
      probe.remove();

      await hoverUntilMatched(nextBtn, 'cursor-next did not enter :hover');
      await waitUntil(() => getComputedStyle(nextBtn).backgroundColor === highlight);
      await sendMouse({ type: 'down' });
      await waitUntil(() => nextBtn.matches(':active'));
      expect(getComputedStyle(nextBtn).backgroundColor).to.equal(highlight);
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('localizes omitted and search match counts across client and page-source modes with grouped digits and pluralCount', async () => {
    const deFmt = new Intl.NumberFormat('de-DE');
    const arFmt = new Intl.NumberFormat('ar-EG');
    const manyDocs: LibraryDocument[] = Array.from({ length: 1_236 }, (_, index) => ({
      id: `doc-${index}`,
      name: `Report ${index}.pdf`,
    }));
    const clientLib = await fixture<LyraDocumentLibrary>(html`
      <lr-document-library
        lang="de-DE"
        .maxDocuments=${2}
        .documents=${manyDocs}
        .strings=${{
          ...LYRA_DEFAULT_STRINGS,
          documentLibraryOmitted: { one: 'one:{count}', other: 'other:{count}' },
          viewerSearchMatchCount: { one: 'one:{count}', other: 'other:{count}' },
        }}
      ></lr-document-library>
    `);
    await clientLib.updateComplete;
    const limitText = clientLib.shadowRoot!.querySelector<HTMLElement>('[part="limit"]')!.textContent!.trim();
    expect(limitText).to.equal(`other:${deFmt.format(1_234)}`);

    clientLib.maxDocuments = 1_236;
    clientLib.documents = manyDocs;
    await clientLib.updateComplete;
    const searchInput = clientLib.shadowRoot!.querySelector<HTMLElement & { value: string }>('[part="search"]')!;
    searchInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Report' } }));
    await clientLib.updateComplete;
    expect(sinkTexts().at(-1)).to.equal(`other:${deFmt.format(1_236)}`);

    const pageSource: DocumentLibrarySource = {
      revision: 'r-loc',
      async query(request) {
        const count = Math.min(request.pageSize, Math.max(0, 1_234 - (request.pageNumber - 1) * request.pageSize));
        return {
          rows: Array.from({ length: count }, (_, index) => ({
            key: `d-${request.pageNumber}-${index}`,
            order: (request.pageNumber - 1) * request.pageSize + index,
            value: { id: `d-${request.pageNumber}-${index}`, name: `Alpha ${index}` },
          })),
          total: 1_234,
          tags: { total: 0, values: [], unavailableSelected: [] },
        };
      },
      lookup: async () => [],
      locate: async () => null,
    };
    const pageLib = await fixture<LyraDocumentLibrary>(html`
      <lr-document-library
        lang="ar-EG"
        source-page-size="10"
        .strings=${{
          ...LYRA_DEFAULT_STRINGS,
          viewerSearchMatchCount: {
            one: 'one:{count}',
            two: 'two:{count}',
            few: 'few:{count}',
            many: 'many:{count}',
            other: 'other:{count}',
          },
        }}
        .dataSource=${pageSource}
      ></lr-document-library>
    `);
    const pageTable = pageLib.shadowRoot!.querySelector<HTMLElement & { rows: unknown[] }>('lr-table')!;
    await waitUntil(() => pageTable.rows.length > 0);
    const pageSearch = pageLib.shadowRoot!.querySelector<HTMLElement>('[part="search"]')!;
    pageSearch.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Alpha' } }));
    await waitUntil(() => sinkTexts().some((text) => text === `many:${arFmt.format(1_234)}`));
    expect(sinkTexts().at(-1)).to.equal(`many:${arFmt.format(1_234)}`);
  });
});
