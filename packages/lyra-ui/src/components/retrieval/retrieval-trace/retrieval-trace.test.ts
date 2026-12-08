import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html, oneEvent } from "@open-wc/testing";
import "../../lr-retrieval-trace.js";
import { LyraRetrievalTrace } from "../../lr-retrieval-trace.js";
import type { RetrievalStage } from "./retrieval-trace.class.js";
import type { LyraChunkInspector } from "../../lr-chunk-inspector.js";
import type { LyraSpanWaterfall } from "../../lr-span-waterfall.js";

const STAGES: RetrievalStage[] = [
  {
    id: "rewrite",
    kind: "query-rewrite",
    startMs: 0,
    endMs: 40,
    status: "success",
    evidence: { text: "best hiking trails near Seattle" },
  },
  {
    id: "embed",
    kind: "embed",
    startMs: 40,
    endMs: 70,
    status: "success",
    evidence: { metadata: { model: "text-embedding-3", dimensions: 1536 } },
  },
  {
    id: "retrieve",
    kind: "retrieve",
    startMs: 70,
    endMs: 140,
    status: "success",
    detail: "2 chunks",
    evidence: {
      chunks: [
        {
          id: "c1",
          text: "Mount Si is a popular day hike.",
          score: 0.91,
          source: { id: "s1", name: "trail-guide.pdf" },
          locator: { kind: "page", page: 12 },
        },
        {
          id: "c2",
          text: "Rattlesnake Ledge offers sweeping views.",
          score: 0.84,
          source: { id: "s2", name: "trail-guide.pdf" },
        },
      ],
    },
  },
  // No evidence -- must not grow an evidence row.
  { id: "rerank", kind: "rerank", startMs: 140, endMs: 160, status: "success" },
  { id: "filter", kind: "filter", startMs: 160, endMs: 170, status: "running" },
];

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('ar-u-nu-arab', [
  'retrievalStageQueryRewrite',
  'retrievalStageEmbed',
  'retrievalStageRetrieve',
  'retrievalStageRerank',
  'retrievalStageFilter',
  'retrievalTraceEvidenceToggle',
  'retrievalTraceLabel',
  'spanWaterfall',
  'durationMilliseconds',
  'spanKindLlm',
  'statusSuccess',
  'accessibleLabelSeparator',
  'spanKindEmbedding',
  'spanKindRetriever',
  'spanKindTool',
  'statusRunning',
  'chunkInspectorLabel',
  'sourcePageSuffix',
  'chunkScore',
  'scoreTierHigh',
  'spanStartedAtOffset',
  'valueInvalid',
  'valueTruncated',
]);
describe("lr-retrieval-trace", () => {
  it("renders one bar per stage through the internal lr-span-waterfall, sorted by startMs", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    expect(waterfall).to.exist;
    const bars = [
      ...waterfall.shadowRoot!.querySelectorAll('[part="bar"]'),
    ].map((b) => b.getAttribute("data-id"));
    expect(bars).to.deep.equal([
      "rewrite",
      "embed",
      "retrieve",
      "rerank",
      "filter",
    ]);
  });

  it("maps each stage kind to its localized default name, with a per-stage label override winning", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    const names = [
      ...waterfall.shadowRoot!.querySelectorAll('[part="row"] [part="name"]'),
    ].map((n) => n.textContent);
    expect(names).to.deep.equal([
      "Query rewrite",
      "Embed",
      "Retrieve",
      "Rerank",
      "Filter",
    ]);

    el.stages = [{ ...STAGES[0]!, label: "Rewrite (gpt-4o-mini)" }];
    await el.updateComplete;
    const overridden = waterfall.shadowRoot!.querySelector(
      '[part="row"] [part="name"]'
    );
    expect(overridden!.textContent).to.equal("Rewrite (gpt-4o-mini)");
  });

  it("degrades an unknown runtime stage kind without losing valid neighboring stages", async () => {
    (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete('lr-retrieval-trace:unknown-kind');
    const stages = [
      { id: "good", kind: "retrieve", startMs: 0, endMs: 5, status: "success" },
      { id: "unknown", kind: "dedupe", startMs: 5, endMs: 9, status: "success" },
    ] as unknown as RetrievalStage[];
    const originalWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => warnings.push(args.join(' '));
    let el: LyraRetrievalTrace;
    try {
      el = await fixture<LyraRetrievalTrace>(
        html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`
      );
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings.some((warning) => warning.includes('dedupe'))).to.equal(true);
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    await waterfall.updateComplete;

    expect(el.shadowRoot!.querySelectorAll('[part="timeline"]')).to.have.lengthOf(1);
    expect(
      Array.from(waterfall.shadowRoot!.querySelectorAll('[part="bar"]'), (bar) =>
        bar.getAttribute("data-id")
      )
    ).to.deep.equal(["good", "unknown"]);
    expect(waterfall.shadowRoot!.textContent).to.include("Unknown stage");
    expect(waterfall.shadowRoot!.textContent).not.to.include("dedupe");
  });

  it("reports a non-text runtime stage kind by its type and labels it as unknown", async () => {
    (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete('lr-retrieval-trace:unknown-kind');
    const stages = [{ id: "numeric", kind: 7, startMs: 0, endMs: 5, status: "success" }] as unknown as RetrievalStage[];
    const originalWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => warnings.push(args.join(' '));
    let el: LyraRetrievalTrace;
    try {
      el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`);
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings.some((warning) => warning.includes('unknown stage kind "number"'))).to.equal(true);
    const waterfall = el.shadowRoot!.querySelector("lr-span-waterfall") as LyraSpanWaterfall;
    await waterfall.updateComplete;
    expect(waterfall.shadowRoot!.textContent).to.include("Unknown stage");
  });

  it("renders no stages for a runtime stages value that is not an array", async () => {
    const el = await fixture<LyraRetrievalTrace>(
      html`<lr-retrieval-trace .stages=${{ id: 'one' } as unknown as RetrievalStage[]}></lr-retrieval-trace>`
    );
    expect(el.shadowRoot!.querySelector('[part="empty"]') !== null).to.equal(true);
    const waterfall = el.shadowRoot!.querySelector("lr-span-waterfall") as LyraSpanWaterfall;
    await waterfall.updateComplete;
    expect(waterfall.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(0);
  });

  it('keeps an explicit unknown runtime stage status neutral in the timeline', async () => {
    const stages = [{ id: 'future', kind: 'retrieve', startMs: 0, endMs: 5, status: 'awaiting-review' }] as unknown as RetrievalStage[];
    const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`);
    const waterfall = el.shadowRoot!.querySelector('lr-span-waterfall') as LyraSpanWaterfall;
    await waterfall.updateComplete;
    const bar = waterfall.shadowRoot!.querySelector('[part="bar"]')!;
    expect(bar.getAttribute('data-status')).to.equal('unknown');
    expect(waterfall.shadowRoot!.textContent).to.include('Unknown');
    expect(waterfall.shadowRoot!.textContent).not.to.include('awaiting-review');
  });

  it("keeps the host name distinct from the timeline's localized purpose", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace
        aria-label="Custom trace label"
        .stages=${STAGES}
      ></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    await waterfall.updateComplete;
    expect(
      waterfall
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("aria-label")
    ).to.equal("Span timeline");
    expect(el.getAttribute("aria-label")).to.equal("Custom trace label");
  });

  it("keeps explicit-empty and dynamic host naming distinct from an explicit timeline label", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace
        label="Explicit label"
        .stages=${STAGES}
      ></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    await waterfall.updateComplete;
    expect(
      waterfall
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("aria-label")
    ).to.equal("Explicit label");

    el.setAttribute("aria-label", "Host trace label");
    await el.updateComplete;
    await waterfall.updateComplete;
    expect(
      waterfall
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("aria-label")
    ).to.equal("Explicit label");
    expect(el.getAttribute("aria-label")).to.equal("Host trace label");

    el.setAttribute("aria-label", "Changed host label");
    await el.updateComplete;
    await waterfall.updateComplete;
    expect(
      waterfall
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("aria-label")
    ).to.equal("Explicit label");
    expect(el.getAttribute("aria-label")).to.equal("Changed host label");

    el.setAttribute("aria-label", "");
    await el.updateComplete;
    await waterfall.updateComplete;
    expect(el.getAttribute("aria-label")).to.equal("");
    expect(
      waterfall
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("aria-label")
    ).to.equal("Explicit label");

    el.removeAttribute("aria-label");
    await el.updateComplete;
    await waterfall.updateComplete;
    expect(
      waterfall
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("aria-label")
    ).to.equal("Explicit label");
    expect(el.getAttribute("aria-label")).to.equal(null);

    el.label = "";
    await el.updateComplete;
    await waterfall.updateComplete;
    expect(
      waterfall
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("aria-label")
    ).to.equal("");

    el.label = undefined;
    await el.updateComplete;
    await waterfall.updateComplete;
    expect(
      waterfall
        .shadowRoot!.querySelector('[part="base"]')!
        .getAttribute("aria-label")
    ).to.equal("Span timeline");
  });

  it("forwards activeStageId to the internal waterfall as activeSpanId", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace
        .stages=${STAGES}
        active-stage-id="retrieve"
      ></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    const bar = waterfall.shadowRoot!.querySelector(
      '[data-id="retrieve"]'
    ) as HTMLElement;
    expect(bar.getAttribute("aria-current")).to.equal("true");
  });

  it("emits lr-stage-select when a timeline bar is activated", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    const bar = waterfall.shadowRoot!.querySelector(
      '[data-id="rewrite"]'
    ) as HTMLElement;
    setTimeout(() => bar.click());
    const ev = await oneEvent(el, "lr-stage-select");
    expect(ev.detail).to.deep.equal({ stageId: "rewrite" });
  });

  it("only stages with evidence grow an evidence row", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const rowIds = [
      ...el.shadowRoot!.querySelectorAll('[part="evidence-row"]'),
    ].map((r) => r.getAttribute("data-id"));
    expect(rowIds).to.deep.equal(["rewrite", "embed", "retrieve"]);
  });

  it("dedupes stages sharing the same id (first wins), keeping the evidence list in sync with the timeline's own dedup (bug regression)", async () => {
    const duplicateId: RetrievalStage[] = [
      {
        id: "retrieve",
        kind: "retrieve",
        startMs: 0,
        endMs: 50,
        status: "success",
        detail: "first",
        evidence: { text: "first occurrence" },
      },
      {
        id: "retrieve",
        kind: "rerank",
        startMs: 50,
        endMs: 90,
        status: "success",
        detail: "second",
        evidence: { text: "second occurrence" },
      },
    ];
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${duplicateId}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;

    // Evidence list: exactly one row for the shared id -- first stage wins.
    const rows = el.shadowRoot!.querySelectorAll('[part="evidence-row"]');
    expect(rows.length).to.equal(1);
    expect(rows[0]!.getAttribute("data-id")).to.equal("retrieve");

    // Timeline: exactly one bar for the shared id too, matching lr-span-waterfall's own dedup --
    // before the fix this was 1 (waterfall deduped internally) against 2 evidence rows.
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    await waterfall.updateComplete;
    const bars = waterfall.shadowRoot!.querySelectorAll('[part="bar"]');
    expect(bars.length).to.equal(1);

    // Toggling the surviving row only affects that row -- there is no second row left to desync.
    (
      el.shadowRoot!.querySelector(
        '[part="evidence-row"] [part="evidence-toggle"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const rowsAfterToggle = el.shadowRoot!.querySelectorAll(
      '[part="evidence-row"]'
    );
    expect(rowsAfterToggle.length).to.equal(1);
    expect(
      rowsAfterToggle[0]!
        .querySelector('[part="evidence-toggle"]')!
        .getAttribute("aria-expanded")
    ).to.equal("true");
    // The first stage's evidence text (not the second, discarded one) is what's shown.
    const text = el.shadowRoot!.querySelector('[part="evidence-text"]');
    expect(text!.textContent).to.equal("first occurrence");
  });

  it("renders no evidence-list at all when no stage has evidence", async () => {
    const bare: RetrievalStage[] = [
      { id: "x", kind: "retrieve", startMs: 0, status: "success" },
    ];
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${bare}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="evidence-list"]') == null).to.be
      .true;
  });

  it("evidence rows start collapsed", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector(
      '[data-id="retrieve"] [part="evidence-toggle"]'
    ) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-expanded")).to.equal("false");
    const body = el.shadowRoot!.querySelector(
      '[data-id="retrieve"] [part="evidence-body"]'
    ) as HTMLElement;
    expect(body.hidden).to.be.true;
  });

  it("selecting a stage with evidence for the first time opens its evidence panel and emits lr-retrieval-disclosure-change", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    const bar = waterfall.shadowRoot!.querySelector(
      '[data-id="retrieve"]'
    ) as HTMLElement;
    const listener = oneEvent(el, "lr-retrieval-disclosure-change");
    bar.click();
    const ev = await listener;
    expect(ev.detail).to.deep.equal({ kind: "stage", stageId: "retrieve", expanded: true });
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector(
      '[data-id="retrieve"] [part="evidence-toggle"]'
    ) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-expanded")).to.equal("true");
  });

  it("selecting a stage with no evidence emits no disclosure change", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    const bar = waterfall.shadowRoot!.querySelector(
      '[data-id="rerank"]'
    ) as HTMLElement;
    let toggled = false;
    el.addEventListener("lr-retrieval-disclosure-change", () => {
      toggled = true;
    });
    const listener = oneEvent(el, "lr-stage-select");
    bar.click();
    await listener;
    expect(toggled).to.be.false;
  });

  it("clicking the evidence-toggle button directly toggles aria-expanded/hidden and emits lr-retrieval-disclosure-change both ways, and never the removed lr-stage-toggle or lr-toggle", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector(
      '[data-id="rewrite"] [part="evidence-toggle"]'
    ) as HTMLButtonElement;
    const body = el.shadowRoot!.querySelector(
      '[data-id="rewrite"] [part="evidence-body"]'
    ) as HTMLElement;

    let removed = 0;
    el.addEventListener("lr-stage-toggle", () => (removed += 1));
    el.addEventListener("lr-toggle", () => (removed += 1));
    let listener = oneEvent(el, "lr-retrieval-disclosure-change");
    toggle.click();
    let ev = await listener;
    expect(ev.detail).to.deep.equal({ kind: "stage", stageId: "rewrite", expanded: true });
    await el.updateComplete;
    expect(toggle.getAttribute("aria-expanded")).to.equal("true");
    expect(body.hidden).to.be.false;

    listener = oneEvent(el, "lr-retrieval-disclosure-change");
    toggle.click();
    ev = await listener;
    expect(ev.detail).to.deep.equal({ kind: "stage", stageId: "rewrite", expanded: false });
    expect(removed).to.equal(0);
    await el.updateComplete;
    expect(toggle.getAttribute("aria-expanded")).to.equal("false");
    expect(body.hidden).to.be.true;
  });

  it("renders free-form text evidence", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    (
      el.shadowRoot!.querySelector(
        '[data-id="rewrite"] [part="evidence-toggle"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const text = el.shadowRoot!.querySelector(
      '[data-id="rewrite"] [part="evidence-text"]'
    );
    expect(text!.textContent).to.equal("best hiking trails near Seattle");
  });

  it("renders chunk evidence via a size=\"s\" lr-chunk-inspector, preserving source metadata and locators", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    (
      el.shadowRoot!.querySelector(
        '[data-id="retrieve"] [part="evidence-toggle"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const inspector = el.shadowRoot!.querySelector(
      '[data-id="retrieve"] lr-chunk-inspector'
    ) as LyraChunkInspector;
    expect(inspector).to.exist;
    expect(inspector.getAttribute("size")).to.equal("s");
    expect(inspector.chunks).to.deep.equal([
      {
        id: "c1",
        text: "Mount Si is a popular day hike.",
        score: 0.91,
        sourceId: "s1",
        title: "trail-guide.pdf",
        anchor: { kind: "page", page: 12 },
        page: 12,
      },
      {
        id: "c2",
        text: "Rattlesnake Ledge offers sweeping views.",
        score: 0.84,
        sourceId: "s2",
        title: "trail-guide.pdf",
      },
    ]);

    await inspector.updateComplete;
    let leaked = 0;
    el.addEventListener("lr-chunk-open", () => leaked++);
    const opened = oneEvent(el, "lr-stage-chunk-action");
    (
      inspector.shadowRoot!.querySelector(
        '[part="open-button"]'
      ) as HTMLButtonElement
    ).click();
    const event = await opened;
    expect(event.detail).to.deep.equal({
      stageId: "retrieve",
      action: "open",
      chunkId: 'c1',
      sourceId: "s1",
      anchor: { kind: "page", page: 12 },
    });
    expect(leaked).to.equal(0);
  });

  it("drops malformed evidence chunks while retaining valid neighboring chunks", async () => {
    const stages = [{
      id: "retrieve",
      kind: "retrieve",
      startMs: 0,
      endMs: 1,
      status: "success",
      evidence: {
        chunks: [
          {
            id: "kept",
            text: "Valid evidence",
            score: 0.9,
            source: { id: "source", name: "Source" },
          },
          { id: "bad", text: "Missing source", score: 0.5 },
        ],
      },
    }] as unknown as RetrievalStage[];
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="evidence-toggle"]')!.click();
    await el.updateComplete;
    const inspector = el.shadowRoot!.querySelector(
      "lr-chunk-inspector"
    ) as LyraChunkInspector;
    await inspector.updateComplete;

    expect(inspector.chunks).to.have.lengthOf(1);
    expect(inspector.chunks[0]!.id).to.equal("kept");
  });

  it('retains non-finite numeric evidence scores for chunk-inspector normalization', async () => {
    const stages = [{
      id: 'retrieve',
      kind: 'retrieve',
      startMs: 0,
      endMs: 1,
      status: 'success',
      evidence: {
        chunks: [
          {
            id: 'non-finite',
            text: 'Still renderable',
            score: Number.NaN,
            source: { id: 'source-a', name: 'Source A' },
          },
          {
            id: 'neighbor',
            text: 'Valid neighbor',
            score: 0.5,
            source: { id: 'source-b', name: 'Source B' },
          },
        ],
      },
    }] as RetrievalStage[];
    const el = await fixture<LyraRetrievalTrace>(html`
      <lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>
    `);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="evidence-toggle"]')!.click();
    await el.updateComplete;
    const inspector = el.shadowRoot!.querySelector('lr-chunk-inspector') as LyraChunkInspector;
    await inspector.updateComplete;

    expect(inspector.chunks.map((chunk) => chunk.id)).to.deep.equal(['non-finite', 'neighbor']);
    expect(inspector.shadowRoot!.querySelector('[part~="score"]')!.textContent).to.include('0%');
  });

  it("omits evidence disclosure when chunks is not an array and no other evidence is present", async () => {
    const stages = [{
      id: "retrieve",
      kind: "retrieve",
      startMs: 0,
      endMs: 1,
      status: "success",
      evidence: { chunks: "nope" },
    }] as unknown as RetrievalStage[];
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;

    expect(el.shadowRoot!.querySelectorAll('[part="evidence-row"]')).to.have.lengthOf(0);
    expect(el.shadowRoot!.querySelectorAll('[part="timeline"]')).to.have.lengthOf(1);
  });

  it("renders metadata evidence as a key/value list", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    (
      el.shadowRoot!.querySelector(
        '[data-id="embed"] [part="evidence-toggle"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const keys = [
      ...el.shadowRoot!.querySelectorAll(
        '[data-id="embed"] [part~="evidence-metadata-key"]'
      ),
    ].map((k) => k.textContent);
    const values = [
      ...el.shadowRoot!.querySelectorAll(
        '[data-id="embed"] [part~="evidence-metadata-value"]'
      ),
    ].map((v) => v.textContent?.trim());
    expect(keys).to.deep.equal(["model", "dimensions"]);
    expect(values).to.deep.equal(["text-embedding-3", "1,536"]);
  });

  it("prunes a stale expanded stage id when stages shrinks, instead of throwing or leaving it expanded (dangling-reference fixture)", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    (
      el.shadowRoot!.querySelector(
        '[data-id="retrieve"] [part="evidence-toggle"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;

    el.stages = STAGES.filter((s) => s.id !== "retrieve");
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[data-id="retrieve"]') == null).to.be
      .true;

    el.stages = STAGES;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector(
      '[data-id="retrieve"] [part="evidence-toggle"]'
    ) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-expanded")).to.equal("false");
  });

  it("registers lr-span-waterfall, lr-chunk-inspector and lr-empty as a side effect of importing lr-retrieval-trace.js (regression)", async () => {
    // Importing the *.class.js module alone never calls defineElement -- only the barrel (*.js)
    // does. Rendering an un-registered dependency silently produces a plain, un-upgraded
    // HTMLElement instead of the real component.
    expect(customElements.get("lr-span-waterfall")).to.exist;
    expect(customElements.get("lr-chunk-inspector")).to.exist;
    expect(customElements.get("lr-empty")).to.exist;
  });

  it("falls back to built-in English stage labels and honors a strings override", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    expect(
      waterfall.shadowRoot!.querySelector('[part="row"] [part="name"]')!
        .textContent
    ).to.equal("Query rewrite");

    el.strings = { retrievalStageQueryRewrite: "Reformulation de requête" };
    await el.updateComplete;
    expect(
      waterfall.shadowRoot!.querySelector('[part="row"] [part="name"]')!
        .textContent
    ).to.equal("Reformulation de requête");
  });

  it("falls back to the built-in English evidence-toggle template and honors a strings override", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const toggle = el.shadowRoot!.querySelector(
      '[data-id="rewrite"] [part="evidence-toggle"]'
    )!;
    expect(toggle.textContent!.trim()).to.equal("Query rewrite evidence");

    el.strings = { retrievalTraceEvidenceToggle: "Preuves : {label}" };
    await el.updateComplete;
    const toggled = el.shadowRoot!.querySelector(
      '[data-id="rewrite"] [part="evidence-toggle"]'
    )!;
    expect(toggled.textContent!.trim()).to.equal("Preuves : Query rewrite");
  });

  it('reverses the collapsed evidence-toggle chevron under dir="rtl"', async () => {
    const ltr = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await ltr.updateComplete;
    const ltrIcon = ltr.shadowRoot!.querySelector(
      '[data-id="rewrite"] [part="evidence-toggle-icon"]'
    ) as SVGElement;
    const ltrTransform = getComputedStyle(ltrIcon).transform;

    const rtl = (await fixture(
      html`<lr-retrieval-trace
        dir="rtl"
        .stages=${STAGES}
      ></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await rtl.updateComplete;
    const rtlIcon = rtl.shadowRoot!.querySelector(
      '[data-id="rewrite"] [part="evidence-toggle-icon"]'
    ) as SVGElement;
    const rtlTransform = getComputedStyle(rtlIcon).transform;

    expect(rtlTransform).to.not.equal(ltrTransform);
  });

  it("renders lr-empty inside the timeline when stages is empty (via lr-span-waterfall)", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    const waterfall = el.shadowRoot!.querySelector(
      "lr-span-waterfall"
    ) as LyraSpanWaterfall;
    expect(waterfall.shadowRoot!.querySelector("lr-empty")).to.exist;
    expect(el.shadowRoot!.querySelector('[part="empty"]')!.getAttribute('heading')).to.equal('No retrieval stages');
  });

  it("keeps evidence-toggle DOM ids hostile-id-safe and unique across instances, and dedupes duplicate stage entries sharing an id within one instance (bug regression)", async () => {
    const stage: RetrievalStage = {
      ...STAGES[0]!,
      id: 'raw id" with spaces',
    };
    const wrapper = (await fixture(
      html`<div>
        <lr-retrieval-trace .stages=${[stage, stage]}></lr-retrieval-trace>
        <lr-retrieval-trace .stages=${[stage]}></lr-retrieval-trace>
      </div>`
    )) as HTMLDivElement;
    const traces = [
      ...wrapper.querySelectorAll("lr-retrieval-trace"),
    ] as LyraRetrievalTrace[];
    const firstControls = [
      ...traces[0]!.shadowRoot!.querySelectorAll('[part="evidence-toggle"]'),
    ].map((toggle) => toggle.getAttribute("aria-controls")!);
    const secondControls = traces[1]!
      .shadowRoot!.querySelector('[part="evidence-toggle"]')!
      .getAttribute("aria-controls")!;

    // [stage, stage] share one id -- deduped (first wins) to a single evidence row, not two.
    expect(firstControls).to.have.length(1);
    // Still unique across the two independent component instances.
    expect(new Set([...firstControls, secondControls]).size).to.equal(2);
    for (const controls of firstControls) {
      expect(controls).to.not.include(stage.id);
      expect(
        traces[0]!.shadowRoot!.getElementById(controls)?.getAttribute("part")
      ).to.equal("evidence-body");
    }
  });

  it("formats numeric evidence metadata with the effective locale", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace
        lang="ar-u-nu-arab"
        .stages=${STAGES}
      ></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    (
      el.shadowRoot!.querySelector(
        '[data-id="embed"] [part="evidence-toggle"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    const values = [
      ...el.shadowRoot!.querySelectorAll('[part~="evidence-metadata-value"]'),
    ].map((value) => value.textContent?.trim());
    expect(values).to.include("١٬٥٣٦");
  });

  it("suppresses the raw child span-select event after translating it", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    let leaked = 0;
    el.addEventListener("lr-span-select", () => leaked++);
    el.shadowRoot!.querySelector("lr-span-waterfall")!.dispatchEvent(
      new CustomEvent("lr-span-select", {
        detail: { spanId: "rewrite" },
        bubbles: true,
        composed: true,
      })
    );
    await el.updateComplete;
    expect(leaked).to.equal(0);
  });

  it("is accessible with stages, an expanded chunk evidence panel, and an expanded metadata panel", async () => {
    const el = (await fixture(
      html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`
    )) as LyraRetrievalTrace;
    await el.updateComplete;
    (
      el.shadowRoot!.querySelector(
        '[data-id="retrieve"] [part="evidence-toggle"]'
      ) as HTMLButtonElement
    ).click();
    (
      el.shadowRoot!.querySelector(
        '[data-id="embed"] [part="evidence-toggle"]'
      ) as HTMLButtonElement
    ).click();
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[data-id="retrieve"] lr-chunk-inspector')
    ).to.exist;
    expect(
      el.shadowRoot!.querySelector(
        '[data-id="embed"] [part~="evidence-metadata"]'
      )
    ).to.exist;
    await expect(el).to.be.accessible();
  });
});

describe("active-evidence cssprop escape hatch", () => {

  async function activeTrace(
    style = ""
  ): Promise<{ el: LyraRetrievalTrace; row: HTMLElement }> {
    const wrapper = (await fixture(
      html`<div style=${style}>
        <lr-retrieval-trace
          .stages=${STAGES}
          active-stage-id="rewrite"
        ></lr-retrieval-trace>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector(
      "lr-retrieval-trace"
    ) as LyraRetrievalTrace;
    await el.updateComplete;
    const row = el.shadowRoot!.querySelector(
      '[part="evidence-row"][data-active]'
    ) as HTMLElement;
    return { el, row };
  }

  it("recolors the active evidence-row border from an ancestor via --lr-retrieval-trace-active-border-color", async () => {
    const { row } = await activeTrace(
      "--lr-retrieval-trace-active-border-color: rgb(0, 51, 102)"
    );
    expect(getComputedStyle(row).borderTopColor).to.equal("rgb(0, 51, 102)");
  });

  it("renders byte-identical to the brand token when unset", async () => {
    const { el, row } = await activeTrace();
    expect(getComputedStyle(row).borderTopColor).to.equal(
      resolvedInShadow(
        el,
        "border-top-color: var(--lr-color-brand)",
        "border-top-color"
      )
    );
  });

  it("is accessible with the active-evidence prop themed", async () => {
    const { el } = await activeTrace(
      "--lr-retrieval-trace-active-border-color: rgb(0, 51, 102)"
    );
    await expect(el).to.be.accessible();
  });
});

describe("lifecycle: super calls", () => {
  it("calls super.willUpdate() so a future shared mixin layered under LyraElement keeps running", async () => {
    // Neither LyraElement nor LitElement override willUpdate today (a true no-op on
    // ReactiveElement.prototype), so this can only be proven by spying on the inherited method
    // itself and confirming lr-retrieval-trace's own override still reaches it via
    // `super.willUpdate()` -- mirrors `<lr-graph>`'s identical test for the same pattern. The spy
    // is filtered to `this === el` because `LyraElement.prototype` is shared by every Lyra
    // component -- unfiltered, the nested `<lr-span-waterfall>`/`<lr-live-region>` instances this
    // component renders would also trip it on their own (unrelated) update cycles.
    const proto = Object.getPrototypeOf(LyraRetrievalTrace.prototype) as {
      willUpdate?: (changed: unknown) => void;
    };
    const hadOwnWillUpdate = Object.prototype.hasOwnProperty.call(
      proto,
      "willUpdate"
    );
    const originalWillUpdate = proto.willUpdate;
    let willUpdateCalls = 0;
    // Created (and the `el` reference bound) via `document.createElement` *before* connecting to
    // the DOM -- unlike `fixture()`, which appends and awaits `updateComplete` internally, so its
    // own first `willUpdate` call would already have fired before an `await fixture(...)`
    // assignment lands, leaving `el` still `undefined` when the spy's `this === el` check runs.
    const el = document.createElement(
      "lr-retrieval-trace"
    ) as LyraRetrievalTrace;
    proto.willUpdate = function (this: unknown, changed: unknown) {
      if (this === el) willUpdateCalls++;
      originalWillUpdate?.call(this, changed);
    };
    try {
      document.body.appendChild(el);
      await el.updateComplete;
      expect(willUpdateCalls).to.be.greaterThan(0);
    } finally {
      el.remove();
      if (hadOwnWillUpdate) proto.willUpdate = originalWillUpdate;
      else delete proto.willUpdate;
    }
  });
});

it('correlates and contains chunk expansion events from an evidence inspector', async () => {
  const el = await fixture<LyraRetrievalTrace>(html`
    <lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>
  `);
  el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[data-id="retrieve"] [part="evidence-toggle"]',
  )!.click();
  await el.updateComplete;
  const inspector = el.shadowRoot!.querySelector(
    '[data-id="retrieve"] lr-chunk-inspector',
  ) as LyraChunkInspector;
  let leaked = 0;
  el.addEventListener('lr-chunk-toggle', () => leaked++);
  el.addEventListener('lr-stage-toggle', () => leaked++);
  const actions: unknown[] = [];
  const toggles: unknown[] = [];
  el.addEventListener('lr-toggle', () => leaked++);
  el.addEventListener('lr-retrieval-disclosure-change', (event) => toggles.push((event as CustomEvent).detail));
  el.addEventListener('lr-stage-chunk-action', (event) =>
    actions.push((event as CustomEvent).detail)
  );

  inspector.dispatchEvent(new CustomEvent('lr-toggle', {
    detail: { itemId: 'c2', expanded: true },
    bubbles: true,
    composed: true,
  }));

  expect(actions).to.deep.equal([
    {
      stageId: 'retrieve',
      action: 'expand',
      chunkId: 'c2',
      expanded: true,
    },
  ]);
  expect(leaked).to.equal(0);
  expect(toggles).to.deep.equal([{ kind: 'chunk', stageId: 'retrieve', chunkId: 'c2', expanded: true }]);
});

it('falls back to string conversion for non-JSON metadata scalars', async () => {
  const stages: RetrievalStage[] = [{
    id: 'embed-bigint',
    kind: 'embed',
    startMs: 0,
    status: 'success',
    evidence: { metadata: { dimensions: 1n } },
  }];
  const el = await fixture<LyraRetrievalTrace>(html`
    <lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>
  `);
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="evidence-toggle"]')!.click();
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part~="evidence-metadata-value"]')!.textContent?.trim())
    .to.equal('1');
  const metadata = el.shadowRoot!.querySelector('[part~="evidence-metadata"]')!;
  expect(metadata.getAttribute('part')?.split(' ')).to.include('metadata');
});

it('uses the unknown-stage fallback for inherited lookup names and preserves built-in kinds', async () => {
  expectDevWarning('lr-retrieval-trace:unknown-kind');
  const kinds = ['query-rewrite', 'embed', 'retrieve', 'rerank', 'filter', 'constructor', 'toString', '__proto__', 'dedupe'];
  const stages = kinds.map((kind, index) => ({
    id: String(index), kind, startMs: index, endMs: index + 1, status: 'success',
  })) as RetrievalStage[];
  const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`);
  const waterfall = el.shadowRoot!.querySelector<LyraSpanWaterfall>('lr-span-waterfall')!;
  await waterfall.updateComplete;

  expect(waterfall.spans.map((span) => span.kind)).to.deep.equal([
    'llm', 'embedding', 'retriever', 'tool', 'tool', 'tool', 'tool', 'tool', 'tool',
  ]);
  expect(waterfall.spans.slice(5).map((span) => span.name)).to.deep.equal(Array(4).fill('Unknown stage'));
  expect(waterfall.shadowRoot!.querySelectorAll('[part="bar"]').length).to.equal(kinds.length);
  expect(stages.map((stage) => stage.kind)).to.deep.equal(kinds);
});

it('degrades an unknown stage.kind to a localized label instead of crashing the whole timeline', async () => {
  const stages = [
    { id: 'good', kind: 'retrieve', startMs: 0, endMs: 5, status: 'success' },
    { id: 's1', kind: 'dedupe', startMs: 5, endMs: 9, status: 'success' },
  ] as unknown as RetrievalStage[];
  const originalWarn = console.warn;
  console.warn = () => {};
  let el: LyraRetrievalTrace;
  try {
    el = await fixture<LyraRetrievalTrace>(html`
      <lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>
    `);
  } finally {
    console.warn = originalWarn;
  }
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="timeline"]')).to.exist;
  const waterfall = el.shadowRoot!.querySelector(
    'lr-span-waterfall',
  ) as LyraSpanWaterfall;
  const bars = [
    ...waterfall.shadowRoot!.querySelectorAll('[part="bar"]'),
  ].map((b) => b.getAttribute('data-id'));
  expect(bars).to.include('good');
  expect(bars).to.include('s1');
  expect(waterfall.shadowRoot!.textContent).to.include('Unknown stage');
  el.strings = { retrievalStageKindUnknown: 'Étape inconnue' };
  await el.updateComplete;
  await waterfall.updateComplete;
  expect(waterfall.shadowRoot!.textContent).to.include('Étape inconnue');
});

it('drops a malformed evidence chunk instead of crashing, keeping valid sibling chunks', async () => {
  const stages = [{
    id: 'mixed',
    kind: 'retrieve',
    startMs: 0,
    endMs: 5,
    status: 'success',
    evidence: {
      chunks: [
        { id: 'ok', text: 'a', score: 1, source: { id: 's', name: 'n' } },
        { id: 'bad', text: 'b', score: 1 },
      ],
    },
  }] as unknown as RetrievalStage[];
  const el = await fixture<LyraRetrievalTrace>(html`
    <lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>
  `);
  await el.updateComplete;

  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="evidence-toggle"]')!.click();
  await el.updateComplete;
  const inspector = el.shadowRoot!.querySelector(
    'lr-chunk-inspector',
  ) as LyraChunkInspector;
  expect(inspector.chunks.length).to.equal(1);
});

it('renders no evidence disclosure row when evidence.chunks is not an array', async () => {
  const stages = [{
    id: 'bad-shape',
    kind: 'retrieve',
    startMs: 0,
    endMs: 5,
    status: 'success',
    evidence: { chunks: 'nope' },
  }] as unknown as RetrievalStage[];
  const el = await fixture<LyraRetrievalTrace>(html`
    <lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>
  `);
  await el.updateComplete;

  expect(el.shadowRoot!.querySelector('[part="evidence-row"]') === null).to.be.true;
});

describe("review fixes", () => {
  const twoChunkStages = (): RetrievalStage[] => [
    { id: "a", kind: "retrieve", startMs: 0, endMs: 10, status: "success", evidence: { chunks: [{ id: "a1", text: "t", score: 0.9, source: { id: "s", name: "a.pdf" } }] } },
    { id: "b", kind: "rerank", startMs: 10, endMs: 20, status: "success", evidence: { chunks: [{ id: "b1", text: "t", score: 0.8, source: { id: "s", name: "b.pdf" } }] } },
  ];

  it("mounts a stage's evidence only while it is expanded", async () => {
    const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${twoChunkStages()}></lr-retrieval-trace>`);
    expect(el.shadowRoot!.querySelectorAll("lr-chunk-inspector").length).to.equal(0);
    el.shadowRoot!.querySelector<HTMLElement>('[data-id="a"] [part="evidence-toggle"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll("lr-chunk-inspector").length).to.equal(1);
    el.shadowRoot!.querySelector<HTMLElement>('[data-id="a"] [part="evidence-toggle"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll("lr-chunk-inspector").length).to.equal(0);
  });

  it("keeps every child input when an unrelated stage toggles", async () => {
    const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${twoChunkStages()}></lr-retrieval-trace>`);
    const toggle = (id: string): void => el.shadowRoot!.querySelector<HTMLElement>(`[data-id="${id}"] [part="evidence-toggle"]`)!.click();
    toggle("a");
    await el.updateComplete;
    const inspector = el.shadowRoot!.querySelector<LyraChunkInspector>('[data-id="a"] lr-chunk-inspector')!;
    const waterfall = el.shadowRoot!.querySelector<LyraSpanWaterfall>("lr-span-waterfall")!;
    const chunks = inspector.chunks;
    const spans = waterfall.spans;
    toggle("b");
    await el.updateComplete;
    expect(inspector.chunks === chunks).to.equal(true);
    expect(waterfall.spans === spans).to.equal(true);
  });

  it("accepts the incomplete status LyraSpan defines and keeps it on the bar", async () => {
    const stages: RetrievalStage[] = [{ id: "x", kind: "retrieve", startMs: 0, endMs: 5, status: "incomplete" }];
    const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`);
    const waterfall = el.shadowRoot!.querySelector<LyraSpanWaterfall>("lr-span-waterfall")!;
    expect(waterfall.spans[0]!.status).to.equal("incomplete");
  });

  it("bounds the metadata it renders: entry count, long arrays and cycles", async () => {
    const wide = Object.fromEntries(Array.from({ length: 200 }, (_, index) => [`key${index}`, index]));
    const cyclic: { self?: unknown } = {};
    cyclic.self = cyclic;
    const stages: RetrievalStage[] = [{ id: "m", kind: "embed", startMs: 0, status: "success", evidence: { metadata: { ...wide, embedding: Array.from({ length: 1536 }, () => 0.01), cyclic } } }];
    const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`);
    el.shadowRoot!.querySelector<HTMLElement>('[part="evidence-toggle"]')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="evidence-metadata-row"]').length).to.be.at.most(33);
    const lengths = [...el.shadowRoot!.querySelectorAll('[part~="evidence-metadata-value"]')].map((value) => value.textContent!.trim().length);
    expect(Math.max(...lengths)).to.be.lessThan(500);
  });
});

it('lr-retrieval-trace drops evidence-row chrome under frame="plain" and tightens the toggle under a dense size', async () => {
  const stages: RetrievalStage[] = [{ id: 'm', kind: 'embed', startMs: 0, status: 'success', evidence: { metadata: { a: 1 } } }];
  const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`);
  const row = () => el.shadowRoot!.querySelector<HTMLElement>('[part="evidence-row"]')!;
  const toggle = () => el.shadowRoot!.querySelector<HTMLElement>('[part="evidence-toggle"]')!;
  expect(el.frame).to.equal('card');
  expect(getComputedStyle(row()).borderTopWidth).to.not.equal('0px');
  const padding = getComputedStyle(toggle()).paddingTop;
  el.size = 's';
  await el.updateComplete;
  expect(getComputedStyle(toggle()).paddingTop).to.not.equal(padding);
  el.frame = 'plain';
  await el.updateComplete;
  expect(getComputedStyle(row()).borderTopWidth).to.equal('0px');
});

it('keeps a visible outline on the active evidence row when frame is plain', async () => {
  const el = (await fixture(
    html`<lr-retrieval-trace frame="plain" .stages=${STAGES} active-stage-id="rewrite"></lr-retrieval-trace>`
  )) as LyraRetrievalTrace;
  await el.updateComplete;
  const row = el.shadowRoot!.querySelector('[part="evidence-row"][data-active]') as HTMLElement;
  expect(getComputedStyle(row).outlineStyle).to.equal('solid');
  expect(getComputedStyle(row).borderTopWidth).to.equal('0px');
});

describe('lr-retrieval-trace owner and wrapping', () => {
  it('names its own group unless a non-empty host label owns the trace', async () => {
    const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>`);
    const base = () => el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base().getAttribute('role')).to.equal('group');
    expect(base().getAttribute('aria-label')).to.equal('Retrieval trace');
    el.strings = { retrievalTraceLabel: 'Trace de recherche' };
    await el.updateComplete;
    expect(base().getAttribute('aria-label')).to.equal('Trace de recherche');
    el.setAttribute('aria-label', 'Run 42');
    await el.updateComplete;
    expect(base().hasAttribute('role')).to.equal(false);
    expect(base().hasAttribute('aria-label')).to.equal(false);
    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(base().getAttribute('role')).to.equal('group');
    expect(base().getAttribute('aria-label')).to.equal('');
  });

  it('wraps long unbroken evidence text inside a narrow trace', async () => {
    const stages: RetrievalStage[] = [{ id: 'rewrite', kind: 'query-rewrite', startMs: 0, endMs: 10, status: 'success', evidence: { text: 'q'.repeat(300) } }];
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 200px"><lr-retrieval-trace .stages=${stages}></lr-retrieval-trace></div>`);
    const el = wrapper.querySelector('lr-retrieval-trace') as LyraRetrievalTrace;
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="evidence-toggle"]')!.click();
    await el.updateComplete;
    const text = el.shadowRoot!.querySelector<HTMLElement>('[part="evidence-text"]')!;
    expect(text.getBoundingClientRect().width <= 201).to.equal(true);
    expect(text.scrollWidth <= text.clientWidth + 1).to.equal(true);
  });
});

it('reports first selection, chunk and stage changes once to a delegated disclosure listener', async () => {
  const el = await fixture<LyraRetrievalTrace>(html`
    <lr-retrieval-trace .stages=${STAGES}></lr-retrieval-trace>
  `);
  const seen: unknown[] = [];
  el.parentElement!.addEventListener('lr-retrieval-disclosure-change', (event) => {
    expect([event.target === el, event.bubbles, event.composed, event.cancelable])
      .to.deep.equal([true, true, true, false]);
    seen.push((event as CustomEvent).detail);
  });
  el.addEventListener('lr-retrieval-disclosure-change', ({ detail }) => {
    const id: string = detail.kind === 'chunk' ? detail.chunkId : detail.stageId;
    expect(id).to.be.a('string');
    expect(Object.isFrozen(detail)).to.be.true;
  });

  const waterfall = el.shadowRoot!.querySelector('lr-span-waterfall')!;
  const bar = waterfall.shadowRoot!.querySelector<HTMLElement>('[data-id="retrieve"]')!;
  const unrelatedSpan = document.createElement('span');
  waterfall.append(unrelatedSpan);
  unrelatedSpan.dispatchEvent(new CustomEvent('lr-span-select', {
    bubbles: true, composed: true, detail: { spanId: 'rewrite' },
  }));
  bar.click();
  bar.click();
  await el.updateComplete;
  const inspector = el.shadowRoot!.querySelector('lr-chunk-inspector')!;
  inspector.size = 'm';
  await inspector.updateComplete;
  const unrelatedChunk = document.createElement('span');
  inspector.append(unrelatedChunk);
  unrelatedChunk.dispatchEvent(new CustomEvent('lr-toggle', {
    bubbles: true, composed: true, detail: { expanded: true, itemId: 'unrelated' },
  }));
  inspector.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
  el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[data-id="retrieve"] [part="evidence-toggle"]',
  )!.click();

  expect(seen).to.deep.equal([
    { kind: 'stage', stageId: 'retrieve', expanded: true },
    { kind: 'chunk', stageId: 'retrieve', chunkId: 'c1', expanded: true },
    { kind: 'stage', stageId: 'retrieve', expanded: false },
  ]);
});

it('wraps a long unbroken disclosure label in both directions', async () => {
  const stages: RetrievalStage[] = [
    { id: 'retrieve', label: 'Retrieval'.repeat(60), kind: 'retrieve', startMs: 0, status: 'success', evidence: { text: 'Result' } },
  ];
  for (const dir of ['ltr', 'rtl']) {
    const el = await fixture<LyraRetrievalTrace>(html`
      <lr-retrieval-trace dir=${dir} style="inline-size: 320px" .stages=${stages}></lr-retrieval-trace>
    `);
    const toggle = el.shadowRoot!.querySelector<HTMLElement>('[part="evidence-toggle"]')!;
    const label = toggle.lastElementChild!;
    expect(label.getBoundingClientRect().width, dir).to.be.lessThan(toggle.clientWidth);
    expect(toggle.scrollWidth, dir).to.be.at.most(toggle.clientWidth + 1);
  }
});

describe('lr-retrieval-trace containment and forwarding', () => {
  async function expanded(stages: RetrievalStage[], id: string, template = html`<lr-retrieval-trace .stages=${stages}></lr-retrieval-trace>`): Promise<LyraRetrievalTrace> {
    const el = await fixture<LyraRetrievalTrace>(template);
    el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-id="${id}"] [part="evidence-toggle"]`)!.click();
    await el.updateComplete;
    return el;
  }

  it('re-emits only chunk-open events the evidence inspector dispatches itself', async () => {
    const el = await expanded(STAGES, 'retrieve');
    const inspector = el.shadowRoot!.querySelector<LyraChunkInspector>('[data-id="retrieve"] lr-chunk-inspector')!;
    await inspector.updateComplete;
    const actions: unknown[] = [];
    el.addEventListener('lr-stage-chunk-action', (event) => actions.push((event as CustomEvent).detail));
    const nested = inspector.shadowRoot!.querySelector('[part~="open-button"]')!;
    nested.dispatchEvent(new CustomEvent('lr-chunk-open', { detail: { chunkId: 'c1', sourceId: 's1' }, bubbles: true, composed: true }));
    expect(actions.length).to.equal(0);
    inspector.dispatchEvent(new CustomEvent('lr-chunk-open', { detail: { chunkId: 'c1', sourceId: 's1' }, bubbles: true, composed: true }));
    expect(actions).to.deep.equal([{ stageId: 'retrieve', action: 'open', chunkId: 'c1', sourceId: 's1' }]);
  });

  it('forwards per-instance strings to the timeline and the evidence inspector', async () => {
    const el = await expanded(STAGES, 'retrieve', html`<lr-retrieval-trace .stages=${STAGES} .strings=${{ spanWaterfall: 'Chronologie', showMore: 'Afficher plus' }}></lr-retrieval-trace>`);
    const waterfall = el.shadowRoot!.querySelector<LyraSpanWaterfall>('lr-span-waterfall')!;
    const inspector = el.shadowRoot!.querySelector<LyraChunkInspector>('[data-id="retrieve"] lr-chunk-inspector')!;
    expect(waterfall.strings.spanWaterfall).to.equal('Chronologie');
    expect(inspector.strings.showMore).to.equal('Afficher plus');
  });

  it('marks the active evidence row with Highlight under forced colors in both card and plain frames', async () => {
    const { setForcedColors } = await import('../../../../test/wtr-media.js');
    const card = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${STAGES} active-stage-id="rewrite"></lr-retrieval-trace>`);
    const plain = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace frame="plain" .stages=${STAGES} active-stage-id="rewrite"></lr-retrieval-trace>`);
    const cardRow = card.shadowRoot!.querySelector<HTMLElement>('[part="evidence-row"][data-active]')!;
    const plainRow = plain.shadowRoot!.querySelector<HTMLElement>('[part="evidence-row"][data-active]')!;
    expect(getComputedStyle(cardRow).outlineStyle).to.equal('none');
    expect(getComputedStyle(plainRow).outlineStyle).to.equal('solid');
    try {
      await setForcedColors('active');
      const cardStyle = getComputedStyle(cardRow);
      const plainStyle = getComputedStyle(plainRow);
      expect(cardStyle.outlineStyle).to.equal('solid');
      expect(plainStyle.outlineStyle).to.equal('solid');
      expect(plainStyle.outlineColor).to.equal(cardStyle.outlineColor);
    } finally {
      await setForcedColors('none');
    }
  });

  it('discloses stages snapshot truncation with a localized limit notice', async () => {
    expectDevWarning(collectionTruncationWarningKey('lr-retrieval-trace', 'stages'));
    const truncated: RetrievalStage[] = [
      STAGES[0]!,
      {
        id: 'oversized',
        kind: 'embed',
        startMs: 40,
        endMs: 70,
        status: 'success',
        evidence: { metadata: { values: new Array(10_001).fill(0) } },
      },
    ];
    const el = await fixture<LyraRetrievalTrace>(html`<lr-retrieval-trace .stages=${truncated}></lr-retrieval-trace>`);
    const notice = el.shadowRoot!.querySelector<HTMLElement>('[part="limit"]');
    expect(notice?.getAttribute('role')).to.equal('note');
    expect(notice?.textContent).to.equal('Only the first 1 items are shown.');

    el.strings = { treeLimit: 'First {count} stages kept.' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('First 1 stages kept.');

    el.stages = STAGES;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  });

  it('keeps a long unbroken metadata key beside its value', async () => {
    const key = `key_${'k'.repeat(300)}`;
    const stages: RetrievalStage[] = [{ id: 'embed', kind: 'embed', startMs: 0, endMs: 10, status: 'success', evidence: { metadata: { [key]: 'value' } } }];
    const el = await expanded(stages, 'embed', html`<lr-retrieval-trace style="inline-size: 480px" .stages=${stages}></lr-retrieval-trace>`);
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part~="evidence-metadata"]')!;
    const value = el.shadowRoot!.querySelector<HTMLElement>('[part~="evidence-metadata-value"]')!;
    expect(list.scrollWidth).to.be.at.most(list.clientWidth + 1);
    expect(value.getBoundingClientRect().width).to.be.greaterThan(0);
  });

  it('shows evidence text only when it is text', async () => {
    const stages = [
      { id: 'a', kind: 'embed', startMs: 0, endMs: 1, status: 'success', evidence: { text: { value: 'object' } } },
      { id: 'b', kind: 'embed', startMs: 1, endMs: 2, status: 'success', evidence: { text: 'Readable' } },
    ] as unknown as RetrievalStage[];
    const el = await expanded(stages, 'b');
    expect(el.shadowRoot!.querySelectorAll('[part="evidence-row"]').length).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="evidence-text"]')!.textContent).to.equal('Readable');
  });
});
