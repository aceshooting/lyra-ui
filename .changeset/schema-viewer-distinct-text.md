---
'@aceshooting/lyra-ui': patch
---

Fixed: `lr-json-schema-viewer` no longer shows the same text for schemas with a different meaning.

- An empty `anyOf`, `oneOf` or `allOf` and a boolean `not`, `if`, `then` or `else` are shown as constraints.
- A schema with `properties` but no `type` no longer shows "Type: object", because it also accepts other values.
- A node with its own type and a `$ref` to `false` also shows "No value allowed".
- A property called like a keyword, such as `not` or `items`, is shown as `properties/not`; a name with invisible characters, unusual spaces, commas or quotes is shown in quotes with those characters spelled out.
- The list of omitted keywords begins with "Keywords not shown:" instead of "Note:". Override it with the new message `schemaViewerOmittedKeywords`.
