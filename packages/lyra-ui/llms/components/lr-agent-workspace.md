<!-- GENERATED from llms/conversation/lr-agent-workspace.md -->

# `lr-agent-workspace`

- **Import** `import '@aceshooting/lyra-ui/components/lr-agent-workspace.js';` (stable alias, registers tag)
- **Class** `LyraAgentWorkspace`, unregistered from `@aceshooting/lyra-ui/components/conversation/agent-workspace/agent-workspace.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `composerMaxLength` since `unreleased`; use property `composerMaxlength`; removal not before `41.0.0` — Form controls spell this property in lower case, as their attribute does.
- **Deprecated property** `composerMinLength` since `unreleased`; use property `composerMinlength`; removal not before `41.0.0` — Form controls spell this property in lower case, as their attribute does.
- **Deprecated property** `composerReadOnly` since `unreleased`; use property `composerReadonly`; removal not before `41.0.0` — Form controls spell this property in lower case, as their attribute does.
- **Optional peers** `dompurify`, `marked`; `katex`, `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 18 parts, 4 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-agent-workspace`

Whitespace-only name overrides use the same fallback as an omitted name.

The built-in composer accepts `composerDisabled: boolean = false` (attribute `composer-disabled`). Generic control-state events of the built-in children (native `input`, `change`, `focus` and `blur`, `lr-change`, `lr-invalid`, disclosure `lr-toggle`/`lr-toggle-request`, `lr-show`/`lr-hide`) stop at the workspace boundary. Child intents such as `lr-load-more`, `lr-chunk-open`, `lr-claim-select`, `lr-citation-open`, `lr-citation-activate`, `lr-tool-activate`, `lr-tool-render-error`, clipboard and export events still bubble out of the host. Events from slotted content keep their normal propagation.

`headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`) sets the title level. Details headings use the next level up to six. Use `none` to omit heading semantics, or `label=""` to omit the visible title. Host `aria-labelledby` and `aria-describedby` name and describe the workspace region.

`--lr-agent-workspace-bg`, `--lr-agent-workspace-border-color`, `--lr-agent-workspace-radius` and `--lr-agent-workspace-padding` style the workspace frame.

Responsive, fully controlled shell for an AI conversation and its supporting run, tool, retrieval,
grounding, and context state: transcript + composer in the main pane, and a details pane composing
`lr-agent-run`, `lr-tool-timeline`, `lr-retrieval-results`, `lr-grounding-summary`, and
`lr-context-inspector`. Performs no network requests, model calls, retrieval, or persistence —
assign new data to the properties as the host receives updates.

`components/conversation/agent-workspace/agent-workspace-register.js` registers the conversation
shell and its ordinary message/composer children. Import the run, timeline, retrieval-results,
grounding-summary and context-inspector entries too when those panels can receive data. The default
entry registers each panel the first time the workspace has data for it.

For a text transcript with a bounded bundle, import this alternative once in the application:

```ts
import '@aceshooting/lyra-ui/components/lr-agent-workspace-core.js';
```

(Also available at
`components/conversation/agent-workspace/agent-workspace-core-register.js`.)

It registers the same `lr-agent-workspace` tag, with the same message identities, 500-message
window, slots, composer and lazy details panels. The built-in transcript renders each ordered text
part through `lr-markdown-core` and falls back to `message.text` when a message has no text parts.
Structured controls and reasoning parts require the standard entry or a slotted transcript.
Choose one workspace registration per custom element registry. The core entry omits the full
Markdown highlighter and rich message-parts renderer.

This is the single component that binds the most of the provider-neutral vocabulary exported from
`@aceshooting/lyra-ui/ai` at once; a host that already holds `ChatMessage[]`,
`AgentRun`, `RetrievalChunk[]`, `Citation[]`, and `GroundingAssessment` can wire this up with no
adapters.

**Properties (transcript):**

- `messages: ChatMessage[] = []` (attribute: false) — **`ChatMessage` from
  `@aceshooting/lyra-ui/ai`**: `{ id: string; role: ChatMessageRole; status?: ChatMessageStatus;
timestamp?: Date | string; text?: string; attachments?: DocumentRef[]; parts?: MessagePart[];
metadata?: Record<string, unknown> }`. Each entry renders as an `lr-chat-message` whose
  `role`/`status`/`timestamp` come straight across. A nonempty `parts` array renders in order through
  `lr-message-parts` and takes precedence over the legacy `text` shortcut; otherwise `text` renders
  as sanitized Markdown through `lr-markdown`. Replace the whole region with the `messages` slot for
  richer bodies. A message whose content did not change is not rendered again when a new array
  changes another one. Within the admitted input tail, empty ids and later duplicates are omitted
  first-wins before the latest 500 valid identities are chosen. Host owns ordering, updates, and
  persistence
- `follow: boolean = true` (reflected) — forwarded to the internal `lr-chat-viewport`
- `unreadStartIndex: number | null = null` (attribute `unread-start-index`) — an index in the
  original assigned message array, translated into the retained rendered message window while
  preserving positions occupied by invalid or duplicate records

- `withoutImages: boolean = true` (attribute `without-images`) — built-in messages show every image as
  its alternative text, so text written by a model cannot make the page request an address of its
  choice, for example one that carries conversation data. It is the property of `lr-message-parts`
  and `lr-markdown` with the same name, which is off by default there, and covers `text`, Markdown
  and reasoning parts, raw HTML and image widgets. Load images only for messages you trust:
  `<lr-agent-workspace without-images="false"></lr-agent-workspace>` or
  `workspace.withoutImages = false`. The `messages` slot is not affected.

**Properties (details pane):**

- `run: AgentRun | null = null` (attribute: false) — **`AgentRun` from `@aceshooting/lyra-ui/ai`**:
  `{ id: string; status: AgentStatus; startedAt?: number; endedAt?: number; model?: string;
costEstimate?: number; steps: AgentStep[] }` (epoch-ms timestamps). `null` omits the run section
- `metrics: AgentRunMetric[] = []` (attribute: false) — `lr-agent-run`'s own
  `AgentRunMetric { id: string; label: string; value: string | number | bigint; format?: Intl.NumberFormatOptions; variant?: BadgeVariant }`.
  Numeric values use the effective locale.
- `runWithoutCancel: boolean = false` (attribute `run-without-cancel`) hides the run panel's Cancel action.
- `runWithoutRetry: boolean = false` (attribute `run-without-retry`) hides its Retry action.
- `tools: ToolTimelineEntry[] = []` (attribute: false) — `lr-tool-timeline`'s
  `ToolTimelineEntry extends ToolInvocation` (i.e. `{ id, name, args, status, result?, error? }` from
  `@aceshooting/lyra-ui/ai`) plus `{ startedAt?: number; endedAt?: number; retryCount?: number;
redactedFields?: string[]; needsApproval?: boolean; approved?: boolean }`
- `retrievalChunks: RetrievalChunk[] = []` (attribute: false) — **`RetrievalChunk` from
  `@aceshooting/lyra-ui/ai`**: `{ id, text, score, source: DocumentRef, metadata? }`, forwarded to
  `lr-retrieval-results`
- `selectedRetrievalChunkIds: string[] = []` (attribute: false) — controlled selection forwarded to
  `lr-retrieval-results.selectedChunkIds`
- `retrievalLoading: boolean = false` (attribute `retrieval-loading`), `retrievalHasMore: boolean =
false` (attribute `retrieval-has-more`), `retrievalErrorText: string = ''` (attribute
  `retrieval-error-text`, caller-supplied text) — all forwarded to `lr-retrieval-results`
- `groundingAssessment: GroundingAssessment | null = null` (attribute: false) — **`GroundingAssessment`
  from `@aceshooting/lyra-ui/ai`**: `{ supportedClaims, unsupportedClaims, coverage, confidence?,
warnings? }`
- `citations: Citation[] = []` (attribute: false) — **`Citation` from `@aceshooting/lyra-ui/ai`**,
  shown alongside the grounding summary
- `contextSegments: ContextInspectorSegment[] = []` (attribute: false) — `lr-context-inspector`'s
  `{ id: string; label: string; text: string; tokens: number; tone?: ContextMeterTone; citation?:
Citation; truncated?: boolean; omittedTokens?: number; redactions?: ContextInspectorRedaction[] }`
- `contextTotal: number = 0` (attribute `context-total`) — the overall context-window token budget
- `withoutDetails: boolean = false` (attribute `without-details`, reflected) — turns off the
  built-in details pane even when data is present.

**Properties (composer / chrome):**

- `withoutComposer: boolean = false` (attribute `without-composer`, reflected) — turns off the
  built-in plain-frame composer that renders when no `composer` slot is supplied. Its workspace-owned
  dock supplies the border and padding; a supplied `composer` slot keeps its own frame.
- `composerValue: string = ''` (attribute `composer-value`) — controlled composer value
- `composerStatus: ChatComposerStatus = 'idle'` (attribute `composer-status`) — `'idle' | 'sending' |
'streaming'`, `lr-chat-composer`'s own union; invalid values read as `idle` without rewriting the
  host attribute
- `composerPlaceholder?: string` (attribute `composer-placeholder`)
- `composerMinRows: number = 1` (attribute `composer-min-rows`), `composerMaxRows: number = 8`
  (attribute `composer-max-rows`)
- `composerSubmitDisabled: boolean = false` (`composer-submit-disabled`) gates Send while leaving
  editing and the busy Stop action available; `composerWithoutStop: boolean = false`
  (`composer-without-stop`) shows a disabled Send action instead of Stop while busy; and
  `composerWithoutEnterSubmit: boolean = false` (`composer-without-enter-submit`) makes plain Enter
  insert a newline.
- `composerReadonly: boolean = false` (`composer-readonly`), `composerMinlength?: number`
  (`composer-minlength`) and `composerMaxlength?: number` (`composer-maxlength`) forward the native
  textarea's editing constraints. The property spellings `composerReadOnly`, `composerMinLength` and
  `composerMaxLength` are deprecated aliases.
- `composerSpellcheck: boolean = true` (`composer-spellcheck`; the attribute value `false` turns it off in any letter case),
  `composerAutocapitalize: string = ''` (`composer-autocapitalize`),
  `composerAutocorrect: boolean = true` (`composer-autocorrect`, accepts `off`/`false` writes),
  `composerWrap: 'hard' | 'soft' | 'off' = 'soft'` (`composer-wrap`),
  `composerAutocomplete: string = ''` (`composer-autocomplete`),
  `composerInputMode: string = ''` (`composer-inputmode`) and
  `composerEnterKeyHint: string = ''` (`composer-enterkeyhint`) forward native editing hints to the
  built-in composer. A slotted composer remains independently configured.
- `label?: string` — accessible name and visible heading; omission uses the localized default and an explicit empty string suppresses it
- `accessibleLabel: string | null = null` (attribute `aria-label`) — host-level accessible-name
  override for the internal `role="region"` root

**Events:**

- `lr-input` (`detail: { value: string }`) / `lr-submit` (`detail: { value: string }`) / `lr-stop`
  (`detail: null`) — forwarded from the built-in composer. `lr-input` events emitted by controls
  slotted into `header-actions` are contained at the `header-actions` wrapper so they do not collide
  with a host's composer `lr-input` listener (listeners attached directly to the slotted control
  still observe them).
- `lr-message-retry` (`detail: { messageId: string }`) — a data-driven message's retry action.
- `lr-follow-change` (`detail: { following: boolean }`) — forwarded from the transcript viewport.
- `lr-retrieval-select` (`detail: RetrievalResultsSelectDetail` = `{ chunkIds: string[]; chunks:
RetrievalChunk[] }`) — forwarded from the built-in retrieval results.
- `lr-citation-select` (`detail: CitationSelectEventDetail` = `{ citation: Citation }`, from
  `@aceshooting/lyra-ui/ai`) — forwarded from the built-in grounding summary.
- `lr-approval-decision-request` (`detail: ToolTimelineApprovalDetail` = `ToolApprovalEventDetail &
{ waitUntil?: ApprovalWaitUntil; args?: unknown; sourceKey?: string }`) — forwarded
  from the built-in tool timeline; `args` is present only on approval and may differ from what the
  entry originally proposed (the dialog's inline edit step). Call `preventDefault()` synchronously
  to hold the built-in dialog while persisting the decision.
- `lr-run-cancel` (`detail: { runId: string; reason?: string }`) / `lr-run-retry` (`detail: RetryEventDetail` =
  `{ attempt: number; messageId?: string }`, from `@aceshooting/lyra-ui/ai`) — forwarded from the
  built-in agent run. The distinct retry name prevents a rendered message or attachment retry from
  being mistaken for a whole-run retry.
- `lr-render-error` (`detail: { error: unknown }`) — forwarded from composed message renderers
  (including `fenceRenderers` failures on `message.text` and `message.parts`).

The original `lr-link-activate` event from built-in Markdown bubbles through the workspace with
`detail: { href: string }`.

**Methods:** `finalizePendingApproval(): void` closes a vetoed approval in the built-in tool timeline
after persistence succeeds; `revertPendingApproval(): void` releases its pending state after a failed
save while retaining the open dialog and edited arguments for retry. Both forward to the built-in
timeline only and are no-ops when no timeline or pending decision exists, including when `details`
is replaced by a custom slot or `withoutDetails` is set. The host still owns `tools` updates.
These methods settle whichever approval is currently pending; an async host must discard stale
completions when it replaces the run or tools before persistence returns.

```ts
workspace.addEventListener('lr-approval-decision-request', async (event) => {
  event.preventDefault();
  try {
    await persistDecision(event.detail);
    workspace.tools = applyDecision(workspace.tools, event.detail);
    workspace.finalizePendingApproval();
  } catch {
    workspace.revertPendingApproval();
  }
});
```

**Slots:** `messages` (replaces the data-driven transcript message list; assign ordinary messages
directly, or exactly one `lr-virtual-list` when the slot itself owns virtualization), `details` (replaces the
built-in run/tool/retrieval/grounding/context details pane while keeping the responsive shell),
`composer` (replaces the built-in plain-frame `lr-chat-composer`; supplied content keeps its own
frame), `header-actions` (model selection, settings, export controls).
Supplying `messages` or `details` suppresses evaluation and mounting of that region's built-in
fallback; removing the slot content restores it. Messages and tool calls retain a bounded newest
tail, while retrieval, context, and citation inputs retain a bounded prefix. Localized
`input-limit` notes disclose the original collection count when admission drops entries, and when the
built-in transcript, which renders the newest 500 messages, leaves earlier ones out. Initial
and reconnect notices are quiet; a later changed omission is politely announced.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `header`, `heading`, `header-actions`, `body`, `conversation`, `viewport` (the
composed `lr-chat-viewport`), `messages`, `messages-empty`, `details`, `details-content`, `section`
(one run/tools/retrieval/grounding/context section), `section-heading`, `composer`,
`composer-input` (the composed `lr-chat-composer`), `message`, `input-limit` (original collection
admission-loss notes, also for `run` and `groundingAssessment`).

**Themeable custom properties:** `--lr-agent-workspace-radius`, `--lr-agent-workspace-bg`,
`--lr-agent-workspace-border-color`, and `--lr-agent-workspace-padding` style the workspace frame
(inheriting the radius, surface, subtle border, and zero padding fallbacks when unset), plus shared
tokens.

**Optional peer deps:** none of its own; the composed `lr-markdown` keeps its `marked`/`dompurify`
optional-peer fallback.

Every public data/value property is controlled: forwarded child intents bubble without mutating
`messages`, `composerValue`, selections, run state, or persistence-owned data inside the shell.

**Only the transcript scrolls.** `[part='base']` is a three-row grid — header, conversation,
composer — and only the middle row can shrink, so the composed `lr-chat-viewport` owns the
scrolling and the chrome rows stay put at their content size. The trade: give the workspace less
block-size than the chrome needs and the conversation row collapses to zero first, after which the
header or composer is clipped with no scrollbar. That takes unusually large slotted chrome — a very
tall `header-actions` toolbar, or a `composer` replacement much taller than the built-in one — and
the region that supplied it caps and scrolls itself through the public parts:

```css
lr-agent-workspace::part(header) {
  max-block-size: 4rem;
  overflow: auto;
}
```

The same applies to `::part(composer)`. Both declarations are needed: the cap keeps the grid track
inside the workspace, and `overflow` makes the capped region scrollable instead of spilling. No
component-owned custom property duplicates this, because a `::part()` rule from your tree already
wins over the shadow stylesheet regardless of specificity.

`streamingRender: MarkdownStreamingRender = 'progressive'` (attribute `streaming-render`, not
reflected) forwards to the Markdown of each message. Text renders as it streams while its part has
`state: 'streaming'`, or, for a message with only `text`, while the message has `status: 'streaming'`.

`fenceRenderers?: MarkdownFenceRenderers` (property only) forwards to the Markdown of every message,
with or without `parts`; see `lr-markdown`. Unset shows fenced blocks as code.
