---
"@aceshooting/lyra-ui": minor
---

`lr-number-input` adds `decimal-separator="any"`, an opt-in ungrouped entry mode that accepts exactly one comma or one period as the decimal separator in every locale, so `12,34` and `12.34` both give `12.34` in English and in French. Mixed or repeated separators and group separators report `badInput`; `value`, the submitted value and range/step validity stay canonical, and the field shows its value ungrouped with the locale's decimal symbol. The default `'locale'` keeps locale-strict parsing.
