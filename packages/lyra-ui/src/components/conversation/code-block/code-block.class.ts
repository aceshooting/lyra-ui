export type {} from '../../overlays/skeleton/skeleton.class.js';
import { acquireMappedShikiHighlighter } from '../../../internal/shiki/mapped-language.js';
import { combineShikiLanguageSources } from '../../../internal/shiki-language-sources.js';
import type { ShikiLanguageInput, ShikiLanguageLoader, ShikiLanguageSource } from '../../../internal/shiki/core.js';
import { withRegisteredCodeGrammars } from './code-grammar-registry.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import {
  loadShikiHighlighter,
  loadShikiLanguage,
  normalizeShikiLanguage,
  shikiHasLoadedLanguage,
  type ShikiHighlighter,
} from './code-loader.js';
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

export interface LyraCodeBlockEventMap extends LyraCodeBlockBaseEventMap {}
/**
 * `<lr-code-block>` — fenced code display with optional lazy syntax
 * highlighting and a copy button. No highlighting grammar ships in this
 * component itself: it lazy-loads the optional peer dependency `shiki` (see
 * `code-loader.ts`) for the actual tokenizing, and degrades to a plain
 * `<pre><code>` when that peer isn't installed or `language` is unset/
 * unrecognized — the exact same optional-peer shape `<lr-markdown>` and
 * `<lr-chart>` already establish. That fallback is the *default* rendering
 * path, not a degraded one: unhighlighted code is perfectly usable, and it's
 * what every instance renders at zero extra bytes until shiki resolves.
 *
 * A `<lr-skeleton>` placeholder stands in only while shiki itself is
 * loading for the very first time on the page (cached — see
 * `loadShikiHighlighter()`) and `language` is set. It's deliberately *not*
 * shown again for a subsequent per-language grammar load (e.g. a second
 * `<lr-code-block>` requesting a language no earlier instance has used
 * yet) — that grammar fetch is typically fast, and the plain-text fallback
 * is already a perfectly readable placeholder for it, so a second
 * loading-chrome state would add complexity for little practical benefit.
 *
 * Set a host `aria-label` (or the matching `accessibleLabel` property) to
 * override the filename/language-derived name on the internal focusable code
 * region. The name is forwarded to the element that owns `role="group"`, not
 * left only on the custom-element host across the shadow boundary.
 *
 * `languages` is an additive, opt-in escape hatch from that default path for
 * a consumer whose language set is fixed and known ahead of time: a map of
 * language id to an already-imported shiki grammar module (e.g. `import bash
 * from 'shiki/langs/bash.mjs'`). When `language` matches a key in `languages`,
 * this component seeds a fine-grained `createHighlighterCore()` highlighter
 * with *only* the pre-supplied grammars (see `code-loader.ts`'s
 * `loadShikiHighlighterCore()`) instead of waiting on `loadShikiHighlighter()`
 * and its dynamic per-language `loadLanguage()` import. The payoff isn't
 * runtime cost — the default dynamic-import path is already well-optimized
 * for that — it's *build output*: shiki's main entry point bundles a dynamic
 * `import()` per bundled language (~200 of them) because a bundler can't
 * statically narrow which of those a `loadLanguage(lang: string)` call might
 * request at runtime, so it conservatively emits a build-output chunk for
 * every one of them. `shiki/core`'s fine-grained API has no such table — a
 * bundler only ever sees the exact grammar modules `languages` itself
 * `import`s, so a consumer who pins its full language set this way trades a
 * hand-maintained list for a build output scoped to just those languages
 * instead of shiki's entire bundled set. A language requested but absent
 * from `languages` still falls back to the ordinary dynamic-import path
 * unchanged, so this is a partial opt-in, not a replacement for it.
 *
 * Source can also be given as the element's light-DOM text (text nodes, a `<script type="text/plain">`
 * or a `<template>`; children with a `slot` attribute are excluded). It is dedented, and
 * `without-dedent` keeps it as written apart from the newline right after the opening tag. A
 * non-empty `code` property wins and is never dedented. `wrap` wraps long lines instead of
 * scrolling; both plain and highlighted rendering honor it. `label` aliases the host `aria-label`.
 *
 * Adopts the `line-range` slice of this library's shared anchor-target contract:
 * `highlights`/`activeHighlightId` paint (and `highlight-lines` additionally marks) per-line
 * emphasis in both the shiki and plain-text-fallback rendering paths identically, and
 * `scrollToAnchor()` resolves a `line-range` anchor. `activatable-lines` is a separate, purely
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
 * @customElement lr-code-block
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
 * @csspart copy-button - The copy-to-clipboard control, unless `without-copy`. A composed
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
 *   Same default as `--lr-code-editor-tab-size`, so the editable and read-only code surfaces
 *   agree; `lr-markdown`/`lr-markdown-core` declare the same token for their own
 *   `code-block` part (they are sibling elements, so they cannot inherit this one). Read as a
 *   token and never written inline, so a host override survives shiki's own inline `style` on
 *   the highlighted `pre`. The default is a `var()` fallback at the point of use rather than a
 *   `:host` declaration, so it inherits: set it on the element, a container, or `:root` and it
 *   reaches every code surface below. All Markdown and standalone code blocks preserve lines and scroll horizontally.
 * @cssprop [--lr-code-block-language-bg=var(--lr-color-brand-quiet)] - Background of the
 *   `language` badge in `[part="header"]`.
 * @cssprop [--lr-code-block-language-color=var(--lr-color-brand)] - Text color of the `language`
 *   badge.
 * @cssprop [--lr-code-block-active-line-outline-color=var(--lr-color-brand)] - Outline color of
 *   the line marked active by `active-highlight-id`. Retints just that outline, leaving every
 *   other `--lr-color-brand` surface in the component (header pill, hover states, focus ring)
 *   alone. Inherits, so it can also be set on an ancestor or at the theme level.
 * @cssprop [--lr-code-block-highlighted-line-bg=var(--lr-color-warning-quiet)] - Background color
 *   of a line marked by `highlight-lines` or a `line-range` entry in `highlights`, in both the
 *   light and dark-theme (shiki) rendering paths. Retints just that background, leaving every
 *   other `--lr-color-warning-quiet` surface alone. Inherits, so it can also be set on an
 *   ancestor or at the theme level.
 * @cssprop [--lr-theme-scrollbar-width=auto] - Opt-in theme-level scrollbar width honored by
 *   `body`; unset, renders identically to before. Set on `:root` or any ancestor to retune every
 *   internal scroll container in the library at once. Shared with `lr-code-block-core` (which
 *   reuses this stylesheet).
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level scrollbar gutter honored by
 *   `body`; see `--lr-theme-scrollbar-width`.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then
 *   track) honored by `body`; see `--lr-theme-scrollbar-width`.
 * @status stable
 * @since 4.0.0
 */
export class LyraCodeBlock extends LyraCodeBlockBase {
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

  static override styles = [LyraElement.styles, styles];

  /** A map of language id to an already-imported shiki grammar module's
   *  default export (e.g. `{ bash: bashGrammar }` where `bashGrammar` came
   *  from a module-scope `import bash from 'shiki/langs/bash.mjs'`). When
   *  `language` matches a key here, highlighting for it is seeded from
   *  exactly this pre-supplied grammar via a fine-grained
   *  `createHighlighterCore()` highlighter, bypassing the default
   *  `loadShikiHighlighter()` singleton and its dynamic per-language
   *  `loadLanguage()` import entirely for that language — see the class doc
   *  above for the build-output rationale. A `language` value absent from
   *  this map (or left unset, or when `languages` itself is unset) falls
   *  back to that default dynamic-import path unchanged. For an
   *  annotation, use `import type { ShikiLanguageInput } from
   *  '@aceshooting/lyra-ui/components/lr-code-block.js'`;
   *  this granular type-only import emits no registration side effect. */
  @property({ attribute: false }) languages?: Readonly<Record<
    string,
    ShikiLanguageInput
  >> | undefined;

  /** Optional lazy grammar loaders, resolved only when their language is requested. Concrete
   * `languages` entries take priority on duplicate keys. Both maps win over grammars registered
   * library-wide with `registerCodeGrammar()`. Unset preserves the default highlighter
   * and concrete-grammar paths. Assign a new map object after changing entries. */
  @property({ attribute: false }) languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>> | undefined;
  private highlighter?: ShikiHighlighter | null;

  private defaultHighlighterLoading = false;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.resumedMove) return;
    this.ensureDefaultHighlighter();
    if (this.hasPreSuppliedGrammar() || this.highlighter !== undefined) this.syncHighlight();
  }

  protected override releaseHighlight(): void {
    super.releaseHighlight();
    if (this.highlighter === null) {
      this.highlighter = undefined;
      this.shikiReady = false;
      this.grammarUnavailable = false;
    }
  }

  // A failed default load stays cached (`highlighter === null`) until `releaseHighlight()` clears
  // it on a full disconnect; code, map and language edits never re-run the rejected import.
  protected override beforeHighlightUpdate(changed: PropertyValues): void {
    if (
      changed.has('code') ||
      (changed.has('slottedCode') && (this.code ?? '') === '') ||
      changed.has('language') ||
      changed.has('languages') ||
      changed.has('languageLoaders')
    ) {
      this.ensureDefaultHighlighter();
    }
  }

  private ensureDefaultHighlighter(): void {
    if (
      !this.isConnected ||
      !this.language || this.highlightLimited || this.hasPreSuppliedGrammar() ||
      this.highlighter !== undefined ||
      this.defaultHighlighterLoading
    )
      return;
    this.defaultHighlighterLoading = true;
    void loadShikiHighlighter().then((hl) => {
      this.defaultHighlighterLoading = false;
      if (!this.isConnected) return;
      this.highlighter = hl;
      this.shikiReady = true;
      if (!this.hasPreSuppliedGrammar() && this.language && !this.highlightLimited) {
        this.syncHighlight();
      }
    });
  }

  // The `languages` entry for the *current* `language`, if any -- shared by
  // `willUpdate()`/`updated()`/`render()`/`syncHighlight()` so they all agree
  // on whether this render is taking the fine-grained `languages` path or
  // the default `loadShikiHighlighter()` one.
  protected override preSuppliedGrammar(): ShikiLanguageInput | undefined {
    return codeBlockPreSuppliedGrammar(this.languages, this.language ?? '');
  }

  // The element's own maps plus the library-level registry (element entries win).
  private effectiveLanguages(): Readonly<Record<string, ShikiLanguageSource>> | undefined {
    return withRegisteredCodeGrammars(combineShikiLanguageSources(this.languages, this.languageLoaders));
  }

  // Lazy loaders and registered grammars live only in the combined map, which is the element's
  // own `languages` object when neither exists.
  protected override grammarSource(): ShikiLanguageSource | undefined {
    return codeBlockPreSuppliedGrammar(this.effectiveLanguages(), this.language ?? '');
  }

  protected override hasPreSuppliedGrammar(): boolean {
    if (this.preSuppliedGrammar()) return true;
    return this.effectiveLanguages() !== this.languages && Boolean(this.grammarSource());
  }

  protected override refreshRegisteredGrammar(): void {
    this.ensureDefaultHighlighter();
    if (this.hasPreSuppliedGrammar() || this.highlighter !== undefined) this.syncHighlight();
    else {
      this.highlightToken++;
      this.highlightedHtml = null;
    }
  }

  protected override showsSkeleton(): boolean {
    return codeBlockShowsSkeleton(this.shikiReady, this.language, !this.hasPreSuppliedGrammar());
  }



  // Mutating `highlightedHtml` here (rather than in `updated()`) absorbs the
  // synchronous case -- language already loaded, see `syncHighlight()` --
  // into this same update cycle instead of scheduling a second one, Lit's
  // documented pattern for deriving one reactive property from a change to
  // others (same approach <lr-markdown>'s `willUpdate` takes).
  protected override syncHighlight(): void {
    // Bumped unconditionally -- on *every* call, not just the async branch
    // below -- so that a call landing on the synchronous already-loaded
    // branch still invalidates any earlier in-flight load from a previous
    // call. Without this, a load kicked off by an older call can resolve
    // after a newer call has already rendered correct synchronous output,
    // and overwrite it with stale tokenization.
    const token = ++this.highlightToken;
    const lang = normalizeShikiLanguage(this.language ?? '');
    if (!lang || this.highlightLimited) {
      this.highlightedHtml = null;
      return;
    }

    const languages = this.effectiveLanguages();
    const resolved = resolveCodeBlockPreSuppliedGrammar(languages, this.language ?? '');
    if (languages && resolved) {
      // Fine-grained opt-in path -- entirely separate from `this.highlighter`
      // below, see `loadShikiHighlighterCore()`'s doc comment for why.
      this.highlightedHtml = null;
      // Other languages may be registered while this one loads.
      const current = () => token === this.highlightToken && this.isConnected &&
        this.grammarSource() === resolved.source;
      void acquireMappedShikiHighlighter(languages, resolved.key, resolved.source, current).then((hl) => {
        if (hl === undefined || !current()) return;
        this.highlightedHtml = hl ? this.tokenize(hl, resolved.key) : null;
        this.grammarUnavailable = this.highlightedHtml === null;
      });
      return;
    }

    const hl = this.highlighter;
    if (!hl) {
      this.highlightedHtml = null;
      // `null` (not `undefined`) means the optional peer failed to load: no grammar can exist.
      if (hl === null) this.grammarUnavailable = true;
      return;
    }
    if (shikiHasLoadedLanguage(hl, lang)) {
      this.highlightedHtml = this.tokenize(hl, lang);
      this.grammarUnavailable = this.highlightedHtml === null;
      return;
    }
    // Grammar not loaded yet -- show the plain-text fallback in the
    // meantime rather than leaving a *previous* code/language value's stale
    // highlighted markup on screen while this one loads.
    this.highlightedHtml = null;
    void loadShikiLanguage(hl, lang).then((ok) => {
      if (token !== this.highlightToken) return; // superseded by a newer code/language change
      if (!this.isConnected) return;
      this.highlightedHtml = ok ? this.tokenize(hl, lang) : null;
      this.grammarUnavailable = this.highlightedHtml === null;
    });
  }

}

declare global {
  interface HTMLElementTagNameMap {
    'lr-code-block': LyraCodeBlock;
  }
}
