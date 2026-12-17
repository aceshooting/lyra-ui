import type { LyraToolTimeline, ToolTimelineEntry } from '../src/components/lr-tool-timeline.js';
import type { LyraToolCallChip } from '../src/components/agent-tools/tool-call-chip/tool-call-chip.class.js';
import type { LyraToolResultView } from '../src/components/agent-tools/tool-result-view/tool-result-view.class.js';
import type { LyraToolApprovalDialog } from '../src/components/agent-tools/tool-approval-dialog/tool-approval-dialog.class.js';

export function entriesEl(el: LyraToolTimeline): HTMLElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="entry"]')];
}

export function entryAt(el: LyraToolTimeline, index = 0): HTMLElement {
  const entry = entriesEl(el)[index];
  if (!entry) throw new Error(`Expected tool timeline entry ${index} to render.`);
  return entry;
}

export function chipIn(entry: HTMLElement | undefined): LyraToolCallChip {
  if (!entry) throw new Error('Expected a tool timeline entry containing a chip.');
  const chip = entry.querySelector<LyraToolCallChip>('lr-tool-call-chip');
  if (!chip) throw new Error('Expected the tool call chip to render.');
  return chip;
}

export function resultViewIn(entry: HTMLElement | undefined): LyraToolResultView {
  if (!entry) throw new Error('Expected a tool timeline entry containing a result view.');
  const resultView = entry.querySelector<LyraToolResultView>('lr-tool-result-view');
  if (!resultView) throw new Error('Expected the tool result view to render.');
  return resultView;
}

export async function openEntry(el: LyraToolTimeline, index = 0): Promise<HTMLElement> {
  const row = entryAt(el, index);
  row.querySelector('lr-details')!.dispatchEvent(
    new CustomEvent('lr-toggle', { detail: { expanded: true }, bubbles: true, composed: true }),
  );
  await el.updateComplete;
  await customElements.whenDefined('lr-tool-result-view');
  return entryAt(el, index);
}

export function dialog(el: LyraToolTimeline): LyraToolApprovalDialog {
  return el.shadowRoot!.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
}

export function makeEntry(overrides: Partial<ToolTimelineEntry> = {}): ToolTimelineEntry {
  return {
    id: 'call-1',
    name: 'web_search',
    args: { query: 'solar inverters' },
    status: 'success',
    ...overrides,
  };
}
