import type { LyraToolSelectDialog, ToolSelectDialogTool } from '../src/components/lr-tool-select-dialog.js';
import type { LyraCheckbox } from '../src/components/lr-checkbox.js';

// A stand-in for a slotted component whose real focusable target lives
// inside its own shadow root rather than the host tag's light-DOM subtree.
// Mirrors lr-dialog's/lr-tool-result-dialog's identical test fixture,
// under a distinct tag name so every test file can register its own copy in
// the same browser context.
export class ToolSelectDialogTestShadowInput extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    const input = document.createElement('input');
    input.type = 'text';
    root.appendChild(input);
  }
}

export const TOOLS: ToolSelectDialogTool[] = [
  { id: 'web_search', name: 'Web search', description: 'Search the public web.', category: 'Research' },
  { id: 'fetch_url', name: 'Fetch URL', description: 'Download a specific page.', category: 'Research' },
  { id: 'run_python', name: 'Run Python', description: 'Execute sandboxed code.', category: 'Code execution' },
  {
    id: 'run_shell',
    name: 'Run shell command',
    category: 'Code execution',
    disabled: true,
    disabledReason: 'Requires admin approval.',
  },
  { id: 'send_email', name: 'Send email' },
];

export function checkboxFor(el: LyraToolSelectDialog, id: string): LyraCheckbox {
  return el.shadowRoot!.querySelector(`lr-checkbox[value="${id}"]`) as LyraCheckbox;
}

export function clickCheckbox(checkbox: LyraCheckbox): void {
  (checkbox.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
}

// The heading's textContent also carries the aria-hidden visual count and
// the sr-only full-sentence announcement (see "category-count" tests below)
// -- strip both so category-grouping tests only compare the category name.
export function categoryHeadingName(heading: Element): string {
  const clone = heading.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[part="category-count"], .sr-only').forEach((n) => n.remove());
  return clone.textContent!.trim();
}
