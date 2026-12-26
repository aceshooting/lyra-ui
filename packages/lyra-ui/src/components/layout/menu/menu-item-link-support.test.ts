import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-menu-item.js';
import '../../lr-dropdown-item.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import '../../lr-menu.js';
import type { LyraMenu } from '../../lr-menu.js';
import { fixtureInMenu, fixtureInOwnedMenu, MenuItemLabelForwardWrapper } from '../../../../test/menu-item-fixtures.js';

if (!customElements.get('menu-item-label-forward-wrapper')) {
  customElements.define(
    'menu-item-label-forward-wrapper',
    MenuItemLabelForwardWrapper
  );
}

/**
 * Regression: a migrated <lr-dropdown-item href="..."> (or a plain <lr-menu-item href="...">)
 * previously rendered as a plain non-navigating row -- href/target/rel/download were declared
 * nowhere in the class, so clicking or pressing Enter/Space never navigated. `[part="base"]` now
 * renders as a real anchor for a safe href, mirroring `wa-dropdown-item`'s link-item support and
 * `lr-button`'s resolvedRel guard.
 */
describe('lr-menu-item link support (href/target/rel/download)', () => {
  function base(item: LyraMenuItem): HTMLElement {
    return item.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
  }

  it('renders [part="base"] as a real anchor for a safe href', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com/docs">Docs</lr-menu-item>`
    );
    const el = base(item);
    expect(el.tagName).to.equal('A');
    expect(el.getAttribute('href')).to.equal('https://example.com/docs');
    // The host stays the sole roving-tabindex target -- the inner anchor must not add a second
    // sequential-focus stop.
    expect(el.getAttribute('tabindex')).to.equal('-1');
  });

  it('falls back to a plain span for an unset href', async () => {
    const item = await fixtureInMenu(html`<lr-menu-item>Rename</lr-menu-item>`);
    expect(base(item).tagName).to.equal('SPAN');
    expect(item.isLinkItem).to.equal(false);
  });

  it('falls back to a plain span for an unsafe href', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="javascript:alert(1)">Bad</lr-menu-item>`
    );
    expect(base(item).tagName).to.equal('SPAN');
    expect(item.isLinkItem).to.equal(false);
  });

  it('force-adds noopener noreferrer whenever target is set, merging author rel', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com" target="_blank" rel="me"
        >Profile</lr-menu-item
      >`
    );
    expect(base(item).getAttribute('rel')).to.equal('me noopener noreferrer');
  });

  it('strips an author-supplied opener token', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com" rel="opener">Profile</lr-menu-item>`
    );
    expect(base(item).hasAttribute('rel')).to.equal(false);
  });

  it('strips opener in any letter case and de-duplicates rel tokens, matching lr-button', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com" rel="OPENER me Opener me nofollow"
        >Profile</lr-menu-item
      >`
    );
    expect(base(item).getAttribute('rel')).to.equal('me nofollow');

    item.target = '_blank';
    item.rel = 'noopener me noopener';
    await item.updateComplete;
    expect(base(item).getAttribute('rel')).to.equal('noopener me noreferrer');
  });

  it('renders download on the anchor', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com/file.csv" download="data.csv"
        >Export</lr-menu-item
      >`
    );
    expect(base(item).getAttribute('download')).to.equal('data.csv');
  });

  it('reflects a bare download request and omits the anchor name without a label', async () => {
    const item = await fixtureInMenu(html`<lr-menu-item href="/file.csv" download></lr-menu-item>`);
    expect(base(item).tagName).to.equal('A');
    expect(base(item).getAttribute('download')).to.equal('');
    expect(base(item).hasAttribute('aria-label')).to.equal(false);

    item.textContent = 'Export records';
    await waitUntil(() => base(item).getAttribute('aria-label') === 'Export records');
    item.download = undefined;
    await item.updateComplete;
    expect(base(item).hasAttribute('download')).to.equal(false);
    expect(base(item).getAttribute('href')).to.equal('/file.csv');
    expect(base(item).getAttribute('aria-label')).to.equal('Export records');
  });

  it('stops downloading when the download attribute is removed', async () => {
    const item = await fixtureInMenu(html`<lr-menu-item href="mailto:hello@example.com" download>Email</lr-menu-item>`);
    expect(base(item).tagName).to.not.equal('A');
    item.removeAttribute('download');
    await item.updateComplete;
    expect(base(item).tagName).to.equal('A');
    expect(base(item).getAttribute('href')).to.equal('mailto:hello@example.com');
    expect(base(item).hasAttribute('download')).to.equal(false);
  });

  it('drops a mailto: href when download is set, narrowing the safe-scheme allowlist', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="mailto:a@b.com" download="x">Email</lr-menu-item>`
    );
    expect(base(item).tagName).to.equal('SPAN');
  });

  it('forwards host click() to a real click on the anchor', async () => {
    const item = await fixtureInMenu(
      html`<lr-menu-item href="https://example.com/docs">Docs</lr-menu-item>`
    );
    const anchor = base(item) as HTMLAnchorElement;
    let clicked = false;
    anchor.addEventListener('click', (e) => {
      clicked = true;
      e.preventDefault();
    });
    item.click();
    expect(clicked).to.equal(true);
  });

  it("still fires the owning menu's lr-select for a link item", async () => {
    const { menu, item } = await fixtureInOwnedMenu(
      html`<lr-menu-item value="docs" href="https://example.com/docs">Docs</lr-menu-item>`
    );
    const anchor = base(item) as HTMLAnchorElement;
    anchor.addEventListener('click', (e) => e.preventDefault());
    const selectPromise = oneEvent(menu, 'lr-select');
    item.click();
    const event = (await selectPromise) as CustomEvent<{ item: LyraMenuItem }>;
    expect(event.detail.item === item).to.be.true;
  });

  it('lr-dropdown-item inherits href/target/rel/download link-item support', async () => {
    const wrapper = (await fixture(
      html`<div role="menu" aria-label="Actions">
        <lr-dropdown-item href="https://example.com/docs" target="_blank"
          >Docs</lr-dropdown-item
        >
      </div>`
    )) as HTMLElement;
    const item = wrapper.querySelector('lr-dropdown-item') as LyraMenuItem;
    const el = base(item);
    expect(el.tagName).to.equal('A');
    expect(el.getAttribute('href')).to.equal('https://example.com/docs');
    expect(el.getAttribute('rel')).to.equal('noopener noreferrer');
  });
});

describe('collecting already-slotted icon/details/suffix content without relying on the initial slotchange', () => {
  function buildItem(): LyraMenuItem {
    const el = document.createElement('lr-menu-item') as LyraMenuItem;
    const icon = document.createElement('span');
    icon.slot = 'icon';
    icon.textContent = '★';
    const details = document.createElement('span');
    details.slot = 'details';
    details.textContent = '⌘K';
    const suffix = document.createElement('span');
    suffix.slot = 'suffix';
    suffix.textContent = '›';
    el.append(icon, document.createTextNode('Duplicate'), details, suffix);
    return el;
  }

  it('shows the icon/details/suffix parts when the initial slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow every such event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to each `<slot>` itself,
    // before that slot's own bubble-phase `@slotchange` binding ever sees it. Unlike the
    // single-slot select/combobox case this component renders several named slots (icon, prefix,
    // details, suffix, ...), each firing its own initial event, so this listener stays armed for
    // the whole window rather than using `{ once: true }`.
    const el = buildItem();
    document.body.append(el);
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true }
    );
    try {
      await el.updateComplete;
      // Give every real initial slotchange (queued around slot assignment) time to arrive and be
      // swallowed, so the assertions below only see whatever `firstUpdated()` alone collected.
      await waitUntil(() => intercepted > 0, 'the initial slotchange never fired');
      expect(
        intercepted,
        "a real browser does fire each rendered slot's initial slotchange -- this test suppresses all of them to reproduce happy-dom, which fires none"
      ).to.be.greaterThan(0);
      const iconPart = el.shadowRoot!.querySelector('[part~="icon"]') as HTMLElement;
      const detailsPart = el.shadowRoot!.querySelector('[part="details"]') as HTMLElement;
      const suffixPart = el.shadowRoot!.querySelector('[part~="suffix"]') as HTMLElement;
      expect(
        iconPart.hasAttribute('hidden'),
        "firstUpdated() collected the already-slotted icon with no slotchange ever reaching the component's own listener"
      ).to.equal(false);
      expect(detailsPart.hasAttribute('hidden'), 'details part shown from firstUpdated() collection').to.equal(
        false
      );
      expect(suffixPart.hasAttribute('hidden'), 'suffix part shown from firstUpdated() collection').to.equal(
        false
      );
    } finally {
      el.remove();
    }
  });

  it('is idempotent: real initial slotchanges landing on top of the firstUpdated() collection do not flip any part back to hidden', async () => {
    // No interception here -- both `firstUpdated()`'s own collection and the real, un-suppressed
    // initial `slotchange` events fire for the same batch. The diagnostic listener below proves
    // the real firing actually happened, so this test exercises the double-invocation path it
    // claims to, rather than accidentally passing because the browser never fired the events (or
    // fixture timing let `firstUpdated()` win a race that never actually repeats).
    const el = buildItem();
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener('slotchange', () => realSlotchangeCount++, { capture: true });
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the initial slotchange never fired');
      expect(
        realSlotchangeCount,
        'the real initial slotchange(s) must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      const iconPart = el.shadowRoot!.querySelector('[part~="icon"]') as HTMLElement;
      const detailsPart = el.shadowRoot!.querySelector('[part="details"]') as HTMLElement;
      const suffixPart = el.shadowRoot!.querySelector('[part~="suffix"]') as HTMLElement;
      expect(iconPart.hasAttribute('hidden')).to.equal(false);
      expect(detailsPart.hasAttribute('hidden')).to.equal(false);
      expect(suffixPart.hasAttribute('hidden')).to.equal(false);
    } finally {
      el.remove();
    }
  });
});

describe('lr-menu-item-change-request and its retired lr-menu-item-change alias', () => {
  for (const tagName of ['lr-menu-item', 'lr-dropdown-item'] as const) {

    async function checkboxItem(): Promise<{ menu: LyraMenu; item: LyraMenuItem }> {
      const menu = document.createElement('lr-menu') as LyraMenu;
      menu.label = 'Actions';
      const item = document.createElement(tagName) as LyraMenuItem;
      item.type = 'checkbox';
      item.value = 'wrap';
      item.textContent = 'Wrap text';
      menu.append(item);
      await fixture(html`<div>${menu}</div>`);
      await item.updateComplete;
      return { menu, item };
    }

    it(`${tagName}: fires only the canonical request with its cancelable detail`, async () => {
      const { item } = await checkboxItem();
      const seen: CustomEvent<{ value: string; checked: boolean }>[] = [];
      const record = (event: Event) =>
        seen.push(event as CustomEvent<{ value: string; checked: boolean }>);
      item.addEventListener('lr-menu-item-change-request', record);
      item.addEventListener('lr-menu-item-change', record);
      item.select();
      expect(seen.map((event) => event.type)).to.deep.equal([
        'lr-menu-item-change-request',
      ]);
      expect(seen.map((event) => JSON.stringify(event.detail))).to.deep.equal([
        JSON.stringify({ value: 'wrap', checked: true }),
      ]);
      expect(seen.map((event) => [event.cancelable, event.bubbles, event.composed])).to.deep.equal([
        [true, true, true],
      ]);
      expect(item.checked).to.equal(true);
    });

    it(`${tagName}: vetoes through the canonical request`, async () => {
      const { item } = await checkboxItem();
      let aliasPrevented: boolean | undefined;
      item.addEventListener('lr-menu-item-change-request', (event) => event.preventDefault());
      item.addEventListener('lr-menu-item-change', (event) => {
        aliasPrevented = event.defaultPrevented;
      });
      item.select();
      expect(item.checked).to.equal(false);
      expect(aliasPrevented, 'the retired event is absent').to.equal(undefined);
    });

    it(`${tagName}: ignores the retired listener during a radio proposal`, async () => {
      const results: boolean[] = [];
      for (let index = 0; index < 2; index += 1) {
        const { item } = await checkboxItem();
        item.type = 'radio';
        await item.updateComplete;
        item.addEventListener('lr-menu-item-change', (event) => event.preventDefault());
        item.select();
        results.push(item.checked);
      }
      expect(results).to.deep.equal([true, true]);
    });

    it(`${tagName}: does not notify a retired event listener`, async () => {
      const { item } = await checkboxItem();
      let observed = 0;
      item.addEventListener('lr-menu-item-change', () => (observed += 1));
      item.select();
      expect(observed).to.equal(0);
      expect(item.checked).to.equal(true);
    });
  }
});

describe('lr-dropdown-item spinner part names', () => {
  it('names the loading spinner spinner-base without spinner__base', async () => {
    const el = (await fixture(
      html`<lr-dropdown-item loading>Saving</lr-dropdown-item>`
    )) as LyraMenuItem;
    const spinner = el.shadowRoot!.querySelector<HTMLElement>('[part~="spinner-base"]');
    expect(spinner).to.exist;
    expect(spinner!.getAttribute('part')!.split(' ')).to.include.members([
      'spinner',
      'spinner-base',
    ]);
    expect(spinner!.getAttribute('part')!.split(' ')).to.not.include('spinner__base');
  });

  it('keeps lr-menu-item on its mirrored spinner__base name only', async () => {
    const el = (await fixture(
      html`<lr-menu-item loading>Saving</lr-menu-item>`
    )) as LyraMenuItem;
    const spinner = el.shadowRoot!.querySelector<HTMLElement>('[part~="spinner"]');
    expect(spinner!.getAttribute('part')).to.equal('spinner spinner__base');
  });

  it('swallows direct [part="base"] clicks while disabled or loading for both button and link shapes', async () => {
    for (const mode of ['disabled', 'loading'] as const) {
      for (const href of ['', 'https://example.test/docs'] as const) {
        const wrapper = await fixture<HTMLElement>(html`<div role="menu" aria-label="Actions">
          <lr-menu-item ?disabled=${mode === 'disabled'} ?loading=${mode === 'loading'} href=${href}>Docs</lr-menu-item>
        </div>`);
        const item = wrapper.querySelector<LyraMenuItem>('lr-menu-item')!;
        const base = item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
        let parentClicks = 0;
        wrapper.addEventListener('click', () => { parentClicks += 1; });
        const click = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
        base.dispatchEvent(click);
        expect(click.defaultPrevented, `${mode}/${href || 'span'} prevented`).to.equal(true);
        expect(parentClicks, `${mode}/${href || 'span'} did not bubble`).to.equal(0);
      }
    }
  });

  it('skips the firstUpdated slot-sync microtask when disconnected immediately', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const item = document.createElement('lr-menu-item') as LyraMenuItem;
    item.textContent = 'Transient';
    wrapper.append(item);
    await item.updateComplete;
    item.remove();
    await Promise.resolve();
    expect(item.isConnected).to.equal(false);
  });
});
