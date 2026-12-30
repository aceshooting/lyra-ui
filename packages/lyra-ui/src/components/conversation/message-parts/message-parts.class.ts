import { hostAriaLabel } from '../../../internal/a11y.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { newestCollectionWindow } from '../../../internal/collection-window.js';
import { createInputMemo } from '../../../internal/input-memo.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { isolateText } from '../../../internal/bidi.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { renderInputLimit } from '../../../internal/input-limit-notice.js';
import { reuseSnapshot, sameSnapshot } from '../../../internal/snapshot-reuse.js';
import type { MarkdownFenceRenderers, MarkdownHtmlMode, MarkdownStreamingRender } from '../../../internal/markdown-render-types.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { html, isServer, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import type {
  CitationMessagePart,
  CitationSelectEventDetail,
  MessagePart,
  ToolCallMessagePart,
  ToolInvocation,
  ToolResultMessagePart,
} from '../../../ai/types.js';
import type {
  LyraThinkingPanelEventMap,
  ThinkingPanelToggleDetail,
} from '../../agent-tools/thinking-panel/thinking-panel.class.js';
import type {
  LyraToolCallBlockEventMap,
  ToolCallBlockRenderErrorDetail,
  ToolCallBlockToggleDetail,
} from '../../agent-tools/tool-call-block/tool-call-block.class.js';
import { isToolCallStatus, type ToolStatus } from '../../agent-tools/tool-status.js';
import {
  projectedRedactionFields,
  redactToolDetail,
  TOO_MANY_REDACTION_PATHS,
  type RedactedToolDetail,
} from '../../agent-tools/tool-redaction.js';
import type { LyraToolCallChipEventMap } from '../../agent-tools/tool-call-chip/tool-call-chip.class.js';
import type { LyraToolResultViewEventMap } from '../../agent-tools/tool-result-view/tool-result-view.class.js';
import type { LyraAttachmentChipEventMap } from '../../media/attachment-chip/attachment-chip.class.js';
import type { LyraCitationBadgeEventMap } from '../../retrieval/citation-badge/citation-badge.class.js';
import type { LyraJsonViewerEventMap } from '../../utility/json-viewer/json-viewer.class.js';
import { literalSetConverter, blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { finiteCount } from '../../../internal/numbers.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { safeMediaSrcFor } from '../../../internal/safe-url.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import type { LyraMarkdownEventMap } from '../markdown/markdown.class.js';
import { DEFAULT_WIDGET_TYPE_REGISTRY, widgetRegistryWithoutImages } from '../../../internal/widget-default-registry.js';
import type { LyraWidgetTypeRegistry } from '../../../internal/widget-type-registry.js';
import type { LyraWidgetDocument, LyraWidgetNode } from '../../../internal/widget-document.js';
import { tag } from '../../../internal/prefix.js';
import { CustomElementUpgradeObserver } from '../../../internal/custom-element-upgrade-observer.js';
import { isDefinedForRoot, registerForRoot } from '../../../internal/definition-registry.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import type { LyraWidgetRendererEventMap } from '../widget-renderer/widget-renderer.class.js';
import { isNonBlankIdentity, isRecord } from '../../retrieval/retrieval-identity.js';
import { styles } from './message-parts.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_conversationActionWithTitle, LYRA_DEFAULT_messagePartError, LYRA_DEFAULT_messagePartRetry, LYRA_DEFAULT_messagePartsLabel, LYRA_DEFAULT_messagePartsWindowNotice, LYRA_DEFAULT_streamInterrupted, LYRA_DEFAULT_streamResume } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_envListValueHidden, LYRA_DEFAULT_fileTypeAudio, LYRA_DEFAULT_flowItemAnnouncement, LYRA_DEFAULT_knowledgeBaseAdminInputLimit, LYRA_DEFAULT_loading, LYRA_DEFAULT_retry, LYRA_DEFAULT_thinkingPanelLabel } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/**
 * Host override for how one message part renders. Returning `undefined` delegates that part
 * entirely to the built-in renderer, keeping every built-in affordance intact. Returning any other
 * value fully REPLACES the built-in rendering for that part -- not just its visual content but
 * every interactive affordance and event the built-in renderer would otherwise wire up for that
 * part type: interrupted resume (`lr-part-resume`), the `error` part's retry button
 * (`lr-part-retry`), a `citation` part's activation
 * (`lr-citation-select`), and the composed children's own events for `tool-call`
 * (`<lr-tool-call-chip>`'s `lr-tool-call-chip-select`, or `<lr-tool-call-block>`'s `lr-toggle` in
 * `tool-display="block"`), `tool-result`/`attachment`
 * (`<lr-tool-result-view>`/`<lr-attachment-chip>`'s preview surface) and `data`
 * (`<lr-widget-renderer>`'s `lr-widget-action`/`lr-widget-state-change`). A host overriding an
 * interactive part type must reimplement whatever of that interaction it still wants.
 *
 * It is called exactly once per rendered part, in order, in both tool displays. In
 * `tool-display="block"` a custom-rendered `tool-call` is never paired, so its `tool-result` still
 * renders on its own; a custom-rendered `tool-result` is never folded, and the call's block shows
 * the invocation's own `result` instead. Output returned from here is the host's own and is never
 * masked by an invocation's `redactedFields`.
 */
export type MessagePartRenderer = (part: MessagePart, index: number) => unknown;

/** Rendering mode for text and reasoning message parts. */
export type MessagePartsContentMode = 'plain' | 'markdown';

const MESSAGE_PARTS_CONTENT_MODE = literalSetConverter<MessagePartsContentMode>(['plain', 'markdown'], 'markdown');

/** Registration is deferred until a built-in part actually uses its renderer. */
const PART_RENDERER_LOADERS = {
  'thinking-panel': () => import('../../lr-thinking-panel.js'),
  'tool-call-block': () => import('../../lr-tool-call-block.js'),
  'tool-call-chip': () => import('../../lr-tool-call-chip.js'),
  'tool-result-view': () => import('../../lr-tool-result-view.js'),
  'citation-badge': () => import('../../lr-citation-badge.js'),
  'attachment-chip': () => import('../../lr-attachment-chip.js'),
  'json-viewer': () => import('../../lr-json-viewer.js'),
  'widget-renderer': () => import('../../lr-widget-renderer.js'),
  button: () => import('../../lr-button.js'),
};
type PartRenderer = keyof typeof PART_RENDERER_LOADERS;

const wrappedUpdateCompletes = new WeakMap<Promise<boolean>, Promise<boolean>>();

/** How `tool-call`/`tool-result` parts render: `chip` (a tool-call chip plus a separate result
 *  view) or `block` (each call paired with its result in one inline `<lr-tool-call-block>`). */
export type MessagePartsToolDisplay = 'chip' | 'block';

const MESSAGE_PARTS_TOOL_DISPLAY = literalSetConverter<MessagePartsToolDisplay>(['chip', 'block'], 'chip');

/** Identity-stable empty path list, so a block's owned `redactedFields` never re-snapshots. */
const EMPTY_REDACTED_FIELDS: readonly string[] = Object.freeze([]);

const TOOL_BLOCK_EXPORTPARTS =
  'header:tool-block-header, body:tool-block-body, args:tool-block-args, result:tool-block-result, error:tool-block-error';

/** A block's status from its call and (optional) paired result part. `denied` and `incomplete` are
 *  outcomes the application declared on the call itself, so no paired result overrides them. */
function resolveBlockStatus(invocation: ToolInvocation, result?: ToolResultMessagePart): ToolStatus {
  const status = isToolCallStatus(invocation.status) ? invocation.status : 'pending';
  if (status === 'denied' || status === 'incomplete') return status;
  if (status === 'error' || (result && 'error' in result)) return 'error';
  if (result && result.state === 'streaming') return 'running';
  if (result) return 'success';
  return status;
}

/** Mirrors `<lr-tool-timeline>`'s duration derivation. */
function invocationDuration(invocation: ToolInvocation): number | undefined {
  if (typeof invocation.startedAt !== 'number' || typeof invocation.endedAt !== 'number') return undefined;
  const diff = invocation.endedAt - invocation.startedAt;
  return Number.isFinite(diff) ? diff : undefined;
}

/** The invocation's display label, or `undefined` so the block/chip falls back to `name`. A
 *  non-string value (a caller bypassing the typed shape) never reaches the rendered label. */
function invocationDisplayName(invocation: ToolInvocation): string | undefined {
  return typeof invocation.displayName === 'string' ? invocation.displayName : undefined;
}

/** One render pass's tool pairing (block display only). */
interface ToolPairing {
  readonly custom: ReadonlyMap<string, unknown>;
  readonly results: ReadonlyMap<string, ToolResultMessagePart>;
  readonly folded: ReadonlySet<string>;
}

export interface LyraMessagePartsEventMap
  extends Omit<LyraMarkdownEventMap, 'lr-render-error'>,
    Omit<LyraThinkingPanelEventMap, 'lr-toggle' | 'lr-toggle-request'>,
    Omit<LyraToolCallBlockEventMap, 'lr-toggle' | 'lr-toggle-request' | 'lr-render-error'>,
    LyraToolCallChipEventMap,
    Omit<LyraToolResultViewEventMap, 'lr-render-error'>,
    LyraAttachmentChipEventMap,
    Omit<LyraCitationBadgeEventMap, 'lr-citation-activate'>,
    LyraJsonViewerEventMap,
    Omit<LyraWidgetRendererEventMap, 'lr-render-error'> {
  'lr-citation-select': CustomEvent<LyraEventDetailSnapshot<CitationSelectEventDetail>>;
  'lr-part-retry': CustomEvent<LyraEventDetailSnapshot<{ part: MessagePart }>>;
  'lr-part-resume': CustomEvent<LyraEventDetailSnapshot<{ part: MessagePart }>>;
  'lr-toggle-request': CustomEvent<ThinkingPanelToggleDetail | ToolCallBlockToggleDetail>;
  'lr-toggle': CustomEvent<ThinkingPanelToggleDetail | ToolCallBlockToggleDetail>;
  'lr-render-error': CustomEvent<
    { error: unknown } | { toolName: string; error: unknown } | ToolCallBlockRenderErrorDetail
  >;
}

/**
 * `<lr-message-parts>` — renders ordered, interleavable provider-neutral AI message parts. It
 * composes Lyra's existing Markdown, reasoning, tool, citation, attachment, widget, JSON, and
 * media primitives while keeping streaming order stable by part id.
 * Part ids are unique, nonempty occurrence identities. Empty ids are omitted; when malformed
 * input repeats an id, the first occurrence wins and later duplicates are ignored. Rendering,
 * citation ranks, retry payloads, and error announcements all consume that same projection.
 * Streaming text and reasoning parts forward that state into their nested Markdown renderer.
 * With the default `streaming-render="progressive"` they render as Markdown while they arrive;
 * `streaming-render="plain"` shows accumulated plain text, and Markdown parsing and syntax
 * highlighting wait until the same-id part completes.
 *
 * Interrupted parts retain their content and show interruption status. When their optional
 * `interruption.resumable` is true, a resume button emits `lr-part-resume` without changing the
 * part. `disabled` gates built-in retry and resume requests. Custom renderers own their controls.
 *
 * Citation ranks are derived in one linear render prepass, including for mixed streaming arrays.
 * Built-in non-text component renderers load on first use with localized loading/error fallback.
 * Custom-rendered parts do not load the corresponding built-in renderer. Audio stays native.
 * A part whose id and content did not change keeps its rendered content and state when another part
 * changes, so its events and renderers do not run again while text streams beside it.
 * Widget parts use `widgetRegistry` and the separate controlled `widgetBindingState`. Widget-v2
 * validation and its fail-closed identity and security rules still apply.
 *
 * `tool-display="block"` pairs each `tool-call` part with the first `tool-result` part carrying its
 * invocation id and renders the pair through one collapsed `<lr-tool-call-block>` at the call's
 * position; the folded result part renders nothing (it still counts toward `max-rendered-parts`).
 * Interrupted results remain separate so their interruption and resume controls stay visible.
 * The block shows the invocation's own status until the result arrives, and reads its duration from
 * the invocation's `startedAt`/`endedAt`. An invocation marked `denied` or `incomplete` keeps that
 * status whatever result part is paired with it. In either display, an invocation's `displayName`
 * (the application's translated tool label) is shown in place of its `name`. An invocation's `redactedFields` masks every built-in
 * rendering of its payload in either display: the block's details, the chip's summary, and a
 * standalone result part's result and error.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * Built-in text and reasoning Markdown parts receive `html-mode`, `without-images`, `link-target`,
 * `link-schemes` and `max-height` with `<lr-markdown>`'s own defaults. For model-authored content,
 * set `without-images` (and narrow `link-schemes`) rather than replacing parts with `renderPart`.
 *
 * Direction: built-in text and reasoning parts inherit `<lr-markdown>`'s code direction, so code
 * reads left-to-right inside a right-to-left document. This element forwards no Markdown part,
 * so that nested code direction cannot be overridden with `::part()` from outside.
 *
 * @customElement lr-message-parts
 * @attr {string | null} aria-label - Accessible name for the internal message-part group.
 * @event lr-citation-select - A citation part was activated. `detail: { citation }`.
 * @event lr-part-resume - Requests host-managed resume of an interrupted, resumable part. `detail: { part }`.
 * @event lr-part-retry - Retry was requested for a retryable error part. `detail: { part }`.
 * @event lr-toggle-request - Cancelable passthrough from a rendered reasoning panel or tool-call
 * block, before its header activation commits.
 * @event lr-toggle - Passthrough from a rendered reasoning panel or tool-call block.
 * @event lr-tool-call-chip-select - Passthrough from a rendered tool-call chip.
 * @event lr-render-error - A lazy part renderer failed to load, or passthrough from rendered Markdown,
 * tool-result, widget content, or tool-call block (`callId` included).
 * @event lr-link-activate - Passthrough from rendered Markdown.
 * @event lr-highlight-activate - Passthrough from rendered Markdown.
 * @event lr-text-select - Passthrough from rendered Markdown.
 * @event lr-anchor-result - Passthrough from rendered Markdown.
 * @event lr-preview-request - Passthrough from a rendered attachment. Not cancelable since 10.0.0.
 * @event lr-retry - Passthrough from a rendered attachment.
 * @event lr-remove - Passthrough from a rendered attachment.
 * @event lr-citation-open - Passthrough from a rendered citation's full-preview action.
 * @event lr-copy - Passthrough from rendered JSON content or a Markdown code-block header.
 * @event lr-copy-error - Passthrough from rendered JSON content or a Markdown code-block header.
 * @event lr-search-change - Passthrough from rendered JSON content.
 * @event lr-widget-action - Passthrough from a rendered declarative widget.
 * @event lr-widget-state-change - Passthrough from a rendered controlled widget.
 * @csspart window-notice - Localized count of earlier parts outside the render window, also available as `data-omitted`.
 * @csspart base - The ordered message-part list.
 * @csspart part - Every rendered part wrapper.
 * @csspart part-streaming - Additional part name on a streaming part.
 * @csspart part-interrupted - Additional part name on an interrupted part.
 * @csspart interruption - Interrupted status and optional host-provided reason.
 * @csspart resume - An interrupted part's resume request button.
 * @csspart resume-host - The element around the resume button, for its place in the row.
 * @csspart text - A text part.
 * @csspart reasoning - A reasoning part.
 * @csspart tool-call - A tool-call part.
 * @csspart tool-result - A tool-result part.
 * @csspart tool-result-error - Error copy for a failed tool-result part.
 * @csspart tool-block-header - A tool-call block's disclosure button (`tool-display="block"`).
 * @csspart tool-block-body - A tool-call block's disclosed region (`tool-display="block"`).
 * @csspart tool-block-args - A tool-call block's arguments section (`tool-display="block"`).
 * @csspart tool-block-result - A tool-call block's result section (`tool-display="block"`).
 * @csspart tool-block-error - A tool-call block's error section (`tool-display="block"`).
 * @csspart citation - A citation part.
 * @csspart attachment - An attachment part.
 * @csspart data - A data or widget part.
 * @csspart audio - An audio part.
 * @csspart audio-control - The native audio playback control.
 * @csspart audio-transcript - An audio part's transcript.
 * @csspart error - An error part.
 * @csspart retry - A retryable error part's action.
 * @csspart limit - Localized notice shown when an input limit cut `parts` or `widgetBindingState`.
 * @cssprop [--lr-message-parts-streaming-color=var(--lr-color-text-quiet)] - Text color of a streaming part wrapper.
 * @cssprop [--lr-message-parts-audio-transcript-color=var(--lr-color-text-quiet)] - Text color of an audio transcript.
 * @cssprop [--lr-message-parts-error-border-color=var(--lr-color-danger)] - Border color of an error part.
 * @cssprop [--lr-message-parts-error-bg=var(--lr-color-danger-quiet)] - Background color of an error part.
 * @cssprop [--lr-message-parts-error-color=var(--lr-color-danger)] - Text color of an error part.
 * @status stable
 * @since 7.0.0
 */
export class LyraMessageParts extends LyraElement<LyraMessagePartsEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    conversationActionWithTitle: LYRA_DEFAULT_conversationActionWithTitle,
    envListValueHidden: LYRA_DEFAULT_envListValueHidden,
    fileTypeAudio: LYRA_DEFAULT_fileTypeAudio,
    flowItemAnnouncement: LYRA_DEFAULT_flowItemAnnouncement,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    loading: LYRA_DEFAULT_loading,
    messagePartError: LYRA_DEFAULT_messagePartError,
    messagePartRetry: LYRA_DEFAULT_messagePartRetry,
    messagePartsLabel: LYRA_DEFAULT_messagePartsLabel,
    messagePartsWindowNotice: LYRA_DEFAULT_messagePartsWindowNotice,
    retry: LYRA_DEFAULT_retry,
    streamInterrupted: LYRA_DEFAULT_streamInterrupted,
    streamResume: LYRA_DEFAULT_streamResume,
    thinkingPanelLabel: LYRA_DEFAULT_thinkingPanelLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['parts', 'widgetBindingState']);

  static override styles = [LyraElement.styles, styles];
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-citation-select',
    'lr-part-retry',
    'lr-part-resume',
  ]);

  /** Ordered message content. */
  @property({ attribute: false }) parts: readonly MessagePart[] = [];

  /** Accessible group name. An empty label suppresses the fallback. Host aria-label takes precedence. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Disables built-in retry and resume requests. Custom-rendered controls remain host-owned. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Text/reasoning rendering mode. Unsupported direct or attribute values normalize and reflect
   * as `markdown`, including when the current value is already `markdown`. */
  @property({ reflect: true, attribute: 'content-mode', converter: MESSAGE_PARTS_CONTENT_MODE })
  contentMode: MessagePartsContentMode = 'markdown';

  /** How tool parts render. `chip` (the default) keeps a tool-call chip plus a separate result
   *  view; `block` pairs each call with its result in one collapsed `<lr-tool-call-block>`.
   *  Unsupported values normalize and reflect as `chip`, and the default reflects too. */
  @property({ reflect: true, attribute: 'tool-display', converter: MESSAGE_PARTS_TOOL_DISPLAY })
  toolDisplay: MessagePartsToolDisplay = 'chip';

  /** Omits reasoning parts. */
  @property({ type: Boolean, attribute: 'without-reasoning', reflect: true }) withoutReasoning = false;

  /** Optional host renderer; see `MessagePartRenderer` for the full contract. Returning `undefined`
   *  delegates to the built-in renderer -- any other return fully replaces it, including that
   *  part's own interactive wiring (retry/citation/tool-call/widget events). */
  @property({ attribute: false }) renderPart?: MessagePartRenderer;

  /** Immutable registry forwarded to every built-in widget part. Custom renderers own their registry. */
  @property({ attribute: false }) widgetRegistry: LyraWidgetTypeRegistry = DEFAULT_WIDGET_TYPE_REGISTRY;

  /** Explicit controlled binding state shared by built-in widget parts; reassign after updates. */
  @property({ attribute: false }) widgetBindingState?: unknown;

  /** Rendering mode forwarded to built-in text and reasoning Markdown parts. */
  @property({ attribute: 'streaming-render', converter: declaredDefaultConverter('progressive') }) streamingRender: MarkdownStreamingRender = 'progressive';
  /** Adds source-copy headers to built-in text and reasoning Markdown parts. Custom renderers replace this surface. */
  @property({ type: Boolean, attribute: 'code-block-header' }) codeBlockHeader = false;
  /** Raw-HTML handling forwarded to built-in text and reasoning Markdown parts (`sanitize`, the
   *  default, `escape` or `trusted`), matching `<lr-markdown>`'s own `htmlMode`. */
  @property({ attribute: 'html-mode', converter: declaredDefaultConverter('sanitize') }) htmlMode: MarkdownHtmlMode = 'sanitize';
  /** Renders every image in built-in text and reasoning Markdown parts as its alt text, so model
   *  output never makes the page load an image, and shows an image widget (`<lr-media-card>` in the
   *  widget registry) as its file name. Set it for untrusted message content. A media card type of
   *  your own keeps its source only when its `forcedProps` set `kind` to `'video'` or `'file'`.
   *  Other elements in your own `widgetRegistry` stay your responsibility. */
  @property({ type: Boolean, attribute: 'without-images' }) withoutImages = false;
  /** `target` forwarded to every link in built-in Markdown parts; `'_blank'` (the default) matches
   *  `<lr-markdown>`. `null` or the empty string opens links in the same tab. */
  @property({ attribute: 'link-target' }) linkTarget: string | null = '_blank';
  /** Narrows which link destinations in built-in Markdown parts become anchors (for example
   *  `link-schemes="https"`); a refused link renders as plain text. Unset keeps the standard allowlist. */
  @property({ attribute: 'link-schemes', converter: optionalStringConverter }) linkSchemes?: string;
  /** `<lr-markdown>`'s `fenceRenderers`, forwarded to built-in text and reasoning Markdown parts:
   *  renders fenced code blocks of the given languages, such as diagrams. Unset shows code blocks. */
  @property({ attribute: false }) fenceRenderers?: MarkdownFenceRenderers;
  /** CSS length past which each built-in Markdown part scrolls internally. Empty (the default) never caps. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';

  /** `0` (the default) renders every part -- unbounded. A positive
   *  value windows rendering to the newest N parts (host `parts` data is untouched); citation
   *  ranks are still computed against the full sequence first, so a badge's number stays stable
   *  even once an earlier citation rolls out of the rendered window. Opt in for a message that can
   *  grow an unusually large number of parts (e.g. a long agentic run with many interleaved
   *  tool-call/tool-result parts), where unbounded live DOM can visibly stall the main thread. */
  @property({ converter: blankNumberConverter(0), attribute: 'max-rendered-parts' }) maxRenderedParts = 0;

  private readonly citationRanks = new Map<string, number>();
  private readonly widgetDocuments = new Map<string, LyraWidgetDocument>();
  private readonly rendererLoads = new Map<PartRenderer, Promise<void>>();
  private readonly failedRendererLoads = new Set<PartRenderer>();

  /** Renderers whose elements the server already rendered: they stay while their module loads. */
  private readonly serverRenderers = new Set<PartRenderer>();

  private rendererReady(name: PartRenderer): boolean {
    if (typeof customElements === 'undefined' || isDefinedForRoot(this.renderRoot, tag(name))) return true;
    if (this.hydratingServerShadow && !this.hasUpdated) this.serverRenderers.add(name);
    if (!this.rendererLoads.has(name) && !this.failedRendererLoads.has(name)) {
      const loading: Promise<void> = registerForRoot(this.renderRoot, [tag(name)], PART_RENDERER_LOADERS[name])
        .then(() => {
          if (!isDefinedForRoot(this.renderRoot, tag(name))) {
            this.failedRendererLoads.add(name);
            this.serverRenderers.delete(name);
          }
          if (this.isConnected) this.requestUpdate();
        })
        .catch((error: unknown) => {
          this.failedRendererLoads.add(name);
          this.serverRenderers.delete(name);
          if (!this.isConnected) return;
          this.requestUpdate();
          this.scheduleAfterUpdate(() => {
            // A connection or a new part has started another attempt.
            if (!this.failedRendererLoads.has(name)) return;
            if (this.renderRoot.querySelector(`[data-renderer="${name}"]`)) this.emit('lr-render-error', { error });
            else this.failedRendererLoads.delete(name);
          }, `renderer-error-${name}`);
        })
        .finally(() => {
          if (this.rendererLoads.get(name) === loading) {
            this.rendererLoads.delete(name);
          }
        });
      this.rendererLoads.set(name, loading);
    }
    return this.serverRenderers.has(name);
  }

  /** Settles after every renderer registration in flight and the render it requested. */
  protected override getUpdateComplete(): Promise<boolean> {
    const base = super.getUpdateComplete();
    if (!this.isUpdatePending && this.rendererLoads.size === 0) {
      return awaitLazyChildren(this, base);
    }
    const cached = wrappedUpdateCompletes.get(base);
    if (cached) return cached;
    // The async body reads its own promise only after its first await, once the holder is filled.
    const self: { promise?: Promise<boolean> } = {};
    const wrapped: Promise<boolean> = (async () => {
      try {
        let complete = await awaitLazyChildren(this, base);
        const settled = new Set<Promise<void>>();
        for (;;) {
          const pending = [...this.rendererLoads.values()].filter((load) => !settled.has(load));
          if (pending.length === 0) return complete;
          await Promise.all(pending);
          for (const load of pending) settled.add(load);
          complete = await awaitLazyChildren(this, super.getUpdateComplete());
        }
      } finally {
        if (wrappedUpdateCompletes.get(base) === self.promise) {
          wrappedUpdateCompletes.delete(base);
        }
      }
    })();
    self.promise = wrapped;
    wrappedUpdateCompletes.set(base, wrapped);
    return wrapped;
  }

  private rendererFallback(name: PartRenderer): TemplateResult {
    return html`<span data-renderer=${name} aria-busy=${this.failedRendererLoads.has(name) ? 'false' : 'true'}
      >${this.failedRendererLoads.has(name) ? this.localize('messagePartError') : this.localize('loading')}</span>`;
  }

  private widgetDocument(part: MessagePart & { widget: unknown }): LyraWidgetDocument {
    const cached = this.widgetDocuments.get(part.id);
    if (cached && sameSnapshot(cached.root, part.widget)) return cached;
    const document: LyraWidgetDocument = Object.freeze({ version: '2', root: part.widget as LyraWidgetNode });
    this.widgetDocuments.set(part.id, document);
    return document;
  }

  private knownErrorIds = new Set<string>();
  /** First tool-call's projected `redactedFields` per invocation id; only non-empty entries. */
  private redactionByInvocation = new Map<string, readonly unknown[]>();
  private redactionMemo = new WeakMap<MessagePart, RedactedToolDetail>();
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['assertive'] });
  private suppressNextErrorAnnouncement = true;

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      // A reconnect snapshots the current parts as history. This covers a parts write queued while
      // detached and prevents DOM reparenting from turning old errors into fresh alerts.
      this.suppressNextErrorAnnouncement = true;
      // A reconnected message retries any renderer whose registration failed.
      for (const name of this.failedRendererLoads) this.rendererLoads.delete(name);
      this.failedRendererLoads.clear();
      this.requestUpdate();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.widgetDocuments.clear();
    this.suppressNextErrorAnnouncement = true;
  }

  /** The last projection by part id. An unchanged part keeps its object from there, so its renderer
   *  and the memos keyed by part do not start over while another part streams. */
  private projectedParts = new Map<string, MessagePart>();

  private readonly projectParts = createInputMemo((parts: readonly MessagePart[]) => {
    if (!Array.isArray(parts)) {
      this.projectedParts = new Map();
      return [];
    }
    const seen = new Set<string>();
    const projected = parts.filter((part) => {
      const id = part?.id;
      if (!isNonBlankIdentity(id) || seen.has(id)) return false;
      if (part.type === 'tool-call' && !isRecord(part.invocation)) return false;
      if (part.type === 'citation' && !isRecord(part.citation)) return false;
      if (part.type === 'attachment' && !isRecord(part.document)) return false;
      seen.add(id);
      return true;
    }).map((part) => reuseSnapshot(this.projectedParts.get(part.id), part));
    this.projectedParts = new Map(projected.map((part) => [part.id, part]));
    return projected;
  });

  private get effectiveParts(): readonly MessagePart[] {
    return this.projectParts(this.parts);
  }

  private readonly windowParts = createInputMemo(newestCollectionWindow<MessagePart>);

  private get renderWindow() {
    return this.windowParts(this.effectiveParts, finiteCount(this.maxRenderedParts, 0));
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    const knownParts = this.projectedParts;
    if ((changed.has('parts') || changed.has('maxRenderedParts')) && this.widgetDocuments.size) {
      const widgetIds = new Set(this.renderWindow.items.filter(part => part.type === 'data' && part.widget).map(part => part.id));
      for (const id of this.widgetDocuments.keys()) {
        if (!widgetIds.has(id)) this.widgetDocuments.delete(id);
      }
    }
    // The `parts` initializer marks it changed for the first update too.
    if (!changed.has('parts')) return;
    // A new part retries a renderer that did not load; a streamed token of a known part does not.
    if (this.failedRendererLoads.size && this.effectiveParts.some(({ id }) => !knownParts.has(id))) this.failedRendererLoads.clear();
    this.citationRanks.clear();
    for (const part of this.effectiveParts) {
      if (part.type === 'citation') this.citationRanks.set(part.id, this.citationRanks.size + 1);
    }
    this.redactionByInvocation = this.projectRedactions();
    const current = this.effectiveParts.filter((part) => part.type === 'error');
    // The `hasUpdated` half of this guard is a deliberate mount exclusion, not an oversight, and
    // deliberately carries no `announce` opt-in the way `<lr-callout>`/`<lr-empty>`/`<lr-table>` do:
    // the parts present at mount are one turn of an already-written transcript, replayed in
    // document order alongside every sibling turn, so speaking their errors would assertively
    // interrupt a user who is reading backwards through history. `<lr-transcript-feed>` and
    // `<lr-chat-viewport>` baseline their mount content for the same reason.
    if (this.hasUpdated && !this.suppressNextErrorAnnouncement) {
      for (const part of current) {
        if (!this.knownErrorIds.has(part.id)) {
          this.announcements.announceAssertive(normalizeLabel(part.message) ?? this.localize('messagePartError'));
        }
      }
    }
    this.knownErrorIds = new Set(current.map((part) => part.id));
  }

  /** Pure data (no DOM), so it is safe on the server. Scans every part, not the rendered window,
   *  so a windowed-out call still masks its standalone result. */
  private projectRedactions(): Map<string, readonly unknown[]> {
    const map = new Map<string, readonly unknown[]>();
    const seen = new Set<string>();
    for (const part of this.effectiveParts) {
      if (part.type !== 'tool-call') continue;
      const id = part.invocation.id;
      if (typeof id !== 'string' || seen.has(id)) continue;
      seen.add(id);
      const paths = projectedRedactionFields(part.invocation.redactedFields) ?? TOO_MANY_REDACTION_PATHS;
      // An equal list keeps its identity, so payloads already masked with it are not masked again.
      if (paths.length > 0) map.set(id, reuseSnapshot(this.redactionByInvocation.get(id), paths));
    }
    return map;
  }

  /** The masked payloads for `part` under its invocation's paths, or `undefined` when nothing is
   *  masked -- then every binding keeps the original reference. */
  private redacted(
    part: MessagePart,
    invocationId: unknown,
    source: { args: unknown; result: unknown; error: unknown },
  ): RedactedToolDetail | undefined {
    if (typeof invocationId !== 'string') return undefined;
    const paths = this.redactionByInvocation.get(invocationId);
    if (!paths) return undefined;
    const detail = redactToolDetail(source, paths, this.localize('envListValueHidden'), this.redactionMemo.get(part));
    this.redactionMemo.set(part, detail);
    return detail;
  }

  private get windowNotice(): string {
    const { omitted } = this.renderWindow;
    return omitted ? this.localize('messagePartsWindowNotice', undefined, { count: getNumberFormat(this.effectiveLocale).format(omitted) }) : '';
  }

  protected override updated(_changed: PropertyValues<this>): void {
    super.updated(_changed);
    if (this.contentMode === 'markdown') {
      if (this.markdownUnavailable) {
        const markdown = this.renderRoot.querySelector(tag('markdown'));
        if (markdown) this.markdownUpgrade.observeElement(markdown);
      }
      ensureLazyChildren(this, 'message-parts');
    }
    this.announcements.transition('render-window', this.windowNotice ? 'window' : 'none', this.windowNotice, 'polite', true);
    this.suppressNextErrorAnnouncement = false;
  }

  private selectCitation(event: Event, part: CitationMessagePart): void {
    event.stopPropagation();
    this.emit('lr-citation-select', { citation: part.citation });
  }

  private partNames(part: MessagePart): string {
    const parts = ['part'];
    switch (part.type) {
      case 'text':
        parts.push('text');
        break;
      case 'reasoning':
        parts.push('reasoning');
        break;
      case 'tool-call':
        parts.push('tool-call');
        break;
      case 'tool-result':
        parts.push('tool-result');
        break;
      case 'citation':
        parts.push('citation');
        break;
      case 'attachment':
        parts.push('attachment');
        break;
      case 'data':
        parts.push('data');
        break;
      case 'audio':
        parts.push('audio');
        break;
      case 'error':
        parts.push('error');
        break;
    }
    if (part.state === 'streaming') parts.push('part-streaming');
    if (part.state === 'interrupted') parts.push('part-interrupted');
    return parts.join(' ');
  }

  private renderToolBlock(part: ToolCallMessagePart, paired?: ToolResultMessagePart): TemplateResult {
    if (!this.rendererReady('tool-call-block')) return this.rendererFallback('tool-call-block');
    const invocation = part.invocation;
    const result = paired ? paired.result : invocation.result;
    const error = paired && 'error' in paired ? paired.error : invocation.error;
    // The invocation-level paths (from its first tool-call part), not this part's own list: a later
    // call part for the same invocation must not render a payload the first one promised to mask,
    // exactly as the chip display and standalone results already resolve it.
    const redactedFields =
      (this.redactionByInvocation.get(invocation.id) as readonly string[] | undefined) ?? EMPTY_REDACTED_FIELDS;
    // Property bindings only (plus the `status` attribute): an attribute named `callId` would not
    // reach the `call-id` attribute. `expanded` is never bound, so the block keeps its own state.
    return html`<lr-tool-call-block
      .name=${invocation.name}
      .displayName=${invocationDisplayName(invocation)}
      .callId=${invocation.id}
      .args=${invocation.args}
      status=${resolveBlockStatus(invocation, paired)}
      .result=${result}
      .errorText=${error}
      .durationMs=${invocationDuration(invocation)}
      .redactedFields=${redactedFields}
      .strings=${this.strings}
      exportparts=${TOOL_BLOCK_EXPORTPARTS}
    ></lr-tool-call-block>`;
  }

  /** Block display only: which results fold into which calls. First call per non-blank id, first
   *  result per call, and nothing custom-rendered on either side. */
  private pairTools(parts: readonly MessagePart[], custom: ReadonlyMap<string, unknown>): ToolPairing {
    const calls = new Map<string, string>();
    for (const part of parts) {
      if (part.type !== 'tool-call' || custom.has(part.id)) continue;
      const id = part.invocation.id;
      if (isNonBlankIdentity(id) && !calls.has(id)) calls.set(id, part.id);
    }
    const results = new Map<string, ToolResultMessagePart>();
    const folded = new Set<string>();
    for (const part of parts) {
      if (part.type !== 'tool-result' || part.state === 'interrupted' || custom.has(part.id)) continue;
      const id = part.invocationId;
      if (!isNonBlankIdentity(id)) continue;
      const callPartId = calls.get(id);
      if (callPartId === undefined || results.has(callPartId)) continue;
      results.set(callPartId, part);
      folded.add(part.id);
    }
    return { custom, results, folded };
  }

  private renderPartMarkdown(part: Extract<MessagePart, { type: 'text' | 'reasoning' }>): TemplateResult {
    if (this.hydratingRender) this.markdownFromServer = true;
    return html`<lr-markdown .content=${part.text} .streaming=${part.state === 'streaming'}
      .streamingRender=${this.streamingRender}
      .codeBlockHeader=${this.codeBlockHeader}
      .htmlMode=${this.htmlMode}
      .withoutImages=${this.withoutImages}
      .linkTarget=${this.linkTarget}
      .linkSchemes=${this.linkSchemes}
      .fenceRenderers=${this.fenceRenderers}
      .maxHeight=${this.maxHeight}
      .strings=${this.strings}
      @lr-error=${this.stopGenericError}></lr-markdown>${this.markdownUnavailable
        ? html`<span class="source">${isolateText(part.text)}</span>` : nothing}`;
  }

  /** Server markup already holds the rendered Markdown of its parts. */
  private markdownFromServer = false;
  private readonly markdownUpgrade = new CustomElementUpgradeObserver(() => this.requestUpdate());
  /** Whether the Markdown element has no definition (yet), so it would show nothing. */
  private get markdownUnavailable(): boolean {
    return !isServer && !this.markdownFromServer && !isDefinedForRoot(this.renderRoot, tag('markdown'));
  }

  /** `fenceRenderers` content can hold a component whose generic `lr-error` is not this one's event. */
  private stopGenericError(event: Event): void {
    event.stopPropagation();
  }

  private renderBuiltin(part: MessagePart, index: number, citationRank: number, pairing?: ToolPairing): unknown {
    switch (part.type) {
      case 'text':
        return this.contentMode === 'markdown'
          ? this.renderPartMarkdown(part)
          : isolateText(part.text);
      case 'reasoning':
        if (!this.rendererReady('thinking-panel')) return this.rendererFallback('thinking-panel');
        return html`<lr-thinking-panel
          .label=${this.localize('thinkingPanelLabel')}
          .mode=${part.state === 'streaming' ? 'live' : 'post-hoc'}
          ?expanded=${part.collapsed === false}
          .strings=${this.strings}
          >${this.contentMode === 'markdown'
            ? this.renderPartMarkdown(part)
            : isolateText(part.text)}</lr-thinking-panel
        >`;
      case 'tool-call': {
        if (this.toolDisplay === 'block') return this.renderToolBlock(part, pairing?.results.get(part.id));
        if (!this.rendererReady('tool-call-chip')) return this.rendererFallback('tool-call-chip');
        const masked = this.redacted(part, part.invocation.id, {
          args: undefined,
          result: undefined,
          error: part.invocation.error,
        });
        const summary = masked ? masked.error : part.invocation.error;
        return html`<lr-tool-call-chip
          .callId=${part.invocation.id}
          .name=${part.invocation.name}
          .displayName=${invocationDisplayName(part.invocation)}
          .status=${part.invocation.status}
          .summary=${typeof summary === 'string' ? summary : ''}
          .strings=${this.strings}
        ></lr-tool-call-chip>`;
      }
      case 'tool-result': {
        if (!this.rendererReady('tool-result-view')) return this.rendererFallback('tool-result-view');
        const hasError = 'error' in part;
        const masked = this.redacted(part, part.invocationId, {
          args: undefined,
          result: part.result,
          error: hasError ? part.error : undefined,
        });
        const result = masked ? masked.result : part.result;
        if (hasError) {
          return html`<div part="tool-result-error">
            <span>${masked ? masked.error : part.error}</span>
            ${part.result !== undefined
              ? html`<lr-tool-result-view
                  .toolName=${part.name ?? ''}
                  .result=${result}
                  .strings=${this.strings}
                ></lr-tool-result-view>`
              : nothing}
          </div>`;
        }
        return html`<lr-tool-result-view
          .toolName=${part.name ?? ''}
          .result=${result}
          .strings=${this.strings}
        ></lr-tool-result-view>`;
      }
      case 'citation':
        if (!this.rendererReady('citation-badge')) return this.rendererFallback('citation-badge');
        return html`<lr-citation-badge
          .index=${citationRank}
          .sourceId=${part.citation.sourceId ?? ''}
          .label=${part.citation.label ?? ''}
          .strings=${this.strings}
          @lr-citation-activate=${(event: Event) => this.selectCitation(event, part)}
          >${part.citation.quote ?? nothing}</lr-citation-badge
        >`;
      case 'attachment':
        if (!this.rendererReady('attachment-chip')) return this.rendererFallback('attachment-chip');
        return html`<lr-attachment-chip
          .attachmentId=${part.document.id}
          .name=${part.document.name}
          .mimeType=${part.document.mimeType ?? ''}
          .previewSrc=${part.document.uri ?? ''}
          .withoutPreview=${!part.document.uri}
          .strings=${this.strings}
          without-remove-button
          status="success"
          size="s"
        ></lr-attachment-chip>`;
      case 'data': {
        if (part.widget && typeof part.widget === 'object') {
          if (!this.rendererReady('widget-renderer')) return this.rendererFallback('widget-renderer');
          return html`<lr-widget-renderer .document=${this.widgetDocument(part as MessagePart & { widget: unknown })}
            .registry=${this.withoutImages ? widgetRegistryWithoutImages(this.widgetRegistry) : this.widgetRegistry} .bindingState=${this.widgetBindingState} .strings=${this.strings}></lr-widget-renderer>`;
        }
        if (!this.rendererReady('json-viewer')) return this.rendererFallback('json-viewer');
        return html`<lr-json-viewer .data=${part.data} .strings=${this.strings}></lr-json-viewer>`;
      }
      case 'audio': {
        const src = safeMediaSrcFor(this, part.src);
        const transcriptId = `audio-transcript-${index}`;
        return html`${src
          ? html`<audio part="audio-control" controls src=${src} aria-label=${this.localize('fileTypeAudio')}
              aria-describedby=${part.transcript ? transcriptId : nothing}></audio>`
          : nothing}${part.transcript ? html`<p part="audio-transcript" id=${transcriptId}>${part.transcript}</p>` : nothing}`;
      }
      case 'error': {
        const message = this.errorMessage(part);
        if (part.retryable && !this.rendererReady('button')) return html`<span>${message}</span> ${this.rendererFallback('button')}`;
        return html`<span>${message}</span> ${part.retryable
            ? html`<lr-button
                part="retry"
                size="s"
                variant="neutral"
                aria-label=${this.actionNames.get(`retry ${part.id}`) ?? nothing}
                .strings=${this.strings}
                ?disabled=${this.disabled}
                @click=${() => this.requestRetry(part)}
                >${this.localize('retry')}</lr-button
              >`
            : nothing}`;
      }
    }
  }

  private errorMessage(part: Extract<MessagePart, { type: 'error' }>): string {
    return normalizeLabel(part.message) ?? this.localize('messagePartError');
  }

  /** Accessible names of the built-in retry and resume buttons, by action and part id. A resume
   *  button without an entry is named by its own text. */
  private actionNames: ReadonlyMap<string, string> = new Map();

  /** Names each button after its action and message; equal names also get their position among
   *  the buttons that share them. */
  private describeBuiltInParts(
    parts: readonly MessagePart[],
    custom: ReadonlyMap<string, unknown>,
    pairing?: ToolPairing,
  ): { names: ReadonlyMap<string, string>; hasWidget: boolean } {
    let hasWidget = false;
    const names = new Map<string, string>();
    const sharing = new Map<string, string[]>();
    const add = (key: string, action: string, title: string | undefined): void => {
      const name = title === undefined
        ? action
        : this.localize('conversationActionWithTitle', undefined, { action, title });
      if (title !== undefined) names.set(key, name);
      // Accessible names ignore repeated white space, so names that differ only in it are equal.
      const spoken = name.replace(/\s+/g, ' ');
      const keys = sharing.get(spoken);
      if (keys) keys.push(key);
      else sharing.set(spoken, [key]);
    };
    for (const part of parts) {
      if (custom.has(part.id) || pairing?.folded.has(part.id)) continue;
      if (part.type === 'reasoning' && this.withoutReasoning) continue;
      if (part.type === 'data' && part.widget && typeof part.widget === 'object') hasWidget = true;
      if (part.type === 'error' && part.retryable)
        add(`retry ${part.id}`, this.localize('messagePartRetry'), this.errorMessage(part));
      if (part.state === 'interrupted' && part.interruption?.resumable === true)
        add(`resume ${part.id}`, this.localize('streamResume'), normalizeLabel(part.interruption.reason));
    }
    const number = getNumberFormat(this.effectiveLocale);
    for (const [item, keys] of sharing) {
      if (keys.length < 2) continue;
      keys.forEach((key, index) => names.set(key, this.localize('flowItemAnnouncement', undefined, {
        item, index: number.format(index + 1), total: number.format(keys.length),
      })));
    }
    return { names, hasWidget };
  }

  private requestRetry(part: MessagePart): void {
    const current = this.renderWindow.items.find(candidate => candidate.id === part.id);
    if (this.disabled || current !== part) return;
    this.emit('lr-part-retry', { part });
  }

  private resumeDispatching = false;
  private requestResume(part: MessagePart): void {
    const current = this.renderWindow.items.find(candidate => candidate.id === part.id);
    if (this.resumeDispatching || this.disabled || current !== part || part.state !== 'interrupted' || part.interruption?.resumable !== true) return;
    this.resumeDispatching = true;
    try {
      this.emit('lr-part-resume', { part });
    } finally {
      this.resumeDispatching = false;
    }
  }

  private renderInterruption(part: MessagePart): TemplateResult | typeof nothing {
    if (part.state !== 'interrupted') return nothing;
    let resume: TemplateResult | typeof nothing = nothing;
    const reason = normalizeLabel(part.interruption?.reason);
    if (part.interruption?.resumable === true) {
      resume = this.rendererReady('button')
        ? html`<lr-button class="resume" part="resume-host" exportparts="base:resume" size="s" variant="neutral" type="button"
            wrap aria-label=${this.actionNames.get(`resume ${part.id}`) ?? nothing}
            .strings=${this.strings}
            ?disabled=${this.disabled} @click=${() => this.requestResume(part)}>${this.localize('streamResume')}</lr-button>`
        : this.rendererFallback('button');
    }
    return html`<div part="interruption"><span>${this.localize('streamInterrupted')}</span>${reason
      ? html`<span>${reason}</span>` : nothing}${resume}</div>`;
  }

  private renderOne(
    part: MessagePart,
    index: number,
    citationRank: number,
    custom: ReadonlyMap<string, unknown>,
    pairing?: ToolPairing,
  ): TemplateResult | typeof nothing {
    if (part.type === 'reasoning' && this.withoutReasoning) return nothing;
    if (pairing?.folded.has(part.id)) return nothing;
    return html`<div part=${this.partNames(part)} data-type=${part.type} data-state=${part.state ?? 'complete'}
      >${custom.has(part.id) ? custom.get(part.id) : html`${this.renderBuiltin(part, index, citationRank, pairing)}${this.renderInterruption(part)}`}</div>`;
  }

  override render(): TemplateResult {
    const authoredLabel = hostAriaLabel(this) ?? this.label;
    const label = authoredLabel === '' ? '' : normalizeLabel(authoredLabel) ?? this.localize('messagePartsLabel');
    const { items: parts, omitted } = this.renderWindow;
    // One `renderPart` call per rendered part, in order, before anything renders: block display
    // needs to know which parts are custom before it can pair calls with results.
    const custom = new Map<string, unknown>();
    if (this.renderPart) {
      parts.forEach((part, index) => {
        if (part.type === 'reasoning' && this.withoutReasoning) return;
        let rendered: unknown;
        try {
          rendered = this.renderPart?.(part, index);
        } catch {
          rendered = undefined;
        }
        if (rendered !== undefined) custom.set(part.id, rendered);
      });
    }
    const pairing = this.toolDisplay === 'block' ? this.pairTools(parts, custom) : undefined;
    const { names, hasWidget } = this.describeBuiltInParts(parts, custom, pairing);
    this.actionNames = names;
    return html`<div part="base" role="group" aria-label=${label}>
      ${omitted ? html`<p part="window-notice" data-omitted=${omitted}>${this.windowNotice}</p>` : nothing}
      ${repeat(
        parts,
        (part) => part.id,
        (part, index) => this.renderOne(part, index, this.citationRanks.get(part.id) ?? 0, custom, pairing)
      )}
      ${renderInputLimit(this, hasWidget ? ['parts', 'widgetBindingState'] : 'parts', () => this.localize('messagePartsLabel'))}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-message-parts': LyraMessageParts;
  }
}
