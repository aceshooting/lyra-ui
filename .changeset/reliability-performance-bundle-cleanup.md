---
'@aceshooting/lyra-ui': minor
'@aceshooting/lyra-gen': patch
'@aceshooting/lyra-docs': patch
'@aceshooting/lyra-3d': patch
'@aceshooting/lyra-map': patch
'@aceshooting/lyra-flags': patch
---

Improve reliability, accessibility, localization, bundle splitting, and runtime performance across the component library and companion packages:

- Harden EPUB XML preflight and archive reuse in `lr-ebook-viewer`, guard inherited direction/locale reads, repair form control validation/focus/readonly synchronization, and protect cross-realm DOM, observer, and revoked-Proxy paths.
- Prevent ancestor text-wrap/transform bleed into overlay surfaces, avoid phantom empty layout gaps, improve quiet-text WCAG contrast on filled/tinted surfaces, preserve native modified-click link semantics, and add `[part="error"]` to `lr-openapi-viewer`.
- Eliminate eager first-render layout flushes, scroll/resize layout thrashing, and per-item Intl/snapshot allocations; lazy-load conditional child components and hierarchy source runtimes; deduplicate shared listbox, hover-bridge, layout, and browser-registry internals.
- Harden and optimize `@aceshooting/lyra-gen`, `@aceshooting/lyra-docs`, `@aceshooting/lyra-3d`, `@aceshooting/lyra-map`, `@aceshooting/lyra-flags`, and `@aceshooting/lyra-cdn`.
