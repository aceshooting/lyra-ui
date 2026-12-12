---
'@aceshooting/lyra-gen': minor
---

Data export keeps per-row currencies. A table or data grid column whose currency comes from each row's `currencyKey` field now exports its raw amounts under its plain label, followed by a column holding each row's effective currency code (the row's valid code, else the column `currency`, else empty), the same precedence the view displays. Previously the header named only the fallback currency, so every amount appeared in that currency, and without a fallback the codes were lost. When the key field is already an exported column, no companion column is added. A fixed-currency header now shows the code in upper case, as the view does.
