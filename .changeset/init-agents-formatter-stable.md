---
'@aceshooting/lyra-ui': patch
---

`npx lyra-ui init-agents` writes its AGENTS.md/CLAUDE.md block with a blank line inside each marker, so Markdown formatters (Prettier, oxfmt) leave it unchanged and a refresh no longer breaks a project's format check.
