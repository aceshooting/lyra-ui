---
"@aceshooting/lyra-ui": major
---

Harden Markdown sanitizing, slotted SVG cloning and shared runtime internals:

- **Breaking:** in the default `sanitize` mode, `lr-markdown` and `lr-markdown-core` always remove authored `<style>` elements, including SVG `<style>`. Before, they were removed only with `code-block-header` or `without-images`, so untrusted Markdown could restyle or hide the component and fetch resources through CSS. Migration: to keep authored CSS, render trusted content with `html-mode="trusted"`, or style the rendered parts from your own stylesheet.
- **Breaking:** `LYRA_DEFAULT_STRINGS` is frozen, including its plural messages, and typed `Readonly<Record<LyraMessageKey, LyraMessage>>`. Migration: code that changed this catalog in place should call `registerLyraLocale()` or set `.strings` instead.
- **Breaking (types):** `AnnouncementSink.announce()` returns a `boolean`: whether the announcement was accepted. Callers need no change. Migration: an object of your own typed as `AnnouncementSink` must return one too.
- Markdown images on a custom-scheme origin (an app served from `app://host/`) are judged by the location of the window the element renders in, not the window that loaded the library.
- `lr-icon` and `lr-icon-button` clone slotted SVG content iteratively, up to 256 levels deep and 10,000 nodes; deeper or larger content is dropped instead of overflowing the stack. `lr-icon-button` no longer throws on an attribute name the DOM refuses (for example one starting with `=`), and both skip slotted `<form>` elements.
- Form-associated controls (`lr-input`, `lr-number-input`, `lr-textarea`, `lr-select`, `lr-radio-group`, `lr-rating`, `lr-color-picker`, `lr-token-input`, `lr-date-time-input`, `lr-file-input`, `lr-model-select`, `lr-voice-picker`, `lr-graph-query-builder` and the others) match `:state(disabled)` while disabled in effect, including under a disabled `<fieldset>`. The validity states of `lr-date-time-input` are now documented.
- A form control re-validates when an ancestor `lang` changes away and back; before, the validation message could stay in the previous language. The required-field message goes through the control's own localization, like its other messages.
- A whitespace-only host `aria-label` no longer stops an outside `<label>` from naming a form control. An empty one still opts out.
- A tree with every row `aria-disabled` (`lr-json-viewer`, `lr-xml-viewer`) keeps one Tab stop.
- Bordered text actions (pagination, clear and reset controls) show hover, press and disabled states in forced-colors mode.
- Native `select` option lists inside `.lr-native` follow the theme surface and text colours.
- `styleMap()` removes server-rendered declarations that the first client render leaves out, so hydration no longer keeps stale inline styles.
- `@aceshooting/lyra-ui/localization.js` takes its runtime functions from the lean runtime module, so registering or selecting a locale no longer loads the complete English catalog. `resolveLyraString` and `LYRA_DEFAULT_STRINGS` still come from that catalog.
- The root `GEMSTONE_KEYS`, `GEMSTONES` and `DEFAULT_GEMSTONE` exports, and `nextId()`, no longer load Lit.
- IEC byte unit labels (`KiB`) are read from a catalog registered under a private-use locale tag.
- Faster internals: alternating `Intl` formatter lookups, opaque hex and `rgb()` canvas colours, childless slot hosts, theme stylesheet detection and rendered-state observation do less work.
