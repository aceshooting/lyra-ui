export type {} from '../../overlays/skeleton/skeleton.class.js';
import { acquireMappedShikiHighlighter } from '../../../internal/shiki/mapped-language.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import {
  loadShikiHighlighterCore,
  normalizeShikiLanguage,
  resolvedShikiLanguages,
  type ShikiLanguageSource,
} from './shiki-types.js';
import { withRegisteredCodeGrammars } from './code-grammar-registry.js';
import { styles } from './code-block.styles.js';
import { LyraCodeBlockBase, type LyraCodeBlockBaseEventMap } from './code-block-base.class.js';
import {
  codeBlockPreSuppliedGrammar,
  codeBlockShowsSkeleton,
  resolveCodeBlockPreSuppliedGrammar,
} from './code-block-shared.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_codeBlockHighlightLimit, LYRA_DEFAULT_codeBlockToggle, LYRA_DEFAULT_codeRegion, LYRA_DEFAULT_codeRegionWithLanguage, LYRA_DEFAULT_copyCode } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_copied, LYRA_DEFAULT_copiedToClipboard, LYRA_DEFAULT_copy, LYRA_DEFAULT_copyFailed } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraCodeBlockToggleDetail } from './code-block-shared.js';
export type { LyraCodeBlockLoadDetail } from './code-block-base.class.js';

export interface LyraCodeBlockCoreEventMap extends LyraCodeBlockBaseEventMap {}
/**
 * `<lr-code-block-core>` — a build-lean variant of `<lr-code-block>` for
 * a consumer whose `languages` map already covers every language it will
 * ever render. It only ever calls `loadShikiHighlighterCore()` (from the peer-neutral Shiki
 * capability leaf) with `languages`' already-resolved entries — never `loadShikiHighlighter()`, the
 * default ~200-language dynamic-import table loader `<lr-code-block>` calls. This component's own
 * module never textually contains a call to (or import of) `loadShikiHighlighter` at all, so a
 * consumer importing `@aceshooting/lyra-ui/components/lr-code-block-core.js` instead of
 * `@aceshooting/lyra-ui/components/lr-code-block.js` gets a genuinely shiki-full-table-free build.
 *
 * A `languages` entry may also be a lazy loader (`() => import('@shikijs/langs/<name>')`) instead
 * of an already-resolved grammar — resolved and registered into the highlighter (via
 * `HighlighterCore.loadLanguage()`) the first time a fence actually requests that key, memoized per
 * key so it is never re-imported. See the `languages` property doc for the exact shape.
 *
 * A `language` value absent from `languages` always renders the plain
 * `<pre><code>` fallback — there is no default/full-table highlighter here
 * to fall back to, unlike `<lr-code-block>`'s dynamic-import path for an
 * unmapped language, and neither does a `languages` entry whose lazy loader rejects. That fallback
 * is the *default* rendering path, not a degraded one, same as `<lr-code-block>`'s own plain-text
 * fallback.
 *
 * Everything else — `code`/`language`/`filename`/`without-copy-button`/`collapsible`/
 * `collapsed`/`maxHeight`, the copy button, the collapse header toggle, the
 * loading-skeleton behavior while the fine-grained highlighter itself
 * resolves — matches `<lr-code-block>` exactly. A host `aria-label` (or
 * the matching `accessibleLabel` property) is forwarded to the internal
 * focusable element that owns the named `group` role.
 *
 * Source can also be given as the element's light-DOM text (text nodes, a `<script type="text/plain">`
 * or a `<template>`; children with a `slot` attribute are excluded). It is dedented, and
 * `without-dedent` keeps it as written apart from the newline right after the opening tag. A
 * non-empty `code` property wins and is never dedented. `wrap` wraps long lines instead of
 * scrolling; both plain and highlighted rendering honor it. `label` aliases the host `aria-label`
 * and `without-copy` aliases `without-copy-button`.
 *
 * Adopts the `line-range` slice of this library's shared anchor-target contract, identical to
 * `<lr-code-block>`: `highlights`/`activeHighlightId` paint (and `highlight-lines` additionally
 * marks) per-line emphasis in both the shiki and plain-text-fallback rendering paths identically,
 * and `scrollToAnchor()` resolves a `line-range` anchor. `activatable-lines` is a separate, purely
 * local affordance that turns the (`line-numbers`-gated) gutter into a keyboard-navigable,
 * clickable roving-tabindex group emitting `lr-line-activate` — it doesn't require `highlights` to
 * be set. If controlled `code` shrinks while a line owns focus, focus follows the clamped
 * surviving line through both plain and highlighted DOM replacement; an explicit move to another
 * control during the update is never overridden.
 *
 * Direction: inside a right-to-left document the code body (`::part(body)`) is laid out
 * left-to-right and its scroll area opens at the start of the code, so under `dir="rtl"` its
 * vertical scrollbar sits on the physical right. The language badge is a left-to-right isolate and
 * the file name renders inside a first-strong `<bdi>` (its text content is unchanged); the header
 * row itself still follows the page direction. An outer `::part(body) { direction: rtl }` rule
 * restores right-to-left code. Bidi formatting characters inside code are rendered as authored.
 *
 * @customElement lr-code-block-core
 * @event lr-copy - The raw `code` was written to the clipboard. Frozen detail:
 *   `{ ok: true, text }`.
 * @slot - The code to display, as text (or a `<script type="text/plain">` or `<template>`) when
 *   `code` is empty. Read as source rather than projected; dedented unless `without-dedent`.
 * @event lr-error - Clipboard writing failed; generic no-detail notification.
 * @event lr-load - Highlighting settled for the current `language`. `detail: { highlighted }` is
 *   `true` when the grammar loaded and the code was highlighted (fired again each time new
 *   highlighted output replaces the old), and `false` once when no grammar exists and the code
 *   renders as plain text, alongside `:state(error)`.
 * @event lr-copy-error - Clipboard writing failed. Frozen detail:
 *   `{ ok: false, text, reason, error }`, where `reason` is
 *   `'unsupported' | 'denied' | 'failed'`.
 * @event lr-toggle-request - Cancelable request emitted before collapse state changes.
 *   `detail: { expanded }` carries the proposed next state.
 * @event lr-toggle - The collapse/expand header button was activated.
 *   `detail: { expanded }` carries the resulting state, matching
 *   `<lr-thinking-panel>`'s own `lr-toggle` event name and shape convention.
 * @event lr-line-activate - A gutter line number was activated (click, or Enter/Space while
 *   focused) while `activatable-lines` is set. `detail: { line }`.
 * @event lr-text-select - Fired when a text selection inside the code body ends. `detail: {
 *   text, anchor, rects }`; `anchor` is a `line-range` anchor covering the selected lines.
 * @csspart base - The outer container.
 * @csspart header - The row above the code (filename/language/copy/toggle),
 *   present whenever there's anything to put in it.
 * @csspart filename - The `filename` text, when set.
 * @csspart language - The `language` badge, when set, so the language is
 *   exposed to assistive tech as visible text rather than only a `language`
 *   attribute a screen reader would never announce.
 * @csspart copy-button - The copy-to-clipboard control, unless `without-copy-button`. A composed
 *   `<lr-icon-button>` as of 16.0.0: it still owns the accessible name, the activation and the part
 *   names, while its background, radius, hover/press mixes, focus ring and hit-area floor now come
 *   from `--lr-icon-button-*`. Also carries `copy-button-text` or `copy-button-icon` for the active
 *   `copyAppearance`, since a state cannot be selected with `::part(copy-button)[attr]`.
 * @csspart copy-button-text - The copy control while `copyAppearance` is `'text'`.
 * @csspart copy-button-icon - The copy control while `copyAppearance` is `'icon'`.
 * @csspart copy-button-control - The copy control's own native `<button>`, forwarded because the
 *   painted surface sits one shadow boundary deeper than `copy-button`.
 * @csspart copy-button__button - Alias of `copy-button-control`.
 * @csspart copy-button__copy-icon - The copy glyph at rest while `copyAppearance` is `'icon'`.
 * @csspart copy-button__success-icon - The check glyph after a successful copy while
 *   `copyAppearance` is `'icon'`.
 * @csspart copy-button__error-icon - The error glyph after a failed copy while `copyAppearance` is
 *   `'icon'`.
 * @csspart copy-button__feedback - Visually hidden, `aria-hidden` mirror of the copy outcome text;
 *   empty at rest.
 * @cssstate loading - A `language` is set and its grammar (or the highlighter) is still loading.
 * @cssstate error - No grammar exists for the current `language`; the code renders as plain text.
 * @cssstate highlighted - The code is rendered with syntax highlighting.
 * @csspart header-actions - The wrapper around the `header-actions` slot, at the trailing end of
 *   the header row.
 * @slot header-actions - Extra controls for the header row, rendered after the copy control. Their
 *   presence alone is enough to render the header.
 * @csspart toggle - The collapse/expand chevron button, when `collapsible`.
 * @csspart body - The scrollable region wrapping the code (or the loading
 *   skeleton); respects `max-height`, `hidden` while `collapsible` and
 *   `collapsed`. Always a tab stop (`role="group"`, `tabindex="0"`), deliberately not gated on
 *   overflow: it hosts the gutter's line keyboard handling and selection, and the stop must not
 *   come and go while streamed or highlighted code grows past `max-height`.
 * @csspart pre - The rendered `<pre>` — shiki's own in the highlighted path,
 *   this component's own plain one in the fallback path.
 * @csspart limit - The localized notice when source exceeds the syntax-highlighting ceiling.
 * @csspart code - The rendered `<code>`, same split as `pre` above.
 * @csspart line-highlight - A line marked by `highlight-lines` or a `line-range` entry in
 *   `highlights`.
 * @csspart line-button - A gutter line-number button, only rendered while `activatable-lines` and
 *   `line-numbers` are both set.
 * @cssprop [--lr-code-block-line-height=var(--lr-line-height-normal)] - Code line height. Numbered lines still use the gutter's minimum row height.
 * @cssprop [--lr-code-block-padding=var(--lr-space-s) var(--lr-space-m)] - Code padding.
 * @cssprop --comment-color - Color of highlighted comments and quotes. Unset keeps the theme color.
 * @cssprop --keyword-color - Color of highlighted keywords, storage modifiers, doctypes and headings. Unset keeps the theme color.
 * @cssprop --operator-color - Color of highlighted operators and punctuation. Unset keeps the theme color.
 * @cssprop --string-color - Color of highlighted strings, regular expressions, links and raw text. Unset keeps the theme color.
 * @cssprop --constant-color - Color of highlighted numbers, booleans, constants and entities. Unset keeps the theme color.
 * @cssprop --function-color - Color of highlighted functions and decorators. Unset keeps the theme color.
 * @cssprop --type-color - Color of highlighted types, classes and built-ins. Unset keeps the theme color.
 * @cssprop --variable-color - Color of highlighted variables and interpolations. Unset keeps the theme color.
 * @cssprop --property-color - Color of highlighted properties, keys and attribute names. Unset keeps the theme color.
 * @cssprop --tag-color - Color of highlighted markup tags. Unset keeps the theme color.
 * @cssprop --selector-color - Color of highlighted CSS selectors. Unset keeps the theme color.
 * @cssprop --inserted-color - Color of highlighted inserted diff lines. Unset keeps the theme color.
 * @cssprop --deleted-color - Color of highlighted deleted diff lines. Unset keeps the theme color.
 * @cssprop [--lr-code-block-radius=var(--lr-radius)] - Frame corner radius.
 * @cssprop [--lr-code-block-border=var(--lr-border-width-thin) solid var(--lr-color-border-subtle)] -
 *   Frame border shorthand.
 * @cssprop [--lr-code-block-bg=var(--lr-color-surface)] - Frame and plain-code fill; highlighted
 *   code paints its theme background over it.
 * @cssprop [--lr-code-block-header-bg=var(--lr-color-surface)] - Header background.
 * @cssprop [--lr-code-block-header-padding=var(--lr-space-xs) var(--lr-space-s)] - Header padding.
 * @cssprop [--lr-code-block-header-border=var(--lr-border-width-thin) solid var(--lr-color-border-subtle)] -
 *   Rule between the header and the code (shorthand).
 * @cssprop [--lr-code-block-header-color=var(--lr-color-text)] - Filename color.
 * @cssprop [--lr-code-block-toggle-bg=transparent] - Disclosure control background at rest.
 * @cssprop [--lr-code-block-toggle-hover-bg=var(--lr-color-brand-quiet)] - Disclosure control hover background.
 * @cssprop --lr-code-block-toggle-active-bg - Disclosure control pressed background.
 * @cssprop [--lr-code-block-toggle-color=var(--lr-color-text-quiet)] - Disclosure control glyph
 *   color at rest.
 * @cssprop [--lr-code-block-toggle-hover-color=var(--lr-color-brand)] - Disclosure control glyph
 *   color while hovered.
 * @cssprop [--lr-code-block-toggle-active-color=var(--lr-code-block-toggle-hover-color)] -
 *   Disclosure control glyph color while pressed.
 * @cssprop [--lr-code-block-gutter-bg=transparent] - Line button background at rest.
 * @cssprop [--lr-code-block-gutter-hover-bg=var(--lr-color-brand-quiet)] - Line button hover background.
 * @cssprop --lr-code-block-gutter-active-bg - Line button pressed background.
 * @cssprop [--lr-code-block-gutter-hover-color=inherit] - Line button text color while hovered;
 *   unset, it keeps the line-number color.
 * @cssprop [--lr-code-block-line-number-color=var(--lr-color-text-quiet)] - Line number color.
 * @cssprop [--lr-code-block-max-height=none] - Scroll cap applied to `body`. The `max-height`
 *   attribute, when set, writes this same property inline on `body` and therefore wins.
 * @cssprop [--lr-code-block-font=var(--lr-font-mono)] - Monospace family for the rendered `pre`
 *   and `code`.
 * @cssprop [--lr-code-block-tab-size=2] - Tab width for the rendered code, applied to `pre`.
 *   Shared with `lr-code-block` (this component reuses its stylesheet), `lr-code-editor`, and
 *   the markdown viewers' own `code-block` part, so every code surface agrees on a tab's width.
 * @cssprop [--lr-code-block-active-line-outline-color=var(--lr-color-brand)] - Outline color of
 *   the line marked active by `active-highlight-id`, leaving every other `--lr-color-brand`
 *   surface in the component alone.
 * @cssprop [--lr-code-block-highlighted-line-bg=var(--lr-color-warning-quiet)] - Background color
 *   of a line marked by `highlight-lines` or a `line-range` entry in `highlights`. Shared with
 *   `lr-code-block` (this component reuses its stylesheet), leaving every other
 *   `--lr-color-warning-quiet` surface alone.
 * @cssprop [--lr-code-block-language-bg=var(--lr-color-brand-quiet)] - Background of the
 *   `language` badge in `[part="header"]`. Shared with `lr-code-block` (this component reuses its
 *   stylesheet).
 * @cssprop [--lr-code-block-language-color=var(--lr-color-brand)] - Text color of the `language`
 *   badge.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width honored by
 *   `body`; unset, renders identically to before. Set on `:root` or any ancestor to retune every
 *   internal scroll container in the library at once. Shared with `lr-code-block` (this component
 *   reuses its stylesheet).
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level scrollbar gutter honored by
 *   `body`; see `--lr-theme-scrollbar-width`.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then
 *   track) honored by `body`; see `--lr-theme-scrollbar-width`.
 * @status stable
 * @since 4.0.0
 */
export class LyraCodeBlockCore extends LyraCodeBlockBase {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    codeBlockHighlightLimit: LYRA_DEFAULT_codeBlockHighlightLimit,
    codeBlockToggle: LYRA_DEFAULT_codeBlockToggle,
    codeRegion: LYRA_DEFAULT_codeRegion,
    codeRegionWithLanguage: LYRA_DEFAULT_codeRegionWithLanguage,
    copied: LYRA_DEFAULT_copied,
    copiedToClipboard: LYRA_DEFAULT_copiedToClipboard,
    copy: LYRA_DEFAULT_copy,
    copyCode: LYRA_DEFAULT_copyCode,
    copyFailed: LYRA_DEFAULT_copyFailed,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-text-select',
  ]);

  /** `languages` grammar objects are caller-owned data read only through Shiki's own APIs --
   *  bounded, detached, and frozen on assignment like every other public collection, so a later
   *  in-place mutation of a caller's grammar object can never silently change what this instance
   *  has already handed to `loadShikiHighlighterCore()`. */
  protected static override readonly ownedCollectionProperties = Object.freeze(['languages']);

  static override styles = [LyraElement.styles, styles];

  /** Grammar definitions this instance can highlight, e.g. `{ json: jsonGrammar }` (import from
   *  `shiki/langs/<name>.mjs`), or a lazy loader per key, e.g.
   *  `{ bash: () => import('@shikijs/langs/bash') }` -- loaded on demand and memoized after success
   *  the first time a fenced block actually requests that language, instead of requiring every
   *  grammar to already be imported before the map can be bound at all. This component has no
   *  default/full-table fallback highlighter -- a `language` absent from this map always renders
   *  the plain-text fallback, and so does a key whose loader rejects. Empty (the
   *  default) never highlights at all. Replacing the map starts a new loading generation; an
   *  older map that settles later cannot clear the current map's loading state or replace its
   *  highlighted output. For a TypeScript annotation, use `import type { ShikiLanguageSource } from
   *  '@aceshooting/lyra-ui/components/lr-code-block-core.js'`; this granular
   *  type-only import emits no registration side effect. */
  @property({ attribute: false }) languages: Readonly<Record<
    string,
    ShikiLanguageSource
  >> = {};

  // Identifies the active `languages` object across both the eager connected load and
  // syncHighlight()'s result path. A disconnect/reconnect or map replacement starts a new
  // generation, so an older cached promise can never mark the current map ready.
  private highlighterGeneration = 0;
  private activeLanguages?: Record<string, ShikiLanguageSource>;

  // The element's own map plus the library-level registry (element entries win).
  private effectiveLanguages(): Record<string, ShikiLanguageSource> {
    return withRegisteredCodeGrammars(this.languages) as Record<string, ShikiLanguageSource>;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.resumedMove) return;
    const languages = this.effectiveLanguages();
    const generation = this.activateLanguages(languages);
    if (!this.language || this.highlightLimited || !this.preSuppliedGrammar()) return;
    void loadShikiHighlighterCore(resolvedShikiLanguages(languages)).then((hl) => {
      // loadShikiHighlighterCore() is a shared, cached-by-languages promise --
      // it can resolve well after this element has disconnected (or been torn
      // down for good). Bail out rather than mutate @state on a dead instance
      // and kick off syncHighlight()'s own further async grammar load for
      // nothing. Mirrors chart.class.ts's/markdown.class.ts's/lr-code-block's identical
      // connectedCallback() guard for the same race.
      if (
        !this.isConnected ||
        generation !== this.highlighterGeneration ||
        languages !== this.effectiveLanguages()
      )
        return;
      if (!hl) {
        this.shikiReady = true;
        this.highlightedHtml = null;
        this.grammarUnavailable = true;
        return;
      }
      this.shikiReady = true;
      this.syncHighlight();
    });
  }

  protected override releaseHighlight(): void {
    super.releaseHighlight();
    this.activeLanguages = undefined;
    this.highlighterGeneration += 1;
    this.shikiReady = false;
  }

  // The `languages` entry for the *current* `language`, if any -- shared by
  // `willUpdate()`/`updated()`/`render()`/`syncHighlight()` so they all agree
  // on whether this language is highlightable at all.
  protected override preSuppliedGrammar(): ShikiLanguageSource | undefined {
    return codeBlockPreSuppliedGrammar(this.effectiveLanguages(), this.language ?? '');
  }

  protected override grammarMayLoad(): boolean {
    return this.preSuppliedGrammar() !== undefined;
  }

  protected override beforeHighlightUpdate(changed: PropertyValues): void {
    if (changed.has('languages')) this.activateLanguages(this.effectiveLanguages());
  }



  /** Whether this render shows the loading skeleton instead of the code. Unlike `<lr-code-block>`,
   *  the only highlighter this variant ever waits on is the fine-grained one seeded from
   *  `languages` -- so a `language` absent from that map has nothing pending and never shows the
   *  skeleton. Read by both `updated()` and `render()` so the `aria-busy` host attribute can never
   *  disagree with what's on screen. */
  protected override showsSkeleton(): boolean {
    return codeBlockShowsSkeleton(
      this.shikiReady,
      this.language,
      !!this.preSuppliedGrammar()
    );
  }

  private activateLanguages(
    languages: Record<string, ShikiLanguageSource>
  ): number {
    if (this.activeLanguages === languages) return this.highlighterGeneration;
    this.activeLanguages = languages;
    this.highlighterGeneration += 1;
    this.highlightToken += 1;
    this.shikiReady = false;
    this.highlightedHtml = null;
    return this.highlighterGeneration;
  }

  protected override syncHighlight(): void {
    // Bumped unconditionally -- on *every* call, not just the async branch
    // below -- so that a call landing on the synchronous already-loaded
    // branch still invalidates any earlier in-flight load from a previous
    // call. Without this, a load kicked off by an older call can resolve
    // after a newer call has already rendered correct synchronous output,
    // and overwrite it with stale tokenization.
    const languages = this.effectiveLanguages();
    const generation = this.activateLanguages(languages);
    const token = ++this.highlightToken;
    const lang = normalizeShikiLanguage(this.language ?? '');
    if (!lang || this.highlightLimited) {
      this.highlightedHtml = null;
      return;
    }

    const resolved = resolveCodeBlockPreSuppliedGrammar(languages, this.language ?? '');
    if (!resolved) {
      // Not in the supplied languages map -- there is no default
      // highlighter to fall back to in this variant, so this always
      // renders the plain-text fallback, unlike <lr-code-block>'s
      // dynamic-import path for an unmapped language.
      this.highlightedHtml = null;
      this.grammarUnavailable = true;
      return;
    }

    this.highlightedHtml = null;
    const current = () => this.isConnected && token === this.highlightToken &&
      generation === this.highlighterGeneration && languages === this.effectiveLanguages();
    void acquireMappedShikiHighlighter(languages, resolved.key, resolved.source, current).then((hl) => {
      if (hl === undefined || !current()) return;
      this.shikiReady = true;
      this.highlightedHtml = hl ? this.tokenize(hl, resolved.key) : null;
      this.grammarUnavailable = this.highlightedHtml === null;
    });
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'lr-code-block-core': LyraCodeBlockCore;
  }
}
