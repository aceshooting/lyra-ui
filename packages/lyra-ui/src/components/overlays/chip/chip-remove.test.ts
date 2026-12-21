import { fixture, expect, html, nextFrame, oneEvent } from '@open-wc/testing';
import '../../lr-chip.js';
import type { LyraChip } from '../../lr-chip.js';

describe('remove affordance', () => {
  it('is not rendered by default (removable=false)', async () => {
    const el = (await fixture(html`<lr-chip>Tag</lr-chip>`)) as LyraChip;
    expect((el.shadowRoot!.querySelector('[part="remove-button"]')) == null).to.be.true;
  });

  it('renders once removable is true', async () => {
    const el = (await fixture(html`<lr-chip removable>Tag</lr-chip>`)) as LyraChip;
    expect(el.shadowRoot!.querySelector('[part="remove-button"]')).to.exist;
  });

  it('has an aria-label of "Remove {label text}" derived from the default slot', async () => {
    const el = (await fixture(html`<lr-chip removable>research</lr-chip>`)) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Remove research');
  });

  it('renders a per-instance .strings override in the remove button accessible name', async () => {
    const el = (await fixture(html`
      <lr-chip
        removable
        .strings=${{ removeWithContext: 'Retirer {label}' }}
      >research</lr-chip>
    `)) as LyraChip;
    const btn = el.shadowRoot!.querySelector<HTMLElement>(
      '[part="remove-button"]',
    );

    expect(btn !== null).to.be.true;
    expect(btn?.getAttribute('aria-label')).to.equal('Retirer research');
  });

  it('keeps a host label on a group while giving the remove action a purpose-specific name', async () => {
    const el = (await fixture(
      html`<lr-chip removable aria-label="Delete research filter">research</lr-chip>`,
    )) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    expect(el.getAttribute('role')).to.equal('group');
    expect(btn.getAttribute('aria-label')).to.equal('Remove research');
    expect(el.textContent!.trim()).to.equal('research');

    el.removeAttribute('role');
    await Promise.resolve();
    expect(el.getAttribute('role')).to.equal('group');
    el.setAttribute('role', 'region');
    await Promise.resolve();
    expect(el.getAttribute('role')).to.equal('region');
  });

  it('excludes start-slot text from the computed remove-button label', async () => {
    const el = (await fixture(
      html`<lr-chip removable><span slot="start">●</span>research</lr-chip>`,
    )) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Remove research');
  });

  // Slot *reassignment* (as opposed to insertion or removal) is its own path into the derived
  // action name: the chip reaches it through both its `slotchange` listener and the `'slot'`
  // entry its label observer adds to the shared accessible-text attribute filter.
  it('re-derives the remove-button label when a child moves between the default and start slots', async () => {
    const el = (await fixture(html`<lr-chip removable>research</lr-chip>`)) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    const badge = document.createElement('span');
    badge.textContent = 'beta';
    el.append(badge);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await el.updateComplete;
    expect(btn.getAttribute('aria-label')).to.equal('Remove research beta');

    badge.setAttribute('slot', 'start');
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await el.updateComplete;
    expect(btn.getAttribute('aria-label')).to.equal('Remove research');

    badge.removeAttribute('slot');
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await el.updateComplete;
    expect(btn.getAttribute('aria-label')).to.equal('Remove research beta');
  });

  it('falls back to the bare "Remove" label when the default slot has no text', async () => {
    const el = (await fixture(html`<lr-chip removable><span slot="start">●</span></lr-chip>`)) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Remove');
  });

  it('never leaves a start-adornment-only toggleable chip\'s real control unnamed', async () => {
    const el = (await fixture(
      html`<lr-chip toggleable><span slot="start" aria-hidden="true">●</span></lr-chip>`,
    )) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLElement;
    expect(btn.textContent!.trim(), 'the control has no text of its own to name it').to.equal('');
    expect(btn.hasAttribute('aria-label')).to.equal(true);
    expect(btn.getAttribute('aria-label')).to.equal('Select');
    await expect(el).to.be.accessible();
  });

  it('localizes the start-only toggle fallback name through a .strings override', async () => {
    const el = (await fixture(
      html`<lr-chip toggleable .strings=${{ select: 'Sélectionner' }}><span slot="start" aria-hidden="true">●</span></lr-chip>`,
    )) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Sélectionner');
  });

  it('still prefers the chip\'s own label text over the generic toggle fallback', async () => {
    const el = (await fixture(
      html`<lr-chip toggleable><span slot="start" aria-hidden="true">●</span>Latency</lr-chip>`,
    )) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="toggle-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Latency');
  });

  it('excludes lit-html marker comments from the label when the label is an interpolated expression, not a static string', async () => {
    // A static string child (as every other case in this file uses) never
    // needs a lit-html child-part marker at all, so it can't exercise this --
    // only a real `${expr}` binding (the ordinary way a consumer would
    // interpolate a data-driven label) makes lit-html insert a marker Comment
    // node alongside the Text node in the light DOM.
    const label = 'research';
    const el = (await fixture(html`<lr-chip removable>${label}</lr-chip>`)) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    expect(btn.getAttribute('aria-label')).to.equal('Remove research');
  });

  it('uses only a closed details summary for its derived action name', async () => {
    const el = (await fixture(html`
      <lr-chip removable>
        <details>
          <summary>Visible summary</summary>
          <span>Hidden details</span>
        </details>
      </lr-chip>
    `)) as LyraChip;
    const details = el.querySelector('details')!;
    const remove = el.shadowRoot!.querySelector<HTMLElement>('[part="remove-button"]')!;
    expect(remove.getAttribute('aria-label')).to.equal('Remove Visible summary');

    details.open = true;
    await Promise.resolve();
    await el.updateComplete;
    expect(remove.getAttribute('aria-label')).to.equal('Remove Visible summary Hidden details');
  });

  it('emits lr-remove with { value: undefined } when value was never set', async () => {
    const el = (await fixture(html`<lr-chip removable>Tag</lr-chip>`)) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLButtonElement;
    setTimeout(() => btn.click());
    const ev = await oneEvent(el, 'lr-remove');
    expect(ev.detail).to.deep.equal({ value: undefined });
    expect(ev.bubbles).to.be.true;
    expect(ev.composed).to.be.true;
  });

  it('emits lr-remove with the set value', async () => {
    const el = (await fixture(html`<lr-chip removable value="tag-1">Tag</lr-chip>`)) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLButtonElement;
    setTimeout(() => btn.click());
    const ev = await oneEvent(el, 'lr-remove');
    expect(ev.detail).to.deep.equal({ value: 'tag-1' });
  });

  it('does not remove itself from the DOM on click -- it is a controlled component', async () => {
    const el = (await fixture(html`<lr-chip removable>Tag</lr-chip>`)) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLButtonElement;
    setTimeout(() => btn.click());
    await oneEvent(el, 'lr-remove');
    expect(el.isConnected).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="remove-button"]')).to.exist;
  });

  it('moves focus to the next composed action when a controlled listener removes the focused chip', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div>
        <button id="before-removed-chip">Before</button>
        <lr-chip removable>Tag</lr-chip>
        <button id="after-removed-chip">After</button>
      </div>
    `);
    const el = host.querySelector('lr-chip') as LyraChip;
    const remove = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    const after = host.querySelector<HTMLButtonElement>('#after-removed-chip')!;
    el.addEventListener('lr-remove', () => el.remove());
    remove.focus();

    remove.click();
    await Promise.resolve();

    expect(el.isConnected).to.equal(false);
    expect(el.ownerDocument.activeElement === after).to.equal(true);
  });

  it('gives the remove button the shared minimum hit area', async () => {
    const el = (await fixture(html`<lr-chip removable>Tag</lr-chip>`)) as LyraChip;
    const btn = el.shadowRoot!.querySelector('[part="remove-button"]') as HTMLElement;
    expect(getComputedStyle(btn).minInlineSize).to.equal('36px');
    expect(getComputedStyle(btn).minBlockSize).to.equal('36px');
  });
});

/**
 * Regression: an accessible name computed from slotted content must not depend on whether the
 * component currently sits inside a rendered container. A closed overlay popup, an inactive slide
 * or any `visibility: hidden` wrapper otherwise zeroes the name.
 *
 */
describe('lr-chip name stability inside a hidden container', () => {
  it('names the remove button from the label inside a visibility:hidden container', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden">
        <lr-chip removable>Bare Chip</lr-chip>
        <lr-chip removable><span>Wrapped Chip</span></lr-chip>
      </div>
    `);
    await nextFrame();
    await nextFrame();

    const names = [...el.querySelectorAll('lr-chip')].map((chip) =>
      chip.shadowRoot
        ?.querySelector('[part~="remove-button"]')
        ?.getAttribute('aria-label')
    );
    expect(names).to.deep.equal(['Remove Bare Chip', 'Remove Wrapped Chip']);
  });
});

describe('with-remove', () => {
  it('is the lr-tag spelling of removable and emits lr-remove from a localized remove button', async () => {
    const el = (await fixture(html`<lr-chip with-remove value="a">Alpha</lr-chip>`)) as LyraChip;
    expect(el.removable).to.equal(true);
    expect(el.withRemove).to.equal(true);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-button"]')!;
    expect(button.getAttribute('aria-label')).to.equal('Remove Alpha');
    const pending = oneEvent(el, 'lr-remove');
    button.click();
    const event = (await pending) as CustomEvent<{ value?: string }>;
    expect(event.detail.value).to.equal('a');
    el.withRemove = false;
    await el.updateComplete;
    expect(el.removable).to.equal(false);
    expect(el.hasAttribute('with-remove')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="remove-button"]') === null).to.equal(true);
  });
});
