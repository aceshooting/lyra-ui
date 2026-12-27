<!-- GENERATED from llms/agent-tools/lr-artifact-panel.md -->

# `lr-artifact-panel`

- **Import** `import '@aceshooting/lyra-ui/components/lr-artifact-panel.js';` (stable alias, registers tag)
- **Class** `LyraArtifactPanel`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/artifact-panel/artifact-panel.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `hideRestore` / `hide-restore` since `unreleased`; use property `without-restore`; removal not before `41.0.0` — Optional parts are removed with the without- prefix, not hide-.
- **Optional peers** none
- **Themeable via** 19 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `view-button`: `--lr-artifact-panel-view-active-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-artifact-panel`

Shell around one agent-generated artifact: a title/kind header, a preview↔code toggle, version
navigation with restore, a streaming indicator, and built-in copy/download actions. Renders none of
the artifact itself — content is slotted. No content rendering of its own (slots own it), no
dialog/dock chrome (compose `lr-dialog`/`lr-dock-panel`/`lr-multi-split`), no version storage or
diffing (host state; diffs via `lr-diff-view`), no code editing (`lr-code-editor`).

**Properties:** `label?: string` — the artifact's title, shown in the header; omitting it reads back
`undefined` and localizes the `artifactPanelLabel` default for the view-toggle group's accessible name
(with no visible title), while an explicit empty string renders no visible or accessible label.
`kind: string = ''`
— a short kind label (e.g. `document`, `code`), shown as a badge next to `label`. `view: 'preview' |
'code' = 'preview'` (reflected) — which slot is currently visible. `versions: ArtifactVersion[] = []`
(attribute: false, each `{ id, label? }`) — the artifact's version history, oldest first; the last
entry is the latest version. Empty/blank ids and later duplicate ids are omitted before navigation, active lookup,
position counts, and restore events. The active entry's optional `label` renders beside its localized
position. `activeVersionId: string | null = null` (attribute `active-version-id`) — the currently
viewed version's id, or `null` for "the latest version." Removing the named version reconciles the
property to `null` (and emits `lr-version-change` with the latest version id unless empty or
disabled), so reinserting that id cannot unexpectedly repin it.
`withoutRestore: boolean = false` (attribute `without-restore`, reflected; `hideRestore` /
`hide-restore` is its deprecated alias) — omit the built-in Restore
action while keeping version navigation, labels, and announcements available. Toggling it preserves
the selected version and history. The host still authorizes restoration.
`disabled: boolean = false` (reflected) — disables preview/code, previous/next, Restore, Copy, and
Download. Slotted content and slotted actions stay interactive. The host can still assign the
view and version state. A disabled panel reconciles version changes silently and clears pending
copy feedback.
`streaming: boolean = false` (reflected) — whether the artifact is still being generated; sets
`aria-busy` on the body and shows a text indicator (not animated, so it stays legible under reduced
motion). Set `disabled` alongside `streaming` when generation should also disable the built-in controls.
`copyText: string = ''` (attribute `copy-text`) — the text copied to the clipboard by the
copy button; empty hides the button. `downloadSrc: string = ''` (attribute `download-src`) — the
download URL, sanitized through `safeDownloadHref()` (`http:`/`https:`/`blob:` only — narrower than
the media/resource allowlist, which also permits `data:`); an empty value hides the button. The
sanitizer runs at click time, not render time, so a _non-empty but rejected_ URL still renders the
button and simply emits nothing when pressed. The component never navigates on its own: it emits
non-cancelable `lr-download` with the sanitized `src`; the host owns the actual download.
`downloadName: string = ''` (attribute `download-name`) — the suggested filename reported in the
`lr-download` event detail.

**Slots:** default — preview-view content (markdown/html-viewer/browser-frame/image). `code` —
code-view content (typically a `lr-code-block`); the preview/code toggle only renders once this
slot has assigned content. Assigning `view='code'` without assigned code content normalizes back to
`preview`, including after mount. `actions` — extra header controls, rendered between the version
navigation and the built-in copy/download buttons.

**Events:** cancelable `lr-artifact-view-change-request` (`detail: { view, previousView }`, before a toggle
press changes `view`; `preventDefault()` keeps the current view), `lr-artifact-view-change` (`detail: { view }`), `lr-version-change` (`detail: { versionId }`,
fired when the previous/next navigation moves to a different version, and after an update in which a
`versions` reassignment dropped the active version id — `activeVersionId` resets to `null`, meaning "the
latest version", and the event names that latest version; an empty `versions` list or a disabled panel fires nothing), `lr-restore` (`detail: {
versionId }`, fired by the restore-this-version button only while `withoutRestore` is false; mutates
nothing itself), `lr-copy`
(`detail: { ok: true, text }`, after the clipboard write fulfills),
`lr-copy-error` (`detail: { ok: false, text, reason, error }`) on a localized failure, and
non-cancelable `lr-download` (`detail: { filename, src }`, with the required sanitized download URL).

**View changes:** `lr-artifact-view-change` fires only when the view actually changes, and the `code` slot is read hydration-safely. Buttons follow `--lr-color-text`. When the `code` slot disappears while `view="code"`, the view falls back to `preview` and `lr-artifact-view-change` reports it. Copy shows visible `Copied!`/`Copy failed` feedback on the button, and Restore acts only on the version it was rendered for.

**CSS parts:** `base`, `header`, `label`, `kind`, `view-toggle` (rendered only once the `code` slot
has content), `view-button` (carries `data-view="preview"` or `data-view="code"`), `version-nav`
(rendered only once `versions` is non-empty), `version-previous`, `version-previous-glyph` (the SVG
chevron inside `version-previous`, mirrored via `scaleX(-1)` under `:dir(rtl)`), `version-next`,
`version-next-glyph` (the SVG chevron inside `version-next`, mirrored the same way), `version-position`
(the "Version N of M" text), `version-label` (the active version's optional caller-supplied label),
`restore-button` (rendered only while the active version isn't the latest and `withoutRestore` is false),
`actions`, `copy-button`
(rendered only while `copyText` is non-empty), `download-button`
(rendered only while `downloadSrc` is non-empty), `body`, `streaming-indicator` (rendered only while
`streaming`).

**Themeable custom properties:** `--lr-artifact-panel-view-active-bg` (default
`var(--lr-color-brand-quiet)`) and `--lr-artifact-panel-view-active-color` (default
`var(--lr-color-brand)`) — the background and text color of the pressed (active) preview/code toggle
button. Both follow the state-scoped-property convention described under `lr-span-waterfall`: inline
`var()` fallbacks rather than `:host` declarations, so either can be set on the element or on any
ancestor. They exist because `::part(view-button)[aria-pressed='true']` is invalid CSS, leaving the
library-wide brand tokens as the only prior lever.

```html
<lr-artifact-panel label="report.md" kind="document">
  <lr-markdown id="preview"></lr-markdown>
  <lr-code-block slot="code" id="code" language="markdown"></lr-code-block>
</lr-artifact-panel>
<script type="module">
  const panel = document.querySelector("lr-artifact-panel");
  panel.versions = versions;
  panel.querySelector("#preview").content = markdown;
  panel.querySelector("#code").code = markdown;
  panel.addEventListener("lr-restore", (e) => restoreVersion(e.detail.versionId));
</script>
```
