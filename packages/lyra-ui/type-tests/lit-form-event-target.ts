import { html } from 'lit';
import { LyraBadge } from '../src/components/lr-badge.js';
import { LyraDataGrid } from '../src/components/lr-data-grid.js';
import { LyraInput } from '../src/components/lr-input.js';
import { LyraRating } from '../src/components/lr-rating.js';
import { LyraSwitch } from '../src/components/lr-switch.js';
import { getLyraEventTarget } from '../src/utilities/event-target.js';

export function matchesTextBadge(event: Event): boolean {
  // LyraTag extends LyraBadge and adds the 'text' variant.
  return getLyraEventTarget(event, LyraBadge)?.variant === 'text';
}

export function inspectGrid(event: Event, acceptRecord: (row: Record<string, unknown>) => void): void {
  const grid = getLyraEventTarget(event, LyraDataGrid);
  if (grid && grid.data.length > 0) {
    // @ts-expect-error A constructor check cannot establish the grid's application-defined row type.
    acceptRecord(grid.data[0]!);
  }
}

export function fields(
  setName: (name: string) => void,
  setEnabled: (enabled: boolean) => void,
  setRating: (value: number) => void,
) {
  return html`
    <lr-input @lr-input=${(event: Event) => {
      const input = getLyraEventTarget(event, LyraInput);
      if (input) setName(input.value);
      // @ts-expect-error A bubbled event can have a different target.
      setName(input.value);
    }}></lr-input>
    <lr-switch @change=${(event: Event) => {
      const control = getLyraEventTarget(event, LyraSwitch);
      if (control) {
        setEnabled(control.checked);
        // @ts-expect-error The submission value is a string, distinct from checked.
        setEnabled(control.value);
      }
    }}></lr-switch>
    <lr-rating @lr-change=${(event: Event) => {
      const control = getLyraEventTarget(event, LyraRating);
      if (control) setRating(control.value);
    }}></lr-rating>
  `;
}
