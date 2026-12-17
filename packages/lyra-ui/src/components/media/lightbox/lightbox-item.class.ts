import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query } from 'lit/decorators.js';
import { ifDefined } from 'lit/directives/if-defined.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { slotConsumerNodes, slotContentKindOf, type SlotContentKind } from '../../../internal/slot-content.js';
import { shouldIgnoreActivationKey } from '../../../internal/list-navigation.js';
import { playIcon } from '../../../internal/icons.js';
import { tag } from '../../../internal/prefix.js';
import { safeLinkHref, safeMediaSrcFor } from '../../../internal/safe-url.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { styles } from './lightbox-item.styles.js';
import { chooseSrcsetCandidate } from '../../../internal/srcset.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_open } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** The kind of media an item shows in the lightbox. */
export type LyraLightboxItemType = 'image' | 'video';

const ITEM_TYPES = ['image', 'video'] as const;
const itemType = literalSetConverter(ITEM_TYPES, 'image');

/** A direct `<template>` child holds custom slide content and shows nothing on the page. */
function isTemplate(node: Node): boolean {
  return node.nodeType === 1 && (node as Element).localName === 'template';
}

/** Whole-number pixel dimension from an attribute or property, or `undefined` when blank/invalid. */
function dimension(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? finiteInteger(Math.round(parsed), 1, 1) : undefined;
}

/**
 * `<lr-lightbox-item>` -- one image or video of an `<lr-lightbox>`, wrapping the thumbnail that
 * opens it. It mirrors `wa-lightbox-item`. Each item renders a real link to its full-size media
 * (`src`) into its shadow DOM. A server-rendered item keeps that link without client JavaScript,
 * and modified clicks follow it normally. The parent lightbox intercepts a plain click and opens
 * at that item instead. An item without `src` renders
 * a button-like trigger with the same keyboard behavior. A nonblank host `aria-label` names
 * either trigger. Otherwise it uses the visible thumbnail content, the item's alternative text,
 * or the localized `open` label.
 *
 * Every URL is validated before use: the link `href` must pass `safeLinkHref()` and the media
 * handed to the lightbox must pass `safeMediaSrc()`; a rejected URL leaves the trigger a button
 * and the item out of the viewer's media.
 *
 * `srcset` and `sizes` choose the full-size candidate the lightbox loads: the smallest candidate
 * that covers the viewer's width (or `sizes`, when it is a single `px`/`vw` length), else the
 * largest. `width` and `height` reserve the item's own space (and the viewer's placeholder) before
 * the media loads, so a gallery does not shift as it fills in.
 *
 * **Custom content.** For anything other than an image or a native video (an embed, a player, a
 * comparison, another component), put it in a `<template>` that is a direct child of the item.
 * The lightbox copies the template's content into the slide only while that slide is shown, so
 * nothing in it loads or runs before then, and removes the copy when the slide changes or the
 * viewer closes. The copy is light DOM, so page styles apply. `src` is optional for such an item
 * (it provides the server-rendered link when set), `width` and `height` give the slide its
 * proportions, and custom content cannot be zoomed. The slotted `<img>` or `thumbnail` remains
 * the item's page thumbnail and its thumbnail in the strip.
 *
 * @customElement lr-lightbox-item
 * @slot - The item's thumbnail, usually an `<img>`. Clicking it opens the lightbox at this item.
 *   A direct `<template>` child is not shown here; it holds the item's custom slide content.
 *   Leave it empty (with no `thumbnail`) for an item that only appears inside the lightbox.
 * @slot caption - Optional caption text shown with the item in the lightbox. Not displayed on the
 *   page; the lightbox reads its text content.
 * @slot play-icon - Optional play icon shown over a video item's thumbnail.
 * @csspart trigger - The link (or button-like anchor) that wraps the thumbnail and opens the lightbox.
 * @csspart thumbnail-image - The image rendered from `thumbnail` when nothing visible is slotted.
 * @csspart play-button - The play button shown over a video's thumbnail.
 * @cssstate active - Present while this is the current item of an open lightbox.
 * @cssstate empty - Present when nothing visible is slotted (a `<template>` or whitespace does not
 *   count) and no usable `thumbnail` is set; such an item is not displayed on the page.
 * @cssstate morphing - Present while the lightbox runs its open or close motion for this item.
 * @csspart play-glyph - The default play glyph inside the `play-icon` slot.
 * @status stable
 * @since 32.1.0
 */
export class LyraLightboxItem extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    open: LYRA_DEFAULT_open,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  @query('[part="trigger"]') private triggerEl?: HTMLAnchorElement;
  private readonly itemInternals = attachInternalsSafely(this);

  private _type: LyraLightboxItemType = 'image';

  /**
   * The kind of media shown in the lightbox. A `video` item shows a play button over its thumbnail.
   * @default 'image'
   */
  @property({ reflect: true, converter: itemType })
  get type(): LyraLightboxItemType {
    return this._type;
  }
  set type(next: LyraLightboxItemType) {
    const normalized = itemType.normalizeReflected(this, 'type', next);
    const old = this._type;
    if (old === normalized) return;
    this._type = normalized;
    this.requestUpdate('type', old);
  }

  /** URL of the full-size image or video. The trigger links to it, including in server-rendered HTML without client JavaScript. */
  @property() src = '';

  /** Image sources for the full-size image, in `<img srcset>` format. */
  @property() srcset = '';

  /** The `sizes` hint for `srcset`; a single `px` or `vw` length narrows the chosen candidate. */
  @property() sizes = '';

  /** Alternative text for the full-size media. Defaults to the slotted thumbnail's `alt`. */
  @property() alt = '';

  /** Plain-text caption shown with the item in the lightbox (the `caption` slot is an alternative). */
  @property() caption = '';

  /** Thumbnail URL for the strip and the item itself when no `<img>` is slotted. */
  @property() thumbnail = '';

  /** Intrinsic width of the full-size media in pixels. Pair with `height` to reserve space. */
  // numeric-guard-exempt: dimension() and the parent lightbox admit only finite positive sizes.
  @property({ converter: { fromAttribute: (value: string | null) => dimension(value) } })
  width?: number;

  /** Intrinsic height of the full-size media in pixels. */
  // numeric-guard-exempt: same handling as width above.
  @property({ converter: { fromAttribute: (value: string | null) => dimension(value) } })
  height?: number;

  /** @internal The slotted thumbnail image, if any. Only the default slot holds the thumbnail, so an
   *  image inside the caption or play icon never stands in for it. */
  get thumbnailElement(): HTMLImageElement | null {
    for (const node of slotConsumerNodes(this)) {
      if (node.nodeType !== 1) continue;
      const element = node as Element;
      const image = element.localName === 'img' ? element : element.querySelector('img');
      if (image) return image as HTMLImageElement;
    }
    return null;
  }

  /** @internal The direct `<template>` child holding custom slide content, if any. */
  get slideTemplate(): HTMLTemplateElement | null {
    return this.querySelector(':scope > template');
  }

  /** @internal Thumbnail URL from the slotted image or the `thumbnail` property, already validated. */
  get thumbnailSrc(): string {
    const image = this.thumbnailElement;
    return safeMediaSrcFor(this, image?.currentSrc || image?.getAttribute('src') || this.thumbnail) ?? '';
  }

  /** @internal Alt text for the lightbox. */
  get resolvedAlt(): string {
    return this.alt || this.thumbnailElement?.alt || '';
  }

  /** @internal Caption text for the lightbox: the `caption` property, else the text of every node
   *  in the `caption` slot, including nodes a forwarding slot passes on. */
  get captionText(): string {
    if (this.caption) return this.caption;
    return slotConsumerNodes(this, 'caption')
      // Slotted nodes are elements, text or comments, whose text is never null.
      .map((node) => node.textContent!.trim())
      .filter(Boolean)
      .join(' ');
  }

  /** @internal The validated full-size URL the lightbox loads: an image's `srcset` choice, else `src`. */
  get mediaSrc(): string {
    const candidate = this.type === 'image' && this.srcset
      ? chooseSrcsetCandidate(this.srcset, this.sizes, this.ownerDocument.defaultView)
      : '';
    return (candidate && safeMediaSrcFor(this, candidate)) || (safeMediaSrcFor(this, this.src) ?? '');
  }

  /** @internal Called by the parent lightbox to publish its `active` and `morphing` states. */
  setViewerState(name: 'active' | 'morphing', present: boolean): void {
    setCustomState(this.itemInternals, name, present);
  }

  /** Focuses the item's trigger. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.triggerEl?.focus(options);
  }

  /** Blurs the item's trigger. */
  override blur(): void {
    this.triggerEl?.blur();
  }

  /** A click dispatched at the host itself (`item.click()`) activates the trigger instead, as a
   *  click on it would: the parent lightbox opens at this item and a standalone item follows its
   *  link. Listeners see only that one forwarded click. */
  private onHostClick = (event: MouseEvent): void => {
    const trigger = this.triggerEl;
    if (!trigger || event.composedPath()[0] !== this) return;
    event.stopImmediatePropagation();
    trigger.click();
  };

  /** Default-slot content that shows on the page; the custom-slide `<template>` and whitespace do not. */
  private pageContent(): SlotContentKind {
    return slotContentKindOf(slotConsumerNodes(this).filter((node) => !isTemplate(node)));
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncContentState();
    this.notifyLightbox();
  }

  /** The `thumbnail` image shows only while the default slot has nothing visible, and an item with
   *  neither is empty. Kept outside the template so a server-rendered image hydrates unchanged. */
  private syncContentState(): void {
    const content = this.pageContent();
    const empty = content === 0 && !safeMediaSrcFor(this, this.thumbnail);
    this.toggleAttribute('data-empty', empty);
    setCustomState(this.itemInternals, 'empty', empty);
    const image = this.renderRoot.querySelector<HTMLImageElement>('[part="thumbnail-image"]');
    if (image) image.hidden = content !== 0;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('click', this.onHostClick);
    this.notifyLightbox();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('click', this.onHostClick);
    // The parent lightbox owns these while the item is its current one; a removed item is not.
    // Its item observer notices the removal, and a reconnected current item is marked again.
    this.removeAttribute('data-active');
    setCustomState(this.itemInternals, 'active', false);
    setCustomState(this.itemInternals, 'morphing', false);
  }

  private notifyLightbox(): void {
    const parent = this.closest(tag('lightbox')) as (HTMLElement & { itemChanged?: () => void }) | null;
    parent?.itemChanged?.();
  }

  private onSlotChange = (): void => {
    this.requestUpdate();
  };

  private onCaptionChange = (): void => {
    this.notifyLightbox();
  };

  /** Without a usable URL the trigger is not a real link, so it takes a button's keyboard behavior:
   *  its own plain Enter or Space activates it once, never a chord, a held key or a key pressed in
   *  slotted content. */
  private onKeyDown = (event: KeyboardEvent): void => {
    if (safeLinkHref(this.src) || (event.key !== 'Enter' && event.key !== ' ')) return;
    if (event.target !== event.currentTarget || shouldIgnoreActivationKey(event) || event.shiftKey) return;
    event.preventDefault();
    this.triggerEl?.click();
  };

  protected override render(): TemplateResult {
    const href = safeLinkHref(this.src) ?? undefined;
    const width = dimension(this.width);
    const height = dimension(this.height);
    const thumbnail = safeMediaSrcFor(this, this.thumbnail);
    const thumbnailImage = this.thumbnailElement;
    const content = this.pageContent();
    const nativeName = content === 1 || normalizeLabel(thumbnailImage?.alt)
      || (thumbnail && normalizeLabel(this.alt) && content === 0);
    const name = normalizeLabel(hostAriaLabel(this))
      ?? (nativeName ? undefined : normalizeLabel(this.alt) ?? this.localize('open'));
    // Flush bindings: a consumer's `white-space: pre*` must not render template formatting.
    return html`<a
        part="trigger"
        href=${ifDefined(href)}
        role=${ifDefined(href ? undefined : 'button')}
        tabindex=${ifDefined(href ? undefined : '0')}
        aria-haspopup="dialog"
        aria-label=${ifDefined(name)}
        @keydown=${this.onKeyDown}
      ><slot @slotchange=${this.onSlotChange}></slot>${thumbnail
          ? html`<img
              part="thumbnail-image"
              src=${thumbnail}
              alt=${this.resolvedAlt}
              width=${ifDefined(width)}
              height=${ifDefined(height)}
              loading="lazy"
            />`
          : nothing}<slot name="caption" @slotchange=${this.onCaptionChange}></slot><span
          part="play-button"
          ?hidden=${this.type !== 'video'}
          aria-hidden="true"
        ><slot name="play-icon"><span part="play-glyph">${playIcon()}</span></slot></span></a>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-lightbox-item': LyraLightboxItem;
  }
}
