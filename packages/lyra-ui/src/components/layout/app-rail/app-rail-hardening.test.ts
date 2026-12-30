import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import '../../lr-app-rail.js';
import '../../lr-app-rail-group.js';
import '../../lr-app-rail-item.js';
import { computeAppRailMode, type LyraAppRail } from '../../lr-app-rail.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';
import type { LyraAppRailGroup } from '../../lr-app-rail-group.js';

const partOf = (rail: LyraAppRail, name: string): HTMLElement | null =>
  rail.shadowRoot!.querySelector<HTMLElement>(`[part="${name}"]`);

describe('lr-app-rail preferred mode normalization', () => {
  it('ignores an unrecognized preferred mode instead of reporting it as the effective mode', async () => {
    const rail = await fixture<LyraAppRail>(html`<lr-app-rail
      preferred-mode="bogus" icon-only-breakpoint="0px" mobile-breakpoint="0px"
    ></lr-app-rail>`);
    expect(rail.mode).to.equal('full');
    expect(rail.preferredMode ?? null).to.equal(null);
    rail.preferredMode = 'mobile' as never;
    await rail.updateComplete;
    expect(rail.mode).to.equal('full');
    expect(computeAppRailMode(false, false, 'bogus' as never)).to.equal('full');
    expect(computeAppRailMode(true, false, '' as never)).to.equal('icon-only');
  });

  it('rests an auto-hide rail with an empty preferred mode collapsed, and toggleCollapse() expands it', async () => {
    const rail = await fixture<LyraAppRail>(html`<lr-app-rail
      auto-hide preferred-mode="" icon-only-breakpoint="0px" mobile-breakpoint="0px"
    ></lr-app-rail>`);
    expect(rail.mode).to.equal('icon-only');
    rail.toggleCollapse();
    await rail.updateComplete;
    expect(rail.mode).to.equal('full');
  });
});

describe('lr-app-rail accessible name precedence', () => {
  it('keeps a non-empty host aria-label over an empty accessibleLabel property', async () => {
    const rail = await fixture<LyraAppRail>(html`<lr-app-rail force-mode="full" aria-label="Workspace"></lr-app-rail>`);
    rail.accessibleLabel = '';
    await rail.updateComplete;
    expect(rail.getAttribute('aria-label')).to.equal('Workspace');
    expect(partOf(rail, 'base')!.getAttribute('aria-label')).to.equal('Workspace');
  });
});

describe('lr-app-rail reconnect while the mobile overlay is open', () => {
  it('re-resolves the native modal carrier when moved out of an open modal dialog', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <dialog><lr-app-rail mobile-breakpoint="99999px" label="Site"><a href="#a">A</a></lr-app-rail></dialog>
    </div>`);
    const dialog = wrapper.querySelector('dialog')!;
    const rail = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
    dialog.showModal();
    try {
      await waitUntil(() => rail.mode === 'mobile');
      rail.open = true;
      await rail.updateComplete;
      const carrier = (): HTMLDialogElement | null =>
        rail.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]');
      expect(carrier() === null).to.equal(true);
      wrapper.append(rail);
      await waitUntil(() => carrier()?.matches(':modal') === true, 'the moved rail presents through a native carrier');
      expect(rail.open).to.equal(true);
    } finally {
      rail.open = false;
      await rail.updateComplete;
      dialog.close();
    }
  });
});

describe('lr-app-rail footprint under a scaled ancestor', () => {
  it('measures the footprint in layout pixels like the resize observer does', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="transform: scale(0.5); transform-origin: 0 0">
      <section style="display:flex"><lr-app-rail force-mode="full" publish-footprint></lr-app-rail></section>
    </div>`);
    const rail = host.querySelector<LyraAppRail>('lr-app-rail')!;
    await rail.updateComplete;
    const footprint = (rail as unknown as { footprint: { measure(): number } }).footprint;
    expect(Math.abs(footprint.measure() - rail.offsetWidth)).to.be.below(1);
  });
});

describe('lr-app-rail icon-only ownership', () => {
  it('keeps icon-only on a top-level item moved into another item children slot', async () => {
    const rail = await fixture<LyraAppRail>(html`<lr-app-rail force-mode="icon-only" mobile-breakpoint="0px">
      <lr-app-rail-item id="a">A</lr-app-rail-item>
      <lr-app-rail-item id="b">B</lr-app-rail-item>
    </lr-app-rail>`);
    const a = rail.querySelector<LyraAppRailItem>('#a')!;
    const b = rail.querySelector<LyraAppRailItem>('#b')!;
    await waitUntil(() => a.hasAttribute('icon-only') && b.hasAttribute('icon-only'));
    a.slot = 'children';
    b.append(a);
    await b.updateComplete;
    await nextFrame();
    expect(a.hasAttribute('icon-only')).to.equal(true);
  });

  it('releases icon-only from an item that leaves an icon-only group or item', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <lr-app-rail-group icon-only heading="G"><lr-app-rail-item id="g">G</lr-app-rail-item></lr-app-rail-group>
      <lr-app-rail-item icon-only id="parent">P<lr-app-rail-item slot="children" id="c">C</lr-app-rail-item></lr-app-rail-item>
      <div id="plain"></div>
    </div>`);
    const group = wrapper.querySelector<LyraAppRailGroup>('lr-app-rail-group')!;
    const parent = wrapper.querySelector<LyraAppRailItem>('#parent')!;
    const g = wrapper.querySelector<LyraAppRailItem>('#g')!;
    const c = wrapper.querySelector<LyraAppRailItem>('#c')!;
    await group.updateComplete;
    await parent.updateComplete;
    expect(g.hasAttribute('icon-only')).to.equal(true);
    expect(c.hasAttribute('icon-only')).to.equal(true);
    const plain = wrapper.querySelector('#plain')!;
    plain.append(g);
    c.removeAttribute('slot');
    plain.append(c);
    await waitUntil(() => !g.hasAttribute('icon-only') && !c.hasAttribute('icon-only'), 'departed items release icon-only');
  });

  it('lets only the nearest item own a nested item inside a group', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-app-rail-group heading="G">
      <lr-app-rail-item id="parent">P<lr-app-rail-item slot="children" id="c">C</lr-app-rail-item></lr-app-rail-item>
    </lr-app-rail-group><div id="plain"></div></div>`);
    const group = wrapper.querySelector<LyraAppRailGroup>('lr-app-rail-group')!;
    const parent = wrapper.querySelector<LyraAppRailItem>('#parent')!;
    const c = wrapper.querySelector<LyraAppRailItem>('#c')!;
    group.setAttribute('icon-only', '');
    await waitUntil(() => parent.hasAttribute('icon-only') && c.hasAttribute('icon-only'));
    // The parent item, not the group, owns its nested item, so leaving the parent releases it.
    c.removeAttribute('slot');
    wrapper.querySelector('#plain')!.append(c);
    await waitUntil(() => !c.hasAttribute('icon-only'), 'the nested item is released by its owner');
    expect(parent.hasAttribute('icon-only')).to.equal(true);
  });
});

describe('lr-app-rail reflected closed sets', () => {
  it('normalizes placement on removal and on an invalid write', async () => {
    const rail = await fixture<LyraAppRail>(html`<lr-app-rail placement="end" force-mode="full"></lr-app-rail>`);
    rail.removeAttribute('placement');
    await rail.updateComplete;
    expect(rail.placement).to.equal('start');
    rail.placement = 'end';
    await rail.updateComplete;
    rail.placement = 'middle' as never;
    await rail.updateComplete;
    expect(rail.placement).to.equal('start');
    expect(rail.getAttribute('placement')).to.equal('start');
  });

  it('normalizes item toggle placement and highlight', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item toggle-placement="start" highlight="row">A</lr-app-rail-item>`);
    item.removeAttribute('toggle-placement');
    item.removeAttribute('highlight');
    await item.updateComplete;
    expect(item.togglePlacement).to.equal('end');
    expect(item.highlight).to.equal('base');
    item.togglePlacement = 'start';
    item.highlight = 'row';
    await item.updateComplete;
    item.togglePlacement = 'middle' as never;
    item.highlight = 'everything' as never;
    await item.updateComplete;
    expect(item.togglePlacement).to.equal('end');
    expect(item.highlight).to.equal('base');
    expect(item.getAttribute('toggle-placement')).to.equal('end');
    expect(item.getAttribute('highlight')).to.equal('base');
  });

  it('normalizes group highlight and header-actions reveal', async () => {
    const group = await fixture<LyraAppRailGroup>(html`<lr-app-rail-group highlight="header" header-actions-reveal="hover"></lr-app-rail-group>`);
    group.removeAttribute('highlight');
    group.removeAttribute('header-actions-reveal');
    await group.updateComplete;
    expect(group.highlight).to.equal('toggle');
    expect(group.headerActionsReveal).to.equal('always');
    group.highlight = 'header';
    group.headerActionsReveal = 'hover';
    await group.updateComplete;
    group.highlight = 'all' as never;
    group.headerActionsReveal = 'never' as never;
    await group.updateComplete;
    expect(group.highlight).to.equal('toggle');
    expect(group.headerActionsReveal).to.equal('always');
    expect(group.getAttribute('highlight')).to.equal('toggle');
    expect(group.getAttribute('header-actions-reveal')).to.equal('always');
  });
});

describe('lr-app-rail template whitespace', () => {
  it('renders no template whitespace under a preserving white-space', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="white-space: pre-wrap">
<lr-app-rail force-mode="full" collapsible label="Nav"><span slot="header">H</span><lr-app-rail-group heading="G" collapsible><lr-app-rail-item>A</lr-app-rail-item></lr-app-rail-group><span slot="footer">F</span></lr-app-rail></div>`);
    const rail = wrapper.querySelector<LyraAppRail>('lr-app-rail')!;
    const group = wrapper.querySelector<LyraAppRailGroup>('lr-app-rail-group')!;
    await rail.updateComplete;
    await group.updateComplete;
    expect(renderedTemplateWhitespace(rail.shadowRoot!)).to.deep.equal([]);
    expect(renderedTemplateWhitespace(group.shadowRoot!)).to.deep.equal([]);
    const plain = await fixture<HTMLDivElement>(html`<div style="white-space: pre"><lr-app-rail-group heading="Plain"><lr-app-rail-item>B</lr-app-rail-item></lr-app-rail-group></div>`);
    const plainGroup = plain.querySelector<LyraAppRailGroup>('lr-app-rail-group')!;
    await plainGroup.updateComplete;
    expect(renderedTemplateWhitespace(plainGroup.shadowRoot!)).to.deep.equal([]);
  });
});

describe('lr-app-rail mobile overlay non-navigation clicks', () => {
  it('stays open for group heading text, aria-disabled links and disabled item rows', async () => {
    const rail = await fixture<LyraAppRail>(html`<lr-app-rail mobile-breakpoint="99999px">
      <lr-app-rail-group heading="Section"><lr-app-rail-item href="#a">A</lr-app-rail-item></lr-app-rail-group>
      <a href="#off" aria-disabled="true"><span id="off-text">Off</span></a>
      <lr-app-rail-item disabled id="disabled">Disabled</lr-app-rail-item>
      <lr-app-rail-item id="enabled">Enabled</lr-app-rail-item>
    </lr-app-rail>`);
    await waitUntil(() => rail.mode === 'mobile');
    rail.open = true;
    await rail.updateComplete;
    const group = rail.querySelector<LyraAppRailGroup>('lr-app-rail-group')!;
    group.shadowRoot!.querySelector<HTMLElement>('[part="heading-text"]')!.click();
    expect(rail.open, 'group heading text').to.equal(true);
    rail.querySelector<HTMLElement>('#off-text')!.addEventListener('click', (event) => event.preventDefault());
    rail.querySelector<HTMLElement>('#off-text')!.click();
    expect(rail.open, 'aria-disabled link').to.equal(true);
    const disabled = rail.querySelector<LyraAppRailItem>('#disabled')!;
    disabled.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!.click();
    expect(rail.open, 'disabled item row').to.equal(true);
    rail.querySelector<LyraAppRailItem>('#enabled')!.click();
    expect(rail.open, 'an enabled item still navigates').to.equal(false);
  });
});

describe('lr-app-rail-item focus repair', () => {
  it('moves focus off a focused button item that becomes disabled', async () => {
    const rail = await fixture<LyraAppRail>(html`<lr-app-rail force-mode="full" label="Nav">
      <lr-app-rail-item id="item">Item</lr-app-rail-item>
    </lr-app-rail>`);
    const item = rail.querySelector<LyraAppRailItem>('#item')!;
    await item.updateComplete;
    item.focus();
    expect(item.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
    item.disabled = true;
    await item.updateComplete;
    await waitUntil(() => {
      const active = deepActiveElementIn(document);
      return active !== null && active !== document.body;
    }, 'focus is repaired, not dropped to the body');
    expect(deepActiveElementIn(document) === partOf(rail, 'base')).to.equal(true);
  });

  it('moves focus from the disclosure to the item when its children are removed', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item
      >Parent<lr-app-rail-item slot="children">Child</lr-app-rail-item></lr-app-rail-item
    >`);
    await item.updateComplete;
    const toggle = item.shadowRoot!.querySelector<HTMLElement>('[part="toggle"]')!;
    toggle.focus();
    expect(item.shadowRoot!.activeElement === toggle).to.equal(true);
    item.querySelector('[slot="children"]')!.remove();
    await waitUntil(() => item.shadowRoot!.querySelector('[part="toggle"]') === null);
    await waitUntil(
      () => deepActiveElementIn(document) === item.shadowRoot!.querySelector('[part="base"]'),
      'focus moves to the item base',
    );
  });

  it('moves focus from a removed last child to the item that held it', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item expanded
      >Parent<lr-app-rail-item slot="children">Child</lr-app-rail-item></lr-app-rail-item
    >`);
    await item.updateComplete;
    const child = item.querySelector<LyraAppRailItem>('[slot="children"]')!;
    await child.updateComplete;
    child.focus();
    expect(document.activeElement === child).to.equal(true);
    child.remove();
    await waitUntil(
      () => deepActiveElementIn(document) === item.shadowRoot!.querySelector('[part="base"]'),
      'focus moves to the item base',
    );
  });

  it('does not pull focus when its last child is removed after focus left it', async () => {
    const item = await fixture<LyraAppRailItem>(html`<lr-app-rail-item expanded
      >Parent<lr-app-rail-item slot="children">One</lr-app-rail-item><lr-app-rail-item slot="children">Two</lr-app-rail-item></lr-app-rail-item
    >`);
    await item.updateComplete;
    const [one, two] = [...item.querySelectorAll<LyraAppRailItem>('[slot="children"]')];
    await Promise.all([one!.updateComplete, two!.updateComplete]);
    one!.focus();
    one!.blur();
    (document.activeElement as HTMLElement | null)?.blur();
    await nextFrame();
    expect(document.activeElement === document.body).to.equal(true);
    one!.remove();
    await nextFrame();
    two!.remove();
    await waitUntil(() => item.shadowRoot!.querySelector('[part="toggle"]') === null);
    await nextFrame();
    expect(document.activeElement === document.body).to.equal(true);
  });
});

function systemBackground(keyword: string): string {
  const probe = document.createElement('span');
  probe.style.backgroundColor = keyword;
  document.body.append(probe);
  const value = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return value;
}

describe('lr-app-rail forced colors', () => {
  it('marks the pinned pin button and the engaged resize handle with Highlight', async () => {
    const pinned = await fixture<LyraAppRail>(html`<lr-app-rail auto-hide preferred-mode="full" mobile-breakpoint="0px"></lr-app-rail>`);
    const resizable = await fixture<LyraAppRail>(html`<lr-app-rail force-mode="full" resizable mobile-breakpoint="0px"></lr-app-rail>`);
    if (!(await enterForcedColors())) return;
    try {
      const highlight = systemBackground('Highlight');
      const pin = partOf(pinned, 'pin-button')!;
      expect(pin.getAttribute('aria-pressed')).to.equal('true');
      // The fill transitions, so the forced-colors switch settles over a few frames.
      await waitUntil(() => getComputedStyle(pin).backgroundColor === highlight, 'pinned pin button is Highlight');
      const resizer = partOf(resizable, 'resizer')!;
      await hoverUntilMatched(resizer, 'the resizer never matched :hover');
      await waitUntil(() => getComputedStyle(partOf(resizable, 'resizer-track')!).backgroundColor === highlight, 'engaged track is Highlight');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  for (const placement of ['start', 'end'] as const) {
    it(`draws the open mobile drawer free edge for placement="${placement}"`, async () => {
      const rail = await fixture<LyraAppRail>(html`<lr-app-rail mobile-breakpoint="99999px" placement=${placement}></lr-app-rail>`);
      await waitUntil(() => rail.mode === 'mobile');
      rail.open = true;
      await rail.updateComplete;
      if (!(await enterForcedColors())) {
        rail.open = false;
        return;
      }
      try {
        const panel = partOf(rail, 'panel')!;
        const style = getComputedStyle(panel);
        const edge = placement === 'start' ? style.borderInlineEndWidth : style.borderInlineStartWidth;
        expect(parseFloat(edge)).to.be.above(0);
      } finally {
        rail.open = false;
        await rail.updateComplete;
        await setForcedColors('none');
      }
    });
  }
});

describe('lr-app-rail icon-only ownership across disconnection', () => {
  for (const owner of ['lr-app-rail-group', 'lr-app-rail-item'] as const) {
    it(`releases a child moved out of a detached ${owner}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div></div>`);
      const parent = document.createElement(owner);
      const child = document.createElement('lr-app-rail-item');
      child.textContent = 'Child';
      if (owner === 'lr-app-rail-item') child.slot = 'children';
      parent.append(child);
      parent.setAttribute('icon-only', '');
      wrapper.append(parent);
      await parent.updateComplete;
      await waitUntil(() => child.hasAttribute('icon-only'), 'the owner forwards icon-only');
      parent.remove();
      wrapper.append(child);
      await child.updateComplete;
      await nextFrame();
      expect(child.hasAttribute('icon-only')).to.equal(false);
    });

    it(`keeps icon-only on the children of a reparented ${owner}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div><section></section></div>`);
      const parent = document.createElement(owner);
      const child = document.createElement('lr-app-rail-item');
      if (owner === 'lr-app-rail-item') child.slot = 'children';
      parent.append(child);
      parent.setAttribute('icon-only', '');
      wrapper.append(parent);
      await parent.updateComplete;
      wrapper.querySelector('section')!.append(parent);
      expect(child.hasAttribute('icon-only'), 'claimed again on reconnect').to.equal(true);
      await parent.updateComplete;
      await nextFrame();
      expect(child.hasAttribute('icon-only')).to.equal(true);
    });
  }
});

describe('lr-app-rail mobile close transition settling', () => {
  it('hides the closed mobile panel when its slide-out transition is cancelled and aborts hide if reopened mid-slide', async () => {
    const rail = await fixture<LyraAppRail>(html`<lr-app-rail
      mobile-breakpoint="99999px" open
      style="--lr-transition-base: 300ms linear"
    ><a href="#a">A</a></lr-app-rail>`);
    await waitUntil(() => rail.mode === 'mobile');
    await rail.updateComplete;
    const panel = partOf(rail, 'panel')!;
    expect(panel.hidden).to.equal(false);

    // Close with a running transform transition, then cancel it by collapsing the transition duration
    // to 0s so waitForTransitionSettle settles via transitioncancel and hides the closed panel.
    rail.open = false;
    await rail.updateComplete;
    await waitUntil(() => panel.hasAttribute('data-sliding'), 'closing slide-out starts');
    rail.style.setProperty('--lr-transition-base', '0s');
    await waitUntil(() => panel.hidden, 'cancelled slide-out settles and hides the mobile panel');
    expect(panel.hasAttribute('data-sliding')).to.equal(false);

    // Reopen with motion enabled, start closing, then reopen mid-transition so the in-flight hide aborts.
    rail.style.setProperty('--lr-transition-base', '300ms linear');
    rail.open = true;
    await rail.updateComplete;
    await waitUntil(() => !panel.hidden && !panel.hasAttribute('data-sliding'), 'reopened panel settled');

    rail.open = false;
    await rail.updateComplete;
    rail.open = true;
    await rail.updateComplete;
    await nextFrame();
    expect(rail.open).to.equal(true);
    expect(panel.hidden).to.equal(false);
    rail.open = false;
    await rail.updateComplete;
  });

  it('aborts pending mobile panel hide settlement when disconnected immediately after closing', async () => {
    const rail = await fixture<LyraAppRail>(html`<lr-app-rail
      mobile-breakpoint="99999px" open
      style="--lr-transition-base: 120ms linear"
    ><a href="#a">A</a></lr-app-rail>`);
    await waitUntil(() => rail.mode === 'mobile');
    await rail.updateComplete;

    rail.open = false;
    const pendingUpdate = rail.updateComplete;
    void pendingUpdate.then(() => {
      rail.remove();
    });
    await pendingUpdate;
    await nextFrame();
    expect(rail.isConnected).to.equal(false);
    expect(partOf(rail, 'panel')!.hasAttribute('data-sliding')).to.equal(false);
  });
});
