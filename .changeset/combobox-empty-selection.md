---
'@aceshooting/lyra-ui': patch
---

Single-select comboboxes show the placeholder for an empty value until a matching empty-valued option is available. Required validation and unknown-option presentation now follow the same selection state.

The shared selection state adds 161 gzip bytes to the standalone combobox bundle and 160 gzip bytes to its initial route. The combobox and the direct entries that include it use measured ceilings rounded up to 64-byte boundaries.

The UI package estimate is 28,040,311 unpacked bytes and the CDN archive is 66,246,355 unpacked bytes. Their reviewed unpacked-size ceilings use 64-byte boundaries.

The installed all.js consumer bundle adds 668 raw bytes across the same 13 emitted files. Its 6,458,042-byte measurement rounds up to a 6,458,048-byte ceiling.
