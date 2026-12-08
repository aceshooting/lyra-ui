import { expect, fixture, html } from '@open-wc/testing';
import type { LyraHelp } from './help.class.js';
import type { LyraPopover } from '../../lr-popover.js';
import type { LyraIconButton } from '../../lr-icon-button.js';
import '../../lr-help.js';
import { registerIconLibrary, unregisterIconLibrary } from '../../../internal/icon-library.js';

function parts(el: LyraHelp) {
  const popover = el.shadowRoot!.querySelector<LyraPopover>('[part~="popover"]')!;
  const trigger = el.shadowRoot!.querySelector<LyraIconButton>('[part~="trigger"]')!;
  const control = (): HTMLButtonElement => trigger.shadowRoot!.querySelector('button')!;
  const glyph = el.shadowRoot!.querySelector<HTMLElement>('.glyph')!;
  const iconSlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="icon"]')!;
  return { popover, trigger, control, glyph, iconSlot };
}

async function settle(el: LyraHelp): Promise<LyraHelp> {
  await el.updateComplete;
  const { popover, trigger } = parts(el);
  await Promise.all([popover.updateComplete, trigger.updateComplete]);
  return el;
}

describe('lr-help top layer and trigger glyph', () => {
  it('forwards top-layer to the popover, live and reflected, and leaves it off when unset', async () => {
    const el = await settle(await fixture<LyraHelp>(html`<lr-help>Body</lr-help>`));
    const { popover } = parts(el);
    expect(el.topLayer).to.equal(false);
    expect(popover.topLayer).to.equal(false);
    expect(el.hasAttribute('top-layer')).to.equal(false);

    el.setAttribute('top-layer', '');
    await settle(el);
    expect(el.topLayer).to.equal(true);
    expect(popover.topLayer).to.equal(true);
    expect(popover.hasAttribute('top-layer')).to.equal(true);

    el.topLayer = false;
    await settle(el);
    expect(el.hasAttribute('top-layer')).to.equal(false);
    expect(popover.topLayer).to.equal(false);
  });

  it('keeps the built-in "?" glyph and the localized name when no glyph is authored', async () => {
    const el = await settle(await fixture<LyraHelp>(html`<lr-help>Body</lr-help>`));
    const { trigger, control, glyph, iconSlot } = parts(el);
    expect(el.icon).to.equal('');
    expect(el.library).to.equal(undefined);
    expect(trigger.icon).to.equal('');
    expect(trigger.library).to.equal(undefined);
    expect(iconSlot.assignedNodes().length).to.equal(0);
    expect(iconSlot.querySelector('svg') !== null).to.equal(true);
    expect(glyph.getAttribute('aria-hidden')).to.equal('true');
    expect(control().getAttribute('aria-label')).to.equal('Details');
  });

  it('replaces the glyph with slotted icon content and keeps the trigger name', async () => {
    const el = await settle(await fixture<LyraHelp>(html`<lr-help label="About uptime"
      ><svg slot="icon" id="custom" viewBox="0 0 24 24" width="1em" height="1em"><circle cx="12" cy="12" r="9"></circle></svg
      >Body</lr-help
    >`));
    const { control, glyph, iconSlot } = parts(el);
    expect(iconSlot.assignedElements().map(node => node.id)).to.deep.equal(['custom']);
    expect(glyph.getAttribute('aria-hidden')).to.equal('true');
    expect(control().getAttribute('aria-label')).to.equal('About uptime');
    // The slotted glyph inherits the help icon size, like the built-in one.
    el.style.setProperty('--lr-help-icon-size', '30px');
    const custom = el.querySelector('svg')!;
    expect(Math.round(custom.getBoundingClientRect().width)).to.equal(30);
  });

  it('forwards icon and library to the trigger, sized like the built-in glyph', async () => {
    const el = await settle(await fixture<LyraHelp>(html`<lr-help icon="search" library="default" style="--lr-help-icon-size: 30px">Body</lr-help>`));
    const { trigger, control, iconSlot } = parts(el);
    expect(trigger.icon).to.equal('search');
    expect(trigger.library).to.equal('default');
    // The named glyph replaces the "?" rather than rendering beside it.
    expect(iconSlot.querySelector('svg') === null).to.equal(true);
    expect(control().getAttribute('aria-label')).to.equal('Details');
    const icon = trigger.shadowRoot!.querySelector('lr-icon')!;
    expect(Math.round(icon.getBoundingClientRect().width)).to.equal(30);

    el.icon = '';
    await settle(el);
    expect(trigger.icon).to.equal('');
    expect(iconSlot.querySelector('svg') !== null).to.equal(true);
  });

  it('falls back to the "?" glyph when the named icon resolves in no library, and shows a built-in name', async () => {
    const previousWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => { warnings.push(String(args[0])); };
    let unknown: LyraHelp;
    try {
      unknown = await settle(await fixture<LyraHelp>(html`<lr-help icon="info">Body</lr-help>`));
    } finally {
      console.warn = previousWarn;
    }
    // Development builds name the unresolved icon; production builds stay silent.
    for (const message of warnings) expect(message).to.contain('icon="info"');
    const unknownParts = parts(unknown);
    expect(unknownParts.trigger.icon).to.equal('');
    expect(unknownParts.glyph.querySelector('svg')).to.not.equal(null);
    expect(unknownParts.glyph.getBoundingClientRect().width).to.be.greaterThan(4);

    const known = await settle(await fixture<LyraHelp>(html`<lr-help icon="calendar">Body</lr-help>`));
    const knownParts = parts(known);
    expect(knownParts.trigger.icon).to.equal('calendar');
    expect(knownParts.glyph.querySelector('svg') === null).to.equal(true);

    unknown.icon = 'calendar';
    await settle(unknown);
    expect(parts(unknown).trigger.icon).to.equal('calendar');
  });

  it('follows a library registered or removed after it renders', async () => {
    const previousWarn = console.warn;
    console.warn = () => {};
    let el: LyraHelp;
    try {
      el = await settle(await fixture<LyraHelp>(html`<lr-help icon="gear" library="help-late">Body</lr-help>`));
    } finally {
      console.warn = previousWarn;
    }
    const before = parts(el).trigger.icon;
    try {
      registerIconLibrary('help-late', { resolver: () => '' });
      await settle(el);
      const registered = parts(el).trigger.icon;
      unregisterIconLibrary('help-late');
      await settle(el);
      expect([before, registered, parts(el).trigger.icon]).to.deep.equal(['', 'gear', '']);
      expect(parts(el).iconSlot.querySelector('svg') !== null, 'the "?" returns').to.equal(true);
    } finally {
      unregisterIconLibrary('help-late');
    }
  });

  it('lets slotted icon content replace a named icon and keeps that glyph inert', async () => {
    const el = await settle(await fixture<LyraHelp>(html`<lr-help icon="calendar"
      ><svg slot="icon" tabindex="0" viewBox="0 0 24 24" width="1em" height="1em"><circle cx="12" cy="12" r="9"></circle></svg
      >Body</lr-help
    >`));
    const { trigger, glyph } = parts(el);
    expect([trigger.icon, trigger.shadowRoot!.querySelector('lr-icon') === null, glyph.inert]).to.deep.equal(['', true, true]);
  });

  it('names the trigger and popup from a host aria-label and ignores a blank label', async () => {
    const named = await settle(await fixture<LyraHelp>(html`<lr-help aria-label="About pricing" label="Ignored">Body</lr-help>`));
    const blank = await settle(await fixture<LyraHelp>(html`<lr-help label="   ">Body</lr-help>`));
    expect([
      parts(named).control().getAttribute('aria-label'),
      parts(named).popover.accessibleLabel,
      parts(blank).control().getAttribute('aria-label'),
      parts(blank).popover.accessibleLabel,
    ]).to.deep.equal(['About pricing', 'About pricing', 'Details', 'Details']);
  });
});
