<!-- GENERATED from llms/agent-tools/lr-json-schema-viewer.md -->

# `lr-json-schema-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-json-schema-viewer.js';` (stable alias, registers tag)
- **Class** `LyraJsonSchemaViewer`, unregistered from `@aceshooting/lyra-ui/components/agent-tools/schema-viewer/schema-viewer.class.js`
- **Family** `components/agent-tools/` [siblings](../index.md)
- **Status** `stable` since `9.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 18 parts, 9 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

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
preserving unknown schema keywords. A sub-schema is a `JsonSchemaNode` or a boolean, and `schema` itself also
accepts `true` and `false`, which read back as `{}` and `{ not: {} }`. `SchemaValidationIssue = { path: string; message: string; severity?: 'error' | 'warning'
| 'info' }`. At runtime, a Swagger-style boolean or string `required` keyword is treated as no
JSON-Schema required-property list, and named as an omitted keyword, instead of rejecting the entire tree.

**What is not shown is named,** so the view can back a decision about a third-party tool:

- `true` and `false` sub-schemas in `properties`, `patternProperties`, `items`, `$defs`/`definitions`,
  `allOf`, `anyOf` and `oneOf` are nodes labelled "Any value allowed" and "No value allowed".
  `lr-schema-select` reports them in their equivalent record form, `{}` and `{ not: {} }`.
- A schema that states no `type` has no type badge, also when it lists `properties`, because it
  accepts other types too. A `$ref` to `false` adds "No value allowed" beside the node's own type.
- An `anyOf`, `oneOf` or `allOf` without entries, and a boolean `not`, `if`, `then` or `else`, is a row
  in `constraints` (`anyOf: []`).
- A property called like a branch, for example `not` or `items`, is shown as `properties/not`. A name
  with invisible characters, unusual spaces, commas or quotes is shown in quotes, with the invisible
  characters spelled out (`"ad\u200bmin"`).
- `part="omitted-keywords"`, introduced by "Keywords not shown:", names unknown keywords, standard keywords with an unusable value, single
  unusable entries (`properties/name`), and keywords of a `$ref` target that the node overrides or
  that sit on an intermediate reference (`#/$defs/name/keyword`). Standard keywords come first; after
  100 names the rest is a count.
- `title` below the root, `$id`, `$schema` and `$comment` are rows in `constraints`, as is
  `required: [...]` for the required names that have no matching property below the node.
- `part="depth-limit"` names the nested schemas of a node at the `max-depth` ceiling.
- `part="incomplete"` states that parts of the assigned schema were too large or could not be read.
- A displayed value cut at 1,000 characters ends in `…`; for a string it follows the closing quote.
- An issue whose `path` matches no rendered node follows the tree, with its path in `part="issue-path"`.

**Events:** `lr-schema-select` (`{ schemaPath, schema }`, with an RFC 6901-style JSON Pointer).

**Keyboard:** the tree is one tab stop; ArrowUp/ArrowDown and Home/End move between node triggers.

**CSS parts:** `base`, `tree`, `node`, `node-selected`, `node-trigger`, `name`, `type`, `required`,
`description`, `constraints`, `omitted-keywords`, `depth-limit`, `issue`, `issue-path`, `limit`,
`issue-limit`, `incomplete`, `empty`. `issue-limit` is the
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
reaching or changing either ceiling, or assigning a schema that is only partly shown (`incomplete`), after the initial baseline appends the localized message to the
shared polite light-DOM announcement sink; initial and reconnect renders stay silent. Issues are
indexed by path once before recursive rendering instead of rescanning the full input for every node.
Cycles stop at the repeated node rather than recursing. **Slots:** none. **Optional peer deps:** none.

```ts
import '@aceshooting/lyra-ui/components/lr-json-schema-viewer.js';
```

**Additional API surface:**

- `part="limit"` — Resource-ceiling status shown when additional nodes are omitted.
- `part="issue-limit"` — Resource-ceiling status shown when additional validation issues are omitted.
- `part="depth-limit"` — Notice on a node at the depth ceiling, naming its nested schemas.
- `part="incomplete"` — Status shown when parts of the schema were too large or unreadable.
- `part="issue-path"` — Path of an issue that belongs to no rendered node.
- `--lr-json-schema-viewer-selected-border-color` — Selected node branch. Default: `var(--lr-color-brand)`.
- `--lr-json-schema-viewer-selected-bg` — Selected trigger fill and base color for its hover and press states. Default: `var(--lr-color-brand-quiet)`.
- `--lr-json-schema-viewer-error-border-color` — Error issue border. Default: `var(--lr-color-danger)`.
- `--lr-json-schema-viewer-error-bg` — Error issue background. Default: `var(--lr-color-danger-quiet)`.
- `--lr-json-schema-viewer-warning-border-color` — Warning issue border. Default: `var(--lr-color-warning)`.
- `--lr-json-schema-viewer-warning-bg` — Warning issue background. Default: `var(--lr-color-warning-quiet)`.
