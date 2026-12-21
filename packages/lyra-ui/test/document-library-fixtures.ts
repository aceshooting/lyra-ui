import type { LibraryDocument } from '../src/components/lr-document-library.js';

export const docs: LibraryDocument[] = [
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

export function findCheckbox(table: HTMLElement, rowIndex: number): HTMLElement {
  const rows = table.shadowRoot!.querySelectorAll("[data-row-key]");
  return rows[rowIndex]!.querySelector(
    "lr-checkbox"
  )!.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
}
