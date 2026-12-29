---
"@aceshooting/lyra-live": patch
"@aceshooting/lyra-docs": patch
"@aceshooting/lyra-gen": patch
"@aceshooting/lyra-ui": patch
---

- Live chat, both servers: the weather tools tell countries with similar names apart. "Republic of the Congo" no longer finds Kinshasa, and "Democratic Republic of the Congo" and "Republic of Korea" find their own places. "Republic of Georgia" and "Republic of Sudan" never mean the US states Georgia and South Dakota (SD).
- `lr-xlsx-editor` adjusts references in a copied formula even when the clipboard changes the line endings.
- Saved dashboards: `rollback()` with `legacy` stores and returns the draft in its current shape, as `read()` shows it.
- `lyra-ui init-agents` also works when one skill directory is a link to another that does not exist yet.
