import { sinkTexts } from '../../../../test/announcements.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from "@open-wc/testing";
import type {
  CitationSelectEventDetail,
  MessagePart,
} from "../../../ai/types.js";
// This integration suite exercises fully registered child APIs. Loading boundaries have their own isolated suite.
import '../../lr-thinking-panel.js';
import '../../lr-tool-call-block.js';
import '../../lr-tool-call-chip.js';
import '../../lr-tool-result-view.js';
import '../../lr-button.js';
import '../../lr-attachment-chip.js';
import '../../lr-citation-badge.js';
import '../../lr-json-viewer.js';
import '../../lr-widget-renderer.js';
import "../../lr-message-parts.js";
import { renderedTemplateWhitespace, inMarkdownCodeBlock } from "../../../../test/rendered-whitespace.js";
import type {
  LyraMessageParts,
  MessagePartsContentMode,
} from "./message-parts.class.js";
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from "../../../internal/announcer.js";
import type { LyraToolCallBlock } from "../../agent-tools/tool-call-block/tool-call-block.class.js";
import type { LyraToolCallChip } from "../../agent-tools/tool-call-chip/tool-call-chip.class.js";
import { adaptAiSdkMessage } from "../../../ai/adapters/ai-sdk.js";
import type { ToolInvocation } from "../../../ai/types.js";


function assertiveSinkTexts(doc: Document = document): string[] {
  return Array.from(
    doc.querySelectorAll<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"] > div`
    ),
    (node) => node.textContent ?? ""
  );
}

const parts: MessagePart[] = [
  { id: "text", type: "text", text: "**Answer**", state: "complete" },
  {
    id: "reasoning",
    type: "reasoning",
    text: "Checking sources",
    state: "streaming",
  },
  {
    id: "call",
    type: "tool-call",
    invocation: {
      id: "call-1",
      name: "search",
      args: { query: "Lyra" },
      status: "running",
    },
  },
  {
    id: "result",
    type: "tool-result",
    invocationId: "call-1",
    name: "search",
    result: { hits: 2 },
    state: "complete",
  },
  {
    id: "citation",
    type: "citation",
    citation: {
      id: "cite-1",
      sourceId: "doc-1",
      label: "[1]",
      quote: "Relevant passage",
    },
  },
  {
    id: "attachment",
    type: "attachment",
    document: { id: "doc-1", name: "report.pdf", mimeType: "application/pdf" },
  },
  { id: "data", type: "data", name: "scores", data: { groundedness: 0.9 } },
  { id: "audio", type: "audio", transcript: "Spoken answer" },
  { id: "error", type: "error", message: "Could not finish", retryable: true },
];

const declaredMessagePartsContentModes: readonly MessagePartsContentMode[] = [
  "plain",
  "markdown",
];

it("renders ordered provider-neutral message parts through existing Lyra primitives", async () => {
  const el = (await fixture(
    html`<lr-message-parts .parts=${parts}></lr-message-parts>`
  )) as LyraMessageParts;
  const rendered = el.shadowRoot!.querySelectorAll('[part~="part"]');
  expect(rendered.length).to.equal(parts.length);
  expect(
    Array.from(rendered).map((node) => node.getAttribute("data-type"))
  ).to.deep.equal(parts.map((part) => part.type));
  expect(el.shadowRoot!.querySelectorAll("lr-markdown").length).to.equal(2);
  expect(el.shadowRoot!.querySelectorAll("lr-thinking-panel").length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll("lr-tool-call-chip").length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll("lr-tool-result-view").length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll("lr-citation-badge").length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll("lr-attachment-chip").length).to.equal(1);
});

it("forwards streaming state to text and reasoning Markdown until each same-id part completes", async () => {
  const streamingParts: MessagePart[] = [
    { id: "answer", type: "text", text: "**Partial", state: "streaming" },
    {
      id: "thought",
      type: "reasoning",
      text: "Still checking",
      state: "streaming",
    },
  ];
  const el = (await fixture(
    html`<lr-message-parts .parts=${streamingParts}></lr-message-parts>`
  )) as LyraMessageParts;
  type MarkdownHost = HTMLElement & {
    streaming: boolean;
    content: string;
    updateComplete: Promise<boolean>;
  };
  let markdown = Array.from(
    el.shadowRoot!.querySelectorAll("lr-markdown")
  ) as MarkdownHost[];
  await Promise.all(markdown.map((item) => item.updateComplete));
  expect(markdown.map((item) => item.streaming)).to.deep.equal([true, true]);

  el.parts = [
    { id: "answer", type: "text", text: "**Complete**", state: "complete" },
    { id: "thought", type: "reasoning", text: "Checked", state: "complete" },
  ];
  await el.updateComplete;
  markdown = Array.from(
    el.shadowRoot!.querySelectorAll("lr-markdown")
  ) as MarkdownHost[];
  await Promise.all(markdown.map((item) => item.updateComplete));
  expect(markdown.map((item) => item.streaming)).to.deep.equal([false, false]);
  expect(markdown.map((item) => item.content)).to.deep.equal([
    "**Complete**",
    "Checked",
  ]);
});

it("forwards citation activation as a typed citation selection", async () => {
  const el = (await fixture(
    html`<lr-message-parts .parts=${[parts[4]!]}></lr-message-parts>`
  )) as LyraMessageParts;
  let rawLeaked = false;
  el.addEventListener("lr-citation-activate", () => {
    rawLeaked = true;
  });
  const selected = oneEvent(el, "lr-citation-select");
  el.shadowRoot!.querySelector("lr-citation-badge")!.dispatchEvent(
    new CustomEvent("lr-citation-activate", {
      bubbles: true,
      composed: true,
      detail: { index: 1 },
    })
  );
  const event = (await selected) as CustomEvent<CitationSelectEventDetail>;
  expect(event.detail.citation.id).to.equal("cite-1");
  expect(rawLeaked).to.be.false;
});

it("computes citation ranks with at most one pass over a large mixed part list", async () => {
  const source: MessagePart[] = Array.from(
    { length: 400 },
    (_, index): MessagePart =>
      index % 2 === 0
        ? { id: `text-${index}`, type: "text", text: `Chunk ${index}` }
        : {
            id: `citation-${index}`,
            type: "citation",
            citation: {
              id: `cite-${index}`,
              sourceId: `source-${index}`,
              label: `Source ${index}`,
            },
          }
  );
  let prefixSlices = 0;
  const observed = new Proxy(source, {
    get(target, property, receiver) {
      if (property === "slice") {
        return (...args: Parameters<MessagePart[]["slice"]>) => {
          prefixSlices++;
          return target.slice(...args);
        };
      }
      return Reflect.get(target, property, receiver);
    },
  });
  const el = (await fixture(
    html`<lr-message-parts .parts=${observed}></lr-message-parts>`
  )) as LyraMessageParts;
  const badges = Array.from(
    el.shadowRoot!.querySelectorAll("lr-citation-badge")
  ) as Array<HTMLElement & { index: number }>;

  expect(prefixSlices).to.be.at.most(1);
  expect(badges.length).to.equal(200);
  expect([
    badges[0]?.index,
    badges[99]?.index,
    badges[199]?.index,
  ]).to.deep.equal([1, 100, 200]);
});

it("renders every part with no ceiling by default, even a very large count", async () => {
  const source: MessagePart[] = Array.from(
    { length: 800 },
    (_, index): MessagePart => ({
      id: `text-${index}`,
      type: "text",
      text: `Chunk ${index}`,
    })
  );
  // Plain content mode: the windowing contract under test is independent of how a text part
  // renders, and 800 composed <lr-markdown> instances made this a multi-second WebKit fixture.
  const el = (await fixture(
    html`<lr-message-parts content-mode="plain" .parts=${source}></lr-message-parts>`
  )) as LyraMessageParts;
  expect(el.maxRenderedParts).to.equal(0);
  const rendered = [...el.shadowRoot!.querySelectorAll('[part~="part"]')];
  expect(rendered.length).to.equal(800);
  expect([rendered[0]?.textContent, rendered[799]?.textContent]).to.deep.equal([
    "Chunk 0",
    "Chunk 799",
  ]);
});

it("windows to the newest N parts once max-rendered-parts opts in, keeping citation ranks stable against the full sequence", async () => {
  const source: MessagePart[] = Array.from(
    { length: 10 },
    (_, index): MessagePart =>
      index % 2 === 0
        ? { id: `text-${index}`, type: "text", text: `Chunk ${index}` }
        : {
            id: `citation-${index}`,
            type: "citation",
            citation: {
              id: `cite-${index}`,
              sourceId: `source-${index}`,
              label: `Source ${index}`,
            },
          }
  );
  const el = (await fixture(
    html`<lr-message-parts
      .parts=${source}
      max-rendered-parts="4"
    ></lr-message-parts>`
  )) as LyraMessageParts;
  expect(el.maxRenderedParts).to.equal(4);
  const rendered = el.shadowRoot!.querySelectorAll('[part~="part"]');
  expect(rendered.length).to.equal(4);
  // Newest 4 of 10 parts (indices 6..9), oldest 6 dropped.
  expect(
    Array.from(rendered, (node) => node.getAttribute("data-type"))
  ).to.deep.equal(["text", "citation", "text", "citation"]);
  const badge = el.shadowRoot!.querySelector(
    "lr-citation-badge"
  ) as HTMLElement & { index: number };
  // Rank 4 in the full 10-part sequence (citations at index 1,3,5,7,9), not renumbered
  // to 1 just because earlier citations were windowed out of view.
  expect(badge.index).to.equal(4);
});

it("treats an explicit 0 the same as the unset default -- renders every part", async () => {
  const source: MessagePart[] = Array.from(
    { length: 12 },
    (_, index): MessagePart => ({
      id: `text-${index}`,
      type: "text",
      text: `Chunk ${index}`,
    })
  );
  const el = (await fixture(
    html`<lr-message-parts
      .parts=${source}
      max-rendered-parts="0"
    ></lr-message-parts>`
  )) as LyraMessageParts;
  expect(el.shadowRoot!.querySelectorAll('[part~="part"]').length).to.equal(12);
});

it("declares and preserves intentional composed child-event passthroughs", async () => {
  const el = (await fixture(
    html`<lr-message-parts .parts=${[parts[1]!]}></lr-message-parts>`
  )) as LyraMessageParts;
  const toggled = oneEvent(el, "lr-toggle");
  el.shadowRoot!.querySelector("lr-thinking-panel")!.dispatchEvent(
    new CustomEvent("lr-toggle", {
      bubbles: true,
      composed: true,
      detail: { expanded: true },
    })
  );
  expect(
    ((await toggled) as CustomEvent<{ expanded: boolean }>).detail
  ).to.deep.equal({ expanded: true });
});

it("passes through the attachment preview request and its cancellation state", async () => {
  const attachmentPart: MessagePart = {
    id: "attachment",
    type: "attachment",
    document: {
      id: "doc-1",
      name: "report.pdf",
      mimeType: "application/pdf",
      uri: "https://example.test/report.pdf",
    },
  };
  const el = (await fixture(
    html`<lr-message-parts .parts=${[attachmentPart]}></lr-message-parts>`
  )) as LyraMessageParts;
  const chip = el.shadowRoot!.querySelector("lr-attachment-chip")!;
  const received = oneEvent(el, "lr-preview-request");
  el.addEventListener("lr-preview-request", (event) => event.preventDefault(), {
    once: true,
  });
  const request = new CustomEvent("lr-preview-request", {
    bubbles: true,
    composed: true,
    cancelable: true,
    detail: {
      attachmentId: "doc-1",
      name: "report.pdf",
      mimeType: "application/pdf",
      src: "https://example.test/report.pdf",
    },
  });

  expect(chip.dispatchEvent(request)).to.be.false;
  expect((await received).detail.attachmentId).to.equal("doc-1");
  expect(request.defaultPrevented).to.be.true;
});

it("supports host rendering overrides without changing the ordered data model", async () => {
  const el = (await fixture(html`<lr-message-parts
    .parts=${parts.slice(0, 2)}
    .renderPart=${(part: MessagePart) =>
      part.type === "reasoning"
        ? html`<strong>Custom reasoning</strong>`
        : undefined}
  ></lr-message-parts>`)) as LyraMessageParts;
  expect(el.shadowRoot!.querySelectorAll("strong").length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll("lr-markdown").length).to.equal(1);
});

it("a renderPart override for an interactive part type fully replaces its built-in affordance, per its documented contract", async () => {
  const el = (await fixture(html`<lr-message-parts
    .parts=${[parts[8]!]}
    .renderPart=${(part: MessagePart) =>
      part.type === "error" ? html`<em>Custom error</em>` : undefined}
  ></lr-message-parts>`)) as LyraMessageParts;
  // The built-in `error` renderer would have produced a retry `lr-button` (part="retry") wired to
  // emit `lr-part-retry`; a defined renderPart return replaces it entirely, so neither exists.
  expect(el.shadowRoot!.querySelectorAll("em").length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll("lr-button").length).to.equal(0);
});

it("omits reasoning parts while without-reasoning is set", async () => {
  const el = (await fixture(
    html`<lr-message-parts
      content-mode="plain"
      without-reasoning
      .parts=${parts.slice(0, 2)}
    ></lr-message-parts>`
  )) as LyraMessageParts;
  expect(el.contentMode).to.equal("plain");
  expect(el.withoutReasoning).to.be.true;
  expect(el.shadowRoot!.querySelectorAll("lr-markdown").length).to.equal(0);
  expect(
    el.shadowRoot!.querySelector('[data-type="text"]')?.textContent
  ).to.contain("Answer");
  expect(el.shadowRoot!.querySelectorAll('[data-type="reasoning"]').length).to.equal(0);
});

it("never asks a custom part renderer about a reasoning part it will not show", async () => {
  const asked: string[] = [];
  const el = (await fixture(
    html`<lr-message-parts
      content-mode="plain"
      without-reasoning
      .parts=${parts.slice(0, 2)}
      .renderPart=${(part: MessagePart) => {
        asked.push(part.type);
        return undefined;
      }}
    ></lr-message-parts>`
  )) as LyraMessageParts;

  expect(asked).to.deep.equal(["text"]);
  el.withoutReasoning = false;
  await el.updateComplete;
  expect(asked).to.include("reasoning");
});

it("canonicalizes unsupported content modes to reflected markdown across direct, attribute, and lifecycle writes", async () => {
  expect(declaredMessagePartsContentModes).to.deep.equal(["plain", "markdown"]);

  const el = (await fixture(html`
    <lr-message-parts
      .parts=${[
        { id: "answer", type: "text", text: "**Markdown remains active**" },
      ]}
    ></lr-message-parts>
  `)) as LyraMessageParts;
  el.setAttribute("content-mode", "unsupported-attribute-mode");
  await el.updateComplete;

  expect(el.contentMode).to.equal("markdown");
  expect(el.getAttribute("content-mode")).to.equal("markdown");
  expect(el.shadowRoot!.querySelectorAll("lr-markdown").length).to.equal(1);

  (el as unknown as { contentMode: unknown }).contentMode =
    "unsupported-direct-mode";
  await el.updateComplete;

  expect(el.contentMode).to.equal("markdown");
  expect(el.getAttribute("content-mode")).to.equal("markdown");
  expect(el.shadowRoot!.querySelectorAll("lr-markdown").length).to.equal(1);

  const lifecycle = document.createElement(
    "lr-message-parts"
  ) as LyraMessageParts;
  try {
    lifecycle.setAttribute("content-mode", "unsupported-preconnect-mode");
    expect(lifecycle.contentMode).to.equal("markdown");
    expect(lifecycle.getAttribute("content-mode")).to.equal("markdown");

    document.body.append(lifecycle);
    await lifecycle.updateComplete;
    expect(lifecycle.contentMode).to.equal("markdown");
    expect(lifecycle.getAttribute("content-mode")).to.equal("markdown");

    lifecycle.remove();
    lifecycle.setAttribute("content-mode", "unsupported-reconnect-mode");
    document.body.append(lifecycle);
    await lifecycle.updateComplete;

    expect(lifecycle.contentMode).to.equal("markdown");
    expect(lifecycle.getAttribute("content-mode")).to.equal("markdown");
  } finally {
    lifecycle.remove();
  }
});

it("uses safe public fallbacks for optional part fields and media sources", async () => {
  const widget = {
    type: "stat",
    props: { label: "Fallback widget", value: "1" },
  };
  const fallbackParts: MessagePart[] = [
    { id: "plain-reasoning", type: "reasoning", text: "Plain reasoning" },
    {
      id: "result",
      type: "tool-result",
      invocationId: "missing-result",
      result: null,
    },
    { id: "citation", type: "citation", citation: { id: "bare-citation" } },
    {
      id: "attachment",
      type: "attachment",
      document: { id: "bare-document", name: "Untyped file" },
    },
    { id: "widget", type: "data", widget },
    { id: "unsafe-audio", type: "audio", src: "javascript:alert(1)" },
    {
      id: "safe-audio",
      type: "audio",
      src: " data:audio/wav;base64,UklGRg== ",
      mimeType: "audio/wav",
    },
  ];
  const el = (await fixture(
    html`<lr-message-parts
      content-mode="plain"
      .parts=${fallbackParts}
    ></lr-message-parts>`
  )) as LyraMessageParts;

  const reasoning = el.shadowRoot!.querySelector(
    "lr-thinking-panel"
  ) as HTMLElement;
  const result = el.shadowRoot!.querySelector(
    "lr-tool-result-view"
  ) as HTMLElement & {
    toolName: string;
    result: unknown;
    status: string;
  };
  const citation = el.shadowRoot!.querySelector(
    "lr-citation-badge"
  ) as HTMLElement & {
    sourceId: string;
    label: string;
  };
  const attachment = el.shadowRoot!.querySelector(
    "lr-attachment-chip"
  ) as HTMLElement & {
    attachmentId: string;
    mimeType: string;
    previewSrc: string;
    withoutPreview: boolean;
    status: string;
  };
  const renderer = el.shadowRoot!.querySelector(
    "lr-widget-renderer"
  ) as HTMLElement & {
    document: { version: string; root: unknown } | null;
    updateComplete: Promise<unknown>;
  };

  expect(reasoning.textContent).to.contain("Plain reasoning");
  expect(reasoning.querySelectorAll("lr-markdown").length).to.equal(0);
  expect([result.toolName, result.result, result.status]).to.deep.equal([
    "",
    null,
    "success",
  ]);
  expect([citation.sourceId, citation.label]).to.deep.equal(["", ""]);
  expect([
    attachment.attachmentId,
    attachment.mimeType,
    attachment.previewSrc,
    attachment.withoutPreview,
    attachment.status,
  ]).to.deep.equal(["bare-document", "", "", true, "success"]);
  expect(renderer.document).to.deep.equal({ version: "2", root: widget });
  await renderer.updateComplete;
  expect(renderer.shadowRoot!.querySelectorAll("lr-stat").length).to.equal(1);

  const audio = el.shadowRoot!.querySelectorAll('audio[part="audio-control"]');
  expect(audio.length).to.equal(1);
  expect(audio[0]!.getAttribute("src")).to.equal("data:audio/wav;base64,UklGRg==");
  expect(audio[0]!.querySelector("source") === null).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="audio-transcript"]').length).to.equal(0);
  expect(audio[0]!.getAttribute("aria-label")).to.equal("Audio");
  expect(audio[0]!.hasAttribute("aria-describedby")).to.equal(false);
});

it("describes a named audio player by its transcript", async () => {
  const el = (await fixture(
    html`<lr-message-parts
      content-mode="plain"
      .parts=${[{ id: "a", type: "audio", src: "data:audio/wav;base64,UklGRg==", transcript: "Spoken answer" }] as MessagePart[]}
    ></lr-message-parts>`
  )) as LyraMessageParts;
  const audio = el.shadowRoot!.querySelector('audio[part="audio-control"]')!;
  const transcript = el.shadowRoot!.querySelector('[part="audio-transcript"]')!;
  expect(audio.getAttribute("aria-label")).to.equal("Audio");
  expect(transcript.id).to.not.equal("");
  expect(audio.getAttribute("aria-describedby")).to.equal(transcript.id);
});

it("renders discriminated tool failures separately from an optional partial result", async () => {
  const errorPart: MessagePart = {
    id: "failed-result",
    type: "tool-result",
    invocationId: "call-failed",
    name: "search",
    error: "Search timed out",
    result: { partialHits: 1 },
  };
  const el = (await fixture(
    html`<lr-message-parts .parts=${[errorPart]}></lr-message-parts>`
  )) as LyraMessageParts;
  const error = el.shadowRoot!.querySelector(
    '[part="tool-result-error"]'
  ) as HTMLElement;
  const result = error.querySelector("lr-tool-result-view") as HTMLElement & {
    result: unknown;
    status: string;
  };
  expect(error.textContent).to.contain("Search timed out");
  expect(result.result).to.deep.equal({ partialHits: 1 });
  expect(
    result.status,
    "message-parts must leave renderer-owned status at its own default"
  ).to.equal("success");
});

it("uses first-wins identity for duplicate part ids", async () => {
  const duplicates: MessagePart[] = [
    { id: "same", type: "text", text: "first" },
    { id: "same", type: "text", text: "second" },
  ];
  const el = (await fixture(
    html`<lr-message-parts
      content-mode="plain"
      .parts=${duplicates}
    ></lr-message-parts>`
  )) as LyraMessageParts;
  const rendered = el.shadowRoot!.querySelectorAll('[part~="part"]');
  expect(rendered.length).to.equal(1);
  expect(rendered[0]!.textContent?.trim()).to.equal("first");
});

it("drops a tool-call part missing its invocation instead of throwing", async () => {
  const el = (await fixture(
    html`<lr-message-parts content-mode="plain"></lr-message-parts>`
  )) as LyraMessageParts;
  el.parts = [
    { id: "a", type: "text", text: "kept" },
    { id: "b", type: "tool-call" } as unknown as MessagePart,
  ];
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.contain("kept");
  expect(el.shadowRoot!.querySelectorAll('[part~="part"]').length).to.equal(1);
});

it("drops a citation part missing its citation instead of throwing", async () => {
  const el = (await fixture(
    html`<lr-message-parts content-mode="plain"></lr-message-parts>`
  )) as LyraMessageParts;
  el.parts = [
    { id: "a", type: "text", text: "kept" },
    { id: "c", type: "citation" } as unknown as MessagePart,
  ];
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.contain("kept");
  expect(el.shadowRoot!.querySelectorAll('[part~="part"]').length).to.equal(1);
});

it("drops an attachment part missing its document instead of throwing", async () => {
  const el = (await fixture(
    html`<lr-message-parts content-mode="plain"></lr-message-parts>`
  )) as LyraMessageParts;
  el.parts = [
    { id: "a", type: "text", text: "kept" },
    { id: "d", type: "attachment" } as unknown as MessagePart,
  ];
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.contain("kept");
  expect(el.shadowRoot!.querySelectorAll('[part~="part"]').length).to.equal(1);
});

it("applies per-instance strings to retry controls", async () => {
  const el = (await fixture(
    html`<lr-message-parts
      .parts=${[parts[8]!]}
      .strings=${{
        messagePartRetry: "Réessayer cette section",
        retry: "Réessayer",
      }}
    ></lr-message-parts>`
  )) as LyraMessageParts;
  const retry = el.shadowRoot!.querySelector("lr-button") as HTMLElement;
  expect(retry.getAttribute("aria-label")).to.equal("Réessayer cette section: Could not finish");
  expect(retry.textContent?.trim()).to.equal("Réessayer");
  const retried = oneEvent(el, "lr-part-retry");
  retry.click();
  expect((await retried).detail.part).to.deep.equal(parts[8]);
});

it("keeps an unbroken error message and retry action inside a narrow row", async () => {
  const el = (await fixture(html`
    <lr-message-parts
      style="display:block; inline-size:160px;"
      .parts=${[
        {
          id: "narrow-error",
          type: "error",
          message: "ThisUnbrokenFailureMessageCannotWrapAtOrdinaryWordBoundaries",
          retryable: true,
        },
      ]}
    ></lr-message-parts>
  `)) as LyraMessageParts;
  await el.updateComplete;
  const error = el.shadowRoot!.querySelector('[part~="error"]') as HTMLElement;
  const message = error.querySelector("span") as HTMLSpanElement;
  const retry = error.querySelector('[part="retry"]') as HTMLElement;
  const errorRect = error.getBoundingClientRect();
  const messageRect = message.getBoundingClientRect();
  const retryRect = retry.getBoundingClientRect();

  expect(error.scrollWidth, "the error row must not overflow horizontally").to.be.at.most(
    Math.ceil(errorRect.width) + 1
  );
  expect(messageRect.right, "the message stays inside the row").to.be.at.most(
    errorRect.right + 1
  );
  expect(retryRect.right, "the retry action stays inside the row").to.be.at.most(
    errorRect.right + 1
  );
  expect(retryRect.width, "the retry action remains operable").to.be.greaterThan(0);
});

it("wraps ordinary and unbroken error text without overflowing, and centers retry targets in their enlarged floors", async () => {
  const el = (await fixture(html`
    <lr-message-parts
      style="display:block; inline-size:160px;"
      .parts=${[
        {
          id: "breakable-error",
          type: "error",
          message:
            "A normal error message keeps ordinary words intact before retry moves rows",
          retryable: true,
        },
        {
          id: "unbroken-error",
          type: "error",
          message:
            "ThisUnbrokenFailureMessageStillBreaksOnlyWhenItsTokenCannotFit",
          retryable: true,
        },
      ]}
    ></lr-message-parts>
  `)) as LyraMessageParts;
  await el.updateComplete;

  const rows = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="error"]'),
  ];
  expect(rows.length).to.equal(2);

  for (const row of rows) {
    const message = row.querySelector("span") as HTMLSpanElement | null;
    const retry = row.querySelector<HTMLElement>('[part="retry"]');
    expect(message === null).to.equal(false);
    expect(retry === null).to.equal(false);
    if (!message || !retry) continue;
    await (retry as HTMLElement & { updateComplete?: Promise<unknown> })
      .updateComplete;

    const target =
      retry.shadowRoot?.querySelector<HTMLElement>('[part~="base"]');
    expect(target === null).to.equal(false);
    if (!target) continue;
    const rowRect = row.getBoundingClientRect();
    const messageRect = message.getBoundingClientRect();
    const retryRect = retry.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();

    expect(getComputedStyle(message).overflowWrap).to.equal("break-word");
    expect(row.scrollWidth).to.be.at.most(Math.ceil(rowRect.width) + 1);
    expect(messageRect.right).to.be.at.most(rowRect.right + 1);
    expect(retryRect.right).to.be.at.most(rowRect.right + 1);
    expect(
      Math.abs(
        targetRect.left +
          targetRect.width / 2 -
          (retryRect.left + retryRect.width / 2)
      )
    ).to.be.at.most(1);
    expect(
      Math.abs(
        targetRect.top +
          targetRect.height / 2 -
          (retryRect.top + retryRect.height / 2)
      )
    ).to.be.at.most(1);
  }

  const breakableMessage = rows[0]?.querySelector(
    "span"
  ) as HTMLSpanElement | null;
  const breakableRetry = rows[0]?.querySelector<HTMLElement>('[part="retry"]');
  expect(breakableMessage === null).to.equal(false);
  expect(breakableRetry === null).to.equal(false);
  if (breakableMessage && breakableRetry) {
    expect(breakableMessage.getBoundingClientRect().height).to.be.greaterThan(
      breakableRetry.getBoundingClientRect().height
    );
  }
});

it("inherits independently rethemeable streaming, transcript, and error state longhands", async () => {
  const wrapper = (await fixture(html`
    <div
      style="
        --lr-message-parts-streaming-color: rgb(1, 2, 3);
        --lr-message-parts-audio-transcript-color: rgb(4, 5, 6);
        --lr-message-parts-error-border-color: rgb(7, 8, 9);
        --lr-message-parts-error-bg: rgb(10, 11, 12);
        --lr-message-parts-error-color: rgb(13, 14, 15);
      "
    >
      <lr-message-parts
        .parts=${[parts[1]!, parts[7]!, parts[8]!]}
      ></lr-message-parts>
    </div>
  `)) as HTMLDivElement;
  const el = wrapper.querySelector("lr-message-parts") as LyraMessageParts;
  const streaming = el.shadowRoot!.querySelector(
    '[part~="part-streaming"]'
  ) as HTMLElement;
  const transcript = el.shadowRoot!.querySelector(
    '[part~="audio-transcript"]'
  ) as HTMLElement;
  const error = el.shadowRoot!.querySelector('[part~="error"]') as HTMLElement;

  expect(getComputedStyle(streaming).color).to.equal("rgb(1, 2, 3)");
  expect(getComputedStyle(transcript).color).to.equal("rgb(4, 5, 6)");
  expect(getComputedStyle(error).borderTopColor).to.equal("rgb(7, 8, 9)");
  expect(getComputedStyle(error).backgroundColor).to.equal("rgb(10, 11, 12)");
  expect(getComputedStyle(error).color).to.equal("rgb(13, 14, 15)");
});

it("ignores the retired error-background token and retains error-bg", async () => {
  const wrapper = (await fixture(html`
    <div style="--lr-message-parts-error-background: rgb(10, 11, 12);">
      <lr-message-parts .parts=${[parts[8]!]}></lr-message-parts>
      <lr-message-parts
        style="--lr-message-parts-error-bg: rgb(1, 2, 3);"
        .parts=${[parts[8]!]}
      ></lr-message-parts>
    </div>
  `)) as HTMLDivElement;
  const [alias, both] = [...wrapper.querySelectorAll("lr-message-parts")] as LyraMessageParts[];
  const errorOf = (el: LyraMessageParts) => el.shadowRoot!.querySelector('[part~="error"]') as HTMLElement;
  expect(getComputedStyle(errorOf(alias!)).backgroundColor).to.not.equal("rgb(10, 11, 12)");
  expect(getComputedStyle(errorOf(both!)).backgroundColor).to.equal("rgb(1, 2, 3)");
});

it("announces only newly added error parts through the shared assertive light-DOM sink", async () => {
  const mountedError: MessagePart = {
    id: "old-error",
    type: "error",
    message: "Earlier failure",
  };
  const freshError: MessagePart = {
    id: "new-error",
    type: "error",
    message: "Fresh failure",
  };
  const el = (await fixture(
    html`<lr-message-parts .parts=${[mountedError]}></lr-message-parts>`
  )) as LyraMessageParts;
  expect(
    assertiveSinkTexts(),
    "historical errors present at mount stay silent"
  ).to.deep.equal([]);
  expect(
    el.shadowRoot!.querySelector('[data-type="error"]')!.hasAttribute("role")
  ).to.be.false;

  el.parts = [mountedError, freshError];
  await el.updateComplete;
  expect(assertiveSinkTexts()).to.deep.equal(["Fresh failure"]);

  el.parts = [mountedError];
  await el.updateComplete;
  el.parts = [mountedError, freshError];
  await el.updateComplete;
  expect(assertiveSinkTexts()).to.deep.equal([
    "Fresh failure",
    "Fresh failure",
  ]);

  el.remove();
  expect(
    document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`)
      .length
  ).to.equal(0);
});

it("treats errors queued while detached as a silent reconnect baseline", async () => {
  const mountedError: MessagePart = {
    id: "old-error",
    type: "error",
    message: "Earlier failure",
  };
  const detachedError: MessagePart = {
    id: "detached-error",
    type: "error",
    message: "Detached failure",
  };
  const connectedError: MessagePart = {
    id: "connected-error",
    type: "error",
    message: "Connected failure",
  };
  const el = (await fixture(
    html`<lr-message-parts .parts=${[mountedError]}></lr-message-parts>`
  )) as LyraMessageParts;
  const parent = el.parentNode!;

  el.remove();
  el.parts = [mountedError, detachedError];
  parent.appendChild(el);
  await el.updateComplete;
  expect(
    assertiveSinkTexts(),
    "detached errors are resting content on reconnect"
  ).to.deep.equal([]);

  el.parts = [mountedError, detachedError, connectedError];
  await el.updateComplete;
  expect(
    assertiveSinkTexts(),
    "the next connected error still announces"
  ).to.deep.equal(["Connected failure"]);
});

it("localizes an added error part that has no caller-supplied message", async () => {
  const el = (await fixture(html`
    <lr-message-parts
      .strings=${{ messagePartError: "Échec de la section" }}
    ></lr-message-parts>
  `)) as LyraMessageParts;
  el.parts = [{ id: "new-error", type: "error", message: "" }];
  await el.updateComplete;
  expect(assertiveSinkTexts()).to.deep.equal(["Échec de la section"]);
});

it("is accessible with populated mixed content", async () => {
  const el = await fixture(
    html`<lr-message-parts .parts=${parts}></lr-message-parts>`
  );
  expect(el.shadowRoot!.querySelectorAll('[part~="part"]').length).to.equal(parts.length);
  await expect(el).to.be.accessible();
});

it("applies per-instance localized strings", async () => {
  const el = (await fixture(html`<lr-message-parts
    .strings=${{ messagePartsLabel: "Localized message content" }}
  ></lr-message-parts>`)) as LyraMessageParts;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
  ).to.equal("Localized message content");
});

it("preserves an explicitly empty aria-label override by presence", async () => {
  const el = (await fixture(
    html`<lr-message-parts aria-label=""></lr-message-parts>`
  )) as LyraMessageParts;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute("aria-label")
  ).to.equal("");
});

it('uses native aria-label and restores its localized name when the host label is removed', async () => {
  const el = (await fixture(html`
    <lr-message-parts aria-label="Native message name"
      .parts=${[{ id: 'text', type: 'text', text: 'Ready' }]}></lr-message-parts>
  `)) as LyraMessageParts;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Native message name');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Message content');
});

it("uses one nonempty first-wins part projection for rendering and error announcements", async () => {
  const el = (await fixture(
    html`<lr-message-parts .parts=${[{ id: "baseline", type: "text", text: "ready" }]}></lr-message-parts>`
  )) as LyraMessageParts;

  el.parts = [
    { id: "", type: "error", message: "Empty failure" },
    { id: "duplicate", type: "error", message: "First failure" },
    { id: "duplicate", type: "error", message: "Later failure" },
    { id: "   ", type: "text", text: "Whitespace" },
  ];
  await el.updateComplete;

  const rendered = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="part"]')];
  expect(rendered.length).to.equal(1);
  expect(rendered[0]!.textContent).to.contain("First failure");
  expect(assertiveSinkTexts()).to.deep.equal(["First failure"]);
});

describe('tool-display', () => {
  const call = (id: string, invocation: Partial<ToolInvocation> = {}, state?: 'streaming' | 'complete'): MessagePart => ({
    id,
    type: 'tool-call',
    ...(state ? { state } : {}),
    invocation: { id: 'call-1', name: 'search', args: { query: 'Lyra' }, status: 'running', ...invocation },
  });
  const result = (id: string, extra: Record<string, unknown> = {}): MessagePart =>
    ({ id, type: 'tool-result', invocationId: 'call-1', name: 'search', result: { hits: 2 }, state: 'complete', ...extra }) as MessagePart;
  const blocks = (el: LyraMessageParts): LyraToolCallBlock[] =>
    [...el.shadowRoot!.querySelectorAll<LyraToolCallBlock>('lr-tool-call-block')];
  const wrappers = (el: LyraMessageParts, name: string): HTMLElement[] =>
    [...el.shadowRoot!.querySelectorAll<HTMLElement>(`[part~="${name}"]`)];

  it('keeps the chip display by default, reflecting it, with identical references and one renderPart call per part', async () => {
    const calls: Array<[string, number]> = [];
    const source = [call('call'), result('result'), { id: 'text', type: 'text', text: 'Hi' } as MessagePart];
    const el = (await fixture(html`<lr-message-parts
      content-mode="plain"
      .parts=${source}
      .renderPart=${(part: MessagePart, index: number) => {
        calls.push([part.id, index]);
        return undefined;
      }}
    ></lr-message-parts>`)) as LyraMessageParts;
    expect(el.toolDisplay).to.equal('chip');
    expect(el.getAttribute('tool-display')).to.equal('chip');
    expect(el.shadowRoot!.querySelectorAll('lr-tool-call-chip').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('lr-tool-result-view').length).to.equal(1);
    expect(blocks(el).length).to.equal(0);
    const view = el.shadowRoot!.querySelector('lr-tool-result-view') as HTMLElement & { result: unknown };
    const owned = el.parts[1] as { result: unknown };
    expect(view.result === owned.result).to.equal(true);
    expect(calls).to.deep.equal([['call', 0], ['result', 1], ['text', 2]]);
  });

  it('folds a paired result into one block at the call position', async () => {
    const el = (await fixture(html`<lr-message-parts
      tool-display="block"
      .parts=${[call('call'), result('result')]}
    ></lr-message-parts>`)) as LyraMessageParts;
    const [block] = blocks(el);
    expect(blocks(el).length).to.equal(1);
    expect(block!.name).to.equal('search');
    expect(block!.callId).to.equal('call-1');
    expect(block!.args).to.deep.equal({ query: 'Lyra' });
    expect(block!.result).to.deep.equal({ hits: 2 });
    expect(block!.status).to.equal('success');
    expect(wrappers(el, 'tool-result').length).to.equal(0);
    expect(wrappers(el, 'tool-call').length).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('lr-tool-call-chip').length).to.equal(0);
  });

  it('keeps the same block instance and its user-expanded state when the result arrives', async () => {
    const el = (await fixture(html`<lr-message-parts
      tool-display="block"
      .parts=${[call('call')]}
    ></lr-message-parts>`)) as LyraMessageParts;
    const first = blocks(el)[0]!;
    expect(first.status).to.equal('running');
    first.shadowRoot!.querySelector<HTMLButtonElement>('[part="header"]')!.click();
    await first.updateComplete;
    el.parts = [call('call'), result('result')];
    await el.updateComplete;
    const second = blocks(el)[0]!;
    expect(second === first).to.equal(true);
    expect(second.status).to.equal('success');
    expect(second.expanded).to.equal(true);
  });

  it('resolves the block status from the call and its paired result', async () => {
    const cases: Array<[MessagePart[], string]> = [
      [[call('c', { status: 'denied' }), result('r')], 'denied'],
      [[call('c', { status: 'incomplete' })], 'incomplete'],
      [[call('c', { status: 'incomplete' }), result('r', { state: 'streaming' })], 'incomplete'],
      [[call('c', { status: 'incomplete' }), result('r', { error: 'aborted', result: undefined })], 'incomplete'],
      [[call('c', { status: 'error' })], 'error'],
      [[call('c'), result('r', { error: 'boom', result: undefined })], 'error'],
      [[call('c'), result('r', { state: 'streaming' })], 'running'],
      [[call('c', { status: 'pending' }), result('r')], 'success'],
      [[call('c', { status: 'pending' })], 'pending'],
      [[call('c', { status: 'bogus' as ToolInvocation['status'] })], 'pending'],
    ];
    for (const [source, expected] of cases) {
      const el = (await fixture(html`<lr-message-parts tool-display="block" .parts=${source}></lr-message-parts>`)) as LyraMessageParts;
      expect(blocks(el)[0]!.status, JSON.stringify(source.map((part) => part.id))).to.equal(expected);
    }
  });

  it('forwards an invocation display name to the block and the chip, keeping the raw name', async () => {
    const translated = call('c', { name: 'read_file', displayName: 'Lecture d’un fichier', status: 'incomplete' });
    const block = (await fixture(html`<lr-message-parts tool-display="block"
      .parts=${[translated]}></lr-message-parts>`)) as LyraMessageParts;
    const [rendered] = blocks(block);
    await rendered!.updateComplete;
    expect(rendered!.name).to.equal('read_file');
    expect(rendered!.displayName).to.equal('Lecture d’un fichier');
    expect(rendered!.status).to.equal('incomplete');
    expect(rendered!.shadowRoot!.querySelector('[part="header"]')!.textContent).to.contain('Lecture d’un fichier');

    const chip = (await fixture(html`<lr-message-parts .parts=${[translated]}></lr-message-parts>`)) as LyraMessageParts;
    const renderedChip = chip.shadowRoot!.querySelector<LyraToolCallChip>('lr-tool-call-chip')!;
    await renderedChip.updateComplete;
    expect(renderedChip.name).to.equal('read_file');
    expect(renderedChip.displayName).to.equal('Lecture d’un fichier');
    expect(renderedChip.status).to.equal('incomplete');
    expect(renderedChip.shadowRoot!.querySelector('[part="name"]')!.textContent).to.equal('Lecture d’un fichier');

    const plain = (await fixture(html`<lr-message-parts tool-display="block"
      .parts=${[call('c')]}></lr-message-parts>`)) as LyraMessageParts;
    expect(blocks(plain)[0]!.displayName).to.equal(undefined);
  });

  it('renders unpaired, duplicate and windowed-out results on their own, and folds a result that precedes its call', async () => {
    const unpaired = (await fixture(html`<lr-message-parts tool-display="block"
      .parts=${[result('orphan', { invocationId: 'nobody' })]}></lr-message-parts>`)) as LyraMessageParts;
    expect(wrappers(unpaired, 'tool-result').length).to.equal(1);

    const early = (await fixture(html`<lr-message-parts tool-display="block"
      .parts=${[result('r'), call('c')]}></lr-message-parts>`)) as LyraMessageParts;
    expect(wrappers(early, 'tool-result').length).to.equal(0);
    expect(blocks(early)[0]!.status).to.equal('success');

    const duplicate = (await fixture(html`<lr-message-parts tool-display="block"
      .parts=${[call('c'), result('r1'), result('r2', { result: { hits: 9 } })]}></lr-message-parts>`)) as LyraMessageParts;
    expect(wrappers(duplicate, 'tool-result').length).to.equal(1);
    expect(blocks(duplicate)[0]!.result).to.deep.equal({ hits: 2 });

    const citation = (id: string): MessagePart => ({ id, type: 'citation', citation: { id, label: id } });
    const windowed = (await fixture(html`<lr-message-parts tool-display="block" max-rendered-parts="2"
      .parts=${[citation('cite-a'), call('c'), result('r'), citation('cite-b')]}></lr-message-parts>`)) as LyraMessageParts;
    expect(blocks(windowed).length).to.equal(0);
    expect(wrappers(windowed, 'tool-result').length).to.equal(1);
    const badge = windowed.shadowRoot!.querySelector('lr-citation-badge') as HTMLElement & { index: number };
    expect(badge.index).to.equal(2);
  });

  it('never folds across a custom render', async () => {
    const customCall = (await fixture(html`<lr-message-parts tool-display="block"
      .parts=${[call('c'), result('r')]}
      .renderPart=${(part: MessagePart) => (part.type === 'tool-call' ? html`<em>custom call</em>` : undefined)}
    ></lr-message-parts>`)) as LyraMessageParts;
    expect(blocks(customCall).length).to.equal(0);
    expect(customCall.shadowRoot!.querySelectorAll('em').length).to.equal(1);
    expect(wrappers(customCall, 'tool-result').length).to.equal(1);

    const customResult = (await fixture(html`<lr-message-parts tool-display="block"
      .parts=${[call('c', { result: { own: true } }), result('r')]}
      .renderPart=${(part: MessagePart) => (part.type === 'tool-result' ? html`<em>custom result</em>` : undefined)}
    ></lr-message-parts>`)) as LyraMessageParts;
    expect(blocks(customResult)[0]!.result).to.deep.equal({ own: true });
    expect(customResult.shadowRoot!.querySelectorAll('em').length).to.equal(1);
  });

  it('normalizes an unsupported tool display to reflected chip', async () => {
    const el = (await fixture(html`<lr-message-parts tool-display="bogus"></lr-message-parts>`)) as LyraMessageParts;
    expect(el.toolDisplay).to.equal('chip');
    expect(el.getAttribute('tool-display')).to.equal('chip');
    el.toolDisplay = 'block';
    await el.updateComplete;
    el.toolDisplay = 'nope' as LyraMessageParts['toolDisplay'];
    await el.updateComplete;
    expect(el.toolDisplay).to.equal('chip');
    expect(el.getAttribute('tool-display')).to.equal('chip');
  });

  it('passes a block toggle through and never emits a chip selection in block display', async () => {
    const el = (await fixture(html`<lr-message-parts tool-display="block" .parts=${[call('c')]}></lr-message-parts>`)) as LyraMessageParts;
    let chipSelects = 0;
    el.addEventListener('lr-tool-call-chip-select', () => chipSelects++);
    const toggled = oneEvent(el, 'lr-toggle');
    blocks(el)[0]!.shadowRoot!.querySelector<HTMLButtonElement>('[part="header"]')!.click();
    expect(((await toggled) as CustomEvent).detail).to.deep.equal({ expanded: true, callId: 'call-1', invocationId: 'call-1' });
    expect(chipSelects).to.equal(0);
  });

  it('forwards the block parts under the tool-block prefix', async () => {
    const style = document.createElement('style');
    style.textContent = `
      lr-message-parts.forwarding::part(tool-block-header) { outline: 3px solid rgb(1, 2, 3); }
      lr-message-parts.forwarding::part(tool-block-args) { outline: 4px solid rgb(4, 5, 6); }
    `;
    document.head.append(style);
    try {
      const el = (await fixture(html`<lr-message-parts class="forwarding" tool-display="block"
        .parts=${[call('c')]}></lr-message-parts>`)) as LyraMessageParts;
      const block = blocks(el)[0]!;
      expect(getComputedStyle(block.shadowRoot!.querySelector('[part="header"]')!).outlineWidth).to.equal('3px');
      block.expanded = true;
      await block.updateComplete;
      expect(getComputedStyle(block.shadowRoot!.querySelector('[part="args"]')!).outlineWidth).to.equal('4px');
    } finally {
      style.remove();
    }
  });

  it('stretches the tool-call wrapper to the message width in block display', async () => {
    const el = (await fixture(html`<lr-message-parts style="inline-size: 30rem" tool-display="block"
      .parts=${[call('c')]}></lr-message-parts>`)) as LyraMessageParts;
    const wrapper = wrappers(el, 'tool-call')[0]!;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(wrapper.getBoundingClientRect().width).to.be.closeTo(base.getBoundingClientRect().width, 1);
  });

  it('is accessible with populated blocks, one expanded, and does not announce tool errors', async () => {
    const before = assertiveSinkTexts().length;
    const el = (await fixture(html`<lr-message-parts tool-display="block" .parts=${[
      call('c'),
      result('r', { error: 'failed', result: undefined }),
      call('c2', { id: 'call-2', name: 'fetch' }),
    ]}></lr-message-parts>`)) as LyraMessageParts;
    const block = blocks(el)[0]!;
    block.expanded = true;
    await block.updateComplete;
    await expect(el).to.be.accessible();
    el.parts = [...el.parts, call('c3', { id: 'call-3', status: 'error', error: 'late failure' })];
    await el.updateComplete;
    expect(assertiveSinkTexts().length).to.equal(before);
  });

  it('carries duration and redaction from the invocation into the block', async () => {
    const el = (await fixture(html`<lr-message-parts tool-display="block" .parts=${[
      call('timed', { startedAt: 1000, endedAt: 2500, redactedFields: ['args.apiKey'], args: { apiKey: 'secret', q: 'x' } }),
      call('untimed', { id: 'call-2', startedAt: 1000 }),
    ]}></lr-message-parts>`)) as LyraMessageParts;
    const [timed, untimed] = blocks(el) as [LyraToolCallBlock, LyraToolCallBlock];
    expect(timed.durationMs).to.equal(1500);
    expect(timed.shadowRoot!.querySelector('[part="duration"]')!.textContent!.trim()).to.equal('1.5s');
    expect(untimed.shadowRoot!.querySelector('[part="duration"]') === null).to.equal(true);
    timed.expanded = true;
    await timed.updateComplete;
    const viewer = timed.shadowRoot!.querySelector('lr-json-viewer') as HTMLElement & { data: Record<string, unknown> };
    expect(viewer.data['apiKey']).to.equal('Value hidden');
  });

  it('omits the duration when the call timestamps do not form a finite span', async () => {
    const el = (await fixture(html`<lr-message-parts tool-display="block" .parts=${[
      call('reversed-nan', { startedAt: Number.NaN, endedAt: 2500 }),
      call('infinite', { id: 'call-2', startedAt: 1000, endedAt: Number.POSITIVE_INFINITY }),
    ]}></lr-message-parts>`)) as LyraMessageParts;
    const [nan, infinite] = blocks(el) as [LyraToolCallBlock, LyraToolCallBlock];

    expect([nan.durationMs, infinite.durationMs]).to.deep.equal([undefined, undefined]);
    expect(nan.shadowRoot!.querySelector('[part="duration"]') === null).to.equal(true);
    expect(infinite.shadowRoot!.querySelector('[part="duration"]') === null).to.equal(true);
  });

  it('masks a later block for the same invocation with the paths its first call promised', async () => {
    const first = call('first', { redactedFields: ['error', 'args.apiKey'], status: 'error', error: 'token=abc' });
    const second = call('second', { status: 'error', error: 'token=abc', args: { apiKey: 'secret' } });
    const el = (await fixture(html`<lr-message-parts
      tool-display="block"
      .parts=${[first, second]}
      .renderPart=${(part: MessagePart) => (part.id === 'first' ? html`<em>host call</em>` : undefined)}
    ></lr-message-parts>`)) as LyraMessageParts;
    const block = blocks(el)[0]!;
    block.expanded = true;
    await block.updateComplete;
    expect(block.shadowRoot!.querySelector('[part="error"] p')!.textContent!.trim()).to.equal('Value hidden');
    const viewer = block.shadowRoot!.querySelector('lr-json-viewer') as HTMLElement & { data: Record<string, unknown> };
    expect(viewer.data['apiKey']).to.equal('Value hidden');

    const overLimit = (await fixture(html`<lr-message-parts tool-display="block" .parts=${[
      call('c', {
        redactedFields: new Array<string>(101).fill('args.unrelated'),
        status: 'error',
        error: 'token=abc',
      }),
    ]}></lr-message-parts>`)) as LyraMessageParts;
    const failClosed = blocks(overLimit)[0]!;
    failClosed.expanded = true;
    await failClosed.updateComplete;
    expect(failClosed.shadowRoot!.querySelector('[part="error"] p')!.textContent!.trim()).to.equal('Value hidden');
  });

  it('masks redacted fields in the chip display too, except in custom renders', async () => {
    const masked = call('c', { redactedFields: ['result.token', 'error'], error: 'token=abc', status: 'error' });
    const el = (await fixture(html`<lr-message-parts .parts=${[
      masked,
      result('r', { result: { token: 't', keep: 1 } }),
    ]}></lr-message-parts>`)) as LyraMessageParts;
    const view = el.shadowRoot!.querySelector('lr-tool-result-view') as HTMLElement & { result: Record<string, unknown> };
    expect(view.result['token']).to.equal('Value hidden');
    expect(view.result['keep']).to.equal(1);
    const chip = el.shadowRoot!.querySelector('lr-tool-call-chip') as HTMLElement & { summary: string };
    expect(chip.summary).to.equal('Value hidden');

    const citation: MessagePart = { id: 'cite', type: 'citation', citation: { id: 'cite', label: 'c' } };
    const windowed = (await fixture(html`<lr-message-parts max-rendered-parts="2" .parts=${[
      masked,
      result('r', { result: { token: 't' } }),
      citation,
    ]}></lr-message-parts>`)) as LyraMessageParts;
    const windowedView = windowed.shadowRoot!.querySelector('lr-tool-result-view') as HTMLElement & { result: Record<string, unknown> };
    expect(windowedView.result['token']).to.equal('Value hidden');

    let seen: unknown;
    await fixture(html`<lr-message-parts
      .parts=${[masked, result('r', { result: { token: 't' } })]}
      .renderPart=${(part: MessagePart) => {
        if (part.type !== 'tool-result') return undefined;
        seen = (part as { result: unknown }).result;
        return html`<em>custom</em>`;
      }}
    ></lr-message-parts>`);
    expect((seen as Record<string, unknown>)['token']).to.equal('t');
  });

  it('renders an AI SDK denial end to end as a denied block', async () => {
    const message = adaptAiSdkMessage({
      id: 'm',
      role: 'assistant',
      parts: [{ type: 'tool-search', toolCallId: 'd', state: 'output-denied', input: { q: 'x' } }],
    });
    const el = (await fixture(html`<lr-message-parts tool-display="block" .parts=${message!.parts ?? []}></lr-message-parts>`)) as LyraMessageParts;
    const block = blocks(el)[0]!;
    expect(block.status).to.equal('denied');
    expect(block.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Use of search denied');
    expect(getComputedStyle(block.shadowRoot!.querySelector('[part="icon"] svg')!).animationName).to.equal('none');
    expect(wrappers(el, 'tool-call')[0]!.dataset['state']).to.equal('complete');
  });

  it('delivers an expanded block render error to the host with the call id', async () => {
    const name = `unregistered_${Date.now().toString(36)}`;
    const el = (await fixture(html`<lr-message-parts tool-display="block" .parts=${[
      call('c', { name }),
      result('r', { name }),
    ]}></lr-message-parts>`)) as LyraMessageParts;
    const details: Array<Record<string, unknown>> = [];
    el.addEventListener('lr-render-error', (event) => details.push((event as CustomEvent).detail));
    const block = blocks(el)[0]!;
    block.expanded = true;
    await block.updateComplete;
    await waitUntil(() => details.length > 0, 'block render error reaches the host');
    expect(details[0]!['callId']).to.equal('call-1');
    expect(details[0]!['toolName']).to.equal(name);
  });
});

describe("lr-message-parts rendered whitespace, code direction and code headers", () => {
  type Parts = HTMLElement & { parts: readonly MessagePart[]; updateComplete: Promise<boolean> };
  const markdownIn = (el: Parts): Array<HTMLElement & { content: string; shadowRoot: ShadowRoot }> =>
    [...el.shadowRoot!.querySelectorAll("lr-markdown")] as Array<HTMLElement & { content: string; shadowRoot: ShadowRoot }>;
  const contentText = (markdown: HTMLElement): string =>
    markdown.shadowRoot!.querySelector('[part="content"]')?.textContent ?? "";
  const whitespace = (el: Parts): string[] => renderedTemplateWhitespace(el.shadowRoot!, { allow: inMarkdownCodeBlock });

  it("renders a streaming text part's growing plain text exactly", async () => {
    const el = await fixture<Parts>(html`<lr-message-parts></lr-message-parts>`);
    let text = "";
    for (const chunk of ["Hello", " there,", "\n```js\nconst a = 1;\n", "```\ndone"]) {
      text += chunk;
      el.parts = [{ id: "answer", type: "text", state: "streaming", text }];
      await el.updateComplete;
      const [markdown] = markdownIn(el);
      await waitUntil(() => contentText(markdown!) === text, `streamed text never rendered: ${JSON.stringify(text)}`);
      expect(whitespace(el)).to.deep.equal([]);
    }
  });

  it("renders a streaming reasoning part inside the thinking panel exactly", async () => {
    const el = await fixture<Parts>(html`<lr-message-parts></lr-message-parts>`);
    let text = "";
    for (const chunk of ["Checking", " the sources", "\nthen `--flag`", " again"]) {
      text += chunk;
      el.parts = [{ id: "thought", type: "reasoning", state: "streaming", collapsed: false, text }];
      await el.updateComplete;
      const markdown = el.shadowRoot!.querySelector("lr-thinking-panel")?.querySelector("lr-markdown")
        ?? markdownIn(el)[0];
      await waitUntil(() => contentText(markdown!) === text, `streamed reasoning never rendered: ${JSON.stringify(text)}`);
      expect(whitespace(el)).to.deep.equal([]);
    }
  });

  it("parses a completed part and drops the streaming part token", async () => {
    const el = await fixture<Parts>(html`<lr-message-parts></lr-message-parts>`);
    el.parts = [{ id: "answer", type: "text", state: "streaming", text: "**Bold** answer" }];
    await el.updateComplete;
    el.parts = [{ id: "answer", type: "text", state: "complete", text: "**Bold** answer" }];
    await el.updateComplete;
    const [markdown] = markdownIn(el);
    await waitUntil(() => Boolean(markdown!.shadowRoot!.querySelector("strong")), "completed part never parsed");
    expect(whitespace(el)).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part~="part-streaming"]').length).to.equal(0);
  });

  it("adds no template whitespace inside a consumer pre-wrap container", async () => {
    const cases: Array<[string, MessagePart]> = [
      ["markdown", { id: "t", type: "text", state: "streaming", text: "Streaming reply" }],
      ["plain", { id: "t", type: "text", text: "Hello" }],
    ];
    for (const [mode, part] of cases) {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <div style="white-space: pre-wrap"><lr-message-parts content-mode=${mode} .parts=${[part]}></lr-message-parts></div>
        <div><lr-message-parts content-mode=${mode} .parts=${[part]}></lr-message-parts></div>
      </div>`);
      const [preserved, normal] = [...wrapper.querySelectorAll("lr-message-parts")] as Parts[];
      await preserved!.updateComplete;
      await normal!.updateComplete;
      if (mode === "markdown") await waitUntil(() => contentText(markdownIn(preserved!)[0]!) === "Streaming reply");
      expect(whitespace(preserved!), mode).to.deep.equal([]);
      expect(Math.abs(preserved!.getBoundingClientRect().height - normal!.getBoundingClientRect().height), mode).to.be.at.most(1);
      if (mode === "plain") await expect(preserved!).to.be.accessible();
    }
    const lines = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap">
      <lr-message-parts content-mode="plain" .parts=${[{ id: "t", type: "text", text: "a" }]}></lr-message-parts><lr-message-parts content-mode="plain" .parts=${[{ id: "t", type: "text", text: "a\nb" }]}></lr-message-parts>
    </div>`);
    const [one, two] = [...lines.querySelectorAll("lr-message-parts")] as Parts[];
    await one!.updateComplete;
    await two!.updateComplete;
    const height = (el: Parts): number => el.shadowRoot!.querySelector<HTMLElement>('[part~="part"]')!.getBoundingClientRect().height;
    expect(Math.abs(height(two!) - 2 * height(one!))).to.be.at.most(1);
  });

  it("keeps built-in text and reasoning code left-to-right under RTL", async () => {
    const host = await fixture<HTMLElement>(html`<div dir="rtl"></div>`);
    const el = document.createElement("lr-message-parts") as Parts;
    el.parts = [
      { id: "thought", type: "reasoning", collapsed: false, text: "فحص `--flag`" },
      { id: "answer", type: "text", state: "streaming", text: "نص\n```js\nconst a = 1;\n" },
    ];
    host.append(el);
    await el.updateComplete;
    const markdown = markdownIn(el);
    await waitUntil(() => markdown.every((node) => Boolean(node.shadowRoot?.querySelector('[part="inline-code"], .fallback-code'))));
    const code = markdown.map((node) => node.shadowRoot!.querySelector<HTMLElement>('[part="inline-code"], .fallback-code')!);
    expect(code.map((node) => getComputedStyle(node).direction)).to.deep.equal(["ltr", "ltr"]);
    el.parts = [el.parts[0]!, { id: "answer", type: "text", state: "complete", text: "نص\n```js\nconst a = 1;\n```" }];
    await el.updateComplete;
    await waitUntil(() => Boolean(markdownIn(el)[1]?.shadowRoot?.querySelector('pre[part~="code-block"]')));
    expect(getComputedStyle(markdownIn(el)[1]!.shadowRoot!.querySelector('pre[part~="code-block"]')!).direction).to.equal("ltr");
    await expect(el).to.be.accessible();
  });

  it("forwards code-block headers to text and reasoning parts and passes lr-copy through", async () => {
    const plain = await fixture<Parts>(html`<lr-message-parts .parts=${[{ id: "a", type: "text", text: "```js\nx\n```" }]}></lr-message-parts>`);
    await waitUntil(() => Boolean(markdownIn(plain)[0]?.shadowRoot?.querySelector('pre[part~="code-block"]')));
    expect(markdownIn(plain)[0]!.shadowRoot!.querySelectorAll('[part~="code-block-frame"]').length).to.equal(0);

    const el = await fixture<Parts>(html`<lr-message-parts code-block-header .parts=${[
      { id: "r", type: "reasoning", collapsed: false, text: "```ts\nreasoned();\n```" },
      { id: "a", type: "text", text: "```js\nanswer();\n```" },
    ]}></lr-message-parts>`);
    await waitUntil(() => markdownIn(el).length === 2 && markdownIn(el).every((node) => Boolean(node.shadowRoot?.querySelector('[part="code-block-copy"]'))), "headers never rendered");
    const original = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => undefined } });
    try {
      const copied = oneEvent(el, "lr-copy");
      markdownIn(el)[1]!.shadowRoot!.querySelector<HTMLButtonElement>('[part="code-block-copy"]')!.click();
      const event = (await copied) as CustomEvent<{ ok: boolean; text: string }>;
      expect(event.detail.text).to.equal("answer();");
    } finally {
      if (original) Object.defineProperty(navigator, "clipboard", original);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });
});

it('forwards the untrusted-content Markdown switches to built-in text and reasoning parts', async () => {
  const text = '![pixel](https://example.com/p.png) [site](https://example.com) [mail](mailto:a@example.com)';
  const el = await fixture<LyraMessageParts>(html`<lr-message-parts without-images link-schemes="https"
    link-target="" max-height="10rem" html-mode="escape" .parts=${[
      { id: 'r', type: 'reasoning', collapsed: false, text },
      { id: 'a', type: 'text', text },
    ]}></lr-message-parts>`);
  const docs = () => [...el.shadowRoot!.querySelectorAll('lr-markdown')].map((node) => node.shadowRoot);
  await waitUntil(() => docs().length === 2 && docs().every((root) => Boolean(root?.querySelector('a'))),
    'markdown never rendered');
  const summary = docs().map((root) => [
    root!.querySelectorAll('img').length,
    [...root!.querySelectorAll('a')].map((a) => `${a.getAttribute('href')}|${a.getAttribute('target')}`).join(),
    root!.textContent!.includes('mail'),
  ]);
  expect(summary).to.deep.equal([[0, 'https://example.com|null', true], [0, 'https://example.com|null', true]]);
  const inner = [...el.shadowRoot!.querySelectorAll('lr-markdown')] as (HTMLElement & { htmlMode: string; maxHeight: string })[];
  expect(inner.map((node) => `${node.htmlMode}|${node.maxHeight}`)).to.deep.equal(['escape|10rem', 'escape|10rem']);
});

describe('lr-message-parts canonical code-block-header spelling', () => {
  type Parts = LyraMessageParts & { shadowRoot: ShadowRoot };
  type InnerMarkdown = HTMLElement & { codeBlockHeader: boolean };
  const fencedParts: MessagePart[] = [
    { id: 'r', type: 'reasoning', collapsed: false, text: '```ts\nreasoned();\n```' },
    { id: 'a', type: 'text', text: '```js\nanswer();\n```' },
  ];
  const markdownIn = (el: Parts): InnerMarkdown[] =>
    [...el.shadowRoot.querySelectorAll('lr-markdown')] as InnerMarkdown[];
  const headerCounts = (el: Parts): number[] =>
    markdownIn(el).map((node) => node.shadowRoot?.querySelectorAll('[part="code-block-header"]').length ?? 0);

  it('renders a header on every fenced block with code-block-header', async () => {
    const el = await fixture<Parts>(
      html`<lr-message-parts code-block-header .parts=${fencedParts}></lr-message-parts>`
    );
    await waitUntil(() => headerCounts(el).join() === '1,1', 'headers never rendered', { timeout: 5000 });
    expect(headerCounts(el)).to.deep.equal([1, 1]);
  });

});

it('preserves interrupted content and emits a controlled owned resume request', async () => {
  const part: MessagePart = { id: 'partial', type: 'text', text: 'Partial answer', state: 'interrupted', interruption: { resumable: true, reason: 'Connection lost' } };
  const el = await fixture<LyraMessageParts>(html`<lr-message-parts content-mode="plain" .parts=${[part]}></lr-message-parts>`);
  expect(el.shadowRoot!.textContent).to.include('Partial answer');
  expect(el.shadowRoot!.textContent).to.include('Stream interrupted');
  expect(el.shadowRoot!.textContent).to.include('Connection lost');
  expect(el.shadowRoot!.querySelectorAll('[part~="part-interrupted"]').length).to.equal(1);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="resume"]')!;
  expect(Boolean(button)).to.equal(true);
  const requested = oneEvent(el, 'lr-part-resume');
  await focusByKeyboard(button);
  await sendKeys({ press: 'Enter' });
  const event = await requested;
  expect(event.bubbles && event.composed).to.equal(true);
  expect(event.detail.part).to.deep.equal(part);
  expect(event.detail.part === part).to.equal(false);
  expect(el.parts[0]?.state).to.equal('interrupted');
  await expect(el).to.be.accessible();
  let calls = 0;
  el.addEventListener('lr-part-resume', () => calls++);
  el.disabled = true;
  button.click();
  expect(calls).to.equal(0);
  el.parts = [];
  await el.updateComplete;
  button.click();
  expect(calls).to.equal(0);
});

it('renders no resume by default or for non-resumable parts and honors strings overrides', async () => {
  const el = await fixture<LyraMessageParts>(html`<lr-message-parts content-mode="plain" .parts=${[{ id: 'text', type: 'text', text: 'Normal' }]}></lr-message-parts>`);
  expect(el.disabled).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[part="interruption"], [part="resume"]').length).to.equal(0);
  el.parts = [{ id: 'text', type: 'text', text: 'Retained', state: 'interrupted' }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="resume"]').length).to.equal(0);
  el.strings = { streamInterrupted: 'Interrompu', streamResume: 'Reprendre' };
  el.parts = [{ ...el.parts[0]!, interruption: { resumable: true } }];
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.include('Interrompu');
  expect(el.shadowRoot!.querySelector('[part="resume"]')?.textContent).to.equal('Reprendre');
});

it('keeps interrupted tool results visible in block display and wraps long reasons in RTL', async () => {
  const el = await fixture<LyraMessageParts>(html`<lr-message-parts style="inline-size:320px" dir="rtl" tool-display="block"
    .parts=${[
      { id: 'call', type: 'tool-call', invocation: { id: 'tool', name: 'search', args: {}, status: 'running' } },
      { id: 'result', type: 'tool-result', invocationId: 'tool', result: {}, state: 'interrupted', interruption: { resumable: true, reason: 'Reason'.repeat(150) } },
    ]}></lr-message-parts>`);
  expect(el.shadowRoot!.querySelectorAll('[part~="part-interrupted"]').length).to.equal(1);
  const status = el.shadowRoot!.querySelector<HTMLElement>('[part="interruption"]')!;
  expect(Boolean(status)).to.equal(true);
  expect(status.scrollWidth).to.be.at.most(el.clientWidth + 1);
  expect(getComputedStyle(status).direction).to.equal('rtl');
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="resume"]')!;
  const oldPart = el.parts[1]!;
  el.parts = [el.parts[0]!, { ...oldPart, interruption: { resumable: false } }];
  let calls = 0;
  el.addEventListener('lr-part-resume', () => calls++);
  button.click();
  expect(calls).to.equal(0);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="resume"]').length).to.equal(0);
});

it('prevents synchronous resume reentry while permitting later host retries', async () => {
  const el = await fixture(html`<lr-message-parts .parts=${[{ type: 'text', id: 'part', text: 'preserved', state: 'interrupted', interruption: { resumable: true } }]}></lr-message-parts>`) as LyraMessageParts;
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="resume"]')!;
  let calls = 0;
  el.addEventListener('lr-part-resume', () => {
    calls++;
    if (calls === 1) button.dispatchEvent(new MouseEvent('click'));
  });
  button.click();
  expect(calls).to.equal(1);
  button.click();
  expect(calls).to.equal(2);
});

it("a throwing renderPart override falls back to the built-in rendering of that part", async () => {
  const el = (await fixture(html`<lr-message-parts
    .parts=${parts.slice(0, 2)}
    .renderPart=${(part: MessagePart) => {
      if (part.type === "reasoning") throw new Error("boom");
      return undefined;
    }}
  ></lr-message-parts>`)) as LyraMessageParts;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll("lr-thinking-panel").length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll("strong").length).to.equal(0);
});

it('isolates plain text and reasoning in their own direction without altering the text', async () => {
  const el = await fixture<LyraMessageParts>(html`
    <lr-message-parts dir="ltr" content-mode="plain" .parts=${[
      { id: 't', type: 'text', text: 'مرحبا 42' },
      { id: 'r', type: 'reasoning', text: 'توضيح 42', collapsed: false },
    ]}></lr-message-parts>
  `);
  const content = () => Array.from(el.shadowRoot!.querySelectorAll('bdi[dir="auto"]'));
  await waitUntil(() => content().length === 2);
  expect(content().map((node) => node.textContent)).to.deep.equal(['مرحبا 42', 'توضيح 42']);
  expect(content().map((node) => getComputedStyle(node).direction)).to.deep.equal(['rtl', 'rtl']);
});

it('uses the localized group name for a whitespace-only host name', async () => {
  const el = await fixture<LyraMessageParts>(html`<lr-message-parts aria-label="  "></lr-message-parts>`);
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Message content');
});

it('rejects a stale retry after its part is replaced before the button rerenders', async () => {
  const el = await fixture<LyraMessageParts>(html`
    <lr-message-parts .parts=${[{ type: 'error', id: 'failure', message: 'Try again', retryable: true }]}></lr-message-parts>
  `);
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="retry"]')!;
  let requests = 0;
  el.addEventListener('lr-part-retry', () => { requests++; });
  button.click();
  expect(requests).to.equal(1);
  el.parts = [{ type: 'error', id: 'failure', message: 'Second failure', retryable: false }];
  button.click();
  expect(requests).to.equal(1);
});

it('shows the number omitted by the render window and announces the window once, not per count change', async () => {
  const el = await fixture<LyraMessageParts>(html`<lr-message-parts></lr-message-parts>`);
  el.parts = ['one', 'two', 'three'].map(id => ({ id, type: 'text', text: id }));
  await el.updateComplete;
  const notice = () => el.shadowRoot!.querySelector<HTMLElement>('[part="window-notice"]');
  expect(notice() === null).to.equal(true);
  el.strings = { messagePartsWindowNotice: 'Hidden: {count}' };
  el.maxRenderedParts = 1;
  await el.updateComplete;
  expect(notice()?.dataset['omitted']).to.equal('2');
  expect(notice()?.textContent).to.equal('Hidden: 2');
  await waitUntil(() => sinkTexts('polite').includes('Hidden: 2'));
  el.maxRenderedParts = 2;
  await el.updateComplete;
  expect(notice()?.textContent).to.equal('Hidden: 1');
  await aTimeout(50);
  expect(sinkTexts('polite').includes('Hidden: 1'), 'a changed count is not announced again').to.equal(false);
  el.maxRenderedParts = 0;
  await el.updateComplete;
  expect(notice() === null).to.equal(true);
});

it('names the group with label and honors native name precedence and explicit opt-outs', async () => {
  const el = await fixture<LyraMessageParts>(html`<lr-message-parts></lr-message-parts>`);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  el.label = 'Message details';
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Message details');
  el.setAttribute('aria-label', 'Response');
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Response');
  el.removeAttribute('aria-label');
  el.label = '';
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('');
  el.label = '  ';
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('Message content');
});

it('preserves whole-word intrinsic width in a shrink-to-fit message', async () => {
  const el = await fixture(html`<lr-message-parts content-mode="plain" .parts=${[{ id: 'text', type: 'text', text: 'Conversation' }]}></lr-message-parts>`);
  const content = el.shadowRoot!.querySelector<HTMLElement>('[part~="part"]')!;
  const probe = document.createElement('span');
  probe.textContent = 'Conversation';
  probe.style.cssText = 'display:block; inline-size:min-content; padding:0';
  content.append(probe);
  const intrinsicWidth = probe.getBoundingClientRect().width;
  probe.style.whiteSpace = 'nowrap';
  expect(intrinsicWidth).to.be.at.least(probe.getBoundingClientRect().width - 1);
});

it('applies the shared button radius and external resume part to the operable control', async () => {
  const wrapper = await fixture(html`<div>
    <style>.resume-theme::part(resume) { border-top-color: rgb(12, 34, 56); }</style>
    <lr-message-parts class="resume-theme" style="--lr-button-radius: 13px" .parts=${[{ id: 't', type: 'text', text: 'Draft', state: 'interrupted', interruption: { resumable: true } }]}></lr-message-parts>
  </div>`);
  const host = wrapper.querySelector('lr-message-parts')!;
  await host.updateComplete;
  const resume = host.shadowRoot!.querySelector<HTMLElement>('[part="resume"]')!;
  const control = resume.shadowRoot?.querySelector('button') ?? resume;
  const style = getComputedStyle(control);
  expect([style.borderTopLeftRadius, style.borderTopColor]).to.deep.equal(['13px', 'rgb(12, 34, 56)']);
});

it("names each part-level retry by its own failure text and keeps generic copy errors inside", async () => {
  const el = (await fixture(
    html`<lr-message-parts
      .parts=${[
        { id: "e1", type: "error", message: "First failed", retryable: true },
        { id: "e2", type: "error", message: "Second failed", retryable: true },
        { id: "t", type: "text", text: "hello" },
      ] as MessagePart[]}
    ></lr-message-parts>`
  )) as LyraMessageParts;
  const labels = [...el.shadowRoot!.querySelectorAll('lr-button[part="retry"]')].map(b => b.getAttribute("aria-label"));
  expect(labels).to.deep.equal(["Retry this part: First failed", "Retry this part: Second failed"]);
  let escaped = 0;
  el.addEventListener("lr-error", () => escaped++);
  el.shadowRoot!.querySelector("lr-markdown")!.dispatchEvent(new CustomEvent("lr-error", { bubbles: true, composed: true, detail: null }));
  expect(escaped).to.equal(0);
});

it("reloads the audio resource when the src of the same part id changes", async () => {
  const el = (await fixture(
    html`<lr-message-parts .parts=${[{ id: "a", type: "audio", src: "data:audio/wav;base64,UklGRg==" }] as MessagePart[]}></lr-message-parts>`
  )) as LyraMessageParts;
  const audio = el.shadowRoot!.querySelector("audio")!;
  el.parts = [{ id: "a", type: "audio", src: "data:audio/wav;base64,UklGRh==" }] as MessagePart[];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector("audio")!.getAttribute("src")).to.equal("data:audio/wav;base64,UklGRh==");
  expect(el.shadowRoot!.querySelector("audio") === audio).to.equal(true);
});

it('falls back to localized error text for whitespace-only messages and omits whitespace-only interruption reasons', async () => {
  const el = await fixture<LyraMessageParts>(html`
    <lr-message-parts content-mode="plain" .parts=${[] as MessagePart[]}></lr-message-parts>
  `);
  const before = assertiveSinkTexts().length;
  el.parts = [
    { id: 'err', type: 'error', message: '   ', retryable: true },
    { id: 'int', type: 'text', text: 'Partial', state: 'interrupted', interruption: { resumable: false, reason: '   ' } },
  ];
  await el.updateComplete;
  const errorRow = el.shadowRoot!.querySelector('[data-type="error"]')!;
  expect(errorRow.querySelector('span')?.textContent).to.equal('Part failed');
  expect(assertiveSinkTexts().slice(before)).to.deep.equal(['Part failed']);
  const interruptionSpans = [...el.shadowRoot!.querySelectorAll('[part="interruption"] > span')];
  expect(interruptionSpans.map((span) => span.textContent)).to.deep.equal(['Stream interrupted']);
});

it('ignores non-number startedAt/endedAt timestamps and assigns distinct audio transcript ids by index', async () => {
  const el = await fixture<LyraMessageParts>(html`
    <lr-message-parts
      content-mode="plain"
      tool-display="block"
      .parts=${[
        {
          id: 'call-non-number',
          type: 'tool-call',
          invocation: {
            id: 'inv-1',
            name: 'search',
            args: {},
            status: 'success',
            startedAt: '' as unknown as number,
            endedAt: true as unknown as number,
          },
        },
        { id: 'aud-1', type: 'audio', src: 'data:audio/wav;base64,UklGRg==', mimeType: 'audio/wav', transcript: 'First clip' },
        { id: 'aud-2', type: 'audio', src: 'data:audio/wav;base64,UklGRg==', mimeType: 'audio/wav', transcript: 'Second clip' },
      ] as MessagePart[]}
    ></lr-message-parts>
  `);
  const block = el.shadowRoot!.querySelector('lr-tool-call-block') as LyraToolCallBlock;
  expect(block.durationMs === undefined).to.equal(true);
  const audios = [...el.shadowRoot!.querySelectorAll('audio')];
  const transcripts = [...el.shadowRoot!.querySelectorAll('[part="audio-transcript"]')];
  expect(transcripts.map((node) => node.id)).to.deep.equal(['audio-transcript-1', 'audio-transcript-2']);
  expect(audios.map((node) => node.getAttribute('aria-describedby'))).to.deep.equal(['audio-transcript-1', 'audio-transcript-2']);
});

it('forwards default English strings and per-instance strings overrides to every composed child', async () => {
  type LocalizedChild = HTMLElement & {
    strings: Record<string, unknown>;
    updateComplete: Promise<boolean>;
  };
  const allParts: MessagePart[] = [
    { id: 'code', type: 'text', text: '```js\nconst x = 1;\n```', state: 'complete' },
    { id: 'thought', type: 'reasoning', text: 'Checking', state: 'streaming', collapsed: false },
    {
      id: 'call',
      type: 'tool-call',
      invocation: { id: 'call-live', name: 'search', args: { q: 'lyra' }, status: 'running' },
    },
    { id: 'res-ok', type: 'tool-result', invocationId: 'other-1', name: 'lookup', result: { count: 1 } },
    { id: 'res-err', type: 'tool-result', invocationId: 'other-2', name: 'lookup', error: 'Failed', result: { partial: true } },
    { id: 'cite', type: 'citation', citation: { id: 'c1', sourceId: 's1', label: '[1]', quote: 'Quote' } },
    { id: 'att', type: 'attachment', document: { id: 'a1', name: 'report.pdf', mimeType: 'application/pdf', uri: 'https://example.test/report.pdf' } },
    { id: 'json', type: 'data', name: 'payload', data: { ok: true } },
    { id: 'widget', type: 'data', widget: { type: 'stat', props: { label: 'Count', value: '1' } } },
    { id: 'err', type: 'error', message: 'Boom', retryable: true },
    { id: 'int', type: 'text', text: 'Partial', state: 'interrupted', interruption: { resumable: true, reason: 'Paused' } },
  ];
  const el = await fixture<LyraMessageParts>(html`
    <lr-message-parts code-block-header .parts=${allParts}></lr-message-parts>
  `);
  const markdown = el.shadowRoot!.querySelector<LocalizedChild>('lr-markdown')!;
  const thinking = el.shadowRoot!.querySelector<LocalizedChild>('lr-thinking-panel')!;
  const callChip = el.shadowRoot!.querySelector<LocalizedChild>('lr-tool-call-chip')!;
  const resultViews = [...el.shadowRoot!.querySelectorAll<LocalizedChild>('lr-tool-result-view')];
  const citation = el.shadowRoot!.querySelector<LocalizedChild>('lr-citation-badge')!;
  const attachment = el.shadowRoot!.querySelector<LocalizedChild>('lr-attachment-chip')!;
  const widgetRenderer = el.shadowRoot!.querySelector<LocalizedChild>('lr-widget-renderer')!;
  const jsonViewer = el.shadowRoot!.querySelector<LocalizedChild>('lr-json-viewer')!;
  const buttons = [...el.shadowRoot!.querySelectorAll<LocalizedChild>('lr-button')];
  const children: LocalizedChild[] = [
    markdown,
    thinking,
    callChip,
    ...resultViews,
    citation,
    attachment,
    widgetRenderer,
    jsonViewer,
    ...buttons,
  ];
  await Promise.all(children.map((child) => child.updateComplete));

  await waitUntil(() => Boolean(markdown.shadowRoot?.querySelector('[part="code-block-copy"]')), 'markdown copy header rendered');
  expect(markdown.shadowRoot!.querySelector('[part="code-block-copy"]')!.getAttribute('aria-label')).to.equal('Copy code');
  expect(thinking.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.include('Thinking…');
  expect(callChip.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('Running');
  expect(citation.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Citation 1, [1]');
  expect(attachment.shadowRoot!.querySelector('[part="preview-button"]')!.getAttribute('aria-label')).to.equal('Preview report.pdf');
  expect(jsonViewer.shadowRoot!.querySelector('[part="toggle"]')!.getAttribute('aria-label')).to.equal('Toggle object');
  expect(resultViews.length).to.equal(2);
  expect(buttons.length).to.equal(2);

  const overrides = {
    copyCode: 'Copier le code',
    thinking: 'Réflexion…',
    statusRunning: 'En cours',
    citationWithCustomLabel: 'Source {index} ({label})',
    attachmentPreviewName: 'Aperçu {name}',
    jsonObject: 'objet',
    jsonToggleLabel: 'Basculer {label}',
    toolCallBlockHeaderRunning: 'Appel de {name}',
    toolCallBlockArgumentsLabel: 'Paramètres',
    loading: 'Chargement…',
  };
  el.strings = overrides;
  await el.updateComplete;
  await Promise.all(children.map((child) => child.updateComplete));

  await waitUntil(
    () => markdown.shadowRoot?.querySelector('[part="code-block-copy"]')?.getAttribute('aria-label') === 'Copier le code',
    'markdown copy header localized',
  );
  expect(thinking.shadowRoot!.querySelector('[part="duration"]')!.textContent).to.include('Réflexion…');
  expect(callChip.shadowRoot!.querySelector('[part="status-text"]')!.textContent).to.equal('En cours');
  expect(citation.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Source 1 ([1])');
  expect(attachment.shadowRoot!.querySelector('[part="preview-button"]')!.getAttribute('aria-label')).to.equal('Aperçu report.pdf');
  expect(jsonViewer.shadowRoot!.querySelector('[part="toggle"]')!.getAttribute('aria-label')).to.equal('Basculer objet');
  for (const child of [...resultViews, widgetRenderer, ...buttons]) {
    expect(child.strings).to.deep.equal(overrides);
  }

  el.toolDisplay = 'block';
  await el.updateComplete;
  const block = el.shadowRoot!.querySelector<LyraToolCallBlock>('lr-tool-call-block')!;
  await block.updateComplete;
  expect(block.shadowRoot!.querySelector('[part="label"]')!.textContent!.trim()).to.equal('Appel de search');
  block.expanded = true;
  await block.updateComplete;
  expect(block.shadowRoot!.querySelector('[part="args-label"]')!.textContent!.trim()).to.equal('Paramètres');
});

it('renders no template whitespace for audio parts inside a pre-wrap container', async () => {
  const audioPart: MessagePart = {
    id: 'spoken',
    type: 'audio',
    src: 'data:audio/wav;base64,UklGRg==',
    transcript: 'Spoken answer',
  };
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <div style="white-space: pre-wrap"><lr-message-parts content-mode="plain" .parts=${[audioPart]}></lr-message-parts></div>
      <div><lr-message-parts content-mode="plain" .parts=${[audioPart]}></lr-message-parts></div>
    </div>
  `);
  const [preserved, normal] = [...wrapper.querySelectorAll<LyraMessageParts>('lr-message-parts')];
  await preserved!.updateComplete;
  await normal!.updateComplete;
  expect(renderedTemplateWhitespace(preserved!.shadowRoot!, { allow: inMarkdownCodeBlock })).to.deep.equal([]);
  expect(Math.abs(preserved!.getBoundingClientRect().height - normal!.getBoundingClientRect().height)).to.be.at.most(1);
});

it('validates audio part sources against the owning document realm and location', async () => {
  const el = await fixture<LyraMessageParts>(html`<lr-message-parts content-mode="plain"></lr-message-parts>`);
  let ownerUrlCalls = 0;
  class OwnerURL extends URL {
    constructor(input: string | URL, base?: string | URL) {
      ownerUrlCalls += 1;
      super(input, base);
    }
  }
  const ownerLocation = { protocol: 'app:', host: 'shell', origin: 'app://shell' };
  const ownerView = {
    URL: OwnerURL,
    location: ownerLocation,
    CustomEvent,
    getComputedStyle: window.getComputedStyle.bind(window),
    setTimeout: window.setTimeout.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
  } as unknown as Window & typeof globalThis;
  const ownerDocument = new Proxy(document, {
    get(target, prop) {
      if (prop === 'defaultView') return ownerView;
      if (prop === 'location') return ownerLocation;
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  Object.defineProperty(el, 'ownerDocument', { configurable: true, value: ownerDocument });
  try {
    el.parts = [
      { id: 'own', type: 'audio', src: 'app://shell/reply.wav' },
      { id: 'other', type: 'audio', src: 'app://other/reply.wav' },
    ];
    await el.updateComplete;
    expect(ownerUrlCalls).to.be.greaterThan(0);
    const sources = [...el.shadowRoot!.querySelectorAll('audio[part="audio-control"]')].map((node) => node.getAttribute('src'));
    expect(sources).to.deep.equal(['app://shell/reply.wav']);
  } finally {
    delete (el as unknown as { ownerDocument?: Document }).ownerDocument;
    el.remove();
  }
});

it('styles window-notice with zero margin, quiet text color, small font size, and wrap containment', async () => {
  const el = await fixture<LyraMessageParts>(html`
    <lr-message-parts
      content-mode="plain"
      max-rendered-parts="1"
      style="--lr-color-text-quiet: rgb(11, 22, 33); --lr-font-size-sm: 13px"
      .parts=${[
        { id: 'first', type: 'text', text: 'First' },
        { id: 'second', type: 'text', text: 'Second' },
      ]}
    ></lr-message-parts>
  `);
  const notice = el.shadowRoot!.querySelector<HTMLElement>('[part="window-notice"]')!;
  const style = getComputedStyle(notice);
  expect(style.marginTop).to.equal('0px');
  expect(style.marginBottom).to.equal('0px');
  expect(style.color).to.equal('rgb(11, 22, 33)');
  expect(style.fontSize).to.equal('13px');
  expect(style.overflowWrap).to.equal('anywhere');
  expect(style.minInlineSize).to.equal('0px');
});

it('falls through from a whitespace-only host aria-label to the label property', async () => {
  const el = await fixture<LyraMessageParts>(html`
    <lr-message-parts aria-label="   " label="Custom message label"></lr-message-parts>
  `);
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute('aria-label')).to.equal('Custom message label');

  el.label = '';
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('');

  el.setAttribute('aria-label', '');
  el.label = 'Ignored by empty aria-label';
  await el.updateComplete;
  expect(base.getAttribute('aria-label')).to.equal('');
});
