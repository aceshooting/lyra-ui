---
"@aceshooting/lyra-ui": patch
---

Harden shared runtime internals across overlays, positioning, accessibility, localization, text highlights, media/map controllers, and widget document resolution:

- Fix overlay stack modified-Tab filtering, cycle-safe custom-element discovery, reentrant unregister/suspend style restoration, per-direction transition gates, composed mutation moves, nonmodal host ancestor marking, and canceled `beforetoggle` / root-zoom top-layer escape handling.
- Fix CSS sanitization for unescaped string newlines, control characters, and `image-set()`/`attr()`/`src()` in length/inset checks; reject hostless `https:` URLs consistently; fix CSS color parsing for transparent surfaces and RGBA foreground compositing.
- Fix `LyraElement` cross-realm adopted-stylesheet cloning, SSR hydration timer cleanup, and disconnect reentrancy; fix `ThemeWatcher` `@import` media tracking, `RenderedStateController` adoption/reentrancy, `NativeModalContext` same-task `<dialog>` detection, `NativeControlDescription` root observer multiplexing, `SlotPresenceController` O(N) seeding, `SlottedOverlayController` slotchange reconciliation, and `TextHighlights` fallback `<mark>` repaints.
- Fix multi-key `TypeAheadBuffer` prefix narrowing, `VetoWriteGuard` nested `open()` tokens, `WidgetDocument` own-property/fallback-cap enforcement, `TextCaretRect` multi-line/RTL measurement, `srcset` candidate parsing, `LocaleDate`/`LocaleNumber`/`NumberInputLocale` edge cases, and `SpatialSourceController` disconnect/reconnect handling.
- Deduplicate shared hierarchy/scene loaders and remove unused internal helpers.
