---
"@aceshooting/lyra-ui": patch
---

- Server-rendered components stay complete when several updates wait for the hydration code, also when it loads late or not at all. Before, a component could go blank or show its controls twice.
- `lr-video`: `play()`, `togglePlay()` and `toggle()` on a server-rendered player that has not hydrated yet wait for its first update and then start. `pause()` or a second toggle ends the request, and so does a source that differs by then. A player with `defer-hydration` is no longer rendered early.
- `lr-audio-player`: a play request that waits for hydration ends if the player holds another source by then.
- `lr-tree`: `expandAll()` and `collapseAll()` called before the server-rendered items of a tree have hydrated act once they have.
