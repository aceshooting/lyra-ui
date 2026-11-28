---
"@aceshooting/lyra-ui": minor
---
`utilities.css` adds width-tiered spans for `lr-grid-12`: `lr-span-m-1` – `lr-span-m-12`, `lr-span-l-1` – `lr-span-l-12` and `lr-span-xl-1` – `lr-span-xl-12` re-span a child once the grid itself is at least 56rem, 80rem or 120rem wide. Each tier overrides the base `lr-span-n` and the smaller tiers, an unset tier keeps the next smaller one, and the 6-column and single-column collapse below 56rem is unchanged.
