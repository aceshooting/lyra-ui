import { twoFrames as nextFrames } from './frames.js';
import { fixture, html } from '@open-wc/testing';
import type { LyraTabGroup } from '../src/components/lr-tab-group.js';
import { hoverUntilMatched } from './wtr-mouse.js';

export const basic = () => html`
  <lr-tab-group>
    <lr-tab panel="input">Input</lr-tab>
    <lr-tab panel="preview">Preview</lr-tab>
    <lr-tab panel="settings">Settings</lr-tab>
    <lr-tab-panel name="input">Raw input</lr-tab-panel>
    <lr-tab-panel name="preview">Rendered preview</lr-tab-panel>
    <lr-tab-panel name="settings">Settings form</lr-tab-panel>
  </lr-tab-group>
`;

/** Two animation frames, long enough for the overflow controller's `ResizeObserver` callback to
 *  have landed on top of the synchronous measurement it already does in `hostUpdated()`. */

export function tabButtons(el: LyraTabGroup): HTMLButtonElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll('[part="tab"]'),
  ] as HTMLButtonElement[];
}

export function press(target: HTMLElement, key: string): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key,
      bubbles: true,
      cancelable: true,
      composed: true,
    })
  );
}

/**
 * Land the pointer on `target` and wait until the browser has really applied `:hover` to it.
 *
 * A single `sendMouse` move resolves when the synthesized command completes, which is NOT a
 * guarantee that the browser went on to process the resulting native pointer event -- and the
 * overflow controller measures in a `ResizeObserver` callback, so a late settle can move the
 * target out from under an already-dispatched position. Both failures look identical to the
 * caller: the hover-dependent `waitUntil` that follows just times out. `hoverUntilMatched()`
 * re-reads the rect and re-dispatches until `:hover` matches, so the assertion afterwards measures
 * a pointer that demonstrably arrived (docs/agents/testing.md).
 */
export async function moveMouseTo(target: HTMLElement): Promise<void> {
  // Give the tablist's ResizeObserver pass a frame pair to settle the box first, then land.
  await nextFrames();
  await hoverUntilMatched(
    target,
    `[part="${target.getAttribute("part") ?? target.localName}"] never registered :hover`
  );
}

// --- Upstream child model (`<lr-tab>` / `<lr-tab-panel>`) --------------------------------------
// This is what makes `wa-tab-group`/`sl-tab-group` markup a mechanical rename: before it existed,
// that markup rendered nothing at all.

export const elementModel = () => html`
  <lr-tab-group>
    <lr-tab panel="general">General</lr-tab>
    <lr-tab panel="advanced">Advanced</lr-tab>
    <lr-tab panel="danger" disabled>Danger</lr-tab>
    <lr-tab-panel name="general">General settings</lr-tab-panel>
    <lr-tab-panel name="advanced">Advanced settings</lr-tab-panel>
    <lr-tab-panel name="danger">Danger zone</lr-tab-panel>
  </lr-tab-group>
`;

// --- scroll controls --------------------------------------------------------------------------

/** Six long labels in a 220px box: wide enough that both 40px controls still measure their full
 *  hit area, narrow enough that the tab row genuinely overflows. */
export const crowdedTabEntries = [
  ["overview", "Overview of everything"],
  ["activity", "Activity history"],
  ["artifacts", "Generated artifacts"],
  ["evaluations", "Evaluations and scores"],
  ["settings", "Workspace settings"],
  ["permissions", "Permissions and access"],
] as const;

export const crowdedTabs = () => html`
  ${crowdedTabEntries.map(
    ([id, label]) => html`<lr-tab panel=${id}>${label}</lr-tab>`
  )}
  ${crowdedTabEntries.map(
    ([id, label]) =>
      html`<lr-tab-panel name=${id}>${label} panel</lr-tab-panel>`
  )}
`;

export async function crowded(style = ""): Promise<LyraTabGroup> {
  const el = (await fixture(html`
    <div style=${style}>
      <lr-tab-group style="display: block; max-inline-size: 220px">
        ${crowdedTabs()}
      </lr-tab-group>
    </div>
  `)) as LyraTabGroup;
  const group = el.querySelector("lr-tab-group") as LyraTabGroup;
  group.setAttribute('data-lr-theme-scope', '');
  group.style.setProperty("--lr-transition-fast", "0ms");
  await nextFrames();
  await group.updateComplete;
  return group;
}

export function scrollControl(
  el: LyraTabGroup,
  edge: "start" | "end"
): HTMLButtonElement {
  return el.shadowRoot!.querySelector(
    `[part~="scroll-button-${edge}"]`
  ) as HTMLButtonElement;
}
