// A whitespace-only label never becomes an empty popup or menu name.
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-popover.js';
import '../../lr-dropdown.js';
import '../../lr-context-menu.js';
import '../../lr-tooltip.js';
import type { LyraTooltip } from '../../lr-tooltip.js';

const popupName = (host: Element): string | null => {
  const root = host.shadowRoot!.querySelector('lr-menu')?.shadowRoot ?? host.shadowRoot!;
  return root.querySelector('[role="menu"], [role="dialog"]')?.getAttribute('aria-label') ?? null;
};

describe('blank popup and menu labels', () => {
  it('popover and dropdown fall back to the localized default', async () => {
    const popover = await fixture<Element>(
      html`<lr-popover aria-label="   " popup-role="dialog"><button slot="trigger">x</button></lr-popover>`,
    );
    expect(popupName(popover)).to.equal('Popover');
    const dropdown = await fixture<Element>(
      html`<lr-dropdown aria-label="   "><button slot="trigger">x</button></lr-dropdown>`,
    );
    expect(popupName(dropdown)).to.equal('Menu');
  });

  it('context-menu falls back to the localized default', async () => {
    const menu = await fixture<Element>(html`<lr-context-menu label="   "></lr-context-menu>`);
    const inner = menu.shadowRoot!.querySelector('lr-dropdown')!;
    await (inner as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    expect(popupName(inner)).to.equal('Menu');
  });
});

it('treats a blank aria-label on lr-tooltip as absent for the popup name and the trigger description', async () => {
  const el = await fixture<LyraTooltip>(html`<lr-tooltip aria-label="   "><button slot="trigger">Save</button>Saves <a href="#x">the draft</a></lr-tooltip>`);
  el.open = true;
  const popup = () => el.shadowRoot!.querySelector('[part~="popup"]')!;
  const description = () => el.querySelector('[data-lyra-tooltip-description]')?.textContent?.replace(/\s+/g, ' ');
  await waitUntil(() => popup().getAttribute('role') === 'dialog', 'the link makes the popup a dialog');
  expect(popup().getAttribute('aria-label')).to.equal('Popover');
  expect(description()).to.equal('Saves the draft');
  el.setAttribute('aria-label', 'Draft help');
  el.requestUpdate();
  await el.updateComplete;
  expect(popup().getAttribute('aria-label')).to.equal('Draft help');
  el.setAttribute('aria-label', '');
  el.requestUpdate();
  await el.updateComplete;
  expect(popup().getAttribute('aria-label'), 'an empty label stays the explicit opt-out').to.equal('');
});
