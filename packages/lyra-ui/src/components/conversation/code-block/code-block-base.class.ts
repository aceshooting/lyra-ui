import { reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
import { hasAttributeOf, localNameOf, nodeTypeOf, parentNodeOf, textContentOf } from '../../../internal/safe-dom-read.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import type { PropertyValues, TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { literalSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { nextId } from '../../../internal/a11y.js';
import { dedent, stripLeadingNewline } from './dedent.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { snapshotLyraHighlights } from '../../../internal/highlight-collection.js';
import type { LyraHighlight, LyraAnchor, TextSelectRect } from '../../../internal/document-anchors.js';
import { normalizeShikiLanguage, SHIKI_SOURCE_MAX_CODE_UNITS, type ShikiHighlighter } from '../../../internal/shiki/core.js';
import { subscribeCodeGrammars } from './code-grammar-registry.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import {
  CodeBlockInteractionController,
  applyCodeBlockAriaBusy,
  clampCodeBlockFocusedLine,
  codeBlockActiveHighlightLineSet,
  codeBlockLineHasFocus,
  codeBlockLineCount,
  codeBlockLineHighlightSet,
  renderCodeBlockPlainCode,
  renderCodeBlockShell,
  restoreCodeBlockLineFocus,
  scrollCodeBlockToAnchor,
  tokenizeCodeBlock,
} from './code-block-shared.js';
import type { LyraClipboardWriteFailure, LyraClipboardWriteSuccess } from '../../../internal/clipboard.js';
import type { LyraCodeBlockCopyAppearance, LyraCodeBlockToggleDetail } from './code-block-shared.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_codeBlockActiveLine, LYRA_DEFAULT_codeBlockHighlightLimit, LYRA_DEFAULT_codeBlockHighlightedLine, LYRA_DEFAULT_codeBlockLineLabel, LYRA_DEFAULT_codeBlockToggle, LYRA_DEFAULT_codeRegion, LYRA_DEFAULT_codeRegionWithLanguage, LYRA_DEFAULT_copyCode } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_copied, LYRA_DEFAULT_copiedToClipboard, LYRA_DEFAULT_copy, LYRA_DEFAULT_copyFailed } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

const SOURCE_CHANGES: MutationObserverInit = { childList: true, characterData: true, subtree: true };

const CODE_BLOCK_COPY_APPEARANCE = literalSetConverter<LyraCodeBlockCopyAppearance>(
  ['text', 'icon'],
  'text',
);

/** Payload of `lr-load`: whether the code was highlighted (`true`) or no grammar exists for the
 *  current `language` and the code renders as plain text (`false`). */
export interface LyraCodeBlockLoadDetail {
  highlighted: boolean;
}

/** Shared event contract retained by both public event-map names. */
export interface LyraCodeBlockBaseEventMap {
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-error': CustomEvent<null>;
  'lr-load': CustomEvent<LyraCodeBlockLoadDetail>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
  'lr-toggle-request': CustomEvent<LyraCodeBlockToggleDetail>;
  'lr-toggle': CustomEvent<LyraCodeBlockToggleDetail>;
  'lr-line-activate': CustomEvent<{ line: number }>;
  'lr-text-select': CustomEvent<{
    readonly text: string;
    readonly anchor: LyraAnchor;
    readonly rects: readonly TextSelectRect[];
  }>;
}

/** Owns the shared behavior and template for the regular and build-lean code blocks.
 *  Subclasses supply their optional-peer loading policy. */
export abstract class LyraCodeBlockBase extends LyraElement<LyraCodeBlockBaseEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    codeBlockActiveLine: LYRA_DEFAULT_codeBlockActiveLine,
    codeBlockHighlightLimit: LYRA_DEFAULT_codeBlockHighlightLimit,
    codeBlockHighlightedLine: LYRA_DEFAULT_codeBlockHighlightedLine,
    codeBlockLineLabel: LYRA_DEFAULT_codeBlockLineLabel,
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

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = { withoutCopyButton: { canonical: 'withoutCopy', keepAttribute: true } };

  protected static override collectionSupport = collectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze(['lr-text-select']);

  /** The raw source text. Removing the attribute renders an empty code block. Source above
   *  8,192 UTF-16 code units renders in full as plain text with a localized `limit` notice (shown
   *  only while `language` is set);
   *  the ceiling is checked before synchronous syntax tokenization. */
  @property({ converter: declaredDefaultConverter('') }) code = '';

  /** A shiki-recognized language id or alias (e.g. `"javascript"`,
   *  `"python"`, `"json"`). The code renders as plain text when language is
   *  unset or no matching grammar is available. The core tag uses its supplied
   *  or registered grammars. */
  @property({ converter: declaredDefaultConverter('') }) language = '';

  /** Shown in the header above the code, when set. */
  @property({ converter: declaredDefaultConverter('') }) filename = '';

  /** Accessible-name override for the internal focusable code region. Maps
   *  to the host's `aria-label` attribute and wins over `filename` and
   *  `language`-derived defaults. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;

  /** Whether the code region can be collapsed via a header toggle. */
  @property({ type: Boolean, reflect: true }) collapsible = false;

  /** Hides the copy-to-clipboard button in the header. */
  @property({ type: Boolean, attribute: 'without-copy', reflect: true })
  withoutCopy = false;
  /** Leaves out the copy button. @deprecated Use `without-copy`. */
  @property({ type: Boolean, attribute: 'without-copy-button' })
  withoutCopyButton = false;

  /** How the header's copy control presents itself. `'text'` (the default) is the labelled button
   *  this component has always rendered -- unset, nothing about the header changes. `'icon'` swaps
   *  the visible label for a compact glyph and promotes the same localized Copy/Copied/failure
   *  string to the control's accessible name, for a dense header that already carries a filename,
   *  a language chip and slotted `header-actions`.
   *  @default 'text' */
  @property({ attribute: 'copy-appearance', reflect: true, converter: CODE_BLOCK_COPY_APPEARANCE })
  copyAppearance: LyraCodeBlockCopyAppearance = 'text';

  /** A CSS length (e.g. `"20rem"`); once set, the code scrolls internally
   *  past this height instead of growing the page. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';

  /** Whether to display one-based line numbers beside the code. Highlighted gutters
   *  follow live locale and line-label string changes. */
  @property({ type: Boolean, attribute: 'line-numbers', reflect: true })
  lineNumbers = false;

  /** Comma-separated 1-based inclusive line ranges (e.g. `"3-5,7"`) to visually emphasize.
   *  Removing the attribute clears these ranges. Declarative sugar over `highlights` — merges with, and renders identically to, any
   *  `line-range` entries in `highlights`. */
  @property({ attribute: 'highlight-lines', converter: declaredDefaultConverter('') }) highlightLines = '';

  /** Turns the (`line-numbers`-gated) gutter into a roving group of buttons emitting `lr-line-activate`. */
  @property({ type: Boolean, attribute: 'activatable-lines' })
  activatableLines = false;

  private readonly highlightSnapshot = new SnapshotProperty<readonly LyraHighlight[]>(
    snapshotLyraHighlights([]),
    (value) => snapshotLyraHighlights(value as readonly LyraHighlight[]),
  );
  /** Host-supplied highlights to paint over the code. Only `line-range` anchors are meaningful
   *  here — every other `LyraAnchor` kind, and a highlight with a missing, malformed, or
   *  non-discriminated anchor, is ignored (`snapshotLyraHighlights`).
   * @default [] */
  @property({ attribute: false })
  get highlights(): readonly LyraHighlight[] { return this.highlightSnapshot.read(); }
  set highlights(value: readonly LyraHighlight[]) {
    this.highlightSnapshot.assign(this, 'highlights', value);
  }

  /** The `highlights` entry, if any, currently treated as active (`data-active` on its lines). */
  @property({ attribute: 'active-highlight-id' }) activeHighlightId: string | null = null;

  /** Anchor kinds this component resolves via `scrollToAnchor()`. */
  readonly anchorKinds: readonly LyraAnchor['kind'][] = ['line-range'];

  private readonly collapseWrites = new VetoWriteGuard();
  private collapsedValue = false;

  /** Whether the code region is currently hidden. Only has a visible effect
   *  while `collapsible` is also true.
   *  @default false */
  @property({ type: Boolean, reflect: true })
  get collapsed(): boolean { return this.collapsedValue; }
  set collapsed(value: boolean) {
    this.collapsedValue = value;
    markVetoGuardWrite(this.collapseWrites);
  }

  /** Source text read from the light DOM (`code` wins while it is non-empty). */
  @state() protected slottedCode = '';
  /** Contents of the templates being read: each is a tree of its own to the observer. */
  private observedTemplates: DocumentFragment[] = [];
  private readonly slottedObserver = new OwnedMutationObserver(this, (records) => {
    if (records.every((record) => this.isNamedSlotMutation(record))) return;
    this.updateBrowserDerivedState(() => this.syncSlottedCode());
  });
  private withoutDedentValue = false;
  private labelValue = '';

  /** Wraps long lines instead of scrolling horizontally. Unset keeps the horizontal scrollport.
   *  @default false */
  @property({ type: Boolean, reflect: true }) wrap = false;

  /** Keeps code given as light-DOM content exactly as written, ignoring only the newline right
   *  after the opening tag. By default that content is dedented. The `code` property is never
   *  dedented either way.
   *  @default false */
  @property({ type: Boolean, attribute: 'without-dedent', reflect: true })
  get withoutDedent(): boolean { return this.withoutDedentValue; }
  set withoutDedent(value: boolean) {
    const previous = this.withoutDedentValue;
    this.withoutDedentValue = value;
    this.requestUpdate('withoutDedent', previous);
    this.updateBrowserDerivedState(() => this.syncSlottedCode());
  }

  /** Accessible name of the code region, as an alias of the host `aria-label`, which wins when
   *  both are set. */
  @property()
  get label(): string { return this.labelValue; }
  set label(value: string) {
    const previous = this.labelValue;
    this.labelValue = value ?? '';
    this.requestUpdate('label', previous);
  }

  /** The text every rendering and copy action works from: `code` while it is non-empty, otherwise
   *  the light-DOM content (dedented unless `without-dedent`). @internal */
  get sourceCode(): string {
    const code = this.code ?? '';
    return code === '' ? this.slottedCode : code;
  }

  private readSlottedCode(templates: DocumentFragment[]): string {
    let text = '';
    for (const node of this.childNodes) {
      const type = nodeTypeOf(node);
      if (type === 3) {
        // Text nodes, template fragments and elements always report string text.
        text += node.nodeValue!;
      } else if (type === 1) {
        const element = node as Element;
        if (hasAttributeOf(element, 'slot')) continue;
        if (localNameOf(element) === 'template') {
          const { content } = element as HTMLTemplateElement;
          templates.push(content);
          text += content.textContent!;
        } else {
          text += textContentOf(element)!;
        }
      }
    }
    return this.withoutDedentValue ? stripLeadingNewline(text) : dedent(text);
  }

  private isInsideNamedSlotChild(node: Node): boolean {
    let current: Node | null = node;
    while (current && current !== this) {
      const parent: Node | null = parentNodeOf(current);
      if (parent === this) return nodeTypeOf(current) === 1 && hasAttributeOf(current, 'slot');
      current = parent;
    }
    return false;
  }

  private isNamedSlotMutation(record: MutationRecord): boolean {
    // A child that gains or loses its `slot` stops or starts being source text.
    if (record.type === 'attributes') return false;
    if (record.target === this) {
      const isSlottedElement = (node: Node): boolean =>
        nodeTypeOf(node) === 1 && hasAttributeOf(node, 'slot');
      return (
        Array.from(record.addedNodes).every(isSlottedElement) &&
        Array.from(record.removedNodes).every(isSlottedElement)
      );
    }
    return this.isInsideNamedSlotChild(record.target);
  }

  private syncSlottedCode(): void {
    if (!this.isConnected) return;
    if ((this.code ?? '') !== '') {
      // Nothing is read, so nothing is watched and no removed template is kept.
      this.slottedObserver.clear();
      this.observedTemplates = [];
      return;
    }
    if (!this.slottedObserver.active) this.slottedObserver.observe(this, { ...SOURCE_CHANGES, attributeFilter: ['slot'] });
    const templates: DocumentFragment[] = [];
    const next = this.readSlottedCode(templates);
    for (const content of this.observedTemplates) {
      if (!templates.includes(content)) this.slottedObserver.unobserve(content);
    }
    for (const content of templates) {
      if (!this.observedTemplates.includes(content)) this.slottedObserver.observe(content, SOURCE_CHANGES);
    }
    this.observedTemplates = templates;
    if (next !== this.slottedCode) this.slottedCode = next;
  }

  private readonly headerActionSlots = new SlotPresenceController(this, { observeLightDom: true });
  private headerActionsPinned?: boolean;
  /** Whether the header-actions row renders: whether the `header-actions` slot holds content,
   *  unless a subclass assigned a value. */
  protected get hasHeaderActions(): boolean {
    return this.headerActionsPinned ?? this.headerActionSlots.has('header-actions');
  }
  protected set hasHeaderActions(value: boolean) {
    this.headerActionsPinned = value;
    this.requestUpdate();
  }
  protected focusedLine = 1;
  @state() protected highlightedHtml: string | null = null;
  @state() protected shikiReady = false;
  @state() protected justCopied = false;
  @state() protected copyFailed = false;
  @state() protected isDarkTheme = false;
  /** Set when the current language has no usable grammar, so the code renders as plain text.
   *  Each subclass sets it when a highlight attempt settles without output. */
  @state() protected grammarUnavailable = false;
  private readonly highlightInternals = attachInternalsSafely(this);
  private reportedGrammarError = false;

  protected restoreFocusedLineAfterUpdate = false;
  protected highlightToken = 0;
  private plainTemplate?: TemplateResult;
  private plainKey: readonly unknown[] = [];
  private countedCode?: string;
  private countedLines = 1;
  private paintedCode?: Element | null;
  private plainDomChanged = false;
  private paintedLines = new Map<number, HTMLElement>();
  private previousHighlighted = new Set<number>();
  private previousActive = new Set<number>();
  private previousHighlightedDesc?: string;
  private previousActiveDesc?: string;

  protected get highlightLimited(): boolean {
    return (this.sourceCode).length > SHIKI_SOURCE_MAX_CODE_UNITS;
  }
  protected readonly bodyId = nextId('code-block-body');

  protected resumedMove = false;
  private readonly teardown = new DeferredTeardown(() => this.releaseHighlight());
  private readonly announcements = new AnnouncementSinkController(this);

  protected readonly interactions = new CodeBlockInteractionController({
    host: this,
    setFocusedLine: (line) => { this.focusedLine = line; },
    setJustCopied: (value) => { this.justCopied = value; },
    setCopyFailed: (value) => { this.copyFailed = value; },
    setDarkTheme: (value) => { this.isDarkTheme = value; },
    emitLineActivate: (line) => this.emit('lr-line-activate', { line }),
    reportCopy: outcome => reportCopyOutcome({
      genericError: true,
      emit: (name, detail) => this.emit(name, detail ?? null),
      announce: ok => this.announcements.announcePolite(ok ? this.localize('copiedToClipboard') : this.localize('copyFailed')),
    }, outcome, () => this.isConnected && (this.sourceCode) === outcome.text),
    emitTextSelect: (selection) => this.emit('lr-text-select', selection),
  });

  constructor() {
    super();
    new ThemeWatcher(this, () => this.refreshTheme());
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.refreshTheme();
    this.updateBrowserDerivedState(() => this.syncSlottedCode());
    this.resumedMove = this.teardown.cancel();
    this.stopGrammarSubscription ??= subscribeCodeGrammars((keys) => this.handleCodeGrammarChange(keys));
    // No registration is reported between the two halves of a move.
    if (this.resumedMove && this.grammarSource() !== this.grammarBeforeMove) this.reloadGrammar();
    this.grammarBeforeMove = undefined;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopGrammarSubscription?.();
    this.stopGrammarSubscription = undefined;
    this.grammarBeforeMove = this.grammarSource();
    this.teardown.schedule();
    this.interactions.disconnect();
    this.slottedObserver.clear();
    this.observedTemplates = [];
  }

  private stopGrammarSubscription?: () => void;
  private grammarBeforeMove: unknown;

  /** A grammar was registered or removed in the library-level registry: re-highlight when it
   *  concerns this block's language. */
  private handleCodeGrammarChange(keys: ReadonlySet<string>): void {
    if (!this.isConnected || !this.language) return;
    if (!keys.has(normalizeShikiLanguage(this.language)) && !keys.has(this.language)) return;
    this.reloadGrammar();
  }

  private reloadGrammar(): void {
    this.grammarUnavailable = false;
    this.reportedGrammarError = false;
    this.refreshRegisteredGrammar();
  }

  /** Re-resolves the current language after the registry changed. */
  protected refreshRegisteredGrammar(): void {
    this.syncHighlight();
  }

  protected releaseHighlight(): void {
    this.highlightToken++;
    this.highlightedHtml = null;
  }

  override adoptedCallback(): void {
    this.teardown.flush();
    super.adoptedCallback();
    this.announcements.adopted();
    this.interactions.disconnect();
    this.slottedObserver.clear();
    this.observedTemplates = [];
    this.plainTemplate = undefined;
    this.plainKey = [];
  }

  private readonly toggleCollapsed = (): void => {
    if (!this.isConnected || !this.collapsible) return;
    const expanded = this.collapsed;
    requestThenCommit({
      guard: this.collapseWrites,
      requestDetail: { expanded },
      emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-toggle-request', detail, init),
      commit: () => {
        if (!this.isConnected || !this.collapsible) return;
        this.collapsed = !expanded;
        this.emit('lr-toggle', { expanded });
      },
    });
  };

  /** Resolves a `line-range` anchor (or a `highlights` id string resolving to one) by scrolling
   *  its start line into view within `[part="body"]`. Resolves `false` when the anchor isn't a
   *  `line-range`, the id isn't found, or the start line is out of bounds. */
  async scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    return scrollCodeBlockToAnchor(this, target);
  }

  /** Recomputes Shiki palette selection after an imperative CSSOM theme change. */
  refreshTheme(): void {
    this.interactions.refreshTheme();
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.announcements.setExclusiveChannel(this.withoutCopy ? undefined : 'polite');
    this.seedFirstRenderState(() => this.refreshTheme());
    this.restoreFocusedLineAfterUpdate = codeBlockLineHasFocus(this);
    const usesSlottedCode = (this.code ?? '') === '';
    if (changed.has('code')) this.updateBrowserDerivedState(() => this.syncSlottedCode());
    if (changed.has('code') || (usesSlottedCode && changed.has('slottedCode'))) {
      this.plainTemplate = undefined;
      this.plainKey = [];
      this.focusedLine = clampCodeBlockFocusedLine(this.focusedLine, this.lineCount());
    }
    // A new language (or grammar map/loader) is a new question; a code edit keeps the last answer.
    if (changed.has('language') || changed.has('languages') || changed.has('languageLoaders')) {
      this.grammarUnavailable = false;
    }
    this.beforeHighlightUpdate(changed);
    if (!this.interactions.needsHighlightResync(
      changed,
      this.effectiveLocale,
      this.localize('codeBlockLineLabel'),
    )) return;
    if (this.highlightLimited) {
      this.highlightToken++;
      this.highlightedHtml = null;
      this.grammarUnavailable = false;
    } else if (this.shikiReady || this.hasPreSuppliedGrammar()) this.syncHighlight();
    else {
      this.highlightToken++;
      this.highlightedHtml = null;
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    applyCodeBlockAriaBusy(this, !this.highlightLimited && this.showsSkeleton());
    this.syncHighlightStates(changed);
    this.patchLineState();
    this.interactions.syncLineButtons(this.focusedLine, this.plainDomChanged, this.activatableLines && this.lineNumbers);
    this.plainDomChanged = false;
    if (this.highlightedHtml !== null) {
      // The replaced plain lines would come back with the marks they had then.
      this.plainTemplate = undefined;
      this.plainKey = [];
    }
    if (this.restoreFocusedLineAfterUpdate) {
      restoreCodeBlockLineFocus(this, this.focusedLine);
      this.restoreFocusedLineAfterUpdate = false;
    }
  }

  /** Publishes `:state(loading|error|highlighted)` and the matching `lr-load`. A missing grammar
   *  is reported through `:state(error)` and `lr-load` with `highlighted: false`, never through
   *  `lr-error`, which stays the clipboard-failure notification. */
  private syncHighlightStates(changed: PropertyValues): void {
    if (changed.has('language') || changed.has('languages') || changed.has('languageLoaders')) {
      this.reportedGrammarError = false;
    }
    const highlighted = this.highlightedHtml !== null;
    const wanted = normalizeShikiLanguage(this.language ?? '') !== '' && !this.highlightLimited;
    const error = wanted && !highlighted && (this.grammarUnavailable || !this.grammarMayLoad());
    setCustomState(this.highlightInternals, 'highlighted', highlighted);
    setCustomState(this.highlightInternals, 'error', error);
    setCustomState(this.highlightInternals, 'loading', wanted && !highlighted && !error);
    if (changed.has('highlightedHtml') && highlighted) this.emit('lr-load', { highlighted: true });
    if (error && !this.reportedGrammarError) this.emit('lr-load', { highlighted: false });
    this.reportedGrammarError = error;
  }

  /** Whether a grammar for the current language could still arrive. The regular code block can
   *  always try its dynamic grammar table; the build-lean one only knows its `languages` map. */
  protected grammarMayLoad(): boolean { return true; }

  protected beforeHighlightUpdate(_changed: PropertyValues): void {}
  protected abstract preSuppliedGrammar(): unknown;
  /** The grammar or loader the current language is highlighted from, wherever it was supplied. */
  protected grammarSource(): unknown { return this.preSuppliedGrammar(); }
  /** Whether the active language has an explicitly supplied grammar or loader. */
  protected hasPreSuppliedGrammar(): boolean { return Boolean(this.preSuppliedGrammar()); }
  protected abstract syncHighlight(): void;
  protected abstract showsSkeleton(): boolean;

  protected lineHighlightSet(): Set<number> {
    return codeBlockLineHighlightSet(this.highlightLines ?? '', this.highlights, this.lineCount());
  }

  protected activeHighlightLineSet(): Set<number> {
    return codeBlockActiveHighlightLineSet(this.highlights, this.activeHighlightId, this.lineCount());
  }

  protected lineCount(): number {
    const code = this.sourceCode;
    if (code !== this.countedCode) {
      this.countedCode = code;
      this.countedLines = codeBlockLineCount(code);
    }
    return this.countedLines;
  }

  protected tokenize(hl: ShikiHighlighter, lang: string): string | null {
    if (this.highlightLimited) return null;
    const formatLine = getPlainNumberFormat(this.effectiveLocale);
    return tokenizeCodeBlock(hl, {
      code: this.sourceCode,
      lang,
      lineNumbers: this.lineNumbers,
      activatableLines: this.activatableLines,
      focusedLine: this.focusedLine,
      highlightedLines: this.lineHighlightSet(),
      activeLines: this.activeHighlightLineSet(),
      lineLabel: (line) => this.localize('codeBlockLineLabel', undefined, {
        line: formatLine.format(line),
      }),
      lineNumberText: (line) => formatLine.format(line),
    });
  }

  protected renderPlainCode(): TemplateResult {
    const formatLine = getPlainNumberFormat(this.effectiveLocale);
    return renderCodeBlockPlainCode({
      code: this.sourceCode,
      lineNumbers: this.lineNumbers,
      activatableLines: this.activatableLines,
      focusedLine: this.focusedLine,
      highlightedLines: this.lineHighlightSet(),
      activeLines: this.activeHighlightLineSet(),
      lineLabel: (line) => this.localize('codeBlockLineLabel', undefined, {
        line: formatLine.format(line),
      }),
      lineNumberText: (line) => formatLine.format(line),
      ownerDocument: this.ownerDocument,
    });
  }

  private patchLineState(): void {
    const code = this.renderRoot.querySelector('code');
    const sourceReplaced = code !== this.paintedCode || this.plainDomChanged;
    if (sourceReplaced) {
      this.paintedCode = code;
      this.paintedLines.clear();
      if (code) {
        // A cached plain template can remount attributes from an earlier highlight selection.
        for (const line of code.querySelectorAll<HTMLElement>('.line[data-highlighted], .line[data-active], .line[part~="line-highlight"]')) {
          line.removeAttribute('data-highlighted');
          line.removeAttribute('data-active');
          // Test DOMs such as Happy DOM have no `Element.part`; parts only matter where CSS renders.
          line.part?.remove('line-highlight');
          this.paintedLines.set(Number(line.dataset['line']), line);
        }
      }
    }
    const highlighted = this.lineHighlightSet();
    const active = this.activeHighlightLineSet();
    const highlightedDesc = highlighted.size > 0 ? this.localize('codeBlockHighlightedLine') : undefined;
    const activeDesc = active.size > 0 ? this.localize('codeBlockActiveLine') : undefined;
    const descriptionsChanged =
      highlightedDesc !== this.previousHighlightedDesc || activeDesc !== this.previousActiveDesc;
    const changed = new Set<number>();
    if (sourceReplaced || descriptionsChanged) {
      for (const n of this.previousHighlighted) changed.add(n);
      for (const n of highlighted) changed.add(n);
      for (const n of this.previousActive) changed.add(n);
      for (const n of active) changed.add(n);
    } else {
      for (const n of this.previousHighlighted) if (!highlighted.has(n)) changed.add(n);
      for (const n of highlighted) if (!this.previousHighlighted.has(n)) changed.add(n);
      for (const n of this.previousActive) if (!active.has(n)) changed.add(n);
      for (const n of active) if (!this.previousActive.has(n)) changed.add(n);
    }
    if (code && changed.size > 0) {
      let missing = 0;
      for (const number of changed) if (!this.paintedLines.has(number)) missing++;
      const indexed = missing > 200;
      if (indexed) {
        for (const line of code.querySelectorAll<HTMLElement>('.line[data-line]')) {
          this.paintedLines.set(Number(line.dataset['line']), line);
        }
      }
      for (const number of changed) {
        let line = this.paintedLines.get(number);
        if (!line && !indexed) {
          line = code.querySelector<HTMLElement>(`.line[data-line="${number}"]`) ?? undefined;
          if (line) this.paintedLines.set(number, line);
        }
        if (!line) continue;
        const isHighlighted = highlighted.has(number);
        const isActive = active.has(number);
        line.toggleAttribute('data-highlighted', isHighlighted);
        line.toggleAttribute('data-active', isActive);
        line.part?.toggle('line-highlight', isHighlighted);
        const gutter = line.querySelector('button.line-gutter');
        if (isHighlighted) {
          const description = isActive ? (activeDesc ?? this.localize('codeBlockActiveLine')) : highlightedDesc!;
          line.setAttribute('role', 'mark');
          line.setAttribute('aria-roledescription', description);
          gutter?.setAttribute('aria-description', description);
        } else {
          line.removeAttribute('role');
          line.removeAttribute('aria-roledescription');
          gutter?.removeAttribute('aria-description');
        }
      }
    }
    this.previousHighlighted = highlighted;
    this.previousActive = active;
    this.previousHighlightedDesc = highlightedDesc;
    this.previousActiveDesc = activeDesc;
  }

  private cachedPlainCode(): TemplateResult {
    const key = [this.sourceCode, this.lineNumbers, this.activatableLines, this.effectiveLocale, this.localize('codeBlockLineLabel')];
    if (!this.plainTemplate || key.some((value, index) => value !== this.plainKey[index])) {
      this.plainDomChanged = true;
      this.plainKey = key;
      this.plainTemplate = this.renderPlainCode();
    }
    return this.plainTemplate;
  }

  override render(): TemplateResult {
    return renderCodeBlockShell({
      filename: this.filename,
      language: this.language,
      copyable: !this.withoutCopy,
      copyAppearance: this.copyAppearance,
      hasHeaderActions: this.hasHeaderActions,
      collapsible: this.collapsible,
      collapsed: this.collapsed,
      justCopied: this.justCopied,
      copyFailed: this.copyFailed,
      bodyId: this.bodyId,
      accessibleLabel: this.accessibleLabel ?? (this.label || null),
      maxHeight: this.maxHeight,
      isDarkTheme: this.isDarkTheme,
      showSkeleton: !this.highlightLimited && this.showsSkeleton(),
      highlightLimited: this.highlightLimited && !!this.language,
      highlightedHtml: this.highlightedHtml,
      lineNumbers: this.lineNumbers,
      strings: this.strings,
      localize: this.localize.bind(this),
      renderPlainCode: () => this.cachedPlainCode(),
      onToggle: this.toggleCollapsed,
      onCopy: () => void this.interactions.copy(),
      bindSelectionBody: this.interactions.bindSelectionBody,
      onBodyClick: this.interactions.onBodyClick,
      onBodyKeyDown: this.interactions.onBodyKeyDown,
      onBodyFocusIn: this.interactions.onBodyFocusIn,
    });
  }
}
