import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-badge.js';
import '../../lr-tag.js';
import type { LyraBadge } from '../../lr-badge.js';

const base = (el: LyraBadge) => getComputedStyle(el.shadowRoot!.querySelector('[part~="base"]')!);

describe('lr-badge type tokens', () => {
  it('keeps medium weight and compact line height unset', async () => {
    const el = await fixture<LyraBadge>(html`<lr-badge>New</lr-badge>`);
    expect(base(el).fontWeight).to.equal('500');
  });

  it('applies --lr-badge-font-weight and --lr-badge-line-height', async () => {
    const el = await fixture<LyraBadge>(
      html`<lr-badge style="--lr-badge-font-weight: 800; --lr-badge-line-height: 30px">New</lr-badge>`,
    );
    expect([base(el).fontWeight, base(el).lineHeight]).to.deep.equal(['800', '30px']);
  });
});

describe('lr-badge and lr-tag font-family token', () => {
  it('keeps the inherited family when unset', async () => {
    const host = await fixture<HTMLElement>(
      html`<div style="font-family: Georgia, serif"><lr-badge>New</lr-badge><lr-tag>Tag</lr-tag></div>`,
    );
    for (const el of Array.from(host.querySelectorAll<LyraBadge>('lr-badge, lr-tag'))) {
      expect(base(el).fontFamily).to.equal(getComputedStyle(el).fontFamily);
    }
  });

  it('applies --lr-badge-font-family to both lr-badge and lr-tag', async () => {
    const host = await fixture<HTMLElement>(
      html`<div style="--lr-badge-font-family: monospace"><lr-badge>v1</lr-badge><lr-tag>v2</lr-tag></div>`,
    );
    for (const el of Array.from(host.querySelectorAll<LyraBadge>('lr-badge, lr-tag'))) {
      expect(base(el).fontFamily).to.equal('monospace');
    }
  });
});

describe('lr-badge border width, text transform, neutral dot and plain dot-only layout', () => {
  it('applies --lr-badge-border-width and --lr-badge-text-transform and keeps defaults unset', async () => {
    const host = await fixture<HTMLElement>(html`<div>
      <lr-badge id="plain">New</lr-badge>
      <lr-badge id="custom" style="--lr-badge-border-width: 3px; --lr-badge-text-transform: uppercase">New</lr-badge>
    </div>`);
    const plain = host.querySelector<LyraBadge>('#plain')!;
    const custom = host.querySelector<LyraBadge>('#custom')!;
    expect([base(plain).borderTopWidth, base(plain).textTransform]).to.deep.equal(['1px', 'none']);
    expect([base(custom).borderTopWidth, base(custom).textTransform]).to.deep.equal(['3px', 'uppercase']);
  });

  it('omits border, padding and min-height on dot-only appearance="plain" while keeping text plain badges framed', async () => {
    const host = await fixture<HTMLElement>(html`<div>
      <lr-badge id="dot-plain" dot appearance="plain" aria-label="Online"></lr-badge>
      <lr-badge id="dot-plain-override" dot appearance="plain" aria-label="Online"
        style="--lr-badge-border-width: 2px; --lr-badge-padding-inline: 6px; --lr-badge-min-height: 24px"></lr-badge>
      <lr-badge id="text-plain" appearance="plain">Draft</lr-badge>
    </div>`);
    const dotPlain = host.querySelector<LyraBadge>('#dot-plain')!;
    const dotOverride = host.querySelector<LyraBadge>('#dot-plain-override')!;
    const textPlain = host.querySelector<LyraBadge>('#text-plain')!;
    const dotStyle = base(dotPlain);
    expect(dotStyle.borderTopWidth).to.equal('0px');
    expect(dotStyle.paddingInlineStart).to.equal('0px');
    expect(dotStyle.minBlockSize).to.equal('0px');
    const overrideStyle = base(dotOverride);
    expect([overrideStyle.borderTopWidth, overrideStyle.paddingInlineStart, overrideStyle.minBlockSize])
      .to.deep.equal(['2px', '6px', '24px']);
    expect(parseFloat(base(textPlain).minBlockSize)).to.be.greaterThan(0);
    expect(parseFloat(base(textPlain).paddingInlineStart)).to.be.greaterThan(0);
  });

  it('paints a variant="neutral" dot with --lr-color-text-quiet while accent keeps on-loud contrast', async () => {
    const host = await fixture<HTMLElement>(html`<div data-lr-theme-scope
      style="--lr-color-text-quiet: rgb(12, 34, 56); --lr-color-neutral-on-loud: rgb(250, 250, 250)">
      <lr-badge id="neutral" variant="neutral" dot aria-label="Idle"></lr-badge>
      <lr-badge id="neutral-accent" variant="neutral" appearance="accent" dot aria-label="Idle"></lr-badge>
    </div>`);
    const dotOf = (id: string) => getComputedStyle(host.querySelector<LyraBadge>(`#${id}`)!.shadowRoot!.querySelector('[part="dot"]')!).backgroundColor;
    expect(dotOf('neutral')).to.equal('rgb(12, 34, 56)');
    expect(dotOf('neutral-accent')).to.equal('rgb(250, 250, 250)');
  });
});
