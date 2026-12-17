import type { LyraToolParamForm, FlatToolParamSchema } from '../src/components/lr-tool-param-form.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../src/internal/announcer.js';

export const basicSchema: FlatToolParamSchema = {
  type: 'object',
  properties: {
    city: { type: 'string', title: 'City', description: 'Where to look up the forecast.' },
    units: { type: 'string', enum: ['celsius', 'fahrenheit'], default: 'celsius' },
    days: { type: 'integer', default: 3 },
    notify: { type: 'boolean' },
  },
  required: ['city'],
};

export function field(el: LyraToolParamForm, key: string): HTMLElement {
  return el.shadowRoot!.querySelector(`[part="field"][data-key="${key}"]`) as HTMLElement;
}

export function assertiveSinkTexts(): string[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"] > div`),
    (node) => node.textContent ?? '',
  );
}
