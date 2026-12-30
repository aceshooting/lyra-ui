import { html, nothing, svg, type SVGTemplateResult, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { callerFormatted } from '../../../internal/caller-format.js';
import { optionalLiteralSetConverter } from '../../../internal/converters.js';
import { devWarnOnce } from '../../../internal/dev-warning.js';
import { formatShortDuration, safeDurationMs } from '../../../internal/duration.js';
import { chevronIcon, iconFrame } from '../../../internal/icons.js';
import type { LyraVariant } from '../../../internal/variants.js';
import { agentIcon, llmIcon, toolIcon } from '../kind-icons.js';
import { isToolCallStatus, TOOL_STATUS_LABEL_KEY, toolStatusIcon, type ToolStatus } from '../tool-status.js';

/** What an entry of `<lr-activity-feed>` records. */
export type ActivityEntryKind = 'reasoning' | 'narration' | 'tool' | 'subagent';

export interface ActivityEntry {
  id: string;
  text: string;
  /** Literal icon hint (e.g. an emoji), like `<lr-tool-call-chip>`'s `icon`. A small variant dot
   *  renders in its place when omitted. */
  icon?: string;
  /** Invalid strings are treated as unset. */
  timestamp?: Date | string;
  /** Token-mapped, the library's shared `variant` vocabulary. */
  variant?: LyraVariant;
  /** What the entry records. Each kind has its own glyph, shown while `icon` is unset. */
  kind?: ActivityEntryKind;
  /** Shown as a glyph with a text equivalent, in the vocabulary of `<lr-tool-call-block>`.
   *  `incomplete`, a step that was stopped, also shows its text. */
  status?: ToolStatus;
  /** How long the step took, in milliseconds. Invalid numbers are treated as unset. */
  durationMs?: number;
  /** Plain text behind a disclosure. `renderDetail` replaces it; with that callback an empty string
   *  still makes the entry a disclosure. */
  detail?: string;
  /** Steps behind the same disclosure, one level deep. Their ids share `expandedEntryIds`. */
  children?: readonly ActivityEntry[];
  /** Opaque caller payload (e.g. the source record this entry summarizes). Never read or
   *  rendered by `<lr-activity-feed>` itself -- carried through the owned `entries` snapshot and
   *  handed back to `renderText` by reference, never deep-cloned, so a consumer can look up
   *  richer per-entry context without re-scanning its own source array by id on every render. */
  data?: unknown;
}

function narrationIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4.5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"></path>`);
}

const KIND_ICON: Readonly<Record<ActivityEntryKind, () => SVGTemplateResult>> = {
  reasoning: llmIcon,
  narration: narrationIcon,
  tool: toolIcon,
  subagent: agentIcon,
};
const ACTIVITY_ENTRY_KIND = optionalLiteralSetConverter(Object.keys(KIND_ICON) as ActivityEntryKind[]);

/** The variant dot's `part` list: the shared `variant-dot` name plus a variant-specific one. Shadow
 *  Parts forbids an attribute selector after `::part()`, so
 *  `::part(variant-dot)[data-variant='success']` is invalid CSS and the variant would be unstylable
 *  once the entry renders inside `<lr-virtual-list>`'s shadow root. A part *list* carries the state
 *  in the part name instead (`::part()` matches with `part~=` semantics, so both names select the
 *  same element). Spelled as a ternary over literals rather than a lookup table so every rendered
 *  part name stays statically resolvable from this file, the same shape `<lr-code-block-core>`'s
 *  line parts use. */
function variantDotPart(variant: LyraVariant): string {
  const part =
    variant === 'brand'
      ? 'variant-dot variant-dot-brand'
      : variant === 'success'
      ? 'variant-dot variant-dot-success'
      : variant === 'warning'
      ? 'variant-dot variant-dot-warning'
      : variant === 'danger'
      ? 'variant-dot variant-dot-danger'
      : 'variant-dot variant-dot-neutral';
  return part;
}

function statusPart(status: ToolStatus): string {
  const part =
    status === 'running'
      ? 'entry-status entry-status-running'
      : status === 'success'
      ? 'entry-status entry-status-success'
      : status === 'error'
      ? 'entry-status entry-status-error'
      : status === 'denied'
      ? 'entry-status entry-status-denied'
      : 'entry-status';
  return part;
}

export interface ActivityEntryView {
  readonly expanded: ReadonlySet<string>;
  /** Entries whose body was shown once; it stays in the document while collapsed, until `entries` changes. */
  readonly opened: ReadonlySet<string>;
  readonly renderText?: (entry: ActivityEntry) => TemplateResult;
  readonly renderDetail?: (entry: ActivityEntry) => TemplateResult;
  readonly renderTimestamp: (entry: ActivityEntry) => TemplateResult | typeof nothing;
  readonly localize: (key: string, fallback?: undefined, values?: { value: string }) => string;
  readonly locale: string;
  readonly toggle: (id: string) => void;
}

function childEntries(entry: ActivityEntry): readonly ActivityEntry[] {
  if (!Array.isArray(entry.children)) return [];
  const seen = new Set<string>();
  return (entry.children as readonly ActivityEntry[]).filter((child) => {
    if (typeof child?.id !== 'string' || !child.id.trim() || seen.has(child.id)) return false;
    seen.add(child.id);
    return true;
  });
}

function hasDetail(entry: ActivityEntry, renderDetail: unknown): boolean {
  // With `renderDetail`, an empty `detail` still marks an entry that has one.
  return typeof entry.detail === 'string' && (entry.detail !== '' || !!renderDetail);
}

/** Whether a top-level entry can be opened, so `expandedEntryIds` applies to it. */
export function isActivityDisclosure(entry: ActivityEntry, renderDetail: unknown): boolean {
  return hasDetail(entry, renderDetail) || childEntries(entry).length > 0;
}

/** One entry. `nested` marks a child, whose own children are not shown. */
export function renderActivityEntry(
  entry: ActivityEntry,
  view: ActivityEntryView,
  ownRole: boolean,
  nested = false,
): TemplateResult {
  const variant = entry.variant ?? 'neutral';
  const dotPart = variantDotPart(variant);
  const text = view.renderText ? callerFormatted(view.renderText, [entry], () => entry.text) : entry.text;
  const kind = ACTIVITY_ENTRY_KIND.normalize(entry.kind);
  const status = isToolCallStatus(entry.status) ? entry.status : undefined;
  const duration = safeDurationMs(entry.durationMs);
  const line = html`<span part="entry-icon" aria-hidden="true"
      >${entry.icon ? entry.icon : kind ? KIND_ICON[kind]() : html`<span part=${dotPart} data-variant=${variant}></span>`}</span
    >
    <span part="entry-text" data-lr-virtual-list-link>${text}</span>
    ${status
      ? html`<span part=${statusPart(status)}>${toolStatusIcon(status)}</span>
          <span part="entry-status-text" class=${status === 'incomplete' ? nothing : 'sr-only'}>${view.localize(TOOL_STATUS_LABEL_KEY[status])}</span>`
      : nothing}
    ${duration === null
      ? nothing
      : html`<span part="entry-duration">${formatShortDuration(view.localize, view.locale, duration)}</span>`}
    ${view.renderTimestamp(entry)}`;

  const children = childEntries(entry);
  if (nested && children.length) {
    devWarnOnce('lr-activity-feed:nested-children', '<lr-activity-feed> shows one level of `children`; deeper levels are ignored.');
  }
  const hasChildren = !nested && children.length > 0;
  const detailed = hasDetail(entry, view.renderDetail);
  if (!detailed && !hasChildren) {
    return html`<div part="entry" role=${ownRole ? 'listitem' : nothing} data-variant=${variant}>${line}</div>`;
  }

  const expanded = view.expanded.has(entry.id);
  const detail = (): TemplateResult => html`<div part="entry-detail entry-detail-text">${entry.detail}</div>`;
  // hit-area-exempt: the full-width row takes its minimum size from `activityRow`.
  return html`<div part="entry entry-disclosure" data-entry-id=${entry.id} role=${ownRole ? 'listitem' : nothing} data-variant=${variant}>
    <button part="entry-header" type="button" aria-expanded=${expanded ? 'true' : 'false'} @click=${() => { view.toggle(entry.id); }}>
      <span part=${expanded ? 'entry-toggle entry-toggle-expanded' : 'entry-toggle'} aria-hidden="true">${chevronIcon()}</span>
      ${line}
    </button>
    ${view.opened.has(entry.id)
      ? html`<div part="entry-body" ?hidden=${!expanded}>
          ${!detailed
            ? nothing
            : view.renderDetail
              ? html`<div part="entry-detail">${callerFormatted(view.renderDetail, [entry], detail)}</div>`
              : detail()}
          ${hasChildren
            ? html`<div part="entry-children" role="list" aria-label=${entry.text}>${repeat(
                children,
                (child) => child.id,
                (child) => renderActivityEntry(child, view, true, true),
              )}</div>`
            : nothing}
        </div>`
      : nothing}
  </div>`;
}
