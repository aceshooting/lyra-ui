---
'@aceshooting/lyra-ui': patch
---

Harden the audio/video players, the video playlist, flags, avatars and media cards.

`<lr-av-player>` now snapshots its `cues`, `rates`, `peaks` and `tracks` arrays when they are assigned. It renders timeline markers for at most 1,000 highlights, with the active one first, and reads a `time-range` anchor's own data fields without running caller getters. It refuses a negative or non-finite start, and cancels a pending jump when the media source changes. Invalid `playback-rate`, `volume` and `controls-surface` attributes are repaired to the value they read as. With a `cueSource`, a missing cue marks only its own row unavailable. A later healthy page clears an earlier transcript failure, and only the newest active-cue reveal scrolls. Under reduced transparency or increased contrast, the clear toolbar keeps its theme with an opaque scrim.

`<lr-video>` keeps its picture-in-picture exit control while a session is active. It parses thumbnail timestamps with the strict WebVTT grammar and checks thumbnail URLs against its own document. `<lr-video-playlist>` copies `items` into a bounded, frozen snapshot of own data fields. A repeat-one restart no longer resumes playback after the playlist is removed. All three render without stray whitespace text under a preserving `white-space`.

`<lr-flag>` ignores a resolution started through a superseded resolver and treats a non-string `country` or `language` as absent. It keeps its error announcement region mounted across a same-task move. `<lr-avatar>` attributes an image error to the image that failed. `<lr-animated-image>` restarts loading on every `src` assignment, clears the previous frame at once and settles an image that loaded before its listener attached. `<lr-avatar-group>` normalizes `size`, `shape` and `variant` when they are set. `<lr-media-card>` reads back the `kind` and `frame` it uses and restores the default `filename` when the attribute is removed. It also names a failed image in its action label. `<lr-image-comparer>` repairs an out-of-range `position` attribute. Media cards and the avatar group overflow badge now show a pressed cue under forced colors.
