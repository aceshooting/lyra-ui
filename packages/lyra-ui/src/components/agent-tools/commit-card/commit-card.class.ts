import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { srOnly } from '../../../internal/a11y.js';
import { frameConverter, requiredSizeConverter, type LyraFrame, type LyraSize } from '../../../internal/variants.js';
import { finiteCount, finiteRange } from '../../../internal/numbers.js';
import { styles } from './commit-card.styles.js';
import { agentActionButtonStyles } from '../agent-action-button.styles.js';
import { GIT_STATUS_KEY, GIT_STATUS_LETTER, GIT_STATUSES, type GitStatus } from '../../../internal/git-status.js';
import { getDateTimeFormat } from '../../../internal/intl-cache.js';
import { overallSemanticLabel, overallSemanticRole } from '../semantic-owner.js';
import { firstByIdentity } from '../../../internal/collection-identity.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { InputLimitAnnouncement } from '../../../internal/input-limit-announcement.js';
import { RovingListController } from '../../../internal/roving-list-controller.js';
import type { LyraClipboardWriteFailure, LyraClipboardWriteSuccess } from '../../../internal/clipboard.js';
import { RecordCopyFeedback, reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_commitCardChangedFiles, LYRA_DEFAULT_commitCardCopyHash, LYRA_DEFAULT_commitCardDiffSummary, LYRA_DEFAULT_commitCardFilesLimit, LYRA_DEFAULT_commitCardLabel } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_copied, LYRA_DEFAULT_copy, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_gitStatusAdded, LYRA_DEFAULT_gitStatusConflicted, LYRA_DEFAULT_gitStatusDeleted, LYRA_DEFAULT_gitStatusIgnored, LYRA_DEFAULT_gitStatusModified, LYRA_DEFAULT_gitStatusRenamed, LYRA_DEFAULT_gitStatusUntracked } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Visual chrome for `<lr-commit-card>`'s root — the library's shared container-frame vocabulary. */
export type CommitCardAppearance = LyraFrame;

export interface CommitFileChange {
  path: string;
  /** Normalized to a finite non-negative integer before display and aggregate arithmetic. */
  additions: number;
  /** Normalized to a finite non-negative integer before display and aggregate arithmetic. */
  deletions: number;
  /** An out-of-union value degrades the row to status-less (no glyph/badge) rather than
   *  throwing -- see the shared `GIT_STATUSES` guard in `<lr-file-tree>`. */
  status?: GitStatus;
}

const MAX_DATE_EPOCH_MS = 8_640_000_000_000_000;
const MAX_RENDERED_FILES = 500;

export interface LyraCommitCardEventMap {
  'lr-file-select': CustomEvent<{ filePath: string }>;
  'lr-toggle-request': CustomEvent<{ expanded: boolean }>;
  'lr-toggle': CustomEvent<{ expanded: boolean; collapsed: boolean }>;
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
}

/**
 * `<lr-commit-card>` — compact commit summary (subject, author/time, diffstat, per-file changes)
 * that links file rows out to a diff view. Set `size="s"` (tighter padding) and/or
 * `frame="plain"` (no border/padding at all) when embedding one as a row in a commit list or
 * PR timeline, so the built-in card chrome doesn't double up against the list's own — same
 * convention as `<lr-agent-run>`'s own `size`/`frame`.
 * Duplicate file paths normalize before totals, counts, rendering, and selection events; the
 * first occurrence wins. File addition/deletion counts are normalized to finite non-negative integers before totals,
 * localized display, and accessible summaries are derived.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * @customElement lr-commit-card
 * @event lr-file-select - `detail: { filePath }` — a file row was activated.
 * @event lr-toggle-request - Cancelable proposal before the file-list fold changes. `detail: { expanded }` is the
 *   requested state.
 * @event lr-toggle - `detail: { expanded, collapsed }` — the file-list fold changed.
 * @event lr-copy - `detail: { ok: true, text }` — the full-hash clipboard write completed.
 * @event lr-copy-error - `detail: { ok: false, text, reason, error }` — typed clipboard failure.
 * @slot actions - Trailing header controls (e.g. an "open PR" button).
 * @csspart base - The root wrapper.
 * @csspart subject - The commit message's first line.
 * @csspart body - The commit message's remaining lines.
 * @csspart hash - The abbreviated hash text.
 * @csspart meta - The author/time/diffstat row.
 * @csspart author - The author text.
 * @csspart time - The `<time>` wrapper.
 * @csspart diffstat - The aggregate `+N -M` summary.
 * @csspart additions - The additions count.
 * @csspart deletions - The deletions count.
 * @csspart files-toggle - The file-list fold toggle, named by the constant `commitCardChangedFiles`
 *   count while `aria-expanded` reports the state.
 * @csspart file - A file row; carries `data-status`.
 * @csspart file-path - A file row's path text.
 * @csspart file-status - The one-letter git-status badge inside `[part="file-path"]`, present only
 *   when that file has a `status`. Includes visually hidden localized text (`Modified`, `Added`,
 *   ...) in the file button's name; the visual letter is hidden from assistive technology.
 * @csspart file-additions - A file row's additions count.
 * @csspart file-deletions - A file row's deletions count.
 * @csspart limit - Visible notice when the expanded file list exceeds the render cap.
 * @csspart copy-button - The hash copy button, not rendered while `without-copy`.
 * @csspart actions - The `actions` slot wrapper.
 * @cssprop [--lr-commit-card-compact-padding=var(--lr-space-s)] - `[part="base"]` padding while
 *   `size` is `s` or smaller.
 * @cssprop [--lr-commit-card-bg=transparent] - Fill of the outer card (`[part="base"]`)
 *   while `frame="card"`, unset by default so the card takes the surface it sits on.
 *   `frame="plain"` still removes the fill entirely.
 * @cssprop [--lr-commit-card-border-color=var(--lr-color-border-subtle)] - Colour of the outer card's
 *   border.
 * @cssprop [--lr-commit-card-radius=var(--lr-radius-container)] - Corner radius of the outer card.
 *   `frame="plain"` still squares the corners.
 * @status stable
 * @since 4.0.0
 */
export class LyraCommitCard extends LyraElement<LyraCommitCardEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    commitCardChangedFiles: LYRA_DEFAULT_commitCardChangedFiles,
    commitCardCopyHash: LYRA_DEFAULT_commitCardCopyHash,
    commitCardDiffSummary: LYRA_DEFAULT_commitCardDiffSummary,
    commitCardFilesLimit: LYRA_DEFAULT_commitCardFilesLimit,
    commitCardLabel: LYRA_DEFAULT_commitCardLabel,
    copied: LYRA_DEFAULT_copied,
    copy: LYRA_DEFAULT_copy,
    copyFailed: LYRA_DEFAULT_copyFailed,
    gitStatusAdded: LYRA_DEFAULT_gitStatusAdded,
    gitStatusConflicted: LYRA_DEFAULT_gitStatusConflicted,
    gitStatusDeleted: LYRA_DEFAULT_gitStatusDeleted,
    gitStatusIgnored: LYRA_DEFAULT_gitStatusIgnored,
    gitStatusModified: LYRA_DEFAULT_gitStatusModified,
    gitStatusRenamed: LYRA_DEFAULT_gitStatusRenamed,
    gitStatusUntracked: LYRA_DEFAULT_gitStatusUntracked,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['files']);

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = { withoutCopyButton: 'withoutCopy' };

  static override styles = [LyraElement.styles, srOnly, styles, agentActionButtonStyles];

  private readonly fileFocus = new RovingListController(this, {
    items: () => [...this.renderRoot.querySelectorAll<HTMLButtonElement>('[part="file"]')],
  });

  private readonly limitAnnouncements = new AnnouncementSinkController(this, { eager: ['polite'] });

  constructor() {
    super();
    this.requestUpdate('size', undefined);
    this.requestUpdate('frame', undefined);
    new InputLimitAnnouncement(this, {
      limited: () => this.filesExpanded && this.normalizedFiles.length > MAX_RENDERED_FILES,
      announce: () => this.limitAnnouncements.announcePolite(this.localize('commitCardFilesLimit', undefined, {
        count: this.formatLocaleNumber(MAX_RENDERED_FILES), pluralCount: MAX_RENDERED_FILES,
      })),
    });
    repairControlFocusOnUpdate(
      this,
      () => [
        this.fileFocus.active,
        this.renderRoot.querySelector<HTMLElement>('[part="files-toggle"]'),
        this.renderRoot.querySelector<HTMLElement>('[part="copy-button"]'),
        this.renderRoot.querySelector<HTMLElement>('[part="base"]'),
      ],
      { siblings: false },
    );
  }

  /** Commit hash. The first seven characters display and the copy button copies the full value. */
  @property() hash = '';
  /** Commit subject and optional body. Removing the attribute clears both displayed sections. */
  @property() message: string | null = '';
  /** Commit author name, shown in the meta row when non-empty. */
  @property() author = '';
  /** Commit time as epoch milliseconds. Unset, non-finite, or out-of-range values hide the time; negative finite values clamp to `0`. */
  @property({ type: Number, attribute: false }) timestamp?: number;
  /** File changes keyed by path. Empty/blank paths are omitted and duplicates normalize
   *  first-wins before diffstat and events. */
  @property({ attribute: false }) files: readonly CommitFileChange[] = [];
  /** Whether the per-file list is shown. Defaults to `false` (collapsed), matching the
   *  positive-polarity `expanded` convention every sibling component uses. */
  @property({ type: Boolean, attribute: 'files-expanded', reflect: true })
  get filesExpanded(): boolean {
    return this.filesOpen;
  }
  set filesExpanded(next: boolean) {
    const previous = this.filesOpen;
    this.filesOpen = next;
    markVetoGuardWrite(this.filesWriteGuard);
    this.requestUpdate('filesExpanded', previous);
  }
  private filesOpen = false;
  private readonly filesWriteGuard = new VetoWriteGuard();
  /** Hides the hash copy button. */
  @property({ type: Boolean, attribute: 'without-copy', reflect: true }) withoutCopy = false;
  /** Leaves out the copy button. @deprecated Use `without-copy`. */
  @property({ type: Boolean, attribute: 'without-copy-button', reflect: true }) withoutCopyButton = false;

  private _size: LyraSize = 'm';
  private _frame: LyraFrame = 'card';

  /**
   * Density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the root padding
   * for dense contexts (a commit rendered as a row in a list or PR timeline) -- same convention as
   * `<lr-agent-run>`'s own `size`. `m` (the default) and larger keep the full card padding. Purely
   * a density knob: the border stays, so use `frame="plain"` instead to drop the chrome entirely.
   * @default 'm'
   */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize {
    return this._size;
  }
  set size(next: LyraSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    const previous = this._size;
    if (previous === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', previous);
  }

  /** Visual chrome, in the library's shared container-frame vocabulary (the same `frame` property
   *  `<lr-agent-run>` carries). `'card'` (the default) keeps the bordered, padded box. `'plain'`
   *  removes the border, padding and corner radius, so a commit nested inside a host list that
   *  already draws its own row chrome doesn't double it. `plain` wins over the dense `size` tier when
   *  both are set (nothing left to tighten).
   *  @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  get frame(): LyraFrame {
    return this._frame;
  }
  set frame(next: LyraFrame) {
    const normalized = frameConverter.normalizeReflected(this, 'frame', next);
    const previous = this._frame;
    if (previous === normalized) return;
    this._frame = normalized;
    this.requestUpdate('frame', previous);
  }

  private readonly copyFeedback = new RecordCopyFeedback(this, () => this.safeHash, outcome => {
    reportCopyOutcome(
      {
        emit: (name, detail) => {
          if (name === 'lr-copy') this.emit('lr-copy', detail as LyraClipboardWriteSuccess);
          else this.emit('lr-copy-error', detail as LyraClipboardWriteFailure);
        },
        announce: (ok) =>
          this.limitAnnouncements.announce(this.localize(ok ? 'copied' : 'copyFailed'), ok ? 'polite' : 'assertive'),
      },
      outcome,
      () => this.isConnected && this.safeHash === outcome.text,
    );
  });

  private normalizedCache?: { source: unknown; files: CommitFileChange[]; additions: number; deletions: number };

  private get normalizedData(): { files: CommitFileChange[]; additions: number; deletions: number } {
    const source = this.files;
    if (this.normalizedCache?.source === source) return this.normalizedCache;
    const files = firstByIdentity(Array.isArray(source) ? source : [], (file) => file.path)
      .map((file) => {
        if (file.status === undefined || GIT_STATUSES.has(file.status)) return file;
        const retained = { ...file };
        delete retained.status;
        return retained;
      });
    let additions = 0;
    let deletions = 0;
    for (const file of files) {
      additions = finiteCount(additions + finiteCount(file.additions));
      deletions = finiteCount(deletions + finiteCount(file.deletions));
    }
    this.normalizedCache = { source, files, additions, deletions };
    return this.normalizedCache;
  }

  private get normalizedFiles(): CommitFileChange[] {
    return this.normalizedData.files;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.limitAnnouncements.adopted();
    // A detached adoption has no subsequent disconnect to retire the timer.
    this.copyFeedback.reset();
  }

  private get safeHash(): string {
    return typeof this.hash === 'string' ? this.hash : '';
  }

  private get safeMessage(): string {
    return typeof this.message === 'string' ? this.message : '';
  }

  private get subject(): string {
    return this.safeMessage.split('\n')[0]!;
  }

  private get body(): string {
    return this.safeMessage.split('\n').slice(1).join('\n').trim();
  }

  /** `timestamp` normalized to a finite, non-negative epoch-ms value -- `undefined` while unset or
   *  non-finite. Commit times are never before the epoch, so unlike a general-purpose timestamp,
   *  a negative value is clamped to 0 rather than accepted as-is; more importantly, guarding
   *  non-finite here matters because `new Date(NaN).toISOString()` *throws* (not just an "Invalid
   *  Date" render) inside the `<time datetime>` binding below. */
  private get validTimestamp(): number | undefined {
    if (
      this.timestamp == null ||
      !Number.isFinite(this.timestamp) ||
      this.timestamp > MAX_DATE_EPOCH_MS
    ) {
      return undefined;
    }
    return finiteRange(this.timestamp, this.timestamp, 0);
  }

  private onCopy = (): void => {
    void this.copyFeedback.write(this.safeHash);
  };

  private toggleDispatching = false;

  private toggleFiles = (): void => {
    if (this.toggleDispatching) return;
    this.toggleDispatching = true;
    try {
      const expanded = !this.filesExpanded;
      requestThenCommit({
        requestDetail: { expanded },
        emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-toggle-request', detail, init),
        guard: this.filesWriteGuard,
        commit: () => {
          this.filesExpanded = expanded;
          this.emit('lr-toggle', { expanded, collapsed: !expanded });
        },
      });
    } finally {
      this.toggleDispatching = false;
    }
  };

  override render(): TemplateResult {
    const { files, additions, deletions } = this.normalizedData;
    const hash = this.safeHash;
    const timestamp = this.validTimestamp;
    return html`
      <div
        part="base"
        tabindex="-1"
        role=${overallSemanticRole(this, 'group') ?? nothing}
        aria-label=${overallSemanticLabel(this, this.localize('commitCardLabel')) ?? nothing}
        @keydown=${this.fileFocus.onKeyDown}
      >
        <div part="subject">${this.subject}</div>
        ${this.body ? html`<div part="body">${this.body}</div>` : nothing}
        <div part="meta">
          ${hash ? html`<span part="hash" dir="ltr">${hash.slice(0, 7)}</span>` : nothing}
          ${this.author ? html`<span part="author">${this.author}</span>` : nothing}
          ${timestamp !== undefined
            ? html`<span part="time"
                ><time datetime=${new Date(timestamp).toISOString()}
                  >${getDateTimeFormat(this.effectiveLocale, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  }).format(new Date(timestamp))}</time
                ></span
              >`
            : nothing}
          ${files.length > 0
            ? html`<span part="diffstat"
                ><span class="sr-only">${this.localize('commitCardDiffSummary', undefined, {
                  additions: this.formatLocaleNumber(additions),
                  deletions: this.formatLocaleNumber(deletions),
                  files: this.formatLocaleNumber(files.length),
                  pluralCount: files.length,
                })}</span><span aria-hidden="true"
                  ><span part="additions" dir="ltr">+${this.formatLocaleNumber(additions)}</span> <span part="deletions" dir="ltr">-${this.formatLocaleNumber(deletions)}</span></span
                >
              </span>`
            : nothing}
          ${!this.withoutCopy && hash
            ? html`<button
                part="copy-button"
                data-agent-action="neutral"
                type="button"
                data-copy-status=${this.copyFeedback.status}
                aria-label=${this.copyFeedback.status === 'success'
                  ? this.localize('copied')
                  : this.copyFeedback.status === 'error'
                    ? this.localize('copyFailed')
                    : this.localize('commitCardCopyHash')}
                @click=${this.onCopy}
              >
                ${this.copyFeedback.status === 'success'
                  ? this.localize('copied')
                  : this.copyFeedback.status === 'error'
                    ? this.localize('copyFailed')
                    : this.localize('copy')}
              </button>`
            : nothing}
          <slot name="actions" part="actions"></slot>
        </div>
        ${files.length > 0
          ? html`
              <button
                part="files-toggle"
                type="button"
                aria-expanded=${this.filesExpanded ? 'true' : 'false'}
                @click=${this.toggleFiles}
              >
                ${this.localize('commitCardChangedFiles', undefined, { count: this.formatLocaleNumber(files.length), pluralCount: files.length })}
              </button>
              ${this.filesExpanded
                ? repeat(files.slice(0, MAX_RENDERED_FILES), (f) => f.path, (f) => {
                    const additions = finiteCount(f.additions);
                    const deletions = finiteCount(f.deletions);
                    return html`
                      <button
                        part="file"
                        type="button"
                        data-status=${f.status ?? nothing}
                        @click=${() => this.emit('lr-file-select', { filePath: f.path })}
                      >
                        <span part="file-path" dir="ltr"
                          >${f.status
                            ? html`<span part="file-status"
                                  ><span aria-hidden="true">${GIT_STATUS_LETTER[f.status]}</span><span class="sr-only">${this.localize(GIT_STATUS_KEY[f.status])}</span></span
                                > `
                            : ''}${f.path}</span
                        >
                        <span class="file-stats">
                          <span part="file-additions" dir="ltr">+${this.formatLocaleNumber(additions)}</span>
                          <span part="file-deletions" dir="ltr">-${this.formatLocaleNumber(deletions)}</span>
                        </span>
                      </button>
                    `;
                  })
                : nothing}
              ${this.filesExpanded && files.length > MAX_RENDERED_FILES
                ? html`<p part="limit" role="note">${this.localize('commitCardFilesLimit', undefined, {
                    count: this.formatLocaleNumber(MAX_RENDERED_FILES), pluralCount: MAX_RENDERED_FILES,
                  })}</p>`
                : nothing}
            `
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-commit-card': LyraCommitCard;
  }

}
