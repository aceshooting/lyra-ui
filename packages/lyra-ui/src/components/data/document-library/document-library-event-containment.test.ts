import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from "@open-wc/testing";
import { sendKeys } from '@web/test-runner-commands';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-document-library.js';
import type { LyraDocumentLibrary } from '../../lr-document-library.js';
import { docs } from '../../../../test/document-library-fixtures.js';

expectLocaleFallback('de-DE', ['documentLibraryClearSelection', 'documentLibraryFreshnessColumn', 'documentLibraryLabel', 'documentLibraryNameColumn', 'documentLibraryNoMatchesHeading', 'documentLibraryOwnerColumn', 'documentLibrarySearchPlaceholder', 'documentLibrarySelectAll', 'documentLibrarySelectColumn', 'documentLibrarySelectDocument', 'documentLibrarySelectedCount', 'documentLibraryTagsColumn', 'documentLibraryTypeColumn', 'documentLibraryUpdatedColumn', 'documentLibraryVersionColumn', 'fieldRequired', 'fileTypeFile', 'next', 'paginationLabel', 'paginationPage', 'previous', 'tableFilterLabel', 'tableFilterPlaceholder']);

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
