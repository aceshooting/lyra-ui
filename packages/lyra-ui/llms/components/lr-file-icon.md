<!-- GENERATED from llms/media/lr-file-icon.md -->

# `lr-file-icon`

- **Import** `import '@aceshooting/lyra-ui/components/lr-file-icon.js';` (stable alias, registers tag)
- **Class** `LyraFileIcon`, unregistered from `@aceshooting/lyra-ui/components/media/file-icon/file-icon.class.js`
- **Family** `components/media/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 5 parts, 5 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `icon`: `--lr-file-icon-bg`, `--lr-file-icon-border-color`, `--lr-file-icon-color`, `--lr-file-icon-radius`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-file-icon`

File-format badge showing an unlocalized format token or generic glyph with a localized accessible
name for surrounding upload rows, cards, selectors, and viewer headers. The companion
`getFileTypeMetadata(mimeType, fileName?)` utility covers common document,
spreadsheet, presentation, code, archive, image, audio, and video formats. An explicit known MIME
type wins; filename extension fallback is used only for an empty or `application/octet-stream`
MIME type. Unknown values return a generic file result.

**Properties:** `mimeType` (attribute `mime-type`), `name`, `bytes` (file size **in bytes**, shown
next to the label in `mode="label"`; `0`, the default, renders no size), `label`, `decorative`,
`mode: LyraFileIconMode = 'icon'` (`'icon' | 'label'`; invalid values normalize to `icon`), and
`registry: LyraFileTypeMetadataRegistry` (property-only, defaulting to the immutable built-in
registry). A host `aria-label` wins over the computed localized file-type/size name. `decorative`
changes the semantic owner to presentation and renders `aria-hidden="true"` explicitly.

**CSS parts:** `base`, `icon`, `label`, `description` (consumer-authored registry metadata in label
mode), and `size` (the rendered size _text_).

In `mode="icon"`, the badge shows a short unlocalized format token such as `PDF`, `DOCX`, or a
filename-derived extension. The first qualifying extension (1–4 ASCII letters/digits/`+`, with at
least one letter) is used when the MIME type is explicit; a filename's final extension is preferred
when resolving an empty or `application/octet-stream` MIME type. A generic file glyph is used when
no token applies, and replaces the token below about `1.25rem` (long tokens: about `1.75rem`).
Tokens use logical-start ellipsis and scale with the badge. The full localized label remains only in
the accessible name and in `mode="label"`; the host's baseline is the badge bottom edge in every
rendered token or glyph state.

**Themeable custom properties:** `--lr-file-icon-size` (default `var(--lr-size-2rem)` — the
format badge's inline and block size). `--lr-file-icon-bg` (default `var(--lr-color-brand-quiet)`)
and `--lr-file-icon-color` (default `var(--lr-color-brand)`) retint the `icon` badge — every file
category renders the same fill today, so either can be set without hijacking the shared
`--lr-color-brand-quiet`/`--lr-color-brand` tokens used elsewhere in the theme.

**Exports:** `LyraFileTypeMetadata`, `LyraFileTypeMetadataEntry`, `LyraResolvedFileTypeMetadata`,
`LyraFileTypeMetadataRegistry`, `LyraFileTypeIcon`, `LyraFileTypeCategory`,
`createFileTypeMetadataRegistry(entries)`, `defaultFileTypeMetadataRegistry`, and the compatibility
lookup `getFileTypeMetadata()`. `LyraFileTypeMetadata` also accepts an optional `abbreviation` for a
custom, unlocalized badge token. It is trimmed, blank values are absent, and a non-string or value
longer than eight code points drops the record; a blank or whitespace-only `label` drops it too.
An over-long `abbreviation` returned by a directly implemented registry is ignored in favor of the
extension token. Replacing one MIME of a multi-MIME record keeps the record's extension fallback
for the MIME types that still use it. Registries validate and deeply snapshot records, use
deterministic longest registered-suffix matching (including multi-dot/punctuation suffixes), and
isolate custom mappings per instance instead of mutating module-global state. Consumer
labels/descriptions remain verbatim in the accessible name and `mode="label"`; built-in labels route
through localization. `fileType*` string overrides therefore never change the badge token. A
consumer record replacing a built-in MIME also owns that type's verbatim label, so an app that uses
`abbreviation` must provide its own localized label.

```html
<lr-file-icon
  mime-type="application/pdf"
  mode="label"
  bytes="245000"
></lr-file-icon>
```

`--lr-file-icon-border-color` sets the badge border color and `--lr-file-icon-radius` sets its corner radius.
