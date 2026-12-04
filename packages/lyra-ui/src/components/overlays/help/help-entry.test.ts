import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraHelp } from './help.class.js';
import type { LyraIconButton } from '../../lr-icon-button.js';
// Deliberately the ONLY registration import: an app that loads just the lr-help entry must still
// render every documented trigger glyph, so nothing else may define <lr-icon> on this page.
import '../../lr-help.js';

async function trigger(el: LyraHelp): Promise<LyraIconButton> {
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<LyraIconButton>('[part~="trigger"]')!;
  await button.updateComplete;
  return button;
}

function glyphWidth(el: LyraHelp): number {
  const svg = el.shadowRoot!.querySelector('.glyph svg');
  return svg === null ? 0 : svg.getBoundingClientRect().width;
}

describe('lr-help: registration entry alone', () => {
  it('registers lr-icon so a named built-in icon renders in the trigger', async () => {
    expect(customElements.get('lr-icon') !== undefined, 'lr-icon is defined').to.equal(true);
    const el = await fixture<LyraHelp>(html`<lr-help icon="calendar" style="--lr-help-icon-size: 24px">Body</lr-help>`);
    const button = await trigger(el);
    const icon = button.shadowRoot!.querySelector('lr-icon');
    expect(icon !== null, 'trigger renders an lr-icon').to.equal(true);
    await waitUntil(() => icon!.shadowRoot?.querySelector('svg') != null, 'lr-icon paints an svg');
    const svg = icon!.shadowRoot!.querySelector('svg')!;
    const rect = svg.getBoundingClientRect();
    expect(Math.round(rect.width)).to.equal(24);
    expect(Math.round(rect.height)).to.equal(24);
    // The named glyph replaces the "?" rather than rendering beside it.
    expect(glyphWidth(el)).to.equal(0);
  });

  it('keeps the "?" glyph for an unknown name and with no icon', async () => {
    const previousWarn = console.warn;
    console.warn = () => {};
    let unknown: LyraHelp;
    try {
      unknown = await fixture<LyraHelp>(html`<lr-help icon="no-such-glyph">Body</lr-help>`);
      await trigger(unknown);
    } finally {
      console.warn = previousWarn;
    }
    expect((await trigger(unknown)).icon).to.equal('');
    expect(glyphWidth(unknown)).to.be.greaterThan(4);

    const plain = await fixture<LyraHelp>(html`<lr-help>Body</lr-help>`);
    expect((await trigger(plain)).icon).to.equal('');
    expect(glyphWidth(plain)).to.be.greaterThan(4);
  });
});
