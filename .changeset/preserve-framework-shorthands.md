---
"@aceshooting/lyra-ui": patch
---

`lyra-ui-migrate` keeps your variable when it renames a binding without a value. For example, Vue `:selected-id` becomes `:selected-key="selectedId"` on `lr-waterfall-chart`. Before, it became `:selected-key`, which reads another variable.

When you move from Web Awesome or Shoelace, `lyra-ui-migrate` also renames the Svelte shorthand: `{appearance}` on `wa-sparkline` becomes `fill-style={appearance}`. A binding that sets a property, such as `.appearance` in Lit and Vue, gets the property name `fillStyle`. An upstream default is no longer added beside a Svelte shorthand, `v-bind:`, `v-model:` or Angular `[name]` binding of the same member.
