---
'@aceshooting/lyra-ui': patch
---

`lr-help`: the `components/lr-help.js` entry now registers `<lr-icon>`, so a named `icon` such as `icon="calendar"` renders in the trigger when `lr-help` is the only imported component instead of leaving an empty button. A name that resolves in no icon library still keeps the "?" glyph, and a development build warns once per name.
