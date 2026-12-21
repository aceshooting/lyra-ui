import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-attachment-chip.js';
import type { LyraAttachmentChip } from '../../lr-attachment-chip.js';
import { makeFile } from '../../../../test/attachment-chip-fixtures.js';

expectLocaleFallback('ar-EG', ['attachmentRetryWithContext', 'attachmentUntitledFile', 'attachmentUploadFailed', 'attachmentUploadingProgress', 'attachmentUploadingWithContext', 'removeWithContext']);

describe('size density', () => {
  interface Density {
    borderStyle: string;
    borderRadius: string;
    padding: string;
    fontSize: string;
    gap: string;
    thumbnail: string;
  }
  const densityOf = (el: LyraAttachmentChip): Density => {
    const base = getComputedStyle(el.shadowRoot!.querySelector('[part="base"]')!);
    const thumbnail = getComputedStyle(el.shadowRoot!.querySelector('[part="thumbnail"]')!);
    return {
      borderStyle: base.borderTopStyle,
      borderRadius: base.borderTopLeftRadius,
      padding: base.padding,
      fontSize: base.fontSize,
      gap: base.gap,
      thumbnail: thumbnail.inlineSize,
    };
  };

  it('defaults to no size and no compact, unchanged visual chrome', async () => {
    const el = (await fixture(html`<lr-attachment-chip name="a.png"></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect(el.size).to.be.undefined;
    expect(el.hasAttribute('compact')).to.be.false;
    expect(el.hasAttribute('size')).to.be.false;
  });

  it('shrinks font-size and gap at small size via themeable custom properties', async () => {
    const el = (await fixture(html`<lr-attachment-chip size="s" name="a.png"></lr-attachment-chip>`)) as LyraAttachmentChip;
    const nonCompact = (await fixture(html`<lr-attachment-chip name="a.png"></lr-attachment-chip>`)) as LyraAttachmentChip;
    const compact = densityOf(el);
    const plain = densityOf(nonCompact);
    expect(parseFloat(compact.fontSize)).to.be.lessThan(parseFloat(plain.fontSize));
    expect(compact.gap).to.not.equal(plain.gap);
  });

  it('selects the small size density at s and below, in either spelling, and the default at m and above', async () => {
    const plain = densityOf((await fixture(html`<lr-attachment-chip name="a.png"></lr-attachment-chip>`)) as LyraAttachmentChip);
    const small = densityOf((await fixture(html`<lr-attachment-chip size="s" name="a.png"></lr-attachment-chip>`)) as LyraAttachmentChip);
    expect(small).to.not.deep.equal(plain);
    for (const size of ['2xs', 'xs', 'small'] as const) {
      const el = (await fixture(html`<lr-attachment-chip size=${size} name="a.png"></lr-attachment-chip>`)) as LyraAttachmentChip;
      expect(densityOf(el), size).to.deep.equal(small);
    }
    for (const size of ['m', 'medium', 'l', 'large', 'xl'] as const) {
      const el = (await fixture(html`<lr-attachment-chip size=${size} name="a.png"></lr-attachment-chip>`)) as LyraAttachmentChip;
      expect(densityOf(el), size).to.deep.equal(plain);
    }
  });

  it('normalizes an unsupported size to the omitted state and removes the attribute', async () => {
    const el = (await fixture(html`<lr-attachment-chip size="s" name="a.png"></lr-attachment-chip>`)) as LyraAttachmentChip;
    expect(el.getAttribute('size')).to.equal('s');
    el.size = 'huge' as LyraAttachmentChip['size'];
    await el.updateComplete;
    expect(el.size).to.be.undefined;
    expect(el.hasAttribute('size')).to.be.false;
  });

});

describe('thumbnailOnly', () => {
  it('hides [part=meta] for an image chip at the small size density with thumbnailOnly set', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip size="s" thumbnail-only name="a.png" mime-type="image/png"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const meta = el.shadowRoot!.querySelector('[part="meta"]') as HTMLElement;
    expect(getComputedStyle(meta).display).to.equal('none');
  });

  it('hides [part=meta] when image MIME type comes from a real File object', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip size="s" thumbnail-only .file=${makeFile('a.png', 'image/png')}></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    const meta = el.shadowRoot!.querySelector('[part="meta"]') as HTMLElement;
    expect(getComputedStyle(meta).display).to.equal('none');
  });

  it('leaves [part=meta] visible for a non-image chip even when thumbnailOnly is set', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip size="s" thumbnail-only name="a.pdf" mime-type="application/pdf"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const meta = el.shadowRoot!.querySelector('[part="meta"]') as HTMLElement;
    expect(getComputedStyle(meta).display).to.not.equal('none');
  });

  it('defaults to false, unchanged visual chrome even at the small size density', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip size="s" name="a.png" mime-type="image/png"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    expect(el.thumbnailOnly).to.be.false;
    const meta = el.shadowRoot!.querySelector('[part="meta"]') as HTMLElement;
    expect(getComputedStyle(meta).display).to.not.equal('none');
  });

  it('shows [part=meta] again when size changes from small to medium', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip size="s" thumbnail-only name="a.png" mime-type="image/png"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    el.size = 'm';
    await el.updateComplete;
    const meta = el.shadowRoot!.querySelector('[part="meta"]') as HTMLElement;
    expect(getComputedStyle(meta).display).to.not.equal('none');
  });
});

describe('themeable padding', () => {
  it('defaults [part=base] padding to today\'s hardcoded values at the default density', async () => {
    const el = (await fixture(html`<lr-attachment-chip name="a.png"></lr-attachment-chip>`)) as LyraAttachmentChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    // --lr-space-xs (0.25rem = 4px) block, --lr-space-s (0.5rem = 8px) inline -- byte-identical
    // to the previously-hardcoded `var(--lr-space-xs) var(--lr-space-s)`.
    expect(getComputedStyle(base).paddingBlockStart).to.equal('4px');
    expect(getComputedStyle(base).paddingInlineStart).to.equal('8px');
  });

  it('honors --lr-attachment-chip-padding at the default density', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip name="a.png" style="--lr-attachment-chip-padding: 3px 5px"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).paddingBlockStart).to.equal('3px');
    expect(getComputedStyle(base).paddingInlineStart).to.equal('5px');
  });

  it('defaults compact-density [part=base] padding to today\'s hardcoded values', async () => {
    const el = (await fixture(html`<lr-attachment-chip size="s" name="a.png"></lr-attachment-chip>`)) as LyraAttachmentChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    // --lr-size-0-125rem (2px) block, --lr-space-xs (4px) inline -- byte-identical to the
    // previously-hardcoded `var(--lr-size-0-125rem) var(--lr-space-xs)`.
    expect(getComputedStyle(base).paddingBlockStart).to.equal('2px');
    expect(getComputedStyle(base).paddingInlineStart).to.equal('4px');
  });

  it('honors --lr-attachment-chip-compact-padding at the small size density', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip size="s" name="a.png" style="--lr-attachment-chip-compact-padding: 1px 6px"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).paddingBlockStart).to.equal('1px');
    expect(getComputedStyle(base).paddingInlineStart).to.equal('6px');
  });

  it('reduces [part=base] padding, symmetrically, when the small size density and thumbnailOnly actually hide [part=meta]', async () => {
    const el = (await fixture(
      html`<lr-attachment-chip size="s" thumbnail-only name="a.png" mime-type="image/png"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    // --lr-size-0-125rem (2px) on every side, less than the ordinary size="s" row's 4px inline
    // component, which was sized for a text row this lone-thumbnail chip no longer renders.
    expect(getComputedStyle(base).paddingBlockStart).to.equal('2px');
    expect(getComputedStyle(base).paddingInlineStart).to.equal('2px');
  });

  it('honors --lr-attachment-chip-compact-thumbnail-only-padding', async () => {
    const el = (await fixture(html`
      <lr-attachment-chip
        size="s"
        thumbnail-only
        name="a.png"
        mime-type="image/png"
        style="--lr-attachment-chip-compact-thumbnail-only-padding: 7px"
      ></lr-attachment-chip>
    `)) as LyraAttachmentChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).paddingBlockStart).to.equal('7px');
    expect(getComputedStyle(base).paddingInlineStart).to.equal('7px');
  });

  it('leaves the ordinary small size padding in place for a non-image compact-density thumbnailOnly chip', async () => {
    // thumbnailOnly has no effect for a non-image chip (per its own doc), so [part=meta] stays
    // visible and the reduced thumbnail-only padding must not apply -- proving the :has() gate
    // tracks the actually-rendered state, not just the two reflected attributes.
    const el = (await fixture(
      html`<lr-attachment-chip size="s" thumbnail-only name="a.pdf" mime-type="application/pdf"></lr-attachment-chip>`,
    )) as LyraAttachmentChip;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(getComputedStyle(base).paddingBlockStart).to.equal('2px');
    expect(getComputedStyle(base).paddingInlineStart).to.equal('4px');
  });
});

expectStaleAttribute('lr-attachment-chip', 'previewable');
