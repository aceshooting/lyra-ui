---
'@aceshooting/lyra-ui': patch
---

- `lyra-ui init-agents` works in projects where `.claude/skills` is a link to `.agents/skills`, or `.claude` a link to `.agents`. It replaced its own link with one that pointed to itself, so no agent could load the skills. Run it again to repair such a project.
- `lyra-ui-migrate` and `lyra-ui init-agents` leave a file that is not UTF-8 unchanged and report it. They used to replace its accented characters. The migration report names it `FILE_ENCODING_REVIEW`, and `--check` fails until the file is converted.
- The Vue guide and example show the `isCustomElement` option. Without it, Vue warns about each `lr-*` tag and `v-model` does nothing.
- The `/lyra-ui:migrate` command says that `--diff` only shows the edits.
