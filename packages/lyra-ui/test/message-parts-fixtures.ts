import type { MessagePart } from '../src/ai/types.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../src/internal/announcer.js';

export function assertiveSinkTexts(doc: Document = document): string[] {
  return Array.from(
    doc.querySelectorAll<HTMLElement>(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"] > div`
    ),
    (node) => node.textContent ?? ""
  );
}

export const parts: MessagePart[] = [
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
