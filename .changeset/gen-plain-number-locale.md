---
'@aceshooting/lyra-gen': minor
---

Table columns without a `format` now display finite numbers in the view's locale with the plain
number format's three-digit default (`1234567.891` reads "1.234.567,891" in German, and `0.1 + 0.2`
reads "0.3") instead of their raw JavaScript text, and sort by value; strings, booleans and dates are
unchanged. Server snapshots without a host locale keep the plain text. A `comparison` block without
`rowLabel` now heads its first column with its own caption instead of the English word "Item".
