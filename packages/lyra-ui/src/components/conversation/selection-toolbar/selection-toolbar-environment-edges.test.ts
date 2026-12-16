import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-selection-toolbar.js';
import type { LyraSelectionToolbar } from '../../lr-selection-toolbar.js';

const mount = (style = ''): Promise<LyraSelectionToolbar> => fixture<LyraSelectionToolbar>(html`<lr-selection-toolbar
  open text="Selected text" style=${style} .rect=${new DOMRect(240, 200, 20, 20)}></lr-selection-toolbar>`);
const toolbar = (el: LyraSelectionToolbar): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[role="toolbar"]')!;
const controls = (el: LyraSelectionToolbar): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll('[data-action]')].map((action) => action.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!);
const placed = (el: LyraSelectionToolbar): Promise<void> => waitUntil(() => toolbar(el).hasAttribute('data-positioned'), 'toolbar placed');

it('falls back to its built-in gap when the shared space token is not a length', async () => {
  const el = await mount('--lr-space-s: nonsense');
  await placed(el);
  expect(200 - toolbar(el).getBoundingClientRect().bottom).to.be.closeTo(8, 1);
});

it('keeps roving keyboard navigation where MutationObserver is unavailable', async () => {
  const native = window.MutationObserver;
  const el = await fixture<LyraSelectionToolbar>(html`<lr-selection-toolbar text="Selected text"
    .rect=${new DOMRect(240, 200, 20, 20)}></lr-selection-toolbar>`);
  (window as { MutationObserver?: unknown }).MutationObserver = undefined;
  try {
    el.open = true;
    await el.updateComplete;
    await placed(el);
    await waitUntil(() => controls(el).filter((control) => control?.tabIndex === 0).length === 1, 'one roving stop');
  } finally {
    window.MutationObserver = native;
  }
  const [first, second] = controls(el);
  await focusByKeyboard(first!);
  await sendKeys({ press: 'ArrowRight' });
  await waitUntil(() => second!.tabIndex === 0 && second!.matches(':focus'), 'focus moved to the next action');
});
