import type { LyraSourcePicker, LyraSourceEntry } from '../src/components/lr-source-picker.js';

export type CheckboxElement = HTMLElement & {
  checked: boolean;
  indeterminate: boolean;
  updateComplete: Promise<unknown>;
};

export const selectAllCheckbox = (el: LyraSourcePicker): CheckboxElement =>
  el.shadowRoot!.querySelector<CheckboxElement>(
    'lr-checkbox[part="select-all-control"]'
  )!;

export const checkboxControl = (checkbox: CheckboxElement): HTMLElement =>
  checkbox.shadowRoot!.querySelector<HTMLElement>('[role="checkbox"]')!;

export const sources: LyraSourceEntry[] = [
  {
    id: 'folder1',
    label: 'Research papers',
    children: [
      { id: 'doc1', label: 'curie-bio.pdf', mimeType: 'application/pdf' },
      { id: 'doc2', label: 'nobel-list.csv', mimeType: 'text/csv' },
    ],
  },
  { id: 'doc3', label: 'notes.txt', mimeType: 'text/plain' },
];
