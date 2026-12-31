import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../lr-callout.js';
import type { LyraCallout } from '../../lr-callout.js';
import { closeControl, settleLiveRegion, flushMutations } from '../../../../test/callout-fixtures.js';

// These fixtures deliberately verify that retired attributes remain inert.
expectStaleAttribute('lr-callout', 'accessible-label');

afterEach(() => {
  document.querySelectorAll('lr-callout').forEach((callout) => callout.remove());
});

it('honors inherited and direct public callout hooks without host defaults shadowing them', async () => {
  const wrapper = await fixture(html`
    <div style="--lr-callout-bg: rgb(1, 2, 3); --lr-callout-padding: 7px">
      <lr-callout>Inherited</lr-callout>
      <lr-callout style="--lr-callout-bg: rgb(4, 5, 6); --lr-callout-padding: 9px">Direct</lr-callout>
    </div>
  `);
  const [inherited, direct] = Array.from(wrapper.querySelectorAll('lr-callout')) as LyraCallout[];
  expect(getComputedStyle(inherited!).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(inherited!).paddingTop).to.equal('7px');
  expect(getComputedStyle(direct!).backgroundColor).to.equal('rgb(4, 5, 6)');
  expect(getComputedStyle(direct!).paddingTop).to.equal('9px');
});

it('renders status content and a localized close action', async () => {
  const el = (await fixture(html`<lr-callout closable>Something happened</lr-callout>`)) as LyraCallout;
  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLButtonElement;
  expect(el.variant).to.equal('brand');
  expect(el.hasAttribute('variant')).to.equal(false);
  expect(el.getAttribute('open')).to.equal('');
  expect(button.getAttribute('aria-label')).to.equal('Close');
  expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('role')).to.equal(null);
  await expect(el).to.be.accessible();
});

it('normalizes every unsupported closed-set attribute and untyped property write', async () => {
  const el = (await fixture(html`
    <lr-callout variant="primary" appearance="quiet" size="huge" heading-level="7">
      Message
    </lr-callout>
  `)) as LyraCallout;
  expect(el.variant).to.equal('brand');
  expect(el.getAttribute('variant')).to.equal('brand');
  expect(el.appearance).to.equal(undefined);
  expect(el.hasAttribute('appearance')).to.be.false;
  expect(el.size).to.equal('m');
  expect(el.getAttribute('size')).to.equal('m');
  expect(el.headingLevel).to.equal('3');
  expect(el.getAttribute('heading-level')).to.equal('3');

  el.variant = 'success';
  el.appearance = 'outlined';
  el.size = 'small';
  el.headingLevel = '2';
  await el.updateComplete;
  const foreign = el as unknown as Record<string, unknown>;
  foreign['variant'] = 'primary';
  foreign['appearance'] = 'quiet';
  foreign['size'] = 'huge';
  foreign['headingLevel'] = '7';
  await el.updateComplete;
  expect(el.variant).to.equal('brand');
  expect(el.getAttribute('variant')).to.equal('brand');
  expect(el.appearance).to.equal(undefined);
  expect(el.hasAttribute('appearance')).to.be.false;
  expect(el.size).to.equal('m');
  expect(el.getAttribute('size')).to.equal('m');
  expect(el.headingLevel).to.equal('3');
  expect(el.getAttribute('heading-level')).to.equal('3');
});

it('lets per-instance close strings reach the rendered action', async () => {
  const el = (await fixture(html`<lr-callout closable>Message</lr-callout>`)) as LyraCallout;
  el.strings = { close: 'Dismiss callout' };
  await el.updateComplete;
  expect(
    el.shadowRoot!.querySelector('[part="close-button"]')?.getAttribute('aria-label'),
  ).to.equal('Dismiss callout');
});

it('draws the close glyph with the shared SVG icon instead of a font-dependent text character', async () => {
  const el = (await fixture(html`<lr-callout closable>Message</lr-callout>`)) as LyraCallout;
  const glyph = el.shadowRoot!.querySelector<HTMLElement>('[part="close-icon"]')!;
  expect(glyph.querySelector('svg') === null).to.equal(false);
  expect((glyph.textContent ?? '').trim()).to.equal('');
});

it('paints its border from --lr-callout-border-color', async () => {
  const el = (await fixture(html`
    <lr-callout style="--lr-callout-border-color: rgb(1, 2, 3)">Message</lr-callout>
  `)) as LyraCallout;
  expect(getComputedStyle(el).borderTopColor).to.equal('rgb(1, 2, 3)');
});

it('inherits the panel font through the close control and text glyph', async () => {
  const el = (await fixture(html`
    <lr-callout closable style="--lr-callout-font-size: 20px">Message</lr-callout>
  `)) as LyraCallout;
  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
  const glyph = el.shadowRoot!.querySelector<HTMLElement>('[part="close-icon"]')!;

  expect(getComputedStyle(el).fontSize).to.equal('20px');
  expect(getComputedStyle(close).fontSize).to.equal('20px');
  expect(getComputedStyle(glyph).fontSize).to.equal('20px');
});

it('exposes the reflected appearance vocabulary without changing the unset treatment', async () => {
  const el = (await fixture(html`
    <lr-callout data-lr-theme-scope
      style="
        --lr-color-brand-fill-quiet: rgb(10, 20, 30);
        --lr-color-brand-fill-loud: rgb(40, 50, 60);
        --lr-color-brand-on-loud: rgb(240, 241, 242);
      "
    >Message</lr-callout>
  `)) as LyraCallout;
  const rendered = () => getComputedStyle(el);

  expect(el.appearance).to.equal(undefined);
  expect(el.hasAttribute('appearance')).to.equal(false);
  expect(rendered().backgroundColor).to.equal('rgb(10, 20, 30)');
  expect(rendered().borderColor).to.equal('rgb(40, 50, 60)');

  const expectations = [
    ['filled', 'rgb(10, 20, 30)', 'rgba(0, 0, 0, 0)', 'rgb(40, 50, 60)'],
    ['outlined', 'rgba(0, 0, 0, 0)', 'rgb(40, 50, 60)', 'rgb(40, 50, 60)'],
    ['accent', 'rgb(40, 50, 60)', 'rgb(40, 50, 60)', 'rgb(240, 241, 242)'],
    ['plain', 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', 'rgb(40, 50, 60)'],
    ['filled-outlined', 'rgb(10, 20, 30)', 'rgb(40, 50, 60)', 'rgb(40, 50, 60)'],
  ] as const;

  for (const [appearance, background, border, color] of expectations) {
    el.appearance = appearance;
    await el.updateComplete;
    expect(el.getAttribute('appearance')).to.equal(appearance);
    expect(rendered().backgroundColor, `${appearance} background`).to.equal(background);
    expect(rendered().borderColor, `${appearance} border`).to.equal(border);
    expect(rendered().color, `${appearance} text`).to.equal(color);
  }

  el.appearance = undefined;
  await el.updateComplete;
  expect(el.appearance).to.equal(undefined);
  expect(el.hasAttribute('appearance')).to.equal(false);
});

it('renders an interactive icon assignment as inert decorative presentation', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button id="outside" type="button">Outside</button>
      <lr-callout><button id="icon-action" slot="icon" type="button">Icon action</button>Message</lr-callout>
    </div>
  `);
  const el = wrapper.querySelector('lr-callout')!;
  const presentation = el.shadowRoot!.querySelector<HTMLElement>('[part~="icon"]')!;
  const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
  const iconAction = wrapper.querySelector<HTMLButtonElement>('#icon-action')!;
  expect(presentation.getAttribute('aria-hidden')).to.equal('true');
  expect(presentation.inert).to.equal(true);

  outside.focus();
  iconAction.focus();
  expect(wrapper.ownerDocument.activeElement?.id).to.equal('outside');
});

it('gives property and rich-slot headings the configured semantic level with a none opt-out', async () => {
  const propertyHeading = (await fixture(
    html`<lr-callout heading="Update available">Message</lr-callout>`,
  )) as LyraCallout;
  const propertyWrapper = propertyHeading.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!;
  expect(propertyWrapper.getAttribute('role')).to.equal('heading');
  expect(propertyWrapper.getAttribute('aria-level')).to.equal('3');

  const richHeading = (await fixture(html`
    <lr-callout heading-level="2">
      <span slot="heading">Rich <em>warning</em></span>
      Message
    </lr-callout>
  `)) as LyraCallout;
  const richWrapper = richHeading.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!;
  expect(richWrapper.getAttribute('role')).to.equal('heading');
  expect(richWrapper.getAttribute('aria-level')).to.equal('2');
  await expect(richHeading).to.be.accessible();

  const unheaded = (await fixture(
    html`<lr-callout heading="Visual label" heading-level="none">Message</lr-callout>`,
  )) as LyraCallout;
  const unheadedWrapper = unheaded.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!;
  expect(unheadedWrapper.hasAttribute('role')).to.equal(false);
  expect(unheadedWrapper.hasAttribute('aria-level')).to.equal(false);
});

it('renders closed when open="false" is set as a plain HTML attribute', async () => {
  // Regression test: `open` defaults `true`, and Lit's default presence-based `type: Boolean`
  // converter cannot distinguish an absent attribute from the literal string "false" -- only a
  // `true`-aware converter parses the literal attribute form correctly.
  const el = (await fixture(html`<lr-callout open="false">Message</lr-callout>`)) as LyraCallout;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[part="base"]').length).to.equal(0);
  expect(getComputedStyle(el).display).to.equal('none');
});

it('allows close to be vetoed and otherwise hides', async () => {
  const el = (await fixture(html`<lr-callout closable>Message</lr-callout>`)) as LyraCallout;
  const button = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLButtonElement;
  const veto = (event: Event) => event.preventDefault();
  el.addEventListener('lr-close-request', veto);
  button.click();
  expect(el.open).to.be.true;
  el.removeEventListener('lr-close-request', veto);
  const next = el.shadowRoot!.querySelector('[part="close-button"]') as HTMLButtonElement;
  next.click();
  expect(el.open).to.be.false;
  await el.updateComplete;
  expect(el.hasAttribute('open')).to.equal(false);
  expect(getComputedStyle(el).display).to.equal('none');
  el.open = true;
  await el.updateComplete;
  expect(el.getAttribute('open')).to.equal('');
  expect(getComputedStyle(el).display).to.equal('block');
});

it('repairs focused close actions only after dismissal is accepted', async () => {
  const host = await fixture<HTMLDivElement>(html`
    <div>
      <lr-callout closable>Message</lr-callout>
      <button id="after-callout">After</button>
    </div>
  `);
  const el = host.querySelector('lr-callout') as LyraCallout;
  const after = host.querySelector<HTMLButtonElement>('#after-callout')!;
  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
  const veto = (event: Event): void => event.preventDefault();
  el.addEventListener('lr-close-request', veto);
  close.focus();
  close.click();
  expect(el.shadowRoot!.activeElement === close).to.equal(true);

  el.removeEventListener('lr-close-request', veto);
  close.click();
  expect(el.ownerDocument.activeElement === after).to.equal(true);
  await el.updateComplete;
  expect(el.open).to.equal(false);
});

it('repairs direct close state writes but preserves newer listener focus', async () => {
  const host = await fixture<HTMLDivElement>(html`
    <div>
      <button id="explicit-callout-focus">Explicit</button>
      <lr-callout closable>Message</lr-callout>
      <button id="after-direct-callout">After</button>
    </div>
  `);
  const el = host.querySelector('lr-callout') as LyraCallout;
  const explicit = host.querySelector<HTMLButtonElement>('#explicit-callout-focus')!;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!.focus();
  el.open = false;
  await el.updateComplete;
  expect(el.ownerDocument.activeElement?.id).to.equal('after-direct-callout');

  el.open = true;
  await el.updateComplete;
  const close = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="close-button"]')!;
  el.addEventListener('lr-close', () => explicit.focus(), { once: true });
  close.focus();
  close.click();
  await el.updateComplete;
  expect(el.ownerDocument.activeElement === explicit).to.equal(true);
});

it('forwards a host-level aria-label to the base region', async () => {
  const el = (await fixture(html`<lr-callout aria-label="Storage warning">Disk is nearly full</lr-callout>`)) as LyraCallout;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute('aria-label')).to.equal('Storage warning');
  expect(base.getAttribute('role')).to.equal('group');
  expect(base.hasAttribute('aria-live')).to.be.false;
});

it('uses the host-level aria-label as the status owner name', async () => {
  const el = (await fixture(
    html`<lr-callout aria-label="Host label">Message</lr-callout>`
  )) as LyraCallout;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute('aria-label')).to.equal('Host label');
  expect(base.getAttribute('role')).to.equal('group');
  expect(base.hasAttribute('aria-live')).to.be.false;
});

it('lets an explicitly empty host aria-label suppress a status name but preserves visible announcements', async () => {
  const el = (await fixture(html`
    <lr-callout aria-label="">Message</lr-callout>
  `)) as LyraCallout;
  await settleLiveRegion(el);
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;
  expect(base.getAttribute('role')).to.equal(null);
  expect(base.getAttribute('aria-label')).to.equal(null);

  el.firstChild!.textContent = 'Updated message';
  await flushMutations();
  expect(sink.lastElementChild?.textContent).to.equal('Updated message');
});

it('uses a nonempty host label as announcement context without replacing visible status text', async () => {
  const el = (await fixture(html`
    <lr-callout aria-label="Storage warning">
      Initial message
    </lr-callout>
  `)) as LyraCallout;
  await settleLiveRegion(el);
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;

  el.firstChild!.textContent = 'Disk is nearly full';
  await flushMutations();
  expect(sink.lastElementChild?.textContent).to.equal(
    'Storage warning: Disk is nearly full',
  );

  el.setAttribute('aria-label', 'Disk is nearly full');
  await flushMutations();
  expect(sink.lastElementChild?.textContent).to.equal('Disk is nearly full');
});

it('localizes the complete context-and-content announcement order and punctuation', async () => {
  const el = (await fixture(html`
    <lr-callout
      aria-label="Storage warning"
      .strings=${{ calloutAnnouncementWithContext: '{content} ← {context}' }}
    >Initial message</lr-callout>
  `)) as LyraCallout;
  await settleLiveRegion(el);
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  )!;

  el.firstChild!.textContent = 'Disk is nearly full';
  await flushMutations();

  expect(sink.lastElementChild?.textContent).to.equal('Disk is nearly full ← Storage warning');
});

it('gives the close button the shared minimum hit area in both the default and inline variants, shrinking only the visible glyph', async () => {
  const el = (await fixture(html`<lr-callout closable>Message</lr-callout>`)) as LyraCallout;
  // The floor moved one shadow boundary deeper with the lr-icon-button composition; the rendered
  // box is what the contract is about, so both the declared floor and the laid-out size are read.
  const control = closeControl(el);
  expect(getComputedStyle(control).minInlineSize).to.equal('36px');
  expect(getComputedStyle(control).minBlockSize).to.equal('36px');
  expect(control.getBoundingClientRect().width).to.be.at.least(36);
  expect(control.getBoundingClientRect().height).to.be.at.least(36);

  const inlineEl = (await fixture(
    html`<lr-callout inline closable>Message</lr-callout>`,
  )) as LyraCallout;
  const inlineControl = closeControl(inlineEl);
  const inlineIcon = inlineEl.shadowRoot!.querySelector('[part="close-icon"]') as HTMLElement;
  expect(getComputedStyle(inlineControl).minInlineSize).to.equal('36px');
  expect(getComputedStyle(inlineControl).minBlockSize).to.equal('36px');
  expect(inlineControl.getBoundingClientRect().width).to.be.at.least(36);
  expect(inlineControl.getBoundingClientRect().height).to.be.at.least(36);
  // The visible "×" glyph shrinks to the compact inline size, not the button's own hit target.
  expect(getComputedStyle(inlineIcon).inlineSize).to.equal('24px');
  expect(getComputedStyle(inlineIcon).blockSize).to.equal('24px');
});

it('puts ordinary panel chrome on the host while the semantic base remains a transparent layout wrapper', async () => {
  const el = (await fixture(html`
    <lr-callout style="
      background: rgb(10, 20, 30);
      border: 3px solid rgb(40, 50, 60);
      border-radius: 11px;
      color: rgb(70, 80, 90);
      padding: 13px;
      margin: 7px;
    ">Message</lr-callout>
  `)) as LyraCallout;
  const host = getComputedStyle(el);
  const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]') as HTMLElement);
  expect(host.backgroundColor).to.equal('rgb(10, 20, 30)');
  expect(host.borderTopWidth).to.equal('3px');
  expect(host.borderTopColor).to.equal('rgb(40, 50, 60)');
  expect(host.borderRadius).to.equal('11px');
  expect(host.color).to.equal('rgb(70, 80, 90)');
  expect(host.paddingBlockStart).to.equal('13px');
  expect(host.marginBlockStart).to.equal('7px');
  expect(base.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  expect(base.borderTopWidth).to.equal('0px');
  expect(base.paddingBlockStart).to.equal('0px');
  expect(base.color).to.equal(host.color);
});

it('supports a lightweight inline status/error treatment', async () => {
  const el = (await fixture(html`<lr-callout inline variant="danger"><span slot="icon">!</span>Try again</lr-callout>`)) as LyraCallout;
  expect(el.inline).to.be.true;
  expect(el.hasAttribute('inline')).to.be.true;
  const rendered = getComputedStyle(el);
  expect(rendered.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  expect(rendered.borderTopWidth).to.equal('0px');
  expect(rendered.paddingBlockStart).to.equal('0px');
  await expect(el).to.be.accessible();
});

it('actually renders the inline variant with a transparent panel background', async () => {
  // Companion to the cssText-source check above -- proves the rule reaches a real rendered
  // element rather than only existing as unapplied stylesheet text (e.g. a future higher-
  // specificity rule elsewhere, or the selector losing to [part='base']'s own background
  // declaration, would break this while the cssText check above kept passing).
  const nonInline = (await fixture(html`<lr-callout variant="danger">Try again</lr-callout>`)) as LyraCallout;
  expect(getComputedStyle(nonInline).backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');

  const inlineEl = (await fixture(html`<lr-callout inline variant="danger">Try again</lr-callout>`)) as LyraCallout;
  expect(getComputedStyle(inlineEl).backgroundColor).to.equal('rgba(0, 0, 0, 0)');
});

it('uses break-word, not anywhere, on content/message text', async () => {
  const el = (await fixture(html`<lr-callout>A short two word message</lr-callout>`)) as LyraCallout;
  await el.updateComplete;
  const content = el.shadowRoot!.querySelector('[part="content"]') as HTMLElement;
  const message = el.shadowRoot!.querySelector('[part="message"]') as HTMLElement;
  expect(getComputedStyle(content).overflowWrap).to.equal('break-word');
  expect(getComputedStyle(message).overflowWrap).to.equal('break-word');
});

describe('renamed callout members', () => {
  it('names the grouped panel through the host aria-label', async () => {
    const el = (await fixture(html`<lr-callout aria-label="Storage">Message</lr-callout>`)) as LyraCallout;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('role')).to.equal('group');
    expect(base.getAttribute('aria-label')).to.equal('Storage');
    await expect(el).to.be.accessible();
  });

  it('ignores the removed accessible-label attribute', async () => {
    let el!: LyraCallout;
    el = (await fixture(html`<lr-callout accessible-label="Storage">Message</lr-callout>`)) as LyraCallout;
    await fixture(html`<lr-callout accessible-label="Other">Message</lr-callout>`);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute('aria-label')).to.equal(false);
  });

  it('lets the host aria-label win over the retired attribute, without giving the removed spelling a fallback', async () => {
    const el = (await fixture(
      html`<lr-callout accessible-label="Alias" aria-label="Host">Message</lr-callout>`,
    )) as LyraCallout;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('aria-label')).to.equal('Host');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(base.getAttribute('aria-label')).to.equal(null);
    el.removeAttribute('accessible-label');
    await el.updateComplete;
    expect(base.hasAttribute('aria-label')).to.be.false;
  });

  it('paints the host from --lr-callout-bg, ignoring --lr-callout-background', async () => {
    const wrapper = await fixture(html`
      <div>
        <lr-callout style="--lr-callout-bg: rgb(1, 2, 3)">Canonical</lr-callout>
        <lr-callout style="--lr-callout-background: rgb(1, 2, 3)">Alias</lr-callout>
        <lr-callout style="--lr-callout-bg: rgb(1, 2, 3); --lr-callout-background: rgb(9, 9, 9)">Both</lr-callout>
      </div>
    `);
    const fills = Array.from(wrapper.querySelectorAll('lr-callout')).map(
      (callout) => getComputedStyle(callout).backgroundColor,
    );
    expect(fills[0]).to.equal('rgb(1, 2, 3)');
    expect(fills[1]).to.not.equal('rgb(1, 2, 3)');
    expect(fills[2]).to.equal('rgb(1, 2, 3)');
  });

  it('forwards the close control under close-button-control without its removed close-button__control alias', async () => {
    const wrapper = await fixture(html`
      <div>
        <style>
          lr-callout.canonical::part(close-button-control) { background-color: rgb(1, 2, 3); }
          lr-callout.alias::part(close-button__control) { background-color: rgb(4, 5, 6); }
        </style>
        <lr-callout class="canonical" closable>Canonical</lr-callout>
        <lr-callout class="alias" closable>Alias</lr-callout>
      </div>
    `);
    const [canonical, alias] = Array.from(wrapper.querySelectorAll('lr-callout')) as LyraCallout[];
    await Promise.all([canonical!.updateComplete, alias!.updateComplete]);
    const control = (el: LyraCallout): HTMLElement =>
      el.shadowRoot!.querySelector('[part="close-button"]')!.shadowRoot!.querySelector<HTMLElement>(
        '[part~="button"]',
      )!;
    expect(getComputedStyle(control(canonical!)).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(control(alias!)).backgroundColor).to.not.equal('rgb(4, 5, 6)');
  });
});

for (const update of ['open', 'closable', 'remove'] as const) {
  it(`discards the close commit when the listener changes ${update}`, async () => {
    const el = await fixture<LyraCallout>(html`<lr-callout closable>Notice</lr-callout>`);
    const button = el.shadowRoot!.querySelector<HTMLElement>('[part="close-button"]')!;
    let requests = 0;
    let commits = 0;
    el.addEventListener('lr-close', () => { commits++; });
    el.addEventListener('lr-close-request', () => {
      requests++;
      if (update === 'remove') el.remove();
      else el[update] = false;
    });
    button.click();
    button.click();
    expect(requests).to.equal(1);
    expect(commits).to.equal(0);
  });
}

describe('slotted heading semantics', () => {
  const wrapperOf = (el: LyraCallout) => el.shadowRoot!.querySelector<HTMLElement>('[part="heading"]')!;

  it('drops the wrapper role and level while the heading slot holds a heading element', async () => {
    const native = await fixture<LyraCallout>(html`<lr-callout heading-level="2"><h2 slot="heading">Update</h2>Message</lr-callout>`);
    expect(wrapperOf(native).hasAttribute('role')).to.equal(false);
    expect(wrapperOf(native).hasAttribute('aria-level')).to.equal(false);
    await expect(native).to.be.accessible();
    const aria = await fixture<LyraCallout>(html`<lr-callout><div slot="heading" role="heading" aria-level="4">Update</div>Message</lr-callout>`);
    expect(wrapperOf(aria).hasAttribute('role')).to.equal(false);
  });

  it('re-derives the wrapper semantics when the slotted heading is swapped', async () => {
    const el = await fixture<LyraCallout>(html`<lr-callout><span slot="heading">Plain</span>Message</lr-callout>`);
    const wrapper = wrapperOf(el);
    expect(wrapper.getAttribute('role')).to.equal('heading');
    el.querySelector('span')!.remove();
    const heading = document.createElement('h3');
    heading.slot = 'heading';
    heading.textContent = 'Real';
    el.append(heading);
    await waitUntil(() => !wrapper.hasAttribute('role'), 'role dropped for the slotted h3');
    heading.remove();
    await waitUntil(() => wrapper.getAttribute('role') === 'heading', 'role restored');
    expect(wrapper.getAttribute('aria-level')).to.equal('3');
  });

  it('skips heading-slot queries when no heading is slotted and attaches role observation when added later', async () => {
    const originalQuery = ShadowRoot.prototype.querySelector;
    let headingSlotQueries = 0;
    ShadowRoot.prototype.querySelector = function (selector: string) {
      if (selector === 'slot[name="heading"]') headingSlotQueries += 1;
      return originalQuery.call(this, selector);
    };
    let el!: LyraCallout;
    try {
      el = await fixture<LyraCallout>(html`<lr-callout><p>Plain message</p></lr-callout>`);
      await el.updateComplete;
      expect(headingSlotQueries, 'callout without a slotted heading avoids slot[name="heading"] queries').to.equal(0);
    } finally {
      ShadowRoot.prototype.querySelector = originalQuery;
    }

    const wrapper = wrapperOf(el);
    const added = document.createElement('span');
    added.slot = 'heading';
    added.textContent = 'Title';
    el.append(added);
    await waitUntil(() => !wrapper.hidden, 'dynamically added heading reveals the heading wrapper');
    expect(wrapper.getAttribute('role')).to.equal('heading');
    expect(wrapper.getAttribute('aria-level')).to.equal('3');

    added.setAttribute('role', 'heading');
    added.setAttribute('aria-level', '2');
    await waitUntil(() => !wrapper.hasAttribute('role'), 'dynamically added heading role drops wrapper semantics');

    added.removeAttribute('role');
    await waitUntil(() => wrapper.getAttribute('role') === 'heading', 'removing heading role restores wrapper semantics');

    added.remove();
    await waitUntil(() => wrapper.hidden, 'removing heading hides wrapper again');
    const nativeHeading = document.createElement('h2');
    nativeHeading.slot = 'heading';
    nativeHeading.textContent = 'Native title';
    el.append(nativeHeading);
    await waitUntil(() => !wrapper.hidden && !wrapper.hasAttribute('role'), 'dynamically added native heading drops wrapper role');
  });
});

for (const dir of ['ltr', 'rtl'] as const) {
  it(`centres a one-line message on the close control and top-aligns a wrapped one (${dir})`, async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${dir} style="inline-size: 320px">
        <lr-callout closable><span slot="icon" style="display:block;inline-size:16px;block-size:16px"></span><span class="msg">Saved</span></lr-callout>
        <lr-callout closable><span slot="icon" style="display:block;inline-size:16px;block-size:16px"></span><span class="msg">${'A long callout message that wraps onto several lines of text. '.repeat(3)}</span></lr-callout>
      </div>
    `);
    const [single, multi] = Array.from(wrapper.querySelectorAll('lr-callout')) as LyraCallout[];
    const centre = (rect: DOMRect): number => rect.top + rect.height / 2;
    const rects = (el: LyraCallout) => ({
      text: el.querySelector('.msg')!.getBoundingClientRect(),
      icon: el.querySelector('[slot="icon"]')!.getBoundingClientRect(),
      close: el.shadowRoot!.querySelector('[part="close-button"]')!.getBoundingClientRect(),
    });
    const one = rects(single!);
    expect(Math.abs(centre(one.text) - centre(one.close)), 'text on the close centre').to.be.at.most(1);
    expect(Math.abs(centre(one.icon) - centre(one.close)), 'icon on the close centre').to.be.at.most(1);
    const many = rects(multi!);
    expect(many.text.height, 'the long message wraps').to.be.greaterThan(many.close.height * 1.5);
    expect(many.text.top, 'wrapped text starts at the row top').to.be.at.most(many.close.top + 4);
    expect(Math.abs(centre(many.icon) - centre(many.close)), 'icon stays on the first line band').to.be.at.most(1);
  });
}

it('follows a heading role that changes in place', async () => {
  const roleOf = (callout: Element) => callout.shadowRoot!.querySelector('[part="heading"]')!.getAttribute('role');
  const outer = await fixture<HTMLElement>(html`<div><div slot="title" role="heading" aria-level="4">Update</div></div>`);
  const root = outer.attachShadow({ mode: 'open' });
  root.innerHTML = '<lr-callout><slot name="title" slot="heading"></slot>Message</lr-callout>';
  const forwarded = root.querySelector('lr-callout')!;
  const direct = await fixture<LyraCallout>(html`<lr-callout><div slot="heading" role="heading" aria-level="4">Update</div>Message</lr-callout>`);
  for (const [callout, heading] of [[direct, direct.querySelector('div')!], [forwarded, outer.querySelector('div')!]] as const) {
    await waitUntil(() => roleOf(callout) === null, 'the slotted heading owns the role');
    heading.removeAttribute('role');
    await waitUntil(() => roleOf(callout) === 'heading', 'the wrapper takes the role');
    heading.setAttribute('role', 'heading');
    await waitUntil(() => roleOf(callout) === null, 'the wrapper drops the role');
  }
  const heading = direct.querySelector('div')!;
  const parent = direct.parentElement!;
  direct.remove();
  heading.removeAttribute('role');
  parent.append(direct);
  await waitUntil(() => roleOf(direct) === 'heading', 'a reconnected callout reads the role again');
  heading.setAttribute('role', 'heading');
  await waitUntil(() => roleOf(direct) === null, 'and still follows it');
});

it('uses --lr-callout-gap in an inline callout, with the tighter default when it is unset', async () => {
  const root = await fixture<HTMLElement>(html`<div>
    <lr-callout inline><span slot="icon">i</span>Text</lr-callout>
    <lr-callout inline style="--lr-callout-gap: 31px"><span slot="icon">i</span>Text</lr-callout>
    <span style="margin-inline-end: var(--lr-space-xs)"></span>
  </div>`);
  const gapOf = (el: Element): string => getComputedStyle(el).marginInlineEnd;
  const [unset, set] = [...root.querySelectorAll('lr-callout')].map((el) => gapOf(el.shadowRoot!.querySelector('[part="icon"]')!));
  expect([unset, set]).to.deep.equal([gapOf(root.lastElementChild!), '31px']);
});
