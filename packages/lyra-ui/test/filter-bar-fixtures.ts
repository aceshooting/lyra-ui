import type { LyraFilterBar, LyraFilterBarFilterDefinition } from '../src/components/lr-filter-bar.js';

export const basicFilters: LyraFilterBarFilterDefinition[] = [
  {
    filterId: "status",
    label: "Status",
    type: "select",
    options: [
      { value: "open", label: "Open" },
      { value: "closed", label: "Closed" },
    ],
    required: true,
  },
  {
    filterId: "tags",
    label: "Tags",
    type: "combobox",
    multiple: true,
    options: [
      { value: "urgent", label: "Urgent" },
      { value: "billing", label: "Billing" },
    ],
  },
  { filterId: "created", label: "Created", type: "date" },
  { filterId: "range", label: "Active period", type: "date-range" },
];

export function control(el: LyraFilterBar, filterId: string): HTMLElement {
  return el.shadowRoot!.querySelector(
    `[data-filter-id="${filterId}"]`
  ) as HTMLElement;
}

export function effectiveLocaleOf(el: LyraFilterBar): string {
  return (el as unknown as { readonly effectiveLocale: string }).effectiveLocale;
}

/** The native `<input>` inside a `'text'` filter's composed `<lr-input>`. */
export async function nativeInput(
  el: LyraFilterBar,
  filterId: string
): Promise<HTMLInputElement> {
  const composed = control(el, filterId) as HTMLElement & {
    updateComplete: Promise<unknown>;
  };
  await composed.updateComplete;
  return composed.shadowRoot!.querySelector("input") as HTMLInputElement;
}
