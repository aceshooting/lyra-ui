import type { LyraToolApprovalDialog } from '../src/components/lr-tool-approval-dialog.js';
import type { LyraButton } from '../src/components/forms/button/button.class.js';

export const ARGS = { query: 'solar inverters', max_results: 5 };

export function denyButton(el: LyraToolApprovalDialog): LyraButton {
  return el.shadowRoot!.querySelector('[part="deny-button"]') as LyraButton;
}

export function editButton(el: LyraToolApprovalDialog): HTMLButtonElement {
  return el.shadowRoot!.querySelector('[part="edit-button"]') as HTMLButtonElement;
}

export function approveButton(el: LyraToolApprovalDialog): LyraButton {
  return el.shadowRoot!.querySelector('[part="approve-button"]') as LyraButton;
}

export function textarea(el: LyraToolApprovalDialog): HTMLTextAreaElement {
  return el.shadowRoot!.querySelector('[part="args-editor"]') as HTMLTextAreaElement;
}

export function setTextareaValue(el: LyraToolApprovalDialog, value: string): void {
  const ta = textarea(el);
  ta.value = value;
  ta.dispatchEvent(new Event('input'));
}
