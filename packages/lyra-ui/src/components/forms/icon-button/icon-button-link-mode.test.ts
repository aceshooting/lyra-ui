import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-icon-button.js';
import '../../lr-flag.js';
import type { LyraIconButton } from '../../lr-icon-button.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { TEST_FLAG_SRC } from '../../../../test/icon-button-fixtures.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-icon-button', 'type');

describe('lr-icon-button — mapped Shoelace surface', () => {
  it('accepts name/library/src aliases and forwards them to the resolved lr-icon', async () => {
    const named = (await fixture(html`
      <lr-icon-button name="close" library="default" label="Dismiss"></lr-icon-button>
    `)) as LyraIconButton;
    const namedIcon = named.shadowRoot!.querySelector('lr-icon')!;
    expect(named.name).to.equal('close');
    expect(named.icon).to.equal('close');
    expect(named.library).to.equal('default');
    expect(namedIcon.getAttribute('name')).to.equal('close');
    expect(namedIcon.getAttribute('library')).to.equal('default');

    named.name = 'search';
    await named.updateComplete;
    expect(named.icon).to.equal('search');
    expect(named.shadowRoot!.querySelector('lr-icon')!.getAttribute('name')).to.equal('search');

    const sourced = (await fixture(html`
      <lr-icon-button src=${TEST_FLAG_SRC} label="Remote icon"></lr-icon-button>
    `)) as LyraIconButton;
    const sourcedIcon = sourced.shadowRoot!.querySelector('lr-icon')!;
    expect(sourced.src).to.equal(TEST_FLAG_SRC);
    expect(sourcedIcon.getAttribute('src')).to.equal(TEST_FLAG_SRC);
  });

  it('exports base and button from the same native control in button mode', async () => {
    const el = (await fixture(html`
      <lr-icon-button name="close" label="Dismiss"></lr-icon-button>
    `)) as LyraIconButton;
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;
    const button = el.shadowRoot!.querySelector('[part~="button"]') as HTMLElement;
    expect(base.isSameNode(button)).to.be.true;
    expect(base.localName).to.equal('button');
  });

  it('renders safe href/target/download as a real anchor with a derived safe rel', async () => {
    const el = (await fixture(html`
      <lr-icon-button
        name="close"
        label="Download"
        href="https://example.com/icon.svg"
        target="_blank"
        download="icon.svg"
      ></lr-icon-button>
    `)) as LyraIconButton;
    const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect((anchor) != null).to.equal(true);
    expect(anchor.getAttribute('href')).to.equal('https://example.com/icon.svg');
    expect(anchor.target).to.equal('_blank');
    expect(anchor.rel).to.equal('noopener noreferrer');
    expect(anchor.download).to.equal('icon.svg');
    await expect(el).to.be.accessible();
  });

  // `aria-pressed` is not in `role="link"`'s supported set -- only a button can be a toggle -- so
  // forwarding a host `aria-pressed` onto the anchor fails axe's `aria-allowed-attr`. Dropping
  // `href` when disabled also drops the implicit role, and `aria-label` is prohibited on the
  // generic element that leaves behind, so an explicit `role="link"` replaces it.
  it('never forwards aria-pressed onto the anchor, while aria-current (global) still reaches it', async () => {
    const el = (await fixture(html`
      <lr-icon-button
        name="close"
        label="Pin"
        href="https://example.com"
        aria-pressed="true"
        aria-current="page"
      ></lr-icon-button>
    `)) as LyraIconButton;
    const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect(anchor.hasAttribute('aria-pressed'), 'role="link" does not support aria-pressed').to.equal(false);
    expect(anchor.getAttribute('aria-current')).to.equal('page');
    await expect(el).to.be.accessible();
  });

  it('gives a disabled link icon-button an explicit role="link" and keeps its name legal', async () => {
    const el = (await fixture(html`
      <lr-icon-button name="close" label="Download" href="https://example.com" disabled></lr-icon-button>
    `)) as LyraIconButton;
    const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect(anchor.hasAttribute('href'), 'a disabled link icon-button must not carry href').to.equal(false);
    expect(anchor.getAttribute('role')).to.equal('link');
    expect(anchor.getAttribute('aria-label')).to.equal('Download');
    await expect(el).to.be.accessible();
  });

  it('leaves an enabled link icon-button on its native role, with no explicit role attribute', async () => {
    const el = (await fixture(html`
      <lr-icon-button name="close" label="Download" href="https://example.com"></lr-icon-button>
    `)) as LyraIconButton;
    const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect(anchor.hasAttribute('role')).to.equal(false);
  });

  it('accepts a settable rel, strips opener, and force-adds the guard whenever target is set', async () => {
    const withoutTarget = (await fixture(html`
      <lr-icon-button name="close" label="Profile" href="https://example.com" rel="nofollow me"></lr-icon-button>
    `)) as LyraIconButton;
    const withoutTargetAnchor = withoutTarget.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect(withoutTarget.rel).to.equal('nofollow me');
    expect(withoutTargetAnchor.getAttribute('rel')).to.equal('nofollow me');

    const withTarget = (await fixture(html`
      <lr-icon-button name="close" label="Open" href="https://example.com" target="_blank" rel="opener nofollow"></lr-icon-button>
    `)) as LyraIconButton;
    const withTargetAnchor = withTarget.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    const rendered = withTargetAnchor.getAttribute('rel')!.split(' ');
    expect(rendered).to.not.include('opener');
    expect(rendered).to.include('nofollow');
    expect(rendered).to.include('noopener');
    expect(rendered).to.include('noreferrer');
  });

  it('preserves an empty download attribute and rejects non-downloadable schemes', async () => {
    const downloadable = (await fixture(html`
      <lr-icon-button
        name="close"
        label="Download"
        href="https://example.com/icon.svg"
        download
      ></lr-icon-button>
    `)) as LyraIconButton;
    const anchor = downloadable.shadowRoot!.querySelector('a')!;
    expect(anchor.hasAttribute('download')).to.be.true;
    expect(anchor.getAttribute('download')).to.equal('');

    const mail = (await fixture(html`
      <lr-icon-button
        name="close"
        label="Email"
        href="mailto:hello@example.com"
        download
      ></lr-icon-button>
    `)) as LyraIconButton;
    expect(mail.shadowRoot!.querySelector('a') === null).to.be.true;
    expect(mail.shadowRoot!.querySelector('button')).to.exist;

    mail.download = undefined;
    await mail.updateComplete;
    expect(mail.shadowRoot!.querySelector('a')!.getAttribute('href')).to.equal(
      'mailto:hello@example.com',
    );
    expect(mail.shadowRoot!.querySelector('a')!.hasAttribute('download')).to.be.false;
  });

  it('stops downloading when the download attribute is removed', async () => {
    const mail = (await fixture(html`
      <lr-icon-button name="close" label="Email" href="mailto:hello@example.com" download></lr-icon-button>
    `)) as LyraIconButton;
    expect(mail.shadowRoot!.querySelector('a') === null).to.be.true;
    mail.removeAttribute('download');
    await mail.updateComplete;
    const anchor = mail.shadowRoot!.querySelector('a')!;
    expect(anchor.getAttribute('href')).to.equal('mailto:hello@example.com');
    expect(anchor.hasAttribute('download')).to.be.false;
  });

  it('renders tel: and sms: hrefs as anchors, but not as download targets', async () => {
    for (const href of ['tel:+40700000100', 'sms:+40700000100']) {
      const el = (await fixture(html`
        <lr-icon-button name="close" label="Call" href=${href}></lr-icon-button>
      `)) as LyraIconButton;
      expect(el.shadowRoot!.querySelector('[part~="base"]')!.localName, href).to.equal('a');
      expect(el.shadowRoot!.querySelector('a')!.getAttribute('href'), href).to.equal(href);
      el.download = '';
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part~="base"]')!.localName, href).to.equal('button');
    }
  });

  it('makes disabled link mode inert and restores its href when re-enabled', async () => {
    const el = (await fixture(html`
      <lr-icon-button name="close" label="Open" href="https://example.com" disabled></lr-icon-button>
    `)) as LyraIconButton;
    let clicks = 0;
    el.addEventListener('click', () => clicks++);
    const anchor = el.shadowRoot!.querySelector('a[part~="base"]') as HTMLAnchorElement;
    expect(anchor.hasAttribute('href')).to.be.false;
    expect(anchor.getAttribute('aria-disabled')).to.equal('true');
    el.click();
    expect(clicks).to.equal(0);

    el.disabled = false;
    await el.updateComplete;
    expect(anchor.getAttribute('href')).to.equal('https://example.com');
    expect(anchor.getAttribute('aria-disabled')).to.equal('false');
    await expect(el).to.be.accessible();
  });

  it('falls back to the native button for an unsafe href', async () => {
    const el = (await fixture(html`
      <lr-icon-button name="close" label="Unsafe" href="javascript:alert(1)"></lr-icon-button>
    `)) as LyraIconButton;
    expect(el.shadowRoot!.querySelectorAll('a').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('button[part~="base"]').length).to.equal(1);
  });
});

describe('lr-icon-button relationship, toolbar and disabled-link lifecycle', () => {
  const control = (el: LyraIconButton): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;

  for (const mode of ['button', 'link'] as const) {
    it(`never copies host aria-describedby IDREFs onto the internal ${mode}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <p id="icon-help">Removes the row</p>
        <lr-icon-button name="close" label="Remove" .href=${mode === 'link' ? 'https://example.com/' : undefined}
          aria-describedby="icon-missing"></lr-icon-button>
      </div>`);
      const el = wrapper.querySelector<LyraIconButton>('lr-icon-button')!;
      await el.updateComplete;
      expect(control(el).getAttribute('aria-describedby'), 'a dangling reference is not copied').to.equal(null);
      el.setAttribute('aria-describedby', 'icon-help');
      await el.updateComplete;
      const help = wrapper.querySelector('#icon-help')!;
      if ('ariaDescribedByElements' in control(el)) {
        expect(control(el).ariaDescribedByElements?.includes(help)).to.equal(true);
      }
      help.remove();
      el.setAttribute('aria-describedby', 'icon-gone');
      await el.updateComplete;
      expect(control(el).getAttribute('aria-describedby'), 'a removed target is not restored as a raw IDREF').to.equal(null);
    });
  }

  it('keeps a toolbar tabindex lease on the control that replaces it when link mode toggles', async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button name="close" label="Close"></lr-icon-button>`);
    const [action] = el.getToolbarActions();
    action!.setTabIndex(-1);
    const button = control(el);
    expect(button.getAttribute('tabindex')).to.equal('-1');
    el.href = 'https://example.com/';
    await el.updateComplete;
    const anchor = control(el);
    expect(anchor === button).to.equal(false);
    expect(anchor.getAttribute('tabindex'), 'the replacement stays out of the toolbar tab order').to.equal('-1');
    el.href = undefined;
    await el.updateComplete;
    expect(control(el).getAttribute('tabindex')).to.equal('-1');
    action!.releaseTabIndex!();
    expect(control(el).hasAttribute('tabindex'), 'release restores the untouched control').to.equal(false);
  });

  it('suspends a toolbar lease on a disabled link, which any tabindex would make focusable', async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button name="close" label="Open" href="https://example.com/"></lr-icon-button>`);
    const [action] = el.getToolbarActions();
    action!.setTabIndex(0);
    expect(control(el).getAttribute('tabindex')).to.equal('0');
    el.disabled = true;
    await el.updateComplete;
    control(el).focus();
    expect(el.shadowRoot!.activeElement === null, 'disabling drops the leased tab stop').to.equal(true);
    action!.setTabIndex(0);
    control(el).focus();
    expect(el.shadowRoot!.activeElement === null, 'a later toolbar write does not restore it').to.equal(true);
    expect(control(el).hasAttribute('tabindex')).to.equal(false);
    action!.setTabIndex(-1);
    el.disabled = false;
    await el.updateComplete;
    expect(control(el).getAttribute('tabindex'), 'enabling applies the last requested value').to.equal('-1');
    action!.releaseTabIndex!();
    expect(control(el).hasAttribute('tabindex')).to.equal(false);
  });

  it('keeps a disabled link unfocusable and swallows its clicks', async () => {
    const el = await fixture<LyraIconButton>(html`<lr-icon-button name="close" label="Open" href="https://example.com/" disabled></lr-icon-button>`);
    const anchor = control(el) as HTMLAnchorElement;
    const events: string[] = [];
    for (const type of ['click', 'focus']) el.addEventListener(type, () => events.push(type));
    expect(anchor.hasAttribute('tabindex')).to.equal(false);
    anchor.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    anchor.click();
    expect(events).to.deep.equal([]);
  });
});
