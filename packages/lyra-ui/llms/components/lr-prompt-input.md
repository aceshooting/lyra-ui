<!-- GENERATED from llms/conversation/lr-prompt-input.md -->

# `lr-prompt-input`

- **Import** `import '@aceshooting/lyra-ui/components/lr-prompt-input.js';` (stable alias, registers tag)
- **Class** `LyraPromptInput`, unregistered from `@aceshooting/lyra-ui/components/conversation/prompt-input/prompt-input.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `7.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `maxLength` since `unreleased`; use property `maxlength`; removal not before `41.0.0` — Form controls spell this property in lower case, as their attribute does.
- **Deprecated property** `minLength` since `unreleased`; use property `minlength`; removal not before `41.0.0` — Form controls spell this property in lower case, as their attribute does.
- **Deprecated property** `readOnly` since `unreleased`; use property `readonly`; removal not before `41.0.0` — Form controls spell this property in lower case, as their attribute does.
- **Optional peers** none
- **Themeable via** 24 parts, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-prompt-input`

Whitespace-only name overrides use the same fallback as an omitted name.

In `readonly` mode the built-in pickers and prompt queue preserve their values; the source picker stays inspectable (search, folder expansion, and keyboard navigation remain usable) while blocking selection changes. Queue pagination and attachment previews remain available. When entering `readonly` hides the focused queue action, focus moves to the queue; when it hides the focused attachment button, focus moves to the editor.

An omitted attachment, attachment capability, source, selected source ID or queue item shows the localized `promptInputCollectionLimit` notice. Moving the caret away from a pending suggestion dismisses the popup without editing the draft. When a suggestion is inserted, the caret moves after it unless an event listener changes the textarea selection.

The composed prompt surface: chat composer, attachment controls/chips, model and voice pickers,
retrieval-source scope, mention/slash-command popup, and queued follow-up prompts. It performs no
upload, retrieval, or model call. It is deliberately not form-associated: the complete interaction
state includes attachments, source scope, model, voice, and queued turns rather than one successful
string form entry. Observe `lr-input` for controlled text and handle `lr-submit` as the submission
request. `label` names the prompt section; it is not generic field chrome.

`components/conversation/prompt-input/prompt-input-register.js` registers the composer and
attachment chips only. Import the model-select, voice-picker, source-picker, prompt-queue and
mention-popover entries when their corresponding data can be supplied (`mentionItems` and
`commandItems` need `components/lr-mention-popover.js`). The default entry registers the attachment
chips, those four and the mention popover the first time `attachments`, `modelCatalog`, `voiceCatalog`, `sources`, `queue`, `mentionItems` or
`commandItems` renders them; `updateComplete` waits for that
registration.

**Properties:** `value: string = ''`; `status: 'idle' | 'sending' | 'streaming' = 'idle'`;
`placeholder: string = ''`; `disabled: boolean = false` (reflected); `readonly: boolean = false`
(attribute `readonly`, reflected); `minlength?: number` (attribute `minlength`) and
`maxlength?: number` (attribute `maxlength`); the property spellings `readOnly`, `minLength` and
`maxLength` are deprecated aliases;
`withoutEnterSubmit: boolean = false` (attribute `without-enter-submit`);
`submitDisabled: boolean = false` (attribute `submit-disabled`), `withoutStop: boolean = false`
(attribute `without-stop`), `minRows: number = 1` (attribute `min-rows`) and `maxRows: number = 8`
(attribute `max-rows`), `frame: 'card' | 'plain' = 'card'` and `actionsLayout: 'inline' | 'stacked' | 'below' = 'inline'`
(attribute `actions-layout`) forward to the composed `lr-chat-composer` with its semantics.
`toolbarPlacement: ChatComposerToolbarPlacement = 'above'` (attribute `toolbar-placement`) forwards
`'above' | 'actions'` to that composer; `'actions'` takes effect with `actions-layout="below"`.
`toolbarAlign: ChatComposerToolbarAlign = 'start'` (attribute `toolbar-align`) forwards
`'start' | 'end'`; `'end'` places the bottom toolbar beside the composer's end actions.
`toolbarOverflow: ChatComposerToolbarOverflow = 'wrap'` (attribute `toolbar-overflow`) forwards
`'wrap' | 'collapse'`; `'collapse'` keeps the slotted `toolbar` controls on one row, first compact, then in
a popup behind one "More" button, as in `lr-chat-composer`.
A slotted `toolbar` child is forwarded to the composer's `toolbar` slot. The separate data-driven
model, voice and source controls remain above the composer regardless of toolbar placement;
`spellcheck: boolean = true` (string-aware true-default converter), `autocapitalize: string = ''`,
`autocorrect: boolean = true` (legacy string writes `'off'`/`'false'` normalize to `false`),
`wrap: 'hard' | 'soft' | 'off' = 'soft'`,
`autocomplete: string = ''`, `inputMode: string = ''` (attribute `inputmode`), and
`enterKeyHint: string = ''` (attribute `enterkeyhint`) forward unchanged to the composed native
textarea; empty string hints preserve the browser default.
Invalid `status` values read as `idle` without rewriting the host attribute.
`attachments: readonly LyraPromptInputAttachment[] = []` — `attachmentId` must be nonempty and
unique; malformed rows and later duplicates are omitted first-wins before rendering and attachment
events, and surviving chips reconcile by `attachmentId`. `attachmentCapabilities: readonly
LyraAttachmentCapability[] = ['files', 'image', 'audio']`, `mentionItems: readonly LyraPromptSuggestion[] =
[]`, `commandItems: readonly LyraPromptSuggestion[] = []`,
`modelCatalog?: LyraCatalog<LyraModelCatalogEntry>`,
`voiceCatalog?: LyraCatalog<LyraVoiceCatalogEntry>`,
`sources: readonly LyraSourceEntry[] = []`, `selectedSourceIds: readonly string[] = []`, and `queue:
readonly PromptQueueItem[] = []` (all attribute: false); `model: string = ''`; `voice: string = ''`;
`label?: string` — accessible name for the prompt section. Omitting it localizes the default
`promptInputLabel` message; an explicit empty string suppresses that default and renders no label.
`accessibleLabel: string | null = null` (attribute `aria-label`) — wins over `label` and the
localized default. A host `aria-describedby` describes the composed textarea.
Source roots and queued prompts require unique nonblank `id` values; malformed rows and later
duplicates are omitted first-wins before section gating and child forwarding, with queued rows
validated before deduplication. Selected source ids
use the same unique nonblank projection. A pick in the built-in model, voice or source picker
writes `model`, `voice` or `selectedSourceIds` before its change event, so a host rejects it by
reassigning the previous value.

Every array-valued property above is a bounded, frozen readonly snapshot, including
nested source children and queued attachments; `queue` preserves each admitted row's opaque
`metadata` identity while copying its closed schema once. Mutating a previously assigned collection has no
effect; create and reassign a new array after changes.

The outer snapshot can omit `modelCatalog`, `voiceCatalog`, `mentionItems`, or `commandItems`
before the corresponding child reaches its own input ceiling. The prompt's `part="limit"` uses
`promptInputInputLimit` to disclose that original assignment loss, including when no valid child
catalog remains to render. Rebinding a retained snapshot preserves the notice; a fresh input below
the limit clears it. Initial mounting and reconnecting are quiet; later changed input loss is
politely announced.

`LyraPromptSuggestion` extends `LyraMentionItem { suggestionId, label, description?, icon?, disabled? }`
with optional `insertText` (defaults to `label`) and `replaceTrigger` (the text also replaces `@` or `/`). The selected occurrence's original, pre-filter `index`
is preserved in the event detail. `LyraPromptInputAttachment` replaces `DocumentRef.id` with
`attachmentId` and adds `file?`, `bytes?`, `status?: 'pending' | 'uploading' | 'error' | 'success'`,
and numeric `progress?`.

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the composed chat input;
`select()` selects its native text surface. `click()` is inert while disabled. `input:
HTMLTextAreaElement | null`, `selectionStart: number | null`, `selectionEnd: number | null`, and
`selectionDirection: ChatComposerSelectionDirection | null` mirror the composed textarea.
`setSelectionRange(start, end, direction?)` and overloaded
`setRangeText(replacement[, start, end, selectMode])` use the same native range-editing contract;
`setRangeText()` synchronizes outer `value` without emitting `lr-input`. Selection and range calls
are no-ops before the textarea has rendered.

**Events:** native `input`, `change`, `focus`, and `blur` are each relayed once from the primary
textarea, paired with `lr-input` and `lr-change`; `lr-submit` (`{ value }`),
`lr-stop` (`null`), `lr-mention-select` (`{ suggestionId, index, label, trigger }`),
`lr-attachments-add` (`lr-attachment-trigger`'s `lr-files` detail: `{ capability, files, rejected,
remainingFiles, remainingTotalSize }`), `lr-attachment-remove` (`{ attachmentId }`),
`lr-model-change`/`lr-voice-change`
(`{ value, inCatalog }`), `lr-sources-change` (`{ selectedSourceIds }`), `lr-queue-change`
(`{ items, reason, itemId }`), `lr-send-now` (`{ item }`), `lr-camera-request`,
`lr-audio-request`, `lr-attachment-retry` (`{ attachmentId }`), and cancelable
`lr-attachment-preview-request` (`{ attachmentId, name, mimeType, src }`). Child events are stopped
and re-emitted from `lr-prompt-input`; the embedded model, voice and source pickers' own `lr-input`,
`lr-change-request`, `lr-selection-change-request` and popup lifecycle events stay inside it; all composed interactions are suppressed while `disabled`,
including a child event dispatched in the same turn that disables the host. The one deliberate
exception is the built-in voice picker's preview pair: its cancelable `lr-preview-request`
(`{ voiceId, previewUrl? }`) and `lr-preview-change` (`{ voiceId }`) reach the host unchanged, so a
host can play its own TTS preview (call `preventDefault()`) for catalog entries without a
`previewUrl`, including plain-string catalogs. A field of your own in the `toolbar`, `start`, `chips` or
`end` slot never changes the prompt; its events pass through with the field as `event.target`.

**Slots:** `controls`; `toolbar` (forwarded to the composer's `toolbar` slot); `start` (attachment-control content before the textarea); `chips`; `end`
(custom send/stop action); and `footer`. `start` replaces the default attachment trigger and `end`
replaces the built-in composer action.
`toolbar-overflow` is reserved: `toolbar-overflow="collapse"` moves toolbar controls there and back by
their `slot` attribute.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
(`load-error` part), and its next update tries again.

**CSS parts:** `load-error`, `base`, `controls`, `sources`, `sources-summary`, `source-picker`, `queue`,
`composer`, `start`, `chips`, `footer`, `limit` (outer suggestion or catalog input-loss notice).
The composed `<lr-chat-composer>` forwards `composer-base`, `composer-toolbar`, `composer-row`,
`composer-textarea`, and `composer-action-button` via `exportparts`; `<lr-prompt-queue>` forwards
`queue-base`, `queue-heading`, `queue-list`, `queue-item`, `queue-editor`, `queue-actions`, and
`queue-action`.

**Themeable custom properties:** `--lr-prompt-input-control-width` (default `var(--lr-size-12rem)`) is
the preferred width of each generated model, voice, and source control before wrapping.

An open mention or command popup remains open only while focus is in the primary textarea or that
popup; moving focus to another prompt control or outside closes it. Arrow keys move focus to the
active option. Enter or Tab accepting an option is handled before textarea submission. Escape
restores the textarea's prior ARIA and selection. If the popup closes, becomes unavailable, or its
input/items change before focus moves, no move occurs. Empty `chips` and `footer` wrappers are not rendered, so an absent optional region cannot
create phantom spacing.

**Optional peer deps:** none of its own.

```ts
import "@aceshooting/lyra-ui/components/lr-prompt-input.js";
```
