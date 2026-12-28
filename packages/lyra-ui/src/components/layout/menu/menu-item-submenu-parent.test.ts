import { fixture, expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-menu-item.js';
import '../../lr-dropdown-item.js';
import type { LyraMenuItem } from '../../lr-menu-item.js';
import '../../lr-menu.js';
import type { MenuFocusTarget } from '../../lr-menu.js';
import type { LyraMenu } from '../../lr-menu.js';
import { MenuItemLabelForwardWrapper } from '../../../../test/menu-item-fixtures.js';

if (!customElements.get('menu-item-label-forward-wrapper')) {
  customElements.define(
    'menu-item-label-forward-wrapper',
    MenuItemLabelForwardWrapper
  );
}

describe('submenu parent', () => {
  const withSubmenu = () => html`
    <div role="menu" aria-label="Actions">
      <lr-menu-item value="share" id="share">
        Share
        <lr-menu slot="submenu" id="panel">
          <lr-menu-item value="email">Email</lr-menu-item>
        </lr-menu>
      </lr-menu-item>
    </div>
  `;

  const parentOf = async (): Promise<LyraMenuItem> => {
    const wrapper = (await fixture(withSubmenu())) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    return item;
  };

  const panelOf = (item: LyraMenuItem): LyraMenu =>
    item.querySelector('#panel') as LyraMenu;

  const popupOf = (item: LyraMenuItem): HTMLElement =>
    panelOf(item).shadowRoot!.querySelector('.submenu-surface') as HTMLElement;

  const settleLabel = async (item: LyraMenuItem): Promise<void> => {
    await nextFrame();
    await item.updateComplete;
  };

  const waitForPlacedPopup = async (
    popup: HTMLElement
  ): Promise<HTMLElement> => {
    for (let frame = 0; frame < 120 && popup.style.left === ''; frame += 1) {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve())
      );
    }
    expect(popup.style.left).to.not.equal('');
    return popup;
  };

  for (const [direction, edge, side] of [['ltr', 'left', 'right'], ['ltr', 'right', 'left'], ['rtl', 'right', 'left'], ['rtl', 'left', 'right']] as const) {
    it(`keeps --submenu-offset on the side where the submenu opens (${direction}, parent at the ${edge})`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div data-lr-theme-scope role="menu" aria-label="Actions" dir=${direction}
        style="position: fixed; inset-block-start: 40px; inline-size: 160px; ${edge}: 8px; --submenu-offset: 12px; --lr-transition-fast: 0ms">
        <lr-menu-item id="share">Share
          <lr-menu slot="submenu" id="panel"><lr-menu-item value="email">Email</lr-menu-item></lr-menu>
        </lr-menu-item>
      </div>`);
      const item = wrapper.querySelector<LyraMenuItem>('#share')!;
      await settleLabel(item);
      await item.openSubmenu('none');
      const popup = popupOf(item);
      const gap = (): number => {
        const box = popup.getBoundingClientRect();
        const row = item.getBoundingClientRect();
        return side === 'right' ? box.left - row.right : row.left - box.right;
      };
      await waitUntil(() => Math.abs(gap() - 12) < 1.5, `the submenu never opened 12px to the ${side}`);
      expect(popup.dataset['side']).to.equal(side);
    });
  }

  it('normalizes a submenu parent to a plain menuitem without discarding its authored checkbox mode', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div role="menu">
      <lr-menu-item id="mode-parent" type="checkbox">
        More
        <lr-menu slot="submenu"
          ><lr-menu-item value="child">Child</lr-menu-item></lr-menu
        >
      </lr-menu-item>
    </div>`);
    const item = wrapper.querySelector<LyraMenuItem>('#mode-parent')!;
    await item.updateComplete;
    expect(item.type).to.equal('checkbox');
    expect(item.getAttribute('role')).to.equal('menuitem');
    expect(item.hasAttribute('aria-checked')).to.equal(false);
    expect(item.getAttribute('aria-haspopup')).to.equal('menu');

    item.querySelector('[slot="submenu"]')!.remove();
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    await item.updateComplete;
    expect(item.getAttribute('role')).to.equal('menuitemcheckbox');
    expect(item.getAttribute('aria-checked')).to.equal('false');
  });

  it('reports hasSubmenu and renders BOTH aria-expanded states, never omitting the attribute', async () => {
    const item = await parentOf();
    expect(item.hasSubmenu).to.equal(true);
    expect(item.getAttribute('aria-haspopup')).to.equal('menu');
    // Closed must render "false" -- a `?aria-expanded=` style omission is never
    // correct for a stateful role.
    expect(item.getAttribute('aria-expanded')).to.equal('false');

    await item.openSubmenu('none');
    expect(item.submenuOpen).to.equal(true);
    expect(item.getAttribute('aria-expanded')).to.equal('true');
    expect(getComputedStyle(popupOf(item)).visibility).to.equal('visible');

    item.closeSubmenu();
    await item.updateComplete;
    expect(item.submenuOpen).to.equal(false);
    expect(item.getAttribute('aria-expanded')).to.equal('false');
    expect(item.submenuOpen).to.equal(false);
  });

  it('returns promises from submenu methods and settles them after the reflected state', async () => {
    const item = await parentOf();
    const opening = item.openSubmenu('none');
    expect(opening).to.be.instanceOf(Promise);
    await opening;
    expect(item.submenuOpen).to.equal(true);
    expect(item.getAttribute('submenu-open')).to.equal('');

    const closing = item.closeSubmenu();
    expect(closing).to.be.instanceOf(Promise);
    await closing;
    expect(item.submenuOpen).to.equal(false);
    expect(item.hasAttribute('submenu-open')).to.equal(false);
  });

  it('routes direct submenuOpen writes through the async submenu lifecycle', async () => {
    const item = await parentOf();
    item.submenuOpen = true;
    await item.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(item.submenuOpen).to.equal(true);

    item.submenuOpen = false;
    await item.updateComplete;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(item.submenuOpen).to.equal(false);
  });

  it('retires an open replaced submenu and attaches the replacement closed', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item id="share" value="share">
          Share
          <lr-menu id="old-panel" slot="submenu"
            ><lr-menu-item value="old">Old</lr-menu-item></lr-menu
          >
          <lr-menu id="replacement-panel" slot="retired"
            ><lr-menu-item value="new">New</lr-menu-item></lr-menu
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector<LyraMenuItem>('#share')!;
    const oldPanel = wrapper.querySelector<LyraMenu>('#old-panel')!;
    const replacement = wrapper.querySelector<LyraMenu>('#replacement-panel')!;
    await item.updateComplete;
    await item.openSubmenu('none');
    expect(item.submenuOpen).to.equal(true);
    oldPanel.slot = 'retired';
    replacement.slot = 'submenu';
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await item.updateComplete;

    expect(oldPanel.isConnected).to.equal(true);
    expect(
      oldPanel.shadowRoot!.querySelector('.submenu-surface') === null
    ).to.equal(true);
    expect(
      replacement.shadowRoot!.querySelector('.submenu-surface') !== null
    ).to.equal(true);
    expect(item.submenuOpen).to.equal(false);
    expect(item.getAttribute('aria-expanded')).to.equal('false');
  });

  it('does not let a stale close continuation overwrite an opened replacement', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item id="share" value="share">
          Share
          <lr-menu id="old-panel" slot="submenu"
            ><lr-menu-item value="old">Old</lr-menu-item></lr-menu
          >
          <lr-menu id="replacement-panel" slot="retired"
            ><lr-menu-item value="new">New</lr-menu-item></lr-menu
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector<LyraMenuItem>('#share')!;
    const oldPanel = wrapper.querySelector<LyraMenu>('#old-panel')!;
    const replacement = wrapper.querySelector<LyraMenu>('#replacement-panel')!;
    await item.updateComplete;
    await item.openSubmenu('none');
    const closing = item.closeSubmenu();
    oldPanel.slot = 'retired';
    replacement.slot = 'submenu';
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await item.updateComplete;
    await item.openSubmenu('none');
    await closing;
    await item.updateComplete;

    expect(
      oldPanel.shadowRoot!.querySelector('.submenu-surface') === null
    ).to.equal(true);
    expect(
      replacement.shadowRoot!.querySelector('.submenu-surface.open') !== null
    ).to.equal(true);
    expect(item.submenuOpen).to.equal(true);
    expect(item.getAttribute('aria-expanded')).to.equal('true');
  });

  it('renders the mapped --submenu-offset default and responds live to an override', async () => {
    const wrapper = (await fixture(html`
      <div
        role="menu"
        aria-label="Actions"
        style="position: fixed; inset-block-start: 8rem; inset-inline-start: 15rem; inline-size: 8rem;"
      >
        <lr-menu-item value="share" id="share">
          Share
          <lr-menu slot="submenu" id="panel">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    await item.openSubmenu('none');
    const popup = await waitForPlacedPopup(popupOf(item));
    const renderedOffset = (): number =>
      popup.getBoundingClientRect().left - item.getBoundingClientRect().right;

    expect(renderedOffset()).to.be.closeTo(-2, 1);

    item.style.setProperty('--submenu-offset', '12px');
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    expect(renderedOffset()).to.be.closeTo(12, 1);
  });

  it('mirrors --submenu-offset under RTL so negative values still overlap', async () => {
    const wrapper = (await fixture(html`
      <div
        dir="rtl"
        role="menu"
        aria-label="Actions"
        style="position: fixed; inset-block-start: 8rem; inset-inline-start: 15rem; inline-size: 8rem;"
      >
        <lr-menu-item value="share" id="share">
          Share
          <lr-menu slot="submenu" id="panel">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    await item.openSubmenu('none');
    const popup = await waitForPlacedPopup(popupOf(item));
    const renderedOffset = (): number =>
      item.getBoundingClientRect().left - popup.getBoundingClientRect().right;

    expect(renderedOffset()).to.be.closeTo(-2, 1);

    item.style.setProperty('--submenu-offset', '12px');
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );
    expect(renderedOffset()).to.be.closeTo(12, 1);
  });

  it('accepts direct dropdown items in the submenu slot as well as a nested lr-menu', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item id="share">
          Share
          <lr-dropdown-item slot="submenu" value="email"
            >Email</lr-dropdown-item
          >
          <lr-dropdown-item slot="submenu" value="copy"
            >Copy link</lr-dropdown-item
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    expect(item.hasSubmenu).to.equal(true);
    await item.openSubmenu('first');
    expect(item.submenuOpen).to.equal(true);
    expect(
      (document.activeElement as HTMLElement).getAttribute('value')
    ).to.equal('email');
    expect(
      item.shadowRoot!.querySelector('[part~="submenu"]')?.localName
    ).to.equal('lr-menu');
  });

  it('applies --submenu-offset to the generated direct-item submenu too', async () => {
    const wrapper = (await fixture(html`
      <div
        role="menu"
        aria-label="Actions"
        style="position: fixed; inset-block-start: 8rem; inset-inline-start: 15rem; inline-size: 8rem;"
      >
        <lr-menu-item id="share">
          Share
          <lr-dropdown-item slot="submenu" value="email"
            >Email</lr-dropdown-item
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    await item.openSubmenu('none');
    const panel = item.shadowRoot!.querySelector(
      '[data-generated-submenu]'
    ) as HTMLElement;
    const popup = await waitForPlacedPopup(
      panel.shadowRoot!.querySelector('.submenu-surface') as HTMLElement
    );

    expect(
      popup.getBoundingClientRect().left - item.getBoundingClientRect().right
    ).to.be.closeTo(-2, 1);
  });

  it('leaves a plain item with no submenu ARIA at all', async () => {
    const el = (await fixture(
      html`<lr-menu-item value="rename">Rename</lr-menu-item>`
    )) as LyraMenuItem;
    expect(el.hasSubmenu).to.equal(false);
    expect(el.hasAttribute('aria-haspopup')).to.equal(false);
    expect(el.hasAttribute('aria-expanded')).to.equal(false);
    expect(
      el.shadowRoot!.querySelector('[part="submenu-icon"]') === null
    ).to.equal(true);
  });

  it('renders the submenu chevron part only for a submenu parent', async () => {
    const item = await parentOf();
    expect(
      item.shadowRoot!.querySelector('[part="submenu-icon"]') === null
    ).to.equal(false);
  });

  it('opens the submenu on activation without any public child selection event', async () => {
    const item = await parentOf();
    let selects = 0;
    item.addEventListener('lr-menu-item-select', () => {
      selects += 1;
    });
    item.click();
    await item.updateComplete;
    expect(selects).to.equal(0);
    expect(item.submenuOpen).to.equal(true);
  });

  it('names itself and its panel from its own label text, so an open submenu never leaks into the name', async () => {
    const item = await parentOf();
    // Without this, name-from-content walks into the (now visible) submenu and
    // the item announces "Share Email".
    expect(item.getAttribute('aria-label')).to.equal('Share');
    expect(panelOf(item).getAttribute('aria-label')).to.equal('Share');
  });

  it('keeps its typeahead, host name, and submenu name synchronized with an in-place label edit', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item value="share" id="share">
          <span id="label">Share</span>
          <lr-menu slot="submenu" id="panel">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    const panel = wrapper.querySelector('#panel') as HTMLElement;
    await item.updateComplete;

    wrapper.querySelector('#label')!.textContent = 'Distribute';
    await Promise.resolve();
    await item.updateComplete;

    expect(item.getTextLabel()).to.equal('Distribute');
    expect(item.getAttribute('aria-label')).to.equal('Distribute');
    expect(panel.getAttribute('aria-label')).to.equal('Distribute');
  });

  it('keeps a consumer name on a plain item while its visual label stays live', async () => {
    const item = (await fixture(html`
      <lr-menu-item value="rename" aria-label="Rename document">
        <span id="label">Rename</span>
      </lr-menu-item>
    `)) as LyraMenuItem;
    const label = item.querySelector<HTMLElement>('#label')!;
    await item.updateComplete;

    expect(item.getAttribute('aria-label')).to.equal('Rename document');
    label.textContent = 'Rename copy';
    await settleLabel(item);

    expect(item.getTextLabel()).to.equal('Rename copy');
    expect(item.getAttribute('aria-label')).to.equal('Rename document');
  });

  it('keeps an authored aria-labelledby authoritative on a plain item', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <span id="rename-document-name">Rename document</span>
        <lr-menu-item id="rename" value="rename"
          ><span id="label">Rename</span></lr-menu-item
        >
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector<LyraMenuItem>('#rename')!;
    const label = wrapper.querySelector<HTMLElement>('#label')!;
    await item.updateComplete;
    expect(item.getAttribute('aria-label')).to.equal('Rename');

    item.setAttribute('aria-labelledby', 'rename-document-name');
    await settleLabel(item);
    expect(item.hasAttribute('aria-label')).to.equal(false);
    expect(item.getTextLabel()).to.equal('Rename');

    label.textContent = 'Rename copy';
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Rename copy');
    expect(item.hasAttribute('aria-label')).to.equal(false);

    item.removeAttribute('aria-labelledby');
    await settleLabel(item);
    expect(item.getAttribute('aria-label')).to.equal('Rename copy');
  });

  it('excludes accessibility-hidden label branches while retaining restored-visibility descendants', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions" id="wrapper">
        <lr-menu-item value="share" id="share">
          <span id="decorative" aria-hidden=" TRUE ">Decorative</span>
          <span id="hidden" hidden>Hidden</span>
          <span id="css-hidden" style="display: none">CSS hidden</span>
          <span style="visibility: hidden"
            >Invisible <span style="visibility: visible">Exposed</span></span
          >
          <span id="label">Share</span>
          <lr-menu slot="submenu" id="panel">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    const panel = wrapper.querySelector('#panel') as HTMLElement;
    await item.updateComplete;

    expect(item.getTextLabel()).to.equal('Exposed Share');
    expect(item.getAttribute('aria-label')).to.equal('Exposed Share');
    expect(panel.getAttribute('aria-label')).to.equal('Exposed Share');

    wrapper.querySelector('#label')!.setAttribute('aria-hidden', 'true');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Exposed');
    expect(item.getAttribute('aria-label')).to.equal('Exposed');
    expect(panel.getAttribute('aria-label')).to.equal('Exposed');

    wrapper.querySelector('#hidden')!.removeAttribute('hidden');
    wrapper
      .querySelector<HTMLElement>('#css-hidden')!
      .style.removeProperty('display');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Hidden CSS hidden Exposed');
    expect(item.getAttribute('aria-label')).to.equal(
      'Hidden CSS hidden Exposed'
    );
    expect(panel.getAttribute('aria-label')).to.equal(
      'Hidden CSS hidden Exposed'
    );

    wrapper.style.display = 'none';
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('');
    // No label text means no attribute at all: an empty `aria-label` is authoritative and would
    // suppress the row's own content-derived name instead of deferring to it.
    expect(item.getAttribute('aria-label')).to.equal(null);
    expect(panel.getAttribute('aria-label')).to.equal(null);

    wrapper.style.removeProperty('display');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Hidden CSS hidden Exposed');
    expect(item.getAttribute('aria-label')).to.equal(
      'Hidden CSS hidden Exposed'
    );
    expect(panel.getAttribute('aria-label')).to.equal(
      'Hidden CSS hidden Exposed'
    );
  });

  it('observes flattened label text projected through a forwarding slot', async () => {
    const wrapper = (await fixture(html`
      <menu-item-label-forward-wrapper>
        <span id="label">Share</span>
      </menu-item-label-forward-wrapper>
    `)) as MenuItemLabelForwardWrapper;
    const item = wrapper.shadowRoot!.querySelector('#item') as LyraMenuItem;
    const panel = wrapper.shadowRoot!.querySelector('#panel') as HTMLElement;
    await item.updateComplete;
    await Promise.resolve();

    expect(item.getTextLabel()).to.equal('Share');
    expect(item.getAttribute('aria-label')).to.equal('Share');
    expect(panel.getAttribute('aria-label')).to.equal('Share');

    wrapper.querySelector('#label')!.textContent = 'Send';
    await Promise.resolve();
    await item.updateComplete;

    expect(item.getTextLabel()).to.equal('Send');
    expect(item.getAttribute('aria-label')).to.equal('Send');
    expect(panel.getAttribute('aria-label')).to.equal('Send');

    const replacement = document.createElement('span');
    replacement.textContent = 'Distribute';
    wrapper.querySelector('#label')!.replaceWith(replacement);
    await Promise.resolve();
    await item.updateComplete;

    expect(item.getTextLabel()).to.equal('Distribute');
    expect(item.getAttribute('aria-label')).to.equal('Distribute');
    expect(panel.getAttribute('aria-label')).to.equal('Distribute');

    replacement.setAttribute('aria-hidden', ' TRUE ');
    await settleLabel(item);
    expect(
      item.getTextLabel(),
      'a hidden assignment does not expose the forwarding fallback'
    ).to.equal('');
    // Computed-empty is an absent attribute, not `aria-label=""` -- see the note above.
    expect(item.getAttribute('aria-label')).to.equal(null);
    expect(panel.getAttribute('aria-label')).to.equal(null);

    replacement.removeAttribute('aria-hidden');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Distribute');

    const forwardingSlot = item.querySelector('slot')!;
    forwardingSlot.setAttribute('aria-hidden', 'true');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('');
    // No label text means no attribute at all: an empty `aria-label` is authoritative and would
    // suppress the row's own content-derived name instead of deferring to it.
    expect(item.getAttribute('aria-label')).to.equal(null);
    expect(panel.getAttribute('aria-label')).to.equal(null);

    forwardingSlot.removeAttribute('aria-hidden');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Distribute');

    wrapper.style.display = 'none';
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('');
    wrapper.style.removeProperty('display');
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Distribute');

    wrapper.replaceChildren();
    await settleLabel(item);
    expect(item.getTextLabel()).to.equal('Forwarded fallback');
    expect(item.getAttribute('aria-label')).to.equal('Forwarded fallback');
    expect(panel.getAttribute('aria-label')).to.equal('Forwarded fallback');
  });

  it('lets a consumer-supplied aria-label win over the computed one', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item value="share" id="share" aria-label="Share with someone">
          Share
          <lr-menu slot="submenu" id="panel"
            ><lr-menu-item value="email">Email</lr-menu-item></lr-menu
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    await item.updateComplete;
    expect(item.getAttribute('aria-label')).to.equal('Share with someone');
  });

  it('hands live computed-name ownership to later consumer item and panel labels', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item value="share" id="share">
          <span id="label">Share</span>
          <lr-menu slot="submenu" id="panel"
            ><lr-menu-item value="email">Email</lr-menu-item></lr-menu
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    const panel = wrapper.querySelector('#panel') as HTMLElement;
    await item.updateComplete;

    item.setAttribute('aria-label', 'Share with someone');
    panel.setAttribute('aria-label', 'Sharing actions');
    await settleLabel(item);
    wrapper.querySelector('#label')!.textContent = 'Send';
    await settleLabel(item);

    expect(item.getTextLabel()).to.equal('Send');
    expect(item.getAttribute('aria-label')).to.equal('Share with someone');
    expect(panel.getAttribute('aria-label')).to.equal('Sharing actions');

    item.removeAttribute('aria-label');
    panel.removeAttribute('aria-label');
    await settleLabel(item);
    expect(item.getAttribute('aria-label')).to.equal('Send');
    expect(panel.getAttribute('aria-label')).to.equal('Send');

    panel.setAttribute('label', 'Nested sharing actions');
    await settleLabel(item);
    expect(panel.hasAttribute('aria-label')).to.equal(false);
    wrapper.querySelector('#label')!.textContent = 'Distribute';
    await settleLabel(item);
    expect(panel.hasAttribute('aria-label')).to.equal(false);

    panel.removeAttribute('label');
    await settleLabel(item);
    expect(panel.getAttribute('aria-label')).to.equal('Distribute');
  });

  it('preserves an explicitly empty consumer aria-label while the visible label changes', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item value="share" id="share" aria-label="">
          <span id="label">Share</span>
          <lr-menu slot="submenu" id="panel"
            ><lr-menu-item value="email">Email</lr-menu-item></lr-menu
          >
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    const panel = wrapper.querySelector('#panel') as HTMLElement;
    await item.updateComplete;
    expect(item.getAttribute('aria-label')).to.equal('');

    wrapper.querySelector('#label')!.textContent = 'Send';
    await Promise.resolve();
    await item.updateComplete;

    expect(item.getAttribute('aria-label')).to.equal('');
    expect(item.getTextLabel()).to.equal('Send');
    expect(panel.getAttribute('aria-label')).to.equal('Send');
  });

  it('preserves an explicitly empty consumer submenu aria-label while the visible label changes', async () => {
    const wrapper = (await fixture(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item value="share" id="share">
          <span id="label">Share</span>
          <lr-menu slot="submenu" id="panel" aria-label="">
            <lr-menu-item value="email">Email</lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </div>
    `)) as HTMLElement;
    const item = wrapper.querySelector('#share') as LyraMenuItem;
    const panel = wrapper.querySelector('#panel') as HTMLElement;
    await item.updateComplete;

    wrapper.querySelector('#label')!.textContent = 'Send';
    await Promise.resolve();
    await item.updateComplete;

    expect(item.getTextLabel()).to.equal('Send');
    expect(item.getAttribute('aria-label')).to.equal('Send');
    expect(panel.getAttribute('aria-label')).to.equal('');
  });

  it("honours the menu's own focus vocabulary: 'none' opens without taking focus, 'first' takes it", async () => {
    const item = await parentOf();
    const targets: MenuFocusTarget[] = ['none', 'first'];
    const outside = document.createElement('button');
    outside.id = 'outside';
    document.body.append(outside);
    outside.focus();

    item.openSubmenu(targets[0]);
    await item.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect((document.activeElement as HTMLElement).id).to.equal('outside');

    item.openSubmenu(targets[1]);
    await item.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect((document.activeElement as HTMLElement).tagName).to.equal(
      'LR-MENU-ITEM'
    );
    outside.remove();
  });

  it('resets the transient submenu-open state on disconnect', async () => {
    const item = await parentOf();
    item.openSubmenu('none');
    await item.updateComplete;
    expect(item.submenuOpen).to.equal(true);
    item.remove();
    await item.updateComplete;
    expect(item.submenuOpen).to.equal(false);
  });

  it('reacquires an authored submenu after reconnect without restoring transient open state', async () => {
    const item = await parentOf();
    const owner = item.parentElement!;
    const panel = panelOf(item);
    await item.openSubmenu('none');
    expect(item.submenuOpen).to.equal(true);

    item.remove();
    expect(item.submenuOpen).to.equal(false);
    owner.append(item);
    await item.updateComplete;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve())
    );

    expect(item.submenuOpen).to.equal(false);
    await item.openSubmenu('none');
    expect(item.submenuOpen).to.equal(true);
    expect(
      panel.shadowRoot!.querySelector('.submenu-surface.open') !== null
    ).to.equal(true);
  });
});

/**
 * Regression: a row's accessible name is derived from its own visible label and must not depend on
 * whether the menu is currently displayed. An overlay popup is `visibility: hidden` while closed,
 * which previously zeroed the computed name and wrote it back as an authoritative `aria-label=""`
 * -- strictly worse than no attribute, because an empty one suppresses the native content-derived
 * name.
 */
describe('lr-menu-item name stability inside a hidden container', () => {
  const frames = async (count = 6): Promise<void> => {
    for (let index = 0; index < count; index += 1) await nextFrame();
  };

  it('names bare and element-wrapped rows inside a visibility:hidden container', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden" role="menu" aria-label="Actions">
        <lr-menu-item id="bare">Alpha</lr-menu-item>
        <lr-menu-item id="wrapped"><span>Beta</span></lr-menu-item>
      </div>
    `);
    await frames();

    const items = [...el.querySelectorAll<LyraMenuItem>('lr-menu-item')];
    expect(items.map((item) => item.getAttribute('aria-label'))).to.deep.equal([
      'Alpha',
      'Beta',
    ]);
    expect(items.map((item) => item.getTextLabel())).to.deep.equal([
      'Alpha',
      'Beta',
    ]);
  });

  it('omits aria-label entirely when the row has no label text', async () => {
    const el = await fixture<HTMLElement>(html`
      <div role="menu" aria-label="Actions">
        <lr-menu-item id="empty"><span slot="icon">*</span></lr-menu-item>
      </div>
    `);
    await frames();

    const item = el.querySelector<LyraMenuItem>('#empty')!;
    expect(item.hasAttribute('aria-label')).to.equal(false);
  });

  it('keeps an authored aria-label authoritative', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden" role="menu" aria-label="Actions">
        <lr-menu-item aria-label="Authored">Alpha</lr-menu-item>
      </div>
    `);
    await frames();

    expect(
      el.querySelector<LyraMenuItem>('lr-menu-item')!.getAttribute('aria-label')
    ).to.equal('Authored');
  });

  it('still excludes display:none, aria-hidden and inert decorations from the name', async () => {
    const el = await fixture<HTMLElement>(html`
      <div style="visibility: hidden" role="menu" aria-label="Actions">
        <lr-menu-item id="decorated"
          >Alpha<span style="display: none">Dropped</span
          ><span aria-hidden="true">Hidden</span><span inert>Inert</span></lr-menu-item
        >
      </div>
    `);
    await frames();

    expect(
      el.querySelector<LyraMenuItem>('#decorated')!.getAttribute('aria-label')
    ).to.equal('Alpha');
  });

  it('still excludes a genuinely display:none ancestor from the name', async () => {
    // A closed lr-menu submenu surface collapses to display: none the same way this wrapper
    // does (see the settled-closed regression below) -- so this stays a regression the other
    // direction: an author's own display:none ancestor is not one of Lyra's own closed-popup
    // markers and must keep suppressing the name, exactly like the visibility:hidden case above.
    const el = await fixture<HTMLElement>(html`
      <div style="display: none" role="menu" aria-label="Actions">
        <lr-menu-item id="wrapped"><span>Beta</span></lr-menu-item>
      </div>
    `);
    await frames();

    expect(
      el.querySelector<LyraMenuItem>('#wrapped')!.getAttribute('aria-label')
    ).to.equal(null);
  });

  it('names an element-wrapped row inside a settled-closed lr-menu submenu', async () => {
    // Regression: the closed-popup layout fix settles `<lr-menu>`'s private `.submenu-surface`
    // to `display: none` once fully closed (menu.styles.ts's `.submenu-surface[hidden]` rule).
    // Unlike `visibility: hidden` above, `display: none` also fails every descendant's native
    // `checkVisibility()` -- the render check `readSlottedLabel()` applies on every recompute
    // after the first -- so an element-wrapped label (a bare text label is unaffected; only an
    // element-wrapped one crosses that check) went from a real name to `null` the moment the
    // submenu actually settled closed, even though the row's own name does not depend on
    // whether its parent's submenu happens to be open right now.
    const el = await fixture<HTMLElement>(html`
      <lr-menu>
        <lr-menu-item id="parent">
          Parent
          <lr-menu data-lr-theme-scope slot="submenu" id="submenu" style="--lr-transition-fast: 0s">
            <lr-menu-item id="child"><span id="child-label">Child</span></lr-menu-item>
          </lr-menu>
        </lr-menu-item>
      </lr-menu>
    `);
    await frames();
    const parent = el.querySelector<LyraMenuItem>('#parent')!;
    const submenu = el.querySelector<LyraMenu>('#submenu')!;
    const surface = submenu.shadowRoot!.querySelector('.submenu-surface') as HTMLElement;
    const child = el.querySelector<LyraMenuItem>('#child')!;

    await parent.openSubmenu('none');
    await waitUntil(() => surface.style.left !== '', 'submenu was never positioned');
    await parent.closeSubmenu();
    await waitUntil(() => surface.hidden, 'submenu surface never settled closed');
    await frames();

    expect(child.getAttribute('aria-label')).to.equal('Child');

    // A later mutation re-triggers the same computation while still settled closed -- proving
    // the fix holds beyond the one sample taken right after closing, not just at that instant.
    el.querySelector<HTMLElement>('#child-label')!.textContent = 'Renamed';
    await frames();
    expect(child.getAttribute('aria-label')).to.equal('Renamed');
  });
});
