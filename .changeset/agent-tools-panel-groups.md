---
"@aceshooting/lyra-ui": major
---

Fix a Firefox page crash caused by discarding `lr-permission-grant` or a populated `lr-connector-manager`:

- Firefox could crash the page while it freed a removed panel. The crash happens when a detached native `<fieldset>` still holds a form-associated control, and the decision and action `lr-button`s of these panels sat inside one. `lr-permission-grant`, `lr-connector-manager`, `lr-background-runs` and `lr-permission-rules` no longer render a native `<fieldset>` or `<legend>`. All four change together so the panel family stays alike.
- **Breaking (DOM):** `[part~="base"]` is now a `div` with `role="group"`, and `[part~="legend"]` is a `div` that names the group through `aria-labelledby`. A host `aria-label` still names the group, and so does the localized default when the legend is blank. Part names are unchanged. `disabled` still disables every decision, action, open, cancel and rule control: each control gets its own `disabled`. Focus moves as before when a focused control is disabled. Migration: tests or scripts that query `fieldset` or `legend` in these shadow roots should query `[part~="base"]` and `[part~="legend"]` instead.
- **Breaking (visual):** the legend no longer sits on the panel's top border. It is the first line inside the frame and starts at the content's inline edge, so the panel is slightly taller. The `--lr-panel-frame-*` and `--lr-decision-legend-font-size` tokens and `frame="plain"` work as before.
