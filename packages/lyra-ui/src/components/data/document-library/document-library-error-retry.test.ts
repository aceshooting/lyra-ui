import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, waitUntil } from "@open-wc/testing";
import '../../lr-document-library.js';
import type { DocumentLibrarySource, LyraDocumentLibrary } from './document-library.class.js';
import { docs } from '../../../../test/document-library-fixtures.js';

expectLocaleFallback('de-DE', ['documentLibraryClearSelection', 'documentLibraryFreshnessColumn', 'documentLibraryLabel', 'documentLibraryNameColumn', 'documentLibraryNoMatchesHeading', 'documentLibraryOwnerColumn', 'documentLibrarySearchPlaceholder', 'documentLibrarySelectAll', 'documentLibrarySelectColumn', 'documentLibrarySelectDocument', 'documentLibrarySelectedCount', 'documentLibraryTagsColumn', 'documentLibraryTypeColumn', 'documentLibraryUpdatedColumn', 'documentLibraryVersionColumn', 'fieldRequired', 'fileTypeFile', 'next', 'paginationLabel', 'paginationPage', 'previous', 'tableFilterLabel', 'tableFilterPlaceholder']);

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

it('offers a retry when a counted page fails without a reason', async () => {
  let fail = true;
  const source: DocumentLibrarySource = {
    revision: 1,
    query: async () => {
      if (fail) throw undefined;
      return { total: 1, rows: [{ key: 'a', order: 0, value: { id: 'a', name: 'Doc' } }], tags: { total: 0, values: [], unavailableSelected: [] } };
    },
    lookup: async () => [],
    locate: async () => null,
  };
  const el = await fixture<LyraDocumentLibrary>(html`<lr-document-library .dataSource=${source}></lr-document-library>`);
  const root = () => el.shadowRoot!.querySelector('lr-table')!.shadowRoot!;
  await waitUntil(() => root().querySelector('[part="retry-button"]') !== null, 'no retry button');
  fail = false;
  root().querySelector<HTMLElement>('[part="retry-button"]')!.click();
  await waitUntil(() => root().textContent!.includes('Doc'), 'the retry did not load');
});
