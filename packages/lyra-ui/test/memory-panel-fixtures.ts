import { fixture, html } from '@open-wc/testing';
import type { LyraMemoryPanel, LyraMemoryItem } from '../src/components/lr-memory-panel.js';
import type { LyraConfirmBar } from '../src/components/agent-tools/confirm-bar/confirm-bar.class.js';

/** Lets every queued `updateComplete.then()` focus hop settle before focus is asserted. */
export async function settleFocus(el: LyraMemoryPanel): Promise<void> {
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => requestAnimationFrame(resolve));
}

/**
 * A dynamically-inserted `<lr-confirm-bar>` is created as part of `lr-memory-panel`'s own render
 * commit -- awaiting only the parent's `updateComplete` does not guarantee the freshly-connected
 * child (and in turn its own `<lr-button>` children) has completed *its* first Lit update cycle.
 * With the old hand-rolled native `<button>`s this never mattered (a native button needs no
 * upgrade/render cycle to be clickable); `<lr-button>` does. Every test that reaches into a
 * confirm-bar's shadow root right after it appears awaits this first.
 */
export async function readyConfirmBar(el: Element): Promise<LyraConfirmBar> {
  const confirmBar = el.querySelector('lr-confirm-bar')!;
  await confirmBar.updateComplete;
  return confirmBar;
}

export const shortTermItems: LyraMemoryItem[] = [
  {
    id: 's1',
    text: 'User is debugging a TypeScript build error.',
    confidence: 0.9,
  },
  { id: 's2', text: 'User prefers concise answers.' },
];

export const longTermItems: LyraMemoryItem[] = [
  {
    id: 'l1',
    text: "User's name is Alex and they work at Acme Corp.",
    confidence: 0.4,
    provenance: { entities: [{ id: 'e1', label: 'Alex', type: 'person' }] },
  },
  { id: 'l2', text: 'User is allergic to peanuts.', confidence: 0.85 },
];

export async function populated(): Promise<LyraMemoryPanel> {
  const el = (await fixture(
    html`<lr-memory-panel></lr-memory-panel>`
  )) as LyraMemoryPanel;
  el.shortTerm = shortTermItems;
  el.longTerm = longTermItems;
  await el.updateComplete;
  return el;
}
