import { twoFrames } from '../../../../test/frames.js';
import { expect, fixture, html, oneEvent, waitUntil } from "@open-wc/testing";
import { sendKeys } from '@web/test-runner-commands';
import "../../lr-document-viewer.js";
import {
  clearDocumentRenderers,
  registerDocumentRenderer,
  type LyraDocumentFile,
  type LyraAvDocumentRendererPayload,
} from "./registry.js";
import type { LyraDocumentViewer } from "../../lr-document-viewer.js";
import type { DialogCloseReason } from "../../overlays/dialog/dialog.class.js";
import { hoverUntilMatched, resetMouse, sendMouse } from "../../../../test/wtr-mouse.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { IMAGE_DATA_URI } from '../../../../test/document-preview-fixtures.js';

afterEach(() => {
  clearDocumentRenderers();
});

function cssColorAlpha(color: string): number {
  const slash = color.match(/\/\s*([\d.]+)(%)?\s*\)$/);
  if (slash) {
    const value = Number(slash[1]);
    return slash[2] === '%' ? value / 100 : value;
  }
  const rgba = color.match(/^rgba?\((.*)\)$/);
  if (!rgba) return 1;
  const values = rgba[1]!.split(',');
  if (values.length !== 4) return 1;
  const alpha = values[3]!.trim();
  return alpha.endsWith('%') ? Number(alpha.slice(0, -1)) / 100 : Number(alpha);
}

describe("defaults", () => {
  it("defaults to closed with optional file properties unset", async () => {
    const el = (await fixture(
      html`<lr-document-viewer></lr-document-viewer>`
    )) as LyraDocumentViewer;
    expect(el.open).to.be.false;
    expect(el.name).to.equal("");
    expect(el.mimeType).to.equal("");
    expect(el.src).to.equal("");
    expect(el.alt).to.equal(undefined);
    expect(el.payload).to.equal(undefined);
  });

  it("rebinds its announcement owner during adoption", async () => {
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer></lr-document-viewer>
    `);
    expect(() => el.adoptedCallback()).to.not.throw();
    await el.updateComplete;
  });

  it("honors an inherited max-height hook while a direct-host value remains authoritative", async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="--lr-document-viewer-max-height: 123px">
        <lr-document-viewer id="inherited"></lr-document-viewer>
        <lr-document-viewer
          id="direct"
          style="--lr-document-viewer-max-height: 111px"
        ></lr-document-viewer>
      </div>
    `);
    const inherited = wrapper.querySelector("#inherited") as LyraDocumentViewer;
    const direct = wrapper.querySelector("#direct") as LyraDocumentViewer;
    await Promise.all([inherited.updateComplete, direct.updateComplete]);
    const inheritedBody = inherited.shadowRoot!.querySelector(
      '[part="body"]'
    ) as HTMLElement;
    const directBody = direct.shadowRoot!.querySelector(
      '[part="body"]'
    ) as HTMLElement;

    expect(getComputedStyle(inheritedBody).maxBlockSize).to.equal("123px");
    expect(getComputedStyle(directBody).maxBlockSize).to.equal("111px");
  });

  it('forwards --lr-document-viewer-width to the nested dialog panel, leaving it unset by default', async () => {
    const plain = (await fixture(
      html`<lr-document-viewer open></lr-document-viewer>`
    )) as LyraDocumentViewer;
    const sized = (await fixture(
      html`<lr-document-viewer open style="--lr-document-viewer-width: 300px"></lr-document-viewer>`
    )) as LyraDocumentViewer;
    await Promise.all([plain.updateComplete, sized.updateComplete]);
    const plainPanel = plain.shadowRoot!.querySelector(
      'lr-dialog'
    )!.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    const sizedPanel = sized.shadowRoot!.querySelector(
      'lr-dialog'
    )!.shadowRoot!.querySelector('[part~="panel"]') as HTMLElement;
    expect(getComputedStyle(sizedPanel).inlineSize).to.equal('300px');
    expect(getComputedStyle(plainPanel).inlineSize).to.not.equal('300px');
  });

  it('lets --lr-document-viewer-min-height override the body floor, defaulting to 12rem', async () => {
    const plain = (await fixture(
      html`<lr-document-viewer open></lr-document-viewer>`
    )) as LyraDocumentViewer;
    const sized = (await fixture(
      html`<lr-document-viewer open style="--lr-document-viewer-min-height: 300px"></lr-document-viewer>`
    )) as LyraDocumentViewer;
    await Promise.all([plain.updateComplete, sized.updateComplete]);
    const plainBody = plain.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const sizedBody = sized.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    expect(getComputedStyle(sizedBody).minBlockSize).to.equal('300px');
    expect(getComputedStyle(plainBody).minBlockSize).to.not.equal('300px');
  });
});

describe('download state CSS properties', () => {
  it('paints independently inherited and direct hover/active hooks after settled pointer input', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div
        style="--lr-document-viewer-download-link-hover-bg: rgb(1, 2, 3); --lr-document-viewer-download-link-active-bg: rgb(4, 5, 6)"
      >
        <lr-document-viewer
          open
          style="--lr-document-viewer-download-link-hover-bg: rgb(7, 8, 9)"
          name="report.pdf"
          mime-type="application/pdf"
          src="https://example.test/report.pdf"
        ></lr-document-viewer>
      </div>
    `);
    const el = wrapper.querySelector('lr-document-viewer') as LyraDocumentViewer;
    const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="download-link"]')!;
    link.addEventListener('click', (event) => event.preventDefault());

    try {
      await hoverUntilMatched(link, 'viewer download link never registered :hover');
      await waitUntil(
        () => getComputedStyle(link).backgroundColor === 'rgb(7, 8, 9)',
        'the direct hover hook never painted',
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(link).backgroundColor === 'rgb(4, 5, 6)',
        'the inherited active hook never painted',
      );
      el.style.setProperty('--lr-document-viewer-download-link-active-bg', 'rgb(10, 11, 12)');
      await waitUntil(
        () => getComputedStyle(link).backgroundColor === 'rgb(10, 11, 12)',
        'the direct active hook never superseded the inherited value',
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('keeps default hover and active paint opaque when --lr-color-shadow is hostile in light and dark scopes', async () => {
    for (const themeClass of ['lr-light', 'lr-dark']) {
      const wrapper = await fixture<HTMLElement>(html`
        <div class=${themeClass} style="--lr-color-shadow: rgb(0 0 0 / 0)">
          <lr-document-viewer
            open
            name="report.pdf"
            mime-type="application/pdf"
            src="https://example.test/report.pdf"
          ></lr-document-viewer>
        </div>
      `);
      const el = wrapper.querySelector('lr-document-viewer') as LyraDocumentViewer;
      const link = el.shadowRoot!.querySelector<HTMLAnchorElement>('[part="download-link"]')!;
      link.addEventListener('click', (event) => event.preventDefault());
      try {
        await hoverUntilMatched(link, `${themeClass} viewer download link never registered :hover`);
        await waitUntil(
          () => cssColorAlpha(getComputedStyle(link).backgroundColor) >= 0.999,
          `${themeClass} hover paint inherited translucent shadow alpha`,
        );
        await sendMouse({ type: 'down' });
        await waitUntil(
          () => cssColorAlpha(getComputedStyle(link).backgroundColor) >= 0.999,
          `${themeClass} active paint inherited translucent shadow alpha`,
        );
      } finally {
        await sendMouse({ type: 'up' });
        await resetMouse();
      }
    }
  });
});

describe("registry dispatch", () => {
  it("renders the matched renderer output when a MIME type is registered", async () => {
    registerDocumentRenderer("application/pdf", {
      render: (file) => html`<p id="matched">${file.name}</p>`,
    });
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await el.updateComplete;
    const matched = el.shadowRoot!.querySelector('[part="body"] #matched');
    expect(matched != null).to.equal(true);
    expect(matched!.textContent).to.equal("report.pdf");
  });

  it("resolves by file name, or falls back to the preview, when no MIME type is given", async () => {
    registerDocumentRenderer("application/pdf", {
      matches: (file) => file.name.toLowerCase().endsWith(".pdf"),
      render: (file) => html`<p id="by-name">${file.name}</p>`,
    });
    const named = (await fixture(html`
      <lr-document-viewer open name="report.pdf" src="https://example.test/report.pdf"></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await named.updateComplete;
    expect(named.shadowRoot!.querySelector('[part="body"] #by-name')?.textContent).to.equal("report.pdf");

    const unknown = (await fixture(html`
      <lr-document-viewer open name="notes.bin" mime-type="  " src="https://example.test/notes.bin"></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await unknown.updateComplete;
    const preview = unknown.shadowRoot!.querySelector('[part="body"] lr-document-preview');
    expect(preview?.getAttribute("filename")).to.equal("notes.bin");
  });

  it("falls back to lr-document-preview when no renderer matches", async () => {
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await el.updateComplete;
    const preview = el.shadowRoot!.querySelector(
      '[part="body"] lr-document-preview'
    );
    expect(preview != null).to.equal(true);
    expect(preview!.getAttribute("filename")).to.equal("report.pdf");
  });

  it('surfaces the fallback preview render-error event on the document-viewer contract', async () => {
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer open mime-type="text/plain"></lr-document-viewer>
    `);
    const errorEvent = oneEvent(el, 'lr-render-error');
    el.src = 'javascript:alert(1)';
    const event = (await errorEvent) as CustomEvent<{ error: unknown }>;
    expect(event.detail.error).to.exist;
  });

  it("does not mount fallback or lazy renderer content while closed", async () => {
    let loads = 0;
    registerDocumentRenderer("application/pdf", {
      load: async () => {
        loads++;
        return { render: () => html`<p id="loaded"></p>` };
      },
    });
    const el = (await fixture(html`
      <lr-document-viewer
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await twoFrames();
    expect(loads).to.equal(0);
    expect(
      el.shadowRoot!.querySelectorAll("lr-document-preview, #loaded").length
    ).to.equal(0);

    el.open = true;
    await twoFrames();
    await el.updateComplete;
    expect(loads).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll("#loaded").length).to.equal(1);
  });

  it("resolves a lazy renderer and renders its output", async () => {
    registerDocumentRenderer("application/pdf", {
      load: () =>
        Promise.resolve({
          render: (file) => html`<p id="lazy">${file.name}</p>`,
        }),
    });
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await twoFrames();
    await el.updateComplete;
    const lazy = el.shadowRoot!.querySelector('[part="body"] #lazy');
    expect(lazy != null).to.equal(true);
    expect(lazy!.textContent).to.equal("report.pdf");
  });

  it('shows and announces a rejected lazy load, then retries when reopened', async () => {
    let rejectFirst!: (error: Error) => void;
    let loads = 0;
    const registry = new Map([
      ['application/x-retry', {
        load: () => {
          loads++;
          return loads === 1
            ? new Promise<{ render: (file: LyraDocumentFile) => unknown }>((_resolve, reject) => {
                rejectFirst = reject;
              })
            : Promise.resolve({ render: (file: LyraDocumentFile) => html`<p id="retry-output">${file.name}</p>` });
        },
      }],
    ]);
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        name="retry.bin"
        mime-type="application/x-retry"
        src="https://example.test/retry.bin"
        .registry=${registry}
        .strings=${{ documentPreviewGenericError: 'Localized preview failure.' }}
      ></lr-document-viewer>
    `);
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    el.open = true;
    await waitUntil(() => body.getAttribute('aria-busy') === 'true');
    rejectFirst(new Error('private loader details'));
    await waitUntil(() => body.textContent?.includes('Localized preview failure.') === true);

    expect(body.getAttribute('aria-busy')).to.equal('false');
    expect(body.textContent).to.not.include('private loader details');
    expect(body.querySelectorAll('[role="alert"], [role="status"], [aria-live]').length).to.equal(0);
    const announcement = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`);
    await waitUntil(() => announcement?.textContent?.includes('Localized preview failure.') === true);
    expect(announcement?.textContent).to.include('Localized preview failure.');

    el.open = false;
    await el.updateComplete;
    el.open = true;
    await waitUntil(() => el.shadowRoot!.querySelector('#retry-output')?.textContent === 'retry.bin');
    expect(loads).to.equal(2);
    expect(body.textContent).to.not.include('Localized preview failure.');
  });

  it('honors capabilities a lazy registration declares before loading', async () => {
    const results: boolean[] = [];
    const registry = new Map([
      ['text/x-lazy-anchors', {
        capabilities: { anchors: ['text-quote' as const] },
        load: () => Promise.resolve({ render: () => html`<p id="lazy-anchor-target">quoted text</p>` }),
      }],
    ]);
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer name="a.txt" mime-type="text/x-lazy-anchors" src="https://example.test/a.txt"
        .registry=${registry} .anchor=${{ kind: 'text-quote', quote: 'quoted text' }}></lr-document-viewer>
    `);
    el.addEventListener('lr-anchor-result', (event) => results.push((event as CustomEvent<{ found: boolean }>).detail.found));
    el.open = true;
    await waitUntil(() => el.shadowRoot!.querySelector('#lazy-anchor-target') !== null);
    await twoFrames();
    // The declared-capable renderer owns the result; the shell must not answer `{ found: false }`.
    expect(results).to.deep.equal([]);
  });

  it('reports its own renderer failures through lr-render-error', async () => {
    const thrown = new Error('renderer exploded');
    const loadError = new Error('chunk failed');
    const registry = new Map([
      ['application/x-throws', { render: () => { throw thrown; } }],
      ['application/x-chunk', { load: () => Promise.reject(loadError) }],
    ]);
    for (const [mimeType, expected] of [['application/x-throws', thrown], ['application/x-chunk', loadError]] as const) {
      const el = await fixture<LyraDocumentViewer>(html`
        <lr-document-viewer name="file.bin" mime-type=${mimeType} src="https://example.test/file.bin" .registry=${registry}></lr-document-viewer>
      `);
      const failure = oneEvent(el, 'lr-render-error');
      el.open = true;
      const event = await failure as CustomEvent<{ error: unknown }>;
      expect(event.detail.error === expected, mimeType).to.equal(true);
    }
  });

  it('forwards search to a renderer that declares search support, and resolves no matches otherwise', async () => {
    const calls: string[] = [];
    if (!customElements.get('x-k09-searchable-renderer')) {
      customElements.define('x-k09-searchable-renderer', class extends HTMLElement {
        async search(query: string): Promise<number> { calls.push(`search:${query}`); return 3; }
        async searchNext(): Promise<boolean> { calls.push('next'); return true; }
        async searchPrevious(): Promise<boolean> { calls.push('previous'); return true; }
        clearSearch(): void { calls.push('clear'); }
      });
    }
    const registry = new Map([
      ['text/x-searchable', {
        capabilities: { search: true },
        render: () => html`<x-k09-searchable-renderer></x-k09-searchable-renderer>`,
      }],
      ['text/x-plain', { render: () => html`<x-k09-searchable-renderer></x-k09-searchable-renderer>` }],
    ]);
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer open name="a.txt" mime-type="text/x-searchable" src="https://example.test/a.txt" .registry=${registry}></lr-document-viewer>
    `);
    await el.updateComplete;
    expect(await el.search('needle')).to.equal(3);
    expect(await el.searchNext()).to.equal(true);
    expect(await el.searchPrevious()).to.equal(true);
    el.clearSearch();
    expect(calls).to.deep.equal(['search:needle', 'next', 'previous', 'clear']);

    calls.length = 0;
    const retired = el.search('retired');
    el.clearSearch();
    expect(await retired).to.equal(0);
    expect(calls).to.deep.equal(['clear']);

    const target = el.shadowRoot!.querySelector<HTMLElement & { search(query: string): Promise<number> }>('x-k09-searchable-renderer')!;
    let finish!: (count: number) => void;
    let begin!: () => void;
    const started = new Promise<void>(resolve => { begin = resolve; });
    target.search = () => new Promise<number>(resolve => { finish = resolve; begin(); });
    const pending = el.search('pending');
    await started;
    el.clearSearch();
    finish(5);
    expect(await pending).to.equal(0);

    el.mimeType = 'text/x-plain';
    await el.updateComplete;
    calls.length = 0;
    expect(await el.search('needle')).to.equal(0);
    expect(await el.searchNext()).to.equal(false);
    expect(await el.searchPrevious()).to.equal(false);
    el.clearSearch();
    expect(calls).to.deep.equal([]);
  });

  it('keeps a newer renderer visible when an earlier lazy load rejects', async () => {
    let rejectOld!: (error: Error) => void;
    const registry = new Map([
      ['application/x-old', {
        load: () => new Promise<{ render: () => unknown }>((_resolve, reject) => {
          rejectOld = reject;
        }),
      }],
      ['application/x-new', {
        render: () => html`<p id="new-output">Current preview</p>`,
      }],
    ]);
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        name="switch.bin"
        mime-type="application/x-old"
        src="https://example.test/switch.bin"
        .registry=${registry}
        .strings=${{ documentPreviewGenericError: 'Localized preview failure.' }}
      ></lr-document-viewer>
    `);
    el.open = true;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="body"]')?.getAttribute('aria-busy') === 'true');
    el.mimeType = 'application/x-new';
    await waitUntil(() => el.shadowRoot!.querySelector('#new-output')?.textContent === 'Current preview');
    const announcement = document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`);
    const priorAnnouncements = announcement?.childElementCount ?? 0;

    rejectOld(new Error('outdated loader failure'));
    await twoFrames();
    expect(el.shadowRoot!.querySelector('#new-output')?.textContent).to.equal('Current preview');
    expect(el.shadowRoot!.querySelector('[part="body"]')?.textContent).to.not.include('Localized preview failure.');
    expect(announcement?.childElementCount).to.equal(priorAnnouncements);
  });

  it("drops a lazy renderer result that resolves after detach and resolves afresh on reconnect", async () => {
    let settleLoader!: (definition: {
      render: (file: LyraDocumentFile) => unknown;
    }) => void;
    let renderCalls = 0;
    registerDocumentRenderer("application/x-deferred", {
      load: () =>
        new Promise((resolve) => {
          settleLoader = resolve;
        }),
    });
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        open
        name="deferred.bin"
        mime-type="application/x-deferred"
        src="https://example.test/deferred.bin"
      ></lr-document-viewer>
    `);
    await el.updateComplete;

    // Hold the nested dialog's queued unmount-close callback so this assertion proves the viewer
    // invalidates its own async work synchronously on detach. Native Promise continuations still
    // run, which lets the deferred renderer try to settle while the host is disconnected.
    const originalQueueMicrotask = globalThis.queueMicrotask;
    const pendingMicrotasks: VoidFunction[] = [];
    globalThis.queueMicrotask = (callback: VoidFunction): void => {
      pendingMicrotasks.push(callback);
    };
    try {
      el.remove();
      settleLoader({
        render: (file) => {
          renderCalls++;
          return html`<p id="deferred-output">${file.name}</p>`;
        },
      });
      await twoFrames();
      expect(renderCalls).to.equal(0);
      document.body.append(el);
    } finally {
      globalThis.queueMicrotask = originalQueueMicrotask;
      for (const callback of pendingMicrotasks)
        originalQueueMicrotask(callback);
    }
    await twoFrames();
    await el.updateComplete;
    expect(renderCalls).to.equal(1);
    expect(
      el.shadowRoot!.querySelector("#deferred-output")?.textContent
    ).to.equal("deferred.bin");
  });

  it("re-dispatches when MIME type changes to another registered format", async () => {
    registerDocumentRenderer("application/pdf", {
      render: () => html`<p id="pdf-output"></p>`,
    });
    registerDocumentRenderer("application/json", {
      render: () => html`<p id="json-output"></p>`,
    });
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="f"
        mime-type="application/pdf"
        src="https://example.test/f"
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("#pdf-output")).to.exist;
    el.mimeType = "application/json";
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("#json-output")).to.exist;
    expect(el.shadowRoot!.querySelector("#pdf-output") == null).to.be.true;
  });

  it("renders ordinary visible error text without a shadow-root live region", async () => {
    const el = (await fixture(
      html`<lr-document-viewer></lr-document-viewer>`
    )) as LyraDocumentViewer;
    el.registry = new Map([
      ["application/pdf", { matches: () => true } as never],
    ]);
    el.name = "f";
    el.mimeType = "application/pdf";
    el.src = "https://example.test/f";
    el.open = true;
    await el.updateComplete;
    await el.updateComplete;
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    expect(body.textContent).to.include("Something went wrong.");
    expect(
      body.querySelectorAll('[role="alert"], [role="status"], [aria-live]')
        .length
    ).to.equal(0);
  });

  it("supports a per-instance registry override", async () => {
    const customRegistry = new Map();
    customRegistry.set("application/pdf", {
      render: () => html`<p id="custom-registry-output"></p>`,
    });
    const el = (await fixture(
      html`<lr-document-viewer open></lr-document-viewer>`
    )) as LyraDocumentViewer;
    el.registry = customRegistry;
    el.name = "f";
    el.mimeType = "application/pdf";
    el.src = "https://example.test/f";
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("#custom-registry-output")).to.exist;
  });

  it('owns recursively frozen registry definitions while retaining callbacks', async () => {
    const definition = {
      render: () => html`<p id="owned-registry-output"></p>`,
    };
    const source = new Map([["application/pdf", definition]]);
    const el = (await fixture(
      html`<lr-document-viewer open></lr-document-viewer>`
    )) as LyraDocumentViewer;
    el.registry = source;
    source.clear();
    source.set("application/json", { render: () => html`later` });
    el.name = "f";
    el.mimeType = "application/pdf";
    el.src = "https://example.test/f";
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector("#owned-registry-output")).to.exist;
    const stored = el.registry!.get('application/pdf')!;
    expect(stored === definition).to.be.false;
    expect(stored.render === definition.render).to.be.true;
    expect(Object.isFrozen(stored)).to.be.true;
    expect(el.registry!.has("application/json")).to.be.false;
    expect(Object.isFrozen(el.registry)).to.be.true;
    expect("set" in el.registry!).to.be.false;
  });

  it("keeps each default registry snapshot isolated from later registrations", async () => {
    const existing = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer></lr-document-viewer>`
    );
    registerDocumentRenderer("application/x-late", {
      render: () => html`<p id="late-registry-output"></p>`,
    });
    existing.name = "existing.bin";
    existing.mimeType = "application/x-late; charset=binary";
    existing.src = "https://example.test/existing.bin";
    existing.open = true;
    await existing.updateComplete;
    expect(
      existing.shadowRoot!.querySelector("#late-registry-output") === null
    ).to.equal(true);

    const later = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        open
        name="later.bin"
        mime-type="APPLICATION/X-LATE; charset=binary"
        src="https://example.test/later.bin"
      ></lr-document-viewer>
    `);
    await later.updateComplete;
    expect(later.shadowRoot!.querySelector("#late-registry-output")).to.exist;
  });

  it("preserves unset, explicit-empty, and nonempty alt values for registered renderers", async () => {
    const observed: Array<string | undefined> = [];
    registerDocumentRenderer("image/png", {
      render: (file) => {
        observed.push(file.alt);
        return html`<span>image</span>`;
      },
    });
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer
        open
        mime-type="image/png"
        src="https://example.test/image.png"
      ></lr-document-viewer>`
    );
    await el.updateComplete;
    el.alt = "";
    await el.updateComplete;
    el.alt = "Diagram";
    await el.updateComplete;
    expect(observed).to.deep.equal([undefined, "", "Diagram"]);
  });

  it("marks the lazy-renderer body busy while keeping its visible loading text non-live", async () => {
    registerDocumentRenderer("application/pdf", {
      load: () => new Promise(() => {}),
    });
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer
        open
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>`
    );
    await el.updateComplete;
    const body = el.shadowRoot!.querySelector('[part="body"]')!;
    expect(body.getAttribute("aria-busy")).to.equal("true");
    expect(body.textContent).to.include("Loading document…");
    expect(
      body.querySelectorAll('[role="status"], [role="alert"], [aria-live]')
        .length
    ).to.equal(0);
  });

  for (const [hook, definition] of [
    [
      "matcher",
      {
        matches: () => {
          throw new Error("consumer matcher failed");
        },
        render: () => html`<p>unreachable</p>`,
      },
    ],
    [
      "renderer",
      {
        matches: () => true,
        render: () => {
          throw new Error("consumer renderer failed");
        },
      },
    ],
  ] as const) {
    it(`localizes a thrown consumer ${hook} and completes its anchor exactly once`, async () => {
      const registry = new Map([["consumer-hook", definition]]);
      const el = await fixture<LyraDocumentViewer>(html`
        <lr-document-viewer
          name="report.custom"
          mime-type="application/x-custom"
          src="https://example.test/report.custom"
          .registry=${registry}
          .anchor=${{ kind: "page", page: 1 }}
          .strings=${{
            documentPreviewGenericError: "Localized display failure.",
          }}
        ></lr-document-viewer>
      `);
      const results: boolean[] = [];
      el.addEventListener("lr-anchor-result", (event) => {
        results.push((event as CustomEvent<{ found: boolean }>).detail.found);
      });

      el.open = true;
      await el.updateComplete;
      await twoFrames();

      expect(
        el.shadowRoot!.querySelector('[part="body"]')?.textContent
      ).to.include("Localized display failure.");
      expect(results).to.deep.equal([false]);
    });
  }
});

describe("dialog wiring", () => {
  it("forwards name as the nested dialog heading", async () => {
    const el = (await fixture(html`
      <lr-document-viewer open name="report.pdf"></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector("lr-dialog")!;
    expect(dialog.getAttribute("label")).to.equal("report.pdf");
  });

  it("closes and fires lr-close when the nested dialog closes", async () => {
    const el = (await fixture(
      html`<lr-document-viewer open name="f"></lr-document-viewer>`
    )) as LyraDocumentViewer;
    const dialog = el.shadowRoot!.querySelector("lr-dialog")!;
    const eventPromise = oneEvent(el, "lr-close");
    dialog.dispatchEvent(
      new CustomEvent<{ reason: DialogCloseReason }>("lr-close", {
        detail: { reason: "escape" },
        bubbles: true,
        composed: true,
      })
    );
    const event = await eventPromise;
    expect(event.detail).to.deep.equal({ reason: "escape" });
    expect(el.open).to.be.false;
  });

  it("consumes the raw child close event when emitting the translated wrapper event", async () => {
    // The internal shell dialog's own `lr-close` and the viewer's own translated `lr-close`
    // share the same name -- `onDialogClose()` must `stopPropagation()` the raw one, or a
    // listener at the wrapper would see this fire twice per dismissal instead of once.
    const wrapper = await fixture(
      html`<div><lr-document-viewer open name="f"></lr-document-viewer></div>`
    );
    const el = wrapper.querySelector(
      "lr-document-viewer"
    ) as LyraDocumentViewer;
    const dialog = el.shadowRoot!.querySelector("lr-dialog")!;
    let wrapperClose = 0;
    wrapper.addEventListener("lr-close", () => wrapperClose++);
    dialog.dispatchEvent(
      new CustomEvent("lr-close", {
        detail: { reason: "escape" },
        bubbles: true,
        composed: true,
      })
    );
    expect(wrapperClose, "the raw dialog-internal event must not also reach the wrapper").to.equal(1);
  });

  it("does not close the viewer when a registered renderer closes its own descendant dialog", async () => {
    registerDocumentRenderer("application/x-dialog-renderer", {
      render: () => html`<lr-dialog id="renderer-dialog" open></lr-dialog>`,
    });
    const wrapper = await fixture(html`
      <div>
        <lr-document-viewer
          open
          name="nested-dialog"
          mime-type="application/x-dialog-renderer"
          src="https://example.test/nested"
        ></lr-document-viewer>
      </div>
    `);
    const el = wrapper.querySelector(
      "lr-document-viewer"
    ) as LyraDocumentViewer;
    await el.updateComplete;
    const rendererDialog = el.shadowRoot!.querySelector(
      "#renderer-dialog"
    ) as HTMLElement;
    // `onDialogClose()` only intercepts (and stops) a close event whose `target` is the shell
    // dialog itself; this descendant renderer dialog's own `lr-close` must therefore reach the
    // wrapper unmodified rather than being consumed or translated into a second event.
    let closes = 0;
    wrapper.addEventListener("lr-close", () => closes++);

    rendererDialog.dispatchEvent(
      new CustomEvent<{ reason: DialogCloseReason }>("lr-close", {
        detail: { reason: "close-button" },
        bubbles: true,
        composed: true,
      })
    );

    expect(el.open).to.equal(true);
    expect(closes, "the descendant dialog's own close event still reaches the wrapper, exactly once").to.equal(1);
  });

  it("renders a download action and emits lr-download for safe sources", async () => {
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    const link = el.shadowRoot!.querySelector(
      '[part="download-link"]'
    ) as HTMLAnchorElement;
    expect(link != null).to.equal(true);
    expect(link.href).to.equal("https://example.test/report.pdf");
    expect(link.download).to.equal("report.pdf");

    link.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    });
    const eventPromise = oneEvent(el, "lr-download");
    link.click();
    const event = await eventPromise;
    expect(event.detail).to.deep.equal({
      src: "https://example.test/report.pdf",
      filename: "report.pdf",
    });
  });

  it("omits the download action for an unsafe source", async () => {
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="dangerous.html"
        src="javascript:alert(1)"
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    expect(el.shadowRoot!.querySelector('[part="download-link"]') == null).to.be
      .true;
  });

  // `mailto:` is safe to *navigate* to but names no retrievable bytes, so pairing it with this
  // anchor's `download` attribute is meaningless -- the affordance degrades to absent rather than
  // rendering a download link that cannot download anything.
  it("omits the download action for a mailto: source", async () => {
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="contact"
        src="mailto:hello@example.com"
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    // Count, not the node itself: a failing `to.not.exist` on a DOM node hangs the whole file
    // while chai tries to serialize it as `actual`.
    expect(
      el.shadowRoot!.querySelectorAll('[part="download-link"]').length
    ).to.equal(0);
  });
});

describe("accessibility", () => {
  it("is accessible when open with fallback content", async () => {
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>
    `);
    await expect(el).to.be.accessible();
  });
});

describe("localization", () => {
  it("localizes the nested dialog label via strings", async () => {
    const el = (await fixture(html`
      <lr-document-viewer
        open
        .strings=${{ documentViewerLabel: "Visionneuse de document" }}
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector("lr-dialog")!;
    expect(dialog.getAttribute("label")).to.equal("Visionneuse de document");
  });
});

describe("accessible name override", () => {
  it("lets a host aria-label win over the localized dialog label", async () => {
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="report.pdf"
        aria-label="Custom label"
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector("lr-dialog")!;
    await (dialog as unknown as { updateComplete: Promise<unknown> })
      .updateComplete;
    const panel = dialog.shadowRoot!.querySelector('[part~="panel"]')!;
    expect(panel.getAttribute("aria-label")).to.equal("Custom label");
  });

  it("preserves an explicitly empty host aria-label ahead of the localized dialog label", async () => {
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="report.pdf"
        aria-label=""
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    await el.updateComplete;
    const dialog = el.shadowRoot!.querySelector("lr-dialog")!;
    await (dialog as unknown as { updateComplete: Promise<unknown> })
      .updateComplete;
    const panel = dialog.shadowRoot!.querySelector('[part~="panel"]')!;
    expect(panel.hasAttribute("aria-label")).to.be.true;
    expect(panel.getAttribute("aria-label")).to.equal("");
  });
});

describe("anchor/highlights/alt widening", () => {
  afterEach(() => {
    clearDocumentRenderers();
  });

  it("forwards anchor/highlights/alt to the resolved renderer's render(file)", async () => {
    let capturedFile: LyraDocumentFile | undefined;
    registerDocumentRenderer("application/pdf", {
      capabilities: { anchors: ["page"] },
      render: (file) => {
        capturedFile = file;
        return html`<div>stub</div>`;
      },
    });
    const highlight = {
      id: "cite-1",
      anchor: { kind: "page" as const, page: 3 },
    };
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
        .highlights=${[highlight]}
        alt="Annual report"
      ></lr-document-viewer>
    `);
    await el.updateComplete;
    expect(capturedFile?.highlights).to.deep.equal([highlight]);
    expect(capturedFile?.alt).to.equal("Annual report");
  });

  it("normalizes highlight identities before forwarding them to a renderer", async () => {
    let capturedFile: LyraDocumentFile | undefined;
    registerDocumentRenderer("application/pdf", {
      render: (file) => {
        capturedFile = file;
        return html`<div>stub</div>`;
      },
    });
    const el = (await fixture(html`
      <lr-document-viewer open name="report.pdf" mime-type="application/pdf" src="report.pdf"></lr-document-viewer>
    `)) as LyraDocumentViewer;
    el.highlights = [
      { id: "", anchor: { kind: "page", page: 1 } },
      { id: " finding ", label: "First", anchor: { kind: "page", page: 2 } },
      { id: "finding", label: "Later", anchor: { kind: "page", page: 3 } },
    ];
    await el.updateComplete;

    expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal(["finding"]);
    expect(capturedFile?.highlights?.map((highlight) => highlight.id)).to.deep.equal(["finding"]);
    expect(capturedFile?.highlights?.[0]?.label).to.equal("First");
  });

  it("treats re-assigning the same highlights array, or its own snapshot, as a no-op", async () => {
    let renders = 0;
    registerDocumentRenderer("application/pdf", {
      render: () => {
        renders++;
        return html`<div>stub</div>`;
      },
    });
    const el = (await fixture(html`
      <lr-document-viewer open name="report.pdf" mime-type="application/pdf" src="report.pdf"></lr-document-viewer>
    `)) as LyraDocumentViewer;
    const source = [{ id: "a", anchor: { kind: "page" as const, page: 1 } }];
    el.highlights = source;
    await el.updateComplete;
    const snapshot = el.highlights;
    const rendersAfterAssign = renders;
    el.highlights = source;
    expect(el.isUpdatePending, "same source array").to.equal(false);
    el.highlights = snapshot;
    expect(el.isUpdatePending, "own snapshot").to.equal(false);
    await el.updateComplete;
    expect(el.highlights).to.equal(snapshot);
    expect(renders).to.equal(rendersAfterAssign);
  });

  it("forwards alt and highlights to the built-in fallback preview", async () => {
    const highlight = {
      id: "cite-1",
      label: "Chart",
      anchor: {
        kind: "region" as const,
        rect: { x: 10, y: 20, width: 30, height: 40 },
      },
    };
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="chart.png"
        mime-type="image/png"
        src=${IMAGE_DATA_URI}
        alt="Quarterly chart"
        .highlights=${[highlight]}
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    const preview = el.shadowRoot!.querySelector(
      "lr-document-preview"
    ) as unknown as HTMLElement & {
      alt?: string;
      highlights: unknown[];
    };
    expect(preview.alt).to.equal("Quarterly chart");
    expect(preview.highlights).to.deep.equal([highlight]);
  });

  it("lets the fallback preview resolve a matching region anchor", async () => {
    const highlight = {
      id: "cite-1",
      anchor: {
        kind: "region" as const,
        rect: { x: 10, y: 20, width: 30, height: 40 },
      },
    };
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="chart.png"
        mime-type="image/png"
        src=${IMAGE_DATA_URI}
        .highlights=${[highlight]}
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    const resultPromise = oneEvent(el, "lr-anchor-result");
    el.anchor = "cite-1";
    expect((await resultPromise).detail).to.deep.equal({ found: true });
  });

  for (const target of ['match', 'absent']) {
    it(`delegates the ${target} anchor to the preview after a lazy renderer rejects`, async () => {
      const error = new Error('Renderer unavailable');
      const registry = new Map([['image/png', { load: async () => { throw error; } }]]);
      const highlights = [{ id: 'match', anchor: { kind: 'region', rect: { x: 0, y: 0, width: 30, height: 40 } } }];
      const el = await fixture<LyraDocumentViewer>(html`
        <lr-document-viewer mime-type="image/png" src=${IMAGE_DATA_URI}
          .registry=${registry} .anchor=${target} .highlights=${highlights}></lr-document-viewer>
      `);
      const results: boolean[] = [];
      el.addEventListener('lr-anchor-result', event => results.push(event.detail.found));
      const failure = oneEvent(el, 'lr-render-error');
      el.open = true;
      expect((await failure).detail.error === error).to.equal(true);
      await waitUntil(() => results.length > 0);
      expect(results).to.deep.equal([target === 'match']);
      expect(Boolean(el.shadowRoot!.querySelector('lr-document-preview'))).to.equal(true);
    });
  }

  it("leaves the shell as the only download-action owner for generic fallback content", async () => {
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="archive.bin"
        mime-type="application/octet-stream"
        src="https://example.test/archive.bin"
      ></lr-document-viewer>
    `)) as LyraDocumentViewer;
    const preview = el.shadowRoot!.querySelector("lr-document-preview")!;
    expect(
      el.shadowRoot!.querySelectorAll('[part="download-link"]').length
    ).to.equal(1);
    expect(
      preview.shadowRoot!.querySelectorAll('[part="download-link"]').length
    ).to.equal(0);
  });

  it("re-resolves (re-renders with a fresh file) when anchor/highlights/alt change without a fresh load", async () => {
    let renderCount = 0;
    let lastFile: LyraDocumentFile | undefined;
    registerDocumentRenderer("application/pdf", {
      capabilities: { anchors: ["page"] },
      render: (file) => {
        renderCount++;
        lastFile = file;
        return html`<div>stub</div>`;
      },
    });
    const el = (await fixture(html`
      <lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>
    `)) as HTMLElement & { highlights: unknown[]; updateComplete: Promise<boolean> };
    await el.updateComplete;
    const countAfterOpen = renderCount;
    el.highlights = [{ id: "cite-1", anchor: { kind: "page", page: 1 } }];
    await el.updateComplete;
    expect(renderCount).to.be.greaterThan(countAfterOpen);
    expect(lastFile?.highlights).to.deep.equal([
      { id: "cite-1", anchor: { kind: "page", page: 1 } },
    ]);
  });

  it("emits lr-anchor-result { found: false } when the resolved renderer declares no capabilities", async () => {
    registerDocumentRenderer("application/pdf", {
      render: () => html`<div>stub</div>`,
    });
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>`
    );
    const eventPromise = oneEvent(el, "lr-anchor-result");
    (el as unknown as { anchor: unknown }).anchor = { kind: "page", page: 1 };
    expect((await eventPromise).detail).to.deep.equal({ found: false });
  });

  it("emits lr-anchor-result { found: false } when the anchor kind is unsupported by the renderer's capabilities", async () => {
    registerDocumentRenderer("application/pdf", {
      capabilities: { anchors: ["page"] },
      render: () => html`<div>stub</div>`,
    });
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>`
    );
    const eventPromise = oneEvent(el, "lr-anchor-result");
    (el as unknown as { anchor: unknown }).anchor = {
      kind: "fragment",
      id: "sec-1",
    };
    expect((await eventPromise).detail).to.deep.equal({ found: false });
  });

  it("emits lr-anchor-result { found: false } when the file falls back to document-preview", async () => {
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer
        open
        name="unknown.bin"
        mime-type="application/octet-stream"
        src="https://example.test/unknown.bin"
      ></lr-document-viewer>`
    );
    const eventPromise = oneEvent(el, "lr-anchor-result");
    (el as unknown as { anchor: unknown }).anchor = { kind: "page", page: 1 };
    expect((await eventPromise).detail).to.deep.equal({ found: false });
  });

  it("does not self-emit lr-anchor-result when the resolved renderer is capable of the anchor kind", async () => {
    registerDocumentRenderer("application/pdf", {
      capabilities: { anchors: ["page"] },
      render: () => html`<div>stub</div>`,
    });
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>`
    );
    let fired = false;
    el.addEventListener("lr-anchor-result", () => {
      fired = true;
    });
    (el as unknown as { anchor: unknown }).anchor = { kind: "page", page: 1 };
    await el.updateComplete;
    await twoFrames();
    // A capable renderer's own DocumentAnchorTarget mixin is responsible for this event, not the
    // shell (this stub renderer isn't a real adopting element, so nothing should fire at all).
    expect(fired).to.be.false;
  });

  it("re-assigning anchor on an already-open viewer re-fires lr-anchor-result", async () => {
    registerDocumentRenderer("application/pdf", {
      render: () => html`<div>stub</div>`,
    });
    const el = await fixture(
      html`<lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>`
    );
    (el as unknown as { anchor: unknown }).anchor = { kind: "page", page: 1 };
    await oneEvent(el, "lr-anchor-result");
    const secondPromise = oneEvent(el, "lr-anchor-result");
    (el as unknown as { anchor: unknown }).anchor = { kind: "page", page: 2 };
    await secondPromise;
  });

  it("ignores re-assignment of the identical anchor, payload or highlights; scrollToAnchor() repeats a jump", async () => {
    let renders = 0;
    registerDocumentRenderer("application/pdf", {
      render: () => {
        renders++;
        return html`<div>stub</div>`;
      },
    });
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer open name="report.pdf" mime-type="application/pdf" src="https://example.test/report.pdf"></lr-document-viewer>
    `);
    const results: boolean[] = [];
    el.addEventListener("lr-anchor-result", (event) => results.push((event as CustomEvent<{ found: boolean }>).detail.found));
    const anchor = { kind: "page" as const, page: 1 };
    el.anchor = anchor;
    await waitUntil(() => results.length === 1);
    const rendersAfterAnchor = renders;
    el.anchor = anchor;
    await el.updateComplete;
    await twoFrames();
    expect(results.length).to.equal(1);
    expect(renders).to.equal(rendersAfterAnchor);

    const highlights = [{ id: "h1", anchor: { kind: "page" as const, page: 1 } }];
    el.highlights = highlights;
    await el.updateComplete;
    const rendersAfterHighlights = renders;
    el.highlights = highlights;
    await el.updateComplete;
    expect(renders).to.equal(rendersAfterHighlights);

    const payload = { kind: "document" as const, file: { name: "report.pdf", mimeType: "application/pdf", src: "https://example.test/report.pdf" } };
    el.payload = payload;
    await el.updateComplete;
    const rendersAfterPayload = renders;
    el.payload = payload;
    await el.updateComplete;
    expect(renders).to.equal(rendersAfterPayload);

    // The explicit repeat: this stub renderer cannot honor anchors, so the shell answers again.
    const before = results.length;
    expect(await el.scrollToAnchor(anchor)).to.equal(false);
    await waitUntil(() => results.length === before + 1);
    expect(results.at(-1)).to.equal(false);
  });

  it("existing <lr-document-viewer name= mime-type= src=> usage renders identically with anchor/highlights/alt unset", async () => {
    registerDocumentRenderer("application/pdf", {
      render: (file) => html`<div>${file.name}</div>`,
    });
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer
        open
        name="report.pdf"
        mime-type="application/pdf"
        src="https://example.test/report.pdf"
      ></lr-document-viewer>`
    );
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="body"]')!.textContent
    ).to.contain("report.pdf");
    let fired = false;
    el.addEventListener("lr-anchor-result", () => {
      fired = true;
    });
    await twoFrames();
    expect(fired).to.be.false; // no anchor was ever set, so the event contract remains inactive
  });
});

describe("renderer payload authority", () => {
  it("uses an opt-in payload file for dispatch, rendering, heading, and download ahead of scalar props", async () => {
    let received: LyraDocumentFile | undefined;
    registerDocumentRenderer("application/x-payload", {
      render: (file) => {
        received = file;
        return html`<p id="payload-result">${file.name}</p>`;
      },
    });
    const authored = {
      kind: "document" as const,
      file: {
        name: "payload.lyra",
        mimeType: "application/x-payload",
        src: "https://example.test/payload.lyra",
      },
    };
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        open
        name="legacy.pdf"
        mime-type="application/pdf"
        src="https://example.test/legacy.pdf"
        .payload=${authored}
      ></lr-document-viewer>
    `);
    await el.updateComplete;

    expect(received?.name).to.equal("payload.lyra");
    expect(received?.mimeType).to.equal("application/x-payload");
    expect(
      el.shadowRoot!.querySelector("#payload-result")?.textContent
    ).to.equal("payload.lyra");
    expect(
      el.shadowRoot!.querySelector("lr-dialog")?.getAttribute("label")
    ).to.equal("payload.lyra");
    const download = el.shadowRoot!.querySelector(
      '[part="download-link"]'
    ) as HTMLAnchorElement;
    expect(download.href).to.equal("https://example.test/payload.lyra");
    expect(download.download).to.equal("payload.lyra");
    download.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    });
    const eventPromise = oneEvent(el, "lr-download");
    download.click();
    expect((await eventPromise).detail).to.deep.equal({
      src: "https://example.test/payload.lyra",
      filename: "payload.lyra",
    });
  });

  it("snapshots an AV payload immediately so later author mutations cannot change an assignment", async () => {
    const authored = {
      kind: "av" as const,
      file: {
        name: "episode.mp3",
        mimeType: "audio/mpeg",
        src: "https://example.test/episode.mp3",
      },
      cues: [{ cueId: "cue-1", start: 0, text: "Original transcript" }],
      tracks: [
        {
          src: "https://example.test/en.vtt",
          kind: "captions" as const,
          srclang: "en",
          label: "English",
        },
      ],
    };
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer></lr-document-viewer>`
    );
    el.payload = authored;

    authored.file.name = "mutated.mp3";
    authored.cues[0]!.text = "Mutated transcript";
    authored.tracks[0]!.label = "Mutated track";

    const payload = el.payload as LyraAvDocumentRendererPayload;
    expect(payload).not.to.equal(authored);
    expect(payload.file.name).to.equal("episode.mp3");
    expect(payload.cues[0]!.text).to.equal("Original transcript");
    expect(payload.tracks[0]!.label).to.equal("English");
    expect(Object.isFrozen(payload)).to.equal(true);
    expect(Object.isFrozen(payload.cues[0]!)).to.equal(true);
    expect(Object.isFrozen(payload.tracks[0]!)).to.equal(true);
  });

  it("re-dispatches from a fresh immutable snapshot when payload is replaced", async () => {
    registerDocumentRenderer("application/x-one", {
      render: (file) => html`<p>${file.name}</p>`,
    });
    registerDocumentRenderer("application/x-two", {
      render: (file) => html`<p>${file.name}</p>`,
    });
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer open></lr-document-viewer>`
    );
    el.payload = {
      kind: "document",
      file: {
        name: "one",
        mimeType: "application/x-one",
        src: "https://example.test/one",
      },
    };
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="body"]')?.textContent
    ).to.include("one");

    el.payload = {
      kind: "document",
      file: {
        name: "two",
        mimeType: "application/x-two",
        src: "https://example.test/two",
      },
    };
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="body"]')?.textContent
    ).to.include("two");
  });

  it("does not re-dispatch when ignored scalar file properties change under payload authority", async () => {
    let renders = 0;
    registerDocumentRenderer("application/x-authoritative", {
      render: (file) => {
        renders++;
        return html`<p>${file.name}</p>`;
      },
    });
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer open></lr-document-viewer>`
    );
    el.payload = {
      kind: "document",
      file: {
        name: "authoritative.lyra",
        mimeType: "application/x-authoritative",
        src: "https://example.test/authoritative.lyra",
      },
    };
    await el.updateComplete;
    expect(renders).to.equal(1);

    el.name = "ignored-name";
    el.mimeType = "application/x-ignored";
    el.src = "https://example.test/ignored";
    el.anchor = { kind: "page", page: 99 };
    el.highlights = [{ id: "ignored", anchor: { kind: "page", page: 99 } }];
    el.alt = "ignored alt";
    await el.updateComplete;
    expect(renders).to.equal(1);
  });

  it("keeps legacy scalar-property rendering unchanged while payload is unset", async () => {
    registerDocumentRenderer("application/pdf", {
      render: (file) =>
        html`<p id="legacy-file">${file.name}|${file.mimeType}|${file.src}</p>`,
    });
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        open
        name="legacy.pdf"
        mime-type="application/pdf"
        src="https://example.test/legacy.pdf"
      ></lr-document-viewer>
    `);
    await el.updateComplete;
    expect(el.payload).to.equal(undefined);
    expect(el.shadowRoot!.querySelector("#legacy-file")?.textContent).to.equal(
      "legacy.pdf|application/pdf|https://example.test/legacy.pdf"
    );
  });

  it("restores scalar-property authority when the opt-in payload is reset to undefined", async () => {
    registerDocumentRenderer("application/x-legacy-reset", {
      render: (file) =>
        html`<p id="reset-file">${file.name}|${file.mimeType}|${file.src}</p>`,
    });
    registerDocumentRenderer("application/x-payload-reset", {
      render: (file) =>
        html`<p id="reset-file">${file.name}|${file.mimeType}|${file.src}</p>`,
    });
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        open
        name="legacy-reset.lyra"
        mime-type="application/x-legacy-reset"
        src="https://example.test/legacy-reset.lyra"
      ></lr-document-viewer>
    `);
    el.payload = {
      kind: "document",
      file: {
        name: "payload-reset.lyra",
        mimeType: "application/x-payload-reset",
        src: "https://example.test/payload-reset.lyra",
      },
    };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("#reset-file")?.textContent).to.equal(
      "payload-reset.lyra|application/x-payload-reset|https://example.test/payload-reset.lyra"
    );

    el.payload = undefined;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("#reset-file")?.textContent).to.equal(
      "legacy-reset.lyra|application/x-legacy-reset|https://example.test/legacy-reset.lyra"
    );
  });
});

describe('shell dialog lifecycle containment', () => {
  const SHELL_EVENTS = [
    'lr-show',
    'lr-after-show',
    'lr-initial-focus',
    'lr-close-request',
    'lr-hide',
    'lr-after-hide',
  ];

  function trackLeaks(el: HTMLElement): { leaked: string[]; stop: () => void } {
    const leaked: string[] = [];
    const onHost = (event: Event): void => {
      leaked.push(`host:${event.type}`);
    };
    const onDocument = (event: Event): void => {
      leaked.push(`document:${event.type}`);
    };
    for (const name of SHELL_EVENTS) {
      el.addEventListener(name, onHost);
      document.addEventListener(name, onDocument);
    }
    return {
      leaked,
      stop: () => {
        for (const name of SHELL_EVENTS) {
          el.removeEventListener(name, onHost);
          document.removeEventListener(name, onDocument);
        }
      },
    };
  }

  it('keeps the shell dialog lifecycle and close proposals inside for a real open and Escape dismissal while lr-close still reports', async () => {
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer name="f"></lr-document-viewer>`
    );
    const dialog = el.shadowRoot!.querySelector('lr-dialog') as HTMLElement & {
      open: boolean;
    };
    const shellEvents: Event[] = [];
    const onShellEvent = (event: Event): void => {
      shellEvents.push(event);
    };
    const closes: CustomEvent<{ reason: DialogCloseReason }>[] = [];
    const onClose = (event: Event): void => {
      closes.push(event as CustomEvent<{ reason: DialogCloseReason }>);
    };
    for (const name of SHELL_EVENTS) dialog.addEventListener(name, onShellEvent);
    el.addEventListener('lr-close', onClose);
    const { leaked, stop } = trackLeaks(el);
    const seen = (type: string): boolean => shellEvents.some((event) => event.type === type);
    try {
      el.open = true;
      await waitUntil(() => seen('lr-after-show'), 'the shell dialog did not finish opening', {
        timeout: 3000,
      });
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => closes.length === 1, 'Escape did not close the viewer', {
        timeout: 3000,
      });
      await waitUntil(() => seen('lr-after-hide'), 'the shell dialog did not finish closing', {
        timeout: 3000,
      });
    } finally {
      stop();
      for (const name of SHELL_EVENTS) dialog.removeEventListener(name, onShellEvent);
      el.removeEventListener('lr-close', onClose);
    }

    expect(leaked).to.deep.equal([]);
    expect(shellEvents.map((event) => event.type)).to.include.members(SHELL_EVENTS);
    expect(
      shellEvents.filter((event) => event.defaultPrevented).map((event) => event.type),
      'containment never cancels a shell proposal'
    ).to.deep.equal([]);
    expect(closes.map((event) => event.detail)).to.deep.equal([{ reason: 'escape' }]);
    expect(closes.map((event) => event.cancelable)).to.deep.equal([false]);
    expect(el.open).to.equal(false);
    expect(dialog.open).to.equal(false);
  });

  it('keeps a shell-dialog veto authoritative while containing the proposal', async () => {
    const el = await fixture<LyraDocumentViewer>(
      html`<lr-document-viewer open name="f"></lr-document-viewer>`
    );
    const dialog = el.shadowRoot!.querySelector('lr-dialog') as HTMLElement & {
      open: boolean;
      readonly updateComplete: Promise<boolean>;
    };
    await dialog.updateComplete;
    const vetoes: boolean[] = [];
    const onHide = (event: Event): void => {
      event.preventDefault();
      vetoes.push(event.defaultPrevented);
    };
    let closes = 0;
    const onClose = (): void => {
      closes += 1;
    };
    dialog.addEventListener('lr-close-request', onHide);
    el.addEventListener('lr-close', onClose);
    const { leaked, stop } = trackLeaks(el);
    try {
      await sendKeys({ press: 'Escape' });
      await waitUntil(() => vetoes.length === 1, 'Escape did not propose a close');
      await el.updateComplete;
    } finally {
      stop();
      dialog.removeEventListener('lr-close-request', onHide);
      el.removeEventListener('lr-close', onClose);
    }

    expect(vetoes).to.deep.equal([true]);
    expect(leaked).to.deep.equal([]);
    expect(closes).to.equal(0);
    expect(el.open).to.equal(true);
    expect(dialog.open).to.equal(true);
  });

  it('lets a registered renderer dialog keep its own lifecycle events on their composed path', async () => {
    registerDocumentRenderer('application/x-dialog-renderer', {
      render: () => html`<lr-dialog id="renderer-dialog"></lr-dialog>`,
    });
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        open
        name="nested-dialog"
        mime-type="application/x-dialog-renderer"
        src="https://example.test/nested"
      ></lr-document-viewer>
    `);
    await el.updateComplete;
    const rendererDialog = el.shadowRoot!.querySelector('#renderer-dialog') as HTMLElement;
    const received: string[] = [];
    const onHost = (event: Event): void => {
      received.push(event.type);
    };
    for (const name of SHELL_EVENTS) el.addEventListener(name, onHost);
    try {
      for (const name of SHELL_EVENTS) {
        rendererDialog.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true }));
      }
    } finally {
      for (const name of SHELL_EVENTS) el.removeEventListener(name, onHost);
    }

    expect(received).to.deep.equal(SHELL_EVENTS);
    expect(el.open).to.equal(true);
  });
});

describe("loading and error treatment", () => {
  it("shows the shared viewer loading treatment and a styleable error part", async () => {
    let rejectLoad!: (error: Error) => void;
    const registry = new Map([
      ["text/x-slow", {
        load: () => new Promise<{ render: () => unknown }>((_resolve, reject) => {
          rejectLoad = reject;
        }),
      }],
    ]);
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer name="a.txt" mime-type="text/x-slow" src="https://example.test/a.txt" .registry=${registry}></lr-document-viewer>
    `);
    el.open = true;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="body"] [part="spinner"]') !== null);
    const spinner = el.shadowRoot!.querySelector('[part="body"] [part="spinner"]')!;
    expect(spinner.classList.contains("viewer-loading")).to.equal(true);
    expect(spinner.querySelector(".viewer-loading-label")?.textContent).to.equal("Loading document…");
    const failure = oneEvent(el, "lr-render-error");
    rejectLoad(new Error("offline"));
    await failure;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="body"] [part="error"]')?.textContent).to.equal(
      "Something went wrong.",
    );
  });
});


it('repeats fallback highlight jumps through scrollToAnchor and reports missing targets', async () => {
  const highlight = {
    id: 'region-target',
    anchor: { kind: 'region' as const, rect: { x: 10, y: 20, width: 30, height: 40 } },
  };
  const el = await fixture<LyraDocumentViewer>(html`
    <lr-document-viewer open name="chart.png" mime-type="image/png"
      src=${IMAGE_DATA_URI} .highlights=${[highlight]}></lr-document-viewer>
  `);
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('lr-document-preview')?.shadowRoot?.querySelector('[part~="region-highlight"]')), 'the on-demand preview shows the highlight');
  const results: boolean[] = [];
  el.addEventListener('lr-anchor-result', event => { results.push(event.detail.found); });
  expect(await el.scrollToAnchor('region-target')).to.equal(true);
  expect(await el.scrollToAnchor(highlight.anchor)).to.equal(true);
  expect(await el.scrollToAnchor('missing-target')).to.equal(false);
  expect(results).to.deep.equal([true, true, false]);
});

it('drops a declarative fallback jump after a new anchor owns the same preview', async () => {
  const el = await fixture<LyraDocumentViewer>(html`
    <lr-document-viewer open name="chart.png" mime-type="image/png"
      src=${IMAGE_DATA_URI}></lr-document-viewer>
  `);
  const preview = el.shadowRoot!.querySelector('lr-document-preview')!;
  const calls: unknown[] = [];
  let finishRetired!: (found: boolean) => void;
  preview.scrollToAnchor = target => {
    calls.push(target);
    if (target === 'retired') return new Promise(resolve => { finishRetired = resolve; });
    return Promise.resolve(true);
  };
  const results: boolean[] = [];
  el.addEventListener('lr-anchor-result', event => { results.push(event.detail.found); });

  el.anchor = 'retired';
  await waitUntil(() => calls.length === 1);
  el.anchor = 'current';
  await waitUntil(() => results.length === 1);
  expect(el.shadowRoot!.querySelector('lr-document-preview') === preview).to.equal(true);
  finishRetired(false);
  await twoFrames();
  expect(calls).to.deep.equal(['retired', 'current']);
  expect(results).to.deep.equal([true]);
});

it('drops an imperative fallback result that resolves after close', async () => {
  const el = await fixture<LyraDocumentViewer>(html`
    <lr-document-viewer open name="chart.png" mime-type="image/png"
      src=${IMAGE_DATA_URI}></lr-document-viewer>
  `);
  const preview = el.shadowRoot!.querySelector('lr-document-preview')!;
  let started!: () => void;
  let finish!: (found: boolean) => void;
  const entered = new Promise<void>(resolve => { started = resolve; });
  preview.scrollToAnchor = () => {
    started();
    return new Promise(resolve => { finish = resolve; });
  };
  const results: boolean[] = [];
  el.addEventListener('lr-anchor-result', event => { results.push(event.detail.found); });

  const jump = el.scrollToAnchor('same-id');
  await entered;
  el.open = false;
  await el.updateComplete;
  finish(true);
  expect(await jump).to.equal(false);
  expect(results).to.deep.equal([]);
});

it('delegates repeated anchor jumps only to a capable open renderer', async () => {
  if (!customElements.get('x-document-anchor-target')) {
    customElements.define('x-document-anchor-target', class extends HTMLElement {
      readonly requests: unknown[] = [];
      async scrollToAnchor(target: unknown): Promise<boolean> {
        this.requests.push(target);
        const found = target === 'found';
        this.dispatchEvent(new CustomEvent('lr-anchor-result', { detail: { found }, bubbles: true, composed: true }));
        return found;
      }
    });
  }
  const registry = new Map([
    ['text/x-anchor-target', {
      capabilities: { anchors: ['page' as const] },
      render: () => html`<x-document-anchor-target></x-document-anchor-target>`,
    }],
  ]);
  const el = await fixture<LyraDocumentViewer>(html`
    <lr-document-viewer open name="example.txt" mime-type="text/x-anchor-target"
      src="https://example.test/example.txt" .registry=${registry}></lr-document-viewer>
  `);
  await waitUntil(() => Boolean(el.shadowRoot!.querySelector('x-document-anchor-target')));
  const renderer = el.shadowRoot!.querySelector<HTMLElement & { requests: unknown[] }>('x-document-anchor-target')!;
  const results: boolean[] = [];
  el.addEventListener('lr-anchor-result', event => { results.push(event.detail.found); });
  expect(await el.scrollToAnchor('found')).to.equal(true);
  expect(await el.scrollToAnchor('missing')).to.equal(false);
  expect(await el.scrollToAnchor({ kind: 'region', rect: { x: 0, y: 0, width: 10, height: 10 } })).to.equal(false);
  expect(renderer.requests).to.deep.equal(['found', 'missing']);
  expect(results).to.deep.equal([true, false, false]);

  el.open = false;
  expect(await el.scrollToAnchor('found')).to.equal(false);
  expect(renderer.requests).to.deep.equal(['found', 'missing']);
  expect(results).to.deep.equal([true, false, false]);
});

it('forwards and dynamically synchronizes strings and links onto registered renderers', async () => {
  await import('../../lr-html-viewer.js');
  const originalFetch = window.fetch;
  window.fetch = (() => Promise.resolve(new Response('<p><a href="https://example.org/guide">Guide</a></p>'))) as typeof fetch;
  try {
    const registry = new Map([
      ['text/html', {
        render: (file: LyraDocumentFile) => html`<lr-html-viewer src=${file.src} name=${file.name}></lr-html-viewer>`,
      }],
    ]);
    const el = await fixture<LyraDocumentViewer>(html`
      <lr-document-viewer
        inline
        links="event"
        name="guide.html"
        mime-type="text/html"
        src="https://example.test/guide.html"
        .registry=${registry}
        .strings=${{ loadingDocument: 'Chargement…', htmlViewerLabel: 'Aperçu HTML' }}
      ></lr-document-viewer>
    `);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-html-viewer')?.shadowRoot?.querySelector('a') !== null);
    const child = el.shadowRoot!.querySelector('lr-html-viewer') as HTMLElement & {
      strings?: Record<string, string>;
      links?: string;
    };
    expect(child.strings?.['htmlViewerLabel']).to.equal('Aperçu HTML');
    expect(child.links).to.equal('event');

    el.strings = { htmlViewerLabel: 'Vorschau' };
    await el.updateComplete;
    expect(child.strings?.['htmlViewerLabel']).to.equal('Vorschau');

    const activated: string[] = [];
    el.addEventListener('lr-link-activate', (event) => { activated.push(event.detail.href); });
    child.shadowRoot!.querySelector<HTMLAnchorElement>('a')!.click();
    expect(activated).to.deep.equal(['https://example.org/guide']);
  } finally {
    window.fetch = originalFetch;
  }
});

it('intercepts raw external and download anchor activations in custom renderers through cancelable lr-link-activate while sparing plain fragment links', async () => {
  const registry = new Map([
    ['text/x-links', {
      render: () => html`
        <div>
          <a id="ext" href="https://example.org/out">Out</a>
          <a id="frag" href="#section-1">Frag</a>
          <a id="dl" href="https://example.org/file.txt" download="file.txt">Download</a>
        </div>
      `,
    }],
  ]);
  const el = await fixture<LyraDocumentViewer>(html`
    <lr-document-viewer
      inline
      name="links.txt"
      mime-type="text/x-links"
      src="https://example.test/links.txt"
      .registry=${registry}
    ></lr-document-viewer>
  `);
  await waitUntil(() => el.shadowRoot!.querySelector('#ext') !== null);
  const activated: string[] = [];
  el.addEventListener('lr-link-activate', (event) => { activated.push(event.detail.href); });

  const ext = el.shadowRoot!.querySelector<HTMLAnchorElement>('#ext')!;
  const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  ext.dispatchEvent(clickEvent);
  expect(clickEvent.defaultPrevented).to.equal(true);
  ext.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));

  const frag = el.shadowRoot!.querySelector<HTMLAnchorElement>('#frag')!;
  let fragPreventedBeforeTarget = false;
  const fragClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  frag.addEventListener('click', (e) => {
    fragPreventedBeforeTarget = e.defaultPrevented;
    e.preventDefault();
  });
  frag.dispatchEvent(fragClick);
  expect(fragPreventedBeforeTarget).to.equal(false);

  const dl = el.shadowRoot!.querySelector<HTMLAnchorElement>('#dl')!;
  const dlClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  dl.dispatchEvent(dlClick);
  expect(dlClick.defaultPrevented).to.equal(true);

  expect(activated).to.deep.equal([
    'https://example.org/out',
    'https://example.org/out',
    'https://example.org/file.txt',
  ]);
});

it('keeps the shell as the sole download action when hosting lr-model-viewer and honors without-download', async () => {
  const { modelDocumentRenderer } = await import('../model-viewer/model-viewer-document.js');
  await import('../../lr-model-viewer.js');
  const registry = new Map([['model/gltf-binary', modelDocumentRenderer]]);
  const el = await fixture<LyraDocumentViewer>(html`
    <lr-document-viewer
      inline
      name="valve.glb"
      mime-type="model/gltf-binary"
      src="/models/valve.unknown"
      .registry=${registry}
    ></lr-document-viewer>
  `);
  await waitUntil(() => el.shadowRoot!.querySelector('lr-model-viewer') !== null);
  const model = el.shadowRoot!.querySelector('lr-model-viewer')!;
  await (model as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="download-link"]').length).to.equal(1);
  expect(model.shadowRoot!.querySelectorAll('[part="download"]').length).to.equal(0);

  el.withoutDownload = true;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="download-link"]').length).to.equal(0);
  expect(model.shadowRoot!.querySelectorAll('[part="download"]').length).to.equal(0);
});
