---
'@aceshooting/lyra-ui': minor
---

- `lr-json-schema-viewer` no longer leaves parts of a schema out silently. `true` and `false` sub-schemas are nodes ("Any value allowed", "No value allowed"); standard keywords with an unusable value, single unusable entries and overridden keywords of a `$ref` target are named in `omitted-keywords`; `title`, `$id`, `$schema`, `$comment` and required names without a matching property are listed with the constraints.
- `lr-json-schema-viewer` marks nodes whose nested schemas are beyond `max-depth` and names those schemas (`depth-limit` part), says when parts of a very large or unreadable schema were left out (`incomplete` part), and ends a value cut at 1,000 characters with an ellipsis.
- `lr-json-schema-viewer` shows validation issues whose path matches no rendered node after the tree, with their path (`issue-path` part), and names the node at which a circular schema stops.
