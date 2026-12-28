<!-- GENERATED from llms/agent-tools/lr-prompt-studio.md -->

# `lr-prompt-studio`

- **Import** `import '@aceshooting/lyra-ui/components/lr-prompt-studio.js';` (stable alias, registers tag)
- **Class** `LyraPromptStudio`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/prompt-studio/prompt-studio.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `7.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `autoCorrect` since `unreleased`; use property `autocorrect`; removal not before `41.0.0` — The native autocorrect property is a boolean, and other controls use it.
- **Optional peers** none
- **Themeable via** 20 parts, 5 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-prompt-studio`

Prompt-development workbench for ordered role messages, `{{variable}}` substitution, saved
versions, resolved preview, and save/run intents. Message and variable edits emit a cancelable
`lr-change-request` proposal carrying their complete next state before updating the component's current
arrays. Synchronous host replacement of either array takes precedence over the proposal, and
recursive change requests are ignored. Persistence and execution remain host-owned.

Variable values resolve recursively; undefined and cyclic placeholders remain literal within preview
bounds. Each preview projection permits at most 64 nested variable resolutions, 10,000 placeholder
substitutions, and 1,048,576 UTF-16 code units each of aggregate resolved message output and
aggregate memoized intermediate text. Limits are checked before constructing oversized text.
Exceeding a limit replaces the resolved preview with a localized visible fallback; raw messages,
variables, editing and save/run payloads are unchanged.

**Properties:** `messages: readonly PromptStudioMessage[] = []` and
`variables: readonly PromptStudioVariable[] = []` are property-only editor state: user edits emit a
cancelable `lr-change-request` before updating the current arrays, while the host remains responsible for
persistence.
`versions: readonly PromptStudioVersion[] = []` is a property-only host-controlled input;
empty/blank message and version ids are omitted and later duplicates use deterministic first-wins
identity before rendering, editing, focus, selection, and events;
runtime `null`/non-array values for any of the three not-yet-loaded collections render as empty;
`selectedVersionId: string | null = null` (attribute `selected-version-id`); `label?: string` (accessible region name, `''` used verbatim; omission uses the heading);
`heading?: string` — visible toolbar heading, falling back to the localized Prompt Studio
label when omitted (an explicit `''` is kept); `headingLevel: LyraHeadingLevel = 'none'` (attribute `heading-level`) — its semantic
level (`none`, the default, keeps the visual heading text without heading semantics; `1`–`6` render that heading level);
`running: boolean = false`, `disabled: boolean = false`, and `reorderable: boolean = false`
(all reflected). `reorderable` adds native move-up/move-down controls for each message. A move first
emits a cancelable request, so a host can veto it while persisting the proposed order and later
assign the accepted `messages` array. Native prose-editing assistance is forwarded to every message
textarea and variable input through `spellcheck: boolean = true`, `autocapitalize: string = ''`,
and `autocorrect: boolean = true` (`null` or no attribute leaves it to the browser and reads as
`true`; the string property `autoCorrect` is deprecated); `wrap: PromptStudioWrap = 'soft'` applies
to message textareas only.

**Exported types:** `PromptStudioRole = ChatMessageRole | 'tool'`, where the shared
`ChatMessageRole` is `'system' | 'user' | 'assistant'`;
`PromptStudioMessage = { id, role, content, name? }`; `PromptStudioVariable = { name, value,
description? }`; `PromptStudioVersion = { id: string; label: string; messages:
readonly PromptStudioMessage[]; variables?: readonly PromptStudioVariable[]; createdAt?: string }`; and
`PromptStudioState = { messages, variables }`; `PromptStudioWrap = 'hard' | 'soft' | 'off'`; and
`PromptStudioMessageReorderDetail = { messages, messageId, fromIndex, toIndex }`.

**Events:** cancelable `lr-change-request` (`{ messages, variables }`, the complete proposed next state,
fired before it is applied — prevent it to keep the current state unchanged), noncancelable
`lr-change` with the accepted complete state after both arrays have been updated, `lr-run`, `lr-save`
(both carry complete messages/variables); `lr-version-select` (`{ version }`); and cancelable
`lr-message-reorder-request` (`{ messages, messageId, fromIndex, toIndex }`) before an accepted move
updates the component and emits `lr-change`. Prevent `lr-message-reorder-request` to keep the
current order; the listener may persist `detail.messages` and assign it back when ready. Once the
move request is accepted, the general `lr-change-request` follows by design, so a single handler can
validate every edit including reorders; only its acceptance updates the arrays and emits `lr-change`. Plus `focus` and
`blur` (no detail), re-dispatched
from the host — bubbling and composed — whenever focus enters a message role selector, a message textarea, or a variable
input from outside the studio, or leaves one for a place outside it. They exist because the native `focus`/`blur` events neither bubble nor cross the shadow
boundary, so without the re-dispatch an
`editor.addEventListener('focus', …)` would never fire at all. They are re-dispatches of real
focus movement, not a synthetic host-level focus signal: moving between two fields inside the
studio emits neither event.

**Headings and malformed rows:** `heading-level` defaults to `none`; `heading` is used verbatim including `''` (omission localizes “Prompt studio”), and the Variables and Preview titles sit one level below `heading-level` (no heading semantics under `none`). A `null` variable row, or one without a string `name`/`value`, is skipped instead of blanking the studio.

Workspace inputs follow the shared collection ceiling of 10,000 entries per array and 50,000
values per assignment. When messages, variables and versions total more than 500 admitted rows,
`size-notice` shows a localized performance advisory. Every admitted row remains available, and
save and run events still carry the workspace in full.

**CSS parts:** `base`, `toolbar`, `editor`, `size-notice`, `messages`, `message`, `message-role`,
`message-content`, `message-actions`, `move-message-up`, `move-message-down`, `remove-message`,
`add-message`, `variables`, `variable`, `versions`, `version`, `preview`, `save`, `run`.

Each `message-content` textarea deliberately keeps native vertical resizing. Prompt Studio exposes
neither a configurable `resize` surface nor auto-grow behavior; use a dedicated editor when either
is required.

Each message's role select and content editor has a localized contextual accessible name containing
its one-based message index and purpose (plus the current role for content), so repeated controls do
not collapse to indistinguishable generic names.
The remove button is named `promptStudioRemoveMessageNumbered` (`Remove message {index}`) while
several messages exist and `promptStudioRemoveMessage` for a single message.

**Slots:** none. **Optional peer deps:** none.

```ts
import "@aceshooting/lyra-ui/components/lr-prompt-studio.js";
```

**Additional API surface:**

- `--lr-prompt-studio-field-hover-border-color` — Enabled field hover border. Default: `var(--lr-color-brand)`.
- `--lr-prompt-studio-version-selected-border-color` — Selected version border. Default: `var(--lr-color-brand)`.
- `--lr-prompt-studio-version-selected-bg` — Selected version background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-prompt-studio-version-selected-color` — Selected version foreground. Default: `var(--lr-color-text)`.
- `--lr-prompt-studio-version-selected-hover-bg` — Selected version hover background. Unset, mixes from `--lr-prompt-studio-version-selected-bg` (its own default shown). Default: `color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-hover))`.
