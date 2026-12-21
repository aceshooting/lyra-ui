import type { LyraSegmented, LyraSegmentedItem } from "../src/components/lr-segmented.js";

export const items = (): LyraSegmentedItem[] => [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

export function segmentButtons(el: LyraSegmented): HTMLButtonElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll('[part="segment"]'),
  ] as HTMLButtonElement[];
}
