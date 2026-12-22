## `lr-json-schema-viewer`

Recursive JSON Schema inspector with property/branch selection, required and constraint display,
validation issues, local `$ref` resolution into `$defs`/`definitions` (and root `#/...` pointers)
with cycle protection, structural branches (`additionalProperties`, `patternProperties`, `not`,
`if`/`then`/`else`, `$defs`/`definitions`), explicit disclosure of omitted keywords, and a depth
ceiling. It intentionally does not fetch remote references or validate values.

**Properties:** clone-owned, bounded, frozen `schema: JsonSchemaNode | null = null` and
`issues: readonly SchemaValidationIssue[] = []` (attribute: false); reassign a new schema record or
issue array after changes. `selectedPath: string | null = null` (attribute `selected-path`) —
`null` means no selection, while the empty string is the valid JSON Pointer for the schema root;
`maxDepth: number = 20` (attribute `max-depth`, clamped to 100); `label: string = ''` (the
region's accessible name; no visible heading, so an empty value falls back to the localized default).

**Exported types:** `JsonSchemaNode` covers `$ref`, `$defs`/`definitions`, type/title/description,
properties/patternProperties/additionalProperties/items, readonly required/enum/examples,
`multipleOf`/`exclusiveMinimum`/`exclusiveMaximum`/`uniqueItems`/`deprecated`, composition and
conditional branches (`oneOf`/`anyOf`/`allOf`/`not`/`if`/`then`/`else`), and const/default while
preserving unknown schema keywords. Any unhandled or malformed keywords on a node are disclosed in
`part="omitted-keywords"` rather than silently dropped. `SchemaValidationIssue = { path: string; message: string; severity?: 'error' | 'warning'
| 'info' }`. At runtime, a Swagger-style boolean or string `required` keyword is treated as no
JSON-Schema required-property list instead of rejecting the entire tree.

**Events:** `lr-schema-select` (`{ schemaPath, schema }`, with an RFC 6901-style JSON Pointer).

**Keyboard:** the tree is one tab stop; ArrowUp/ArrowDown and Home/End move between node triggers.

**CSS parts:** `base`, `tree`, `node`, `node-selected`, `node-trigger`, `name`, `type`, `required`,
`description`, `constraints`, `omitted-keywords`, `issue`, `limit`, `issue-limit`, `empty`. `issue-limit` is the
localized resource-ceiling status shown when caller-supplied validation issues exceed the rendered
issue cap, and `omitted-keywords` lists any unrendered keywords present on a node.

Each issue also begins with visually hidden localized severity text (`Error:`, `Warning:`, `Note:`) and a distinct border style, so severity never depends on colour alone. `[part='issue']` carries `data-severity` and each severity has its own styling: `error` reads the
danger tokens, `warning` the warning tokens, and `info` its own pair —
`--lr-json-schema-viewer-info-border-color` (default `var(--lr-color-brand)`) and
`--lr-json-schema-viewer-info-bg` (default `var(--lr-color-brand-quiet)`). Brand rather than a dedicated info palette because this
library has no `--lr-color-info-*` token, so an `info` issue stays distinguishable from an `error`. Both are inline `var()` fallbacks at their point of use,
so either can be set on the element or on any ancestor — `::part(issue)[data-severity='info']` is
invalid CSS, so this is the only way to recolor one severity without touching the others.

**Themeable custom properties:** `--lr-json-schema-viewer-max-indent` (default
`var(--lr-size-12rem)`) caps visual nesting indentation while preserving complete JSON Pointer paths;
`--lr-json-schema-viewer-info-border-color`, `--lr-json-schema-viewer-info-bg` (see above), and the
selected/error/warning hooks listed under Additional API surface below; otherwise shared tokens only.

Rendering is capped independently at 500 schema nodes and 500 validation issues; `limit` and
`issue-limit` show their respective truncation as ordinary, non-live status text. When `selectedPath`
resolves beyond the 500-node ceiling, that node and its resolvable ancestor chain reserve positions
inside the cap ahead of ordinary traversal order, so the controlled selection remains visible. Newly
reaching or changing either ceiling after the initial baseline appends the localized message to the
shared polite light-DOM announcement sink; initial and reconnect renders stay silent. Issues are
indexed by path once before recursive rendering instead of rescanning the full input for every node.
Cycles stop at the repeated node rather than recursing. **Slots:** none. **Optional peer deps:** none.

```ts
import '@aceshooting/lyra-ui/components/lr-json-schema-viewer.js';
```

**Additional API surface:**

- `part="limit"` — Resource-ceiling status shown when additional nodes are omitted.
- `part="issue-limit"` — Resource-ceiling status shown when additional validation issues are omitted.
- `--lr-json-schema-viewer-selected-border-color` — Selected node branch. Default: `var(--lr-color-brand)`.
- `--lr-json-schema-viewer-selected-bg` — Selected trigger fill and base color for its hover and press states. Default: `var(--lr-color-brand-quiet)`.
- `--lr-json-schema-viewer-error-border-color` — Error issue border. Default: `var(--lr-color-danger)`.
- `--lr-json-schema-viewer-error-bg` — Error issue background. Default: `var(--lr-color-danger-quiet)`.
- `--lr-json-schema-viewer-warning-border-color` — Warning issue border. Default: `var(--lr-color-warning)`.
- `--lr-json-schema-viewer-warning-bg` — Warning issue background. Default: `var(--lr-color-warning-quiet)`.
