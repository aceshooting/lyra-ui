<!-- GENERATED from llms/media/lr-attachment-chip.md -->

# `lr-attachment-chip`

- **Import** `import '@aceshooting/lyra-ui/components/lr-attachment-chip.js';` (stable alias, registers tag)
- **Class** `LyraAttachmentChip`, unregistered from `@aceshooting/lyra-ui/components/media/attachment-chip/attachment-chip.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 12 parts, 15 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-attachment-chip-compact-font-size`, `--lr-attachment-chip-compact-padding`, `--lr-attachment-chip-compact-thumbnail-only-padding`, `--lr-attachment-chip-padding`; `meta`: `--lr-attachment-chip-compact-thumbnail-only-padding`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-attachment-chip`

A compact chip representing one file queued for (or already part of) a chat message — used in a
composer's pre-send attachment tray or a sent message's attachments display. Two independent ways
to populate it: set `file` to a real `File` (fresh from a picker/drop), from which `name`/`bytes`/
`mime-type` and the image thumbnail are all auto-derived; or set the plain `name`/`bytes`/
`mime-type`/`thumbnail-src` props instead, for reconstructing a chip from server-persisted
attachment metadata after a page reload, when no real `File` object exists any more. `file` wins
for `name`/`bytes`/`mime-type` when both are present; a host-supplied `thumbnail-src`/`preview-src`
wins over the `File`'s own blob URL. When a real `File` or `preview-src` is available, the chip offers a
localized action that emits a plain, non-cancelable `lr-preview-request`; it never registers or owns a viewer
or overlay, so the host composes the desired preview surface.

An error already present at first mount or reconnection renders as existing state without an
announcement, including a failure assigned while detached and reconnected before the next render. A
new connected transition to error still appends one localized failure announcement; repeated
connected failures remain separately announced, including a retry whose uploading and error writes
coalesce into one update.

**Properties:**

- `file?: File` (attribute `false`, i.e. property-only) — when set, `name`/`bytes`/`mimeType` are
  derived from it, taking precedence over those independent props, and the image thumbnail and
  preview source default to a temporary blob URL of it unless `thumbnailSrc`/`previewSrc` supply them.
  Metadata is read once per assigned object; a value that is not a genuine `File` (a file-shaped
  object, a revoked proxy) contributes only readable string/number fields and never gets a blob URL,
  and a document realm without working object URLs keeps the generic file glyph
- `name: string = ''` — filename, used only while `file` is unset
- `bytes?: number` — file size in bytes, used only while `file` is unset. `0` is a known empty file
  and renders `0 B`; omission means unknown. Negative/non-finite writes normalize to omission.
- `attachmentId: string = ''` (attribute `attachment-id`) — stable domain identity carried by
  attachment action events. Empty or whitespace-only values use the fallback identity below. The
  platform `id` remains available for DOM identity/idrefs only.
- `mimeType: string = ''` (attribute `mime-type`) — used only while `file` is unset
- `thumbnailSrc: string = ''` (attribute `thumbnail-src`) — thumbnail image URL, rendered whenever
  present and safe regardless of `mimeType`, also while `file` is set: it then replaces the blob URL
  the `File`'s own image thumbnail would otherwise use (unsafe schemes are ignored and fall back)
- `previewSrc: string = ''` (attribute `preview-src`) — source URL used for preview and download.
  While `file` is set and this is empty, the `File` is previewed through a temporary blob URL; a
  non-empty, safe value wins over it. It passes the same media-source allowlist as `thumbnailSrc`:
  an unsafe or blank value is ignored and never reaches `lr-preview-request`
- `withoutPreview: boolean = false` (reflected, attribute `without-preview`) — hides the preview
  action, which otherwise renders whenever a `file` or `preview-src` is available.
- `status: LyraAttachmentUploadStatus = 'pending'` (reflected) — `'pending' | 'uploading' |
'error' | 'success'`; invalid values, `null` and a removed attribute read back as `pending`
  immediately, and a foreign reflected token is repaired in place. Drives the accent tint and which of
  `progress`/`spinner`/`retry-button` renders.
- `progress: number = 0` — upload completion, 0-100; only meaningful while `status="uploading"`, a
  value of `0` or `NaN` falls back to the indeterminate spinner
- `withoutRemoveButton: boolean = false` (reflected, attribute `without-remove-button`) — hides the
  remove (×) button, which otherwise renders.
- `size?: LyraSize` (reflected, unset by default) — density on the library's one size ladder,
  `'2xs'|'xs'|'s'|'m'|'l'|'xl'` or `'small'|'medium'|'large'`. `s` and the steps below it select the
  compact density — a smaller, borderless pill instead of the default bordered chip, e.g. for a
  composer's pending-attachment tray; `m` and above keep the standard chip, and leaving it unset keeps the standard chip. An unsupported value normalizes to unset and removes the attribute.

- `thumbnailOnly: boolean = false` (reflected, attribute `thumbnail-only`) — at the compact density,
  hides `[part='meta']` (the filename/size text) entirely for an image-mime attachment, leaving only
  the thumbnail. Has no effect for a non-image chip, or at the default density. The upload status text stays available to
  assistive technology while the row is hidden. While it actually hides
  `[part='meta']`, `[part='base']` also switches to a reduced, symmetric padding sized for a lone
  thumbnail instead of the compact text row's padding — see
  `--lr-attachment-chip-compact-thumbnail-only-padding` below.
- `removeLabel?: string` (attribute `remove-label`) — the remove button's accessible name, with
  `{label}` replaced by the file name; omitted or blank, it routes through the complete localized
  `removeWithContext` template
- `retryLabel?: string` (attribute `retry-label`) — the retry button's accessible name, with
  `{label}` replaced by the file name; omitted or blank, it routes through the complete localized
  `attachmentRetryWithContext` template
- `uploadingLabel?: string` (attribute `uploading-label`) — the visible uploading status and the
  progress bar's accessible name, with `{label}` replaced by the file name and `{percent}` by the
  progress; omitted, it uses complete localized messages for progress, indeterminate state, and
  filename context so translators can reorder every value. An explicit empty value hides the
  visible status, and the progress bar keeps its localized name
- `uploadFailedLabel?: string` (attribute `upload-failed-label`) — visible status text shown for
  `status="error"`; override for i18n/locale. Omitting it reads back `undefined` and uses the
  localized default (`'Upload failed'` in English); a blank or whitespace-only value does the same
- `untitledLabel?: string` (attribute `untitled-label`) — fallback filename and tooltip when
  neither `file` nor `name` supplies a name. Omitting it reads back `undefined` and uses the
  localized default (`'Untitled file'` in English); a blank or whitespace-only value does the same

Attachment actions carry `attachment-id` when it is non-blank; set it to preserve an application
id across component replacement. Otherwise a chip with a `file` derives its id from the file's
name, size and last-modified time, so separate chips showing the same `File` share it — set
`attachment-id` to tell them apart. With neither, each chip reports its own generated id for its
lifetime.

A chip requests attachment preview with `lr-preview-request`. Its `name` and `src` correspond to
`filename` and `src` on a media card’s `lr-media-open` event. The email viewer’s `lr-attachment-open`
provides `detail.attachment.filename`, `mimeType`, and an optional `content` Blob.

**Events:** `lr-remove` (`detail: { attachmentId }`; the button is not rendered while
`without-remove-button` is set), `lr-retry`
(`detail: { attachmentId }`, only rendered while `status="error"`), and
`lr-preview-request` (`detail: { attachmentId, name, mimeType, src }`) — a plain, non-cancelable
notification that the preview action was activated.

**Slots:** none.

**CSS parts:** `base`, `thumbnail`, `meta`, `name`, `size` (the formatted `bytes` count), `status-text` (the visible text twin of
the status accent color, so the state is carried in words and not only in color; empty and hidden
for `pending`/`success`), `progress`, `progress-fill`, `spinner` (decorative/`aria-hidden` while the
adjacent `status-text` supplies the wording), `retry-button`, `preview-button`,
`remove-button`

**`status-text` carries no live-region role (public surface change).** It is plain visible text
that stays in the accessibility tree and reads normally once a user reaches the chip. The
interrupting announcement a transition _into_ `status="error"` makes — so a screen-reader user not
already focused on the chip still hears an upload failure — goes to the library's shared
**light-DOM** assertive region instead, appended to the consumer's `<body>` and marked
`data-lr-live-region="assertive"`: a live region inside a shadow root is not reliably announced
(JAWS with Firefox ignores one outright). Two consequences worth knowing:

- Only a _transition_ into `error` announces. A chip that mounts already failed is history the user
  can read at their own pace, and a retry that fails the same way twice is announced twice rather
  than being a silent no-op. The ticking `uploading` readout announces nothing at all — a live
  region re-announcing every progress tick is noise, not information.
- Read the announcement from `[data-lr-live-region="assertive"]` in the document;
  `::part(status-text)` remains the styling hook and visible-status text.

**Themeable custom properties:** `--lr-attachment-chip-accent` (default
`var(--lr-color-text-quiet)`), `--lr-attachment-chip-bg` (default `var(--lr-color-surface)`),
`--lr-attachment-chip-border` (default `var(--lr-color-border-subtle)`) — the trio's private
defaults change per `status` (`uploading` → brand/brand-quiet/transparent, `error` →
danger/danger-quiet/transparent, `success` → success/success-quiet/transparent), while an inherited
or direct public value remains authoritative; `--lr-attachment-chip-compact-thumbnail-size` (default
`1.75rem`), `--lr-attachment-chip-compact-font-size` (default `var(--lr-font-size-xs)`),
`--lr-attachment-chip-compact-gap` (default `0.25rem`) — govern the chip's thumbnail size, text
size, and internal gap at the compact density (`size="s"` and below);
`--lr-attachment-chip-spinner-duration` (default `var(--lr-duration-ambient) linear`) controls the
indeterminate rotation's duration and easing and stops under reduced motion.
`--lr-attachment-chip-padding` (default `var(--lr-space-xs) var(--lr-space-s)`) and
`--lr-attachment-chip-compact-padding` (default `var(--lr-size-0-125rem) var(--lr-space-xs)`) make
`[part='base']`'s padding themeable at the default and compact densities respectively. `--lr-attachment-chip-compact-thumbnail-only-padding` (default
`var(--lr-size-0-125rem)`, applied symmetrically to every side) governs `[part='base']`'s padding
specifically while the compact density and `thumbnail-only` together actually hide `[part='meta']`
for an image-mime attachment — reduced from the compact padding above, since the lone thumbnail no
longer needs inline padding sized for a text row that isn't rendering. It has no effect for a
non-image chip, where `[part='meta']` stays visible and the ordinary compact padding still applies.
Plus `--lr-attachment-chip-action-hover-bg` (default `color-mix(in srgb, var(--lr-color-text) var(--lr-color-mix-hover), transparent)`), `--lr-attachment-chip-action-active-bg` (default `color-mix(in oklab, var(--lr-attachment-chip-action-hover-bg, transparent), var(--lr-color-mix-partner) var(--lr-color-mix-active))`), and shared tokens `--lr-space-xs`, `--lr-space-s`,
`--lr-radius`, `--lr-color-text`, `--lr-color-danger`, `--lr-icon-button-size`,
`--lr-transition-interactive`, `--lr-transition-base`, `--lr-focus-ring-width`,
`--lr-focus-ring-color`, `--lr-focus-ring-offset`.

**Optional peer deps:** none.

Also exported from the package root (and from `components/media/attachment-chip/file-size.js`):
`formatFileSize(bytes: number, locale?: string, options?: { readonly unitNames?: LyraFormatBytesUnitNames }): string`.
Choose `unitNames: 'iec'` to display IEC symbols such as KiB. By default it scales on binary (1024) rungs through
PB and words the unit through `Intl.NumberFormat` with at most one fraction digit, exactly like
`<lr-format-bytes unit-step="1024">`: `512` → `"512 B"`, `1536` → `"1.5 kB"`, `2415919` →
`"2.3 MB"` in English. An omitted or `'auto'` locale follows the active `setLyraLocale()` locale.
A negative or non-finite input (`NaN`, `Infinity`) returns `""` so an unknown size renders nothing.
Every component that shows a file size (`lr-attachment-chip`, `lr-file-input`, `lr-file-icon`,
`lr-archive-viewer`, `lr-email-viewer`) uses it with its effective locale.

```html
<lr-attachment-chip
  name="report.pdf"
  bytes="245000"
  mime-type="application/pdf"
  status="success"
></lr-attachment-chip>
<lr-attachment-chip
  attachment-id="att-2"
  status="uploading"
  progress="42"
></lr-attachment-chip>
<script type="module">
  import { formatFileSize } from "@aceshooting/lyra-ui/components/media/attachment-chip/file-size.js";

  const chip = document.createElement("lr-attachment-chip");
  chip.file = pickedFile; // name/bytes/mime-type/thumbnail all derived from the File
  chip.addEventListener("lr-remove", (e) =>
    removeAttachment(e.detail.attachmentId)
  );
  chip.addEventListener("lr-retry", (e) => retryUpload(e.detail.attachmentId));
  chip.addEventListener("lr-preview-request", (e) => openPreview(e.detail));
  console.log(formatFileSize(pickedFile.size, "en"));
</script>
```

The image thumbnail for a real `File` is a cached `URL.createObjectURL()` blob URL, allocated in
`willUpdate()` — the update lifecycle, deliberately **never** from `render()`, so rendering stays a
pure projection of already-prepared state and URL allocation never happens as a render side effect.
It is created only when it is actually shown: for an image `file` with no safe `thumbnail-src`, or
for the preview action while `without-preview` and `preview-src` are both unset. It is reused for as
long as the same `File` object stays assigned, and revoked when `file` changes to a different
`File`, to a non-image, or to `undefined`, when host sources make it unnecessary, and again on
disconnect. Because the same pass that allocates also revokes the
previous entry, reassigning `file` several times before the next paint leaks nothing.

**Known gotchas:**

- Showing a `File`'s own image needs `blob:` in the page's Content-Security-Policy `img-src`. Under a
  strict policy such as `img-src 'self' data:`, keep setting `file` (for name/size/type) and supply
  a `data:` or same-origin `thumbnail-src` plus `preview-src` (or `without-preview`): the chip then
  creates no blob URL at all.

  ```js
  // Set all three together: a chip that has only the file creates a blob URL.
  const thumbnail = await smallDataUrlThumbnail(pickedFile); // e.g. drawn on a canvas
  chip.thumbnailSrc = thumbnail;
  chip.withoutPreview = true;
  chip.file = pickedFile;
  ```
- `file` always wins over `name`/`bytes`/`mimeType` when both are set — assigning those props while
  `file` is also set has no visible effect on the rendered chip.
- A `0` `bytes` value is a known empty file and renders `"0 B"`; only omission means unknown and
  hides the `size` part. Negative and non-finite writes normalize to omission.
- `progress` only renders as a numeric bar when `status="uploading"` **and** `progress` is finite
  and `> 0`; otherwise it's either nothing (non-`uploading` status) or the indeterminate spinner
  (`uploading` with no known progress).
- `thumbnailSrc` is used whenever present regardless of `mimeType` — pass a URL that's already known
  to be an image; there's no non-image fallback check for it the way there is for `file`.
- A non-empty, safe `previewSrc` wins over the `File`'s own blob URL; an unsafe or blank value is
  ignored. A preview action is omitted when neither a real `File` nor a safe `preview-src` supplies
  a source.
- `mimeType` is matched case-insensitively, so `IMAGE/PNG` counts as an image for `thumbnailOnly`.

Use `--lr-attachment-chip-action-hover-bg` and `--lr-attachment-chip-action-active-bg` for preview, retry, and remove buttons. `--lr-attachment-chip-thumbnail-size` sets the default-density preview size and `--lr-attachment-chip-thumbnail-radius` rounds its corners; `--lr-attachment-chip-thumbnail-bg` (default `var(--lr-color-surface)`) paints its background. Under forced colors the upload progress keeps a CanvasText track edge and a Highlight fill, the spinner keeps a Highlight arc on a CanvasText track, and the compact density regains a thin CanvasText edge.

---
