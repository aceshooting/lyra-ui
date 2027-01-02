---
'@aceshooting/lyra-ui': patch
---

`lr-transfer-manager` keeps focus on the same action when a queue or page size change moves a transfer across pages. Enter acts on that transfer. Hydration reuses the pager controls.

These fixes raise five gzip limits and the packed `all.js` limit. DOMPurify 3.5.3 adds 1,032 bytes to the packed map. The UI version changes chunk hashes, so five Live gzip limits rise 64 bytes each to retain a 32-byte reserve.

Chromium p95 rose for select updates and table sorts in one run, chart settling and document painting in another. Median time to filter 10,000 documents rose from 48.5 to 62.9 ms. Matching code apart from asset names suggests timing variation.
