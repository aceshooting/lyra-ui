---
'@aceshooting/lyra-ui': patch
---

`lyra-ui check-tokens` now accepts every public input the shipped stylesheets read without declaring, such as `--lr-surface-background` for `lr-surface-chrome`, the `--lr-native-*` inputs of the native element styles and the layout utility inputs (`--lr-prose-max-inline-size`, `--lr-flank-inline-size`, `--lr-cloak-timeout` and others). Setting them no longer reports an unknown token. `design-tokens.json` lists them under `com.aceshooting.lyra.publicProperties`.
