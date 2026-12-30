---
"@aceshooting/lyra-live": patch
"@aceshooting/lyra-ui": patch
---

- Live chat, both servers: the weather tools tell countries with similar names apart. "Republic of the Congo" no longer finds Kinshasa, and "Democratic Republic of the Congo" and "Republic of Korea" find their own places. "Republic of Georgia" and "Republic of Sudan" never mean the US states Georgia and South Dakota (SD).
- `lyra-ui init-agents` also works when one skill directory is a link to another that does not exist yet.
