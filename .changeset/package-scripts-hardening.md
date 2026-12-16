---
'@aceshooting/lyra-ui': patch
---

Fix edge cases in the bundled command-line tools. `migrate-wa` rewrites upstream stylesheet `@import`s, class names and attributes inside nested and commented templates reliably, accepts `src/**` and root-anchored globs, rejects an empty `--ext`, and refuses `--diff` for a target outside the working directory before it changes anything. `init-agents` finds a package installed in a workspace root, works through a symlinked project path, and rejects an empty option value or a value given to a switch. The token check follows an explicitly named symlink and no longer treats a comment opener inside a string as a comment. The build also keeps a `css` fragment that writes module state, and the editor data completes the closed string types of the companion packages' elements.
