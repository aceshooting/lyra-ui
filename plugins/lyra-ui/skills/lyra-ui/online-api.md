# Public API fallback

Without local references, use `https://www.lyra-ui.com/api/v1` plus these paths instead of guessing:

| Need | Public fallback |
|---|---|
| Component search / API | `/components/search?q=<q>`, `/components/<lr-tag>` |
| Docs / `wa-*`/`sl-*` migration | `/documentation/search?q=<q>`, `/migrations/<tag>` |
| Companion packages | `/packages`, `/packages/search?q=<q>`, `/packages/<pkg>`, `/packages/<pkg>/docs/<doc>`, `/packages/<pkg>/api` |
| Lyra Gen | `/gen/{contract,catalog,prompt}`, `/gen/role?role=<name>`, `POST /gen/validate` |
| Structured index | `https://www.lyra-ui.com/component-api-index.json` |

MCP at `https://www.lyra-ui.com/mcp` (streamable HTTP, no auth) serves documentation, catalog,
validation and feature requests (no MCP Apps host, no chat backend):
- Core: `search_components`, `get_component`, `search_documentation`, `resolve_migration`
- Packages (incl. `lyra-live`): `list_packages`, `search_packages`, `get_package`, `get_package_doc`, `get_package_api`
- Lyra Gen: `get_gen_contract`, `get_gen_catalog`, `get_gen_role`, `build_gen_prompt`, `validate_gen_view`
- Resources: `lyra://catalog`, `lyra://component/{tag}`, `lyra://guide/{topic}`, `lyra://package/{package}/{doc}` (for `lyra-live`: `readme`, `api`, `security`, `protocol`).
