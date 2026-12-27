---
"@aceshooting/lyra-ui": minor
---

`lr-data-view`, `lr-document-library`, `lr-drilldown-panel`, `lr-entity-dossier`, `lr-filter-bar`, `lr-prompt-input`, `lr-rag-answer`, `lr-table` and `lr-widget-renderer` show a message when the code of an inner element cannot be loaded, and remove it when a later update loads the code. Before, that place stayed empty and only screen readers were told. The message has the part name `load-error`.
