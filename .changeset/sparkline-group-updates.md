---
"@aceshooting/lyra-ui": patch
---

Groups of sparklines read their writing direction before drawing. Live updates reuse unchanged coordinates and assemble line and bar paths in one pass. Short arrays with missing values keep every usable sample even when the data source allows only one read per entry.
