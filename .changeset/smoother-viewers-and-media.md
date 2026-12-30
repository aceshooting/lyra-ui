---
'@aceshooting/lyra-ui': patch
---

`lr-terminal` with a growing `content` reads only the added text, and an active search stays and counts the new matches. `lr-geojson-viewer` shows new `data` in the map that is already there instead of building a new one. `lr-image-editor` draws markup and moves crop handles without computing the adjusted picture again. A search that you start in an `lr-search-change` listener of `lr-terminal` wins over the older call. `lr-audio-waveform` keeps a requested position when the listener starts playback, `lr-av-player` no longer reports a cue of the next clip at the position of the former one, and `lr-sequence-playback` always reports the first step on leaving the overview.

`lr-ebook-viewer` keeps drawings whose colour, outline, text size or blur is animated, and effects such as `blur(var(--size))`; a link that the reader follows while a search still runs is no longer overridden after two quick jumps. `lr-spreadsheet-viewer` opens workbooks with the same background picture on many sheets. Chart names with `&copy` and the like stay as written in `lr-pptx-viewer`. `lr-transcript-minimap` has more marks when it is taller than 1,600 pixels.

In a right-to-left page, counts and times without a translation keep their word order in `lr-kanban`, `lr-todo-list`, `lr-pagination`, `lr-scheduler`, `lr-audio-waveform` and the data list of `lr-lite-chart`.
