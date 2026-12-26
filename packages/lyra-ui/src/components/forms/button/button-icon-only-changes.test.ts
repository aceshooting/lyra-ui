import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-button.js';
import type { LyraButton } from '../../lr-button.js';

const base = (el: LyraButton): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
const iconOnly = (el: LyraButton): boolean => (el as unknown as { isIconButton: boolean }).isIconButton;

describe('lr-button whose content or description changes after it rendered', () => {
  it('stops being icon-only when its icon is replaced by text, and starts again', async () => {
    const el = await fixture<LyraButton>(html`<lr-button aria-label="Add"><svg width="16" height="16"></svg></lr-button>`);
    await waitUntil(() => iconOnly(el), 'icon-only');
    el.textContent = 'Add item';
    await waitUntil(() => !iconOnly(el), 'text button');
    el.innerHTML = '<svg width="16" height="16"></svg>';
    await waitUntil(() => iconOnly(el), 'icon-only again');
  });

  it('ignores a slotchange that did not come from a slot', async () => {
    const el = await fixture<LyraButton>(html`<lr-button>Save</lr-button>`);
    el.shadowRoot!.querySelector('[part="label"]')!.dispatchEvent(new Event('slotchange', { bubbles: true }));
    await el.updateComplete;
    expect(iconOnly(el)).to.equal(false);
    expect(base(el).localName).to.equal('button');
  });

  it('follows a description added later and drops it when the button leaves the page', async () => {
    const root = await fixture<HTMLElement>(html`<div><p id="late-help">Saves the draft</p><lr-button>Save</lr-button><lr-button>Other</lr-button></div>`);
    const buttons = [...root.querySelectorAll<LyraButton>('lr-button')];
    const described = (el: LyraButton): boolean =>
      Boolean((base(el) as HTMLElement & { ariaDescribedByElements?: readonly Element[] | null }).ariaDescribedByElements?.length)
      || Boolean(base(el).getAttribute('aria-describedby'));
    for (const el of buttons) {
      await el.updateComplete;
      expect(described(el)).to.equal(false);
      el.setAttribute('aria-describedby', 'late-help');
      await waitUntil(() => described(el), 'described');
    }
    buttons[0]!.removeAttribute('aria-describedby');
    await waitUntil(() => !described(buttons[0]!), 'no longer described');
    buttons[1]!.remove();
    expect(described(buttons[1]!), 'released with the page').to.equal(false);
  });

  it('publishes the icon-button state on every icon button, whenever it mounts', async () => {
    const icon = html`<lr-button aria-label="Add"><svg width="16" height="16"></svg></lr-button>`;
    const published = (el: LyraButton): boolean => el.matches(':state(icon-button)');
    const first = await fixture<LyraButton>(icon);
    await waitUntil(() => published(first), 'first');
    const second = document.createElement('lr-button') as LyraButton;
    second.innerHTML = '<svg width="16" height="16"></svg>';
    first.after(second);
    await second.updateComplete;
    expect([iconOnly(second), published(second)], 'with its first render').to.deep.equal([true, true]);
    second.textContent = 'Add item';
    await waitUntil(() => !published(second), 'text button');
  });
});
