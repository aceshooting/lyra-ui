---
'@aceshooting/lyra-ui': patch
---

Large pages need less work than in 38.4.0. In our benchmark, updates of a tree with 5,000 rows take 83 % less time, of a file tree 72 %, of a map with 20,000 points and 500 markers 45 %, of a transcript 30 %, of a table with 5,000 rows 29 % and of a data grid with 10,000 rows 28 %. Scatter charts take 37 % less time, menus 36 %, tooltips 33 %, drawers 30 % and callouts 27 %. Some first displays take longer, in most cases by less than 30 ms, because code now loads when it is first needed and streamed Markdown is formatted from the start. `<lr-code-block>` is ready only when its colors are shown, which took about 150 ms more in this benchmark.
