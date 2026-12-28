---
"@aceshooting/lyra-ui": minor
---

A Vite plugin makes hydration work in builds that are split into chunks.

Lit must find the support from `@aceshooting/lyra-ui/hydration.js` when it starts. A build that splits code into chunks can start Lit first, and server-rendered components are then rendered again instead of hydrated. Until now you copied a chunk rule from the guide into your configuration, which did not help when another page of the site used Lit without hydration. Add `lyraHydrationPlugin()` from `@aceshooting/lyra-ui/vite/hydration.js` to your Vite plugins instead, and remove the copied rule. The plugin keeps the order right on every page, leaves your chunk options and server builds alone, and also works with plain Rollup and Rolldown. The build warns if Lit is not part of it.
